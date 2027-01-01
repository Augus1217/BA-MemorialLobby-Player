// near_plane_clip_test.mjs — 機制 B Unity GPU 近平面裁切等價迴歸探針（2027-01-01）
// 依據：notes_arona_near_plane.md §1（Camera#145 perspective vfov 10° near=9 far=100，
// 近平面裁切 100% 發生在 GPU clip space：視空間深度 wz ≥ 9；builder 0xac1f3c 與 vertex
// shader 都不裁）＋主線參考值（player_frame_area.py／direct_poly.py，可重跑）：
//   未裁 ∩viewport＝328,274.3 px²、真裁＝240,694~240,698 px²（ratio 0.7333）、
//   grid verts wz<9＝34/81、交線 world I1(0.06378,−0.21424,9.0)–I2(−3.36655,−0.31973,9.0)
//   ＝Player 螢幕 (1003.95,667.62)→(−1359.70,740.31)。
// 已證非等價（探針必抓）：逐頂點把 Z 夾到 Zmin（沿光軸推回，投影仍在裁切線外側，
// 主線數值殘留 82.7%）；交點螢幕座標線性內插（透視非線性，面積錯 ~0.23%）。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const src = fs.readFileSync(path.join(ROOT, 'renderer/app.js'), 'utf8');
const WP = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/arona_workpage.json'), 'utf8'));
const dsfxMod = await import('../renderer/dsfx.js');

let pass = 0;
function ok(cond, msg) { assert.ok(cond, msg); pass++; }

// ── 面積換算用的固定參考框（spine=(960,1171.2)、kP=0.676923＝轉預設前的工作頁 charScale）──
// 裁切幾何在 layer（骨架）空間運算、與 runtime charScale 無關；面積期望值是在這個框下親算的固定值。
const WP_LC = 801.5;                                  // 1920×1040：UIRoot activeHeight/2
const WP_UI_ROOT_Z = 11.43, WP_CAM_NEAR = 9;
const wpZc = WP_UI_ROOT_Z * WP_LC;
const Zmin = (WP_CAM_NEAR - WP_UI_ROOT_Z) * (wpZc / WP_UI_ROOT_Z);   // −1947.645
const kP = (1920 / 3000) * (1 + 0.15 * ((2.1666667 - 1920 / 1040) / (2.1666667 - 1.3333333)));  // 0.676923（僅換算框）
const bx0R = -734.3337, by0R = -1041.1270;            // 主線參考（container.position）

// ── 1. updateWpPersp3dLayer 擷取（同 floor_shadow_rot_sign_test 的 slice 契約）──
const pSrc = src.match(/function updateWpPersp3dLayer\(sys, L, p, rotOL, bx, by\) \{[\s\S]*?\n\}/);
assert.ok(pSrc, '找不到 updateWpPersp3dLayer');
// 擷取的函式引用模組級常數 → harness 補上同值宣告（與 app.js 模組 scope 同值；若 app.js
// 常數值被改動，下方 E.7 的 Zmin 公式守衛會抓到）
const withConsts = (fnSrc) => `const WP_UI_ROOT_Z = 11.43; const WP_CAM_NEAR = 9;\n${fnSrc}`;
const updatePersp = new Function(`${withConsts(pSrc[0])}; return updateWpPersp3dLayer;`)();

const fsP = WP.fx.night.systems.find((s) => s.name === 'Floor Shadow' && (s.group || 'BGFX') === 'BGFX'
  && s.goActive !== false && s.ancInactive !== true);
assert.ok(fsP, '找不到夜間 Floor Shadow 資料');
const kz = wpZc / (wpZc + (fsP.world3d[2] || 0));
const bx0 = fsP.world3d[0] * kz, by0 = -(962 + (fsP.world3d[1] - 962) * kz);
const bx = fsP.startSize.v * (fsP.fullNet * fsP.pxu) * kz;
const by = fsP.startSizeY.v * (fsP.fullNet * fsP.pxu) * kz;
const fsPdef = Object.assign({}, fsP, { _wpPersp3d: true, _wpAxes3d: fsP.axes3d, _wpZc: wpZc, _wpPivot: fsP.renderer.pivot });
const sysF = { def: fsPdef, kz, container: { position: { x: bx0, y: by0 } } };
const p10 = { rot0: fsP.startRotation.v, anchorRoll: 0 };

