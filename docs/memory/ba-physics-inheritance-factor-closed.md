---
name: ba-physics-inheritance-factor-closed
description: physicsRotation/PositionInheritanceFactor 已結案＝no-op（不需實作）。C#
  原始碼證明它是 「GameObject 根節點逐幀 delta 注入 physics」的係數，不是骨骼旋轉繼承；70 個 physics 廳的
  Timeline Animation Track 全空、Animator 無 root motion、根 transform 全零 ⇒ delta=0 ⇒
  係數不作用。 工單 15 原判「68 廳與遊戲不同」方向錯誤。
metadata:
  node_type: memory
  type: project
  originSessionId: sess_e85e5c0f-5d9d-4b06-a6b1-113677a61869
---

## 結論（2026-11-02 收工後，L4 證據）

**`physicsPositionInheritanceFactor` / `physicsRotationInheritanceFactor` 是 no-op，不需實作。**

spine-unity 4.2 `SkeletonRenderer.ApplyTransformMovementToPhysics()` 的實際語意：

```csharp
positionDelta = GetPhysicsTransformPosition() - lastPosition;   // GameObject 根節點逐幀位移
positionDelta.x *= physicsPositionInheritanceFactor.x;
skeleton.PhysicsTranslate(positionDelta.x, positionDelta.y);
skeleton.PhysicsRotate(0, 0, physicsRotationInheritanceFactor * (rotation - lastRotation));
```

＝「**GameObject 根節點的位移/旋轉 delta 要不要注入 physics**」，預設 (1,1)/1.0。
**不是**「骨骼旋轉繼承」。

## 為什麼是 no-op（實測 70 個 physics>0 廳）

| 檢查 | 結果 |
|---|---|
| Timeline `Animation Track` clips | 全 0（空軌；ch0259/ch0286/ch0245/ch0326/ch0344 實測） |
| Animator `m_ApplyRootMotion` | 全部 False |
| 根節點 local pos/rot | 全零（identity） |
| 其他軌 | Control（物件開關）／Playable（0.1s 控制）／Spine Animation State（動畫）——都不動 transform |

⇒ `positionDelta = 0` ⇒ `PhysicsTranslate(0,0)` / `PhysicsRotate(0,0,0)` ⇒ 係數 0 或 1 等價。

我們從不呼叫 `physicsTranslate/physicsRotate`（grep 0 命中）＝ factor 0 行為，與遊戲一致。

## 工單 15 錯在哪（要記住的教訓）

原判：「遊戲 68 處設 factor=0 ⇒ 遊戲物理不隨骨骼旋轉 ⇒ 我們（不讀欄、隱含 1）不同」。
錯在**把欄位語意讀成「骨骼旋轉繼承」**，沒有去讀 C# 原始碼就下判斷。
正確做法：先讀 `ApplyTransformMovementToPhysics()` 的實際程式碼，再談影響。

這是 [[ba-dug-not-guessed]] 的又一次實證：**欄位名稱會騙人**（"InheritanceFactor" 聽起來像骨骼繼承，
實際是 root-motion 注入開關）。也推翻 [[ba-nightshift-model-comparison]] 裡「風險在 factor=1 約 2 廳」那條。

## 殘留

physics **跨時間軌跡等值性**仍未證（單 t 值法測不到時間累積態）。
取得方式：TS↔C# `PhysicsConstraint` 逐行 diff，或 spine-unity 執行期＋同 dt 序列逐幀對照。
與 inheritance factor 無關。

## 相關

[[ba-verification-hierarchy]]（L4 原始碼推導的例子）、
[[ba-dug-not-guessed]]（欄位名稱會騙人）、
[[ba-workorder15-scope]]（原工單把這列為驗證項）
