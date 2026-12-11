// Browser smoke test: loads dist/mpd_simulator.html, exercises every view and
// console tab, and fails on any page error.
import { createRequire } from 'node:module';
import { menuClick } from './menu.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
import { resolve } from 'node:path';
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
await pg.waitForTimeout(4000);
await pg.screenshot({ path: `${out}/01_main.png` });
for (const v of ['well', 'pid', 'survey', 'bha']) { await pg.click(`#vis-tabs [data-vis="${v}"]`); await pg.waitForTimeout(700); await pg.locator('#p-visual').screenshot({ path: `${out}/02_${v}.png` }); }
await pg.click('#vis-tabs [data-vis="3d"]');
for (const c of ['drill', 'trip', 'cement', 'kill', 'tests', 'faults', 'plan', 'mpd']) { await pg.click(`#con-tabs [data-con="${c}"]`); await pg.waitForTimeout(200); await pg.locator('#p-console').screenshot({ path: `${out}/03_con_${c}.png` }); }
for (const m of ['m-well', 'm-units', 'm-theme', 'm-share', 'm-help']) { await menuClick(pg, `[data-modal="${m}"]`); await pg.waitForTimeout(300); await pg.screenshot({ path: `${out}/04_${m}.png` }); await pg.keyboard.press('Escape'); }
const kpi = await pg.$$eval('.kpi', (els) => els.map((e) => e.innerText.replace(/\n/g, ' ')));
console.log(kpi.join('\n'));
console.log('ERRORS', errs.length ? errs.join('\n') : 'none');
await b.close();
process.exit(errs.length ? 1 : 0);
