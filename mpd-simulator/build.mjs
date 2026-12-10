// Builds the application:
//   dist/mpd_simulator.html   one self-contained offline file (open anywhere)
//   dist/index.html           same file (for simple hosting)
//   dist/web/                 installable web app (PWA): served by the bridge,
//                             the desktop app or GitHub Pages
import { build } from 'esbuild';
import crypto from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';

const res = await build({ entryPoints: ['src/js/main.js'], bundle: true, format: 'iife', minify: true, write: false, target: ['es2020'], legalComments: 'none' });
const js = res.outputFiles[0].text.split('</script').join('<\\/script');
const css = readFileSync('src/css/app.css', 'utf8');
const tpl = readFileSync('src/index.html', 'utf8');
const logo = readFileSync('src/assets/logo.svg', 'utf8');
const withLogos = tpl.replace(/<!--LOGO:(\w+)-->/g, (_, id) => logo.split('__ID__').join(id));
// Update channel: the installed copies check this file and its version.json
// (served from the public repository branch) and update themselves.
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const channel = pkg.updateChannel || '';
const updater = readFileSync('src/js/updater.js', 'utf8').split('@@MPD_VERSION@@').join(pkg.version).split('@@MPD_CHANNEL@@').join(channel).split('@@MPD_KEY@@').join(pkg.updateKey || '');
const html = withLogos.split('/*__UPDATER__*/').join(updater).split('/*__CSS__*/').join(css).split('/*__JS__*/').join(js);
mkdirSync('dist/web', { recursive: true });
writeFileSync('dist/mpd_simulator.html', html);
writeFileSync('dist/index.html', html);

const version = pkg.version;
// Sign the update with the publisher's ECDSA P-256 key when it is available
// (MPD_SIGN_KEY = PEM text, or MPD_SIGN_KEY_FILE = path). The key never goes
// into the repository. Unsigned builds carry no "sig" and installed copies
// ignore them.
const keyPem = process.env.MPD_SIGN_KEY || (process.env.MPD_SIGN_KEY_FILE ? readFileSync(process.env.MPD_SIGN_KEY_FILE, 'utf8') : '');
const meta = { version, released: new Date().toISOString().slice(0, 10) };
if (keyPem) {
  const sig = crypto.sign('sha256', Buffer.from(html, 'utf8'), { key: keyPem, dsaEncoding: 'ieee-p1363' }).toString('base64');
  const pub = crypto.createPublicKey(keyPem).export({ type: 'spki', format: 'der' }).toString('base64');
  if (pub !== pkg.updateKey) { console.error('MPD_SIGN_KEY does not match updateKey in package.json'); process.exit(1); }
  meta.sig = sig;
}
writeFileSync('dist/version.json', JSON.stringify(meta) + '\n');
for (const f of ['icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png']) copyFileSync(`src/assets/${f}`, `dist/web/${f}`);
const head = `<link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="icon.svg"><link rel="apple-touch-icon" href="icon-180.png"><meta name="theme-color" content="#0b131b">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><meta name="apple-mobile-web-app-title" content="HUMAID MPD">
<script>window.__MPD_BRIDGE__=location.port!=='';if('serviceWorker' in navigator&&/^https?:$/.test(location.protocol))addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));</script>`;
writeFileSync('dist/web/index.html', html.replace('<!--MPD_PRESET-->', head + '<!--MPD_PRESET-->'));
const icon = logo.split('__ID__').join('i').replace(' class="mark"', '');
writeFileSync('dist/web/icon.svg', icon);
writeFileSync('dist/web/manifest.webmanifest', JSON.stringify({ name: 'HUMAID ALAAMRI MPD', short_name: 'HUMAID MPD', description: 'MPD simulator, live advisory HMI and digital twin', start_url: './', display: 'standalone', background_color: '#0b131b', theme_color: '#0b131b', orientation: 'any', icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }, { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' }, { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }] }, null, 1));
writeFileSync('dist/web/sw.js', `// offline cache for the HUMAID MPD web app
const C = 'humaid-mpd-${version}-${Date.now()}';
self.addEventListener('install', (e) => { e.waitUntil(caches.open(C).then((c) => c.addAll(['./', 'index.html', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png'])).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== C).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/api/')) return;
  e.respondWith(fetch(e.request).then((r) => { const cp = r.clone(); caches.open(C).then((c) => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request)));
});
`);
console.log(`dist/mpd_simulator.html ${(html.length / 1024).toFixed(0)} KB · dist/web/ (PWA) · v${version}`);
