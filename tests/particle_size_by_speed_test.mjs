// particle_size_by_speed_test.mjs — SizeBySpeedModule 資料＋引擎接線鎖定探針
// （純 node，無第三方依賴）
// 執行：node tests/particle_size_by_speed_test.mjs
//
// 背景（2026-11-21）：全庫 5,849 顆粒子系統只有 ch0328_home/dust_F_2
// （pid 9152250868204194905）的 SizeBySpeedModule enabled；舊 dump 只收 enabled
// 旗標、沒收 curve ⇒ 引擎無從套「速度→尺寸」乘數。真值由來源 bundle
// ui-uilobbyelement-_mxload-prefabs-2026-08-28_assets_all_696607297.bundle 讀出：
//   enabled=true, range=[0,1], curve minMaxState=1 maxCurve (0,0)->(1,1),
//   minCurve 空（Curve 態忽略 min）, separateAxes=false
// 引擎端在尺寸計算前用 p.speedNow（本地單位/秒，與 ColorBySpeed 同一幀）正規化，
// 乘進 kX/kY。本探針鎖住：
//   S1 兩份產品資料逐位元一致；全庫恰 1 顆 enabled，且就是 ch0328/dust_F_2
//   S2 enabled ⇔ sizeBySpeed 非 null（全庫雙向），其他系統不得有殘留鍵
//   S3 該筆數值 == 來源真值（range/curve/separateAxes）
//   S4 引擎接線：app.js 有 sizeBySpeed 區塊、用 speedNow＋mmcAt，且 kX/kY 乘上
//      sizeSpdX/sizeSpdY；p.speedNow 賦值必須在該區塊之前
//   S5 正規化語意：speed 夾進 range → 0..1，curve 0→1 ⇒ factor == 正規化速度
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const ASSETS = join(ROOT, '..', 'BA-MemorialLobby-Assets');
const HALL = 'ch0328_home';
const PID = '9152250868204194905';

let total = 0, failures = 0;
const ok = (c, m) => { total++; if (c) console.log('PASS:', m); else { failures++; console.error('FAIL:', m); } };
const readJSON = (p) => JSON.parse(readFileSync(p, 'utf8'));

// ---- S1/S2/S3 資料面 ----
const files = [
  ['Assets', join(ASSETS, 'data', 'lobby_particles.json')],
  ['Player', join(ROOT, 'assets', 'data', 'lobby_particles.json')],
];
let ref = null;
for (const [label, p] of files) {
  const d = readJSON(p);
  let enabled = [], withField = [], stray = 0, nSys = 0;
  for (const [hall, v] of Object.entries(d)) {
    for (const s of v.systems || []) {
      nSys++;
      const on = !!(s.modules || {}).SizeBySpeedModule;
      const has = Object.prototype.hasOwnProperty.call(s, 'sizeBySpeed') && s.sizeBySpeed != null;
      if (on) enabled.push(`${hall}/${s.name}/${s.path_id}`);
      if (has) withField.push(`${hall}/${s.name}/${s.path_id}`);
      if (!on && Object.prototype.hasOwnProperty.call(s, 'sizeBySpeed')) stray++;
    }
  }
  ok(nSys === 5849, `${label}: 系統數 ${nSys} == 5,849`);
  ok(enabled.length === 1 && enabled[0] === `${HALL}/dust_F_2/${PID}`,
    `${label}: 全庫恰 1 顆 SizeBySpeedModule enabled（${enabled.join(', ') || '無'}）`);
  ok(withField.length === 1 && withField[0] === `${HALL}/dust_F_2/${PID}`,
    `${label}: enabled ⇔ sizeBySpeed 非 null（有欄位 ${withField.length} 顆）`);
  ok(stray === 0, `${label}: 未 enabled 的系統沒有 sizeBySpeed 殘留鍵（${stray} 顆）`);
  const sys = d[HALL].systems.find((s) => s.path_id === PID);
  const want = {
    range: [0, 1],
    curve: { mode: 'curve', keys: [{ t: 0, v: 0 }, { t: 1, v: 1 }], mul: 1 },
    separateAxes: false,
  };
  ok(JSON.stringify(sys.sizeBySpeed) === JSON.stringify(want),
    `${label}: sizeBySpeed == 來源真值 range[0,1]、curve 0→1、separateAxes=false`);
  if (ref === null) ref = sys.sizeBySpeed;
  else ok(JSON.stringify(sys.sizeBySpeed) === JSON.stringify(ref),
    `${label}: 與 Assets 的 sizeBySpeed 逐位元一致`);
}

