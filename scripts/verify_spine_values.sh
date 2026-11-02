#!/usr/bin/env bash
# 工單 15 收穫落地 — 一鍵驗「值」（L3：獨立參考實作 vs 我們的 runtime）。
#
# 跑三件事：
#   1. golden 對 runtime 清跑（應 exit 0；已知 float 噪聲走 allowlist，不是放寬容差）
#   2. sabotage 自證（故意改壞 golden，應 exit 1 —— 證明閘真的會抓錯）
#   3. （可選）解析器逐動畫 bounds 對帳（27 廳，Python vs runtime byte-exact）
#
# 用法：
#   bash scripts/verify_spine_values.sh              # 1+2
#   bash scripts/verify_spine_values.sh --bounds     # 1+2+3
#   bash scripts/verify_spine_values.sh --rebuild    # 先重建 golden 再驗（改過 vertex_eval 後）
#
# 紀律：純 Node/Python，不啟 Electron；一次一程序；中間檔在 ~/.cache/ba-probe。
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT" || exit 2

DO_BOUNDS=0
DO_REBUILD=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --bounds) DO_BOUNDS=1; shift;;
    --rebuild) DO_REBUILD=1; shift;;
    *) echo "未知參數 $1" >&2; exit 2;;
  esac
done

rc=0

if [[ $DO_REBUILD -eq 1 ]]; then
  echo "=== 0. 重建 golden（獨立參考實作）==="
  bash scripts/spine_ref/build_golden.sh || rc=1
  echo
fi

echo "=== 1. golden 對 runtime（清跑，應 PASS）==="
node tests/spine_value_golden_test.mjs
clean=$?
[[ $clean -ne 0 ]] && rc=1
echo

echo "=== 2. sabotage 自證（應 FAIL）==="
node tests/spine_value_golden_test.mjs --sabotage G2L >/dev/null 2>&1
sab=$?
if [[ $sab -eq 0 ]]; then
  echo "FAIL：sabotage 竟然 PASS —— 閘失去抓錯能力" >&2
  rc=1
else
  echo "OK：sabotage 如預期 FAIL（exit=$sab）"
fi
echo

if [[ $DO_BOUNDS -eq 1 ]]; then
  echo "=== 3. 解析器 bounds 對帳（27 廳）==="
  BA15_OUT="${BA15_OUT:-$HOME/.cache/ba-probe/spine_anim_bounds.json}" \
    python3 -I scripts/spine_ref/compare_anim_bounds.py | tail -3
  bounds=${PIPESTATUS[0]}
  [[ $bounds -ne 0 ]] && rc=1
  echo
fi

if [[ $rc -eq 0 ]]; then
  echo "==== verify_spine_values：全綠 ===="
else
  echo "==== verify_spine_values：有失敗 ====" >&2
fi
exit $rc
