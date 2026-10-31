---
name: ba-asset-name-index
description: BA 全庫 bundle 資產名索引的位置、重建指令與 UnityPy peek_name 用法（WO11-T1 交付）
metadata:
  node_type: memory
  type: project
  originSessionId: sess_824c3766-a5c9-45fb-8731-c00c4f780ecf
---

BA 資產名索引（2026-11-01 夜班 WO11-T1 建成）：`~/BA-Agent-Output11/data/asset_index.db`（sqlite，name/bundle 雙索引）＋ `asset_index.json`（95MB，name→bundles，286,247 名）＋ `asset_index.parts/`（原始 JSONL，可 --resume）。

重建：`python3 ~/BA-Agent-Output11/scripts/build_asset_index.py`（peek_name-only、單包逐載、checkpoint 每 2000 包）。實測 26,565 包 555s、0 錯誤；**峰值 RSS 2.7GB**（單一巨型 bundle 的 UnityPy.load 暫態尖峰，其餘 ≤676MB）——16GB 機器上要避開其他重活。

**Why:** 工單 10 因「無資產名→bundle 索引」卡死 GameMain/本地化表查找；此索引是按名字找資產的基礎設施，Output 目錄是每班獨立的，索引檔要引用時先確認還在、不在就重跑（9 分鐘）。

**How to apply:** 查詢用 sqlite（`SELECT bundle FROM assets WHERE name=?`）；MonoScript 類名可直接 `peek_name()` 取得（`MX_monoscripts_2915223372.bundle` 2,478 類），找「某腳本類的序列化實例在哪包」時按 MonoScript path_id 全庫掃 MonoBehaviour typetree（參照 `scan_camera_scripts.py`，562s）。相關：[[ba-tables-pipeline]]、[[ba-camerafovlimiter-finding]]
