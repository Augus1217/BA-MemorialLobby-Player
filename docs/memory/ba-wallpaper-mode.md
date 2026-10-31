---
name: ba-wallpaper-mode
description: BA Memorial Lobby Player 桌布化——**v1 已完成（2026-10-26 回寫）**：Manager+Worker 雙視窗、tray、設定分頁、watchdog、koffi WorkerW(mac/X11/Linux 隱形任務列)、驗收腳本；架構裁定＝留 Electron 不換；Windows/實體 mac 尚待實機驗證
metadata:
  node_type: memory
  type: project
  originSessionId: sess_99539562-4ca5-4070-94db-6bb213c3808b
---

**狀態（2026-10-26）：v1 已完成並整合進 main 分支工作區**（`wallpaper.js` 34KB＋`wallpaper-win.js`／`wallpaper-x11.js`／`wallpaper-proxy-preload.js`＋`tray.js`＋設定「桌布」分頁＋`scripts/wallpaper_acceptance.sh`；使用者文件 `docs/wallpaper-mode.md`）。**先前版本（2026-10-06）為「計畫已核可未動工」——現已實作**；本檔回寫實作結果，計畫的架構裁定段落保留在文末（仍是有效決策依據）。

**動機**：桌面版只有導出影片新功能，一般用戶無下載動力；桌布＝常駐桌面的理由。同一 app 三種用法：播放器視窗＋桌布模式＋影片導出。

## 實作結果（v1）

- **Manager／Worker**：Manager＝主視窗＋tray＋設定分頁；Worker＝每螢幕一個 BrowserWindow（`wallpaper.js` 管理），URL `#wallpaper=1&autostart=1&lobby=<名>`，**renderer 回報 `stage=ready` 才 show**。`requestSingleInstanceLock`；第二實例帶 `--wallpaper` 會把 argv 轉交首實例。
- **狀態持久化** `userData/wallpaper.json`：`enabled`（packaged 啟動自動恢復；dev 需 `--wallpaper`）、`fps`（15/24/30/60，預設 30；電池再 −15、下限 10）、`lobby`（空＝跟隨播放器 `ba_lastLobby`）、`perScreen`（顯示器 index→lobby，多螢幕個別指定；v1 需手編）、`sound`（桌布 BGM，預設關）、`interact`（true＝可點擊互動；false＝滑鼠穿透）、`pauseFullscreen`、`pauseBattery`。
- **入口**：設定→「桌布」分頁（啟停/大廳/音樂/互動模式/影格率/全螢幕暫停/電池降幀/開機自啟）、tray 選單（顯示播放器/啟停桌布/互動模式/開機自啟/離開）、CLI `--wallpaper`。
- **互動與穿透**：預設 `setIgnoreMouseEvents(true)`。Win/mac 用 `forward:true`（原生游標事件）；**Linux 無 forward → main 端 80ms 輪詢 `screen.getCursorScreenPoint()` 下發游標**，眼球跟隨／相機照常運作（點擊類互動需開互動模式）。
- **開場跳過**：worker 在 `playStart()` 開頭分流——不播 Start_Idle／開場 timeline／白閃／特寫／額外骨架，直接進 Idle loop；BG 常駐動畫（水族館鯨魚等）照常。檢視器（manager）不受影響。
- **watchdog**：renderer 每 2s 心跳，20s 無心跳→reload（≤3 次）；boot 逾時 10 分鐘重試（首訪串流下載慢）、20 分鐘判死；`render-process-gone`→2s 後自癒；螢幕增減/解析度變更→重建 worker。
- **dev Vite 穩定性**：main 內建 `startViteWatchdog`（5s 輪詢）——vite 無預警退出自動重啟（60s 內限 5 次），vite stdout/stderr 以 `[vite]` 前綴轉發（原本被吞）；`vite.config.js` 排除 `assets/**`（6.6 萬檔）watch（assets 由 serve-assets-dir middleware 直讀），程式碼照常 HMR；worker 大廳載入失敗重試 4 次（5s 間隔）；`hideErr()` 每次載入開始清舊錯誤列。

## 平台矩陣（v1）與實測狀態

| 平台 | 掛載 | 全螢幕暫停 | 驗證狀態 |
|---|---|---|---|
| Windows | koffi FFI：`Progman→0x052C→WorkerW(sibling of SHELLDLL_DefView)→SetParent`；WS_CHILD＋實體像素 SetWindowPos；5s 健康巡檢（IsIconic 還原／父親失效重掛，涵蓋 explorer 重啟） | `SHQueryUserNotificationState` 2s 輪詢 | **未實機驗證**。Win11 24H2/26xxx WorkerW 結構變動→找不到 host 降級為全螢幕窗＋通知。`node_modules/koffi` 已 asarUnpack。koffi 3.x 方言（已在 Linux 以 libX11/libc 等價實證）：`func(name,ret,[args])`、callback 參數記 `'Proto*'`、`koffi.register(fn,koffi.pointer(proto))`、無 `'long32'`（用 `'int32'`）。驗證清單 8 項（掛 WorkerW 且在圖示下／多螢幕座標換算／DPI／Win+D 還原／explorer 重啟／全螢幕暫停／24H2 降級／登入自啟） |
| macOS | `type:'desktop'`（=kCGDesktopWindowLevel-1＋canJoinAllSpaces＋stationary），零 native code；運行中 `app.dock.hide()`（停止還原） | v1 無（需 Swift helper＝v2） | **🧪 Beta（黑蘋果 VM 實測，Sonoma 14/QEMU 軟體渲染 2fps）**：層級✓、Dock 隱形✓、解析度✓、穿透 forward✓；**互動模式需透明點擊代理**（desktop 層在 Finder 桌面之下，forward 只轉送移動→代理壓至 level −500 收事件再 `sendInputEvent` 注入；壓層修搶聚焦後未複測）；Space 跟隨未測；login item 不帶 args→checkbox 彈回已修（`config.launchAtLogin`＋`maybeLoginAutostart()`），真實登入啟動需打包版驗證；實體 mac 效能未測 |
| Linux (X11/XWayland) | `type:'desktop'`（`_NET_WM_WINDOW_TYPE_DESKTOP`）；**任務列隱形＝koffi 送 `_NET_WM_STATE` ClientMessage** | `xprop` 查 active window `_NET_WM_STATE_FULLSCREEN`（2s） | **開發機（KDE）已驗證**：桌布壓最底、面板/視窗在其上、任務列排除✓ |
| GNOME (XWayland) | 同 Linux；已補 `_NET_WM_STATE_STICKY`（GNOME 的 DESKTOP 視窗不自動跨 workspace；KDE 由 KWin 自動、STICKY 為 no-op） | ⚠️ 只涵蓋 XWayland 前景——原生 Wayland 全螢幕 app 偵測不到（Mutter 不轉播狀態） | **未實機驗證**（開發機＝KDE）。GNOME Wayland 原生不支援 layer-shell（計畫已標註）；KDE/wlroots 原生＝v2 |

