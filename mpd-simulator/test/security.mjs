// Bridge security: origin checks (HTTP and WebSocket), security headers,
// set-point limits and rate, two-person approval, tamper-evident audit log,
// HTTPS/WSS.
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { startBridge, encodeReg, hashPassword, verifyAudit } from '../bridge/server.mjs';
import WebSocket from '../bridge/node_modules/ws/index.js';
const errs = [];
const fail = (m) => { errs.push(m); console.log('FAIL', m); };
const ok = (c, m) => (c ? console.log('ok  ', m) : fail(m));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mpds-'));

// fake PLC (Modbus TCP) that records writes
const regs = Buffer.alloc(2000);
let written = [];
const plc = net.createServer((s) => s.on('error', () => {}).on('data', (d) => {
  const tid = d.readUInt16BE(0), unit = d[6], fc = d[7], addr = d.readUInt16BE(8);
  let pdu;
  if (fc === 3 || fc === 4) { const n = d.readUInt16BE(10); pdu = Buffer.concat([Buffer.from([fc, n * 2]), regs.subarray(addr * 2, addr * 2 + n * 2)]); }
  else { const n = d.readUInt16BE(10); d.subarray(13, 13 + n * 2).copy(regs, addr * 2); written.push(regs.readFloatBE(addr * 2)); pdu = d.subarray(7, 12); }
  const h = Buffer.alloc(7); h.writeUInt16BE(tid, 0); h.writeUInt16BE(0, 2); h.writeUInt16BE(pdu.length + 1, 4); h[6] = unit;
  s.write(Buffer.concat([h, pdu]));
}));
await new Promise((r) => plc.listen(0, r));
encodeReg(40, 'float32').copy(regs, 200);

const users = [
  { email: 'sup1@test.local', name: 'Sup One', role: 'supervisor', hash: hashPassword('Sup1-pass-12345') },
  { email: 'sup2@test.local', name: 'Sup Two', role: 'supervisor', hash: hashPassword('Sup2-pass-12345') },
];
const cfg = { users, port: 0, host: '127.0.0.1', webRoot: path.resolve('dist/web'), allowWrite: true, twoPerson: true, minWriteIntervalMs: 500, baseDir: tmp, auditLog: 'audit.log',
  inputs: [{ type: 'modbus-tcp', name: 'PLC', host: '127.0.0.1', port: plc.address().port, pollMs: 300, registers: [{ tag: 'CHOKE', addr: 100 }], writes: { sbp: { addr: 200 } } }] };
const br = await startBridge(cfg, { log: () => {} });
const base = `http://127.0.0.1:${br.port}`;
const login = async (email, password) => (await (await fetch(base + '/api/login', { method: 'POST', body: JSON.stringify({ email, password }) })).json()).token;

// headers and origins
let r = await fetch(base + '/');
ok(r.headers.get('content-security-policy')?.includes("frame-ancestors 'none'"), 'CSP header');
ok(r.headers.get('x-frame-options') === 'DENY' && r.headers.get('x-content-type-options') === 'nosniff', 'frame and sniff headers');
r = await fetch(base + '/api/health', { headers: { Origin: 'https://evil.example' } });
ok(r.status === 403, 'foreign web origin refused over HTTP (' + r.status + ')');
r = await fetch(base + '/api/health', { headers: { Origin: 'http://localhost:5173' } });
ok(r.status === 200 && r.headers.get('access-control-allow-origin') === 'http://localhost:5173', 'local origin allowed');
const t1 = await login('sup1@test.local', 'Sup1-pass-12345'), t2 = await login('sup2@test.local', 'Sup2-pass-12345');
const wsOpen = (tok, origin) => new Promise((res) => {
  const ws = new WebSocket(`ws://127.0.0.1:${br.port}/live?token=${tok}`, origin ? { origin } : {});
  ws.msgs = []; ws.on('message', (m) => ws.msgs.push(JSON.parse(m.toString())));
  ws.on('open', () => res(ws)); ws.on('error', () => res(null)); ws.on('unexpected-response', () => res(null));
});
ok((await wsOpen(t1, 'https://evil.example')) === null, 'foreign web origin refused over WebSocket');
const w1 = await wsOpen(t1), w2 = await wsOpen(t2);
ok(w1 && w2, 'two supervisors connected');
const wait = (ms) => new Promise((x) => setTimeout(x, ms));
const last = (ws, type) => [...ws.msgs].reverse().find((m) => m.type === type);

