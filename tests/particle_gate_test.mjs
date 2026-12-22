// 工單 16 P1/P2 回歸測試：particleGate 的兩個新判準
//   1. PSR m_Enabled=0 → psr-off（Unity：模擬照跑、不渲染）
//   2. playOnAwake=false 且無 activation 窗 → no-auto-play（遊戲載入不啟動）
// 函式直接從 renderer/app.js 抽出，資料用真 dump（assets/data/lobby_particles.json）。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const app = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const s = app.indexOf('function particleGate(');
assert(s > 0, '找不到 particleGate');
const e = app.indexOf('\nfunction ', s + 1);
assert(e > s, '找不到 particleGate 的結尾');
const gateSrc = app.slice(s, e);

// particleGate 依賴的外部符號：用可控 stub 注入（AW 可逐案設定）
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

let pass = 0;
const ok = (c, m) => { assert(c, m); pass++; };
const SYS = (over = {}) => ({
  path_id: '1', goActive: true, ancInactive: false, playOnAwake: true,
  psrEnabled: true, material: { m_PathID: 42 }, tex: 't', intro: false, ...over,
});

// 1. PSR off：即使材質/貼圖都齊、GO active，也必須擋（順序在最前）
setAW({});
ok(particleGate(SYS({ psrEnabled: false }), 'x').reason === 'psr-off', 'PSR off 應判 psr-off');
ok(particleGate(SYS({ psrEnabled: false, goActive: false }), 'x').reason === 'psr-off',
  'PSR off 優先於 inactive 判定');

// 2. playOnAwake=false 且無窗 → no-auto-play
ok(particleGate(SYS({ playOnAwake: false }), 'x').reason === 'no-auto-play',
  'playOnAwake=false 無窗應判 no-auto-play');

// 3. playOnAwake=false 但有 activation 窗 → 交給窗（不得誤擋）
setAW({ x: { 1: [[2, 3]] } });
ok(particleGate(SYS({ playOnAwake: false }), 'x').reason === null,
  '有 activation 窗時 playOnAwake=false 應放行');

// 4. 正常系統不受影響
setAW({});
setTW({});
ok(particleGate(SYS(), 'x').reason === null, '正常系統應放行');

// 4b. spine 事件開關窗（SpineEventToggleObjects）：inactive 但有 toggle 窗 → 放行
setTW({ x: { 1: [['Idle_01', 5, 13.3]] } });
ok(particleGate(SYS({ goActive: false }), 'x').reason === null,
  'inactive 但有 spine 事件開關窗應放行（工單 16 P7）');
ok(particleGate(SYS({ goActive: false }), 'y').reason === 'inactive-no-window',
  '其他廳沒有 toggle 窗，仍應擋');
setTW({});

// 5. 真資料：欄位齊全、數量與工單 16 一致、每一顆都被判 psr-off
const data = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));
const rows = Object.entries(data).flatMap(([k, v]) => (v.systems || []).map((sys) => [k, sys]));
// 2026-11-19：分母 5335→5339＝ch0144_home 的 4 顆 BLK Dust（ControlPlayableAsset
// 外部 prefab，patch_control_prefab_particles.py 補入）。資料真的長大，不是放寬斷言。
// 2026-11-20：分母 5339→5849＝+510＝C04 九廳（ch0252/ch0320/ch0321/ch0322/ch0328/
// ch0368/ch0369/ch0379/ch0380）粒子，從新下載的 ui-uilobbyelement prefab bundle 用
// dump_lobby_particles.py 抽出（69+39+81+34+68+74+40+58+47=510）。九廳 psrEnabled
// 皆 true，off 仍 50。資料真的長大，不是放寬斷言。
ok(rows.length === 5849, `產品系統數應 5849（got ${rows.length}）`);
const missing = rows.filter(([, sys]) => typeof sys.psrEnabled !== 'boolean');
ok(missing.length === 0, `所有系統都要有 psrEnabled（缺 ${missing.length}）`);
const off = rows.filter(([, sys]) => sys.psrEnabled === false);
ok(off.length === 50, `psrEnabled=false 應 50 顆（got ${off.length}）`);
setAW({});
for (const [k, sys] of off) {
  ok(particleGate(sys, k).reason === 'psr-off', `${k}/${sys.name} 應判 psr-off`);
}

// 6. Akari 的 4 顆 rate=1000/s 光柱必須在其中（使用者看得到的那 4 顆）
const akari = off.filter(([k]) => k === 'akari_home').map(([, sys]) => sys.name).sort();
ok(akari.length === 4, `Akari 應 4 顆 PSR off（got ${akari.length}）`);
ok(akari.includes('FX_Light'), 'Akari FX_Light 必須被擋（rate=1000/s 的真幽靈）');

