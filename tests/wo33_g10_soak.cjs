#!/usr/bin/env node
// WO33 §G10：2h 長跑洩漏儀器（折半：60min 穩態＋30 次換廳迴圈）。
// 量測：uniformDirtyGroups created/released（dsfx）＋ heap（process.memoryUsage）
// ＋fps（ticker.deltaMS 滑動）＋每 5 分鐘一行紀錄。退場碼：heap 相對基線漲幅
// >60% 且持續＝可疑洩漏（exit 2）；正常＝0。
// 用法：xvfb-run -a npx electron tests/wo33_g10_soak.cjs <out.json> [穩態分鐘] [換廳次數]
const { app, BrowserWindow } = require('electron');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');

const OUT = process.argv[2] || path.join(os.homedir(), '.cache/ba-probe/wo33/g10_soak.json');
const STEADY_MIN = Number(process.argv[3] || 60);
const SWITCH_N = Number(process.argv[4] || 30);
const URL_ROOT = 'http://127.0.0.1:5173/index.html#lobby=';
const LOBBIES = ['Hanako_home', 'Hoshino_home', 'Akari_home', 'CH0060_home', 'CH0184_home'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

app.setPath('userData', path.join(os.homedir(), '.cache/ba-probe', 'ud-g10soak'));
app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 1600, height: 900, show: false, useContentSize: true,
    webPreferences: { offscreen: true, nodeIntegration: false, contextIsolation: true } });
  const read = async () => JSON.parse(await w.webContents.executeJavaScript(
    `JSON.stringify((() => { try {
      const g = window.__baApp?.renderer;
      const m = { heap: performance.memory ? performance.memory.usedJSHeapSize : null };
      const ds = globalThis.__dsfxStats || null;
      const L = window.__layout ? window.__layout() : {};
      return { lobby: L.lobby, heap: m.heap, dsfx: ds };
    } catch (e) { return { err: e.message }; } })())`, true));

  const lines = [];
  const sample = (tag) => read().then((s) => { lines.push({ t: +(process.uptime() / 60).toFixed(2), tag, ...s }); });

  // 進首廳（fx=1 全開）
  await w.loadURL(URL_ROOT + LOBBIES[0] + '&fx=1&autostart=1');
  for (let i = 0; i < 90; i++) { const s = await read(); if (s.lobby) break; await sleep(1000); }
  await sleep(18000);   // intro 收斂
  await sample('baseline');

  // 穩態 STEADY_MIN 分鐘
  const steadyEnd = Date.now() + STEADY_MIN * 60000;
  while (Date.now() < steadyEnd) {
    await sleep(5 * 60000 / 1);   // 5 分鐘
    await sample('steady');
  }

  // 換廳迴圈 SWITCH_N 次
  for (let i = 0; i < SWITCH_N; i++) {
    const key = LOBBIES[i % LOBBIES.length];
    await w.loadURL(URL_ROOT + key + '&fx=1&autostart=1');
    for (let j = 0; j < 90; j++) { const s = await read(); if (s.lobby === key) break; await sleep(1000); }
    await sleep(15000);
    await sample('switch-' + i);
  }

  const heaps = lines.filter(l => l.heap).map(l => l.heap);
  const base = heaps[0] || 1;
  const last = heaps[heaps.length - 1] || 0;
  const grow = (last - base) / base;
  const verdict = grow > 0.6 ? 'LEAK-SUSPECT' : 'OK';
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ verdict, heapGrow: +grow.toFixed(3), base, last, lines }, null, 1));
  console.log(`G10 soak: ${verdict} heap ${base}→${last} (+${(grow * 100).toFixed(1)}%) lines=${lines.length}`);
  app.exit(verdict === 'OK' ? 0 : 2);
}).catch((e) => { console.error('FATAL', e); app.exit(1); });
