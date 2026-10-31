---
name: ba-ui-theme-kit-v2
description: UI Kit v2（2026-10-31）——使用者說「還是覺得不夠像、不要因為 UI 醜被扣分」，所以把
  **遊戲自己的四張 UI 貼圖**當材質（三角紋底／斜帶／漸層／圓角框）＋BA 選單版面語彙；
  **UI 貼圖索引 966 張**；貼圖經 Assets `manual/ui/` 隨 core 包出貨；
  **CSS 相對路徑在打包版會指錯 → 必須用 assetUrl() 設變數**
metadata:
  node_type: memory
  type: project
  originSessionId: sess_06df2086-6ace-4efd-8be0-489266a598c6
---

使用者原話：「我希望不要因為 UI 醜而被使用者扣分」「請像在開發播放器一樣，力求完美」。

## 為什麼 v1 不夠（關鍵診斷）

v1（Qoder 的 WIP，我審查後採用）只換了**顏色／字體／斜角**，形狀仍是 CSS 模擬的
圓角深色卡片 → **看起來還是網頁**。使用者憑直覺就說「還是不夠像」，而我檢查後確認他是對的。
（v1 的 token 表與量測方法在 `default-ecb2…/ba-ui-theme.md`。）

## v2 做法：用遊戲貼圖當材質，不是用 CSS 猜形狀

| CSS 變數 | 檔案 | 遊戲資產 | 用途 |
|---|---|---|---|
| `--ba-tex-dots` | `assets/ui/tex_dots.png` | `Common_Bg_Texture_Type01` | 三角形底紋（BA 選單招牌） |
| `--ba-tex-angle` | `assets/ui/angle_deco.png` | `Image_AngleBtn_Deco` | 右上斜帶裝飾 |
| `--ba-tex-grad` | `assets/ui/grad.png` | `Common_Gradient` | 頂部打光 |
| `--ba-tex-frame` | `assets/ui/frame_story.png` | `Img_Frame_Story` | 圓角框 |

版面語彙：淺底＋三角紋＋**左側青色豎條**；主鈕青色漸層白字、次鈕白底鈷藍字；
分段鈕與分頁改**平行四邊形**（28° 語彙）；側欄改淺色清單、選取列青色斜切＋斜切右緣；
面板右上角切大圓角（`border-radius: 10px 22px 10px 10px`）。

## 三個容易踩的坑

1. **貼圖名字會騙人**：`Popup_Image_Bg` 其實是**三角形裝飾**、
   `Common_plus_Selectable_Btn_stroke` 是 **「+」圖示**——都不是面板／按鈕底板。
   用之前一定要先把 Texture2D 轉 PNG 看一眼。
   （所以也要**修正 v1 的取色結論**：那兩個「深藍板／青強調」其實取樣自三角形與加號。）
2. **CSS 相對路徑在打包版會指錯**：貼圖是執行期從 core 包下載到 `userData/assets/`，
   file:// 的相對路徑會指到 app 目錄。→ `renderer/app.js` 的 `applyUiThemeTextures()`
   用 `assetUrl()` 產生 URL 再設 `--ba-tex-*`（dev 相對、打包 `app://assets/ui/…`）。
3. **淺底會讓舊的淺色字變白底白字**：面板內為深色主題寫死的字（inline `color:#c6d2f5`
   共 8 處、`.spaceName`／`.spaceMeta`／`.spaceGroupHead`、資源狀態 `.ok`/`.warn`）
   全部要改成深藍墨，對比 ≥ 7:1。

## 出貨路徑

UI 貼圖是遊戲素材，public repo 已 gitignore `assets/ui/*.png` →
放 **Assets repo 的 `manual/ui/`**（`copy_assets.py` 併進 `assets/ui/`）→ 隨 **core 包**出貨。

## 工具與驗證

- **UI 貼圖索引**：`~/.cache/ba-probe/ui_tex_index.json`（966 張，75 個
  `uis-00_images-*textures*.bundle`，含所在 bundle 與尺寸）。UnityPy 要在**系統 python3**
  跑（`python3 -I` 會失去 site-packages → `ModuleNotFoundError`）。
- `tests/ui_theme_probe_main.js`：6 張截圖（HUD／設定／兩個分頁／匯出／側欄），console 0 錯；
  `app_boot_probe` PASS、`test:unit` 14 份綠。截圖在 `~/.cache/ba-probe/ui_theme/`。

## 仍然做不到（限制不變）

UI prefab 的**排版尺寸與 9-slice `m_Border` 取不到**（`ui-_mxload-prefabs` 的 Image/Text 是
managed MonoBehaviour，643/643 `read_typetree()` 回空；`ui-_mxload-assets` 只有 1 個
AssetBundle＋1 個 MonoBehaviour、0 個 Sprite）→ 間距／字級／內距仍是 App 既有值，
貼圖是背景材質不是真 9-slice。要跨過需要**帶 typetree 的 UI bundle（PC/Steam 版資產）**。

## 相關

[[ba-ground-truth-first-clip]]、[[ba-dug-not-guessed]]、[[ba-user-lobbies-scope]]
