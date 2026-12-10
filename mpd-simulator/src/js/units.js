// Unit system. Internally the simulator always works in oilfield units:
// depth ft, pressure psi, density ppg, flow gpm, volume bbl, diameter in.
// Everything shown to the user passes through these converters.

export const UNIT_DEFS = {
  depth: {
    ft: { label: 'ft', f: 1 },
    m: { label: 'm', f: 0.3048 },
  },
  press: {
    psi: { label: 'psi', f: 1 },
    kPa: { label: 'kPa', f: 6.894757 },
    bar: { label: 'bar', f: 0.0689476 },
  },
  dens: {
    ppg: { label: 'ppg', f: 1 },
    pcf: { label: 'pcf', f: 7.480519 },
    sg: { label: 'SG', f: 1 / 8.345404 },
    kgm3: { label: 'kg/m³', f: 119.8264 },
    kPam: { label: 'kPa/m', f: 119.8264 * 0.00980665 },
  },
  flow: {
    gpm: { label: 'gpm', f: 1 },
    lpm: { label: 'L/min', f: 3.785412 },
    m3h: { label: 'm³/h', f: 0.2271247 },
  },
  vol: {
    bbl: { label: 'bbl', f: 1 },
    m3: { label: 'm³', f: 0.1589873 },
  },
  dia: {
    in: { label: 'in', f: 1 },
    mm: { label: 'mm', f: 25.4 },
  },
  speed: {
    ftmin: { label: 'ft/min', f: 1 },
    mmin: { label: 'm/min', f: 0.3048 },
  },
  rop: {
    fthr: { label: 'ft/hr', f: 1 },
    mhr: { label: 'm/hr', f: 0.3048 },
  },
  weight: {
    klb: { label: 'klbf', f: 1 },
    t: { label: 'tonne', f: 0.4535924 },
    kN: { label: 'kN', f: 4.448222 },
  },
  torque: {
    kftlb: { label: 'kft·lbf', f: 1 },
    kNm: { label: 'kN·m', f: 1.355818 },
  },
};

export const PRESETS = {
  field: { depth: 'ft', press: 'psi', dens: 'ppg', flow: 'gpm', vol: 'bbl', dia: 'in', speed: 'ftmin', rop: 'fthr', weight: 'klb', torque: 'kftlb' },
  metric: { depth: 'm', press: 'kPa', dens: 'kgm3', flow: 'lpm', vol: 'm3', dia: 'mm', speed: 'mmin', rop: 'mhr', weight: 't', torque: 'kNm' },
  mixed: { depth: 'm', press: 'psi', dens: 'pcf', flow: 'gpm', vol: 'bbl', dia: 'in', speed: 'mmin', rop: 'mhr', weight: 'klb', torque: 'kftlb' },
};

export const units = { ...PRESETS.field };

const listeners = [];
export function onUnitsChange(fn) { listeners.push(fn); }
export function setUnit(kind, key) {
  if (!UNIT_DEFS[kind] || !UNIT_DEFS[kind][key]) return;
  units[kind] = key;
  listeners.forEach((fn) => fn());
}
export function setPreset(name) {
  Object.assign(units, PRESETS[name] || PRESETS.field);
  listeners.forEach((fn) => fn());
}

export const toU = (kind, v) => v * UNIT_DEFS[kind][units[kind]].f;
export const fromU = (kind, v) => v / UNIT_DEFS[kind][units[kind]].f;
export const uLabel = (kind) => UNIT_DEFS[kind][units[kind]].label;

const DEC = {
  depth: { ft: 0, m: 1 },
  press: { psi: 0, kPa: 0, bar: 1 },
  dens: { ppg: 2, pcf: 1, sg: 3, kgm3: 0, kPam: 2 },
  flow: { gpm: 0, lpm: 0, m3h: 1 },
  vol: { bbl: 1, m3: 2 },
  dia: { in: 3, mm: 1 },
  speed: { ftmin: 0, mmin: 1 },
  rop: { fthr: 0, mhr: 1 },
  weight: { klb: 1, t: 1, kN: 0 },
  torque: { kftlb: 1, kNm: 1 },
};
export function fmt(kind, v, extraDec = 0) {
  if (v === null || v === undefined || !isFinite(v)) return '—';
  const d = Math.max(0, (DEC[kind]?.[units[kind]] ?? 1) + extraDec);
  return toU(kind, v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}
export const fmtU = (kind, v, extraDec = 0) => `${fmt(kind, v, extraDec)} ${uLabel(kind)}`;

// Pressure gradient helpers
export const PSI_PER_FT_PER_PPG = 0.051948;
export const emwToPsi = (ppg, tvd) => ppg * PSI_PER_FT_PER_PPG * tvd;
export const psiToEmw = (psi, tvd) => (tvd > 1 ? psi / (PSI_PER_FT_PER_PPG * tvd) : 0);
