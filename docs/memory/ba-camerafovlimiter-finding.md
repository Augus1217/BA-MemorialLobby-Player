---
name: ba-camerafovlimiter-finding
description: CameraFovLimiter aspectLimit=(5,3) 全庫實證＋Refresh 條件式翻案（m[14] 非
  aspect）；相機 D 仍 UNRESOLVED 下一址 APK boot
metadata:
  node_type: memory
  type: project
  originSessionId: sess_824c3766-a5c9-45fb-8731-c00c4f780ecf
---

WO11-T2（2026-11-01）兩個硬結果：

1. **CameraFovLimiter 全庫恰 4 個序列化實例，aspectLimit 全 `{x:5.0,y:3.0}`**（prolog timeline ×1、rb_02_perorozilla ×1、timeline prefabs ×2；大廳/boot 相機上沒有序列化實例）。`GetLimitedAspectRatio`（libil2cpp 0x477F7E4）＝`clamp(x/y, MostNarrow 1.3333, MostWide 2.1667)` → (5,3)=1.6667。
2. **工單 10 的 Refresh 條件式要修正**：`CameraFovScaler.Refresh` 0x477FBC8 的 `[sp+0x78]` 是 `Matrix4x4.Perspective_Injected`（0x44EFF78，方法名字串 0x50FE78B 實證）輸出矩陣的 **m[14] 元素（透視結構常數 ≡0）**，不是 camera.aspect。真條件＝`0 + 1.3333 >= Limited → 垂直固定；否則水平恆定`——**掛 limiter（x/y>4/3）即在所有 aspect 走水平恆定，無 aspect 項**。行為面結論（大廳水平恆定）不變，app.js 現行實作仍正確。

**Why:** 大廳相機 D（2800 的 authored 來源）已證明**不在 JP_Bundles_Unzipped 26,565 包內**（GameMain 只在 field-core 作 bootstrap manager、277 廳無 Camera、GameCamera GO 0 命中）；不要再掃 bundle。

**How to apply:** D 的下一址＝APK boot 場景（`~/Blue+Archive_1.93.454564_APKPure.xapk`／base.apk assets/bin/Data）。證據檔：`~/BA-Agent-Output11/data/t2_camera_verdict.json`＋`native/getlimitedaspectratio_0x477F7E4.txt`。相關：[[ba-asset-name-index]]
