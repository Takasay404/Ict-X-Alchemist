# ICT Alchemist Terminal (Siap Upload ke GitHub)

Aplikasi web bergaya **TradingView** yang sudah terintegrasi dengan kalkulator lot **ICT Alchemist**, checklist SOP 4 langkah, detektor sesi Killzone WIB, serta backend **Webhook Receiver** untuk menerima sinyal otomatis dari TradingView Alert.

## Struktur File
- `index.html` — Antarmuka utama aplikasi (TradingView Widget + Kalkulator Lot + SOP + Tabel Sinyal).
- `server.js` — Server Express.js untuk menerima POST JSON dari TradingView (`/webhook/tradingview`).
- `package.json` — Konfigurasi dependensi Node.js.
- `tradingview/ict_alchemist_auto_connect.pine` — Skrip indikator Pine Script v5 untuk dipasang di TradingView.

## Cara Upload ke GitHub
1. Buat repository baru di GitHub (misal: `ict-alchemist-terminal`).
2. Ekstrak file ZIP ini, lalu upload semua file di dalamnya ke repository tersebut (bisa lewat tombol **Add file -> Upload files** atau `git push`).

## Cara Menjalankan di Lokal / Hosting
```bash
npm install
npm start
```
Lalu buka `http://localhost:3000`. Jika di-deploy ke **Render / Railway / VPS**, gunakan URL publiknya untuk Webhook TradingView:
`https://domain-aplikasimu.com/webhook/tradingview`
