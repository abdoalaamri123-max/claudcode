// MPD simulation engine: hydraulics profile, annulus pressure dynamics with
// choke/backpressure pump, PI choke controller with model feed-forward,
// influx/loss, gas migration and expansion, drilling, tripping, casing,
// cementing, well-control and test procedures.

import { computeSurvey, surveyAt, holeAt, stringLayout, pipeAt, nodeDepths, annularVolume, stringVolume, ppfgAt, deepestShoe, CAP } from './well.js';
import { frictionGradient, bitPressureDrop, motorPressureDrop, cuttingsTransport, surgeEquivalentFlow } from './hydraulics.js';
import { Column, FLUIDS } from './fluids.js';
import { AlarmManager } from './alarms.js';
import { defaultPvt, defaultThermal, annulusT, pvtDensity, gasSlip, FrictionKF, Cusum, imeZone } from './physics.js';
import { PSI_PER_FT_PER_PPG as G } from './units.js';

const PATM = 14.7;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Simulator {
  constructor(well) {
    this.listeners = { event: [] };
    this.load(well);
  }

  on(name, fn) { (this.listeners[name] ||= []).push(fn); }
  emit(name, ...a) { (this.listeners[name] || []).forEach((f) => f(...a)); }

  load(well) {
    this.well = well;
    this.st = computeSurvey(well.survey);
    this.t = 0;
    this.wallStart = Date.now();
    this.bitMD = clamp(well.bitMD ?? well.holeTD, 0, well.holeTD);
    this.stringOverride = null;
    const mw = well.mud.mw;
    this.suction = { f: 'mud', dens: mw };
    this.pump = { sp: 650, q: 650, bpSp: 0, bp: 0, bpAuto: true, bpMinChokeFlow: 220 };
    this.ctl = {
      mode: 'CBHP', bhpSp: 0, sbpSp: 250, manual: 50, kp: 0.04, ki: 0.03, integ: 0, pos: 50, cmd: 50,
      rate: 12, minSbp: 30, autoKick: true, kickTimer: 0,
    };
    this.drill = { rpm: 120, wob: 18, ropSp: 45, rop: 0, onBottom: true, torque: 0, standPos: 40, hookload: 0, motorRpm: 0 };
    this.trip = { speed: 0, maxSpeed: 90, closedEnd: true, dir: 0 };
    this.faults = { pumpTrip: false, bpFail: false, chokePlug: 0, chokeWash: 0, chokeStuck: false, rcdLeak: 0, coriolisFail: false, kickExcess: 0, lossDrop: 0, pwdFail: false };
    this.pit = { vol: 620, ref: 620, tripTank: 40, gasOut: 0, gasRate: 0 };
    this.cuttings = { ca: 0 };
    // advanced estimation: Kalman friction multipliers, CUSUM detectors
    this.kfAnn = new FrictionKF({ r: 30 * 30 }); this.kfStr = new FrictionKF({ r: 60 * 60 });
    this.cusum = new Cusum({ k: 0.5, h: 6, sigma0: 6 }); this.advAccum = 0; this.cusumHold = 0;
    this.proc = null;
    this.events = [];
    this.alarms = {};
    this.am = new AlarmManager(this);
    this.history = [];
    this.histAccum = 0;
    this.influxTotal = 0; this.lossTotal = 0;
    this.out = {};
    this.layout = stringLayout(well, this.bitMD, this.stringOverride);
    this.pipe = new Column('mud', mw, stringVolume(this.layout));
    this.ann = new Column('mud', mw, annularVolume(well, this.layout, this.bitMD));
    this.sbp = 250;
    this.qInflux = 0; this.qLoss = 0;
    this.lastProfile = null;
    // Settle: compute once, then put the controller target at current BHP + 0
    this.computeProfile();
    this.ctl.bhpSp = Math.round(this.out.bhp);
    for (let i = 0; i < 400; i++) this.step(0.1, true);
    this.ctl.bhpSp = Math.round(this.out.bhp / 5) * 5;
    this.history = [];
    this.t = 0;
    this.log('info', `Simulator loaded: ${well.name}, bit at ${Math.round(this.bitMD)} ft MD, ${well.mud.name}.`);
  }

  log(level, msg) {
    const e = { t: this.t, level, msg, wall: new Date() };
    this.events.push(e);
    if (this.events.length > 400) this.events.shift();
    this.emit('event', e);
  }

  setAlarm(key, on, level, msg) {
    if (on && !this.alarms[key]) { this.alarms[key] = { level, msg, t: this.t }; this.am?.update(key, true, level, msg, this.t); this.log(level, msg); if (!this.am?.shelvedNow(this.am.items[key] || {})) this.emit('alarm', key, level, msg); }
    else if (!on && this.alarms[key]) { delete this.alarms[key]; this.am?.update(key, false, level, msg, this.t); this.log('info', `Cleared: ${msg.split(':')[0]}`); }
  }

  surveyAt(md) { return surveyAt(this.st, md); }
  tvd(md) { return surveyAt(this.st, md).tvd; }

  // ---------------- hydraulics profile ----------------
  computeProfile() {
    const w = this.well, mud = w.mud;
    const layout = this.layout;
    const nodes = nodeDepths(w, layout, this.bitMD, 60);
    const N = nodes.length;
    // interval data bottom-up for annulus volume coordinates
    const iv = [];
    for (let i = 1; i < N; i++) {
      const top = nodes[i - 1], bot = nodes[i], mid = (top + bot) / 2;
      const p = mid < this.bitMD ? pipeAt(layout, mid) : null;
      const h = holeAt(w, mid, p ? p.od : 0);
      // the bit has junk slots: treat it as a short restriction, not a plug
      const od = p ? (p.idx === 0 && !this.stringOverride ? Math.min(p.od, h.d * 0.75) : p.od) : 0;
      const cap = Math.max(0.0001, (h.d * h.d - od * od) / CAP);
      iv.push({ top, bot, mid, h, p, od, cap, vol: cap * (bot - top), tvdTop: this.tvd(top), tvdBot: this.tvd(bot) });
    }
    let cum = 0;
    for (let i = iv.length - 1; i >= 0; i--) { iv[i].vFromBot0 = cum; cum += iv[i].vol; iv[i].vFromBot1 = cum; }
    const annTotal = cum;

    const q = this.pump.q;
    const vp = this.pipeVelocity(); // ft/min, + down
    const rpm = this.drill.rpm;
    const cutDens = this.cuttings.ca * (21.7 - mud.mw);
    let P = this.sbp, afp = 0, hydro = 0;
    const pvt = mud.pvt || defaultPvt(mud), th = w.thermal || defaultThermal();
    const circ = q > 50;
    const prof = [{ md: 0, tvd: 0, P, dens: mud.mw, ecd: mud.mw, T: annulusT(0, th, circ) }];
    let regimeAtBit = 'static', vAnnBit = 0, minRt = 1;
    for (const s of iv) {
      // annulus entry is at the bottom: Column volume coordinate runs bottom-up
      // downhole density: surface density corrected for pressure and temperature (PVT)
      const T = annulusT((s.tvdTop + s.tvdBot) / 2, th, circ);
      const densAnn = pvtDensity(this.ann.avgDensity(s.vFromBot0, s.vFromBot1, mud.mw), P, T, pvt, th) + (s.p ? cutDens : 0);
      const qAnn = s.p ? q + this.qInflux : this.qInflux * 0.5;
      const qSurge = s.p ? surgeEquivalentFlow(vp, s.h.d, s.od, s.p.id, this.trip.closedEnd || !!this.stringOverride) : 0;
      const fr = frictionGradient(qAnn + qSurge, s.h.d, s.od, mud, { rpm: s.p ? rpm : 0 });
      const dTvd = s.tvdBot - s.tvdTop;
      const dh = G * densAnn * dTvd;
      const df = fr.grad * (s.bot - s.top);
      P += dh + df; hydro += dh; if (s.p) afp += df;
      if (s.p && s.bot <= this.bitMD + 1) {
        regimeAtBit = fr.regime; vAnnBit = fr.v * 60;
        const ct = cuttingsTransport(fr.v * 60, mud, s.h.d, s.od);
        if (s.h.kind === 'open') minRt = Math.min(minRt, ct.rt);
      }
      const tvd = s.tvdBot;
      const pf = ppfgAt(w, tvd);
      prof.push({ md: s.bot, tvd, P, dens: densAnn, ecd: tvd > 1 ? P / (G * tvd) : densAnn, pore: pf.pore + (s.bot >= w.reservoir.kickZoneTop ? this.faults.kickExcess : 0), frac: pf.frac - this.faults.lossDrop, kind: s.h.kind, hole: s.h.d, od: s.od, regime: fr.regime, T });
    }
    prof[0].pore = ppfgAt(w, 0).pore; prof[0].frac = ppfgAt(w, 0).frac;
    this.profile = prof;
    this.iv = iv;
    this.annTotal = annTotal;
    const at = (md) => {
      for (let i = 1; i < prof.length; i++) if (prof[i].md >= md) {
        const a = prof[i - 1], b = prof[i], f = (md - a.md) / (b.md - a.md || 1);
        return a.P + (b.P - a.P) * f;
      }
      return prof[prof.length - 1].P;
    };
    this.pressureAt = at;
    const bitTvd = this.tvd(this.bitMD);
    const pBit = at(this.bitMD);
    const tdTvd = this.tvd(w.holeTD);
    const pTD = at(w.holeTD);
    const bhp = pTD; // controlled bottom-hole pressure is referenced to hole TD
    const shoe = deepestShoe(w);
    const shoeMD = shoe ? shoe.shoe : 0;
    const shoeTvd = this.tvd(shoeMD);
    const pShoe = at(shoeMD);

    // string side
    let pipeHydro = 0, pipeFric = 0;
    const pipeTotal = this.pipe.total();
    let vPos = 0;
    for (const s of layout) {
      const steps = Math.max(1, Math.ceil((s.bottom - s.top) / 300));
      const segLen = (s.bottom - s.top) / steps;
      for (let k = 0; k < steps; k++) {
        const a = s.top + k * segLen, b = a + segLen;
        const vol = ((s.id * s.id) / CAP) * segLen;
        const tvdM = this.tvd((a + b) / 2);
        const dens = pvtDensity(this.pipe.avgDensity(vPos, Math.min(pipeTotal, vPos + vol), mud.mw), (this.out.spp || 0) + G * mud.mw * tvdM, annulusT(tvdM, th, circ), pvt, th);
        vPos += vol;
        pipeHydro += G * dens * (this.tvd(b) - this.tvd(a));
        if (s.id > 0) pipeFric += frictionGradient(q, s.id, 0, mud).grad * segLen;
      }
    }
    const bitDp = this.bitMD > 0 && !this.stringOverride ? bitPressureDrop(q, mud.mw, w.tfa) : 0;
    const motorDp = this.bitMD > 30 && !this.stringOverride ? motorPressureDrop(q, w.motorDp, 600, this.drill.onBottom ? this.drill.wob : 0) : 0;
    const spp = Math.max(0, pBit - pipeHydro + pipeFric + bitDp + motorDp);
    const pf = ppfgAt(w, tdTvd);
    const poreBit = (pf.pore + (w.holeTD >= w.reservoir.kickZoneTop ? this.faults.kickExcess : 0)) * G * tdTvd;
    const fracBit = (pf.frac - this.faults.lossDrop) * G * tdTvd;
    const shoeFrac = (ppfgAt(w, shoeTvd).frac - this.faults.lossDrop) * G * shoeTvd;

    Object.assign(this.out, {
      bhp, pBit, bitTvd, ecdBit: tdTvd > 1 ? bhp / (G * tdTvd) : mud.mw, ecdAtBit: bitTvd > 1 ? pBit / (G * bitTvd) : mud.mw, pTD, tdTvd, pShoe, shoeMD, shoeTvd,
      shoeEmw: shoeTvd > 1 ? pShoe / (G * shoeTvd) : 0, afp, hydro, pipeHydro, pipeFric, bitDp, motorDp, spp,
      poreBit, fracBit, shoeFrac, marginPore: bhp - poreBit, marginFrac: Math.min(fracBit - bhp, shoeFrac - pShoe),
      regime: regimeAtBit, vAnn: vAnnBit, rt: minRt, annVol: annTotal, pipeVol: pipeTotal,
      uTube: pipeHydro - (pBit - this.sbp - afp),
    });
  }

  pipeVelocity() {
    // ft/min, positive = moving down
    if (this.trip.dir) return this.trip.dir * this.trip.speed;
    if (this.drill.onBottom && this.drill.rop > 0) return this.drill.rop / 60;
    return 0;
  }

  // ---------------- choke ----------------
  chokeFlow(sbp, pos) {
    const f = this.faults;
    const kc = this.well.choke.kc * (1 - f.chokePlug) * (1 + f.chokeWash);
    const g = Math.pow(clamp(pos, 0, 100) / 100, 2);
    const top = this.ann.segs[this.ann.segs.length - 1];
    const sg = top && FLUIDS[top.f]?.gas ? 0.25 : (top?.dens || this.well.mud.mw) / 8.33;
    return kc * g * Math.sqrt(Math.max(0, sbp - 3) / sg);
  }

  chokeForFlow(q, sbp) {
    const f = this.faults;
    const kc = this.well.choke.kc * (1 - f.chokePlug * 0) * (1 + 0);
    const sg = (this.ann.segs[this.ann.segs.length - 1]?.dens || this.well.mud.mw) / 8.33;
    const denom = kc * Math.sqrt(Math.max(1, sbp - 3) / sg);
    return 100 * Math.sqrt(clamp(q / denom, 0, 1));
  }

  // ---------------- one time step ----------------
  step(dt, settling = false) {
    const w = this.well, mud = w.mud, f = this.faults, P = this.pump, C = this.ctl, D = this.drill;
    this.t += dt;
    if (this.proc) this.runProcedure(dt);

    // pumps
    const rigTarget = f.pumpTrip ? 0 : clamp(P.sp, 0, w.pumps.maxGpm);
    const ramp = w.pumps.ramp * dt * (f.pumpTrip ? 8 : 1);
    P.q += clamp(rigTarget - P.q, -ramp, ramp);
    if (P.bpAuto && C.mode !== 'MANUAL' && C.mode !== 'SHUTIN') P.bpSp = Math.max(0, P.bpMinChokeFlow - P.q);
    if (C.mode === 'SHUTIN') P.bpSp = 0;
    const bpTarget = f.bpFail ? 0 : clamp(P.bpSp, 0, 400);
    P.bp += clamp(bpTarget - P.bp, -40 * dt, 40 * dt);

    // pipe movement
    D.rop = 0;
    if (this.trip.dir) {
      const dmd = (this.trip.dir * this.trip.speed * dt) / 60;
      const nb = clamp(this.bitMD + dmd, 0, w.holeTD);
      if (nb === this.bitMD || nb <= 0 || nb >= w.holeTD) {
        if (this.trip.dir !== 0 && !settling) this.log('info', nb <= 0 ? 'String at surface: trip stopped.' : 'Bit on bottom: trip stopped.');
        this.trip.dir = 0;
      }
      D.standPos = (D.standPos - dmd + 930) % 93;
      this.bitMD = nb;
      D.onBottom = this.bitMD >= w.holeTD - 0.5 && !this.trip.dir;
    } else if (D.onBottom && P.q > 150 && !this.stringOverride && this.bitMD >= w.holeTD - 0.5) {
      const eff = clamp(D.wob / 18, 0, 1.6) * clamp((D.rpm + 60) / 180, 0.3, 1.3);
      D.rop = D.ropSp * Math.min(1.3, eff);
      const dmd = (D.rop * dt) / 3600;
      this.bitMD += dmd;
      w.holeTD = Math.max(w.holeTD, this.bitMD);
      const oh = w.openHole[w.openHole.length - 1];
      if (oh && oh.dia === w.bitSize) oh.bottom = w.holeTD;
      else w.openHole.push({ top: w.holeTD - dmd, bottom: w.holeTD, dia: w.bitSize, ff: 0.25 });
      D.standPos -= dmd;
      if (D.standPos < 0) { D.standPos += 93; }
    }
    if (this.bitMD < w.holeTD - 0.5 && !this.trip.dir) D.onBottom = false;
    D.motorRpm = !this.stringOverride ? 0.16 * P.q : 0;
    const steelW = this.layout.reduce((s, x) => s + 2.67 * (x.od * x.od - x.id * x.id) * (x.bottom - x.top), 0) / 1000;
    const bf = 1 - mud.mw / 65.5;
    const drag = 0.012 * this.bitMD / 100;
    D.hookload = 45 + steelW * bf - (D.onBottom ? D.wob : 0) + (this.trip.dir < 0 ? drag : this.trip.dir > 0 ? -drag : 0);
    D.torque = D.rpm > 0 ? 1.5 + 0.0009 * this.bitMD + (D.onBottom ? 0.11 * D.wob * (w.bitSize / 8.5) : 0) : 0;

    // geometry update
    this.layout = stringLayout(w, this.bitMD, this.stringOverride);
    const pipeCap = stringVolume(this.layout);
    const annCap = annularVolume(w, this.layout, this.bitMD);

    // string: pump in at top, out at bit into annulus bottom
    const dvPump = (P.q * dt) / 60 / 42;
    this.pipe.pushEntry(this.suction.f, this.suction.dens, dvPump);
    let excess = this.pipe.total() - pipeCap;
    let toAnn = [];
    if (excess > 0) toAnn = this.pipe.takeExit(excess);
    else this.pipe.pushEntry('mud', mud.mw, -excess); // fill from top (trip tank)
    for (const x of toAnn) this.ann.pushEntry(x.f, x.dens, x.vol);

    // influx (gas) and losses at the bottom of the open hole
    if (this.qInflux > 0) {
      const v = (this.qInflux * dt) / 60 / 42;
      const pAbs = this.out.pTD + PATM;
      const s0 = this.ann.segs[0];
      if (s0 && s0.f === 'gas') { s0.n += v * pAbs; s0.vol += v; }
      else this.ann.segs.unshift({ f: 'gas', dens: 1.8, vol: v, n: v * pAbs });
      this.influxTotal += v;
    }
    if (this.qLoss > 0) {
      const v = (this.qLoss * dt) / 60 / 42;
      this.ann.takeEntry(v);
      this.lossTotal += v;
    }
    // gas: migrate and re-size with the local pressure
    this.updateGas(dt);

    // after an instantaneous change of geometry (casing run start, phase
    // change, well edit) re-fit the columns without a pressure transient
    if (this.teleported) {
      this.teleported = false;
      const d = this.ann.total() - annCap;
      if (d > 0) this.ann.takeExit(d); else this.ann.pushExit('mud', mud.mw, -d);
    }
    // annulus pressure (implicit in the choke term)
    const gasVol = this.ann.segs.reduce((s, x) => s + (FLUIDS[x.f]?.gas ? x.vol : 0), 0);
    const liqVol = Math.max(1, annCap - gasVol);
    const pAvg = Math.max(50, (this.out.bhp || 2000) * 0.5 + PATM);
    const compl = liqVol / mud.beta + gasVol / pAvg; // bbl/psi
    const annContent = this.ann.total();
    const dvNet = annContent - annCap; // bbl that must leave (or + pressure)
    const leakK = f.rcdLeak * 0.9; // gpm per sqrt(psi)
    const dvBp = (P.bp * dt) / 60 / 42;
    let pos = C.pos;
    const solve = (p) => {
      const out = ((this.chokeFlow(p, pos) + leakK * Math.sqrt(Math.max(0, p))) * dt) / 60 / 42;
      return this.sbp + (dvNet + dvBp - out) / compl - p;
    };
    let lo = 0, hi = Math.max(this.sbp + (Math.max(0, dvNet + dvBp)) / compl + 10, 10);
    if (solve(0) <= 0) { this.sbp = 0; } else {
      for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (solve(m) > 0) lo = m; else hi = m; }
      this.sbp = (lo + hi) / 2;
    }
    const qChoke = this.chokeFlow(this.sbp, pos);
    const qLeak = leakK * Math.sqrt(this.sbp);
    // volume that actually left the annulus through the choke line
    const dvOutAnn = ((qChoke + qLeak) * dt) / 60 / 42 - dvBp;
    const stored = (this.sbp - (this.prevSbp ?? this.sbp)) * compl; void stored;
    this.prevSbp = this.sbp;
    let gasOut = 0;
    // keep the tracked column equal to the hole capacity
    const leave = this.ann.total() - annCap;
    if (leave > 0) {
      const pieces = this.ann.takeExit(leave);
      for (const x of pieces) if (FLUIDS[x.f]?.gas) gasOut += x.vol;
    } else if (leave < 0) this.ann.pushExit('mud', mud.mw, -leave);
    void dvOutAnn;
    this.pit.gasRate = gasOut > 0 ? (gasOut / dt) * 60 : this.pit.gasRate * 0.9;
    this.pit.gasOut += gasOut;

    // pits: suction for rig + BP pumps; returns through choke & RCD leak
    const qGasOutGpm = (gasOut / dt) * 60 * 42;
    const returnsLiquid = Math.max(0, qChoke + qLeak - qGasOutGpm);
    this.pit.vol += ((returnsLiquid - P.q - P.bp) * dt) / 60 / 42;

    // cuttings loading
    const aBit = w.bitSize * w.bitSize;
    const caTarget = D.rop > 0 && P.q > 100 ? (D.rop * aBit) / (1471 * P.q) / Math.max(0.35, this.out.rt || 0.6) : 0;
    const lag = Math.max(60, (annCap * 42) / Math.max(50, P.q) * 60);
    this.cuttings.ca += ((caTarget - this.cuttings.ca) * dt) / lag;

    // hydraulics
    this.computeProfile();

    // influx / losses for next step
    const o = this.out;
    const tdPore = (ppfgAt(w, o.tdTvd).pore + (w.holeTD >= w.reservoir.kickZoneTop ? f.kickExcess : 0)) * G * o.tdTvd;
    this.qInflux = o.pTD < tdPore ? w.reservoir.pi * (tdPore - o.pTD) : 0;
    let worst = -1e9;
    for (const n of this.profile) if (n.kind === 'open' || n.md === o.shoeMD) worst = Math.max(worst, n.P - n.frac * G * n.tvd);
    const lossFloor = (f.lossDrop > 0 ? 0 : 0);
    this.qLoss = worst > lossFloor ? Math.min(1500, w.reservoir.lossII * worst) : 0;

    // controller
    this.control(dt, qChoke);

    // measurements
    const flowOut = qChoke + qLeak - P.bp; // returns measured by Coriolis minus BP pump
    if (!f.coriolisFail) this.lastCoriolis = flowOut;
    Object.assign(o, {
      sbp: this.sbp, qIn: P.q, qBp: P.bp, qChoke, qLeak, flowOut: f.coriolisFail ? this.lastCoriolis ?? flowOut : flowOut,
      deltaFlow: (f.coriolisFail ? this.lastCoriolis ?? flowOut : flowOut) - P.q,
      choke: C.pos, sbpSp: C.sbpSp, bhpSp: C.bhpSp, pitGain: this.pit.vol - this.pit.ref, pit: this.pit.vol,
      qInflux: this.qInflux, qLoss: this.qLoss, gasRate: this.pit.gasRate, influxTotal: this.influxTotal, lossTotal: this.lossTotal,
      bitMD: this.bitMD, holeTD: w.holeTD, rop: D.rop, rpm: D.rpm, wob: D.onBottom ? D.wob : 0, torque: D.torque, hookload: D.hookload,
      pwd: f.pwdFail ? NaN : o.pBit, spm: P.q / (w.pumps.bblPerStk * 42), gasInHole: gasVol, ca: this.cuttings.ca,
    });

    if (!settling) {
      this.advanced(dt, { pwd: o.pwd, spp: o.spp, dq: o.deltaFlow, pit: o.pitGain, qIn: P.q });
      this.checkAlarms(dt);
      this.histAccum += dt;
      if (this.histAccum >= 1) {
        this.histAccum = 0;
        this.history.push({
          t: this.t, bhp: o.bhp, sbp: o.sbp, spp: o.spp, bhpSp: C.mode === 'CBHP' ? C.bhpSp : NaN, sbpSp: C.mode !== 'MANUAL' ? C.sbpSp : NaN,
          pore: o.poreBit, frac: o.fracBit, qIn: o.qIn, qOut: o.flowOut, qBp: o.qBp, dq: o.deltaFlow, choke: o.choke, pit: o.pitGain,
          ecd: o.ecdBit, md: this.bitMD, tvd: o.bitTvd, rop: o.rop, gas: o.gasInHole,
        });
        if (this.history.length > 21600) this.history.shift();
      }
    }
  }

  // ---------------- live (real-time advisory) step ----------------
  // m: measured channels in engine units (see live.js). The hydraulic model
  // runs on the measured flow, SBP, bit depth and mud density, and reports
  // the modelled BHP/ECD, the SBP needed to hold the BHP target and alarms.
  liveStep(dt, m, opt = {}) {
    const w = this.well, mud = w.mud, P = this.pump, C = this.ctl, D = this.drill;
    this.t += dt;
    this.live = true;
    C.mode = 'LIVE';
    const prevBit = this.bitMD;
    if (isFinite(m.holeTD) && m.holeTD > w.holeTD + 0.5) {
      const top = w.holeTD;
      w.holeTD = m.holeTD;
      const oh = w.openHole[w.openHole.length - 1];
      if (oh && oh.dia === w.bitSize && Math.abs(oh.bottom - top) < 1) oh.bottom = w.holeTD;
      else w.openHole.push({ top, bottom: w.holeTD, dia: w.bitSize, ff: 0.25 });
    }
    if (isFinite(m.bitMD)) this.bitMD = clamp(m.bitMD, 0, w.holeTD);
    // pipe speed from the depth signal (smoothed) for surge / swab
    const vInst = dt > 0 ? ((this.bitMD - prevBit) / dt) * 60 : 0; // ft/min
    this.liveV = (this.liveV ?? 0) * 0.85 + vInst * 0.15;
    const drilling = isFinite(m.rop) && m.rop > 0.5 && this.bitMD >= w.holeTD - 1;
    this.trip.dir = !drilling && Math.abs(this.liveV) > 3 ? Math.sign(this.liveV) : 0;
    this.trip.speed = Math.abs(this.liveV);
    D.onBottom = this.bitMD >= w.holeTD - 1;
    P.q = isFinite(m.qIn) ? Math.max(0, m.qIn) : 0; P.sp = P.q;
    P.bp = isFinite(m.qBp) ? Math.max(0, m.qBp) : 0;
    if (isFinite(m.sbp)) this.sbp = Math.max(0, m.sbp);
    if (isFinite(m.choke)) C.pos = m.choke;
    if (isFinite(m.rpm)) D.rpm = m.rpm;
    if (isFinite(m.wob)) D.wob = m.wob;
    D.rop = isFinite(m.rop) ? m.rop : 0;
    if (isFinite(m.torque)) D.torque = m.torque;
    if (isFinite(m.hookload)) D.hookload = m.hookload;
    this.suction = { f: 'mud', dens: isFinite(m.mwIn) && m.mwIn > 5 ? m.mwIn : mud.mw };

    // geometry and fluid transport with the measured flow
    this.layout = stringLayout(w, this.bitMD, this.stringOverride);
    const pipeCap = stringVolume(this.layout);
    const annCap = annularVolume(w, this.layout, this.bitMD);
    this.pipe.pushEntry(this.suction.f, this.suction.dens, (P.q * dt) / 60 / 42);
    const ex = this.pipe.total() - pipeCap;
    if (ex > 0) for (const x of this.pipe.takeExit(ex)) this.ann.pushEntry(x.f, x.dens, x.vol);
    else this.pipe.pushEntry('mud', this.suction.dens, -ex);
    const lv = this.ann.total() - annCap;
    if (lv > 0) this.ann.takeExit(lv); else if (lv < 0) this.ann.pushExit('mud', this.suction.dens, -lv);
    this.qInflux = 0; this.qLoss = 0;
    const aBit = w.bitSize * w.bitSize;
    const caT = D.rop > 0 && P.q > 100 ? (D.rop * aBit) / (1471 * P.q) / Math.max(0.35, this.out.rt || 0.6) : 0;
    const lag = Math.max(60, ((annCap * 42) / Math.max(50, P.q)) * 60);
    this.cuttings.ca += ((caT - this.cuttings.ca) * dt) / lag;
    this.computeProfile();
    const o = this.out;

    // PWD calibration: slow bias between measured and modelled pressure at the bit
    const ready = isFinite(m.qIn) && isFinite(m.sbp) && isFinite(m.bitMD);
    this.liveReady = ready ? (this.liveReady || 0) + dt : 0;
    const settled = this.liveReady > 4;
    const pwdOk = isFinite(m.pwd) && m.pwd > 0;
    if (pwdOk && settled) { const e = m.pwd - o.pBit; this.pwdBias = this.pwdBias === undefined ? e : this.pwdBias + (e - this.pwdBias) * Math.min(1, dt / 120); }
    const bias = opt.pwdCal && this.pwdBias !== undefined ? this.pwdBias : 0;
    const bhpModel = o.bhp;
    const bhpEst = bhpModel + bias;
    if (!this.liveInit && settled) { C.bhpSp = Math.round(bhpEst / 5) * 5; this.liveInit = true; }
    const sbpRec = clamp(C.bhpSp - (bhpEst - this.sbp), C.minSbp, 1800);
    C.sbpSp = isFinite(m.sbpSpExt) ? m.sbpSpExt : sbpRec;

    // flow and pit trends
    const qOut = isFinite(m.flowOut) ? m.flowOut : NaN;
    const dq = isFinite(qOut) ? qOut - P.q - P.bp : NaN;
    if (!isFinite(this.dqF)) this.dqF = dq;
    else if (isFinite(dq)) this.dqF += (dq - this.dqF) * Math.min(1, dt / 10);
    if (isFinite(m.pit)) { if (this.pit.refLive === undefined) this.pit.refLive = m.pit; this.pit.vol = m.pit; this.pit.ref = this.pit.refLive; }
    const pitGain = isFinite(m.pit) ? m.pit - this.pit.ref : NaN;
    this.pitHist = this.pitHist || [];
    if (isFinite(pitGain)) { this.pitHist.push([this.t, pitGain]); while (this.pitHist.length && this.t - this.pitHist[0][0] > 120) this.pitHist.shift(); }
    const pitTrend = this.pitHist.length > 5 ? ((this.pitHist[this.pitHist.length - 1][1] - this.pitHist[0][1]) / Math.max(1, this.t - this.pitHist[0][0])) * 60 : 0; // bbl/min
    const tdTvd = o.tdTvd;
    Object.assign(o, {
      bhp: bhpEst, bhpModel, pwdMeas: pwdOk ? m.pwd : NaN, pwdBias: this.pwdBias, ecdBit: tdTvd > 1 ? bhpEst / (G * tdTvd) : mud.mw,
      marginPore: bhpEst - o.poreBit, marginFrac: Math.min(o.fracBit - bhpEst, o.shoeFrac - o.pShoe - bias),
      sbp: this.sbp, sbpRec, sbpSp: C.sbpSp, bhpSp: C.bhpSp, qIn: P.q, qBp: P.bp, qChoke: isFinite(qOut) ? qOut : P.q, qLeak: 0,
      flowOut: qOut, deltaFlow: this.dqF, choke: C.pos, pitGain, pit: this.pit.vol, pitTrend, qInflux: 0, qLoss: 0, gasRate: 0,
      influxTotal: 0, lossTotal: 0, bitMD: this.bitMD, holeTD: w.holeTD, rop: D.rop, rpm: D.rpm, wob: D.wob, torque: D.torque, hookload: D.hookload,
      pwd: pwdOk ? m.pwd : o.pBit + bias, spm: isFinite(m.spm) ? m.spm : P.q / (w.pumps.bblPerStk * 42), gasInHole: 0, ca: this.cuttings.ca,
      sppMeas: isFinite(m.spp) ? m.spp : NaN, sppModel: o.spp, spp: isFinite(m.spp) ? m.spp : o.spp, mwIn: this.suction.dens, mwOut: m.mwOut, gasPct: m.gas,
    });

    if (settled) this.advanced(dt, { pwd: pwdOk ? m.pwd : NaN, spp: o.sppMeas, dq, pit: pitGain, qIn: P.q }, bias);
    // alarms (advisory)
    const lim = opt.limits || { dq: 15, pit: 5, pitRate: 1, pwdDev: 150 };
    this.setAlarm('underbalance', o.marginPore < 0, 'crit', 'Kick risk: estimated BHP below pore pressure');
    this.setAlarm('frac', o.marginFrac < 0, 'crit', 'Loss risk: estimated pressure above fracture gradient');
    this.setAlarm('influx', (this.dqF > lim.dq) || (pitTrend > lim.pitRate && pitGain > lim.pit), 'crit', 'Possible influx: flow out / pit volume rising');
    this.setAlarm('loss', (this.dqF < -lim.dq) || (pitTrend < -lim.pitRate && pitGain < -lim.pit), 'warn', 'Possible losses: flow out / pit volume falling');
    this.setAlarm('sbpHigh', this.sbp > 1200, 'warn', 'SBP above 1,200 psi RCD working limit');
    this.setAlarm('pwdDev', pwdOk && Math.abs(m.pwd - o.pBit) > lim.pwdDev, 'warn', 'Model and PWD differ by more than the limit: check well data / calibrate');
    this.setAlarm('sbpDev', this.liveInit && Math.abs(this.sbp - sbpRec) > 75 && P.q > 50, 'warn', 'SBP is away from the value needed to hold the BHP target');
    this.setAlarm('stale', !!opt.stale, 'crit', 'Live data stale: no update from the source');
    this.setAlarm('missing', !!(opt.missing && opt.missing.length), 'warn', `Live channels missing: ${(opt.missing || []).join(', ')}`);

    this.histAccum += dt;
    if (this.histAccum >= 1) {
      this.histAccum = 0;
      this.history.push({
        t: this.t, bhp: o.bhp, sbp: o.sbp, spp: o.spp, bhpSp: C.bhpSp, sbpSp: sbpRec, pore: o.poreBit, frac: o.fracBit, qIn: o.qIn, qOut: o.flowOut, qBp: o.qBp,
        dq: o.deltaFlow, choke: o.choke, pit: o.pitGain, ecd: o.ecdBit, md: this.bitMD, tvd: o.bitTvd, rop: o.rop, gas: 0, pwd: o.pwdMeas,
      });
      if (this.history.length > 21600) this.history.shift();
    }
  }

  // Advanced estimation at 1 Hz: Kalman friction multipliers (PWD -> annulus,
  // SPP -> string), CUSUM on Δflow, BHP uncertainty and the IME zone.
  advanced(dt, m, bias = 0) {
    this.advAccum += dt;
    if (this.advAccum < 1) return;
    const step = this.advAccum; this.advAccum = 0;
    const o = this.out;
    const base = o.pBit - o.afp;
    if (Number.isFinite(m.pwd)) this.kfAnn.update(m.pwd, base + bias * 0, o.afp, step);
    if (Number.isFinite(m.spp) && o.pipeFric > 5) this.kfStr.update(m.spp, o.spp - o.pipeFric, o.pipeFric, step);
    const th = this.kfAnn.theta;
    o.fricMult = th; o.fricMultStr = this.kfStr.theta;
    o.bhpKalman = o.bhp - (o.bhpModel !== undefined ? o.bhp - o.bhpModel : 0) + (th - 1) * o.afp;
    o.bhpSigma = this.kfAnn.n ? this.kfAnn.sigmaPsi(o.afp) : NaN;
    // CUSUM runs only with a steady pump rate (max-min < 15 gpm over 60 s);
    // after each change it first learns the Δflow baseline for 30 s (drilling
    // new hole, steel displacement and meter offsets give a steady Δflow that
    // is not an influx), then watches the deviation from that baseline.
    const qh = (this.qHist ||= []);
    qh.push(m.qIn); if (qh.length > 60) qh.shift();
    const steady = m.qIn >= 100 && qh.length >= 60 && Math.max(...qh) - Math.min(...qh) < 15;
    if (!steady || !Number.isFinite(m.dq)) { this.cusum.reset(); this.dqBase = undefined; this.warm = 0; this.cusumHold = 1; }
    else if ((this.warm = (this.warm || 0) + 1) <= 30) { this.cusumHold = 1; this.dqBase = this.dqBase === undefined ? m.dq : this.dqBase + (m.dq - this.dqBase) / this.warm; }
    else {
      this.cusumHold = 0;
      this.cusum.update(m.dq - this.dqBase);
      if (!this.cusum.up && !this.cusum.dn) this.dqBase += (m.dq - this.dqBase) * Math.min(1, step / 900);
    }
    o.dqBase = this.dqBase;
    o.cusumUp = this.cusum.sp; o.cusumDn = this.cusum.sn; o.cusumH = this.cusum.h;
    this.setAlarm('cusumInflux', this.cusum.up, 'warn', 'Early influx trend: flow-out minus flow-in has shifted up (CUSUM)');
    this.setAlarm('cusumLoss', this.cusum.dn, 'warn', 'Early loss trend: flow-out minus flow-in has shifted down (CUSUM)');
    // Influx Management Envelope position
    const g = this.imeGeometry();
    if (g) {
      const V = Math.max(0, Number.isFinite(m.pit) ? m.pit : 0, o.gasInHole || 0);
      const z = imeZone(V, o.sbp ?? this.sbp, g);
      o.ime = { ...z, V, sbp: o.sbp ?? this.sbp };
      this.setAlarm('imeRed', z.zone === 'red' && V > 0.5, 'crit', 'Outside the Influx Management Envelope: follow the well-control (shut-in) procedure');
    }
  }

  // geometry for the IME at the current hole state
  imeGeometry() {
    const w = this.well, o = this.out, iv = this.iv;
    if (!iv || !iv.length || !(o.tdTvd > 100)) return null;
    const capAtMd = (md) => { for (const s of iv) if (md >= s.top && md <= s.bot) return s.cap; return iv[iv.length - 1].cap; };
    const ime = w.ime || {};
    return {
      tvd: o.tdTvd, shoeTvd: Math.max(1, o.shoeTvd || 1), mw: w.mud.mw, shoeFrac: o.shoeFrac || 1e9,
      sbpLimit: ime.sbpLimit ?? 1200, gasGrad: ime.gasGrad ?? 0.1, vLimit: ime.vLimit ?? 20,
      capBot: capAtMd(Math.max(0, this.bitMD - 5)), capShoe: capAtMd(Math.max(1, o.shoeMD || 1)), capTop: capAtMd(5),
    };
  }

  // leave live mode: settle the model at the current state
  endLive() {
    this.live = false; this.liveInit = false; this.liveReady = 0; this.pwdBias = undefined; this.dqF = undefined; this.pitHist = []; this.pit.refLive = undefined;
    this.kfAnn = new FrictionKF({ r: 30 * 30 }); this.kfStr = new FrictionKF({ r: 60 * 60 }); this.cusum.reset(); this.qHist = []; this.warm = 0; this.dqBase = undefined;
    this.ctl.mode = 'CBHP'; this.ctl.bhpSp = Math.round(this.out.bhp); this.trip.dir = 0;
    for (const k of ['stale', 'missing', 'pwdDev', 'sbpDev']) this.setAlarm(k, false, 'info', k);
  }

  updateGas(dt) {
    const segs = this.ann.segs;
    if (!segs.some((s) => FLUIDS[s.f]?.gas)) return;
    const total = this.ann.total();
    let pos = 0;
    const iv = this.iv || [];
    const mdAtVol = (v) => {
      for (const s of iv) if (v >= s.vFromBot0 && v <= s.vFromBot1) return s.bot - ((v - s.vFromBot0) / (s.cap || 1));
      return 0;
    };
    const capAt = (v) => { for (const s of iv) if (v >= s.vFromBot0 && v <= s.vFromBot1) return s.cap; return 0.1; };
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      if (FLUIDS[s.f]?.gas) {
        const mid = pos + s.vol / 2;
        const md = mdAtVol(Math.min(total, mid));
        const p = (this.pressureAt ? this.pressureAt(md) : 1000) + PATM;
        s.vol = Math.max(1e-5, s.n / p);
        s.md = md;
        // slip: swap liquid above the gas to below it (OBM solubility ignored)
        const inc = this.surveyAt(md).inc * Math.PI / 180;
        // drift flux: (C0-1)·v_mix + Harmathy rise velocity (see physics.js)
        const vMix = ((this.pump.q + this.qInflux) / 42 / 60) / Math.max(0.005, capAt(mid)); // ft/s
        const slip = gasSlip(vMix, this.well.mud.mw, inc, this.well.gasModel);
        const dv = slip * dt * capAt(mid);
        const above = segs[i + 1];
        if (above && !FLUIDS[above.f]?.gas && dv > 0) {
          const t = Math.min(dv, above.vol);
          above.vol -= t;
          const below = segs[i - 1];
          if (below && below.f === above.f && Math.abs(below.dens - above.dens) < 1e-3) below.vol += t;
          else { segs.splice(i, 0, { f: above.f, dens: above.dens, vol: t }); i++; }
          if (above.vol <= 1e-9) segs.splice(segs.indexOf(above), 1);
        }
      }
      pos += s.vol;
    }
    this.ann.merge();
  }

  control(dt, qChoke) {
    const C = this.ctl, o = this.out, f = this.faults;
    if (C.mode === 'CBHP') {
      const bhpMeas = isFinite(o.pwd) ? o.bhp : o.bhp; // model estimate when PWD fails
      C.sbpSp = clamp(C.bhpSp - (bhpMeas - this.sbp), C.minSbp, 1800);
    }
    if (C.mode === 'MANUAL') C.cmd = C.manual;
    else if (C.mode === 'SHUTIN') C.cmd = 0;
    else {
      const qThrough = Math.max(1, this.pump.q + this.pump.bp + this.qInflux - this.qLoss + (o.gasRate || 0) * 42 * 0.2);
      const ff = this.chokeForFlow(qThrough, C.sbpSp);
      const e = this.sbp - C.sbpSp; // positive -> open
      C.integ = clamp(C.integ + C.ki * e * dt, -60, 60);
      C.cmd = clamp(ff + C.kp * e + C.integ, 0, 100);
    }
    if (!f.chokeStuck) C.pos += clamp(C.cmd - C.pos, -C.rate * dt, C.rate * dt);
    // automatic influx response: raise BHP target in steps
    if (C.mode === 'CBHP' && C.autoKick && this.alarms.influx) {
      C.kickTimer += dt;
      if (C.kickTimer > 20) { C.kickTimer = 0; C.bhpSp += 50; this.log('warn', `Auto influx response: BHP setpoint raised to ${Math.round(C.bhpSp)} psi.`); }
    } else C.kickTimer = 0;
    void qChoke;
  }

  checkAlarms() {
    const o = this.out;
    this.setAlarm('underbalance', o.marginPore < 0, 'crit', 'Kick risk: BHP below pore pressure');
    this.setAlarm('frac', o.marginFrac < 0, 'crit', 'Loss risk: pressure above fracture gradient');
    this.setAlarm('influx', o.deltaFlow > 15 && o.qInflux > 0.5, 'crit', 'Influx detected: flow out exceeds flow in');
    this.setAlarm('loss', o.deltaFlow < -15 && o.qLoss > 0.5, 'warn', 'Losses detected: flow out below flow in');
    this.setAlarm('pit', Math.abs(o.pitGain) > 10, 'warn', `Pit volume change: ${o.pitGain > 0 ? 'gain' : 'loss'} over 10 bbl`);
    this.setAlarm('sbpHigh', o.sbp > 1200, 'warn', 'SBP above 1,200 psi RCD working limit');
    this.setAlarm('chokeSat', this.ctl.mode !== 'MANUAL' && this.ctl.mode !== 'SHUTIN' && (this.ctl.pos > 97 || this.ctl.pos < 1.5) && o.qChoke > 5, 'warn', 'Choke saturated: controller at its limit');
    this.setAlarm('gasSurface', o.gasRate > 0.2, 'crit', 'Gas at surface: route returns through the MGS');
    this.setAlarm('pump', this.faults.pumpTrip, 'warn', 'Rig pumps tripped');
    this.setAlarm('rcd', this.faults.rcdLeak > 0, 'warn', 'RCD sealing element leaking');
    this.setAlarm('coriolis', this.faults.coriolisFail, 'warn', 'Coriolis flowmeter frozen');
  }

  // ---------------- operations ----------------
  teleportBit(md) {
    this.bitMD = clamp(md, 0, this.well.holeTD);
    this.trip.dir = 0;
    this.drill.onBottom = this.bitMD >= this.well.holeTD - 0.5;
    this.teleported = true;
  }

  setTrip(dir) {
    if (dir && this.drill.onBottom && dir > 0) { this.log('info', 'Bit already on bottom.'); return; }
    this.trip.dir = dir;
    if (dir) { this.drill.onBottom = false; this.log('info', `${dir > 0 ? 'RIH' : 'POOH'} at ${this.trip.speed} ft/min (${this.trip.closedEnd ? 'closed' : 'open'} end).`); }
    else this.log('info', 'Pipe movement stopped.');
  }

  goOnBottom(on) {
    if (on && this.bitMD < this.well.holeTD - 0.5) { this.log('warn', 'Bit is off bottom: run in hole first.'); return; }
    this.drill.onBottom = on; this.trip.dir = 0;
    this.log('info', on ? 'On bottom: drilling.' : 'Off bottom.');
  }

  startConnection() {
    this.proc = { kind: 'connection', phase: 'rampdown', t: 0, q0: this.pump.sp, rpm0: this.drill.rpm };
    this.drill.onBottom = false;
    this.log('info', 'Connection started: ramping pumps down with MPD holding BHP.');
  }

  shutIn() {
    this.pump.sp = 0; this.drill.rpm = 0; this.trip.dir = 0; this.drill.onBottom = false;
    this.ctl.prevMode = this.ctl.mode; this.ctl.mode = 'SHUTIN';
    this.proc = { kind: 'shutin', t: 0 };
    this.log('warn', 'Well shut in on the MPD choke: pumps off, choke closing.');
  }

  startKill(method, kmw, rate, margin = 50) {
    const o = this.out;
    const form = Math.max(o.bhp, o.poreBit);
    this.ctl.mode = 'CBHP';
    this.ctl.bhpSp = Math.round(form + margin);
    this.pump.sp = rate;
    if (method === 'ww') this.suction = { f: 'kill', dens: kmw };
    this.proc = { kind: 'kill', method, kmw, t: 0, startVol: this.pipe.total() + this.ann.total() };
    this.log('warn', `${method === 'ww' ? 'Wait & Weight' : "Driller's method"} kill started at ${rate} gpm, BHP held at ${this.ctl.bhpSp} psi${method === 'ww' ? `, KMW ${kmw.toFixed(2)} ppg` : ''}.`);
  }

  startFit(type, targetEmw, stepPsi, holdSec) {
    this.pump.sp = 0;
    this.ctl.mode = 'SBP';
    this.proc = { kind: 'fit', type, targetEmw, stepPsi, holdSec, t: 0, rows: [], startSbp: this.sbp, phase: 'settle' };
    this.ctl.sbpSp = this.sbp;
    this.log('info', `${type} started: stepping SBP by ${stepPsi} psi every ${holdSec} s to ${targetEmw} ppg EMW at the shoe.`);
  }

  startFingerprint(rates, holdSec) {
    this.proc = { kind: 'fp', rates, holdSec, i: 0, t: 0, rows: [], acc: [] };
    this.ctl.mode = 'CBHP';
    this.pump.sp = rates[0];
    this.drill.onBottom = false;
    this.log('info', `MPD fingerprint started: ${rates.join(', ')} gpm, ${holdSec} s per step.`);
  }

  startCement(prog, withMpd) {
    // prog: [{f, dens, vol}] pumped in order, then displacement.
    this.proc = { kind: 'cement', queue: prog.map((x) => ({ ...x, left: x.vol })), withMpd, t: 0, pumped: 0 };
    this.pump.sp = prog.rate || 420;
    if (withMpd) { this.ctl.mode = 'CBHP'; this.ctl.bhpSp = Math.round(this.out.bhp); }
    else { this.ctl.mode = 'MANUAL'; this.ctl.manual = 100; this.pump.bpAuto = false; this.pump.bpSp = 0; }
    this.drill.rpm = 0;
    this.log('info', `Cement job started ${withMpd ? 'WITH MPD (BHP held constant)' : 'conventionally (choke fully open)'}.`);
  }

  startCasingRun(cs) {
    if (this.bitMD > 1) this.log('info', 'Drillstring pulled to surface before running casing.');
    this.bitMD = 0;
    this.stringOverride = { name: cs.name, od: cs.od, id: cs.id };
    this.trip.closedEnd = true;
    this.drill.rpm = 0; this.drill.onBottom = false;
    this.pump.sp = 0;
    this.teleported = true;
    this.layout = stringLayout(this.well, 0, this.stringOverride);
    this.log('info', `Running ${cs.name} casing (${cs.od}" x ${cs.id}").`);
  }

  landCasing() {
    if (!this.stringOverride) return;
    const shoe = this.bitMD;
    const prev = deepestShoe(this.well);
    if (prev && shoe <= prev.shoe + 10) { this.log('warn', 'Casing must be landed below the previous shoe.'); return; }
    const s = this.stringOverride;
    this.well.casings.push({ name: s.name, od: s.od, id: s.id, top: s.top || 0, shoe, ff: 0.2 });
    this.trip.dir = 0;
    this.log('info', `${s.name} landed with shoe at ${Math.round(shoe)} ft MD.`);
    this.casingLanded = true;
  }

  finishCasingPhase(nextBit) {
    this.stringOverride = null;
    this.casingLanded = false;
    if (nextBit) this.well.bitSize = nextBit;
    this.bitMD = 0;
    const shoe = deepestShoe(this.well);
    if (shoe && shoe.shoe > this.well.holeTD - 1) this.well.holeTD = shoe.shoe + 5;
    this.teleported = true;
    this.layout = stringLayout(this.well, 0, null);
    this.log('info', `Casing phase finished. Next bit ${this.well.bitSize}". Run in hole to drill out.`);
  }

  runProcedure(dt) {
    const p = this.proc; p.t += dt;
    const o = this.out;
    if (p.kind === 'connection') {
      if (p.phase === 'rampdown') { this.pump.sp = Math.max(0, p.q0 * (1 - p.t / 45)); this.drill.rpm = Math.max(0, p.rpm0 * (1 - p.t / 20)); if (p.t >= 45) { p.phase = 'static'; p.t = 0; this.log('info', 'Pumps off: making connection (BHP held by SBP).'); } }
      else if (p.phase === 'static') { if (p.t >= 90) { p.phase = 'rampup'; p.t = 0; this.drill.standPos = 93; this.log('info', 'Connection made: ramping pumps up.'); } }
      else if (p.phase === 'rampup') { this.pump.sp = p.q0 * Math.min(1, p.t / 60); this.drill.rpm = p.rpm0 * Math.min(1, p.t / 60); if (p.t >= 60) { this.proc = null; this.drill.onBottom = this.bitMD >= this.well.holeTD - 0.5; this.log('info', 'Connection complete.'); } }
    } else if (p.kind === 'shutin') {
      if (p.t > 30 && !p.reported && Math.abs(this.qInflux) < 0.5) {
        p.reported = true;
        const sidpp = Math.max(0, o.pBit - o.pipeHydro);
        this.shutInReadings = { sidpp, sicp: o.sbp, pitGain: o.pitGain, t: this.t };
        this.log('warn', `Shut-in stabilised: SIDPP ${Math.round(sidpp)} psi, SICP ${Math.round(o.sbp)} psi, pit gain ${o.pitGain.toFixed(1)} bbl.`);
      }
    } else if (p.kind === 'kill') {
      const gasLeft = this.ann.segs.some((s) => FLUIDS[s.f]?.gas);
      const killAtSurface = p.method !== 'ww' || (this.ann.segs[this.ann.segs.length - 1]?.f === 'kill');
      if (!gasLeft && !p.gasClear) { p.gasClear = true; this.log('info', 'Influx circulated out of the hole.'); }
      if (p.gasClear && killAtSurface && p.t > 60) {
        this.log('info', `Kill complete after ${Math.round(p.t / 60)} min.`);
        if (p.method === 'ww') { this.well.mud.mw = p.kmw; this.suction = { f: 'mud', dens: p.kmw }; }
        this.faults.kickExcess = 0;
        this.proc = null;
      }
    } else if (p.kind === 'fit') {
      if (p.phase === 'settle') { if (p.t > 10) { p.phase = 'step'; p.t = 0; } return; }
      if (p.phase === 'step' && p.t >= p.holdSec) {
        p.rows.push({ sbp: o.sbp, shoeEmw: o.shoeEmw, loss: this.qLoss });
        if (p.type === 'FIT' && o.shoeEmw >= p.targetEmw) { this.endFit(`FIT reached ${o.shoeEmw.toFixed(2)} ppg EMW at the shoe with no leak-off.`); return; }
        if (this.qLoss > 0.5) { this.endFit(`Leak-off at ${o.shoeEmw.toFixed(2)} ppg EMW (SBP ${Math.round(o.sbp)} psi).`, o.shoeEmw); return; }
        if (o.sbp > 1400) { this.endFit('Test stopped at the 1,400 psi SBP limit.'); return; }
        this.ctl.sbpSp += p.stepPsi; p.t = 0;
      }
    } else if (p.kind === 'fp') {
      if (p.t > p.holdSec * 0.6) p.acc.push({ q: this.pump.q, sbp: o.sbp, bhp: o.bhp, afp: o.afp, spp: o.spp, ecd: o.ecdBit });
      if (p.t >= p.holdSec) {
        const a = p.acc, avg = (k) => a.reduce((s, x) => s + x[k], 0) / Math.max(1, a.length);
        p.rows.push({ q: avg('q'), sbp: avg('sbp'), bhp: avg('bhp'), afp: avg('afp'), spp: avg('spp'), ecd: avg('ecd') });
        p.acc = []; p.t = 0; p.i++;
        if (p.i >= p.rates.length) { this.fingerprint = p.rows; this.log('info', `Fingerprint complete: ${p.rows.length} steps recorded.`); this.proc = null; return; }
        this.pump.sp = p.rates[p.i];
      }
    } else if (p.kind === 'cement') {
      const q = this.pump.q;
      const dv = (q * dt) / 60 / 42;
      const cur = p.queue[0];
      if (!cur) { this.pump.sp = 0; this.log('info', 'Plug bumped: cement job complete. Wait on cement.'); this.proc = null; this.suction = { f: 'mud', dens: this.well.mud.mw }; this.ctl.mode = 'CBHP'; this.pump.bpAuto = true; return; }
      if (this.suction.f !== cur.f) { this.suction = { f: cur.f, dens: cur.dens }; this.log('info', `Pumping ${FLUIDS[cur.f].name} (${cur.dens} ppg, ${cur.vol} bbl).`); }
      cur.left -= dv; p.pumped += dv;
      if (cur.left <= 0) p.queue.shift();
    }
  }

  endFit(msg, lot) {
    const p = this.proc;
    this.fitResult = { type: p.type, rows: p.rows, msg, lot };
    this.log(lot ? 'warn' : 'info', msg);
    this.ctl.sbpSp = p.startSbp;
    this.proc = null;
  }

  // annulus fluid ranges in MD for drawing (top/bottom md, fluid)
  annRanges() {
    const iv = this.iv || [];
    const toMd = (v) => {
      for (const s of iv) if (v >= s.vFromBot0 - 1e-9 && v <= s.vFromBot1 + 1e-9) return s.bot - ((v - s.vFromBot0) / (s.cap || 1));
      return 0;
    };
    return this.ann.ranges().map((r) => ({ f: r.f, dens: r.dens, bot: toMd(r.from), top: toMd(Math.min(r.to, this.annTotal)) }));
  }

  pipeRanges() {
    const out = [];
    let pos = 0;
    const segs = [];
    for (const s of this.layout) { const cap = (s.id * s.id) / CAP; segs.push({ top: s.top, bottom: s.bottom, cap, v0: pos, v1: pos + cap * (s.bottom - s.top) }); pos += cap * (s.bottom - s.top); }
    const toMd = (v) => { for (const s of segs) if (v >= s.v0 && v <= s.v1) return s.top + (v - s.v0) / (s.cap || 1); return this.bitMD; };
    for (const r of this.pipe.ranges()) out.push({ f: r.f, top: toMd(r.from), bot: toMd(r.to) });
    return out;
  }

  // TOC: top of any cement fluid in the annulus
  topOfCement() {
    let toc = null;
    for (const r of this.annRanges()) if ((r.f === 'lead' || r.f === 'tail') && (toc === null || r.top < toc)) toc = r.top;
    return toc;
  }

  killSheet(input) {
    const { sidpp, sicp, scrP, scrQ, mw, tvd, md } = input;
    const kmw = mw + sidpp / (G * tvd);
    const icp = scrP + sidpp;
    const fcp = scrP * (kmw / mw);
    const strokesToBit = (this.pipe.total() / this.well.pumps.bblPerStk);
    const ann = this.ann.total() / this.well.pumps.bblPerStk;
    const sched = [];
    for (let i = 0; i <= 10; i++) sched.push({ stk: Math.round((strokesToBit * i) / 10), p: Math.round(icp - ((icp - fcp) * i) / 10) });
    const timeToBit = this.pipe.total() * 42 / Math.max(1, scrQ);
    return { kmw, icp, fcp, strokesToBit, strokesAnn: ann, sched, timeToBit, md, sicp };
  }
}
