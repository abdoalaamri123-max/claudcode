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
// forwarded when "allowWrite": true, and every request is written to the audit log.

import http from 'node:http';
import net from 'node:net';
import dgram from 'node:dgram';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };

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
export async function startBridge(cfg, { log = console.log } = {}) {
  const latest = {}, stamp = {};
  const inputs = [];
  const clients = new Set();
  let dirty = false;
  const base = cfg.baseDir || HERE;
  const audit = (o) => { try { fs.appendFileSync(path.resolve(base, cfg.auditLog || 'setpoint_audit.log'), JSON.stringify({ at: new Date().toISOString(), ...o }) + '\n'); } catch (e) { log('audit log error', e.message); } };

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
  const health = () => ({ ok: true, bridge: 'humaid-mpd-bridge', allowWrite: !!cfg.allowWrite, tags: Object.keys(latest).length, clients: clients.size, inputs: inputs.map((s) => ({ name: s.name, type: s.type, state: s.state, messages: s.count, lastAgeSec: s.last ? (Date.now() - s.last) / 1000 : null, error: s.err })) });
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    res.setHeader('Access-Control-Allow-Origin', '*');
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
  });
  const wss = new WebSocketServer({ server, path: '/live' });
  wss.on('connection', (ws, req) => {
    clients.add(ws);
    log(`HMI connected from ${req.socket.remoteAddress}`);
    ws.send(JSON.stringify({ t: Date.now(), values: latest }));
    ws.on('close', () => clients.delete(ws));
    ws.on('message', async (raw) => {
      let m; try { m = JSON.parse(raw.toString()); } catch (e) { return; }
      if (m.type !== 'setpoint') return;
      const entry = { from: req.socket.remoteAddress, channel: m.channel, value: m.value, unit: m.unit, well: m.well };
      if (!cfg.allowWrite) { audit({ ...entry, result: 'refused: allowWrite is false' }); return ws.send(JSON.stringify({ type: 'setpoint-result', ok: false, error: 'Bridge does not allow writes (allowWrite=false).' })); }
      const target = inputs.find((s) => s.write);
      if (!target) { audit({ ...entry, result: 'refused: no writable input' }); return ws.send(JSON.stringify({ type: 'setpoint-result', ok: false, error: 'No writable input configured.' })); }
      try { await target.write(m.channel, +m.value); audit({ ...entry, result: 'written', to: target.name }); ws.send(JSON.stringify({ type: 'setpoint-result', ok: true })); }
      catch (e) { audit({ ...entry, result: 'error: ' + e.message }); ws.send(JSON.stringify({ type: 'setpoint-result', ok: false, error: e.message })); }
    });
  });
  await new Promise((r) => server.listen(cfg.port ?? 8090, cfg.host || '0.0.0.0', r));
  const port = server.address().port;
  log(`HUMAID MPD bridge on http://localhost:${port}  (WebSocket ws://localhost:${port}/live, web root ${webRoot})`);

  return {
    port, latest, health,
    async stop() {
      clearInterval(flush);
      for (const s of inputs) { clearInterval(s.timer); clearTimeout(s.timer); s.sock?.destroy(); s.server?.close(); s.udp?.close(); s.mb?.close(); s.port?.close?.(); }
      for (const c of clients) c.terminate();
      await new Promise((r) => { wss.close(); server.close(() => r()); });
    },
  };
}

// CLI
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cfgPath = path.resolve(process.argv[2] || path.join(HERE, 'bridge.config.json'));
  if (!fs.existsSync(cfgPath)) { console.error(`Config not found: ${cfgPath}\nCopy bridge.config.example.json to bridge.config.json and edit it.`); process.exit(1); }
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  cfg.baseDir = path.dirname(cfgPath);
  const b = await startBridge(cfg);
  process.on('SIGINT', async () => { await b.stop(); process.exit(0); });
}
