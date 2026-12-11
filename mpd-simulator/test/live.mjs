// Live-mode and import test: demo source, replay of a time log, file imports
import { menuClick } from './menu.mjs';
// (CSV, XLSX, LAS) and the well library. Fails on any page error.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2] || 'test/shots';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx0 = await b.newContext({ viewport: { width: 1600, height: 1000 } });
await ctx0.addInitScript(() => localStorage.setItem('humaid.mpd.update.off', '1')); // no network in this test
await ctx0.addInitScript(() => sessionStorage.setItem('humaid.mpd.auth.session', JSON.stringify({ email: 'test@humaid-mpd.local', name: 'Test', role: 'admin', exp: Date.now() + 36e5, mode: 'local' })));
const pg = await ctx0.newPage();
const errs = [];
pg.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
pg.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
await pg.goto('file://' + resolve('dist/mpd_simulator.html'));
await pg.waitForTimeout(2500);
const fail = (m) => { errs.push(m); };
const out1 = () => pg.evaluate(() => { const o = app.sim.out; return { mode: app.mode, st: app.hub.status, bhp: o.bhp, sbp: o.sbp, rec: o.sbpRec, qIn: o.qIn, qOut: o.flowOut, dq: o.deltaFlow, pit: o.pitGain, pwd: o.pwdMeas, bias: o.pwdBias, alarms: Object.keys(app.sim.alarms), hist: app.sim.history.length, rows: app.hub.rec.length, well: app.sim.well.name }; });

// 1. demo live source
await menuClick(pg, '[data-modal="m-live"]');
await pg.waitForTimeout(200);
await pg.click('#live-body .seg button:nth-child(1)');
await pg.click('text=Connect & switch to LIVE');
await pg.waitForTimeout(500);
await pg.screenshot({ path: `${out}/10_live_conn.png` });
await pg.keyboard.press('Escape');
await pg.waitForTimeout(8000);
let r = await out1(); console.log('demo', JSON.stringify(r));
if (r.mode !== 'live' || r.st !== 'live' || !(r.bhp > 4000 && r.bhp < 5200) || !(r.rec > 0) || !isFinite(r.pwd)) fail('demo live values wrong');
await pg.screenshot({ path: `${out}/11_live_main.png` });
// inject kick at the demo source and watch the alarm
await pg.evaluate(() => { const s = app.demoSim; s.faults.kickExcess = 2.5; s.ctl.autoKick = false; s.ctl.mode = 'SBP'; });
await pg.waitForTimeout(25000);
r = await out1(); console.log('demo kick', JSON.stringify(r));
if (!r.alarms.includes('influx')) fail('influx alarm not raised from live data');
await pg.click('#live-pill'); await pg.click('#live-tabs [data-lt="map"]'); await pg.waitForTimeout(300);
await pg.screenshot({ path: `${out}/12_live_map.png` });
await pg.click('#live-tabs [data-lt="mon"]'); await pg.waitForTimeout(600);
await pg.screenshot({ path: `${out}/13_live_mon.png` });
await pg.keyboard.press('Escape');

// 2. back to simulator
await pg.click('#mode-switch [data-mode="sim"]');
await pg.waitForTimeout(1500);
r = await out1(); console.log('sim again', JSON.stringify(r));
if (r.mode !== 'sim' || !(r.bhp > 4000)) fail('return to simulator failed');

// 3. imports
const imp = async (file, target) => {
  await menuClick(pg, '[data-modal="m-import"]');
  await pg.setInputFiles('#imp-file', resolve('test/fixtures/' + file));
  await pg.waitForFunction((t) => document.querySelector('#imp-target').value === t, target, { timeout: 8000 }).catch(() => {});
  await pg.waitForTimeout(300);
  const tg = await pg.$eval('#imp-target', (s) => s.value);
  if (tg !== target) fail(`${file}: guessed target ${tg}, expected ${target}`);
  await pg.screenshot({ path: `${out}/14_import_${file.replace('.', '_')}.png` });
  await pg.click('#imp-apply');
  await pg.waitForTimeout(1200);
};
await imp('survey.csv', 'survey');
let w = await pg.evaluate(() => ({ n: app.sim.well.survey.length, last: app.sim.well.survey.at(-1) }));
console.log('csv survey', JSON.stringify(w));
if (w.n !== 7 || Math.abs(w.last.md - 2019 / 0.3048) > 0.5) fail('CSV survey import (metres) wrong');
await imp('survey.las', 'survey');
w = await pg.evaluate(() => ({ n: app.sim.well.survey.length, last: app.sim.well.survey.at(-1) }));
console.log('las survey', JSON.stringify(w));
if (w.n !== 4 || w.last.md !== 6624) fail('LAS survey import wrong');
await imp('ppfg.xlsx', 'ppfg');
w = await pg.evaluate(() => ({ n: app.sim.well.ppfg.length, r: app.sim.well.ppfg[3] }));
console.log('xlsx ppfg', JSON.stringify(w));
if (w.n !== 14 || Math.abs(w.r.tvd - 1500) > 0.01) fail('XLSX PPFG import wrong');

// 4. replay a time log (flow out rises at t=150 s -> influx alarm)
await menuClick(pg, '[data-modal="m-import"]');
await pg.setInputFiles('#imp-file', resolve('test/fixtures/timelog.csv'));
await pg.waitForTimeout(500);
await pg.fill('#imp-map input[type=number]', '30');
await pg.click('#imp-apply');
await pg.waitForTimeout(9000);
r = await out1(); console.log('replay', JSON.stringify(r));
if (r.mode !== 'live' || !r.alarms.includes('influx')) fail('replay did not drive live mode / influx alarm');

// 5. library
await pg.click('#mode-switch [data-mode="sim"]');
await menuClick(pg, '[data-modal="m-wells"]'); await pg.waitForTimeout(300);
await pg.screenshot({ path: `${out}/15_wells.png` });
const nW = await pg.$$eval('#wells-body tbody tr', (t) => t.length);
console.log('library rows', nW);
if (nW < 1) fail('library empty');
console.log('ERRORS', errs.length ? errs.join('\n') : 'none');
await b.close();
process.exit(errs.length ? 1 : 0);
