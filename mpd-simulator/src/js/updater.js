// Live updates for the installed copies (Windows app, Android app, the
// offline HTML file, the PWA). Runs before the application, as a plain
// script, so it uses var and no modules.
//
// 1. On start: if a newer version was downloaded earlier and is stored in
//    this device's storage, that version is shown instead of the built-in
//    one (works offline).
// 2. In the background (on start and every 20 minutes): ask the update
//    channel for its version. If it is newer, download it, store it and show
//    a banner "Update now". The newer version is also used at the next start.
// 3. Safety: every downloaded version must carry an ECDSA P-256 signature
//    made with the publisher's private key (kept outside the repository);
//    it is checked when downloaded and again before each start. Unsigned or
//    altered code is refused, only newer versions are accepted (no
//    rollback), and a version that fails to start twice is dropped.
(function () {
  var BUILT = '@@MPD_VERSION@@';
  var CHANNEL = '@@MPD_CHANNEL@@';
  var KEY = '@@MPD_KEY@@';
  var K = 'humaid.mpd.update.';
  var ls; try { ls = window.localStorage; ls.getItem('x'); } catch (e) { ls = null; }
  function newer(a, b) {
    var x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
    for (var i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); }
    return false;
  }
  window.__MPD_VERSION__ = BUILT;
  window.__MPD_SWAP__ = false;
  if (!ls || !CHANNEL || /^@@/.test(CHANNEL) || !KEY || /^@@/.test(KEY)) return;
  var subtle = window.crypto && window.crypto.subtle;
  if (!subtle) return;
  function b64(s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  var keyP = null;
  function verify(bytes, sig) {
    keyP = keyP || subtle.importKey('spki', b64(KEY), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return keyP.then(function (k) { return subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, b64(sig), bytes); }).catch(function () { return false; });
  }
  function drop() { ['html', 'version', 'sig', 'tries'].forEach(function (k) { ls.removeItem(K + k); }); }
  var off = ls.getItem(K + 'off') === '1';
  var cv = ls.getItem(K + 'version'), html = null;
  var tries = +(ls.getItem(K + 'tries') || 0);
  if (!off && cv && newer(cv, BUILT) && ls.getItem(K + 'ok') !== cv && tries >= 2) { drop(); cv = null; }
  if (!off && cv && newer(cv, BUILT) && (html = ls.getItem(K + 'html'))) {
    if (ls.getItem(K + 'ok') !== cv) ls.setItem(K + 'tries', String(tries + 1));
    window.__MPD_SWAP__ = true;
    var sig = ls.getItem(K + 'sig') || '';
    var ready = new Promise(function (res) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', res); else res(); });
    Promise.all([verify(new TextEncoder().encode(html), sig), ready]).then(function (r) {
      window.__MPD_SWAP__ = false;
      if (r[0] && html.indexOf("'" + cv + "'") >= 0) { document.open(); document.write(html); document.close(); return; }
      drop(); // stored copy was altered: run the built-in version
      if (window.__MPD_BOOT__) window.__MPD_BOOT__();
    });
    return;
  }
  // this copy is running: report success and look for something newer
  window.__MPD_STARTED__ = function () {
    try { ls.setItem(K + 'ok', BUILT); ls.removeItem(K + 'tries'); } catch (e) { /* full */ }
    if (!off) { check(); setInterval(check, 20 * 60 * 1000); }
  };
  var busy = false;
  function check() {
    if (busy || !window.fetch) return; busy = true;
    var base = CHANNEL.replace(/[^/]*$/, '');
    fetch(base + 'version.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (v) {
      if (!v || !v.version || !newer(v.version, window.__MPD_VERSION__)) return null;
      if (ls.getItem(K + 'version') === v.version && ls.getItem(K + 'html')) return v;
      if (!v.sig) return null;
      return fetch(CHANNEL + '?v=' + encodeURIComponent(v.version), { cache: 'no-store' }).then(function (r) { return r.ok ? r.arrayBuffer() : null; }).then(function (buf) {
        if (!buf) return null;
        return verify(new Uint8Array(buf), v.sig).then(function (ok) {
          if (!ok) { console.warn('MPD update refused: signature does not match'); return null; }
          var t = new TextDecoder().decode(buf);
          if (t.indexOf("'" + v.version + "'") < 0) return null;
          try { ls.setItem(K + 'html', t); ls.setItem(K + 'sig', v.sig); ls.setItem(K + 'version', v.version); ls.removeItem(K + 'tries'); } catch (e) { drop(); return null; }
          return v;
        });
      });
    }).then(function (v) { if (v) banner(v); }).catch(function () { /* offline */ }).then(function () { busy = false; });
  }
  function banner(v) {
    if (document.getElementById('mpd-update')) return;
    var d = document.createElement('div');
    d.id = 'mpd-update';
    d.setAttribute('role', 'status');
    d.style.cssText = 'position:fixed;z-index:99999;left:50%;bottom:calc(18px + env(safe-area-inset-bottom));transform:translateX(-50%);display:flex;gap:12px;align-items:center;padding:10px 12px 10px 16px;border-radius:12px;background:#0f1c27;color:#e6eef5;border:1px solid #2b8ab0;box-shadow:0 10px 30px rgba(0,0,0,.45);font:14px/1.3 system-ui,sans-serif;max-width:calc(100vw - 24px)';
    d.innerHTML = '<span><b>New version ' + String(v.version).replace(/[^0-9.]/g, '') + '</b> is ready.</span>';
    var go = document.createElement('button');
    go.textContent = 'Update now';
    go.style.cssText = 'border:0;border-radius:8px;padding:8px 14px;background:#2fbf9b;color:#04121a;font-weight:700;cursor:pointer;font:inherit';
    go.onclick = function () { location.reload(); };
    var later = document.createElement('button');
    later.textContent = 'Later';
    later.style.cssText = 'border:1px solid #33495a;border-radius:8px;padding:8px 12px;background:transparent;color:#c9d6e0;cursor:pointer;font:inherit';
    later.onclick = function () { d.remove(); };
    d.appendChild(go); d.appendChild(later);
    document.body.appendChild(d);
  }
})();
