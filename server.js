/* ============================================================================
 * ICT x Alchemist — All-in-One App Server (Zero Dependency)
 * Melayani:
 *   - Aplikasi Grafik Real-Time : http://localhost:8080
 *   - TradingView Webhook POST  : http://localhost:8080/webhook
 *   - TradingView Bars GET      : http://localhost:8080/bars?symbol=XAUUSD&tf=15m
 * ============================================================================ */

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const url = require('url');

const PORT = 8080;
const ROOT = __dirname;
const MAX_BODY_BYTES = 1024 * 1024; // 1 MB limit
const store = new Map();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function getKey(sym, tf) {
  return `${String(sym || 'XAUUSD').toUpperCase().replace(/[^A-Z0-9]/g, '')}:${String(tf || '15m').toLowerCase()}`;
}

function upsertBar(key, bar) {
  if (!store.has(key)) store.set(key, []);
  const arr = store.get(key);
  const last = arr[arr.length - 1];
  if (!last || bar.time > last.time) {
    arr.push(bar);
    if (arr.length > 400) arr.shift();
  } else if (bar.time === last.time) {
    arr[arr.length - 1] = bar;
  }
}

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const parsed = url.parse(req.url, true);

  // TradingView Webhook Endpoint
  if (req.method === 'POST' && parsed.pathname === '/webhook') {
    let body = '';
    let aborted = false;
    req.on('data', (chunk) => {
      if (aborted) return;
      body += chunk;
      if (Buffer.byteLength(body) > MAX_BODY_BYTES) {
        aborted = true;
        res.writeHead(413, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Payload too large' }));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (aborted) return;
      try {
        const data = JSON.parse(body);
        const key = getKey(data.symbol, data.tf);
        const rawTime = Number(data.time) || Date.now();
        const unixSec = rawTime > 1e12 ? Math.floor(rawTime / 1000) : Math.floor(rawTime);
        const bar = {
          time: unixSec,
          open: Number(data.open),
          high: Number(data.high),
          low: Number(data.low),
          close: Number(data.close),
          volume: Number(data.volume) || 0,
        };
        if ([bar.open, bar.high, bar.low, bar.close].some((n) => !Number.isFinite(n))) {
          throw new Error('Invalid OHLC values');
        }
        upsertBar(key, bar);
        console.log(`[WEBHOOK] ${key} C=${bar.close} (${store.get(key).length} bars)`);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, key, count: store.get(key).length }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: err.message }));
      }
    });
    return;
  }

  // Webhook Bars Read Endpoint
  if (req.method === 'GET' && parsed.pathname === '/bars') {
    const key = getKey(parsed.query.symbol, parsed.query.tf);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ key, bars: store.get(key) || [] }));
    return;
  }

  // Google Antigravity Local Proxy / Gateway Endpoint (Gemini-compatible)
  if (req.method === 'POST' && parsed.pathname === '/api/ai') {
    let body = '';
    let aborted = false;
    req.on('data', (chunk) => {
      if (aborted) return;
      body += chunk;
      if (Buffer.byteLength(body) > MAX_BODY_BYTES) {
        aborted = true;
        res.writeHead(413, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Payload too large' }));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (aborted) return;
      try {
        const { baseUrl, apiKey, model, prompt } = JSON.parse(body || '{}');
        if (!prompt) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'prompt required' }));
          return;
        }
        const cleanKey = apiKey ? String(apiKey).trim() : '';
        const isDirectGemini = /^AIza/i.test(cleanKey);
        const safeModel = encodeURIComponent(model || 'gemini-helium');
        const rawBase = String(baseUrl || 'http://127.0.0.1:8045').trim().replace(/\/+$/, '');
        let target;
        try {
          target = isDirectGemini
            ? new URL(`https://generativelanguage.googleapis.com/v1beta/models/${safeModel}:generateContent?key=${encodeURIComponent(cleanKey)}`)
            : new URL(`${rawBase}/v1beta/models/${safeModel}:generateContent`);
          if (target.protocol !== 'http:' && target.protocol !== 'https:') {
            throw new Error('Protocol harus http:// atau https://');
          }
        } catch (uErr) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: `Base URL AI Takasay tidak valid: ${uErr.message}` }));
          return;
        }

        const payload = JSON.stringify({
          contents: [{ parts: [{ text: String(prompt) }] }],
          generationConfig: { temperature: 0.35, maxOutputTokens: 2048 },
        });

        const headers = {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
        };
        if (!isDirectGemini && cleanKey) {
          headers['Authorization'] = `Bearer ${cleanKey}`;
        }

        const client = target.protocol === 'https:' ? https : http;
        const proxyReq = client.request(
          {
            hostname: target.hostname,
            port: target.port || (target.protocol === 'https:' ? 443 : 80),
            path: `${target.pathname}${target.search}`,
            method: 'POST',
            headers,
          },
          (proxyRes) => {
            let resp = '';
            proxyRes.on('data', (c) => (resp += c));
            proxyRes.on('end', () => {
              try {
                const json = JSON.parse(resp);
                if (proxyRes.statusCode >= 400) {
                  res.writeHead(proxyRes.statusCode, { 'Content-Type': 'application/json' });
                  res.end(JSON.stringify({ error: (json.error && json.error.message) || json.message || `HTTP ${proxyRes.statusCode}` }));
                  return;
                }
                const parts = json?.candidates?.[0]?.content?.parts || [];
                const text = parts
                  .filter((p) => !p.thought && typeof p.text === 'string')
                  .map((p) => p.text)
                  .join('\n')
                  .trim();
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ text }));
              } catch (e) {
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: e.message }));
              }
            });
          }
        );

        proxyReq.on('error', (err) => {
          res.writeHead(502, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: `Gagal terhubung ke Antigravity (${rawBase}): ${err.message}` }));
        });
        proxyReq.write(payload);
        proxyReq.end();
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  // Static Files
  let reqPath;
  try {
    reqPath = decodeURIComponent(parsed.pathname === '/' ? '/index.html' : parsed.pathname);
  } catch (_) {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }
  if (reqPath.includes('\0')) {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }
  const safePath = path.resolve(ROOT, '.' + reqPath);
  if (safePath !== ROOT && !safePath.startsWith(ROOT + path.sep)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(safePath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(safePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(content);
  });
});

function startServer(port = PORT) {
  return new Promise((resolve, reject) => {
    const onError = (err) => {
      server.removeListener('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.removeListener('error', onError);
      const addr = server.address();
      const activePort = addr && typeof addr === 'object' ? addr.port : port;
      console.log('');
      console.log('======================================================');
      console.log('  ICT x ALCHEMIST — Real-Time Chart App AKTIF');
      console.log(`  Buka di browser : http://localhost:${activePort}`);
      console.log(`  Webhook TV      : POST http://localhost:${activePort}/webhook`);
      console.log('======================================================');
      console.log('');
      resolve(server);
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, '127.0.0.1');
  });
}

if (require.main === module) {
  startServer(PORT);
} else {
  module.exports = { startServer, server, PORT };
}
