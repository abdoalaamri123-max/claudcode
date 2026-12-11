// Training exercises: a good response scores well, no response scores badly,
// and results are stored. Runs the engine headless.
globalThis.localStorage = { s: {}, getItem(k) { return this.s[k] ?? null; }, setItem(k, v) { this.s[k] = String(v); } };
const { Simulator } = await import('../src/js/sim.js');
const { defaultWell } = await import('../src/js/data.js');
const { Trainer, EXERCISES } = await import('../src/js/training.js');
const errs = []; const ok = (c, m) => { if (c) console.log('ok  ', m); else { errs.push(m); console.log('FAIL', m); } };
const run = (id, act) => {
  const s = new Simulator(defaultWell()), tr = new Trainer(); s.ctl.autoKick = true;
  for (let i = 0; i < 300; i++) s.step(0.1);
  tr.start(s, id, 'test'); let res = null, n = 0;
  while (!res && n++ < 200000) { s.step(0.1); act?.(s, tr); res = tr.tick(s); }
  return { res, tr };
};
ok(EXERCISES.length === 4, '4 exercises defined');
// kick: no action
let { res } = run('kick');
console.log('  kick, no action:', res.score, res.items.map((i) => `${i.name}=${i.value}`).join('; '));
ok(res.score < 60, `kick with no response fails (${res.score})`);
// kick: raise BHP 300 psi 45 s after the influx starts
const good = run('kick', (s, tr) => { const r = tr.run; if (r && r.onsetT !== null && !r.done && s.t - r.onsetT > 45) { s.ctl.bhpSp += 190; r.done = true; } });
console.log('  kick, good response:', good.res.score, good.res.items.map((i) => `${i.name}=${i.value}`).join('; '));
ok(good.res.score >= 80 && good.res.score > res.score, `kick with a prompt BHP increase scores well (${good.res.score})`);
ok(good.tr.history.length >= 1 && JSON.parse(localStorage.getItem('humaid.mpd.training')).length >= 1, 'result stored in history');
const con = run('connection');
console.log('  connection (auto CBHP):', con.res.score, con.res.items.map((i) => `${i.name}=${i.value}`).join('; '));
ok(con.res.score >= 70, `connection held by auto CBHP scores well (${con.res.score})`);
const ch = run('choke');
console.log('  choke plugging, no action:', ch.res.score, ch.res.items.map((i) => `${i.name}=${i.value}`).join('; '));
const lo = run('losses');
console.log('  losses, no action:', lo.res.score, lo.res.items.map((i) => `${i.name}=${i.value}`).join('; '));
ok(lo.res.score < 70, `losses with no response score low (${lo.res.score})`);
console.log('ERRORS', errs.length ? errs.join('\n') : 'none');
process.exit(errs.length ? 1 : 0);
