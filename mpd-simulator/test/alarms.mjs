// ISA-18.2 alarm management: state model in the engine, annunciation banner,
// acknowledge, shelving rules, alarm summary and journal in the HMI.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { AlarmManager } from '../src/js/alarms.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2] || 'test/shots';
const errs = []; const ok = (c, m) => { if (c) console.log('ok  ', m); else { errs.push(m); console.log('FAIL', m); } };

// engine state model
const sim = { t: 0 }; const am = new AlarmManager(sim);
am.update('influx', true, 'crit', 'Influx', 0);
ok(am.state(am.items.influx) === 'UNACK', 'new alarm is unacknowledged');
am.ack('influx', 'op'); ok(am.state(am.items.influx) === 'ACKED', 'acknowledge -> acknowledged');
am.update('influx', false, 'crit', 'Influx', 5); ok(!am.items.influx, 'acknowledged + cleared -> normal (removed)');
am.update('loss', true, 'warn', 'Loss', 10); am.update('loss', false, 'warn', 'Loss', 12);
ok(am.state(am.items.loss) === 'RTNUN', 'cleared before acknowledgement stays as RTNUN');
am.update('underbalance', true, 'crit', 'UB', 20);
ok(!am.shelve('underbalance', 30, 'annoying'), 'priority-1 cannot be shelved without an instrument / maintenance / test reason');
ok(am.shelve('underbalance', 30, 'Instrument fault: PWD'), 'priority-1 shelved for an instrument fault');
sim.t = 20 + 31 * 60; ok(am.state(am.items.underbalance) !== 'SHELVED', 'shelving expires');
for (let i = 0; i < 4; i++) { am.update('pit', true, 'warn', 'Pit', 2000 + i * 10); am.update('pit', false, 'warn', 'Pit', 2005 + i * 10); }
sim.t = 2040; ok(am.kpis().chattering.includes('pit'), 'chattering alarm detected (3+ in 60 s)');
ok(am.journal.some((j) => j.ev.startsWith('shelved')) && am.journal.some((j) => j.ev === 'acknowledged'), 'journal records acknowledge and shelve');

// HMI
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 1500, height: 950 } });
await ctx.addInitScript(() => localStorage.setItem('humaid.mpd.update.off', '1'));
const pg = await ctx.newPage();
pg.on('pageerror', (e) => ok(false, 'pageerror ' + e.message));
const answers = ['30', 'Maintenance: test'];
pg.on('dialog', (d) => d.accept(d.type() === 'prompt' ? answers.shift() : undefined));
await pg.goto('file://' + resolve('dist/mpd_simulator.html'));
await pg.waitForFunction(() => window.app && app.running, null, { timeout: 20000 });
await pg.evaluate(() => { app.sim.ctl.autoKick = false; app.sim.faults.kickExcess = 1.6; app.speed = 10; });
await pg.waitForFunction(() => Object.keys(app.sim.alarms).length > 0, null, { timeout: 60000 });
await pg.waitForSelector('#alarm-banner:not([hidden]) [data-ack]', { timeout: 10000 });
await pg.screenshot({ path: `${out}/70_alarm_banner.png` });
const first = await pg.evaluate(() => document.querySelector('#alarm-banner .al b').textContent);
ok(/^P[123]$/.test(first), 'banner shows priority ' + first);
await pg.click('#btn-alsum');
await pg.waitForSelector('#log .al-row');
ok(await pg.evaluate(() => !!document.querySelector('#log .al-row .al-act')), 'summary shows the rationalised operator action');
await pg.screenshot({ path: `${out}/71_alarm_summary.png` });
await pg.click('#btn-ack');
await pg.waitForTimeout(400);
ok(await pg.evaluate(() => app.sim.am.unacked().length === 0), 'acknowledge all clears the unacknowledged list');
const p2 = await pg.evaluate(() => app.sim.am.list().find((a) => a.p >= 2 && a.active)?.key);
if (p2) {
  await pg.evaluate((k) => [...document.querySelectorAll('#log .al-row')].find((li) => li.textContent.includes(app.sim.am.items[k].msg))?.querySelector('button:last-child')?.click(), p2);
  await pg.waitForTimeout(300);
  ok(await pg.evaluate((k) => app.sim.am.state(app.sim.am.items[k]) === 'SHELVED', p2), `priority-2 alarm ${p2} shelved from the summary`);
} else console.log('note: no active priority-2 alarm to shelve in this run');
console.log('ERRORS', errs.length ? errs.join('\n') : 'none');
await b.close(); process.exit(errs.length ? 1 : 0);
