# Spine 值比值迴歸閘（L3）

> 2026-11-02 落地。來源＝工單 15（`~/BA-Agent-Output15/`）。
> 這頁只講「怎麼用、它證明什麼、它不證明什麼」。實作在
> `tests/spine_value_golden_test.mjs` ＋ `scripts/spine_ref/`。

## 它解決什麼問題

工單 13 的 conformance table 是 **L2 公式比公式**：證明「輸入相同時輸出相同」。
它沒有證明**輸入相同**，也沒有證明**我們的程式在執行期真的算出那個值**。
工單 15 補的是 **L3 值比值**：

| 級 | 方法 | 弱點 |
|---|---|---|
| L1 | 截圖／直方圖／A/B | 大廳是隨機動態系統，比的是兩個不同抽樣（已被證明會騙人） |
| L2 | 公式比公式（conformance table） | 公式對＋輸入錯＝畫錯 |
| **L3** | **獨立參考實作 vs runtime 中間值（凍結 t）** | 只涵蓋 CPU 值層，不涵蓋 physics 軌跡／GPU |
| L4 | 從原始碼／資料直接推導 | 最強，但每條都要人工挖 |

## 怎麼跑

```bash
npm run test:spine-values        # 只跑閘（10 個 golden，約 1 秒）
npm run verify:spine             # 閘 ＋ sabotage 自證（建議每次改 spine 路徑後跑）
npm run verify:spine -- --bounds # 再加 27 廳解析器 bounds 對帳（Python vs runtime byte-exact）
npm run verify:spine -- --rebuild# 先用參考實作重建 golden，再驗（改過 vertex_eval 後）
```

`test:unit` 已包含閘；缺 golden 或 `assets/spine` 時會 **SKIP exit 0**（不誤紅）。

## 它證明什麼

同一 `.skel`、同一動畫、同一凍結 `t`：

- 骨骼 `worldXY` / 矩陣 `a,b,c,d`
- slot 色、`straight` 頂點色（`sk × slot × att`）
- attachment 世界頂點、UV（含 atlas rotate 90/180/270）、mesh triangle
- 頂點色 8-bit byte（**依 atlas 頁家族分流**：official→G2L、mx→直通）

兩側完全獨立：期望值＝`scripts/spine_ref/*.py`（自寫 spine 4.2 binary 解析＋取樣，
**不 import spine-pixi**）；實際值＝`spine-core 4.2.119`（與 renderer 同一套件）。
2026-11-02 實測：5 廳 × 2 clip × 4 t，**835,569 項、14 項超差**，全部是
`ch0347 Idle_01 t=2` 背景約束鏈的 float64 末位累積（≤1.65e-4 world unit ≈ <0.01px）。

## 它不證明什麼（誠實邊界）

- **physics 跨時間軌跡**：單 t 值法證不了時間累積態；physics 在 live 確實有跑
  （`autoUpdate=true`），但「跑出的值與遊戲一樣」仍 UNRESOLVED。
- **AnimationState 多軌混色**：目前用單動畫 setup-blend 繞過。
- **GPU 端**：mediump 取樣、cull、texel 對齊不在 CPU 值層。
- **app.js 的 bake 本身**：閘比的是 spine-core 的中間值＋byte 轉換規則，
  不是 `packSpineSlotColor` 的實際執行（那一層由 `spine_page_family_test` 等單元測試守）。

## golden fixture 放哪（重要）

golden 是**遊戲衍生資料**（骨名、頂點、顏色），不放 public Player repo：

```
~/BA-MemorialLobby-Assets/testdata/spine_golden/   # 10 檔，5.6 MB
~/BA-MemorialLobby-Assets/testdata/spine_census/   # 5 廳頁家族，重建 golden 用
```

`testdata/` **不在** `build_assets.py` 的打包範圍（它只掃 `assets/` 與 `data/`），
所以不會被出貨到 Worker／客戶端。Player 端預設讀
`../BA-MemorialLobby-Assets/testdata/spine_golden`，可用 `BA_SPINE_GOLDEN` 覆寫。

## 已知噪聲 allowlist 政策

`tests/spine_value_golden_test.mjs` 的 `KNOWN_NOISE` **不是放寬容差**，是逐項綁死
`(lobby, clip, t, category, maxItems, maxDiff)`：

```js
{ lobby: 'ch0347_home', clip: 'Idle_01', t: 2.0, category: 'bone-world',
  maxItems: 14, maxDiff: 2e-4, reason: 'float64 長約束鏈累積（BG_B 級聯）…' }
```

- 只有精確符合的項會被歸類為「已知噪聲」；任何**新**超差（不同廳／不同類別／
  數量變多／diff 變大）照常 FAIL。
- 要新增 allowlist 條目，必須附根因（哪條約束鏈、量級、為什麼不可見）。

## 重建 golden

```bash
bash scripts/spine_ref/build_golden.sh            # 5 廳 × Idle_01 × t=0,2
bash scripts/spine_ref/build_golden.sh --lobby hanako_home
```

中間檔（skel_parsed/atlas）寫 `~/.cache/ba-probe/spine_ref_work/`（不放 `/tmp`＝tmpfs）。
已驗證：重建出的 golden 與 committed 版 **deep equal**（2026-11-02）。

## 相關

- 四級驗證層級與六層缺口：`docs/memory/ba-verification-hierarchy.md`
- 工單 15 完整報告：`~/BA-Agent-Output15/REPORT.md`、`DIFFERENCE_LEDGER.md`
- 兩個 shader 家族：`docs/memory/ba-two-spine-shader-families.md`
