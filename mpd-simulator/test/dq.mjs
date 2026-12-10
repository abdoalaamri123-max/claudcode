// Live data quality: range, frozen sensor, spike removal, real steps accepted,
// latency, and the hub dropping bad channels so the model never uses them.
import { DataQuality } from '../src/js/dq.js';
const errs = []; const ok = (c, m) => { if (c) console.log('ok  ', m); else { errs.push(m); console.log('FAIL', m); } };
globalThis.localStorage = { getItem: () => null, setItem: () => {} };
globalThis.sessionStorage = globalThis.localStorage;
const { LiveHub } = await import('../src/js/live.js');

const dq = new DataQuality();
let t = 0; const ctx = { qIn: 650 };
const noisy = (b, a) => b + (Math.sin(t * 1.7) + Math.cos(t * 0.9)) * a;

// normal noisy flow out passes untouched
let changed = 0;
for (; t < 30; t++) { const v = noisy(690, 3); if (dq.check('flowOut', v, t * 1000, ctx) !== v) changed++; }
ok(changed === 0 && dq.state.flowOut.q === 'good', 'noisy normal signal passes untouched');

// single spike is replaced by the median
const sp = dq.check('flowOut', 1400, t++ * 1000, ctx);
ok(Math.abs(sp - 690) < 10 && dq.state.flowOut.flags.includes('spike'), `single spike replaced by median (${sp.toFixed(1)})`);
for (let i = 0; i < 5; i++, t++) dq.check('flowOut', noisy(690, 3), t * 1000, ctx);

// a real step (kick) is accepted after 3 samples
const seen = []; for (let i = 0; i < 6; i++, t++) seen.push(dq.check('flowOut', noisy(760, 3), t * 1000, ctx));
ok(seen.slice(3).every((v) => v > 740), 'a step that holds is accepted within 3 samples');

// out of range
ok(dq.check('mwIn', 40, t * 1000, ctx) === undefined && dq.bad('mwIn'), 'mud weight 40 ppg rejected as out of range');
ok(dq.check('mwIn', 12.2, t * 1000, ctx) === 12.2 && !dq.bad('mwIn'), 'valid value clears the range flag');

// frozen while pumping
let last; for (let i = 0; i < 40; i++, t++) last = dq.check('sbp', 250, t * 1000, ctx);
ok(last === undefined && dq.state.sbp.flags.includes('frozen'), 'SBP identical for 40 s while pumping -> frozen, not used');
const d2 = new DataQuality(); for (let i = 0; i < 40; i++) last = d2.check('sbp', 250, i * 1000, { qIn: 0 });
ok(last === 250, 'identical SBP with pumps off is fine (shut-in)');
ok(dq.check('sbp', 251.3, t * 1000, ctx) === 251.3, 'frozen flag clears when the value moves');

// latency and score
dq.noteLatency(Date.now() - 8000, Date.now());
ok(dq.latency > 7 && dq.score(['flowOut', 'sbp', 'mwIn']) < 100, `latency 8 s lowers the score (${dq.score(['flowOut', 'sbp', 'mwIn'])} %)`);
ok(dq.events.length >= 3, `events logged (${dq.events.length})`);

// hub integration: a frozen Coriolis disappears from the snapshot
const hub = new LiveHub(); const t0 = Date.now();
for (let i = 0; i < 40; i++) hub.ingest({ '0130': 650 + (i % 3), '0131': 692, '0123': 250 + (i % 2) }, t0 + i * 1000);
const snap = hub.snapshot(t0 + 39000);
ok(snap.flowOut === undefined && snap.qIn !== undefined && snap.sbp !== undefined, 'hub drops the frozen flow-out channel, keeps the others');
ok(hub.missing(t0 + 39000).some((l) => /Flow out/.test(l)), 'the missing-channel warning names flow out');

console.log('ERRORS', errs.length ? errs.join('\n') : 'none');
process.exit(errs.length ? 1 : 0);
