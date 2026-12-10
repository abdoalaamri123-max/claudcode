import { Simulator } from '../src/js/sim.js';
import { defaultWell } from '../src/js/data.js';
const sim = new Simulator(defaultWell());
console.log(sim.bitMD, sim.well.holeTD, sim.out.regime, sim.iv.slice(-3).map(s=>[s.top,s.bot,!!s.p,s.od,s.h.d]));
