// engine_extract.mjs — 從 renderer/app.js 抽出純函式，供題庫/mutation 使用。
//
// 與 tests/interp_diff_test.mjs 同一套 slice 契約；抽出的函式用 new Function 建構，
// 彼此引用（mmcAt/grad*/worldToLocal）在同一個作用域內解析。
//
// mutation harness 會先對 src 套文字替換，再呼叫本檔重抽——所以「注入 bug」不需要
// 改產品檔，也不會污染工作區。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const DEFS = [
  ['mmcAt', 'function mmcAt(', '\n// UVModule 幀 index'],
  ['uvFrameIndex', 'function uvFrameIndex(', '\n// Mesh 初始幀'],
  ['startFrameAt', 'function startFrameAt(', '\nfunction uvFrameIndex('],
  ['sizeOverLifetimeAt', 'function sizeOverLifetimeAt(', '\n// 決定性隨數'],
  ['emissionRateOf', 'function emissionRateOf(', '\nfunction gradAlphaAt('],
  ['gradAlphaAt', 'function gradAlphaAt(', '\nfunction rgbTint('],
  ['gradRgbAt', 'function gradRgbAt(', '\n// colorOverLifetime 的 MinMaxGradient'],
  ['colAlphaAt', 'function colAlphaAt(', '\nfunction colRgbAt('],
  ['colRgbAt', 'function colRgbAt(', '\n\n// ---- 工單14'],
  ['clampVelocityGO', 'function clampVelocityGO(', '\n\n// ClampVelocity drag'],
  ['dragVelocityGO', 'function dragVelocityGO(', '\n\nfunction tickLobbyParticles('],
  ['rotOLAt', 'function rotOLAt(', '\n\n// ---- 大廳水層'],
  ['worldToLocal', 'function worldToLocal(', '\n// 發射率真值'],
  ['particleSizeCap', 'function particleSizeCap(', '\n// 視口分數 1 單位'],
  ['sizeCapViewportPx', 'function sizeCapViewportPx(', '\nfunction sysAxes('],
  ['sysAxes', 'function sysAxes(', '\n// GO 三分量'],
  ['goProj', 'function goProj(', '\n// PSR pivot'],
];

function slice(src, from, to, label) {
  const s = src.indexOf(from);
  assert.ok(s > 0, `找不到 ${label} 起點: ${from}`);
  const e = src.indexOf(to, s + from.length);
  assert.ok(e > s, `找不到 ${label} 終點: ${to}`);
  return src.slice(s, e);
}

/** 抽出引擎函式；回傳物件含各函式與 __defs（供 mutation 檢查覆蓋）。 */
export function extractEngine(src) {
  const parts = DEFS.map(([name, from, to]) => [name, slice(src, from, to, name)]);
  // 投影函式需要的外層常數/環境（純量測用 stub；不影響被抽函式的數學）。
  const prelude = `const PSLOCAL=400; let charScale=1; const cam={scale:1};
    let particleLayer=null; const app={screen:{height:800}};
    const _clampV3=[0,0,0]; const _dragV3=[0,0,0]; const GRAV_MUL=1;\n`;
  const body = prelude
    + parts.map(([, code]) => code).join('\n')
    + `\nreturn { ${parts.map(([n]) => n).join(', ')} };`;
  const engine = new Function(body)();
  engine.__defs = Object.fromEntries(parts);
  return engine;
}

/**
 * 抽出 tick 的 burst 相位碼（F3 修正後的 `const sysT…` 到 `if (bs.firedLoop…)` 前），
 * 包成 (d, sys, dur, bs) => {loopIdx, tt}。mutation 可直接改這段文字模擬 F3 前的 bug。
 */
