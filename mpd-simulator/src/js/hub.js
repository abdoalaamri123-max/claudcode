// Data hub UI: live connection, channel mapping, monitor and recorder;
// file import with column mapping; the well library (many wells, one app).

import { CHANNELS, CH, defaultMap } from './live.js';
import { readFile, readDelimited, TARGETS, guessColumns, guessUnit } from './importers.js';
import { UNIT_DEFS, toU, fmt, fmtU, uLabel, units } from './units.js';
import { computeSurvey } from './well.js';
import { defaultWell } from './data.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const h = (tag, attrs = {}, html = '') => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else e.setAttribute(k, v); } if (html) e.innerHTML = html; return e; };

const LIB = 'humaid.mpd.library';
export const library = {
  all() { try { return JSON.parse(localStorage.getItem(LIB) || '{}'); } catch (e) { return {}; } },
  put(w) { const a = this.all(); a[w.name] = { saved: new Date().toISOString(), well: w }; localStorage.setItem(LIB, JSON.stringify(a)); },
  del(name) { const a = this.all(); delete a[name]; localStorage.setItem(LIB, JSON.stringify(a)); },
  replace(a) { localStorage.setItem(LIB, JSON.stringify(a)); },
};

export class HubUI {
  constructor(ui) { this.ui = ui; this.liveTab = 'conn'; }
  get app() { return this.ui.app; }
  get hub() { return this.ui.app.hub; }

  init() {
    $$('#mode-switch button').forEach((b) => b.addEventListener('click', () => this.app.setMode(b.dataset.mode)));
    $('#live-pill').addEventListener('click', () => this.ui.openModal('m-live'));
    $$('#live-tabs button').forEach((b) => b.addEventListener('click', () => { this.liveTab = b.dataset.lt; this.renderLive(); }));
    this.hub.on(() => this.pill());
    this.bindImport();
    this.pill();
    this.ui.refreshers.push(() => { if (!$('#m-live').hidden && this.liveTab === 'mon') this.renderMonitor(); });
  }

  pill() {
    const p = $('#live-pill'), hub = this.hub, live = this.app.mode === 'live';
    const st = !live ? 'off' : hub.stale() ? 'stale' : hub.status;
    p.dataset.st = st;
    p.textContent = !live ? 'Data hub' : { live: '● LIVE', connecting: '◌ connecting', error: '✕ no link', idle: '○ idle', stale: '! stale' }[st] || st;
    p.title = hub.statusMsg;
    $$('#mode-switch button').forEach((b) => b.classList.toggle('on', b.dataset.mode === this.app.mode));
  }

