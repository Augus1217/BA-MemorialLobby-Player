---
name: ba-libunity-icall-technique
description: libunity.so 反組譯工作法：icall thunk 盲點、包裝器對位取欄位偏移、icall 字串表無法反查函式指標、psr5.py 工具
metadata:
  node_type: memory
  type: reference
  originSessionId: session_47ddd3356296044cc996a42f4d07663a
---

查 libunity.so（Unity 2021.3.56f2，RVA=file offset，.text 由 ELF 節區表取）時：

- **il2cpp 的 C# getter 是 icall thunk**（dump.cs 給的 RVA 在 libil2cpp，只有
  `ldr x1,[x20,#…]; br x1`）——拿不到欄位偏移。正解：本體在 libunity 的
  **icall 包裝器群**（ParticleSystemRenderer 在 0x1b9000–0x1bd000），包裝器按
  dump.cs 屬性順序排列，每個包裝器末端有一條直接欄位存取
  `ldr/str [x0,#off]`。用一個已證欄位當錨（sortingFudge=0x1e0 @0x1ba694）前後對位。
- **icall 名稱字串表**（如 get_renderMode @0x100b905 起）**無法反查函式指標**：
  無 relocation、無 adrp+add、無直接指標——三路都試過，0 命中，別再試。
- 引擎 wrapper 與序列化函式會重複印證同一批偏移（如 0x947dd4 序列化器讀
  0x1c8/0x1ca/0x1cb/0x1cc）——交叉驗證用。
- 掃特徵碼時記得 LDR W/D/Q/S 的 imm12 倍率是 4/8/16/4、LDRH 是 2；
  LDR X 無法表達非 8 對齊偏移（0x214 這種要用 LDR W）。
- 現成工具：`~/BA-Agent-Output5/scripts/psr5.py`（dis/scan/find/secs，capstone 5.0.7）；
  il2cpp 側用 `~/BA-Agent-Output/scripts/disasm_il2cpp.py`＋il2cpp_symbols.pkl
  （243,215 方法位址→符號）。Burst job 的 Execute 不在 libunity builder 區，
  引擎 job 參數束（如 mesh 的 0x95d424）是找 job 的入口。
- 教訓（工單5 勘誤）：讀 SIMD 初始化迴圈時**先核對計數器步長**（x8+=0x10 對
  x9+=4 ⇒ 每 16B 是 4 顆粒子各 1 float，不是矩陣）——見 [[ba-workorder5-native-findings]]。
