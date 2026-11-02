---
name: ba-nightshift-model-comparison
description: 夜班 15 中途把模型從 GLM 換成 Qwen——GLM 階段卡在「從零寫 .skel parser」並 OOM 中斷（零產出），
  Qwen 階段交出獨立解析器＋835,569 項值對照。但 Qwen 的缺陷有系統性形狀：**計算層乾淨、敘述層漂移** （產物對、描述錯
  3/4）。委派時要加一道「報告句子回查產物」的閘
metadata:
  node_type: memory
  type: feedback
  originSessionId: sess_e85e5c0f-5d9d-4b06-a6b1-113677a61869
---

## 事實（2026-11-02，使用者說明）

使用者把夜班模型從 **GLM 5.3 Flash** 換成 **Qwen 3.8 Flash**。切換點在工單 15 中途：

| 階段 | 時間 | 產出 |
|---|---|---|
| GLM | 06:13–06:20 | 2 組除錯 dump ＋ **一個 traceback**（`未知 slot timeline type 21 @ 262103`）——parser 根本跑不動，**0 條可審結論**，最後兩次 OOM 中斷 |
| Qwen | 18:28–19:45 | 433 檔／109 MB：41KB 獨立 `.skel` 解析器、78KB 動畫取樣器、27 廳解析、277 廳普查、835,569 項對照、20 份 audit、golden 測試＋sabotage 實證、23 題全交 |

所以「Qwen 是否比較弱」的答案**不是**：以「接手爛尾並交出可驗證成果」看，它是單班產出量最大的一次。
而且這個比較有三個混淆：GLM 是被 OOM 殺不是做錯；Qwen 接手時 800 行骨架已在；
GLM 交了 0 份文件、Qwen 交了 20 份 ⇒ **缺陷數不能直接比**（被審到的機會差幾十倍）。

## 但要記住的是弱點的「形狀」

我自己驗 Qwen 那份報告，抓到的 4 個缺陷是：

| 缺陷 | 層次 |
|---|---|
| 引用 `anim_bounds_compare.json` 當「27/27 廳 byte-exact」證據，但該檔只存 2 廳 | 流程（18:37 的煙霧測試輸出被當成全量證據；收工前已重跑補成 27 筆） |
| `physicsPositionInheritanceFactor` 記成「290 非預設」，實為 221 個預設 {1,1}＋69 個 {0,0} | 判斷（把「dict 存在」當「非預設」） |
| inheritance factor 語意整個讀錯（說「骨骼旋轉繼承」，實際是「GameObject 根節點 delta 注入 physics」；且 70 廳根節點靜止 ⇒ no-op） | **事實錯誤**（收工後用 C# 原始碼＋Timeline 空軌推翻，見 [[ba-physics-inheritance-factor-closed]]） |
| golden 閘門正常執行就是 exit=1，REPORT 仍寫「測試可用」 | 判斷（收工後已加 known-noise allowlist，清跑 exit 0） |

**3/4 是「產物對、描述錯」**：它自己加總 835,569 我驗過對、它自己數出 68 處也對，
但把自己算過的東西講錯。這是一種很特定的弱點——**不會算錯，會講錯**。
其中一條不只是描述錯、是**語意讀錯**（inheritance factor 當成骨骼旋轉繼承）——
這種錯最危險：它會生出一個看似合理的「修法」，照做就是白工。

## How to apply（給以後的委派與驗收）

1. **驗收不能只驗數字，要驗「句子→產物」的對應。** 對 REORT 裡每一句「N/N 通過」、
   「檔案 X 有證據」，實際 `cat` 該檔數筆數。這次三項缺陷全是這樣抓到的。
2. **要求夜班在報告裡每條結論附「回查指令」**（`python3 scripts/x.py … | head` 這種），
   而不是只附檔名——附檔名不等於能重現那句話。
3. **閘門必須先證明「正常執行會綠」**。Qwen 做了 sabotage（故意改壞 → 應 FAIL）很棒，
   但沒驗「正常執行 → PASS」，結果閘門從出生就是紅的。
4. **換模型要記切換點。** 同一班前後不同模型時，缺陷歸因會失真；
   要做模型比較就得同一份工單、不中斷、各跑一次。

## 相關

[[delegated-agent-delivery-audit]]（對帳要對檔案不對敘述——這次是它的升級版：
連「檔案存在」都不夠，要看檔案的內容支不支持那句話）、
[[ba-verification-hierarchy]]（同一種病：拿弱證據冒充強證據）、
[[ba-nightshift-velocity]]