  // ---------------- live modal ----------------
  renderLive() {
    $$('#live-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.lt === this.liveTab));
    const body = $('#live-body'); body.innerHTML = '';
    ({ conn: () => this.renderConn(body), map: () => this.renderMap(body), mon: () => this.renderMonitor(), rec: () => this.renderRec(body) })[this.liveTab]();
  }

  renderConn(body) {
    const ui = this.ui, hub = this.hub, c = hub.cfg;
    const g = ui.grp(body, 'Data source');
    const types = [
      ['demo', 'Demo source', 'An internal simulator sends rig-style tags. Use it to check the whole chain before connecting a rig.'],
      ['ws', 'WebSocket / HUMAID bridge', 'The bridge (bridge/ folder, or the desktop app) reads WITS0 over TCP, UDP or serial, Modbus TCP or a growing CSV file and streams it here. Any server sending JSON or WITS0 text over WebSocket also works.'],
      ['http', 'HTTP polling (JSON)', 'Polls a URL that returns {"tag": value, ...}. Works with historians or REST gateways.'],
      ['replay', 'Replay a time log', 'Plays back a recorded CSV / Excel / LAS time log as if it were live.'],
    ];
    const seg = h('div', { class: 'seg' });
    for (const [v, l] of types) { const b = h('button', { type: 'button' }, l); b.classList.toggle('on', c.type === v); b.onclick = () => { c.type = v; hub.saveCfg(); this.renderLive(); }; seg.appendChild(b); }
    g.appendChild(seg);
    g.appendChild(h('p', { class: 'note' }, types.find((t) => t[0] === c.type)[2]));
    const f = h('div', { class: 'fields' });
    const fld = (label, key, type = 'text') => { const l = h('label', { class: 'field' }, `<span>${label}</span><input type="${type}" value="${esc(c[key])}">`); l.querySelector('input').onchange = (e) => { c[key] = type === 'number' ? +e.target.value : e.target.value; hub.saveCfg(); }; f.appendChild(l); };
    if (c.type === 'ws') fld('WebSocket address', 'url');
    if (c.type === 'http') { fld('JSON URL', 'httpUrl'); fld('Poll interval (ms)', 'pollMs', 'number'); }
    fld('Stale-data limit (s)', 'staleSec', 'number');
    g.appendChild(f);
    if (c.type === 'replay') {
      const r = hub.replay;
      g.appendChild(h('p', { class: 'note' }, r ? `Loaded: <b>${esc(r.name)}</b>, ${r.rows.length} rows, ${(r.rows[r.rows.length - 1].t - r.rows[0].t).toFixed(0)} s of data.` : 'No log loaded yet.'));
      const b = ui.btns(g);
      ui.btn(b, 'Load time log file…', () => { this.ui.openModal('m-import'); this.setTarget('timelog'); }, 'primary');
      const sp = h('label', { class: 'field' }, `<span>Replay speed (×)</span><input type="number" value="${r?.speed ?? 10}" min="0.1" step="any">`);
      sp.querySelector('input').onchange = (e) => { if (hub.replay) hub.replay.speed = Math.max(0.1, +e.target.value); };
      g.appendChild(sp);
    }
    if ((c.type === 'ws' || c.type === 'http') && !window.__MPD_BRIDGE__) {
      const gb = ui.grp(body, 'Sign in to the bridge');
      gb.appendChild(h('p', { class: 'note' }, hub.bridgeUser ? `Signed in to <b>${esc(hub.bridgeUser.base)}</b> as <b>${esc(hub.bridgeUser.email)}</b> (${esc(hub.bridgeUser.role)}).` : 'This copy is not served by the bridge, so sign in to it with your bridge account before connecting (tablets, phones, the Android app).'));
      const fb = h('div', { class: 'fields' });
      fb.innerHTML = '<label class="field"><span>Bridge email</span><input type="email" id="br-email" autocomplete="username"></label><label class="field"><span>Bridge password</span><input type="password" id="br-pass" autocomplete="current-password"></label>';
      gb.appendChild(fb);
      const bb = ui.btns(gb);
      ui.btn(bb, 'Sign in to bridge', async () => {
        try { const u = await hub.bridgeLogin($('#br-email').value.trim(), $('#br-pass').value); ui.toast(`Signed in to the bridge as ${u.email}.`); this.renderLive(); }
        catch (e) { ui.toast(e.message, 6000); }
      }, 'primary');
    }
    const g2 = ui.grp(body, 'Model options');
    ui.toggle(g2, 'Calibrate the model to PWD (slow bias correction)', () => c.pwdCal, (v) => { c.pwdCal = v; hub.saveCfg(); });
    ui.toggle(g2, 'Allow sending SBP set points to the MPD system (bridge must also allow it)', () => c.allowWrite, (v) => { c.allowWrite = v; hub.saveCfg(); });
    g2.appendChild(h('p', { class: 'note warnline' }, 'Writing set points to a live MPD control system is off by default. Turn it on only with the MPD supervisor\'s approval, with the bridge configured for it, and after testing on the demo source.'));
    const g3 = ui.grp(body, 'Connection');
    g3.appendChild(h('p', { class: 'note' }, `Status: <b>${esc(hub.status)}</b> · ${esc(hub.statusMsg)}`));
    const b = ui.btns(g3);
    ui.btn(b, this.app.mode === 'live' ? 'Reconnect' : 'Connect & switch to LIVE', () => { this.app.setMode('live', true); this.renderLive(); }, 'primary');
    ui.btn(b, 'Disconnect & back to simulator', () => { this.app.setMode('sim'); this.renderLive(); });
    if (hub.demo) {
      const d = ui.btns(g3);
      ui.btn(d, 'Demo: inject kick', () => { const s = this.app.demoSim; if (s) { s.faults.kickExcess = 2.5; s.ctl.autoKick = false; s.ctl.mode = 'SBP'; } ui.toast('Demo source: kick zone activated, MPD auto-response off.'); }, 'warn');
      ui.btn(d, 'Demo: induce losses', () => { const s = this.app.demoSim; if (s) { s.faults.lossDrop = 0.9; } ui.toast('Demo source: fracture gradient lowered.'); }, 'warn');
      ui.btn(d, 'Demo: normal', () => { const s = this.app.demoSim; if (s) { s.faults.kickExcess = 0; s.faults.lossDrop = 0; s.ctl.mode = 'CBHP'; s.ctl.autoKick = true; } });
    }
  }

  renderMap(body) {
    const ui = this.ui, hub = this.hub;
    body.appendChild(h('p', { class: 'note' }, 'Link each channel to the tag your source sends (WITS0 item code such as 0108, a Modbus / OPC tag name or a CSV column), its unit and an optional scale and offset. Channels marked * are needed for the advisory calculation. Tags seen from the source are listed on the right.'));
    const wrap = h('div', { class: 'map-grid' });
    const tb = h('table', { class: 't' });
    tb.innerHTML = '<thead><tr><th>Channel</th><th>Source tag</th><th>Unit</th><th class="n">Scale</th><th class="n">Offset</th><th class="n">Last value</th></tr></thead>';
    const tbody = h('tbody');
    for (const m of hub.map) {
      const c = CH[m.ch]; if (!c) continue;
      const tr = h('tr');
      const unitOpts = c.kind ? Object.entries(UNIT_DEFS[c.kind]).map(([k, d]) => `<option value="${k}"${m.unit === k ? ' selected' : ''}>${d.label}</option>`).join('') : `<option>${c.unitLabel || ''}</option>`;
      tr.innerHTML = `<td>${esc(c.label)}${c.need ? ' *' : ''}</td><td><input type="text" value="${esc(m.tag)}" list="seen-tags" style="width:12ch"></td><td><select ${c.kind ? '' : 'disabled'}>${unitOpts}</select></td><td><input type="number" step="any" value="${m.scale}" style="width:7ch"></td><td><input type="number" step="any" value="${m.offset}" style="width:7ch"></td><td class="n lastv" data-ch="${m.ch}">—</td>`;
      const [tag, sc, of] = tr.querySelectorAll('input');
      tag.onchange = () => { m.tag = tag.value.trim(); hub.saveCfg(); };
      sc.onchange = () => { m.scale = +sc.value || 1; hub.saveCfg(); };
      of.onchange = () => { m.offset = +of.value || 0; hub.saveCfg(); };
      tr.querySelector('select').onchange = (e) => { m.unit = e.target.value; hub.saveCfg(); };
      tbody.appendChild(tr);
    }
    tb.appendChild(tbody);
    const tw = h('div', { class: 'tscroll', style: 'max-height:56vh' }); tw.appendChild(tb); wrap.appendChild(tw);
    const seen = Object.keys(hub.raw).sort();
    const side = h('div', { class: 'seen' }, `<h4>Tags seen (${seen.length})</h4>` + (seen.length ? seen.map((k) => `<div><code>${esc(k)}</code> <span class="muted">${(+hub.raw[k]).toFixed(2)}</span></div>`).join('') : '<p class="note">Nothing received yet. Connect first.</p>'));
    wrap.appendChild(side);
    body.appendChild(wrap);
    body.appendChild(h('datalist', { id: 'seen-tags' }, seen.map((k) => `<option value="${esc(k)}">`).join('')));
    const b = ui.btns(body);
    ui.btn(b, 'Reset to WITS0 defaults', () => { hub.map = defaultMap(); hub.saveCfg(); this.renderLive(); });
    ui.btn(b, 'Export mapping', () => ui.download('mpd_channel_map.json', new Blob([JSON.stringify(hub.map, null, 1)], { type: 'application/json' })));
    const lf = h('label', { class: 'btn' }, 'Import mapping<input type="file" accept=".json" hidden>');
    lf.querySelector('input').onchange = async (e) => { try { const m = JSON.parse(await e.target.files[0].text()); if (!Array.isArray(m)) throw 0; hub.map = CHANNELS.map((c) => m.find((x) => x.ch === c.key) || hub.map.find((x) => x.ch === c.key)); hub.saveCfg(); this.renderLive(); } catch (er) { ui.toast('Not a mapping file.'); } };
    b.appendChild(lf);
    this.fillLast();
  }
  fillLast() {
    const snap = this.hub.snapshot();
    $$('.lastv').forEach((td) => { const c = CH[td.dataset.ch]; const v = snap[td.dataset.ch]; td.textContent = v === undefined ? '—' : c.kind ? fmtU(c.kind, v) : `${v.toFixed(1)} ${c.unitLabel || ''}`; });
  }

  renderMonitor() {
    const body = $('#live-body');
    if (this.liveTab !== 'mon') return;
    const hub = this.hub, snap = hub.snapshot(), now = Date.now();
    const rows = CHANNELS.map((c) => {
      const v = snap[c.key], age = hub.valT[c.key] ? (now - hub.valT[c.key]) / 1000 : null;
      const val = v === undefined ? '—' : c.kind ? fmtU(c.kind, v) : `${v.toFixed(1)} ${c.unitLabel || ''}`;
      const q = hub.dq.state[c.key], qs = !q ? '—' : q.q === 'good' ? 'good' : `${q.q} (${q.flags.join(', ')})`;
      return `<tr><td>${esc(c.label)}${c.need ? ' *' : ''}</td><td class="n">${val}</td><td class="n ${age === null ? '' : age > hub.cfg.staleSec ? 'bad' : 'good'}">${age === null ? 'never' : age.toFixed(1) + ' s'}</td><td class="dq ${q ? 'dq-' + q.q : ''}">${esc(qs)}</td></tr>`;
    }).join('');
    const dq = hub.dq, sc = dq.score(CHANNELS.map((c) => c.key));
    const ev = dq.events.slice(-8).reverse().map((e) => `<li><time>${new Date(e.at).toLocaleTimeString()}</time> ${esc(CH[e.ch]?.label || e.ch)}: <b>${esc(e.q)}</b> <span>${esc(e.flags)}</span></li>`).join('');
    const miss = hub.missing();
    body.innerHTML = `<p class="note">Status <b>${esc(hub.status)}</b> · ${esc(hub.statusMsg)} · ${hub.msgCount} messages · last ${hub.lastMsg ? ((now - hub.lastMsg) / 1000).toFixed(1) + ' s ago' : 'never'}</p>
      ${miss.length ? `<p class="note warnline">Missing required channels: ${miss.map(esc).join(', ')}</p>` : ''}
      <p class="note">Data quality <b class="${sc === null ? '' : sc >= 90 ? 'good' : sc >= 70 ? 'warnline' : 'bad'}">${sc === null ? '—' : sc + ' %'}</b> · latency ${dq.latency === null ? 'not reported' : dq.latency.toFixed(1) + ' s'} · spikes removed ${dq.counts.spikes} · out of range ${dq.counts.range} · frozen ${dq.counts.frozen}</p>
      <div class="tscroll" style="max-height:52vh"><table class="t"><thead><tr><th>Channel</th><th class="n">Value</th><th class="n">Age</th><th>Quality</th></tr></thead><tbody>${rows}</tbody></table></div>
      ${ev ? `<h4>Data-quality events</h4><ul class="dq-ev">${ev}</ul>` : ''}
      <p class="note">Checks: plausible range, frozen sensor (identical value for ${dq.frozenSec} s while pumping), spikes (median/MAD test; single spikes are replaced by the median, a step that holds 3 samples is accepted), stale data and source latency. A channel that fails range or frozen checks is not used by the model.</p>`;
  }

  renderRec(body) {
    const ui = this.ui, hub = this.hub;
    body.appendChild(h('p', { class: 'note' }, `Every live second is recorded with the measured channels and the model results (estimated BHP, ECD, recommended SBP, margins). Rows held: <b>${hub.rec.length}</b> (about 48 h max).`));
    ui.toggle(body, 'Record live data', () => hub.recording, (v) => { hub.recording = v; });
    const b = ui.btns(body);
    ui.btn(b, 'Export recording (.csv)', () => this.exportRec(), 'primary');
    ui.btn(b, 'Clear recording', () => { hub.rec = []; this.renderLive(); });
  }
  exportRec() {
    const rec = this.hub.rec;
    if (!rec.length) return this.ui.toast('Nothing recorded yet.');
    const keys = Object.keys(rec[rec.length - 1]);
    const csv = [keys.join(','), ...rec.map((r) => keys.map((k) => (k === 'wall' ? new Date(r[k]).toISOString() : isFinite(r[k]) ? (+r[k]).toFixed(3) : '')).join(','))].join('\n');
    this.ui.download(`${this.app.sim.well.name.replace(/\s+/g, '_')}_live_${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '')}.csv`, new Blob([csv], { type: 'text/csv' }));
  }

  // ---------------- live console tab ----------------
  conLive() {
    const ui = this.ui, s = () => this.app.sim, o = () => this.app.sim.out, p = $('#con-live');
    p.innerHTML = '';
    if (this.app.mode !== 'live') {
      const g = ui.grp(p, 'Live advisory mode');
      g.appendChild(h('p', { class: 'note' }, 'Connect the rig data (WITS0, Modbus, WebSocket, HTTP or a replayed log) and the same screens show the real well: the hydraulic model computes the bottom-hole pressure, ECD and the backpressure needed to hold the target from the measured flow, SBP, depth and mud weight. Simulator controls are locked while live.'));
      const b = ui.btns(g);
      ui.btn(b, 'Open data hub', () => this.ui.openModal('m-live'), 'primary');
      ui.btn(b, 'Try with demo source', () => { this.hub.cfg.type = 'demo'; this.app.setMode('live', true); });
      return;
    }
    let g = ui.grp(p, 'Bottom-hole pressure (model on live data)');
    ui.readouts(g, [
      ['Estimated BHP @TD', () => fmtU('press', o().bhp)], ['Model BHP (uncalibrated)', () => fmtU('press', o().bhpModel)],
      ['PWD measured', () => (isFinite(o().pwdMeas) ? fmtU('press', o().pwdMeas) : 'no PWD')], ['PWD bias', () => (isFinite(o().pwdBias) ? fmtU('press', o().pwdBias) : '—')],
      ['ECD @TD', () => `${fmt('dens', o().ecdBit)} ${uLabel('dens')}`], ['Shoe EMW', () => `${fmt('dens', o().shoeEmw)} ${uLabel('dens')}`],
      ['Margin to pore', () => fmtU('press', o().marginPore)], ['Margin to frac', () => fmtU('press', o().marginFrac)],
    ]);
    g = ui.grp(p, 'Backpressure advice');
    ui.ctl(g, { label: 'BHP target', kind: 'press', min: 0, max: 12000, step: 5, get: () => s().ctl.bhpSp, set: (v) => { s().ctl.bhpSp = v; } });
    ui.ctl(g, { label: 'Target ECD @TD', kind: 'dens', min: 8, max: 20, step: 0.01, get: () => s().ctl.bhpSp / (0.051948 * Math.max(1, o().tdTvd)), set: (v) => { s().ctl.bhpSp = v * 0.051948 * o().tdTvd; } });
    ui.readouts(g, [
      ['Recommended SBP', () => fmtU('press', o().sbpRec)], ['Actual SBP', () => fmtU('press', o().sbp)],
      ['Difference', () => fmtU('press', o().sbp - o().sbpRec)], ['MPD system set point', () => (isFinite(this.hub.snapshot().sbpSpExt) ? fmtU('press', this.hub.snapshot().sbpSpExt) : 'not mapped')],
    ]);
    const b = ui.btns(g);
    ui.btn(b, 'Hold current BHP', () => { s().ctl.bhpSp = Math.round(o().bhp); s().log('info', `Live: BHP target set to ${Math.round(o().bhp)} psi.`); });
    ui.btn(b, '−50 psi', () => { s().ctl.bhpSp -= 50; });
    ui.btn(b, '+50 psi', () => { s().ctl.bhpSp += 50; });
    const send = ui.btn(b, 'Send SBP set point', () => {
      const v = Math.round(o().sbpRec);
      if (!this.hub.cfg.allowWrite) return ui.toast('Sending is off. Enable it in Data hub > Connection.');
      if (!window.confirm(`Send SBP set point ${v} psi to the MPD control system?`)) return;
      const ok = this.hub.send({ type: 'setpoint', channel: 'sbp', value: v, unit: 'psi', well: s().well.name, at: new Date().toISOString() });
      s().log(ok ? 'warn' : 'info', ok ? `Live: SBP set point ${v} psi sent to the MPD system.` : 'Live: set point not sent (no WebSocket link).');
    }, 'warn');
    ui.refreshers.push(() => { send.disabled = !this.hub.cfg.allowWrite; });
    // results and two-person approvals from the bridge
    this.hub.onControlMsg = (m) => {
      if (m.type === 'approval-request') { ui.toast(`Approval needed: ${m.user} asks SBP ${m.value} ${m.unit || 'psi'}.`, 6000); s().log('warn', `Live: ${m.user} requests SBP ${m.value} ${m.unit || 'psi'}; a second supervisor must approve.`); }
      else if (m.type === 'setpoint-result') {
        const t = m.pending ? 'Set point waits for a second supervisor to approve.' : m.ok ? 'Set point written to the MPD system.' : `Set point not written: ${m.error}`;
        ui.toast(t, 5000); s().log(m.ok ? 'info' : 'warn', 'Live: ' + t);
      }
    };
    g = ui.grp(p, 'Set-point approvals (two-person rule)');
    const ap = document.createElement('div'); ap.className = 'approvals'; g.appendChild(ap);
    let apKey = '';
    ui.refreshers.push(() => {
      const list = [...(this.hub.approvals?.values() || [])].filter((a) => a.exp > Date.now());
      const lw = this.hub.lastWrite;
      const key = list.map((a) => a.id).join() + '|' + (lw ? lw.at : '');
      if (key === apKey) return; apKey = key;
      ap.textContent = '';
      if (!list.length) { const n = document.createElement('div'); n.className = 'muted'; n.textContent = 'No requests waiting.'; ap.appendChild(n); }
      for (const a of list) {
        const row = document.createElement('div'); row.className = 'approval';
        const txt = document.createElement('span'); txt.textContent = `${a.user}: SBP ${a.value} ${a.unit || 'psi'}${a.well ? ' · ' + a.well : ''}`;
        row.appendChild(txt);
        const bb = ui.btns(row);
        ui.btn(bb, 'Approve', () => { if (window.confirm(`Approve SBP ${a.value} psi requested by ${a.user}?`)) this.hub.send({ type: 'approve', id: a.id }); }, 'warn');
        ui.btn(bb, 'Reject', () => this.hub.send({ type: 'reject', id: a.id }));
        ap.appendChild(row);
      }
      if (lw) { const n = document.createElement('div'); n.className = 'muted'; n.textContent = `Last result: ${lw.pending ? 'waiting for approval' : lw.ok ? 'written' : 'not written – ' + (lw.error || '')} (${new Date(lw.at).toLocaleTimeString()})`; ap.appendChild(n); }
    });
    g = ui.grp(p, 'Flow & pit (kick / loss detection)');
    ui.readouts(g, [
      ['Flow in', () => fmtU('flow', o().qIn)], ['Flow out', () => fmtU('flow', o().flowOut)], ['Δ flow (10 s filter)', () => fmtU('flow', o().deltaFlow)],
      ['Pit gain', () => fmtU('vol', o().pitGain)], ['Pit trend', () => `${(o().pitTrend || 0).toFixed(2)} ${units.vol === 'bbl' ? 'bbl' : 'm³'}/min`.replace('m³/min', 'bbl/min')],
      ['SPP measured / model', () => `${fmt('press', o().sppMeas)} / ${fmt('press', o().sppModel)}`],
    ]);
    const lb = ui.btns(g);
    ui.btn(lb, 'Zero pit gain', () => { s().pit.refLive = s().pit.vol; s().pit.ref = s().pit.vol; });
    g = ui.grp(p, 'Data quality');
    ui.readouts(g, [['Source', () => ({ demo: 'Demo', ws: 'WebSocket', http: 'HTTP poll', replay: 'Replay' })[this.hub.cfg.type] + ' · ' + this.hub.status], ['Missing', () => this.hub.missing().join(', ') || 'none'], ['Messages', () => String(this.hub.msgCount)], ['Recording rows', () => String(this.hub.rec.length)]]);
  }

  // ---------------- import ----------------
  bindImport() {
    const drop = $('#imp-drop');
    const inp = $('#imp-file');
    inp.addEventListener('change', () => inp.files[0] && this.loadFile(inp.files[0]));
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) this.loadFile(f); });
    $('#imp-paste-go').addEventListener('click', async () => {
      const t = $('#imp-paste').value; if (!t.trim()) return;
      this.table = readDelimited('pasted', t); this.renderImport();
    });
    $('#imp-target').innerHTML = Object.entries(TARGETS).map(([k, t]) => `<option value="${k}">${t.label}</option>`).join('');
    $('#imp-target').addEventListener('change', () => this.renderImport());
  }
  setTarget(t) { $('#imp-target').value = t; this.renderImport(); }

  async loadFile(f) {
    try {
      const t = await readFile(f);
      if (t.json) {
        const j = t.json;
        if (j.well) { this.app.loadSession(j); $('#m-import').hidden = true; return this.ui.toast('Session loaded.'); }
        if (j.wells) { library.replace({ ...library.all(), ...j.wells }); $('#m-import').hidden = true; return this.ui.toast(`${Object.keys(j.wells).length} wells added to the library.`); }
        if (j.survey && j.bha) { library.put(j); this.app.restart(j); $('#m-import').hidden = true; return this.ui.toast(`Well ${j.name} loaded.`); }
        throw new Error('Unknown JSON content.');
      }
      this.table = t;
      // guess the target from headers
      const hs = t.headers.join(' ').toLowerCase();
      const tgt = /inc|azi/.test(hs) ? 'survey' : /pore|frac/.test(hs) ? 'ppfg' : /shoe/.test(hs) ? 'casings' : /time|date/.test(hs) ? 'timelog' : /len|od/.test(hs) ? 'bha' : $('#imp-target').value;
      $('#imp-target').value = tgt;
      this.renderImport();
    } catch (e) { this.ui.toast('Could not read the file: ' + e.message, 5000); }
  }

  renderImport() {
    const t = this.table, body = $('#imp-map'), tgtKey = $('#imp-target').value, tgt = TARGETS[tgtKey];
    body.innerHTML = '';
    if (!t) { body.innerHTML = '<p class="note">Choose, drop or paste a file first.</p>'; return; }
    body.appendChild(h('p', { class: 'note' }, `<b>${esc(t.name)}</b>${t.meta?.sheet ? ` · sheet ${esc(t.meta.sheet)}` : ''}${t.meta?.WELL ? ` · LAS well ${esc(t.meta.WELL)}` : ''} · ${t.rows.length} rows · ${t.headers.length} columns`));
    const opts = (sel) => `<option value="-1">—</option>` + t.headers.map((hd, i) => `<option value="${i}"${i === sel ? ' selected' : ''}>${esc(hd)}</option>`).join('');
    const choice = [];
    if (tgtKey === 'timelog') {
      const ti = t.headers.findIndex((hd) => /time|date|sec|^t$/i.test(hd));
      const f = h('div', { class: 'fields' });
      const l = h('label', { class: 'field' }, `<span>Time column</span><select>${opts(ti >= 0 ? ti : 0)}</select>`); f.appendChild(l);
      const sp = h('label', { class: 'field' }, '<span>Replay speed (×)</span><input type="number" value="10" step="any">'); f.appendChild(sp);
      body.appendChild(f);
      body.appendChild(h('p', { class: 'note' }, 'Every other column becomes a source tag named after its header. Map the tags to channels in Data hub > Channel mapping (the list of seen tags fills in as the log plays).'));
      this.applyFn = () => {
        const n = this.hub.loadReplay(t.name, t, +l.querySelector('select').value, +sp.querySelector('input').value || 10);
        if (!n) return this.ui.toast('No rows with a readable time.');
        // auto-map: header names that match channel keys / labels
        for (const m of this.hub.map) { const i = t.headers.findIndex((hd) => hd.toLowerCase().replace(/\s*\(.*\)/, '') === m.ch.toLowerCase() || hd.toLowerCase().startsWith(CH[m.ch].label.toLowerCase().slice(0, 10))); if (i >= 0) m.tag = t.headers[i]; }
        this.hub.cfg.type = 'replay'; this.hub.saveCfg();
        $('#m-import').hidden = true;
        this.app.setMode('live', true);
        this.ui.toast(`Replaying ${n} rows.`);
      };
    } else {
      const guess = guessColumns(t, tgtKey);
      const tb = h('table', { class: 't' });
      tb.innerHTML = '<thead><tr><th>Field</th><th>Column in file</th><th>Unit in file</th></tr></thead>';
      const tbody = h('tbody');
      tgt.fields.forEach((f, k) => {
        const tr = h('tr');
        const g = guess[k];
        const gu = f.kind && g >= 0 ? guessUnit(t.headers[g], f.kind) : null;
        const uo = f.kind ? Object.entries(UNIT_DEFS[f.kind]).map(([key, d]) => `<option value="${key}"${(gu || units[f.kind]) === key ? ' selected' : ''}>${d.label}</option>`).join('') : `<option>${f.unit ?? ''}</option>`;
        tr.innerHTML = `<td>${f.label}${f.opt ? ' (optional)' : ''}</td><td><select>${opts(g)}</select></td><td><select ${f.kind ? '' : 'disabled'}>${uo}</select></td>`;
        const [cs, us] = tr.querySelectorAll('select');
        choice.push({ f, cs, us });
        cs.onchange = () => preview(); us.onchange = () => preview();
        tbody.appendChild(tr);
      });
      tb.appendChild(tbody); body.appendChild(tb);
      const pv = h('div', { class: 'tscroll', style: 'max-height:30vh;margin-top:8px' }); body.appendChild(pv);
      const build = () => t.rows.map((r) => {
        const o = {};
        for (const { f, cs, us } of choice) {
          const i = +cs.value; if (i < 0) { if (!f.opt) return null; continue; }
          const raw = r[i];
          if (f.text) o[f.key] = raw; else { const v = parseFloat(String(raw).replace(/,/g, '')); if (!isFinite(v)) { if (f.opt) continue; return null; } o[f.key] = f.kind ? v / UNIT_DEFS[f.kind][us.value].f : v; }
        }
        return o;
      }).filter(Boolean);
      const preview = () => {
        const rows = build();
        pv.innerHTML = `<p class="note">${rows.length} valid rows (shown in your display units)</p><table class="t"><thead><tr>${tgt.fields.map((f) => `<th>${f.label}${f.kind ? ` (${uLabel(f.kind)})` : ''}</th>`).join('')}</tr></thead><tbody>${rows.slice(0, 40).map((r) => `<tr>${tgt.fields.map((f) => `<td class="n">${r[f.key] === undefined ? '' : f.text ? esc(r[f.key]) : f.kind ? (+toU(f.kind, r[f.key])).toFixed(3) : (+r[f.key]).toFixed(3)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      };
      preview();
      this.applyFn = () => {
        const rows = build();
        if (rows.length < 1) return this.ui.toast('No valid rows with this mapping.');
        const w = structuredClone(this.app.sim.well);
        w.source ||= {};
        if (tgtKey === 'survey') { rows.sort((a, b) => a.md - b.md); if (rows[0].md > 0) rows.unshift({ md: 0, inc: 0, azi: 0 }); w.survey = rows; w.source.survey = `Imported from ${t.name}: ${rows.length} stations.`; const st = computeSurvey(rows); void st; }
        if (tgtKey === 'ppfg') { w.ppfg = rows.sort((a, b) => a.tvd - b.tvd); w.source.ppfg = `Imported from ${t.name}: ${rows.length} points.`; }
        if (tgtKey === 'bha') { w.bha = rows.map((r) => ({ name: r.name || 'Item', od: r.od, id: r.id ?? 0, len: r.len })); w.source.bha = `Imported from ${t.name}: ${rows.length} items.`; }
        if (tgtKey === 'casings') { w.casings = rows.map((r) => ({ name: r.name || 'Casing', od: r.od, id: r.id, top: r.top ?? 0, shoe: r.shoe, grade: r.grade || '', ff: 0.2 })); w.source.casing = `Casing imported from ${t.name}.`; }
        if (tgtKey === 'openHole') { w.openHole = rows.map((r) => ({ top: r.top, bottom: r.bottom, dia: r.dia, ff: r.ff ?? 0.25 })).sort((a, b) => a.top - b.top); w.holeTD = Math.max(w.holeTD, ...w.openHole.map((o) => o.bottom)); w.bitMD = w.holeTD; }
        library.put(w);
        $('#m-import').hidden = true;
        this.app.restart(w);
        this.ui.toast(`${tgt.label}: ${rows.length} rows imported. Well restarted and saved in the library.`, 4500);
      };
    }
  }

  // ---------------- wells library ----------------
  renderWells() {
    const ui = this.ui, body = $('#wells-body'); body.innerHTML = '';
    const lib = library.all();
    const cur = this.app.sim.well.name;
    const g = ui.grp(body, `Wells in this browser (${Object.keys(lib).length})`);
    const tb = h('table', { class: 't' });
    tb.innerHTML = `<thead><tr><th>Well</th><th>Rig</th><th class="n">TD</th><th class="n">Mud</th><th>Saved</th><th></th></tr></thead><tbody>${Object.entries(lib).map(([n, e]) => `<tr data-n="${esc(n)}"><td><b>${esc(n)}</b>${n === cur ? ' <span class="chip">open</span>' : ''}</td><td>${esc(e.well.rig || '')}</td><td class="n">${fmtU('depth', e.well.holeTD)}</td><td class="n">${fmt('dens', e.well.mud?.mw)} ${uLabel('dens')}</td><td>${new Date(e.saved).toLocaleString()}</td><td><button class="btn" data-a="open">Open</button> <button class="btn" data-a="dup">Duplicate</button> <button class="btn" data-a="del">Delete</button></td></tr>`).join('') || '<tr><td colspan="6" class="muted">No wells saved yet.</td></tr>'}</tbody>`;
    tb.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const n = b.closest('tr').dataset.n, w = lib[n]?.well; if (!w) return;
      if (b.dataset.a === 'open') { this.app.restart(structuredClone(w)); $('#m-wells').hidden = true; ui.toast(`Opened ${n}.`); }
      if (b.dataset.a === 'dup') { const c = structuredClone(w); c.name = `${n} copy`; library.put(c); this.renderWells(); }
      if (b.dataset.a === 'del' && window.confirm(`Delete ${n} from this browser?`)) { library.del(n); this.renderWells(); }
    });
    g.appendChild(tb);
    const b = ui.btns(g);
    ui.btn(b, `Save current well (${esc(cur)})`, () => { library.put(this.app.sim.well); ui.toast('Saved.'); this.renderWells(); }, 'primary');
    ui.btn(b, 'New well from HUMAID 1 template', () => { const nm = window.prompt('New well name', 'NEW WELL 1'); if (!nm) return; const w = defaultWell(); w.name = nm; library.put(w); this.app.restart(w); $('#m-wells').hidden = true; ui.openModal('m-well'); });
    ui.btn(b, 'Import data file…', () => { $('#m-wells').hidden = true; ui.openModal('m-import'); });
    const g2 = ui.grp(body, 'Project file');
    g2.appendChild(h('p', { class: 'note' }, 'A project file carries every well in the library. Use it to move your work to another computer or to the desktop app.'));
    const b2 = ui.btns(g2);
    ui.btn(b2, 'Export project (.json)', () => ui.download(`HUMAID_MPD_project_${new Date().toISOString().slice(0, 10)}.json`, new Blob([JSON.stringify({ app: 'HUMAID ALAAMRI MPD', v: 1, wells: library.all() }, null, 1)], { type: 'application/json' })));
    const lf = h('label', { class: 'btn' }, 'Import project (.json)<input type="file" accept=".json" hidden>');
    lf.querySelector('input').onchange = async (e) => { try { const j = JSON.parse(await e.target.files[0].text()); if (!j.wells) throw 0; library.replace({ ...library.all(), ...j.wells }); this.renderWells(); ui.toast(`${Object.keys(j.wells).length} wells imported.`); } catch (er) { ui.toast('Not a project file.'); } };
    b2.appendChild(lf);
  }
}
