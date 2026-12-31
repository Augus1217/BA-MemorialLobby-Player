# 桌布模式（Wallpaper Mode）

跨平台互動桌布——同一個 app 的第三種用法（播放器／桌布／影片導出）。
計畫全文見 memory `ba-wallpaper-mode`；架構裁定＝留在 Electron 不換（CEF 模式同 Wallpaper Engine/Lively）。

## 使用方式

| 入口 | 操作 |
|---|---|
| 設定 →「桌布」分頁 | 啟停／桌布大廳／音樂／互動模式／影格率／全螢幕暫停／電池降幀／開機自啟 |
| 系統匣圖示 | 顯示播放器／啟停桌布／互動模式／開機自啟／離開 |
| CLI | `--wallpaper`（開機自啟用；第二實例帶此參數會轉交首實例） |

## 架構

- **Manager**：一般主視窗＋tray＋設定分頁。單例鎖（`requestSingleInstanceLock`），
  第二實例的 `--wallpaper` argv 轉交首實例。
- **Worker**：每螢幕一個 BrowserWindow（`wallpaper.js` 管理），URL 帶
  `#wallpaper=1&autostart=1&lobby=<名>`。資產就緒（renderer 回報 `stage=ready`）才 show。
- **狀態持久化**：`userData/wallpaper.json`：

```json
{
  "enabled": false,      // packaged 啟動時自動恢復；dev 需 --wallpaper
  "fps": 30,            // 可選 15/24/30/60（設定分頁；電池再 −15）
  "lobby": "",           // 空＝跟隨播放器上次選擇（localStorage ba_lastLobby）
  "perScreen": {},       // { "1": "Hanako_home" } 顯示器 index → lobby（多螢幕個別指定）
  "sound": false,        // 桌布 BGM（預設關）
  "interact": false,     // true＝桌布可點擊（摸頭/說話）；false＝滑鼠穿透
  "pauseFullscreen": true,
  "pauseBattery": true
}
```

- **watchdog**：renderer 每 2s 心跳；20s 無心跳 → reload（≤3 次）；boot 逾時 10 分鐘重試
  （首訪串流下載可能很慢）、20 分鐘判死；`render-process-gone` → 2s 後自癒；
  螢幕增減/解析度變更 → 重建 worker。
- **互動與穿透**：預設 `setIgnoreMouseEvents(true)`。Win/mac 開 `forward:true`（原生游標事件）；
  **Linux 無 forward → main 端 80ms 輪詢 `screen.getCursorScreenPoint()` 下發游標**，
  眼球跟隨/相機照常運作（點擊類互動需開互動模式）。
- **開機動畫**：桌布 worker **跳過開場演出**（`playStart()` 開頭分流）——不播 Start_Idle／開場
  timeline／白閃／特寫／額外骨架進場，直接進 Idle loop；BG 常駐動畫（水族館鯨魚等）照常。
  檢視器（manager）不受影響，仍播完整開場。
- **工作列隱形（無痕引擎）**：worker 建構子 `skipTaskbar: true` 在 **Linux X11 是 no-op**
  （`_NET_WM_STATE` 恆空 → 任務列/dock 照列 worker），`win.setSkipTaskbar()` 同樣無效；
  map 前用 xprop 預寫屬性也會被 Chromium 在 map 時覆寫。正解＝mapped 後由
  `wallpaper-x11.js`（koffi+Xlib）對 root 送 **`_NET_WM_STATE` ClientMessage**（wmctrl 同款、
  EWMH 規定），KWin 更新內部 skipTaskbar → TasksModel/dock 排除。macOS 運行中
  `app.dock.hide()`／停止時 `app.dock.show()`（真·隱形引擎，檢視器照常從系統列開啟）。
- **暫停策略**：全螢幕前景偵測（見平台矩陣）→ `ticker.stop()`＋BGM 暫停；
  電池供電 → fps −15（下限 10，`powerMonitor`）。

## 平台矩陣（v1）