// ---- S4 引擎接線 ----
const src = readFileSync(join(ROOT, 'renderer', 'app.js'), 'utf8');
const lines = src.split('\n');
const blockStart = lines.findIndex((l) => l.includes('SizeBySpeedModule（2026-11-21）'));
ok(blockStart >= 0, 'S4 app.js 有 SizeBySpeedModule 實作區塊');
const block = blockStart >= 0 ? lines.slice(blockStart, blockStart + 16).join('\n') : '';
ok(/p\.speedNow/.test(block) && /mmcAt\(/.test(block),
  'S4 區塊用 p.speedNow 正規化並以 mmcAt 取曲線');
const speedNowLine = lines.findIndex((l) => l.includes('p.speedNow = Math.hypot'));
ok(speedNowLine >= 0 && speedNowLine < blockStart,
  `S4 p.speedNow 賦值（行 ${speedNowLine + 1}）在尺寸區塊（行 ${blockStart + 1}）之前`);
// F1 N3#4：舊 var 名 kX/kY 已改為 W/H（app.js:14466-14467）。改採新 var 名並補一條
// 傳遞鏈檢查（W/H → bx/by → sprite scale），斷言強度不減反增（2 → 3 條）。
const wLine = lines.findIndex((l) => l.includes('const W = p.baseSize') && l.includes('sizeSpdX'));
ok(wLine >= 0, 'S4 寬 W 乘上 sizeSpdX');
const hLine = lines.findIndex((l) => l.includes('const H =') && l.includes('sizeSpdY'));
ok(hLine >= 0, 'S4 高 H 乘上 sizeSpdY');
ok(lines.some((l) => l.includes('let bx = W, by = H')),
  'S4 bx/by 由 W/H 承接，尺寸乘數傳到 sprite scale');
// 只有 d.sizeBySpeed 存在時才改尺寸（其餘 5,848 顆不受影響）
ok(/if \(d\.sizeBySpeed\)/.test(block), 'S4 乘數只在 d.sizeBySpeed 存在時生效');

// ---- S5 正規化語意（純函式，鎖 Unity 定義）----
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const curveAt = (keys, t) => {
  if (t <= keys[0].t) return keys[0].v;
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i].t) {
      const a = keys[i - 1], b = keys[i];
      return a.v + (b.v - a.v) * ((t - a.t) / Math.max(1e-6, b.t - a.t));
    }
  }
  return keys[keys.length - 1].v;
};
const factor = (speed) => curveAt(ref.curve.keys, clamp01((speed - ref.range[0]) / (ref.range[1] - ref.range[0])));
const cases = [[-1, 0], [0, 0], [0.25, 0.25], [0.5, 0.5], [1, 1], [2, 1]];
let bad = 0;
for (const [s, want] of cases) if (Math.abs(factor(s) - want) > 1e-9) bad++;
ok(bad === 0, `S5 factor(speed)=clamp01(speed) 於 ${cases.length} 個取樣點（含夾限）全中（不符 ${bad}）`);

console.log('TOTALS', JSON.stringify({ assertions: total, failures }));
console.log(`RESULT: ${failures === 0 ? 'ALL PASS' : failures + ' FAIL'} (${total} assertions)`);
if (failures) process.exit(1);
