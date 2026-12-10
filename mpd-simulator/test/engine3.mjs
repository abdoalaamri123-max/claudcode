// Advanced physics checks: PVT density, Harmathy / drift flux, Kalman
// friction estimation, CUSUM, Influx Management Envelope, and the engine
// using them (no false CUSUM alarm through a connection; earlier influx
// warning than the fixed threshold).
import { harmathyRise, gasSlip, pvtDensity, defaultPvt, defaultThermal, annulusT, FrictionKF, Cusum, imeCase, imeMaxInflux, imeEnvelope, imeZone } from '../src/js/physics.js';
import { Simulator } from '../src/js/sim.js';
import { defaultWell } from '../src/js/data.js';
const errs = []; const ok = (c, m) => { if (c) console.log('ok  ', m); else { errs.push(m); console.log('FAIL', m); } };
let seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());

// Harmathy: 1.53 (g σ Δρ / ρ²)^0.25; water-like 8.33 ppg, σ 0.072 -> about 0.82 ft/s
const vw = harmathyRise(8.33, 0.072);
ok(Math.abs(vw - 0.82) < 0.03, `Harmathy rise in water ${vw.toFixed(3)} ft/s`);
ok(gasSlip(2, 12, 0) > gasSlip(0, 12, 0) && gasSlip(0, 12, Math.PI / 2 * 0.95) < gasSlip(0, 12, 0), 'drift flux: faster with mixture velocity, slower toward horizontal');

// PVT
const mud = { type: 'Oil base', beta: 145000 }, pvt = defaultPvt(mud), th = defaultThermal();
ok(Math.abs(pvt.cp - 1 / 145000) < 1e-12, 'compressibility from bulk modulus');
ok(pvtDensity(12, 5000, th.mudInT, pvt, th) > 12 && pvtDensity(12, 0, th.mudInT + 100, pvt, th) < 12, 'density rises with pressure, falls with temperature');
ok(pvtDensity(12, 5000, 250, { ...pvt, on: false }, th) === 12, 'PVT off keeps surface density');
ok(annulusT(10000, th, false) > annulusT(10000, th, true), 'circulating annulus cooler than formation at depth');

// Kalman: recover a friction multiplier of 1.2 from noisy PWD
const kf = new FrictionKF({ r: 30 * 30 });
for (let i = 0; i < 600; i++) { const afp = 300 + 100 * Math.sin(i / 40); kf.update(4000 + 1.2 * afp + 30 * gauss(), 4000, afp, 1); }
ok(Math.abs(kf.theta - 1.2) < 0.03, `Kalman friction multiplier ${kf.theta.toFixed(3)} (true 1.2)`);
const kfo = new FrictionKF({ r: 30 * 30 }); kfo.update(4000 + 1.0 * 300, 4000, 300); const th0 = kfo.theta; kfo.update(4000 + 5000, 4000, 300);
ok(kfo.theta === th0 && kfo.rejected === 1, 'Kalman rejects a 5-sigma outlier');

// CUSUM: quiet on noise, quick on a 1-sigma shift
let c = new Cusum({ k: 0.5, h: 6, sigma0: 5 }), fa = 0;
for (let i = 0; i < 3000; i++) { c.update(5 * gauss()); if (c.up || c.dn) { fa++; c.reset(); } }
ok(fa <= 2, `CUSUM false alarms on 3000 noise samples: ${fa}`);
c = new Cusum({ k: 0.5, h: 6, sigma0: 5 }); let n = 0;
for (let i = 0; i < 200 && !c.up; i++) { c.update(5 + 5 * gauss(), false); n++; }
ok(c.up && n < 30, `CUSUM detects a 1-sigma shift in ${n} samples`);

// IME
const g = { tvd: 10000, shoeTvd: 6000, mw: 12, shoeFrac: 0.051948 * 15 * 6000, sbpLimit: 1500, capBot: 0.0459, capShoe: 0.0459, capTop: 0.0702, gasGrad: 0.1 };
const c10 = imeCase(10, 0, g);
// check the gas-at-surface balance by hand: p = (mg-gg)(h_s - hb)
const mg = 0.051948 * 12, hb = 10 / 0.0459, Pb = mg * (10000 - hb) + 0.1 * hb, hs = (10 * (Pb + 14.7)) / (c10.sbpPeak + 14.7) / 0.0702;
ok(Math.abs(c10.sbpPeak - (mg - 0.1) * (hs - hb)) < 0.5, `IME peak SBP ${c10.sbpPeak.toFixed(0)} psi satisfies the gas-at-surface balance`);
const env = imeEnvelope(g, 12);
ok(env.every((e, i) => i === 0 || e.vmax <= env[i - 1].vmax + 1e-6), 'envelope shrinks as SBP rises');
ok(imeMaxInflux(0, g) > imeMaxInflux(800, g), 'more SBP to stop the influx -> smaller tolerable influx');
ok(imeZone(0.5, 100, g).zone === 'green' && imeZone(1000, 100, g).zone === 'red', 'zones: small influx green, huge red');
ok(imeMaxInflux(100, { ...g, vLimit: 15 }) <= 15, 'planned max influx caps the envelope');

// engine: connection + drilling, no CUSUM alarm; kick -> CUSUM before the 15 gpm alarm
const s = new Simulator(defaultWell());
s.startConnection(); let fal = 0;
for (let i = 0; i < 6000; i++) { s.step(0.1); if (s.alarms.cusumInflux || s.alarms.cusumLoss) fal++; }
ok(fal === 0, 'no CUSUM alarm through a connection and 400 s of drilling');
ok(Math.abs(s.out.fricMult - 1) < 0.05, `engine Kalman multiplier near 1 on its own model (${s.out.fricMult.toFixed(3)})`);
ok(s.profile.at(-1).T > 120 && s.profile.at(-1).dens !== s.well.mud.mw, 'profile carries temperature and PVT density');
const k = new Simulator(defaultWell()); k.ctl.autoKick = false;
for (let i = 0; i < 1200; i++) k.step(0.1);
k.faults.kickExcess = 1.45; let tc = null, tt = null;
for (let i = 0; i < 3500 && (tc === null || tt === null); i++) { k.step(0.1); if (tc === null && k.alarms.cusumInflux) tc = i / 10; if (tt === null && k.alarms.influx) tt = i / 10; }
ok(tc !== null && (tt === null || tc < tt), `influx: CUSUM warning after ${tc} s, 15 gpm alarm after ${tt ?? '>350'} s`);
ok(k.out.ime && ['green', 'amber', 'red'].includes(k.out.ime.zone), `IME zone reported (${k.out.ime?.zone}, ${k.out.ime?.V.toFixed(1)} bbl)`);

console.log('ERRORS', errs.length ? errs.join('\n') : 'none');
process.exit(errs.length ? 1 : 0);
