# UI 主題層：貼近蔚藍檔案的官方 UI（2026-10-30）

規則：**畫面上每個顏色與形狀都要能追到遊戲 bundle 裡的一張貼圖**。
沒有出處的一律不用；取不到的就明說取不到（見 §6）。

## 1. 資料來源

| 項目 | 值 |
|---|---|
| bundle 家族 | `uis-00_images-*textures*.bundle`（JP 客戶端烘焙） |
| 取用貼圖 | `Popup_Image_Bg`、`Image_AngleBtn_Deco`、`Common_plus_Selectable_Btn_stroke`、`Common_Bg_Texture_Type01`、`Common_Gradient`、`Img_Frame_Story` |
| 量測腳本 | `scripts/extract_ui_theme.py`（可重跑，輸出 `docs/ui_theme_tokens.json`） |
| 量測方法 | 取色＝alpha>200 像素 4-bit 量化取眾數；斜角＝逐列量 alpha 邊界取 dx/dy；圓角＝首列不透明像素內縮量 / 高度 |
| 套用位置 | `index.html` 的「BA 官方 UI 主題層」註解區塊（檔案末尾 `<style>` 內） |

## 2. 色票（`docs/ui_theme_tokens.json` 為機器可讀版）

| token | 值 | 佔比 | 出處 |
|---|---|---|---|
| `--ba-ink` | `#3c4466` | 96.8% | `Popup_Image_Bg` 的暗部內填 |
| `--ba-surface` | `#d0daf6` | 81.4% | `Popup_Image_Bg` 的亮部外框 |
| `--ba-surface-2` | `#e4ecf8` | 70.4% | `Image_AngleBtn_Deco` 主色 |
| `--ba-surface-3` | `#c4dcf4` | 20.2% | `Image_AngleBtn_Deco` 次色 |
| `--ba-pale` | `#cedae4` | 30.7% | `Common_Bg_Texture_Type01` |
| `--ba-white` | `#fcfcfc` | 100% / 97.1% | `Common_Gradient` / `Img_Frame_Story` |
| `--ba-accent` | `#088ce4` | 48.1% | `Common_plus_Selectable_Btn_stroke` 的飽和藍 |
| `--ba-accent-2` | `#a0d4f4` | 6.3% | 同上，亮階 |
| `--ba-ink-2` | `color-mix(ink 86%, #000)` | — | **衍生值**（非量測）：面板單向漸層的終點 |

## 3. 形狀

| token | 值 | 量測 |
|---|---|---|
| `--ba-slant` | 28° | `Image_AngleBtn_Deco` 左右邊界 dx/dy = −0.532 / −0.565 → 28.0° / 29.4° |
| `--ba-cut` | 18px | 0.53 × 34px（文字鈕高度）＝斜切在水平方向的投影量 |
| `--ba-radius` | 13px | `Img_Frame_Story` 圓角比 0.337 × 40px（圖示鈕邊長） |

套用規則：
- **圖示鈕**（`ⓘ ▶ ☰ ×`）＝圓角方板（半徑 13px），不用圓形——依據 `Common_plus_Selectable_Btn_stroke` 本身是圓角方板。
- **文字鈕／控制列**＝平行四邊形，`clip-path` 左右各斜切 `--ba-cut`——依據 `Image_AngleBtn_Deco` 的平行四邊形。
- **面板**＝深藍 + 淺藍細框 + 左上青色頂條（`Common_plus_Selectable_Btn_stroke` 的顏色）。

## 4. 字體

`--uiFont: 'BA MalgunGothic', 'Malgun Gothic', 'Noto Sans TC', 'Microsoft JhengHei', 'PingFang TC', sans-serif`

- 依據：遊戲 ja/kr/en 客戶端的 UI 字體是 Malgun Gothic（il2cpp `UseLocalizeFont` 的解析結果；
  `assets/fonts/BA-MalgunGothic.ttf` 直接從遊戲 fonts bundle 抽出）。
- 覆蓋率：27,133 glyphs；本 App 的 UI 字串只缺「桌」一字 → 由系統字（Noto Sans TC / 微軟正黑）補。
- 原本 `body` 用 `Segoe UI`（Windows 系統字，與遊戲無關）——本輪換掉。

## 5. 套用範圍

`html, body` 字體、`.btn`、`.ctl-btn`、`.sbtn`、`.btnTxt`、`.segs button`、`.set-tabs button`、
`#exportPanel`、`#settingsPanel`、`.panel-title`、`#sidePanel`、`#infoPanel`、`#loading`、
`.sb-*` 的次要文字色、`.ck input` 的 accent-color。

**沒動**：`#chatDialog`（對話框是從遊戲 NGUI balloon 1:1 重建的，已有自己的字體規則與
`--bs` 縮放，不要用主題層蓋掉）、`#whiteflash`／`#fade`／`body` 背景色（屬渲染校準，
與亮度企劃的 `0x1f1825` 有耦合）。

## 6. 取不到的部分（誠實清單）

1. **UI 的實際排版尺寸**：遊戲的 UI prefab（`ui-_mxload-prefabs`）裡，Image/Text 這些
   uGUI 元件是 managed MonoBehaviour，bundle 內**沒有可讀的 typetree**（`read_typetree()`
   回空 dict，643/643）——所以 `RectTransform.sizeDelta`、`Text.fontSize`、padding
   都拿不到。目前版面沿用 App 既有值，只改色/形/字。
2. **9-slice 邊框寬度**：需要 Sprite 的 `m_Border`，但 UI prefab bundle 內沒有 Sprite 物件
   （貼圖是外部 atlas），拿不到 border 定義 → 沒有做 border-image，改用純 CSS 幾何。
3. **深藍的「更暗階」**：`Popup_Image_Bg` 只給一個 #3c4466，沒有更暗的官方值；
   面板漸層終點是衍生色（已標註）。
4. **遊戲 Option/設定畫面的實際版面**：本機 26,565 個 bundle 內沒有可用的 Option 視窗 prefab
   索引（`BA-Agent-Output/index/bundle_contents.json` 只涵蓋 1,412 個 bundle，且不含 UI prefab）。

要補 1／2／4 需要：帶 typetree 的 UI bundle（例如 PC/Steam 版資產），或使用者提供
遊戲內設定畫面截圖（可量比例，但仍非資料真值）。

## 7. 重跑與驗收

```bash
# 重新量測（新烘焙進來時偵測漂移）
python3 scripts/extract_ui_theme.py --out docs/ui_theme_tokens.json

# 目視驗收（HUD／設定／匯出／側欄各拍一張 → /tmp/bq/ui_theme/）
DISPLAY=:0 LOBBY=Hanako_home WAIT_S=40 ./node_modules/.bin/electron tests/ui_theme_probe_main.js
```

2026-10-30 實測：面板像素取樣 `#3d4564`（＝token `#3c4466` ＋漸層誤差）、
`npm run lint` 全綠、探針 0 console 錯誤。
