// Penghubung: ambil data, jalankan analisis tiap tick, perbarui chart dan panel.
(() => {
  const $ = id => document.getElementById(id);
  const fmt = n => n >= 100 ? n.toFixed(2) : n.toPrecision(5);
  let candles = [], throttle = 0;

  ChartView.init($('chart'));

  function opts() { return { struct: $('tStruct').checked, fvg: $('tFvg').checked, ob: $('tOb').checked, sweep: $('tSweep').checked }; }

  function render() {
    if (candles.length < 30) return;
    const r = Indicator.analyze(candles), s = Indicator.score(candles, r);
    ChartView.draw(candles, r, s, opts());
    $('sLong').textContent = s.long; $('sShort').textContent = s.short;
    $('mLong').style.width = s.long * 10 + '%'; $('mShort').style.width = s.short * 10 + '%';
    const sig = $('signal'), lv = $('levels');
    if (s.signal) {
      sig.className = 'signal ' + (s.signal.dir === 1 ? 'long' : 'short');
      sig.textContent = s.signal.dir === 1 ? 'LONG' : 'SHORT';
      lv.innerHTML = [['Entry', s.signal.entry], ['Stop loss', s.signal.sl], ['TP1 (2R)', s.signal.tp1], ['TP2 (3R)', s.signal.tp2]].map(x => `<dt>${x[0]}</dt><dd>${fmt(x[1])}</dd>`).join('');
    } else {
      sig.className = 'signal wait';
      sig.textContent = 'Belum ada setup (skor minimal 6)';
      lv.innerHTML = '';
    }
    const list = s.long >= s.short ? s.checksL : s.checksS;
    $('checks').innerHTML = list.map(c => `<li class="${c[2] ? 'hit' : ''}"><span>${c[0]}</span><b>${c[2] ? '+' + c[1] : '0'}</b></li>`).join('');
  }

  function onCandle(c, closed) {
    const last = candles[candles.length - 1];
    if (last && last.time === c.time) candles[candles.length - 1] = c; else candles.push(c);
    ChartView.update(c);
    $('price').textContent = fmt(c.close);
    const now = Date.now();
    if (closed || now - throttle > 500) { throttle = now; render(); }
  }

  async function load() {
    const symbol = $('symbol').value, tf = $('tf').value;
    Datafeed.unsubscribe();
    $('status').className = 'status off'; $('status').textContent = 'memuat...';
    try {
      candles = await Datafeed.history(symbol, tf);
      ChartView.setData(candles);
      render();
      Datafeed.subscribe(symbol, tf, onCandle, ok => { $('status').className = 'status ' + (ok ? 'on' : 'off'); $('status').textContent = ok ? 'live' : 'terputus, mencoba lagi'; });
    } catch (e) {
      $('status').textContent = 'gagal: ' + e.message;
    }
  }

  ['symbol', 'tf'].forEach(id => $(id).addEventListener('change', load));
  ['tStruct', 'tFvg', 'tOb', 'tSweep'].forEach(id => $(id).addEventListener('change', render));
  load();
})();
