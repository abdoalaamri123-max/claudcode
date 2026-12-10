// Advanced physics for the MPD engine. Each model states its basis; the
// references were checked by DOI (see the in-app References page).
//
//  - Mud PVT: density changes with pressure (bulk modulus) and temperature
//    (thermal expansion), the effect API RP 13D (7th ed., 2017) asks
//    hydraulics to include for HPHT wells; see also Zamora et al. 2013,
//    doi:10.1115/OMAE2013-11428. Coefficients are typical defaults: replace
//    them with the mud's laboratory PVT data.
//  - Gas rise: drift-flux v_g = C0·v_m + v_d (Zuber & Findlay 1965,
//    doi:10.1115/1.3689137) with the bubble rise velocity of Harmathy 1960,
//    doi:10.1002/aic.690060222. Field data on gas rise in mud: Johnson &
//    White 1991, doi:10.2118/20431-PA; Rader et al. 1975, doi:10.2118/4647-PA.
//  - Online calibration: a scalar Kalman filter estimates the annular
//    friction multiplier from PWD (or the string friction multiplier from
//    standpipe pressure), in the spirit of the simple-model estimation of
//    Kaasa et al. 2011, doi:10.2118/143097-MS.
//  - Change detection: two-sided CUSUM (Page 1954, doi:10.1093/biomet/41.1-2.100)
//    on flow-out minus flow-in and on pit trend, for earlier influx / loss
//    warnings than fixed thresholds (MPD flow-based detection: Reitsma 2010,
//    doi:10.2118/130312-MS).
//  - Influx Management Envelope: Culen et al. 2016, doi:10.2118/179191-MS,
//    within the API RP 92M (1st ed., 2017) operations-matrix approach.

export const PATM = 14.7;
const G = 0.051948; // psi/ft per ppg

// ---------- mud PVT ----------
export function defaultPvt(mud) {
  const oil = /oil|obm|synthetic|sbm/i.test(`${mud.type || ''} ${mud.name || ''}`);
  return {
    on: true,
    cp: mud.beta ? 1 / mud.beta : oil ? 6.9e-6 : 3.0e-6, // 1/psi (compressibility)
    ct: oil ? 2.8e-4 : 1.7e-4, // 1/°F (thermal expansion)
  };
}
export function defaultThermal() {
  return { surfT: 80, grad: 1.5, mudInT: 100, circFactor: 0.7 }; // °F, °F/100 ft, °F, -
}
// formation temperature at TVD (°F)
export const formationT = (tvd, th) => th.surfT + (th.grad / 100) * Math.max(0, tvd);
// annulus fluid temperature: static -> formation; circulating -> pulled
// toward the inlet mud temperature (simplified steady profile)
export function annulusT(tvd, th, circulating) {
  const tf = formationT(tvd, th);
  return circulating ? th.mudInT + (tf - th.mudInT) * th.circFactor : tf;
}
// density at (p psi gauge, T °F) of a fluid measured at surface (14.7 psia, mudInT)
export function pvtDensity(rho0, p, T, pvt, th) {
  if (!pvt || !pvt.on) return rho0;
  return rho0 * Math.exp(pvt.cp * Math.max(0, p) - pvt.ct * (T - th.mudInT));
}

// ---------- gas rise (drift flux) ----------
// Harmathy terminal rise velocity of a gas bubble in liquid (ft/s).
// rhoL ppg, sigma N/m. Gas density neglected against mud.
export function harmathyRise(rhoLppg, sigma = 0.06) {
  const rho = rhoLppg * 119.8264; // kg/m3
  return 1.53 * Math.pow((9.81 * sigma * rho) / (rho * rho), 0.25) / 0.3048;
}
// gas velocity relative to the liquid column (ft/s) for the volume-tracking
// model: (C0-1)·v_m + v_d·f(inclination). The inclination factor is a
// simplification (gas slows toward horizontal and runs along the high side).
export function gasSlip(vMix, rhoLppg, incRad, opt = {}) {
  const c0 = opt.c0 ?? 1.2;
  const vd = opt.vd ?? harmathyRise(rhoLppg, opt.sigma);
  return (c0 - 1) * Math.max(0, vMix) + vd * Math.max(0.15, Math.cos(incRad));
}

// ---------- scalar Kalman filter for a friction multiplier ----------
// measurement z = base + theta·h + noise  (h = modelled friction, psi)
export class FrictionKF {
  constructor({ theta = 1, P = 0.04, q = 1e-6, r = 400 } = {}) { Object.assign(this, { theta, P, q, r, n: 0 }); }
  update(z, base, h, dt = 1) {
    if (!Number.isFinite(z) || !Number.isFinite(base) || !(h > 5)) return this;
    this.P += this.q * dt;
    const S = h * h * this.P + this.r;
    const K = (this.P * h) / S;
    const innov = z - (base + this.theta * h);
    // reject outliers (> 5 sigma) instead of following them
    if (Math.abs(innov) > 5 * Math.sqrt(S)) { this.rejected = (this.rejected || 0) + 1; return this; }
    this.theta = Math.min(3, Math.max(0.3, this.theta + K * innov));
    this.P = (1 - K * h) * this.P;
    this.innov = innov; this.n++;
    return this;
  }
  sigmaPsi(h) { return Math.sqrt(Math.max(0, h * h * this.P + this.r)); }
}

