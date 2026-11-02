---
name: repo-has-user-wip-stash
description: BA-MemorialLobby-Player 的 stash 區有用戶長期 WIP，做「壞版本驗證」時禁用 git stash，改用 git show main: + 假 root
metadata:
  type: feedback
---

`~/BA-MemorialLobby-Player` 的 stash 區存有用戶的長期 WIP（`stash@{0}: On main: brightness-quest WIP: linear/premul/additive experiments + probes (2026-10-01)`）。2026-11-02 夜班 14 做回歸測試驗證時 `git stash pop` 把它撞進工作區造成 merge conflict（stash 因衝突被保留、app.js 已恢復，無損失，但差點弄亂用戶 WIP）。

**Why:** 工單硬規則 5「用戶會平行動 repo」不只指工作區未提交檔案，也包括 stash 區、分支、tag。`git stash push/pop` 會動到全域 stash 棧。

**How to apply:** 要對「改壞/舊版本」跑測試驗證 FAIL 時：`git show <ref>:<file>` 輸出到 workspace 持久目錄的假 root（symlink node_modules 與相鄰 repo），對假 root 跑測試。操作前先 `git stash list`；絕不對非自己建立的 stash 做 pop/apply/drop。