**踩到並修掉的坑（重要，別重踏）**：
- **Chromium X11/ozone 對 `focusable:false` 一律建 override-redirect（OR）視窗**（與 `type:'desktop'` 無關）→ 繞過 KWin 管理（不進 `_NET_CLIENT_LIST`）、KWin 以 Unmanaged 層渲染＝**蓋過面板/圖示/所有視窗**（實測 KWin 6.6.6／Ubuntu 26.04 Wayland session）。診斷指紋：`xwininfo -id <win> | grep Override`＝yes ＋ `xprop -root _NET_CLIENT_LIST_STACKING` 找不到。**修法＝Linux worker 用 `focusable:true`＋`showInactive()`**（不搶焦點；`ignoreMouseEvents(true)` 下也收不到點擊）。
- **`skipTaskbar:true` 在 Linux X11 是 no-op**（`_NET_WM_STATE` 恆空）；`win.setSkipTaskbar()` 同樣無效；map 前用 xprop 預寫屬性會被 Chromium 在 map 時覆寫。正解＝mapped 後對 root 送 EWMH ClientMessage（wmctrl 同款），KWin 更新內部 skipTaskbar→TasksModel/dock 排除。
- macOS 停止桌布要 `app.dock.show()`；dev 下 macOS 顯示 Electron binary 名（無解）。

**除錯旋鈕**：`BA_WALLPAPER=1`（dev 等同 `--wallpaper`）、`BA_WALLPAPER_TYPE=normal`（以一般視窗代理桌布＝自動化測試用，不動真桌面）、`CAPTURE_WORKER=<png>`（worker ready 後截圖存檔並退出；`CAPTURE_DELAY` 毫秒預設 4000）、`ELECTRON_OZONE_PLATFORM_HINT`（已設則尊重）。日誌前綴 main `[wallpaper]`／`[wallpaper-win]`／`[tray]`；worker console 以 `[wallpaper]` 轉發（僅 dev）。

**驗收**：`bash scripts/wallpaper_acceptance.sh`（單實例紀律：起→ready→截圖→記憶體→清場驗證）。已知限制（v1）：多螢幕 per-screen lobby 需手編 `wallpaper.json`；mac 全螢幕暫停未做；互動模式下桌布會擋住該區桌面右鍵選單（穿透關閉的本質）；Linux 原生 Wayland（無 XWayland）不支援。

## 架構裁定（2026-10-06，用戶認可，仍有效）

**不換架構**（用戶問「值得為此換掉 Web 架構嗎」→裁定不值得）：①難點全在殼層不在 Web 層，Electron 殼最省工（Tauri 一樣要自己寫這些）；②像素級校準資產鎖死 Chromium 語義，Tauri＝三 webview 三倍校準維護＋WebKitGTK GPU 重災區，原生＝全重寫歸零＋web 版死亡；③業界標竿 Wallpaper Engine／Lively 本來就是 CEF/CefSharp 內嵌 Chromium；④記憶體唯一缺點（估 250–400MB/螢幕 vs 原生 100MB）可用 30fps cap＋暫停策略緩解。**重審觸發條件**：實測 >500MB/螢幕且被抱怨；Electron 殼兩條路同時失效；進軍低階裝置市場——屆時正解是增量替換（輕量原生根＋WebView2 載同一份 dist bundle，Lively 模式），非全換。

**階段**：①renderer wallpaper 模式＋單例＋tray ②WallpaperHost(mac/X11 Linux)＋多螢幕＋autostart＋watchdog ③Windows koffi WorkerW ④打包（koffi asarUnpack）＋驗收清單/docs ——**①–④ 均已有實作；剩餘缺口＝Windows／GNOME／實體 mac 的實機驗證**。

repo `/home/augus/BA-MemorialLobby-Player`（main.js、`renderer/app.js` ~12.1k 行、Electron 33/pixi 8.19、v0.5.0）。使用者文件＝`docs/wallpaper-mode.md`；Agent 入口＝repo `AGENTS.md`＋`docs/memory/`。關聯：[[ba-memorial-lobby-brightness-quest]]、[[pixel-perfect-render-debugging-method]]、[[lean-testing-16gib-machine]]（多 Electron 視窗測試注意 OOM）、[[ba-fx-rebuild-ruling]]。