// 幾何：dsfx.js 的 createSubdividedQuadGeometry(8,1,1,256)（81 網格頂點＋256 交點槽位）
const geo = dsfxMod.createSubdividedQuadGeometry(8, 1, 1, 256);
ok(geo.positions.length === (81 + 256) * 2 && geo.uvs.length === (81 + 256) * 2 && geo.indices.length === 8 * 8 * 12,
  `幾何 (8,1,1,256)：${geo.positions.length / 2} 頂點、indices ${geo.indices.length}（8²×12）`);
const L = { perspGeo: geo, perspKey: null };
updatePersp(sysF, L, p10, 0, bx, by);

// container-local → Player 螢幕：spine=(960,1171.2)、charScale=kP
const sp = (px, py) => [960 + kP * (px + bx0), 1171.2 + kP * (py + by0)];

// ── E.1 被索引參照頂點 wz<9 計數＝0；槽位 0..80 仍有 34 個 wz<9 ──
{
  const wz = (X, Y, Z) => WP_UI_ROOT_Z + Z / WP_LC;
  const side = 9;
  const belowGrid = [];
  for (let v = 0; v < 81; v++) {
    const i = v * 2;
    if (wz(0, 0, L.perspXYZ[v * 3 + 2]) < 9) belowGrid.push(v);
  }
  ok(belowGrid.length === 34, `positions 槽位 0..80 中仍有 ${belowGrid.length} 個 wz<9（期望 34＝裁切靠索引不靠改頂點）`);
  const refd = new Set();
  for (let t = 0; t < geo.indices.length; t += 3) {
    const a = geo.indices[t], b = geo.indices[t + 1], c = geo.indices[t + 2];
    if (a === 0 && b === 0 && c === 0) continue;
    refd.add(a); refd.add(b); refd.add(c);
  }
  const belowRef = [...refd].filter((v) => wz(0, 0, L.perspXYZ[v * 3 + 2]) < 9 - 1e-6);
  ok(belowRef.length === 0, `被索引參照的頂點中 wz<9−1e-6 計數＝${belowRef.length}（期望 0；GPU 近平面內不可能有頂點）`);
  ok(belowGrid.every((v) => !refd.has(v)), `34 個近平面前頂點全未被索引參照（max 槽位=${Math.max(...belowGrid)}）＝只靠索引剔除`);
}

