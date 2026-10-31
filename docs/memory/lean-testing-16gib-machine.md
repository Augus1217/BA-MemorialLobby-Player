---
name: lean-testing-16gib-machine
description: 用戶機器只有 16GiB RAM——測試必須單實例、逐次驗證清理，曾因我開多個 Electron 測試視窗導致 OOM 當機
metadata:
  node_type: memory
  type: feedback
  originSessionId: sess_00792ec1-efd1-4610-baa7-4d4a7d709b89
---

用戶的機器只有 16 GiB 記憶體。2026-09-30 我在 BA MemorialLobby 除錯時連續開了十幾個 Electron 測試視窗（各含 GPU process、2048×2048 貼圖）、清理只用 `pkill` 且不驗證，結果 OOM killer 把桌面環境都差點殺了，用戶被迫 reboot，所有測試行程消失。

**Why**：每個 Electron 實例數百 MB；`pkill` 後 helper/孤兒 process 會殘留，`pkill -f <pattern>` 還會誤殺自己的 shell。重負傾分析（numpy 大陣列、UnityPy dump）再疊上去就爆。

**How to apply**：
- Electron/瀏覽器測試**一次只跑一個實例**，跑完 `pkill -x electron` 後必須 `pgrep -a electron` 驗證歸零才算結束。
- 需要「重新載入重測」時，在同一個實例裡用 CDP `Page.reload`，不要重開新實例。
- 重負傾分析（numpy/UnityPy）與長跑測試**錯開**，不要同時壓在機器上。
- 背景行程（`&`）一律記 PID、結束時按 PID 殺並驗證；少用寬鬆的 `pkill -f`。
- 開多張截圖/大圖前先想想記憶體；能縮圖就不要全幅 float64。
- **/tmp 是 7.7G tmpfs**：批次巡檢（interact_batch.sh）每廳 Electron userData ~140MB，跑幾十廳就灌爆（ENOSPC 中途炸、寫檔失敗）——批次腳本必須逐廳 `rm -rf /tmp/bq/ud-interact-<lobby>`（已加）；接手前人巡檢時清舊 ud 目錄要保留最新（進行中）那個。
- **OOM killer 會連坐背景工作**：殺掉 numpy 記分腳本的同一波 OOM 也靜默殺死了 nohup 的批次巡檢 driver——任何 OOM 事件後要查背景工作的日誌時間戳確認還活著。
- **numpy 全頁貼圖快取會爆**：2048² RGBA float32 = 64MB/頁，數百頁的全量快取直接 OOM——改用 PIL Image LRU（uint8 解碼一次 ~16MB/頁、上限 ~6 頁）＋逐 region `crop()` 小塊再 `np.asarray`。

相關：[[ba-memorial-lobby-brightness-quest]]
