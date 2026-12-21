// Pembungkus lightweight-charts: candle, marker struktur, dan garis zona.
const ChartView = (() => {
  let chart, series, lines = [];
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

  function init(el) {
    chart = LightweightCharts.createChart(el, {
      layout: { background: { color: css('--bg') }, textColor: css('--mute') },
      grid: { vertLines: { color: '#182335' }, horzLines: { color: '#182335' } },
      rightPriceScale: { borderColor: css('--line') },
      timeScale: { borderColor: css('--line'), timeVisible: true, secondsVisible: false },
      crosshair: { mode: 0 },
    });
    series = chart.addCandlestickSeries({
      upColor: css('--up'), downColor: css('--down'), borderVisible: false,
      wickUpColor: css('--up'), wickDownColor: css('--down'),
    });
    new ResizeObserver(() => chart.applyOptions({ width: el.clientWidth, height: el.clientHeight })).observe(el);
  }

  const setData = d => { series.setData(d); chart.timeScale().fitContent(); };
  const update = c => series.update(c);

  function draw(c, r, s, opt) {
    lines.forEach(l => series.removePriceLine(l)); lines = [];
    const line = (price, color, title, style = 2) => lines.push(series.createPriceLine({ price, color, title, lineWidth: 1, lineStyle: style, axisLabelVisible: false }));
    const up = css('--up'), down = css('--down');
    if (opt.fvg) r.fvgs.forEach(z => { const col = z.dir === 1 ? up : down; line(z.top, col, 'FVG'); line(z.bottom, col, ''); });
    if (opt.ob) r.obs.forEach(z => { const col = z.dir === 1 ? up : down; line(z.top, col, 'OB', 0); line(z.bottom, col, '', 0); });
    if (s.eq) line(s.eq, css('--mute'), 'EQ', 3);
    if (s.signal) {
      line(s.signal.entry, css('--gold'), 'Entry', 0);
      line(s.signal.sl, down, 'SL', 0); line(s.signal.tp1, up, 'TP1', 0); line(s.signal.tp2, up, 'TP2', 0);
    }
    const m = [];
    if (opt.struct) r.events.slice(-12).forEach(e => m.push({ time: c[e.idx].time, position: e.dir === 1 ? 'belowBar' : 'aboveBar', color: e.type === 'CHoCH' ? css('--gold') : (e.dir === 1 ? up : down), shape: e.dir === 1 ? 'arrowUp' : 'arrowDown', text: e.type }));
    if (opt.sweep) r.sweeps.forEach(w => m.push({ time: c[w.idx].time, position: w.dir === 1 ? 'belowBar' : 'aboveBar', color: css('--gold'), shape: 'circle', text: 'Sweep' }));
    m.sort((a, b) => a.time - b.time);
    series.setMarkers(m);
  }
  return { init, setData, update, draw };
})();
