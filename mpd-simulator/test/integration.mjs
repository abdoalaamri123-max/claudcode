// Rig integration inputs: WITSML 1.4.1.1 store (SOAP GetFromStore, latest
// values of a log) and OPC UA (subscription + set-point write). Both run
// against local test servers. OPC UA needs the optional node-opcua package;
// without it that part is skipped and says so.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WebSocket } from '../bridge/node_modules/ws/wrapper.mjs';
import { startBridge, witsmlParseResponse, witsmlEnvelope, witsmlLogQuery } from '../bridge/server.mjs';
const errs = []; const ok = (c, m) => { if (c) console.log('ok  ', m); else { errs.push(m); console.log('FAIL', m); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mpdi-'));

// ---- WITSML ----
const q = witsmlLogQuery({ uidWell: 'W-1', uidWellbore: 'WB-1', uidLog: 'L<1>' });
ok(q.includes('uid="L&lt;1&gt;"') && q.includes('version="1.4.1.1"'), 'query escapes uids and names WITSML 1.4.1.1');
ok(witsmlEnvelope('log', q, 'x').includes('&lt;logs'), 'query is escaped inside the SOAP envelope');
let row = 0, calls = 0, authOk = true, actionOk = true, optOk = true;
const ws = http.createServer((req, res) => {
  let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
    calls++;
    if (req.headers.authorization !== 'Basic ' + Buffer.from('mpd:pw-123').toString('base64')) authOk = false;
    if (!/WMLS_GetFromStore/.test(req.headers.soapaction || '')) actionOk = false;
    if (!/requestLatestValues=1/.test(b)) optOk = false;
    row++;
    const xml = `<logs xmlns="http://www.witsml.org/schemas/1series" version="1.4.1.1"><log uidWell="W-1" uidWellbore="WB-1" uid="L1"><logData><mnemonicList>TIME,SBP,FLOWOUT,BITDEPTH</mnemonicList><unitList>s,psi,gpm,ft</unitList><data>2026-12-10T10:00:0${row % 10}Z,${250 + row},${690 + row},6625</data></logData></log></logs>`;
    const esc = xml.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    res.setHeader('Content-Type', 'text/xml');
    res.end(`<?xml version="1.0"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><WMLS_GetFromStoreResponse xmlns="http://www.witsml.org/message/120"><Result>1</Result><XMLout>${esc}</XMLout><SuppMsgOut></SuppMsgOut></WMLS_GetFromStoreResponse></soap:Body></soap:Envelope>`);
  });
});
await new Promise((r) => ws.listen(0, '127.0.0.1', r));
const p = witsmlParseResponse('<Result>-401</Result><SuppMsgOut>Bad query</SuppMsgOut>');
ok(p.result === -401 && p.msg === 'Bad query', 'server error code and message are read');

let br = await startBridge({ auth: false, port: 0, host: '127.0.0.1', baseDir: tmp, inputs: [{ type: 'witsml141', name: 'WITSML', url: `http://127.0.0.1:${ws.address().port}/store`, user: 'mpd', password: 'pw-123', uidWell: 'W-1', uidWellbore: 'WB-1', uidLog: 'L1', pollMs: 500 }] }, { log: () => {} });
await wait(1800);
ok(calls >= 3 && authOk && actionOk && optOk, `bridge polls with Basic auth, SOAPAction and requestLatestValues (${calls} calls)`);
ok(br.latest.SBP > 250 && br.latest.FLOWOUT > 690 && br.latest.BITDEPTH === 6625 && !('TIME' in br.latest), `latest values parsed (SBP ${br.latest.SBP}, flow ${br.latest.FLOWOUT})`);
ok(br.health().inputs[0].state === 'polling', 'input state is polling');
await br.stop(); ws.close();

// ---- OPC UA ----
let ua = null; try { ua = await import('node-opcua'); } catch (e) { /* optional */ }
if (!ua) {
  try { ua = await import(path.resolve('bridge/node_modules/node-opcua/dist/index.js')); } catch (e) { /* optional */ }
}
if (!ua) console.log('skip OPC UA: node-opcua not installed (npm install node-opcua in bridge/)');
else {
  const server = new ua.OPCUAServer({ port: 48400 + Math.floor(Math.random() * 500), resourcePath: '/mpd', buildInfo: { productName: 'test PLC' }, securityModes: [ua.MessageSecurityMode.None], securityPolicies: [ua.SecurityPolicy.None], allowAnonymous: true });
  await server.initialize();
  const ns = server.engine.addressSpace.getOwnNamespace();
  const dev = ns.addObject({ organizedBy: server.engine.addressSpace.rootFolder.objects, browseName: 'MPD' });
  let sbp = 250, sp = 0;
  ns.addVariable({ componentOf: dev, nodeId: 's=MPD.SBP', browseName: 'SBP', dataType: 'Double', value: { get: () => new ua.Variant({ dataType: ua.DataType.Double, value: sbp }) } });
  ns.addVariable({ componentOf: dev, nodeId: 's=MPD.SBP_SP', browseName: 'SBP_SP', dataType: 'Double', value: { get: () => new ua.Variant({ dataType: ua.DataType.Double, value: sp }), set: (v) => { sp = v.value; return ua.StatusCodes.Good; } } });
  await server.start();
  const ep = server.getEndpointUrl().replace(/\/\/[^:/]+:/, '//127.0.0.1:');
  const t = setInterval(() => { sbp += 1.5; }, 200);
  const logs = [];
  br = await startBridge({ auth: false, port: 0, host: '127.0.0.1', baseDir: tmp, allowWrite: true, auditLog: 'a.log', inputs: [{ type: 'opcua', name: 'PLC-UA', endpoint: ep, securityMode: 'None', securityPolicy: 'None', samplingMs: 200, nodes: [{ tag: 'SBP_UA', nodeId: 'ns=1;s=MPD.SBP' }], writes: { sbp: { nodeId: 'ns=1;s=MPD.SBP_SP' } } }] }, { log: (...a) => logs.push(a.join(' ')) });
  for (let i = 0; i < 40 && !(br.latest.SBP_UA > 251); i++) await wait(250);
  ok(br.latest.SBP_UA > 251, `OPC UA subscription delivers changing SBP (${br.latest.SBP_UA})`);
  ok(logs.some((l) => /without security/.test(l)), 'unsecured OPC UA connection is warned about');
  const c = new WebSocket(`ws://127.0.0.1:${br.port}/live`, { headers: { Origin: `http://127.0.0.1:${br.port}` } });
  await new Promise((r) => c.on('open', r));
  const got = new Promise((r) => c.on('message', (d) => { const m = JSON.parse(d); if (m.type === 'setpoint-result') r(m); }));
  c.send(JSON.stringify({ type: 'setpoint', channel: 'sbp', value: 275, unit: 'psi', well: 'T' }));
  const res = await Promise.race([got, wait(5000).then(() => null)]);
  ok(res?.ok && Math.abs(sp - 275) < 1e-9, `set point written to the OPC UA node (${sp})`);
  c.close(); clearInterval(t); await br.stop(); await server.shutdown(0);
}
console.log('ERRORS', errs.length ? errs.join('\n') : 'none');
process.exit(errs.length ? 1 : 0);
