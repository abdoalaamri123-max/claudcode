// Graded training exercises. Each exercise sets up an event on the simulator,
// watches what the trainee does and what the well does, and scores the run.
// Scores are training aids built from simple, stated thresholds; they are not
// a competency assessment under any standard.

// points: full marks at or better than `good`, zero at or worse than `bad`
const pts = (v, good, bad, max) => {
  if (!Number.isFinite(v)) return 0;
  const f = good < bad ? (bad - v) / (bad - good) : (v - bad) / (good - bad);
  return Math.round(max * Math.max(0, Math.min(1, f)));
};
export const grade = (s) => (s >= 90 ? 'A' : s >= 80 ? 'B' : s >= 70 ? 'C' : s >= 60 ? 'D' : 'F');

export const EXERCISES = [
  {
    id: 'kick', title: 'Kick while drilling', duration: 900,
    brief: 'You drill into a zone 1.8 ppg over the planned pore pressure. Automatic kick response is off. Detect the influx, raise BHP to stop it without breaking down the shoe, then keep it controlled.',
    setup: (s) => { s.faults.kickExcess = 1.8; },
    onset: (s, o) => o.qInflux > 0,
    score: (m) => [
      { name: 'Response time after influx starts', value: m.response, unit: 's', points: pts(m.response, 60, 300, 30), max: 30 },
      { name: 'Influx volume taken', value: m.influx, unit: 'bbl', points: pts(m.influx, 2, 20, 30), max: 30 },
      { name: 'Time above fracture limit', value: m.tFrac, unit: 's', points: pts(m.tFrac, 0, 60, 20), max: 20 },
      { name: 'Influx stopped', value: m.stopped ? 'yes' : 'no', unit: '', points: m.stopped ? 20 : 0, max: 20 },
    ],
  },
  {
    id: 'connection', title: 'Connection under constant BHP', duration: 300,
    brief: 'Make a connection. Pumps ramp down and up while the MPD system must hold bottom-hole pressure. Watch the choke and the backpressure pump; intervene if BHP drifts.',
    setup: (s) => { s.ctl.mode = 'CBHP'; s.startConnection(); },
    onset: () => true,
    score: (m) => [
      { name: 'Largest BHP deviation from start', value: m.dev, unit: 'psi', points: pts(m.dev, 30, 200, 50), max: 50 },
      { name: 'Time below pore pressure', value: m.tPore, unit: 's', points: pts(m.tPore, 0, 30, 30), max: 30 },
      { name: 'Time above fracture limit', value: m.tFrac, unit: 's', points: pts(m.tFrac, 0, 30, 20), max: 20 },
    ],
  },
  {
    id: 'losses', title: 'Losses at the shoe', duration: 600,
    brief: 'The fracture gradient at the shoe is 1.3 ppg lower than planned. Recognise the losses and lower BHP without dropping below pore pressure.',
    setup: (s) => { s.faults.lossDrop = 1.3; },
    onset: (s, o) => o.qLoss > 0,
    score: (m) => [
      { name: 'Response time after losses start', value: m.response, unit: 's', points: pts(m.response, 60, 300, 30), max: 30 },
      { name: 'Mud lost', value: m.lost, unit: 'bbl', points: pts(m.lost, 10, 80, 40), max: 40 },
      { name: 'Time below pore pressure (over-correction)', value: m.tPore, unit: 's', points: pts(m.tPore, 0, 30, 30), max: 30 },
    ],
  },
  {
    id: 'choke', title: 'Choke plugging', duration: 300,
    brief: 'The MPD choke starts to plug (60 %). Backpressure rises. Recognise the plugging and keep BHP inside the window: switch chokes, adjust the set point or reduce flow.',
    setup: (s) => { s.faults.chokePlug = 0.6; },
    onset: () => true,
    score: (m) => [
      { name: 'Response time', value: m.response, unit: 's', points: pts(m.response, 60, 240, 30), max: 30 },
      { name: 'Largest BHP rise over start', value: m.rise, unit: 'psi', points: pts(m.rise, 100, 500, 40), max: 40 },
      { name: 'Time above fracture limit', value: m.tFrac, unit: 's', points: pts(m.tFrac, 0, 30, 30), max: 30 },
    ],
  },
];
export const EX = Object.fromEntries(EXERCISES.map((e) => [e.id, e]));

