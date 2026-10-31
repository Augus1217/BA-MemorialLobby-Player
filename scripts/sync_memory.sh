#!/usr/bin/env bash
# 把 ZCode 記憶鏡像到本 repo 的 docs/memory/。
#
# 為什麼：ZCode 的記憶存在 ~/.zcode/cli/memories/projects/<projectId>/memory/，
# 那是【使用者層】路徑——換 session/換 agent（Freebuff、Claude、Cursor…）不一定讀得到。
# 本 repo 的 AGENTS.md ＋ docs/memory/ 才是任何 agent 都讀得到的入口。
#
# 方向：ZCode 目錄 = 使用者記憶的【來源】；docs/memory = 【唯讀鏡像】。
#       要寫新記憶 → 先寫回 ZCode（來源），再跑本腳本重拷。不要只改鏡像。
#
# 2026-10-31 修：舊版把 draft project id 寫死（draft-926e95c9…），但每個 session 的
# draft id 都不同 → 新 session 寫的記憶根本沒被鏡像（repo 的 docs/memory 停在舊檔，
# 2026-10-31 的 7 份新記憶全部缺席）。現在：default ＋所有 draft-*/memory，
# 同名檔以 mtime 最新者為準；索引以 default 與「最新的 draft」各出一份。
#
# 用法：bash scripts/sync_memory.sh
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC_ROOT="$HOME/.zcode/cli/memories/projects"
DEST="$REPO/docs/memory"
DEF="$SRC_ROOT/default-ecb6ae0cbb27cc57/memory"

[ -d "$SRC_ROOT" ] || { echo "找不到記憶根目錄：$SRC_ROOT" >&2; exit 1; }
mkdir -p "$DEST"

copied=0
declare -A chosen   # base name → source path（mtime 最新者）
declare -A fromdef  # base name → 1＝來自 default

shopt -s nullglob
srcs=()
[ -d "$DEF" ] && srcs+=("$DEF")
for d in "$SRC_ROOT"/draft-*/memory; do
  [ -d "$d" ] && srcs+=("$d")
done
[ "${#srcs[@]}" -gt 0 ] || { echo "沒有任何記憶目錄" >&2; exit 1; }

newest_draft=""
for d in "${srcs[@]}"; do
  [ "$d" = "$DEF" ] && continue
  if [ -z "$newest_draft" ] || [ "$d" -nt "$newest_draft" ]; then newest_draft="$d"; fi
done

for d in "${srcs[@]}"; do
  for f in "$d"/*.md; do
    base="$(basename "$f")"
    prev="${chosen[$base]:-}"
    if [ -n "$prev" ] && [ "$prev" -nt "$f" ]; then continue; fi
    if [ "$base" = "MEMORY.md" ]; then
      # 索引只收 default 與最新的 draft（其他 draft 的索引是舊 session 的視角）
      if [ "$d" = "$DEF" ]; then fromdef[$base]=1
      elif [ "$d" = "$newest_draft" ]; then fromdef[$base]=0
      else continue; fi
    fi
    chosen[$base]="$f"
  done
done

for base in "${!chosen[@]}"; do
  out="$base"
  if [ "$base" = "MEMORY.md" ]; then
    if [ "${fromdef[$base]:-0}" = "1" ]; then out="MEMORY-default.md"; else out="MEMORY-draft.md"; fi
  fi
  cp -f "${chosen[$base]}" "$DEST/$out"
  copied=$((copied + 1))
done

echo "已鏡像 $copied 個檔案 → $DEST"
ls -1 "$DEST" | sed 's/^/  /'
echo
echo "提醒：鏡像是唯讀副本；改記憶請改 ZCode 目錄（來源）後重跑本腳本。"
