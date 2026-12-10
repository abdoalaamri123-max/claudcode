// Data quality for live rig channels. Every value is checked before the model
// uses it:
//   range   outside the physically plausible range for the channel -> bad
//   frozen  a normally noisy sensor repeats the identical value while the pumps
//           are on (failed transmitter, stuck PLC register) -> bad
//   spike   Hampel filter: |x - median| > n * 1.4826 * MAD of the recent window
//           and above a floor -> suspect; the median replaces the value
//   stale   no update within the stale limit -> stale (dropped by the hub)
//   latency source time stamp older than the limit -> suspect
// The spike test is the median / MAD outlier identifier usually named after
// Hampel; see the in-app References page.

export const DQ_RANGE = {
  bitMD: [0, 50000], holeTD: [0, 50000], qIn: [0, 3000], spm: [0, 600], flowOut: [0, 3500],
  sbp: [-50, 5000], spp: [-50, 10000], choke: [0, 100], qBp: [0, 1500], sbpSpExt: [0, 5000],
  pwd: [0, 40000], pit: [0, 5000], mwIn: [5, 25], mwOut: [5, 25], rpm: [0, 400], wob: [0, 150],
  rop: [0, 1000], torque: [0, 100], hookload: [0, 2000], gas: [0, 100],
};
// channels whose sensors always show some noise while circulating
export const DQ_NOISY = ['flowOut', 'sbp', 'spp', 'pwd'];
// smallest jump worth calling a spike, per channel (engine units)
const FLOOR = { flowOut: 40, qIn: 40, sbp: 60, spp: 150, pwd: 80, pit: 3, mwIn: 0.3, mwOut: 0.3, choke: 8, hookload: 40, torque: 3, wob: 10, rop: 60, rpm: 30 };

const median = (a) => { const s = [...a].sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };

export class DataQuality {
  constructor(o = {}) {
    this.win = o.win || 15; this.nSig = o.nSig || 5; this.frozenSec = o.frozenSec || 30; this.latencySec = o.latencySec || 5;
    this.despike = o.despike !== false;
    this.h = {}; this.state = {}; this.same = {}; this.events = []; this.latency = null; this.counts = { checked: 0, spikes: 0, range: 0, frozen: 0 };
  }
  // returns the value to use, or undefined when it must not be used
  check(ch, v, now, ctx = {}) {
    this.counts.checked++;
    const flags = [];
    const r = DQ_RANGE[ch];
    if (r && (v < r[0] || v > r[1])) { flags.push('range'); this.counts.range++; this.set(ch, 'bad', flags, now, v); return undefined; }
    const h = (this.h[ch] = this.h[ch] || []);
    // frozen: identical value while circulating
    const s = (this.same[ch] = this.same[ch] || { v: NaN, since: now });
    if (v !== s.v) { s.v = v; s.since = now; }
    const pumping = (ctx.qIn ?? 0) > 50;
    if (DQ_NOISY.includes(ch) && pumping && now - s.since > this.frozenSec * 1000) {
      flags.push('frozen'); if (this.state[ch]?.q !== 'bad') this.counts.frozen++;
      this.set(ch, 'bad', flags, now, v); return undefined;
    }
    let out = v;
    if (h.length >= 7) {
      const m = median(h), mad = median(h.map((x) => Math.abs(x - m)));
      const lim = Math.max(this.nSig * 1.4826 * mad, FLOOR[ch] ?? Infinity);
      if (Math.abs(v - m) > lim) {
        flags.push('spike'); this.counts.spikes++;
        this.spikeRun = (this.spikeRun || {}); this.spikeRun[ch] = (this.spikeRun[ch] || 0) + 1;
        // a real step persists: after 3 samples in a row accept the new level
        if (this.spikeRun[ch] < 3) { if (this.despike) out = m; }
        else { this.spikeRun[ch] = 0; h.length = 0; flags.pop(); }
      } else if (this.spikeRun) this.spikeRun[ch] = 0;
    }
    h.push(v); if (h.length > this.win) h.shift();
    this.set(ch, flags.length ? 'suspect' : 'good', flags, now, v);
    return out;
  }
  set(ch, q, flags, now, v) {
    const prev = this.state[ch];
    this.state[ch] = { q, flags, at: now };
    if (q !== 'good' && (!prev || prev.q !== q || prev.flags.join() !== flags.join())) {
      this.events.push({ at: now, ch, q, flags: flags.join(','), v });
      if (this.events.length > 500) this.events.shift();
    }
  }
  noteLatency(srcT, now) { if (isFinite(srcT) && srcT > 1e12) this.latency = (now - srcT) / 1000; }
  // 0..100: share of channels currently good, latency counted as one more check
  score(channels) {
    const ks = channels.filter((k) => this.state[k]);
    if (!ks.length) return null;
    let good = ks.filter((k) => this.state[k].q === 'good').length, n = ks.length;
    if (this.latency !== null) { n++; if (this.latency <= this.latencySec) good++; }
    return Math.round((100 * good) / n);
  }
  bad(ch) { return this.state[ch]?.q === 'bad'; }
  reset() { this.h = {}; this.state = {}; this.same = {}; this.spikeRun = {}; this.latency = null; }
}
