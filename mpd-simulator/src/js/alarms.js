// Alarm management following the ANSI/ISA-18.2 life cycle: every alarm has a
// rationalised entry (priority, cause, consequence, operator action, time to
// respond); the state model tracks Unacknowledged / Acknowledged / Return to
// normal unacknowledged / Shelved; shelving is time-limited with a reason and
// is journalled; performance indicators (alarm rate per 10 min, floods,
// chattering, standing alarms) are computed for review. The rationalisation
// below is a starting point written for MPD with surface backpressure: the
// operator's alarm review team must confirm or change it for each rig.

// priority: 1 = high (respond now), 2 = medium (respond in minutes), 3 = low
export const ALARM_DB = {
  underbalance: { p: 1, cause: 'Estimated BHP below pore pressure at the hole bottom.', consequence: 'Influx (kick) from the exposed formation.', action: 'Raise BHP: increase SBP target, confirm with PWD. If flow or pit rises, follow the influx response / IME.', respond: '< 1 min' },
  frac: { p: 1, cause: 'Estimated pressure above the fracture pressure at the shoe or in open hole.', consequence: 'Losses, possibly followed by an influx.', action: 'Reduce SBP / pump rate, check the shoe EMW, verify the mud weight and PPFG.', respond: '< 1 min' },
  influx: { p: 1, cause: 'Flow out exceeds flow in, or pit volume rising.', consequence: 'Influx growing in the annulus.', action: 'Stop drilling, keep circulating, increase SBP in steps until flow balances; check the IME zone; shut in if outside.', respond: '< 1 min' },
  loss: { p: 2, cause: 'Flow out below flow in, or pit volume falling.', consequence: 'Loss of mud and possible loss of hydrostatic.', action: 'Reduce SBP / pump rate, monitor pit, prepare LCM per the losses procedure.', respond: '< 5 min' },
  imeRed: { p: 1, cause: 'Influx volume and SBP outside the Influx Management Envelope.', consequence: 'Influx can no longer be handled safely with the MPD equipment.', action: 'Shut in the well on the BOP and follow the well-control procedure.', respond: 'immediately' },
  cusumInflux: { p: 2, cause: 'Small, persistent rise of flow-out minus flow-in (CUSUM).', consequence: 'Early sign of an influx or a meter drift.', action: 'Check pit trend, gas, SPP; flow check through the MPD system if the trend continues.', respond: '< 5 min' },
  cusumLoss: { p: 2, cause: 'Small, persistent fall of flow-out minus flow-in (CUSUM).', consequence: 'Early sign of seepage losses or a meter drift.', action: 'Check pit trend and returns; compare with the ballooning fingerprint.', respond: '< 5 min' },
  pit: { p: 2, cause: 'Pit volume changed by more than 10 bbl.', consequence: 'Gain or loss not yet explained.', action: 'Confirm surface transfers; flow check.', respond: '< 5 min' },
  sbpHigh: { p: 2, cause: 'SBP above the RCD working limit.', consequence: 'RCD element wear or failure.', action: 'Reduce SBP or plan the RCD element change; check the IME.', respond: '< 5 min' },
  chokeSat: { p: 2, cause: 'Choke controller at its limit.', consequence: 'SBP cannot follow the set point.', action: 'Use the backpressure pump or the second choke; check for plugging or wash-out.', respond: '< 5 min' },
  gasSurface: { p: 1, cause: 'Gas reaching surface.', consequence: 'Flammable gas at the rig floor area.', action: 'Route returns through the MGS, monitor gas detectors, hold BHP.', respond: '< 1 min' },
  pump: { p: 2, cause: 'Rig pumps tripped.', consequence: 'Loss of annular friction; BHP drops.', action: 'Raise SBP to compensate (connection schedule); restart pumps.', respond: '< 1 min' },
  rcd: { p: 2, cause: 'RCD sealing element leaking.', consequence: 'Returns bypass the choke; loss of SBP control.', action: 'Reduce SBP, plan element change, keep the annular BOP ready.', respond: '< 5 min' },
  coriolis: { p: 2, cause: 'Coriolis flowmeter frozen.', consequence: 'Flow-out based detection blind.', action: 'Use pit trend and trip tank; repair the meter.', respond: '< 15 min' },
  pwdDev: { p: 3, cause: 'Model and PWD differ by more than the limit.', consequence: 'BHP estimate less reliable.', action: 'Check mud properties and well data; recalibrate.', respond: '< 30 min' },
  sbpDev: { p: 3, cause: 'SBP away from the value needed to hold the BHP target.', consequence: 'BHP drifting from target.', action: 'Adjust SBP or the MPD system set point.', respond: '< 15 min' },
  stale: { p: 1, cause: 'No update from the live data source.', consequence: 'Screens show old values.', action: 'Check the bridge and the rig network; use rig instruments directly.', respond: '< 1 min' },
  missing: { p: 3, cause: 'Mapped live channels missing.', consequence: 'Some calculations unavailable.', action: 'Check channel mapping in the Data hub.', respond: '< 30 min' },
};
const LEVEL_P = { crit: 1, warn: 2, info: 3 };
export const P_NAME = { 1: 'High', 2: 'Medium', 3: 'Low' };

