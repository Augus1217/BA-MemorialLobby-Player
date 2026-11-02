# physics inheritance factor：已結案（no-op，不需實作）

> 2026-11-02 收工後追加。原本工單 15 把 `physicsRotationInheritanceFactor` 列為
> 「值差候選（68 廳與遊戲不同）」——**這個判斷方向錯了**。本文用 L4 證據（C# 原始碼）
> ＋ Timeline/prefab 資料把它結案。

## 欄位到底是什麼

spine-unity 4.2 `SkeletonRenderer.ApplyTransformMovementToPhysics()`（原始碼）：

```csharp
if (physicsPositionInheritanceFactor != Vector2.zero) {
    Vector3 position = GetPhysicsTransformPosition();
    Vector3 positionDelta = position - lastPosition;
    positionDelta.x *= physicsPositionInheritanceFactor.x;
    positionDelta.y *= physicsPositionInheritanceFactor.y;
    skeleton.PhysicsTranslate(positionDelta.x, positionDelta.y);
    lastPosition = position;
}
if (physicsRotationInheritanceFactor != 0f) {
    float rotation = GetPhysicsTransformRotation();
    skeleton.PhysicsRotate(0, 0, physicsRotationInheritanceFactor * (rotation - lastRotation));
    lastRotation = rotation;
}
```

**語意＝「GameObject 根節點的逐幀位移/旋轉 delta，要不要注入 physics 約束」**，
不是「骨骼旋轉繼承」。預設值 `(1,1)` / `1.0`（全繼承）。
`physicsMovementRelativeTo` 預設 `null`＝世界座標。

## 為什麼在這些大廳是 no-op

要讓係數有作用，前提是**根節點真的在動**（`positionDelta != 0`）。實測 70 個
physics>0 的廳：

| 檢查 | 結果 | 出處 |
|---|---|---|
| Timeline `Animation Track` clips | **全部 0（空軌）**（ch0259/ch0286/ch0245/ch0326/ch0344 實測） | `*-timelines-*.bundle` typetree |
| Animator `m_ApplyRootMotion` | **全部 False** | prefab.json `other_components.Animator` |
| 根節點 local pos/rot | 全零（identity） | prefab.json `tree.local` |
| 其他軌 | Control Track（物件開關）、Playable Track（0.1s 控制 clip）、Spine Animation State Track（動畫）——都不動 transform | timeline bundle |

⇒ `positionDelta = 0`、`rotationDelta = 0` ⇒ `PhysicsTranslate(0,0)` / `PhysicsRotate(0,0,0)`
⇒ **係數 0 或 1 結果完全相同**。

## 我們的行為

`renderer/app.js` 從不呼叫 `skeleton.physicsTranslate/physicsRotate`（grep 0 命中），
等於 factor 0 行為。而遊戲在這 70 廳的 delta 也是 0 ⇒ **兩邊一致，無需實作**。

> 注意：我們的 spine 容器會隨相機平移（`spine.x += …`），但那是**相機模擬**，
> 不是遊戲的 GameObject 根運動；不能拿它去餵 `physicsTranslate`，否則會注入
> 遊戲根本沒有的運動。

## 原本錯在哪

工單 15 的推論是「遊戲設 factor=0 ⇒ 遊戲物理不隨骨骼旋轉 ⇒ 我們（不讀欄、隱含 1）不同」。
錯在把欄位語意讀成「骨骼旋轉繼承」。正確語意是「根節點 delta 注入開關」，
而根節點在這 70 廳是靜止的 ⇒ 前提不成立。

## 殘留（真正的 UNRESOLVED）

physics **跨時間軌跡的等值性**仍未證（單 t 值法無法比對時間累積態）。
取得方式：TS↔C# `PhysicsConstraint` 源碼逐行 diff，或 spine-unity 執行期＋同 dt 序列逐幀對照。
這與 inheritance factor 無關。

## 相關

- `docs/spine-value-gate.md`（L3 值比值閘）
- `~/BA-Agent-Output15/DIFFERENCE_LEDGER.md` V4（已改為結案）
- `~/BA-Agent-Output15/REPORT.md` §不能確定（已更正）