// operator inputs only: the set point that is active in the current mode, the
// mode itself and the pump rate (automatic controller moves are not counted)
const ctlKey = (s) => { const c = s.ctl; return [c.mode, c.mode === 'CBHP' ? Math.round(c.bhpSp) : c.mode === 'SBP' ? Math.round(c.sbpSp) : c.mode === 'MANUAL' ? Math.round(c.manual) : '', s.proc?.kind === 'connection' ? '' : Math.round(s.pump.sp)].join('|'); };
const STORE = 'humaid.mpd.training';

export class Trainer {
  constructor() { this.run = null; this.last = null; try { this.history = JSON.parse(localStorage.getItem(STORE) || '[]'); } catch (e) { this.history = []; } }
  start(sim, id, who = '') {
    const ex = EX[id]; if (!ex) throw new Error('unknown exercise ' + id);
    Object.assign(sim.faults, { pumpTrip: false, bpFail: false, chokePlug: 0, chokeWash: 0, chokeStuck: false, rcdLeak: 0, coriolisFail: false, kickExcess: 0, lossDrop: 0, pwdFail: false });
    sim.ctl.autoKick = false; // the trainee responds, not the automatic kick response
    const o = sim.out;
    this.run = { id, who, t0: sim.t, tLast: sim.t, bhp0: o.bhp, influx0: o.influxTotal || 0, loss0: o.lossTotal || 0, onsetT: null, actT: null, ctl0: null, peakPit: 0, dev: 0, rise: 0, tPore: 0, tFrac: 0, inflowT: 0, quietT: 0 };
    ex.setup(sim);
    this.run.ctl0 = ctlKey(sim);
    this.run.acks0 = this.ackCount(sim);
    sim.log('warn', `Training started: ${ex.title}.`);
  }
  ackCount(sim) { return (sim.am?.journal || []).filter((j) => j.ev === 'acknowledged').length; }
  tick(sim) {
    const r = this.run; if (!r) return null;
    const ex = EX[r.id], o = sim.out, dt = sim.t - r.tLast;
    if (dt <= 0) return null;
    r.tLast = sim.t;
    if (r.onsetT === null && ex.onset(sim, o)) r.onsetT = sim.t;
    const k = ctlKey(sim);
    if (r.actT === null && r.onsetT !== null && (k !== r.ctl0 || this.ackCount(sim) > r.acks0)) r.actT = sim.t;
    if (r.onsetT === null) { r.ctl0 = k; r.acks0 = this.ackCount(sim); } // actions before the event are not responses
    r.dev = Math.max(r.dev, Math.abs(o.bhp - r.bhp0));
    r.rise = Math.max(r.rise, o.bhp - r.bhp0);
    r.peakPit = Math.max(r.peakPit, o.pitGain || 0);
    if (o.marginPore < 0) r.tPore += dt;
    if (o.marginFrac < 0) r.tFrac += dt;
    if (o.qInflux > 0) { r.inflowT += dt; r.quietT = 0; } else if (r.inflowT > 0) r.quietT += dt;
    if (sim.t - r.t0 >= ex.duration) return this.finish(sim);
    return null;
  }
  metrics(sim) {
    const r = this.run, o = sim.out;
    const response = r.onsetT === null ? 0 : r.actT === null ? Infinity : Math.max(0, r.actT - r.onsetT);
    return { response, influx: (o.influxTotal || 0) - r.influx0, lost: (o.lossTotal || 0) - r.loss0, dev: r.dev, rise: Math.max(0, r.rise), tPore: r.tPore, tFrac: r.tFrac, stopped: r.inflowT > 0 && r.quietT >= 60, peakPit: r.peakPit };
  }
  finish(sim) {
    const r = this.run; if (!r) return null;
    const ex = EX[r.id], m = this.metrics(sim), items = ex.score(m);
    const score = items.reduce((a, i) => a + i.points, 0);
    const res = { id: r.id, title: ex.title, who: r.who, at: new Date().toISOString(), well: sim.well.name, simSeconds: Math.round(sim.t - r.t0), score, grade: grade(score), items: items.map((i) => ({ ...i, value: typeof i.value === 'number' ? (Number.isFinite(i.value) ? +i.value.toFixed(1) : 'no action') : i.value })) };
    this.history.unshift(res); this.history = this.history.slice(0, 100);
    try { localStorage.setItem(STORE, JSON.stringify(this.history)); } catch (e) { /* storage off */ }
    this.last = res; this.run = null;
    sim.log('info', `Training finished: ${ex.title}: ${score}/100 (${res.grade}).`);
    return res;
  }
  abort(sim) { if (this.run) { sim.log('info', 'Training stopped without a score.'); this.run = null; } }
}
