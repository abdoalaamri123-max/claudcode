// Two-person rule in the HMI: supervisor 1 sends an SBP set point from the
// live console, supervisor 2 sees it in "Set-point approvals" and approves;
// the PLC receives it only then.
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { startBridge, hashPassword } from '../bridge/server.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2] || 'test/shots';
const errs = []; const fail = (m) => { errs.push(m); console.log('FAIL', m); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mpda-'));
const regs = Buffer.alloc(2000); const written = [];
const plc = net.createServer((s) => s.on('error', () => {}).on('data', (d) => {
  const tid = d.readUInt16BE(0), unit = d[6], fc = d[7], addr = d.readUInt16BE(8), n = d.readUInt16BE(10);
  let pdu;
  if (fc === 3 || fc === 4) pdu = Buffer.concat([Buffer.from([fc, n * 2]), regs.subarray(addr * 2, addr * 2 + n * 2)]);
  else { d.subarray(13, 13 + n * 2).copy(regs, addr * 2); written.push(regs.readFloatBE(addr * 2)); pdu = d.subarray(7, 12); }
  const h = Buffer.alloc(7); h.writeUInt16BE(tid, 0); h.writeUInt16BE(pdu.length + 1, 4); h[6] = unit;
  s.write(Buffer.concat([h, pdu]));
}));
await new Promise((r) => plc.listen(0, r));
const br = await startBridge({ port: 0, host: '127.0.0.1', webRoot: path.resolve('dist/web'), baseDir: tmp, auditLog: 'a.log', allowWrite: true, twoPerson: true,
  users: [{ email: 'a@t.local', name: 'Sup A', role: 'supervisor', hash: hashPassword('A-pass-123456') }, { email: 'b@t.local', name: 'Sup B', role: 'supervisor', hash: hashPassword('B-pass-123456') }],
  inputs: [{ type: 'demo' }, { type: 'modbus-tcp', name: 'PLC', host: '127.0.0.1', port: plc.address().port, pollMs: 500, registers: [], writes: { sbp: { addr: 200 } } }] }, { log: () => {} });
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const open = async (email, pw) => {
  const ctx = await b.newContext({ viewport: { width: 1500, height: 950 } });
  const pg = await ctx.newPage(); pg.on('pageerror', (e) => fail(email + ' pageerror ' + e.message)); pg.on('dialog', (d) => d.accept());
  await pg.goto(`http://127.0.0.1:${br.port}/`);
  await pg.waitForSelector('#login:not([hidden])');
  await pg.fill('#login-email', email); await pg.fill('#login-pass', pw); await pg.click('#login-btn');
  await pg.waitForFunction(() => window.app && app.running, null, { timeout: 20000 });
  await pg.evaluate(() => { app.hub.cfg.allowWrite = true; app.setMode('live', true); });
  await pg.waitForFunction(() => app.hub.status === 'live', null, { timeout: 15000 });
  await pg.evaluate(() => { const t = [...document.querySelectorAll('.console-tabs button, .tabs button, button')].find((x) => x.textContent.trim() === 'Live'); t?.click(); });
  return pg;
};
const pa = await open('a@t.local', 'A-pass-123456');
const pb = await open('b@t.local', 'B-pass-123456');
await pa.waitForTimeout(6000); // let the live model settle
await pa.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Send SBP set point').click());
await pa.waitForTimeout(1200);
if (written.length) fail('written before approval');
const shown = await pb.waitForFunction(() => document.querySelector('.approval')?.textContent.includes('a@t.local'), null, { timeout: 10000 }).then(() => true).catch(() => false);
if (!shown) fail('approval request not shown to supervisor B');
await pb.screenshot({ path: `${out}/50_approval.png` });
await pb.evaluate(() => [...document.querySelectorAll('.approval button')].find((x) => x.textContent.trim() === 'Approve').click());
await pb.waitForTimeout(1500);
console.log('PLC writes', written);
if (written.length !== 1) fail('approved set point not written once');
const res = await pa.evaluate(() => app.hub.lastWrite);
if (!res?.ok || res.pending) fail('requester not told: ' + JSON.stringify(res));
console.log('ERRORS', errs.length ? errs.join('\n') : 'none');
await b.close(); await br.stop(); plc.close(); process.exit(errs.length ? 1 : 0);
