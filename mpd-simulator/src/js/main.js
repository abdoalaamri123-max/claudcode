// Entry point: owns the simulator, views, charts and the real-time loop.

import { Simulator } from './sim.js';
import { defaultWell } from './data.js';
import { StripChart, DepthChart, refreshChartColors } from './charts.js';
import { WellView, PidView, SurveyView, BhaView } from './view2d.js';
import { Twin3D } from './twin3d.js';
import { UI } from './ui.js';
import { onUnitsChange, units } from './units.js';
import { LiveHub } from './live.js';
import { library } from './hub.js';
import { signIn, mountAccount } from './login.js';
import { initLang, setLang, getLang } from './i18n.js';
import { Trainer } from './training.js';

// Capture the untouched document first: it is the template for the
// "send to someone" operator file.
const PRISTINE = '<!DOCTYPE html>\n' + document.documentElement.outerHTML;

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

function loadStoredWell() {
  try { const w = JSON.parse(localStorage.getItem('humaid.mpd.well') || 'null'); return w && w.survey && w.bha ? w : null; } catch (e) { return null; }
}

class App {
  constructor() {
    this.pristine = PRISTINE;
    this.running = true;
    this.speed = 1;
    const preset = window.__MPD_PRESET__;
    const well = preset?.well ? migrate(preset.well) : (loadStoredWell() ? migrate(loadStoredWell()) : defaultWell());
    if (preset?.units) Object.assign(units, preset.units);
    if (preset?.theme) document.documentElement.dataset.theme = preset.theme;
    this.sim = new Simulator(well);
    this.mode = 'sim';
    this.hub = new LiveHub();
    this.trainer = new Trainer();
    this.hub.bblPerStk = well.pumps.bblPerStk;
    if (!Object.keys(library.all()).length) library.put(well);
    if (preset?.state) this.applyState(preset.state);
    this.ui = new UI(this);
    refreshChartColors();
    this.charts = [];
    this.buildCharts();
    this.views = { well: new WellView($('#well-canvas')), pid: new PidView($('#pid-canvas')), survey: new SurveyView($('#survey-canvas')), bha: new BhaView($('#bha-canvas')) };
    this.twin = new Twin3D($('#twin-canvas'), $('#twin-wrap'), $('#twin-tip'), $('#twin-hud'));
    if (this.twin.ok) this.twin.build(this.sim); else $('#twin-fallback').hidden = false;
    this.vis = this.twin.ok ? '3d' : 'well';
    this.ui.init();
    if (preset) this.sim.log('info', `Operator file opened: scenario saved ${preset.saved ? new Date(preset.saved).toLocaleString() : ''}.`);
    else if (loadStoredWell()) this.sim.log('info', 'Loaded the well saved in this browser. Well setup > Restore HUMAID 1 defaults resets it.');
    this.bindViews();
    onUnitsChange(() => this.ui.onUnits());
    this.last = performance.now();
    this.acc = { chart: 0, dom: 0, clock: 0 };
    document.title = `${this.sim.well.name} · HUMAID ALAAMRI MPD Simulator`;
    $('#well-name').value = this.sim.well.name;
    $('#foot-well').textContent = this.sim.well.name;
    requestAnimationFrame((t) => this.loop(t));
  }

