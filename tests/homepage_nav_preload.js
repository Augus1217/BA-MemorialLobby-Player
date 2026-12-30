// homepage_nav_probe 專用最小 preload：只宣告 Electron 身分（window.ba.__electron）。
// 探針自建 BrowserWindow、不載入 main.js，因此沒有 ipcMain handlers；與其暴露會 reject 的
// IPC 方法，不如只給旗標，讓 app.js 的 IS_ELECTRON=true（#btnWallpaper 依 IS_ELECTRON 顯示），
// ba-web.js 的網頁 shim 也不會啟動（WEB_MODE=false）。其餘 window.ba 呼叫在 app.js 皆為 optional。
const { contextBridge } = require('electron');
contextBridge.exposeInMainWorld('ba', { __electron: true });