export class AlarmManager {
  constructor(sim) {
    this.sim = sim;
    this.items = {}; // key -> state
    this.journal = []; // {t, key, ev, by, note}
    this.activations = []; // times (s) for rate KPIs
  }
  info(key) { return ALARM_DB[key] || {}; }
  // called by the engine whenever an alarm condition changes
  update(key, on, level, msg, t) {
    let a = this.items[key];
    if (on) {
      if (!a) a = this.items[key] = { key, count: [], acked: false };
      if (!a.active) {
        a.active = true; a.acked = false; a.tIn = t; a.msg = msg; a.p = this.info(key).p || LEVEL_P[level] || 3;
        a.count.push(t); while (a.count.length && t - a.count[0] > 60) a.count.shift();
        this.activations.push(t); while (this.activations.length && t - this.activations[0] > 3600) this.activations.shift();
        this.log(t, key, 'active');
      }
    } else if (a && a.active) {
      a.active = false; a.tOut = t; this.log(t, key, 'return to normal');
      if (a.acked) delete this.items[key]; // ISA-18.2: acked + RTN -> normal
    }
  }
  log(t, key, ev, by = '', note = '') { this.journal.push({ t, key, ev, by, note, wall: new Date().toISOString() }); if (this.journal.length > 2000) this.journal.shift(); }
  now() { return this.sim.t; }
  shelvedNow(a) { return a.shelvedUntil && a.shelvedUntil > this.now(); }
  // state per ISA-18.2: UNACK, ACKED, RTNUN, SHELVED
  state(a) {
    if (this.shelvedNow(a)) return 'SHELVED';
    if (a.active) return a.acked ? 'ACKED' : 'UNACK';
    return a.acked ? 'NORMAL' : 'RTNUN';
  }
  ack(key, by = 'operator') {
    const a = this.items[key]; if (!a || a.acked) return;
    a.acked = true; a.tAck = this.now(); this.log(this.now(), key, 'acknowledged', by);
    if (!a.active) delete this.items[key];
  }
  ackAll(by) { for (const k of Object.keys(this.items)) this.ack(k, by); }
  shelve(key, minutes, reason, by = 'operator') {
    const a = this.items[key]; if (!a) return false;
    if (this.info(key).p === 1 && !/^(maintenance|instrument|test)/i.test(reason || '')) return false; // P1 only for instrument/maintenance reasons
    a.shelvedUntil = this.now() + Math.min(720, Math.max(1, minutes)) * 60; a.shelveReason = reason;
    this.log(this.now(), key, `shelved ${minutes} min`, by, reason);
    return true;
  }
  unshelve(key, by = 'operator') { const a = this.items[key]; if (a?.shelvedUntil) { a.shelvedUntil = 0; this.log(this.now(), key, 'unshelved', by); } }
  // annunciated list: not shelved, sorted by priority then time
  list() {
    for (const a of Object.values(this.items)) if (a.shelvedUntil && !this.shelvedNow(a) && !a.unshelvedLogged) { a.unshelvedLogged = true; this.log(this.now(), a.key, 'shelve expired'); }
    return Object.values(this.items).sort((x, y) => x.p - y.p || (y.tIn || 0) - (x.tIn || 0));
  }
  unacked() { return this.list().filter((a) => !a.acked && !this.shelvedNow(a)); }
  // ISA-18.2 style KPIs (simulation time)
  kpis() {
    const t = this.now();
    const last10 = this.activations.filter((x) => t - x <= 600).length;
    const standing = Object.values(this.items).filter((a) => a.active && t - a.tIn > 24 * 3600).length;
    const chattering = Object.values(this.items).filter((a) => a.count.filter((x) => t - x <= 60).length >= 3).map((a) => a.key);
    const shelved = Object.values(this.items).filter((a) => this.shelvedNow(a)).length;
    return { last10, flood: last10 > 10, standing, chattering, shelved, active: Object.values(this.items).filter((a) => a.active).length };
  }
}
