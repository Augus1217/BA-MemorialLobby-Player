// dsfx=1 靜態 quad capture：等 [dsfx] probe mounted 後拍
const { app, BrowserWindow } = require('electron');
const path = require('node:path'); const fs = require('node:fs'); const os = require('node:os');
const OUT = process.argv[2];
const FLAGS = process.env.FLAGS || '';
const URL = `http://127.0.0.1:5173/index.html?dsfx=1&autostart=0${FLAGS ? '&' + FLAGS : ''}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.setPath('userData', path.join(os.homedir(), '.cache/ba-probe', 'ud-dsfx-ab'));
app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 1600, height: 900, show: false, useContentSize: true,
    webPreferences: { offscreen: true, nodeIntegration: false, contextIsolation: true } });
  let mounted = false;
  w.webContents.on('console-message', (_e, _l, m) => { if (String(m).includes('dsfx]')) console.log('[page]', m); if (String(m).includes('probe mounted')) mounted = true; });
  await w.loadURL(URL);
  const t0 = Date.now();
  while (!mounted && Date.now() - t0 < 60000) await sleep(500);
  if (!mounted) { console.log('probe not mounted'); app.exit(3); return; }
  await sleep(3000);   // 讓幀動畫穩定 + 背景渲染就緒
  const img = await w.webContents.capturePage();
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, img.toPNG());
  console.log('saved', OUT);
  app.exit(0);
}).catch((e) => { console.error('FATAL', e); app.exit(1); });
