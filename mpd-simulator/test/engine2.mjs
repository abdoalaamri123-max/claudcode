import { Simulator } from '../src/js/sim.js';
import { defaultWell } from '../src/js/data.js';
const r = (x) => Math.round(x);
const mk = () => new Simulator(defaultWell());
let sim;
const show = (label) => { const o = sim.out; console.log(label.padEnd(16), `t=${r(sim.t)} md=${r(sim.bitMD)} BHP=${r(o.bhp)} sp=${r(sim.ctl.bhpSp)} SBP=${r(o.sbp)} SPP=${r(o.spp)} ECD=${o.ecdBit.toFixed(2)} Q=${r(o.qIn)} out=${r(o.flowOut)} ch=${o.choke.toFixed(1)} pit=${o.pitGain.toFixed(2)} inf=${o.qInflux.toFixed(1)} loss=${o.qLoss.toFixed(1)} gas=${o.gasInHole.toFixed(2)} gasR=${o.gasRate.toFixed(2)} reg=${o.regime} shoeEMW=${o.shoeEmw.toFixed(2)}`); };
const run = (s) => { for (let i = 0; i < s * 10; i++) sim.step(0.1); };
sim = mk(); sim.faults.kickExcess = 1.8; sim.ctl.autoKick = true;
for (const s of [10, 30, 60, 120, 300, 600, 900]) { run(s - (sim.t|0) > 0 ? s - sim.t : 0); show('kick ' + s); }
console.log(sim.events.slice(-6).map(e=>`${r(e.t)} ${e.level} ${e.msg}`).join('\n'));
console.log('--- shut-in');
sim = mk(); sim.faults.kickExcess = 1.8; sim.ctl.autoKick = false; run(60); show('kick'); sim.shutIn(); for (const s of [30,60,120,240]) { run(30 * (s/30 - (s>30? (s===60?1:s===120?2:4):0)) ); }
run(10); show('shutin');run(200); show('shutin+');
console.log(sim.shutInReadings);
console.log('--- loss');
sim = mk(); sim.faults.lossDrop = 1.2; run(60); show('loss 60');
console.log('--- trip');
sim = mk(); sim.pump.sp = 0; run(60); sim.trip.speed = 90; sim.setTrip(-1); run(30); show('POOH 30'); sim.setTrip(1); run(30); show('RIH 30'); sim.setTrip(0); run(30); show('stop');
console.log('--- cement + casing');
sim = mk(); sim.pump.sp=0; run(20); sim.startCasingRun({name:'9-5/8"', od:9.625, id:8.681}); sim.trip.speed=60; sim.setTrip(1); run(120); show('casing run'); 
sim.teleportBit(6600); run(2); sim.landCasing(); run(5);
sim.startCement([{f:'spacer',dens:13.0,vol:50},{f:'lead',dens:13.5,vol:150},{f:'tail',dens:15.8,vol:80},{f:'disp',dens:12.165,vol:400}], true);
for (let k=0;k<6;k++){ run(300); show('cmt '+k); console.log('  TOC', r(sim.topOfCement()??-1)); }
console.log(sim.events.slice(-5).map(e=>`${r(e.t)} ${e.level} ${e.msg}`).join('\n'));
for (let k=0;k<5;k++){ run(600); show('cmt+ '+k); console.log('  TOC', r(sim.topOfCement()??-1), 'uTube', r(sim.out.uTube)); }
console.log(sim.events.slice(-3).map(e=>`${r(e.t)} ${e.level} ${e.msg}`).join('\n'));
