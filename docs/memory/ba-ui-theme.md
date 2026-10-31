---
name: ba-ui-theme
description: BA Player 的 UI 主題層（2026-10-30）——色票/形狀全部從遊戲 UI 貼圖量測（#3c4466 深藍、#088ce4 青、28° 斜切、圓角比 0.337），字體換成遊戲的 Malgun Gothic；UI prefab 的排版尺寸取不到（managed MonoBehaviour 無 typetree）
metadata:
  node_type: memory
  type: project
---

**狀態（2026-10-30）：App 的 UI（HUD／設定／匯出／側欄）已套上從遊戲貼圖量測的主題層**，
不是憑感覺配色。實作在 `index.html` 檔尾的「BA 官方 UI 主題層」區塊，出處文件
`docs/ui-theme.md`，機器可讀 token `docs/ui_theme_tokens.json`，重跑腳本
`scripts/extract_ui_theme.py`，目視探針 `tests/ui_theme_probe_main.py`（拍 5 張到 /tmp/bq）。

## 量測到的真值（來源＝`uis-00_images-*textures*.bundle`，JP 2025-07-02 烘焙）

| token | 值 | 出處／佔比 |
|---|---|---|
| 深藍 ink | `#3c4466` | `Popup_Image_Bg` 暗部內填 96.8% |
| 淺藍 surface | `#d0daf6` | `Popup_Image_Bg` 亮部外框 81.4% |
| 斜面主/次 | `#e4ecf8` / `#c4dcf4` | `Image_AngleBtn_Deco` 70.4% / 20.2% |
| 淡藍 | `#cedae4` | `Common_Bg_Texture_Type01` 30.7% |
| 白 | `#fcfcfc` | `Common_Gradient` 100% |
| 青強調 | `#088ce4`（亮階 `#a0d4f4`、深階 `#008ce0`） | `Common_plus_Selectable_Btn_stroke` 48.1% |
| 斜切 | **28°**（dx/dy −0.532/−0.565） | `Image_AngleBtn_Deco` 逐列邊界 |
| 圓角比 | **0.337**（首列內縮 30px / 高 89px） | `Img_Frame_Story` |

形狀語彙：圖示鈕＝圓角方板（半徑 0.337×邊長，不是圓形）、文字鈕/控制列＝平行四邊形
（左右各斜切 0.53×高度）、面板＝深藍＋淺藍細框＋左上青色頂條。

字體：`BA MalgunGothic`（遊戲 ja/kr/en 客戶端 `UseLocalizeFont` 的解析結果；
27,133 glyphs，繁中只缺「桌」→ 系統字補）。原本 body 是 `Segoe UI`＝Windows 系統字，已換掉。

## 取不到的部分（重要，別重試）

1. **UI prefab 的排版尺寸**：`ui-_mxload-prefabs` 裡的 Image/Text 是 managed MonoBehaviour，
   bundle 內沒有 typetree（643/643 `read_typetree()` 回空 dict）→ `RectTransform.sizeDelta`、
   `Text.fontSize`、padding 全部拿不到。**版面只能沿用 App 既有值。**
2. **9-slice border**：UI prefab bundle 內沒有 Sprite 物件（貼圖是外部 atlas），
   拿不到 `m_Border` → 沒做 border-image。
3. **遊戲 Option/設定畫面的 prefab**：`BA-Agent-Output/index/bundle_contents.json` 只涵蓋
   1,412 個 bundle 且不含 UI prefab，找不到可用的 Option 視窗。

要補這些需要：帶 typetree 的 UI bundle（PC/Steam 版資產）或使用者提供遊戲內設定畫面截圖
（截圖可量比例，但仍非資料真值）。

## 不要碰的

`#chatDialog`（從遊戲 NGUI balloon 1:1 重建，有自己的字體/縮放規則）、
`#whiteflash`／`#fade`／`body` 背景色（與亮度企劃的 `0x1f1825` 耦合，屬渲染校準）。

關聯：[[ba-memorial-lobby-brightness-quest]]、[[ba-fx-rebuild-ruling]]。

## v2（2026-10-31）：直接用遊戲貼圖當材質（v1 只換顏色，看起來還是網頁）

使用者回饋「還是不夠像」。v1 的問題：顏色對了，但形狀仍是 CSS 模擬的圓角深色卡片。

v2 做法：把遊戲自己的 UI 貼圖當材質，並把版面換成 BA 的選單語彙。
- 四張貼圖（全部出自 `uis-00_images-*-textures*.bundle`）：
  `Common_Bg_Texture_Type01`（三角紋底）、`Image_AngleBtn_Deco`（斜帶）、
  `Common_Gradient`（頂部打光）、`Img_Frame_Story`（圓角框）。
- 已放進 Assets repo 的 `manual/ui/`（copy_assets.py 併進 `assets/ui/` 隨 core 包出貨）。
- Player 端 `applyUiThemeTextures()` 用 `assetUrl()` 設 `--ba-tex-*`：
  **CSS 相對路徑在打包版（file://）會指到 app 目錄，但貼圖在 userData → 必須走 app://**。
- 版面：淺底＋三角紋＋左側青色豎條；主鈕青色漸層白字、次鈕白底鈷藍字；
  分段鈕與分頁改平行四邊形（28° 語彙）；側欄改淺色清單、選取列青色斜切。
- 面板內原本為深色主題寫死的淺色字（inline `color:#c6d2f5` 等與 `.spaceName` 類）
  全部改成深藍墨，對比 ≥ 7:1。

**UI 貼圖索引**：`~/.cache/ba-probe/ui_tex_index.json`（966 張，含所在 bundle）。
注意 `Popup_Image_Bg` 其實是**三角形裝飾**、`Common_plus_Selectable_Btn_stroke` 是 **「+」圖示**，
不是面板／按鈕底板——名字會騙人，用之前一定要先看圖。

限制不變：prefab 排版尺寸與 m_Border 取不到 → 間距仍是 App 既有值、沒有 9-slice。