// ── E.2 被索引三角形總面積（∩1920×1040）＝240,696±240 px²；突變 → 328,274±0.5%／34 個 wz<9 ──
{
  // Sutherland–Hodgman viewport 裁切＋扇形面積（Player 螢幕座標）
  const clip = (poly, keep, ix) => {
    const o = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      if (keep(a)) o.push(a);
      if (keep(a) !== keep(b)) o.push(ix(a, b));
    }
    return o;
  };
  const triAreaVP = (ia, ib, ic) => {
    let poly = [sp(geo.positions[ia * 2], geo.positions[ia * 2 + 1]),
      sp(geo.positions[ib * 2], geo.positions[ib * 2 + 1]),
      sp(geo.positions[ic * 2], geo.positions[ic * 2 + 1])];
    poly = clip(poly, (p) => p[0] >= 0, (a, b) => [0, a[1] + (0 - a[0]) / (b[0] - a[0]) * (b[1] - a[1])]);
    if (!poly.length) return 0;
    poly = clip(poly, (p) => p[0] <= 1920, (a, b) => [1920, a[1] + (1920 - a[0]) / (b[0] - a[0]) * (b[1] - a[1])]);
    if (!poly.length) return 0;
    poly = clip(poly, (p) => p[1] >= 0, (a, b) => [a[0] + (0 - a[1]) / (b[1] - a[1]) * (b[0] - a[0]), 0]);
    if (!poly.length) return 0;
    poly = clip(poly, (p) => p[1] <= 1040, (a, b) => [a[0] + (1040 - a[1]) / (b[1] - a[1]) * (b[0] - a[0]), 1040]);
    if (poly.length < 3) return 0;
    let s = 0;
    for (let i = 1; i < poly.length - 1; i++) {
      const [x0, y0] = poly[0], [x1, y1] = poly[i], [x2, y2] = poly[i + 1];
      s += 0.5 * ((x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0));
    }
    return Math.abs(s);
  };
  let area = 0;
  for (let t = 0; t < geo.indices.length; t += 3) {
    const a = geo.indices[t], b = geo.indices[t + 1], c = geo.indices[t + 2];
    if (a === 0 && b === 0 && c === 0) continue;
    area += triAreaVP(a, b, c);
  }
  ok(Math.abs(area - 240696) <= 240,
    `真裁切後被索引三角形 ∩viewport 總面積＝${area.toFixed(1)} px²（期望 240,696±240＝主線 240,694~240,698）`);
  ok(Math.abs(area / 328274.3 - 0.7333) < 0.001,
    `面積比＝${(area / 328274.3).toFixed(5)}（期望 ≈0.7333）`);

  // 突變 1：螢幕座標線性內插（錯誤法）→ 面積落 328,274±0.5% 附近（+549）→ 紅
  const lerpSrc = pSrc[0].replace(
    'pos[v * 2] = X * kzi - bx0;',
    'pos[v * 2] = pos[iA * 2] + t * (pos[iB * 2] - pos[iA * 2]);')
    .replace(
      'pos[v * 2 + 1] = -(962 + (Y - 962) * kzi) - by0;',
      'pos[v * 2 + 1] = pos[iA * 2 + 1] + t * (pos[iB * 2 + 1] - pos[iA * 2 + 1]);');
  ok(lerpSrc !== pSrc[0], '突變替換必須命中（螢幕座標線性內插）');
  const geoL = dsfxMod.createSubdividedQuadGeometry(8, 1, 1, 256);
  const LL = { perspGeo: geoL, perspKey: null };
  new Function(`${withConsts(lerpSrc)}; return updateWpPersp3dLayer;`)()(sysF, LL, p10, 0, bx, by);
  let areaL = 0;
  for (let t = 0; t < geoL.indices.length; t += 3) {
    const a = geoL.indices[t], b = geoL.indices[t + 1], c = geoL.indices[t + 2];
    if (a === 0 && b === 0 && c === 0) continue;
    areaL += triAreaVP2(geoL, a, b, c);
  }
  function triAreaVP2(g2, ia, ib, ic) {
    let poly = [sp(g2.positions[ia * 2], g2.positions[ia * 2 + 1]),
      sp(g2.positions[ib * 2], g2.positions[ib * 2 + 1]),
      sp(g2.positions[ic * 2], g2.positions[ic * 2 + 1])];
    poly = clip(poly, (p) => p[0] >= 0, (a, b) => [0, a[1] + (0 - a[0]) / (b[0] - a[0]) * (b[1] - a[1])]);
    if (!poly.length) return 0;
    poly = clip(poly, (p) => p[0] <= 1920, (a, b) => [1920, a[1] + (1920 - a[0]) / (b[0] - a[0]) * (b[1] - a[1])]);
    if (!poly.length) return 0;
    poly = clip(poly, (p) => p[1] >= 0, (a, b) => [a[0] + (0 - a[1]) / (b[1] - a[1]) * (b[0] - a[0]), 0]);
    if (!poly.length) return 0;
    poly = clip(poly, (p) => p[1] <= 1040, (a, b) => [a[0] + (1040 - a[1]) / (b[1] - a[1]) * (b[0] - a[0]), 1040]);
    if (poly.length < 3) return 0;
    let s = 0;
    for (let i = 1; i < poly.length - 1; i++) {
      const [x0, y0] = poly[0], [x1, y1] = poly[i], [x2, y2] = poly[i + 1];
      s += 0.5 * ((x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0));
    }
    return Math.abs(s);
  }
  ok(areaL > area + 240,
    `突變（螢幕座標線性內插）→ 面積 ${areaL.toFixed(1)} px² 偏離 ${ (areaL - area).toFixed(1)} px²（>240 容忍）→ 探針會紅`);

  // 突變 2：繞過裁切（把 Zmin 換成 −Infinity）→ 面積 328,274±0.5%、被參照 wz<9＝34
  const noClipSrc = pSrc[0].replace(
    'const Zmin = (WP_CAM_NEAR - WP_UI_ROOT_Z) * (wpZc / WP_UI_ROOT_Z);',
    'const Zmin = -Infinity;');
  ok(noClipSrc !== pSrc[0], '突變替換必須命中（Zmin=−Infinity）');
  const geoN = dsfxMod.createSubdividedQuadGeometry(8, 1, 1, 256);
  const LN = { perspGeo: geoN, perspKey: null };
  new Function(`${withConsts(noClipSrc)}; return updateWpPersp3dLayer;`)()(sysF, LN, p10, 0, bx, by);
  let areaN = 0;
  const refdN = new Set();
  for (let t = 0; t < geoN.indices.length; t += 3) {
    const a = geoN.indices[t], b = geoN.indices[t + 1], c = geoN.indices[t + 2];
    if (a === 0 && b === 0 && c === 0) continue;
    refdN.add(a); refdN.add(b); refdN.add(c);
    areaN += triAreaVP2(geoN, a, b, c);
  }
  const belowN = [...refdN].filter((v) => v < 81 && WP_UI_ROOT_Z + LN.perspXYZ[v * 3 + 2] / WP_LC < 9 - 1e-6);
  ok(Math.abs(areaN / 328274.3 - 1) < 0.005,
    `突變（無裁切）→ 面積 ${areaN.toFixed(1)} px²（期望 328,274±0.5%）→ 探針會紅`);
  ok(belowN.length === 34,
    `突變（無裁切）→ 被參照 wz<9 頂點＝${belowN.length}（期望 34）→ 探針會紅`);
}

