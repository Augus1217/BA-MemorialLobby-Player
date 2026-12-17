#!/usr/bin/env bash
# trace_batch.sh — 逐廳跑逐粒子 trace＋對照（一次一個 Electron）
#
# 用法：bash tests/trace_batch.sh ch0184_home hanako_home kayoko_home yuuka_home
# 環境：OUTDIR（預設 ~/BA-Agent-Output39/data/prep）、WAIT_S/SETTLE_S/DURATION_S/FPS。
# 每廳跑完都 pkill -x electron 並用 pgrep -a electron 驗證歸零；log 全寫 OUTDIR。
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUTDIR="${OUTDIR:-$HOME/BA-Agent-Output39/data/prep}"
WAIT_S="${WAIT_S:-25}"
SETTLE_S="${SETTLE_S:-6}"
DURATION_S="${DURATION_S:-4}"
FPS="${FPS:-20}"
mkdir -p "$OUTDIR"
for hall in "$@"; do
  echo "=== $hall ==="
  ( cd "$ROOT" && DISPLAY="${DISPLAY:-:0}" LOBBY="$hall" OUT="$OUTDIR/trace_$hall.json" \
      WAIT_S="$WAIT_S" SETTLE_S="$SETTLE_S" DURATION_S="$DURATION_S" FPS="$FPS" \
      npx electron tests/particle_trace_probe_main.js ) > "$OUTDIR/trace_$hall.log" 2>&1
  rc=$?
  pkill -x electron 2>/dev/null
  sleep 1
  if pgrep -a electron >/dev/null; then
    echo "WARN: electron still running after $hall"
    pgrep -a electron | head -5
  fi
  echo "probe rc=$rc"
  if [ -s "$OUTDIR/trace_$hall.json" ]; then
    ( cd "$ROOT" && node tests/interp_trace_compare.mjs \
        --trace="$OUTDIR/trace_$hall.json" --lobby="$hall" ) \
      > "$OUTDIR/trace_$hall.compare.log" 2>&1
    echo "compare rc=$?"
    head -4 "$OUTDIR/trace_$hall.compare.log"
  else
    echo "no trace json — see $OUTDIR/trace_$hall.log"
    tail -5 "$OUTDIR/trace_$hall.log"
  fi
done
