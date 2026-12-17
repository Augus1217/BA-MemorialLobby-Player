// WO35 T03 修復的永久回歸探針：intro 名稱啟發式必須有「真開源」佐證。
//
// 三態（都親手跑過才算數）：
//   正常      → 37 顆 intro-fallback：29 顆放行、8 顆 intro-no-opener 擋掉（綠）
//   sabotage  → 把 control_windows.json 之一抽掉 ⇒ 該 29 顆也被擋（真紅，證明
//               閘門不是「永遠綠」的裝飾）
//   legacy    → 模擬舊 gate（不看 CONTROL_WINDOWS）⇒ 8 顆 product-extra 復現（真紅）
//
// 額外：marina ActivationTrack 規則 4 的 3 顆窗必須在 shipped actwin 裡。
// 用法：node tests/wo35_intro_opener_probe.mjs
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const app = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const lp = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));
const aw = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/activation_windows.json'), 'utf8'));
const cw = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/control_windows.json'), 'utf8'));

const s = app.indexOf('function particleGate(');
assert(s > 0, '找不到 particleGate');
const e = app.indexOf('\nfunction ', s + 1);
assert(e > s, '找不到 particleGate 結尾');
const gateSrc = app.slice(s, e);

// 抽出 gate 並注入可控變數（與 particle_gate_test.mjs 同形，另加 CONTROL_WINDOWS）
function makeGate(awData, cwData, toggleData = {}) {
  return new Function(`
    let ACTIVATION_WINDOWS = ${JSON.stringify(awData)};
    let TOGGLE_WINDOWS = ${JSON.stringify(toggleData)};
    let CONTROL_WINDOWS = ${JSON.stringify(cwData)};
    const DSFX_MODE = 'v2';
    const PARTICLE_TEX_BY_MAT = {};
    const NOTEX_OFF = false;
    function dsfxBindingFor() { return { textures: { main: 'tex_a' } }; }
    ${gateSrc}
    return particleGate;
  `)();
}

// 37 顆 intro-fallback：gated、intro=true、shipped 無窗
const fb = [];
for (const [lobby, hall] of Object.entries(lp)) {
  if (lobby === '_meta') continue;
  for (const sys of hall.systems || []) {
    const pid = String(sys.path_id);
    const gated = sys.goActive === false || sys.ancInactive === true;
    if (sys.intro && gated && !(aw[lobby] || {})[pid]) fb.push({ lobby, pid, sys });
  }
}

const EXTRA = new Set([
  'ch0238_home/-2815627004060722919', 'ch0238_home/2137807832709568793',
  'ch0238_home/2747327965035862297', 'ch0238_home/7798896789193398553',
  'ch0155_home/-8776294055106141621', 'ch0155_home/-2757118560234724789',
  'ch0261_home/-2981499300130415804', 'ch0261_home/1630603767241349956',
]);

let pass = 0;
const ok = (c, m) => { assert(c, m); pass++; };

// ---- 1. 正常：29 放行、8 擋掉 ----
{
  const gate = makeGate(aw, cw);
  let dropped = 0, allowed = 0;
  const droppedKeys = [];
  for (const { lobby, pid, sys } of fb) {
    const r = gate(sys, lobby).reason;
    if (r === 'intro-no-opener') { dropped++; droppedKeys.push(`${lobby}/${pid}`); }
    else if (r === null) allowed++;
    else ok(false, `非預期 reason ${r} @ ${lobby}/${pid}`);
  }
  ok(fb.length === 37, `intro-fallback 應 37 顆（got ${fb.length}）`);
  ok(dropped === 8, `應擋 8 顆無開源（got ${dropped}）`);
  ok(allowed === 29, `應放行 29 顆有開源（got ${allowed}）`);
  ok(droppedKeys.every((k) => EXTRA.has(k)), '被擋的 8 顆必須恰是缺陷名單');
  ok(EXTRA.size === 8, '缺陷名單應 8 顆');
}

