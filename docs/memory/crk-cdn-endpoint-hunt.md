---
name: crk-cdn-endpoint-hunt
description: CRK CDN 偽裝下載計畫：provisioning 協議已打通到 40002（缺 X-API-Key 值）；混淆層全貌與殘餘關卡
metadata:
  node_type: memory
  type: project
  originSessionId: sess_540ace35-1802-4d03-bd84-37522e09b979
---

任務（2026-10-24 起，接續 [[crk-asset-decryption-complete]]）：遊戲首啟會向 CDN 下載 ~70% 資料；偽裝 Game Client 直接抓。

**已打通（可重現）**：
- `POST https://account.prod.devsisters.cloud/v4/metadata`＝真服務（istio 有 `x-envoy-upstream-service-time`）。裸請求→`{"code":40001}`＝WrongBundleId；帶 `X-Bundle-Id: com.devsisters.ck` header→`40002`＝WrongClientApiKey。ResponseCode enum 在 dump.cs:2999556 附近（40001=WrongBundleId、40002=WrongClientApiKey、49101=InvalidAppVersion…）。
- 請求體＝MetadataRequest DTO（9 欄）：app_version/device_id/device_type/fallback_country_code/language/mid/store/terms_postponed/version_compatibility_key。回應含 **resource_endpoints(List)+resource_hash**＝CDN 清單。
- header 組（C# stringliteral 0xF58A370 區）：X-API-Key、X-Anonymous-Id、X-App-Build、X-App-Installed-Id、X-App-Version、X-Bundle-Id、X-Devsisters-Id、X-Env、X-Fallback-Country-Code、X-Location-Country、X-Os-Name、X-Os-Version、X-Platform、X-SDK-Version、X-Store、X-Timezone。
- 同 host `/v4/challenge` 也存在（同樣要 key）；`/v1/route`（GatewayRequest{app_version,device_id,device_type,mid}→GatewayResponse{env,infra,remote,oven_endpoints{account,billing,ingame,logging}}）404（在別的 base）。
- devsisters 服務網域：account/ingame/logging/billing-server-public.{prod,stg,sandbox}.devsisters.{cloud,systems}（唯 *.prod.devsisters.cloud 有真路由，其餘 istio wildcard 404）；cs-devplay.devsisters.com 已變 Zendesk。
- Firebase：API key AIzaSyBle2j5bWNdDNTfP21Zl8X6Cd3L8RXzmY、app 1:961923755356:android:ea45ca741ae012d2；Installations 註冊成功（fid+token 可拿）但遊戲**不用 Firebase RC**（RemoteConfigData 是 DevPlay 自家 metadata 欄位）。

