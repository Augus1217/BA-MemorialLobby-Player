// align_mesh_flag_test.mjs — alignMesh=1 opt-in A/B 開關回歸探針（2026-12-17 R6）
//
// 背景：renderMode=4(Mesh)＋renderer.alignment=2(Local) 186 顆。R6 PROVEN：分派器 0xaa6fec
// Path A 讀 alignment（ctx+0x484=param+0x24）→ alignment=2 選 Local builder 0xaab300（發射器
// 基底）；面內 roll 的資料等價量＝atan2(vAxes[0])（與既有 ALIGN_ROLL 95/95 差≤10°）。
// 最終頂點寫入仍 UNRESOLVED → 只做 opt-in `?alignMesh=1`（預設關，A/B 用）。
//
// 驗證：
//  1) 預設（flag 關）→ anchorRoll = 0（無 ALIGN_ROLL 條目時）——零回歸
//  2) alignMesh=1 → anchorRoll = atan2(vAxes[0][1], vAxes[0][0])
//  3) anchorRoll=off 蓋過 alignMesh=1
//  4) ALIGN_ROLL 有條目 → 用查表值、不重複加
//  5) 非 mesh / alignment≠2 → flag 開也不加
//  6) 資料：alignment=2 & renderMode=4 恰 186 顆；其中 |atan2(vAxes[0])|>1° ≥97 顆
//  7) app.js 有 ALIGN_MESH_ON 且預設關（regex 要求 alignMesh=1）
//
// 執行：cd ~/BA-MemorialLobby-Player && node tests/align_mesh_flag_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const DATA = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));
const ALIGN_ROLL = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/alignment_roll.json'), 'utf8'));

let pass = 0;
function check(cond, msg, detail) {
  assert.ok(cond, `${msg}\n  ${detail}`);
  pass++;
  console.log(`  PASS ${msg} — ${detail}`);
}

// 抽 anchorRoll 表達式
const m = src.match(/anchorRoll: \(([\s\S]*?)\),\n\s+\/\/ custom data 曲線/);
assert.ok(m, '找不到 anchorRoll 表達式');
const anchorExpr = new Function('ANCHOR_ROLL_OFF', 'ALIGN_ROLL', 'ALIGN_MESH_ON', 'd',
  `return (${m[1]});`);
const evalRoll = (d, { off = false, mesh = false } = {}) => anchorExpr(off, ALIGN_ROLL, mesh, d);
const near = (a, b, tol = 1e-12) => Math.abs(a - b) <= tol;

const meshDef = (pid, vAxes, extra = {}) => ({
  path_id: pid, renderMode: 4, renderer: { alignment: 2 }, vAxes, ...extra,
});

// 1) 預設關
{
  const d = meshDef('__synth_a', [[0, 1, 0], [-1, 0, 0], [0, 0, 1]]);
  const r = evalRoll(d, { mesh: false });
  check(r === 0, '預設（alignMesh 關）→ anchorRoll 0', String(r));
}
// 2) flag 開 → atan2(vAxes[0])
{
  const d = meshDef('__synth_b', [[0, 1, 0], [-1, 0, 0], [0, 0, 1]]);
  const r = evalRoll(d, { mesh: true });
  check(near(r, Math.atan2(1, 0)), 'alignMesh=1 → atan2(vAxes[0][1], vAxes[0][0])', String(r));
}
// 3) anchorRoll=off 蓋過
{
  const d = meshDef('__synth_c', [[0, 1, 0], [-1, 0, 0], [0, 0, 1]]);
  const r = evalRoll(d, { off: true, mesh: true });
  check(r === 0, 'anchorRoll=off 蓋過 alignMesh=1', String(r));
}
// 4) ALIGN_ROLL 條目優先
{
  const pid = Object.keys(ALIGN_ROLL)[0];
  const d = meshDef(pid, [[0, 1, 0], [-1, 0, 0], [0, 0, 1]]);
  const r = evalRoll(d, { mesh: true });
  const exp = (ALIGN_ROLL[pid] * Math.PI) / 180;
  check(near(r, exp, 1e-12), 'ALIGN_ROLL 有條目 → 用查表值、不重複加', `${r} vs ${exp}`);
}
// 5) 非 mesh / alignment≠2
{
  const d1 = { path_id: '__synth_d', renderMode: 0, renderer: { alignment: 2 }, vAxes: [[0, 1, 0]] };
  const d2 = { path_id: '__synth_e', renderMode: 4, renderer: { alignment: 0 }, vAxes: [[0, 1, 0]] };
  check(evalRoll(d1, { mesh: true }) === 0 && evalRoll(d2, { mesh: true }) === 0,
    '非 mesh／alignment≠2 → flag 開也不加', 'ok');
}
// 6) 資料
{
  let n = 0, nRoll = 0;
  for (const [lb, h] of Object.entries(DATA)) {
    if (lb === '_meta') continue;
    for (const s of h.systems || []) {
      const r = s.renderer || {};
      if (r.alignment === 2 && s.renderMode === 4) {
        n++;
        const ax = s.vAxes && s.vAxes[0];
        if (ax && Math.abs(Math.atan2(ax[1], ax[0])) > Math.PI / 180) nRoll++;
      }
    }
  }
  check(n === 186, '資料：alignment=2 & renderMode=4 恰 186 顆', `n=${n}`);
  check(nRoll >= 97, '其中 |atan2(vAxes[0])|>1° 至少 97 顆', `nRoll=${nRoll}`);
}
// 7) 原始碼旗標
{
  const ok = /const ALIGN_MESH_ON = \/\(\?:\[&\?#\]\)alignMesh=1\\b\/\.test\(location\.search \+ location\.hash\);/.test(src);
  check(ok, 'app.js 有 ALIGN_MESH_ON（regex 只認 alignMesh=1 → 預設關）', 'ok');
}

console.log(`\nalign_mesh_flag: PASS ${pass} checks`);