// 7. 工單 18：control 軌窗（T1/T2/T4）——gated PS 有 control 窗要放行、窗外語意不變
{
  const cw = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/control_windows.json'), 'utf8'));
  const src = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/activation_windows_sources.json'), 'utf8'));
  const aw = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/activation_windows.json'), 'utf8'));

  // 7a. fixture：gated PS＋control 窗 → gate 放行（窗語意與 recorded 同一路徑）
  setAW({ x: { 1: [[5, 7.8]] } });
  ok(particleGate(SYS({ goActive: false }), 'x').reason === null,
    'gated＋control 窗應放行（actWin 消費不分來源）');
  setAW({});
  ok(particleGate(SYS({ goActive: false }), 'x').reason === 'inactive-no-window',
    'gated 無窗仍應擋（control 合併不得放寬無窗行為）');
  setAW({});

  // 7b. 真資料：sources 的 control 貢獻＝701 唯一 pid／722 窗條目／48 廳
  // 2026-12-21：資料真的長大（activation_windows_sources.json 同步出貨 meta 2026.1220.1，
  // 併入 C04 九廳的 control 窗：原 345 pid／358 條／39 廳 ＋ 九廳 356 pid／364 條／9 廳
  // ＝701／722／48）——不是放寬斷言。
  const ctl = Object.entries(src.windows).flatMap(([l, pm]) =>
    Object.entries(pm).flatMap(([pid, ws]) =>
      ws.filter((w) => w.sources.some((c) => c.kind === 'control')).map((w) => [l, pid, w])));
  const ctlLobbies = new Set(ctl.map(([l]) => l));
  const ctlPids = new Set(ctl.map(([l, pid]) => `${l}/${pid}`));
  ok(ctl.length === 722, `control 窗條目數應 722（got ${ctl.length}）`);
  ok(ctlPids.size === 701, `control 窗唯一 pid 應 701（got ${ctlPids.size}）`);
  ok(ctlLobbies.size === 48, `control 窗廳數應 48（got ${ctlLobbies.size}）`);

  // 7c. 每個含 control 貢獻的窗都真的在 actwin 裡（T2 落地證據）
  let inAct = 0;
  for (const [l, pid, w] of ctl) {
    const cur = (aw[l] || {})[pid] || [];
    if (cur.some(([a, b]) => Math.abs(a - w.t0) < 0.01 && Math.abs(b - w.t1) < 0.01)) inAct++;
  }
  ok(inAct === ctl.length, `control 窗應全部在 actwin（${inAct}/${ctl.length}）`);

  // 7d. 使用者三廳不得有任何 control 貢獻（T5 前提：資料面零變動）
  for (const l of ['hanako_home', 'kayoko_home', 'yuuka_home']) {
    const pm = src.windows[l] || {};
    const n = Object.values(pm).flat()
      .filter((w) => w.sources.some((c) => c.kind === 'control')).length;
    ok(n === 0, `${l} 不得有 control 窗（got ${n}）`);
  }

  // 7e. 真實對（ch0082 FX_B_sea_intro 子樹，工單 18 §1.1 例）：gated PS 依窗放行
  const lob82 = Object.entries(cw.ch0082_home || {});
  ok(lob82.length > 0, 'ch0082_home 應有 control 窗（工單 18 §1.1 例）');
  const lp82 = data.ch0082_home.systems;
  let gateFlip = 0;
  for (const [pid] of lob82) {
    const sys = lp82.find((s) => String(s.path_id) === pid);
    if (!sys) continue;
    const before = particleGate(sys, 'ch0082_home').reason;
    setAW({ ch0082_home: { [pid]: (aw.ch0082_home || {})[pid] || [] } });
    const after = particleGate(sys, 'ch0082_home').reason;
    setAW({});
    if (before !== null && after === null) gateFlip++;
  }
  ok(gateFlip > 0, `ch0082 的 control 窗應把 gated PS 翻成可畫（翻轉 ${gateFlip} 顆）`);

  // 7f. tick 的 inWin 判式必須維持「來源不可知」（actWin 陣列內容才是語意）
  ok(/const inWin = \(!sys\.actWin\s*\|\|\s*sys\.actWin\.some\(\(\[a, b\]\) => t >= a && \(b >= 1e9 \? true : t < b\)\)\)/.test(app),
    'tick inWin 半開區間判式在（actWin 消費不分 control/recorded）');
  ok(/if \(sys\.actWin && !sys\.wasInWin\) prewarmRefill\(sys\);/.test(app),
    '入窗瞬間 prewarmRefill 在（control 窗中途開啟也會穩態填充）');
}

console.log(`particle_gate_test: ${pass} assertions PASS`);
