// Herschel-Bulkley hydraulics (slot-flow approximation for the annulus, as in
// API RP 13D) with a generalized-Reynolds turbulent branch.
// Units: Q gpm, diameters in, density ppg, rheology lbf/100ft2, result psi/ft.

const PPG_TO_KGM3 = 119.8264;
const LBF100_TO_PA = 0.4788026;
const FTS_TO_MS = 0.3048;

function wallShear(mud, gamma) {
  return mud.ty + mud.k * Math.pow(Math.max(gamma, 1e-6), mud.n);
}

function turbulentFanning(re, n) {
  const a = (Math.log10(n) + 3.93) / 50;
  const b = (1.75 - Math.log10(n)) / 7;
  return a / Math.pow(re, b);
}

// Pressure gradient for flow in an annulus (dh outer, dp inner) or a pipe
// (dp = 0 means circular pipe of diameter dh).
export function frictionGradient(q, dh, dp, mud, opts = {}) {
  const pipe = !dp;
  const area = pipe ? dh * dh : dh * dh - dp * dp;
  if (area <= 0.01 || Math.abs(q) < 0.01) {
    return { grad: 0, v: 0, re: 0, regime: 'static', tw: 0 };
  }
  const qa = Math.abs(q);
  const v = qa / (2.448 * area); // ft/s
  const dhyd = pipe ? dh : dh - dp; // in
  const n = mud.n;
  const gamma = pipe
    ? ((3 * n + 1) / (4 * n)) * (8 * v * 12) / dhyd
    : ((2 * n + 1) / (3 * n)) * (12 * v * 12) / dhyd;
  const tw = wallShear(mud, gamma); // lbf/100ft2
  const lam = tw / (300 * dhyd); // psi/ft
  const rho = mud.mw * PPG_TO_KGM3;
  const vms = v * FTS_TO_MS;
  const re = (8 * rho * vms * vms) / (tw * LBF100_TO_PA);
  let grad = lam;
  let regime = 'laminar';
  if (re > 2100) {
    const f = turbulentFanning(re, n);
    const dm = (dhyd * 0.0254);
    const turbPa = (2 * f * rho * vms * vms) / dm; // Pa/m
    const turb = turbPa / 6894.757 * 0.3048; // psi/ft
    if (turb > lam) { grad = turb; regime = re > 3000 ? 'turbulent' : 'transitional'; }
  }
  // Pipe rotation raises annular friction slightly (eccentric, tight annuli).
  if (!pipe && opts.rpm) grad *= 1 + Math.min(0.12, (opts.rpm / 100) * 0.04 * (dp / dh) * 2);
  return { grad: Math.sign(q) * grad, v, re, regime, tw, gamma };
}

export function bitPressureDrop(q, mw, tfa) {
  if (!tfa || q <= 0) return 0;
  return (mw * q * q) / (10858 * tfa * tfa);
}

export function motorPressureDrop(q, ratedDp, ratedQ = 600, wob = 0) {
  if (q <= 0) return 0;
  // Off-bottom differential scales with flow; on-bottom adds a load term.
  return ratedDp * 0.35 * Math.pow(q / ratedQ, 1.6) + Math.min(ratedDp, wob * 14);
}

// Slip velocity of cuttings (Moore correlation, simplified) and a hole
// cleaning index (transport ratio).
export function cuttingsTransport(vAnnFtMin, mud, dh, dp) {
  const ds = 0.25; // in, cuttings size
  const rhoS = 21.7; // ppg (SG 2.6)
  const vs = 0.45 * Math.sqrt(Math.max(0, (rhoS - mud.mw) / mud.mw) * ds) * 60 * 1.1; // ft/min rough
  const rt = vAnnFtMin > 0 ? Math.max(0, 1 - vs / vAnnFtMin) : 0;
  return { slip: vs, rt };
}

// Burkhardt surge/swab equivalent flow for pipe moving at vp (ft/min,
// + down). closedEnd: float valve or casing with float shoe.
export function surgeEquivalentFlow(vpFtMin, dh, od, id, closedEnd) {
  const ann = dh * dh - od * od;
  if (ann <= 0.01) return 0;
  const kc = 0.45; // clinging constant
  const disp = closedEnd ? od * od : od * od - id * id;
  const vEq = vpFtMin * (disp / ann + kc); // ft/min
  return (vEq / 60) * 2.448 * ann; // gpm-equivalent
}
