---
name: crk-asset-decryption-complete
description: CRK 7.9.102 全部 2552 個加密資產解密完成——三套方案完整管線、所有密鑰、批量腳本位置
metadata:
  node_type: memory
  type: project
  originSessionId: sess_540ace35-1802-4d03-bd84-37522e09b979
---

# CRK 7.9.102 資產加密全破（2026-10-24 輪 4-5 完成）

**成果：2552 個 .resource（1.16GB）全數解密 → `ck-decode/decrypted/<name>.bundle`（zip 2130＋UnityFS 416＋RIFF/FMOD bank 4＋json）；metadata.zeson→hash↔name 映射、assetbundle_index→labels、assetlinker_index 全解且 CRC 驗證通過。**

## 三套方案（由 assetbundle_index Infos[].labels 決定；無 labels 的檔案一律 EncLegacy）

### 1. EncLegacy（1688 bundle＋所有無 label 檔）
`K = SHA512(UTF8(GFNWE(encryptPath) + 'qjtjtqjrjd!'))`（GFNWE=Path.GetFileNameWithoutExtension；'metadata.zeson'→'metadata'、'Master.assets.bank'→'Master.assets'）
- dense [0,0x4000)：`pt[p] = ct[p] ^ K[p%64]`（寫入端對齊寫入＝全域公式；讀取端 misaligned 走 _encryptKeyTemp 旋轉視圖，等價）
- sparse ≥16400（=16×1025 網格）：`p = 16400+1025k`：`pt[p] = ROR8(ct[p] ^ K[(16+k)%64], k%8)`（寫入端=ROL8 後 xor；讀取端逆=ROR8(ct^key)；寫入端觸點=T 本身，讀取端緊湊 buffer 永不觸發——永遠用寫入端網格）

### 2. zeson 內層（legacy 加密的 zip 檔，如 metadata.zeson / audiotable_*.zesv / assetbundle_index）
EncryptStream(legacy) 之後還有 **SharpZipLib ZipInputStream zip 層**：entry flags bit0=ZipCrypto＋bit3=DD。
- **ZipCrypto pw = '6' + 'yC&Gq#HgmbQ6JQ6CktijiJK9?SjM!K8!zrd$trDc' + '4'**（=兩個 Random(0).Next()%10 數字夾 FileUtil 內建 literal #88697；null password 時由 0x5d53fa0→0x5d53dd0 產生器生成）
- check byte = dostime>>8（bit3 條目）；entry = [12B crypt header][raw deflate]；解出內容 CRC 可驗
- decrypt 管線：region1+sparse → ZipCrypto → inflate；`zeson_decrypt.py` 可直接用

### 3. EncNew（38 bundle，磁碟上 3 個）
`info = 'EncryptStream/v2/' + secret + '/Data/' + bundleName`（**name=bundle 自己的名字**，非 encryptPath）
- **secret = 'qerqeqerqeqerqe'**（來自 `bundle_pass.zeson`（43B 檔，v2+buildKey 解出 `{"current":"qerqeqerqeqerqe","previous":""}`；ReadBundlePass/TryPinNewSecret 鏈）
- masterkey = A⊕B 全 32B（metadata fdv blob BLOB=0x1d57a30 +0x24fe28/+0x24ff30）、salt=EpochSalt(+0x250138, 16B)
- HKDF-SHA256 L=44 → key32+nonce12；ChaCha20 counter=pos/64；dense=GetContinuousEncryptLength（.resource→0x4000）
- **殘餘：v2 sparse 區（>0x4000 的 16KB 頁內 64B window，schedule key info='.../Schedule/'+name）尚未逆向——只影響 3 個 EncNew 檔 16KB 後內容**（dense 頭已解出 UnityFS ✓）

## 其他釘死的事實
- buildKey = 'de5c33f6-3fa3-4f8a-aa2f-159017d7dc52'（v2 secret for bundle_pass.zeson/BuildKey 路徑：info='EncryptStream/v2/'+buildKey+'/Data/bundle_pass'）
- CreateChaCha20Key name 推導：`r6 = GFNWE(path.Replace('\\','/'))`，僅當 GFNWE 結果為空才 fallback 全路徑（movne 方向：NE=Z==0 不執行→保持 GFNWE 結果）
- info 構造：`Concat(Concat('EncryptStream/v2', '/', secret), '/Data/'|'/Schedule/', name)`；HkdfSha256 L=0x2c
- EncryptStream 欄位：_stream 0x14/_scheme 0x18/_encryptKey 0x1C(128B=hash×2)/_encryptKeyTemp 0x20/_keyLength 0x24(64)/_continuousEncryptLength 0x28/dataKey 0x30/dataNonce 0x34/scheduleKey 0x38/scheduleNonce 0x3c；常數 EncryptGap=1025、BeginEncrypt=16384(0x4000)
- GetNextPos(p) = p + ((-p)%1025+1025)%1025（進位到下一個 1025 倍數）
- Read/Write 都傳 pos=+Position 給 EncryptBytes（0x5D4E3E8, `EncryptBytes(ref buffer, long offset, long count, long pos)`）
- vtable base 校準：slot S @ klass+0xC0+8S（Random.Next slot5@0xe8 ✓、Stream.get_Position@0x128 ✓、Stream.Read@0x1d8 ✓）
- 0x4a0dc14=DivRem64(q→r0:r1, r→r2:r3)、0x4a13bfc=DivRem+out、0x4a0e348=Min、0x4a107b8=Max、0x4a0c3bc=IsNullOrEmpty、0x4a106c8=Replace、0x4a13b9c=GFNWE、0x4a0d5b8=Concat
- ZIP LFH/CDH 明文在檔尾（sparse 加密只碰網格點→EOCD/CDH 可直接掃）；csize 由 offset 32 起算（writer 計位怪癖）

## 工具（ck-decode/）
- `decrypt_all.py` 批量解密（GFNWE 修正後 8 秒全解）；`zeson_decrypt.py` 單檔 zeson（含 zip 層）；`emu3.py` 輕量 Unicorn（CreateChaCha20Key 驗證器，只 map 16KB）；`metadata_plain.bin`/`assetbundle_index.json`/`assetlinker_index.json` 解密產物
- 產物：`decrypted/*.bundle`

相關：[[crk-xapk-decode-project]]、[[crk-text-tpad-breakthrough]]
