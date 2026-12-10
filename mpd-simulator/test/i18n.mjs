// Arabic interface: starts in Arabic, lays out right-to-left, translates labels
// and alarm text, survives live updates, and switches back to English cleanly.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { AR_DICT } from '../src/js/i18n.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const errs = []; const ok = (c, m) => { if (c) console.log('ok  ', m); else { errs.push(m); console.log('FAIL', m); } };

// A translation that is itself a key would make the translator loop forever.
const norm = (s) => s.replace(/\s+/g, ' ').trim();
const cyc = Object.entries(AR_DICT).filter(([k, v]) => v !== k && AR_DICT[norm(v)] !== undefined && AR_DICT[norm(v)] !== v);
ok(cyc.length === 0, 'no translation cycles in the dictionary' + (cyc.length ? ': ' + cyc.map((c) => c[0]).join(', ') : ''));

const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 1400, height: 900 } });
await ctx.addInitScript(() => { localStorage.setItem('humaid.mpd.update.off', '1'); if (!sessionStorage.getItem('t')) { sessionStorage.setItem('t', '1'); localStorage.setItem('humaid.mpd.lang', 'ar'); } });
const pg = await ctx.newPage(); pg.on('pageerror', (e) => errs.push('page: ' + e.message));
await pg.goto('file://' + resolve('dist/mpd_simulator.html'));
await pg.waitForFunction(() => window.app && app.running, null, { timeout: 20000 });
ok(await pg.evaluate(() => document.documentElement.dir === 'rtl' && document.documentElement.lang === 'ar'), 'page is right-to-left Arabic');
ok(await pg.evaluate(() => document.getElementById('btn-lang').textContent.trim() === 'English'), 'language button offers English');
const arabic = await pg.evaluate(() => (document.body.innerText.match(/[؀-ۿ]+/g) || []).length);
ok(arabic > 150, `Arabic words on the main screen (${arabic})`);

// live updates keep translating, and the page stays responsive
await pg.evaluate(() => { app.sim.ctl.autoKick = false; app.sim.faults.kickExcess = 1.6; app.speed = 10; });
await pg.waitForFunction(() => document.querySelector('.al-banner, #alarm-banner')?.innerText.match(/[؀-ۿ]/), null, { timeout: 30000 }).catch(() => {});
const ban = await pg.evaluate(() => (document.querySelector('.al-banner, #alarm-banner') || {}).innerText || '');
ok(/[؀-ۿ]/.test(ban), 'alarm banner text is in Arabic');
const t0 = await pg.evaluate(() => app.sim.t); await pg.waitForTimeout(1500);
ok(await pg.evaluate((t) => app.sim.t > t, t0), 'simulation keeps running in Arabic');
ok(await pg.evaluate(() => getComputedStyle(document.querySelector('canvas')).direction === 'ltr'), 'charts stay left-to-right');

// back to English
await pg.click('#btn-lang'); await pg.waitForTimeout(300);
ok(await pg.evaluate(() => document.documentElement.dir === 'ltr'), 'English restores left-to-right');
const left = await pg.evaluate(() => (document.querySelector('.topbar, header')?.innerText.match(/[؀-ۿ]+/g) || []).length);
ok(left <= 2, `top bar back in English (${left} Arabic words left)`);
await pg.reload(); await pg.waitForFunction(() => window.app && app.running, null, { timeout: 20000 });
ok(await pg.evaluate(() => document.documentElement.dir !== 'rtl'), 'English choice remembered after reload');

await b.close();
console.log('ERRORS', errs.length ? errs.join('\n') : 'none');
process.exit(errs.length ? 1 : 0);
