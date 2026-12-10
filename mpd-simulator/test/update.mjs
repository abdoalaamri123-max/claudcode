// Live update: an installed copy (1.x) finds a newer version on its update
// channel, shows "Update now", switches to it, keeps it offline, and falls
// back to the built-in version when a downloaded one does not start.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2] || 'test/shots';
const errs = []; const fail = (m) => { errs.push(m); console.log('FAIL', m); };

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const src = readFileSync('dist/mpd_simulator.html', 'utf8');
if (!src.includes(`'${pkg.updateChannel}'`)) fail('update channel not built into the app');
// test signing key (the real one is never in the repository)
const kp = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const testPub = kp.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
const sign = (t) => crypto.sign('sha256', Buffer.from(t, 'utf8'), { key: kp.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64');
if (!src.includes(`'${pkg.updateKey}'`)) fail('update key not built into the app');
let next = null; // what the channel serves
const srv = http.createServer((q, r) => {
  const p = q.url.split('?')[0];
  r.setHeader('Access-Control-Allow-Origin', '*');
  if (!next) { r.writeHead(503); return r.end(); }
  if (p === '/version.json') { r.writeHead(200, { 'Content-Type': 'application/json' }); return r.end(JSON.stringify({ version: next.v, sig: next.sig })); }
  if (p === '/mpd.html') { r.writeHead(200, { 'Content-Type': 'text/html' }); return r.end(next.html); }
  r.writeHead(404); r.end();
});
await new Promise((res) => srv.listen(0, '127.0.0.1', res));
const ch = `http://127.0.0.1:${srv.address().port}/mpd.html`;
const make = (v) => src.split(`'${pkg.updateKey}'`).join(`'${testPub}'`).split(`'${pkg.updateChannel}'`).join(`'${ch}'`).split(`var BUILT = '${pkg.version}'`).join(`var BUILT = '${v}'`).split(`v${pkg.version} ·`).join(`v${v} ·`);
const dir = mkdtempSync(join(tmpdir(), 'mpd-upd-'));
writeFileSync(join(dir, 'installed.html'), make(pkg.version));

const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 1400, height: 900 } });
const pg = await ctx.newPage();
pg.on('pageerror', (e) => fail('pageerror ' + e.message));
const url = 'file://' + join(dir, 'installed.html');
const started = () => pg.waitForFunction(() => window.app && app.running, null, { timeout: 20000 });

// 1. nothing newer: no banner
next = { v: pkg.version, html: make(pkg.version) }; next.sig = sign(next.html);
await pg.goto(url); await started(); await pg.waitForTimeout(1500);
if (await pg.$('#mpd-update')) fail('banner shown with no newer version');

// 2a. a newer version with a wrong signature (altered code) is refused
next = { v: '9.9.9', html: make('9.9.9') }; next.sig = sign(next.html + ' ');
await pg.reload(); await started(); await pg.waitForTimeout(2500);
if (await pg.$('#mpd-update')) fail('altered update accepted');
if (await pg.evaluate(() => localStorage.getItem('humaid.mpd.update.html'))) fail('altered update stored');
// 2b. unsigned: refused
next = { v: '9.9.9', html: make('9.9.9') };
await pg.reload(); await started(); await pg.waitForTimeout(2000);
if (await pg.$('#mpd-update')) fail('unsigned update accepted');
console.log('altered and unsigned updates refused');
// 2c. correctly signed: banner, then switch
next = { v: '9.9.9', html: make('9.9.9') }; next.sig = sign(next.html);
await pg.reload(); await started();
await pg.waitForSelector('#mpd-update', { timeout: 10000 }).then(() => console.log('banner shown')).catch(() => fail('no update banner'));
await pg.screenshot({ path: `${out}/40_update_banner.png` });
await pg.click('#mpd-update button');
await pg.waitForLoadState('load'); await started();
await pg.waitForFunction(() => window.__MPD_VERSION__ === '9.9.9', null, { timeout: 15000 }).then(() => console.log('now running 9.9.9')).catch(async () => fail('did not switch: ' + await pg.evaluate(() => window.__MPD_VERSION__)));
if (!(await pg.evaluate(() => document.querySelector('#login').hidden))) fail('login visible after update');
if (await pg.evaluate(() => document.querySelectorAll('#boot').length)) fail('boot screen left after update');
await pg.waitForTimeout(1000);
if (await pg.$('#mpd-update')) fail('banner shown again after updating');

// 3. offline: the stored version still runs
next = null;
await pg.reload(); await started();
const off = await pg.evaluate(() => window.__MPD_VERSION__); console.log('offline runs', off);
if (off !== '9.9.9') fail('stored version not used offline');

// 3b. the stored copy is altered on the device: refused, built-in runs
await pg.evaluate(() => localStorage.setItem('humaid.mpd.update.html', localStorage.getItem('humaid.mpd.update.html').replace('</body>', '<script>window.__evil=1</script></body>')));
await pg.reload(); await started();
const tam = await pg.evaluate(() => [window.__MPD_VERSION__, !!window.__evil, !!localStorage.getItem('humaid.mpd.update.html')]);
console.log('after tampering on device', tam);
if (tam[0] !== pkg.version || tam[1] || tam[2]) fail('tampered stored copy was used');
// 4. a broken download is dropped after two failed starts
const broken = "<!DOCTYPE html><title>broken</title><script>var BUILT = '10.0.0'</script><p>broken";
await pg.evaluate(([h, g]) => { localStorage.setItem('humaid.mpd.update.version', '10.0.0'); localStorage.setItem('humaid.mpd.update.html', h); localStorage.setItem('humaid.mpd.update.sig', g); }, [broken, sign(broken)]);
for (let i = 0; i < 2; i++) { await pg.reload(); await pg.waitForTimeout(800); }
await pg.reload(); await started();
const fb = await pg.evaluate(() => window.__MPD_VERSION__); console.log('after broken update runs', fb);
if (fb !== pkg.version) fail('did not fall back to the built-in version');

console.log('ERRORS', errs.length ? errs.join('\n') : 'none');
await b.close(); srv.close(); process.exit(errs.length ? 1 : 0);
