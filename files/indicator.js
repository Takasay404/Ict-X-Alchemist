// Mesin analisis: konsep ICT (struktur, FVG, order block, sweep, premium/discount, killzone)
// digabung dengan skor konfluensi "alchemist" (setiap konfirmasi diberi bobot lalu dijumlah).
const Indicator = (() => {
  const SW = 3; // jumlah candle kiri-kanan untuk swing

  function atr(c, n = 14) {
    let s = 0, cnt = 0;
    for (let i = Math.max(1, c.length - n); i < c.length; i++) {
      s += Math.max(c[i].high - c[i].low, Math.abs(c[i].high - c[i - 1].close), Math.abs(c[i].low - c[i - 1].close)); cnt++;
    }
    return cnt ? s / cnt : 0;
  }

  function analyze(c) {
    const out = { events: [], sweeps: [], fvgs: [], obs: [], swingsH: [], swingsL: [], trend: 0, a: atr(c) };
    if (c.length < 30) return out;
    let lastH = null, lastL = null, trend = 0;

    for (let i = 0; i < c.length; i++) {
      const p = i - SW; // pivot yang baru terkonfirmasi
      if (p >= SW) {
        let ph = true, pl = true;
        for (let j = p - SW; j <= p + SW; j++) {
          if (j === p) continue;
          if (c[j].high >= c[p].high) ph = false;
          if (c[j].low <= c[p].low) pl = false;
        }
        if (ph) { lastH = { price: c[p].high, idx: p, broken: false }; out.swingsH.push(lastH); }
        if (pl) { lastL = { price: c[p].low, idx: p, broken: false }; out.swingsL.push(lastL); }
      }
      if (lastH && !lastH.broken && c[i].close > lastH.price) {
        lastH.broken = true;
        const type = trend === -1 ? 'CHoCH' : 'BOS';
        out.events.push({ type, dir: 1, idx: i, price: lastH.price }); trend = 1;
        for (let j = i - 1; j > Math.max(0, i - 15); j--) if (c[j].close < c[j].open) { out.obs.push({ dir: 1, top: c[j].high, bottom: c[j].low, idx: j }); break; }
      }
      if (lastL && !lastL.broken && c[i].close < lastL.price) {
        lastL.broken = true;
        const type = trend === 1 ? 'CHoCH' : 'BOS';
        out.events.push({ type, dir: -1, idx: i, price: lastL.price }); trend = -1;
        for (let j = i - 1; j > Math.max(0, i - 15); j--) if (c[j].close > c[j].open) { out.obs.push({ dir: -1, top: c[j].high, bottom: c[j].low, idx: j }); break; }
      }
      if (i >= 2) {
        const min = out.a * 0.3;
        if (c[i].low - c[i - 2].high > min) out.fvgs.push({ dir: 1, top: c[i].low, bottom: c[i - 2].high, idx: i - 1 });
        if (c[i - 2].low - c[i].high > min) out.fvgs.push({ dir: -1, top: c[i - 2].low, bottom: c[i].high, idx: i - 1 });
      }
    }
    out.trend = trend;

    // Zona yang belum termitigasi
    const mitigated = (z) => { for (let i = z.idx + 2; i < c.length; i++) { if (z.dir === 1 ? c[i].close < z.bottom : c[i].close > z.top) return true; } return false; };
    out.fvgs = out.fvgs.filter(z => !mitigated(z)).slice(-6);
    out.obs = out.obs.filter(z => !mitigated(z)).slice(-4);

    // Liquidity sweep: wick menembus swing sebelumnya tapi close kembali
    const from = c.length - 6;
    for (let i = from; i < c.length; i++) {
      for (const s of out.swingsH.slice(-6)) if (s.idx < i - SW && c[i].high > s.price && c[i].close < s.price) out.sweeps.push({ dir: -1, idx: i, price: s.price });
      for (const s of out.swingsL.slice(-6)) if (s.idx < i - SW && c[i].low < s.price && c[i].close > s.price) out.sweeps.push({ dir: 1, idx: i, price: s.price });
    }
    return out;
  }

  function killzone(ts) {
    const h = new Date(ts * 1000).getUTCHours();
    if (h >= 7 && h < 10) return 'London';
    if (h >= 12 && h < 15) return 'New York';
    return null;
  }

  // Skor konfluensi: tiap faktor punya bobot, total maksimum 10 per arah.
  function score(c, r) {
    const last = c[c.length - 1], px = last.close;
    const hi = r.swingsH.length ? r.swingsH[r.swingsH.length - 1].price : null;
    const lo = r.swingsL.length ? r.swingsL[r.swingsL.length - 1].price : null;
    const eq = hi && lo ? (hi + lo) / 2 : null;
    const kz = killzone(last.time);
    const recentEvt = r.events.length ? r.events[r.events.length - 1] : null;
    const checks = (dir) => [
      ['Struktur searah', 2, r.trend === dir],
      ['CHoCH/BOS terbaru', 1, !!recentEvt && recentEvt.dir === dir && c.length - 1 - recentEvt.idx <= 20],
      [dir === 1 ? 'Zona discount' : 'Zona premium', 1, eq !== null && (dir === 1 ? px < eq : px > eq)],
      ['Di dalam FVG', 1, r.fvgs.some(z => z.dir === dir && px <= z.top && px >= z.bottom)],
      ['Di dalam order block', 2, r.obs.some(z => z.dir === dir && px <= z.top * 1.0005 && px >= z.bottom * 0.9995)],
      ['Liquidity sweep', 2, r.sweeps.some(s => s.dir === dir)],
      ['Killzone' + (kz ? ' ' + kz : ''), 1, !!kz],
    ];
    const total = (a) => a.reduce((s, x) => s + (x[2] ? x[1] : 0), 0);
    const L = checks(1), S = checks(-1);
    const sl = total(L), ss = total(S);
    let signal = null;
    const dir = sl >= 6 && sl > ss + 1 ? 1 : ss >= 6 && ss > sl + 1 ? -1 : 0;
    if (dir) {
      const risk = Math.max(r.a * 1.5, px * 0.001);
      signal = { dir, entry: px, sl: px - dir * risk, tp1: px + dir * risk * 2, tp2: px + dir * risk * 3 };
    }
    return { long: sl, short: ss, checksL: L, checksS: S, signal, kz, eq };
  }

  return { analyze, score };
})();
