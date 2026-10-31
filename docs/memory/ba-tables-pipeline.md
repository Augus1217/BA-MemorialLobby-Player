---
name: ba-tables-pipeline
description: BA 官方表格（ExcelDB/LocalizeEtc 等）的取得管線：baad 下載＋baax 解表，與 LocalizeEtc 的 Key 欄位陷阱
metadata:
  node_type: memory
  type: project
  originSessionId: sess_824c3766-a5c9-45fb-8731-c00c4f780ecf
---

BA 的 ExcelDB 表**不在 JP_Bundles_Unzipped bundle 裡**（索引掃過全庫 0 命中）——走 repo 標準管線：`baad download japan --tables --output <dir> --limit 8`（TableBundles，JP 223MB）→ `baax extract table --input ExcelDB.db --output <out> --format json --key <SQLCipher key> --flatbuffers <BA-TG flat>`。key 從 `ba.zmkimu.com/jp`（GL: `/gl`）取；flat 從 `github.com/Deathemonic/BA-TG/releases` 最新 `japan-*/global-*.flat`。

**Why:** 找 LocalizeEtc/記憶大廳名稱這類表時，掃 bundle 是死路；WO11-T3 用此管線 15 分鐘解出 457 張 JP 表＋GL 表（GL 有 NameTw/NameEn）。

**How to apply:**
- LocalizeEtcExcel 的主鍵欄位是 **`Key` 不是 `Id`**（MemoryLobbyDBSchema 的 LocalizeEtcId 對應 Key）。
- **GL 表版本落後 JP**：JP 新廳（如 CH0344–348）GL 沒有 key 或 TW 欄為空字串；zh-TW 無 TW 服工具鏈（baad 僅 global/japan/china）。
- 表 JSON 落在 `<out>/ExcelDB/*Excel.json`；baax 失敗也回 0，要驗產物。provenance 留檔：`~/BA-Agent-Output11/data/provenance_localize/`。相關：[[ba-asset-name-index]]
