// Default well: HUMAID 1.
// Provenance of each block is recorded in `source` so the UI can show the user
// which values came from their own reports and which are editable samples.

function defaultSurvey() {
  // SAMPLE trajectory: 71 stations from 0 to 6,624 ft MD. The user's real 71
  // stations were supplied as images that are not available here; this
  // near-vertical profile reproduces the reported end point (6,624 ft MD,
  // ~6,623.8 ft TVD) and must be replaced by pasting the real survey.
  const st = [];
  const n = 71;
  for (let i = 0; i < n; i++) {
    const md = Math.round((6624 * i) / (n - 1) * 100) / 100;
    let inc = 0;
    if (md > 900) inc = Math.min(0.55, ((md - 900) / 1800) * 0.55);
    if (md > 4800) inc = Math.max(0.2, 0.55 - ((md - 4800) / 1824) * 0.35);
    const azi = md < 900 ? 0 : 128 + 14 * Math.sin(md / 900);
    st.push({ md, inc: +inc.toFixed(2), azi: +azi.toFixed(1) });
  }
  return st;
}

export function defaultWell() {
  return {
    name: 'HUMAID 1',
    engineer: 'HUMAID ALAAMRI',
    rig: 'Land rig',
    offshore: false,
    waterDepth: 1500,
    airGap: 80,
    riserId: 19.5,
    holeTD: 6624,
    bitMD: 6624,
    bitSize: 12.0,
    tfa: 0.994, // 8 x 12/32 in nozzles (sample)
    motorDp: 350, // psi at 600 gpm (sample)
    survey: defaultSurvey(),
    casings: [
      { name: '13-3/8" Conductor', od: 13.375, id: 12.347, top: 0, shoe: 5366, grade: 'CS - K65', ff: 0.2 },
    ],
    openHole: [
      { top: 5366, bottom: 5370, dia: 16.0, ff: 0.2 },
      { top: 5370, bottom: 6624, dia: 12.0, ff: 0.25 },
    ],
    // Bottom-up BHA (component 1 is the bit). Names follow the user's tally;
    // lengths/IDs are SAMPLE values to be overwritten from the tally sheet.
    bha: [
      { name: '12" PDC bit (refurbished)', od: 12.0, id: 0, len: 1.0 },
      { name: '9-5/8" mud motor', od: 9.625, id: 0, len: 29.5 },
      { name: '8" float sub', od: 8.0, id: 2.813, len: 2.6 },
      { name: '11-7/8" roller reamer', od: 8.0, id: 2.813, len: 6.9 },
      { name: '8" iSTAR MWD/LWD', od: 8.0, id: 2.75, len: 29.8 },
      { name: '8" LCS sub', od: 8.0, id: 2.813, len: 4.5 },
      { name: '8" UCS sub', od: 8.0, id: 2.813, len: 4.5 },
      { name: '8" ICS sub', od: 8.0, id: 2.813, len: 4.5 },
      { name: '8" non-mag DC', od: 8.0, id: 2.813, len: 30.1 },
      { name: '11-7/8" roller reamer', od: 8.0, id: 2.813, len: 6.9 },
      { name: '8-1/2" DC #1', od: 8.5, id: 2.813, len: 30.6 },
      { name: '8-1/2" DC #2', od: 8.5, id: 2.813, len: 30.4 },
      { name: '8-1/2" DC #3', od: 8.5, id: 2.813, len: 30.7 },
      { name: '8-1/2" DC #4', od: 8.5, id: 2.813, len: 30.5 },
      { name: '8" hydraulic jar', od: 8.0, id: 2.75, len: 32.0 },
      { name: '8-1/2" DC #5', od: 8.5, id: 2.813, len: 30.6 },
      { name: '8-1/2" DC #6', od: 8.5, id: 2.813, len: 30.5 },
      { name: 'Crossover 6-5/8 REG x 4-1/2 IF', od: 8.0, id: 2.813, len: 3.2 },
      { name: '5-1/2" HWDP x 6 jts', od: 5.5, id: 3.25, len: 186.0 },
      { name: '5-1/2" HWDP x 6 jts', od: 5.5, id: 3.25, len: 186.4 },
      { name: '5-1/2" HWDP x 3 jts', od: 5.5, id: 3.25, len: 93.1 },
      { name: '5-1/2" DP 21.9 lb/ft (to surface)', od: 5.5, id: 4.778, len: 0 }, // len 0 = fills to surface
    ],
    mud: {
      name: 'OBM 91 pcf',
      type: 'Oil base (CaCl2 brine 4.90 wt%)',
      mw: 12.165, // 91.00 lb/ft3
      pv: 38.0,
      yp: 19.0,
      n: 0.79,
      k: 0.40, // lbf.s^n/100ft2
      ty: 5.33, // lbf/100ft2
      oil: 58.1,
      water: 14.3,
      solids: 27.6,
      beta: 145000, // psi bulk modulus
      // PVT: compressibility from the bulk modulus; thermal expansion is a
      // typical oil-base value. Replace both with the mud's lab PVT data.
      pvt: { on: true, cp: 1 / 145000, ct: 2.8e-4 },
    },
    // temperatures for the PVT correction (°F, °F/100 ft): set from offset
    // well logs. circFactor pulls the circulating annulus toward inlet temperature.
    thermal: { surfT: 80, grad: 1.5, mudInT: 100, circFactor: 0.7 },
    // Influx Management Envelope limits (API RP 92M operations matrix)
    // vLimit: largest influx the MPD procedure / MGS is planned to handle (bbl)
    ime: { sbpLimit: 1200, gasGrad: 0.1, vLimit: 20 },
    // gas rise model (drift flux): C0 distribution parameter, sigma N/m
    gasModel: { c0: 1.2, sigma: 0.06 },
    // TVD (ft) vs EMW (ppg). SAMPLE pore/fracture profile: replace with the
    // well's PPFG. Kept slightly inside the reported mud weight.
    ppfg: [
      { tvd: 0, pore: 8.6, frac: 11.2 },
      { tvd: 1500, pore: 8.8, frac: 12.4 },
      { tvd: 3500, pore: 9.6, frac: 13.4 },
      { tvd: 5366, pore: 10.9, frac: 14.1 },
      { tvd: 6000, pore: 11.4, frac: 14.3 },
      { tvd: 6624, pore: 11.8, frac: 14.5 },
      { tvd: 9000, pore: 12.6, frac: 15.2 },
      { tvd: 11000, pore: 13.2, frac: 15.8 },
    ],
    pumps: { bblPerStk: 0.1, maxGpm: 1200, ramp: 25 },
    choke: { kc: 270, minOpen: 2 },
    reservoir: { pi: 0.6, kickZoneTop: 6550, kickExcess: 0.0, lossII: 1.8 },
    source: {
      mud: 'From your mud report (91 lb/ft3 OBM, PV 38, YP 19, HB n 0.79, K 0.40, Ty 5.33).',
      casing: 'From your casing sheet (13.375" x 12.347", shoe 5,366 ft; 16" to 5,370 ft; 12" to 6,624 ft).',
      survey: 'SAMPLE near-vertical survey ending at 6,624 ft MD / ~6,623.8 ft TVD. Paste your 71 stations in Well setup > Survey.',
      bha: 'Component names from your 22-item tally; lengths and IDs are SAMPLE values. Edit them in Well setup > BHA.',
      ppfg: 'SAMPLE pore and fracture gradients. Replace with your PPFG in Well setup > PPFG.',
    },
  };
}

// Sample plan for the following hole sections. All values are editable samples.
export const PHASE_PLAN = [
  { key: 'p12', name: '12" intermediate (current)', bit: 12.0, td: 6624, casing: null, mw: 12.165, note: 'Current section with your BHA, mud and casing.' },
  { key: 'p85', name: '8-1/2" production', bit: 8.5, td: 9000, casing: { name: '9-5/8" Intermediate', od: 9.625, id: 8.681, shoe: 6600 }, mw: 12.9, note: 'Run 9-5/8" casing to 6,600 ft, then drill 8-1/2" hole.' },
  { key: 'p6', name: '6-1/8" reservoir', bit: 6.125, td: 10500, casing: { name: '7" Liner', od: 7.0, id: 6.184, shoe: 8980, top: 6400 }, mw: 13.4, note: 'Hang 7" liner from 6,400 ft, then drill 6-1/8" with MPD.' },
];
