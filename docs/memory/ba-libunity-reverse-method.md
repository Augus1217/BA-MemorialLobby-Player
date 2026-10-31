---
name: ba-libunity-reverse-method
description: libunity.so 粒子系統反彙編的有效戰法（Transfer 函式取模組偏移、MOVZ 掃 >0xFFF 位移、ctx scratch 佈局）
metadata:
  node_type: memory
  type: reference
  originSessionId: sess_c8fa9886-f3a8-4882-93e1-100b373187e1
---

反彙編 `~/BA-Agent-Output2/tmp/libunity.so`（stripped，dynsym 僅 5 個符號）找粒子系統模組行為的實證戰法（工單 9 驗證）：

1. **模組地圖從 typetree Transfer 主函式抽**：~0x963xxx 的主 Transfer 用 `bl 0x429b6c(名稱字串, 模組資料指標)` 逐欄位註冊——字串＋native 偏移成對。模組實例內嵌在 ParticleSystem 物件：TrailModule@+0x10c0、CustomDataModule@+0x12e0。子 Transfer（如 MinMaxCurve 0x95f24c：minMaxState@+0x4、separateAxes@+0x6、minScalar@+0x8、scalar@+0xc、min/maxCurve ptr@+0x10/0x18）給欄位級佈局。
2. **psr5.py 的 imm12 原值掃描掃不到 >0xFFF 位位移**——update 端用 `movz w?,#0x12e0; add x0,x8,x9` 形式（0x12e0/0x1300 超 ADD imm12 上限）。要掃 MOVZ 立即數（`0x52800000|imm<<5`）或用 capstone detail 比對 mem disp（Output9 psr9.py 的 scanoff/scan_movz）。
3. **icall 名稱字串（UnityEngine.ParticleSystem/…::Injected）無 xref 也無資料指標**（執行期註冊、表在 il2cpp 側）——別追，走 Transfer 定偏移更快。
4. **模組 update 是自由函式＋間接派發**（CDM::Update=0x983634、TrailModule::Update=0x991e9c，全 .text 無直接 bl）——用「模組基偏移的 MOVZ」當錨找派發點。
5. **sim context（[ps+0x38]）scratch 佈局**：+0x380 randoms、+0x3c0 正規化歲數×100（B）、+0x3e0 1/startLifetime（C）、CD 緩衝 +0x690＋slot×0x80＋comp×0x20（每粒子 f32）、旗標 +0x7b0-0x7c0。MinMaxCurve::Evaluate＝0x960dd8（×scalar 在 0x960e08）、MinMaxPolynomialCurve::Evaluate＝0x80cf2c、MinMaxGradient::Evaluate＝0x987c5c。

相關：[[ba-workorder9-native-closure]]
