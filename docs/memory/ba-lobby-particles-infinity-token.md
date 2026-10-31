---
name: ba-lobby-particles-infinity-token
description: lobby_particles.json 含裸 Infinity token，JS JSON.parse 會炸；讀檔需容忍解析
metadata:
  node_type: memory
  type: reference
  originSessionId: sess_9f9e67be-47d0-49ac-b4c9-68c6fed96b99
---

`~/BA-MemorialLobby-Assets/data/lobby_particles.json`（Python json.dump 產物）內含裸
`Infinity` / `-Infinity` / `NaN` token，瀏覽器/Node 的 `JSON.parse` 直接拋
SyntaxError。2026-10-31 夜班 8 在 `BA-Agent-Output8/scripts/probe_cd_time.js` 已寫好
容忍解析（replace 成 `1e999`/`null` 再 parse），任何要吃這份 dump 的 JS 工具都要沿用。

**Why:** 白班寫測試（mjs）最常踩——錯誤訊息會把整份 21MB JSON 印出來，極難定位。
**How to apply:** JS 讀 lobby_particles.json 一律走 `loadJsonLoose()` 式前處理；
Python 端 `json.load` 無此問題。相關 [[workorder8-outcomes]]。