  buildCharts() {
    const win = (id) => +document.querySelector(`.win-sel[data-chart="${id}"]`).value;
    const t1 = new StripChart($('#c-track1'), { kind: 'press', legendEl: $('#lg-track1'), window: win('track1'), minSpan: 80, series: [
      { key: 'bhp', label: 'BHP @TD', color: 's1' }, { key: 'bhpSp', label: 'BHP target', color: 's3', dash: true },
      { key: 'pore', label: 'Pore @TD', color: 's8', dash: true }, { key: 'frac', label: 'Frac @TD', color: 's7', dash: true },
    ] });
    const t2 = new StripChart($('#c-track2'), { kind: 'flow', legendEl: $('#lg-track2'), window: win('track2'), minSpan: 40, series: [
      { key: 'qIn', label: 'Flow in', color: 's1' }, { key: 'qOut', label: 'Flow out', color: 's2' }, { key: 'qBp', label: 'BP pump', color: 's3' },
    ] });
    const t3 = new StripChart($('#c-track3'), { kind: 'press', legendEl: $('#lg-track3'), window: win('track3'), minSpan: 60, series: [
      { key: 'sbp', label: 'SBP', color: 's2' }, { key: 'sbpSp', label: 'SBP set point', color: 's3', dash: true },
    ] });
    const ch = new StripChart($('#c-choke'), { kind: null, legendEl: null, window: win('track4'), minSpan: 10, series: [{ key: 'choke', label: 'Choke opening %', color: 's4' }] });
    const pit = new StripChart($('#c-pit'), { kind: 'vol', legendEl: null, window: win('track4'), minSpan: 2, series: [{ key: 'pit', label: 'Pit gain', color: 's5' }] });
    pit.extraDec = 1;
    const lg4 = () => { $('#lg-track4').innerHTML = `<span><i class="sw" style="border-color:var(--s4)"></i>Choke opening (%)</span><span><i class="sw" style="border-color:var(--s5)"></i>Pit gain (${units.vol === 'bbl' ? 'bbl' : 'm³'})</span>`; };
    ch.renderLegend = lg4; pit.renderLegend = lg4; lg4();
    this.depth = new DepthChart($('#c-window'), $('#lg-window'));
    this.charts = [t1, t2, t3, ch, pit, this.depth];
    this.strip = { track1: [t1], track2: [t2], track3: [t3], track4: [ch, pit] };
    $$('.win-sel').forEach((s) => s.addEventListener('change', () => this.strip[s.dataset.chart].forEach((c) => (c.window = +s.value))));
  }

  bindViews() {
    $$('#vis-tabs button').forEach((b) => b.addEventListener('click', () => {
      $$('#vis-tabs button').forEach((x) => x.classList.toggle('on', x === b));
      $$('.vis-pane').forEach((p) => p.classList.toggle('on', p.dataset.pane === b.dataset.vis));
      this.vis = b.dataset.vis; $('#vis-tip').hidden = true;
    }));
    if (!this.twin.ok) $('#vis-tabs [data-vis="well"]').click();
    $$('#con-tabs button').forEach((b) => b.addEventListener('click', () => {
      $$('#con-tabs button').forEach((x) => x.classList.toggle('on', x === b));
      $$('.con-pane').forEach((p) => p.classList.toggle('on', p.dataset.pane === b.dataset.con));
    }));
    const tip = $('#vis-tip');
    for (const [k, v] of Object.entries(this.views)) {
      v.cv.addEventListener('pointermove', (e) => {
        const r = v.cv.getBoundingClientRect();
        const html = v.hover(this.sim, e.clientX - r.left, e.clientY - r.top);
        if (!html) { tip.hidden = true; return; }
        tip.innerHTML = html; tip.hidden = false;
        const tw = tip.offsetWidth, th = tip.offsetHeight;
        tip.style.left = `${Math.min(window.innerWidth - tw - 8, e.clientX + 16)}px`;
        tip.style.top = `${Math.min(window.innerHeight - th - 8, e.clientY + 12)}px`;
        void k;
      });
      v.cv.addEventListener('mouseleave', () => { tip.hidden = true; });
    }
    // 3D controls
    $$('[data-cam]').forEach((b) => b.addEventListener('click', () => { this.twin.setCamera(b.dataset.cam); $$('[data-cam]').forEach((x) => x.classList.toggle('on', x === b)); }));
    $$('[data-pan]').forEach((b) => b.addEventListener('click', () => this.twin.pan(b.dataset.pan)));
    $('#twin-rotate').addEventListener('change', (e) => { if (this.twin.ok) { this.twin.controls.autoRotate = e.target.checked; this.twin.controls.autoRotateSpeed = 0.8; } });
    $('#twin-xray').addEventListener('change', (e) => this.twin.ok && this.twin.setXray(e.target.checked));
    $('#twin-labels').addEventListener('change', (e) => { this.twin.showLabels = e.target.checked; });
    $('#twin-exag').addEventListener('input', (e) => { this.twin.exag = +e.target.value; $('#twin-exag-v').textContent = e.target.value; this.twin.ok && this.twin.buildWell(); });
    $('#twin-rad').addEventListener('input', (e) => { this.twin.radScale = +e.target.value; $('#twin-rad-v').textContent = e.target.value; this.twin.ok && this.twin.buildWell(); });
    $('#twin-depth').addEventListener('input', (e) => this.twin.ok && this.twin.scrollTo(+e.target.value / 1000));
  }

