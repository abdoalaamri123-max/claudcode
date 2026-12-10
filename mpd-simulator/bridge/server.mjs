#!/usr/bin/env node
// HUMAID ALAAMRI MPD bridge.
// Reads rig data from WITS level 0 (TCP client / TCP server / UDP / serial),
// Modbus TCP registers, a growing CSV file or a demo generator, keeps the
// latest value of every tag and serves it to the HMI:
//   ws://host:port/live        JSON {t, values:{tag:value}} pushed on change
//   GET /api/latest            same JSON, for HTTP polling
//   GET /api/health            inputs and their state
//   GET /*                     the web application (webRoot)
// Set points from the HMI ({type:"setpoint", channel:"sbp", value}) are only
// forwarded when "allowWrite": true, inside the configured limits, by an
// admin or supervisor; with "twoPerson": true a second, different supervisor
// must approve each one. Every request is written to a tamper-evident audit
// log (each line carries the SHA-256 of the previous one: --verify-audit).
//
// Security (IEC 62443 / NIST SP 800-82 practice for a zone-boundary service):
// browser requests and WebSocket upgrades are accepted only from the app's own
// origins (same host, file://, localhost, the Android app) or the origins
// listed in "allowOrigins"; security headers on every response; optional
// HTTPS/WSS ("tls": {"cert": "file.pem", "key": "file.pem"}).

import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import dgram from 'node:dgram';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };

// ---------- accounts ----------
// users.json: [{email, name, role: admin|supervisor|operator|viewer, hash}]
// hash = pbkdf2$iterations$salt$hash (PBKDF2-SHA256, same format as the HMI).
export const DEFAULT_USERS = [{ email: 'admin@humaid-mpd.local', name: 'Humaid Alaamri', role: 'admin', hash: 'pbkdf2$210000$lkD075XgVQ5UaHKrzhiJNw==$e4K3Xy/LMpzeoe/mN8guJ+H1TaxpOlF5z3/N9avOkR0=' }];
export function hashPassword(pw, salt = crypto.randomBytes(16), iter = 210000) {
  return `pbkdf2$${iter}$${salt.toString('base64')}$${crypto.pbkdf2Sync(pw, salt, iter, 32, 'sha256').toString('base64')}`;
}
export function verifyPassword(pw, stored) {
  const [k, it, s, h] = String(stored).split('$');
  if (k !== 'pbkdf2') return false;
  const got = crypto.pbkdf2Sync(String(pw), Buffer.from(s, 'base64'), +it, 32, 'sha256');
  const want = Buffer.from(h, 'base64');
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}
const WRITE_ROLES = new Set(['admin', 'supervisor']);
// default limits for set points sent to the MPD system (psi)
const LIMITS = { sbp: [0, 1500] };

// ---------- tamper-evident audit log ----------
// Each line: {at, ...entry, prev, hash}; hash = SHA-256(prev + JSON of the
// entry without hash). Editing, removing or reordering lines breaks the chain.
export function auditHash(prev, o) { return crypto.createHash('sha256').update(prev + JSON.stringify(o)).digest('hex'); }
export function verifyAudit(file) {
  if (!fs.existsSync(file)) return { ok: true, lines: 0 };
  const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
  let prev = '0'.repeat(64);
  for (let i = 0; i < lines.length; i++) {
    let o; try { o = JSON.parse(lines[i]); } catch (e) { return { ok: false, lines: lines.length, badLine: i + 1, reason: 'not JSON' }; }
    if (!o.hash) { prev = '0'.repeat(64); continue; } // lines written before chaining
    const { hash, ...rest } = o;
    if (rest.prev !== prev || auditHash(prev, rest) !== hash) return { ok: false, lines: lines.length, badLine: i + 1, reason: 'chain broken' };
    prev = hash;
  }
  return { ok: true, lines: lines.length };
}
const lastAuditHash = (file) => {
  try { const l = fs.readFileSync(file, 'utf8').trim().split('\n').pop(); return JSON.parse(l).hash || '0'.repeat(64); } catch (e) { return '0'.repeat(64); }
};

