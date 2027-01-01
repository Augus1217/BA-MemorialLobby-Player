// floor_shadow_rot_sign_test.mjs — libunity 0xac1f3c 旋轉符號（R(−θ)）迴歸探針（2026-12-31）
// 依據：notes_fs_edge_sim_rot.md §2.2–2.3（0xac1f3c e2e emu：模擬端寫字面 startRotation=+π/2，
// builder 套 R_euler=Ry(−θy)·Rx(−θx)·Rz(−θz) → FS 四角 S+：y 469..980 全在地平線下、不碰海面帶
// y 261..395；S−（舊版 R(+θ)）四角 y 249..466 才是海面帶上那道極淡暗藍斜邊的來源）。
// 也鎖住同一條鏈的跨廳結論：277 廳 Local billboard 33 顆（含 ch0144_home BLK Dust L/C/R）全正面可見。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const src = fs.readFileSync(path.join(ROOT, 'renderer/app.js'), 'utf8');
const WP = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/arona_workpage.json'), 'utf8'));
const LP = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/lobby_particles.json'), 'utf8'));
const dsfxMod = await import('../renderer/dsfx.js');

let pass = 0;
function ok(cond, msg) { assert.ok(cond, msg); pass++; }

const WP_LC = 801.5;             // 1920×1040：UIRoot activeHeight/2
const wpZc = 11.43 * WP_LC;
const kU = 520 / WP_LC;
const toUnityScreen = ([px, py]) => [960 + kU * px, 520 + kU * (py + 962)];

// ── 1. updateWpPersp3dLayer：FS 四角 = libunity S+（0xac1f3c e2e emu）──
const pSrc = src.match(/function updateWpPersp3dLayer\(sys, L, p, rotOL, bx, by\) \{[\s\S]*?\n\}/);
assert.ok(pSrc, '找不到 updateWpPersp3dLayer');
// 擷取的函式引用模組級常數 WP_UI_ROOT_Z/WP_CAM_NEAR（2027-01-01 近平面裁切）→ harness 補同值宣告
const updatePersp = new Function(`const WP_UI_ROOT_Z = 11.43; const WP_CAM_NEAR = 9;\n${pSrc[0]}; return updateWpPersp3dLayer;`)();
const fsP = WP.fx.night.systems.find((s) => s.name === 'Floor Shadow' && (s.group || 'BGFX') === 'BGFX'
  && s.goActive !== false && s.ancInactive !== true);
assert.ok(fsP, '找不到夜間 Floor Shadow 資料');
const kz = wpZc / (wpZc + (fsP.world3d[2] || 0));
const bx0 = fsP.world3d[0] * kz, by0 = -(962 + (fsP.world3d[1] - 962) * kz);
const bx = fsP.startSize.v * (fsP.fullNet * fsP.pxu) * kz;
const by = fsP.startSizeY.v * (fsP.fullNet * fsP.pxu) * kz;
const def = Object.assign({}, fsP, { _wpPersp3d: true, _wpAxes3d: fsP.axes3d, _wpZc: wpZc, _wpPivot: fsP.renderer.pivot });
const sysF = { def, kz, container: { position: { x: bx0, y: by0 } } };
const runPersp = (fn, theta = fsP.startRotation.v) => {
  const geo = dsfxMod.createSubdividedQuadGeometry(8, 1, 1);
  fn(sysF, { perspGeo: geo, perspKey: null }, { rot0: theta, anchorRoll: 0 }, 0, bx, by);
  const p = geo.positions;
  const corner = (u, v) => { const i = (v * 9 + u) * 2; return [bx0 + p[i], by0 + p[i + 1]]; };
  return { '0,0': corner(0, 0), '1,0': corner(8, 0), '1,1': corner(8, 8), '0,1': corner(0, 8) };
};
const truthSPlus = { '0,0': [483.57, 468.66], '1,0': [-1654.13, 789.88], '1,1': [-553.67, 979.69], '0,1': [1578.35, 543.63] };
const got = runPersp(updatePersp);
let maxErr = 0;
for (const k of Object.keys(truthSPlus)) {
  const u = toUnityScreen(got[k]);
  maxErr = Math.max(maxErr, Math.abs(u[0] - truthSPlus[k][0]), Math.abs(u[1] - truthSPlus[k][1]));
}
ok(maxErr < 1.0, `FS 四角對 libunity 0xac1f3c e2e emu S+ 真值最大誤差 ${maxErr.toFixed(3)} px < 1px`);
const ysUnity = Object.values(truthSPlus).map((c) => c[1]);
ok(Math.min(...ysUnity) > 468, `S+ 四角 y 範圍 [${Math.min(...ysUnity)}, ${Math.max(...ysUnity)}] 全在地平線以下（> 468）`);
// Player 螢幕座標（工作頁 charScale＝vh/activeHeight＝1040/1603 @1920×1040，2027-01-01 轉預設）下的 y 範圍：≈469..980，不碰海面帶 261..395
const kP = 1040 / Math.round(2960 / (1920 / 1040));
const spinePos = [960, 520 + 962 * kP];
const ysP = Object.values(got).map((c) => spinePos[1] + kP * c[1]);
ok(Math.min(...ysP) > 460 && Math.max(...ysP) < 1010,
  `Player 螢幕四角 y 範圍 [${Math.min(...ysP).toFixed(1)}, ${Math.max(...ysP).toFixed(1)}]（全在地平線下、不碰海面帶 y 261..395）`);

