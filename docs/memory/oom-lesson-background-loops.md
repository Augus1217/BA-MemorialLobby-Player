---
name: oom-lesson-background-loops
description: 16GiB 機器上，被 Bash 逾時丟背景的重負載迴圈不會自動停——TaskStop 對「逾時轉背景」的任務回 invalid ID
  殺不掉，再開第二輪就雙倍 OOM
metadata:
  node_type: memory
  type: feedback
  originSessionId: sess_0d564726-ad17-4480-885d-c19428a5aadf
---

2026-11-02 夜班 15 兩次 OOM 的根因：`Bash` 呼叫逾時被移到背景後**進程仍在跑**，
`TaskStop` 用回傳的 task ID 停不掉（invalid task ID），此時若再發起新的重負載命令，
兩輪並發（每個 python 解析 ~30–300MB 峰值、loop 又逐廳累積）直接把 16GiB 吃滿。

**Why:** harness 逾時轉背景 ≠ 停止；invalid ID ≠ 任務已結束。

**How to apply:**
1. 重負載迴圈（解析、dump、批次轉檔）一律：前景執行＋小批次（≤8 個/發）＋ `ulimit -v 2000000`
   給單進程上 2GB 上限，寧可單進程死也不要 OOM killer 殺全機。
2. 發下一發**之前**先 `pgrep -a -f <pattern>` 驗證上一發已歸零。
3. 逾時轉背景的任務要停：直接 `pkill -9 -f <pattern>`，不要依賴 TaskStop。
4. 長活背景工作用 `run_in_background: true` 顯式聲明，不要讓它從逾時「意外」背景化。

相關：[[ba-player-16gib-discipline]]（AGENTS.md 硬規則 1 的具體化）。
