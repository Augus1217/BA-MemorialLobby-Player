#!/usr/bin/env bash
# WO35 intro 逐點擷取：每個時間點各開一次 Electron（一次一實例，遵守 16 GiB 規則）。
# 用法：bash scripts/wo35_intro_capture_all.sh [OUT] [TIMES_CSV]
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${1:-/home/augus/BA-Agent-Output35/testdata/wo35_visual/ours_intro}"
TIMES="${2:-1,3,5,8,11,14}"
mkdir -p "$OUT"
IFS=',' read -ra TS <<< "$TIMES"
for t in "${TS[@]}"; do
  echo "=== T=$t ==="
  OUT="$OUT" LOBBY=Hanako_home T="$t" W=1920 H=1046 HUD=0 MAX_WAIT_S=75 \
    timeout 120 xvfb-run -a npx electron "$ROOT/tests/wo35_intro_capture.cjs" 2>&1 \
    | grep -E "\[intro-cap\]|FATAL" || true
  # 一次一實例：跑完歸零才換下一點
  pkill -x electron 2>/dev/null || true
  for i in $(seq 1 10); do pgrep -x electron >/dev/null || break; sleep 1; done
  if pgrep -x electron >/dev/null; then echo "[WARN] electron 未歸零，中止"; exit 1; fi
done
echo "=== done: $(ls "$OUT"/intro_*.png 2>/dev/null | wc -l) 幀 ==="
