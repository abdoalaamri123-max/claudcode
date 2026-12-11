// Shift report (printable / downloadable HTML) and the References & model
// limits page.
import { REFERENCES, STANDARDS, MODEL_LIMITS } from './refs.js';
import { fmt, fmtU, uLabel } from './units.js';
import { CHANNELS } from './live.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hms = (t) => { t = Math.max(0, Math.round(t)); return `${String(Math.floor(t / 3600)).padStart(2, '0')}:${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };

export function refsHtml() {
  const li = (r) => `<li><span>${esc(r.cite)}</span>${r.doi ? ` <a href="https://doi.org/${esc(r.doi)}" target="_blank" rel="noopener">doi:${esc(r.doi)}</a>` : ''}<div class="muted">${esc(r.use)}</div></li>`;
  return `<p class="note">Sources behind the engine models. Each DOI was resolved on Crossref; standards were checked against the publishers' catalogues.</p>
    <h4>Papers</h4><ol class="refs">${REFERENCES.map(li).join('')}</ol>
    <h4>Standards and recommended practices</h4><ol class="refs">${STANDARDS.map(li).join('')}</ol>
    <h4>Model limits</h4><ul class="refs">${MODEL_LIMITS.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>`;
}

export function reportHtml(app, who = '') {
  const s = app.sim, o = s.out, w = s.well, now = new Date();
  const row = (k, v) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`;
  const live = app.mode === 'live';
  const am = s.am, k = am ? am.kpis() : null;
  const alarms = am ? am.list().map((a) => `<tr><td>P${a.p}</td><td>${esc(a.msg)}</td><td>${esc(am.state(a))}</td><td>${hms(a.tIn ?? 0)}</td></tr>`).join('') : '';
  const jr = am ? am.journal.slice(-25).reverse().map((j) => `<tr><td>${hms(j.t)}</td><td>${esc(j.key)}</td><td>${esc(j.ev)}</td><td>${esc(j.by)}</td><td>${esc(j.note)}</td></tr>`).join('') : '';
  const ev = s.events.slice(-40).reverse().map((e) => `<tr><td>${hms(e.t)}</td><td>${esc(e.level)}</td><td>${esc(e.msg)}</td></tr>`).join('');
  const tr = (app.trainer?.history || []).slice(0, 10).map((r) => `<tr><td>${esc(new Date(r.at).toLocaleString())}</td><td>${esc(r.title)}</td><td>${esc(r.who)}</td><td>${r.score}/100 (${esc(r.grade)})</td></tr>`).join('');
  const dq = live ? app.hub.dq : null, dqs = dq ? dq.score(CHANNELS.map((c) => c.key)) : null;
  const ime = o.ime || {};
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>MPD shift report · ${esc(w.name)}</title>
<style>body{font:13px/1.45 system-ui,sans-serif;color:#111;margin:24px;max-width:960px}h1{font-size:20px;margin:0}h2{font-size:15px;border-bottom:2px solid #0b5d7a;padding-bottom:3px;margin:20px 0 6px}
table{border-collapse:collapse;width:100%;margin:4px 0}th,td{border:1px solid #bbb;padding:3px 6px;text-align:left;vertical-align:top}th{background:#f1f4f6;width:34%}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}.muted{color:#666}.sign td{height:36px}@media print{body{margin:10mm}h2{break-after:avoid}table{break-inside:auto}}</style></head><body>
<h1>HUMAID ALAAMRI MPD · Shift report</h1>
<p class="muted">${esc(w.name)} · ${esc(now.toLocaleString())} · ${live ? 'Live advisory mode' : 'Simulator'} · sim time ${hms(s.t)}${who ? ' · prepared by ' + esc(who) : ''}</p>
<div class="grid"><div><h2>Well status</h2><table>
${row('Bit MD / TVD', `${fmtU('depth', s.bitMD)} / ${fmtU('depth', o.bitTvd)}`)}${row('Hole TD', fmtU('depth', w.holeTD))}
${row('Mud', `${w.mud.name} · ${fmt('dens', w.mud.mw)} ${uLabel('dens')}`)}${row('Control mode', s.ctl.mode)}
${row('Flow in / out', `${fmtU('flow', o.qIn)} / ${fmtU('flow', o.flowOut)}`)}${row('Pit gain', fmtU('vol', o.pitGain))}${row('Choke', `${(+o.choke).toFixed(1)} %`)}
</table></div><div><h2>Pressures</h2><table>
${row('BHP @TD (target)', `${fmtU('press', o.bhp)} (${fmtU('press', s.ctl.bhpSp)})`)}${row('ECD @TD', `${fmt('dens', o.ecdBit)} ${uLabel('dens')}`)}${row('Shoe EMW', `${fmt('dens', o.shoeEmw)} ${uLabel('dens')}`)}
${row('SBP / SPP', `${fmtU('press', o.sbp)} / ${fmtU('press', o.spp)}`)}${row('Margin to pore / frac', `${fmtU('press', o.marginPore)} / ${fmtU('press', o.marginFrac)}`)}
${row('Influx management envelope', ime.zone ? `${ime.zone} · max influx ${(+ime.vmax).toFixed(1)} bbl` : 'not computed')}
</table></div></div>
${dq ? `<h2>Live data quality</h2><table>${row('Quality score', dqs === null ? '—' : dqs + ' %')}${row('Latency', dq.latency === null ? 'not reported' : dq.latency.toFixed(1) + ' s')}${row('Spikes removed / out of range / frozen', `${dq.counts.spikes} / ${dq.counts.range} / ${dq.counts.frozen}`)}</table>` : ''}
<h2>Alarms (ISA-18.2)</h2>${k ? `<p>Active ${k.active} · in last 10 min ${k.last10}${k.flood ? ' (flood)' : ''} · shelved ${k.shelved} · chattering ${k.chattering.length} · standing ${k.standing}</p>` : ''}
${alarms ? `<table><tr><th>Priority</th><th>Alarm</th><th>State</th><th>Time</th></tr>${alarms}</table>` : '<p class="muted">No active or unacknowledged alarms.</p>'}
${jr ? `<h2>Alarm journal (last 25)</h2><table><tr><th>Time</th><th>Alarm</th><th>Event</th><th>By</th><th>Note</th></tr>${jr}</table>` : ''}
<h2>Events (last 40)</h2><table><tr><th>Time</th><th>Level</th><th>Event</th></tr>${ev}</table>
${tr ? `<h2>Training results</h2><table><tr><th>Date</th><th>Exercise</th><th>Trainee</th><th>Score</th></tr>${tr}</table>` : ''}
<h2>Handover and sign-off</h2><table class="sign"><tr><th>Outgoing MPD supervisor</th><td></td></tr><tr><th>Incoming MPD supervisor</th><td></td></tr><tr><th>Driller</th><td></td></tr><tr><th>Company representative</th><td></td></tr></table>
<p class="muted">Advisory system: values are model estimates from the data received. Decisions and control actions stay with the MPD supervisor and the rig control system.</p>
</body></html>`;
}