| 平台 | 掛載 | 全螢幕暫停 | 備註 |
|---|---|---|---|
| Windows | koffi FFI：`Progman → 0x052C → WorkerW(sibling of SHELLDLL_DefView) → SetParent`；WS_CHILD＋實體像素 SetWindowPos；5s 健康巡檢（IsIconic 還原/父親失效重掛，涵蓋 explorer 重啟） | `SHQueryUserNotificationState` 2s 輪詢（QUNS 1/2/3/4/7） | Win11 24H2/26xxx WorkerW 結構變動 → 找不到 host 降級為全螢幕窗＋通知；`node_modules/koffi` 已 asarUnpack。**koffi 3.x 方言**（已在 Linux 以 libX11/libc 等價實證）：`func(name, ret, [args])`、callback 參數記 `'Proto*'`、`koffi.register(fn, koffi.pointer(proto))`、無 `'long32'`（用 `'int32'`）。**未實機驗證**。驗證清單：①掛 WorkerW 且在圖示之下 ②多螢幕各廳就位（單一 host WorkerW 座標換算是否涵蓋虛擬桌面全域——Lively 用多 WorkerW，是首要觀察點）③DPI 縮放（DIP→實體像素）④Win+D 顯示桌面後 5s 內還原 ⑤explorer 重啟重掛 ⑥全螢幕 app/鎖屏暫停 ⑦24H2 降級路徑＋通知 ⑧登入自啟 |
| macOS | `type:'desktop'`（= kCGDesktopWindowLevel-1＋canJoinAllSpaces＋stationary），零 native code；運行中 `app.dock.hide()`（真·隱形引擎，停止還原） | v1 無（需 Swift helper，v2） | **🧪 Beta（2026-10 黑蘋果 VM 實測，Sonoma 14/QEMU，軟體渲染 2fps）**。驗證結果：①層級（圖示下/視窗上）✓ ③Dock 無圖示＋正規選單 ✓（dev 顯示 Electron binary 名＝無解）⑤解析度渲染 ✓ ④互動：穿透模式 forward:true 游標轉送 ✓；**互動模式需點擊代理**——desktop 層視窗在 Finder 桌面之下，點擊被 Finder 攔走（forward 只轉送移動）→ 透明代理（正常層壓至 level −500：桌面之上/視窗之下）收事件 `sendInputEvent` 注入 worker（a85cbf0 代理、9be118d 壓層修搶聚焦——壓層後未複測）。②Space 跟隨 ✗ 未測。⑥登入自啟：macOS login item 存不了 args → checkbox 彈回已修（不帶 args＋意圖記 `config.launchAtLogin`，`maybeLoginAutostart()` 判定），**真實登入啟動需打包版驗證**。實體 mac 效能未測 |
| Linux (X11/XWayland) | `type:'desktop'`（`_NET_WM_WINDOW_TYPE_DESKTOP`）；工作列隱形＝koffi 送 `_NET_WM_STATE` ClientMessage（見上） | `xprop` 查 active window 的 `_NET_WM_STATE_FULLSCREEN`（2s 輪詢） | KDE/GNOME Wayland 走 XWayland（main 啟動時 pin `ozone-platform-hint=x11`；⚠️ Electron 45 實測已忽略此 hint、實際跑原生 Wayland，見下節「display-metrics-changed 空發」）；GNOME Wayland 原生不支援 layer-shell（計畫標註）；KDE/wlroots 原生支援＝v2 |
| GNOME (XWayland) | 同 Linux 路線；已補 `_NET_WM_STATE_STICKY`（GNOME 的 DESKTOP 視窗不會自動跨 workspace，KDE 是 KWin 自動、STICKY 為 no-op） | ⚠️ 同上，但**只涵蓋 XWayland 前景**——原生 Wayland 全螢幕 app 偵測不到（Mutter 不經 XWayland 轉播狀態） | **未實機驗證**（開發機＝KDE）。驗證清單：①桌布壓最底、面板/視窗在其上 ②切 workspace 桌布跟著（STICKY）③Overview/alt-tab 看不到 worker ④原生全螢幕不暫停＝已知限制 ⑤系統匣需 AppIndicator 擴充（GNOME 生態限制） |

## 除錯旋鈕

| 旋鈕 | 作用 |
|---|---|
| `BA_WALLPAPER_TYPE=normal` | 以一般視窗代理桌布（不動真桌面；自動化測試用） |
| `BA_WALLPAPER=1` | dev 下等同 `--wallpaper` |
| `CAPTURE_WORKER=<file>` | worker ready 後截圖存檔並退出（`CAPTURE_DELAY` 毫秒，預設 4000） |
| `ELECTRON_OZONE_PLATFORM_HINT` | 已設則尊重（main 不會 pin x11） |

日誌前綴：main `[wallpaper]`／`[wallpaper-win]`／`[tray]`；worker console 以 `[wallpaper]` 轉發（僅 dev）。

