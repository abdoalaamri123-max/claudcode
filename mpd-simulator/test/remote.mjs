// A copy of the app that is NOT served by the bridge (Android app, tablet)
// signs in to the bridge over the network and receives live data.
import { createRequire } from 'node:module';
import { menuClick } from './menu.mjs';
import { resolve } from 'node:path';
import { startBridge, hashPassword } from '../bridge/server.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const errs = []; const fail = (m) => { errs.push(m); console.log('FAIL', m); };
const br = await startBridge({ port: 0, host: '127.0.0.1', webRoot: resolve('dist/web'), baseDir: '/tmp', auditLog: 'mpd_remote_audit.log',
  users: [{ email: 'op@test.local', name: 'Operator', role: 'operator', hash: hashPassword('Op-pass-12345') }], inputs: [{ type: 'demo' }] }, { log: () => {} });
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1194, height: 834 }, hasTouch: true });
await ctx.addInitScript(() => sessionStorage.setItem('humaid.mpd.auth.session', JSON.stringify({ email: 't@x', name: 'Tablet', role: 'operator', exp: Date.now() + 36e5, mode: 'local' })));
const pg = await ctx.newPage();
pg.on('pageerror', (e) => fail('pageerror ' + e.message));
await pg.goto('file://' + resolve('dist/mpd_simulator.html'));
await pg.waitForTimeout(2500);
await pg.evaluate((port) => { app.hub.cfg.type = 'ws'; app.hub.cfg.url = `ws://127.0.0.1:${port}/live`; }, br.port);
// without signing in to the bridge the connection must be refused
await pg.evaluate(() => app.setMode('live', true));
await pg.waitForTimeout(2500);
let st = await pg.evaluate(() => [app.hub.status, app.hub.statusMsg]);
console.log('before bridge sign-in:', st.join(' | '));
if (st[0] === 'live' && (await pg.evaluate(() => app.hub.msgCount)) > 0) fail('bridge sent data without a session');
await pg.evaluate(() => app.setMode('sim'));
// sign in through the Data hub form
await menuClick(pg, '[data-modal="m-live"]'); await pg.waitForTimeout(300);
await pg.fill('#br-email', 'op@test.local'); await pg.fill('#br-pass', 'wrong-pass-1');
await pg.click('text=Sign in to bridge'); await pg.waitForTimeout(800);
await pg.fill('#br-email', 'op@test.local'); await pg.fill('#br-pass', 'Op-pass-12345');
await pg.click('text=Sign in to bridge'); await pg.waitForTimeout(1200);
await pg.screenshot({ path: 'test/shots/50_remote_signin.png' });
await pg.click('text=Connect & switch to LIVE');
await pg.waitForTimeout(7000);
const r = await pg.evaluate(() => ({ st: app.hub.status, n: app.hub.msgCount, bhp: app.sim.out.bhp, user: app.hub.bridgeUser?.email }));
console.log('after bridge sign-in:', JSON.stringify(r));
if (r.st !== 'live' || r.n < 3 || !(r.bhp > 4000) || r.user !== 'op@test.local') fail('remote live data not received');
await b.close(); await br.stop();
console.log('ERRORS', errs.length ? errs.join('\n') : 'none');
process.exit(errs.length ? 1 : 0);
