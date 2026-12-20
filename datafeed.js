/* ============================================================================
 * Real-Time Market Data Feed
 *  - Live Binance REST + WebSocket (Crypto & PAXGUSDT as Gold proxy)
 *  - Live Twelve Data REST + WebSocket (Forex, Gold XAU/USD, Indices via user API key)
 *  - Optional Local Webhook Bridge Polling (for TradingView alerts via webhook-server.js)
 *  - Built-in Realistic Simulated Live Market Fallback (always works offline)
 * ============================================================================ */

(function (global) {
  'use strict';

  const SYMBOLS = [
    { id: 'XAUUSD', label: 'XAU / USD (Gold Live)', source: 'forex', tdSymbol: 'XAU/USD', cbProduct: 'PAXG-USD', binSymbol: 'PAXGUSDT', ccFsym: 'PAXG', tvSymbol: 'OANDA:XAUUSD', decimals: 2, basePrice: 2670.00, vol: 0.0015, contractSize: 100 },
    { id: 'BTCUSDT', label: 'BTC / USD (Live)', source: 'crypto', cbProduct: 'BTC-USD', binSymbol: 'BTCUSDT', ccFsym: 'BTC', tvSymbol: 'BITSTAMP:BTCUSD', decimals: 2, basePrice: 96500, vol: 0.0028 },
    { id: 'ETHUSDT', label: 'ETH / USD (Live)', source: 'crypto', cbProduct: 'ETH-USD', binSymbol: 'ETHUSDT', ccFsym: 'ETH', tvSymbol: 'BITSTAMP:ETHUSD', decimals: 2, basePrice: 3420, vol: 0.0034 },
    { id: 'SOLUSDT', label: 'SOL / USD (Live)', source: 'crypto', cbProduct: 'SOL-USD', binSymbol: 'SOLUSDT', ccFsym: 'SOL', tvSymbol: 'COINBASE:SOLUSD', decimals: 2, basePrice: 218, vol: 0.0042 },
    { id: 'EURUSD', label: 'EUR / USD (Forex)', source: 'forex', tdSymbol: 'EUR/USD', tvSymbol: 'OANDA:EURUSD', decimals: 5, basePrice: 1.08420, vol: 0.0008 },
    { id: 'GBPUSD', label: 'GBP / USD (Forex)', source: 'forex', tdSymbol: 'GBP/USD', tvSymbol: 'OANDA:GBPUSD', decimals: 5, basePrice: 1.26840, vol: 0.0009 },
    { id: 'USDJPY', label: 'USD / JPY (Forex)', source: 'forex', tdSymbol: 'USD/JPY', tvSymbol: 'OANDA:USDJPY', decimals: 3, basePrice: 154.200, vol: 0.0010 },
    { id: 'NAS100', label: 'NAS100 / NDX (Index)', source: 'forex', tdSymbol: 'NDX', tvSymbol: 'OANDA:NAS100USD', decimals: 1, basePrice: 21450.0, vol: 0.0018 },
  ];

  const TIMEFRAMES = [
    { id: '1m', label: 'M1', sec: 60, tdInterval: '1min', tvInterval: '1', cbGran: 60 },
    { id: '3m', label: 'M3', sec: 180, tdInterval: '3min', tvInterval: '3', cbGran: 60, aggregateFactor: 3 },
    { id: '5m', label: 'M5', sec: 300, tdInterval: '5min', tvInterval: '5', cbGran: 300 },
    { id: '15m', label: 'M15', sec: 900, tdInterval: '15min', tvInterval: '15', cbGran: 900 },
    { id: '1h', label: 'H1', sec: 3600, tdInterval: '1h', tvInterval: '60', cbGran: 3600 },
    { id: '4h', label: 'H4', sec: 14400, tdInterval: '4h', tvInterval: '240', cbGran: 21600 },
    { id: '1d', label: 'D1', sec: 86400, tdInterval: '1day', tvInterval: 'D', cbGran: 86400 },
  ];

  const STORAGE_KEY = 'ict_alchemist_connectors_v1';

  function loadConnectorConfig() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    return {
      twelveDataKey: '',
      webhookUrl: 'http://localhost:8080',
      useWebhook: false,
    };
  }

  function saveConnectorConfig(cfg) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
    } catch (_) {}
  }

  class DataFeed {
    constructor({ onHistory, onTick, onStatus }) {
      this.onHistory = onHistory;
      this.onTick = onTick;
      this.onStatus = onStatus;
      this.ws = null;
      this.simTimer = null;
      this.pollTimer = null;
      this.candles = [];
      this.symbolMeta = SYMBOLS[0];
      this.tfMeta = TIMEFRAMES[3];
      this.mode = 'idle'; // 'binance' | 'twelvedata' | 'webhook' | 'sim'
      this.phaseTicks = 0;
      this.simDrift = 1;
      this.abortCtrl = null;
    }

    getSymbolMeta(id) {
      return SYMBOLS.find((s) => s.id === id) || SYMBOLS[0];
    }

    getTfMeta(id) {
      return TIMEFRAMES.find((t) => t.id === id) || TIMEFRAMES[3];
    }

    stop() {
      if (this.abortCtrl) {
        this.abortCtrl.abort();
        this.abortCtrl = null;
      }
      if (this.ws) {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onerror = null;
        this.ws.onclose = null;
        try {
          this.ws.close();
        } catch (_) {}
        this.ws = null;
      }
      if (this.simTimer) {
        clearInterval(this.simTimer);
        this.simTimer = null;
      }
      if (this.pollTimer) {
        clearInterval(this.pollTimer);
        this.pollTimer = null;
      }
    }

    async connect(symbolId, tfId) {
      this.stop();
      this.symbolMeta = this.getSymbolMeta(symbolId);
      this.tfMeta = this.getTfMeta(tfId);

      const cfg = loadConnectorConfig();

      // 1) Optional TradingView Webhook Bridge mode (works for all pairs when enabled)
      if (cfg.useWebhook && cfg.webhookUrl) {
        const ok = await this.tryConnectWebhook(cfg.webhookUrl);
        if (ok) return;
      }

      // 2) Live Twelve Data API Key mode for Forex/Gold/Index
      if (this.symbolMeta.source === 'forex') {
        if (cfg.twelveDataKey && cfg.twelveDataKey.trim().length > 6) {
          const ok = await this.tryConnectTwelveData(cfg.twelveDataKey.trim());
          if (ok) return;
        }
        // Zero-key multi-provider live gold sync (iOS Safari friendly, cache-busted)
        if (this.symbolMeta.binSymbol) {
          const binOk = await this.tryConnectBinanceMirror(this.symbolMeta.binSymbol, 'LIVE GOLD');
          if (binOk) return;
        }
        if (this.symbolMeta.cbProduct) {
          const cbOk = await this.tryConnectCoinbase('LIVE GOLD (CB)');
          if (cbOk) return;
        }
        if (this.symbolMeta.ccFsym) {
          const ccOk = await this.tryConnectCryptoCompare(this.symbolMeta.ccFsym, 'LIVE GOLD (CC)');
          if (ccOk) return;
        }
        this.startSimulated('SIM (Gunakan TV Live)');
        return;
      }

      // 3) Live Crypto: Binance Data Mirror -> Coinbase -> CryptoCompare -> Binance -> Sim
      if (this.symbolMeta.binSymbol) {
        const binOk = await this.tryConnectBinanceMirror(this.symbolMeta.binSymbol, 'LIVE BINANCE');
        if (binOk) return;
      }
      if (this.symbolMeta.cbProduct) {
        const cbOk = await this.tryConnectCoinbase();
        if (cbOk) return;
      }
      if (this.symbolMeta.ccFsym) {
        const ccOk = await this.tryConnectCryptoCompare(this.symbolMeta.ccFsym);
        if (ccOk) return;
      }
      await this.tryConnectBinance();
    }

    async tryConnectCoinbase(liveLabel) {
      const product = this.symbolMeta.cbProduct;
      const gran = this.tfMeta.cbGran || 900;
      this.onStatus({ state: 'connecting', text: `Live ${product}...` });
      try {
        this.abortCtrl = new AbortController();
        const timeoutId = setTimeout(() => this.abortCtrl && this.abortCtrl.abort(), 7000);
        const url = `https://api.exchange.coinbase.com/products/${encodeURIComponent(product)}/candles?granularity=${gran}`;
        const sep = url.includes('?') ? '&' : '?';
        const res = await fetch(`${url}${sep}_t=${Date.now()}`, { signal: this.abortCtrl.signal, cache: 'no-store' });
        clearTimeout(timeoutId);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const raw = await res.json();
        if (!Array.isArray(raw) || raw.length < 10) throw new Error('Insufficient data');

        // Coinbase format: [time, low, high, open, close, volume], newest first
        let bars = raw
          .slice(0, 300)
          .reverse()
          .map((k) => ({
            time: Number(k[0]),
            low: parseFloat(k[1]),
            high: parseFloat(k[2]),
            open: parseFloat(k[3]),
            close: parseFloat(k[4]),
            volume: parseFloat(k[5]) || 0,
          }));

        // Aggregate 1m candles into M3 (3m) when needed
        if (this.tfMeta.aggregateFactor && this.tfMeta.aggregateFactor > 1) {
          const step = this.tfMeta.sec;
          const grouped = new Map();
          for (const b of bars) {
            const bucket = Math.floor(b.time / step) * step;
            const prev = grouped.get(bucket);
            if (!prev) {
              grouped.set(bucket, { ...b, time: bucket });
            } else {
              prev.high = Math.max(prev.high, b.high);
              prev.low = Math.min(prev.low, b.low);
              prev.close = b.close;
              prev.volume += b.volume;
            }
          }
          bars = Array.from(grouped.values()).sort((a, b) => a.time - b.time);
        }
        this.candles = bars.slice(-260);

        this.mode = 'coinbase';
        this.onHistory(this.candles, this.symbolMeta, this.tfMeta);
        this.openCoinbaseWS(product, liveLabel);
        return true;
      } catch (_) {
        return false;
      }
    }

    openCoinbaseWS(product, liveLabel) {
      try {
        const ws = new WebSocket('wss://ws-feed.exchange.coinbase.com');
        this.ws = ws;
        ws.onopen = () => {
          ws.send(JSON.stringify({
            type: 'subscribe',
            product_ids: [product],
            channels: ['ticker'],
          }));
          this.onStatus({ state: 'live', text: liveLabel || 'LIVE COINBASE WS' });
        };
        ws.onmessage = (evt) => {
          try {
            const msg = JSON.parse(evt.data);
            if (msg.type === 'ticker' && msg.price != null) {
              const p = parseFloat(msg.price);
              if (!isFinite(p)) return;
              const ts = msg.time ? Math.floor(Date.parse(msg.time) / 1000) : Math.floor(Date.now() / 1000);
              const bucket = Math.floor(ts / this.tfMeta.sec) * this.tfMeta.sec;
              const last = this.candles[this.candles.length - 1];
              if (!last || bucket > last.time) {
                this.applyTick({ time: bucket, open: p, high: p, low: p, close: p, volume: 0 });
              } else {
                this.applyTick({
                  time: last.time,
                  open: last.open,
                  high: Math.max(last.high, p),
                  low: Math.min(last.low, p),
                  close: p,
                  volume: last.volume,
                });
              }
            }
          } catch (_) {}
        };
        ws.onclose = () => {
          if (this.ws === ws && this.mode === 'coinbase' && !this.pollTimer) {
            this.startPricePoll(
              `https://api.exchange.coinbase.com/products/${encodeURIComponent(product)}/ticker`,
              (d) => parseFloat(d.price),
              liveLabel || 'LIVE CB REST',
              2500
            );
          }
        };
      } catch (_) {
        this.onStatus({ state: 'live', text: liveLabel || 'LIVE COINBASE REST' });
      }
    }

    startPricePoll(url, extractPrice, label, intervalMs = 2500) {
      if (this.pollTimer) clearInterval(this.pollTimer);
      this.onStatus({ state: 'live', text: label });
      const tick = async () => {
        try {
          const sep = url.includes('?') ? '&' : '?';
          const res = await fetch(`${url}${sep}_t=${Date.now()}`, { cache: 'no-store' });
          if (!res.ok) return;
          const data = await res.json();
          const p = extractPrice(data);
          if (!isFinite(p) || p <= 0) return;
          const ts = Math.floor(Date.now() / 1000);
          const bucket = Math.floor(ts / this.tfMeta.sec) * this.tfMeta.sec;
          const last = this.candles[this.candles.length - 1];
          if (!last || bucket > last.time) {
            this.applyTick({ time: bucket, open: p, high: p, low: p, close: p, volume: 0 });
          } else {
            this.applyTick({
              time: last.time,
              open: last.open,
              high: Math.max(last.high, p),
              low: Math.min(last.low, p),
              close: p,
              volume: last.volume,
            });
          }
        } catch (_) {}
      };
      this.pollTimer = setInterval(tick, intervalMs);
    }

    async tryConnectBinanceMirror(symbol, liveLabel) {
      this.onStatus({ state: 'connecting', text: `Live ${symbol}...` });
      try {
        this.abortCtrl = new AbortController();
        const timeoutId = setTimeout(() => this.abortCtrl && this.abortCtrl.abort(), 7000);
        const url = `https://data-api.binance.vision/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(this.tfMeta.id)}&limit=260`;
        const sep = url.includes('?') ? '&' : '?';
        const res = await fetch(`${url}${sep}_t=${Date.now()}`, { signal: this.abortCtrl.signal, cache: 'no-store' });
        clearTimeout(timeoutId);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const raw = await res.json();
        if (!Array.isArray(raw) || raw.length < 10) throw new Error('Insufficient data');
        this.candles = raw.map((k) => ({
          time: Math.floor(k[0] / 1000),
          open: parseFloat(k[1]),
          high: parseFloat(k[2]),
          low: parseFloat(k[3]),
          close: parseFloat(k[4]),
          volume: parseFloat(k[5]) || 0,
        }));
        this.mode = 'binance-vision';
        this.onHistory(this.candles, this.symbolMeta, this.tfMeta);
        this.startPricePoll(
          `https://data-api.binance.vision/api/v3/ticker/price?symbol=${encodeURIComponent(symbol)}`,
          (d) => parseFloat(d.price),
          liveLabel || 'LIVE BINANCE DATA',
          2500
        );
        return true;
      } catch (_) {
        return false;
      }
    }

    async tryConnectCryptoCompare(fsym, liveLabel) {
      this.onStatus({ state: 'connecting', text: `Live ${fsym}/USD...` });
      try {
        this.abortCtrl = new AbortController();
        const timeoutId = setTimeout(() => this.abortCtrl && this.abortCtrl.abort(), 7000);
        let endpoint = 'histominute';
        let agg = 15;
        if (this.tfMeta.id === '1m') { endpoint = 'histominute'; agg = 1; }
        else if (this.tfMeta.id === '3m') { endpoint = 'histominute'; agg = 3; }
        else if (this.tfMeta.id === '5m') { endpoint = 'histominute'; agg = 5; }
        else if (this.tfMeta.id === '15m') { endpoint = 'histominute'; agg = 15; }
        else if (this.tfMeta.id === '1h') { endpoint = 'histohour'; agg = 1; }
        else if (this.tfMeta.id === '4h') { endpoint = 'histohour'; agg = 4; }
        else if (this.tfMeta.id === '1d') { endpoint = 'histoday'; agg = 1; }
        const url = `https://min-api.cryptocompare.com/data/v2/${endpoint}?fsym=${encodeURIComponent(fsym)}&tsym=USD&limit=200&aggregate=${agg}`;
        const sep = url.includes('?') ? '&' : '?';
        const res = await fetch(`${url}${sep}_t=${Date.now()}`, { signal: this.abortCtrl.signal, cache: 'no-store' });
        clearTimeout(timeoutId);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        const arr = json && json.Data && json.Data.Data;
        if (!Array.isArray(arr) || arr.length < 10) throw new Error('Insufficient data');
        this.candles = arr.map((k) => ({
          time: Number(k.time),
          open: parseFloat(k.open),
          high: parseFloat(k.high),
          low: parseFloat(k.low),
          close: parseFloat(k.close),
          volume: parseFloat(k.volumeto) || 0,
        }));
        this.mode = 'cryptocompare';
        this.onHistory(this.candles, this.symbolMeta, this.tfMeta);
        this.startPricePoll(
          `https://min-api.cryptocompare.com/data/price?fsym=${encodeURIComponent(fsym)}&tsyms=USD`,
          (d) => parseFloat(d.USD),
          liveLabel || 'LIVE CC REST',
          3000
        );
        return true;
      } catch (_) {
        return false;
      }
    }

    async tryConnectBinance() {
      this.onStatus({ state: 'connecting', text: `Connecting ${this.symbolMeta.id}...` });
      try {
        this.abortCtrl = new AbortController();
        const timeoutId = setTimeout(() => this.abortCtrl && this.abortCtrl.abort(), 5000);
        const url = `https://api.binance.com/api/v3/klines?symbol=${this.symbolMeta.id}&interval=${this.tfMeta.id}&limit=260`;
        const sep = url.includes('?') ? '&' : '?';
        const res = await fetch(`${url}${sep}_t=${Date.now()}`, { signal: this.abortCtrl.signal, cache: 'no-store' });
        clearTimeout(timeoutId);

        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const raw = await res.json();
        this.candles = raw.map((k) => ({
          time: Math.floor(k[0] / 1000),
          open: parseFloat(k[1]),
          high: parseFloat(k[2]),
          low: parseFloat(k[3]),
          close: parseFloat(k[4]),
          volume: parseFloat(k[5]),
        }));

        this.mode = 'binance';
        this.onHistory(this.candles, this.symbolMeta, this.tfMeta);
        this.openBinanceWS();
        return true;
      } catch (_) {
        this.startSimulated('SIM FALLBACK (Offline)');
        return false;
      }
    }

    openBinanceWS() {
      const stream = `${this.symbolMeta.id.toLowerCase()}@kline_${this.tfMeta.id}`;
      const ws = new WebSocket(`wss://stream.binance.com:9443/ws/${stream}`);
      this.ws = ws;

      ws.onopen = () => {
        this.onStatus({ state: 'live', text: 'LIVE BINANCE WS' });
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (!msg.k) return;
          const k = msg.k;
          this.applyTick({
            time: Math.floor(k.t / 1000),
            open: parseFloat(k.o),
            high: parseFloat(k.h),
            low: parseFloat(k.l),
            close: parseFloat(k.c),
            volume: parseFloat(k.v),
          });
        } catch (_) {}
      };

      ws.onerror = () => this.onStatus({ state: 'warn', text: 'Binance WS err' });
      ws.onclose = () => {
        if (this.ws === ws && this.mode === 'binance') {
          this.onStatus({ state: 'warn', text: 'WS terputus' });
        }
      };
    }

    async tryConnectTwelveData(apiKey) {
      const tdSym = this.symbolMeta.tdSymbol || this.symbolMeta.id;
      const tdInt = this.tfMeta.tdInterval || '15min';
      this.onStatus({ state: 'connecting', text: `Twelve Data ${tdSym}...` });

      try {
        this.abortCtrl = new AbortController();
        const timeoutId = setTimeout(() => this.abortCtrl && this.abortCtrl.abort(), 7000);
        const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(tdSym)}&interval=${encodeURIComponent(tdInt)}&outputsize=220&timezone=UTC&apikey=${encodeURIComponent(apiKey)}`;
        const sep = url.includes('?') ? '&' : '?';
        const res = await fetch(`${url}${sep}_t=${Date.now()}`, { signal: this.abortCtrl.signal, cache: 'no-store' });
        clearTimeout(timeoutId);

        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (data.status === 'error' || !Array.isArray(data.values) || !data.values.length) {
          throw new Error(data.message || 'Invalid Twelve Data response');
        }

        // Twelve Data returns newest first -> reverse to chronological
        this.candles = data.values
          .slice()
          .reverse()
          .map((v) => {
            const iso = v.datetime.includes('T') ? v.datetime : `${v.datetime.replace(' ', 'T')}Z`;
            const ts = Math.floor(Date.parse(iso) / 1000);
            return {
              time: isFinite(ts) ? ts : Math.floor(Date.now() / 1000),
              open: parseFloat(v.open),
              high: parseFloat(v.high),
              low: parseFloat(v.low),
              close: parseFloat(v.close),
              volume: v.volume ? parseFloat(v.volume) : 0,
            };
          });

        this.mode = 'twelvedata';
        this.onHistory(this.candles, this.symbolMeta, this.tfMeta);
        this.onStatus({ state: 'live', text: `LIVE TD (${tdSym})` });
        this.openTwelveDataWS(apiKey, tdSym);
        return true;
      } catch (err) {
        this.onStatus({ state: 'warn', text: `TD error -> Sim` });
        return false;
      }
    }

    openTwelveDataWS(apiKey, tdSym) {
      try {
        const ws = new WebSocket(`wss://ws.twelvedata.com/v1/quotes/price?apikey=${encodeURIComponent(apiKey)}`);
        this.ws = ws;

        ws.onopen = () => {
          ws.send(JSON.stringify({ action: 'subscribe', params: { symbols: tdSym } }));
          this.onStatus({ state: 'live', text: `LIVE TD WS` });
        };

        ws.onmessage = (evt) => {
          try {
            const msg = JSON.parse(evt.data);
            if (msg.event === 'price' && msg.price != null) {
              const p = parseFloat(msg.price);
              const ts = msg.timestamp ? Number(msg.timestamp) : Math.floor(Date.now() / 1000);
              const bucket = Math.floor(ts / this.tfMeta.sec) * this.tfMeta.sec;
              const last = this.candles[this.candles.length - 1];
              if (!last || bucket > last.time) {
                this.applyTick({ time: bucket, open: p, high: p, low: p, close: p, volume: 0 });
              } else {
                this.applyTick({
                  time: last.time,
                  open: last.open,
                  high: Math.max(last.high, p),
                  low: Math.min(last.low, p),
                  close: p,
                  volume: last.volume,
                });
              }
            }
          } catch (_) {}
        };

        ws.onclose = () => {
          if (this.ws === ws && this.mode === 'twelvedata') {
            this.onStatus({ state: 'warn', text: 'TD WS closed (poll)' });
            this.startTwelveDataPoll(apiKey, tdSym);
          }
        };
      } catch (_) {
        this.startTwelveDataPoll(apiKey, tdSym);
      }
    }

    startTwelveDataPoll(apiKey, tdSym) {
      if (this.pollTimer) clearInterval(this.pollTimer);
      this.pollTimer = setInterval(async () => {
        try {
          const url = `https://api.twelvedata.com/price?symbol=${encodeURIComponent(tdSym)}&apikey=${encodeURIComponent(apiKey)}`;
          const res = await fetch(url);
          const data = await res.json();
          if (data.price != null) {
            const p = parseFloat(data.price);
            const bucket = Math.floor(Date.now() / 1000 / this.tfMeta.sec) * this.tfMeta.sec;
            const last = this.candles[this.candles.length - 1];
            if (!last || bucket > last.time) {
              this.applyTick({ time: bucket, open: p, high: p, low: p, close: p, volume: 0 });
            } else {
              this.applyTick({
                time: last.time,
                open: last.open,
                high: Math.max(last.high, p),
                low: Math.min(last.low, p),
                close: p,
                volume: last.volume,
              });
            }
          }
        } catch (_) {}
      }, 15000); // conservative polling to protect free-tier quota
    }

    async tryConnectWebhook(baseUrl) {
      const cleanBase = baseUrl.replace(/\/+$/, '');
      const url = `${cleanBase}/bars?symbol=${encodeURIComponent(this.symbolMeta.id)}&tf=${encodeURIComponent(this.tfMeta.id)}`;
      this.onStatus({ state: 'connecting', text: 'Checking Webhook...' });
      try {
        this.abortCtrl = new AbortController();
        const timeoutId = setTimeout(() => this.abortCtrl && this.abortCtrl.abort(), 3000);
        const sep = url.includes('?') ? '&' : '?';
        const res = await fetch(`${url}${sep}_t=${Date.now()}`, { signal: this.abortCtrl.signal, cache: 'no-store' });
        clearTimeout(timeoutId);
        if (!res.ok) throw new Error('no webhook');
        const data = await res.json();
        if (!Array.isArray(data.bars) || data.bars.length < 5) throw new Error('few bars');

        this.candles = data.bars;
        this.mode = 'webhook';
        this.onHistory(this.candles, this.symbolMeta, this.tfMeta);
        this.onStatus({ state: 'live', text: 'LIVE TV WEBHOOK' });

        this.pollTimer = setInterval(async () => {
          try {
            const r = await fetch(url);
            const j = await r.json();
            if (Array.isArray(j.bars) && j.bars.length) {
              const lastTime = this.candles.length ? this.candles[this.candles.length - 1].time : -Infinity;
              j.bars.forEach((b) => {
                if (b.time >= lastTime) this.applyTick(b);
              });
            }
          } catch (_) {}
        }, 2000);
        return true;
      } catch (_) {
        return false;
      }
    }

    applyTick(bar) {
      const last = this.candles[this.candles.length - 1];
      let isNew = false;
      if (!last || bar.time > last.time) {
        this.candles.push(bar);
        if (this.candles.length > 420) this.candles.shift();
        isNew = true;
      } else if (bar.time === last.time) {
        this.candles[this.candles.length - 1] = bar;
      }
      this.onTick(bar, isNew, this.candles);
    }

    generateSimHistory(count = 240) {
      const meta = this.symbolMeta;
      const step = this.tfMeta.sec;
      const now = Math.floor(Date.now() / 1000);
      const alignedNow = Math.floor(now / step) * step;
      const candles = [];
      let price = meta.basePrice * (0.985 + Math.random() * 0.03);
      let drift = Math.random() > 0.5 ? 1 : -1;
      let regimeLen = 18;
      let impulseLeft = 0;

      for (let i = count - 1; i >= 0; i--) {
        const time = alignedNow - i * step;
        regimeLen--;
        if (regimeLen <= 0) {
          drift = Math.random() > 0.35 ? -drift : drift;
          regimeLen = 16 + Math.floor(Math.random() * 24);
          if (Math.random() > 0.4) impulseLeft = 3 + Math.floor(Math.random() * 2);
        }

        const isImp = impulseLeft > 0;
        if (isImp) impulseLeft--;

        const vol = meta.vol * (isImp ? 2.1 : 1.0);
        const move = (drift * (isImp ? 0.55 : 0.14) + (Math.random() - 0.5) * 1.1) * price * vol;
        const open = price;
        const close = Math.max(meta.basePrice * 0.5, open + move);
        const bodyHigh = Math.max(open, close);
        const bodyLow = Math.min(open, close);

        const sweepWick = !isImp && Math.random() > 0.86 ? 2.4 : 0.85;
        const high = bodyHigh + Math.random() * price * vol * sweepWick;
        const low = bodyLow - Math.random() * price * vol * sweepWick;

        candles.push({
          time,
          open: this.round(open),
          high: this.round(high),
          low: this.round(low),
          close: this.round(close),
          volume: Math.round(120 + Math.random() * 880 * (isImp ? 2.4 : 1)),
        });

        price = close;
      }

      this.simDrift = drift;
      return candles;
    }

    round(val) {
      const p = Math.pow(10, this.symbolMeta.decimals);
      return Math.round(val * p) / p;
    }

    startSimulated(statusLabel) {
      this.mode = 'sim';
      this.candles = this.generateSimHistory(240);
      this.phaseTicks = 0;
      this.onHistory(this.candles, this.symbolMeta, this.tfMeta);
      this.onStatus({ state: 'sim', text: statusLabel });

      this.simTimer = setInterval(() => {
        const last = this.candles[this.candles.length - 1];
        if (!last) return;
        this.phaseTicks++;

        if (this.phaseTicks >= 10) {
          this.phaseTicks = 0;
          if (Math.random() > 0.88) this.simDrift = -this.simDrift;
          const open = last.close;
          this.applyTick({
            time: last.time + this.tfMeta.sec,
            open,
            high: open,
            low: open,
            close: open,
            volume: Math.round(50 + Math.random() * 150),
          });
          return;
        }

        const vol = this.symbolMeta.vol * 0.24;
        const delta = (this.simDrift * 0.12 + (Math.random() - 0.5) * 1.4) * last.close * vol;
        const nextClose = this.round(Math.max(this.symbolMeta.basePrice * 0.5, last.close + delta));
        this.applyTick({
          time: last.time,
          open: last.open,
          high: Math.max(last.high, nextClose),
          low: Math.min(last.low, nextClose),
          close: nextClose,
          volume: last.volume + Math.round(Math.random() * 45),
        });
      }, 600);
    }
  }

  global.MarketDataFeed = {
    DataFeed,
    SYMBOLS,
    TIMEFRAMES,
    loadConnectorConfig,
    saveConnectorConfig,
  };
})(window);
