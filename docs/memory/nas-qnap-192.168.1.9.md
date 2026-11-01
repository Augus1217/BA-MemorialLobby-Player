---
name: nas-qnap-192.168.1.9
description: Augus 的 NAS（QNAP，192.168.1.9）連線方式與權限限制：只能走 SMB，SSH/QTS 網頁不接受同一組帳密
metadata:
  node_type: memory
  type: project
  originSessionId: sess_fabe5d09-aee6-4cb1-a900-aff5e9034aed
---

家裡 NAS 是 **QNAP**（QTS，SMB1 停用，OpenSSH 7.6），`192.168.1.9`。SMB 分享 `//192.168.1.9/augus`
對應使用者 `augus`，SMB 密碼 `1217`。其他分享（ai / Public / Download / Multimedia / Web）匿名連線被拒。

**關鍵限制**：`augus/1217` **只對 SMB 有效** —— SSH（22）回 `Permission denied (publickey,password,keyboard-interactive)`，
`admin/1217` 也不行；QTS 網頁 `authLogin.cgi`（8080）回 `authPassed=0`。所以**無法在 NAS 上執行指令／解壓**，
「在 NAS 上完成」的需求實際上要嘛要 QNAP admin 帳密，要嘛用 File Station 手動操作。

**Why:** 用戶曾要求「盡量在 NAS 上完成」；實際試過 SSH、QTS 網頁、rsync 模組全部失敗，只有 SMB 通。
**How to apply:** 之後要動 NAS 檔案時，先確認是否只需要 SMB（下載很夠用）；若需要在 NAS 本地跑指令，
直接說明限制並請用戶提供 admin 帳密或改用 File Station，不要重複試 `augus` 的 SSH。

工具細節（單次 session 內實測過、可重現）：
- `smbclient //192.168.1.9/augus -U 'augus%1217' -c 'ls'` 可列目錄／`get` 下載。
- 平行下載三檔實測約 **30 MB/s 總計**（單檔 ~12 MB/s）。
- `gio mount smb://` 與 `curl smb://` 都失敗（缺 smb backend / curl 在連上 445 後中斷），只有 smbclient 穩。

相關：[[rar5-multivolume-not-split]]
