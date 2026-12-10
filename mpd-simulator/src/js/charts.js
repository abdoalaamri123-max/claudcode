// Canvas strip charts (time series) and the depth operating-window chart.
// Thin 2px lines, recessive grid, legend in the panel header, crosshair and
// tooltip on hover. Colours come from CSS custom properties so themes apply.

import { toU, uLabel, fmt } from './units.js';

let css = {};
export function refreshChartColors() {
  const s = getComputedStyle(document.documentElement);
  const g = (n) => s.getPropertyValue(n).trim();
  css = {
    bg: g('--chart-bg'), grid: g('--grid'), ink: g('--ink'), muted: g('--muted'), line: g('--line-2'), accent: g('--accent'),
    s1: g('--s1'), s2: g('--s2'), s3: g('--s3'), s4: g('--s4'), s5: g('--s5'), s6: g('--s6'), s7: g('--s7'), s8: g('--s8'),
    crit: g('--crit'), warn: g('--warn'), good: g('--good'),
  };
}
export const color = (k) => css[k] || k;

function niceStep(range, target) {
  const raw = range / Math.max(1, target);
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  return (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p;
}

function fitCanvas(cv) {
  const r = cv.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, W: r.width, H: r.height };
}

const fmtTime = (t) => {
  const s = Math.max(0, Math.round(t));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return (h ? `${h}:` : '') + `${String(m).padStart(h ? 2 : 1, '0')}:${String(x).padStart(2, '0')}`;
};

export class StripChart {
  // series: [{key, label, color, dash, kind}] ; kind = unit kind for values
  constructor(canvas, { series, kind, legendEl, window = 300, minSpan = 10, title }) {
    this.cv = canvas; this.series = series; this.kind = kind; this.window = window; this.minSpan = minSpan; this.title = title;
    this.legendEl = legendEl;
    this.tip = canvas.parentElement.querySelector('.ctip');
    this.hoverX = null;
    const mv = (e) => { const r = canvas.getBoundingClientRect(); this.hoverX = e.clientX - r.left; this.hoverY = e.clientY - r.top; }; canvas.addEventListener('pointermove', mv); canvas.addEventListener('pointerdown', mv);
    canvas.addEventListener('mouseleave', () => { this.hoverX = null; if (this.tip) this.tip.hidden = true; });
    canvas.addEventListener('touchmove', (e) => { const r = canvas.getBoundingClientRect(); this.hoverX = e.touches[0].clientX - r.left; this.hoverY = 20; }, { passive: true });
    this.renderLegend();
  }

  renderLegend() {
    if (!this.legendEl) return;
    this.legendEl.innerHTML = this.series.map((s) => `<span><i class="sw${s.dash ? ' dash' : ''}" style="border-color:${color(s.color)}"></i>${s.label}</span>`).join('') + `<span class="muted">${this.kind ? uLabel(this.kind) : '%'}</span>`;
  }

