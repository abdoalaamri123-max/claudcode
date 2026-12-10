// 2D views: wellbore schematic, MPD P&ID, directional survey, BHA stack.
// Each view draws to its own canvas and answers hover queries with HTML.

import { color } from './charts.js';
import { fmt, fmtU, uLabel } from './units.js';
import { FLUIDS } from './fluids.js';
import { holeAt, pipeAt, deepestShoe } from './well.js';

function fit(cv) {
  const r = cv.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, W: r.width, H: r.height };
}
const row = (k, v) => `<div class="row"><span>${k}</span><span>${v}</span></div>`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ------------------------------------------------------------------ wellbore
export class WellView {
  constructor(cv) { this.cv = cv; this.phase = 0; }
  draw(sim, dt) {
    const { ctx, W, H } = fit(this.cv);
    this.W = W; this.H = H;
    const w = sim.well, o = sim.out;
    const T = 100, B = 16, L = 58;
    const colW = Math.min(W * 0.46, 260);
    const cx = L + 20 + colW / 2;
    const maxMd = w.holeTD * 1.03;
    const Y = (md) => T + (md / maxMd) * (H - T - B);
    const maxD = Math.max(w.offshore ? w.riserId : 0, ...w.casings.map((c) => c.od + 3), ...w.openHole.map((x) => x.dia + 2), w.bitSize + 2);
    const k = (colW / 2) / (maxD / 2);
    this.geo = { T, B, L, cx, k, Y, maxMd };
    ctx.fillStyle = color('bg'); ctx.fillRect(0, 0, W, H);
    // formation bands (sample lithology shading)
    const bands = ['#3a2f22', '#43372a', '#3b3326', '#4a3b2b', '#362c20'];
    for (let i = 0, d = 0; d < maxMd; i++, d += 900 + (i % 3) * 400) {
      ctx.fillStyle = bands[i % bands.length]; ctx.globalAlpha = 0.55;
      ctx.fillRect(L, Y(d), W - L, Y(Math.min(maxMd, d + 900 + ((i + 1) % 3) * 400)) - Y(d));
    }
    ctx.globalAlpha = 1;
    // depth axis
    ctx.font = '11px system-ui, sans-serif'; ctx.fillStyle = color('muted'); ctx.strokeStyle = color('grid'); ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    const stepFt = [250, 500, 1000, 2000, 2500, 5000].find((s) => (H - T) / (maxMd / s) > 40) || 5000;
    for (let d = 0; d <= maxMd; d += stepFt) { const y = Math.round(Y(d)) + 0.5; ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(L + 8, y); ctx.stroke(); ctx.fillText(fmt('depth', d), L - 4, y); }
    ctx.save(); ctx.translate(12, (H + T) / 2); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'center'; ctx.fillText(`MD (${uLabel('depth')})`, 0, 0); ctx.restore();

    // segments for fill
    const nodes = [...new Set([0, sim.bitMD, w.holeTD, ...sim.layout.flatMap((s) => [s.top, s.bottom]), ...w.casings.flatMap((c) => [c.top || 0, c.shoe]), ...w.openHole.flatMap((x) => [x.top, x.bottom])])].filter((d) => d >= 0 && d <= w.holeTD).sort((a, b) => a - b);
    // hole / annulus fill by fluid
    const ann = sim.annRanges();
    const fluidAt = (md) => { for (const r of ann) if (md <= r.bot + 0.01 && md >= r.top - 0.01) return r; return null; };
    const stepPx = 2;
    for (let y = Y(0); y < Y(w.holeTD); y += stepPx) {
      const md = ((y - T) / (H - T - B)) * maxMd;
      const p = md <= sim.bitMD ? pipeAt(sim.layout, md) : null;
      const h = holeAt(w, md, p ? p.od : 0);
      const od = p ? (p.idx === 0 && !sim.stringOverride ? 0 : p.od) : 0;
      const f = fluidAt(md);
      ctx.fillStyle = f ? FLUIDS[f.f]?.color || '#8a6d3b' : '#8a6d3b';
      const hw = (h.d / 2) * k, pw = (od / 2) * k;
      ctx.fillRect(cx - hw, y, hw - pw, stepPx + 0.5); ctx.fillRect(cx + pw, y, hw - pw, stepPx + 0.5);
    }
    // gas bubbles animation
    this.phase += dt;
    for (const r of ann) if (FLUIDS[r.f]?.gas) {
      const y0 = Y(r.top), y1 = Y(r.bot);
      for (let i = 0; i < Math.max(3, (y1 - y0) / 5); i++) {
        const yy = y0 + ((i * 37 + this.phase * 22) % Math.max(4, y1 - y0 + 6));
        const md = ((yy - T) / (H - T - B)) * maxMd;
        const hw = (holeAt(w, md).d / 2) * k;
        const xx = cx + ((i * 53) % 100 > 50 ? 1 : -1) * (hw * (0.5 + ((i * 29) % 40) / 100));
        ctx.fillStyle = '#ffb3a6'; ctx.beginPath(); ctx.arc(xx, yy, 2 + (i % 3), 0, 7); ctx.fill();
      }
    }
    // cement behind casing: assume original casing cemented 1,500 ft above shoe; new casing uses TOC
    const toc = sim.topOfCement();
    w.casings.forEach((c, i) => {
      const prevId = i > 0 ? w.casings[i - 1].id : null;
      const topC = c.cementTop ?? (i === 0 ? Math.max(0, c.shoe - 1500) : toc ?? c.shoe);
      const outer = (md) => (prevId && md <= w.casings[i - 1].shoe ? prevId : (w.openHole.find((x) => md >= x.top && md <= x.bottom)?.dia || c.od + 3));
      for (let y = Y(topC); y < Y(c.shoe); y += 3) {
        const md = ((y - T) / (H - T - B)) * maxMd;
        const ow = (outer(md) / 2) * k, cw = (c.od / 2) * k;
        if (ow <= cw) continue;
        ctx.fillStyle = '#9aa3ad'; ctx.globalAlpha = 0.65;
        ctx.fillRect(cx - ow, y, ow - cw, 3); ctx.fillRect(cx + cw, y, ow - cw, 3);
      }
      ctx.globalAlpha = 1;
    });
    // casings
    for (const c of w.casings) {
      const y0 = Y(c.top || 0), y1 = Y(c.shoe);
      const ow = (c.od / 2) * k, iw = (c.id / 2) * k;
      ctx.fillStyle = '#c6ced8';
      ctx.fillRect(cx - ow, y0, ow - iw, y1 - y0); ctx.fillRect(cx + iw, y0, ow - iw, y1 - y0);
      ctx.fillStyle = '#e5e9ee';
      ctx.beginPath(); ctx.moveTo(cx - ow - 6, y1); ctx.lineTo(cx - ow, y1 - 9); ctx.lineTo(cx - ow, y1); ctx.fill();
      ctx.beginPath(); ctx.moveTo(cx + ow + 6, y1); ctx.lineTo(cx + ow, y1 - 9); ctx.lineTo(cx + ow, y1); ctx.fill();
    }
    // string
    const pipeR = sim.pipeRanges();
    const pipeFluidAt = (md) => { for (const r of pipeR) if (md >= r.top - 0.01 && md <= r.bot + 0.01) return r; return null; };
    for (let y = Y(0); y < Y(sim.bitMD); y += stepPx) {
      const md = ((y - T) / (H - T - B)) * maxMd;
      const p = pipeAt(sim.layout, md); if (!p) continue;
      const isBit = p.idx === 0 && !sim.stringOverride;
      if (isBit) continue;
      const ow = (p.od / 2) * k, iw = (Math.max(0.5, p.id) / 2) * k;
      ctx.fillStyle = p.od > 6 ? '#7f8a96' : '#aab4bf';
      ctx.fillRect(cx - ow, y, ow - iw, stepPx + 0.5); ctx.fillRect(cx + iw, y, ow - iw, stepPx + 0.5);
      const f = pipeFluidAt(md);
      ctx.fillStyle = f ? FLUIDS[f.f]?.color || '#8a6d3b' : '#8a6d3b';
      ctx.fillRect(cx - iw, y, iw * 2, stepPx + 0.5);
    }
    // bit
    if (sim.bitMD > 0 && !sim.stringOverride) {
      const yb = Y(sim.bitMD), bw = (w.bitSize / 2) * k;
      ctx.fillStyle = '#d9b44a';
      ctx.beginPath(); ctx.moveTo(cx - bw, yb - 10); ctx.lineTo(cx + bw, yb - 10); ctx.lineTo(cx + bw * 0.6, yb); ctx.lineTo(cx - bw * 0.6, yb); ctx.closePath(); ctx.fill();
      const rot = (this.phase * sim.drill.rpm / 10) % 6;
      ctx.fillStyle = '#5b4a14';
      for (let i = 0; i < 4; i++) { const xx = cx - bw * 0.8 + ((i * 1.5 + rot) % 6) / 6 * bw * 1.6; ctx.fillRect(xx, yb - 9, 2, 8); }
    } else if (sim.stringOverride && sim.bitMD > 0) {
      const yb = Y(sim.bitMD), bw = (sim.stringOverride.od / 2) * k;
      ctx.fillStyle = '#e5e9ee'; ctx.beginPath(); ctx.arc(cx, yb - bw * 0.3, bw, 0, Math.PI); ctx.fill();
    }
    // flow arrows
    const q = sim.pump.q;
    if (q > 5) {
      const sp = (this.phase * q) / 18;
      ctx.strokeStyle = '#ffffffaa'; ctx.lineWidth = 1.5;
      for (let y = Y(0) + (sp % 40); y < Y(sim.bitMD) - 12; y += 40) { ctx.beginPath(); ctx.moveTo(cx, y); ctx.lineTo(cx, y + 9); ctx.moveTo(cx - 3, y + 5); ctx.lineTo(cx, y + 9); ctx.lineTo(cx + 3, y + 5); ctx.stroke(); }
      for (let y = Y(sim.bitMD) - (sp % 40); y > Y(0) + 12; y -= 40) {
        const md = ((y - T) / (H - T - B)) * maxMd; const p = pipeAt(sim.layout, md); const h = holeAt(w, md, p ? p.od : 0);
        const xo = ((h.d + (p ? p.od : 0)) / 4) * k;
        for (const s of [-1, 1]) { const x = cx + s * xo; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 9); ctx.moveTo(x - 3, y - 5); ctx.lineTo(x, y - 9); ctx.lineTo(x + 3, y - 5); ctx.stroke(); }
      }
    }
    // surface stack (BOP, RCD) above depth zero
    const sx = cx, sy = T - 6;
    ctx.fillStyle = '#c0392b'; ctx.fillRect(sx - 26, sy - 18, 52, 18); // BOP
    ctx.fillStyle = '#e67e22'; ctx.fillRect(sx - 18, sy - 34, 36, 15); // RCD
    ctx.fillStyle = color('ink'); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.font = '11px system-ui, sans-serif';
    ctx.fillText('RCD', sx + 22, sy - 26); ctx.fillText('BOP', sx + 30, sy - 9);
    ctx.strokeStyle = '#e67e22'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(sx + 18, sy - 28); ctx.lineTo(sx + 70, sy - 28); ctx.lineTo(sx + 70, sy - 50); ctx.stroke();
    ctx.fillText(`to choke · SBP ${fmtU('press', o.sbp)}`, sx + 76, sy - 50);
    // right labels
    const lx = cx + colW / 2 + 20;
    ctx.fillStyle = color('ink');
    const label = (md, txt, c) => { const y = Y(md); ctx.strokeStyle = c || color('muted'); ctx.lineWidth = 1; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(cx + colW / 2, y); ctx.lineTo(lx - 4, y); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = c || color('ink'); ctx.fillText(txt, lx, y); };
    for (const c of w.casings) label(c.shoe, `${c.name} shoe ${fmtU('depth', c.shoe)}`);
    if (toc !== null) label(toc, `TOC ${fmtU('depth', toc)}`, '#cfd6dd');
    label(sim.bitMD, `${sim.stringOverride ? 'Casing shoe (running)' : 'Bit'} ${fmtU('depth', sim.bitMD)} · PWD ${fmtU('press', o.pBit)}`, color('accent'));
    if (sim.bitMD < w.holeTD - 5) label(w.holeTD, `Hole TD ${fmtU('depth', w.holeTD)}`);
    // legend of fluids in hole
    const used = [...new Set([...ann.map((r) => r.f), ...pipeR.map((r) => r.f)])];
    let ly = T + 6;
    ctx.textBaseline = 'middle';
    for (const f of used) { ctx.fillStyle = FLUIDS[f]?.color || '#888'; ctx.fillRect(W - 120, ly - 5, 12, 10); ctx.fillStyle = color('ink'); ctx.fillText(FLUIDS[f]?.name || f, W - 104, ly); ly += 16; }
    // header
    ctx.fillStyle = color('ink'); ctx.font = '600 12px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText(`${w.name} · ${w.mud.name} · BHP ${fmtU('press', o.bhp)} · ECD ${fmt('dens', o.ecdBit)} ${uLabel('dens')}`, 10, 8);
    ctx.font = '11px system-ui, sans-serif'; ctx.fillStyle = color('muted');
    ctx.fillText('Width exaggerated; depth to scale. Hover for readings.', 10, 24);
  }
  hover(sim, x, y) {
    const g = this.geo; if (!g || y < g.T || y > this.H - g.B) return null;
    const md = ((y - g.T) / (this.H - g.T - g.B)) * g.maxMd;
    if (md > sim.well.holeTD) return null;
    const s = sim.surveyAt(md);
    const p = md <= sim.bitMD ? pipeAt(sim.layout, md) : null;
    const h = holeAt(sim.well, md, p ? p.od : 0);
    const P = sim.pressureAt(md);
    const node = sim.profile.reduce((a, b) => (Math.abs(b.md - md) < Math.abs(a.md - md) ? b : a), sim.profile[0]);
    const f = sim.annRanges().find((r) => md <= r.bot + 0.01 && md >= r.top - 0.01);
    return `<b>MD ${fmtU('depth', md)}</b> · TVD ${fmtU('depth', s.tvd)}` +
      row('Inclination / azimuth', `${s.inc.toFixed(2)}° / ${s.azi.toFixed(1)}°`) +
      row('Hole', `${esc(h.name)} (${fmt('dia', h.d)} ${uLabel('dia')})`) +
      row('String', p ? `${esc(p.name)} ${fmt('dia', p.od)} ${uLabel('dia')}` : 'below bit') +
      row('Annulus fluid', f ? `${FLUIDS[f.f]?.name} ${fmt('dens', f.dens)} ${uLabel('dens')}` : '—') +
      row('Pressure', fmtU('press', P)) +
      row('ECD', `${fmt('dens', node.ecd)} ${uLabel('dens')}`) +
      row('Pore / frac', `${fmt('dens', node.pore)} / ${fmt('dens', node.frac)} ${uLabel('dens')}`);
  }
}

