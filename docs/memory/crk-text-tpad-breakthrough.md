---
name: crk-text-tpad-breakthrough
description: CRK libil2cpp .text 密碼——★★★已全解（10-11）：最終形態＝單一 32-byte 週期純 XOR pad，libil2cpp.dec.so 已驗證為合法 ARM 碼；歷程含 4-class 裁定＋add-chain＋長度類配對
metadata:
  node_type: memory
  type: project
  originSessionId: sess_75f18067-5eff-44b4-8e96-5ecb3f1680b0
---

CRK 7.9.102 libil2cpp (armv7, config/lib/armeabi-v7a/libil2cpp.so) .text 解密（承接 [[crk-text-packing-solve-state]]）。

**★★★ 2026-10-10/11 終局輪：.text 完全破解（本檔最高結論，收束所有舊模型爭議）**：
1. 最終形態＝**單一 32-byte 週期純 XOR pad**，hex `751f026c799a8358d18cbeb8c0fb2480b7afbc40822c0874aaf222fb94691bf8`（dump_keys.py；.text 0x2a23f80–0x0ec721a8 直接逐字節 XOR，無 roll）。4-class 雙射模型與此收斂相容——各 class 的 T 實為 XOR 常數族，⊕pad 後可全摺疊進單一 pad。
2. 產物 `libil2cpp.dec.so`（260MB）。**2026-10-24 獨立驗證**：capstone ARM 模式抽 3000 方法，160-byte 窗平均 39.0/40 條、91.7% 滿窗無卡死（加密原檔對照 14.8/40）；EncryptStream.cctor（0x5D4EFC8）開頭 `push {r4,r5,r6,lr}; ldr r4,[pc,#0x120]; add r4,pc,r4; ldrb r0,[r4]` 與 add-chain 預測完全吻合。**注意方法體是 ARM（非 Thumb）**。
3. key-chain 下游（10/10-11 腳本已寫，**成果尚未回寫記憶**）：masterkey_beam.py＝beam 解 CreateMasterKey（0x5D4D5A0, 72 詞）；final_key2.py＝從 global-metadata.dat（BLOB 0x1d57a30 基準偏移 +0x24fe28/+0x24ff30/+0x250138）讀 MasterKeyPartA/B/EpochSalt、取 A⊕B，HMAC-SHA256(info=s+literal+p) 對 UnityFS magic 做結構性爆破——**推翻『金鑰 blob 不在 metadata』舊說**；imm12_pair.py＝長度類↔imm12lo-key 配對（前輪首要 T0 槓桿）；test_pure_xor.py。