// ── E.3 所有交點頂點（≥81）到交線 (1003.95,667.62)→(−1359.70,740.31) 距離 <0.5 px ──
{
  const P = [1003.95, 667.62], Q = [-1359.70, 740.31];
  const dx = Q[0] - P[0], dy = Q[1] - P[1], L2 = dx * dx + dy * dy;
  let maxD = 0, nI = 0;
  for (let v = 81; v < 337; v++) {
    const a = geo.indices.includes(v);
    if (!a) continue;
    const [px, py] = sp(geo.positions[v * 2], geo.positions[v * 2 + 1]);
    const d = Math.abs(dy * (px - P[0]) - dx * (py - P[1])) / Math.sqrt(L2);
    maxD = Math.max(maxD, d); nI++;
  }
  ok(nI > 0 && maxD < 0.5,
    `${nI} 個被索引交點頂點到近平面交線最大距離 ${maxD.toExponential(2)} px < 0.5（主線 I1/I2 直線）`);
}

// ── E.4 UV／位置內插自洽：每個交點頂點位於網格某條原邊上──
// uv＝該原邊兩端網格 uv 以 t 內插（<1e-6）、X/Y 同理，且 t 由兩端 Z 求出（＝演算法只用 Z 求 t，
// UV/X/Y 都用同一 t ⇒ 一致性成立）。原邊集合＝createSubdividedQuadGeometry 預設排法的每個 cell
// 邊（i00,i10)/(i10,i11)/(i11,i00)/(i11,i01)/(i01,i00)，兩端皆網格頂點（<81）。
{
  const side = 9;
  const edges = [];
  for (let iv = 0; iv < 8; iv++) for (let iu = 0; iu < 8; iu++) {
    const i00 = iv * side + iu, i10 = i00 + 1, i11 = i00 + side + 1, i01 = i00 + side;
    edges.push([i00, i10], [i10, i11], [i11, i00], [i11, i01], [i01, i00]);
  }
  const refd = new Set();
  for (let t0 = 0; t0 < geo.indices.length; t0 += 3) {
    const a = geo.indices[t0], b = geo.indices[t0 + 1], c = geo.indices[t0 + 2];
    if (a === 0 && b === 0 && c === 0) continue;
    refd.add(a); refd.add(b); refd.add(c);
  }
  let checked = 0;
  for (const v of [...refd].filter((x) => x >= 81).sort((a, b) => a - b)) {
    const uvx = geo.uvs[v * 2], uvy = geo.uvs[v * 2 + 1];
    const px = L.perspXYZ[v * 3], py = L.perspXYZ[v * 3 + 1];
    let found = null;
    for (const [e0, e1] of edges) {
      const z0 = L.perspXYZ[e0 * 3 + 2], z1 = L.perspXYZ[e1 * 3 + 2];
      if (Math.abs(z1 - z0) < 1e-12) continue;
      const tt = (Zmin - z0) / (z1 - z0);
      if (!(tt > 0 && tt < 1)) continue;
      const u = geo.uvs[e0 * 2] + tt * (geo.uvs[e1 * 2] - geo.uvs[e0 * 2]);
      const w = geo.uvs[e0 * 2 + 1] + tt * (geo.uvs[e1 * 2 + 1] - geo.uvs[e0 * 2 + 1]);
      if (Math.abs(u - uvx) < 1e-6 && Math.abs(w - uvy) < 1e-6) { found = [e0, e1, tt]; break; }
    }
    assert.ok(found, `交點頂點 ${v} 的 uv (${uvx.toFixed(6)},${uvy.toFixed(6)}) 不落在任何網格原邊的 UV 內插上`);
    const [e0, e1, tt] = found;
    const Xe = L.perspXYZ[e0 * 3] + tt * (L.perspXYZ[e1 * 3] - L.perspXYZ[e0 * 3]);
    const Ye = L.perspXYZ[e0 * 3 + 1] + tt * (L.perspXYZ[e1 * 3 + 1] - L.perspXYZ[e0 * 3 + 1]);
    ok(Math.abs(Xe - px) < 1e-6 && Math.abs(Ye - py) < 1e-6,
      `交點頂點 ${v}：X/Y＝原邊 (${e0},${e1}) 兩端以 t=${tt.toFixed(6)}（由兩端 Z 求出）內插一致`);
    checked++;
  }
  ok(checked === 48, `UV 內插自洽：${checked} 個被索引交點全數通過（期望 48＝24 個跨 Zmin 三角形）`);
}

