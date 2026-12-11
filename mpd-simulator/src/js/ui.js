// DOM: KPI strip, console tabs, modals, panels (drag / min / max), themes,
// units, capture, sharing and the event log.

import { imeEnvelope } from './physics.js';
import { P_NAME } from './alarms.js';
import { EXERCISES, EX } from './training.js';
import { refsHtml, reportHtml } from './report.js';
import { Hero } from './hero.js';
const ICON = (k) => `<svg class="ic" aria-hidden="true"><use href="#i-${k}"/></svg>`;
import { units, setUnit, setPreset, toU, fromU, uLabel, fmt, fmtU, UNIT_DEFS, PSI_PER_FT_PER_PPG as G } from './units.js';
import { FLUIDS } from './fluids.js';
import { defaultWell, PHASE_PLAN } from './data.js';
import { computeSurvey, deepestShoe, stringVolume, stringLayout } from './well.js';
import { refreshChartColors } from './charts.js';
import { HubUI, library } from './hub.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const h = (tag, attrs = {}, html = '') => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v); } if (html) e.innerHTML = html; return e; };
const store = {
  get(k, d) { try { const v = localStorage.getItem('humaid.mpd.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('humaid.mpd.' + k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
};

export class UI {
  constructor(app) {
    this.app = app;
    this.refreshers = [];
    this.unitRefreshers = [];
    this.hub = new HubUI(this);
  }
  get sim() { return this.app.sim; }

  toast(msg, ms = 3200) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(this._tt); this._tt = setTimeout(() => (t.hidden = true), ms);
  }

  // ------------- building blocks -------------
  grp(parent, title, extra = '') { const g = h('div', { class: 'grp' }, `<h4><span>${title}</span>${extra}</h4>`); parent.appendChild(g); return g; }

  ctl(parent, o) {
    const r = h('div', { class: 'ctl' });
    const id = 'c' + Math.random().toString(36).slice(2, 8);
    r.innerHTML = `<label for="${id}">${o.label}</label><input type="range" aria-label="${o.label}"><input type="number" id="${id}"><span class="u"></span>`;
    const [rg, nb, u] = [r.children[1], r.children[2], r.children[3]];
    const conv = (v) => (o.kind ? toU(o.kind, v) : v);
    const back = (v) => (o.kind ? fromU(o.kind, v) : v);
    const decs = () => (o.kind ? ({ depth: 0, press: units.press === 'bar' ? 1 : 0, dens: units.dens === 'ppg' ? 2 : units.dens === 'sg' ? 3 : units.dens === 'kPam' ? 2 : units.dens === 'pcf' ? 1 : 0, flow: units.flow === 'm3h' ? 1 : 0, vol: 1, speed: 0, rop: 0, weight: 1, torque: 1, dia: 3 }[o.kind] ?? 1) : (o.dec ?? 0));
    const setRange = () => { rg.min = o.min; rg.max = o.max; rg.step = o.step || 1; u.textContent = o.kind ? uLabel(o.kind) : (o.unit || ''); nb.step = Math.pow(10, -decs()); };
    setRange();
    rg.addEventListener('input', () => { o.set(+rg.value); nb.value = conv(+rg.value).toFixed(decs()); });
    const commit = () => { const v = back(+nb.value); if (isFinite(v)) { const c = Math.max(o.min, Math.min(o.max, v)); o.set(c); } };
    nb.addEventListener('change', commit);
    nb.addEventListener('keydown', (e) => { if (e.key === 'Enter') { commit(); nb.blur(); } });
    const refresh = () => { const v = o.get(); if (document.activeElement !== rg) rg.value = v; if (document.activeElement !== nb) nb.value = conv(v).toFixed(decs()); };
    refresh();
    this.refreshers.push(refresh);
    this.unitRefreshers.push(() => { setRange(); refresh(); });
    parent.appendChild(r);
    return r;
  }

  seg(parent, opts, get, set, label) {
    const w = h('div', { class: 'seg', role: 'group', 'aria-label': label || '' });
    for (const op of opts) {
      const b = h('button', { type: 'button' }, op.label);
      b.addEventListener('click', () => { set(op.v); refresh(); });
      b.dataset.v = op.v; w.appendChild(b);
    }
    const refresh = () => { const v = get(); for (const b of w.children) b.classList.toggle('on', String(v) === b.dataset.v); };
    refresh(); this.refreshers.push(refresh);
    parent.appendChild(w); return w;
  }

  btn(parent, label, fn, cls = '') { const b = h('button', { class: 'btn ' + cls, type: 'button' }, label); b.addEventListener('click', fn); parent.appendChild(b); return b; }
  btns(parent) { const d = h('div', { class: 'row-btns' }); parent.appendChild(d); return d; }

  readouts(parent, list) {
    const d = h('div', { class: 'readouts' });
    const els = list.map(([k]) => { const r = h('div', { class: 'ro' }, `<span>${k}</span><span>—</span>`); d.appendChild(r); return r.lastChild; });
    this.refreshers.push(() => list.forEach(([, f], i) => { try { els[i].textContent = f(); } catch (e) { els[i].textContent = '—'; } }));
    parent.appendChild(d); return d;
  }

  toggle(parent, label, get, set) {
    const r = h('div', { class: 'toggle-row' }, `<span>${label}</span><label class="switch"><input type="checkbox" aria-label="${label}"><span></span></label>`);
    const cb = r.querySelector('input');
    cb.addEventListener('change', () => set(cb.checked));
    this.refreshers.push(() => { cb.checked = !!get(); });
    parent.appendChild(r); return r;
  }

  field(parent, label, kind, get, set, opts = {}) {
    const f = h('label', { class: 'field' }, `<span>${label}${kind ? ` (<i class="ul"></i>)` : opts.unit ? ` (${opts.unit})` : ''}</span><input type="${opts.text ? 'text' : 'number'}" step="any">`);
    const inp = f.querySelector('input');
    const show = () => { if (document.activeElement === inp) return; const v = get(); inp.value = opts.text ? v : kind ? +toU(kind, v).toFixed(opts.dec ?? 3) : v; const ul = f.querySelector('.ul'); if (ul) ul.textContent = uLabel(kind); };
    inp.addEventListener('change', () => { const v = opts.text ? inp.value : kind ? fromU(kind, +inp.value) : +inp.value; if (opts.text || isFinite(v)) set(v); });
    show(); (opts.live ? this.refreshers : this.unitRefreshers).push(show);
    parent.appendChild(f); return f;
  }

  // ------------- init -------------
  init() {
    refreshChartColors();
    this.applySavedPrefs();
    this.hero = new Hero(this.app, $('#hero'));
    this.buildKpis();
    this.buildConsole();
    this.bindTop();
    this.bindPanels();
    this.bindModals();
    this.buildUnits();
    this.buildTheme();
    this.buildShare();
    this.buildHelp();
    this.hub.init();
    $('#imp-apply').addEventListener('click', () => (this.hub.applyFn ? this.hub.applyFn() : this.toast('Load a file first.')));
    this.sim.on('event', (e) => this.addLog(e));
    this.sim.on('alarm', (k, lvl) => this.beep(lvl));
    this.sim.events.forEach((e) => this.addLog(e));
  }

  rebindSim() {
    this.sim.on('event', (e) => this.addLog(e));
    this.sim.on('alarm', (k, lvl) => this.beep(lvl));
    $('#log').innerHTML = '';
    this.sim.events.forEach((e) => this.addLog(e));
    $('#well-name').value = this.sim.well.name;
    $('#foot-well').textContent = this.sim.well.name;
  }

  applySavedPrefs() {
    const u = store.get('units', null); if (u) Object.assign(units, u);
    const th = store.get('theme', 'controlroom'); document.documentElement.dataset.theme = th;
    const fc = store.get('font', null); if (fc) document.documentElement.style.setProperty('--ink', fc);
    const lay = store.get('layoutPreset', 'balanced'); $('#workspace').dataset.layout = lay;
    this.muted = store.get('muted', false);
    this.markMute();
  }

  // ------------- KPI strip -------------
  buildKpis() {
    const s = () => this.sim, o = () => this.sim.out;
    this.kpis = [
      { k: 'BHP @TD', v: () => fmt('press', o().bhp), u: () => uLabel('press'), s: () => (s().ctl.mode === 'CBHP' ? `set ${fmt('press', s().ctl.bhpSp)}` : `PWD ${fmt('press', o().pBit)} @bit`), st: () => (o().marginPore < 0 || o().marginFrac < 0 ? 'crit' : ''), g: () => { const v = o().bhp, a = v - o().marginPore, b = v + o().marginFrac; return { lo: a - 300, hi: b + 300, a, b, v }; } },
      { k: 'ECD @TD', v: () => fmt('dens', o().ecdBit), u: () => uLabel('dens'), s: () => `MW ${fmt('dens', s().well.mud.mw)} · shoe ${fmt('dens', o().shoeEmw)}`, dens: true },
      { k: 'SBP', v: () => fmt('press', o().sbp), u: () => uLabel('press'), s: () => (s().ctl.mode === 'MANUAL' ? 'manual choke' : `set ${fmt('press', o().sbpSp)}`), st: () => (o().sbp > 1200 ? 'warn' : ''), g: () => { const L = s().well.ime?.sbpLimit || 1500; return { lo: 0, hi: L, a: 0, b: 0.8 * L, v: o().sbp }; } },
      { k: 'SPP', v: () => fmt('press', o().spp), u: () => uLabel('press'), s: () => `AFP ${fmt('press', o().afp)}` },
      { k: 'Flow in', v: () => fmt('flow', o().qIn), u: () => uLabel('flow'), s: () => `${Math.round(o().spm)} spm · BP ${fmt('flow', o().qBp)}` },
      { k: 'Flow out', v: () => fmt('flow', o().flowOut), u: () => uLabel('flow'), s: () => `Coriolis${s().faults.coriolisFail ? ' FROZEN' : ''}` },
      { k: 'Δ Flow', v: () => (o().deltaFlow > 0 ? '+' : '') + fmt('flow', o().deltaFlow), u: () => uLabel('flow'), s: () => (o().deltaFlow > 15 ? 'possible influx' : o().deltaFlow < -15 ? 'possible losses' : 'balanced'), st: () => (Math.abs(o().deltaFlow) > 15 ? 'crit' : Math.abs(o().deltaFlow) > 8 ? 'warn' : ''), g: () => ({ lo: -40, hi: 40, a: -8, b: 8, v: o().deltaFlow }) },
      { k: 'Pit gain', v: () => (o().pitGain > 0 ? '+' : '') + fmt('vol', o().pitGain), u: () => uLabel('vol'), s: () => `active ${fmt('vol', s().pit.vol)}`, st: () => (Math.abs(o().pitGain) > 10 ? 'crit' : Math.abs(o().pitGain) > 5 ? 'warn' : ''), g: () => ({ lo: -20, hi: 20, a: -5, b: 5, v: o().pitGain }) },
      { k: 'Choke', v: () => o().choke.toFixed(1), u: () => '%', s: () => s().ctl.mode, st: () => (s().alarms.chokeSat ? 'warn' : ''), g: () => ({ lo: 0, hi: 100, a: 10, b: 90, v: o().choke }) },
      { k: 'Bit MD / TVD', v: () => fmt('depth', s().bitMD), u: () => uLabel('depth'), s: () => `TVD ${fmt('depth', o().bitTvd)} · TD ${fmt('depth', s().well.holeTD)}` },
      { k: 'Window', v: () => (o().marginPore >= 0 ? '+' : '') + fmt('press', o().marginPore), u: () => uLabel('press'), s: () => `to frac ${fmt('press', o().marginFrac)}`, st: () => (o().marginPore < 0 || o().marginFrac < 0 ? 'crit' : o().marginPore < 50 || o().marginFrac < 50 ? 'warn' : '') },
      { k: 'ROP', v: () => fmt('rop', o().rop), u: () => uLabel('rop'), s: () => `${Math.round(o().rpm)} rpm · WOB ${fmt('weight', o().wob)}` },
      { k: 'Torque', v: () => fmt('torque', o().torque), u: () => uLabel('torque'), s: () => `hookload ${fmt('weight', o().hookload)} ${uLabel('weight')}` },
      { k: 'Gas in hole', v: () => fmt('vol', o().gasInHole, 1), u: () => uLabel('vol'), s: () => (o().gasRate > 0.01 ? `at surface ${o().gasRate.toFixed(2)} bbl/min` : `influx ${fmt('flow', o().qInflux)}`), st: () => (o().gasInHole > 0.05 ? 'crit' : '') },
    ];
    const root = $('#kpis'); root.innerHTML = '';
    for (const k of this.kpis) {
      const el = h('div', { class: 'kpi' }, `<div class="k"><span>${k.k}</span>${k.dens ? '<select class="unit-sel" aria-label="ECD unit"></select>' : ''}</div><div><span class="v">—</span><span class="u"></span></div><div class="s"></div>${k.g ? '<div class="rng" aria-hidden="true"><i class="band"></i><i class="ptr"></i></div>' : ''}`);
      k.el = el; k.vEl = el.querySelector('.v'); k.uEl = el.querySelector('.u'); k.sEl = el.querySelector('.s');
      if (k.g) { k.bandEl = el.querySelector('.band'); k.ptrEl = el.querySelector('.ptr'); el.title = 'Moving analog indicator: shaded band = normal range, marker = current value'; }
      if (k.dens) {
        const sel = el.querySelector('select');
        sel.innerHTML = Object.entries(UNIT_DEFS.dens).map(([key, d]) => `<option value="${key}">${d.label}</option>`).join('');
        sel.value = units.dens;
        sel.addEventListener('change', () => { setUnit('dens', sel.value); });
        this.unitRefreshers.push(() => { sel.value = units.dens; });
      }
      root.appendChild(el);
    }
  }

  updateKpis() {
    try { this.hero?.draw(); } catch (e) { /* hero waits for data */ }
    for (const k of this.kpis) {
      try {
        k.vEl.textContent = k.v(); k.uEl.textContent = k.u(); k.sEl.textContent = k.s();
        const st = k.st ? k.st() : '';
        k.el.classList.toggle('st-crit', st === 'crit'); k.el.classList.toggle('st-warn', st === 'warn');
        if (k.g) {
          const g = k.g(), span = g.hi - g.lo || 1, pc = (x) => Math.max(0, Math.min(100, ((x - g.lo) / span) * 100));
          k.bandEl.style.left = pc(g.a) + '%'; k.bandEl.style.width = (pc(g.b) - pc(g.a)) + '%';
          k.ptrEl.style.left = pc(g.v) + '%'; k.ptrEl.classList.toggle('out', g.v < g.a || g.v > g.b);
        }
      } catch (e) { /* value unavailable */ }
    }
    // ISA-18.2 annunciation: unacknowledged alarms (active or returned to
    // normal) by priority; acknowledged active alarms stay in the summary.
    const am = this.sim.am, ban = $('#alarm-banner');
    const un = am ? am.unacked() : [];
    const key = un.map((a) => a.key + am.state(a)).join();
    if (key !== this.banKey) {
      this.banKey = key;
      if (!un.length) { ban.hidden = true; ban.innerHTML = ''; }
      else {
        ban.hidden = false;
        ban.innerHTML = un.slice(0, 6).map((a) => `<span class="al p${a.p} ${am.state(a) === 'RTNUN' ? 'rtn' : ''}" title="${esc(am.info(a.key).action || '')}"><b>P${a.p}</b> ${esc(a.msg)}${am.state(a) === 'RTNUN' ? ' <i>(cleared)</i>' : ''} <button class="btn mini" data-ack="${a.key}">Ack</button></span>`).join('')
          + (un.length > 6 ? `<span class="al">+${un.length - 6} more</span>` : '') + '<button class="btn ack" id="btn-ack">Acknowledge all</button><button class="btn" id="btn-alsum">Alarm summary</button>';
        ban.querySelectorAll('[data-ack]').forEach((b) => { b.onclick = () => { am.ack(b.dataset.ack, this.app.session?.email || 'operator'); this.banKey = ''; this.renderLog(); }; });
        $('#btn-ack').onclick = () => { am.ackAll(this.app.session?.email || 'operator'); this.banKey = ''; this.renderLog(); };
        $('#btn-alsum').onclick = () => { const b = document.querySelector('#log-filter [data-lv="summary"]'); b?.click(); document.getElementById('p-log')?.scrollIntoView({ block: 'nearest' }); };
      }
    }
    if (this.logFilter === 'summary' && (this.sumTick = (this.sumTick || 0) + 1) % 10 === 0) this.renderLog();
  }

  // ------------- console -------------
  buildConsole() {
    this.refreshers = this.refreshers.filter((f) => f.kpiOnly);
    this.unitRefreshers = [];
    for (const id of ['live', 'mpd', 'drill', 'trip', 'cement', 'kill', 'tests', 'faults', 'plan', 'ime']) $(`#con-${id}`).innerHTML = '';
    this.hub.conLive();
    this.conMpd(); this.conDrill(); this.conTrip(); this.conCement(); this.conKill(); this.conTests(); this.conFaults(); this.conPlan(); this.conIme();
    // kpi unit refresh
    this.unitRefreshers.push(() => this.app.charts.forEach((c) => c.renderLegend()));
  }

  conMpd() {
    const s = () => this.sim, p = $('#con-mpd');
    let g = this.grp(p, 'Control mode');
    this.seg(g, [{ v: 'CBHP', label: 'Auto CBHP' }, { v: 'SBP', label: 'Auto SBP' }, { v: 'MANUAL', label: 'Manual choke' }, { v: 'SHUTIN', label: 'Shut-in' }], () => s().ctl.mode, (v) => {
      const c = s().ctl;
      if (v === 'CBHP' && c.mode !== 'CBHP') c.bhpSp = Math.round(s().out.bhp);
      if (v === 'SBP' && c.mode !== 'SBP') c.sbpSp = Math.round(s().out.sbp);
      if (v === 'MANUAL') c.manual = Math.round(c.pos);
      if (v === 'SHUTIN') { s().shutIn(); return; }
      c.mode = v; c.integ = 0; s().log('info', `Choke control mode: ${v}.`);
    }, 'Control mode');
    g.appendChild(h('p', { class: 'note' }, 'Auto CBHP holds bottom-hole pressure at hole TD by adjusting the choke (model feed-forward + PI). Auto SBP holds surface backpressure. Shut-in closes the choke with pumps off.'));
    g = this.grp(p, 'Set points');
    this.ctl(g, { label: 'BHP target', kind: 'press', min: 0, max: 9000, step: 5, get: () => s().ctl.bhpSp, set: (v) => { s().ctl.bhpSp = v; } });
    this.ctl(g, { label: 'SBP target', kind: 'press', min: 0, max: 1500, step: 5, get: () => s().ctl.sbpSp, set: (v) => { s().ctl.sbpSp = v; } });
    this.ctl(g, { label: 'Manual choke', unit: '%', min: 0, max: 100, step: 0.5, dec: 1, get: () => s().ctl.manual, set: (v) => { s().ctl.manual = v; } });
    this.ctl(g, { label: 'Target ECD @TD', kind: 'dens', min: 8, max: 20, step: 0.01, get: () => s().ctl.bhpSp / (G * Math.max(1, s().out.tdTvd)), set: (v) => { s().ctl.bhpSp = v * G * s().out.tdTvd; } });
    let b = this.btns(g);
    this.btn(b, 'Hold current BHP', () => { s().ctl.mode = 'CBHP'; s().ctl.bhpSp = Math.round(s().out.bhp); s().log('info', `BHP held at ${Math.round(s().out.bhp)} psi.`); });
    this.btn(b, '−50 psi', () => { s().ctl.bhpSp -= 50; });
    this.btn(b, '+50 psi', () => { s().ctl.bhpSp += 50; });
    g = this.grp(p, 'Pumps');
    this.ctl(g, { label: 'Rig pumps', kind: 'flow', min: 0, max: 1200, step: 5, get: () => s().pump.sp, set: (v) => { s().pump.sp = v; } });
    this.ctl(g, { label: 'Pump ramp', unit: 'gpm/s', min: 2, max: 120, step: 1, get: () => s().well.pumps.ramp, set: (v) => { s().well.pumps.ramp = v; } });
    this.toggle(g, 'Backpressure pump automatic (keeps choke flow on connections)', () => s().pump.bpAuto, (v) => { s().pump.bpAuto = v; });
    this.ctl(g, { label: 'BP pump (manual)', kind: 'flow', min: 0, max: 400, step: 5, get: () => s().pump.bpSp, set: (v) => { s().pump.bpAuto = false; s().pump.bpSp = v; } });
    this.ctl(g, { label: 'Min choke flow', kind: 'flow', min: 0, max: 400, step: 5, get: () => s().pump.bpMinChokeFlow, set: (v) => { s().pump.bpMinChokeFlow = v; } });
    b = this.btns(g);
    this.btn(b, 'Pumps off', () => { s().pump.sp = 0; });
    this.btn(b, 'Pumps to 650', () => { s().pump.sp = 650; });
    this.btn(b, 'Automated connection', () => s().startConnection(), 'primary');
    this.btn(b, 'Zero pit gain', () => { s().pit.ref = s().pit.vol; });
    g = this.grp(p, 'Controller tuning');
    this.ctl(g, { label: 'Gain Kp', unit: '%/psi', min: 0, max: 0.3, step: 0.005, dec: 3, get: () => s().ctl.kp, set: (v) => { s().ctl.kp = v; } });
    this.ctl(g, { label: 'Integral Ki', unit: '%/psi·s', min: 0, max: 0.2, step: 0.005, dec: 3, get: () => s().ctl.ki, set: (v) => { s().ctl.ki = v; } });
    this.ctl(g, { label: 'Actuator speed', unit: '%/s', min: 1, max: 40, step: 1, get: () => s().ctl.rate, set: (v) => { s().ctl.rate = v; } });
    this.ctl(g, { label: 'Minimum SBP', kind: 'press', min: 0, max: 300, step: 5, get: () => s().ctl.minSbp, set: (v) => { s().ctl.minSbp = v; } });
    this.toggle(g, 'Automatic influx response (+50 psi steps)', () => s().ctl.autoKick, (v) => { s().ctl.autoKick = v; });
    g = this.grp(p, 'Hydraulics');
    this.readouts(g, [
      ['Annular friction', () => fmtU('press', s().out.afp)], ['Annular hydrostatic', () => fmtU('press', s().out.hydro)],
      ['PWD @bit', () => fmtU('press', s().out.pBit)], ['ECD @bit', () => `${fmt('dens', s().out.ecdAtBit)} ${uLabel('dens')}`],
      ['Shoe EMW', () => `${fmt('dens', s().out.shoeEmw)} ${uLabel('dens')}`], ['Choke flow', () => fmtU('flow', s().out.qChoke)],
      ['Flow regime @BHA', () => s().out.regime], ['Ann. velocity', () => `${fmt('speed', s().out.vAnn)} ${uLabel('speed')}`],
      ['Annulus volume', () => fmtU('vol', s().out.annVol)], ['String volume', () => fmtU('vol', s().out.pipeVol)],
    ]);
  }

  conDrill() {
    const s = () => this.sim, p = $('#con-drill');
    let g = this.grp(p, 'Rotary & drilling parameters');
    this.ctl(g, { label: 'Top drive RPM', unit: 'rpm', min: 0, max: 250, step: 1, get: () => s().drill.rpm, set: (v) => { s().drill.rpm = v; } });
    this.ctl(g, { label: 'Weight on bit', kind: 'weight', min: 0, max: 60, step: 0.5, get: () => s().drill.wob, set: (v) => { s().drill.wob = v; } });
    this.ctl(g, { label: 'ROP target', kind: 'rop', min: 0, max: 250, step: 1, get: () => s().drill.ropSp, set: (v) => { s().drill.ropSp = v; } });
    this.ctl(g, { label: 'Flow rate', kind: 'flow', min: 0, max: 1200, step: 5, get: () => s().pump.sp, set: (v) => { s().pump.sp = v; } });
    this.seg(g, [{ v: 'true', label: 'On bottom' }, { v: 'false', label: 'Off bottom' }], () => String(s().drill.onBottom), (v) => s().goOnBottom(v === 'true'), 'Bit status');
    let b = this.btns(g);
    this.btn(b, 'Slide (0 rpm)', () => { s().drill.rpm = 0; s().log('info', 'Sliding with the motor.'); });
    this.btn(b, 'Rotary (120 rpm)', () => { s().drill.rpm = 120; });
    this.btn(b, 'Ream (150 rpm, off bottom)', () => { s().drill.rpm = 150; s().goOnBottom(false); });
    this.btn(b, 'Connection', () => s().startConnection(), 'primary');
    g = this.grp(p, 'Drilling readouts');
    this.readouts(g, [
      ['ROP (actual)', () => `${fmt('rop', s().drill.rop)} ${uLabel('rop')}`], ['Surface torque', () => fmtU('torque', s().drill.torque)],
      ['Hookload', () => fmtU('weight', s().drill.hookload)], ['Bit speed', () => `${Math.round(s().drill.rpm + s().drill.motorRpm)} rpm`],
      ['Motor Δp', () => fmtU('press', s().out.motorDp)], ['Bit Δp', () => fmtU('press', s().out.bitDp)],
      ['Cuttings in annulus', () => `${(s().cuttings.ca * 100).toFixed(2)} % vol`], ['Transport ratio', () => `${(s().out.rt * 100).toFixed(0)} %`],
      ['Hole TD', () => fmtU('depth', s().well.holeTD)], ['Stand drilled', () => fmtU('depth', 93 - s().drill.standPos)],
    ]);
    g.appendChild(h('p', { class: 'note' }, 'Cuttings loading follows (ROP·D²)/(1471·Q) divided by the transport ratio and lags by the annular circulation time. Torque and hookload are indicative only.'));
  }

  conTrip() {
    const s = () => this.sim, p = $('#con-trip');
    let g = this.grp(p, 'Tripping (POOH / RIH)');
    this.ctl(g, { label: 'Trip speed', kind: 'speed', min: 0, max: 200, step: 1, get: () => s().trip.speed, set: (v) => { s().trip.speed = v; } });
    this.seg(g, [{ v: '-1', label: '▲ POOH' }, { v: '0', label: '■ Stop' }, { v: '1', label: '▼ RIH' }], () => String(s().trip.dir), (v) => {
      if (+v && !s().trip.dir) { this.tripStart = { md: s().bitMD, pit: s().pit.vol }; }
      s().setTrip(+v);
    }, 'Pipe movement');
    this.toggle(g, 'Closed end (float valve) – affects surge/swab and fill', () => s().trip.closedEnd, (v) => { s().trip.closedEnd = v; });
    this.ctl(g, { label: 'Flow while tripping', kind: 'flow', min: 0, max: 800, step: 5, get: () => s().pump.sp, set: (v) => { s().pump.sp = v; } });
    const b = this.btns(g);
    this.btn(b, 'Start trip sheet here', () => { this.tripStart = { md: s().bitMD, pit: s().pit.vol }; this.toast('Trip sheet reference set.'); });
    g = this.grp(p, 'Trip sheet');
    const disp = () => {
      if (!this.tripStart) return null;
      const dmd = s().bitMD - this.tripStart.md;
      const od = 5.5, id = 4.778;
      const per = (s().trip.closedEnd ? od * od : od * od - id * id) / 1029.4;
      return { dmd, calc: dmd * per, act: s().pit.vol - this.tripStart.pit };
    };
    this.readouts(g, [
      ['Bit depth', () => fmtU('depth', s().bitMD)], ['Pipe moved', () => (disp() ? fmtU('depth', disp().dmd) : 'set reference')],
      ['Calc. displacement', () => (disp() ? fmtU('vol', disp().calc) : '—')], ['Actual pit change', () => (disp() ? fmtU('vol', disp().act) : '—')],
      ['Discrepancy', () => (disp() ? fmtU('vol', disp().act - disp().calc) : '—')], ['BHP @TD', () => fmtU('press', s().out.bhp)],
      ['Surge/swab compensation', () => (s().ctl.mode === 'CBHP' ? `SBP ${fmt('press', s().out.sbp)} ${uLabel('press')}` : 'MPD not in CBHP')],
      ['Hookload', () => fmtU('weight', s().drill.hookload)],
    ]);
    g.appendChild(h('p', { class: 'note' }, 'RIH: the actual pit change should equal the calculated displacement. POOH: the hole takes the same volume. A difference points to an influx (POOH gaining) or losses (RIH losing).'));
    g = this.grp(p, 'Run casing');
    const cs = this.casingSpec ||= { name: '9-5/8" Intermediate', od: 9.625, id: 8.681, nextBit: 8.5 };
    const f = h('div', { class: 'fields' }); g.appendChild(f);
    this.field(f, 'Casing name', null, () => cs.name, (v) => { cs.name = v; }, { text: true });
    this.field(f, 'OD', 'dia', () => cs.od, (v) => { cs.od = v; });
    this.field(f, 'ID', 'dia', () => cs.id, (v) => { cs.id = v; });
    this.field(f, 'Next bit size', 'dia', () => cs.nextBit, (v) => { cs.nextBit = v; });
    const b2 = this.btns(g);
    this.btn(b2, 'Start casing run', () => { s().startCasingRun(cs); s().trip.speed = Math.min(s().trip.speed || 40, 60); this.app.twin?.buildWell?.(); });
    this.btn(b2, '▼ RIH casing', () => { if (!s().stringOverride) return this.toast('Start the casing run first.'); s().setTrip(1); });
    this.btn(b2, 'Land casing here', () => s().landCasing(), 'primary');
    this.btn(b2, 'Finish phase (after cement)', () => s().finishCasingPhase(cs.nextBit));
    this.readouts(g, [['String', () => (s().stringOverride ? s().stringOverride.name : 'drillstring')], ['Shoe / bit depth', () => fmtU('depth', s().bitMD)], ['Deepest shoe', () => { const d = deepestShoe(s().well); return d ? fmtU('depth', d.shoe) : '—'; }], ['Landed', () => (s().casingLanded ? 'yes – cement next' : 'no')]]);
  }

  conCement() {
    const s = () => this.sim, p = $('#con-cement');
    const prog = this.cmtProg ||= [
      { f: 'spacer', dens: 13.0, vol: 50 }, { f: 'lead', dens: 13.5, vol: 150 }, { f: 'tail', dens: 15.8, vol: 80 }, { f: 'disp', dens: 12.165, vol: 400 },
    ];
    this.cmtRate ||= 420;
    let g = this.grp(p, 'Cement program');
    const tbl = h('table', { class: 't' }, `<thead><tr><th>Fluid</th><th class="n">Density (<span class="ud"></span>)</th><th class="n">Volume (<span class="uv"></span>)</th></tr></thead><tbody></tbody>`);
    g.appendChild(tbl);
    const body = tbl.querySelector('tbody');
    const draw = () => {
      tbl.querySelector('.ud').textContent = uLabel('dens'); tbl.querySelector('.uv').textContent = uLabel('vol');
      body.innerHTML = '';
      prog.forEach((r) => {
        const tr = h('tr', {}, `<td><i class="sw" style="display:inline-block;width:10px;height:10px;background:${FLUIDS[r.f].color};margin-right:6px"></i>${FLUIDS[r.f].name}</td><td><input type="number" step="any" value="${toU('dens', r.dens).toFixed(2)}"></td><td><input type="number" step="any" value="${toU('vol', r.vol).toFixed(1)}"></td>`);
        const [d, v] = tr.querySelectorAll('input');
        d.addEventListener('change', () => { r.dens = fromU('dens', +d.value); });
        v.addEventListener('change', () => { r.vol = fromU('vol', +v.value); });
        body.appendChild(tr);
      });
    };
    draw(); this.unitRefreshers.push(draw);
    this.ctl(g, { label: 'Pump rate', kind: 'flow', min: 50, max: 900, step: 5, get: () => this.cmtRate, set: (v) => { this.cmtRate = v; } });
    let b = this.btns(g);
    this.btn(b, 'Auto displacement volume', () => {
      const lay = stringLayout(s().well, s().bitMD, s().stringOverride);
      const shoeTrack = s().stringOverride ? (s().stringOverride.id ** 2 / 1029.4) * 80 : 0;
      prog[3].vol = Math.max(0, stringVolume(lay) - shoeTrack - prog.slice(0, 3).reduce((a, r) => a + 0, 0));
      prog[3].dens = s().well.mud.mw; draw(); this.toast(`Displacement set to ${fmtU('vol', prog[3].vol)} (string volume less 80 ft shoe track).`);
    });
    this.btn(b, 'Start WITH MPD', () => { const q = prog.map((x) => ({ ...x })); q.rate = this.cmtRate; s().startCement(q, true); }, 'primary');
    this.btn(b, 'Start conventional (no MPD)', () => { const q = prog.map((x) => ({ ...x })); q.rate = this.cmtRate; s().startCement(q, false); });
    this.btn(b, 'Stop pumps', () => { s().pump.sp = 0; if (s().proc?.kind === 'cement') { s().proc = null; s().suction = { f: 'mud', dens: s().well.mud.mw }; s().log('warn', 'Cement job aborted.'); } });
    g.appendChild(h('p', { class: 'note' }, 'With MPD the controller lowers SBP as heavy slurry enters the annulus so BHP stays flat. Conventionally the choke stays open and the full hydrostatic of the cement column reaches the shoe. Run casing first (Trip & casing tab) or cement through the drillstring as a plug.'));
    g = this.grp(p, 'Job status');
    this.readouts(g, [
      ['Pumping', () => (s().proc?.kind === 'cement' ? FLUIDS[s().proc.queue[0]?.f]?.name || 'done' : 'idle')],
      ['Pumped', () => (s().proc?.kind === 'cement' ? fmtU('vol', s().proc.pumped) : '—')],
      ['Top of cement', () => { const t = s().topOfCement(); return t === null ? 'not in annulus' : fmtU('depth', t); }],
      ['U-tube (pipe − annulus)', () => fmtU('press', s().out.uTube)], ['Shoe EMW', () => `${fmt('dens', s().out.shoeEmw)} ${uLabel('dens')}`],
      ['Frac at shoe', () => `${fmt('dens', s().out.shoeFrac / (G * Math.max(1, s().out.shoeTvd)))} ${uLabel('dens')}`],
      ['BHP @TD', () => fmtU('press', s().out.bhp)], ['SBP', () => fmtU('press', s().out.sbp)],
    ]);
  }

  conKill() {
    const s = () => this.sim, p = $('#con-kill');
    const ks = this.ks ||= { sidpp: 0, sicp: 0, pit: 0, scrP: 520, scrQ: 250 };
    let g = this.grp(p, 'Shut in');
    let b = this.btns(g);
    this.btn(b, 'Shut in on MPD choke', () => s().shutIn(), 'danger');
    this.btn(b, 'Take readings', () => {
      const r = s().shutInReadings; if (!r) return this.toast('Wait for the shut-in pressures to stabilise (about 30 s of sim time with no influx).');
      Object.assign(ks, { sidpp: r.sidpp, sicp: r.sicp, pit: r.pitGain }); this.refreshers.forEach((f) => f());
    });
    this.btn(b, 'Record SCR now', () => { ks.scrP = s().out.spp - s().out.sbp; ks.scrQ = s().pump.q; this.toast(`SCR recorded: ${fmtU('press', ks.scrP)} at ${fmtU('flow', ks.scrQ)}.`); });
    this.btn(b, 'Reopen (Auto CBHP)', () => { s().ctl.mode = 'CBHP'; s().ctl.bhpSp = Math.round(s().out.bhp); s().proc = null; s().log('info', 'Well reopened on auto CBHP.'); });
    this.readouts(g, [['SICP (live)', () => fmtU('press', s().out.sbp)], ['SIDPP (live)', () => fmtU('press', Math.max(0, s().out.pBit - s().out.pipeHydro))], ['Pit gain', () => fmtU('vol', s().out.pitGain)], ['Influx rate', () => fmtU('flow', s().out.qInflux)]]);
    g = this.grp(p, 'Kill sheet');
    const f = h('div', { class: 'fields' }); g.appendChild(f);
    this.field(f, 'SIDPP', 'press', () => ks.sidpp, (v) => { ks.sidpp = v; }, { dec: 0, live: true });
    this.field(f, 'SICP', 'press', () => ks.sicp, (v) => { ks.sicp = v; }, { dec: 0, live: true });
    this.field(f, 'Pit gain', 'vol', () => ks.pit, (v) => { ks.pit = v; }, { dec: 1, live: true });
    this.field(f, 'SCR pressure', 'press', () => ks.scrP, (v) => { ks.scrP = v; }, { dec: 0, live: true });
    this.field(f, 'SCR rate', 'flow', () => ks.scrQ, (v) => { ks.scrQ = v; }, { dec: 0, live: true });
    const calc = () => s().killSheet({ sidpp: ks.sidpp, sicp: ks.sicp, scrP: ks.scrP, scrQ: ks.scrQ, mw: s().well.mud.mw, tvd: s().out.tdTvd, md: s().well.holeTD });
    this.readouts(g, [
      ['Kill mud weight', () => `${fmt('dens', calc().kmw)} ${uLabel('dens')}`], ['ICP', () => fmtU('press', calc().icp)], ['FCP', () => fmtU('press', calc().fcp)],
      ['Strokes to bit', () => Math.round(calc().strokesToBit).toLocaleString('en-US')], ['Strokes bit → surface', () => Math.round(calc().strokesAnn).toLocaleString('en-US')],
      ['Time to bit', () => `${Math.round(calc().timeToBit)} min`], ['Influx gradient', () => { const c = calc(); const len = ks.pit / Math.max(0.05, (s().well.bitSize ** 2 - 8 ** 2) / 1029.4); const gr = s().well.mud.mw * G - (ks.sicp - ks.sidpp) / Math.max(1, len); return `${gr.toFixed(3)} psi/ft${gr < 0.25 ? ' (gas)' : gr < 0.35 ? ' (oil/mixed)' : ' (water)'}`; }],
    ]);
    const sch = h('div', { class: 'tscroll' }); g.appendChild(sch);
    this.refreshers.push(() => { const c = calc(); sch.innerHTML = `<table class="t"><thead><tr><th class="n">Strokes</th><th class="n">Drillpipe pressure (${uLabel('press')})</th></tr></thead><tbody>${c.sched.map((r) => `<tr><td class="n">${r.stk.toLocaleString('en-US')}</td><td class="n">${fmt('press', r.p)}</td></tr>`).join('')}</tbody></table>`; });
    b = this.btns(g);
    this.btn(b, "Driller's method", () => s().startKill('drillers', calc().kmw, ks.scrQ), 'primary');
    this.btn(b, 'Wait & Weight', () => s().startKill('ww', calc().kmw, ks.scrQ), 'primary');
    g.appendChild(h('p', { class: 'note' }, 'With MPD the kill runs on the choke in Auto CBHP: BHP is held just above formation pressure while the influx circulates out (Driller\'s) or while kill mud displaces the well (Wait & Weight). Gas expands and accelerates near surface, watch flow out and the MGS.'));
    g = this.grp(p, 'Practice');
    b = this.btns(g);
    this.btn(b, 'Take a kick now (+1.8 ppg zone)', () => { s().faults.kickExcess = 1.8; s().ctl.autoKick = false; s().log('warn', 'Scenario: drilling into an over-pressured zone (+1.8 ppg). Automatic response off.'); }, 'warn');
  }

  conTests() {
    const s = () => this.sim, p = $('#con-tests');
    const ft = this.ft ||= { type: 'FIT', target: 14.0, step: 50, hold: 20 };
    let g = this.grp(p, 'FIT / LOT / dynamic LOT with MPD');
    this.seg(g, [{ v: 'FIT', label: 'FIT' }, { v: 'LOT', label: 'LOT / DLOT' }], () => ft.type, (v) => { ft.type = v; }, 'Test type');
    this.ctl(g, { label: 'Target EMW @shoe', kind: 'dens', min: 9, max: 20, step: 0.05, get: () => ft.target, set: (v) => { ft.target = v; } });
    this.ctl(g, { label: 'SBP step', kind: 'press', min: 10, max: 200, step: 5, get: () => ft.step, set: (v) => { ft.step = v; } });
    this.ctl(g, { label: 'Hold per step', unit: 's', min: 5, max: 120, step: 1, get: () => ft.hold, set: (v) => { ft.hold = v; } });
    let b = this.btns(g);
    this.btn(b, 'Start automated test', () => s().startFit(ft.type, ft.type === 'FIT' ? ft.target : 99, ft.step, ft.hold), 'primary');
    this.btn(b, 'Abort', () => { if (s().proc?.kind === 'fit') s().endFit('Test aborted by operator.'); });
    const res = h('div'); g.appendChild(res);
    this.refreshers.push(() => {
      const pr = s().proc?.kind === 'fit' ? s().proc : null;
      const r = pr ? { rows: pr.rows, msg: `Running · step ${pr.rows.length + 1} · SBP set ${fmtU('press', s().ctl.sbpSp)}` } : s().fitResult;
      if (!r) { res.innerHTML = '<p class="note">Pumps stop, the controller steps SBP and records shoe EMW until the target (FIT) or the first losses (LOT) are reached.</p>'; return; }
      res.innerHTML = `<p class="note src">${esc(r.msg)}</p><div class="tscroll"><table class="t"><thead><tr><th class="n">Step</th><th class="n">SBP (${uLabel('press')})</th><th class="n">Shoe EMW (${uLabel('dens')})</th><th class="n">Loss (${uLabel('flow')})</th></tr></thead><tbody>${r.rows.map((x, i) => `<tr><td class="n">${i + 1}</td><td class="n">${fmt('press', x.sbp)}</td><td class="n">${fmt('dens', x.shoeEmw)}</td><td class="n">${fmt('flow', x.loss)}</td></tr>`).join('')}</tbody></table></div>`;
    });
    g = this.grp(p, 'MPD friction fingerprint');
    const fp = this.fp ||= { rates: '200, 350, 500, 650, 800', hold: 40 };
    const f = h('div', { class: 'fields' }); g.appendChild(f);
    this.field(f, `Flow steps (${uLabel('flow')})`, null, () => fp.rates, (v) => { fp.rates = v; }, { text: true });
    this.field(f, 'Hold per step', null, () => fp.hold, (v) => { fp.hold = v; }, { unit: 's' });
    b = this.btns(g);
    this.btn(b, 'Run fingerprint', () => { const r = fp.rates.split(/[ ,;]+/).map(Number).filter((x) => x > 0).map((x) => fromU('flow', x)); if (!r.length) return this.toast('Enter flow steps.'); s().startFingerprint(r, fp.hold); }, 'primary');
    this.btn(b, 'Export CSV', () => { const rows = s().fingerprint; if (!rows) return this.toast('Run a fingerprint first.'); this.download('fingerprint.csv', new Blob([['flow_gpm,sbp_psi,bhp_psi,afp_psi,spp_psi,ecd_ppg', ...rows.map((r) => [r.q, r.sbp, r.bhp, r.afp, r.spp, r.ecd].map((v) => v.toFixed(2)).join(','))].join('\n')], { type: 'text/csv' })); });
    const fpv = h('div'); g.appendChild(fpv);
    this.refreshers.push(() => {
      const rows = s().fingerprint || (s().proc?.kind === 'fp' ? s().proc.rows : null);
      if (!rows || !rows.length) { fpv.innerHTML = '<p class="note">Steps the rig pumps through each rate in Auto CBHP and records SBP, annular friction (AFP), SPP and ECD: the baseline used to spot changes in hole condition.</p>'; return; }
      const W = 320, H = 140, L = 44, B = 22, T = 10, R = 10;
      const qs = rows.map((r) => r.q), as = rows.map((r) => r.afp), ss = rows.map((r) => r.sbp);
      const q0 = 0, q1 = Math.max(...qs) * 1.1, a1 = Math.max(...as, ...ss) * 1.15 || 1;
      const X = (q) => L + ((q - q0) / (q1 - q0)) * (W - L - R), Y = (v) => T + (1 - v / a1) * (H - T - B);
      const line = (arr, c) => `<polyline fill="none" stroke="var(${c})" stroke-width="2" points="${rows.map((r, i) => `${X(r.q)},${Y(arr[i])}`).join(' ')}"/>` + rows.map((r, i) => `<circle cx="${X(r.q)}" cy="${Y(arr[i])}" r="4" fill="var(${c})" stroke="var(--chart-bg)" stroke-width="2"><title>${fmtU('flow', r.q)}: ${fmtU('press', arr[i])}</title></circle>`).join('');
      fpv.innerHTML = `<svg class="mini-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><text x="${L}" y="${H - 4}" fill="var(--muted)" font-size="10">flow (${uLabel('flow')})</text><text x="4" y="12" fill="var(--muted)" font-size="10">${uLabel('press')}</text>${line(as, '--s1')}${line(ss, '--s2')}<text x="${W - 120}" y="16" fill="var(--s1)" font-size="10">AFP</text><text x="${W - 80}" y="16" fill="var(--s2)" font-size="10">SBP</text></svg>
        <div class="tscroll"><table class="t"><thead><tr><th class="n">Flow</th><th class="n">SBP</th><th class="n">AFP</th><th class="n">SPP</th><th class="n">ECD</th></tr></thead><tbody>${rows.map((r) => `<tr><td class="n">${fmt('flow', r.q)}</td><td class="n">${fmt('press', r.sbp)}</td><td class="n">${fmt('press', r.afp)}</td><td class="n">${fmt('press', r.spp)}</td><td class="n">${fmt('dens', r.ecd)}</td></tr>`).join('')}</tbody></table></div>`;
    });
  }

  // Influx Management Envelope (Culen et al. 2016, API RP 92M operations
  // matrix) and the model-estimation readouts (Kalman, CUSUM, PVT).
  conIme() {
    const s = () => this.sim, o = () => this.sim.out, p = $('#con-ime');
    let g = this.grp(p, 'Influx Management Envelope');
    g.appendChild(h('p', { class: 'note' }, 'Largest gas influx that can be circulated out through the MPD choke without the peak surface pressure passing the SBP limit or the shoe passing its fracture pressure, for the SBP needed to stop the influx. Single-bubble, ideal-gas model: plan with margin and confirm with the well-control plan.'));
    const ime = () => (s().well.ime ||= { sbpLimit: 1200, gasGrad: 0.1, vLimit: 20 });
    this.ctl(g, { label: 'SBP limit (RCD / equipment)', kind: 'press', min: 200, max: 3000, step: 25, get: () => ime().sbpLimit, set: (v) => { ime().sbpLimit = v; } });
    this.ctl(g, { label: 'Planned max influx (MGS / procedure)', kind: 'vol', min: 1, max: 100, step: 0.5, get: () => ime().vLimit ?? 20, set: (v) => { ime().vLimit = v; } });
    this.ctl(g, { label: 'Gas gradient', unit: 'psi/ft', min: 0.02, max: 0.3, step: 0.01, dec: 2, get: () => ime().gasGrad, set: (v) => { ime().gasGrad = v; } });
    const box = h('div', { class: 'ime-box' }); g.appendChild(box);
    let key = '';
    this.refreshers.push(() => {
      const geo = s().imeGeometry(); if (!geo) return;
      const cur = o().ime || { V: 0, sbp: o().sbp, zone: 'green' };
      const k = [Math.round(geo.tvd), Math.round(geo.shoeTvd), geo.mw.toFixed(2), geo.sbpLimit, geo.gasGrad, geo.vLimit, Math.round(geo.shoeFrac), cur.V.toFixed(1), Math.round(cur.sbp), cur.zone, (cur.vmax ?? -1).toFixed(1), uLabel('press')].join();
      if (k === key) return; key = k;
      const env = imeEnvelope(geo, 30);
      const W = 340, H = 200, L = 46, B = 36, T = 12, Rr = 12;
      const vTop = Math.max(5, Math.min(500, Math.max(...env.map((e) => e.vmax)) * 1.1), cur.V * 1.3);
      const X = (sbp) => L + (sbp / geo.sbpLimit) * (W - L - Rr), Y = (v) => T + (1 - Math.min(v, vTop) / vTop) * (H - T - B);
      const pts = env.map((e) => `${X(e.sbp)},${Y(e.vmax)}`).join(' ');
      const half = env.map((e) => `${X(Math.min(e.sbp, 0.8 * geo.sbpLimit))},${Y(e.vmax * 0.5)}`).join(' ');
      const zc = { green: 'var(--ok, #2fbf9b)', amber: 'var(--warn, #d9a441)', red: 'var(--crit, #e5484d)' }[cur.zone];
      const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => `<text x="${X(f * geo.sbpLimit)}" y="${H - 20}" fill="var(--muted)" font-size="10" text-anchor="middle">${fmt('press', f * geo.sbpLimit)}</text>`).join('')
        + [0, 0.5, 1].map((f) => `<text x="${L - 6}" y="${Y(f * vTop) + 3}" fill="var(--muted)" font-size="10" text-anchor="end">${(f * vTop).toFixed(0)}</text>`).join('');
      box.innerHTML = `<svg class="mini-svg ime-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Influx management envelope">
        <polygon points="${X(0)},${Y(0)} ${pts} ${X(geo.sbpLimit)},${Y(0)}" fill="var(--warn, #d9a441)" fill-opacity="0.14"/>
        <polygon points="${X(0)},${Y(0)} ${half} ${X(0.8 * geo.sbpLimit)},${Y(0)}" fill="var(--ok, #2fbf9b)" fill-opacity="0.16"/>
        <polyline points="${pts}" fill="none" stroke="var(--warn, #d9a441)" stroke-width="2"/>
        <line x1="${L}" y1="${Y(0)}" x2="${W - Rr}" y2="${Y(0)}" stroke="var(--grid, #33495a)"/><line x1="${L}" y1="${T}" x2="${L}" y2="${Y(0)}" stroke="var(--grid, #33495a)"/>
        ${ticks}<text x="${W / 2}" y="${H - 3}" fill="var(--muted)" font-size="10" text-anchor="middle">SBP to stop influx (${uLabel('press')})</text>
        <text x="10" y="${T + 4}" fill="var(--muted)" font-size="10">bbl</text>
        <circle cx="${X(Math.min(cur.sbp, geo.sbpLimit))}" cy="${Y(cur.V)}" r="6" fill="${zc}" stroke="var(--chart-bg, #0b131b)" stroke-width="2"><title>Now: ${cur.V.toFixed(1)} bbl at ${fmtU('press', cur.sbp)}</title></circle>
      </svg>
      <div class="ime-legend"><span class="sw g"></span>Manage with MPD <span class="sw a"></span>Caution: plan the response <span class="sw r"></span>Outside: shut in / well control</div>
      <p class="note"><b>Now:</b> ${cur.V.toFixed(1)} bbl at ${fmtU('press', cur.sbp)} · zone <b style="color:${zc}">${cur.zone.toUpperCase()}</b> · max influx at this SBP ${cur.vmax !== undefined ? cur.vmax.toFixed(1) : '—'} bbl · shoe ${fmt('press', geo.shoeFrac)} ${uLabel('press')} fracture.</p>`;
    });
    g = this.grp(p, 'Model calibration (Kalman filter)');
    this.readouts(g, [
      ['Annular friction multiplier', () => (o().fricMult ?? 1).toFixed(3)], ['String friction multiplier', () => (o().fricMultStr ?? 1).toFixed(3)],
      ['BHP with calibrated friction', () => (isFinite(o().bhpKalman) ? fmtU('press', o().bhpKalman) : '—')], ['BHP uncertainty (±2σ)', () => (isFinite(o().bhpSigma) ? '± ' + fmtU('press', 2 * o().bhpSigma) : 'needs PWD')],
    ]);
    g.appendChild(h('p', { class: 'note' }, 'Estimates how much the real friction differs from the model: from PWD for the annulus, from standpipe pressure for the string. Values far from 1 point to hole cleaning, rheology or data issues.'));
    g = this.grp(p, 'Early detection (CUSUM)');
    this.readouts(g, [
      ['Δflow baseline', () => (isFinite(o().dqBase) ? fmtU('flow', o().dqBase) : 'learning…')],
      ['Influx statistic', () => `${(o().cusumUp ?? 0).toFixed(1)} / ${o().cusumH ?? 6}`], ['Loss statistic', () => `${(o().cusumDn ?? 0).toFixed(1)} / ${o().cusumH ?? 6}`],
    ]);
    g.appendChild(h('p', { class: 'note' }, 'Accumulates small, persistent shifts of flow-out minus flow-in away from its learned baseline: warns earlier than a fixed 15 gpm threshold. Paused while pump rate changes (connections, ramps).'));
    g = this.grp(p, 'Downhole mud density (PVT)');
    const pvt = () => (s().well.mud.pvt ||= { on: true, cp: 1 / 145000, ct: 2.8e-4 }), th = () => (s().well.thermal ||= { surfT: 80, grad: 1.5, mudInT: 100, circFactor: 0.7 });
    this.seg(g, [{ v: true, label: 'PVT on' }, { v: false, label: 'Off (constant density)' }], () => pvt().on, (v) => { pvt().on = v; }, 'PVT');
    this.ctl(g, { label: 'Compressibility', unit: '1e-6/psi', min: 1, max: 15, step: 0.1, dec: 1, get: () => pvt().cp * 1e6, set: (v) => { pvt().cp = v / 1e6; } });
    this.ctl(g, { label: 'Thermal expansion', unit: '1e-4/°F', min: 0.5, max: 6, step: 0.1, dec: 1, get: () => pvt().ct * 1e4, set: (v) => { pvt().ct = v / 1e4; } });
    this.ctl(g, { label: 'Geothermal gradient', unit: '°F/100ft', min: 0.5, max: 3, step: 0.05, dec: 2, get: () => th().grad, set: (v) => { th().grad = v; } });
    this.ctl(g, { label: 'Mud inlet temperature', unit: '°F', min: 40, max: 200, step: 1, get: () => th().mudInT, set: (v) => { th().mudInT = v; } });
    this.readouts(g, [['Temperature @TD', () => `${(s().profile?.[s().profile.length - 1]?.T ?? NaN).toFixed(0)} °F`], ['Mud density @TD', () => `${fmt('dens', s().profile?.[s().profile.length - 1]?.dens ?? NaN)} ${uLabel('dens')}`]]);
    g.appendChild(h('p', { class: 'note' }, 'Density downhole = surface density × exp(compressibility × pressure − expansion × (temperature − inlet temperature)). Defaults are typical: enter the mud laboratory PVT data.'));
  }

  conFaults() {
    const s = () => this.sim, p = $('#con-faults');
    this.conTraining(p);
    let g = this.grp(p, 'Scenarios');
    const b = this.btns(g);
    const sc = (label, fn, cls) => this.btn(b, label, () => { fn(); s().log('warn', `Scenario: ${label}.`); }, cls);
    sc('Kick while drilling (+1.2 ppg)', () => { s().faults.kickExcess = 1.2; s().ctl.autoKick = true; }, 'warn');
    sc('Large kick, manual response (+2.0 ppg)', () => { s().faults.kickExcess = 2.0; s().ctl.autoKick = false; }, 'warn');
    sc('Losses at the shoe (−1.3 ppg frac)', () => { s().faults.lossDrop = 1.3; });
    sc('Rig pump trip', () => { s().faults.pumpTrip = true; });
    sc('Choke plugging (60 %)', () => { s().faults.chokePlug = 0.6; });
    sc('Choke washout (+80 %)', () => { s().faults.chokeWash = 0.8; });
    sc('RCD seal leak', () => { s().faults.rcdLeak = 6; });
    sc('Connection with BP pump failed', () => { s().faults.bpFail = true; s().startConnection(); });
    this.btn(b, 'Reset all faults', () => { Object.assign(s().faults, { pumpTrip: false, bpFail: false, chokePlug: 0, chokeWash: 0, chokeStuck: false, rcdLeak: 0, coriolisFail: false, kickExcess: 0, lossDrop: 0, pwdFail: false }); s().log('info', 'All faults cleared.'); }, 'primary');
    g = this.grp(p, 'Fault injection');
    this.toggle(g, 'Rig pumps tripped', () => s().faults.pumpTrip, (v) => { s().faults.pumpTrip = v; });
    this.toggle(g, 'Backpressure pump failed', () => s().faults.bpFail, (v) => { s().faults.bpFail = v; });
    this.toggle(g, 'Choke actuator stuck', () => s().faults.chokeStuck, (v) => { s().faults.chokeStuck = v; });
    this.toggle(g, 'Coriolis meter frozen', () => s().faults.coriolisFail, (v) => { s().faults.coriolisFail = v; });
    this.toggle(g, 'PWD signal lost', () => s().faults.pwdFail, (v) => { s().faults.pwdFail = v; });
    this.ctl(g, { label: 'Choke plugging', unit: '%', min: 0, max: 0.9, step: 0.01, dec: 2, get: () => s().faults.chokePlug, set: (v) => { s().faults.chokePlug = v; } });
    this.ctl(g, { label: 'Choke washout', unit: '×', min: 0, max: 2, step: 0.05, dec: 2, get: () => s().faults.chokeWash, set: (v) => { s().faults.chokeWash = v; } });
    this.ctl(g, { label: 'RCD leak', unit: 'k', min: 0, max: 20, step: 0.5, dec: 1, get: () => s().faults.rcdLeak, set: (v) => { s().faults.rcdLeak = v; } });
    this.ctl(g, { label: 'Kick zone excess', kind: 'dens', min: 0, max: 3, step: 0.05, get: () => s().faults.kickExcess, set: (v) => { s().faults.kickExcess = v; } });
    this.ctl(g, { label: 'Frac reduction', kind: 'dens', min: 0, max: 3, step: 0.05, get: () => s().faults.lossDrop, set: (v) => { s().faults.lossDrop = v; } });
    g.appendChild(h('p', { class: 'note' }, 'Density sliders are increments: the kick zone adds to pore pressure below the kick-zone top (Well setup > General); frac reduction lowers the fracture gradient everywhere in open hole.'));
  }

  conTraining(p) {
    const tr = this.app.trainer, g = this.grp(p, 'Training exercises (scored)');
    this.trSel ||= EXERCISES[0].id;
    const sel = h('select', { 'aria-label': 'Exercise' }, EXERCISES.map((e) => `<option value="${e.id}">${esc(e.title)}</option>`).join(''));
    sel.value = this.trSel; g.appendChild(sel);
    const brief = h('p', { class: 'note' }); g.appendChild(brief);
    const st = h('p', { class: 'note tr-status' }); g.appendChild(st);
    const out = h('div', { class: 'tr-result' }); g.appendChild(out);
    const show = () => { const e = EX[this.trSel]; brief.textContent = `${e.brief} Duration ${Math.round(e.duration / 60)} min of simulated time.`; };
    sel.onchange = () => { this.trSel = sel.value; show(); }; show();
    const b = this.btns(g);
    this.btn(b, 'Start exercise', () => { if (this.app.mode === 'live') return this.toast('Training runs in simulator mode only.'); tr.start(this.sim, this.trSel, this.app.session?.email || ''); out.innerHTML = ''; this.toast('Exercise started. The clock runs in simulated time.'); }, 'primary');
    this.btn(b, 'Finish and score now', () => { const r = tr.finish(this.sim); if (r) this.onTrainingDone(r); });
    this.btn(b, 'Stop without score', () => tr.abort(this.sim));
    this.btn(b, 'Export results (.csv)', () => {
      if (!tr.history.length) return this.toast('No results yet.');
      const rows = ['date,exercise,trainee,well,score,grade,details', ...tr.history.map((r) => [r.at, r.title, r.who, r.well, r.score, r.grade, r.items.map((i) => `${i.name}: ${i.value} ${i.unit} (${i.points}/${i.max})`).join(' | ')].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))];
      this.download('mpd_training_results.csv', new Blob([rows.join('\n')], { type: 'text/csv' }));
    });
    this.trOut = out;
    if (tr.last) this.onTrainingDone(tr.last, true);
    this.refreshers.push(() => {
      const r = tr.run;
      if (!r) { st.textContent = tr.history.length ? `Results stored: ${tr.history.length}.` : 'No exercise running.'; return; }
      const e = EX[r.id], el = this.sim.t - r.t0;
      st.textContent = `Running: ${e.title} · ${Math.floor(el / 60)}:${String(Math.floor(el % 60)).padStart(2, '0')} of ${Math.round(e.duration / 60)} min · ${r.onsetT === null ? 'waiting for the event' : r.actT === null ? 'event started: respond' : 'response recorded'}`;
    });
  }
  onTrainingDone(r, quiet) {
    if (!quiet) this.toast(`${r.title}: ${r.score}/100 (${r.grade})`);
    if (!this.trOut) return;
    this.trOut.innerHTML = `<table class="t"><thead><tr><th>${esc(r.title)}</th><th class="n">Result</th><th class="n">Points</th></tr></thead><tbody>${r.items.map((i) => `<tr><td>${esc(i.name)}</td><td class="n">${esc(i.value)} ${esc(i.unit)}</td><td class="n">${i.points}/${i.max}</td></tr>`).join('')}<tr><th>Total</th><td></td><th class="n">${r.score}/100 · ${r.grade}</th></tr></tbody></table>`;
  }
  openReport() {
    const html = reportHtml(this.app, this.app.session?.email || '');
    this.reportDoc = html;
    $('#rep-frame').srcdoc = html;
    $('#m-report').hidden = false;
  }

  conPlan() {
    const s = () => this.sim, p = $('#con-plan');
    const g = this.grp(p, 'Next-phase drilling & casing plan');
    g.appendChild(h('p', { class: 'note' }, 'Sample plan for the following hole sections. Loading a phase rebuilds the well: the casing is set, the new hole section starts below its shoe and the mud weight changes. Values are editable samples.'));
    for (const ph of PHASE_PLAN) {
      const c = h('div', { class: 'phase-card' });
      c.innerHTML = `<b>${esc(ph.name)}</b><span class="muted">${esc(ph.note)}</span><div class="fields"></div>`;
      const f = c.querySelector('.fields');
      this.field(f, 'Bit', 'dia', () => ph.bit, (v) => { ph.bit = v; });
      this.field(f, 'Section TD', 'depth', () => ph.td, (v) => { ph.td = v; }, { dec: 0 });
      this.field(f, 'Mud weight', 'dens', () => ph.mw, (v) => { ph.mw = v; }, { dec: 2 });
      if (ph.casing) this.field(f, `${ph.casing.name} shoe`, 'depth', () => ph.casing.shoe, (v) => { ph.casing.shoe = v; }, { dec: 0 });
      const b = this.btns(c);
      this.btn(b, ph.key === 'p12' ? 'Reload current section' : 'Load this phase', () => this.loadPhase(ph), 'primary');
      this.refreshers.push(() => c.classList.toggle('cur', Math.abs(s().well.bitSize - ph.bit) < 0.01));
      g.appendChild(c);
    }
    const g2 = this.grp(p, 'Suggested next modules for this simulator');
    g2.appendChild(h('ul', { class: 'note' }, ['Wellbore temperature model with mud density/rheology corrections (HPHT)', 'Gas solubility in oil-base mud: delayed break-out near surface', 'Torque & drag with soft-string friction factors from the survey', 'Real-time PWD/surface data import (WITSML or CSV replay) to compare with the model', 'Managed pressure tripping schedule generator (SBP vs bit depth)'].map((x) => `<li>${x}</li>`).join('')));
  }

  loadPhase(ph) {
    const w = structuredClone(this.sim.well);
    if (ph.key === 'p12') { this.app.restart(defaultWell()); return; }
    if (ph.casing && !w.casings.some((c) => Math.abs(c.od - ph.casing.od) < 0.01)) {
      w.casings.push({ name: ph.casing.name, od: ph.casing.od, id: ph.casing.id, top: ph.casing.top || 0, shoe: ph.casing.shoe, ff: 0.2, cementTop: Math.max(0, ph.casing.shoe - 1500) });
    }
    const shoe = deepestShoe(w).shoe;
    w.bitSize = ph.bit;
    w.openHole = w.openHole.filter((o) => o.bottom <= shoe + 5).concat([{ top: shoe, bottom: shoe + 60, dia: ph.bit, ff: 0.25 }]);
    w.holeTD = shoe + 60; w.bitMD = w.holeTD;
    w.mud = { ...w.mud, mw: ph.mw, name: `OBM ${ph.mw.toFixed(1)} ppg` };
    w.bha = w.bha.map((c, i) => (i === 0 ? { ...c, name: `${ph.bit}" PDC bit`, od: ph.bit } : c.od > ph.bit - 1 ? { ...c, od: Math.min(c.od, ph.bit * 0.78) } : c));
    if (w.survey[w.survey.length - 1].md < w.holeTD) { const l = w.survey[w.survey.length - 1]; w.survey.push({ md: Math.max(ph.td, w.holeTD), inc: l.inc, azi: l.azi }); }
    w.source.phase = `Phase loaded: ${ph.name} (sample values).`;
    this.app.restart(w);
    this.toast(`${ph.name} loaded. Drill ahead to ${fmtU('depth', ph.td)}.`);
  }

  // ------------- top bar -------------
  bindTop() {
    const run = $('#btn-run');
    run.addEventListener('click', () => this.app.togglePause());
    $$('.btn.speed').forEach((b) => b.addEventListener('click', () => { this.app.speed = +b.dataset.speed; this.markSpeed(); }));
    this.markSpeed();
    const wn = $('#well-name');
    wn.addEventListener('change', () => { const v = wn.value.trim() || 'HUMAID 1'; this.sim.well.name = v; document.title = `${v} · HUMAID ALAAMRI MPD Simulator`; $('#foot-well').textContent = v; $$('.wname').forEach((e) => (e.textContent = v)); this.sim.log('info', `Well renamed to ${v}.`); });
    wn.addEventListener('keydown', (e) => { if (e.key === 'Enter') wn.blur(); });
    $('#btn-menu').addEventListener('click', (e) => { e.stopPropagation(); const m = $('#menus'); m.classList.toggle('open'); $('#btn-menu').setAttribute('aria-expanded', m.classList.contains('open')); });
    const closeGroups = (except) => $$('.mgroup').forEach((g) => { if (g !== except) { g.classList.remove('open'); g.querySelector('.mtrig').setAttribute('aria-expanded', 'false'); } });
    $$('.mgroup .mtrig').forEach((t) => t.addEventListener('click', (e) => { e.stopPropagation(); const g = t.parentElement; closeGroups(g); g.classList.toggle('open'); t.setAttribute('aria-expanded', g.classList.contains('open')); }));
    document.addEventListener('click', (e) => {
      if (e.target.closest('.mgroup .mtrig')) return;
      closeGroups();
      if (!e.target.closest('#menus, #btn-menu') || e.target.closest('#menus .mi:not(#btn-layout), #btn-mute, #btn-lang, #btn-account')) $('#menus').classList.toggle('open', false);
    });
    $('#btn-cmd').addEventListener('click', () => this.openCmd());
    $('#btn-wall').addEventListener('click', () => this.setWall(true));
    $('#btn-wall-exit').addEventListener('click', () => this.setWall(false));
    $$('[data-role]').forEach((b) => b.addEventListener('click', () => this.setRole(b.dataset.role)));
    this.markRole(store.get('role', ''));
    $('#btn-layout').addEventListener('click', (e) => { e.stopPropagation(); $('#layout-menu').hidden = !$('#layout-menu').hidden; });
    document.addEventListener('click', (e) => { if (!e.target.closest('#layout-menu')) $('#layout-menu').hidden = true; });
    $$('#layout-menu [data-layout]').forEach((b) => b.addEventListener('click', () => { $('#workspace').dataset.layout = b.dataset.layout; store.set('layoutPreset', b.dataset.layout); }));
    $('#btn-reset-layout').addEventListener('click', () => { store.set('panels', null); location.hash = ''; this.resetPanels(); });
    $('#btn-mute').addEventListener('click', () => { this.muted = !this.muted; store.set('muted', this.muted); this.markMute(); });
    $('#btn-snap').addEventListener('click', () => this.snapshot());
    $('#btn-report').addEventListener('click', () => this.openReport());
    $('#rep-print').addEventListener('click', () => { try { $('#rep-frame').contentWindow.print(); } catch (e) { this.toast('Download the HTML and print it from the browser.'); } });
    $('#rep-dl').addEventListener('click', () => this.download(`${this.sim.well.name.replace(/\s+/g, '_')}_shift_report_${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '')}.html`, new Blob([this.reportDoc || ''], { type: 'text/html' })));
    $('#btn-rec').addEventListener('click', () => this.toggleRecord());
    $$('#log-filter button').forEach((b) => b.addEventListener('click', () => { $$('#log-filter button').forEach((x) => x.classList.toggle('on', x === b)); this.logFilter = b.dataset.lv; this.renderLog(); }));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { $$('.modal').forEach((m) => (m.hidden = true)); $$('.panel.max').forEach((p) => p.classList.remove('max')); }
      if (e.code === 'Space' && !e.target.closest('input, textarea, select, button')) { e.preventDefault(); this.app.togglePause(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); this.openCmd(); }
      if (e.key.toLowerCase() === 'w' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest('input, textarea, select, [contenteditable]') && $('#cmdk').hidden) this.setWall(!document.body.classList.contains('wall'));
      if (e.key === 'Escape' && document.body.classList.contains('wall')) this.setWall(false);
    });
  }
  // control-room wall: pressure window, readings, pressure and flow tracks and
  // the alarm log, large enough to read across the room
  setWall(on) {
    document.body.classList.toggle('wall', on);
    $('#btn-wall-exit').hidden = !on;
    try {
      if (on && document.fullscreenEnabled && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
      if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    } catch (e) { /* fullscreen not allowed here */ }
    if (on) this.toast('Control-room wall. Press W or Esc to leave.');
  }
  // role layouts: arrange panels and the console for the person at the screen
  setRole(r) {
    const R = { supervisor: ['balanced', 'mpd'], driller: ['twin', 'drill'], trainee: ['console', 'faults'] }[r];
    if (!R) return;
    $('#workspace').dataset.layout = R[0]; store.set('layoutPreset', R[0]);
    $(`[data-con="${R[1]}"]`)?.click();
    store.set('role', r); this.markRole(r);
    this.toast({ supervisor: 'Layout for the MPD supervisor: pressures and MPD console.', driller: 'Layout for the driller: rig view and drilling console.', trainee: 'Layout for training: scored exercises and scenarios.' }[r]);
  }
  markRole(r) { $$('[data-role]').forEach((b) => { b.classList.toggle('on', b.dataset.role === r); b.setAttribute('aria-checked', String(b.dataset.role === r)); }); }
  markMute() { const b = $('#btn-mute'); b.classList.toggle('muted', !!this.muted); b.setAttribute('aria-pressed', String(!!this.muted)); b.title = this.muted ? 'Alarm sound off' : 'Alarm sound on'; }

  // ------------- command palette (Ctrl/Cmd + K) -------------
  cmdItems() {
    const seen = new Set(), out = [];
    const add = (el, group) => {
      const label = (el.querySelector('span')?.textContent || el.textContent || '').replace(/\s+/g, ' ').trim();
      if (!label || seen.has(group + label)) return; seen.add(group + label); out.push({ el, label, group });
    };
    $$('#menus .mi').forEach((b) => add(b, b.closest('.mgroup').querySelector('.mtrig span').textContent));
    $$('[data-con]').forEach((b) => add(b, 'Console'));
    $$('#vis-tabs [data-vis]').forEach((b) => add(b, 'Views'));
    $$('#con-faults button').forEach((b) => add(b, 'Scenarios'));
    $$('#mode-switch button').forEach((b) => add(b, 'Mode'));
    $$('.btn.speed').forEach((b) => add(b, 'Speed'));
    ['#btn-run', '#btn-lang', '#btn-mute', '#btn-ack', '#btn-alsum'].forEach((id) => { const b = $(id); if (b && b.offsetParent !== null || id === '#btn-lang') b && add(b, 'Actions'); });
    return out;
  }
  openCmd() {
    const box = $('#cmdk'), q = $('#cmdk-q'), list = $('#cmdk-list');
    const items = this.cmdItems(); let sel = 0, shown = [];
    const render = () => {
      const words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
      shown = items.filter((i) => words.every((w) => (i.label + ' ' + i.group).toLowerCase().includes(w))).slice(0, 12);
      sel = Math.min(sel, Math.max(0, shown.length - 1));
      list.innerHTML = shown.length ? shown.map((i, k) => `<li role="option" aria-selected="${k === sel}" data-k="${k}"><span>${esc(i.label)}</span><small>${esc(i.group)}</small></li>`).join('') : '<li class="none">No matching command</li>';
    };
    const run = (i) => { if (!i) return; close(); const g = i.el.closest('.mgroup'); if (g) g.classList.remove('open'); i.el.click(); };
    const close = () => { box.hidden = true; q.onkeydown = q.oninput = null; };
    q.oninput = () => { sel = 0; render(); };
    q.onkeydown = (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(shown.length - 1, sel + 1); render(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); render(); }
      else if (e.key === 'Enter') { e.preventDefault(); run(shown[sel]); }
      else if (e.key === 'Escape') close();
    };
    list.onclick = (e) => { const li = e.target.closest('[data-k]'); if (li) run(shown[+li.dataset.k]); };
    box.onclick = (e) => { if (e.target === box) close(); };
    q.value = ''; render(); box.hidden = false; q.focus();
  }
  markSpeed() { $$('.btn.speed').forEach((b) => b.classList.toggle('on', +b.dataset.speed === this.app.speed)); }

  tickClock() {
    const d = new Date();
    const p2 = (n) => String(n).padStart(2, '0');
    $('#clock-date').textContent = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
    $('#clock-time').textContent = `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
    const t = Math.floor(this.sim.t);
    $('#sim-time').textContent = `${p2(Math.floor(t / 3600))}:${p2(Math.floor((t % 3600) / 60))}:${p2(t % 60)}`;
    const run = $('#btn-run');
    if (run.dataset.st !== String(this.app.running)) { run.dataset.st = String(this.app.running); run.innerHTML = this.app.running ? `${ICON('pause')}<span>Pause</span>` : `${ICON('play')}<span>Run</span>`; }
    run.classList.toggle('primary', this.app.running);
  }

  // ------------- panels -------------
  bindPanels() {
    this.defaultOrder = $$('.col').map((c) => $$('.panel', c).map((p) => p.id));
    const saved = store.get('panels', null);
    if (saved) this.applyOrder(saved);
    let dragging = null;
    $$('.panel').forEach((p) => {
      const grip = p.querySelector('.grip'), head = p.querySelector('.ph');
      grip.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse') { p.draggable = true; return; }
        // finger / pen: move the panel with pointer events (HTML drag-and-drop is unreliable on touch)
        e.preventDefault(); grip.setPointerCapture(e.pointerId);
        p.classList.add('dragging');
        const clear = () => { $$('.drop-before').forEach((x) => x.classList.toggle('drop-before', false)); $$('.col').forEach((c) => c.classList.toggle('drop-target', false)); };
        const target = (x, y) => { const col = document.elementsFromPoint(x, y).map((el) => el.closest('.col')).find(Boolean); if (!col) return null; return { col, after: $$('.panel:not(.dragging)', col).find((q) => y < q.getBoundingClientRect().top + q.offsetHeight / 2) }; };
        const move = (ev) => { const t = target(ev.clientX, ev.clientY); clear(); if (t) t.col.classList.add('drop-target'); if (t?.after) t.after.classList.add('drop-before'); };
        const up = (ev) => {
          grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', up);
          const t = target(ev.clientX, ev.clientY);
          if (t && ev.type === 'pointerup') { if (t.after) t.col.insertBefore(p, t.after); else t.col.appendChild(p); }
          p.classList.toggle('dragging', false); clear();
          if (t) this.saveOrder();
        };
        grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up);
      });
      head.addEventListener('dblclick', (e) => { if (!e.target.closest('button, select, input, nav')) p.classList.toggle('max'); });
      p.addEventListener('dragstart', (e) => { dragging = p; p.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', p.id); } catch (er) { /* ignore */ } });
      p.addEventListener('dragend', () => { p.classList.remove('dragging'); p.draggable = false; dragging = null; $$('.drop-before').forEach((x) => x.classList.remove('drop-before')); $$('.col').forEach((c) => c.classList.remove('drop-target')); this.saveOrder(); });
      p.querySelector('.pmin').addEventListener('click', () => p.classList.toggle('min'));
      p.querySelector('.pmax').addEventListener('click', () => p.classList.toggle('max'));
    });
    $$('.col').forEach((col) => {
      col.addEventListener('dragover', (e) => {
        if (!dragging) return; e.preventDefault();
        $$('.col').forEach((c) => c.classList.toggle('drop-target', c === col));
        const after = $$('.panel:not(.dragging)', col).find((x) => e.clientY < x.getBoundingClientRect().top + x.offsetHeight / 2);
        $$('.drop-before').forEach((x) => x.classList.remove('drop-before'));
        if (after) after.classList.add('drop-before');
      });
      col.addEventListener('drop', (e) => {
        if (!dragging) return; e.preventDefault();
        const after = $$('.panel:not(.dragging)', col).find((x) => e.clientY < x.getBoundingClientRect().top + x.offsetHeight / 2);
        if (after) col.insertBefore(dragging, after); else col.appendChild(dragging);
      });
    });
  }
  saveOrder() { store.set('panels', $$('.col').map((c) => $$('.panel', c).map((p) => p.id))); this.toast('Layout saved. Use Layout ▾ to reset.', 1800); }
  applyOrder(order) {
    const cols = $$('.col');
    order.forEach((ids, i) => ids.forEach((id) => { const p = document.getElementById(id); if (p && cols[i]) cols[i].appendChild(p); }));
  }
  resetPanels() { this.applyOrder(this.defaultOrder); $$('.panel').forEach((p) => p.classList.remove('min', 'max')); $('#workspace').dataset.layout = 'balanced'; store.set('layoutPreset', 'balanced'); }

  // ------------- modals -------------
  bindModals() {
    $$('[data-modal]').forEach((b) => b.addEventListener('click', () => this.openModal(b.dataset.modal)));
    $$('.modal').forEach((m) => {
      m.addEventListener('click', (e) => { if (e.target === m) m.hidden = true; });
      m.querySelector('.mclose').addEventListener('click', () => (m.hidden = true));
    });
    $$('#ws-tabs button').forEach((b) => b.addEventListener('click', () => { $$('#ws-tabs button').forEach((x) => x.classList.toggle('on', x === b)); this.wsTab = b.dataset.ws; this.renderWell(); }));
    $('#ws-top').addEventListener('click', () => $('#ws-body').scrollTo({ top: 0, behavior: 'smooth' }));
    $('#ws-bottom').addEventListener('click', () => $('#ws-body').scrollTo({ top: 1e6, behavior: 'smooth' }));
    $('#ws-apply').addEventListener('click', () => {
      const d = this.draft;
      d.survey = d.survey.filter((r) => isFinite(r.md) && isFinite(r.inc) && isFinite(r.azi)).sort((a, b) => a.md - b.md);
      const last = d.survey[d.survey.length - 1];
      if (last && last.md > 0) d.holeTD = Math.max(...d.openHole.map((o) => o.bottom), deepestShoe(d)?.shoe || 0, d.holeTD);
      d.bitMD = d.holeTD;
      store.set('well', d);
      library.put(d);
      this.app.restart(structuredClone(d));
      $('#m-well').hidden = true;
      this.toast('Well applied and simulator restarted. Your well is saved in this browser.');
    });
    $('#ws-defaults').addEventListener('click', () => { this.draft = defaultWell(); this.renderWell(); this.toast('HUMAID 1 defaults loaded into the editor. Press Apply to use them.'); });
  }
  openModal(id) {
    if (id === 'm-well') { this.draft = structuredClone(this.sim.well); this.wsTab ||= 'general'; this.renderWell(); }
    if (id === 'm-share') this.renderShare();
    if (id === 'm-refs') $('#refs-body').innerHTML = refsHtml();
    if (id === 'm-live') this.hub.renderLive();
    if (id === 'm-wells') this.hub.renderWells();
    if (id === 'm-import') this.hub.renderImport();
    $$('.wname').forEach((e) => (e.textContent = this.sim.well.name));
    $('#' + id).hidden = false;
  }

  // ------------- well setup -------------
  renderWell() {
    const d = this.draft, body = $('#ws-body'), t = this.wsTab;
    body.innerHTML = '';
    $('#ws-note').textContent = d.source?.[{ survey: 'survey', bha: 'bha', mud: 'mud', hole: 'casing', ppfg: 'ppfg' }[t]] || 'Edit the well, then Apply & restart.';
    const fields = h('div', { class: 'fields' });
    const fld = (label, kind, obj, key, opts = {}) => {
      const f = h('label', { class: 'field' }, `<span>${label}${kind ? ` (${uLabel(kind)})` : opts.unit ? ` (${opts.unit})` : ''}</span>`);
      const inp = opts.check ? h('input', { type: 'checkbox' }) : h('input', { type: opts.text ? 'text' : 'number', step: 'any' });
      if (opts.check) inp.checked = !!obj[key]; else inp.value = opts.text ? obj[key] : kind ? +toU(kind, obj[key]).toFixed(opts.dec ?? 3) : obj[key];
      inp.addEventListener('change', () => { obj[key] = opts.check ? inp.checked : opts.text ? inp.value : kind ? fromU(kind, +inp.value) : +inp.value; });
      f.appendChild(inp); fields.appendChild(f);
    };
    const table = (rows, cols, opts = {}) => {
      const wrap = h('div', { class: 'tscroll', style: 'max-height:46vh' });
      const tb = h('table', { class: 't' });
      tb.innerHTML = `<thead><tr><th>#</th>${cols.map((c) => `<th${c.kind || c.num ? ' class="n"' : ''}>${c.label}${c.kind ? ` (${uLabel(c.kind)})` : c.unit ? ` (${c.unit})` : ''}</th>`).join('')}<th></th></tr></thead>`;
      const tbody = h('tbody');
      rows.forEach((r, i) => {
        const tr = h('tr');
        tr.innerHTML = `<td class="n">${i + 1}</td>` + cols.map((c) => (c.ro ? `<td class="n">${c.ro(r, i)}</td>` : `<td><input ${c.text ? 'type="text"' : 'type="number" step="any"'} value="${c.text ? esc(r[c.key]) : c.kind ? +toU(c.kind, r[c.key]).toFixed(c.dec ?? 3) : r[c.key]}"></td>`)).join('') + `<td><button class="btn" title="Insert row below">＋</button> <button class="btn" title="Delete row">✕</button></td>`;
        let k = 0;
        cols.forEach((c) => { if (c.ro) return; const inp = tr.querySelectorAll('input')[k++]; inp.addEventListener('change', () => { r[c.key] = c.text ? inp.value : c.kind ? fromU(c.kind, +inp.value) : +inp.value; if (opts.onChange) opts.onChange(); }); });
        const [add, del] = tr.querySelectorAll('button');
        add.addEventListener('click', () => { rows.splice(i + 1, 0, { ...r }); this.renderWell(); });
        del.addEventListener('click', () => { rows.splice(i, 1); this.renderWell(); });
        tbody.appendChild(tr);
      });
      tb.appendChild(tbody); wrap.appendChild(tb); return wrap;
    };
    if (t === 'general') {
      fld('Well name', null, d, 'name', { text: true }); fld('Engineer', null, d, 'engineer', { text: true }); fld('Rig', null, d, 'rig', { text: true });
      fld('Offshore (riser)', null, d, 'offshore', { check: true }); fld('Water depth', 'depth', d, 'waterDepth', { dec: 0 }); fld('Air gap (RKB–MSL)', 'depth', d, 'airGap', { dec: 0 }); fld('Riser ID', 'dia', d, 'riserId');
      fld('Hole TD', 'depth', d, 'holeTD', { dec: 1 }); fld('Bit size', 'dia', d, 'bitSize'); fld('Nozzle TFA', null, d, 'tfa', { unit: 'in²' }); fld('Motor Δp (rated)', 'press', d, 'motorDp', { dec: 0 });
      fld('Pump output', null, d.pumps, 'bblPerStk', { unit: 'bbl/stk' }); fld('Max pump rate', 'flow', d.pumps, 'maxGpm', { dec: 0 }); fld('Choke Kc', null, d.choke, 'kc', { unit: 'gpm·√SG/√psi' });
      fld('Productivity index', null, d.reservoir, 'pi', { unit: 'gpm/psi' }); fld('Kick zone top (MD)', 'depth', d.reservoir, 'kickZoneTop', { dec: 0 }); fld('Loss index', null, d.reservoir, 'lossII', { unit: 'gpm/psi' });
      body.appendChild(fields);
      body.appendChild(h('p', { class: 'note src' }, Object.values(d.source || {}).map(esc).join('<br>')));
    } else if (t === 'survey') {
      const st = computeSurvey(d.survey);
      body.appendChild(h('p', { class: 'note' }, 'Paste survey stations (MD, inclination, azimuth: one station per line, separated by commas, tabs or spaces; depth in the current depth unit). TVD, N/S, E/W and DLS are computed by minimum curvature.'));
      const ta = h('textarea', { placeholder: 'MD, Inc, Azi\n0, 0, 0\n94.6, 0.1, 128\n…', 'aria-label': 'Paste survey' });
      body.appendChild(ta);
      const b = this.btns(body);
      this.btn(b, 'Replace stations with pasted data', () => {
        const rows = ta.value.split(/\r?\n/).map((l) => l.trim().split(/[\s,;\t]+/).map(Number)).filter((a) => a.length >= 3 && a.every(isFinite)).map(([md, inc, azi]) => ({ md: fromU('depth', md), inc, azi }));
        if (rows.length < 2) return this.toast('Could not read at least two stations.');
        d.survey = rows; d.source.survey = `Your survey: ${rows.length} stations pasted.`; this.renderWell(); this.toast(`${rows.length} stations loaded. Press Apply to use them.`);
      }, 'primary');
      this.btn(b, 'Copy current stations', () => this.copy(d.survey.map((s) => `${toU('depth', s.md).toFixed(2)}, ${s.inc}, ${s.azi}`).join('\n')));
      body.appendChild(table(d.survey, [
        { key: 'md', label: 'MD', kind: 'depth', dec: 2 }, { key: 'inc', label: 'Inc', unit: '°', num: true }, { key: 'azi', label: 'Azi', unit: '°', num: true },
        { label: 'TVD', ro: (r) => fmt('depth', st.find((x) => Math.abs(x.md - r.md) < 0.01)?.tvd ?? NaN, 1) }, { label: 'DLS °/100ft', ro: (r) => (st.find((x) => Math.abs(x.md - r.md) < 0.01)?.dls ?? 0).toFixed(2) },
      ]));
    } else if (t === 'bha') {
      body.appendChild(h('p', { class: 'note' }, 'Bottom-up: item 1 is the bit. Length 0 on the last item means it fills to surface (drill pipe).'));
      body.appendChild(table(d.bha, [{ key: 'name', label: 'Component', text: true }, { key: 'od', label: 'OD', kind: 'dia' }, { key: 'id', label: 'ID', kind: 'dia' }, { key: 'len', label: 'Length', kind: 'depth', dec: 2 }]));
      const tot = d.bha.reduce((a, c) => a + (c.len || 0), 0);
      body.appendChild(h('p', { class: 'note' }, `BHA length (excluding drill pipe): ${fmtU('depth', tot, 1)}`));
    } else if (t === 'mud') {
      const m = d.mud;
      fld('Mud name', null, m, 'name', { text: true }); fld('Type', null, m, 'type', { text: true }); fld('Mud weight', 'dens', m, 'mw', { dec: 3 });
      fld('PV', null, m, 'pv', { unit: 'cP' }); fld('YP', null, m, 'yp', { unit: 'lbf/100ft²' }); fld('HB n', null, m, 'n'); fld('HB K', null, m, 'k', { unit: 'lbf·sⁿ/100ft²' }); fld('HB τy', null, m, 'ty', { unit: 'lbf/100ft²' });
      fld('Oil', null, m, 'oil', { unit: '%' }); fld('Water', null, m, 'water', { unit: '%' }); fld('Solids', null, m, 'solids', { unit: '%' }); fld('Bulk modulus', 'press', m, 'beta', { dec: 0 });
      body.appendChild(fields);
      const r600 = m.ty + m.k * Math.pow(1022, m.n), r300 = m.ty + m.k * Math.pow(511, m.n);
      body.appendChild(h('p', { class: 'note' }, `Check: the Herschel-Bulkley fit gives about θ600 ≈ ${(r600 / 1.065).toFixed(0)} and θ300 ≈ ${(r300 / 1.065).toFixed(0)} dial readings; from PV/YP θ600 = ${(2 * m.pv + m.yp).toFixed(0)}, θ300 = ${(m.pv + m.yp).toFixed(0)}.`));
    } else if (t === 'hole') {
      body.appendChild(h('h4', {}, 'Casing strings'));
      body.appendChild(table(d.casings, [{ key: 'name', label: 'Name', text: true }, { key: 'od', label: 'OD', kind: 'dia' }, { key: 'id', label: 'ID', kind: 'dia' }, { key: 'top', label: 'Top / hanger', kind: 'depth', dec: 1 }, { key: 'shoe', label: 'Shoe', kind: 'depth', dec: 1 }, { key: 'grade', label: 'Grade', text: true }]));
      body.appendChild(h('h4', {}, 'Open-hole sections'));
      body.appendChild(table(d.openHole, [{ key: 'top', label: 'Top', kind: 'depth', dec: 1 }, { key: 'bottom', label: 'Bottom', kind: 'depth', dec: 1 }, { key: 'dia', label: 'Diameter', kind: 'dia' }, { key: 'ff', label: 'Friction factor', num: true }]));
    } else if (t === 'ppfg') {
      body.appendChild(h('p', { class: 'note' }, 'Pore pressure and fracture gradient as equivalent density against TVD. Values between rows are interpolated.'));
      body.appendChild(table(d.ppfg, [{ key: 'tvd', label: 'TVD', kind: 'depth', dec: 0 }, { key: 'pore', label: 'Pore', kind: 'dens', dec: 2 }, { key: 'frac', label: 'Fracture', kind: 'dens', dec: 2 }]));
    }
  }

  // ------------- units & theme -------------
  buildUnits() {
    const b = $('#units-body'); b.innerHTML = '';
    const top = this.btns(b);
    for (const [k, l] of [['field', 'Field (US)'], ['metric', 'Metric (SI)'], ['mixed', 'Mixed (m, psi, pcf)']]) this.btn(top, l, () => { setPreset(k); this.buildUnits(); }, 'primary');
    const names = { depth: 'Depth', press: 'Pressure', dens: 'Density / ECD', flow: 'Flow rate', vol: 'Volume', dia: 'Diameter', speed: 'Trip speed', rop: 'ROP', weight: 'Weight', torque: 'Torque' };
    const f = h('div', { class: 'fields', style: 'margin-top:10px' });
    for (const [kind, label] of Object.entries(names)) {
      const l = h('label', { class: 'field' }, `<span>${label}</span><select></select>`);
      const sel = l.querySelector('select');
      sel.innerHTML = Object.entries(UNIT_DEFS[kind]).map(([k, d]) => `<option value="${k}"${units[kind] === k ? ' selected' : ''}>${d.label}</option>`).join('');
      sel.addEventListener('change', () => setUnit(kind, sel.value));
      f.appendChild(l);
    }
    b.appendChild(f);
    b.appendChild(h('p', { class: 'note' }, 'ECD and density can show as ppg, pcf (lb/ft³), SG, kg/m³ or kPa/m gradient. The unit on the ECD card switches it directly. The engine always computes in oilfield units.'));
  }

  onUnits() {
    store.set('units', { ...units });
    this.unitRefreshers.forEach((f) => f());
    this.app.charts.forEach((c) => c.renderLegend());
  }

  buildTheme() {
    const b = $('#theme-body'); b.innerHTML = '';
    const themes = [['controlroom', 'Control room (ISA-101)', ['#0c0f12', '#6cc6f0', '#4f9cf0', '#ec7a3a']], ['scada', 'SCADA dark', ['#0a0f15', '#22c3e6', '#338ced', '#e76624']], ['navy', 'Deepwater navy', ['#06101f', '#4fc1c6', '#3b4fd8', '#e76624']], ['slate', 'Slate', ['#15181d', '#7cc4ff', '#338ced', '#e76624']], ['amber', 'Night amber', ['#0d0a05', '#ffb000', '#338ced', '#e76624']], ['emerald', 'Emerald', ['#06110d', '#2ee6a6', '#338ced', '#e76624']], ['cyber', 'Cyber', ['#0b0716', '#ff4fd8', '#338ced', '#e76624']], ['daylight', 'Daylight', ['#e9edf2', '#0b6fb8', '#257de0', '#f47230']], ['contrast', 'High contrast', ['#000', '#ffff00', '#338ced', '#e76624']]];
    const g = h('div', { class: 'theme-grid' });
    const cur = document.documentElement.dataset.theme;
    for (const [k, l, c] of themes) {
      const btn = h('button', { class: 'theme-swatch' + (cur === k ? ' on' : ''), type: 'button', style: `background:${c[0]};color:${k === 'daylight' ? '#17202b' : '#fff'}` }, `${l}<div class="bars">${c.slice(1).map((x) => `<i style="background:${x}"></i>`).join('')}</div>`);
      btn.addEventListener('click', () => { document.documentElement.dataset.theme = k; store.set('theme', k); this.themeChanged(); this.buildTheme(); });
      g.appendChild(btn);
    }
    b.appendChild(g);
    b.appendChild(h('h4', {}, 'Font colour'));
    const cs = h('div', { class: 'colors' });
    for (const c of ['#dbe4ee', '#ffffff', '#9fe8ff', '#b6ffb0', '#ffd98a', '#ffb3c7', '#17202b']) {
      const x = h('button', { type: 'button', style: `background:${c}`, title: c, 'aria-label': `Font colour ${c}` });
      x.addEventListener('click', () => { document.documentElement.style.setProperty('--ink', c); store.set('font', c); this.themeChanged(); });
      cs.appendChild(x);
    }
    const pick = h('input', { type: 'color', value: '#dbe4ee', 'aria-label': 'Custom font colour' });
    pick.addEventListener('input', () => { document.documentElement.style.setProperty('--ink', pick.value); store.set('font', pick.value); this.themeChanged(); });
    cs.appendChild(pick);
    this.btn(cs, 'Theme default', () => { document.documentElement.style.removeProperty('--ink'); store.set('font', null); this.themeChanged(); });
    b.appendChild(cs);
  }
  themeChanged() { refreshChartColors(); this.app.charts.forEach((c) => c.renderLegend()); this.app.twin?.ok && this.app.twin.build(this.sim); }

  // ------------- log & audio -------------
  addLog(e) {
    (this.logItems ||= []).push(e);
    if (this.logItems.length > 400) this.logItems.shift();
    if (this.logFilter === 'summary') { this.renderLog(); return; }
    if (this.logFilter && this.logFilter !== 'all' && e.level !== this.logFilter) return;
    const ol = $('#log');
    ol.prepend(this.logLi(e));
    while (ol.children.length > 300) ol.lastChild.remove();
  }
  logLi(e) {
    const t = Math.floor(e.t), p2 = (n) => String(n).padStart(2, '0');
    return h('li', {}, `<time>${p2(Math.floor(t / 3600))}:${p2(Math.floor((t % 3600) / 60))}:${p2(t % 60)}</time><span class="lv ${e.level}">${e.level.toUpperCase()}</span><span>${esc(e.msg)}</span>`);
  }
  // ISA-18.2 alarm summary: state, priority, rationalised action, shelving, KPIs
  renderAlarmSummary(ol) {
    const am = this.sim.am; if (!am) return;
    const k = am.kpis(), list = am.list();
    const p2 = (n) => String(n).padStart(2, '0'), tt = (t) => { t = Math.floor(t || 0); return `${p2(Math.floor(t / 3600))}:${p2(Math.floor((t % 3600) / 60))}:${p2(t % 60)}`; };
    const kp = h('li', { class: 'al-kpi' }, `<span>Active <b>${k.active}</b></span><span>Alarms in last 10 min <b class="${k.flood ? 'bad' : ''}">${k.last10}</b>${k.flood ? ' · FLOOD' : ''}</span><span>Shelved <b>${k.shelved}</b></span><span>Chattering <b class="${k.chattering.length ? 'bad' : ''}">${k.chattering.length}</b></span><span>Standing &gt;24 h <b>${k.standing}</b></span>`);
    ol.appendChild(kp);
    if (!list.length) { ol.appendChild(h('li', { class: 'muted' }, 'No alarms. All conditions normal.')); return; }
    for (const a of list) {
      const inf = am.info(a.key), st = am.state(a);
      const li = h('li', { class: `al-row p${a.p} st-${st.toLowerCase()}` }, `<div class="al-head"><span class="pr p${a.p}">P${a.p} ${P_NAME[a.p] || ''}</span><span class="st">${st === 'UNACK' ? 'Unacknowledged' : st === 'ACKED' ? 'Acknowledged' : st === 'RTNUN' ? 'Cleared, not acknowledged' : st === 'SHELVED' ? 'Shelved' : 'Normal'}</span><time>${tt(a.tIn)}</time></div>
        <div class="al-msg">${esc(a.msg || a.key)}</div>
        ${inf.action ? `<div class="al-act"><b>Action:</b> ${esc(inf.action)} <span class="muted">· <span>respond</span> ${esc(inf.respond || '')}</span></div>` : ''}
        ${inf.consequence ? `<div class="muted"><span>If ignored:</span> ${esc(inf.consequence)}</div>` : ''}
        ${st === 'SHELVED' ? `<div class="muted">Shelved until ${tt(a.shelvedUntil)} · ${esc(a.shelveReason || '')}</div>` : ''}`);
      const bb = this.btns(li);
      if (!a.acked) this.btn(bb, 'Acknowledge', () => { am.ack(a.key, this.app.session?.email || 'operator'); this.banKey = ''; this.renderLog(); });
      if (st === 'SHELVED') this.btn(bb, 'Unshelve', () => { am.unshelve(a.key, this.app.session?.email || 'operator'); this.renderLog(); });
      else if (a.active) this.btn(bb, 'Shelve…', () => {
        const min = Number(window.prompt('Shelve for how many minutes? (max 720)', '30')); if (!(min > 0)) return;
        const reason = window.prompt(a.p === 1 ? 'Reason (priority-1 alarms can only be shelved for instrument fault, maintenance or test):' : 'Reason for shelving:', a.p === 1 ? 'Instrument fault: ' : '');
        if (!reason) return;
        if (!am.shelve(a.key, min, reason, this.app.session?.email || 'operator')) this.toast('Priority-1 alarms can only be shelved for an instrument fault, maintenance or a test.', 5000);
        this.banKey = ''; this.renderLog();
      });
      ol.appendChild(li);
    }
    const jr = h('li', { class: 'muted' }, `Alarm journal: ${am.journal.length} entries`);
    const jb = this.btns(jr);
    this.btn(jb, 'Export journal (CSV)', () => this.download('alarm_journal.csv', new Blob([['time_s,wall_time,alarm,event,by,note', ...am.journal.map((j) => [j.t.toFixed(0), j.wall, j.key, j.ev, j.by, (j.note || '').replace(/[,\n]/g, ' ')].join(','))].join('\n')], { type: 'text/csv' })));
    ol.appendChild(jr);
  }
  renderLog() { const ol = $('#log'); ol.innerHTML = ''; if (this.logFilter === 'summary') return this.renderAlarmSummary(ol); (this.logItems || []).filter((e) => !this.logFilter || this.logFilter === 'all' || e.level === this.logFilter).slice().reverse().forEach((e) => ol.appendChild(this.logLi(e))); }
  beep(level) {
    if (this.muted || level === 'info') return;
    try {
      this.actx ||= new (window.AudioContext || window.webkitAudioContext)();
      const a = this.actx, t = a.currentTime;
      const tones = level === 'crit' ? [880, 660, 880] : [660];
      tones.forEach((f, i) => { const o = a.createOscillator(), g = a.createGain(); o.type = 'square'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t + i * 0.18); g.gain.exponentialRampToValueAtTime(0.07, t + i * 0.18 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.18 + 0.16); o.connect(g).connect(a.destination); o.start(t + i * 0.18); o.stop(t + i * 0.18 + 0.17); });
    } catch (e) { /* audio blocked */ }
  }

  // ------------- capture -------------
  composite(W = 1920, H = 1080) {
    const cv = this.compCanvas ||= document.createElement('canvas');
    cv.width = W; cv.height = H;
    const c = cv.getContext('2d');
    const s = getComputedStyle(document.documentElement);
    c.fillStyle = s.getPropertyValue('--bg'); c.fillRect(0, 0, W, H);
    c.fillStyle = s.getPropertyValue('--ink'); c.font = '700 26px system-ui, sans-serif';
    c.fillText(`HUMAID ALAAMRI · MPD Simulator · ${this.sim.well.name}`, 24, 40);
    c.font = '15px system-ui, sans-serif'; c.fillStyle = s.getPropertyValue('--muted');
    c.fillText(`${new Date().toLocaleString()} · sim ${$('#sim-time').textContent}`, 24, 64);
    this.kpis.forEach((k, i) => {
      const x = 24 + (i % 7) * 268, y = 90 + Math.floor(i / 7) * 62;
      c.fillStyle = s.getPropertyValue('--panel'); c.fillRect(x, y, 258, 54);
      c.fillStyle = s.getPropertyValue('--muted'); c.font = '13px system-ui'; c.fillText(k.k, x + 10, y + 18);
      c.fillStyle = s.getPropertyValue('--ink'); c.font = '700 22px system-ui'; c.fillText(`${k.vEl.textContent} ${k.uEl.textContent}`, x + 10, y + 44);
    });
    const draw = (sel, x, y, w, hh) => { const e = $(sel); if (!e || !e.width) return; try { c.drawImage(e, x, y, w, hh); } catch (er) { /* tainted */ } };
    const vis = $('.vis-pane.on canvas');
    draw(vis ? '#' + vis.id : '#twin-canvas', 24, 222, 900, 830);
    draw('#c-track1', 944, 222, 952, 250); draw('#c-track2', 944, 482, 952, 200); draw('#c-window', 944, 692, 952, 360);
    return cv;
  }
  snapshot() {
    const cv = this.composite();
    cv.toBlob((b) => { if (b) this.download(`${this.sim.well.name.replace(/\s+/g, '_')}_${Date.now()}.png`, b); });
  }
  toggleRecord() {
    const btn = $('#btn-rec');
    if (this.rec) { this.rec.stop(); return; }
    try {
      const cv = this.composite(1600, 900);
      const stream = cv.captureStream(24);
      const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
      if (!mime) throw new Error('MediaRecorder not supported');
      const rec = new MediaRecorder(stream, { mimeType: mime });
      const chunks = [];
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = () => { this.rec = null; btn.classList.remove('rec-on'); btn.querySelector('span').textContent = 'Record video'; clearInterval(this.recTimer); this.download(`${this.sim.well.name.replace(/\s+/g, '_')}_recording.webm`, new Blob(chunks, { type: 'video/webm' })); };
      rec.start(500); this.rec = rec;
      this.recTimer = setInterval(() => this.composite(1600, 900), 1000 / 24);
      btn.classList.add('rec-on'); btn.querySelector('span').textContent = 'Stop recording';
      this.toast('Recording the dashboard. Press Stop to save the video.');
    } catch (e) { this.toast('Recording is not available in this browser or viewer.'); }
  }

  download(name, blob) {
    try {
      const url = URL.createObjectURL(blob);
      const a = h('a', { href: url, download: name }); document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      this.toast(`Saved ${name}. If nothing downloaded, this viewer blocks downloads: open the standalone file instead.`, 4200);
    } catch (e) { this.toast('Downloads are blocked here.'); }
  }
  async copy(text) {
    try { await navigator.clipboard.writeText(text); this.toast('Copied to clipboard.'); }
    catch (e) { const ta = h('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); this.toast('Copied to clipboard.'); } catch (er) { this.toast('Copy blocked: select the text manually.'); } ta.remove(); }
  }

  // ------------- share -------------
  session() {
    const s = this.sim;
    return { v: 1, app: 'HUMAID ALAAMRI MPD Simulator', saved: new Date().toISOString(), well: s.well, units: { ...units }, theme: document.documentElement.dataset.theme,
      state: { bitMD: s.bitMD, ctl: { mode: s.ctl.mode, bhpSp: s.ctl.bhpSp, sbpSp: s.ctl.sbpSp, manual: s.ctl.manual, kp: s.ctl.kp, ki: s.ctl.ki }, pump: { sp: s.pump.sp, bpAuto: s.pump.bpAuto, bpSp: s.pump.bpSp }, drill: { rpm: s.drill.rpm, wob: s.drill.wob, ropSp: s.drill.ropSp }, faults: { ...s.faults } } };
  }
  buildShare() { /* rendered on open */ }
  renderShare() {
    const b = $('#share-body'); b.innerHTML = '';
    const g1 = this.grp(b, 'Send the simulator to someone to operate');
    g1.appendChild(h('p', { class: 'note' }, 'Creates one self-contained .html file with your current well, mud, survey, set points and faults built in. The receiver opens it in Chrome, Edge or Safari (no install, works offline) and operates every control.'));
    let r = this.btns(g1);
    this.btn(r, '⬇ Download operator file (.html)', () => this.exportHtml(), 'primary');
    this.btn(r, '↗ Open in a new tab', () => { const blob = this.htmlBlob(); const url = URL.createObjectURL(blob); const w = window.open(url, '_blank'); if (!w) this.toast('The viewer blocked the new tab: download the file instead.'); });
    const msg = `MPD simulator scenario from HUMAID ALAAMRI: well ${this.sim.well.name}, bit ${fmtU('depth', this.sim.bitMD)}, ${this.sim.well.mud.name}. Open the attached HTML file in a browser to operate it.`;
    r = this.btns(g1);
    const wa = h('a', { class: 'btn', href: `https://wa.me/?text=${encodeURIComponent(msg)}`, target: '_blank', rel: 'noopener' }, 'WhatsApp message'); r.appendChild(wa);
    const em = h('a', { class: 'btn', href: `mailto:?subject=${encodeURIComponent('MPD simulator scenario ' + this.sim.well.name)}&body=${encodeURIComponent(msg)}` }, 'Email message'); r.appendChild(em);
    this.btn(r, 'Copy message', () => this.copy(msg));
    g1.appendChild(h('p', { class: 'note' }, 'Messages carry the text only: attach the downloaded .html file yourself.'));
    const g2 = this.grp(b, 'Scenario code (paste into any copy of the simulator)');
    const code = btoa(unescape(encodeURIComponent(JSON.stringify(this.session()))));
    const ta = h('textarea', { 'aria-label': 'Scenario code' }); ta.value = code; g2.appendChild(ta);
    r = this.btns(g2);
    this.btn(r, 'Copy code', () => this.copy(ta.value));
    this.btn(r, 'Load code from box', () => { try { const s = JSON.parse(decodeURIComponent(escape(atob(ta.value.trim())))); this.app.loadSession(s); $('#m-share').hidden = true; } catch (e) { this.toast('That code could not be read.'); } }, 'primary');
    const g3 = this.grp(b, 'Files');
    r = this.btns(g3);
    this.btn(r, 'Save session (.json)', () => this.download(`${this.sim.well.name.replace(/\s+/g, '_')}_session.json`, new Blob([JSON.stringify(this.session(), null, 1)], { type: 'application/json' })));
    const lf = h('label', { class: 'btn' }, 'Load session (.json)<input type="file" accept=".json,application/json" hidden>');
    lf.querySelector('input').addEventListener('change', async (e) => { const f = e.target.files[0]; if (!f) return; try { this.app.loadSession(JSON.parse(await f.text())); $('#m-share').hidden = true; } catch (er) { this.toast('Not a valid session file.'); } });
    r.appendChild(lf);
    this.btn(r, 'Export data (.csv)', () => this.exportCsv());
    this.btn(r, 'Export event log', () => this.download('events.txt', new Blob([(this.logItems || []).map((e) => `${e.t.toFixed(0)}s\t${e.level}\t${e.msg}`).join('\n')], { type: 'text/plain' })));
    const g4 = this.grp(b, 'Publish as a website');
    g4.appendChild(h('p', { class: 'note' }, 'Host the downloaded file as index.html on GitHub Pages, Netlify Drop or any web server to get a public https:// link. Embed it in another page with:'));
    const emb = h('textarea'); emb.value = '<iframe src="https://YOUR-SITE/mpd_simulator.html" width="100%" height="900" style="border:0" title="HUMAID ALAAMRI MPD Simulator"></iframe>';
    g4.appendChild(emb);
    r = this.btns(g4); this.btn(r, 'Copy embed code', () => this.copy(emb.value));
  }
  htmlBlob() {
    const src = this.app.pristine || ('<!DOCTYPE html>\n' + document.documentElement.outerHTML);
    const preset = `<script>window.__MPD_PRESET__=${JSON.stringify(this.session()).replace(/</g, '\\u003c')};</script>`;
    const marker = '<!--MPD_PRESET-->';
    const html = src.includes(marker) ? src.split(marker).join(preset + marker) : src.split('</head>').join(preset + '</head>');
    return new Blob([html], { type: 'text/html' });
  }
  exportHtml() { this.download(`HUMAID_MPD_${this.sim.well.name.replace(/\s+/g, '_')}.html`, this.htmlBlob()); }
  exportCsv() {
    const hist = this.sim.history;
    const keys = ['t', 'md', 'tvd', 'bhp', 'sbp', 'spp', 'bhpSp', 'sbpSp', 'pore', 'frac', 'ecd', 'qIn', 'qOut', 'qBp', 'dq', 'choke', 'pit', 'rop', 'gas'];
    const head = 't_s,bit_md_ft,bit_tvd_ft,bhp_psi,sbp_psi,spp_psi,bhp_sp_psi,sbp_sp_psi,pore_psi,frac_psi,ecd_ppg,flow_in_gpm,flow_out_gpm,bp_pump_gpm,delta_flow_gpm,choke_pct,pit_gain_bbl,rop_fthr,gas_bbl';
    this.download(`${this.sim.well.name.replace(/\s+/g, '_')}_data.csv`, new Blob([[head, ...hist.map((r) => keys.map((k) => (isFinite(r[k]) ? (+r[k]).toFixed(3) : '')).join(','))].join('\n')], { type: 'text/csv' }));
  }

  // ------------- help -------------
  buildHelp() {
    $('#help-body').innerHTML = `
      <p><b>HUMAID ALAAMRI · MPD Simulator &amp; Control HMI</b> is a training simulator for managed pressure drilling on well <b>HUMAID 1</b>. It runs fully in the browser and offline.</p>
      <h4>Two modes</h4>
      <p><b>Simulator</b>: the engine drives the well; every operation and fault can be practised. <b>Live</b>: the same screens run on measured rig data (WITS0, Modbus, WebSocket, HTTP or a replayed log). The model computes the bottom-hole pressure, ECD and the SBP needed to hold the target, calibrates itself to PWD, and raises influx / loss, window and data-quality alarms. Live mode advises; the MPD supervisor decides. Set points are only sent when you enable it in the Data hub and the bridge allows it, and each one is logged.</p>
      <h4>Data</h4>
      <p><b>Import data</b> reads Excel .xlsx, CSV/TSV, LAS 2.0 and JSON (survey, PPFG, BHA tally, casing, open hole, time logs) with automatic column and unit detection. <b>Wells</b> keeps a library of wells in this browser and exports a project file.</p>
      <h4>What the model does</h4>
      <ul>
        <li><b>Hydraulics:</b> Herschel-Bulkley rheology (slot-flow approximation for annuli, as in API RP 13D) with a generalized-Reynolds turbulent branch; bit and motor pressure drops; pipe-rotation effect on annular friction.</li>
        <li><b>Well geometry:</b> minimum-curvature survey, casing/riser/open-hole profile and a bottom-up BHA; pressures are integrated along TVD.</li>
        <li><b>Pressure dynamics:</b> the annulus is a compressible volume (mud bulk modulus plus free gas); the choke follows an orifice law and is solved implicitly each 0.1 s step.</li>
        <li><b>Control:</b> Auto CBHP (bottom-hole pressure at hole TD), Auto SBP or manual choke; model feed-forward plus PI trim; actuator rate limit; backpressure pump keeps choke flow during connections.</li>
        <li><b>Fluids:</b> volume tracking of mud, kill mud, spacer, lead/tail cement and gas in string and annulus; gas follows Boyle's law with slip (solubility in OBM is ignored, so gas behaves as in water-base mud).</li>
        <li><b>Events:</b> influx from the kick zone (productivity index) and losses above the fracture gradient (loss index); surge/swab by Burkhardt's method; cuttings loading on ECD.</li>
      </ul>
      <h4>Your data and sample data</h4>
      <p class="note src">${Object.values(this.sim.well.source || {}).map(esc).join('<br>')}</p>
      <h4>Controls</h4>
      <ul><li>Space: pause or run. Esc: close windows and restore maximised panels.</li><li>Drag a panel by ⋮⋮ to move it; – minimises, ⤢ maximises; double-click a panel title to maximise.</li><li>3D: left-drag orbits, right-drag pans, wheel zooms; arrows and the TOP → TD slider move the view; hover any equipment for live data.</li><li>Hover any chart, the 2D well, the P&amp;ID, survey or BHA for exact readings.</li></ul>
      <h4>Limits</h4>
      <p>This is a teaching and planning aid with simplified physics. It is not validated for operational decisions; use the operator's approved hydraulics software and procedures on the rig.</p>`;
  }
}