// origins a browser may call the bridge from
export function originAllowed(origin, host, extra = []) {
  if (!origin || origin === 'null') return true; // non-browser clients, file://
  if (extra.includes('*') || extra.includes(origin)) return true;
  let u; try { u = new URL(origin); } catch (e) { return false; }
  if (u.host === host) return true; // the app served by this bridge
  if (['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)) return true; // desktop app, Android app, local copy
  return u.protocol === 'capacitor:';
}
const SEC_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-site',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  // the single-file app uses inline scripts and styles; everything else is locked down
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' ws: wss: http: https:; worker-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
};

// ---------- WITS0 stream parser ----------
export function witsParser(onTags) {
  let buf = '';
  return (chunk) => {
    buf += chunk.toString('latin1');
    let end;
    while ((end = buf.indexOf('!!')) >= 0) {
      const start = buf.lastIndexOf('&&', end);
      const frame = start >= 0 ? buf.slice(start + 2, end) : buf.slice(0, end);
      buf = buf.slice(end + 2);
      const tags = {};
      for (const line of frame.split(/\r?\n/)) {
        const l = line.trim();
        if (/^\d{4}/.test(l)) { const v = parseFloat(l.slice(4)); if (Number.isFinite(v)) tags[l.slice(0, 4)] = v; }
      }
      if (Object.keys(tags).length) onTags(tags);
    }
    if (buf.length > 65536) buf = buf.slice(-4096);
  };
}

// ---------- minimal Modbus TCP client ----------
class ModbusTcp {
  constructor({ host, port = 502, unitId = 1, timeout = 2000 }) { Object.assign(this, { host, port, unitId, timeout }); this.tid = 0; this.pending = new Map(); this.buf = Buffer.alloc(0); }
  connect() {
    return new Promise((res, rej) => {
      this.sock = net.connect(this.port, this.host, () => res());
      this.sock.on('error', (e) => { rej(e); for (const p of this.pending.values()) p.rej(e); this.pending.clear(); });
      this.sock.on('close', () => { this.closed = true; });
      this.sock.on('data', (d) => {
        this.buf = Buffer.concat([this.buf, d]);
        while (this.buf.length >= 7) {
          const len = this.buf.readUInt16BE(4);
          if (this.buf.length < 6 + len) break;
          const frame = this.buf.subarray(0, 6 + len); this.buf = this.buf.subarray(6 + len);
          const tid = frame.readUInt16BE(0), p = this.pending.get(tid);
          if (!p) continue;
          this.pending.delete(tid); clearTimeout(p.timer);
          const fc = frame[7];
          if (fc & 0x80) p.rej(new Error(`Modbus exception ${frame[8]}`)); else p.res(frame.subarray(8));
        }
      });
    });
  }
  request(pdu) {
    const tid = (this.tid = (this.tid + 1) & 0xffff);
    const h = Buffer.alloc(7); h.writeUInt16BE(tid, 0); h.writeUInt16BE(0, 2); h.writeUInt16BE(pdu.length + 1, 4); h[6] = this.unitId;
    return new Promise((res, rej) => {
      const timer = setTimeout(() => { this.pending.delete(tid); rej(new Error('Modbus timeout')); }, this.timeout);
      this.pending.set(tid, { res, rej, timer });
      this.sock.write(Buffer.concat([h, pdu]));
    });
  }
  async read(fn, addr, count) {
    const p = Buffer.alloc(5); p[0] = fn; p.writeUInt16BE(addr, 1); p.writeUInt16BE(count, 3);
    const r = await this.request(p);
    return r.subarray(1, 1 + r[0]);
  }
  async writeRegs(addr, data) {
    const n = data.length / 2;
    const p = Buffer.alloc(6 + data.length); p[0] = 16; p.writeUInt16BE(addr, 1); p.writeUInt16BE(n, 3); p[5] = data.length; data.copy(p, 6);
    await this.request(p);
  }
  close() { try { this.sock.destroy(); } catch (e) { /* ignore */ } }
}

export function decodeReg(buf, type, order = 'ABCD') {
  const swap = (b) => (order === 'CDAB' ? Buffer.from([b[2], b[3], b[0], b[1]]) : b);
  switch (type) {
    case 'int16': return buf.readInt16BE(0);
    case 'uint16': return buf.readUInt16BE(0);
    case 'int32': return swap(buf).readInt32BE(0);
    case 'uint32': return swap(buf).readUInt32BE(0);
    default: return swap(buf).readFloatBE(0);
  }
}
export function encodeReg(v, type, order = 'ABCD') {
  const b = Buffer.alloc(type === 'int16' || type === 'uint16' ? 2 : 4);
  if (type === 'int16') b.writeInt16BE(Math.round(v)); else if (type === 'uint16') b.writeUInt16BE(Math.round(v));
  else if (type === 'int32') b.writeInt32BE(Math.round(v)); else if (type === 'uint32') b.writeUInt32BE(Math.round(v)); else b.writeFloatBE(v);
  return order === 'CDAB' && b.length === 4 ? Buffer.from([b[2], b[3], b[0], b[1]]) : b;
}

// ---------- bridge ----------

// ---------- WITSML 1.4.1.1 (SOAP store interface, WMLS_GetFromStore) ----------
const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const xmlUnesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
export function witsmlLogQuery(d) {
  return `<logs xmlns="http://www.witsml.org/schemas/1series" version="1.4.1.1"><log uidWell="${xmlEsc(d.uidWell)}" uidWellbore="${xmlEsc(d.uidWellbore)}" uid="${xmlEsc(d.uidLog)}"><logData><mnemonicList/><unitList/><data/></logData></log></logs>`;
}
export function witsmlEnvelope(type, query, options) {
  return `<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><WMLS_GetFromStore xmlns="http://www.witsml.org/message/120"><WMLtypeIn>${type}</WMLtypeIn><QueryIn>${xmlEsc(query)}</QueryIn><OptionsIn>${xmlEsc(options)}</OptionsIn><CapabilitiesIn></CapabilitiesIn></WMLS_GetFromStore></soap:Body></soap:Envelope>`;
}
// SOAP response -> { result, tags } using the last data row of the log
export function witsmlParseResponse(text) {
  const rc = /<Result>\s*(-?\d+)\s*<\/Result>/.exec(text);
  const result = rc ? +rc[1] : NaN;
  const out = /<XMLout>([\s\S]*?)<\/XMLout>/.exec(text);
  if (!out) return { result, tags: {}, msg: (/<SuppMsgOut>([\s\S]*?)<\/SuppMsgOut>/.exec(text) || [])[1] || '' };
  const xml = out[1].includes('&lt;') ? xmlUnesc(out[1]) : out[1];
  const mn = (/<mnemonicList>([\s\S]*?)<\/mnemonicList>/.exec(xml) || [])[1];
  const rows = [...xml.matchAll(/<data>([\s\S]*?)<\/data>/g)].map((m) => m[1]);
  const tags = {};
  if (mn && rows.length) {
    const names = mn.split(',').map((x) => x.trim()), cells = rows[rows.length - 1].split(',');
    names.forEach((n, i) => { const v = parseFloat(cells[i]); if (i > 0 && Number.isFinite(v)) tags[n] = v; });
    tags.__index = cells[0]?.trim();
  }
  return { result, tags };
}

export async function startBridge(cfg, { log = console.log } = {}) {
  const latest = {}, stamp = {};
  // accounts and sessions
  const authOn = cfg.auth !== false;
  const usersFile = path.resolve(cfg.baseDir || HERE, cfg.usersFile || 'users.json');
  const loadUsers = () => {
    if (Array.isArray(cfg.users)) return cfg.users;
    if (!fs.existsSync(usersFile)) fs.writeFileSync(usersFile, JSON.stringify(DEFAULT_USERS, null, 2));
    return JSON.parse(fs.readFileSync(usersFile, 'utf8'));
  };
  const saveUsers = (u) => { if (Array.isArray(cfg.users)) cfg.users = u; else fs.writeFileSync(usersFile, JSON.stringify(u, null, 2)); };
  const sessions = new Map();
  const fails = new Map();
  const TTL = (cfg.sessionHours || 12) * 3600e3;
  const sessionOf = (req, url) => {
    if (!authOn) return { email: 'local', role: 'admin', name: 'No sign-in' };
    const hdr = req.headers.authorization || '';
    const tok = hdr.startsWith('Bearer ') ? hdr.slice(7) : url?.searchParams.get('token');
    const s = tok && sessions.get(tok);
    if (!s || s.exp < Date.now()) { if (s) sessions.delete(tok); return null; }
    return s;
  };
  const body = (req) => new Promise((res) => { let d = ''; req.on('data', (c) => { d += c; if (d.length > 1e5) req.destroy(); }); req.on('end', () => { try { res(JSON.parse(d || '{}')); } catch (e) { res({}); } }); });
  const inputs = [];
  const clients = new Set();
  let dirty = false;
  const base = cfg.baseDir || HERE;
  const auditFile = path.resolve(base, cfg.auditLog || 'setpoint_audit.log');
  let auditPrev = lastAuditHash(auditFile);
  const audit = (o) => {
    try {
      const rec = { at: new Date().toISOString(), ...o, prev: auditPrev };
      rec.hash = auditHash(auditPrev, rec);
      fs.appendFileSync(auditFile, JSON.stringify(rec) + '\n');
      auditPrev = rec.hash;
    } catch (e) { log('audit log error', e.message); }
  };
  const allowOrigins = cfg.allowOrigins || [];
  const limits = { ...LIMITS, ...(cfg.limits || {}) };
  const pending = new Map(); // two-person approvals: id -> {entry, by, exp}

  const push = (src) => (tags) => {
    const now = Date.now();
    for (const [k, v] of Object.entries(tags)) { latest[k] = v; stamp[k] = now; }
    src.count++; src.last = now; src.state = 'ok';
    dirty = true;
  };
  const flush = setInterval(() => {
    if (!dirty) return; dirty = false;
    const msg = JSON.stringify({ t: Date.now(), values: latest });
    for (const ws of clients) if (ws.readyState === 1) ws.send(msg);
  }, 200);

  for (const def of cfg.inputs || []) {
    if (def.enabled === false) continue;
    const src = { def, name: def.name || def.type, type: def.type, state: 'starting', count: 0, last: 0, err: '' };
    inputs.push(src);
    const onTags = push(src);
    const fail = (e) => { src.state = 'error'; src.err = e.message || String(e); log(`[${src.name}] ${src.err}`); };
    try {
      if (def.type === 'wits0-tcp-client') {
        const go = () => {
          const parse = witsParser(onTags);
          const s = net.connect(def.port, def.host, () => { src.state = 'connected'; log(`[${src.name}] connected to ${def.host}:${def.port}`); });
          s.on('data', parse); s.on('error', fail);
          s.on('close', () => { src.state = 'reconnecting'; src.timer = setTimeout(go, 3000); });
          src.sock = s;
        };
        go();
      } else if (def.type === 'wits0-tcp-server') {
        src.server = net.createServer((s) => { log(`[${src.name}] sender connected ${s.remoteAddress}`); s.on('data', witsParser(onTags)); s.on('error', () => {}); });
        src.server.on('error', fail);
        src.server.listen(def.port, def.host || '0.0.0.0', () => { src.state = 'listening'; log(`[${src.name}] listening for WITS on tcp ${def.port}`); });
      } else if (def.type === 'wits0-udp') {
        const parse = witsParser(onTags);
        src.udp = dgram.createSocket('udp4');
        src.udp.on('message', (m) => parse(m.toString('latin1').includes('!!') ? m : Buffer.concat([m, Buffer.from('\n!!')])));
        src.udp.on('error', fail);
        src.udp.bind(def.port, () => { src.state = 'listening'; log(`[${src.name}] listening for WITS on udp ${def.port}`); });
      } else if (def.type === 'wits0-serial') {
        let SerialPort;
        try { ({ SerialPort } = await import('serialport')); } catch (e) { throw new Error('serial input needs the optional "serialport" package (npm install serialport)'); }
        src.port = new SerialPort({ path: def.path, baudRate: def.baudRate || 9600 });
        src.port.on('data', witsParser(onTags)); src.port.on('error', fail);
        src.port.on('open', () => { src.state = 'open'; log(`[${src.name}] serial ${def.path} open`); });
      } else if (def.type === 'modbus-tcp') {
        const order = def.wordOrder || 'ABCD';
        const poll = async () => {
          try {
            if (!src.mb || src.mb.closed) { src.mb = new ModbusTcp(def); await src.mb.connect(); src.state = 'connected'; log(`[${src.name}] Modbus connected ${def.host}:${def.port || 502}`); }
            const tags = {};
            for (const r of def.registers || []) {
              const n = ['int16', 'uint16'].includes(r.type) ? 1 : 2;
              const b = await src.mb.read(r.fn || 3, r.addr, n);
              tags[r.tag] = decodeReg(b, r.type || 'float32', order) * (r.scale ?? 1) + (r.offset ?? 0);
            }
            onTags(tags);
          } catch (e) { fail(e); if (src.mb) { src.mb.close(); src.mb = null; } }
        };
        src.timer = setInterval(poll, Math.max(100, def.pollMs || 1000)); poll();
        src.write = async (channel, value) => {
          const w = def.writes?.[channel]; if (!w) throw new Error(`no Modbus write register configured for ${channel}`);
          if (!src.mb) throw new Error('Modbus not connected');
          await src.mb.writeRegs(w.addr, encodeReg(value * (w.scale ?? 1), w.type || 'float32', order));
        };
      } else if (def.type === 'witsml141') {
        // polls the latest values of one log (requestLatestValues, WITSML 1.4.1.1)
        const auth = def.user ? 'Basic ' + Buffer.from(`${def.user}:${def.password || ''}`).toString('base64') : null;
        const body = witsmlEnvelope('log', witsmlLogQuery(def), 'returnElements=data-only;requestLatestValues=1');
        let lastIdx = null;
        const poll = async () => {
          try {
            const r = await fetch(def.url, { method: 'POST', headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: 'http://www.witsml.org/action/120/Store.WMLS_GetFromStore', ...(auth ? { Authorization: auth } : {}) }, body, signal: AbortSignal.timeout(Math.max(2000, (def.pollMs || 2000) * 2)) });
            const text = await r.text();
            if (!r.ok) throw new Error(`WITSML server HTTP ${r.status}`);
            const { result, tags, msg } = witsmlParseResponse(text);
            if (!(result > 0)) throw new Error(`WITSML GetFromStore result ${result}${msg ? ': ' + msg : ''}`);
            const idx = tags.__index; delete tags.__index;
            if (idx !== lastIdx && Object.keys(tags).length) { lastIdx = idx; onTags(tags); }
            src.state = 'polling';
          } catch (e) { fail(e); }
        };
        src.timer = setInterval(poll, Math.max(500, def.pollMs || 2000)); poll();
      } else if (def.type === 'opcua') {
        // OPC UA client: subscribes to the configured nodes (data change
        // notifications) and can write set points to configured nodes.
        let ua;
        try { ua = await import('node-opcua'); } catch (e) { throw new Error('OPC UA input needs the optional "node-opcua" package (npm install node-opcua)'); }
        const mode = def.securityMode || 'SignAndEncrypt', policy = def.securityPolicy || 'Basic256Sha256';
        if (mode === 'None') log(`[${src.name}] WARNING: OPC UA without security (securityMode None): use only on an isolated network`);
        const client = ua.OPCUAClient.create({ applicationName: 'HUMAID MPD bridge', endpointMustExist: false, keepSessionAlive: true, securityMode: ua.MessageSecurityMode[mode], securityPolicy: ua.SecurityPolicy[policy], connectionStrategy: { initialDelay: 1000, maxDelay: 10000, maxRetry: 1e9 } });
        src.ua = client;
        client.on('connection_lost', () => { src.state = 'reconnecting'; });
        client.on('connection_reestablished', () => { src.state = 'connected'; });
        (async () => {
          try {
            await client.connect(def.endpoint);
            const session = await client.createSession(def.user ? { type: ua.UserTokenType.UserName, userName: def.user, password: def.password || '' } : undefined);
            src.session = session; src.state = 'connected'; log(`[${src.name}] OPC UA session on ${def.endpoint} (${mode}/${policy})`);
            const sub = ua.ClientSubscription.create(session, { requestedPublishingInterval: def.samplingMs || 500, requestedLifetimeCount: 100, requestedMaxKeepAliveCount: 10, maxNotificationsPerPublish: 200, publishingEnabled: true, priority: 10 });
            src.sub = sub;
            for (const n of def.nodes || []) {
              const it = ua.ClientMonitoredItem.create(sub, { nodeId: n.nodeId, attributeId: ua.AttributeIds.Value }, { samplingInterval: n.samplingMs || def.samplingMs || 500, discardOldest: true, queueSize: 1 }, ua.TimestampsToReturn.Both);
              it.on('changed', (dv) => {
                if (!dv.statusCode.isGood()) return; // bad / uncertain quality is not passed on
                const v = Number(dv.value?.value);
                if (Number.isFinite(v)) onTags({ [n.tag]: v * (n.scale ?? 1) + (n.offset ?? 0) });
              });
              it.on('err', (m) => log(`[${src.name}] node ${n.nodeId}: ${m}`));
            }
          } catch (e) { fail(e); }
        })();
        src.write = async (channel, value) => {
          const w = def.writes?.[channel]; if (!w) throw new Error(`no OPC UA write node configured for ${channel}`);
          if (!src.session) throw new Error('OPC UA not connected');
          const sc = await src.session.write({ nodeId: w.nodeId, attributeId: ua.AttributeIds.Value, value: { value: { dataType: ua.DataType[w.dataType || 'Double'], value: value * (w.scale ?? 1) } } });
          if (!sc.isGood()) throw new Error(`OPC UA write refused: ${sc.toString()}`);
        };
      } else if (def.type === 'csv-tail') {
        let pos = 0, headers = null, rest = '';
        const read = () => {
          fs.stat(def.file, (err, st) => {
            if (err) return fail(err);
            if (st.size < pos) { pos = 0; headers = null; }
            if (st.size === pos) return;
            const s = fs.createReadStream(def.file, { start: pos, end: st.size - 1, encoding: 'utf8' });
            let chunk = '';
            s.on('data', (d) => (chunk += d));
            s.on('end', () => {
              pos = st.size;
              const lines = (rest + chunk).split(/\r?\n/); rest = lines.pop();
              for (const l of lines) {
                if (!l.trim()) continue;
                const cells = l.split(def.delimiter || (l.includes('\t') ? '\t' : l.includes(';') ? ';' : ','));
                if (!headers) { headers = cells.map((c) => c.trim()); continue; }
                const tags = {}; headers.forEach((hd, i) => { const v = parseFloat(cells[i]); if (Number.isFinite(v)) tags[hd] = v; });
                onTags(tags);
              }
              src.state = 'following';
            });
          });
        };
        src.timer = setInterval(read, def.pollMs || 1000); read();
      } else if (def.type === 'demo') {
        let t = 0, md = 6624, pit = 620;
        src.state = 'running';
        src.timer = setInterval(() => {
          t += 1; md += 45 / 3600; const n = (a) => (Math.random() - 0.5) * a;
          const q = 650 + n(4), qo = q + 2 + n(6); pit += (qo - q - 2) / 42 / 60;
          onTags({ '0108': md, '0110': md, '0130': q, '0131': qo, '0123': 248 + 4 * Math.sin(t / 30) + n(2), '0121': 2285 + n(10), CHOKE: 43 + n(0.4), BPQ: 0, PWD: 4525 + n(5), '0126': pit, '0124': 12.165, '0125': 12.18, '0120': 120, '0116': 18 + n(1), '0113': 45 + n(3), '0118': 10.3 + n(0.3), '0114': 188 + n(1), SPM: 155 });
        }, 1000);
      } else throw new Error(`unknown input type ${def.type}`);
    } catch (e) { fail(e); }
  }

  // ---------- HTTP + WebSocket ----------
  const webRoot = path.resolve(base, cfg.webRoot || '../dist/web');
  const health = () => ({ ok: true, bridge: 'humaid-mpd-bridge', auth: authOn, allowWrite: !!cfg.allowWrite, tags: Object.keys(latest).length, clients: clients.size, inputs: inputs.map((s) => ({ name: s.name, type: s.type, state: s.state, messages: s.count, lastAgeSec: s.last ? (Date.now() - s.last) / 1000 : null, error: s.err })) });
  const handler = (req, res) => {
    const url = new URL(req.url, 'http://x');
    for (const [k, v] of Object.entries(SEC_HEADERS)) res.setHeader(k, v);
    if (tlsOpts) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    const origin = req.headers.origin;
    if (!originAllowed(origin, req.headers.host, allowOrigins)) { res.statusCode = 403; return res.end('origin not allowed'); }
    if (origin) { res.setHeader('Access-Control-Allow-Origin', origin); res.setHeader('Vary', 'Origin'); }
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
    const json = (code, o) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(o)); };
    if (url.pathname === '/api/login' && req.method === 'POST') {
      const ip = req.socket.remoteAddress, f = fails.get(ip) || { n: 0, t: Date.now() };
      if (Date.now() - f.t > 60e3) { f.n = 0; f.t = Date.now(); }
      if (f.n >= 5) return json(429, { error: 'Too many attempts. Wait a minute.' });
      return body(req).then((b) => {
        const u = loadUsers().find((x) => x.email.toLowerCase() === String(b.email || '').trim().toLowerCase());
        const ok = u ? verifyPassword(b.password || '', u.hash) : (verifyPassword(b.password || '', DEFAULT_USERS[0].hash), false);
        if (!ok) { f.n++; fails.set(ip, f); audit({ from: ip, event: 'login-failed', email: b.email }); return json(401, { error: 'Email or password is not correct.' }); }
        fails.delete(ip);
        const token = crypto.randomBytes(32).toString('base64url'), exp = Date.now() + TTL;
        sessions.set(token, { email: u.email, name: u.name, role: u.role, exp });
        audit({ from: ip, event: 'login', email: u.email });
        json(200, { token, exp, user: { email: u.email, name: u.name, role: u.role } });
      });
    }
    if (url.pathname.startsWith('/api/') && url.pathname !== '/api/health') {
      const ses = sessionOf(req, url);
      if (!ses) return json(401, { error: 'Sign in first.' });
      if (url.pathname === '/api/logout') { const h = req.headers.authorization || ''; sessions.delete(h.slice(7)); return json(200, { ok: true }); }
      if (url.pathname === '/api/password' && req.method === 'POST') {
        return body(req).then((b) => {
          const users = loadUsers(), u = users.find((x) => x.email === ses.email);
          if (!u || !verifyPassword(b.old || '', u.hash)) return json(403, { error: 'Current password is not correct.' });
          if (String(b.password || '').length < 10) return json(400, { error: 'Use at least 10 characters.' });
          u.hash = hashPassword(b.password); saveUsers(users);
          audit({ event: 'password-changed', email: u.email });
          json(200, { ok: true });
        });
      }
    }
    if (url.pathname === '/api/latest') { res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); return res.end(JSON.stringify({ t: Date.now(), values: latest, stamp })); }
    if (url.pathname === '/api/health') { res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify(health())); }
    let p = path.normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
    if (!p) p = 'index.html';
    const file = path.join(webRoot, p);
    if (!file.startsWith(webRoot)) { res.statusCode = 403; return res.end('forbidden'); }
    fs.readFile(file, (err, data) => {
      if (err) { res.statusCode = 404; return res.end('not found'); }
      res.setHeader('Content-Type', MIME[path.extname(file)] || 'application/octet-stream');
      res.end(data);
    });
  };
  let tlsOpts = null;
  if (cfg.tls?.cert && cfg.tls?.key) tlsOpts = { cert: fs.readFileSync(path.resolve(base, cfg.tls.cert)), key: fs.readFileSync(path.resolve(base, cfg.tls.key)) };
  const server = tlsOpts ? https.createServer(tlsOpts, handler) : http.createServer(handler);
  const wss = new WebSocketServer({
    server, path: '/live', maxPayload: 64 * 1024,
    verifyClient: ({ origin, req }) => originAllowed(origin, req.headers.host, allowOrigins),
  });
  const toApprovers = (msg, except) => { for (const c of clients) if (c !== except && c.readyState === 1 && WRITE_ROLES.has(c.ses.role)) c.send(JSON.stringify(msg)); };
  const doWrite = async (entry, ws) => {
    const target = inputs.find((s) => s.write);
    if (!target) { audit({ ...entry, result: 'refused: no writable input' }); return { ok: false, error: 'No writable input configured.' }; }
    try { await target.write(entry.channel, +entry.value); audit({ ...entry, result: 'written', to: target.name }); return { ok: true }; }
    catch (e) { audit({ ...entry, result: 'error: ' + e.message }); return { ok: false, error: e.message }; }
  };
  wss.on('connection', (ws, req) => {
    const ses = sessionOf(req, new URL(req.url, 'http://x'));
    if (!ses) { ws.close(4401, 'sign in'); return; }
    ws.ses = ses;
    clients.add(ws);
    log(`HMI connected from ${req.socket.remoteAddress}`);
    ws.send(JSON.stringify({ t: Date.now(), values: latest }));
    ws.on('close', () => clients.delete(ws));
    ws.on('message', async (raw) => {
      let m; try { m = JSON.parse(raw.toString()); } catch (e) { return; }
      const reply = (o) => ws.send(JSON.stringify({ type: 'setpoint-result', ...o }));
      if (m.type === 'approve' || m.type === 'reject') {
        const p = pending.get(String(m.id));
        if (!p || p.exp < Date.now()) { pending.delete(String(m.id)); return reply({ ok: false, error: 'This request is no longer pending.' }); }
        if (!WRITE_ROLES.has(ws.ses.role)) return reply({ ok: false, error: 'Your role cannot approve set points.' });
        if (ws.ses.email === p.entry.user) { audit({ ...p.entry, id: m.id, result: 'refused: self-approval' }); return reply({ ok: false, error: 'A second person must approve.' }); }
        pending.delete(String(m.id));
        let r;
        if (m.type === 'reject') { audit({ ...p.entry, id: m.id, approver: ws.ses.email, result: 'rejected' }); r = { ok: false, error: `Rejected by ${ws.ses.email}` }; }
        else r = await doWrite({ ...p.entry, id: m.id, approver: ws.ses.email }, ws);
        reply({ ...r, id: m.id });
        if (p.ws.readyState === 1 && p.ws !== ws) p.ws.send(JSON.stringify({ type: 'setpoint-result', id: m.id, ...r }));
        return toApprovers({ type: 'approval-closed', id: m.id }, null);
      }
      if (m.type !== 'setpoint') return;
      const entry = { from: req.socket.remoteAddress, user: ws.ses.email, channel: String(m.channel || ''), value: +m.value, unit: m.unit, well: String(m.well || '').slice(0, 80) };
      if (!WRITE_ROLES.has(ws.ses.role)) { audit({ ...entry, result: 'refused: role ' + ws.ses.role }); return reply({ ok: false, error: 'Your role cannot send set points.' }); }
      if (!cfg.allowWrite) { audit({ ...entry, result: 'refused: allowWrite is false' }); return reply({ ok: false, error: 'Bridge does not allow writes (allowWrite=false).' }); }
      const lim = limits[entry.channel];
      if (!lim) { audit({ ...entry, result: 'refused: unknown channel' }); return reply({ ok: false, error: `Unknown set-point channel ${entry.channel}.` }); }
      if (!Number.isFinite(entry.value) || entry.value < lim[0] || entry.value > lim[1]) { audit({ ...entry, result: `refused: outside ${lim[0]}..${lim[1]}` }); return reply({ ok: false, error: `Value outside the allowed range ${lim[0]}–${lim[1]}.` }); }
      const now = Date.now();
      if (ws.lastWrite && now - ws.lastWrite < (cfg.minWriteIntervalMs ?? 2000)) { audit({ ...entry, result: 'refused: too frequent' }); return reply({ ok: false, error: 'Wait a moment between set points.' }); }
      ws.lastWrite = now;
      if (cfg.twoPerson) {
        if (!authOn) { audit({ ...entry, result: 'refused: two-person rule needs sign-in' }); return reply({ ok: false, error: 'Two-person approval needs sign-in (auth) on the bridge.' }); }
        const id = crypto.randomBytes(6).toString('hex');
        pending.set(id, { entry, ws, exp: now + (cfg.approvalSeconds || 120) * 1000 });
        audit({ ...entry, id, result: 'pending approval' });
        toApprovers({ type: 'approval-request', id, user: entry.user, channel: entry.channel, value: entry.value, unit: entry.unit, well: entry.well, exp: now + (cfg.approvalSeconds || 120) * 1000 }, ws);
        return reply({ ok: true, pending: true, id, info: 'Waiting for a second supervisor to approve.' });
      }
      reply(await doWrite(entry, ws));
    });
  });
  await new Promise((r) => server.listen(cfg.port ?? 8090, cfg.host || '0.0.0.0', r));
  const port = server.address().port;
  const sch = tlsOpts ? 'https' : 'http', wsch = tlsOpts ? 'wss' : 'ws';
  log(`HUMAID MPD bridge on ${sch}://localhost:${port}  (WebSocket ${wsch}://localhost:${port}/live, web root ${webRoot})`);
  if (!authOn && (cfg.host || '0.0.0.0') !== '127.0.0.1') log('WARNING: sign-in is off and the bridge listens on the network. Anyone on this network can read rig data. Set "auth": true or "host": "127.0.0.1".');

  return {
    port, latest, health, auditFile,
    async stop() {
      clearInterval(flush);
      for (const s of inputs) { clearInterval(s.timer); clearTimeout(s.timer); s.sock?.destroy(); s.server?.close(); s.udp?.close(); s.mb?.close(); s.port?.close?.(); }
      for (const s of inputs) if (s.ua) { try { await s.sub?.terminate(); await s.session?.close(); await s.ua.disconnect(); } catch (e) { /* closing */ } }
      for (const c of clients) c.terminate();
      await new Promise((r) => { wss.close(); server.close(() => r()); });
    },
  };
}