**保護層全貌（靜態死路證明）**：
- Kotlin DevPlay SDK：DexGuard 程式碼虛擬化（`Lec/p;->r(I,Object[])`）＋抽象 hub（`Lec/a;->bh(I)` 無 code，由 VM 分派）＋字串加密（`Ltn/t;->a()`→const int→decryptor 鏈→NOCODE 死胡同）。7.9.102/7.10.002/cwc(3.7.102) 三樣本同牆。
- libunity.so 被 AppSealing 改包（assets/appsecurity/0/*、SSPL magic 檔）；遊戲**擋模擬器**（用戶證實）。
- C# apiKey：DevsistersConfig cctor 不含 literal（值由 Kotlin JNI 注入 runtime）→ global-metadata 明文表裡也沒有可直接指認的 key 值。已試 10 hex32+3 UUID 候選全 40002。
- il2cpp v31：module metadataUsages 全空（無 usage 表）；literal 載入＝cell(.data) 直接放 literal slot VA（0xF551324+4*i），Il2CppDumper 反射（Il2CppDumper.dll + dotnet10 roll-forward 可跑，CodeReg=0xec79618 MetaReg=0xefc3548）但 metadataUsages map 為 null。
- 樣本（2026-10-24 磁碟清理後現況）：**原始安裝包全刪**（dl/ 的 7.10.002 XAPK、cwc.xapk、gb.xapk、ck_38302_base.apk 皆已刪，可從 APKPure/APKMirror 重抓——APKMirror 舊版下載流程已驗證：瀏覽器過閘→download.php?key= 直鏈→r2.cloudflarestorage.com）；僅存小型殘留＝v710/（7.10.002 dex＋resources.arsc＋manifest＋appsecurity，71M）、gb/dex（67M）、cwc/dex（69M）、old383/（3.8.302 的 libil2cpp.so 143M＋global-metadata＋dex，舊版考古用）。ck-decode/ 21G→11G。**/tmp 禁用**（[[user-tmpfs-ban]]）。
- 磁碟空間（2026-10-24）：/home 92% 滿（40G free）。已刪 ck-assets/ 的 Extracted-ipa 7.3G、Extracted 3.7G、versions 2.3G、_work 1.2G＋ck-downloader/archive 6.8G（舊 iOS 版本歷史，用戶核可「全刪」）。隱藏大戶：**~/.zcode/cli/rollout 22.2G＝會話 transcript**（10/2–10/8 舊會話 ~18.5G 已提議刪除待用戶確認：`find ~/.zcode/cli/rollout -name 'model-io-*.jsonl' ! -newermt 2026-10-09 -delete`）、.local/share/winpodx 12.6G、Steam 9.8G、waydroid 6.5G；zcode 程序掛 6GB deleted-open fd（重開會話才釋放）。用戶用 timeshift+btrfs 快照（刪檔若被快照引用未必立即釋放——此點尚未回答用戶）。

**殘餘唯一關卡**：X-API-Key 值。已排除：hex32×10/UUID×3 候選、both-set（2022∩2026 字面值交集）1546 過濾後無純 alnum 金鑰形（key 可能含 '=' 或已輪替）。⚠️**X-API-Key 這個 header 名本身未經證實**（僅 C# literal 存在），一切值猜測都建立在未驗證假設上——實機抓包可一次驗證。
**fork 輪新增排除（2026-10-25）**：7.9 dec.so 追鏈證實 `DevsistersConfig..cctor`（正確 RVA=**0x5C54070**，先前 0x5C54978 抓錯類別）是介面呼叫讀 runtime 設定物件型（blx vtable +0xc0/c8/d0）→ 7.9/7.10 apiKey 只在 Kotlin VM；cell 0xf1c21f8→0xf4ac8ac→0x2003aaXX＝懶刟化值（超出檔案），唯部分 cell 靜態預解（X-API-Key 的 0xf23e298→0xF58A370）；set/get_apiKey 無 BL xref（inline）；emu_cctor.py 模擬骨架可用但懶 cell 無法靜態解。3.8.302 驗屍：accessor 位 80% 零化＋投票平坦＝**非 7.9 原地 32 週期 XOR 家族**，密文集中 0x2000000 高熵塊（AppSealing 原生層）→ 7.9 工具鏈不可轉用，硬解＝逆 2022 libunity.so unpacker（數天級）。
**解法排序**：(1) 用戶實機 PCAPdroid/HttpCanary 抓一次首啟（全解：key+header 名驗證+CDN URLs）；(2) 逆 2022 原生 unpacker（最後手段，舊 key 可能已輪替）。拿到後：metadata 回應→resource_endpoints→GET <cdn>/files/direct-upload/android/<sha1>（路徑格式已從 metadata_plain.bin 證實）→既有解密管線。
**工具沉澱**：ilcd_out/usage_dump/＝Il2CppDumper.dll 反射工具（dotnet roll-forward Major，Elf ctor 需 ReadWrite stream）；APKMirror 舊版下載可經瀏覽器（IAB）過閘取得 download.php?key 直鏈（已示範 3.8.302 base APK 1.16GB）。