// ── E.5 無近裁切需求（axes3d z 分量全 0 → 恆 wz=11.43）：indices 與預設排法逐位相同、額外槽位 uv 全 0 ──
{
  const axFlat = fsP.axes3d.map((r) => [r[0], r[1], 0]);
  const defFlat = Object.assign({}, fsP, { _wpPersp3d: true, _wpAxes3d: axFlat, _wpZc: wpZc, _wpPivot: fsP.renderer.pivot });
  const sysFlat = { def: defFlat, kz, container: { position: { x: bx0, y: by0 } } };
  const geoF = dsfxMod.createSubdividedQuadGeometry(8, 1, 1, 256);
  const LF = { perspGeo: geoF, perspKey: null };
  updatePersp(sysFlat, LF, p10, 0, bx, by);
  const geoD = dsfxMod.createSubdividedQuadGeometry(8, 1, 1);
  ok(geoF.indices.length === geoD.indices.length * 2
    && geoF.indices.subarray(0, geoD.indices.length).every((v, i) => v === geoD.indices[i])
    && geoF.indices.subarray(geoD.indices.length).every((v) => v === 0),
    'z=0 幾何：geo.indices 前 N²·6 與 createSubdividedQuadGeometry(8,1,1) 預設排法逐位相同、尾端全 0');
  let extraUVnz = 0, extraPosWz = 0;
  for (let v = 81; v < 337; v++) {
    if (geoF.uvs[v * 2] !== 0 || geoF.uvs[v * 2 + 1] !== 0) extraUVnz++;
  }
  ok(extraUVnz === 0, 'z=0 幾何：額外槽位 81..336 的 uvs 全 0（無交點被寫）');
  for (let v = 0; v < 81; v++) {
    const wz = WP_UI_ROOT_Z + LF.perspXYZ[v * 3 + 2] / WP_LC;
    if (wz < 9 - 1e-6) extraPosWz++;
  }
  ok(extraPosWz === 0, `z=0 幾何：全部網格頂點 wz=11.43（恆 ≥9；實數 wz<9 計數 ${extraPosWz}）`);
}

