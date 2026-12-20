/* ============================================================================
 * ICT x Alchemist — AI Ultra Engine
 *  1) Local Quantitative AI Ultra Scorer (Instant, Offline, Real-Time)
 *     - Grades setup A+ / A / B / C, Win Probability Estimate (%),
 *       Narrative Summary, Risk Warnings, and Invalidation Plan.
 *  2) Optional Cloud Gemini AI Ultra Analyst (user supplies own Gemini API key)
 *     - Uses local server proxy POST /api/ai when running via server.js,
 *       or direct Gemini REST API if opened as file://.
 * ============================================================================ */

(function (global) {
  'use strict';

  const AI_STORAGE_KEY = 'ict_alchemist_ai_ultra_v1';
  const DEFAULT_ANTIGRAVITY_URL = 'http://127.0.0.1:8045';

  function loadAIConfig() {
    try {
      const raw = localStorage.getItem(AI_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          baseUrl: (parsed.baseUrl || DEFAULT_ANTIGRAVITY_URL).trim(),
          apiKey: (parsed.apiKey != null ? parsed.apiKey : parsed.geminiKey || '').trim(),
          model: (parsed.model || 'gemini-helium').trim(),
        };
      }
    } catch (_) {}
    return {
      baseUrl: DEFAULT_ANTIGRAVITY_URL,
      apiKey: '',
      model: 'gemini-helium',
    };
  }

  function saveAIConfig(cfg) {
    try {
      localStorage.setItem(AI_STORAGE_KEY, JSON.stringify(cfg));
    } catch (_) {}
  }

  function overlap(aTop, aBot, bTop, bBot) {
    return Math.min(aTop, bTop) >= Math.max(aBot, bBot);
  }

  /**
   * Local AI Ultra Deep Confluence Analysis (0 extra latency)
   */
  function analyzeLocal({ candles, analysis, htfAnalysis, symbolMeta, tfMeta, htfTfMeta }) {
    if (!candles || !candles.length || !analysis || !analysis.setup) {
      return null;
    }

    const setup = analysis.setup;
    const last = candles[candles.length - 1];
    const price = last.close;
    const atr = analysis.atr || 1e-6;
    const range = analysis.range;
    const wantBull = setup.direction === 'BUY';
    const hasDir = setup.direction === 'BUY' || setup.direction === 'SELL';

    let pts = 0;
    const maxPts = 100;
    const reasons = [];
    const warnings = [];

    // 1. Structure & Bias (20 pts)
    if (analysis.trend !== 'neutral') {
      pts += 14;
      reasons.push(`Struktur LTF ${analysis.trend.toUpperCase()} terkonfirmasi.`);
    } else {
      warnings.push('Struktur LTF masih netral/ranging (potensi chop).');
    }

    // 2. HTF Alignment (18 pts)
    if (htfAnalysis) {
      if (htfAnalysis.trend !== 'neutral' && htfAnalysis.trend === analysis.trend) {
        pts += 18;
        reasons.push(`Searah dengan bias HTF ${htfTfMeta ? htfTfMeta.label : 'H1'} (${htfAnalysis.trend.toUpperCase()}).`);
      } else if (htfAnalysis.trend !== 'neutral' && analysis.trend !== 'neutral') {
        pts -= 8;
        warnings.push(`Counter-trend terhadap HTF ${htfTfMeta ? htfTfMeta.label : 'H1'} (${htfAnalysis.trend.toUpperCase()}). Kurangi risiko!`);
      }
    } else {
      pts += 6; // neutral bonus when single-TF mode
    }

    // 3. Dealing Range & OTE (14 pts)
    if (range && hasDir) {
      const inCorrectZone = wantBull ? range.zone === 'DISCOUNT' : range.zone === 'PREMIUM';
      if (inCorrectZone) {
        pts += 9;
        const inOte = wantBull
          ? price <= range.bullOteTop && price >= range.bullOteBot
          : price >= range.bearOteBot && price <= range.bearOteTop;
        if (inOte) {
          pts += 5;
          reasons.push('Harga berada tepat di zona OTE (Fib 0.618–0.786).');
        } else {
          reasons.push(`Harga berada di zona ${range.zone} (${range.pct.toFixed(0)}%).`);
        }
      } else {
        warnings.push(`Harga di zona ${range.zone} — kurang ideal untuk ${setup.direction}.`);
      }
    }

    // 4. Liquidity Sweep Quality (16 pts)
    const lastSweep = analysis.sweeps[analysis.sweeps.length - 1];
    const freshSweep = lastSweep && candles.length - 1 - lastSweep.index <= 22;
    if (freshSweep && hasDir && ((wantBull && lastSweep.type === 'SSL') || (!wantBull && lastSweep.type === 'BSL'))) {
      const sc = candles[lastSweep.index];
      const rangeBar = Math.max(sc.high - sc.low, 1e-8);
      const wick = wantBull ? Math.min(sc.open, sc.close) - sc.low : sc.high - Math.max(sc.open, sc.close);
      const wickRatio = wick / rangeBar;
      pts += wickRatio >= 0.45 ? 16 : 11;
      reasons.push(`Likuiditas ${lastSweep.type} baru di-sweep (${(wickRatio * 100).toFixed(0)}% rejection wick).`);
    } else {
      warnings.push('Belum ada Liquidity Sweep segar sesuai arah.');
    }

    // 5. Confluence Stack: FVG + OB + MSNR (16 pts)
    const alignedFVGs = analysis.fvgs.filter((f) => (wantBull ? f.direction === 'bullish' : f.direction === 'bearish'));
    const alignedOBs = analysis.obs.filter((o) => (wantBull ? o.direction === 'bullish' : o.direction === 'bearish'));
    const alignedMSNR = analysis.msnr.filter((m) => (wantBull ? m.kind === 'S' : m.kind === 'R'));

    let hasOverlap = false;
    for (const f of alignedFVGs) {
      for (const o of alignedOBs) {
        if (overlap(f.top, f.bottom, o.top, o.bottom)) hasOverlap = true;
      }
    }
    if (alignedFVGs.length) pts += 6;
    if (alignedOBs.length) pts += 5;
    if (alignedMSNR.length) pts += 3;
    if (hasOverlap) {
      pts += 5;
      reasons.push('Konfluensi tinggi: FVG berhimpitan dengan Order Block!');
    }

    // 6. Alchemist Pattern Fusion (QML / V-A / EG) & EMA 21/50 Trend Filter
    if (hasDir && setup.alchemistTag && setup.alchemistTag !== '—') {
      pts += 10;
      reasons.push(`Konfirmasi Alchemist: ${setup.alchemistTag}.`);
    }
    if (hasDir && analysis.emaTrend && analysis.emaTrend !== 'neutral') {
      const emaOk = wantBull ? analysis.emaTrend === 'bullish' : analysis.emaTrend === 'bearish';
      if (emaOk) {
        pts += 8;
        reasons.push(`Momentum EMA 21/50 searah (${analysis.emaTrend.toUpperCase()}).`);
      } else {
        pts -= 6;
        warnings.push(`Melawan tren EMA 21/50 (${analysis.emaTrend.toUpperCase()}).`);
      }
    }

    // 7. Killzone & R:R (14 pts)
    const kz = analysis.currentKillzone;
    if (kz && kz.id !== 'asian') {
      pts += kz.id === 'ny_sb' ? 8 : 5;
      reasons.push(`Sesi aktif: ${kz.name}.`);
    } else {
      warnings.push('Di luar Killzone utama — perhatikan spread.');
    }
    const bestRR = setup.rr3 || setup.rr2 || 0;
    if (bestRR >= 3.0) {
      pts += 6;
      reasons.push(`Potensi R:R optimal hingga 1:${bestRR.toFixed(1)}.`);
    } else if (setup.rr2 >= 2.0) {
      pts += 4;
    } else {
      warnings.push(`R:R kurang dari 1:2.`);
    }

    const score = Math.max(5, Math.min(98, Math.round((pts / maxPts) * 100)));
    let grade = 'C';
    if (score >= 82) grade = 'A+';
    else if (score >= 68) grade = 'A';
    else if (score >= 52) grade = 'B';

    let verdict = 'WAIT';
    if (hasDir && score >= 75) verdict = `STRONG ${setup.direction}`;
    else if (hasDir && score >= 58) verdict = setup.direction;

    const decimals = symbolMeta && symbolMeta.decimals != null ? symbolMeta.decimals : 2;
    const fmt = (v) => (isFinite(v) ? v.toFixed(decimals) : '—');
    const invalidation = !hasDir
      ? 'Menunggu konfirmasi arah (bias/MSS) sebelum menentukan level invalidasi.'
      : wantBull
        ? `Close body di bawah ${fmt(setup.sl)} membatalkan skenario BUY.`
        : `Close body di atas ${fmt(setup.sl)} membatalkan skenario SELL.`;

    return {
      verdict,
      grade,
      score,
      reasons: reasons.slice(0, 4),
      warnings: warnings.slice(0, 3),
      invalidation,
      plan:
        verdict === 'WAIT'
          ? hasDir
            ? `Tahan entry dulu. Tunggu konfluensi sweep + MSS + FVG di zona ${wantBull ? 'Discount' : 'Premium'} (${tfMeta.label}).`
            : `Tahan entry dulu. Struktur ${tfMeta.label} masih netral — tunggu sweep likuiditas + MSS + FVG.`
          : `${verdict}: Entry ${fmt(setup.entry)} · SL ${fmt(setup.sl)} · TP1 ${fmt(setup.tp1)} · TP2 ${fmt(setup.tp2)} · TP3 ${fmt(setup.tp3)}.`,
    };
  }

  /**
   * Build structured prompt snapshot for Gemini Cloud AI Ultra
   */
  function buildSnapshotPrompt({ candles, analysis, htfAnalysis, symbolMeta, tfMeta, htfTfMeta, question }) {
    const setup = analysis.setup;
    const decimals = symbolMeta.decimals != null ? symbolMeta.decimals : 2;
    const fmt = (v) => (v != null && isFinite(v) ? Number(v).toFixed(decimals) : 'N/A');
    const recent = candles.slice(-15).map((c) => `O:${fmt(c.open)} H:${fmt(c.high)} L:${fmt(c.low)} C:${fmt(c.close)}`);

    const summary = {
      pair: symbolMeta.id,
      timeframe: tfMeta.label,
      htf_timeframe: htfAnalysis && htfTfMeta ? htfTfMeta.label : 'not_enabled',
      htf_bias: htfAnalysis ? htfAnalysis.trend : 'unknown',
      ltf_bias: analysis.trend,
      ema21_ema50_trend: analysis.emaTrend || 'neutral',
      alchemist_patterns: setup.alchemistTag || 'none',
      tp1: fmt(setup.tp1),
      tp2: fmt(setup.tp2),
      tp3: fmt(setup.tp3),
      last_price: fmt(candles[candles.length - 1].close),
      session: analysis.currentKillzone ? analysis.currentKillzone.name : 'Off-Session',
      dealing_range: analysis.range ? `${analysis.range.zone} (${analysis.range.pct.toFixed(1)}%, EQ=${fmt(analysis.range.eq)})` : 'N/A',
      msnr_levels: analysis.msnr.slice(0, 5).map((l) => `${l.kind}${l.fresh ? '*' : ''}@${fmt(l.price)}`),
      fvgs: analysis.fvgs.slice(-4).map((f) => `${f.direction}[${fmt(f.bottom)}-${fmt(f.top)}]`),
      order_blocks: analysis.obs.slice(-3).map((o) => `${o.direction}[${fmt(o.bottom)}-${fmt(o.top)}]`),
      sweeps: analysis.sweeps.slice(-3).map((s) => `${s.label}@${fmt(s.level)}`),
      structure_events: analysis.structureEvents.slice(-4).map((e) => `${e.direction}_${e.type}@${fmt(e.price)}`),
      setup_action: setup ? setup.action : 'WAIT',
      setup_score: setup ? `${setup.score}%` : '0%',
      entry: setup ? fmt(setup.entry) : 'N/A',
      sl: setup ? fmt(setup.sl) : 'N/A',
      tp1: setup ? fmt(setup.tp1) : 'N/A',
      tp2: setup ? fmt(setup.tp2) : 'N/A',
      rr2: setup ? setup.rr2.toFixed(2) : 'N/A',
      last_15_candles: recent,
    };

    const userQ = question && question.trim()
      ? question.trim()
      : 'Berikan analisis tajam ICT x Alchemist untuk kondisi pasar saat ini: validitas setup, konfluensi terbaik, risiko utama, dan rencana eksekusi singkat.';

    return [
      'Kamu adalah analis trading institusional ahli metode ICT x Alchemist (MSNR + Liquidity Sweep + MSS + Displacement + FVG/OB + Killzone).',
      'Jawab dalam Bahasa Indonesia yang ringkas, objektif, terstruktur dengan poin pendek (maksimal 180 kata). Jangan berjanji profit pasti.',
      `DATA PASAR REAL-TIME:\n${JSON.stringify(summary, null, 2)}`,
      `PERTANYAAN USER: ${userQ}`,
    ].join('\n\n');
  }

  /**
   * Call Google Antigravity Manager / local proxy (Gemini-compatible endpoint)
   */
  async function askAntigravity(params) {
    const cfg = loadAIConfig();
    const baseUrl = (cfg.baseUrl || DEFAULT_ANTIGRAVITY_URL).trim().replace(/\/+$/, '');
    const apiKey = (cfg.apiKey || '').trim();
    const model = (cfg.model || 'gemini-helium').trim();
    const prompt = buildSnapshotPrompt(params);

    // 1) Try local server proxy (/api/ai) first when served over http(s)
    if (window.location.protocol.startsWith('http')) {
      try {
        const res = await fetch('/api/ai', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ baseUrl, apiKey, model, prompt }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          if (data.text) return data.text;
          if (data.error) throw new Error(data.error);
          throw new Error('Respon AI Takasay kosong.');
        }
        if (res.status !== 404) {
          throw new Error(data.error || `Proxy HTTP ${res.status}`);
        }
      } catch (err) {
        if (err.message && !err.message.includes('Failed to fetch')) throw err;
      }
    }

    // 2) Direct Gemini API (for AIza... keys) or Antigravity Manager fallback
    const isDirectGemini = /^AIza/i.test(apiKey);
    const headers = { 'Content-Type': 'application/json' };
    let url;
    if (isDirectGemini) {
      url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    } else {
      if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;
      url = `${baseUrl}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    }
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.35, maxOutputTokens: 2048 },
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((json.error && json.error.message) || json.message || `AI Takasay HTTP ${res.status}`);
    }
    const parts = json?.candidates?.[0]?.content?.parts || [];
    const text = parts
      .filter((p) => !p.thought && typeof p.text === 'string')
      .map((p) => p.text)
      .join('\n')
      .trim();
    if (!text) throw new Error('Respon AI Takasay kosong.');
    return text;
  }

  global.AIUltra = {
    analyzeLocal,
    askAntigravity,
    askGemini: askAntigravity,
    loadAIConfig,
    saveAIConfig,
    DEFAULT_ANTIGRAVITY_URL,
  };
})(window);
