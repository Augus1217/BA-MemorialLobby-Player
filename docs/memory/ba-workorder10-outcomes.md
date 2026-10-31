---
name: ba-workorder10-outcomes
description: 工單10 夜班結案——相機 native 鏈／orbitalOffset 未實作(2061顆)／DSFX 非均勻 _Color
  雙重套用(137顆)／全庫足跡自檢；產出在 ~/BA-Agent-Output10/
metadata:
  node_type: memory
  type: project
  originSessionId: sess_89b67d4b-cd8c-4d1c-a616-8d6ef9b6b996
---

工單 10（2026-10-31 夜班）結案帳，REPORT 全文在 `~/BA-Agent-Output10/REPORT.md`。

**T1 相機（形狀結案、D UNRESOLVED）**：native 鐵證在 libil2cpp.so——`ScreenService` .cctor
@0x2B89CF4 字面池：StandardFieldOfView=10.0、StandardAspectRatio=2.0556（=2960×1440）、
MostNarrow=1.3333、MostWide=2.1667；`GetScaledFov` @0x2B89D78＝水平張角恆定公式
`tan_h=tan(fov/2)·4/3`（app.js L812 的「4/3 之謎」＝MostNarrowAspectRatioDefault）；
`UIManager.ToLobby`（0x3030C94）呼叫 `CameraFovScaler.Refresh(currentCamera)`；CameraFovScaler
預設走垂直 FOV 投影、水平恆定分支需 CameraFovLimiter。**相機 D 的 authored 來源查無**
（prefab 無 Camera、config SetFieldOfView=0、DBSchema 無欄位、無 lobby/boot 場景 bundle、
UIManager 無相機 transform 寫入）；2800 ⟺ D=30wu（乾淨），T9 眼距 −11% ⟺ D=33.4（不乾淨）——
維持 2800 不改。下一址：GameMainConfig 資產／CameraFovLimiter.aspectLimit 的序列化值。
相機線 962＝.skel 的 Camera_Pos/Camera_Root 骨骼 idle worldY（bone_atlas camera_bones）。

**T2 速度（native 逐項一致 + 1 個大缺口）**：simSpeed×dt @libunity 0x94E7CC（app.js 一致）；
scalingMode 槽 [[ps+0x40]+0x4C]、startSpeedMultiplier 槽 [[ps+0x50]+0x3C]、縮放 Vector3 在
psdata+0x154（消費者：culling max 0x93F42C、renderer cbrt|xyz| 0x9999D0、min-abs 0x952D6C）；
**orbital 單位=rad/s**（libunity 全檔僅 1 個 π/180 @.rodata 0x102BC98、13 引用全在非粒子區）——
ORB_MUL 旋鈕定案 1。**缺口：VelocityModule.orbitalOffsetX/Y/Z（公轉/徑向中心偏移，Unity 官方
語意 "position of the center of orbit"）被 dump 轉換器整個丟棄**——2,061 顆／186 廳受影響，
中心偏移中位 34px、p99 343px、>5px 共 1,992 顆（data/t8_orbitalOffset_px_shift.json）。

**T6 DSFX 非均勻 _Color 雙重套用（bug 實錘）**：app.js L12423 讓 DSFX 系統吃 particleTex 的
烘焙貼圖（非均勻 matColor 烘入、Math.min 夾 8-bit），dsfx-shader fragment 又乘 _Color（同一
matColor）→ c² 且 HDR 夾爆。137 顆／34 廳（aru/ch0064/ch0101 dust、akane dust HDR 1.396、
airi WAKAMOFire）；hanako 不受影響（全均勻/1）。修法一行（patch/t6_dsfx_double_color.md）：
DSFX 取貼圖不帶 matColor。

**T11 atlas**：286 檔全 `Linear,Linear`、全無 pma 行；pixi premultiply-on-upload＋PMA blend
與遊戲 straight 上傳**代數等價**，僅邊緣過濾序差——不修。

**T3**：277 廳 monobehaviours 全普查＝無任何變體選擇欄位；502 顆維持 UNRESOLVED（丟棄）。
新機制：`SpineEventToggleObjects`（dump.cs L138023）＝spine 事件 EnableObject/DisableObject＋
索引開關 GO——全庫僅 ch0217（7 顆 FX_LobbyCH0217_* 全被引用）／ch0301（空引用）。

**T15 全庫自檢**：sweep/t15_footprint.csv（5,335 列）；hanako 抽檢吻合（boke_L_2 預測
(1888,323) vs 前班實測 (1888,286)）；691 offscreen＝104 intro＋336 inactive＋**~251 座標鏈候選**。

**T9 基準複測（改前；patch 未套 repo）**：mean 亮度四區 ±2.3% ✓；天空動態 12.39 vs 12.24 ✓；
boke std p99 47.0 vs 21.2（+122% ✗）、結構動態 6.25% vs 1.54%（✗）——與前班 44.7/6.32 同量級，
差異來源候選＝orbitalOffset 未實作／boke psLocal 語意未閉合（⑰ UNRESOLVED#2）／water-beam 層。

關聯：[[ba-workorder5-native-findings]]、[[ba-project-folders-and-agent-tasks]]（×400 結案）、
[[ba-fx-rebuild-ruling]]、[[ba-opencode-period-2026-10]]（⑰ boke psLocal）。
