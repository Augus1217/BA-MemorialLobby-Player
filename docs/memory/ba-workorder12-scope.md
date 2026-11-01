---
name: ba-workorder12-scope
description: 工單 12（2026-11-01）的演進與定稿——使用者先問「會很久嗎？會就派夜班」，再要求 「先淺淺調查」（25
  分鐘推翻工單四個核心假設），最後說「太客氣，派多一點」→ 424 行／12 題／ 12–13 小時；含 §1.0 作廢警告、§5.5 水面的硬閘門，以及夜班
  1 小時跑完階段 A 的實測進度
metadata:
  node_type: memory
  type: project
  originSessionId: sess_e85e5c0f-5d9d-4b06-a6b1-113677a61869
---

## 演進（三次改寫，每次都是使用者推的）

| 版本 | 觸發 | 內容 |
|---|---|---|
| v1 | 「追這會花很久時間嗎？如果會，派成夜班」 | 7 題、8–10h，「色彩管線對帳」 |
| v2 | 「要不要先淺淺的調查？」 | 淺探 25 分鐘**推翻 4 個核心假設** → 重寫成 6–8h，主線改成「高頻區域的暗像素從哪來」 |
| v3 | 「夜班跑很快，前幾班最久不過四小時，派多一點」 | **424 行、12 題、12–13h** |

**教訓**：寫工單前先淺探。v1 會讓夜班花 2 小時做我已 3 分鐘做完的重編碼對照組，
然後在「全域色彩」這個錯誤方向上打轉。

## v3 的結構

- **§1.0** ⚠️ §1.1／§1.2 已被夜班 T4 推翻（相位錯位），只留歷史記錄。
- **§1.3–1.6**：已排除的四項（壓縮／Panini 幾何／全域分級／Glow）、
  Hanako Volume profile、T10 前置普查、其他已知。
- **階段 A（T1–T4）**：CA 對照 URP、貼圖取樣鏈、MSAA 邊緣、**逐圖層歸因**（最重要）。
- **階段 B（T5–T6）**：Panini 多 aspect、**全 270 廳 Volume 普查**（我只解了 Hanako）。
- **階段 C（T7–T9）**：未爆彈排序、zTest 379 顆量化、三個具體未爆彈。
- **階段 D（T10–T11）**：沒渲染的元素、有沒有多畫。
- **§5.5 水面（1h 硬上限，有閘門）**。
- **T12** golden histogram（要求「先驗證故意調壞會 FAIL」）。
- 時間不足時砍 T11 → T3 → T5 → T9.3；**T1／T4／T7／T10 不能砍**。

## 淺探推翻的四項（寫在這裡，避免再走）

1. **VP9 壓縮不是原因**：把我們的截圖用同參數重編碼（`-c:v libvpx-vp9 -b:v 1640k
   -pix_fmt yuv420p -color_range tv`），樹叢差距 +59.1% → +59.0%。
2. **Panini 幾何沒歪**：120×120 patch 位移搜尋，中央 dx +1.44、邊緣 +1.20，
   `corr(|x−中心|,|dx|) = +0.267`，無徑向特徵。
3. **不是全域色彩分級**：平塗色塊 Δ ≤ 6。
4. **Glow 不是常駐疊層**：`Hanako_BG/Glow` 是 intro 閃白 quad（`FX_White_01_F_01`），
   idle 時 alpha 歸零。

## 白天先跑完的 T10 前置（別重做）

277 廳元件普查後，扣掉 `water` 與 spine 根節點，**約 25 廳有額外的全螢幕 mesh**：
`Quad_1/2`（6/5 個，akane/eimi/karin/saya/shiroko/sumire，同一材質）、
`LensDirt_01/02`（3/4 個）、以及各廳專屬 BG mesh（akari/aru/hoshino/maki/utaha/yuzu…）。
**我們的渲染器只有除錯用的 `__dbgMesh`，沒有一般的大廳 mesh 路徑。**
使用者三廳不受影響（Hanako 只有 `water`，Kayoko／Yuuka 只有 spine）。

## 水面缺口（我加的 §5.5）

`renderer/app.js` L13214 有**完整的水面渲染**（FX_water_wave_1 mesh＋波光貼圖＋shader），
但 `lobby_particles.json` 的 `waterMesh` **277 廳全是 null** ⇒ 那段程式從未執行。
而 `hanako_home` 的 prefab 確實有 `water` GameObject。
`WATER_STR` 預設 0，註解自承「以遊戲截圖校準 3.0」——**不是資料出處**。

**硬閘門**：先答「遊戲的 Hanako 到底看不看得到水」（錄影就是 Hanako，可直接答）。
看不到 ⇒ 任務結束，不做 b/c。而且**不准用影片反推 `WATER_STR`**。

## 夜班實測進度（2026-11-01 11:15，跑 1h07m）

T1–T4 全數完成（原預算 5–6 小時），T5 進行中。三 repo 零寫入、單一 Electron。
產出：`t1_ca_urp_compare.md`、`t2_texture_parity.json`、`t3_msaa_edgedensity.json`、
`t4_layer_attribution.json`。**實際速度約為預估的 5 倍。**

## 相關

[[ba-ca-uv-space-bug]]、[[ba-dynamic-scene-phase-matching]]、[[ba-workorder10-scope]]、
[[delegated-agent-delivery-audit]]
