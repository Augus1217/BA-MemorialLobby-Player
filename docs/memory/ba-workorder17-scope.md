---
name: ba-workorder17-scope
description: 工單 17（非粒子效果／機制完整性）定稿——**661 行 39 題／20 條不可砍**。派工前調查已抓到： Timeline
  七種軌我們只消費兩種（playable 277/277 非空、activation 1 廳非空、animation 452 個全空）； 295 個
  lobby prefab 的 16 種物件型別**沒有**影片/相機/RenderTexture/Light；但相機與 Volume 住在**場景
  bundle**（不在 313 裡）＝最大空白；Animator 10 個 controller 的 clip 多數沒解析出來。
metadata:
  node_type: memory
  type: project
  originSessionId: sess_e85e5c0f-5d9d-4b06-a6b1-113677a61869
---

## 使用者的問題（2026-11-03 晚）

「你確定所有的特殊效果都是粒子嗎？沒有影片、gif 等你預料之外的元素存在嗎？
不只我舉例的，把所有可能性都考慮吧。」

⇒ 這是「齊全」的第三層：工單 16 證明**已知類別沒有漏**，工單 17 要證明
**未知類別不存在**。

## 派工前我自己掃出來的（都已落地成 Assets 的腳本＋產物）

| 掃描 | 結果 |
|---|---|
| 295 個 lobby prefab 的物件型別 | **16 類**；無 Camera／VideoPlayer／RenderTexture／Light／Canvas／SkinnedMesh／Trail／Line／Projector。Rigidbody 6 個全在 LobbyCommon(_Night)、kinematic＋無重力＝不動 |
| 276 個 timeline bundle 的軌 | spine 312（285 非空）、control 219（194）、**playable 277（277 非空）**、**animation 452（0 非空）**、**activation 63（1 非空＝marina_home）**、markers 199 |
| playable 的 clip 資產 | 幾乎全是 `TimeLineUILobbyController.IsShowLobbyIcons`（UI 圖示顯隱）＋1 個 audio controller |
| lobby 的 transitive 依賴 | URP runtime materials **57 廳**；effectsfreezed-texture **38 廳**（貼圖 209/209 都在我們的 assets/particles）；3 廳拉 UI FX 貼圖 |
| spine sequence（flipbook） | 281 個 .skel **0 個** |
| 產品貼圖覆蓋 | 209 個 tex 名 **全部**在 `Player/assets/particles`（366 PNG） |

## 最大的空白：場景層

lobby **prefab** 裡沒有 Camera，但遊戲一定有相機（APK boot 場景挖到 vfov 10°/near 9/far 100）。
⇒ 相機／Volume／Render Feature／螢幕特效住在**場景 bundle**，不在 313 個 prefab bundle 裡。
工單 17 的 T1.6 要求先找到它。

## 工單 17 結構（661 行／39 題，加碼後）

§1 七個已調查缺口（附數字）→ §2 機制宇宙 T1–T3（30 項必答清單，不准只答那些）→
§3 Timeline 七軌 T4–T9（含**時間軸基準證明**：activation 窗的 intro flash 時鐘
是否＝PlayableDirector.time）→ §4 非粒子渲染物 T10–T13 → §5 材質/貼圖動畫 T14–T17 →
§6 影片/flipbook 反證 T18–T20 → §7 UI/音訊 T21–T23 → §8 總帳＋閘門 T24–T27 →
§8.5 自由探索 T28–T30。

**加碼的三個新階段（難度是「不同種類」不是「更多同型題」）**：
- §8.5 **雙向對帳**（T28 top-down／T29 bottom-up／T30 對帳）：兩條路徑**不准共用程式碼
  或中間檔**，各自算「lobby 用到什麼」，A△B 逐項解釋——把工單 15 的「兩套實作互比」
  搬到完整性上。單向列舉的盲點只能靠這個抓。
- §8.6 **腳本語意反編譯**（T31–T33）：6 類核心 MonoBehaviour 的「欄位 → 畫面效果」，
  要 `dump.cs` 行號＋Header 原文＋RVA／IL，26 類全部要有判定。
- §8.7 **可執行模型**（T34–T36）：`mechanism_probe.py --lobby X --t T` 輸出「此刻哪些
  機制在作用」，277 廳、單廳 <2s，再用它反證 T27 的結論。文件會騙人，程式不會。

**不可砍 20 條**：T1 T2 T5 T6 T7 T9 T18 T19 T20 T24 T26 T27 **T28 T29 T30 T31 T34 T37**。
另加兩條通則：ledger 每條要有證據等級（L1–L4）＋`contradicts_if`；「不存在」的結論
必須寫出「如果它存在會長什麼樣」。

## 本班寫進工單的三條防錯規則（來自工單 16 的實際錯誤）

1. **JOIN 一律大小寫正規化＋附混合大小寫測試案例**（16 班把 2,144 顆有窗系統誤算成幽靈）。
2. **報告句子必須回查得到產物**（16 班的 ACTIVATION_GAP 指向不存在的 T13 段）。
3. **閘門必須有 `--sabotage` 並實際跑過**（16 班的閘門只看 MISSING，GHOST=2,476 仍 exit 0）。

## 相關

[[ba-workorder16-outcomes]]（上一班的交付與兩個錯數字）、
[[ba-verification-hierarchy]]（齊全的兩根軸）、[[ba-nightshift-velocity]]（第四次加碼的節奏）
