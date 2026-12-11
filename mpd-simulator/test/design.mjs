// 2.0 design: pressure-window hero, command palette, control-room wall and
// role layouts, in English and Arabic.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { menuClick } from './menu.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2] || 'test/shots';
const errs = []; const ok = (c, m) => { if (c) console.log('ok  ', m); else { errs.push(m); console.log('FAIL', m); } };
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const open = async (lang, w = 1600, h = 1000) => {
  const pg = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
  await pg.addInitScript((l) => { localStorage.setItem('humaid.mpd.update.off', '1'); localStorage.setItem('humaid.mpd.lang', l); }, lang);
  pg.on('pageerror', (e) => errs.push('page: ' + e.message));
  await pg.goto('file://' + resolve('dist/mpd_simulator.html'));
  await pg.waitForFunction(() => window.app && app.running, null, { timeout: 20000 });
  await pg.waitForTimeout(1500);
  return pg;
};
const pg = await open('en');
// hero
ok(await pg.locator('#hero .hero-lane:not([hidden])').count() === 2, 'two window lanes (TD and shoe)');
ok(await pg.locator('#hero [data-lane="td"] .needle').count() === 1, 'ECD needle drawn');
ok(/Drilling ahead/.test(await pg.locator('.st-phrase').innerText()) && (await pg.locator('#hero').getAttribute('data-state')) === 'ok', 'state sentence: drilling ahead, inside window');
await pg.evaluate(() => { app.sim.faults.kickExcess = 1.8; app.sim.ctl.autoKick = false; app.speed = 5; });
await pg.waitForFunction(() => document.querySelector('#hero').dataset.state === 'crit', null, { timeout: 15000 });
ok(/below pore/.test(await pg.locator('.st-detail').innerText()) && await pg.locator('#hero [data-lane="td"] .needle.crit').count() === 1, 'kick turns the hero critical and the needle red');
ok(/active alarm/.test(await pg.locator('.c-al').innerText()), 'alarm chip counts active alarms');
await pg.evaluate(() => { app.sim.faults.kickExcess = 0; app.speed = 1; });
// command palette
await pg.keyboard.press('Control+k');
ok(await pg.locator('#cmdk').isVisible(), 'Ctrl+K opens the command palette');
await pg.keyboard.type('units');
await pg.keyboard.press('Enter');
ok(await pg.locator('#m-units').isVisible() && await pg.locator('#cmdk').isHidden(), 'typing "units" + Enter opens the Units dialog');
await pg.keyboard.press('Escape');
// wall
await pg.keyboard.press('w'); await pg.waitForTimeout(400);
ok(await pg.evaluate(() => document.body.classList.contains('wall')), 'W enters the control-room wall');
ok(await pg.locator('#p-console').isHidden() && await pg.locator('#p-track1').isVisible() && await pg.locator('#p-log').isVisible(), 'wall shows tracks and alarms, hides the console');
await pg.screenshot({ path: `${out}/95_wall.png` });
await pg.click('#btn-wall-exit'); await pg.waitForTimeout(300);
ok(!(await pg.evaluate(() => document.body.classList.contains('wall'))) && await pg.locator('#p-console').isVisible(), 'Exit wall restores the workspace');
// roles
await menuClick(pg, '[data-role="trainee"]'); await pg.waitForTimeout(300);
ok(await pg.evaluate(() => document.querySelector('#workspace').dataset.layout === 'console' && document.querySelector('[data-con="faults"]').classList.contains('on')), 'Trainee role opens the scenarios console');
await menuClick(pg, '[data-role="driller"]'); await pg.waitForTimeout(300);
ok(await pg.evaluate(() => document.querySelector('#workspace').dataset.layout === 'twin' && document.querySelector('[data-con="drill"]').classList.contains('on')), 'Driller role opens the rig view and drilling console');
// Arabic
const ar = await open('ar');
ok(/[؀-ۿ]/.test(await ar.locator('.st-phrase').innerText()) && /[؀-ۿ]/.test(await ar.locator('.c-ime').innerText()), 'hero state and IME chip in Arabic');
ok(await ar.evaluate(() => getComputedStyle(document.querySelector('.hero-bhp .big')).direction === 'ltr'), 'BHP figure keeps left-to-right order in Arabic');
// phone
const ph = await open('en', 390, 844);
ok(await ph.evaluate(() => document.documentElement.scrollWidth <= 392), 'no sideways scroll on a phone');
await b.close();
console.log('ERRORS', errs.length ? errs.join('\n') : 'none');
process.exit(errs.length ? 1 : 0);
