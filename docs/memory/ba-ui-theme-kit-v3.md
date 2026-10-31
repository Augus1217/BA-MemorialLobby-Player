---
name: ba-ui-theme-kit-v3
description: UI Kit v3（2026-11-01）——v2 被「還是不像」打回後，直接解析遊戲 NGUI Common atlas （488
  sprite 含 9-slice mBorder）＋遊戲自己的設定視窗 prefab（MemoryLobbyAni，908 widget
  可讀），面板/按鈕/分頁/勾選全換真 sprite 與真數值；兩個關鍵坑：prolog atlas 的 Common_Btn_BG 被相鄰 sprite
  污染、border-image 無法上色要預乘 tint
metadata:
  node_type: memory
  type: project
  originSessionId: sess_e85e5c0f-5d9d-4b06-a6b1-113677a61869
---

使用者對 v2 的裁決：「我還是覺得不像，再修」。v2 只用了 4 張雜項貼圖＋CSS 猜形狀；
v3 的差別是**全部換成遊戲在用的 sprite 與遊戲自己的數值**。

## 真值來源（都可重挖）

1. **NGUI Common atlas**：`prologdepengroup-assets-_mx-uis-atlas-_mxprolog-2025-07-02`
   bundle 內有 4 個 UIAtlas MonoBehaviour（Common 488 sprite／Combat 399／Emoji／Floater）
   ＋4 張 Texture2D（Common 4096×2048）。每個 sprite 帶 NGUI 9-slice
   `borderLeft/Right/Top/Bottom` 與 `x/y/width/height`（**top-origin**，PIL 直接 crop 即可）。
   atlas MB 的欄位名是 `material`（不是 mMaterial），material 的 `_MainTex` 在
   `m_SavedProperties.m_TexEnvs`（**list of [key,val]，不是 dict**）。
2. **遊戲自己的設定視窗**：`ui-_mxload-prefabs-2025-07-02_assets_all_656964573.bundle`
   （MemoryLobbyAni）——908/908 MonoBehaviour typetree **可讀**（v2 時代說 ui-_mxload-prefabs
   643/643 不可讀是「別的 bundle」；同一家族不同檔案差很多）。
   遊戲選項窗＝`Common_Popup_Bg` 2098×1110 tint #F8F8F8；區段卡＝`Common_Bg_Raius5px`
   1552×240…；選取列＝`Common_Bg_Raius10px` tint(209,237,255)；accent 豎條＝
   `Common_Square_Bg` 6×45 tint(92,211,255)；字色 #2C4663 主／α.70 次／#506E8E 三級／
   #005E87 藍；字級 48/50/56/36/42（NGUI 單位）。
   NGUI UISprite `mType`：0=Simple、1=Sliced、2=Tiled（Dotline 是 tiled）。

## v3 的落地（Player fc8ca1a / Assets 23930f2）

- 面板/對話框＝`Common_Popup_Bg` border-image（slice 48/48/145/34——原 65 的底部是
  **烘焙陰影**，會被 border-image 畫進面板內部，裁到 y=184 改 CSS shadow；
  上緣 145 是彈窗標題帶分隔線，×0.5 後分隔線落在 72px 正好在 tab 列下方）
- 主按鈕＝`Common_Btn_Normal_B_S_Pt`（光澤＋ baked 斜角本尊）；分頁＝`Common_Tab_Normal_Btn`
- 勾選＝`Common_Btn_Radio_BG/_On`；進度條＝`Common_Sound_SlideBg` 9-slice
- HUD 圖示鈕＝白圓＋深藍墨圖示（`Common_Icon_Close` 的遊戲 tint 就是 (15,33,64)）
- **尺度 CSS=NGUI×0.5**：遊戲選項窗一列 240 單位、我們的設定頁內容密度高得多，
  0.5 讓字級（48→24px）/控制項貼近遊戲觀感且放得下——權衡寫在 CSS 註解。

## 兩個關鍵坑

1. **prolog atlas 的 `Common_Btn_BG` 被污染**：它在 Combat 頁的 rect 裁出來是
   「白圓＋周圍暗色」（相鄰 sprite 壓在同一區）。但遊戲選項窗明明把它 sliced 到
   402×136 當按鈕——所以**新版 atlas（`_mxdependency-textures-2026-07-01`）裡它是好的**，
   prolog 這份是舊版。替代：用同頁乾淨的 `Common_Bg_Raius10px` × 同一遊戲 tint
   (141,228,255)（tint 值仍是選項窗 mColor 直出）。
2. **border-image 無法上色**：NGUI 的繪製是 sprite×color；CSS border-image 吃不到
   background-color。解法＝**資產端預乘 tint**（`btn_white_tint`/`raius10_sel`/
   `raius10_btn` 三張變體，都是遊戲自己的 mColor 值）。

## 其他教訓

- 基礎層（v1 深色主題）的 `.sbtn` 有 `clip-path` 平行四邊形＋padding——上層換貼圖後
  它還在切，造成「光澤貼圖被裁成斜角」的靈異現象。**換皮時要 reset clip-path**。
- `#exportPanel` 的 checkbox 不在 `#settingsPanel` 選擇器涵蓋內——樣式選擇器要跨面板寫全。
- 側欄白卡列要配 `box-shadow 0 1px 3px rgba(50,70,110,.14)`＋灰藍底 #e9eef5，
  不然白上白（v3 第一版就犯了）。
- 26 個 sprite 在 `Assets repo manual/ui/`（隨 core 包出貨）＋Player `assets/ui/`
  （gitignored）；`ui_sprites_meta.json` 記錄來源 sprite 名/尺寸/border。
- `applyUiThemeTextures()` 的 map 要跟 :root 的 `--ba-tex-*` 同步加（打包版靠它指到 app://）。

## 相關

[[ba-ui-theme-kit-v2]]（v1→v2 的診斷與四張舊貼圖）、[[ba-dug-not-guessed]]、
[[ba-verify-output-not-state]]（probe 6 張截圖＋console 0 錯才叫完成）
