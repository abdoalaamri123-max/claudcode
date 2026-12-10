// Live data hub: receives real-time rig data, maps source tags to the
// canonical channels the engine understands, converts units, watches for
// stale data and records everything for export.
//
// Sources
//   ws      WebSocket (the HUMAID bridge, or any server sending JSON / WITS0)
//   http    HTTP polling of a JSON endpoint
//   replay  a time-indexed log file (CSV / XLSX / LAS) played back
//   demo    an internal simulator publishing WITS0-style tags (to test the chain)
//
// A message may be JSON ({"0108": 6624.5, ...} or {"values": {...}}) or raw
// WITS level 0 text (&& / 0108xxxx / !!).

import { UNIT_DEFS } from './units.js';
import { DataQuality } from './dq.js';

// Canonical channels. `wits` are the usual WITS0 record-01 item codes; rigs
// differ, so every mapping can be edited in the Data hub.
export const CHANNELS = [
  { key: 'bitMD', label: 'Bit depth (MD)', kind: 'depth', wits: '0108', need: true },
  { key: 'holeTD', label: 'Hole depth (MD)', kind: 'depth', wits: '0110', need: true },
  { key: 'qIn', label: 'Flow in (rig pumps)', kind: 'flow', wits: '0130', need: true },
  { key: 'spm', label: 'Total pump strokes', kind: null, unitLabel: 'spm', wits: 'SPM' },
  { key: 'flowOut', label: 'Flow out (Coriolis)', kind: 'flow', wits: '0131', need: true },
  { key: 'sbp', label: 'Surface backpressure (SBP)', kind: 'press', wits: '0123', need: true },
  { key: 'spp', label: 'Standpipe pressure', kind: 'press', wits: '0121' },
  { key: 'choke', label: 'Choke position', kind: null, unitLabel: '%', wits: 'CHOKE' },
  { key: 'qBp', label: 'Backpressure pump flow', kind: 'flow', wits: 'BPQ' },
  { key: 'sbpSpExt', label: 'MPD system SBP set point', kind: 'press', wits: 'SBPSP' },
  { key: 'pwd', label: 'PWD annular pressure', kind: 'press', wits: 'PWD' },
  { key: 'pit', label: 'Active pit volume', kind: 'vol', wits: '0126' },
  { key: 'mwIn', label: 'Mud density in', kind: 'dens', wits: '0124' },
  { key: 'mwOut', label: 'Mud density out', kind: 'dens', wits: '0125' },
  { key: 'rpm', label: 'Rotary speed', kind: null, unitLabel: 'rpm', wits: '0120' },
  { key: 'wob', label: 'Weight on bit', kind: 'weight', wits: '0116' },
  { key: 'rop', label: 'Rate of penetration', kind: 'rop', wits: '0113' },
  { key: 'torque', label: 'Rotary torque', kind: 'torque', wits: '0118' },
  { key: 'hookload', label: 'Hookload', kind: 'weight', wits: '0114' },
  { key: 'gas', label: 'Total gas', kind: null, unitLabel: '%', wits: 'GAS' },
];
export const CH = Object.fromEntries(CHANNELS.map((c) => [c.key, c]));

export function defaultMap() {
  return CHANNELS.map((c) => ({ ch: c.key, tag: c.wits, unit: c.kind ? Object.keys(UNIT_DEFS[c.kind])[0] : '', scale: 1, offset: 0 }));
}

// value in a source unit -> engine (oilfield) unit
export function toBase(kind, unit, v) {
  if (!kind || !UNIT_DEFS[kind]?.[unit]) return v;
  return v / UNIT_DEFS[kind][unit].f;
}

export function parseWits0(text) {
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const l = line.trim();
    if (!/^\d{4}/.test(l)) continue;
    const v = parseFloat(l.slice(4));
    if (isFinite(v)) out[l.slice(0, 4)] = v;
  }
  return out;
}

export function parseMessage(data) {
  if (typeof data !== 'string') return {};
  const s = data.trim();
  if (s.startsWith('{') || s.startsWith('[')) {
    try {
      const j = JSON.parse(s);
      const v = j.values || j.channels || j.data || j;
      if (Array.isArray(v)) return Object.fromEntries(v.filter((x) => x && x.tag !== undefined).map((x) => [String(x.tag), +x.value]));
      const o = {};
      for (const [k, x] of Object.entries(v)) if (typeof x === 'number' || (typeof x === 'string' && x !== '' && isFinite(+x))) o[k] = +x;
      return o;
    } catch (e) { return {}; }
  }
  return parseWits0(s);
}

