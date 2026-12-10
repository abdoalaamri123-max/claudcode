// Well geometry: survey (minimum curvature), hole/casing profile, drillstring
// layout, capacities. All depths are measured depth (MD) in ft unless named tvd.

const D2R = Math.PI / 180;
export const CAP = 1029.4; // in^2 -> bbl/ft divisor

export function computeSurvey(stations) {
  const st = stations
    .filter((s) => isFinite(s.md) && isFinite(s.inc) && isFinite(s.azi))
    .map((s) => ({ md: +s.md, inc: +s.inc, azi: +s.azi }))
    .sort((a, b) => a.md - b.md);
  if (!st.length || st[0].md > 0) st.unshift({ md: 0, inc: 0, azi: st[0]?.azi || 0 });
  st[0].tvd = 0; st[0].ns = 0; st[0].ew = 0; st[0].dls = 0;
  for (let i = 1; i < st.length; i++) {
    const a = st[i - 1], b = st[i];
    const dmd = b.md - a.md;
    const i1 = a.inc * D2R, i2 = b.inc * D2R, a1 = a.azi * D2R, a2 = b.azi * D2R;
    const cosDl = Math.cos(i2 - i1) - Math.sin(i1) * Math.sin(i2) * (1 - Math.cos(a2 - a1));
    const dl = Math.acos(Math.min(1, Math.max(-1, cosDl)));
    const rf = dl > 1e-6 ? (2 / dl) * Math.tan(dl / 2) : 1;
    b.tvd = a.tvd + (dmd / 2) * (Math.cos(i1) + Math.cos(i2)) * rf;
    b.ns = a.ns + (dmd / 2) * (Math.sin(i1) * Math.cos(a1) + Math.sin(i2) * Math.cos(a2)) * rf;
    b.ew = a.ew + (dmd / 2) * (Math.sin(i1) * Math.sin(a1) + Math.sin(i2) * Math.sin(a2)) * rf;
    b.dls = dmd > 0 ? (dl / D2R) * (100 / dmd) : 0;
  }
  const last = st[st.length - 1];
  const vsAz = Math.atan2(last.ew, last.ns) || 0;
  for (const s of st) {
    s.vs = s.ns * Math.cos(vsAz) + s.ew * Math.sin(vsAz);
    s.disp = Math.hypot(s.ns, s.ew);
  }
  st.vsAzimuth = ((vsAz / D2R) + 360) % 360;
  return st;
}

// Position along the trajectory at any MD (linear interpolation between
// stations, tangent extrapolation beyond the last one).
export function surveyAt(st, md) {
  if (!st.length) return { md, tvd: md, ns: 0, ew: 0, inc: 0, azi: 0, dls: 0, vs: 0 };
  if (md <= 0) return { ...st[0], md: 0 };
  let lo = 0, hi = st.length - 1;
  if (md >= st[hi].md) {
    const s = st[hi];
    const d = md - s.md;
    const i = s.inc * D2R, a = s.azi * D2R;
    return {
      md, inc: s.inc, azi: s.azi, dls: 0,
      tvd: s.tvd + d * Math.cos(i), ns: s.ns + d * Math.sin(i) * Math.cos(a), ew: s.ew + d * Math.sin(i) * Math.sin(a),
      vs: s.vs + d * Math.sin(i),
    };
  }
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (st[m].md <= md) lo = m; else hi = m;
  }
  const a = st[lo], b = st[hi];
  const t = (md - a.md) / (b.md - a.md || 1);
  const L = (k) => a[k] + (b[k] - a[k]) * t;
  return { md, tvd: L('tvd'), ns: L('ns'), ew: L('ew'), inc: L('inc'), azi: L('azi'), dls: b.dls, vs: L('vs') };
}

export const tvdAt = (st, md) => surveyAt(st, md).tvd;

