---
name: user-tmpfs-ban
description: 禁止把解包/暫存資料放 /tmp（會吃記憶體且易被清），且逆向前須確認樣本為最新版本
metadata:
  node_type: memory
  type: feedback
  originSessionId: sess_540ace35-1802-4d03-bd84-37522e09b979
---

用戶指示（2026-10-24，於 [[crk-xapk-decode-project]] CDN 滲透輪）：「以後資料別存 /tmp，會吃記憶體，還容易被清。然後請確保你所解的 APK 是最新版本，不然可能會失效。」

**Why:** 本機 /tmp 疑為 tmpfs（佔 RAM，曾連動 OOM Killer 事件），且會被定期清除（同一輪內 /tmp/ck_main.apk 兩度消失）。舊版 APK 拿到的端點/協議可能已被伺服器淘汰（例：cs-devplay.devsisters.com 已變 Zendesk 客服站）。

**How to apply:** 解包、probe 輸出、暫存檔一律放 workspace 持久目錄（如 ck-decode/ 下子目錄）；開始對線上服務偽裝請求前，先以 WebSearch/商店頁確認客戶端最新版本號，必要時先升級樣本再逆。
