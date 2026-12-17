// ShapeModule 發射位置取樣 — 獨立參考實作
//
// 權威：
//   * 官方 ParticleSystemShapeType 文件（game_semantics §2）：Box 的 m_Scale 是
//     全尺寸、粒子在 ±scale/2 內均勻；Box 發射方向＝面法線 +Z。
//   * Unity 的 radiusThickness 語意：1＝全實心、0＝表面（球用 cbrt 體積均勻、
//     圓盤用 sqrt 面積均勻）。
//   * arc：Unity 的 ShapeModule.arc 從局部 +X 起算、朝 +Y 逆時針掃 [0,arc]
//     （mech_audit round3 取證：ArcHandle.cs:125/135-136/144）。
//   * BoxShell/BoxEdge/Rectangle 的面/邊/面取樣：Unity 文件語意；面積/長度加權。
//
// 本庫實際出現的 type：0,2,4,5,8,10,12,15,16,18（2026-11-22 census）。
// 未出現但一併實作：1,3,7,9,17（標 UNPROVEN，見 verdictOf）。
//
// 本檔不 import app.js。回傳 GO/本地空間座標（未投影）。

const TAU = Math.PI * 2;
const clamp01 = (x) => Math.max(0, Math.min(1, x));

/** 形狀語意的證據等級（題庫用；UNPROVEN 的機制不得列入「必須全過」集合）。 */
export const SHAPE_VERDICT = {
  0: 'PROVEN', 1: 'PROVEN', 2: 'PROVEN', 3: 'PROVEN',
  4: 'PROVEN', 5: 'PROVEN', 7: 'UNPROVEN', 8: 'PROVEN', 9: 'UNPROVEN',
  10: 'PROVEN', 11: 'PROVEN', 12: 'PROVEN', 15: 'PROVEN', 16: 'PROVEN',
  17: 'UNPROVEN', 18: 'PROVEN', 19: 'UNPROVEN', 20: 'UNPROVEN',
};

/**
 * @param {object} def 系統資料
 * @param {() => number} rnd
 * @param {object} [opts]
 * @param {'native'|'product'|'unity'} [opts.randomPosMode='native']
 *    randomPositionAmount 的語意未證（N4 UNPROVEN）。'product'＝現行產品的
 *    最小解讀（半尺度×randomPos）；'unity'＝全尺度×randomPos。兩者都保留，
 *    題庫把此機制標 UNPROVEN。
 */
