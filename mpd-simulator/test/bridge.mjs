// End-to-end bridge test: WITS0 TCP sender + fake Modbus PLC + CSV tail ->
// bridge -> HMI served by the bridge over WebSocket -> set point written back
// to the PLC (allowWrite) with an audit entry.
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { startBridge, encodeReg, hashPassword } from '../bridge/server.mjs';
import WebSocket from '../bridge/node_modules/ws/index.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const errs = [];
const fail = (m) => { errs.push(m); console.log('FAIL', m); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mpdb-'));

// fake Modbus PLC: holding registers 100.. floats, records writes
const regs = Buffer.alloc(2000);
encodeReg(43.5, 'float32').copy(regs, 200); encodeReg(4525, 'float32').copy(regs, 204);
let written = null;
const plc = net.createServer((s) => s.on('error', () => {}).on('data', (d) => {
  const tid = d.readUInt16BE(0), unit = d[6], fc = d[7], addr = d.readUInt16BE(8);
  let pdu;
  if (fc === 3 || fc === 4) { const n = d.readUInt16BE(10); pdu = Buffer.concat([Buffer.from([fc, n * 2]), regs.subarray(addr * 2, addr * 2 + n * 2)]); }
  else if (fc === 16) { const n = d.readUInt16BE(10); d.subarray(13, 13 + n * 2).copy(regs, addr * 2); written = { addr, v: regs.readFloatBE(addr * 2) }; pdu = d.subarray(7, 12); }
  const h = Buffer.alloc(7); h.writeUInt16BE(tid, 0); h.writeUInt16BE(0, 2); h.writeUInt16BE(pdu.length + 1, 4); h[6] = unit;
  s.write(Buffer.concat([h, pdu]));
}));
await new Promise((r) => plc.listen(0, r));
const plcPort = plc.address().port;
const csv = path.join(tmp, 'live.csv');
fs.writeFileSync(csv, 'GAS,MWOUT\n0.5,12.18\n');

const cfg = { users: [{ email: 'sup@test.local', name: 'Supervisor', role: 'supervisor', hash: hashPassword('Sup-pass-12345') }, { email: 'view@test.local', name: 'Viewer', role: 'viewer', hash: hashPassword('View-pass-12345') }], port: 0, host: '127.0.0.1', webRoot: path.resolve('dist/web'), allowWrite: true, baseDir: tmp, auditLog: 'audit.log', inputs: [
  { type: 'wits0-tcp-server', name: 'WITS', port: 0 },
  { type: 'modbus-tcp', name: 'PLC', host: '127.0.0.1', port: plcPort, pollMs: 300, registers: [{ tag: 'CHOKE', addr: 100 }, { tag: 'PWD', addr: 102 }], writes: { sbp: { addr: 200 } } },
  { type: 'csv-tail', name: 'CSV', file: csv, pollMs: 300 },
] };
const witsPort = 15123 + Math.floor(Math.random() * 1000);
cfg.inputs[0].port = witsPort;
const b2 = await startBridge(cfg, { log: () => {} });
const base = `http://127.0.0.1:${b2.port}`;
let t = 0;
const sender = net.connect(witsPort, '127.0.0.1');
await new Promise((r) => sender.on('connect', r));
const sendFrame = () => {
  t++;
  const f = ['&&', `0108${6624 + t * 0.01}`, `0110${6624 + t * 0.01}`, '01300650.0', `0131${652 + (t > 25 ? 30 : 0)}`, '01230248.0', '01212285', `0126${620 + (t > 25 ? (t - 25) * 0.2 : 0)}`, '012412.165', '0120120', '011618', '011345', '!!', ''].join('\r\n');
  sender.write(f);
};
const tick = setInterval(sendFrame, 1000); sendFrame();
await new Promise((r) => setTimeout(r, 1500));
const noTok = await fetch(base + '/api/latest');
if (noTok.status !== 401) fail('api/latest without a session must be 401');
const bad = await fetch(base + '/api/login', { method: 'POST', body: JSON.stringify({ email: 'sup@test.local', password: 'wrong-password' }) });
if (bad.status !== 401) fail('wrong password accepted');
const login = async (email, password) => (await (await fetch(base + '/api/login', { method: 'POST', body: JSON.stringify({ email, password }) })).json()).token;
const tok = await login('sup@test.local', 'Sup-pass-12345');
const H = { headers: { Authorization: 'Bearer ' + tok } };
const wsNo = new WebSocket(`ws://127.0.0.1:${b2.port}/live`);
const closeCode = await new Promise((r) => wsNo.on('close', (c) => r(c)));
if (closeCode !== 4401) fail('WebSocket without token not refused: ' + closeCode);
const vt = await login('view@test.local', 'View-pass-12345');
const wsV = new WebSocket(`ws://127.0.0.1:${b2.port}/live?token=${vt}`);
await new Promise((r) => wsV.on('open', r));
const vres = await new Promise((r) => { wsV.on('message', (m) => { const j = JSON.parse(m.toString()); if (j.type === 'setpoint-result') r(j); }); wsV.send(JSON.stringify({ type: 'setpoint', channel: 'sbp', value: 999 })); });
console.log('viewer set point', JSON.stringify(vres));
if (vres.ok || written) fail('viewer role was allowed to write');
wsV.close();
const latest = await (await fetch(base + '/api/latest', H)).json();
console.log('api/latest', JSON.stringify(latest.values));
if (latest.values['0108'] === undefined) fail('WITS tags not received');
if (Math.abs(latest.values.CHOKE - 43.5) > 0.01) fail('Modbus float not decoded');
if (latest.values.GAS !== 0.5) fail('CSV tail not read');
fs.appendFileSync(csv, '0.9,12.20\n');
await new Promise((r) => setTimeout(r, 800));
const l2 = await (await fetch(base + '/api/latest', H)).json();
if (l2.values.GAS !== 0.9) fail('CSV tail did not follow appended line');
const health = await (await fetch(base + '/api/health')).json();
console.log('health', JSON.stringify(health.inputs.map((i) => [i.name, i.state, i.messages])));

// HMI served by the bridge
const brw = await chromium.launch();
const pg = await brw.newPage({ viewport: { width: 1600, height: 1000 } });
pg.on('pageerror', (e) => fail('pageerror ' + e.message));
pg.on('dialog', (d) => d.accept());
await pg.goto(base + '/');
await pg.waitForSelector('#login:not([hidden])');
await pg.fill('#login-email', 'sup@test.local'); await pg.fill('#login-pass', 'nope-nope-nope');
await pg.click('#login-btn'); await pg.waitForTimeout(800);
const errTxt = await pg.textContent('#login-err');
if (!/not correct/.test(errTxt)) fail('bridge login error not shown: ' + errTxt);
await pg.fill('#login-pass', 'Sup-pass-12345'); await pg.click('#login-btn');
await pg.waitForTimeout(2500);
const cfgUrl = await pg.evaluate(() => app.hub.cfg.url);
console.log('hmi default ws url', cfgUrl);
if (!cfgUrl.endsWith(`:${b2.port}/live`)) fail('HMI did not default to its own bridge');
await pg.evaluate(() => { app.hub.cfg.allowWrite = true; app.setMode('live', true); });
await pg.waitForTimeout(9000);
let r = await pg.evaluate(() => ({ st: app.hub.status, bhp: app.sim.out.bhp, sbp: app.sim.out.sbp, rec: app.sim.out.sbpRec, choke: app.sim.out.choke, pwd: app.sim.out.pwdMeas, dq: app.sim.out.deltaFlow, al: Object.keys(app.sim.alarms) }));
console.log('hmi live', JSON.stringify(r));
if (r.st !== 'live' || !(r.bhp > 4000) || Math.abs(r.choke - 43.5) > 0.1 || Math.abs(r.pwd - 4525) > 1) fail('HMI live values wrong');
await pg.screenshot({ path: 'test/shots/20_bridge_live.png' });
await pg.click('#con-live button:has-text("Send SBP set point")');
await pg.waitForTimeout(1200);
console.log('PLC write', JSON.stringify(written));
if (!written || written.addr !== 200 || Math.abs(written.v - Math.round(r.rec)) > 2) fail('set point not written to the PLC');
const audit = fs.readFileSync(path.join(tmp, 'audit.log'), 'utf8');
console.log('audit', audit.trim());
if (!audit.includes('"written"')) fail('audit log missing');
await pg.waitForTimeout(22000);
r = await pg.evaluate(() => ({ dq: app.sim.out.deltaFlow, pit: app.sim.out.pitGain, al: Object.keys(app.sim.alarms) }));
console.log('after flow-out step', JSON.stringify(r));
if (!r.al.includes('influx')) fail('influx alarm not raised from WITS data');
clearInterval(tick); sender.destroy();
await brw.close(); await b2.stop(); plc.close();
console.log('ERRORS', errs.length ? errs.join('\n') : 'none');
process.exit(errs.length ? 1 : 0);