**dev Vite 穩定性**：main 內建 watchdog（`startViteWatchdog`，5s 輪詢）——dev server 無預警退出
自動重啟（60s 內限 5 次），vite stdout/stderr 以 `[vite]` 前綴轉發（崩潰原因可見，原本被吞）。
`vite.config.js` 排除 `assets/**`（6.6 萬檔）的 watch——assets 由 serve-assets-dir middleware
直讀、執行期 fetch、不需 HMR；程式碼照常熱更新。worker 端大廳載入失敗自動重試 4 次（5s 間隔，
以 `currentLobby===first` 判成敗），vite 恢復後自癒；`hideErr()` 於每次載入開始清舊錯誤列。

## 已知陷阱：Linux `focusable:false` → override-redirect

**Chromium 的 X11/ozone backend 對 `focusable:false` 的視窗一律建 override-redirect（OR）**，
與 `type:'desktop'` 無關。OR 視窗繞過 KWin 管理（不進 `_NET_CLIENT_LIST`），KWin 以
Unmanaged 層渲染 → **蓋過面板、圖示與所有視窗**（實測 KWin 6.6.6 / Ubuntu 26.04 Wayland session）。

診斷指紋：`xwininfo -id <win> | grep Override` = yes；`xprop -root _NET_CLIENT_LIST_STACKING` 找不到該視窗。

修法＝Linux worker 用 `focusable: true`＋`showInactive()`（不搶焦點；`ignoreMouseEvents(true)`
下也不會收到點擊）。修正後：OR=no、進 stacking list 且在最底層、面板/圖示/視窗全部在其上。

## 已知陷阱：Electron 45 `display-metrics-changed` 空發 → 桌布無限重啟（2026-12-23 修）

症狀：`./node_modules/.bin/electron . --wallpaper` 的 main console 每 1.5s 重印一次
`[wallpaper] worker hash: …`（`createWorker` 被反覆呼叫），worker 永遠到不了 ready，桌面起不來。

量測（Electron 45.0.0 / KDE Wayland / KWin）：
- `ozone-platform-hint=x11` 已不生效：即使 main.js `appendSwitch` 了，Chromium 仍以
  `--ozone-platform=wayland` 跑（log 出現 `wayland_wp_color_manager` 錯誤）。
- Wayland：每次 `new BrowserWindow(...).loadURL(...)` 後 ~1–5ms 就發一次
  `display-metrics-changed`，`changedMetrics=[]`、display 幾何完全相同，只有 `colorSpace`
  在 `{transfer:SRGB}` ↔ `{transfer:GAMMA22}` 間跳。
- XWayland（`--ozone-platform=x11`）：空發更密，每 ~0.6s 一次同值事件。
- 若把 pin 改成 `ozone-platform=x11`：Electron 45 的 GPU process 立即 segfault
  （`exit_code=139`）→ `ContextResult::kTransientFailure` → renderer 判「需要 WebGL2」→ 不可用。
  **不要這樣改**（已實測撤回）。

修法（`wallpaper.js`）：`displaySignature(displays)`＝只取 `id／bounds／workArea／scaleFactor／
rotation`（刻意不含 colorSpace／label／displayFrequency），排序後比對。`onDisplayChanged()`
指紋沒變直接 return（不排 timer、也不清掉待重建 timer）；真有變化才在 1.5s debounce 後
`restartWorkers()`。`start()` 在 `createWorkers()` 前先種指紋、`stop()` 清掉。
迴歸探針：`node tests/wallpaper_display_change_test.mjs`（抽出原文在 Node 內跑假 screen／timer，
含突變：拿掉守衛、把 colorSpace 算進指紋）。

## 已知噪音（Wayland 原生）

- `--ozone-platform=wayland` 與 Vulkan 不相容的 Chromium 警告（stderr，功能不受影響）。
- renderer 的 Pixi `checkImageBitmap` worker 會 `fetch()` 一張 `data:image/png` 1×1 探測圖，
  被 CSP `connect-src`（不含 `data:`）擋下 → 兩行 console error，屬基底已知噪音
  （見 `tests/particles_probe_main.js` 註解），不影響桌布啟動。

## 驗收

```bash
bash scripts/wallpaper_acceptance.sh   # 單實例紀律：起→ready→截圖→記憶體→清場驗證
node tests/wallpaper_display_change_test.mjs   # 顯示器事件去重迴歸探針
```

已知限制（v1）：多螢幕 per-screen lobby 需手編 `wallpaper.json`；mac 全螢幕暫停未做；
互動模式（可點擊）下桌布會擋住該區域的桌面右鍵選單（這是穿透關閉的本質）；
Linux Wayland：KDE/KWin 可用（keepBelow，見下）；GNOME Wayland 不支援。

## 2026-12-25 Wayland（KDE/KWin）桌布壓到最底層（使用者回報「沒有墊在最下層」）

