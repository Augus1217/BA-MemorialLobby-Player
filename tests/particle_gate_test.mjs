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
ok(rows.length === 5335, `產品系統數應 5335（got ${rows.length}）`);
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

console.log(`particle_gate_test: ${pass} assertions PASS`);
