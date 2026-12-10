// File import: CSV / TSV / TXT, Excel .xlsx (read with the browser's own
// deflate decoder, no third-party parser), LAS 2.0 and JSON.
// Every reader returns a Table { name, headers[], rows[][], meta }.
// TARGETS describe what each table can become in the well model, with
// header guesses so most files map themselves.

export async function readFile(file) {
  const name = file.name;
  const ext = name.split('.').pop().toLowerCase();
  if (ext === 'xlsx' || ext === 'xlsm') return readXlsx(name, await file.arrayBuffer());
  const text = await file.text();
  if (ext === 'las' || /^\s*~V/i.test(text)) return readLas(name, text);
  if (ext === 'json') return { name, json: JSON.parse(text), headers: [], rows: [] };
  return readDelimited(name, text);
}

export function readDelimited(name, text) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim() !== '');
  if (!lines.length) return { name, headers: [], rows: [] };
  const first = lines.slice(0, 5).join('\n');
  const delim = ['\t', ';', ','].map((d) => [d, (first.match(new RegExp(d === '\t' ? '\\t' : d, 'g')) || []).length]).sort((a, b) => b[1] - a[1])[0];
  const split = delim[1] > 0 ? (l) => splitCsv(l, delim[0]) : (l) => l.trim().split(/\s+/);
  let rows = lines.map(split);
  // header row = first row with any non-numeric cell
  let headers;
  if (rows[0].some((c) => c !== '' && !isFinite(+c))) {
    headers = rows[0].map((c, i) => c.trim() || `Col ${i + 1}`);
    rows = rows.slice(1);
    // optional units row
    if (rows[0] && rows[0].every((c) => c === '' || !isFinite(+c))) { headers = headers.map((hd, i) => (rows[0][i] ? `${hd} (${rows[0][i].trim()})` : hd)); rows = rows.slice(1); }
  } else headers = rows[0].map((_, i) => `Col ${i + 1}`);
  return { name, headers, rows: rows.map((r) => r.map((c) => c.trim())) };
}

function splitCsv(line, d) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true; else if (ch === d) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out;
}

export function readLas(name, text) {
  const meta = {}; const curves = []; const rows = [];
  let sec = '';
  let nullV = -999.25;
  let wrap = false;
  let buf = [];
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.trim();
    if (!l || l.startsWith('#')) continue;
    if (l.startsWith('~')) { sec = l[1].toUpperCase(); continue; }
    if (sec === 'A') {
      const vals = l.split(/\s+/).map(Number);
      if (wrap) { buf.push(...vals); if (buf.length >= curves.length) { rows.push(buf.slice(0, curves.length)); buf = []; } }
      else rows.push(vals);
      continue;
    }
    const m = l.match(/^([^.\s]+)\s*\.([^\s]*)\s*([^:]*):(.*)$/);
    if (!m) continue;
    const [, mn, unit, value, desc] = m;
    if (sec === 'V' && mn.toUpperCase() === 'WRAP') wrap = /YES/i.test(value);
    if (sec === 'W') { meta[mn.toUpperCase()] = value.trim(); if (mn.toUpperCase() === 'NULL') nullV = +value; }
    if (sec === 'C') curves.push({ mn: mn.trim(), unit: unit.trim(), desc: desc.trim() });
  }
  const headers = curves.map((c) => (c.unit ? `${c.mn} (${c.unit})` : c.mn));
  return { name, headers, rows: rows.map((r) => r.map((v) => (v === nullV || !isFinite(v) ? '' : String(v)))), meta };
}

