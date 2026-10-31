---
name: crk-text-packing-solve-state
description: CRK libil2cpp .text 32-byte 打包層破解進度——已確認結構、錨點資料、矛盾清單與下一步求解器設計
metadata:
  node_type: memory
  type: project
  originSessionId: sess_75f18067-5eff-44b4-8e96-5ecb3f1680b0
---

CRK v7a libil2cpp.so `.text`（0x2a23f80–0xec721a8，203MB）打包層破解工作狀態（接 [[crk-xapk-decode-project]]，用戶選定路線 3：靜態破解）。

**已確認的事實**：
- 加密邊界＝正好 `.text`（.plt 在 0xec721b0 是明文 ARM 碼；0xd4 為此工具鏈的對齊填充位元組）
- 位置式雙射、32-byte 週期：每個 top-4gram 鎖單一 phase mod 32；IoC(32k)≈0.13-0.157 全距離成立 → key 常數跨全檔
- **方法位址錨點**：Il2CppDumper dump.cs 415,720 個方法 RVA，全部 4-aligned、全落在 .text 內（存 `method_addrs.json`）
- 方法開頭結構（phase = addr%32，8 個類別 {0,4,...,28}）：
  - 每 phase 的 top-5 cipher quad，**後兩位元組 per-phase 恆定**（68.7%）：p0=(2f,85) p4=(ae,b1) p8=(93,51) p12=(09,69) p16=(91,a9) p20=(25,9d) p24=(0f,12) p28=(36,11)
  - 前兩位元組 5 組合：(45,57) 14.7% (05,5f) 11% (85,50) 10.4% (85,57) 9.5% (65,5f) 7.9%；跨 phase 計數向量一致（11.7k/7.2k/5.4k/4.0k/3.8k）→ 同 5 個明文組合
  - (85,50)/(85,57) 共享 b0-cipher → 同 b0-明文配兩種 b1
- 尾錨（A_next−2, A_next−1）：三主值，profile 18.4%/8.1%/3.3% 跨全部 8 個 column-pair 一致（(2d,8d)@col2 (ac,b9)@col6 (91,59)@col10...）
- **跨相位代數事實**：starts 的 b2-cipher 與 tails 的第二 byte cipher 差 ±2（lo nibble），b3 差 ±8（hi nibble）→ S_hi(4)=8 且 S_lo^3: 6→5, 7→d（若尾=bx lr(70,47)、b2b3=(04,46)）
- libunity.so＝明文 Thumb 模型庫：41,873 函式起點（exidx byte-precision PREL31 已驗證正確），top 開頭 (2d,e9) 26.9%（push.w）、16-bit push 共 45%；`unity_model.json` 有 open8/endpairs/g4 統計
- byte[] 金鑰 blob（MasterKeyPartA/B、EpochSalt、EncryptUtil.Salt/Iv、BundleHeader）**不在** metadata fdv（已用全域欄位索引重查），在加密 .text 的 cctor literal pool／行內資料；但 **BuildState.EncryptedBuildKey 在 metadata fdv**：base64 字串 "hoYhZLaCOLBSe8YOKKyGd/03j+/JLtt1VN7ViA7yw0VN5vROC6JjYuleuw+o2j2"

**未解矛盾（求解器要裁決）**：b1-cipher 有 3 個主值（57/5f/50）但 16-bit push 的 b1 明文只有 B5/B4 兩值；nibble-sbox 假設下多個「恆定明文 nibble → 多個密文值」衝突。可能解：變換是位元重排＋4-bit sbox（非 hi/lo 切法）、或有 2-byte 打包欄位、或第三個 b1 明文是 B0-BF 家族其他值。

**求解器設計**（下一步）：phase0~28 全聯合約束搜尋；明文池＝libunity top prologue quads＋尾 candidate {(F0,BD),(70,47),(F0,80),(10,BD)}；每欄 sbox 雙射一致性剪枝；可用 literal-pool bootstrap（pool word 的 b3∈{00,01,02,0e,0f} 結構）補完 16 值。驗證神諭：解密後熵→~6.2、capstone 合法率、EncryptStream.cctor（RVA 0x5D4EFC8）可讀。