  // Simulator <-> Live advisory mode
  setMode(m, connect = false) {
    if (m === 'live') {
      if (this.mode !== 'live') {
        this.mode = 'live';
        this.sim.history = []; this.sim.t = 0; this.sim.proc = null; this.sim.trip.dir = 0;
        this.sim.log('info', 'LIVE mode: the model now runs on measured rig data. Simulator controls are locked.');
        document.body.classList.add('live-mode'); document.getElementById('live-lock').hidden = false;
        document.getElementById('time-lbl').textContent = 'LIVE';
        connect = true;
      }
      this.hub.bblPerStk = this.sim.well.pumps.bblPerStk;
      if (connect) {
        if (this.hub.cfg.type === 'demo') { const w = structuredClone(this.sim.well); w.bitMD = w.holeTD; this.demoSim = new Simulator(w); this.demoAcc = 0; }
        else this.demoSim = null;
        this.hub.connect(this.sim.well);
      }
      this.ui.buildConsole();
      document.querySelector('#con-tabs [data-con="live"]').click();
    } else if (this.mode !== 'sim') {
      this.mode = 'sim';
      this.hub.disconnect(); this.demoSim = null;
      document.body.classList.remove('live-mode'); document.getElementById('live-lock').hidden = true;
      document.getElementById('time-lbl').textContent = 'SIM';
      this.restart(structuredClone(this.sim.well));
      this.sim.log('info', 'Back to SIMULATOR mode at the last live state of the well.');
      document.querySelector('#con-tabs [data-con="mpd"]').click();
    }
    this.ui.hub.pill();
  }

  // demo source: a second simulator publishes WITS0-style tags once a second
  demoTick(dt) {
    const d = this.demoSim; if (!d) return;
    let t = dt; while (t > 1e-6) { const k = Math.min(0.1, t); d.step(k); t -= k; }
    this.demoAcc += dt;
    if (this.demoAcc < 1) return;
    this.demoAcc = 0;
    const o = d.out, n = (a) => (Math.random() - 0.5) * a;
    this.hub.ingest({
      '0108': d.bitMD, '0110': d.well.holeTD, '0130': o.qIn + n(4), '0131': o.flowOut + n(6), '0123': o.sbp + n(3), '0121': o.spp + n(10),
      CHOKE: o.choke, BPQ: o.qBp, PWD: o.pBit + 35 + n(4), '0126': d.pit.vol + n(0.1), '0124': d.well.mud.mw, '0125': d.well.mud.mw + 0.02 + n(0.01),
      '0120': o.rpm, '0116': o.wob, '0113': o.rop, '0118': o.torque, '0114': o.hookload, SPM: o.spm, SBPSP: o.sbpSp, GAS: o.gasRate > 0 ? 12 : 0.4 + n(0.1),
    });
  }

  togglePause() { this.running = !this.running; this.ui.tickClock(); }

  restart(well) {
    this.trainer?.abort(this.sim);
    this.sim = new Simulator(well);
    this.ui.rebindSim();
    this.ui.buildConsole();
    if (this.twin.ok) { this.twin.camSet = false; this.twin.build(this.sim); }
    document.title = `${well.name} · HUMAID ALAAMRI MPD Simulator`;
  }

  applyState(st) {
    const s = this.sim;
    if (isFinite(st.bitMD)) s.teleportBit(st.bitMD);
    Object.assign(s.ctl, st.ctl || {}); Object.assign(s.pump, st.pump || {}); Object.assign(s.drill, st.drill || {}); Object.assign(s.faults, st.faults || {});
    if (st.pump?.sp !== undefined) s.pump.q = st.pump.sp;
  }

  loadSession(sess) {
    if (!sess || !sess.well) throw new Error('bad session');
    if (sess.units) Object.assign(units, sess.units);
    this.restart(migrate(sess.well));
    if (sess.state) this.applyState(sess.state);
    this.ui.onUnits();
    this.sim.log('info', `Scenario loaded (${sess.saved ? new Date(sess.saved).toLocaleString() : 'no date'}).`);
  }