export function sampleShape(def, rnd, opts = {}) {
  const sh = def.shape || {};
  if (sh.enabled === false) return [0, 0, 0]; // 模組關閉＝全部從原點
  const st = sh.type ?? 5;
  const sx = sh.scale?.[0] || 0, sy = sh.scale?.[1] || 0, sz = sh.scale?.[2] || 0;
  const hx = sx / 2, hy = sy / 2, hz = sz / 2;
  let x = 0, y = 0, z = 0;

  if (st === 5 || st === 15 || st === 16 || st === 18) {
    if (st === 15) {
      // 殼：依面積權重選面，面上均勻，再依 thickness 往內縮
      const th = sh.thickness || [0, 0, 0];
      const area = [Math.max(1e-6, hy * hz), Math.max(1e-6, hx * hz), Math.max(1e-6, hx * hy)];
      const tot = area[0] * 2 + area[1] * 2 + area[2] * 2;
      let pick = rnd() * tot, axis = 0, sign = 1;
      for (let i = 0; i < 3; i++) {
        for (const sg of [1, -1]) {
          if (pick < area[i]) { axis = i; sign = sg; pick = -1; break; }
          pick -= area[i];
        }
        if (pick < 0) break;
      }
      const u = rnd(), v = rnd();
      const half = [hx, hy, hz];
      const inset = Math.max(0, th[axis] || 0) * rnd();
      const p = [0, 0, 0];
      const o1 = (axis + 1) % 3, o2 = (axis + 2) % 3;
      p[axis] = sign * Math.max(0, half[axis] - inset);
      p[o1] = (u * 2 - 1) * half[o1];
      p[o2] = (v * 2 - 1) * half[o2];
      [x, y, z] = p;
    } else if (st === 16) {
      // 邊：12 條邊依長度權重
      const lens = [hx, hy, hz];
      const tot = 4 * (lens[0] + lens[1] + lens[2]);
      let pick = rnd() * Math.max(1e-6, tot), dir = 0;
      for (let i = 0; i < 3; i++) {
        const w = 4 * lens[i];
        if (pick < w) { dir = i; break; }
        pick -= w;
      }
      const t = rnd() * 2 - 1;
      const s1 = rnd() < 0.5 ? 1 : -1, s2 = rnd() < 0.5 ? 1 : -1;
      const half = [hx, hy, hz];
      const o1 = (dir + 1) % 3, o2 = (dir + 2) % 3;
      const p = [0, 0, 0];
      p[dir] = t * half[dir];
      p[o1] = s1 * half[o1];
      p[o2] = s2 * half[o2];
      [x, y, z] = p;
    } else if (st === 18) {
      x = (rnd() - 0.5) * sx;
      y = (rnd() - 0.5) * sy;
      z = 0;
    } else {
      x = (rnd() - 0.5) * sx;
      y = (rnd() - 0.5) * sy;
      z = (rnd() - 0.5) * sz;
    }
  } else if (st === 0 || st === 1 || st === 2 || st === 3) {
    // 球/半球（0/2 體積、1/3 表面）
    const rr = sh.radius ?? 1;
    const th = clamp01(def.radiusThickness ?? 1);
    const shell = st === 1 || st === 3;
    const u = rnd();
    const r = shell ? rr : rr * Math.cbrt(th * th * th + u * (1 - th * th * th));
    let dz = rnd() * 2 - 1;
    if (st === 2 || st === 3) dz = Math.abs(dz);
    const phi = rnd() * TAU;
    const sxy = Math.sqrt(Math.max(0, 1 - dz * dz));
    x = sxy * Math.cos(phi) * r;
    y = sxy * Math.sin(phi) * r;
    z = dz * r;
  } else if (st === 10 || st === 11 || st === 4 || st === 7 || st === 8 || st === 9) {
    // 徑向系：圓/錐
    const rr = sh.radius ?? 1;
    const th = clamp01(def.radiusThickness ?? 1);
    const arc = (sh.arc ?? 360) * Math.PI / 180;
    const a2 = arc >= TAU - 1e-4 ? rnd() * TAU : rnd() * arc;
    const u = rnd();
    let rad = st === 11 ? rr : rr * Math.sqrt(Math.max(0, th * th + u * (1 - th * th)));
    const coneLen = (st === 8 || st === 9) ? (sh.length || 0) : 0;
    if (coneLen > 1e-6) {
      // 體積取樣：截面半徑 ∝ t ⇒ 體積 ∝ t² ⇒ t = u^(1/3)。
      // st===9（ConeVolumeShell）Unity 文件是「錐體表面」；本庫 0 顆，未證，
      // 先與體積同式（SHAPE_VERDICT 標 UNPROVEN）。
      const tt = Math.cbrt(rnd());
      rad *= tt;
      z = coneLen * tt;
    }
    x = Math.cos(a2) * rad;
    y = Math.sin(a2) * rad;
  } else if (st === 12) {
    // SingleSidedEdge：沿 X 的一條線
    x = (rnd() * 2 - 1) * (sh.radius ?? sh.scale?.[0] ?? 1);
  } else if (st === 17) {
    // Donut：XY 平面圓環（環半徑 donutRadius、管半徑 radius）；本庫 0 顆、UNPROVEN。
    const R = sh.donutRadius ?? 0.2, r = sh.radius ?? 1;
    const a = rnd() * TAU;
    const tube = Math.sqrt(rnd()) * r;
    const b = rnd() * TAU;
    x = Math.cos(a) * (R + tube * Math.cos(b));
    y = Math.sin(a) * (R + tube * Math.cos(b));
    z = tube * Math.sin(b);
  } else if (st === 19 || st === 20) {
    // Sprite/SpriteRenderer shape：本庫 0 顆；以矩形近似（UNPROVEN）。
    x = (rnd() - 0.5) * sx;
    y = (rnd() - 0.5) * sy;
  }

  // R3 native：M1 = R(m_Rotation)·diag(m_Scale) 對非盒 shape 也一樣（盒系 sx/sy/sz 已是全尺寸）。
  if (st !== 5 && st !== 15 && st !== 16 && st !== 18 && st !== 19 && st !== 20) {
    x *= sh.scale?.[0] ?? 1; y *= sh.scale?.[1] ?? 1; z *= sh.scale?.[2] ?? 1;
  }
  // randomPositionAmount（R2 native PROVEN）：rpa × 單位球面均勻向量 × m_Scale，local 加（旋轉前）。
  const rp = def.dirMod && def.dirMod.randomPos > 0 ? def.dirMod.randomPos : 0;
  const rpMode = opts.randomPosMode ?? 'native';
  if (rp > 0 && rpMode === 'native') {
    const uz = rnd() * 2 - 1;
    const phi = rnd() * Math.PI * 2;
    const ur = Math.sqrt(Math.max(0, 1 - uz * uz));
    x += ur * Math.cos(phi) * rp * (sh.scale?.[0] ?? 1);
    y += ur * Math.sin(phi) * rp * (sh.scale?.[1] ?? 1);
    z += uz * rp * (sh.scale?.[2] ?? 1);
  }
  // shape 旋轉（Z→Y→X；Unity ShapeModule rotation 的乘積次序）
  const rz = (sh.rotZ || 0) * Math.PI / 180;
  if (rz) {
    const c = Math.cos(rz), s = Math.sin(rz);
    const nx = x * c - y * s, ny = x * s + y * c;
    x = nx; y = ny;
  }
  const ry = (sh.rotY || 0) * Math.PI / 180;
  if (ry) {
    const c = Math.cos(ry), s = Math.sin(ry);
    const nx = x * c + z * s, nz = -x * s + z * c;
    x = nx; z = nz;
  }
  const rx = (sh.rotX || 0) * Math.PI / 180;
  if (rx) {
    const c = Math.cos(rx), s = Math.sin(rx);
    const ny = y * c - z * s, nz = y * s + z * c;
    y = ny; z = nz;
  }
  // shape 平移：native 在 R·diag(scale) 之後才加、不經 m_Rotation（R3）。
  x += sh.pos?.[0] || 0; y += sh.pos?.[1] || 0; z += sh.pos?.[2] || 0;

  // legacy randomPos modes（'product'/'unity'）：舊語意（旋轉後加、0.5/radius×2），僅對照用。
  if (rp > 0 && rpMode !== 'native') {
    const boxy = (st === 5 || st === 15 || st === 16 || st === 18);
    const kx = boxy ? sx : (sh.radius ?? 1) * 2;
    const ky = boxy ? sy : (sh.radius ?? 1) * 2;
    const kz = boxy ? sz : 0;
    const amt = rpMode === 'unity' ? rp : rp * 0.5;
    x += (rnd() * 2 - 1) * kx * amt;
    y += (rnd() * 2 - 1) * ky * amt;
    z += (rnd() * 2 - 1) * kz * amt;
  }
  return [x, y, z];
}
