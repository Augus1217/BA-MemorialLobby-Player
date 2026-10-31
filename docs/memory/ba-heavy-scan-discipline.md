---
name: ba-heavy-scan-discipline
description: 掃描 JP bundle 的紀律（2026-10-31 實際 OOM 事故）——UnityPy
  逐包掃描必須有界（索引／上限／一次一包）；**更正：m_Externals 雖被剝掉，但依賴圖可用
  m_Dependencies＋CAB 目錄重建（已做成 bundle_index.json），不必再暴力掃描**；探針 userData
  不可放 /tmp（tmpfs＝RAM）
metadata:
  node_type: memory
  type: feedback
  originSessionId: sess_06df2086-6ace-4efd-8be0-489266a598c6
---

**2026-10-31 我把使用者的機器打爆了**：為了補 25 個缺的粒子貼圖，我把 dump 的貼圖
掃描放寬成 4 個新 bundle 家族（etceffects／minigame／cafe-misc／npcs）。迴圈的結束
條件是「所有需要的貼圖都找到」，但**有 2 個永遠找不到** → 迴圈把數千個 bundle 全載過
一遍，每個整包進記憶體 → Linux OOM，ZCode harness 被殺。

## 為什麼會發生（技術根因）

- **bundle 的 `m_Externals` 已被剝掉**（實測 `env.files[...].externals` = 0）→
  PPtr 的 `m_FileID` 無法對到 bundle 名。**（2026-10-31 更正：但不等於沒有捷徑——見下節。）**
- UnityPy `UnityPy.load()` 會把整個 bundle 讀進記憶體；一次掃幾千包＝幾 GB。

## How to apply（硬規則）

1. **任何跨 bundle 掃描都要有界**：`remaining` 不保證會空 → 加 `--limit`、
   每 N 包存一次進度、可中斷續跑。
2. **優先用索引**：像 `mesh_aabb.json` 那樣「先建 path_id→bundle 索引，之後只載命中的包」。
   索引是一次性成本，dump 每天跑只讀索引。
3. **記憶體保護**：`ulimit -v`（如 3GB）、一次一包、用完 `del env` ＋ `gc.collect()`、
   背景執行附進度。
4. **先確認機器沒有別的吃記憶體的東西**（16GiB 機器，ZCode／瀏覽器本身就不小）。
5. 掃描前先算**候選包數量**並報給使用者，讓他知道要燒多久。

## 有用的範圍數字（2026-10-31 實測）

- 全庫 `*textures*` bundle：**3,674** 個。
- 缺的粒子貼圖實際住在：`assets-_mx-npcs-*textures*` **294**、`cafe-misc` **143**、
  `etceffects` **56**、`effectsfreezed` **20**、`minigame` **13** → 合計 **506**（1/7）。
- 一次獨立跑 3,674 包的掃描**可以完成**（約 10–15 分鐘、單進程）；OOM 是發生在
  dump 與其他程式同時跑、且迴圈無上限的情況。

## 更正（同日稍晚）：依賴圖可以重建，暴力掃描正式廢除

`m_Externals` 找不回來（打包剝除、Addressables catalog 不在本機），但每個 bundle 仍有：

- 內部目錄的 **CAB 名**（`env.file.files` → `CAB-<32hex>`）
- AssetBundle 物件的 **`m_Dependencies`**（`cab-<32hex>`，大小寫不同而已）

兩者對起來＝完整 bundle 依賴圖，等效於 m_Externals。工具
`Assets/scripts/build_bundle_index.py` → `build_cache/bundle_index.json`
（26,565 包／33,027 cab／574 秒／記憶體有界，已 gitignore、不進 meta 包）。
dump 之後沿「材質 bundle → deps → 候選 bundle」定向找貼圖，**不再掃描**。

⇒ 通則：**「沒有現成索引」不代表只能暴力掃**；先找「每個單位自帶的識別資訊」
（CAB 名／container 路徑／hash），往往能用一次低成本掃描換到永久索引。

## 另一個資源紀律：不要把東西放 /tmp

使用者原話（2026-10-31）：「東西不要放 tmp，會吃記憶體。」

- `/tmp` 在他們的機器是 **tmpfs＝RAM**，放幾百 MB 就是直接吃掉可用記憶體。
- 根因不只是我暫存檔案：**8 支 Electron 測試夾具把 `userData` 寫死在 `/tmp/bq`**，
  每跑一次探針長 ~250MB。已全部改成 `~/.cache/ba-probe/*`（磁碟）。
- 檢查方式：跑完探針後 `du -sh /tmp/bq` 應為 0。
- 建置產物一律放 repo 內的持久目錄（如 `build_cache/`），並加進 `.gitignore`。

## 相關

- [[ba-asset-distribution]]（發佈鏈與貼圖缺口）、[[ba-dug-not-guessed]]、
  [[ba-dsfx-multitex-mesh]]（依賴圖與貼圖解析的落地細節）。
