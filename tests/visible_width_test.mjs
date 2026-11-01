// 可見寬（charScale 的基準）回歸測試 —— 2026-11-01 重校。
//
// 為什麼要釘住：這個常數決定「角色在畫面上多大」，是全播放器最容易被
// 「目測微調」污染的一個數。它的歷史：
//   2800（舊）— 註解自承「目測值反解 D=120」，但 D=120 與 boot 相機 far=100
//                 矛盾（角色會在遠平面外）→ 推導本身是錯的。
//   3000（新）— 用同一種量法（綠色遮罩取兩顆眼球質心距離）對 4 張遊戲幀與
//                 我們的截圖量：game 129.82 / ours 131.15（舊）→ 舊版大 1.02%；
//                 再把 UIManualScaleByAspect（×1.0596 @1.836:1）算進去，
//                 2800 × 1.0102 × 1.0596 = 2997.2 → 3000。
//                 實測新值 129.6px（-0.15%）。
// 這支測試把「常數值」與「與 aspect 層的耦合」都釘住，避免有人只改一邊。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');

let pass = 0;
const ok = (cond, msg) => { assert(cond, msg); pass++; };
const near = (a, b, eps) => Math.abs(a - b) <= eps;

function grab(name, endMark) {
  const start = src.indexOf(name);
  assert(start > 0, `找不到 ${name}`);
  const end = src.indexOf(endMark, start);
  assert(end > start, `找不到 ${name} 的結尾`);
  return src.slice(start, end);
}

// 1) 常數本身
{
  const m = /const VISIBLE_W_SPINE = ([\d.]+);/.exec(src);
  ok(!!m, '找不到 VISIBLE_W_SPINE');
  ok(Number(m[1]) === 3000, `VISIBLE_W_SPINE 應為 3000，實際 ${m[1]}`);
  ok(!/charScale = vw \/ 2800/.test(src), 'charScale 仍在用舊的 2800');
  ok(/charScale = vw \/ VISIBLE_W_SPINE/.test(src), 'charScale 應由 VISIBLE_W_SPINE 決定');
}

// 2) 必須乘上 aspect 層（只改常數不乘＝白改）
{
  const i = src.indexOf('charScale = vw / VISIBLE_W_SPINE;');
  const block = src.slice(i, i + 400);
  ok(/aspectScaleFor\(/.test(block), 'charScale 沒有乘 aspectScaleFor（兩個常數是耦合的）');
}

// 3) 端到端數值：重現 1920×1046 的 charScale，並回推眼球距離比例
{
  const constSrc = grab('const ASPECT_SCALE_OFF =', '\nfunction aspectScaleFor(')
    .replace(/^const ASPECT_SCALE_OFF = .*$/m, 'const ASPECT_SCALE_OFF = false;')
    .replace(/^let LOBBY_ASPECT = null;.*$/m, 'let LOBBY_ASPECT = null;')
    .replace(/^const _UNSET = .*$/m, '');
  const fnSrc = grab('function aspectScaleFor(', '\nlet sceneXTarget');
  const wSrc = /const VISIBLE_W_SPINE = [\d.]+;/.exec(src)[0];
  const f = new Function('_UNSET', `${constSrc}\n${wSrc}\n${fnSrc}\nreturn aspectScaleFor;`)(Symbol('u'));

  const vw = 1920, vh = 1046;
  const cs = (vw / 3000) * f('Hanako_home', vw, vh);
  ok(near(cs, 0.6781, 0.0005), `1920×1046 的 charScale 應 ≈0.6781，實際 ${cs.toFixed(4)}`);
  // 舊模型（vw/2800、無 aspect 層）在同一畫面大 1.02%
  const csOld = vw / 2800;
  ok(near(csOld / cs, 1.0102, 0.002), `新舊比值應 ≈1.0102（舊版實測大 1.02%），實際 ${(csOld / cs).toFixed(4)}`);
}

// 4) aspect 層在 4:3 與 19.5:9 的端點（換 aspect 時的行為要對）
{
  const constSrc = grab('const ASPECT_SCALE_OFF =', '\nfunction aspectScaleFor(')
    .replace(/^const ASPECT_SCALE_OFF = .*$/m, 'const ASPECT_SCALE_OFF = false;')
    .replace(/^let LOBBY_ASPECT = null;.*$/m, 'let LOBBY_ASPECT = null;')
    .replace(/^const _UNSET = .*$/m, '');
  const fnSrc = grab('function aspectScaleFor(', '\nlet sceneXTarget');
  const f = new Function('_UNSET', `${constSrc}\n${fnSrc}\nreturn aspectScaleFor;`)(Symbol('u'));
  ok(near(f('X', 1440, 1080), 1.15, 1e-6), '4:3 → ×1.15');
  ok(near(f('X', 1950, 900), 1.0, 1e-6), '19.5:9 → ×1.0');
}

console.log(`visible width / charScale: ${pass} assertions passed`);
