---
name: crk-xapk-decode-project
description: Cookie Run Kingdom 7.9.102 XAPK 解碼專案——已完成部分、保護架構情報、.resource 未解殘局與繼續路線
metadata:
  node_type: memory
  type: project
  originSessionId: sess_75f18067-5eff-44b4-8e96-5ecb3f1680b0
---

Cookie Run Kingdom 7.9.102 (versionCode 215522) XAPK 解碼專案（2026-10-05）。工作目錄 `/home/augus/.zcode/workspace/default/ck-decode/`。

**已解碼**（decoded/ 下 1277 檔）：data.unity3d（Unity 2022.3.62f2，552 sprite/70 texture/66 shader/15 mesh/11 個 CookieRun Bold TTF）、6 個字型 bundle、AXML manifest ×3、resources.arsc 16,067 字串、547 個 res XML、9 個 dex 50,597 類別、IL2CPP dump（tools/Il2CppDumper/dump.cs，方法 RVA 完整；decoded/MANIFEST.md 寫的 out/ 路徑已過期）。

**核心情報**：2552 個 `assets/android/*.resource`（1.16GB，遊戲主要資產）＝UnityFS bundle 被 EncryptStream 加密：`BeginEncrypt=16384`、`SparsePageSize=16384`、`SparseRangeLength=64`、`EncryptGap=1025`、HKDF-SHA256（info=`EncryptStream/v2`）、ChaCha20（12-byte nonce）、金鑰材料 `MasterKeyPartA/B`＋`EpochSalt` 在 EncryptStream.cctor；secret 來自 CDN 下載的 `bundle_pass.zson`；hash→名稱對照在 `metadata.zeson`（同被加密）。全部常數與方法 RVA 都在 dump.cs，但 cctor 在加密 .text 內。

**libil2cpp .text 被 INKA AppSecurity 打包**（appsecurity/0/ SSPL payload）——**★已全解（2026-10-11）**：最終形態＝單一 32-byte 週期純 XOR pad，libil2cpp.dec.so 已驗證為合法 ARM 碼（詳見 [[crk-text-tpad-breakthrough]]）；ARM64 同構（IoC(32)=0.09）尚未解。

**動態路線戰果**（模擬器 android-34 emu64xa，root+permissive SELinux）：原版簽章必要（debug 重簽→SIGILL 秒殺）；已擋掉 3 層自殺：`tgkill` 與 `rt_tgsigqueueinfo` 可用 strace `-e inject=...:error=EPERM` 賽跑 attach 擋掉；inline brk-trap 靠擋 `rt_sigaction` 存活；最後是**真 seccomp RET_KILL**（不可攔）。環境檢查無 syscall 痕跡（getauxval 類），模擬器 /proc/cpuinfo 給 ARM app 看 x86 CPU（ndk_translation 不偽造）→ 檢查必敗。/proc/pid/mem 對轉譯行程的 guest 假映射位址全部讀不到。

**繼續路線**：(1) 修 ndk_translation 的 guest auxv/HWCAP＋cpuinfo（-writable-system 重啟＋remount 改 /system）讓檢查通過；(2) 或在 Linux 主機用 qemu-user + proot + Android rootfs 跑 libil2cpp 載入（qemu gdbstub 在解密後、殺之前 dump）；(3) 逆向 .text 的 32-byte 打包層——已於 2026-10-11 達成（[[crk-text-tpad-breakthrough]]）。**現行首要路線＝靜態鏈**：從已解密 libil2cpp.dec.so 讀 EncryptStream cctor 金鑰材料→還原 .resource 的 ChaCha20 金鑰→解 2552 個 .resource；key-chain 腳本（masterkey_beam/final_key2）已寫、成果未回寫。社群無現成工具（搜過 EncryptStream/zson 無果）。
