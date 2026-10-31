# docs/memory — ZCode 記憶鏡像（唯讀）

這裡是 **ZCode 記憶的唯讀鏡像**，目的是讓「不讀 `~/.zcode` 的 agent session」（Freebuff、Claude、
Cursor、未來的任何工具）也能拿到跨 session 的專案記憶。**不要在這裡編輯**——重跑腳本會被覆蓋。

| 位置 | 角色 |
|---|---|
| `~/.zcode/cli/memories/projects/<projectId>/memory/` | **來源**（使用者記憶，ZCode 寫入） |
| 本目錄 | **鏡像**（19 檔，由腳本拷貝） |
| `../particles-audit-2026-10-26.md`、`../wallpaper-mode.md`、`../render_mode_ruling.md` … | repo 自己的規格／審計（可自由編輯，這裡才是歸屬） |

兩個 projectId（ZCode 把 BA 的記憶分在兩處，兩邊都鏡像）：

- `default-ecb6ae0cbb27cc57` → `MEMORY-default.md`（亮度企劃、桌布模式、OpenCode 時期、CRK 系列…）
- `draft-926e95c9-…-9d54dc603d8f1d3c` → `MEMORY-draft.md`（特效重建裁定、DoF/白閃、驗證工作方式、專案資料夾…）

（本目錄不含 `~/BA-MemorialLobby-Assets` 的記憶——那個 repo 的記憶在它自己的 `AGENTS.md`。）

## 怎麼更新

```bash
# 1) 寫記憶：改【來源】目錄裡的檔（新增檔就新增，索引 MEMORY.md 記得補一行）
#    ~/.zcode/cli/memories/projects/<projectId>/memory/<name>.md
# 2) 重拷到這裡（19 檔；MEMORY.md 自動改名為 MEMORY-default/draft.md）
bash scripts/sync_memory.sh
```

要寫回 Human 可讀的長篇結論（審計報告、規格）→ 寫在 `docs/` 下的專題文件，**不要**塞進 memory
（memory 是「給下一個 agent 的判斷依據」，不是文件堆）。

## 讀取順序建議

1. repo 根目錄 `AGENTS.md`（入口：規則、指令、目前狀態、檔案地圖）
2. `docs/memory/MEMORY-default.md` → `docs/memory/MEMORY-draft.md`（索引；挑相關的讀全文）
3. 主題文件：`docs/particles-audit-2026-10-26.md`（特效現況）、`docs/wallpaper-mode.md`（桌布模式）、
   `docs/render_mode_ruling.md`（逐廳渲染模式）、`docs/parameter_audit.md`
4. 跨 repo 真值：`~/BA-Agent-Output/docs/game_semantics.md`、`~/BA-Agent-Output2/native/FORMULAS.md`、
   `~/MEMORIAL_LOBBY_SPEC.md`（**舊 spec，結論要獨立重驗再用**）

## 檔案格式

每檔開頭是 YAML frontmatter（`name` / `description` / `metadata.node_type` / `type` / `originSessionId`）
再一段密集中文內文。**`description` 是最重要的欄位**——索引與未來的 agent 大多只讀這一行。
