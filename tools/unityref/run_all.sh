#!/usr/bin/env bash
# run_all.sh — Unity 直譯器全套回歸（純 node，無 Electron）
#
# 用法：bash tools/unityref/run_all.sh
# 任何一支失敗就 exit 1（最後印出 summary）。
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PREP="${PREP:-$HOME/BA-Agent-Output39/data/prep}"
cd "$ROOT" || exit 1
fail=0
run() {
  local name="$1"; shift
  if "$@" > "$PREP/_run_$name.log" 2>&1; then
    echo "PASS $name"
  else
    echo "FAIL $name (log: $PREP/_run_$name.log)"
    tail -5 "$PREP/_run_$name.log"
    fail=1
  fi
}
run interp_diff node tests/interp_diff_test.mjs
run interp_motion node tests/interp_motion_block_test.mjs
run interp_shape node tests/interp_shape_block_test.mjs
run interp_smoke node tests/interp_sim_smoke_test.mjs
run interp_subemitter node tests/interp_subemitter_test.mjs
run drag_writeback node tests/drag_writeback_test.mjs
run burst_edge node tests/burst_edge_test.mjs
run uv_frame_wrap node tests/uv_frame_wrap_test.mjs
run particle_sort_mode node tests/particle_sort_mode_test.mjs
run interp_steady node tests/interp_steady_scan.mjs
run questions node tests/questions_selftest.mjs --lobbies=all --out="$PREP/questions_all.jsonl"
run mutation node tests/mutation_harness.mjs
echo "--- summary ---"
for f in interp_diff interp_motion interp_shape interp_smoke interp_subemitter drag_writeback burst_edge uv_frame_wrap particle_sort_mode interp_steady questions mutation; do
  echo "$f: $(head -1 "$PREP/_run_$f.log" 2>/dev/null)"
done
exit "$fail"
