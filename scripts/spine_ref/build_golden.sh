#!/usr/bin/env bash
# 工單 15 收穫落地 — 用獨立參考實作重建 spine golden 向量。
#
# 這支是「期望值」的產生器：Python 從 .skel 獨立解析＋取樣，不 import spine-pixi。
# 產物寫進 private Assets repo 的 testdata/spine_golden/（遊戲衍生資料，不進 public Player repo）。
#
# 用法：
#   bash scripts/spine_ref/build_golden.sh                 # 重建 5 廳 × Idle_01 × t=0,2
#   bash scripts/spine_ref/build_golden.sh --lobby hanako_home
#   bash scripts/spine_ref/build_golden.sh --out /path/to/golden
#
# 中間檔（skel_parsed/atlas）寫 ~/.cache/ba-probe/spine_ref_work/，不放 /tmp（tmpfs）、不放 repo。
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
REF="$ROOT/scripts/spine_ref"
ASSETS="$(cd "$ROOT/../BA-MemorialLobby-Assets" && pwd)"
OUT="$ASSETS/testdata/spine_golden"
CENSUS="$ASSETS/testdata/spine_census"
WORK="${BA_SPINE_REF_WORK:-$HOME/.cache/ba-probe/spine_ref_work}"
CLIP="${BA_SPINE_CLIP:-Idle_01}"
TS="${BA_SPINE_TS:-0 2.0}"
LOBBY_FILTER=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --lobby) LOBBY_FILTER="$2"; shift 2;;
    --out) OUT="$2"; shift 2;;
    --clip) CLIP="$2"; shift 2;;
    --times) TS="$2"; shift 2;;
    *) echo "未知參數 $1" >&2; exit 2;;
  esac
done

mkdir -p "$OUT" "$WORK"

# golden 的五廳（使用者三廳＋兩個 MX／physics 樣本）
LOBBY_KEYS=(hanako_home kayoko_home yuuka_home ch0259_home ch0347_home)
# key → assets/spine 目錄名
dir_of() {
  case "$1" in
    hanako_home) echo Hanako_home;;
    kayoko_home) echo Kayoko_home;;
    yuuka_home) echo Yuuka_home;;
    ch0259_home) echo CH0259_home;;
    ch0347_home) echo CH0347_home;;
    *) echo "";;
  esac
}

fail=0
for key in "${LOBBY_KEYS[@]}"; do
  [[ -n "$LOBBY_FILTER" && "$key" != "$LOBBY_FILTER" ]] && continue
  dir="$(dir_of "$key")"
  skel_dir="$ROOT/assets/spine/$dir"
  skel="$(ls "$skel_dir"/*.skel 2>/dev/null | head -1)"
  atlas="${skel%.skel}.atlas"
  census="$CENSUS/$key.json"
  if [[ -z "$skel" || ! -f "$atlas" ]]; then
    echo "SKIP $key：缺 .skel/.atlas（$skel_dir）" >&2; fail=1; continue
  fi
  if [[ ! -f "$census" ]]; then
    echo "SKIP $key：缺 census（$census）" >&2; fail=1; continue
  fi

  parsed="$WORK/$key.skel.json"
  atlasj="$WORK/$key.atlas.json"
  echo "[$key] parse .skel → $parsed"
  python3 -I "$REF/skel_parser.py" "$skel" "$parsed" >/dev/null || { echo "  parse 失敗" >&2; fail=1; continue; }
  echo "[$key] parse .atlas → $atlasj"
  python3 -I "$REF/atlas_parser.py" "$atlas" "$atlasj" >/dev/null || { echo "  atlas 失敗" >&2; fail=1; continue; }

  for t in $TS; do
    out="$OUT/${key}_${CLIP}_t${t}.json"
    echo "[$key] vertex_eval $CLIP t=$t → $out"
    python3 -I "$REF/vertex_eval.py" "$parsed" "$atlasj" "$census" "$CLIP" "$t" "$out" >/dev/null \
      || { echo "  vertex_eval 失敗" >&2; fail=1; continue; }
  done
done

if [[ $fail -eq 0 ]]; then
  echo "OK：golden 重建完成 → $OUT"
else
  echo "WARN：有廳重建失敗（見上）" >&2
fi
exit $fail
