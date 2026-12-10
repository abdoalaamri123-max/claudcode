// Builds the application:
//   dist/mpd_simulator.html   one self-contained offline file (open anywhere)
//   dist/index.html           same file (for simple hosting)
//   dist/web/                 installable web app (PWA): served by the bridge,
//                             the desktop app or GitHub Pages
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const res = await build({ entryPoints: ['src/js/main.js'], bundle: true, format: 'iife', minify: true, write: false, target: ['es2020'], legalComments: 'none' });
const js = res.outputFiles[0].text.split('</script').join('<\\/script');
const css = readFileSync('src/css/app.css', 'utf8');
const tpl = readFileSync('src/index.html', 'utf8');
const html = tpl.split('/*__CSS__*/').join(css).split('/*__JS__*/').join(js);
mkdirSync('dist/web', { recursive: true });
writeFileSync('dist/mpd_simulator.html', html);
writeFileSync('dist/index.html', html);

const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const head = `<link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="icon.svg"><meta name="theme-color" content="#0b131b">
<script>window.__MPD_BRIDGE__=location.port!=='';if('serviceWorker' in navigator&&/^https?:$/.test(location.protocol))addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));</script>`;
writeFileSync('dist/web/index.html', html.replace('<!--MPD_PRESET-->', head + '<!--MPD_PRESET-->'));
const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#22c3e6"/><stop offset="1" stop-color="#1677c9"/></linearGradient></defs><rect x="2" y="2" width="60" height="60" rx="12" fill="#0f1a24" stroke="url(#g)" stroke-width="2.5"/><path d="M32 9 L21 48 M32 9 L43 48 M24 37 L40 37 M26.5 28 L37.5 28 M29 19 L35 19 M24 37 L37.5 28 M26.5 28 L35 19 M40 37 L26.5 28 M37.5 28 L29 19" stroke="url(#g)" stroke-width="2.2" fill="none" stroke-linecap="round"/><rect x="15" y="48" width="34" height="5" rx="1.5" fill="url(#g)"/><path d="M32 53 L32 60" stroke="#22c3e6" stroke-width="2.4"/></svg>`;
writeFileSync('dist/web/icon.svg', icon);
writeFileSync('dist/web/manifest.webmanifest', JSON.stringify({ name: 'HUMAID ALAAMRI MPD', short_name: 'HUMAID MPD', description: 'MPD simulator, live advisory HMI and digital twin', start_url: './', display: 'standalone', background_color: '#0b131b', theme_color: '#0b131b', icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }] }, null, 1));
writeFileSync('dist/web/sw.js', `// offline cache for the HUMAID MPD web app
const C = 'humaid-mpd-${version}-${Date.now()}';
self.addEventListener('install', (e) => { e.waitUntil(caches.open(C).then((c) => c.addAll(['./', 'index.html', 'manifest.webmanifest', 'icon.svg'])).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== C).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/api/')) return;
  e.respondWith(fetch(e.request).then((r) => { const cp = r.clone(); caches.open(C).then((c) => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request)));
});
`);
console.log(`dist/mpd_simulator.html ${(html.length / 1024).toFixed(0)} KB · dist/web/ (PWA) · v${version}`);