// limits and rate
w1.send(JSON.stringify({ type: 'setpoint', channel: 'sbp', value: 99999, unit: 'psi' })); await wait(300);
ok(last(w1, 'setpoint-result')?.ok === false && /range/.test(last(w1, 'setpoint-result').error), 'value outside limits refused');
w1.send(JSON.stringify({ type: 'setpoint', channel: 'choke', value: 50 })); await wait(300);
ok(/Unknown/.test(last(w1, 'setpoint-result')?.error || ''), 'unknown channel refused');
await wait(600);
// two-person rule
w1.send(JSON.stringify({ type: 'setpoint', channel: 'sbp', value: 260, unit: 'psi', well: 'T' })); await wait(400);
const pend = last(w1, 'setpoint-result');
ok(pend?.pending && pend.id, 'set point waits for approval');
ok(written.length === 0, 'nothing written before approval');
w1.send(JSON.stringify({ type: 'setpoint', channel: 'sbp', value: 265 })); await wait(200);
ok(/Wait a moment/.test(last(w1, 'setpoint-result')?.error || ''), 'rapid repeat refused');
const req = last(w2, 'approval-request');
ok(req?.id === pend.id && req.value === 260, 'second supervisor sees the request');
ok(!w1.msgs.some((m) => m.type === 'approval-request'), 'requester is not asked to approve own request');
w1.send(JSON.stringify({ type: 'approve', id: pend.id })); await wait(300);
ok(/second person/.test(last(w1, 'setpoint-result')?.error || '') && written.length === 0, 'self-approval refused');
w2.send(JSON.stringify({ type: 'approve', id: pend.id })); await wait(600);
ok(written.length === 1 && Math.abs(written[0] - 260) < 1e-3, 'written after second approval: ' + written);
ok(w1.msgs.some((m) => m.type === 'setpoint-result' && m.id === pend.id && m.ok), 'requester told it was written');
await wait(600);
w1.send(JSON.stringify({ type: 'setpoint', channel: 'sbp', value: 270 })); await wait(400);
const p2 = last(w1, 'setpoint-result');
w2.send(JSON.stringify({ type: 'reject', id: p2.id })); await wait(400);
ok(written.length === 1, 'rejected request not written');

// audit chain
const af = path.join(tmp, 'audit.log');
let v = verifyAudit(af); ok(v.ok && v.lines >= 6, `audit chain intact (${v.lines} lines)`);
const lines = fs.readFileSync(af, 'utf8').split('\n');
const i = lines.findIndex((l) => l.includes('"written"'));
fs.writeFileSync(path.join(tmp, 'altered.log'), lines.map((l, k) => (k === i ? l.replace('"value":260', '"value":160') : l)).join('\n'));
v = verifyAudit(path.join(tmp, 'altered.log')); ok(!v.ok && v.badLine === i + 1, 'edited line detected at ' + v.badLine);
fs.writeFileSync(path.join(tmp, 'cut.log'), lines.filter((_, k) => k !== 2).join('\n'));
v = verifyAudit(path.join(tmp, 'cut.log')); ok(!v.ok, 'removed line detected');
const cli = (() => { try { return execFileSync('node', ['bridge/server.mjs', '--verify-audit', path.join(tmp, 'altered.log')]).toString(); } catch (e) { return e.stdout.toString() + ' exit ' + e.status; } })();
ok(/ALTERED/.test(cli) && /exit 2/.test(cli), 'CLI --verify-audit reports the change');
w1.close(); w2.close(); await br.stop();

// HTTPS / WSS with a self-signed certificate
try {
  execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256', '-nodes', '-days', '2', '-subj', '/CN=localhost', '-keyout', path.join(tmp, 'k.pem'), '-out', path.join(tmp, 'c.pem')], { stdio: 'ignore' });
  const tb = await startBridge({ auth: false, port: 0, host: '127.0.0.1', webRoot: path.resolve('dist/web'), baseDir: tmp, tls: { cert: 'c.pem', key: 'k.pem' }, inputs: [{ type: 'demo' }] }, { log: () => {} });
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'; // test only: self-signed
  const h = await fetch(`https://127.0.0.1:${tb.port}/api/health`);
  ok(h.ok && h.headers.get('strict-transport-security'), 'HTTPS works with HSTS');
  const ws = await new Promise((res) => { const s = new WebSocket(`wss://127.0.0.1:${tb.port}/live`, { rejectUnauthorized: false }); s.on('message', () => res(s)); s.on('error', () => res(null)); });
  ok(!!ws, 'WSS live stream works'); ws?.close();
  await tb.stop();
} catch (e) { fail('TLS test: ' + e.message); }

plc.close();
console.log('ERRORS', errs.length ? errs.join('\n') : 'none');
process.exit(errs.length ? 1 : 0);
