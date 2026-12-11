// Reference cases: engine results against closed-form textbook solutions that
// do not depend on the engine's own code.
import { frictionGradient, bitPressureDrop } from '../src/js/hydraulics.js';
import { harmathyRise, pvtDensity } from '../src/js/physics.js';
const errs = []; const close = (got, want, tol, m) => { const e = Math.abs(got - want) / Math.abs(want); const ok = e <= tol; console.log(ok ? 'ok  ' : 'FAIL', `${m}: ${got.toPrecision(5)} vs ${want.toPrecision(5)} (${(e * 100).toFixed(2)} %)`); if (!ok) errs.push(m); };
const CP = 0.0020885; // 1 cP in lbf.s/100ft2
const newt = (mu) => ({ mw: 10, ty: 0, k: mu * CP, n: 1 });

// 1. Hagen-Poiseuille, laminar Newtonian pipe flow: dp/dL = mu v / (1500 D^2) psi/ft
{ const mu = 30, D = 4.276, q = 40; const r = frictionGradient(q, D, 0, newt(mu)); console.log(`     regime ${r.regime}`); const v = q / (2.448 * D * D);
  close(r.grad, (mu * v) / (1500 * D * D), 0.005, 'laminar Newtonian pipe = Hagen-Poiseuille'); }
// 2. Narrow-slot annulus, laminar Newtonian: dp/dL = mu v / (1000 (D2-D1)^2)
{ const mu = 30, D2 = 8.5, D1 = 5, q = 200; const r = frictionGradient(q, D2, D1, newt(mu)); const v = q / (2.448 * (D2 * D2 - D1 * D1));
  close(r.grad, (mu * v) / (1000 * (D2 - D1) ** 2), 0.005, 'laminar Newtonian slot annulus'); }
// 3. Turbulent Newtonian pipe: Fanning f = 0.0791 Re^-0.25 (Blasius)
{ const mu = 2, D = 3, q = 600, m = newt(mu); m.mw = 8.33; const r = frictionGradient(q, D, 0, m); const v = q / (2.448 * D * D);
  const re = (928 * m.mw * v * D) / mu; const f = 0.0791 / re ** 0.25; const want = (f * m.mw * v * v) / (25.8 * D);
  console.log(`     Re ${re.toFixed(0)}, regime ${r.regime}`); close(r.grad, want, 0.03, 'turbulent Newtonian pipe = Blasius'); }
// 4. Bingham-plastic limit of Herschel-Bulkley: yield stress raises laminar loss by about ty/(300 D) in a slot (high Bingham number)
{ const D2 = 8.5, D1 = 5, q = 50; const a = frictionGradient(q, D2, D1, { mw: 12, ty: 12, k: 0.06, n: 1 }), b = frictionGradient(q, D2, D1, { mw: 12, ty: 0, k: 0.06, n: 1 });
  close(a.grad - b.grad, 12 / (300 * (D2 - D1)), 0.01, 'yield-stress term in a slot = ty / (300 dh)'); }
// 5. Bit nozzle loss: dP = MW Q^2 / (12032 Cd^2 A^2), Cd = 0.95
close(bitPressureDrop(500, 12, 0.6), (12 * 500 * 500) / (12032 * 0.95 * 0.95 * 0.36), 0.001, 'bit nozzle pressure drop (Cd 0.95)');
// 6. Harmathy large-bubble rise, 12 ppg mud, sigma 0.06 N/m: 1.53 (g sigma drho / rho^2)^0.25
{ const rho = 12 * 119.8264; close(harmathyRise(12, 0.06), (1.53 * ((9.81 * 0.06 * rho) / (rho * rho)) ** 0.25) / 0.3048, 0.001, 'Harmathy rise velocity (ft/s)'); }
// 7. PVT: at surface pressure and inlet temperature the density is the surface density
close(pvtDensity(12, 0, 100, { on: true, cp: 1 / 145000, ct: 2.8e-4 }, { mudInT: 100 }), 12, 1e-9, 'PVT density equals surface density at reference conditions');
// 8. Static well: with pumps off and PVT off, BHP - SBP = 0.052 MW TVD
globalThis.localStorage = { getItem: () => null, setItem: () => {} };
const { Simulator } = await import('../src/js/sim.js');
const { defaultWell } = await import('../src/js/data.js');
const w = defaultWell(); if (w.mud.pvt) w.mud.pvt.on = false; w.cuttings = false;
const s = new Simulator(w); s.ctl.autoKick = false; s.drill.onBottom = false; s.drill.rpm = 0; s.pump.sp = 0; s.ctl.mode = 'SHUTIN';
for (let i = 0; i < 1500; i++) s.step(0.1);
const o = s.out; console.log(`     flow in ${o.qIn.toFixed(2)} gpm, gas ${o.gasInHole.toFixed(3)} bbl, TVD ${o.bitTvd.toFixed(0)} ft`);
close(o.bhp - o.sbp, 0.052 * w.mud.mw * o.bitTvd, 0.01, 'static well: BHP - SBP = 0.052 MW TVD');
console.log('ERRORS', errs.length ? errs.join('\n') : 'none');
process.exit(errs.length ? 1 : 0);
