---
name: rar5-multivolume-not-split
description: Augus 的「part1/part2/part3 合併」需求其實是 RAR5 多卷；解法與本機磁碟吃緊的注意事項
metadata:
  node_type: memory
  type: feedback
  originSessionId: sess_fabe5d09-aee6-4cb1-a900-aff5e9034aed
---

用戶說「把 part1/part2/part3 合在一起」時，這些檔**幾乎都是 RAR5 多卷**（每卷有自己的 `Rar!\x1a\x07\x01\x00`
header，vol 旗標在 offset 0x0F–0x11 依序為 `01 00` / `03 01` / `03 02`），不是單純的切割檔。
「合併」＝**解出卷內檔案**，不是 `cat` 串接（串接會產生無效檔）。

**Why:** `cat` 出來的東西 RAR 無法辨識；正確做法是隻解第一卷一題 `7z x part1.rar`，7z 會自動串接其餘卷。
本機 `unrar` / `bsdtar` 沒安裝，`7z`（26.00）與 `unar` 可用。

**How to apply:** 先用 `smbclient ... tar c - <file> | tar xOf - | head -c 64 | xxd`（或等同方式）讀**每卷前 32 bytes**
判斷是否多卷、有無加密（`7z l` 看 `Encrypted = -`），再決定：下載全部 → `7z x` 第一卷 → 用 `Everything is Ok` 與
CRC 驗收。合成後 `7z l` 檢查中央目錄可讀即可。

**磁碟陷阱**：這台機器只有 16 GiB RAM，根分割區／home 常常已用 85–97%（2026-11-01 時剩 60 GB、解壓後剩 18 GB）。
23 GB 卷 + 21.5 GB 輸出 ≈ 45 GB，**先查 `df -h` 再動手**，並在完成後主動問是否刪除原始 rar 卷。
解出的東西放持久目錄（`~/Downloads/...`），**不可放 `/tmp`**（tmpfs＝RAM，見 AGENTS.md 硬規則 2）。

相關：[[nas-qnap-192.168.1.9]]
