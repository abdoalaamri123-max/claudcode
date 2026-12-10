// HUMAID ALAAMRI MPD desktop app: starts the rig data bridge in-process and
// opens the HMI it serves. The bridge configuration lives in the user's
// application data folder (File > Edit bridge configuration).
import { app, BrowserWindow, Menu, shell, dialog } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { startBridge, verifyAudit } from './bridge/server.mjs';

let win, bridge;
const userCfg = () => path.join(app.getPath('userData'), 'bridge.config.json');
const resources = () => (app.isPackaged ? process.resourcesPath : path.resolve('.'));

function loadCfg() {
  const p = userCfg();
  if (!fs.existsSync(p)) fs.copyFileSync(path.join(resources(), 'bridge.config.default.json'), p);
  const cfg = JSON.parse(fs.readFileSync(p, 'utf8'));
  cfg.webRoot = path.join(resources(), 'web');
  cfg.baseDir = app.getPath('userData');
  return cfg;
}

async function start() {
  const cfg = loadCfg();
  try { bridge = await startBridge(cfg, { log: (...a) => console.log(...a) }); }
  catch (e) { cfg.port = 0; bridge = await startBridge(cfg, { log: (...a) => console.log(...a) }); }
  if (!win) {
    win = new BrowserWindow({ width: 1600, height: 1000, backgroundColor: '#0b131b', title: 'HUMAID ALAAMRI MPD', autoHideMenuBar: false,
      webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, webviewTag: false, spellcheck: false } });
    // links open in the system browser (https only); the window never leaves the app
    win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
    win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(`http://127.0.0.1:${bridge.port}/`) && !url.startsWith(`https://127.0.0.1:${bridge.port}/`)) e.preventDefault(); });
    win.webContents.session.setPermissionRequestHandler((wc, perm, cb) => cb(perm === 'clipboard-sanitized-write'));
  }
  win.loadURL(`http://127.0.0.1:${bridge.port}/`);
}

async function restartBridge() { if (bridge) await bridge.stop(); bridge = null; await start(); }

const menu = Menu.buildFromTemplate([
  { label: 'File', submenu: [
    { label: 'Edit bridge configuration…', click: () => shell.openPath(userCfg()) },
    { label: 'Restart bridge (apply configuration)', click: () => restartBridge().catch((e) => dialog.showErrorBox('Bridge', e.message)) },
    { label: 'Bridge status', click: () => dialog.showMessageBox({ title: 'Bridge', message: JSON.stringify(bridge?.health(), null, 2) }) },
    { label: 'Open data folder (audit log)', click: () => shell.openPath(app.getPath('userData')) },
    { label: 'Verify audit log', click: () => { const r = verifyAudit(bridge?.auditFile || path.join(app.getPath('userData'), 'setpoint_audit.log')); dialog.showMessageBox({ type: r.ok ? 'info' : 'error', title: 'Audit log', message: r.ok ? `Audit log intact: ${r.lines} entries, hash chain verified.` : `The audit log was changed at line ${r.badLine} (${r.reason}).` }); } },
    { type: 'separator' }, { role: 'quit' },
  ] },
  { label: 'View', submenu: [{ role: 'reload' }, { role: 'togglefullscreen' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }, { type: 'separator' }, { role: 'toggleDevTools' }] },
  { label: 'Help', submenu: [{ label: 'About', click: () => dialog.showMessageBox({ title: 'HUMAID ALAAMRI MPD', message: `HUMAID ALAAMRI MPD ${app.getVersion()}\nSimulator, live advisory HMI and rig data bridge.\nAdvisory tool: decisions stay with the MPD supervisor.` }) }] },
]);

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('web-contents-created', (e, wc) => wc.on('will-attach-webview', (ev) => ev.preventDefault()));
app.whenReady().then(() => { Menu.setApplicationMenu(menu); return start(); }).catch((e) => { dialog.showErrorBox('HUMAID MPD', e.stack || e.message); app.quit(); });
app.on('window-all-closed', async () => { if (bridge) await bridge.stop(); app.quit(); });