// ---------- minimal XLSX reader (first sheet) ----------
async function inflateRaw(bytes) {
  if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot read .xlsx: save the sheet as CSV.');
  const ds = new DecompressionStream('deflate-raw');
  const stream = new Blob([bytes]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function unzip(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Not a valid .xlsx (zip) file.');
  const n = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files = {};
  const dec = new TextDecoder();
  for (let k = 0; k < n; k++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const fname = dec.decode(u8.subarray(p + 46, p + 46 + nl));
    const lnl = dv.getUint16(off + 26, true), lxl = dv.getUint16(off + 28, true);
    const data = u8.subarray(off + 30 + lnl + lxl, off + 30 + lnl + lxl + csize);
    files[fname] = { method, data };
    p += 46 + nl + xl + cl;
  }
  return {
    async text(f) { const e = files[f]; if (!e) return null; const b = e.method === 8 ? await inflateRaw(e.data) : e.data; return dec.decode(b); },
    has: (f) => !!files[f],
  };
}

export async function readXlsx(name, buf) {
  const z = await unzip(buf);
  const xml = (s) => new DOMParser().parseFromString(s, 'application/xml');
  const shared = [];
  const ss = await z.text('xl/sharedStrings.xml');
  if (ss) for (const si of xml(ss).getElementsByTagName('si')) shared.push([...si.getElementsByTagName('t')].map((t) => t.textContent).join(''));
  // first sheet in workbook order
  let sheetPath = 'xl/worksheets/sheet1.xml';
  const wb = await z.text('xl/workbook.xml'), rels = await z.text('xl/_rels/workbook.xml.rels');
  let sheetName = 'Sheet1';
  if (wb && rels) {
    const s0 = xml(wb).getElementsByTagName('sheet')[0];
    if (s0) {
      sheetName = s0.getAttribute('name');
      const rid = s0.getAttribute('r:id') || s0.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
      for (const r of xml(rels).getElementsByTagName('Relationship')) if (r.getAttribute('Id') === rid) { const t = r.getAttribute('Target').replace(/^\//, ''); sheetPath = t.startsWith('xl/') ? t : 'xl/' + t; }
    }
  }
  const sx = await z.text(sheetPath);
  if (!sx) throw new Error('No worksheet found in the file.');
  const grid = [];
  const colIdx = (ref) => { let n = 0; for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
  for (const row of xml(sx).getElementsByTagName('row')) {
    const r = [];
    for (const c of row.getElementsByTagName('c')) {
      const i = colIdx(c.getAttribute('r') || 'A1');
      const t = c.getAttribute('t');
      const v = c.getElementsByTagName('v')[0]?.textContent ?? c.getElementsByTagName('t')[0]?.textContent ?? '';
      r[i] = t === 's' ? shared[+v] ?? '' : v;
    }
    grid.push([...r].map((x) => (x === undefined ? '' : String(x))));
  }
  const width = Math.max(0, ...grid.map((r) => r.length));
  const text = grid.filter((r) => r.some((c) => c !== '')).map((r) => Array.from({ length: width }, (_, i) => (r[i] ?? '').replace(/\t/g, ' ')).join('\t')).join('\n');
  const t = readDelimited(name, text);
  t.meta = { sheet: sheetName };
  return t;
}

// ---------- mapping targets ----------
// field: {key, label, kind (unit kind) | unit, guess: regex, opt}
export const TARGETS = {
  survey: { label: 'Directional survey', fields: [
    { key: 'md', label: 'MD', kind: 'depth', guess: /^(md|dept|depth|meas)/i },
    { key: 'inc', label: 'Inclination', unit: '°', guess: /^(inc|incl|angle)/i },
    { key: 'azi', label: 'Azimuth', unit: '°', guess: /^(az|azi|azim|dir)/i },
  ] },
  ppfg: { label: 'Pore pressure & fracture gradient', fields: [
    { key: 'tvd', label: 'TVD', kind: 'depth', guess: /^(tvd|depth|dept)/i },
    { key: 'pore', label: 'Pore pressure (EMW)', kind: 'dens', guess: /(pore|pp)/i },
    { key: 'frac', label: 'Fracture gradient (EMW)', kind: 'dens', guess: /(frac|fg|lot)/i },
  ] },
  bha: { label: 'BHA / string tally (bit first)', fields: [
    { key: 'name', label: 'Component', text: true, guess: /(desc|comp|item|name)/i },
    { key: 'od', label: 'OD', kind: 'dia', guess: /^od|outer/i },
    { key: 'id', label: 'ID', kind: 'dia', guess: /^id|inner/i },
    { key: 'len', label: 'Length', kind: 'depth', guess: /(len|length)/i },
  ] },
  casings: { label: 'Casing / liner strings', fields: [
    { key: 'name', label: 'Name', text: true, guess: /(name|string|desc)/i },
    { key: 'od', label: 'OD', kind: 'dia', guess: /^od|size/i },
    { key: 'id', label: 'ID', kind: 'dia', guess: /^id|inner/i },
    { key: 'top', label: 'Top / hanger MD', kind: 'depth', guess: /(top|hang)/i },
    { key: 'shoe', label: 'Shoe MD', kind: 'depth', guess: /(shoe|bottom|set)/i },
    { key: 'grade', label: 'Grade', text: true, opt: true, guess: /grade/i },
  ] },
  openHole: { label: 'Open-hole sections', fields: [
    { key: 'top', label: 'Top MD', kind: 'depth', guess: /top/i },
    { key: 'bottom', label: 'Bottom MD', kind: 'depth', guess: /(bot|base)/i },
    { key: 'dia', label: 'Diameter', kind: 'dia', guess: /(dia|size|hole)/i },
    { key: 'ff', label: 'Friction factor', unit: '', opt: true, guess: /(ff|fric)/i },
  ] },
  timelog: { label: 'Time log for live replay', fields: [] },
};

export function guessColumns(table, target) {
  const used = new Set();
  return TARGETS[target].fields.map((f) => {
    const i = table.headers.findIndex((hd, k) => !used.has(k) && f.guess.test(hd.replace(/[^a-z0-9]/gi, ' ').trim()));
    if (i >= 0) used.add(i);
    return i;
  });
}

export function guessUnit(header, kind) {
  const h = header.toLowerCase();
  const tbl = {
    depth: [[/\(m\)|\bm$|metre|meter/, 'm'], [/ft|feet/, 'ft']],
    dens: [[/ppg|lb\/gal/, 'ppg'], [/pcf|lb\/ft/, 'pcf'], [/sg|s\.g/, 'sg'], [/kg\/m/, 'kgm3'], [/kpa\/m/, 'kPam']],
    dia: [[/mm/, 'mm'], [/in|"/, 'in']],
  }[kind] || [];
  for (const [re, u] of tbl) if (re.test(h)) return u;
  return null;
}