export function extractBurstPhase(src) {
  const anchor = src.indexOf('const loopIdx = d.looping === false');
  assert.ok(anchor > 0, '找不到 burst loopIdx 相位碼');
  let start = anchor;
  const sysT = src.lastIndexOf('const sysT', anchor);
  if (sysT >= 0 && anchor - sysT < 400) start = sysT;
  // 2026-11-23 起相位碼多了 edgeFire（邊界 burst 補發）；抽取到 ttEff 為止。
  const edgeMark = 'const ttEff = edgeFire ? dur : tt;';
  let end = src.indexOf(edgeMark, anchor);
  let endLen = edgeMark.length;
  if (end < 0) {
    // 舊版（沒有 edgeFire）：抽到 firedLoop 重置前。
    end = src.indexOf('if (bs.firedLoop !== loopIdx)', anchor);
    endLen = 0;
  }
  assert.ok(end > anchor, '找不到 burst 相位區塊結尾');
  const code = src.slice(start, end + endLen);
  return new Function('d', 'sys', 'dur', 'bs',
    `${code}\nreturn { loopIdx, tt, edgeFire: (typeof edgeFire !== 'undefined' ? edgeFire : false), ttEff: (typeof ttEff !== 'undefined' ? ttEff : tt) };`);
}

/**
 * 抽出 ColorBySpeed 區塊（速度→顏色/alpha 乘數），包成
 * (d, p, rgb, aMul, gradRgbAt, gradAlphaAt) => {rgb, aMul}。
 */
export function extractColorBySpeedBlock(src) {
  const startMark = 'if (d.colorBySpeed) {';
  const start = src.indexOf(startMark);
  assert.ok(start > 0, '找不到 colorBySpeed 區塊');
  const endMark = '      // SizeBySpeedModule';
  const end = src.indexOf(endMark, start);
  assert.ok(end > start, '找不到 colorBySpeed 區塊終點');
  const code = src.slice(start, end);
  return new Function('d', 'p', 'rgb', 'aMul', 'gradRgbAt', 'gradAlphaAt',
    `${code}\nreturn { rgb, aMul };`);
}

/**
 * 抽出 SizeBySpeed 區塊，包成 (d, p, mmcAt) => {x, y}。
 */
export function extractSizeBySpeedBlock(src) {
  const startMark = 'let sizeSpdX = 1, sizeSpdY = 1;';
  const start = src.indexOf(startMark);
  assert.ok(start > 0, '找不到 sizeBySpeed 區塊');
  const endMark = '      const tint = rgbTint(rgb);';
  const end = src.indexOf(endMark, start);
  assert.ok(end > start, '找不到 sizeBySpeed 區塊終點');
  const code = src.slice(start, end);
  return new Function('d', 'p', 'mmcAt', `${code}\nreturn { x: sizeSpdX, y: sizeSpdY };`);
}

/**
 * 抽出 spawnParticle 的 shape 取樣區塊（型別取樣＋shape offset/rotation＋
 * randomPositionAmount＋投影），包成 (d, sys, ax, goProj) => {g,ox,oy}。
 * 這是形狀語意的唯一可測入口（type 5/15/16/18/0/2/4/8/10/12 等）。
 */
export function extractShapeBlock(src) {
  const startMark = 'const sh = d.shape || {};';
  const start = src.indexOf(startMark);
  assert.ok(start > 0, '找不到 shape 區塊起點');
  const endMark = 'const [ox0, oy0] = goVec(gx0, gy0, gz0, sScale);';
  const end = src.indexOf(endMark, start);
  assert.ok(end > start, '找不到 shape 區塊終點');
  const code = src.slice(start, end + endMark.length);
  return new Function('d', 'sys', 'ax', 'goProj', `
    const { AXx, AXy, AXz, vScale, sScale, kV, sizeMul, shapeMul, velMul, zSane } = ax;
    const goVec = (gx, gy, gz, sc) => goProj(ax, gx, gy, gz, sc);
    ${code}
    return { g: [gx0, gy0, gz0], ox: ox0, oy: oy0 };
  `);
}

/**
 * 抽出 tick 的完整 burst 區塊（cycles=0 無限重複＋cycles>=1 每 loop 多次），
 * 包成 (d, sys, oneShotDone, spawnParticle, mmcAt) => 執行後的 sys。
 * 這是「每 loop 只發一次」這類 bug 的唯一可測入口。
 */