// ── E.6 createSubdividedQuadGeometry(8,1,1)≡(8,1,1,0) 逐位相同；(8,1,1,16) 長度正確 ──
{
  const g1 = dsfxMod.createSubdividedQuadGeometry(8, 1, 1);
  const g2 = dsfxMod.createSubdividedQuadGeometry(8, 1, 1, 0);
  ok(g1.positions.length === g2.positions.length && g1.positions.every((v, i) => v === g2.positions[i])
    && g1.uvs.length === g2.uvs.length && g1.uvs.every((v, i) => v === g2.uvs[i])
    && g1.indices.length === g2.indices.length && g1.indices.every((v, i) => v === g2.indices[i]),
    'createSubdividedQuadGeometry(8,1,1) 與 (8,1,1,0) 三陣列逐位相同');
  // 預設排法硬編碼檢查（i00,i10,i11 / i00,i11,i01；uv=(u/N,1−v/N)）
  const side = 9; let kk = 0; const want = new Uint32Array(8 * 8 * 6);
  for (let iv = 0; iv < 8; iv++) for (let iu = 0; iu < 8; iu++) {
    const i00 = iv * side + iu, i10 = i00 + 1, i11 = i00 + side + 1, i01 = i00 + side;
    want[kk++] = i00; want[kk++] = i10; want[kk++] = i11;
    want[kk++] = i00; want[kk++] = i11; want[kk++] = i01;
  }
  ok(g1.indices.every((v, i) => v === want[i]), '預設索引排法＝硬編碼 (i00,i10,i11)/(i00,i11,i01)');
  ok(g1.uvs[0] === 0 && g1.uvs[1] === 1 && g1.uvs[2] === 1 / 8 && g1.uvs[3] === 1, '預設 aUV=(u/tx,(1−v)/ty) 方向');
  const g16 = dsfxMod.createSubdividedQuadGeometry(8, 1, 1, 16);
  ok(g16.positions.length === (81 + 16) * 2 && g16.uvs.length === (81 + 16) * 2 && g16.indices.length === 8 * 8 * 12,
    `(8,1,1,16)：${g16.positions.length / 2} 頂點、indices ${g16.indices.length}（容量式）`);
  const g7 = dsfxMod.createSubdividedQuadGeometry(7, 2, 3, 8);
  ok(g7.positions.length === (64 + 8) * 2 && g7.uvs.length === (64 + 8) * 2 && g7.indices.length === 7 * 7 * 12,
    `(7,2,3,8)：${g7.positions.length / 2} 頂點、indices ${g7.indices.length}（tx/ty 影響 uv 步長）`);
}

// ── E.7 源碼守衛：Sutherland–Hodgman token、WP_CAM_NEAR／WP_UI_ROOT_Z、禁止 Z 夾 Zmin ──
{
  ok(/WP_CAM_NEAR/.test(pSrc[0]) && /WP_UI_ROOT_Z/.test(pSrc[0]),
    'updateWpPersp3dLayer 內使用 WP_CAM_NEAR／WP_UI_ROOT_Z 常數');
  ok(/Sutherland|sutherland|Hodgman|hodgman/.test(pSrc[0]),
    'updateWpPersp3dLayer 源碼含 Sutherland–Hodgman 標記（註解）');
  ok(/Zmin = \(WP_CAM_NEAR - WP_UI_ROOT_Z\) \* \(wpZc \/ WP_UI_ROOT_Z\);/.test(pSrc[0]),
    'Zmin＝(WP_CAM_NEAR−WP_UI_ROOT_Z)·(wpZc/WP_UI_ROOT_Z)（＝(9−11.43)·wpLc）');
  // 禁止「逐頂點把 Z 夾到 Zmin」的實作（夾 Z 後照舊投影＝非等價；主線數值殘留 82.7%）
  ok(!/Z = Math\.max\(Zmin/.test(pSrc[0]) && !/Zmin\)\);.*Math\.max/.test(pSrc[0]),
    '無「Z=Math.max(Zmin,…)」逐頂點夾 Z 寫法（非等價，禁止）');
  ok(/const _wpPersp3d|_wpZc = WP_UI_ROOT_Z \* wpLc;/.test(src)
    && !/sys\._wpZc = 11\.43 \* wpLc;/.test(src)
    && !/const wpZc = 11\.43 \* wpLc;/.test(src),
    '17130/17175 的 11.43 字面已改用 WP_UI_ROOT_Z');
  ok(!/createSubdividedQuadGeometry\(WP_PERSP_GRID, txP, tyP\);/.test(src)
    && /createSubdividedQuadGeometry\(WP_PERSP_GRID, txP, tyP, WP_PERSP_GRID \* WP_PERSP_GRID \* 4\);/.test(src),
    'makeLayerDsfxPersp 呼叫帶第 4 參 WP_PERSP_GRID²×4＝256');
  // perspKey 快取鍵未改
  ok(/const key = `\$\{Wu\},\$\{Hu\},\$\{theta\}`;/.test(pSrc[0]), 'perspKey 快取鍵維持 Wu,Hu,theta 不變');
  ok(/if \(L\.perspKey === key\) return;/.test(pSrc[0]), 'perspKey 快取行為不變');
}

console.log(`near_plane_clip_test: ${pass} pass / 0 fail`);