  draw(hist, now) {
    const { ctx, W, H } = fitCanvas(this.cv);
    const L = 52, R = 10, T = 8, B = 20;
    ctx.fillStyle = color('bg'); ctx.fillRect(0, 0, W, H);
    const t0 = Math.max(0, now - this.window), t1 = t0 + this.window;
    let i0 = hist.length - 1;
    while (i0 > 0 && hist[i0 - 1].t >= t0) i0--;
    const data = hist.slice(Math.max(0, i0 - 1));
    const conv = (v) => (this.kind ? toU(this.kind, v) : v);
    let lo = Infinity, hi = -Infinity;
    for (const d of data) for (const s of this.series) { const v = d[s.key]; if (isFinite(v)) { const c = conv(v); if (c < lo) lo = c; if (c > hi) hi = c; } }
    if (!isFinite(lo)) { lo = 0; hi = 1; }
    const span = Math.max(hi - lo, this.kind ? toU(this.kind, this.minSpan) - toU(this.kind, 0) : this.minSpan);
    const mid = (hi + lo) / 2;
    lo = mid - span * 0.6; hi = mid + span * 0.6;
    if (this.floor0 && lo < 0 && (hi - lo) > 0) lo = Math.min(lo, 0);
    if (this.fixed) { lo = this.fixed[0]; hi = this.fixed[1]; }
    const step = niceStep(hi - lo, Math.max(3, Math.floor((H - T - B) / 34)));
    lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
    const X = (t) => L + ((t - t0) / (t1 - t0)) * (W - L - R);
    const Y = (v) => T + (1 - (v - lo) / (hi - lo || 1)) * (H - T - B);
    ctx.font = '11px system-ui, sans-serif';
    ctx.strokeStyle = color('grid'); ctx.lineWidth = 1; ctx.fillStyle = color('muted');
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    const dec = step < 1 ? Math.min(3, Math.ceil(-Math.log10(step))) : 0;
    for (let v = lo; v <= hi + step * 0.01; v += step) {
      const y = Math.round(Y(v)) + 0.5;
      ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(W - R, y); ctx.stroke();
      ctx.fillText(v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }), L - 5, y);
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    const tStep = niceStep(this.window, Math.max(2, Math.floor((W - L) / 90)));
    for (let t = Math.ceil(t0 / tStep) * tStep; t <= t1; t += tStep) {
      if (t < 0) continue;
      const x = Math.round(X(t)) + 0.5;
      ctx.beginPath(); ctx.moveTo(x, T); ctx.lineTo(x, H - B); ctx.stroke();
      ctx.fillText(fmtTime(t), x, H - B + 4);
    }
    ctx.save();
    ctx.beginPath(); ctx.rect(L, T, W - L - R, H - T - B); ctx.clip();
    for (const s of this.series) {
      ctx.strokeStyle = color(s.color); ctx.lineWidth = s.width || 2; ctx.setLineDash(s.dash ? [6, 4] : []);
      ctx.beginPath();
      let pen = false;
      for (const d of data) {
        const v = d[s.key];
        if (!isFinite(v)) { pen = false; continue; }
        const x = X(d.t), y = Y(conv(v));
        if (!pen) { ctx.moveTo(x, y); pen = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore(); ctx.setLineDash([]);
    // hover
    if (this.hoverX !== null && this.hoverX > L && data.length) {
      const tt = t0 + ((this.hoverX - L) / (W - L - R)) * (t1 - t0);
      let best = data[0];
      for (const d of data) if (Math.abs(d.t - tt) < Math.abs(best.t - tt)) best = d;
      const x = X(best.t);
      ctx.strokeStyle = color('muted'); ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(x, T); ctx.lineTo(x, H - B); ctx.stroke(); ctx.setLineDash([]);
      for (const s of this.series) {
        const v = best[s.key]; if (!isFinite(v)) continue;
        ctx.fillStyle = color(s.color); ctx.strokeStyle = color('bg'); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, Y(conv(v)), 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      if (this.tip) {
        const rows = this.series.map((s) => {
          const v = best[s.key];
          const txt = !isFinite(v) ? '—' : this.kind ? fmt(this.kind, v, this.extraDec || 0) : v.toFixed(1);
          return `<div class="row"><span><i class="sw" style="background:${color(s.color)}"></i>${s.label}</span><b>${txt}</b></div>`;
        }).join('');
        this.tip.innerHTML = `<div class="muted">t = ${fmtTime(best.t)}${best.md ? ` · bit ${fmt('depth', best.md)} ${uLabel('depth')}` : ''}</div>${rows}`;
        this.tip.hidden = false;
        const tw = this.tip.offsetWidth;
        this.tip.style.left = `${x + 12 + tw > W ? x - tw - 12 : x + 12}px`;
        this.tip.style.top = `${Math.max(4, Math.min(H - this.tip.offsetHeight - 4, (this.hoverY || 10) - 20))}px`;
      }
    }
  }
}

// Depth (TVD) vs equivalent density: pore, fracture, static mud, live ECD.
export class DepthChart {
  constructor(canvas, legendEl) {
    this.cv = canvas; this.legendEl = legendEl;
    this.tip = canvas.parentElement.querySelector('.ctip');
    this.hoverY = null;
    const mv = (e) => { const r = canvas.getBoundingClientRect(); this.hoverY = e.clientY - r.top; this.hoverX = e.clientX - r.left; }; canvas.addEventListener('pointermove', mv); canvas.addEventListener('pointerdown', mv);
    canvas.addEventListener('mouseleave', () => { this.hoverY = null; if (this.tip) this.tip.hidden = true; });
    this.renderLegend();
  }
  renderLegend() {
    const it = [['s8', 'Pore', true], ['s7', 'Fracture', true], ['muted', 'Static mud', true], ['s1', 'ECD (live)', false], ['s3', 'Target BHP', false]];
    this.legendEl.innerHTML = it.map(([c, l, d]) => `<span><i class="sw${d ? ' dash' : ''}" style="border-color:${color(c)}"></i>${l}</span>`).join('') + `<span class="muted">${uLabel('dens')} vs TVD ${uLabel('depth')}</span>`;
  }
  draw(sim) {
    const { ctx, W, H } = fitCanvas(this.cv);
    const prof = sim.profile || [];
    const o = sim.out, w = sim.well;
    ctx.fillStyle = color('bg'); ctx.fillRect(0, 0, W, H);
    if (prof.length < 2) return;
    const L = 56, R = 64, T = 10, B = 26;
    const maxTvd = o.tdTvd * 1.04;
    let lo = Infinity, hi = -Infinity;
    for (const p of prof) { if (p.tvd < 300) continue; lo = Math.min(lo, p.pore, p.ecd, w.mud.mw); hi = Math.max(hi, p.frac, p.ecd); }
    lo = Math.floor((lo - 0.4) * 2) / 2; hi = Math.ceil((hi + 0.4) * 2) / 2;
    const cv = (v) => toU('dens', v);
    const X = (v) => L + ((v - lo) / (hi - lo)) * (W - L - R);
    const Y = (t) => T + (t / maxTvd) * (H - T - B);
    // hazard zones
    const pts = prof.filter((p) => p.tvd > 50);
    ctx.save(); ctx.beginPath(); ctx.rect(L, T, W - L - R, H - T - B); ctx.clip();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = color('crit'); ctx.beginPath(); ctx.moveTo(X(lo), Y(pts[0].tvd)); for (const p of pts) ctx.lineTo(X(p.pore), Y(p.tvd)); ctx.lineTo(X(lo), Y(pts[pts.length - 1].tvd)); ctx.fill();
    ctx.fillStyle = color('warn'); ctx.beginPath(); ctx.moveTo(X(hi), Y(pts[0].tvd)); for (const p of pts) ctx.lineTo(X(p.frac), Y(p.tvd)); ctx.lineTo(X(hi), Y(pts[pts.length - 1].tvd)); ctx.fill();
    ctx.globalAlpha = 0.08; ctx.fillStyle = color('good');
    ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(X(p.pore), Y(p.tvd)) : ctx.moveTo(X(p.pore), Y(p.tvd)))); for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(X(pts[i].frac), Y(pts[i].tvd)); ctx.fill();
    ctx.globalAlpha = 1; ctx.restore();
    // grid
    ctx.font = '11px system-ui, sans-serif'; ctx.strokeStyle = color('grid'); ctx.fillStyle = color('muted'); ctx.lineWidth = 1;
    const dStep = niceStep(toU('depth', maxTvd), 7);
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let d = 0; d <= toU('depth', maxTvd); d += dStep) { const y = Math.round(Y(d / toU('depth', 1))) + 0.5; ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(W - R, y); ctx.stroke(); ctx.fillText(d.toLocaleString('en-US'), L - 5, y); }
    const eStep = niceStep(cv(hi) - cv(lo), Math.max(3, Math.floor((W - L - R) / 70)));
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    const dec = eStep < 1 ? Math.min(2, Math.ceil(-Math.log10(eStep))) : 0;
    for (let e = Math.ceil(cv(lo) / eStep) * eStep; e <= cv(hi); e += eStep) { const x = Math.round(X(e / cv(1))) + 0.5; ctx.beginPath(); ctx.moveTo(x, T); ctx.lineTo(x, H - B); ctx.stroke(); ctx.fillText(e.toFixed(dec), x, H - B + 5); }
    // casing / open-hole bar on the right
    const barX = W - R + 10;
    for (let i = 1; i < prof.length; i++) {
      const a = prof[i - 1], b = prof[i];
      ctx.fillStyle = b.kind === 'open' ? '#8a6d3b' : b.kind === 'riser' ? '#3b6d8a' : '#8b97a5';
      ctx.fillRect(barX, Y(a.tvd), 8, Math.max(1, Y(b.tvd) - Y(a.tvd)));
    }
    ctx.fillStyle = color('muted'); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('cased', barX + 11, Y(o.shoeTvd * 0.5));
    if (o.tdTvd - o.shoeTvd > 200) ctx.fillText('open', barX + 11, Y((o.shoeTvd + o.tdTvd) / 2));
    // curves
    const line = (key, c, dash, wdt = 2) => {
      ctx.strokeStyle = color(c); ctx.lineWidth = wdt; ctx.setLineDash(dash ? [6, 4] : []);
      ctx.beginPath(); pts.forEach((p, i) => { const v = typeof key === 'function' ? key(p) : p[key]; i ? ctx.lineTo(X(v), Y(p.tvd)) : ctx.moveTo(X(v), Y(p.tvd)); }); ctx.stroke();
    };
    ctx.save(); ctx.beginPath(); ctx.rect(L, T, W - L - R, H - T - B); ctx.clip();
    line('pore', 's8', true); line('frac', 's7', true); line(() => w.mud.mw, 'muted', true, 1.5); line('ecd', 's1', false, 2.5);
    ctx.setLineDash([]); ctx.restore();
    // target BHP marker at TD
    if (sim.ctl.mode === 'CBHP') {
      const te = sim.ctl.bhpSp / (0.051948 * o.tdTvd);
      ctx.strokeStyle = color('s3'); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(X(te), Y(o.tdTvd) - 10); ctx.lineTo(X(te), Y(o.tdTvd) + 4); ctx.stroke();
      ctx.fillStyle = color('s3'); ctx.beginPath(); ctx.arc(X(te), Y(o.tdTvd), 4, 0, 7); ctx.fill();
    }
    // shoe and bit
    ctx.strokeStyle = color('ink'); ctx.lineWidth = 1; ctx.setLineDash([2, 3]);
    ctx.beginPath(); ctx.moveTo(L, Y(o.shoeTvd)); ctx.lineTo(W - R, Y(o.shoeTvd)); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = color('ink'); ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
    ctx.fillText(`shoe ${fmt('depth', o.shoeTvd)}`, L + 4, Y(o.shoeTvd) - 2);
    ctx.beginPath(); ctx.moveTo(L, Y(o.bitTvd)); ctx.lineTo(L + 10, Y(o.bitTvd) - 5); ctx.lineTo(L + 10, Y(o.bitTvd) + 5); ctx.fill();
    ctx.textBaseline = 'middle'; ctx.fillText(`bit ${fmt('depth', o.bitTvd)}`, L + 14, Y(o.bitTvd) - (Math.abs(o.bitTvd - o.shoeTvd) < 200 ? 12 : 0));
    // bit HUD
    ctx.textAlign = 'right'; ctx.textBaseline = 'top'; ctx.fillStyle = color('ink');
    ctx.fillText(`ECD @TD ${fmt('dens', o.ecdBit)} ${uLabel('dens')}`, W - R - 4, T + 2);
    ctx.fillStyle = o.marginPore < 0 ? color('crit') : color('muted');
    ctx.fillText(`above pore +${fmt('press', o.marginPore)} ${uLabel('press')}`, W - R - 4, T + 17);
    ctx.fillStyle = o.marginFrac < 0 ? color('crit') : color('muted');
    ctx.fillText(`below frac ${fmt('press', o.marginFrac)} ${uLabel('press')}`, W - R - 4, T + 32);
    // hover
    if (this.hoverY !== null && this.hoverY > T && this.hoverY < H - B) {
      const tv = ((this.hoverY - T) / (H - T - B)) * maxTvd;
      let p = pts[0];
      for (const q of pts) if (Math.abs(q.tvd - tv) < Math.abs(p.tvd - tv)) p = q;
      const y = Y(p.tvd);
      ctx.strokeStyle = color('accent'); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(W - R, y); ctx.stroke();
      ctx.globalAlpha = 0.35; ctx.fillStyle = color('good'); ctx.fillRect(X(p.pore), y - 3, X(p.frac) - X(p.pore), 6); ctx.globalAlpha = 1;
      ctx.fillStyle = color('s1'); ctx.beginPath(); ctx.arc(X(p.ecd), y, 4, 0, 7); ctx.fill();
      if (this.tip) {
        const G = 0.051948;
        this.tip.innerHTML = `<div><b>${p.kind === 'open' ? 'OPEN HOLE' : p.kind === 'riser' ? 'RISER' : 'CASED'}</b> · MD ${fmt('depth', p.md)} · TVD ${fmt('depth', p.tvd)} ${uLabel('depth')}</div>
          <div class="row"><span>ECD</span><b>${fmt('dens', p.ecd)} ${uLabel('dens')}</b></div>
          <div class="row"><span>Pressure</span><span>${fmt('press', p.P)} ${uLabel('press')}</span></div>
          <div class="row"><span>Pore / frac</span><span>${fmt('dens', p.pore)} / ${fmt('dens', p.frac)}</span></div>
          <div class="row"><span>Over pore</span><span>${fmt('press', p.P - p.pore * G * p.tvd)} ${uLabel('press')}</span></div>
          <div class="row"><span>Below frac</span><span>${fmt('press', p.frac * G * p.tvd - p.P)} ${uLabel('press')}</span></div>
          <div class="row"><span>Fluid density</span><span>${fmt('dens', p.dens)}</span></div>`;
        this.tip.hidden = false;
        const tw = this.tip.offsetWidth;
        const hx = this.hoverX || W / 2;
        this.tip.style.left = `${hx + 14 + tw > W ? hx - tw - 14 : hx + 14}px`;
        this.tip.style.top = `${Math.max(4, Math.min(H - this.tip.offsetHeight - 4, y - 30))}px`;
      }
    }
  }
}
