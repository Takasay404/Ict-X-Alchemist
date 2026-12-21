/* ============================================================================
 * ICT x Alchemist — Main Application Controller
 * Supports: Single Chart & Side-by-Side MTF (HTF + LTF), Twelve Data Live
 *           Forex/Gold Connector, TradingView Webhook Bridge
 * ============================================================================ */

(function () {
  'use strict';

  const { DataFeed, SYMBOLS, TIMEFRAMES, loadConnectorConfig, saveConnectorConfig } = window.MarketDataFeed;
  const ICTChart = window.ICTChart;
  const ICTAlchemist = window.ICTAlchemist;
  const AIUltra = window.AIUltra;

  // DOM References
  const symbolSelect = document.getElementById('symbolSelect');
  const tfSelect = document.getElementById('tfSelect');
  const tvToggle = document.getElementById('tvToggle');
  const tvPane = document.getElementById('tvPane');
  const tvWidgetContainer = document.getElementById('tvWidgetContainer');
  const primaryPane = document.getElementById('primaryPane');
  const mtfToggle = document.getElementById('mtfToggle');
  const htfPane = document.getElementById('htfPane');
  const htfSelect = document.getElementById('htfSelect');
  const htfOHLC = document.getElementById('htfOHLC');
  const htfBiasBadge = document.getElementById('htfBiasBadge');
  const mtfAlignBadge = document.getElementById('mtfAlignBadge');

  const connectorBtn = document.getElementById('connectorBtn');
  const connectorModal = document.getElementById('connectorModal');
  const closeModalBtn = document.getElementById('closeModalBtn');
  const saveConnectorBtn = document.getElementById('saveConnectorBtn');
  const clearConnectorBtn = document.getElementById('clearConnectorBtn');
  const tdKeyInput = document.getElementById('tdKeyInput');
  const useWebhookInput = document.getElementById('useWebhookInput');
  const webhookUrlInput = document.getElementById('webhookUrlInput');

  const feedBadge = document.getElementById('feedBadge');
  const feedText = document.getElementById('feedText');
  const tzToggle = document.getElementById('tzToggle');
  const soundToggle = document.getElementById('soundToggle');
  const resetViewBtn = document.getElementById('resetViewBtn');
  const zoomInBtn = document.getElementById('zoomInBtn');
  const zoomOutBtn = document.getElementById('zoomOutBtn');
  const layerBar = document.getElementById('layerBar');
  const presetGroup = document.getElementById('presetGroup');
  const snrList = document.getElementById('snrList');
  const snrCount = document.getElementById('snrCount');
  const swingLenInput = document.getElementById('swingLenInput');
  const freshMsnrInput = document.getElementById('freshMsnrInput');
  const hudSymbol = document.getElementById('hudSymbol');
  const hudOHLC = document.getElementById('hudOHLC');
  const hudSession = document.getElementById('hudSession');

  const signalBadge = document.getElementById('signalBadge');
  const signalScore = document.getElementById('signalScore');
  const poiLabel = document.getElementById('poiLabel');
  const rrLabel = document.getElementById('rrLabel');
  const valEntry = document.getElementById('valEntry');
  const valSL = document.getElementById('valSL');
  const valTP1 = document.getElementById('valTP1');
  const valTP2 = document.getElementById('valTP2');
  const valTP3 = document.getElementById('valTP3');

  const stBias = document.getElementById('stBias');
  const stZone = document.getElementById('stZone');
  const stDol = document.getElementById('stDol');
  const stSession = document.getElementById('stSession');
  const stSummary = document.getElementById('stSummary');
  const checkCount = document.getElementById('checkCount');
  const checklistEl = document.getElementById('checklistEl');

  const balInput = document.getElementById('balInput');
  const riskPctInput = document.getElementById('riskPctInput');
  const riskUsd = document.getElementById('riskUsd');
  const posSize = document.getElementById('posSize');
  const profitTp1 = document.getElementById('profitTp1');
  const profitTp2 = document.getElementById('profitTp2');
  const lotUnitTag = document.getElementById('lotUnitTag');
  const settingsBtn = document.getElementById('settingsBtn');
  const settingsModal = document.getElementById('settingsModal');
  const closeSettingsBtn = document.getElementById('closeSettingsBtn');
  const eventLogEl = document.getElementById('eventLog');

  // AI Ultra DOM
  const aiGrade = document.getElementById('aiGrade');
  const aiVerdict = document.getElementById('aiVerdict');
  const aiProb = document.getElementById('aiProb');
  const aiPlan = document.getElementById('aiPlan');
  const aiBullets = document.getElementById('aiBullets');
  const aiQuestionInput = document.getElementById('aiQuestionInput');
  const aiAskBtn = document.getElementById('aiAskBtn');
  const aiCloudResp = document.getElementById('aiCloudResp');
  const aiCfgBtn = document.getElementById('aiCfgBtn');
  const aiModal = document.getElementById('aiModal');
  const closeAiModalBtn = document.getElementById('closeAiModalBtn');
  const agBaseUrlInput = document.getElementById('agBaseUrlInput');
  const geminiKeyInput = document.getElementById('geminiKeyInput');
  const geminiModelSelect = document.getElementById('geminiModelSelect');
  const saveAiBtn = document.getElementById('saveAiBtn');
  const clearAiBtn = document.getElementById('clearAiBtn');

  // App State
  let currentSymbol = SYMBOLS[0].id;
  let currentTf = '15m';
  let htfTf = '1h';
  let mtfEnabled = false;
  let tvMode = true;
  let tvScriptLoading = null;

  let currentCandles = [];
  let currentAnalysis = null;
  let currentMeta = SYMBOLS[0];
  let currentTfMeta = TIMEFRAMES[3];

  let htfCandles = [];
  let htfAnalysis = null;
  let htfTfMeta = TIMEFRAMES[4];

  let soundEnabled = false;
  let lastSignalKey = '';
  let lastLogFingerprint = '';
  const eventLogs = [];

  // Initialize Primary Chart (LTF / Main) & Secondary Chart (HTF)
  const noopChart = { timezone: 'WIB', setData() {}, setLayers() {}, setTimezone() {}, resetView() {}, zoom() {}, resize() {}, render() {} };
  const chart = document.getElementById('chartCanvas')
    ? new ICTChart(document.getElementById('chartCanvas'), document.getElementById('canvasWrap'), updateHud)
    : noopChart;
  const htfChart = document.getElementById('htfCanvas')
    ? new ICTChart(document.getElementById('htfCanvas'), document.getElementById('htfCanvasWrap'), updateHtfHud)
    : noopChart;
  htfChart.setLayers({ setupBox: false, sweeps: false });

  function fmt(p) {
    if (p == null || !isFinite(p)) return '—';
    return p.toFixed(currentMeta.decimals != null ? currentMeta.decimals : 2);
  }

  function updateHud(bar) {
    if (!bar) return;
    hudSymbol.textContent = `${mtfEnabled ? 'LTF · ' : ''}${currentMeta.id} · ${currentTfMeta.label}`;
    hudOHLC.textContent = `O ${fmt(bar.open)}  H ${fmt(bar.high)}  L ${fmt(bar.low)}  C ${fmt(bar.close)}`;
    const kz = currentAnalysis && currentAnalysis.currentKillzone;
    hudSession.textContent = kz ? kz.name.toUpperCase() : 'OFF-SESSION';
  }

  function updateHtfHud(bar) {
    if (!bar) return;
    htfOHLC.textContent = `O ${fmt(bar.open)}  H ${fmt(bar.high)}  L ${fmt(bar.low)}  C ${fmt(bar.close)}`;
    if (htfAnalysis) {
      const b = htfAnalysis.trend.toUpperCase();
      htfBiasBadge.textContent = `BIAS: ${b}`;
      htfBiasBadge.style.color = b === 'BULLISH' ? '#22c55e' : b === 'BEARISH' ? '#ef4444' : '#94a3b8';
    }
  }

  function playAlertBeep(isBull) {
    if (!soundEnabled) return;
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = isBull ? 740 : 440;
      gain.gain.value = 0.08;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.16);
    } catch (_) {}
  }

  function pushLog(kind, text) {
    const now = new Date();
    const shift = chart.timezone === 'WIB' ? 7 : 0;
    const hh = String((now.getUTCHours() + shift) % 24).padStart(2, '0');
    const mm = String(now.getUTCMinutes()).padStart(2, '0');
    const ss = String(now.getUTCSeconds()).padStart(2, '0');
    eventLogs.unshift({ kind, text, time: `${hh}:${mm}:${ss}` });
    if (eventLogs.length > 18) eventLogs.pop();

    eventLogEl.innerHTML = eventLogs
      .map((l) => `<li class="${l.kind}"><span>${l.text}</span><small>${l.time}</small></li>`)
      .join('');
  }

  function updateRiskCalc() {
    const bal = parseFloat(balInput.value) || 0;
    const pct = parseFloat(riskPctInput.value) || 0;
    const riskMoney = (bal * pct) / 100;
    riskUsd.textContent = `$${riskMoney.toFixed(2)}`;

    const setup = currentAnalysis && currentAnalysis.setup;
    if (!setup || !setup.risk || setup.risk <= 0) {
      posSize.textContent = '—';
      profitTp2.textContent = '—';
      return;
    }

    const rawUnits = riskMoney / setup.risk;
    if (currentMeta.id === 'XAUUSD') {
      const lots = rawUnits / (currentMeta.contractSize || 100);
      posSize.textContent = `${lots.toFixed(2)} lot`;
      if (lotUnitTag) lotUnitTag.textContent = '100 oz/lot';
    } else if (currentMeta.source === 'forex' && currentMeta.id !== 'NAS100') {
      const lots = rawUnits / 100000;
      posSize.textContent = `${lots.toFixed(2)} lot`;
      if (lotUnitTag) lotUnitTag.textContent = '100K/lot';
    } else {
      posSize.textContent = rawUnits >= 100 ? rawUnits.toFixed(0) : rawUnits.toFixed(rawUnits >= 1 ? 2 : 4);
      if (lotUnitTag) lotUnitTag.textContent = 'Unit';
    }
    if (profitTp1) profitTp1.textContent = `+$${(riskMoney * (setup.rr1 || 2)).toFixed(2)}`;
    profitTp2.textContent = `+$${(riskMoney * (setup.rr3 || setup.rr2)).toFixed(2)}`;
  }

  function renderMtfAlignment() {
    if (!mtfEnabled || !htfAnalysis || !currentAnalysis) {
      mtfAlignBadge.classList.add('hidden');
      return;
    }
    const ht = htfAnalysis.trend;
    const lt = currentAnalysis.trend;
    mtfAlignBadge.classList.remove('hidden');

    if (ht !== 'neutral' && ht === lt) {
      mtfAlignBadge.textContent = `${htfTfMeta.label} ${ht.toUpperCase()} ✓ ALIGNED`;
      mtfAlignBadge.className = 'align-pill aligned';
    } else if (ht !== 'neutral' && lt !== 'neutral' && ht !== lt) {
      mtfAlignBadge.textContent = `${htfTfMeta.label} ${ht.toUpperCase()} ⚠ COUNTER`;
      mtfAlignBadge.className = 'align-pill counter';
    } else {
      mtfAlignBadge.textContent = `${htfTfMeta.label}: ${ht.toUpperCase()}`;
      mtfAlignBadge.className = 'align-pill';
    }
  }

  function renderAIUltra() {
    if (!AIUltra || !currentCandles.length || !currentAnalysis) return;
    const res = AIUltra.analyzeLocal({
      candles: currentCandles,
      analysis: currentAnalysis,
      htfAnalysis: mtfEnabled ? htfAnalysis : null,
      symbolMeta: currentMeta,
      tfMeta: currentTfMeta,
      htfTfMeta: mtfEnabled ? htfTfMeta : null,
    });
    if (!res) return;

    aiGrade.textContent = res.grade;
    aiGrade.className = `grade-pill ${res.grade === 'A+' || res.grade === 'A' ? 'aplus' : res.grade === 'C' ? 'warn' : ''}`;
    aiVerdict.textContent = res.verdict;
    aiVerdict.className = `ai-verdict ${res.verdict.includes('BUY') ? 'bull' : res.verdict.includes('SELL') ? 'bear' : ''}`;
    aiProb.textContent = `${res.score}% Konfluensi`;
    aiPlan.textContent = res.plan;

    const items = [
      ...res.reasons.slice(0, 2).map((r) => `<li class="reason">• ${r}</li>`),
      ...res.warnings.slice(0, 1).map((w) => `<li class="warn">⚠ ${w}</li>`),
    ];
    aiBullets.innerHTML = items.join('');
  }

  function renderSnrPanel() {
    if (!snrList || !currentAnalysis) return;
    const zones = currentAnalysis.snr || [];
    snrCount.textContent = `${zones.length} Zona`;
    if (!zones.length) {
      snrList.innerHTML = '<li class="snr-empty">Belum ada zona SNR kuat.</li>';
      return;
    }
    snrList.innerHTML = zones
      .map((z) => {
        const cls = z.isSwap ? 'swap' : z.kind === 'S' ? 'sup' : 'res';
        return `<li class="snr-item ${cls}">
          <span class="snr-role">${z.roleLabel}</span>
          <strong class="snr-price">${fmt(z.price)}</strong>
          <span class="snr-meta">${z.touches}x · ${z.strength}%</span>
        </li>`;
      })
      .join('');
  }

  function renderSidebar() {
    const setup = currentAnalysis && currentAnalysis.setup;
    if (!setup) return;

    const act = setup.action;
    signalBadge.textContent = act;
    signalBadge.className = `signal-badge ${act.toLowerCase()}`;
    signalScore.textContent = `${setup.score}%`;
    poiLabel.textContent = `POI: ${setup.poiLabel}`;
    rrLabel.textContent = `R:R 1:2 · 1:3 · 1:${(setup.rr3 || setup.rr2).toFixed(1)}`;

    valEntry.textContent = fmt(setup.entry);
    valSL.textContent = fmt(setup.sl);
    valTP1.textContent = fmt(setup.tp1);
    valTP2.textContent = fmt(setup.tp2);
    if (valTP3) valTP3.textContent = fmt(setup.tp3);

    const st = setup.storyline;
    stBias.textContent = st.bias;
    stBias.className = st.bias === 'BULLISH' ? 'text-bull' : st.bias === 'BEARISH' ? 'text-bear' : '';
    stZone.textContent = st.zone;
    stDol.textContent = st.dol;
    stSession.textContent = st.session;
    stSummary.textContent = st.summary;

    checkCount.textContent = `${setup.passed}/${setup.total}`;
    checklistEl.innerHTML = setup.checklist
      .map(
        (item) =>
          `<li class="${item.ok ? 'ok' : ''}"><span class="check-icon">${item.ok ? '✓' : ''}</span><span>${item.label}</span></li>`
      )
      .join('');

    renderSnrPanel();
    renderMtfAlignment();
    renderAIUltra();
    updateRiskCalc();

    const sigKey = `${currentMeta.id}-${currentTfMeta.id}-${act}-${fmt(setup.entry)}`;
    if (act !== 'WAIT' && sigKey !== lastSignalKey) {
      lastSignalKey = sigKey;
      pushLog('signal', `Setup ${act} (${setup.score}%) @ ${fmt(setup.entry)}`);
      playAlertBeep(act === 'BUY');
    }

    const lastSweep = currentAnalysis.sweeps[currentAnalysis.sweeps.length - 1];
    const lastStruct = currentAnalysis.structureEvents[currentAnalysis.structureEvents.length - 1];
    const fp = `${lastSweep ? lastSweep.index : '-'}:${lastStruct ? lastStruct.toIndex : '-'}`;
    if (fp !== lastLogFingerprint) {
      lastLogFingerprint = fp;
      if (lastSweep && currentCandles.length - 1 - lastSweep.index <= 4) {
        pushLog('sweep', `${lastSweep.label} @ ${fmt(lastSweep.level)}`);
      }
      if (lastStruct && currentCandles.length - 1 - lastStruct.toIndex <= 4) {
        pushLog('mss', `${lastStruct.direction.toUpperCase()} ${lastStruct.type} @ ${fmt(lastStruct.price)}`);
      }
    }
  }

  function getAnalysisOptions() {
    return {
      swingLen: Math.max(2, Math.min(8, parseInt(swingLenInput.value, 10) || 3)),
      freshMsnrOnly: freshMsnrInput.checked,
      decimals: currentMeta && currentMeta.decimals != null ? currentMeta.decimals : 2,
    };
  }

  function runAnalysisAndRender() {
    if (currentCandles.length) {
      currentAnalysis = ICTAlchemist.analyze(currentCandles, getAnalysisOptions());
      chart.setData(currentCandles, currentAnalysis, currentMeta, currentTfMeta);
      renderSidebar();
    }
    if (mtfEnabled && htfCandles.length) {
      htfAnalysis = ICTAlchemist.analyze(htfCandles, getAnalysisOptions());
      htfChart.setData(htfCandles, htfAnalysis, currentMeta, htfTfMeta);
      renderMtfAlignment();
    }
  }

  // Primary DataFeed (LTF / Main)
  const feed = new DataFeed({
    onHistory(candles, symMeta, tfMeta) {
      currentCandles = candles;
      currentMeta = symMeta;
      currentTfMeta = tfMeta;
      lastSignalKey = '';
      lastLogFingerprint = '';
      pushLog('signal', `Feed aktif: ${symMeta.id} (${tfMeta.label})`);
      chart.resetView();
      runAnalysisAndRender();
    },
    onTick(_bar, _isNew, candles) {
      currentCandles = candles;
      runAnalysisAndRender();
    },
    onStatus({ state, text }) {
      feedBadge.className = `feed-badge ${state}`;
      feedText.textContent = text;
    },
  });

  // Secondary DataFeed (HTF when MTF split view is ON)
  const htfFeed = new DataFeed({
    onHistory(candles, _symMeta, tfMeta) {
      htfCandles = candles;
      htfTfMeta = tfMeta;
      htfChart.resetView();
      runAnalysisAndRender();
    },
    onTick(_bar, _isNew, candles) {
      htfCandles = candles;
      runAnalysisAndRender();
    },
    onStatus() {},
  });

  function reconnectAll() {
    feed.connect(currentSymbol, currentTf);
    if (mtfEnabled) {
      htfFeed.connect(currentSymbol, htfTf);
    } else {
      htfFeed.stop();
    }
  }

  function updateMtfButtonText() {
    const hLabel = TIMEFRAMES.find((t) => t.id === htfTf)?.label || 'H1';
    const lLabel = TIMEFRAMES.find((t) => t.id === currentTf)?.label || 'M15';
    if (mtfToggle) mtfToggle.textContent = `MTF: ${hLabel}+${lLabel}`;
  }

  // Populate Pair Selector
  SYMBOLS.forEach((s) => {
    const opt = document.createElement('option');
    opt.value = s.id;
    opt.textContent = s.label;
    symbolSelect.appendChild(opt);
  });

  // Populate Timeframe Dropdown (M1 .. D1)
  if (tfSelect) {
    TIMEFRAMES.forEach((tf) => {
      const opt = document.createElement('option');
      opt.value = tf.id;
      opt.textContent = tf.label;
      if (tf.id === currentTf) opt.selected = true;
      tfSelect.appendChild(opt);
    });
    tfSelect.addEventListener('change', () => {
      if (currentTf === tfSelect.value) return;
      currentTf = tfSelect.value;
      updateMtfButtonText();
      feed.connect(currentSymbol, currentTf);
      if (tvMode) renderTradingViewWidget();
    });
  }

  symbolSelect.addEventListener('change', () => {
    currentSymbol = symbolSelect.value;
    reconnectAll();
    if (tvMode) renderTradingViewWidget();
  });

  function loadTradingViewScript() {
    if (window.TradingView && window.TradingView.widget) return Promise.resolve();
    if (tvScriptLoading) return tvScriptLoading;
    tvScriptLoading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://s3.tradingview.com/tv.js';
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => {
        tvScriptLoading = null;
        reject(new Error('Gagal memuat widget TradingView (cek koneksi internet)'));
      };
      document.head.appendChild(s);
    });
    return tvScriptLoading;
  }

  async function renderTradingViewWidget() {
    if (!tvMode) return;
    const rect = tvPane.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const symMeta = SYMBOLS.find((s) => s.id === currentSymbol) || SYMBOLS[0];
    const tfMeta = TIMEFRAMES.find((t) => t.id === currentTf) || TIMEFRAMES[2];
    tvWidgetContainer.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100%;color:#94a3b8;font-size:13px;">Memuat grafik Live TradingView...</div>';
    try {
      await loadTradingViewScript();
      tvWidgetContainer.innerHTML = '<div id="tv_chart_inner" style="width:100%;height:100%;"></div>';
      new window.TradingView.widget({
        autosize: true,
        symbol: symMeta.tvSymbol || 'BITSTAMP:BTCUSD',
        interval: tfMeta.tvInterval || '15',
        timezone: chart.timezone === 'WIB' ? 'Asia/Jakarta' : 'Etc/UTC',
        theme: 'dark',
        style: '1',
        locale: 'id',
        toolbar_bg: '#000000',
        enable_publishing: false,
        allow_symbol_change: true,
        hide_side_toolbar: true,
        studies: ['MAExp@tv-basicstudies', 'RSI@tv-basicstudies'],
        container_id: 'tv_chart_inner',
      });
    } catch (err) {
      tvWidgetContainer.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;height:100%;padding:16px;text-align:center;color:#fca5a5;font-size:12px;">⚠ ${err.message}</div>`;
    }
  }

  function applyChartMode() {
    if (tvToggle) { tvToggle.classList.toggle('on', tvMode); tvToggle.textContent = tvMode ? 'TV Live: ON' : 'TV Live'; }
    if (tvPane) tvPane.classList.toggle('hidden', !tvMode);
    if (primaryPane) primaryPane.classList.toggle('hidden', tvMode);
    if (htfPane) htfPane.classList.toggle('hidden', tvMode || !mtfEnabled);
    if (tvMode) {
      renderTradingViewWidget();
    } else {
      setTimeout(() => {
        chart.resize();
        if (mtfEnabled) htfChart.resize();
      }, 30);
    }
  }

  if (tvToggle) tvToggle.addEventListener('click', () => {
    tvMode = !tvMode;
    applyChartMode();
    pushLog('signal', tvMode ? 'Mode Live TradingView aktif' : 'Mode ICT Canvas aktif');
  });

  // MTF Split Toggle
  if (mtfToggle) mtfToggle.addEventListener('click', () => {
    mtfEnabled = !mtfEnabled;
    mtfToggle.classList.toggle('on', mtfEnabled);
    htfPane.classList.toggle('hidden', !mtfEnabled);
    setTimeout(() => {
      chart.resize();
      if (mtfEnabled) htfChart.resize();
    }, 30);
    if (mtfEnabled) {
      htfFeed.connect(currentSymbol, htfTf);
      pushLog('signal', `Mode MTF aktif (${htfTf.toUpperCase()} + ${currentTf.toUpperCase()})`);
    } else {
      htfFeed.stop();
      renderMtfAlignment();
    }
  });

  if (htfSelect) htfSelect.addEventListener('change', () => {
    htfTf = htfSelect.value;
    updateMtfButtonText();
    if (mtfEnabled) htfFeed.connect(currentSymbol, htfTf);
  });

  // Connector Modal (Twelve Data API Key & TradingView Webhook)
  function openConnectorModal() {
    const cfg = loadConnectorConfig();
    tdKeyInput.value = cfg.twelveDataKey || '';
    useWebhookInput.checked = Boolean(cfg.useWebhook);
    webhookUrlInput.value = cfg.webhookUrl || 'http://localhost:8080';
    connectorModal.classList.remove('hidden');
  }

  function closeConnectorModal() {
    connectorModal.classList.add('hidden');
  }

  const copyPineBtn = document.getElementById('copyPineBtn');
  if (copyPineBtn) {
    copyPineBtn.addEventListener('click', async () => {
      const code = window.TAKASAY_PINE_SCRIPT || '';
      if (!code) return;
      try {
        await navigator.clipboard.writeText(code);
        copyPineBtn.textContent = '✓ Tersalin! Paste di Pine Editor';
      } catch (_) {
        const ta = document.createElement('textarea');
        ta.value = code;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        copyPineBtn.textContent = '✓ Tersalin! Paste di Pine Editor';
      }
      setTimeout(() => { copyPineBtn.textContent = '📋 Copy Rumus Pine Script (TradingView)'; }, 2600);
    });
  }

  if (settingsBtn && settingsModal) {
    settingsBtn.addEventListener('click', () => settingsModal.classList.remove('hidden'));
    closeSettingsBtn.addEventListener('click', () => settingsModal.classList.add('hidden'));
    settingsModal.addEventListener('click', (e) => {
      if (e.target === settingsModal) settingsModal.classList.add('hidden');
    });
  }

  connectorBtn.addEventListener('click', () => {
    if (settingsModal) settingsModal.classList.add('hidden');
    openConnectorModal();
  });
  closeModalBtn.addEventListener('click', closeConnectorModal);
  connectorModal.addEventListener('click', (e) => {
    if (e.target === connectorModal) closeConnectorModal();
  });

  saveConnectorBtn.addEventListener('click', () => {
    saveConnectorConfig({
      twelveDataKey: tdKeyInput.value.trim(),
      useWebhook: useWebhookInput.checked,
      webhookUrl: webhookUrlInput.value.trim() || 'http://localhost:8080',
    });
    closeConnectorModal();
    pushLog('signal', 'Konektor disimpan — menyambung ulang...');
    reconnectAll();
  });

  clearConnectorBtn.addEventListener('click', () => {
    tdKeyInput.value = '';
    useWebhookInput.checked = false;
    saveConnectorConfig({ twelveDataKey: '', useWebhook: false, webhookUrl: 'http://localhost:8080' });
    pushLog('signal', 'API Key dihapus (mode Simulasi)');
    reconnectAll();
  });

  // Quick Feature Presets (Semua / Fokus SNR / ICT / Polos)
  const LAYER_PRESETS = {
    all: { alchemist: true, snr: false, msnr: true, fvg: true, ob: true, structure: true, liquidity: true, sweeps: true, pdZone: true, killzones: true, setupBox: true },
    clean: { alchemist: false, snr: false, msnr: false, fvg: false, ob: false, structure: false, liquidity: false, sweeps: false, pdZone: false, killzones: false, setupBox: false },
  };

  function syncLayerControls(cfg) {
    document.querySelectorAll('.layer-toggle-chk').forEach((chk) => {
      const lk = chk.dataset.layer;
      if (lk in cfg) chk.checked = Boolean(cfg[lk]);
    });
    const fvgBtn = document.getElementById('fvgToggleBtn');
    if (fvgBtn && 'fvg' in cfg) fvgBtn.classList.toggle('active', Boolean(cfg.fvg));
  }

  if (presetGroup) {
    presetGroup.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.preset;
        const cfg = LAYER_PRESETS[key];
        if (!cfg) return;
        presetGroup.querySelectorAll('.preset-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        chart.setLayers(cfg);
        htfChart.setLayers({ ...cfg, setupBox: false, sweeps: false });
        syncLayerControls(cfg);
        pushLog('signal', `Preset fitur: ${btn.textContent}`);
      });
    });
  }

  // Layer Toggle Button (FVG on main bar) + Settings layer checkboxes
  function applySingleLayer(key, val) {
    chart.setLayers({ [key]: val });
    if (key !== 'setupBox' && key !== 'sweeps') {
      htfChart.setLayers({ [key]: val });
    }
    syncLayerControls({ [key]: val });
  }

  if (layerBar) layerBar.querySelectorAll('.layer-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.layer;
      const next = !btn.classList.contains('active');
      applySingleLayer(key, next);
    });
  });

  document.querySelectorAll('.layer-toggle-chk').forEach((chk) => {
    chk.addEventListener('change', () => {
      applySingleLayer(chk.dataset.layer, chk.checked);
    });
  });

  // Auto-reconnect live feed when returning to foreground on iOS / Android
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !tvMode) {
      reconnectAll();
    }
  });

  swingLenInput.addEventListener('change', runAnalysisAndRender);
  freshMsnrInput.addEventListener('change', runAnalysisAndRender);
  balInput.addEventListener('input', updateRiskCalc);
  riskPctInput.addEventListener('input', updateRiskCalc);

  tzToggle.addEventListener('click', () => {
    const next = chart.timezone === 'WIB' ? 'UTC' : 'WIB';
    chart.setTimezone(next);
    htfChart.setTimezone(next);
    tzToggle.textContent = next === 'WIB' ? 'WIB (UTC+7)' : 'UTC+0';
    if (tvMode) renderTradingViewWidget();
  });

  soundToggle.addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    soundToggle.textContent = soundEnabled ? 'Suara: ON' : 'Suara: OFF';
    soundToggle.classList.toggle('on', soundEnabled);
    if (soundEnabled) playAlertBeep(true);
  });

  resetViewBtn.addEventListener('click', () => {
    chart.resetView();
    if (mtfEnabled) htfChart.resetView();
  });
  if (zoomInBtn) zoomInBtn.addEventListener('click', () => chart.zoom(0.8));
  if (zoomOutBtn) zoomOutBtn.addEventListener('click', () => chart.zoom(1.25));

  // AI Ultra Cloud Modal & Ask Action
  function openAiModal() {
    const cfg = AIUltra.loadAIConfig();
    agBaseUrlInput.value = cfg.baseUrl || AIUltra.DEFAULT_ANTIGRAVITY_URL;
    geminiKeyInput.value = cfg.apiKey || '';
    geminiModelSelect.value = cfg.model || 'gemini-helium';
    aiModal.classList.remove('hidden');
  }
  function closeAiModal() {
    aiModal.classList.add('hidden');
  }
  aiCfgBtn.addEventListener('click', openAiModal);
  closeAiModalBtn.addEventListener('click', closeAiModal);
  aiModal.addEventListener('click', (e) => {
    if (e.target === aiModal) closeAiModal();
  });
  saveAiBtn.addEventListener('click', () => {
    AIUltra.saveAIConfig({
      baseUrl: agBaseUrlInput.value.trim() || AIUltra.DEFAULT_ANTIGRAVITY_URL,
      apiKey: geminiKeyInput.value.trim(),
      model: geminiModelSelect.value.trim() || 'gemini-helium',
    });
    closeAiModal();
    pushLog('signal', `AI Takasay diset: ${geminiModelSelect.value.trim() || 'gemini-helium'}`);
  });
  clearAiBtn.addEventListener('click', () => {
    agBaseUrlInput.value = AIUltra.DEFAULT_ANTIGRAVITY_URL;
    geminiKeyInput.value = '';
    geminiModelSelect.value = 'gemini-helium';
    AIUltra.saveAIConfig({ baseUrl: AIUltra.DEFAULT_ANTIGRAVITY_URL, apiKey: '', model: 'gemini-helium' });
    pushLog('signal', 'Konfigurasi AI Takasay direset');
  });

  async function runGeminiAsk() {
    if (!currentCandles.length || !currentAnalysis) return;
    aiAskBtn.disabled = true;
    aiAskBtn.textContent = '...';
    aiCloudResp.classList.remove('hidden');
    aiCloudResp.textContent = 'AI Takasay (Gemini Helium) sedang menganalisis chart & struktur pasar...';
    try {
      const text = await AIUltra.askAntigravity({
        candles: currentCandles,
        analysis: currentAnalysis,
        htfAnalysis: mtfEnabled ? htfAnalysis : null,
        symbolMeta: currentMeta,
        tfMeta: currentTfMeta,
        htfTfMeta: mtfEnabled ? htfTfMeta : null,
        question: aiQuestionInput.value,
      });
      aiCloudResp.textContent = text;
      pushLog('signal', 'Analisis AI Takasay selesai');
    } catch (err) {
      aiCloudResp.textContent = `⚠ ${err.message}`;
    } finally {
      aiAskBtn.disabled = false;
      aiAskBtn.textContent = 'Analisis';
    }
  }
  aiAskBtn.addEventListener('click', runGeminiAsk);
  aiQuestionInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') runGeminiAsk();
  });

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    if (e.key === 'Escape') {
      if (settingsModal) settingsModal.classList.add('hidden');
      closeConnectorModal();
      closeAiModal();
    }
    if (e.key === 'r' || e.key === 'R') {
      chart.resetView();
      if (mtfEnabled) htfChart.resetView();
    }
    if (e.key === '+' || e.key === '=') chart.zoom(0.85);
    if (e.key === '-') chart.zoom(1.18);
  });

  setInterval(() => {
    if (currentCandles.length) chart.render();
    if (mtfEnabled && htfCandles.length) htfChart.render();
  }, 1000);

  window.addEventListener('takasay:unlocked', () => {
    if (tvMode) {
      renderTradingViewWidget();
    } else {
      chart.resize();
      if (mtfEnabled) htfChart.resize();
    }
  });

  updateMtfButtonText();
  applyChartMode();
  feed.connect(currentSymbol, currentTf);
})();
