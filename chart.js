/* ============================================================================
 * High-DPI HTML5 Canvas Candlestick Chart + ICT x Alchemist Overlay Renderer
 * ============================================================================ */

(function (global) {
  'use strict';

  const COLORS = {
    bg: '#000000',
    grid: 'rgba(148, 163, 184, 0.06)',
    axisText: '#7c8aa0',
    axisBg: '#050505',
    axisBorder: 'rgba(148, 163, 184, 0.12)',
    bull: '#22c55e',
    bear: '#ef4444',
    bullFvg: 'rgba(34, 197, 94, 0.14)',
    bullFvgBorder: 'rgba(34, 197, 94, 0.55)',
    bearFvg: 'rgba(239, 68, 68, 0.14)',
    bearFvgBorder: 'rgba(239, 68, 68, 0.55)',
    bullOb: 'rgba(56, 189, 248, 0.16)',
    bullObBorder: 'rgba(56, 189, 248, 0.72)',
    bearOb: 'rgba(168, 85, 247, 0.16)',
    bearObBorder: 'rgba(168, 85, 247, 0.72)',
    msnrR: '#f97316',
    msnrS: '#14b8a6',
    bsl: '#fbbf24',
    ssl: '#38bdf8',
    mssBull: '#4ade80',
    mssBear: '#fb7185',
    bos: '#94a3b8',
    crosshair: 'rgba(203, 213, 225, 0.35)',
  };

  class ICTChart {
    constructor(canvas, container, onCrosshair) {
      this.canvas = canvas;
      this.container = container;
      this.ctx = canvas.getContext('2d');
      this.onCrosshair = onCrosshair;

      this.candles = [];
      this.analysis = null;
      this.symbolMeta = { decimals: 2 };
      this.tfMeta = { sec: 900 };
      this.timezone = 'WIB'; // 'WIB' | 'UTC'

      this.layers = {
        alchemist: true,
        snr: false,
        msnr: true,
        fvg: true,
        ob: true,
        structure: true,
        liquidity: true,
        sweeps: true,
        pdZone: true,
        killzones: true,
        setupBox: true,
      };

      // Viewport state
      this.visibleCount = 105;
      this.rightOffsetBars = 14; // breathing room for setup projection
      this.scrollOffset = 0; // bars shifted back from latest
      this.dpr = window.devicePixelRatio || 1;
      this.width = 800;
      this.height = 500;

      // Layout paddings
      this.padTop = 26;
      this.padBottom = 28;
      this.padRight = window.innerWidth <= 640 ? 68 : 82;
      this.padLeft = 10;

      // Interaction state
      this.mouse = { x: -1, y: -1, inside: false };
      this.drag = { active: false, startX: 0, startOffset: 0 };

      this.bindEvents();
      this.resize();
      window.addEventListener('resize', () => this.resize());
    }

    setData(candles, analysis, symbolMeta, tfMeta) {
      this.candles = candles || [];
      this.analysis = analysis || null;
      if (symbolMeta) this.symbolMeta = symbolMeta;
      if (tfMeta) this.tfMeta = tfMeta;
      this.render();
    }

    setLayers(layers) {
      this.layers = { ...this.layers, ...layers };
      this.render();
    }

    setTimezone(tz) {
      this.timezone = tz;
      this.render();
    }

    resetView() {
      this.visibleCount = 105;
      this.scrollOffset = 0;
      this.render();
    }

    zoom(factor) {
      this.visibleCount = Math.round(Math.max(25, Math.min(260, this.visibleCount * factor)));
      this.render();
    }

    resize() {
      const rect = this.container.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      this.dpr = window.devicePixelRatio || 1;
      this.padRight = rect.width <= 480 ? 68 : 82;
      this.width = Math.max(280, Math.floor(rect.width));
      this.height = Math.max(260, Math.floor(rect.height));
      this.canvas.width = this.width * this.dpr;
      this.canvas.height = this.height * this.dpr;
      this.canvas.style.width = `${this.width}px`;
      this.canvas.style.height = `${this.height}px`;
      this.render();
    }

    bindEvents() {
      this.canvas.addEventListener('mousedown', (e) => {
        this.drag.active = true;
        this.drag.startX = e.clientX;
        this.drag.startOffset = this.scrollOffset;
        this.canvas.style.cursor = 'grabbing';
      });

      window.addEventListener('mousemove', (e) => {
        const rect = this.canvas.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return;
        this.mouse.x = e.clientX - rect.left;
        this.mouse.y = e.clientY - rect.top;
        this.mouse.inside =
          this.mouse.x >= 0 && this.mouse.x <= this.width && this.mouse.y >= 0 && this.mouse.y <= this.height;

        if (this.drag.active) {
          const dx = e.clientX - this.drag.startX;
          const plotW = this.width - this.padLeft - this.padRight;
          const barW = plotW / this.visibleCount;
          const shift = Math.round(dx / Math.max(2, barW));
          const maxOffset = Math.max(0, this.candles.length - 15);
          this.scrollOffset = Math.max(0, Math.min(maxOffset, this.drag.startOffset + shift));
        }

        if (this.mouse.inside || this.drag.active) this.render();
      });

      window.addEventListener('mouseup', () => {
        if (this.drag.active) {
          this.drag.active = false;
          this.canvas.style.cursor = 'crosshair';
        }
      });

      this.canvas.addEventListener('mouseleave', () => {
        this.mouse.inside = false;
        this.render();
      });

      this.canvas.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          const factor = e.deltaY > 0 ? 1.12 : 0.89;
          this.zoom(factor);
        },
        { passive: false }
      );

      // Android / Mobile Touch Gestures (1-finger pan + 2-finger pinch zoom)
      this.canvas.style.touchAction = 'none';
      this.touch = { mode: null, startX: 0, startOffset: 0, startDist: 0, startVisible: this.visibleCount };

      const getPinchDist = (touches) => {
        const dx = touches[0].clientX - touches[1].clientX;
        const dy = touches[0].clientY - touches[1].clientY;
        return Math.hypot(dx, dy);
      };

      this.canvas.addEventListener(
        'touchstart',
        (e) => {
          if (e.touches.length === 1) {
            const t = e.touches[0];
            this.touch.mode = 'pan';
            this.touch.startX = t.clientX;
            this.touch.startOffset = this.scrollOffset;
            const rect = this.canvas.getBoundingClientRect();
            this.mouse.x = t.clientX - rect.left;
            this.mouse.y = t.clientY - rect.top;
            this.mouse.inside = true;
          } else if (e.touches.length === 2) {
            this.touch.mode = 'pinch';
            this.touch.startDist = Math.max(10, getPinchDist(e.touches));
            this.touch.startVisible = this.visibleCount;
            this.mouse.inside = false;
          }
        },
        { passive: true }
      );

      this.canvas.addEventListener(
        'touchmove',
        (e) => {
          e.preventDefault();
          if (this.touch.mode === 'pan' && e.touches.length === 1) {
            const t = e.touches[0];
            const dx = t.clientX - this.touch.startX;
            const plotW = this.width - this.padLeft - this.padRight;
            const barW = plotW / this.visibleCount;
            const shift = Math.round(dx / Math.max(2, barW));
            const maxOffset = Math.max(0, this.candles.length - 15);
            this.scrollOffset = Math.max(0, Math.min(maxOffset, this.touch.startOffset + shift));
            const rect = this.canvas.getBoundingClientRect();
            this.mouse.x = t.clientX - rect.left;
            this.mouse.y = t.clientY - rect.top;
            this.mouse.inside = true;
            this.render();
          } else if (this.touch.mode === 'pinch' && e.touches.length === 2) {
            const dist = Math.max(10, getPinchDist(e.touches));
            const ratio = this.touch.startDist / dist;
            this.visibleCount = Math.round(Math.max(25, Math.min(260, this.touch.startVisible * ratio)));
            this.render();
          }
        },
        { passive: false }
      );

      this.canvas.addEventListener(
        'touchend',
        (e) => {
          if (e.touches.length === 0) {
            this.touch.mode = null;
            this.mouse.inside = false;
            this.render();
          } else if (e.touches.length === 1) {
            this.touch.mode = 'pan';
            this.touch.startX = e.touches[0].clientX;
            this.touch.startOffset = this.scrollOffset;
          }
        },
        { passive: true }
      );
    }

    formatPrice(p) {
      if (p == null || !isFinite(p)) return '—';
      return p.toFixed(this.symbolMeta.decimals != null ? this.symbolMeta.decimals : 2);
    }

    formatTime(unixSec, includeDate = false) {
      const shiftSec = this.timezone === 'WIB' ? 7 * 3600 : 0;
      const d = new Date((unixSec + shiftSec) * 1000);
      const hh = String(d.getUTCHours()).padStart(2, '0');
      const mm = String(d.getUTCMinutes()).padStart(2, '0');
      if (!includeDate) return `${hh}:${mm}`;
      const dd = String(d.getUTCDate()).padStart(2, '0');
      const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
      return `${dd}/${mo} ${hh}:${mm}`;
    }

    getCountdownText() {
      const last = this.candles[this.candles.length - 1];
      if (!last || !this.tfMeta) return '';
      const now = Math.floor(Date.now() / 1000);
      const end = last.time + this.tfMeta.sec;
      const rem = Math.max(0, end - now);
      if (rem >= 3600) {
        const h = Math.floor(rem / 3600);
        const m = Math.floor((rem % 3600) / 60);
        return `${h}h ${String(m).padStart(2, '0')}m`;
      }
      const m = Math.floor(rem / 60);
      const s = rem % 60;
      return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }

    render() {
      const ctx = this.ctx;
      const W = this.width;
      const H = this.height;

      ctx.save();
      ctx.scale(this.dpr, this.dpr);

      // Clear background
      ctx.fillStyle = COLORS.bg;
      ctx.fillRect(0, 0, W, H);

      if (!this.candles.length) {
        ctx.fillStyle = '#64748b';
        ctx.font = '14px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Memuat data grafik real-time...', W / 2, H / 2);
        ctx.restore();
        return;
      }

      const plotL = this.padLeft;
      const plotR = W - this.padRight;
      const plotT = this.padTop;
      const plotB = H - this.padBottom;
      const plotW = plotR - plotL;
      const plotH = plotB - plotT;

      const total = this.candles.length;
      const endIdx = total - 1 - this.scrollOffset + this.rightOffsetBars;
      const startIdx = endIdx - this.visibleCount;
      const barStep = plotW / this.visibleCount;
      const bodyW = Math.max(2, Math.min(16, barStep * 0.66));

      const xForIndex = (idx) => plotL + (idx - startIdx) * barStep + barStep / 2;

      // Determine visible min/max price
      let minP = Infinity;
      let maxP = -Infinity;
      const vStart = Math.max(0, Math.floor(startIdx));
      const vEnd = Math.min(total - 1, Math.ceil(endIdx));

      for (let i = vStart; i <= vEnd; i++) {
        const c = this.candles[i];
        if (c.low < minP) minP = c.low;
        if (c.high > maxP) maxP = c.high;
      }

      // Include active setup SL/TP if visible
      const setup = this.analysis && this.analysis.setup;
      if (this.layers.setupBox && setup && setup.action !== 'WAIT' && this.scrollOffset < 10) {
        minP = Math.min(minP, setup.sl, setup.tp2);
        maxP = Math.max(maxP, setup.sl, setup.tp2);
      }

      if (!isFinite(minP) || !isFinite(maxP) || maxP <= minP) {
        minP = this.candles[total - 1].low * 0.99;
        maxP = this.candles[total - 1].high * 1.01;
      }

      const padP = (maxP - minP) * 0.1;
      minP -= padP;
      maxP += padP;
      const yForPrice = (p) => plotT + ((maxP - p) / (maxP - minP)) * plotH;
      const priceForY = (y) => maxP - ((y - plotT) / plotH) * (maxP - minP);

      // Clip to chart plot area
      ctx.save();
      ctx.beginPath();
      ctx.rect(plotL, plotT, plotW, plotH);
      ctx.clip();

      // 1. Killzone Vertical Shading (background layer)
      if (this.layers.killzones && global.ICTAlchemist) {
        let curKz = null;
        let segStart = vStart;
        for (let i = vStart; i <= vEnd; i++) {
          const kz = global.ICTAlchemist.getKillzoneForTimestamp(this.candles[i].time);
          const id = kz ? kz.id : null;
          const prevId = curKz ? curKz.id : null;
          if (id !== prevId) {
            if (curKz) {
              const x1 = xForIndex(segStart) - barStep / 2;
              const x2 = xForIndex(i - 1) + barStep / 2;
              ctx.fillStyle = curKz.color;
              ctx.fillRect(x1, plotT, x2 - x1, plotH);
              if (x2 - x1 > 40) {
                ctx.fillStyle = curKz.border;
                ctx.font = '600 9px Inter, system-ui, sans-serif';
                ctx.textAlign = 'left';
                ctx.fillText(curKz.name.toUpperCase(), x1 + 4, plotT + 12);
              }
            }
            curKz = kz;
            segStart = i;
          }
        }
        if (curKz) {
          const x1 = xForIndex(segStart) - barStep / 2;
          const x2 = xForIndex(vEnd) + barStep / 2;
          ctx.fillStyle = curKz.color;
          ctx.fillRect(x1, plotT, x2 - x1, plotH);
          if (x2 - x1 > 40) {
            ctx.fillStyle = curKz.border;
            ctx.font = '600 9px Inter, system-ui, sans-serif';
            ctx.textAlign = 'left';
            ctx.fillText(curKz.name.toUpperCase(), x1 + 4, plotT + 12);
          }
        }
      }

      // 2. Grid lines
      ctx.strokeStyle = COLORS.grid;
      ctx.lineWidth = 1;
      const priceSteps = 7;
      for (let i = 0; i <= priceSteps; i++) {
        const y = plotT + (plotH / priceSteps) * i;
        ctx.beginPath();
        ctx.moveTo(plotL, y);
        ctx.lineTo(plotR, y);
        ctx.stroke();
      }
      const timeEvery = Math.max(6, Math.round(this.visibleCount / 8));
      for (let i = vStart; i <= vEnd; i++) {
        if (i % timeEvery === 0) {
          const x = xForIndex(i);
          ctx.beginPath();
          ctx.moveTo(x, plotT);
          ctx.lineTo(x, plotB);
          ctx.stroke();
        }
      }

      // 3. Premium / Discount & Equilibrium 0.5 + OTE
      if (this.layers.pdZone && this.analysis && this.analysis.range) {
        const r = this.analysis.range;
        const x1 = Math.max(plotL, xForIndex(r.startIdx));
        const yHigh = yForPrice(r.high);
        const yEq = yForPrice(r.eq);
        const yLow = yForPrice(r.low);

        // Subtle Premium shading
        ctx.fillStyle = 'rgba(239, 68, 68, 0.04)';
        ctx.fillRect(x1, yHigh, plotR - x1, yEq - yHigh);
        // Subtle Discount shading
        ctx.fillStyle = 'rgba(34, 197, 94, 0.04)';
        ctx.fillRect(x1, yEq, plotR - x1, yLow - yEq);

        // EQ 0.5 dashed line
        ctx.save();
        ctx.setLineDash([5, 5]);
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.42)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x1, yEq);
        ctx.lineTo(plotR, yEq);
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = '#cbd5e1';
        ctx.font = '600 9px monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`EQ 0.5 (${this.formatPrice(r.eq)})`, plotR - 6, yEq - 4);
        ctx.fillStyle = 'rgba(248, 113, 113, 0.7)';
        ctx.fillText('PREMIUM', plotR - 6, yHigh + 11);
        ctx.fillStyle = 'rgba(74, 222, 128, 0.7)';
        ctx.fillText('DISCOUNT', plotR - 6, yLow - 4);

        // OTE band matching current trend
        const isBull = this.analysis.trend !== 'bearish';
        const oteTop = yForPrice(isBull ? r.bullOteTop : r.bearOteTop);
        const oteBot = yForPrice(isBull ? r.bullOteBot : r.bearOteBot);
        ctx.fillStyle = 'rgba(245, 158, 11, 0.07)';
        ctx.fillRect(x1, oteTop, plotR - x1, oteBot - oteTop);
        ctx.fillStyle = 'rgba(245, 158, 11, 0.8)';
        ctx.fillText('OTE 0.618-0.786', plotR - 6, oteTop + 10);
      }

      // 4. Order Blocks (OB)
      if (this.layers.ob && this.analysis && this.analysis.obs) {
        for (const ob of this.analysis.obs) {
          const x1 = Math.max(plotL, xForIndex(ob.index) - barStep / 2);
          const y1 = yForPrice(ob.top);
          const y2 = yForPrice(ob.bottom);
          const h = Math.max(2, y2 - y1);
          const isBull = ob.direction === 'bullish';
          ctx.fillStyle = isBull ? COLORS.bullOb : COLORS.bearOb;
          ctx.strokeStyle = isBull ? COLORS.bullObBorder : COLORS.bearObBorder;
          ctx.lineWidth = 1;
          ctx.fillRect(x1, y1, plotR - x1, h);
          ctx.strokeRect(x1, y1, plotR - x1, h);
          ctx.fillStyle = isBull ? '#38bdf8' : '#c084fc';
          ctx.font = '700 9px monospace';
          ctx.textAlign = 'left';
          ctx.fillText(`${isBull ? '+OB' : '-OB'} (${ob.source})`, x1 + 4, y1 + 10);
        }
      }

      // 5. Fair Value Gaps (FVG + 50% CE)
      if (this.layers.fvg && this.analysis && this.analysis.fvgs) {
        for (const fvg of this.analysis.fvgs) {
          const x1 = Math.max(plotL, xForIndex(fvg.startIndex));
          const y1 = yForPrice(fvg.top);
          const y2 = yForPrice(fvg.bottom);
          const yCE = yForPrice(fvg.ce);
          const h = Math.max(2, y2 - y1);
          const isBull = fvg.direction === 'bullish';

          ctx.fillStyle = isBull ? COLORS.bullFvg : COLORS.bearFvg;
          ctx.strokeStyle = isBull ? COLORS.bullFvgBorder : COLORS.bearFvgBorder;
          ctx.lineWidth = 1;
          ctx.fillRect(x1, y1, plotR - x1, h);
          ctx.strokeRect(x1, y1, plotR - x1, h);

          // 50% CE dashed midline
          ctx.save();
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(x1, yCE);
          ctx.lineTo(plotR, yCE);
          ctx.stroke();
          ctx.restore();

          ctx.fillStyle = isBull ? '#4ade80' : '#f87171';
          ctx.font = '600 9px monospace';
          ctx.textAlign = 'left';
          const tag = fvg.mitigated ? 'FVG (MIT)' : 'FVG';
          ctx.fillText(tag, x1 + 4, Math.min(y2 - 2, y1 + 10));
        }
      }

      // 5b. Super-Accurate SNR Zones (SUP / RES / RBS / SBR)
      if (this.layers.snr && this.analysis && this.analysis.snr) {
        for (const z of this.analysis.snr) {
          const yTop = yForPrice(z.top);
          const yBot = yForPrice(z.bottom);
          const yMid = yForPrice(z.price);
          if (yBot < plotT || yTop > plotB) continue;
          const isSup = z.kind === 'S';
          const bandColor = z.isSwap
            ? 'rgba(250, 204, 21, 0.14)'
            : isSup
              ? 'rgba(20, 184, 166, 0.14)'
              : 'rgba(244, 63, 94, 0.14)';
          const lineColor = z.isSwap ? '#facc15' : isSup ? '#2dd4bf' : '#fb7185';
          const x1 = Math.max(plotL, xForIndex(z.index));
          const h = Math.max(3, yBot - yTop);

          ctx.fillStyle = bandColor;
          ctx.fillRect(x1, yTop, plotR - x1, h);

          ctx.save();
          ctx.strokeStyle = lineColor;
          ctx.lineWidth = z.strength >= 75 ? 1.8 : 1.1;
          if (!z.isSwap && !z.fresh) ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(x1, yMid);
          ctx.lineTo(plotR, yMid);
          ctx.stroke();
          ctx.restore();

          const tag = `${z.roleLabel} ${z.strength}% (${z.touches}x)`;
          ctx.fillStyle = lineColor;
          ctx.font = '700 9px monospace';
          ctx.textAlign = 'right';
          ctx.fillText(tag, plotR - 6, isSup ? yBot + 10 : yTop - 3);
        }
      }

      // 6. MSNR / Alchemist Key Levels
      if (this.layers.msnr && this.analysis && this.analysis.msnr) {
        for (const lvl of this.analysis.msnr) {
          const y = yForPrice(lvl.price);
          if (y < plotT || y > plotB) continue;
          const x1 = Math.max(plotL, xForIndex(lvl.index));
          const color = lvl.kind === 'R' ? COLORS.msnrR : COLORS.msnrS;

          ctx.save();
          ctx.strokeStyle = color;
          ctx.lineWidth = lvl.fresh ? 1.6 : 1;
          if (!lvl.fresh) ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.moveTo(x1, y);
          ctx.lineTo(plotR, y);
          ctx.stroke();
          ctx.restore();

          // Tag badge
          const label = `MSNR ${lvl.kind}${lvl.fresh ? ' ★' : ''}`;
          ctx.fillStyle = color;
          ctx.font = '700 9px monospace';
          ctx.textAlign = 'left';
          ctx.fillText(label, x1 + 4, lvl.kind === 'R' ? y - 4 : y + 10);
        }
      }

      // 7. Liquidity Pools (BSL / SSL / EQH / EQL)
      if (this.layers.liquidity && this.analysis && this.analysis.liquidity) {
        for (const pool of this.analysis.liquidity) {
          const y = yForPrice(pool.price);
          if (y < plotT || y > plotB) continue;
          const x1 = Math.max(plotL, xForIndex(pool.fromIndex));
          const color = pool.side === 'BSL' ? COLORS.bsl : COLORS.ssl;
          ctx.save();
          ctx.strokeStyle = pool.swept ? 'rgba(148, 163, 184, 0.3)' : color;
          ctx.setLineDash([2, 3]);
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(x1, y);
          ctx.lineTo(plotR, y);
          ctx.stroke();
          ctx.restore();

          ctx.fillStyle = pool.swept ? '#64748b' : color;
          ctx.font = '700 9px monospace';
          ctx.textAlign = 'right';
          ctx.fillText(`${pool.type}${pool.swept ? ' (swept)' : ' $$$'}`, plotR - 6, pool.side === 'BSL' ? y - 4 : y + 10);
        }
      }

      // 8. Candlesticks
      for (let i = vStart; i <= vEnd; i++) {
        const c = this.candles[i];
        const x = xForIndex(i);
        const isBull = c.close >= c.open;
        const color = isBull ? COLORS.bull : COLORS.bear;

        const yH = yForPrice(c.high);
        const yL = yForPrice(c.low);
        const yO = yForPrice(c.open);
        const yC = yForPrice(c.close);

        // Wick
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(1, bodyW * 0.14);
        ctx.beginPath();
        ctx.moveTo(x, yH);
        ctx.lineTo(x, yL);
        ctx.stroke();

        // Body
        const bTop = Math.min(yO, yC);
        const bH = Math.max(1.5, Math.abs(yC - yO));
        ctx.fillStyle = color;
        ctx.fillRect(x - bodyW / 2, bTop, bodyW, bH);
      }

      // 9. Structure Events (BOS / MSS / CHoCH)
      if (this.layers.structure && this.analysis && this.analysis.structureEvents) {
        for (const ev of this.analysis.structureEvents) {
          if (ev.toIndex < vStart && ev.fromIndex < vStart) continue;
          const x1 = xForIndex(ev.fromIndex);
          const x2 = xForIndex(ev.toIndex);
          const y = yForPrice(ev.price);
          const isMSS = ev.type === 'MSS';
          const color = isMSS ? (ev.direction === 'bullish' ? COLORS.mssBull : COLORS.mssBear) : COLORS.bos;

          ctx.save();
          ctx.strokeStyle = color;
          ctx.lineWidth = isMSS ? 1.8 : 1;
          ctx.setLineDash(isMSS ? [] : [4, 3]);
          ctx.beginPath();
          ctx.moveTo(x1, y);
          ctx.lineTo(x2, y);
          ctx.stroke();
          ctx.restore();

          const midX = (x1 + x2) / 2;
          const label = isMSS ? `${ev.type} ${ev.direction === 'bullish' ? '↑' : '↓'}` : 'BOS';
          ctx.font = isMSS ? '700 10px monospace' : '600 9px monospace';
          const tw = ctx.measureText(label).width;
          ctx.fillStyle = 'rgba(0, 0, 0, 0.88)';
          ctx.fillRect(midX - tw / 2 - 3, y - (ev.direction === 'bullish' ? 14 : -2), tw + 6, 12);
          ctx.fillStyle = color;
          ctx.textAlign = 'center';
          ctx.fillText(label, midX, y + (ev.direction === 'bullish' ? -5 : 11));
        }
      }

      // 10. Liquidity Sweep Markers
      if (this.layers.sweeps && this.analysis && this.analysis.sweeps) {
        for (const sw of this.analysis.sweeps) {
          if (sw.index < vStart || sw.index > vEnd) continue;
          const x = xForIndex(sw.index);
          const isBSL = sw.type === 'BSL';
          const y = yForPrice(sw.price) + (isBSL ? -10 : 12);
          const color = isBSL ? COLORS.bsl : COLORS.ssl;

          // Marker diamond / arrow
          ctx.fillStyle = color;
          ctx.beginPath();
          if (isBSL) {
            ctx.moveTo(x, y + 6);
            ctx.lineTo(x - 5, y);
            ctx.lineTo(x + 5, y);
          } else {
            ctx.moveTo(x, y - 6);
            ctx.lineTo(x - 5, y);
            ctx.lineTo(x + 5, y);
          }
          ctx.closePath();
          ctx.fill();

          ctx.font = '700 8.5px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(sw.label, x, isBSL ? y - 4 : y + 10);
        }
      }

      // 10b. Alchemist Pattern Layer (QML + V/A-Shape + Engulfing EG)
      if (this.layers.alchemist && this.analysis && this.analysis.alchemist) {
        const alc = this.analysis.alchemist;

        // QML lines
        for (const q of alc.qmls || []) {
          const y = yForPrice(q.price);
          if (y < plotT || y > plotB) continue;
          const x1 = Math.max(plotL, xForIndex(q.lsIndex));
          const isBull = q.direction === 'bullish';
          const color = isBull ? '#2dd4bf' : '#e879f9';

          ctx.save();
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.6;
          ctx.setLineDash([7, 3]);
          ctx.beginPath();
          ctx.moveTo(x1, y);
          ctx.lineTo(plotR, y);
          ctx.stroke();
          ctx.restore();

          ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
          ctx.fillRect(x1 + 2, y - (isBull ? -2 : 13), 40, 11);
          ctx.fillStyle = color;
          ctx.font = '800 9px monospace';
          ctx.textAlign = 'left';
          ctx.fillText(q.label, x1 + 4, isBull ? y + 10 : y - 4);
        }

        // V / A Sharp Turn Markers
        for (const va of alc.vaShapes || []) {
          if (va.index < vStart || va.index > vEnd) continue;
          const x = xForIndex(va.index);
          const isA = va.type === 'A';
          const y = yForPrice(va.price) + (isA ? -12 : 16);
          ctx.fillStyle = isA ? '#fb7185' : '#34d399';
          ctx.font = '900 10px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(va.type, x, y);
        }

        // Engulfing (+EG / -EG)
        for (const eg of alc.engulfings || []) {
          if (eg.index < vStart || eg.index > vEnd) continue;
          const x = xForIndex(eg.index);
          const isBull = eg.direction === 'bullish';
          const y = yForPrice(eg.price) + (isBull ? 22 : -18);
          ctx.fillStyle = isBull ? '#4ade80' : '#f472b6';
          ctx.font = '700 8.5px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(eg.label, x, y);
        }
      }

      // 11. Active Setup Position Box (Entry / SL / TP1 / TP2)
      if (this.layers.setupBox && setup && setup.action !== 'WAIT') {
        const sx1 = Math.max(plotL, xForIndex(total - 8));
        const sx2 = Math.min(plotR - 2, xForIndex(total + 11));
        if (sx2 > sx1 + 20) {
          const yE = yForPrice(setup.entry);
          const ySL = yForPrice(setup.sl);
          const yTP1 = yForPrice(setup.tp1);
          const yTP2 = yForPrice(setup.tp2);

          // Risk box (Entry -> SL)
          ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
          ctx.fillRect(sx1, Math.min(yE, ySL), sx2 - sx1, Math.abs(ySL - yE));
          // Reward box (Entry -> TP2)
          ctx.fillStyle = 'rgba(34, 197, 94, 0.13)';
          ctx.fillRect(sx1, Math.min(yE, yTP2), sx2 - sx1, Math.abs(yTP2 - yE));

          // Entry line
          ctx.strokeStyle = '#e2e8f0';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(sx1, yE);
          ctx.lineTo(sx2, yE);
          ctx.stroke();

          // TP1 dashed line
          ctx.save();
          ctx.setLineDash([4, 3]);
          ctx.strokeStyle = '#4ade80';
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(sx1, yTP1);
          ctx.lineTo(sx2, yTP1);
          ctx.stroke();
          ctx.restore();

          // Labels
          ctx.font = '700 9px monospace';
          ctx.textAlign = 'left';
          ctx.fillStyle = '#f8fafc';
          ctx.fillText(`ENTRY ${this.formatPrice(setup.entry)}`, sx1 + 4, yE - 3);
          ctx.fillStyle = '#fca5a5';
          ctx.fillText(`SL ${this.formatPrice(setup.sl)}`, sx1 + 4, setup.action === 'BUY' ? ySL + 10 : ySL - 4);
          ctx.fillStyle = '#86efac';
          ctx.fillText(`TP1 1:2`, sx1 + 4, setup.action === 'BUY' ? yTP1 - 3 : yTP1 + 10);
          ctx.fillText(`TP2 (${setup.rr2.toFixed(1)}R)`, sx1 + 4, setup.action === 'BUY' ? yTP2 - 3 : yTP2 + 10);

          // Crisp ICT x Alchemist BUY/SELL arrow pill near latest candle
          const sigLast = this.candles[total - 1];
          const xSig = Math.min(plotR - 36, Math.max(plotL + 36, xForIndex(total - 1)));
          const isBuySig = setup.action === 'BUY';
          const ySig = isBuySig
            ? Math.min(plotB - 14, yForPrice(sigLast.low) + 20)
            : Math.max(plotT + 14, yForPrice(sigLast.high) - 20);
          const pillText = `${isBuySig ? '▲ BUY' : '▼ SELL'} ${setup.score}%`;
          ctx.font = '800 10px monospace';
          const tw = ctx.measureText(pillText).width;
          const pw = tw + 12;
          const ph = 18;
          ctx.fillStyle = isBuySig ? 'rgba(22, 163, 74, 0.92)' : 'rgba(220, 38, 38, 0.92)';
          ctx.beginPath();
          ctx.roundRect ? ctx.roundRect(xSig - pw / 2, ySig - ph / 2, pw, ph, 5) : ctx.rect(xSig - pw / 2, ySig - ph / 2, pw, ph);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(pillText, xSig, ySig + 0.5);
          ctx.textBaseline = 'alphabetic';
        }
      }

      // 12. Live Price Dashed Line
      const last = this.candles[total - 1];
      const yLast = yForPrice(last.close);
      const lastBull = last.close >= last.open;
      const lastColor = lastBull ? COLORS.bull : COLORS.bear;
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = lastColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(plotL, yLast);
      ctx.lineTo(plotR, yLast);
      ctx.stroke();
      ctx.restore();

      // Crosshair inside plot
      let hoverCandle = null;
      let hoverPrice = null;
      if (
        this.mouse.inside &&
        this.mouse.x >= plotL &&
        this.mouse.x <= plotR &&
        this.mouse.y >= plotT &&
        this.mouse.y <= plotB
      ) {
        const idx = Math.round(startIdx + (this.mouse.x - plotL - barStep / 2) / barStep);
        const snapX = idx >= 0 && idx < total ? xForIndex(idx) : this.mouse.x;
        hoverCandle = idx >= 0 && idx < total ? this.candles[idx] : null;
        hoverPrice = priceForY(this.mouse.y);

        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = COLORS.crosshair;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(snapX, plotT);
        ctx.lineTo(snapX, plotB);
        ctx.moveTo(plotL, this.mouse.y);
        ctx.lineTo(plotR, this.mouse.y);
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore(); // End plot clip

      // Right Price Axis Background & Border
      ctx.fillStyle = COLORS.axisBg;
      ctx.fillRect(plotR, 0, this.padRight, H);
      ctx.strokeStyle = COLORS.axisBorder;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(plotR, 0);
      ctx.lineTo(plotR, H);
      ctx.moveTo(0, plotB);
      ctx.lineTo(W, plotB);
      ctx.stroke();

      // Price Axis Ticks
      ctx.fillStyle = COLORS.axisText;
      ctx.font = '10.5px monospace';
      ctx.textAlign = 'left';
      for (let i = 0; i <= priceSteps; i++) {
        const y = plotT + (plotH / priceSteps) * i;
        const p = priceForY(y);
        ctx.fillText(this.formatPrice(p), plotR + 7, y + 3);
      }

      // Live Price Badge + Countdown Timer
      const clampedY = Math.max(plotT + 10, Math.min(plotB - 18, yLast));
      ctx.fillStyle = lastColor;
      ctx.fillRect(plotR, clampedY - 9, this.padRight - 2, 28);
      ctx.fillStyle = '#071013';
      ctx.font = '700 10.5px monospace';
      ctx.fillText(this.formatPrice(last.close), plotR + 6, clampedY + 3);
      ctx.font = '600 9px monospace';
      ctx.fillText(this.getCountdownText(), plotR + 6, clampedY + 15);

      // Bottom Time Axis Labels
      ctx.fillStyle = COLORS.axisText;
      ctx.font = '10px monospace';
      ctx.textAlign = 'center';
      for (let i = vStart; i <= vEnd; i++) {
        if (i % timeEvery === 0) {
          const x = xForIndex(i);
          if (x > plotL + 22 && x < plotR - 22) {
            ctx.fillText(this.formatTime(this.candles[i].time), x, plotB + 16);
          }
        }
      }

      // Crosshair Axis Badges
      if (hoverPrice != null) {
        ctx.fillStyle = '#334155';
        ctx.fillRect(plotR, this.mouse.y - 9, this.padRight - 2, 18);
        ctx.fillStyle = '#f8fafc';
        ctx.font = '600 10px monospace';
        ctx.textAlign = 'left';
        ctx.fillText(this.formatPrice(hoverPrice), plotR + 6, this.mouse.y + 3);
      }
      if (hoverCandle) {
        const tx = Math.max(plotL + 42, Math.min(plotR - 42, this.mouse.x));
        ctx.fillStyle = '#334155';
        ctx.fillRect(tx - 40, plotB + 2, 80, 18);
        ctx.fillStyle = '#f8fafc';
        ctx.font = '600 9.5px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(this.formatTime(hoverCandle.time, true), tx, plotB + 14);
      }

      if (this.onCrosshair) {
        this.onCrosshair(hoverCandle || last);
      }

      ctx.restore();
    }
  }

  global.ICTChart = ICTChart;
})(window);