  loop(now) {
    const realDt = Math.min(0.25, (now - this.last) / 1000);
    this.last = now;
    if (this.mode === 'live') {
      this.demoTick(realDt);
      const hub = this.hub;
      this.sim.liveStep(realDt, hub.snapshot(), { pwdCal: hub.cfg.pwdCal, stale: hub.stale(), missing: hub.status === 'live' && hub.msgCount > 3 ? hub.missing() : [] });
      this.recAcc = (this.recAcc || 0) + realDt;
      if (this.recAcc >= 1 && hub.status === 'live') {
        this.recAcc = 0;
        const o = this.sim.out;
        hub.record(this.sim.t, { bit_md: o.bitMD, hole_td: o.holeTD, flow_in: o.qIn, flow_out: o.flowOut, bp_pump: o.qBp, sbp: o.sbp, sbp_rec: o.sbpRec, spp: o.spp, pwd: o.pwdMeas, bhp_est: o.bhp, bhp_model: o.bhpModel, bhp_target: o.bhpSp, ecd_td: o.ecdBit, margin_pore: o.marginPore, margin_frac: o.marginFrac, delta_flow: o.deltaFlow, pit_gain: o.pitGain, choke: o.choke, rop: o.rop, rpm: o.rpm, wob: o.wob, mw_in: o.mwIn });
      }
      if ((this.pillAcc = (this.pillAcc || 0) + realDt) > 1) { this.pillAcc = 0; this.ui.hub.pill(); }
    } else if (this.running) {
      let simDt = realDt * this.speed;
      let n = 0;
      while (simDt > 1e-6 && n < 80) { const d = Math.min(0.1, simDt); this.sim.step(d); simDt -= d; n++; }
      const tr = this.trainer.tick(this.sim); if (tr) this.ui.onTrainingDone(tr);
    }
    const a = this.acc;
    a.chart += realDt; a.dom += realDt; a.clock += realDt;
    try {
      if (this.vis === '3d' && this.twin.ok) this.twin.frame(this.running ? realDt * Math.min(this.speed, 5) : 0);
      else if (this.views[this.vis]) this.views[this.vis].draw(this.sim, this.running ? realDt : 0);
      if (a.chart > 1 / 15) {
        a.chart = 0;
        for (const c of this.charts) if (c !== this.depth) c.draw(this.sim.history, this.sim.t);
        this.depth.draw(this.sim);
      }
      if (a.dom > 0.2) { a.dom = 0; this.ui.updateKpis(); this.ui.refreshers.forEach((f) => { try { f(); } catch (e) { /* ignore */ } }); }
      if (a.clock > 0.5) { a.clock = 0; this.ui.tickClock(); }
    } catch (e) {
      if (!this.errShown) { this.errShown = true; console.error(e); this.ui.toast('Display error: ' + e.message); }
    }
    requestAnimationFrame((t) => this.loop(t));
  }
}

// Fill any fields missing from an older saved well with current defaults.
function migrate(w) {
  const d = defaultWell();
  const out = { ...d, ...w };
  for (const k of ['mud', 'pumps', 'choke', 'reservoir', 'source', 'thermal', 'ime', 'gasModel']) out[k] = { ...d[k], ...(w[k] || {}) };
  if (!w.mud?.pvt) out.mud.pvt = { ...d.mud.pvt, cp: out.mud.beta ? 1 / out.mud.beta : d.mud.pvt.cp };
  return out;
}

// updater.js swaps in a newer downloaded version: then this copy stays idle
// (it can still be started with __MPD_BOOT__ if the stored version is refused)
let booted = false;
window.__MPD_BOOT__ = () => { if (!booted) { booted = true; boot(); } };
if (!window.__MPD_SWAP__) window.__MPD_BOOT__();
function boot() {
  initLang();
  const paintLang = () => document.querySelectorAll('.lang-btn').forEach((b) => { b.textContent = getLang() === 'ar' ? 'English' : 'عربي'; b.classList.add('no-i18n'); });
  paintLang();
  document.querySelectorAll('.lang-btn').forEach((b) => b.addEventListener('click', () => { setLang(getLang() === 'ar' ? 'en' : 'ar'); paintLang(); window.app?.charts?.forEach((c) => c.renderLegend?.()); }));
  signIn().then(({ auth, session }) => {
  try {
    window.app = new App();
    window.app.auth = auth; window.app.session = session;
    window.app.hub.token = session.token || window.app.hub.token || null;
    mountAccount(window.app.ui, auth, session);
    document.getElementById('boot')?.remove();
    window.__MPD_STARTED__?.();
  } catch (e) {
    console.error(e);
    const el = document.getElementById('boot-err');
    if (el) el.textContent = 'Start-up error: ' + e.message;
  }
}); }
