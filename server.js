const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname)));

const signals = [];

// Endpoint penerima Webhook otomatis dari TradingView
app.post('/webhook/tradingview', (req, res) => {
  const { symbol = 'XAUUSD', action = 'BUY', price = 0, sl = 0, tp = 0, timeframe = '15' } = req.body || {};

  const balance = Number(process.env.ACCOUNT_BALANCE || 1000);
  const riskPct = Number(process.env.RISK_PERCENT || 1);
  const slDist = Math.abs(Number(price) - Number(sl));
  const slPips = symbol.toUpperCase().includes('XAU') ? slDist * 10 : slDist * 10000;
  const riskUsd = balance * (riskPct / 100);
  const pipValue = symbol.toUpperCase().includes('XAU') ? 1 : 10;
  const lotSize = slPips > 0 ? (riskUsd / (slPips * pipValue)).toFixed(2) : '0.00';

  const entry = {
    time: new Date().toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta' }) + ' WIB',
    symbol,
    action: String(action).toUpperCase(),
    price,
    sl,
    tp,
    timeframe,
    lotSize
  };

  signals.unshift(entry);
  if (signals.length > 50) signals.pop();

  console.log('[ICT ALCHEMIST SIGNAL]', entry);
  res.status(200).json({ ok: true, signal: entry });
});

app.get('/api/signals', (req, res) => {
  res.json(signals);
});

app.listen(PORT, () => {
  console.log(`ICT Alchemist Terminal berjalan di http://localhost:${PORT}`);
});
