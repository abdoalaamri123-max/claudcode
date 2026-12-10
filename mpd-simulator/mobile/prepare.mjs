// Copies the built web app into www/ and the icon into assets/ for Capacitor.
import { cpSync, existsSync, mkdirSync, copyFileSync } from 'node:fs';
if (!existsSync('../dist/web/index.html')) { console.error('Build the web app first: (cd .. && npm run build)'); process.exit(1); }
cpSync('../dist/web', 'www', { recursive: true, force: true });
mkdirSync('assets', { recursive: true });
copyFileSync('../src/assets/icon-1024.png', 'assets/icon-only.png');
copyFileSync('../src/assets/icon-1024.png', 'assets/icon-foreground.png');
copyFileSync('../src/assets/icon-background.png', 'assets/icon-background.png');
copyFileSync('../src/assets/icon-1024.png', 'assets/splash.png');
copyFileSync('../src/assets/icon-1024.png', 'assets/splash-dark.png');
console.log('mobile web assets prepared');