- 實況（KDE Plasma 6 Wayland + Electron 45）：`main.js` 的 `ozone-platform-hint=x11` 在 Electron 45 已無效
  （子進程仍是 `--ozone-platform=wayland`；強制 `--ozone-platform=x11` 會讓 GPU process segfault exit 139）
  → `type:'desktop'` 在 Wayland 被忽略，worker 只是普通 Normal 視窗（KWin `queryWindowInfo` 實測 `layer=2`、
  `skipTaskbar=false`）→ 會蓋住桌面圖示、出現在任務列/切換器。
- 修（`wallpaper.js`）：worker 視窗標題固定為 `BA Memorial Lobby Wallpaper`（`win.setTitle`＋
  `page-title-updated` preventDefault）；worker ready 時寫 KWin script（`userData/wallpaper-kwin-layer.js`）並用
  `qdbus6 org.kde.KWin /Scripting org.kde.kwin.Scripting.{unloadScript,loadScript,start}` 載入（plugin 名
  `ba-wallpaper-layer`）；script 對 caption 含 `BA Memorial Lobby Wallpaper` 的視窗設 `keepBelow=true`
  （layer 2→1 Below）＋`skipTaskbar/skipSwitcher/skipPager/onAllDesktops/noBorder`，並接
  `windowAdded`/`captionChanged` 自動套用新 worker；`destroyWorkers()` 時 `unloadScript`。非 Wayland KDE／
  無 qdbus 時靜默略過。
- 限制：KWin scripting 的 `layer` 唯讀（實測 `TypeError: Cannot assign to read-only property "layer"`）→
  Wayland 下能到的最底是 Below layer（1）；Desktop layer（0，plasmashell 桌面視窗/桌面圖示）只能靠 X11 的
  `type:'desktop'`（此環境 X11 ozone GPU crash 不可行）。效果＝在所有一般視窗之下、不進任務列/切換器/
  所有桌面；KDE 桌面圖示與桌布圖會被 BA 桌布蓋住（層級在桌面視窗之上）。
- 探針：`tests/wallpaper_layer_probe_main.js`（真 main.js＋`BA_WALLPAPER=1`，獨立 userData）**7/7 PASS**——
  worker caption 正確、KWin dump 顯示 worker `layer=1/kb=true/st=true/ss=true/sp=true/ad=true`、同進程
  app 主視窗維持 `layer=2/kb=false/st=false`、KWin script 載入/stop 後卸載。突變：跳過
  `waylandKwinEnsureLayer()` → worker 回到 `layer=2/kb=false/st=false`，2 項 FAIL。
- **2026-12-25 追加（使用者要求「讓他以全螢幕模式啟動」＋「其他平台也要」）**：worker 建構子
  `fullscreen: wantFull`＋`fullscreenable: wantFull`，`wantFull = process.platform !== 'darwin' && !TYPE_OVERRIDE`
  （Windows／Linux X11／Linux Wayland 都全螢幕；macOS 除外——type:'desktop' 已是 display.bounds 全螢幕桌面層，
  native fullscreen 會開新 Space 蓋選單列）＋ ready 時 `setFullScreen(true)`（冪等）。原本 `fullscreenable:false`
  會讓 `setFullScreen(true)` 無效（第一次測踩到）。Wayland KDE 實測：KWin `fullScreen=true`、覆蓋整個螢幕含
  panel（原本普通視窗被 panel strut 放 y=40、底部裁 40px）；fullscreen 與 keepBelow 相容（layer=1 Below、geom 0,0；
  KWin scripting frameGeometry 回 0,0,1984,1164＝client 1920×1080＋invisible border 32/42）。
- **2026-12-25 追加（「啟動時會先出現在畫面上，才跑到底下」）**：Wayland KDE 的 ready handler 改成
  **先 `waylandKwinEnsureLayer()`（qdbus 卸載→載入→start；KWin windowList 已含未顯示視窗，scan() 先套
  keepBelow/skipTaskbar）→ 再 showInactive + setFullScreen → retireFor 拆舊 worker**；實測 show 前套 keepBelow
  後 show 仍在 layer 1，不會閃現。其他平台視窗建立時已在桌面層／WorkerW（WorkerW 在 ready-to-show、show 前
  attach），直接 show。
- 探針：`tests/wallpaper_layer_probe_main.js` **9/9**（新增「worker 以全螢幕啟動」與兩條靜態守衛：
  wantFull 全平台（除 mac）、waylandKwinEnsureLayer().then(() => doShow())）。
- 已知噪音：Wayland 下 KWin 依 panel strut 把普通視窗放在 y=40、高度仍 1080 → 底部 40px 超出螢幕（未處理）。
