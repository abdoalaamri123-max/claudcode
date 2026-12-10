// Sign-in screen (with the drilling-window picture) and the account menu.
import { defaultWell } from './data.js';
import { Auth } from './auth.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const G = 0.051948;

// Pore / fracture window of HUMAID 1 with the MPD-held ECD in the open hole.
function drawWindow(box) {
  const w = defaultWell(), td = w.holeTD, shoe = w.casings[0].shoe, mw = w.mud.mw;
  const pp = w.ppfg.filter((p) => p.tvd <= td + 1);
  const ecd = (z) => mw + (250 + 56 * (z / td)) / (G * z);
  const draw = () => {
    const W = box.clientWidth, H = box.clientHeight;
    if (W < 50 || H < 50) return;
    const L = W < 520 ? 44 : 58, R = W < 520 ? 14 : 150, T = 18, B = 46;
    const x0 = 8, x1 = 16;
    const X = (v) => L + ((v - x0) / (x1 - x0)) * (W - L - R), Y = (z) => T + (z / td) * (H - T - B);
    const line = (f) => pp.map((p, i) => `${i ? 'L' : 'M'}${X(p[f]).toFixed(1)} ${Y(p.tvd).toFixed(1)}`).join('');
    const pore = line('pore'), frac = line('frac');
    const kickArea = `M${X(x0)} ${Y(0)}${pore.replace(/^M/, 'L')}L${X(x0)} ${Y(td)}Z`;
    const lossArea = `M${X(x1)} ${Y(0)}${frac.replace(/^M/, 'L')}L${X(x1)} ${Y(td)}Z`;
    const winArea = `${pore}${[...pp].reverse().map((p) => `L${X(p.frac).toFixed(1)} ${Y(p.tvd).toFixed(1)}`).join('')}Z`;
    let ec = ''; for (let z = shoe; z <= td; z += 40) ec += `${ec ? 'L' : 'M'}${X(ecd(z)).toFixed(1)} ${Y(z).toFixed(1)}`;
    const xt = [8, 10, 12, 14, 16].map((v) => `<line x1="${X(v)}" x2="${X(v)}" y1="${T}" y2="${H - B}" class="g"/><text x="${X(v)}" y="${H - B + 20}" text-anchor="middle">${v}</text>`).join('');
    const zt = [0, 2000, 4000, 6000].map((z) => `<line x1="${L}" x2="${W - R}" y1="${Y(z)}" y2="${Y(z)}" class="g"/><text x="${L - 8}" y="${Y(z) + 4}" text-anchor="end">${z.toLocaleString('en-US')}</text>`).join('');
    const lab = (x, y, t, cls, anchor = 'start') => `<text x="${x}" y="${y}" class="${cls}" text-anchor="${anchor}">${t}</text>`;
    const wide = W >= 520;
    const ecdTd = ecd(td);
    box.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Drilling window: pore pressure and fracture gradient against depth, with the ECD held between them by MPD">
      <path d="${kickArea}" class="kick"/><path d="${lossArea}" class="loss"/><path d="${winArea}" class="win"/>
      ${xt}${zt}
      <line x1="${L}" x2="${W - R}" y1="${Y(shoe)}" y2="${Y(shoe)}" class="shoe"/>
      <line x1="${X(mw)}" x2="${X(mw)}" y1="${T}" y2="${Y(td)}" class="mw"/>
      <path d="${pore}" class="pore"/><path d="${frac}" class="frac"/>
      <path d="${ec}" class="ecd"/>
      <circle cx="${X(ecdTd)}" cy="${Y(td)}" r="5" class="bit"/><circle cx="${X(ecdTd)}" cy="${Y(td)}" r="5" class="pulse"/>
      ${lab(X(9.1), Y(td * 0.42), 'Kick risk', 'zl')}
      ${lab(X(15.3), Y(td * 0.25), 'Losses', 'zl', 'middle')}
      ${lab(X(mw) + 6, T + 14, `Mud weight ${(mw + 1e-9).toFixed(2)} ppg`, 'sm')}
      ${lab(L + 6, Y(shoe) - 7, '13-3/8" shoe · 5,366 ft', 'sm')}
      ${wide ? lab(W - R + 10, Y(pp[pp.length - 1].tvd * 0.55) , 'Fracture', 'lf') + lab(W - R + 10, Y(pp[pp.length - 1].tvd * 0.55) + 16, 'gradient', 'lf') : ''}
      ${wide ? lab(W - R + 10, Y(td) - 18, `ECD ${ecdTd.toFixed(2)} ppg`, 'le') + lab(W - R + 10, Y(td) - 2, 'held by MPD at TD', 'sm') : ''}
      ${lab(X(pp[2].pore) - 8, Y(pp[2].tvd) + 4, 'Pore', 'lp', 'end')}
      <text x="${(L + W - R) / 2}" y="${H - 4}" text-anchor="middle" class="ax">Equivalent mud weight (ppg)</text>
      ${wide ? '' : '<!--'}<text x="12" y="${T + (H - T - B) / 2}" transform="rotate(-90 12 ${T + (H - T - B) / 2})" text-anchor="middle" class="ax">TVD (ft)</text>${wide ? '' : '-->'}
    </svg>`;
  };
  const ro = new ResizeObserver(draw); ro.observe(box); draw();
  return ro;
}

let waiting = null; // resolver of the current sign-in
let bound = false;
let fig = null;

// Show the sign-in screen; resolves with the new session. Used at start-up
// and after "Sign out" (no page reload, so nothing depends on storage timing).
function showLogin(auth) {
  const el = $('#login');
  el.classList.remove('out');
  el.hidden = false;
  document.getElementById('boot')?.remove();
  if (!fig) fig = drawWindow($('#login-fig'));
  $('#login-meta').textContent = auth.bridge ? `Connected to the rig data bridge at ${location.host}. Your password is checked by the bridge.` : 'Offline copy: the password is checked on this computer.';
  const show = $('#login-show'), pass = $('#login-pass');
  $('#login-err').textContent = ''; pass.value = ''; pass.type = 'password'; show.textContent = 'Show';
  if (!bound) {
    bound = true;
    show.addEventListener('click', () => { const on = pass.type === 'password'; pass.type = on ? 'text' : 'password'; show.textContent = on ? 'Hide' : 'Show'; show.setAttribute('aria-pressed', on); });
    $('#login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('#login-btn'), err = $('#login-err');
      err.textContent = '';
      const email = $('#login-email').value, pw = pass.value;
      if (!email || !pw) { err.textContent = 'Enter your email and password.'; return; }
      btn.disabled = true; btn.textContent = 'Checking…';
      try {
        const session = await auth.login(email, pw, $('#login-remember').checked);
        el.classList.add('out');
        setTimeout(() => { el.hidden = true; }, 350);
        pass.value = '';
        const w = waiting; waiting = null; if (w) w({ auth, session });
      } catch (er) {
        err.textContent = er.message;
        el.querySelector('.login-card').classList.remove('shake'); void el.offsetWidth; el.querySelector('.login-card').classList.add('shake');
        pass.select();
      } finally { btn.disabled = false; btn.textContent = 'Sign in'; }
    });
  }
  $('#login-email').focus();
  return new Promise((resolve) => { waiting = resolve; });
}

// Sign-in is off for now. The offline copy, PWA and Android app open
// directly. Turn it back on with localStorage 'humaid.mpd.auth.require' = '1'
// (or window.__MPD_LOGIN__ = true). Served by a bridge, the bridge decides:
// its config "auth": true asks for sign-in, "auth": false opens directly.
const OPEN = { name: 'Humaid Alaamri', email: '', role: 'admin', mode: 'open' };
async function loginRequired(auth) {
  if (auth.bridge) {
    try { const r = await fetch('api/health', { cache: 'no-store' }); return (await r.json()).auth !== false; }
    catch (e) { return true; }
  }
  let flag = null; try { flag = localStorage.getItem('humaid.mpd.auth.require'); } catch (e) { /* storage off */ }
  return window.__MPD_LOGIN__ === true || flag === '1';
}
export async function signIn() {
  const auth = new Auth();
  window.__auth = auth;
  const existing = auth.current();
  if (existing) return { auth, session: existing };
  if (window.__MPD_PRESET__) return { auth, session: { name: 'Operator', email: '', role: 'operator', mode: 'file' } };
  if (!(await loginRequired(auth))) return { auth, session: OPEN };
  return showLogin(auth);
}

// account button + modal
export function mountAccount(ui, auth, session0) {
  const btn = $('#btn-account');
  let session = session0, initials = '';
  const paint = () => {
    initials = (session.name || session.email || '?').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
    btn.querySelector('.av').textContent = initials;
    btn.title = `${session.name || ''} ${session.email || ''}`.trim();
  };
  paint();
  const signOut = () => {
    auth.logout();
    $('#m-account').hidden = true;
    const app = ui.app;
    if (app.mode === 'live') app.setMode('sim');
    app.running = false; ui.tickClock?.();
    showLogin(auth).then(({ session: s }) => {
      session = s; paint();
      app.session = s; app.hub.token = s.token || null;
      app.running = true; ui.tickClock?.();
      app.sim.log('info', `Signed in as ${s.email}.`);
    });
  };
  btn.addEventListener('click', () => {
    const b = $('#account-body');
    b.innerHTML = `<div class="acct"><div class="av big">${esc(initials)}</div><div><div class="acct-name">${esc(session.name || 'Operator')}</div><div class="muted">${esc(session.email || (session.mode === 'open' ? 'sign-in off' : 'operator file'))}</div><div class="chip">${esc(session.role)}</div></div></div>
      <p class="note">${session.mode === 'open' ? 'Sign-in is turned off for now: the system opens without a user name or password.' : session.mode === 'bridge' ? `Signed in through the bridge at ${esc(location.host)}. Live data and set points use this session.` : session.mode === 'file' ? 'Operator file: opens without sign-in.' : 'Signed in on this computer (offline copy).'}</p>`;
    if (session.mode !== 'file' && session.mode !== 'open') {
      const f = document.createElement('form');
      f.className = 'fields'; f.id = 'pw-form';
      f.innerHTML = '<label class="field"><span>Current password</span><input type="password" id="pw-old" autocomplete="current-password"></label><label class="field"><span>New password (10+ characters)</span><input type="password" id="pw-new" autocomplete="new-password"></label><label class="field"><span>Repeat new password</span><input type="password" id="pw-new2" autocomplete="new-password"></label>';
      b.appendChild(f);
      const r = ui.btns(b);
      ui.btn(r, 'Change password', async () => {
        const n = $('#pw-new').value;
        if (n !== $('#pw-new2').value) return ui.toast('The new passwords do not match.');
        try { await auth.changePassword($('#pw-old').value, n); ui.toast('Password changed.'); f.reset(); } catch (e) { ui.toast(e.message, 4500); }
      }, 'primary');
      ui.btn(r, 'Sign out', signOut, 'danger');
    }
    $('#m-account').hidden = false;
  });
}