// ------------------------------------------------------------------ P&ID
export class PidView {
  constructor(cv) { this.cv = cv; this.phase = 0; this.items = []; }
  draw(sim, dt) {
    const { ctx, W, H } = fit(this.cv);
    this.phase += dt;
    const o = sim.out, P = sim.pump, w = sim.well;
    ctx.fillStyle = color('bg'); ctx.fillRect(0, 0, W, H);
    const gx = (v) => 20 + v * (W - 40), gy = (v) => 30 + v * (H - 60);
    const items = [];
    const box = (id, x, y, bw, bh, label, sub, stroke, info) => {
      const X = gx(x) - bw / 2, Yy = gy(y) - bh / 2;
      ctx.fillStyle = color('chart-bg') || '#111'; ctx.fillStyle = '#1b2633'; ctx.strokeStyle = stroke || color('line'); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(X, Yy, bw, bh, 7) : ctx.rect(X, Yy, bw, bh); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e6edf5'; ctx.font = '600 11.5px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(label, X + bw / 2, Yy + bh / 2 - (sub ? 7 : 0));
      if (sub) { ctx.font = '11px system-ui, sans-serif'; ctx.fillStyle = '#9fb3c8'; ctx.fillText(sub, X + bw / 2, Yy + bh / 2 + 8); }
      items.push({ id, x0: X, y0: Yy, x1: X + bw, y1: Yy + bh, label, info });
      return { x: gx(x), y: gy(y), X, Y: Yy, bw, bh };
    };
    const flowLine = (pts, q, c, width = 4) => {
      ctx.strokeStyle = c; ctx.lineWidth = width; ctx.lineJoin = 'round';
      ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
      if (Math.abs(q) > 1) {
        ctx.strokeStyle = '#ffffffcc'; ctx.lineWidth = 2; ctx.setLineDash([6, 14]); ctx.lineDashOffset = -((this.phase * q) / 6) % 20;
        ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); ctx.setLineDash([]);
      }
    };
    const fluidCol = FLUIDS[sim.suction.f]?.color || '#8a6d3b';
    const topSeg = sim.ann.segs[sim.ann.segs.length - 1];
    const retCol = topSeg ? (FLUIDS[topSeg.f]?.gas ? '#ff7a59' : FLUIDS[topSeg.f]?.color) : '#8a6d3b';
    // layout
    const pits = { x: 0.1, y: 0.95 }, pump = { x: 0.1, y: 0.55 }, spm = { x: 0.1, y: 0.1 }, td = { x: 0.36, y: 0.1 };
    const rcd = { x: 0.36, y: 0.36 }, bop = { x: 0.36, y: 0.52 }, well = { x: 0.36, y: 0.74 };
    const choke = { x: 0.62, y: 0.36 }, cor = { x: 0.88, y: 0.2 }, mgs = { x: 0.9, y: 0.56 }, shk = { x: 0.66, y: 0.95 }, bpp = { x: 0.62, y: 0.62 };
    // lines first
    flowLine([[gx(pits.x), gy(pits.y)], [gx(pump.x), gy(pump.y)]], P.q, fluidCol);
    void 0;
    flowLine([[gx(pump.x), gy(pump.y)], [gx(spm.x), gy(spm.y)], [gx(td.x), gy(td.y)]], P.q, fluidCol);
    flowLine([[gx(td.x), gy(td.y)], [gx(rcd.x), gy(rcd.y)], [gx(bop.x), gy(bop.y)], [gx(well.x), gy(well.y)]], P.q, fluidCol, 6);
    flowLine([[gx(rcd.x) + 10, gy(rcd.y)], [gx(choke.x), gy(choke.y)]], o.qChoke - P.bp, retCol, 5);
    flowLine([[gx(choke.x), gy(choke.y)], [gx(choke.x), gy(cor.y)], [gx(cor.x), gy(cor.y)]], o.qChoke, retCol, 5);
    flowLine([[gx(cor.x), gy(cor.y)], [gx(mgs.x), gy(cor.y)], [gx(mgs.x), gy(mgs.y)]], o.qChoke, retCol, 5);
    flowLine([[gx(mgs.x), gy(mgs.y)], [gx(mgs.x), gy(shk.y)], [gx(shk.x), gy(shk.y)]], o.qChoke, retCol === '#ff7a59' ? '#8a6d3b' : retCol, 5);
    flowLine([[gx(shk.x), gy(shk.y)], [gx(pits.x), gy(pits.y)]], o.qChoke + o.qLeak, '#8a6d3b', 5);
    flowLine([[gx(pits.x) + 40, gy(pits.y) - 12], [gx(0.5), gy(0.84)], [gx(bpp.x), gy(0.84)], [gx(bpp.x), gy(bpp.y)], [gx(bpp.x), gy(choke.y)]], P.bp, fluidCol, 3);
    if (o.qLeak > 0.1) flowLine([[gx(rcd.x) - 10, gy(rcd.y)], [gx(0.22), gy(rcd.y)], [gx(0.22), gy(0.88)], [gx(shk.x) - 40, gy(0.88)], [gx(shk.x) - 40, gy(shk.y)]], o.qLeak, '#d35400', 2);
    if (o.gasRate > 0.01) flowLine([[gx(mgs.x), gy(mgs.y) - 30], [gx(mgs.x), gy(0.02)]], o.gasRate * 42 * 3, '#ff7a59', 3);
    // equipment
    box('pits', pits.x, pits.y, 110, 46, 'Active pits', `${fmtU('vol', sim.pit.vol)} · Δ ${fmt('vol', o.pitGain)}`, null, () => row('Active volume', fmtU('vol', sim.pit.vol)) + row('Gain / loss', fmtU('vol', o.pitGain)) + row('Suction fluid', FLUIDS[sim.suction.f]?.name) + row('Gas vented (cum.)', fmtU('vol', sim.pit.gasOut, 1)));
    box('pump', pump.x, pump.y, 120, 50, 'Rig mud pumps', `${fmtU('flow', P.q)} · ${Math.round(o.spm)} spm`, sim.faults.pumpTrip ? color('crit') : color('accent'), () => row('Flow rate', fmtU('flow', P.q)) + row('Set point', fmtU('flow', P.sp)) + row('Strokes', `${Math.round(o.spm)} spm`) + row('Status', sim.faults.pumpTrip ? 'TRIPPED' : 'running'));
    box('spm', spm.x, spm.y, 120, 44, 'Standpipe', `SPP ${fmtU('press', o.spp)}`, null, () => row('Standpipe pressure', fmtU('press', o.spp)) + row('String friction', fmtU('press', o.pipeFric)) + row('Bit Δp', fmtU('press', o.bitDp)) + row('Motor Δp', fmtU('press', o.motorDp)));
    box('td', td.x, td.y, 120, 44, 'Top drive', `${Math.round(sim.drill.rpm)} rpm · ${fmt('torque', sim.drill.torque)} ${uLabel('torque')}`, null, () => row('Rotary speed', `${Math.round(sim.drill.rpm)} rpm`) + row('Torque', fmtU('torque', sim.drill.torque)) + row('Hookload', fmtU('weight', sim.drill.hookload)));
    box('rcd', rcd.x, rcd.y, 110, 40, 'RCD', sim.faults.rcdLeak > 0 ? `LEAK ${fmt('flow', o.qLeak)}` : 'sealed', sim.faults.rcdLeak ? color('crit') : '#e67e22', () => row('Rotating control device', 'closed-loop seal') + row('Wellhead pressure', fmtU('press', o.sbp)) + row('Seal leak', fmtU('flow', o.qLeak)) + row('Rated (dynamic)', `${fmt('press', 1500)} ${uLabel('press')}`));
    box('bop', bop.x, bop.y, 120, 38, 'BOP stack', 'annular + 3 rams', '#c0392b', () => row('Configuration', 'Annular, pipe, blind/shear, pipe rams') + row('Status', 'open'));
    box('well', well.x, well.y, 120, 48, 'Well', `BHP ${fmtU('press', o.bhp)}`, color('accent'), () => row('BHP @TD', fmtU('press', o.bhp)) + row('PWD @bit', fmtU('press', o.pBit)) + row('ECD @TD', `${fmt('dens', o.ecdBit)} ${uLabel('dens')}`) + row('Bit / hole TD', `${fmt('depth', sim.bitMD)} / ${fmt('depth', w.holeTD)} ${uLabel('depth')}`));
    box('choke', choke.x, choke.y, 140, 54, 'MPD choke manifold', `${o.choke.toFixed(1)} % · SBP ${fmt('press', o.sbp)}`, color('s2'), () => row('Choke A opening', `${o.choke.toFixed(1)} %`) + row('Mode', sim.ctl.mode) + row('SBP / set point', `${fmt('press', o.sbp)} / ${fmt('press', o.sbpSp)} ${uLabel('press')}`) + row('Flow through choke', fmtU('flow', o.qChoke)) + row('Plugging / washout', `${Math.round(sim.faults.chokePlug * 100)} % / ${Math.round(sim.faults.chokeWash * 100)} %`));
    box('cor', cor.x, cor.y, 110, 44, 'Coriolis meter', `${fmtU('flow', o.flowOut)}`, sim.faults.coriolisFail ? color('crit') : null, () => row('Return flow (net of BP)', fmtU('flow', o.flowOut)) + row('Δ flow (out − in)', fmtU('flow', o.deltaFlow)) + row('Density', `${fmt('dens', topSeg?.dens || w.mud.mw)} ${uLabel('dens')}`) + row('Status', sim.faults.coriolisFail ? 'FROZEN' : 'ok'));
    box('mgs', mgs.x, mgs.y, 90, 60, 'MGS', o.gasRate > 0.01 ? `gas ${o.gasRate.toFixed(2)} bbl/min` : 'liquid', o.gasRate > 0.01 ? color('crit') : null, () => row('Mud-gas separator', 'atmospheric') + row('Gas rate', `${o.gasRate.toFixed(3)} bbl/min`) + row('Gas vented (cum.)', fmtU('vol', sim.pit.gasOut, 1)));
    box('shk', shk.x, shk.y, 110, 40, 'Shakers', 'solids control', null, () => row('Returns', fmtU('flow', o.qChoke + o.qLeak)) + row('Cuttings load', `${(o.ca * 100).toFixed(2)} % vol`));
    box('bpp', bpp.x, bpp.y, 120, 42, 'Backpressure pump', `${fmtU('flow', P.bp)}${P.bpAuto ? ' · auto' : ''}`, sim.faults.bpFail ? color('crit') : color('s3'), () => row('Flow', fmtU('flow', P.bp)) + row('Mode', P.bpAuto ? 'auto (keeps choke flow)' : 'manual') + row('Status', sim.faults.bpFail ? 'FAILED' : 'ok'));
    // choke gate indicator
    const c = { x: gx(choke.x), y: gy(choke.y) + 30 };
    ctx.fillStyle = '#0b131b'; ctx.fillRect(c.x - 50, c.y, 100, 6); ctx.fillStyle = color('s2'); ctx.fillRect(c.x - 50, c.y, o.choke, 6);
    ctx.fillStyle = color('muted'); ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText('Closed-loop MPD circulating system · hover any item', 10, 6);
    this.items = items;
  }
  hover(sim, x, y) {
    const it = this.items.find((i) => x >= i.x0 && x <= i.x1 && y >= i.y0 && y <= i.y1);
    return it ? `<b>${it.label}</b>${it.info()}` : null;
  }
}