// Outer boundary of the annulus at a given MD.
export function holeAt(well, md, pipeOd = 0) {
  if (well.offshore && md < well.airGap + well.waterDepth) {
    return { d: well.riserId, kind: 'riser', name: 'Marine riser' };
  }
  let best = null;
  for (const c of well.casings) {
    const top = c.top || 0;
    // a casing whose ID is smaller than the pipe in it is the pipe itself
    if (c.id <= pipeOd + 0.05) continue;
    if (md >= top && md <= c.shoe && (!best || c.id < best.d)) best = { d: c.id, kind: 'casing', name: c.name, ff: c.ff };
  }
  if (best) return best;
  for (const o of well.openHole) {
    if (md >= o.top && md <= o.bottom) return { d: o.dia, kind: 'open', name: `${o.dia}" open hole`, ff: o.ff };
  }
  return { d: well.bitSize, kind: 'open', name: `${well.bitSize}" open hole`, ff: 0.25 };
}

// Drillstring (or casing string) layout, returned top-down as intervals.
export function stringLayout(well, bitMD, override) {
  if (override) {
    // A casing string being run: shoe track at the bottom, otherwise one size.
    return [{ name: override.name, od: override.od, id: override.id, top: 0, bottom: bitMD, idx: 0 }];
  }
  const out = [];
  let bottom = bitMD;
  for (let i = 0; i < well.bha.length && bottom > 0; i++) {
    const c = well.bha[i];
    const len = c.len > 0 ? c.len : bottom;
    const top = Math.max(0, bottom - len);
    out.push({ name: c.name, od: c.od, id: c.id, top, bottom, idx: i });
    bottom = top;
  }
  if (bottom > 0) {
    const dp = well.bha[well.bha.length - 1];
    out.push({ name: dp.name, od: dp.od, id: dp.id || 4.276, top: 0, bottom, idx: well.bha.length - 1 });
  }
  return out.reverse();
}

export function pipeAt(layout, md) {
  for (const s of layout) if (md >= s.top && md <= s.bottom) return s;
  return null;
}

// Breakpoints for numerical integration: every geometric boundary plus a
// regular grid so the profile charts are smooth.
export function nodeDepths(well, layout, bitMD, step = 60) {
  const set = new Set([0, bitMD, well.holeTD]);
  for (let d = step; d < well.holeTD; d += step) set.add(Math.round(d));
  for (const s of layout) { set.add(s.top); set.add(s.bottom); }
  for (const c of well.casings) { set.add(c.top || 0); set.add(c.shoe); }
  for (const o of well.openHole) { set.add(o.top); set.add(o.bottom); }
  if (well.offshore) set.add(well.airGap + well.waterDepth);
  return [...set].filter((d) => d >= 0 && d <= well.holeTD).sort((a, b) => a - b);
}

export function annularVolume(well, layout, bitMD) {
  const nodes = nodeDepths(well, layout, bitMD, 200);
  let v = 0;
  for (let i = 1; i < nodes.length; i++) {
    const mid = (nodes[i] + nodes[i - 1]) / 2;
    const p = mid <= bitMD ? pipeAt(layout, mid) : null;
    const od = p ? p.od : 0;
    const h = holeAt(well, mid, od).d;
    v += ((h * h - od * od) / CAP) * (nodes[i] - nodes[i - 1]);
  }
  return v;
}

export function stringVolume(layout) {
  let v = 0;
  for (const s of layout) v += ((s.id * s.id) / CAP) * (s.bottom - s.top);
  return v;
}

export function steelDisplacement(layout) {
  let v = 0;
  for (const s of layout) v += ((s.od * s.od - s.id * s.id) / CAP) * (s.bottom - s.top);
  return v;
}

export function ppfgAt(well, tvd) {
  const t = well.ppfg;
  if (!t.length) return { pore: 8.6, frac: 15 };
  if (tvd <= t[0].tvd) return { pore: t[0].pore, frac: t[0].frac };
  for (let i = 1; i < t.length; i++) {
    if (tvd <= t[i].tvd) {
      const f = (tvd - t[i - 1].tvd) / (t[i].tvd - t[i - 1].tvd || 1);
      return { pore: t[i - 1].pore + (t[i].pore - t[i - 1].pore) * f, frac: t[i - 1].frac + (t[i].frac - t[i - 1].frac) * f };
    }
  }
  const l = t[t.length - 1];
  return { pore: l.pore, frac: l.frac };
}

export function deepestShoe(well) {
  let s = null;
  for (const c of well.casings) if (!s || c.shoe > s.shoe) s = c;
  return s;
}
