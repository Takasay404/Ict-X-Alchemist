# ICT × Alchemist — AI Ultra (Android APK & Web)

Aplikasi grafik trading **real-time** berbasis **ICT × Alchemist (MSNR + Liquidity Sweep + MSS + Displacement + FVG/OB + Killzone)** dengan **Mode Multi-Timeframe (`H1 + M15`)**, konektor data live **Forex/Emas**, dan **AI Ultra Analyst** (Lokal + Google Antigravity Proxy).

Dikemas dengan **Capacitor + GitHub Actions** sehingga otomatis ter-build menjadi file instalasi **Android (`.apk`)**.

## Fitur Utama
- **Indikator ICT × Alchemist Otomatis:** MSNR Key Levels (`Fresh ★`), FVG + 50% CE, Order Block, MSS/BOS, BSL/SSL/EQH/EQL, Liquidity Sweeps, Premium/Discount + Equilibrium + OTE, Killzones & Silver Bullet (WIB/UTC), dan Setup Box (Entry/SL/TP1/TP2).
- **Mode Multi-Timeframe (MTF):** Panel **HTF (`D1/H4/H1`) + LTF (`M15/M5/M1`)** dengan indikator *HTF Bias Alignment*.
- **Data Live Multi-Sumber:**
  - Crypto & Gold Proxy (`BTCUSDT`, `ETHUSDT`, `PAXGUSDT`, `SOLUSDT`) live via **Binance WebSocket** tanpa API key.
  - Forex, Emas & Indeks (`XAU/USD`, `EUR/USD`, `GBP/USD`, `USD/JPY`, `NAS100`) live via **Twelve Data API Key** atau **TradingView Webhook Bridge**.
  - Fallback **Simulated Live Market** otomatis saat offline.
- **AI Ultra Analyst:**
  - **Lokal (Gratis & Real-Time):** Grade setup (`A+ / A / B / C`), Skor Konfluensi (%), Verdict (`STRONG BUY/SELL/WAIT`), alasan, peringatan risiko, & rencana eksekusi.
  - **Google Antigravity Proxy (Opsional):** Hubungkan ke Antigravity Manager (default `http://127.0.0.1:8045`, endpoint `/v1beta/models/...:generateContent`) di ikon `⚙`. Jika dipakai dari HP Android, ganti `127.0.0.1` dengan IP LAN PC yang menjalankan Antigravity (mis. `http://192.168.1.10:8045`).

## Cara Build APK Android di GitHub Actions
1. Upload seluruh **isi** folder `Ict-X-Alchemist-main/` ke root repository GitHub (pastikan `package.json`, `capacitor.config.json`, dan `.github/workflows/main.yml` berada di root).
2. Buka tab **Actions** → pilih **Build Android APK (ICT x Alchemist AI Ultra)**.
3. Tunggu hingga proses selesai (centang hijau).
4. Scroll ke bawah ke bagian **Artifacts**, lalu download **`ICT-Alchemist-Android-APK`**.
5. Ekstrak file zip artifact tersebut, lalu install **`app-debug.apk`** di HP Android kamu.

## Cara Menjalankan Lokal di PC
- **Windows 1-klik:** Double-click `START-ICT-ALCHEMIST.bat` (membuka `http://localhost:8080`).
- **Node.js:** `npm start` atau `node server.js`.
