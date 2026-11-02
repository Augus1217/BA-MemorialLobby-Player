---
name: delegated-agent-delivery-audit
description: 驗收委派 agent（夜班工單）的交付要拿工單的產出檔名逐一對帳，不能只讀它的 REPORT；工單裡自己的猜測要標成待證，並預期被證據推翻
metadata:
  node_type: memory
  type: feedback
  originSessionId: sess_06df2086-6ace-4efd-8be0-489266a598c6
---

2026-10-31 驗收 BA 夜班工單 7（`~/BA-Agent-Output7/`，15 項任務）得到的兩條做法。

1. **對帳要對檔案，不對敘述。** 該班交了 A1–A7、B1、B5、C1、C2、D1、D3，
   但 B2（sortingFudge/sortMode）、B3（alignment）、B4（trail 幾何）、D2（tsurugi）
   整條跳過：對應的 `SORT_KEY.md`／`ALIGNMENT.md`／`TRAIL_GEOM.md`／`TSURUGI.md`
   都不存在，**REPORT.md 也完全沒提**。只讀報告會得到「全數完成」的錯誤印象。
   做法：驗收時把工單每項的預期產出檔名列出來逐一 `ls`／`grep`，缺的就記成
   「跳號未做」，並在回報使用者時明講。

2. **工單裡自己的假設要標「待證」，並預期被推翻。** 這輪夜班推翻了工單三條：
   `AlphaBlend_Add` 其實是 premultiplied-over（One/OneMinusSrcAlpha）不是加法；
   `needs_backbuffer` 13/13＝NO；`0x95d424` 是 `__stack_chk_fail` 死路徑而非 mesh
   尺寸關鍵。**Why**：把猜測寫成規格會讓下游照錯方向實作，而且事後沒人回頭查。
   **How to apply**：工單區分「已驗證事實」與「假設（請證偽）」，驗收時優先看
   哪些假設被翻案，翻案結論直接改文件與程式，不要留著舊敘述。

3. **子代理基礎設施在這個環境不可靠，要留主執行緒兜底。** 2026-10-31 派 4 個並行
   稽核 agent，全部回 `Subagent was inactive for 600000ms`（零產出）；改成 2 個再派，
   同樣全滅。**Why**：AGENTS.md 早就寫「concurrency 全陣亡」，這次是實證。
   **How to apply**：①大搜索可以派，但**同一個 turn 內就要準備自己做的路徑**，不要
   等回報；②連兩次逾時就停止重派，直接主執行緒自查（那輪自己查反而抓到「4 個 data
   檔只存在 Player repo、不會出貨」的大問題）；③派 agent 時在 prompt 裡禁止跑
   electron／UnityPy，避免搶 16GiB 機器的資源。

4. **（2026-11-02 追加）對帳要再深一層：不只看「檔案在不在」，要看「檔案的內容支不支持那句話」。**
   夜班 15 的報告寫「逐動畫 27/27 廳 byte-exact，證據＝`logs/anim_bounds_compare.json`」，
   但那個檔案裡只有 **2 廳**（該腳本是最後才 dump JSON，18:37 的煙霧測試跑完就死了，
   之後全跑 27 廳沒存檔）。**Why**：附了檔名會讓讀的人以為已對帳，比沒附更危險——
   它把「沒證據」升級成「看起來有證據」。同班還有兩句更硬的錯：把
   `physicsPositionInheritanceFactor` 的 221 個預設值算成「290 非預設」、
   把一個方向寫反的結論同時寫進前半與後半。
   **How to apply**：①報告裡每一句「N/N 通過」都要實際 `cat` 該檔數筆數；
   ②要求附「回查指令」而不是只附檔名；③閘門類宣稱（「測試可用」）要自己跑一次看 exit code。
   完整案例與模型歸因見 [[ba-nightshift-model-comparison]]。

關聯：[[ba-serialization-vs-runtime-adjudication]]、[[unity-material-particle-serialization-traps]]、
[[ba-heavy-scan-discipline]]、[[ba-nightshift-model-comparison]]。
