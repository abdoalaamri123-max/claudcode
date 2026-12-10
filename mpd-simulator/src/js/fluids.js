// Volume-based tracking of the fluids in the string (top-down) and in the
// annulus (bottom-up). Lets the simulator follow kill mud, cement trains,
// weighted pills and gas influxes as they circulate.

export const FLUIDS = {
  mud: { name: 'Active mud', color: '#8a6d3b' },
  kill: { name: 'Kill mud', color: '#b5651d' },
  newmud: { name: 'New mud', color: '#a3782f' },
  spacer: { name: 'Spacer', color: '#4fa3c7' },
  lead: { name: 'Lead slurry', color: '#9aa3ad' },
  tail: { name: 'Tail slurry', color: '#d0d6dc' },
  disp: { name: 'Displacement', color: '#7a5c2e' },
  gas: { name: 'Gas influx', color: '#e8452c', gas: true },
};

export class Column {
  constructor(fluid, dens, vol) {
    this.segs = vol > 0 ? [{ f: fluid, dens, vol }] : [];
  }
  total() { return this.segs.reduce((s, x) => s + x.vol, 0); }
  // index 0 = entry end
  pushEntry(f, dens, vol) {
    if (vol <= 0) return;
    const s = this.segs[0];
    if (s && s.f === f && Math.abs(s.dens - dens) < 1e-3 && !FLUIDS[f]?.gas) s.vol += vol;
    else this.segs.unshift({ f, dens, vol });
  }
  pushExit(f, dens, vol) {
    if (vol <= 0) return;
    const s = this.segs[this.segs.length - 1];
    if (s && s.f === f && Math.abs(s.dens - dens) < 1e-3 && !FLUIDS[f]?.gas) s.vol += vol;
    else this.segs.push({ f, dens, vol });
  }
  // remove volume from the exit end; returns removed pieces
  takeExit(vol) {
    const out = [];
    while (vol > 1e-9 && this.segs.length) {
      const s = this.segs[this.segs.length - 1];
      const t = Math.min(vol, s.vol);
      out.push({ f: s.f, dens: s.dens, vol: t, n: s.n ? s.n * (t / s.vol) : 0 });
      if (s.n) s.n -= s.n * (t / s.vol);
      s.vol -= t; vol -= t;
      if (s.vol <= 1e-9) this.segs.pop();
    }
    return out;
  }
  takeEntry(vol) {
    const out = [];
    while (vol > 1e-9 && this.segs.length) {
      const s = this.segs[0];
      const t = Math.min(vol, s.vol);
      out.push({ f: s.f, dens: s.dens, vol: t });
      s.vol -= t; vol -= t;
      if (s.vol <= 1e-9) this.segs.shift();
    }
    return out;
  }
  merge() {
    const m = [];
    for (const s of this.segs) {
      const p = m[m.length - 1];
      if (p && p.f === s.f && Math.abs(p.dens - s.dens) < 1e-3 && !FLUIDS[s.f]?.gas) p.vol += s.vol;
      else if (s.vol > 1e-6) m.push(s);
    }
    this.segs = m;
  }
  // Average density over the volume window [v0, v1] measured from entry end.
  avgDensity(v0, v1, fallback) {
    let acc = 0, w = 0, pos = 0;
    for (const s of this.segs) {
      const a = Math.max(v0, pos), b = Math.min(v1, pos + s.vol);
      if (b > a) { acc += s.dens * (b - a); w += b - a; }
      pos += s.vol;
      if (pos >= v1) break;
    }
    if (w < v1 - v0) acc += fallback * (v1 - v0 - w);
    return v1 > v0 ? acc / (v1 - v0) : fallback;
  }
  fluidAt(v) {
    let pos = 0;
    for (const s of this.segs) { pos += s.vol; if (v <= pos) return s; }
    return this.segs[this.segs.length - 1] || null;
  }
  // [{from, to, f, dens}] volume coordinates from the entry end
  ranges() {
    let pos = 0;
    return this.segs.map((s) => { const r = { from: pos, to: pos + s.vol, f: s.f, dens: s.dens, n: s.n }; pos += s.vol; return r; });
  }
}
