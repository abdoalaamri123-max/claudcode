// Sign-in.
//  - Served by the bridge (desktop app or http://host:port): the bridge checks
//    the password, issues a session token and refuses live data without it.
//  - Offline single file: the password is checked in the browser against a
//    PBKDF2-SHA256 hash. This locks the screen; it cannot protect a file that
//    someone already has, so rig data and set points go through the bridge.

const ITER = 210000;
const KEY = 'humaid.mpd.auth.';
export const DEFAULT_USERS = [
  { email: 'admin@humaid-mpd.local', name: 'Humaid Alaamri', role: 'admin', hash: 'pbkdf2$210000$lkD075XgVQ5UaHKrzhiJNw==$e4K3Xy/LMpzeoe/mN8guJ+H1TaxpOlF5z3/N9avOkR0=' },
];

const b64 = (u8) => btoa(String.fromCharCode(...u8));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function hashPassword(pw, salt = crypto.getRandomValues(new Uint8Array(16)), iter = ITER) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256);
  return `pbkdf2$${iter}$${b64(salt)}$${b64(new Uint8Array(bits))}`;
}
export async function verifyPassword(pw, stored) {
  const [k, it, s, hsh] = String(stored).split('$');
  if (k !== 'pbkdf2') return false;
  const got = (await hashPassword(pw, unb64(s), +it)).split('$')[3];
  let d = got.length ^ hsh.length; for (let i = 0; i < Math.min(got.length, hsh.length); i++) d |= got.charCodeAt(i) ^ hsh.charCodeAt(i);
  return d === 0;
}

const get = (st, k) => { try { return JSON.parse(st.getItem(KEY + k) || 'null'); } catch (e) { return null; } };
const put = (st, k, v) => { try { if (v === null) st.removeItem(KEY + k); else st.setItem(KEY + k, JSON.stringify(v)); } catch (e) { /* storage off */ } };

export class Auth {
  constructor() { this.bridge = !!window.__MPD_BRIDGE__; }
  users() { return get(localStorage, 'users') || DEFAULT_USERS; }
  current() {
    const s = get(sessionStorage, 'session') || get(localStorage, 'session');
    if (!s || !(s.exp > Date.now())) return null;
    if (this.bridge !== (s.mode === 'bridge')) return null;
    return s;
  }
  async login(email, pw, remember) {
    email = String(email).trim().toLowerCase();
    let s;
    if (this.bridge) {
      let r;
      try { r = await fetch('api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: pw }) }); }
      catch (e) { throw new Error('Cannot reach the bridge. Check that it is running.'); }
      const j = await r.json().catch(() => ({}));
      if (r.status === 429) throw new Error('Too many attempts. Wait a minute and try again.');
      if (!r.ok) throw new Error(j.error || 'Email or password is not correct.');
      s = { ...j.user, token: j.token, exp: j.exp, mode: 'bridge' };
    } else {
      const u = this.users().find((x) => x.email.toLowerCase() === email);
      const ok = u ? await verifyPassword(pw, u.hash) : (await hashPassword(pw), false);
      if (!ok) throw new Error('Email or password is not correct.');
      s = { email: u.email, name: u.name, role: u.role, exp: Date.now() + (remember ? 30 : 0.5) * 86400e3, mode: 'local' };
    }
    put(sessionStorage, 'session', s);
    put(localStorage, 'session', remember ? s : null);
    return s;
  }
  logout() {
    const s = this.current();
    if (s?.mode === 'bridge') fetch('api/logout', { method: 'POST', headers: { Authorization: 'Bearer ' + s.token } }).catch(() => {});
    put(sessionStorage, 'session', null); put(localStorage, 'session', null);
  }
  async changePassword(oldPw, newPw) {
    if (newPw.length < 10) throw new Error('Use at least 10 characters.');
    const s = this.current(); if (!s) throw new Error('Sign in first.');
    if (s.mode === 'bridge') {
      const r = await fetch('api/password', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + s.token }, body: JSON.stringify({ old: oldPw, password: newPw }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Password not changed.');
      return;
    }
    const users = structuredClone(this.users());
    const u = users.find((x) => x.email === s.email);
    if (!u || !(await verifyPassword(oldPw, u.hash))) throw new Error('Current password is not correct.');
    u.hash = await hashPassword(newPw);
    put(localStorage, 'users', users);
  }
}