// ── 2. 突變：把公式改回舊版 R(+θ) → 四角變 S−（y 249..466），探針必須抓到 ──
const oldSrc = pSrc[0]
  .replace('const rx = lx * cT + ly0 * sT;', 'const rx = lx * cT - ly0 * sT;')
  .replace('const ry = -lx * sT + ly0 * cT;', 'const ry = lx * sT + ly0 * cT;');
ok(oldSrc !== pSrc[0], '突變替換必須命中（源碼仍是 R(−θ) 公式）');
const updateOld = new Function(`const WP_UI_ROOT_Z = 11.43; const WP_CAM_NEAR = 9;\n${oldSrc}; return updateWpPersp3dLayer;`)();
const gotOld = runPersp(updateOld);
let diffOld = 0;
for (const k of Object.keys(truthSPlus)) {
  const u = toUnityScreen(gotOld[k]);
  diffOld = Math.max(diffOld, Math.abs(u[0] - truthSPlus[k][0]), Math.abs(u[1] - truthSPlus[k][1]));
}
const ysOld = Object.values(gotOld).map((c) => spinePos[1] + kP * c[1]);
ok(diffOld > 400 && Math.min(...ysOld) < 300 && Math.max(...ysOld) < 500,
  `突變（舊版 R(+θ)）→ 四角偏離真值 ${diffOld.toFixed(1)} px、y 範圍 [${Math.min(...ysOld).toFixed(1)}, ${Math.max(...ysOld).toFixed(1)}]（S− 海面帶）→ 探針會紅`);

// ── 3. 源碼守衛：R(−θ) 公式與 R_euler 三軸取負 ──
ok(/const rx = lx \* cT \+ ly0 \* sT;/.test(pSrc[0]) && /const ry = -lx \* sT \+ ly0 \* cT;/.test(pSrc[0]),
  'updateWpPersp3dLayer 使用 R_z(−theta)（rx=lx·cosθ+ly·sinθ、ry=−lx·sinθ+ly·cosθ）');
ok(/const ex = -\(\(p && p\.rotX0 \|\| 0\) \+ sepRotX\);/.test(src)
  && /const ey = -\(\(p && p\.rotY0 \|\| 0\) \+ sepRotY\);/.test(src)
  && /const ez = -\(\(p && p\.rot0 \|\| 0\) \+ rotOL\);/.test(src),
  'particleBackfaceCulled rot3D 分支三軸角度取負（0xac1f3c R(−θ)）');

