// Copies the built web app and the bridge into the desktop package.
import { cpSync, rmSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
if (!existsSync('../dist/web/index.html')) { console.error('Build the web app first: (cd .. && npm run build)'); process.exit(1); }
rmSync('web', { recursive: true, force: true }); rmSync('bridge', { recursive: true, force: true });
cpSync('../dist/web', 'web', { recursive: true });
cpSync('../bridge/server.mjs', 'bridge/server.mjs');
const cfg = JSON.parse(readFileSync('../bridge/bridge.config.example.json', 'utf8'));
cfg.webRoot = '__WEB__';
cfg.host = '127.0.0.1';
writeFileSync('bridge.config.default.json', JSON.stringify(cfg, null, 2));
console.log('desktop app prepared');