const STORE = 'humaid.mpd.live';
const load = (k, d) => { try { const v = localStorage.getItem(`${STORE}.${k}`); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
const save = (k, v) => { try { localStorage.setItem(`${STORE}.${k}`, JSON.stringify(v)); } catch (e) { /* ignore */ } };

export class LiveHub {
  constructor() {
    const stored = load('map', null);
    this.map = stored ? CHANNELS.map((c) => stored.find((m) => m.ch === c.key) || defaultMap().find((m) => m.ch === c.key)) : defaultMap();
    // served by the bridge (http://host:port/) -> talk to that same bridge
    const served = typeof location !== 'undefined' && /^https?:$/.test(location.protocol) && location.port && window.__MPD_BRIDGE__;
    const wsUrl = served ? `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/live` : 'ws://localhost:8090/live';
    const httpUrl = served ? `${location.origin}/api/latest` : 'http://localhost:8090/api/latest';
    this.cfg = load('cfg', { type: served ? 'ws' : 'demo', url: wsUrl, httpUrl, pollMs: 1000, staleSec: 10, allowWrite: false, pwdCal: true });
    this.status = 'idle';
    this.statusMsg = 'Not connected';
    this.raw = {}; // last raw value per source tag
    this.rawT = {};
    this.values = {}; // engine units per channel
    this.valT = {};
    this.lastMsg = 0;
    this.msgCount = 0;
    this.rec = [];
    this.recording = true;
    this.listeners = [];
    this.replay = null;
    this.dq = new DataQuality(this.cfg.dq || {});
    try { const b = JSON.parse(sessionStorage.getItem(`${STORE}.bridgeSession`) || 'null'); if (b && b.exp > Date.now()) { this.token = b.token; this.bridgeUser = b; } } catch (e) { /* ignore */ }
  }

  // sign in to a bridge on the network (tablet, phone or Android app)
  bridgeBase() {
    const c = this.cfg;
    if (c.type === 'http') { try { const u = new URL(c.httpUrl); return u.origin; } catch (e) { return ''; } }
    try { const u = new URL(c.url); return `${u.protocol === 'wss:' ? 'https' : 'http'}://${u.host}`; } catch (e) { return ''; }
  }
  async bridgeLogin(email, password) {
    const base = this.bridgeBase();
    if (!base) throw new Error('Enter the bridge address first.');
    let r;
    try { r = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) }); }
    catch (e) { throw new Error(`Cannot reach ${base}. Same Wi-Fi / network as the bridge? (An https page cannot open an http bridge: open the app from the bridge address instead.)`); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `Bridge refused (${r.status}).`);
    this.token = j.token;
    this.bridgeUser = { ...j.user, token: j.token, exp: j.exp, base };
    try { sessionStorage.setItem(`${STORE}.bridgeSession`, JSON.stringify(this.bridgeUser)); } catch (e) { /* ignore */ }
    return j.user;
  }

  on(fn) { this.listeners.push(fn); }
  emit() { this.listeners.forEach((f) => f(this)); }
  saveCfg() { save('cfg', this.cfg); save('map', this.map); }
  setStatus(s, msg) { this.status = s; this.statusMsg = msg; this.emit(); }

  ingest(tags, now = Date.now()) {
    let n = 0;
    for (const [k, v] of Object.entries(tags)) { this.raw[k] = v; this.rawT[k] = now; n++; }
    if (!n) return;
    this.lastMsg = now; this.msgCount++;
    for (const m of this.map) {
      if (!m.tag || !(m.tag in tags)) continue;
      const c = CH[m.ch];
      const v = tags[m.tag] * (m.scale ?? 1) + (m.offset ?? 0);
      if (!isFinite(v) || v <= -999) continue; // WITS null values are often -999.25
      const q = this.dq.check(m.ch, toBase(c.kind, m.unit, v), now, { qIn: this.values.qIn });
      if (q === undefined) { delete this.values[m.ch]; continue; } // failed a data-quality check
      this.values[m.ch] = q;
      this.valT[m.ch] = now;
    }
  }

  // values that are fresh enough to use
  snapshot(now = Date.now()) {
    const lim = (this.cfg.staleSec || 10) * 1000;
    const o = {};
    for (const [k, v] of Object.entries(this.values)) if (now - (this.valT[k] || 0) <= lim) o[k] = v;
    if (o.qIn === undefined && o.spm !== undefined && this.bblPerStk) o.qIn = o.spm * this.bblPerStk * 42;
    return o;
  }
  stale(now = Date.now()) { return this.status === 'live' && now - Math.max(this.lastMsg, this.connectAt || 0) > (this.cfg.staleSec || 10) * 1000; }
  missing(now = Date.now()) { const s = this.snapshot(now); return CHANNELS.filter((c) => c.need && s[c.key] === undefined && !(c.key === 'qIn' && s.spm !== undefined)).map((c) => c.label); }

  connect(well) {
    this.disconnect();
    this.connectAt = Date.now();
    const c = this.cfg;
    this.saveCfg();
    if (c.type === 'ws') {
      let ws;
      const url = this.token ? `${c.url}${c.url.includes('?') ? '&' : '?'}token=${encodeURIComponent(this.token)}` : c.url;
      try { ws = new WebSocket(url); } catch (e) { this.setStatus('error', 'Bad WebSocket address: ' + e.message); return; }
      this.ws = ws;
      this.setStatus('connecting', `Connecting to ${c.url} …`);
      ws.onopen = () => this.setStatus('live', `Connected: ${c.url}`);
      ws.onmessage = (e) => {
        if (typeof e.data !== 'string') return;
        if (/"type":"(setpoint-result|approval-request|approval-closed)"/.test(e.data)) { try { this.onControl(JSON.parse(e.data)); } catch (er) { /* ignore */ } return; }
        const ts = /"t":(\d{13})/.exec(e.data); if (ts) this.dq.noteLatency(+ts[1], Date.now());
        this.ingest(parseMessage(e.data));
      };
      ws.onerror = () => this.setStatus('error', `Cannot reach ${c.url}. Is the bridge running?`);
      ws.onclose = (ev) => {
        if (ev.code === 4401) { this.ws = null; this.setStatus('error', 'The bridge refused the session: sign in again.'); return; } if (this.ws === ws) { this.ws = null; if (this.status !== 'error') this.setStatus('idle', 'Connection closed'); this.retry = setTimeout(() => this.status !== 'idle' && this.connect(well), 5000); } };
    } else if (c.type === 'http') {
      this.setStatus('connecting', `Polling ${c.httpUrl} …`);
      const poll = async () => {
        try {
          const r = await fetch(c.httpUrl, { cache: 'no-store', headers: this.token ? { Authorization: 'Bearer ' + this.token } : {} });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          this.ingest(parseMessage(await r.text()));
          if (this.status !== 'live') this.setStatus('live', `Polling ${c.httpUrl} every ${c.pollMs} ms`);
        } catch (e) { this.setStatus('error', `Poll failed: ${e.message}`); }
      };
      poll(); this.timer = setInterval(poll, Math.max(200, c.pollMs || 1000));
    } else if (c.type === 'replay') {
      if (!this.replay) { this.setStatus('error', 'Load a time log file first.'); return; }
      this.replay.i = 0; this.replay.t0 = performance.now(); this.replay.paused = false;
      this.setStatus('live', `Replaying ${this.replay.name} (${this.replay.rows.length} rows) at ${this.replay.speed}×`);
      this.timer = setInterval(() => this.replayTick(), 100);
    } else if (c.type === 'demo') {
      this.startDemo(well);
    }
  }

  disconnect() {
    clearInterval(this.timer); clearTimeout(this.retry); this.timer = null;
    if (this.ws) { const w = this.ws; this.ws = null; try { w.close(); } catch (e) { /* ignore */ } }
    if (this.demo) { this.demo = null; }
    this.dq.reset();
    this.status = 'idle'; this.statusMsg = 'Not connected'; this.emit();
  }

  // ----- replay of a time log: table {headers, rows}, time column index -----
  loadReplay(name, table, timeCol, speed = 10) {
    const rows = table.rows.map((r) => {
      const t = parseTime(r[timeCol]);
      const tags = {};
      table.headers.forEach((hd, i) => { if (i !== timeCol && r[i] !== '' && isFinite(+r[i])) tags[hd] = +r[i]; });
      return { t, tags };
    }).filter((r) => isFinite(r.t)).sort((a, b) => a.t - b.t);
    this.replay = { name, rows, speed, i: 0, t0: 0 };
    return rows.length;
  }
  replayTick() {
    const R = this.replay; if (!R || !R.rows.length) return;
    const el = ((performance.now() - R.t0) / 1000) * R.speed;
    const tStart = R.rows[0].t;
    while (R.i < R.rows.length && R.rows[R.i].t - tStart <= el) { this.ingest(R.rows[R.i].tags); R.i++; }
    if (R.i >= R.rows.length) { clearInterval(this.timer); this.setStatus('idle', `Replay finished (${R.rows.length} rows).`); }
  }

  // ----- demo: a hidden simulator publishes tags the way a rig would -----
  startDemo(well) {
    this.setStatus('live', 'Demo source: internal simulator publishing WITS0-style tags');
    this.demo = { well, t: 0 };
    this.emit();
  }

  // ----- recorder -----
  record(t, o) {
    if (!this.recording) return;
    this.rec.push({ wall: Date.now(), t, ...o });
    if (this.rec.length > 172800) this.rec.shift();
  }

  // control messages from the bridge: write results and two-person approvals
  onControl(m) {
    this.approvals = this.approvals || new Map();
    if (m.type === 'approval-request') this.approvals.set(m.id, m);
    else if (m.type === 'approval-closed') this.approvals.delete(m.id);
    else { this.lastWrite = { ...m, at: Date.now() }; if (m.id && !m.pending) this.approvals.delete(m.id); }
    this.onControlMsg?.(m);
    this.emit();
  }

  send(msg) {
    if (!this.cfg.allowWrite) return false;
    if (this.ws && this.ws.readyState === 1) { this.ws.send(JSON.stringify(msg)); return true; }
    return false;
  }
}

export function parseTime(v) {
  if (v === null || v === undefined || v === '') return NaN;
  if (typeof v === 'number') return v;
  const s = String(v).trim();
  if (/^-?\d+(\.\d+)?$/.test(s)) return +s; // seconds
  const hms = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}(?:\.\d+)?))?$/);
  if (hms) return +hms[1] * 3600 + +hms[2] * 60 + +(hms[3] || 0);
  const d = Date.parse(s.replace(' ', 'T'));
  return isFinite(d) ? d / 1000 : NaN;
}