// ---------- two-sided CUSUM ----------
// x is standardised by a running noise estimate; k = allowance, h = decision
// interval (both in standard deviations).
export class Cusum {
  constructor({ k = 0.5, h = 6, sigma0 = 5, minSigma = 1 } = {}) { Object.assign(this, { k, h, sigma: sigma0, minSigma, sp: 0, sn: 0, up: false, dn: false }); }
  update(x, quiet = true) {
    if (!Number.isFinite(x)) return this;
    // noise estimate only from quiet data (no alarm in progress)
    if (quiet && !this.up && !this.dn) this.sigma = Math.max(this.minSigma, Math.sqrt(this.sigma * this.sigma * 0.995 + x * x * 0.005));
    const z = x / this.sigma;
    this.sp = Math.max(0, this.sp + z - this.k);
    this.sn = Math.max(0, this.sn - z - this.k);
    this.up = this.sp > this.h; this.dn = this.sn > this.h;
    return this;
  }
  reset() { this.sp = 0; this.sn = 0; this.up = false; this.dn = false; }
}

// ---------- Influx Management Envelope ----------
// Single-bubble gas influx (ideal gas, isothermal: a conservative and
// standard kick-tolerance simplification). For an influx volume V (bbl) taken
// at the bottom while the well is held at pore pressure with surface
// backpressure s0, compute the peak surface pressure while it is circulated
// out through the MPD choke (gas at surface) and the pressure at the last
// casing shoe when the gas top reaches it. The envelope is the set of (V, s0)
// that keeps the peak SBP under the equipment limit and the shoe under its
// fracture pressure.
export function imeCase(V, s0, g) {
  // g: {tvd, shoeTvd, mw (ppg), shoeFrac (psi), sbpLimit (psi), capBot, capShoe, capTop (bbl/ft), gasGrad (psi/ft)}
  const mg = G * g.mw, gg = g.gasGrad ?? 0.1;
  // s0 is the surface backpressure that balances the formation with the
  // influx at the bottom: Pb = s0 + mud column above the gas + gas column.
  const hb = Math.min(g.tvd, V / g.capBot);
  const Pb = s0 + mg * (g.tvd - hb) + gg * hb; // held constant by the choke
  const nRT = (Pb + PATM) * V; // psia·bbl
  // gas at a depth d (TVD of the bubble top): find the pressure consistent
  // with constant bottom pressure (the choke holds BHP) and bubble size
  // f(p) = p - [Pb - mud below the gas - gas column] is increasing in p:
  // solve it by bisection (always converges)
  const pressAtTop = (dTop, cap) => {
    const hOf = (p) => Math.min(g.tvd - dTop, nRT / (p + PATM) / cap);
    const f = (p) => p - (Pb - mg * (g.tvd - dTop - hOf(p)) - gg * hOf(p));
    let lo = -PATM + 1e-3, hi = Pb + 1;
    if (f(lo) > 0) return lo;
    for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (f(m) > 0) hi = m; else lo = m; }
    return (lo + hi) / 2;
  };
  // shoe load: at detection (gas still below the shoe, or already across it)
  // and when the gas top reaches the shoe; the larger one governs
  const pShoe0 = hb <= g.tvd - g.shoeTvd ? s0 + mg * g.shoeTvd : Pb - gg * (g.tvd - g.shoeTvd);
  const pShoe = Math.max(pShoe0, pressAtTop(g.shoeTvd, g.capShoe));
  const sbpPeak = Math.max(s0, pressAtTop(0, g.capTop)); // gas top at surface
  return { pShoe, sbpPeak, shoeOk: pShoe <= g.shoeFrac, sbpOk: sbpPeak <= g.sbpLimit, volOk: !(V > (g.vLimit ?? Infinity)) };
}
// Largest influx (bbl) that stays inside both limits for a given initial SBP.
export function imeMaxInflux(s0, g, vMax = 500) {
  // The limits are not monotonic in V for every geometry (once the gas fills
  // the open hole the shoe load falls again), so scan upward on a log grid for
  // the first violation, then refine it by bisection.
  const ok = (V) => { const c = imeCase(V, s0, g); return c.shoeOk && c.sbpOk && c.volOk; };
  if (!ok(0.01)) return 0;
  vMax = Math.min(vMax, g.vLimit ?? vMax);
  let prev = 0.01;
  for (let i = 1; i <= 120; i++) {
    const V = 0.01 * Math.pow(vMax / 0.01, i / 120);
    if (!ok(V)) {
      let a = prev, b = V;
      for (let k = 0; k < 30; k++) { const m = (a + b) / 2; if (ok(m)) a = m; else b = m; }
      return a;
    }
    prev = V;
  }
  return vMax;
}
// envelope curve: [{sbp, vmax}] for SBP from 0 to limit
export function imeEnvelope(g, steps = 24) {
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const s = (g.sbpLimit * i) / steps;
    out.push({ sbp: s, vmax: imeMaxInflux(s, g) });
  }
  return out;
}
// operating zone from the API RP 92M-style matrix: green inside 50 % of the
// envelope, amber inside it, red outside.
export function imeZone(V, s, g) {
  const vmax = imeMaxInflux(s, g);
  if (V <= 0.5 * vmax && s <= 0.8 * g.sbpLimit) return { zone: 'green', vmax };
  if (V <= vmax && s <= g.sbpLimit) return { zone: 'amber', vmax };
  return { zone: 'red', vmax };
}
