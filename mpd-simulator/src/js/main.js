// Entry point: owns the simulator, views, charts and the real-time loop.

import { Simulator } from './sim.js';
import { defaultWell } from './data.js';
import { StripChart, DepthChart, refreshChartColors } from './charts.js';
import { WellView, PidView, SurveyView, BhaView } from './view2d.js';
import { Twin3D } from './twin3d.js';
import { UI } from './ui.js';
import { onUnitsChange, units } from './units.js';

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
      v.cv.addEventListener('mousemove', (e) => {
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

  togglePause() { this.running = !this.running; this.ui.tickClock(); }

  restart(well) {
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
    if (this.running) {
      let simDt = realDt * this.speed;
      let n = 0;
      while (simDt > 1e-6 && n < 80) { const d = Math.min(0.1, simDt); this.sim.step(d); simDt -= d; n++; }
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
  for (const k of ['mud', 'pumps', 'choke', 'reservoir', 'source']) out[k] = { ...d[k], ...(w[k] || {}) };
  return out;
}

try {
  window.app = new App();
  document.getElementById('boot').remove();
} catch (e) {
  console.error(e);
  const el = document.getElementById('boot-err');
  if (el) el.textContent = 'Start-up error: ' + e.message;
}
