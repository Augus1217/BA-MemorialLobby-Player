---
name: ba-workorder13-delivery
description: 工單 13 的交付與我獨立驗算的結果（2026-11-02 凌晨，夜班不到 2 小時交 27 題）—— 頭號發現「兩個 Spine
  shader 家族」我用編譯 ESSL 原文驗證通過； dumper 的 `m_ShaderKeywords` bug 我直接用 typetree 驗證；
  但它證明的是「公式對」不是「值對」⇒ 衍生出工單 14（修）與工單 15（驗值）
metadata:
  node_type: memory
  type: project
  originSessionId: sess_e85e5c0f-5d9d-4b06-a6b1-113677a61869
---

## 交付規模

**27 題、10 階段全數交付**，連工單允許砍的 T15/T16/T14/T12 都做了。
核心三份：`spec/spine_render_spec.md`、`audit/conformance_table.md`、`audit/dumper_audit.md`。
外加 `NO_MORE_CHASING.md`（14 條「別再追」附出處 ＋ 9 條「該做」排序）。

## 我獨立驗算通過的三條

### 1. 兩個 shader 家族（頭號發現）

直接讀它抽的編譯 ESSL（`Output13/logs/*_gles3.glsl`）：

**官方 `Spine/Skeleton`** vertex main：
```glsl
u_xlat16_2.xyz = in_COLOR0.xyz / in_COLOR0.www;              // 反預乘
u_xlat0.xyz = u_xlat16_2.xyz * 0.305306017 + 0.682171106;    // GammaToLinearSpace
u_xlat0.xyz = u_xlat16_2.xyz * u_xlat0.xyz + 0.0125228781;   //   三項式近似
```
**`Spine/Skeleton MX Standard`**：`vs_COLOR0 = in_COLOR0;`（直通）

片段端也不同：官方 `out = tex × vColor`；MX `out.rgb = (tex.rgb×tex.a) × vColor.rgb`。

→ 細節見 [[ba-two-spine-shader-families]]。

### 2. dumper 的 keyword 欄位 bug

`Unity 2021.3` 的 Material typetree **沒有 `m_ShaderKeywords`**，實測只有：
```
m_ValidKeywords   = ['_STRAIGHT_ALPHA_INPUT']
m_InvalidKeywords = []
```
⇒ 舊文件寫的「`m_ShaderKeywords` 全空＝straight 沒開」是讀到不存在的欄位。
好消息：我們出貨的 dumper **沒用**這兩個欄位（grep 過），所以沒有 live bug，
只是 `docs/game_shader_ref/README.md` 有錯誤記載。

### 3. 6 項不一致都不在使用者三廳

| 項 | 影響 |
|---|---|
| **C3** MX 頁頂點色多套 G2L | **98 廳**（35%） |
| C9 aru 頁3 乘法 | 1 廳 1 槽 |
| C10 screen 槽 | 2 廳 |
| C11 darkColor（我們多做） | 7 廳 8 槽 |
| C17 ／ C15 | 各 1 廳 |

**hanako／kayoko／yuuka 全部是官方家族，不受 C3 影響。**

## 它證明的是「公式對」，不是「值對」

conformance table 對照的是「遊戲 shader 的數學 vs 我們程式碼的數學」。
它**沒有證明輸入相同**，也**沒有證明 runtime 真的算出那個值**。

還沒被任何一層覆蓋的六層：

| 層 | 風險 |
|---|---|
| Spine runtime 本身 | 我們 `spine-pixi-v8`(TS) vs 遊戲 `spine-unity 4.2`(C#) — 兩套獨立實作 |
| **physics 約束** | 普查到 **29,639 條／70 廳**；若我們不跑，那些廳的頭髮/裝飾是靜止的 |
| .skel 解析 | 13 班自己發現 3 廳失敗（ch9996/hare/juri） |
| 動畫取樣 | 只有規格，沒驗執行期 |
| 數值精度 | ESSL 顯示遊戲用 mediump 取樣 |
| 時間基準 | delta time 來源、timeScale、掉幀 |

## 80–95 殘差的意外答案

T17 用規格反推：**官方 shader 公式兩側逐項相等（含 half-float ±0 LSB）**，
所以殘差不在渲染公式。而規格預測 Hanako 背景有 36,033 個 80–95 texel
**該直通螢幕** ⇒ 我們的 1.7–5.9% 符合規格，**遊戲的 0.00% 才與規格衝突**。

⇒ 那條追了一整天的殘差，很可能從頭到尾就是**影片取樣不可比**
（與 [[ba-dynamic-scene-phase-matching]] 同一個坑）。

## 衍生出的兩份工單

| 工單 | 性質 | 核心 |
|---|---|---|
| `~/BA-Agent-WorkOrder14.md`（258 行） | **實作班** | 修 C3–C17 六項（F1–F6）＋ 收 U1–U4 ＋ 把規格變成測試（R1）；**只能寫 `night14` 分支，不准碰 main／不准 push** |
| `~/BA-Agent-WorkOrder15.md`（**518 行、23 題**） | **驗證班** | 獨立參考實作 vs runtime **中間值**逐項對照；**零寫入** |

**兩班的關係**：14 改程式、15 驗值。建議**先派 15 的 T1–T3**（獨立參考實作最慢），
這樣 14 改完可以立刻驗。15 零寫入所以不會跟 14 撞。

工單 15 的擴充（使用者說「太客氣，多派點」之後）：
- 階段 C2 資料層細節：atlas rotate/split/取樣器、clipping、drawOrder、mesh deform、
  **SkeletonAnimation 20 個 runtime 欄位**、skin/attachment、spine event
- 階段 C3 固化：**T22 golden 測試（要先對「故意改壞」跑一次確認會 FAIL）**、
  **T23 `verify_all.sh` 一鍵重驗**
- 核心產物從兩份變四份：intermediate_diff／skeleton_animation_settings／
  golden＋verify_all／DIFFERENCE_LEDGER

工單 15 的方法是本專案第一次能「證明」而非「相信」：
> 給定同一個 `.skel` 與動畫時間 `t`，自己從資料算一次骨骼世界座標／頂點位置
> ／頂點色／UV，再跟 runtime 實際產生的值逐項比。同一個 `t` 永遠同一個答案。

而且**能定位到哪一層**：骨骼錯→runtime／動畫取樣；頂點錯但骨骼對→attachment 或 mesh deform；
UV 錯→atlas 解析；顏色錯→頂點色合成（含 C3 家族分流）。

## 相關

[[ba-two-spine-shader-families]]、[[ba-workorder13-impl-audit]]、
[[ba-spec-from-data-not-measurement]]、[[ba-nightshift-velocity]]
