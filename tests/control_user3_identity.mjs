// 工單 18 T5：使用者三廳（hanako/kayoko/yuuka）在 control 窗合併前後
// particleGate 判定必須 byte-identical（工單 §2 T5：有任何變動＝合併污染）。
// 方法：從 renderer/app.js 抽出真 particleGate（同 particle_gate_test 的注入法），
// 分別餵 pre-merge 備份與現行 activation_windows.json，對三廳全系統在
// t ∈ {0,2,5,10,20,40,∞} 的窗覆蓋判定逐 byte 比對。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const app = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const s = app.indexOf('function particleGate(');
const e = app.indexOf('\nfunction ', s + 1);
const gateSrc = app.slice(s, e);

const { particleGate, setAW, setTW } = new Function(`
  let ACTIVATION_WINDOWS = {};
  let TOGGLE_WINDOWS = {};
  const DSFX_MODE = 'v2';
  const PARTICLE_TEX_BY_MAT = {};
  const NOTEX_OFF = false;
  function dsfxBindingFor() { return { textures: { main: 'tex_a' } }; }
  ${gateSrc}
  return { particleGate,
           setAW: (v) => { ACTIVATION_WINDOWS = v; },
           setTW: (v) => { TOGGLE_WINDOWS = v; } };
`)();

// pre-merge 快照：repo 內 fixture（只留三廳，832B；由 2026-11-04 合併前的
// activation_windows 備份濾出）。yuuka_home 兩邊都沒有鍵＝全系統常開，比對仍有效。
// 可用 argv[2] 指定其他快照（例如 ~/.cache/ba-probe/activation_windows.1793747561.json）。
const pre = JSON.parse(fs.readFileSync(
  process.argv[2] || path.join(root, 'tests/fixtures/activation_windows_user3_pre_merge.json'), 'utf8'));
const post = JSON.parse(fs.readFileSync(
  path.join(root, 'assets/data/activation_windows.json'), 'utf8'));
const lp = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));

let pass = 0;
const ok = (c, m) => { assert(c, m); pass++; };

// tick 端窗覆蓋判定（app.js:12460-12461 同式）：回「此 t 是否在窗內」
const inWin = (actWin, t) => !actWin || actWin.some(([a, b]) => t >= a && (b >= 1e9 ? true : t < b));

for (const lobby of ['hanako_home', 'kayoko_home', 'yuuka_home']) {
  const sysAll = lp[lobby].systems;
  ok(sysAll.length > 0, `${lobby} 應有系統資料`);
  const report = [];
  for (const sys of sysAll) {
    const pid = String(sys.path_id);
    setAW(pre); setTW({});
    const gPre = particleGate(sys, lobby);
    setAW(post);
    const gPost = particleGate(sys, lobby);
    setAW({});
    // gate 三元組（reason/actWin/texName）＋各凍結 t 的窗覆蓋
    const rowPre = JSON.stringify([gPre.reason, gPre.actWin, gPre.texName,
      ...[0, 2, 5, 10, 20, 40, 1e9].map((t) => inWin(gPre.actWin, t))]);
    const rowPost = JSON.stringify([gPost.reason, gPost.actWin, gPost.texName,
      ...[0, 2, 5, 10, 20, 40, 1e9].map((t) => inWin(gPost.actWin, t))]);
    if (rowPre !== rowPost) {
      report.push({ name: sys.name, pid, pre: rowPre, post: rowPost });
    }
  }
  ok(report.length === 0,
    `${lobby}：${sysAll.length} 系統 gate+窗覆蓋 byte-identical（差異 ${report.length}` +
    `${report.length ? '：' + JSON.stringify(report[0]).slice(0, 200) : ''}）`);
  console.log(`  ${lobby}: ${sysAll.length} 系統、7 個凍結 t → 0 差異`);
}

console.log(`control_user3_identity: ${pass} assertions PASS`);
