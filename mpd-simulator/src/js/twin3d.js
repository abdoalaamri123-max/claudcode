// 3D digital twin (Three.js): rig, MPD surface equipment, BOP/RCD stack and
// the deviated wellbore built from the minimum-curvature survey.
// 1 scene unit = 1 ft. +Y up, north = -Z, east = +X.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { FLUIDS } from './fluids.js';
import { fmt, fmtU, uLabel } from './units.js';
import { holeAt } from './well.js';

const row = (k, v) => `<div class="row"><span>${k}</span><span>${v}</span></div>`;

export class Twin3D {
  constructor(canvas, wrap, tipEl, hudEl) {
    this.canvas = canvas; this.wrap = wrap; this.tip = tipEl; this.hud = hudEl;
    this.exag = 20; this.radScale = 12; this.xray = true; this.showLabels = true;
    this.pickables = []; this.labels = [];
    this.ok = false;
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    } catch (e) { this.error = e; return; }
    this.ok = true;
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.5, 60000);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true; this.controls.dampingFactor = 0.08;
    this.controls.screenSpacePanning = true;
    this.controls.maxDistance = 30000;
    this.raycaster = new THREE.Raycaster();
    this.mouse = new THREE.Vector2(-9, -9);
    this.labelLayer = document.createElement('div');
    this.labelLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden';
    wrap.appendChild(this.labelLayer);
    canvas.addEventListener('pointermove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      this.mouseClient = { x: e.clientX, y: e.clientY };
    });
    canvas.addEventListener('pointerleave', () => { this.mouse.set(-9, -9); this.tip.hidden = true; });
    this.camAnim = null;
  }

  mat(c, o = {}) { return new THREE.MeshStandardMaterial({ color: c, metalness: o.metal ?? 0.35, roughness: o.rough ?? 0.6, transparent: o.opacity !== undefined, opacity: o.opacity ?? 1, side: o.side ?? THREE.FrontSide, depthWrite: o.depthWrite ?? true, emissive: o.emissive ?? 0x000000 }); }

  beam(a, b, r, m, parent) {
    const d = new THREE.Vector3().subVectors(b, a);
    const len = d.length();
    const g = new THREE.CylinderGeometry(r, r, len, 6);
    const mesh = new THREE.Mesh(g, m);
    mesh.position.copy(a).addScaledVector(d, 0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    (parent || this.scene).add(mesh);
    return mesh;
  }

  box(w, h, d, m, x, y, z, parent) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z); (parent || this.scene).add(mesh); return mesh;
  }

  cyl(rt, rb, h, m, x, y, z, parent, seg = 20) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
    mesh.position.set(x, y, z); (parent || this.scene).add(mesh); return mesh;
  }

  pick(obj, label, info) { obj.userData.label = label; obj.userData.info = info; this.pickables.push(obj); return obj; }
  addLabel(text, pos) { const el = document.createElement('div'); el.className = 'tlabel'; el.textContent = text; el.style.cssText = 'position:absolute;left:0;top:0;font:600 11px system-ui,sans-serif;color:#fff;background:#0009;border:1px solid #fff3;border-radius:4px;padding:1px 5px;white-space:nowrap;transform:translate(-50%,-100%)'; this.labelLayer.appendChild(el); this.labels.push({ el, pos }); }

  build(sim) {
    if (!this.ok) return;
    this.sim = sim;
    const S = this.scene;
    while (S.children.length) S.remove(S.children[0]);
    this.labelLayer.innerHTML = ''; this.labels = []; this.pickables = [];
    const w = sim.well;
    const off = !!w.offshore;
    const floorY = off ? w.airGap : 30;
    this.floorY = floorY;
    const bg = getComputedStyle(document.documentElement).getPropertyValue('--scene-bg').trim() || '#0b121a';
    S.background = new THREE.Color(bg);
    S.fog = new THREE.Fog(S.background, 2500, 24000);
    S.add(new THREE.HemisphereLight(0xdde8ff, 0x3a2f22, 0.9));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(300, 600, 250); S.add(sun);
    S.add(new THREE.AmbientLight(0xffffff, 0.25));

    const steel = this.mat(0xd9dde2, { metal: 0.6, rough: 0.4 });
    const derrickM = this.mat(0xe8eef2, { metal: 0.5, rough: 0.45 });
    const red = this.mat(0xc0392b);
    const orange = this.mat(0xe67e22);
    const yellow = this.mat(0xf1c40f);
    const blue = this.mat(0x2f6fa8);
    const grey = this.mat(0x6f7b88);
    const dark = this.mat(0x2b333c);
    const green = this.mat(0x1e8449);

    // ground or sea
    if (!off) {
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), this.mat(0x5a4a36, { metal: 0, rough: 1, opacity: this.xray ? 0.45 : 0.95, depthWrite: false, side: THREE.DoubleSide }));
      ground.rotation.x = -Math.PI / 2; S.add(ground); this.ground = ground;
      const pad = this.box(140, 1, 140, this.mat(0x7d7466, { metal: 0, rough: 1 }), 0, 0.5, 0);
      void pad;
      const grid = new THREE.GridHelper(1200, 24, 0x6b5b45, 0x4b3f30); grid.position.y = 0.6; S.add(grid);
    } else {
      const sea = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), this.mat(0x1f5f8b, { metal: 0.1, rough: 0.3, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide }));
      sea.rotation.x = -Math.PI / 2; S.add(sea); this.sea = sea;
      const bed = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), this.mat(0x4a3f2f, { metal: 0, rough: 1, opacity: this.xray ? 0.5 : 0.95, depthWrite: false, side: THREE.DoubleSide }));
      bed.rotation.x = -Math.PI / 2; bed.position.y = -w.waterDepth; S.add(bed); this.ground = bed;
      // hull / pontoons
      const hull = this.mat(0x9aa5b1);
      this.box(260, 40, 90, hull, 0, -20, -110); this.box(260, 40, 90, hull, 0, -20, 110);
      for (const x of [-100, 100]) for (const z of [-110, 110]) this.cyl(16, 16, floorY + 20, hull, x, (floorY - 20) / 2, z);
      this.box(280, 10, 300, hull, 0, floorY - 18, 0);
      this.pick(this.box(60, 3, 60, this.mat(0x2e7d32), 110, floorY - 10, 90), 'Helideck', () => row('Offshore unit', 'semi-submersible (schematic)'));
    }

    // substructure + drill floor
    const sub = new THREE.Group(); S.add(sub);
    const subTop = floorY - 2, subBase = off ? floorY - 14 : 0;
    for (const x of [-18, 18]) for (const z of [-18, 18]) this.box(2, subTop - subBase, 2, grey, x, (subTop + subBase) / 2, z, sub);
    for (const z of [-18, 18]) { this.beam(new THREE.Vector3(-18, subBase + 1, z), new THREE.Vector3(18, subTop - 1, z), 0.35, grey, sub); this.beam(new THREE.Vector3(18, subBase + 1, z), new THREE.Vector3(-18, subTop - 1, z), 0.35, grey, sub); }
    for (const x of [-18, 18]) { this.beam(new THREE.Vector3(x, subBase + 1, -18), new THREE.Vector3(x, subTop - 1, 18), 0.35, grey, sub); }
    const floor = this.box(44, 2, 44, this.mat(0x59626d, { metal: 0.4 }), 0, floorY - 1, 0);
    this.pick(floor, 'Drill floor', () => row('Floor elevation', `${fmt('depth', floorY)} ${uLabel('depth')} above ${off ? 'sea level' : 'ground'}`) + row('Hookload', fmtU('weight', sim.drill.hookload)));
    // handrails
    const rail = this.mat(0xf1c40f, { metal: 0.2 });
    for (const [a, b] of [[[-22, -22], [22, -22]], [[22, -22], [22, 22]], [[22, 22], [-6, 22]], [[-22, 22], [-22, -22]]]) {
      this.beam(new THREE.Vector3(a[0], floorY + 3.5, a[1]), new THREE.Vector3(b[0], floorY + 3.5, b[1]), 0.12, rail);
      for (let t = 0; t <= 1; t += 0.25) this.beam(new THREE.Vector3(a[0] + (b[0] - a[0]) * t, floorY, a[1] + (b[1] - a[1]) * t), new THREE.Vector3(a[0] + (b[0] - a[0]) * t, floorY + 3.5, a[1] + (b[1] - a[1]) * t), 0.1, rail);
    }
    // rotary table
    const rt = this.cyl(4, 4, 1.2, dark, 0, floorY + 0.6, 0);
    this.pick(rt, 'Rotary table', () => row('Rotary speed', `${Math.round(sim.drill.rpm)} rpm`) + row('Torque', fmtU('torque', sim.drill.torque)));
    // doghouse
    const dh = this.box(16, 9, 12, this.mat(0x3d6e9e), -14, floorY + 4.5, 16);
    this.box(10, 3, 0.3, this.mat(0x9fd3ff, { metal: 0, rough: 0.1, opacity: 0.6 }), -14, floorY + 6, 9.9);
    this.pick(dh, "Driller's cabin", () => row('Operator', sim.well.engineer || 'Driller') + row('Mode', sim.ctl.mode) + row('Well', sim.well.name));
    // V-door ramp and catwalk
    const ramp = this.beam(new THREE.Vector3(0, floorY, 22), new THREE.Vector3(0, off ? floorY - 12 : 3, 80), 2.5, this.mat(0x7f8c8d));
    this.pick(ramp, 'V-door ramp', () => row('Pipe handling', 'catwalk to V-door'));
    this.box(8, off ? 2 : 3, 70, this.mat(0x7f8c8d), 0, off ? floorY - 12 : 1.5, 115);
    // pipe rack
    const rack = new THREE.Group(); S.add(rack);
    const pipeM = this.mat(0x9aa4ae, { metal: 0.7, rough: 0.35 });
    for (let i = 0; i < 18; i++) { const p = this.cyl(0.23, 0.23, 31, pipeM, 18 + (i % 9) * 0.7, (off ? floorY - 10 : 3) + Math.floor(i / 9) * 0.6, 112, rack, 8); p.rotation.x = Math.PI / 2; }
    this.box(1, 3, 1, grey, 18, off ? floorY - 12 : 1.5, 100, rack); this.box(1, 3, 1, grey, 18, off ? floorY - 12 : 1.5, 124, rack);
    this.pick(rack.children[0], 'Pipe rack', () => row('Drill pipe', '5-1/2" DP stands') + row('Joints shown', '18'));

    // derrick (tapered lattice mast)
    const H = 142, base = 14, top = 4, levels = 10;
    const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const pt = (lv, c) => { const f = lv / levels; const hw = base + (top - base) * f; return new THREE.Vector3(c[0] * hw, floorY + H * f, c[1] * hw); };
    const derrick = new THREE.Group(); S.add(derrick);
    for (const c of legs) this.beam(pt(0, c), pt(levels, c), 0.55, derrickM, derrick);
    for (let lv = 0; lv < levels; lv++) for (let i = 0; i < 4; i++) {
      const c0 = legs[i], c1 = legs[(i + 1) % 4];
      this.beam(pt(lv + 1, c0), pt(lv + 1, c1), 0.25, derrickM, derrick);
      if (i === 1 && lv < 2) continue; // V-door opening
      this.beam(pt(lv, c0), pt(lv + 1, c1), 0.16, derrickM, derrick);
      this.beam(pt(lv, c1), pt(lv + 1, c0), 0.16, derrickM, derrick);
    }
    this.pick(derrick.children[0], 'Derrick mast', () => row('Height above floor', fmtU('depth', H)) + row('Structure', 'tapered lattice, X-braced') + row('Hookload', fmtU('weight', sim.drill.hookload)));
    derrick.children.forEach((m) => { m.userData = derrick.children[0].userData; this.pickables.push(m); });
    // crown block
    const crown = this.box(10, 4, 8, red, 0, floorY + H + 2, 0);
    for (let i = -3; i <= 3; i += 1.5) { const s = this.cyl(1.4, 1.4, 0.6, steel, i, floorY + H + 4.5, 0, null, 16); s.rotation.x = Math.PI / 2; }
    this.pick(crown, 'Crown block', () => row('Sheaves', '6') + row('Lines strung', '10'));
    // monkey board
    this.box(12, 0.5, 4, rail, 0, floorY + 90, 6.5);
    this.addLabel('Monkey board', new THREE.Vector3(0, floorY + 92, 8));
    // traveling block + top drive (moves with stand position)
    const tb = new THREE.Group(); S.add(tb);
    const blk = this.box(4, 8, 3, yellow, 0, 6, 0, tb);
    const tdBody = this.box(5, 9, 4, this.mat(0xd35400), 0, -3, 0, tb);
    const shaft = this.cyl(0.6, 0.6, 4, steel, 0, -9.5, 0, tb, 12);
    const marker = this.box(1.6, 0.6, 0.4, this.mat(0xffffff), 0.9, -9.5, 0, tb);
    this.topDrive = tb; this.tdShaft = shaft; this.tdMarker = marker;
    this.pick(tdBody, 'Top drive', () => row('Rotary speed', `${Math.round(sim.drill.rpm)} rpm`) + row('Torque', fmtU('torque', sim.drill.torque)) + row('Weight on bit', fmtU('weight', sim.out.wob)) + row('Hookload', fmtU('weight', sim.drill.hookload)));
    this.pick(blk, 'Traveling block', () => row('Hookload', fmtU('weight', sim.drill.hookload)) + row('Stand position', fmtU('depth', sim.drill.standPos)));
    this.wireGeom = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const wires = new THREE.Group(); S.add(wires); this.wires = [];
    for (const x of [-1.2, -0.4, 0.4, 1.2]) { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, floorY + H, 0), new THREE.Vector3(x, floorY + 50, 0)]), new THREE.LineBasicMaterial({ color: 0x222222 })); wires.add(l); this.wires.push({ l, x }); }
    // pipe in derrick between top drive and floor
    this.standPipeMesh = this.cyl(0.23, 0.23, 1, pipeM, 0, floorY, 0, null, 10);
    // standpipe & rotary hose
    this.beam(new THREE.Vector3(14, floorY, -14), new THREE.Vector3(12, floorY + 70, -12), 0.35, steel);
    const hose = new THREE.CatmullRomCurve3([new THREE.Vector3(12, floorY + 70, -12), new THREE.Vector3(6, floorY + 78, -6), new THREE.Vector3(1, floorY + 60, 0)]);
    this.hoseMesh = new THREE.Mesh(new THREE.TubeGeometry(hose, 20, 0.4, 8), dark); S.add(this.hoseMesh);
    this.pick(this.hoseMesh, 'Standpipe & rotary hose', () => row('SPP', fmtU('press', sim.out.spp)) + row('Flow', fmtU('flow', sim.pump.q)));

    // well centre stack under the floor: RCD, annular, rams, wellhead
    const stack = new THREE.Group(); S.add(stack);
    const stackTop = off ? floorY - 6 : floorY - 3;
    const rcd = this.cyl(2.4, 2.4, 3.2, orange, 0, stackTop - 1.6, 0, stack);
    this.cyl(1.6, 1.6, 1.2, this.mat(0x111111), 0, stackTop + 0.4, 0, stack);
    this.rcdMesh = rcd;
    this.pick(rcd, 'RCD (rotating control device)', () => row('Seal', sim.faults.rcdLeak > 0 ? 'LEAKING' : 'sealed') + row('Wellhead pressure (SBP)', fmtU('press', sim.out.sbp)) + row('Seal leak rate', fmtU('flow', sim.out.qLeak)) + row('Pipe rotation', `${Math.round(sim.drill.rpm)} rpm`));
    this.addLabel('RCD', new THREE.Vector3(3.5, stackTop - 1, 0));
    // flow spool + flowline to choke manifold
    const fsY = stackTop - 4.2;
    this.cyl(1.9, 1.9, 2, steel, 0, fsY, 0, stack);
    const bopY = off ? -w.waterDepth + 18 : fsY - 4;
    const annular = this.cyl(2.2, 2.8, 4.5, red, 0, bopY, 0, stack);
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(2.3, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), red); sphere.position.set(0, bopY + 2.2, 0); stack.add(sphere);
    this.pick(annular, 'Annular preventer', () => row('Status', sim.ctl.mode === 'SHUTIN' ? 'well shut in on choke' : 'open') + row('Rated', '5,000 psi'));
    const rams = [];
    for (let i = 0; i < 3; i++) {
      const y = bopY - 4.5 - i * 3.6;
      const r = this.box(5.2, 3, 3.6, red, 0, y, 0, stack);
      this.cyl(1.1, 1.1, 3, this.mat(0xa93226), 3.9, y, 0, stack).rotation.z = Math.PI / 2;
      this.cyl(1.1, 1.1, 3, this.mat(0xa93226), -3.9, y, 0, stack).rotation.z = Math.PI / 2;
      rams.push(r);
      this.pick(r, ['Upper pipe ram', 'Blind / shear ram', 'Lower pipe ram'][i], () => row('Status', 'open') + row('Bore', '13-5/8"'));
    }
    this.addLabel(off ? 'Subsea BOP' : 'BOP stack', new THREE.Vector3(4.5, bopY - 3, 0));
    const whY = bopY - 4.5 - 3 * 3.6;
    this.pick(this.cyl(2, 2.6, 3, grey, 0, whY, 0, stack), 'Wellhead', () => row('Casing head', '13-3/8"') + row('SBP', fmtU('press', sim.out.sbp)));
    if (off) {
      this.pick(this.beam(new THREE.Vector3(0, stackTop - 4, 0), new THREE.Vector3(0, bopY + 3, 0), (w.riserId / 24) * 3 + 0.6, this.mat(0xb7c4cf, { opacity: this.xray ? 0.4 : 1 })), 'Marine riser', () => row('Riser ID', `${fmt('dia', w.riserId)} ${uLabel('dia')}`) + row('Water depth', fmtU('depth', w.waterDepth)));
      for (let y = -40; y > -w.waterDepth + 60; y -= 90) this.cyl(3.2, 3.2, 40, this.mat(0xe0e0e0), 0, y, 0);
      this.addLabel('Marine riser', new THREE.Vector3(4, -w.waterDepth / 2, 0));
    }
    // choke manifold skid
    const cm = new THREE.Group(); cm.position.set(48, off ? floorY - 8 : 1, -20); S.add(cm);
    const cmSkid = this.box(22, 1, 12, grey, 0, 0.5, 0, cm);
    for (const z of [-3, 3]) { const p = this.cyl(0.6, 0.6, 18, steel, 0, 4, z, cm, 10); p.rotation.z = Math.PI / 2; }
    const chA = this.box(3, 3, 3, this.mat(0x2e86c1), -3, 4, -3, cm), chB = this.box(3, 3, 3, this.mat(0x2e86c1), 3, 4, 3, cm);
    this.chokeGate = this.box(0.6, 3.5, 0.6, this.mat(0xffd166, { emissive: 0x332200 }), -3, 6.5, -3, cm);
    for (const ch of [chA, chB, cmSkid]) this.pick(ch, 'MPD choke manifold', () => row('Choke A opening', `${sim.out.choke.toFixed(1)} %`) + row('Mode', sim.ctl.mode) + row('SBP / set point', `${fmt('press', sim.out.sbp)} / ${fmt('press', sim.out.sbpSp)} ${uLabel('press')}`) + row('Flow through choke', fmtU('flow', sim.out.qChoke)));
    this.addLabel('MPD choke manifold', new THREE.Vector3(48, (off ? floorY - 8 : 1) + 9, -20));
    // flowline RCD -> manifold
    const fl = new THREE.CatmullRomCurve3([new THREE.Vector3(2.4, stackTop - 2, 0), new THREE.Vector3(18, stackTop - 2, -4), new THREE.Vector3(36, (off ? floorY - 8 : 1) + 4, -18), new THREE.Vector3(45, (off ? floorY - 8 : 1) + 4, -20)]);
    this.flowline = new THREE.Mesh(new THREE.TubeGeometry(fl, 30, 0.55, 8), orange); S.add(this.flowline);
    this.pick(this.flowline, 'MPD flowline', () => row('From', 'RCD outlet') + row('To', 'choke manifold') + row('Flow', fmtU('flow', sim.out.qChoke - sim.pump.bp)));
    // Coriolis
    const cor = new THREE.Group(); cor.position.set(64, off ? floorY - 8 : 1, -20); S.add(cor);
    const u = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.45, 8, 24, Math.PI), this.mat(0x16a085)); u.position.y = 3; u.rotation.z = Math.PI; cor.add(u);
    this.box(6, 1, 3, grey, 0, 0.5, 0, cor);
    this.pick(u, 'Coriolis flowmeter', () => row('Return flow', fmtU('flow', sim.out.flowOut)) + row('Δ flow', fmtU('flow', sim.out.deltaFlow)) + row('Status', sim.faults.coriolisFail ? 'FROZEN' : 'ok'));
    this.addLabel('Coriolis', new THREE.Vector3(64, (off ? floorY - 8 : 1) + 7, -20));
    // MGS
    const mgs = this.cyl(3.5, 3.5, 22, this.mat(0x839192), 80, (off ? floorY - 8 : 1) + 11, -12);
    this.cyl(0.4, 0.4, 40, steel, 80, (off ? floorY - 8 : 1) + 42, -12, null, 8);
    this.flare = this.cyl(0.1, 1.6, 6, this.mat(0xff7a00, { emissive: 0xff5500 }), 80, (off ? floorY - 8 : 1) + 65, -12);
    this.pick(mgs, 'Mud-gas separator', () => row('Gas rate', `${sim.out.gasRate.toFixed(3)} bbl/min`) + row('Gas vented (cum.)', fmtU('vol', sim.pit.gasOut, 1)));
    this.addLabel('MGS', new THREE.Vector3(80, (off ? floorY - 8 : 1) + 24, -12));
    // shakers + pits
    const pitY = off ? floorY - 12 : 0;
    this.pick(this.box(16, 6, 10, this.mat(0x5d6d7e), 70, pitY + 3, 10), 'Shale shakers', () => row('Returns', fmtU('flow', sim.out.qChoke + sim.out.qLeak)) + row('Cuttings load', `${(sim.out.ca * 100).toFixed(2)} % vol`));
    const pits = new THREE.Group(); pits.position.set(60, pitY, 38); S.add(pits);
    for (let i = 0; i < 3; i++) {
      const tank = this.box(14, 8, 10, this.mat(0x34495e, { opacity: 0.8 }), i * 15 - 15, 4, 0, pits);
      const surf = this.box(13.4, 0.3, 9.4, this.mat(0x8a6d3b, { metal: 0, rough: 0.9 }), i * 15 - 15, 6.5, 0, pits);
      if (i === 1) this.pitSurf = surf;
      this.pick(tank, 'Active mud pits', () => row('Active volume', fmtU('vol', sim.pit.vol)) + row('Gain / loss', fmtU('vol', sim.out.pitGain)) + row('Suction', FLUIDS[sim.suction.f]?.name));
    }
    this.addLabel('Mud pits', new THREE.Vector3(60, pitY + 12, 38));
    // mud pumps (2) and BP pump
    for (let i = 0; i < 2; i++) {
      const pg = new THREE.Group(); pg.position.set(-50, pitY, -10 + i * 22); S.add(pg);
      const body = this.box(18, 7, 9, blue, 0, 3.5, 0, pg);
      for (let k = -1; k <= 1; k++) { const c = this.cyl(1.1, 1.1, 5, steel, 10, 4, k * 2.6, pg, 12); c.rotation.z = Math.PI / 2; }
      this.box(5, 5, 5, dark, -9, 3, 0, pg);
      this.pick(body, `Triplex mud pump ${i + 1}`, () => row('Flow (both pumps)', fmtU('flow', sim.pump.q)) + row('Strokes', `${Math.round(sim.out.spm / 2)} spm each`) + row('Status', sim.faults.pumpTrip ? 'TRIPPED' : 'running'));
    }
    this.addLabel('Mud pumps', new THREE.Vector3(-50, pitY + 10, 0));
    const bp = this.box(10, 5, 6, green, 44, pitY + 2.5, 18);
    this.pick(bp, 'MPD backpressure pump', () => row('Flow', fmtU('flow', sim.pump.bp)) + row('Mode', sim.pump.bpAuto ? 'auto' : 'manual') + row('Status', sim.faults.bpFail ? 'FAILED' : 'ok'));
    this.addLabel('BP pump', new THREE.Vector3(44, pitY + 7, 18));
    // labels for main items
    this.addLabel('Derrick', new THREE.Vector3(0, floorY + H + 10, 0));
    this.addLabel('Top drive', new THREE.Vector3(4, floorY + 40, 0));
    this.addLabel('Drill floor', new THREE.Vector3(-22, floorY + 2, -22));

    // well
    this.wellGroup = new THREE.Group(); S.add(this.wellGroup);
    this.buildWell();
    // particles
    const pg = new THREE.SphereGeometry(1, 8, 6);
    this.particles = new THREE.InstancedMesh(pg, new THREE.MeshBasicMaterial({ color: 0xffffff }), 420);
    this.particles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    S.add(this.particles);
    this.pPhase = new Float32Array(420).map((_, i) => i / 420);
    this.bubbles = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff5a3c }), 160);
    S.add(this.bubbles);
    if (!this.camSet) { this.setCamera('rig', true); this.camSet = true; }
  }

  wellPoint(md) {
    const s = this.sim.surveyAt(md);
    return new THREE.Vector3(s.ew * this.exag, this.floorY - s.tvd, -s.ns * this.exag);
  }

  buildWell() {
    const g = this.wellGroup, sim = this.sim, w = sim.well;
    while (g.children.length) { const c = g.children[0]; c.geometry?.dispose(); g.remove(c); }
    const rs = this.radScale;
    const curveTo = (a, b) => {
      const pts = []; const n = Math.max(4, Math.ceil((b - a) / 80));
      for (let i = 0; i <= n; i++) pts.push(this.wellPoint(a + ((b - a) * i) / n));
      return new THREE.CatmullRomCurve3(pts);
    };
    const tube = (a, b, r, m, label, info) => {
      if (b - a < 1) return null;
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(curveTo(a, b), Math.max(8, Math.ceil((b - a) / 60)), r, 14, false), m);
      g.add(mesh); if (label) this.pick(mesh, label, info);
      return mesh;
    };
    const ohM = this.mat(0x7a5a3a, { metal: 0, rough: 1, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
    for (const o of w.openHole) tube(o.top, Math.min(o.bottom, w.holeTD), (o.dia / 24) * rs, ohM, `${o.dia}" open hole`, () => row('Interval', `${fmt('depth', o.top)} – ${fmt('depth', o.bottom)} ${uLabel('depth')}`) + row('Friction factor', o.ff));
    const casM = this.mat(0xbfc7d0, { metal: 0.7, rough: 0.3, opacity: this.xray ? 0.28 : 0.95, depthWrite: !this.xray, side: THREE.DoubleSide });
    for (const c of w.casings) {
      const m = tube(c.top || 0, c.shoe, (c.od / 24) * rs, casM, c.name, () => row('OD × ID', `${fmt('dia', c.od)} × ${fmt('dia', c.id)} ${uLabel('dia')}`) + row('Shoe', fmtU('depth', c.shoe)) + (c.grade ? row('Grade', c.grade) : ''));
      void m;
      const shoe = new THREE.Mesh(new THREE.TorusGeometry((c.od / 24) * rs * 1.15, (c.od / 24) * rs * 0.18, 8, 24), this.mat(0xffd166, { emissive: 0x553300 }));
      shoe.position.copy(this.wellPoint(c.shoe)); shoe.rotation.x = Math.PI / 2; g.add(shoe);
      this.pick(shoe, `${c.name} shoe`, () => row('Shoe depth', fmtU('depth', c.shoe)) + row('Pressure at shoe', fmtU('press', sim.out.pShoe)) + row('Shoe EMW', `${fmt('dens', sim.out.shoeEmw)} ${uLabel('dens')}`));
    }
    // string
    this.builtBit = sim.bitMD; this.builtTD = w.holeTD; this.builtCas = w.casings.length; this.builtOverride = !!sim.stringOverride;
    if (sim.bitMD > 2) {
      const lay = sim.layout;
      const dpM = this.mat(0x9aa4ae, { metal: 0.75, rough: 0.3 });
      const bhaM = this.mat(0x5d6d7e, { metal: 0.6, rough: 0.4 });
      const bhaTop = lay.find((s) => s.idx === sim.well.bha.length - 1 && !sim.stringOverride)?.bottom ?? 0;
      if (sim.stringOverride) tube(0, sim.bitMD, (sim.stringOverride.od / 24) * rs, this.mat(0xd0d6dc, { metal: 0.7 }), `${sim.stringOverride.name} (running)`, () => row('Shoe depth', fmtU('depth', sim.bitMD)));
      else {
        tube(0, Math.max(0, bhaTop), (5.5 / 24) * rs, dpM, 'Drill pipe', () => row('Size', '5-1/2" DP') + row('Length', fmtU('depth', bhaTop)));
        tube(Math.max(0, bhaTop), Math.max(0, sim.bitMD - 1), (8 / 24) * rs, bhaM, 'BHA', () => row('Length', fmtU('depth', sim.bitMD - bhaTop)) + row('Components', `${sim.well.bha.length}`) + row('Bit depth', fmtU('depth', sim.bitMD)));
      }
      if (!sim.stringOverride) {
        const bit = new THREE.Mesh(new THREE.ConeGeometry((w.bitSize / 24) * rs * 1.05, (w.bitSize / 24) * rs * 1.6, 5), this.mat(0xd9b44a, { metal: 0.8, rough: 0.25 }));
        const p = this.wellPoint(sim.bitMD), q = this.wellPoint(Math.max(0, sim.bitMD - 5));
        bit.position.copy(p);
        bit.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), new THREE.Vector3().subVectors(p, q).normalize());
        g.add(bit); this.bit = bit;
        this.pick(bit, `${w.bitSize}" PDC bit`, () => row('Bit depth', fmtU('depth', sim.bitMD)) + row('Bit speed', `${Math.round(sim.drill.rpm + sim.drill.motorRpm)} rpm (surface + motor)`) + row('WOB', fmtU('weight', sim.out.wob)) + row('ROP', `${fmt('rop', sim.drill.rop)} ${uLabel('rop')}`) + row('PWD', fmtU('press', sim.out.pBit)));
      } else this.bit = null;
    }
    this.pathLen = sim.bitMD;
  }

  setCamera(kind, instant) {
    if (!this.ok) return;
    const fy = this.floorY || 30;
    const sim = this.sim;
    let target, pos;
    if (kind === 'rig') { target = new THREE.Vector3(0, fy + 40, 0); pos = new THREE.Vector3(180, fy + 120, 230); }
    else if (kind === 'bop') { target = new THREE.Vector3(0, fy - 14, 0); pos = new THREE.Vector3(34, fy - 4, 42); }
    else if (kind === 'manifold') { target = new THREE.Vector3(60, fy - 20, -16); pos = new THREE.Vector3(100, fy + 20, 50); }
    else if (kind === 'bit' && sim) { target = this.wellPoint(sim.bitMD); pos = target.clone().add(new THREE.Vector3(120, 60, 160)); }
    else { const td = sim ? this.wellPoint(sim.well.holeTD) : new THREE.Vector3(0, -6000, 0); target = new THREE.Vector3(td.x / 2, td.y / 2, td.z / 2); pos = target.clone().add(new THREE.Vector3(Math.abs(td.y) * 0.9, 300, Math.abs(td.y) * 1.1)); }
    if (instant) { this.camera.position.copy(pos); this.controls.target.copy(target); this.controls.update(); }
    else this.camAnim = { p0: this.camera.position.clone(), t0: this.controls.target.clone(), p1: pos, t1: target, k: 0 };
  }

  pan(dir) {
    const d = this.camera.position.distanceTo(this.controls.target) * 0.12;
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 0);
    const up = new THREE.Vector3(0, 1, 0);
    const v = dir === 'left' ? right.multiplyScalar(-d) : dir === 'right' ? right.multiplyScalar(d) : dir === 'up' ? up.multiplyScalar(d) : up.multiplyScalar(-d);
    this.camera.position.add(v); this.controls.target.add(v);
  }

  scrollTo(frac) {
    if (!this.sim) return;
    const md = frac * this.sim.well.holeTD;
    const t = this.wellPoint(md);
    if (frac < 0.01) t.y = this.floorY + 40;
    const off = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
    this.controls.target.copy(t); this.camera.position.copy(t).add(off);
  }

  resize() {
    if (!this.ok) return;
    const r = this.wrap.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const w = Math.round(r.width), h = Math.round(r.height);
    if (this.lastW !== w || this.lastH !== h) { this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.lastW = w; this.lastH = h; }
    return true;
  }

  frame(dt) {
    if (!this.ok || !this.sim) return;
    if (!this.resize()) return;
    const sim = this.sim, w = sim.well, o = sim.out;
    if (Math.abs(sim.bitMD - this.builtBit) > 3 || w.holeTD !== this.builtTD || w.casings.length !== this.builtCas || !!sim.stringOverride !== this.builtOverride) this.buildWell();
    if (this.camAnim) {
      const a = this.camAnim; a.k = Math.min(1, a.k + dt * 1.6); const e = a.k * a.k * (3 - 2 * a.k);
      this.camera.position.lerpVectors(a.p0, a.p1, e); this.controls.target.lerpVectors(a.t0, a.t1, e);
      if (a.k >= 1) this.camAnim = null;
    }
    this.controls.update();
    // top drive position & rotation
    const fy = this.floorY;
    const tdY = fy + 12 + Math.max(0, Math.min(93, sim.drill.standPos));
    this.topDrive.position.y = tdY;
    const rot = ((sim.drill.rpm / 60) * Math.PI * 2 * dt) || 0;
    this.tdShaft.rotation.y += rot;
    this.tdMarker.rotation.y = -this.tdShaft.rotation.y;
    this.tdMarker.position.set(Math.cos(this.tdShaft.rotation.y) * 0.9, -9.5, Math.sin(this.tdShaft.rotation.y) * 0.9);
    for (const wl of this.wires) { const p = wl.l.geometry.attributes.position; p.setXYZ(1, wl.x, tdY + 8, 0); p.needsUpdate = true; }
    const pipeLen = Math.max(0.1, tdY - 11.5 - fy);
    this.standPipeMesh.scale.y = pipeLen; this.standPipeMesh.position.y = fy + pipeLen / 2;
    this.standPipeMesh.visible = sim.bitMD > 1;
    if (this.bit) this.bit.rotateY(((sim.drill.rpm + sim.drill.motorRpm) / 60) * Math.PI * 2 * dt);
    this.chokeGate.position.y = 5 + (o.choke / 100) * 3;
    if (this.pitSurf) this.pitSurf.position.y = 4 + Math.max(-3, Math.min(3, o.pitGain / 10)) + 2.5;
    this.flare.visible = o.gasRate > 0.01;
    if (this.flare.visible) this.flare.scale.setScalar(1 + Math.min(3, o.gasRate * 4) + Math.random() * 0.3);
    this.rcdMesh.material.emissive.setHex(sim.faults.rcdLeak > 0 ? (Math.sin(performance.now() / 150) > 0 ? 0x661100 : 0x000000) : 0x000000);
    this.updateParticles(dt);
    this.renderer.render(this.scene, this.camera);
    this.updateLabels();
    this.updateHover();
    this.hud.innerHTML = `<b>${w.name}</b> · ${w.offshore ? 'offshore' : 'land'} rig<br>Bit ${fmtU('depth', sim.bitMD)} · TD ${fmtU('depth', w.holeTD)}<br>BHP ${fmtU('press', o.bhp)} · SBP ${fmtU('press', o.sbp)}<br>Flow ${fmtU('flow', o.qIn)} in / ${fmtU('flow', o.flowOut)} out<br>Choke ${o.choke.toFixed(1)} % · ${Math.round(sim.drill.rpm)} rpm`;
  }

  updateParticles(dt) {
    const sim = this.sim, w = sim.well;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), col = new THREE.Color();
    const n = this.particles.count;
    const half = n / 2;
    const flow = sim.pump.q;
    const ann = sim.annRanges();
    const pipeR = sim.pipeRanges();
    const rs = this.radScale;
    const bit = Math.max(1, sim.bitMD);
    const speed = (flow / 600) * 0.06;
    const cam = this.camera.position;
    for (let i = 0; i < n; i++) {
      this.pPhase[i] = (this.pPhase[i] + speed * dt * (i < half ? 1 : 0.6)) % 1;
      const f = this.pPhase[i];
      let md, r = 0, fl;
      if (i < half) { md = f * bit; fl = pipeR.find((x) => md >= x.top && md <= x.bot)?.f || sim.suction.f; }
      else {
        md = (1 - f) * bit;
        const hd = holeAt(w, md).d;
        r = ((hd + 5) / 48) * rs * (i % 2 ? 1 : -1);
        fl = ann.find((x) => md <= x.bot && md >= x.top)?.f || 'mud';
        if (sim.drill.rop > 0 && i % 5 === 0) fl = 'cuttings';
      }
      const p = this.wellPoint(md);
      const ang = i * 2.399;
      p.x += Math.cos(ang) * r; p.z += Math.sin(ang) * r;
      const size = Math.max(0.6, Math.min(40, cam.distanceTo(p) / 220));
      sc.setScalar(flow < 5 ? 0.0001 : size);
      m.compose(p, q, sc);
      this.particles.setMatrixAt(i, m);
      col.set(fl === 'cuttings' ? '#5c4326' : FLUIDS[fl]?.color || '#8a6d3b');
      if (i < half) col.offsetHSL(0, 0, 0.15);
      this.particles.setColorAt(i, col);
    }
    this.particles.instanceMatrix.needsUpdate = true;
    if (this.particles.instanceColor) this.particles.instanceColor.needsUpdate = true;
    // gas bubbles
    const gas = ann.filter((x) => FLUIDS[x.f]?.gas);
    const nb = this.bubbles.count;
    this.bubT = (this.bubT || 0) + dt;
    for (let i = 0; i < nb; i++) {
      if (!gas.length) { sc.setScalar(0.0001); m.compose(new THREE.Vector3(), q, sc); this.bubbles.setMatrixAt(i, m); continue; }
      const g = gas[i % gas.length];
      const span = Math.max(1, g.bot - g.top);
      const md = g.bot - (((i * 0.618 + this.bubT * 0.05) % 1) * span);
      const p = this.wellPoint(md);
      const hd = holeAt(w, md).d;
      const ang = i * 2.399 + this.bubT;
      p.x += Math.cos(ang) * (hd / 30) * rs; p.z += Math.sin(ang) * (hd / 30) * rs;
      const size = Math.max(0.8, Math.min(50, cam.distanceTo(p) / 160)) * (0.6 + (i % 4) * 0.2);
      sc.setScalar(size); m.compose(p, q, sc); this.bubbles.setMatrixAt(i, m);
    }
    this.bubbles.instanceMatrix.needsUpdate = true;
  }

  updateLabels() {
    const W = this.lastW, H = this.lastH;
    this.labelLayer.style.display = this.showLabels ? '' : 'none';
    if (!this.showLabels) return;
    const v = new THREE.Vector3();
    for (const l of this.labels) {
      v.copy(l.pos).project(this.camera);
      const vis = v.z < 1 && v.x > -1.1 && v.x < 1.1 && v.y > -1.1 && v.y < 1.1;
      l.el.style.display = vis ? '' : 'none';
      if (vis) l.el.style.transform = `translate(${((v.x + 1) / 2) * W}px, ${((1 - v.y) / 2) * H}px) translate(-50%, -110%)`;
    }
  }

  updateHover() {
    if (this.mouse.x < -2) return;
    this.raycaster.setFromCamera(this.mouse, this.camera);
    const hit = this.raycaster.intersectObjects(this.pickables, false)[0];
    if (!hit) { this.tip.hidden = true; this.canvas.style.cursor = ''; return; }
    const o = hit.object;
    this.canvas.style.cursor = 'help';
    let info = '';
    try { info = o.userData.info ? o.userData.info() : ''; } catch (e) { info = ''; }
    this.tip.innerHTML = `<b>${o.userData.label}</b>${info}`;
    this.tip.hidden = false;
    const mc = this.mouseClient || { x: 0, y: 0 };
    const tw = this.tip.offsetWidth, th = this.tip.offsetHeight;
    this.tip.style.left = `${Math.min(window.innerWidth - tw - 8, mc.x + 16)}px`;
    this.tip.style.top = `${Math.min(window.innerHeight - th - 8, mc.y + 14)}px`;
  }

  setXray(on) { this.xray = on; if (this.sim) this.build(this.sim); }
}
