// particle_sort_mode_test.mjs — 系統內粒子繪製順序（sortMode）的回歸探針
//
// Unity 2021.3 官方列舉：0=None／1=Distance／2=OldestInFront／3=YoungestInFront／4=Depth。
// 引擎的系統內順序＝container.addChild 插入順序＝最新在最前（＝YoungestInFront），所以：
//   mode 2 → 要反過來（越老越前）；mode 1/4 → 按深度 z；mode 3 已符合；mode 0 不排序。
// 全庫：mode1=2、mode2=23、mode4=17（additive 可交換）、mode3=11。
//
// 本探針釘住：
//   1. drawZOldestFirst 的單調性（越老 zIndex 越大）。
//   2. drawZByDepth 對 z 單調（z 越大＝越近相機＝越前）。
//   3. app.js 只對 1/2/4 開啟容器排序，且每幀寫 sp.zIndex；有 ?sortmode=0 逃生閘。
//   4. 資料面分母（23/2/17）不是「全部系統」。
import fs from 'node:fs';
import path from 'node:path';
import { drawZOldestFirst, drawZByDepth } from '../renderer/particle-sort.js';
import { readAppSrc } from '../tools/unityref/engine_extract.mjs';

const root = path.resolve(import.meta.dirname, '..');
let checks = 0, pass = 0;
const ok = (cond, msg) => { checks++; if (cond) pass++; else console.error('FAIL ' + msg); };

// 1) OldestInFront：同一 life 下，age 越大 → zIndex 越大
const life = 4;
let prev = -Infinity;
for (const age of [0, 0.5, 1, 2, 3.9]) {
  const z = drawZOldestFirst(age, life);
  ok(z > prev, `oldest age=${age} z=${z} 應大於前一顆 ${prev}`);
  prev = z;
}
ok(Number.isFinite(drawZOldestFirst(0, 0)), 'life=0 必須回有限值');
ok(Number.isFinite(drawZOldestFirst(NaN, 3)), 'age=NaN 必須回有限值');

// 2) Depth/Distance：z 越大 → zIndex 越大（越近相機越前）
ok(drawZByDepth(-1) < drawZByDepth(0), 'depth -1 應在 0 後面');
ok(drawZByDepth(0) < drawZByDepth(2.5), 'depth 0 應在 2.5 後面');
ok(drawZByDepth(NaN) === 0, 'depth NaN 必須回 0');

// 3) app.js 閘門與寫入
const src = readAppSrc(root);
ok(/sm === 2 \? 'oldest' : \(sm === 1 \|\| sm === 4\) \? 'depth' : null/.test(src),
  'app.js 必須只對 sortMode 1/2/4 產生 drawZMode');
ok(/container\.sortableChildren = true/.test(src), 'app.js 必須設 container.sortableChildren');
ok(/sp\.zIndex = drawZOldestFirst\(p\.age, p\.life\)/.test(src), 'oldest 模式必須每幀寫 zIndex');
ok(/sp\.zIndex = drawZByDepth\(p\.q\[2\]\)/.test(src), 'depth 模式必須每幀寫 zIndex');
ok(/sortmode=0/.test(src), '必須有 ?sortmode=0 A/B 逃生閘');

// 4) 資料面分母
const DATA = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));
const cnt = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, null: 0 };
let m2alpha = 0;
for (const [lobby, hall] of Object.entries(DATA)) {
  if (lobby === '_meta') continue;
  for (const def of hall.systems || []) {
    const sm = def.renderer?.sortMode;
    cnt[sm === undefined ? 'null' : sm] = (cnt[sm === undefined ? 'null' : sm] || 0) + 1;
    if (sm === 2 && /AlphaBlend/.test(def.matShader || '')) m2alpha++;
  }
}
ok(cnt[2] === 23, `sortMode=2 應為 23 顆（實際 ${cnt[2]}）`);
ok(cnt[1] === 2, `sortMode=1 應為 2 顆（實際 ${cnt[1]}）`);
ok(cnt[4] === 17, `sortMode=4 應為 17 顆（實際 ${cnt[4]}）`);
ok(cnt[3] === 11, `sortMode=3 應為 11 顆（實際 ${cnt[3]}）`);
ok(m2alpha === 18, `sortMode=2 中 alpha 混合應為 18 顆（實際 ${m2alpha}）`);

console.log(`particle_sort_mode test: ${checks} assertions, ${pass} pass, `
  + `sortMode counts=${JSON.stringify(cnt)}, m2alpha=${m2alpha}`);
process.exit(pass === checks ? 0 : 1);