// ---- 2. sabotage：抽掉一個真開源 ⇒ 對應系統也被擋（閘門活著） ----
{
  const sample = fb.find(({ lobby, pid }) => (cw[lobby] || {})[pid]?.length);
  ok(!!sample, '至少有一個有開源樣本');
  const broken = JSON.parse(JSON.stringify(cw));
  delete broken[sample.lobby][sample.pid];
  const gate = makeGate(aw, broken);
  const r = gate(sample.sys, sample.lobby).reason;
  ok(r === 'intro-no-opener',
    `sabotage（抽掉開源）應讓 ${sample.lobby}/${sample.pid} 被擋，got ${r}`);
}

// ---- 3. legacy：模擬舊 gate（不看 CONTROL_WINDOWS）⇒ 8 顆 extra 復現 ----
{
  // 舊 gate 的 inactive 分支：if (!actWin && !sys.intro && !toggleWin) return 'inactive-no-window'
  const legacy = gateSrc.replace(
    /if \(!actWin && sys\.intro && !toggleWin && typeof CONTROL_WINDOWS[\s\S]*?\n    \}\n  \}/,
    'if (!actWin && !sys.intro && !toggleWin) return { reason: \'inactive-no-window\' };\n  }');
  const g = new Function(`
    let ACTIVATION_WINDOWS = ${JSON.stringify(aw)};
    let TOGGLE_WINDOWS = {};
    let CONTROL_WINDOWS = ${JSON.stringify(cw)};
    const DSFX_MODE = 'v2';
    const PARTICLE_TEX_BY_MAT = {};
    const NOTEX_OFF = false;
    function dsfxBindingFor() { return { textures: { main: 'tex_a' } }; }
    ${legacy}
    return particleGate;
  `)();
  let extra = 0;
  for (const { lobby, pid, sys } of fb) {
    if (EXTRA.has(`${lobby}/${pid}`) && g(sys, lobby).reason === null) extra++;
  }
  ok(extra === 8, `legacy gate 應復現 8 顆 product-extra（got ${extra}）`);
}

// ---- 4. CONTROL_WINDOWS 未載入（缺檔）⇒ 退回舊語意，不靜默關掉整批 ----
{
  const g = new Function(`
    let ACTIVATION_WINDOWS = ${JSON.stringify(aw)};
    let TOGGLE_WINDOWS = {};
    const DSFX_MODE = 'v2';
    const PARTICLE_TEX_BY_MAT = {};
    const NOTEX_OFF = false;
    function dsfxBindingFor() { return { textures: { main: 'tex_a' } }; }
    ${gateSrc}
    return particleGate;
  `)();
  let allowed = 0;
  for (const { lobby, sys } of fb) if (g(sys, lobby).reason === null) allowed++;
  ok(allowed === 37, `缺 control_windows.json 應退回舊語意放行 37 顆（got ${allowed}）`);
}

// ---- 5. marina 規則 4 的 3 顆窗精確在位 ----
{
  const marina = aw.marina_home || {};
  const want = [[8.366666666666667, 10.633333333333333]];
  const pids = ['-8388553300973534480', '1618744455483671280', '5558298636098454256'];
  ok(Object.keys(marina).length === 3, `marina actwin 應恰 3 顆（got ${Object.keys(marina).length}）`);
  for (const pid of pids) {
    const w = marina[pid];
    ok(w && w.length === 1 && Math.abs(w[0][0] - want[0][0]) < 1e-6
      && Math.abs(w[0][1] - want[0][1]) < 1e-6,
      `marina/${pid} 窗應 [8.3667, 10.6333]（got ${JSON.stringify(w)}）`);
  }
  // 常駐同名 3 顆不得被誤加（ghost）
  const ghostPids = ['-4697092158607670544', '-3006945266948521232', '-7321040316161604880'];
  for (const pid of ghostPids) ok(!(pid in marina), `marina/${pid} 常駐系統不得有窗`);
}

console.log(`wo35_intro_opener_probe: ${pass} assertions PASS`);