export function extractBurstBlock(src) {
  const startMark = 'if (d.bursts && !oneShotDone && !sys.noEmit) {';
  const start = src.indexOf(startMark);
  assert.ok(start > 0, '找不到 burst 區塊起點');
  const endMark = '\n    }\n    // 更新';
  const end = src.indexOf(endMark, start);
  assert.ok(end > start, '找不到 burst 區塊終點');
  const code = src.slice(start, end + '\n    }'.length);
  // E15（2026-12-17）：burst.count 求值呼叫 burstTNorm（tick 末時鐘/duration 正規化時間）；
  // 把頂層 burstTNorm 一併包進 body，呼叫端簽名不變。
  const bt = slice(src, 'function burstTNorm(', '\n// 發射率真值', 'burstTNorm');
  return new Function('d', 'sys', 'oneShotDone', 'spawnParticle', 'mmcAt', `${bt}\n${code}`);
}

/**
 * 抽出 tick 的運動區塊（force→radial→gravity→orbital→speedModifier→clamp→drag→積分），
 * 包成 (p, sdt, ax, sys, …) => {q,v,speedNow}。這是唯一能測「模組次序」的抽取：
 * speedModifier 必須在 clamp 之前、積分不能再乘一次 spd。
 */
export function extractMotionBlock(src) {
  const tickAt = src.indexOf('function tickLobbyParticles(');
  const start = src.indexOf('const q = p.q, v = p.v;', tickAt);
  assert.ok(start > 0, '找不到運動區塊起點');
  const endMark = 'p.x = px2; p.y = py2;';
  const end = src.indexOf(endMark, start);
  assert.ok(end > start, '找不到運動區塊終點');
  const code = src.slice(start, end + endMark.length);
  return new Function(
    'p', 'sdt', 'ax', 'sys', 'goProj', 'clampVelocityGO', 'dragVelocityGO',
    '_clampV3', '_dragV3', 'GRAV_MUL', 'mmcAt', 'worldToLocal',
    `const t = p.age / p.life;\nconst { sScale, kV } = ax;\n${code}\nreturn { q: p.q, v: p.v, speedNow: p.speedNow };`,
  );
}

/** 抽出一段 inline 區塊（例如 tick 的 burst 相位碼），包成函式。 */
export function extractInline(src, { from, to, before = 200, args, body, ret }) {
  const anchor = src.indexOf(from);
  assert.ok(anchor > 0, `找不到 inline 起點: ${from}`);
  let start = anchor;
  if (before) {
    const pre = src.lastIndexOf(to.split('|')[0] || '', anchor);
    if (pre >= 0 && anchor - pre < before) start = pre;
  }
  const end = src.indexOf(to.split('|')[1] || to, anchor);
  assert.ok(end > anchor, `找不到 inline 終點: ${to}`);
  const code = src.slice(start, end);
  return new Function(...args, `${code}\n${body}`);
}

/** 讀取 app.js 原始碼。 */
export function readAppSrc(root) {
  return fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
}

/**
 * 套用文字 mutation；每個 find 必須在 src 中恰好出現一次（避免誤改）。
 * @param {string} src
 * @param {Array<{id:string, find:string, replace:string}>} mutations
 * @returns {{src:string, applied:string[]}}
 */
export function applyMutations(src, mutations) {
  let out = src;
  const applied = [];
  for (const m of mutations) {
    const pairs = m.pairs || [{ find: m.find, replace: m.replace }];
    for (const pr of pairs) {
      const count = out.split(pr.find).length - 1;
      if (count !== 1) {
        throw new Error(`mutation ${m.id}: find 出現 ${count} 次（需恰好 1 次）: ${pr.find.slice(0, 60)}`);
      }
      out = out.replace(pr.find, pr.replace);
    }
    applied.push(m.id);
  }
  return { src: out, applied };
}