// ── 4. 背面剔除：同一條鏈下 277 廳 33 顆 Local billboard 全正面可見（含 BLK Dust L/C/R）──
const at = src.indexOf('function unityGammaToLinear(');
const end = src.indexOf('function spawnParticle(');
const cull = new Function(`const WP_UI_ROOT_Z = 11.43;\n${src.slice(at, end)}; return { particleCullMode, particleCullBack, particleAxes3, particleCamPos, particleCenter3d, particleBackfaceCulled };`)();
const cullModeOf = (s) => {
  if (s.matFloats && typeof s.matFloats._Cull_Mode === 'number') return s.matFloats._Cull_Mode;
  const pf = s.matParams && s.matParams.floats;
  return pf && typeof pf._Cull_Mode === 'number' ? pf._Cull_Mode : null;
};
const mmcMid = (c, dflt = 0) => {
  if (!c) return dflt;
  if (typeof c.v === 'number') return c.v;
  if (typeof c.min === 'number' && typeof c.max === 'number') return (c.min + c.max) / 2;
  return dflt;
};
const spawnRotOf = (s) => ({ rot0: mmcMid(s.startRotation), rotX0: s.rot3D ? mmcMid(s.startRotationX) : 0, rotY0: s.rot3D ? mmcMid(s.startRotationY) : 0 });
const lobbySys = { wpGroup: null };
let visible = 0, culled = 0;
const culledNames = [];
for (const [lb, h] of Object.entries(LP)) {
  if (lb === '_meta' || !h.systems) continue;
  for (const s of h.systems) {
    if (cullModeOf(s) !== 2 || s.renderMode !== 0) continue;
    if (!s.renderer || s.renderer.alignment !== 2) continue;
    if (!cull.particleAxes3(s, lobbySys)) continue;
    const p = { q: [0, 0, 0], ...spawnRotOf(s) };
    if (cull.particleBackfaceCulled(lobbySys, s, p, { sScale: (s.fullNet ?? 1) * (s.pxu ?? 1) })) { culled++; culledNames.push(`${lb} ${s.name}`); }
    else visible++;
  }
}
ok(visible === 33 && culled === 0, `277 廳 33 顆 Local billboard 全正面可見（visible=${visible} culled=${culled} ${culledNames.join('、')}）`);
const blk = [];
for (const s of (LP.ch0144_home?.systems || [])) if (typeof s.name === 'string' && s.name.includes('BLK Dust') && s.renderMode === 0) blk.push(s);
ok(blk.length === 3, `ch0144_home BLK Dust (L)(C)(R) 3 顆 renderMode=0（實際 ${blk.length}）`);
ok(blk.every((s) => !cull.particleBackfaceCulled(lobbySys, s, { q: [0, 0, 0], ...spawnRotOf(s) }, { sScale: (s.fullNet ?? 1) * (s.pxu ?? 1) })),
  'BLK Dust (L)(C)(R) 在 R(−θ) 鏈下 front-facing → 不剔除（舊版 R(+θ) 會全剔）');
// 突變：把 cull 內三軸取負改回正 → BLK Dust 會被剔除
const cullAt = src.indexOf('function particleBackfaceCulled(');
const cullSrc = src.slice(cullAt, end);
const mutSrc = cullSrc
  .replace('const ex = -((p && p.rotX0 || 0) + sepRotX);', 'const ex = (p && p.rotX0 || 0) + sepRotX;')
  .replace('const ey = -((p && p.rotY0 || 0) + sepRotY);', 'const ey = (p && p.rotY0 || 0) + sepRotY;')
  .replace('const ez = -((p && p.rot0 || 0) + rotOL);', 'const ez = (p && p.rot0 || 0) + rotOL;');
ok(mutSrc !== cullSrc, '突變替換必須命中（backface 三軸取負）');
const cullMut = new Function(`${src.slice(at, cullAt)}${mutSrc}; return { particleBackfaceCulled };`)();
ok(blk.every((s) => cullMut.particleBackfaceCulled(lobbySys, s, { q: [0, 0, 0], ...spawnRotOf(s) }, { sScale: (s.fullNet ?? 1) * (s.pxu ?? 1) })),
  '突變（舊版 R(+θ) cull）→ BLK Dust 3 顆全被剔除 → 探針會紅');

console.log(`floor_shadow_rot_sign_test: ${pass} pass / 0 fail`);
