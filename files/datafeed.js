// Data realtime dari Binance: REST untuk riwayat, WebSocket untuk candle live.
const Datafeed = (() => {
  let ws = null, retry = null, active = null;
  const map = k => ({ time: Math.floor(k[0] / 1000), open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] });

  async function history(symbol, tf, limit = 500) {
    const r = await fetch(`https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=${tf}&limit=${limit}`);
    if (!r.ok) throw new Error('Gagal memuat data (' + r.status + ')');
    return (await r.json()).map(map);
  }

  function open() {
    const { symbol, tf, onCandle, onStatus } = active;
    ws = new WebSocket(`wss://stream.binance.com:9443/ws/${symbol.toLowerCase()}@kline_${tf}`);
    ws.onopen = () => onStatus(true);
    ws.onclose = () => { onStatus(false); retry = setTimeout(() => active && open(), 3000); };
    ws.onmessage = e => {
      const k = JSON.parse(e.data).k;
      onCandle({ time: Math.floor(k.t / 1000), open: +k.o, high: +k.h, low: +k.l, close: +k.c, volume: +k.v }, k.x);
    };
  }

  function subscribe(symbol, tf, onCandle, onStatus) { unsubscribe(); active = { symbol, tf, onCandle, onStatus }; open(); }
  function unsubscribe() {
    active = null; clearTimeout(retry);
    if (ws) { ws.onclose = null; ws.close(); ws = null; }
  }
  return { history, subscribe, unsubscribe };
})();