// CLI
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv[2] === '--user') {
  // node server.mjs --user <email> <password> [role] [name] [users.json]
  const [, , , email, pw, role = 'operator', name = '', file = path.join(HERE, 'users.json')] = process.argv;
  if (!email || !pw || pw.length < 10) { console.error('usage: node server.mjs --user <email> <password(10+ chars)> [admin|supervisor|operator|viewer] [name] [users.json]'); process.exit(1); }
  const users = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : structuredClone(DEFAULT_USERS);
  const u = users.find((x) => x.email.toLowerCase() === email.toLowerCase());
  if (u) { u.hash = hashPassword(pw); u.role = role; if (name) u.name = name; } else users.push({ email, name, role, hash: hashPassword(pw) });
  fs.writeFileSync(file, JSON.stringify(users, null, 2));
  console.log(`${u ? 'Updated' : 'Added'} ${email} (${role}) in ${file}`);
  process.exit(0);
} else if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv[2] !== '--verify-audit') {
  const cfgPath = path.resolve(process.argv[2] || path.join(HERE, 'bridge.config.json'));
  if (!fs.existsSync(cfgPath)) { console.error(`Config not found: ${cfgPath}\nCopy bridge.config.example.json to bridge.config.json and edit it.`); process.exit(1); }
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  cfg.baseDir = path.dirname(cfgPath);
  const b = await startBridge(cfg);
  process.on('SIGINT', async () => { await b.stop(); process.exit(0); });
}

// node server.mjs --verify-audit [file]
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv[2] === '--verify-audit') {
  const f = path.resolve(process.argv[3] || path.join(HERE, 'setpoint_audit.log'));
  const r = verifyAudit(f);
  console.log(r.ok ? `audit log OK: ${r.lines} lines, chain intact (${f})` : `AUDIT LOG ALTERED at line ${r.badLine}: ${r.reason} (${f})`);
  process.exit(r.ok ? 0 : 2);
}
