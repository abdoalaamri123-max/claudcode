// The pressure-window band: the first thing on screen. Two lanes (hole TD and
// casing shoe) show the kick zone, the operating window and the loss zone in
// equivalent mud weight, the live ECD needle with its last 90 s as a trail,
// the static mud weight and the BHP target. Beside it, the state of the well
// in words and the bottom-hole pressure.
import { ppfgAt } from './well.js';
import { fmt, fmtU, uLabel } from './units.js';

const G = 0.052;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class Hero {
  constructor(app, root) {
    this.app = app; this.root = root; this.trail = { td: [], shoe: [] }; this.lastT = -1;
    root.innerHTML = `
      <div class="hero-lanes">
        <div class="hero-lane" data-lane="td"><div class="lane-name"><b>At hole TD</b><span class="lane-depth"></span></div><div class="lane-fig"><svg aria-hidden="true"></svg></div></div>
        <div class="hero-lane" data-lane="shoe"><div class="lane-name"><b>At casing shoe</b><span class="lane-depth"></span></div><div class="lane-fig"><svg aria-hidden="true"></svg></div></div>
        <div class="lane-key"><span class="k-kick">Kick zone</span><span class="k-win">Operating window</span><span class="k-loss">Loss zone</span><span class="k-mw">Static mud weight</span><span class="k-sp">BHP target</span><span class="k-ecd">ECD now · last 90 s</span></div>
      </div>
      <div class="hero-sum">
        <div class="hero-state"><i class="dot"></i><span class="st-phrase"></span><span class="st-detail"></span></div>
        <div class="hero-bhp"><span class="lbl">Bottom-hole pressure</span><span class="big"></span></div>
        <div class="hero-margins"><div><span class="lbl">Over pore</span><b class="m-pore"></b></div><div><span class="lbl">Below frac</span><b class="m-frac"></b></div><div><span class="lbl">ECD @TD</span><b class="m-ecd"></b></div></div>
        <div class="hero-chips"><span class="chip c-mode"></span><span class="chip c-ime"></span><span class="chip c-al"></span></div>
      </div>`;
    this.svg = { td: root.querySelector('[data-lane="td"] svg'), shoe: root.querySelector('[data-lane="shoe"] svg') };
    this.ro = new ResizeObserver(() => this.draw(true));
    this.ro.observe(root);
  }

  lanes() {
    const s = this.app.sim, o = s.out, w = s.well;
    const tdT = o.tdTvd || o.bitTvd, shT = o.shoeTvd;
    if (!(tdT > 1)) return null;
    const td = { pore: o.poreBit / (G * tdT), frac: o.fracBit / (G * tdT), ecd: o.ecdBit, tvd: tdT, md: w.holeTD, sp: s.ctl.mode === 'CBHP' ? s.ctl.bhpSp / (G * tdT) : null };
    let shoe = null;
    if (shT > 1) { const pf = ppfgAt(w, shT); shoe = { pore: pf.pore, frac: o.shoeFrac / (G * shT), ecd: o.shoeEmw, tvd: shT, md: o.shoeMD, sp: null }; }
    return { td, shoe, mw: w.mud.mw };
  }

  draw(force) {
    const s = this.app.sim; if (!s?.out) return;
    const L = this.lanes(); if (!L) return;
    if (s.t !== this.lastT && Math.floor(s.t) !== Math.floor(this.lastT)) {
      for (const k of ['td', 'shoe']) { const l = L[k]; if (!l) continue; const tr = this.trail[k]; tr.push(l.ecd); if (tr.length > 90) tr.shift(); }
    }
    if (s.t < this.lastT) this.trail = { td: [], shoe: [] };
    this.lastT = s.t;
    const all = [L.td, L.shoe].filter(Boolean);
    const lo = Math.floor((Math.min(...all.map((l) => Math.min(l.pore, l.ecd)), L.mw) - 0.6) * 2) / 2;
    const hi = Math.ceil((Math.max(...all.map((l) => Math.max(l.frac, l.ecd)), L.mw) + 0.5) * 2) / 2;
    for (const k of ['td', 'shoe']) this.lane(k, L[k], L.mw, lo, hi);
    this.summary(L);
  }

  lane(k, l, mw, lo, hi) {
    const svg = this.svg[k], row = svg.closest('.hero-lane');
    row.hidden = !l; if (!l) return;
    row.querySelector('.lane-depth').textContent = `${fmtU('depth', l.md)} MD · ${fmtU('depth', l.tvd)} TVD`;
    const W = svg.clientWidth, H = svg.clientHeight; if (W < 40 || H < 20) return;
    const pad = 8, x = (v) => pad + ((v - lo) / (hi - lo)) * (W - 2 * pad);
    const y0 = 16, y1 = H - 18, mid = (y0 + y1) / 2;
    const xp = x(l.pore), xf = x(l.frac), xe = Math.max(pad, Math.min(W - pad, x(l.ecd)));
    const mp = l.ecd - l.pore, mf = l.frac - l.ecd;
    const st = mp < 0 || mf < 0 ? 'crit' : mp < 0.1 || mf < 0.1 ? 'warn' : 'ok';
    const ticks = []; const step = W < 520 ? 1 : 0.5;
    for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) ticks.push(`<line x1="${x(v)}" x2="${x(v)}" y1="${y1}" y2="${y1 + 4}" class="tk"/><text x="${x(v)}" y="${H - 3}" class="tx">${fmt('dens', v)}</text>`);
    const trail = this.trail[k].map((v, i, a) => `<circle cx="${x(v)}" cy="${y1 - 7}" r="${1 + (i / a.length) * 1.6}" class="trail" style="opacity:${((i + 1) / a.length) * 0.4}"/>`).join('');
    svg.innerHTML = `<defs><pattern id="hz-${k}" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7" class="hatch"/></pattern></defs>
      <rect x="${pad}" y="${y0}" width="${Math.max(0, xp - pad)}" height="${y1 - y0}" class="z-kick"/><rect x="${pad}" y="${y0}" width="${Math.max(0, xp - pad)}" height="${y1 - y0}" fill="url(#hz-${k})"/>
      <rect x="${xp}" y="${y0}" width="${Math.max(0, xf - xp)}" height="${y1 - y0}" class="z-win"/>
      <rect x="${xf}" y="${y0}" width="${Math.max(0, W - pad - xf)}" height="${y1 - y0}" class="z-loss"/><rect x="${xf}" y="${y0}" width="${Math.max(0, W - pad - xf)}" height="${y1 - y0}" fill="url(#hz-${k})"/>
      <line x1="${xp}" x2="${xp}" y1="${y0}" y2="${y1}" class="edge"/><line x1="${xf}" x2="${xf}" y1="${y0}" y2="${y1}" class="edge"/>
      <line x1="${x(mw)}" x2="${x(mw)}" y1="${y0 + 3}" y2="${y1 - 3}" class="mw"/>
      ${l.sp ? `<path d="M${x(l.sp) - 5} ${y0 - 1} L${x(l.sp) + 5} ${y0 - 1} L${x(l.sp)} ${y0 + 6}Z" class="sp"/>` : ''}
      ${trail}
      <line x1="${xe}" x2="${xe}" y1="${y0 - 6}" y2="${y1 + 2}" class="needle ${st}"/>
      <text x="${xe}" y="${y0 - 6}" class="nv ${st}" text-anchor="${xe > W - 70 ? 'end' : xe < 70 ? 'start' : 'middle'}" dy="-2">${fmt('dens', l.ecd)}</text>
      <text x="${xp - 4 < 70 ? xp + 4 : xp - 4}" y="${y1 - 5}" class="zl" text-anchor="${xp - 4 < 70 ? 'start' : 'end'}">Pore ${fmt('dens', l.pore)}</text>
      <text x="${xf + 4 > W - 70 ? xf - 4 : xf + 4}" y="${y1 - 5}" class="zl" text-anchor="${xf + 4 > W - 70 ? 'end' : 'start'}">Frac ${fmt('dens', l.frac)}</text>
      <line x1="${pad}" x2="${W - pad}" y1="${y1}" y2="${y1}" class="ax"/>${ticks.join('')}`;
  }

  summary(L) {
    const s = this.app.sim, o = s.out, r = this.root, am = s.am;
    const p1 = am ? am.list().filter((a) => a.active && a.p === 1) : [];
    const mp = o.marginPore, mf = o.marginFrac;
    let phrase, cls = 'ok';
    const k = s.proc?.kind;
    if (s.ctl.mode === 'SHUTIN' || k === 'shutin') phrase = 'Well shut in on the MPD choke';
    else if (k === 'connection') phrase = 'Connection: MPD holding BHP';
    else if (k === 'kill') phrase = 'Kill operation in progress';
    else if (k === 'fit') phrase = 'Formation integrity test';
    else if (k === 'fp') phrase = 'Friction fingerprint running';
    else if (k === 'cement') phrase = 'Cementing';
    else if (o.qIn < 5) phrase = 'Pumps off, well static';
    else if (s.drill?.onBottom && o.rop > 0.5) phrase = 'Drilling ahead';
    else phrase = 'Circulating off bottom';
    let detail = 'well inside its window';
    if (mp < 0) { detail = 'below pore pressure'; cls = 'crit'; } else if (mf < 0) { detail = 'above fracture limit'; cls = 'crit'; } else if (mp < 50 || mf < 50) { detail = 'close to a window edge'; cls = 'warn'; }
    if (p1.length) cls = 'crit';
    if (this.app.mode === 'live' && this.app.hub?.stale?.()) { detail = 'live data stale'; cls = 'warn'; }
    r.dataset.state = cls;
    const set = (sel, v) => { const e = r.querySelector(sel); if (e.textContent !== v) e.textContent = v; };
    set('.st-phrase', phrase); set('.st-detail', detail);
    set('.hero-bhp .big', `${fmt('press', o.bhp)} ${uLabel('press')}`);
    set('.m-pore', `${mp >= 0 ? '+' : ''}${fmtU('press', mp)}`); set('.m-frac', fmtU('press', mf)); set('.m-ecd', `${fmt('dens', o.ecdBit)} ${uLabel('dens')}`);
    r.querySelector('.m-pore').className = 'm-pore ' + (mp < 0 ? 'crit' : mp < 50 ? 'warn' : '');
    r.querySelector('.m-frac').className = 'm-frac ' + (mf < 0 ? 'crit' : mf < 50 ? 'warn' : '');
    set('.c-mode', s.ctl.mode);
    const ime = o.ime; const ce = r.querySelector('.c-ime');
    const imeH = ime?.zone ? `<span>IME</span> <span>${esc(ime.zone)}</span> <b>${(+ime.vmax).toFixed(1)} bbl</b>` : '<span>IME</span> —';
    if (ce.dataset.h !== imeH) { ce.dataset.h = imeH; ce.innerHTML = imeH; } ce.dataset.z = ime?.zone || '';
    const un = am ? am.unacked().length : 0, act = am ? am.list().filter((a) => a.active).length : 0;
    const ca = r.querySelector('.c-al');
    const alH = act ? `<b>${act}</b> <span>${act > 1 ? 'active alarms' : 'active alarm'}</span>${un ? ` · <b>${un}</b> <span>unacknowledged</span>` : ''}` : '<span>No active alarms</span>';
    if (ca.dataset.h !== alH) { ca.dataset.h = alH; ca.innerHTML = alH; } ca.dataset.on = act ? (p1.length ? 'p1' : 'on') : '';
  }
}
export { esc };