// ------------------------------------------------------------------ survey
export class SurveyView {
  constructor(cv) { this.cv = cv; }
  draw(sim) {
    const { ctx, W, H } = fit(this.cv);
    const st = sim.st;
    ctx.fillStyle = color('bg'); ctx.fillRect(0, 0, W, H);
    const half = W >= 620;
    const pw = half ? W / 2 : W, ph = half ? H : H / 2;
    const plots = [
      { ox: 0, oy: 0, title: `Vertical section (az ${st.vsAzimuth?.toFixed(1)}°)`, x: (s) => s.vs, y: (s) => s.tvd, xl: 'VS', yl: 'TVD', inv: true },
      { ox: half ? pw : 0, oy: half ? 0 : ph, title: 'Plan view', x: (s) => s.ew, y: (s) => s.ns, xl: 'E/W', yl: 'N/S', inv: false },
    ];
    this.plots = [];
    for (const p of plots) {
      const L = p.ox + 56, R = p.ox + pw - 12, T = p.oy + 26, B = p.oy + ph - 26;
      let x0 = Math.min(...st.map(p.x), 0), x1 = Math.max(...st.map(p.x), 0), y0 = Math.min(...st.map(p.y), 0), y1 = Math.max(...st.map(p.y), 0);
      if (p.inv) { const pad = Math.max(50, (y1 - y0) * 0.05); y1 += pad; const span = Math.max(x1 - x0, (y1 - y0) * 0.08, 50); const cx = (x0 + x1) / 2; x0 = cx - span * 0.7; x1 = cx + span * 0.7; }
      else { const span = Math.max(x1 - x0, y1 - y0, 20) * 1.25; const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; x0 = cx - span / 2; x1 = cx + span / 2; y0 = cy - span / 2; y1 = cy + span / 2; }
      const X = (v) => L + ((v - x0) / (x1 - x0 || 1)) * (R - L);
      const Y = p.inv ? (v) => T + ((v - y0) / (y1 - y0 || 1)) * (B - T) : (v) => B - ((v - y0) / (y1 - y0 || 1)) * (B - T);
      ctx.strokeStyle = color('grid'); ctx.lineWidth = 1; ctx.strokeRect(L, T, R - L, B - T);
      ctx.fillStyle = color('ink'); ctx.font = '600 12px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText(p.title, L, p.oy + 6);
      ctx.font = '11px system-ui, sans-serif'; ctx.fillStyle = color('muted');
      const nice = (r, n) => { const raw = r / n, pw = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / pw; return (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * pw; };
      const sx = nice(x1 - x0, 4), sy = nice(y1 - y0, 5);
      ctx.strokeStyle = color('grid');
      for (let vx = Math.ceil(x0 / sx) * sx; vx <= x1; vx += sx) { ctx.beginPath(); ctx.moveTo(X(vx), T); ctx.lineTo(X(vx), B); ctx.stroke(); ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText(fmt('depth', vx), X(vx), B + 4); }
      for (let vy = Math.ceil(y0 / sy) * sy; vy <= y1; vy += sy) { ctx.beginPath(); ctx.moveTo(L, Y(vy)); ctx.lineTo(R, Y(vy)); ctx.stroke(); ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.fillText(fmt('depth', vy), L - 4, Y(vy)); }
      ctx.strokeStyle = color('s1'); ctx.lineWidth = 2; ctx.beginPath(); st.forEach((s, i) => (i ? ctx.lineTo(X(p.x(s)), Y(p.y(s))) : ctx.moveTo(X(p.x(s)), Y(p.y(s))))); ctx.stroke();
      for (const s of st) { ctx.fillStyle = color('s1'); ctx.beginPath(); ctx.arc(X(p.x(s)), Y(p.y(s)), 2.2, 0, 7); ctx.fill(); }
      const b = sim.surveyAt(sim.bitMD);
      ctx.fillStyle = color('s4'); ctx.beginPath(); ctx.arc(X(p.x(b)), Y(p.y(b)), 6, 0, 7); ctx.fill();
      ctx.fillStyle = color('ink'); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText('bit', X(p.x(b)) + 9, Y(p.y(b)));
      if (this.hoverSt && this.hoverPlot === p.title) { ctx.strokeStyle = color('accent'); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X(p.x(this.hoverSt)), Y(p.y(this.hoverSt)), 7, 0, 7); ctx.stroke(); }
      this.plots.push({ ...p, X, Y, L, R, T, B });
    }
    const last = st[st.length - 1];
    ctx.fillStyle = color('muted'); ctx.textAlign = 'right'; ctx.textBaseline = 'bottom'; ctx.font = '11px system-ui, sans-serif';
    ctx.fillText(`${st.length} stations · TD ${fmt('depth', last.md)} MD / ${fmt('depth', last.tvd)} TVD ${uLabel('depth')} · max DLS ${Math.max(...st.map((s) => s.dls)).toFixed(2)}°/100ft`, W - 10, H - 4);
  }
  hover(sim, x, y) {
    if (!this.plots) return null;
    for (const p of this.plots) {
      if (x < p.L || x > p.R || y < p.T || y > p.B) continue;
      let best = null, bd = 1e9;
      for (const s of sim.st) { const d = Math.hypot(p.X(p.x(s)) - x, p.Y(p.y(s)) - y); if (d < bd) { bd = d; best = s; } }
      if (!best || bd > 40) { this.hoverSt = null; return null; }
      this.hoverSt = best; this.hoverPlot = p.title;
      return `<b>Station · MD ${fmtU('depth', best.md)}</b>` + row('Inclination', `${best.inc.toFixed(2)}°`) + row('Azimuth', `${best.azi.toFixed(1)}°`) + row('TVD', fmtU('depth', best.tvd)) + row('N/S · E/W', `${fmt('depth', best.ns, 1)} · ${fmt('depth', best.ew, 1)}`) + row('Vertical section', fmtU('depth', best.vs, 1)) + row('Dogleg severity', `${best.dls.toFixed(2)}°/100ft`);
    }
    this.hoverSt = null; return null;
  }
}

