#!/usr/bin/env bash
# 把 ZCode 記憶（兩個 project 目錄）鏡像到本 repo 的 docs/memory/。
#
# 為什麼：ZCode 的記憶存在 ~/.zcode/cli/memories/projects/<projectId>/memory/，
# 那是【使用者層】路徑——換 session/換 agent（Freebuff、Claude、Cursor…）不一定讀得到。
# 本 repo 的 AGENTS.md ＋ docs/memory/ 才是任何 agent 都讀得到的入口。
#
# 方向：ZCode 目錄 = 使用者記憶的【來源】；docs/memory = 【唯讀鏡像】。
#       要寫新記憶 → 先寫回 ZCode（來源），再跑本腳本重拷。不要只改鏡像。
#
# 用法：bash scripts/sync_memory.sh
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC_ROOT="$HOME/.zcode/cli/memories/projects"
DEST="$REPO/docs/memory"

DEF="$SRC_ROOT/default-ecb6ae0cbb27cc57/memory"
DRAFT="$SRC_ROOT/draft-926e95c9-3b61-4920-b038-4e34931f39f4-9d54dc603d8f1d3c/memory"

[ -d "$DEF" ]   || { echo "找不到 default 記憶目錄：$DEF" >&2; exit 1; }
mkdir -p "$DEST"

copied=0
for f in "$DEF"/*.md "$DRAFT"/*.md; do
  [ -e "$f" ] || continue
  base="$(basename "$f")"
  case "$base" in
    MEMORY.md)
      # 兩份索引各自改名前綴，避免互相覆蓋
      if [ "$(dirname "$f")" = "$DEF" ]; then out="MEMORY-default.md"; else out="MEMORY-draft.md"; fi
      ;;
    *) out="$base" ;;
  esac
  cp -f "$f" "$DEST/$out"
  copied=$((copied + 1))
done

echo "已鏡像 $copied 個檔案 → $DEST"
ls -1 "$DEST" | sed 's/^/  /'
echo
echo "提醒：鏡像是唯讀副本；改記憶請改 ZCode 目錄（來源）後重跑本腳本。"
