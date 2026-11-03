---
name: ba-workorder16-discovery-audit
description: 工單16發現完整性審計結論：MISSING=0、901差額全null-mat、50顆PSR-off ghost、ch0217
  SpineEventToggleObjects機制級缺口、全庫283,354顆PS普查
metadata:
  node_type: memory
  type: project
  originSessionId: sess_11b1f9c4-7be9-4e2c-a1e0-bb228e9c5e66
---

工單 16（2026-11-03 夜班，產出 `~/BA-Agent-Output16/`）回答「所有粒子效果都被發現了嗎」：

- **MISSING=0**：lobby 歸屬 6,236 顆 PS 逐顆對帳，IN_PRODUCT 5,335＋EXCLUDED_NULL_MAT 901（680 PSR off＋221 PSR on）＝6,236。多槽偽裝材質（mats[0] null 但 mats[1+] 有值）全庫 313 bundle＝0。
- **全庫普查**：26,565 bundle 共 **283,354 顆 PS**；lobby 宇宙 6,803；effectsfreezed 1,975 顆被依賴圖證明 0 lobby 引用（戰鬥角色用）。
- **GHOST 50 顆真幽靈**（27 廳）：PSR `m_Enabled=0` 但有材質且在產品資料；其中 **Akari 4 顆 rate=1000 會實際生粒子**。引擎 gate（app.js particleGate）不查 PSR enabled → dump 加 `psrEnabled`＋gate 加一條即歸零（Output16 FIX_PROPOSALS P1）。
- **今夜最大發現（F-2a）**：ch0217 主 prefab root 的 **SpineEventToggleObjects.toggleObjects＝7 個 inactive FX 容器（Fish×4＋Bubble×3）**，遊戲以 spine 事件執行期開關 → 底下 25 顆（有材質、會發射）遊戲會開、我們的 gate 整批丟掉＝「機制已證實、時機 UNKNOWN」的唯一缺口候選（FIX_PROPOSALS P7）。
- **ch9999 改名實例模式**：dep bundle 的獨立 FX prefab 以 `..._01_1.._5` 改名嵌在主 prefab（葉名相同）→「dep-only」誤報；真正的 dep-only 只剩 ch0144 的 5 顆（BLK Dust×4＋Smoke01）。
- activation_windows 缺口實測 **110 key／15 廳風險 112 顆（99 非 intro）**；ch0092/ch0178/ch0251/ch0266/wakamo 有 control 軌但未入表（抽取缺口）。
- Animator 12 個（9 controller）＋legacy Animation 3 個全掃 clip 綁定：**零 ParticleSystem 綁定、零 m_IsActive 綁定**（只動 LensDirt 材質＋Transform＋Cloud alpha）→ 靜態 dump 不被執行期動畫推翻。
- lobby bundle 型別普查 17 類：**無 Camera/VideoPlayer/Projector/Trail/Line/Light**；MonoBehaviour 26 類普查（新增 UIFxRenderQueueOrder 14、FxComputeBlur 7=UI 用）；shader 名宇宙 234 名、lobby 用的 17 名全在庫。
- airi0_home／ch0322/ch0379/ch0380：**無 lobby prefab 或連 bundle 都沒有**（僅 spine 素材 key）→ 非可玩，粒子 0 正確；LobbyCommon/CommonNight 存在但非 MemoryLobbyDB 275 名單且 0 PS。

**Why**：這是「完整性」的最終版數字——之後任何「有沒有漏」的問題直接引用本結論與 `audit_effect_discovery.py`（exit 0＝仍無缺口）。
**How to apply**：修 P1/P2/P3/P7 後重跑 T25 驗證 GHOST→0；討論 ch0217 類「spine 事件開關」機制時引用 F-2a；關聯 [[ba-emission-and-activation-gaps]]、[[ba-opencode-period-2026-10]]。