**★★ 2026-10-24 輪 3：zeson 載入鏈復原＋legacy 全材料（接輪 2）**：
1. **zeson 載入鏈全解**：InitResource(0x58de214) → `ReadTextFromZipEncryptFile(encryptPath=file 同字串兩用, file, isStreaming, password=null)`(0x5D571B0) → OpenReadEncryptFile(0x5d546ac) → `EncryptStream.ctor(stream, encryptPath=file, scheme=0 LEGACY!, secret=null)`。**streaming 版 file = 'metadata.zeson' 裸名**（0x58de414 cell=0xf232364 直指 literal ✓）；persistent 版 = MetaDataResourcePath（裝置路徑，非出廠 key）。ReadText 內部再包 zip 解壓+UTF8 讀取。
2. **legacy key 材料全解**（CreateEncryptKey 0x5D4CAD8 逐 cell）：`input = UTF8(String.Concat(GetFileNameWithoutExtension(name), 'qjtjtqjrjd!'))`（salt literal cell 0xf23faa0；Concat 真身 0xb9a8cb4 已讀=空串取另側+兩段 copy ✓）；**hash = SHA512Managed**（class cell 0xf2348d4 → 0xf4b7e2c = System.Security.Cryptography.SHA512Managed_TypeInfo ✓）；`_encryptKey = new byte[128]（_keyLength=64 的兩倍）；_encryptKey[j] = hash64[j % 64]`（strb [obj,i] i 從 0x10 起 = data[j] 的 offset 佈局；[sl,#0xc] 是 byte[] maxlen 非 string len——先前 b64 假說死）。head-XOR 主循環：DivRem(64-bit pos, 64) → 餘數索引 _encryptKey.data[.]，8-byte 塊拷 temp 再 XOR（0x4a13bfc=Array/Buffer copy 未解）。
3. **掃描結果（全未中）**：5 hash×name{'metadata','metadata.zeson',...}×雙序×全 shifts（64/88）——語義差最後一步（BlockCopy 塊語義或 ROR 或 pos 基準）。**emu2 模擬 0x5d4e3e8 時發現 .plt/.got.plt 未綁定**（0xec721b0 PLT stub 檔案值指向動態解析死鏈）——**下輪先做 .got.plt 預綁定**（全部條目指向 magic stub＋hook 打印→逐一 Python 實作 DivRem/BlockCopy/NRE 等）再跑權威 head-XOR，然後 hash candidates 一次驗證。
4. 工具沉澱：emu2.py 可直接 `import emu2` 用 Emu 類（fake string/array alloc、alloc 清零）；PLT veneer 解析 plt_target()；cell 掃描 verify 版已驗證。Math.DivRem il2cpp 簽名＝(r0,r1)=long 被除數、(r2,r3)=long 除數、out 經 [sp] 指針、返回商 r0/r1。

**★★ 2026-10-24 輪 2：buildKey 破解**：
1. **`buildKey = "de5c33f6-3fa3-4f8a-aa2f-159017d7dc52"`**（UUID 字串，36B ASCII 解密驗證）。transform = BuildState.GetBuildKeyEncryptPath(salt12) = **`'BuildKey_' + hex(salt12).upper().replace('-','')`**（即 'BuildKey_840A188592DA08E2C149EF18'；dump.cs 常數 BuildKeyEncryptPath='BuildKey'、BuildKeySaltSize=12 印證）。
2. **masterkey = A⊕B 全 32 bytes**（上輪「16-zero+[16:32]」是錯誤解讀，x32 變體命中）。
3. 已驗證 info 形狀樣本：`'EncryptStream/v2/Data/BuildKey_840A188592DA08E2C149EF18'` → HKDF(mk,S) → ChaCha20 counter=0 → 36B 明文=UUID。整條密碼學管線（HKDF/ChaCha/計數器）已實證正確。
4. **殘局（zeson/.resource 的最終 name）**：試遍未中——檔名/去ext/邏輯路徑/'bundle_pass.zson'/''/assetlinker_index.zeson/PDP(persistentDataPath='/storage/emulated/0/Android/data/com.devsisters.ck/files')/GitInfo 前綴/legacy scheme(3 hash×2 索引)/secret 前後綴 8 形狀。雞生蛋確認：**.resource 的 encryptPath = AssetBundleInfo.name（存在 assetbundle_index.zeson 內）**；index 本身也加密且 name 未解。MetaDataResourcePath = Concat(某 static, A, 'metadata.zeson')（0x58ddf00；A 鏈未閉環）。FILE_OPEN_FILE = FMOD 音銀行路徑（已排除）。InitResource(0x58de214)：persistent 不存在→streaming 版（0x5bf24d8 async helper）。
5. **下輪槓桿**：(a) emu2.py（Unicorn＋函數級 hook＋fake il2cpp 堆，BitConverter hook 已驗證）擴充模擬 streaming helper 0x5bf24d8/0x5bf2500 或 InitResource 全流拿確切 name；(b) 注意 0xb9ba84c 其實是 String.Split/IndexOf 家族（UTF-16 比對迴圈）非雜湊——BCL 字串函數鏈；(c) cell 掃描器（numpy 精確反掃 pool→cell→method，已驗證可定位 literal 引用函數）可掃 'metadata.zeson' 相關其他 cells。
6. 新情報：包名 **com.devsisters.ck**；BuildState：Branch=HEAD、Hash=9decc07fec8、Revision=215522、StoreType=playstore；GetEncryptPathAndSecret 返回 **ValueTuple<EncryptScheme,string>=(scheme, secret)**（非 path！）；CK.ApplicationCache.persistentDataPath=Unity icall；EncryptStream.IsExists 0x5d4f9d4/0x5d4f920、UTF8NoBOM 0x5d4f8c0。

**★★ 2026-10-24 輪 1：key-chain 靜態鏈 90% 復原（歷史，部分已被輪 2 修正）**：
1. **全解結構（反組譯驗證）**：`masterkey = 16零 + (A[16:32]⊕B[16:32])`（CreateMasterKey i=16..31）；A/B/S 真值＝metadata fdv blob（BLOB+0x24fe28/+0x24ff30/+0x250138，.data 讀到的是指標表＝假）；HKDF=RFC5869 標準、輸出 44B=data(key32+nonce12)；schedule 另一組（info 含 '/Schedule/'）。**加密佈局**＝[0,contLen) 連續 ChaCha20（counter=pos/64）＋其後稀疏窗（schedule u32%16321 → 每 16KB 頁內 64B，data stream XOR）；contLen＝GetContinuousEncryptLength 副檔名分流（-1/0x80000/0x4000）。
2. **info 結構（.got cell 解析，全部字面值已釘死）**：`info = 'EncryptStream/v2' + ['/Data/'|'/Schedule/'] + name`；secret 非空時插入＝`prefix + '/' + secret + mid + name`（static_A='EncryptStream/v2'、static_B='/'、'/Data/'、'/Schedule/'）。
3. **GetEncryptPathAndSecret 大發現：label 分流**——AssetBundleIndex labels 含 **'EncNew'→encryptPath='bundle_pass.zson'**；**'EncV2'→''（空）**；其他→''；secret=BuildState buildKey。`.resource` 檔名（sha1-hash）只是磁碟名，HKDF name 用 encryptPath＝label 決定的字串！
4. **最後一哩（未解）**：buildKey = DecryptBuildKey("hAoYhZLaCO..."＝BuildState const，注意開頭是 **hAoYh** 非 hoYh）@0x53E0B4C：raw48=[head12][ct36]、name=transform(head12)（`BitConverter.ToString → 0xb9ba84c 自訂 NEON 雜湊('-'/'BuildKey' 相關) → '_' 尾運算`）、再 EncryptStream v2(secret=null) 解 ct→ASCII buildKey。**0xb9ba84c/0x9e32620＝自訂雜湊，全二進制無 SHA/AES/ChaCha 常數**（movw/.rodata 都搜過）＝下輪首要逆向目標。解出 buildKey 後 .resource 的 info = 'EncryptStream/v2/'+buildKey+'/Data/'+'bundle_pass.zson'（或組合變體，一次爆破）。
5. **cell 解析管線（已驗證，可重用）**：pool word → cell＝second_ldr+8+pw；**.got file-delta=0x4000、.data=0x8000**（seg2/seg3）；literal cell 值直接指進 literal 槽陣列（base 0xF551324+4*i，stringliteral.json 反查）；script.json Address 是**十進位**。**⚠️ script.json=398MB 嚴禁 json.load（本輪 OOM 事故）——用流式 grep**；PLT veneer（movw/movt/add pc/bx）解析器已寫。
6. EncryptStream 方法 RVA 表（ctor 0x5D4CA3C/0x5D4CD08、CreateEncryptKey 0x5D4CAD8、CreateChaCha20Key 0x5D4CFE8、CreateMasterKey 0x5D4D5A0、HkdfSha256 0x5D4D6C0、Read 0x5D4DEBC、v2 read 0x5D4E244、ApplyXor 0x5D4EAE4、sparse 0x5D4ECB8、schedule-u32 0x5D4EE80、cctor 0x5D4EFC8）；caller：OpenAssetBundleFromFile 0x58B0354、ProbeHeader 0x58A8B5C、ReadBundlePass 0x58A8FA4、DecryptBuildKey 0x53E0B4C、FILE_OPEN_FILE 0x5A443A4、GetEncryptPathAndSecret 0x58A85F0。
4. **工作產物地圖（ck-decode/ = /home/augus/.zcode/workspace/default/ck-decode/）**：method_addrs.json（4.4MB，415,720 方法 RVA 純 list）、tables_4class_v5.json（最新 4-class 表 10/11，T0=17/T1=23/T2=14/T3=7，仍不全）、Tinv_*.npy 數十個歷輪反表、text_key.bin/text_key_v3.bin（32B）、qap_data.npz（35MB，pad/中間資料）、decoded/（il2cpp_strings.txt、il2cpp_types.txt、MANIFEST.md）、dump.cs 實際在 tools/Il2CppDumper/dump.cs（MANIFEST 寫的 out/ 路徑已過期）、libil2cpp.dec.so、config/lib/armeabi-v7a/libunity.so（明文對照庫）。

**★★ 模型終局裁定（10-07 輪核心，推翻舊模型）**：`P[j] = Tinv_{j mod 4}[ C[j] ⊕ pad[j&31] ]`——**四個獨立的 byte-bijection，按位元組位置 mod 4 分類**，不是單一 256 表！每個 4-aligned word 恆跨 classes (0,1,2,3)。所有 v8 錨點都是 class-scoped（45→30 全在 class0、87→88 全在 class1、69→2d 在 class2、f8→e9 在 class3…）。裁決證據鏈：
1. 尾 f9f9（178k 函式）跨 8 個相位對（≡2,3 mod 4）同 key——單表模型下 Tinv[0xf9] 必須同時=bd,e8，雙射死亡。
2. libunity Rosetta：明文 ARM 函式尾 = 完整 `pop.w {..,pc}` = (30,88,**bd,e8**)；per-class 表下 (45,87,f9,f9)→(30,88,bd,e8) 全中（129k 函式五種 mask 全對）。
3. 舊「f3→e5 vs e2」「09→9f vs 8f」「nibble-sbox 矛盾」「ILS 1.4% 天花板」全是 class 混淆偽問題。
4. **δ-shift 診斷**：class1 表 = class0 表 ⊕0x7a 位移（11/11 錨點在 xor-family 延伸假設下全中）→ 底層疑似單一 T＋4 個 class XOR 常數，但 T2/T3 未能用 family 猜 δ（stub 證據互相矛盾），當 diagnostic 勿當約束。

**尾結構（已定）**：尾詞 -4 = pop.w (masklo-key, maskhi+0x40-plain 的 key, f9, f9)，f9: class2→bd、class3→e8；`Tinv[0xf9]=0xd4` 填充假說已死（那是把 pop 高半字誤當填充）。次要尾型：(bb,fb)=bx lr 尾（36k，常配 `add rX,r12,#imm` 前詞）、(6b,f0,6b,f0)=44k 資料陣列（metadata 表，非程式碼）。

**本輪 census 結構發現（class_census2.py）**：
- w1 三型：`(db,f4)`=ldr-lit（9f,e5 ✓已知）、`(09,f3)`、`(e4,f0)`；w2 主值 (e4,f0)、w3 主值 (cb,f1)。
- cctor=類 (05,4f,69,f8)（90,567 函式，第二大類！）：344 bytes=86 詞，w0-w73 碼＋w74-w85 內部 pool；w1=`ldr r4,[pc,#0x120]` 完整解碼。

**★★ 2026-10-08 輪：PIE 裁定＋add-chain 破解（本輪核心）**：
1. **.rel.dyn 只有 R_ARM_RELATIVE（25,262 個，全在 .data.rel.ro 0x0ec78d40-0x0ec91818）＝.text 無重定位**→程式碼全 PC-relative，pool word 不可能是絕對 cell 位址。**T3[0x1d]=0x0e 已撤回**（0x1d 標記位置 150,975 個的 k2 分佈平坦 237 鍵，反證 cell-pointer 讀法）。cellset=c7:7335/c8:16384/c9:1543。
2. **add-chain（18,626 函式註冊器流驗證 99.94%）**：`[push][ldr r4,[pc,#D1]][add r4,r4,#D2][ldr r4,[r4]]`——w2=(X,**4f**,**cb**,**f1**)、w3=(Y,Z,**90**,f4)。無死載入，語義=[pool 基值]+D2 再 deref。新錨：**T2[cb]=0x84**（add Rn=r4；第二層 b2-keys c5/c2/cc/c4/c1=Rn 家族 0x8X 只有用 Rn 家族才解釋得通，0x8f-add-pc 惟一 plain 解釋不了）、**T3[f1]=0xe2**、**T2[90]=0x49**（ldr Rn=r4）。**beam 舊收割 cb→c0/f1→e3/90→df 是 capstone 計分雜訊，已覆寫——註冊器流才是仲裁者**。
3. T1 (Rd,0) 家族擴展（⊕0x0f 結構＋add-b1=(Rd<<4)|rot）：**0f→00, 5f→50, 6f→60, 7f→70, 9f→90, af→a0**（中等信心；4f→40 已由註冊器流單獨坐實）。
4. **w1 的 imm12lo-keys＝12 個 {31,29,69,35,7d,d9,4d,39,45,5d,fd,25}，計數與 12 個函式長度類（20,23,29,47,48,81,111,129…詞）同量級——D1=length−20 詞的 pool-offset，長度類↔鍵計數配對可解 T0 大面積**（下輪首要）。鏈函式 imm8-key **71 在 18,625/18,626 = 100% 固定**（D2=常數）。
5. -8..-5 詞（58% 函式）k3-key=0x1d：非 cell 指標、非純 index（k2 平坦）＝身份未定；cctor pool word (8b,93,fc,**18**) 同類待解。
6. f0-族（481k 詞，b2-key e4 85%）身份未定：mov-reg(0xa0) 被 fb→e1(bx) 雙射擋死、movw(0xe3) 被 f1→e2 擋死——**T3[f0] 是關鍵未解**。
7. 表現狀態 tables_4class.json：T0=6/T1=18/T2=9/T3=5。覆蓋率 word0 70%、**w1 是瓶頸（T0 imm12lo 全缺）→ 2-word 3.7%**。

**下一步（按槓桿排序）**：(1) 長度類↔imm12lo-key 計數配對解 T0（12 鍵一次收割，w1 解鎖→2/3-word 覆蓋暴漲）；(2) w1-b1-key（Rd|immhi）T1 擴展；(3) T3[f0] 身份（f0-族 481k）；(4) 0x1d/-8-pool-word 與 cctor pool w74-85；(5) body 解碼→cctor pool 金鑰 blob。

相關：[[crk-xapk-decode-project]]
