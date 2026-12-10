// Tablet / phone layouts with touch: iPad (landscape and portrait), Android
// tablet and Android phone. Fails on page errors or sideways overflow.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const out = process.argv[2] || 'test/shots';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
const targets = [
  ['ipad_land', { ...devices['iPad Pro 11 landscape'] }],
  ['ipad_port', { ...devices['iPad (gen 7)'] }],
  ['android_tab', { ...devices['Galaxy Tab S4 landscape'] }],
  ['android_phone', { ...devices['Pixel 7'] }],
];
for (const [name, dev] of targets) {
  const ctx = await b.newContext({ ...dev, deviceScaleFactor: 1 });
  await ctx.addInitScript(() => sessionStorage.setItem('humaid.mpd.auth.session', JSON.stringify({ email: 't@x', name: 'Test', role: 'admin', exp: Date.now() + 36e5, mode: 'local' })));
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => errs.push(`${name}: ${e.message}`));
  await pg.goto('file://' + resolve('dist/mpd_simulator.html'));
  await pg.waitForTimeout(3500);
  const ov = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (ov > 2) errs.push(`${name}: page wider than screen by ${ov}px`);
  await pg.screenshot({ path: `${out}/40_${name}.png` });
  // tap a console tab and a chart (touch)
  await pg.tap('#con-tabs [data-con="drill"]').catch((e) => errs.push(`${name}: tab tap ${e.message}`));
  await pg.waitForTimeout(300);
  await pg.screenshot({ path: `${out}/41_${name}_full.png`, fullPage: true });
  console.log(name, dev.viewport, 'overflow', ov);
  await ctx.close();
}
console.log('ERRORS', errs.length ? errs.join('\n') : 'none');
await b.close(); process.exit(errs.length ? 1 : 0);