// ------------------------------------------------------------------ BHA
export class BhaView {
  constructor(cv) { this.cv = cv; this.rects = []; }
  draw(sim) {
    const { ctx, W, H } = fit(this.cv);
    ctx.fillStyle = color('bg'); ctx.fillRect(0, 0, W, H);
    const bha = sim.stringOverride ? [{ name: sim.stringOverride.name, od: sim.stringOverride.od, id: sim.stringOverride.id, len: sim.bitMD }] : sim.well.bha;
    const n = bha.length;
    const T = 34, B = 16, cx = Math.min(W * 0.3, 170);
    const hgt = (H - T - B) / n;
    const maxOd = Math.max(...bha.map((c) => c.od), sim.well.bitSize);
    const k = Math.min(110, cx - 20) / maxOd;
    ctx.fillStyle = color('ink'); ctx.font = '600 12px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText(`${sim.stringOverride ? 'Casing string' : 'BHA & drillstring'} · bottom-up · ${n} items`, 10, 8);
    this.rects = [];
    let depthBottom = sim.bitMD;
    const hole = holeAt(sim.well, Math.max(0, sim.bitMD - 1)).d;
    ctx.strokeStyle = '#8a6d3b'; ctx.setLineDash([4, 4]); ctx.lineWidth = 1;
    ctx.strokeRect(cx - (hole / 2) * k, T, hole * k, H - T - B); ctx.setLineDash([]);
    bha.forEach((c, i) => {
      const y = H - B - (i + 1) * hgt;
      const ww = c.od * k;
      const isBit = i === 0 && !sim.stringOverride;
      ctx.fillStyle = isBit ? '#d9b44a' : /motor/i.test(c.name) ? '#4f7fb3' : /reamer|stab/i.test(c.name) ? '#b07cc6' : /mwd|lwd|istar|sub/i.test(c.name) ? '#2e9d8f' : /jar/i.test(c.name) ? '#c0392b' : /hwdp/i.test(c.name) ? '#8c96a3' : /dp/i.test(c.name) ? '#aab4bf' : '#6f7b88';
      ctx.fillRect(cx - ww / 2, y + 1, ww, hgt - 2);
      if (/reamer/i.test(c.name)) { ctx.fillStyle = '#d9c2e6'; ctx.fillRect(cx - (11.875 / 2) * k, y + hgt * 0.3, 11.875 * k, hgt * 0.4); }
      ctx.fillStyle = color('ink'); ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      const len = c.len > 0 ? c.len : Math.max(0, depthBottom);
      if (hgt > 11) ctx.fillText(`${i + 1}. ${c.name}`, cx + (maxOd / 2) * k + 16, y + hgt / 2);
      ctx.fillStyle = color('muted'); ctx.textAlign = 'right';
      if (hgt > 11) ctx.fillText(`${fmt('dia', c.od)} ${uLabel('dia')} · ${fmt('depth', len, 1)} ${uLabel('depth')}`, W - 10, y + hgt / 2);
      this.rects.push({ y0: y, y1: y + hgt, c, i, top: depthBottom - len, bottom: depthBottom });
      depthBottom -= len;
    });
  }
  hover(sim, x, y) {
    const r = this.rects.find((q) => y >= q.y0 && y <= q.y1);
    if (!r) return null;
    const c = r.c;
    const wt = 2.67 * (c.od * c.od - (c.id || 0) * (c.id || 0));
    return `<b>${r.i + 1}. ${esc(c.name)}</b>` + row('OD / ID', `${fmt('dia', c.od)} / ${c.id ? fmt('dia', c.id) : '—'} ${uLabel('dia')}`) + row('Length', fmtU('depth', r.bottom - r.top, 1)) + row('Depth (top–bottom)', `${fmt('depth', Math.max(0, r.top))} – ${fmt('depth', r.bottom)} ${uLabel('depth')}`) + row('Approx. weight', `${wt.toFixed(1)} lb/ft`);
  }
}

export function shoeLabel(well) { const s = deepestShoe(well); return s ? `${s.name} @ ${fmtU('depth', s.shoe)}` : 'none'; }
