---
name: spine-two-shader-families
description: 277 廳 Spine 用兩個 shader 家族——官方 Spine/Skeleton（頂點色 G2L）與 Yostar MX
  Standard（頂點色直通）；T6-C3 是最大不一致
metadata:
  node_type: memory
  type: project
  originSessionId: sess_d27557ed-1697-4a22-9773-571c3d318444
---

2026-11-01/02 夜班（工單 13）定案：大廳 Spine 貼圖頁材質不是單一官方 shader。
688 頁普查：官方 `Spine/Skeleton` 418 頁（keyword `_STRAIGHT_ALPHA_INPUT` 417/418）、
Yostar fork `Spine/Skeleton MX Standard` 258 頁（材質控制 blend＝One/OMISA、fragment 無條件
rgb×=a、**頂點色直通不轉 gamma**）、特例 12 頁（PMA Multiply×2＝aru/hina p3、chinatsu p2
無 keyword、ibuki Cull Back、Portrait/Noise 系 10 頁）。兩家族編譯 ESSL 全文證據在
`~/BA-Agent-Output13/logs/*.glsl`；shader 資產：官方＝`assets-spine-runtime-spine-unity-...3290255235.bundle`
（path_id -5951712945315178358），MX 系＝`assets-_mx-shaders-_mxdependency-shaders-...733886373.bundle`。

**Why:** 這決定 MX 廳（98 個）的頂點色 tint 在遊戲用的是 gamma 值（比我們的 G2L 亮，
t=0.5 時差 ×2.3/通道）——是 T6 最大不一致（C3）；修它前要先反組譯 MeshGenerator
BuildMeshWithArrays（RVA 0x2E75DBC）確認 CPU 對 MX renderer 是否供同一組 gamma byte 色。

**How to apply:** 任何 spine 顏色/blend 審計先分家族（census：`~/BA-Agent-Output13/data/spine_material_census.json`）；
實作對照表＝同目錄 `audit/conformance_table.md`（6 項不一致）；下次班的地圖＝`NO_MORE_CHASING.md` §C。
關聯：[[unity2021-validkeywords]]、[[dumper-keywords-bug]]
