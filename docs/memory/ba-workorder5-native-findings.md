---
name: ba-workorder5-native-findings
description: 工單5（2026-10-29 夜班）native 仲裁結論：PSR 欄位偏移表、mesh 管線 H1/H2/H4 判定、trail
  UV、fudge、S*、tsurugi PPU=200
metadata:
  node_type: memory
  type: project
  originSessionId: session_47ddd3356296044cc996a42f4d07663a
---

工單 5（UNRESOLVED 專攻，單一 Agent，~54min）已結案，產物在 `~/BA-Agent-Output5/`
（REPORT.md＋native/MESH_UNIT.md・TRAIL_UV.md・FUDGE_N3.md＋SCENE_S.md＋misc/TSURUGI.md・CH0201.md）。
跨 session 要記住的硬結論（全部指令級/raw 級證據）：

- **PSR native 欄位偏移**（icall 包裝器對位法，見 [[ba-libunity-icall-technique]]）：
  m_RenderMode=PSR+0x1c8(u16)、mesh PPtr=0x210(fileID w)/0x214(pathID x64)、
  min/maxParticleSize=0x1cc/0x1d0、camVel/vel/lenScale=0x1d4/0x1d8/0x1dc、
  sortingFudge=0x1e0（FUDGE.md 舊錨）、alignment=0x1ec、pivot=0x1f0、flip=0x1fc、
  enableGPUInstancing=0x209。param 塊（=context+0x460）：+0x0 renderMode u16、
  +0x24 alignment、+0x48/0x4c mesh PPtr。
- **Mesh startSize（4c 的 H1/H2/H4）**：renderMode==4 分支在 0x941b84（→0x9551c8
  SOA 收集）與 0x942a4c（→0x941094 頂點布局）；billboard dispatcher 0xaa6fec 排除
  rm>3（mesh 不進 billboard builder）；已查 CPU 路徑**無 bounds 歸一化除法**
  （唯一 fdiv=1/tiles @0x941974）、**無 0.05f**（粒子代碼區 0 命中）。
  ⇒ **H2/H4 已查路徑內否決、H1 唯一存活（架構級置信）**；size→頂點最後一步在
  Burst job：job 參數束 0x95d424（param+0x38/40/48＝mesh 專屬 vec3＝
  particle record(stride 0x84)+0x30/34/38，旗標 0x7b0）。**下一址第一優先＝
  該 job Execute**（能終結 H4/H2 殘餘＋確定 vec3 語意）。0x9574c8 的 (0,1,0)
  初始化是 3 個純量陣列（每 16B 寫 4 顆粒子），**不是 identity 矩陣**（勿再誤讀）。
- **Trail UV（ch0172）**：native 未釘死；UV 流寫入區 0xaae658–0xaaf800
  （流旗標 ctx+0x7b0–0x7b6、來源陣列 ctx+0x400/0x420）。旁證（社群/文件一致）
  傾向 U 沿尾但不得寫成結論、Player 不改 V 方向。下一址：TrailModule wrapper 群
  （0x1b8000–0x1c0000 順序對位）→ m_TextureMode 偏移 → 掃讀取者即得軸向。
- **sortingFudge**：il2cpp 零遊戲碼呼叫者（dump.cs 只有屬性宣告）；fudge 唯一
  runtime 消費＝整數 hash 鍵進 draw-call 提交（0x754524→0x32cb24→blr 提交），
  無浮點合成。**k 仍不給**；實作用 |fudge|≥1000 布林旗標（負→前、正→後）。
  剩餘下一址：0x7544a0 函式起點→x23 虛表→提交後佇列排序；GPU buffer layout。
- **場景父層 S\*=0.0025**：大廳**無 Unity 場景**（14 類 -scenes- bundle 全查）；
  0.0025 在 libil2cpp 與 libunity 都非字面常數（libunity 唯一命中 0x10701e4＝
  包圍盒 epsilon，引用 0x6290cc 等）。高價值下一址：`ui-_mxload-prefabs-…1897497169.bundle`
  內 `Lobby` GameObject（pid=-4538976822731155781）的 Transform 父鏈
  （UnityPy PPtr deref 要修正寫法）。
- **tsurugi Glow**：**無 100× 誤差**——sprite=Background 32px @**PPU=200**
  （非 Unity 預設 100，bundle=MX_unitybuiltinshaders_181655154）×scale1000＝
  160 prefab 單位＝160 螢幕 px。scale 家族 1000/99920/100000 疑點＝不同 sprite
  不同 PPU；逐廳抽 PPU 可全消。
- **ch0201 觸發源**：stringliteral/UIUserInteraction(=EnableGroup)/Play() 直接 bl
  三路皆無；PS icall thunk 0x47B19FC/0x47B19B8 無直接 bl 呼叫者（方法表盲點）。
  維持「playOnAwake=false 且無窗→跳過」；結案要靠執行期 hook Play icall。

雙 Agent 併行注意：Output4 會有 4c Agent 同時寫入，**mtime 比對不能證明自己唯讀**，
要用「寫入路徑聲明」＋repo git status 快照比對。
