---
name: ba-verify-output-not-state
description: 驗收要驗「輸出」不是驗「狀態」——2026-10-31 的實際事故：探針只看 live 顆數，漏掉「粒子活著但完全隱形」的 P0（uTint/uAlpha 沒上傳）；改成 extract.pixels 量亮像素後立刻抓到
metadata:
  node_type: memory
  type: feedback
  originSessionId: sess_06df2086-6ace-4efd-8be0-489266a598c6
---

**事故**：我把 `materialUniforms()` 改成「建構後才掛 uTint/uAlpha」，導致這兩個 uniform
永遠不送 GPU（Pixi 的 `uniformStructures` 建構時固定）→ 所有 DSFX 粒子輸出 0 →
**完全隱形**。而連續好幾輪的探針都 PASS，因為它們只檢查：

- `live` 顆數（JS 陣列長度）
- `DSFX=N` 綁定數（呼叫 `dsfxBindingFor` 的結果）
- console 有沒有錯誤（隱形不會報錯）

**Why**：這三項全是「狀態」，不是「畫面」。渲染管線的失效模式常常是靜默的
（uniform 沒送、sampler 沒綁、混合模式錯），狀態一切正常但螢幕全黑。

**How to apply**：

1. 任何「看得到／看不到」的宣稱，必須有一支**讀像素**的探針：
   `renderer.extract.pixels(layer)` → 統計亮像素比例與 max。
   現成工具：`tests/particle_pixels_probe_main.js`（判準：bright 比例 > 0.1%、max > 80）。
2. 探針要**多次取樣**（粒子有生滅，單次可能剛好空窗）。
3. 看到「狀態正常但畫面不對」時，第一個懷疑 **uniform／sampler 是否真的進了
   GPU 上傳清單**（Pixi：`group.uniformStructures` 的鍵在建構時就固定）。
4. 同理適用於其他「綁定成功 ≠ 有畫面」的地方：材質 slot、混合模式、幾何 index。

相關：[[ba-dsfx-multitex-mesh]]（事故本身與修法）、
[[ba-serialization-vs-runtime-adjudication]]（資料 vs 畫面的裁決）。

## 同一原則用在出貨物（2026-10-31 第二次踩）

v2026.1029.0 的 assets meta 包**真的出貨了只有 1 廳粒子資料的檔**，而且 repo 綠、
CI lint 綠、單元測試全綠——因為所有檢查驗的都是「本機檔案」，不是「使用者拿到的那個 tar」。

**How to apply**：
- 任何「使用者會拿到」的產物，驗收要直接抓那份產物：`scripts/verify_release_meta.py`
  （下載 Worker 上的 meta tar → 檢查必要資料檔齊全 + 粒子覆蓋率）。
- 打包前的門檻要擋在**封包路徑**上，不是只跑在 repo lint：
  `build_assets.py` 在 `tar_pack("meta")` 前呼叫 `check_lobby_coverage.py --min-ratio 0.8`。
- 驗證腳本要先對**壞掉的舊版**跑一次，確認它真的會 FAIL（否則只是另一次「全綠」）。
