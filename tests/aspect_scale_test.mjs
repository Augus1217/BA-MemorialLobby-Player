// UIManualScaleByAspect 的回歸測試（2026-11-01 APK 取證）。
//
// 這是遊戲對「大廳角色容器」的 aspect 縮放，我們原本完全沒有實作。
// 出處：
//   · 序列化值：每個大廳 prefab 的 UIManualScaleByAspect
//     mostWideScale / mostNarrowScale（275/277 廳有；274 廳 narrow=1.15）
//     2026-11-21 C04 九廳 additive 補入後：284 廳、283 廳 narrow=1.15、275 廳 wide=1.0
//     （+9 全為 narrow=1.15/wide=1.0；既有 key 逐鍵不變，見 c04_data_coverage_test.mjs）
//   · 欄位語意：dump.cs 的 [Header] 註解
//     mostWideScale「19.5 : 9 일 때의 확대량」、mostNarrowScale「4 : 3 일 때의 확대량」
//   · 公式：libil2cpp `UIManualScaleByAspect.Refresh` 0x3B6DE20，
//     主路徑 0x3B6E044–0x3B6E0C8：
//       t = clamp((MostWide(2.1667) − aspect) / (MostWide − MostNarrow(1.3333)), 0, 1)
//       scale = 1 + (mostNarrowScale − 1) · t
//
// 這支測試釘住：端點值、夾限行為、單調性，以及「資料檔與公式對得上」。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const DATA = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_aspect_scale.json'), 'utf8'));

let pass = 0;
const ok = (cond, msg) => { assert(cond, msg); pass++; };
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

// ---- 1. 資料契約 ----
{
  const n = Object.keys(DATA).length;
  ok(n === 284, `應有 284 廳（275 既有 + 9 C04），實際 ${n}`);
  const narrow15 = Object.values(DATA).filter(v => v.narrow === 1.15).length;
  ok(narrow15 === 283, `narrow=1.15 應為 283 廳（274+9），實際 ${narrow15}`);
  const wide10 = Object.values(DATA).filter(v => v.wide === 1.0).length;
  ok(wide10 === 275, `wide=1.0 應為 275 廳（266+9），實際 ${wide10}`);
  ok(DATA.hanako_home?.narrow === 1.15 && DATA.hanako_home?.wide === 1.0, 'Hanako 的端點值');
}

// ---- 2. 抽出真實函式跑（不是複製一份公式） ----
function grab(name, endMark) {
  const start = src.indexOf(name);
  assert(start > 0, `找不到 ${name}`);
  const end = src.indexOf(endMark, start);
  assert(end > start, `找不到 ${name} 的結尾`);
  return src.slice(start, end);
}
// 兩個外部狀態（ASPECT_SCALE_OFF 閘、LOBBY_ASPECT 資料）改由參數注入，
// 其餘（ASPECT_WIDE/NARROW 常數與函式本體）用原始碼，避免複製一份公式。
const constSrc = grab('const ASPECT_SCALE_OFF =', '\nfunction aspectScaleFor(')
  .replace(/^const ASPECT_SCALE_OFF = .*$/m, 'const ASPECT_SCALE_OFF = OFF;')
  .replace(/^let LOBBY_ASPECT = null;.*$/m, 'let LOBBY_ASPECT = DATA;');
const fnSrc = grab('function aspectScaleFor(', '\nlet sceneXTarget');
const make = new Function('OFF', 'DATA', `${constSrc}\n${fnSrc}\nreturn aspectScaleFor;`);
const f = make(false, DATA);
const fNoData = make(false, null);
const fOff = make(true, DATA);

const W = 1920;
const at = (aspect, fn = f, lobby = 'Hanako_home') => fn(lobby, W, W / aspect);

// ---- 3. 端點與夾限（native 的 b.le / b.pl 兩個分支） ----
{
  ok(near(at(2.1666667), 1.0), '19.5:9 → ×1.0（mostWideScale）');
  ok(near(at(1.3333333), 1.15), '4:3 → ×1.15（mostNarrowScale）');
  ok(near(at(3.0), 1.0), '更寬（>19.5:9）→ 夾在 ×1.0');
  ok(near(at(1.0), 1.15), '更窄（<4:3）→ 夾在 ×1.15');
  ok(near(at(16 / 9), 1.07), '16:9 → 1 + 0.15×(2.1667−1.7778)/0.8334');
}

// ---- 4. 單調：越窄越大，且全程落在 [1.0, 1.15] ----
{
  let prev = Infinity, mono = true;
  for (let a = 1.0; a <= 2.6; a += 0.02) {
    const v = at(a);
    if (v < 1.0 - 1e-9 || v > 1.15 + 1e-9) mono = false;
    if (v > prev + 1e-9) mono = false;   // aspect 遞增 → scale 必須非遞增
    prev = v;
  }
  ok(mono, 'aspect 越小 scale 越大，且恆在 [1.0, 1.15]');
}

// ---- 5. 沒有資料／關閉閘 ----
{
  ok(near(fNoData('Unknown_home', W, W / (16 / 9)), 1.07), '無資料廳 → 用標準 1.15/1.0');
  ok(near(fOff('Hanako_home', W, W / (4 / 3)), 1.0), '?aspectScale=off → 恆等');
  ok(near(f('Hanako_home', W, 0), 1), 'vh=0 安全（回 1）');
}

// ---- 6. 特殊廳：wide 端不是 1.0 的 9 廳 ----
{
  const odd = Object.entries(DATA).find(([, v]) => v.wide !== 1.0);
  ok(!!odd, '應存在 wide≠1.0 的廳');
  const [key, v] = odd;
  ok(near(f(key, W, W / 2.5), v.wide), `${key} 超寬端應回 wide=${v.wide}`);
  ok(near(f(key.toUpperCase(), W, W / 2.5), v.wide), '混合大小寫鍵也要命中（小寫索引）');
}

console.log(`aspect scale (UIManualScaleByAspect): ${pass} assertions passed`);
