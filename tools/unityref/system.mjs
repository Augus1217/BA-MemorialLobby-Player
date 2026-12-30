// 全系統粒子模擬器（參考實作）— 逐幀狀態機
//
// 用途：① 題庫的期望值來源；② 與 app.js 的逐粒子 trace 對照（同一出生參數重播）；
// ③ 全庫等價類掃描。
//
// 出生取樣順序＝引擎的 RNG 契約（同一 seed 可與 window.__baBirthSample 逐值對照）：
//   shape → life → size → sizeY → rot0 → rotX/rotY → velocityOL(x,y,z,orbital,radial,
//   speedModifier) → forceOL → startSpeed → clamp(limit,magnitude,limitY,limitZ,drag)
//   → gradU → uvR → startFrame → flip → uvRow → startColor → randomizeDirection → subemit
// 每個 MinMaxCurve 呼叫都先抽一個「時間」再抽值（引擎 Evaluate 契約；scalar 也抽時間）。
//
// 本檔不 import app.js。

import { rngForSystem } from './rng.mjs';
import { evalMinMaxCurve, evalStartColor } from './curves.mjs';
import { sysAxes, goProj, worldToLocal, flipSigns } from './projection.mjs';
import { sampleShape } from './shape.mjs';
import { createEmissionState, stepEmission } from './emission.mjs';
import { stepMotion } from './motion.mjs';
import {
  sizeOverLifetime, rotationOverLifetime, colorOverLifetime,
  colorBySpeed, sizeBySpeed, startFrameAt, uvFrameIndex,
} from './lifetime.mjs';

/**
 * 建立系統模擬器。
 * @param {object} def 系統資料
 * @param {object} [opts]
 * @param {number} [opts.seed=0] autoRandomSeed 系統的執行期 seed
 * @param {number} [opts.psLocal=400]
 * @param {number} [opts.viewportPx=Infinity]
 * @param {'immediate'|'accumulator'} [opts.emitPhase='immediate']
 * @param {'native'|'product'|'unity'} [opts.randomPosMode='native']（未指定 → shape.mjs 預設 native）
 */
export function createSystem(def, opts = {}) {
  const sys = {
    def,
    opts,
    rng: rngForSystem(def, opts.seed ?? 0),
    emission: createEmissionState(def),
    axes: sysAxes(def, opts),
    parts: [],
    time: 0,
    nextId: 1,
    spawnCount: 0,
    droppedCount: 0,
    depth: opts.depth ?? 0,
    subs: null,
  };
  // 子發射器（SubModule type 0＝birth）：建立目標系統實例。同一目標共用一個
  // 實例（不是每顆父粒子一份）。depth 上限 3 與引擎一致；registry＝path_id→def。
  if (opts.registry && sys.depth < 3 && Array.isArray(def.subEmitters)) {
    const subs = [];
    for (const se of def.subEmitters) {
      if ((se.type | 0) !== 0) continue;
      const tgtDef = opts.registry.get(String(se.target));
      if (!tgtDef) continue;
      const tgt = createSystem(tgtDef, {
        ...opts,
        depth: sys.depth + 1,
        seed: (opts.seed ?? 0) + 1,
      });
      subs.push({
        probability: se.probability ?? 1,
        properties: se.properties | 0,
        tgt,
      });
    }
    if (subs.length) sys.subs = subs;
  }
  return sys;
}

// Linear 色彩空間（libunity Mathf.GammaToLinearSpace 0xf4458；notes_fs_cull_color §2.1）：
// Unity Linear 專案把 startColor 的 rgb sRGB→Linear 後才送 shader（PSR m_ApplyActiveColorSpace=True）。
// ≤0.04045 → v/12.92；<1 → ((v+0.055)/1.055)^2.4；≥1 → v^2.2。alpha 不轉。
export function unityGammaToLinear(v) {
  if (v <= 0.04045) return v / 12.92;
  if (v < 1) return Math.pow((v + 0.055) / 1.055, 2.4);
  return Math.pow(v, 2.2);
}

/** 依引擎契約抽一顆粒子的出生參數。 */
export function spawnParticle(sys, opts = {}) {
  const d = sys.def;
  const rng = sys.rng;
  const ax = sys.axes;
  const sh = d.shape || {};
  const st = sh.type ?? 5;
  const shapeOn = sh.enabled !== false;
  const rndTime = () => rng();

  // 1) shape
  let g = shapeOn ? sampleShape(d, rng, { randomPosMode: sys.opts.randomPosMode }) : [0, 0, 0];
  if (opts.origin) {
    g = [opts.origin.q[0], opts.origin.q[1], opts.origin.q[2]];
  }
  const [ox, oy] = goProj(ax, g[0], g[1], g[2], ax.sScale);

  // 2) 初始模組（時間抽樣 + 值抽樣）
  let life = evalMinMaxCurve(d.startLifetime, rndTime(), rng);
  let size = evalMinMaxCurve(d.startSize, rndTime(), rng) * ax.sizeMul;
  const sizeY = (d.size3D && d.startSizeY)
    ? evalMinMaxCurve(d.startSizeY, rndTime(), rng) * ax.sizeMul : null;
  let rot0 = evalMinMaxCurve(d.startRotation, rndTime(), rng);
  let rotX0 = 0, rotY0 = 0;
  if (d.rot3D) {
    rotX0 = evalMinMaxCurve(d.startRotationX, rndTime(), rng);
    rotY0 = evalMinMaxCurve(d.startRotationY, rndTime(), rng);
  }
  if (opts.size != null) size = opts.size;
  if (opts.rot0 != null) rot0 = opts.rot0;
  const sizeWorld = size / (ax.sizeMul || 1);

  // 3) velocityOL
  const gv = [0, 0, 0];
  let orb = null, rad = 0, spd = 1;
  if (d.velocityOL) {
    gv[0] = evalMinMaxCurve(d.velocityOL.x, rndTime(), rng);
    gv[1] = evalMinMaxCurve(d.velocityOL.y, rndTime(), rng);
    gv[2] = evalMinMaxCurve(d.velocityOL.z, rndTime(), rng);
    const wrotV = Array.isArray(d.velocityOL.wRot) ? d.velocityOL.wRot : null;
    if (wrotV) {
      const lv = worldToLocal(wrotV, gv);
      gv[0] = lv[0]; gv[1] = lv[1]; gv[2] = lv[2];
    }
    if (d.velocityOL.orbital) {
      let o = d.velocityOL.orbital.map((m) => evalMinMaxCurve(m, rndTime(), rng));
      const wrotO = Array.isArray(d.velocityOL.wRot) ? d.velocityOL.wRot : null;
      if (wrotO && o.some((x) => Math.abs(x) > 1e-9)) o = worldToLocal(wrotO, o);
      if (o.some((x) => Math.abs(x) > 1e-9)) orb = o;
    }
    if (d.velocityOL.radial) {
      const rd = evalMinMaxCurve(d.velocityOL.radial, rndTime(), rng);
      if (Math.abs(rd) > 1e-9) rad = rd;
    }
    if (d.velocityOL.speedModifier) {
      const sm = evalMinMaxCurve(d.velocityOL.speedModifier, rndTime(), rng);
      if (Math.abs(sm - 1) > 1e-9) spd = Math.max(0, sm);
    }
  }

  // 4) gravity（世界 -Y 加速度；native 不乘 scale）
  const gravMul = sys.opts.gravMul ?? 1;
  const gravWorld = d.gravity ? d.gravity * 9.81 * gravMul : 0;
  let gravCurve = null;
  if (d.gravityCurve && d.gravityCurve.mode !== 'scalar' && d.gravityCurve.mode !== 'constant') {
    gravCurve = d.gravityCurve;
  }
  const gravRot = (d.velocityOL && Array.isArray(d.velocityOL.wRot)) ? d.velocityOL.wRot : null;

  // 5) forceOL
  let f = null;
  if (d.forceOL) {
    f = [
      evalMinMaxCurve(d.forceOL.x, rndTime(), rng),
      evalMinMaxCurve(d.forceOL.y, rndTime(), rng),
      evalMinMaxCurve(d.forceOL.z, rndTime(), rng),
    ];
    const wrotF = Array.isArray(d.forceOL.wRot) ? d.forceOL.wRot : null;
    if (wrotF) f = worldToLocal(wrotF, f);
    if (!f.some((x) => Math.abs(x) > 1e-9)) f = null;
  }

  // 6) startSpeed（方向）
  {
    const spd0 = evalMinMaxCurve(d.startSpeed, rndTime(), rng);
    if (spd0 > 1e-9) {
      let dx = 0, dy = 0, dz = 0;
      if (st === 4 || st === 8 || st === 9) {
        const half = (sh.angle ?? 25) * Math.PI / 180;
        const phi = rng() * Math.PI * 2;
        const cosT = 1 - rng() * (1 - Math.cos(half));
        const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
        dx = spd0 * sinT * Math.cos(phi);
        dy = spd0 * sinT * Math.sin(phi);
        dz = spd0 * cosT;
      } else if (st === 0 || st === 2) {
        const phi = rng() * Math.PI * 2;
        const m = spd0 * Math.sqrt(rng());
        dx = Math.cos(phi) * m; dy = Math.sin(phi) * m;
      } else if (ax.zSane) {
        dz = spd0;
      }
      const dm = shapeOn ? d.dirMod : null;
      if (dm && (dm.randomDir > 0 || dm.spherical > 0)) {
        const nrm = (v) => { const L = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / L, v[1] / L, v[2] / L]; };
        const rr = () => {
          const z = rng() * 2 - 1, ph = rng() * Math.PI * 2;
          const s = Math.sqrt(Math.max(0, 1 - z * z));
          return [s * Math.cos(ph), s * Math.sin(ph), z];
        };
        let d1 = nrm([dx, dy, dz]);
        if (dm.randomDir > 0) {
          const q = rr(), k = Math.min(1, dm.randomDir);
          d1 = nrm([d1[0] + (q[0] - d1[0]) * k, d1[1] + (q[1] - d1[1]) * k, d1[2] + (q[2] - d1[2]) * k]);
        }
        if (dm.spherical > 0) {
          const q = rr(), k = Math.min(1, dm.spherical);
          d1 = nrm([d1[0] + (q[0] - d1[0]) * k, d1[1] + (q[1] - d1[1]) * k, d1[2] + (q[2] - d1[2]) * k]);
        }
        dx = d1[0] * spd0; dy = d1[1] * spd0; dz = d1[2] * spd0;
      }
      gv[0] += dx; gv[1] += dy; gv[2] += dz;
    }
  }

  // 7) clampVelocity（LimitVelocityOverLifetime）
  let clampSpec = null, drag = 0, multDragBySize = false, multDragByVel = false;
  if (d.clampVelocity) {
    const cvv = d.clampVelocity;
    const lim = evalMinMaxCurve(cvv.limit || { mode: 'scalar', v: 0 }, rndTime(), rng);
    if (lim > 1e-9) {
      const sep = !!cvv.separateAxis;
      const mag = cvv.magnitude;
      const magL = mag && mag.mode !== '__fallback__' ? evalMinMaxCurve(mag, rndTime(), rng) : null;
      const limY = sep ? evalMinMaxCurve(cvv.limitY || { mode: 'scalar', v: 0 }, rndTime(), rng) : lim;
      const limZ = sep ? evalMinMaxCurve(cvv.limitZ || { mode: 'scalar', v: 0 }, rndTime(), rng) : lim;
      clampSpec = {
        limit: lim, limitY: limY, limitZ: limZ,
        separateAxis: sep, dampen: cvv.dampen || 0, magnitude: magL,
      };
      const dg = cvv.drag ? evalMinMaxCurve(cvv.drag, rndTime(), rng) : 0;
      if (dg > 1e-9) drag = dg;
      multDragBySize = !!cvv.multDragBySize;
      multDragByVel = !!cvv.multDragByVel;
    }
  }

  // 8) 出生隨數（順序＝引擎契約）
  const gradU = rng();
  const uvR = rng();
  const uvStartFrame = startFrameAt(d, rng);
  const flip = flipSigns(d, rng);
  const uvRow = (d.uvAnim?.type === 1 && (d.uvRowMode ?? 0) === 1) ? rng() : null;
  const sc = evalStartColor(d.startColor, gradU, rng);
  if (d.randomizeDirection) {
    const pr = Math.min(1, Math.abs(d.randomizeDirection));
    if (rng() < pr) rot0 = -rot0;
  }

  const p = {
    id: sys.nextId++,
    age: 0,
    life: Math.max(0.05, life),
    q: [g[0], g[1], g[2]],
    v: gv,
    f,
    orb,
    orbC: null,               // ORB_OFFSETS 表在 app.js；參考實作預設無偏移（見 README）
    rad,
    spd,
    clampSpec,
    drag,
    multDragBySize,
    multDragByVel,
    size,
    sizeY,
    sizeWorld,
    rot0,
    rotX0,
    rotY0,
    // Linear 色彩空間：startColor rgb 進 shader 前 sRGB→Linear（alpha 不轉）— 與 app.js 同步。
    rgb: [unityGammaToLinear(sc.rgb[0]), unityGammaToLinear(sc.rgb[1]), unityGammaToLinear(sc.rgb[2])],
    baseAlpha: sc.a,
    gradU,
    uvR,
    uvStartFrame,
    uvRow,
    flip,
    gravWorld,
    gravCurve,
    gravRot,
    gravMul: gravMul,
    x: ox,
    y: oy,
    speedNow: Math.hypot(gv[0], gv[1], gv[2]),
    frame: 0,
  };
  sys.parts.push(p);
  sys.spawnCount++;
  // 子發射器（type 0 birth）：機率抽樣後在父粒子位置生成目標系統粒子。
  // properties 位元 2=size、4=rotation（與引擎 spawnParticle 的 opts 契約一致）。
  if (sys.subs && sys.subs.length) {
    for (const se of sys.subs) {
      if (se.probability < 1 && sys.rng() > se.probability) continue;
      spawnParticle(se.tgt, {
        origin: p,
        size: (se.properties & 2) ? size : null,
        rot0: (se.properties & 4) ? rot0 : null,
      });
    }
  }
  return p;
}

/**
 * 推進一個真實幀。
 * @returns {{spawned:number, removed:number, live:number}}
 */
export function tickSystem(sys, dtReal) {
  return tickSystemSim(sys, dtReal * (sys.def.simulationSpeed ?? 1));
}

/**
 * 以「模擬秒」推進一幀（trace 對照用：age 差就是 sdt）。
 * @returns {{spawned:number, removed:number, live:number}}
 */
export function tickSystemSim(sys, sdt) {
  const d = sys.def;
  const cap = d.maxParticles || 1000;
  const em = stepEmission(d, sys.emission, sdt, sys.rng, {
    emitPhase: sys.opts.emitPhase,
  });
  let spawned = 0;
  for (let i = 0; i < em.total; i++) {
    if (sys.parts.length >= cap) {
      if (d.ringBufferMode === 2 && sys.parts.length) {
        sys.parts.shift();
      } else {
        sys.droppedCount++;
        continue;
      }
    }
    spawnParticle(sys);
    spawned++;
  }
  const removed = advanceParts(sys, sdt);
  // 子發射器目標：只推進粒子，不跑自己的發射排程（birth 型由父粒子觸發；
  // 目標系統不是獨立播放的系統）。
  for (const se of sys.subs || []) advanceParts(se.tgt, sdt);
  sys.time += sdt;
  return { spawned, removed, live: sys.parts.length };
}

/** 推進一個系統的既有粒子（不含發射）。回傳移除數。 */
export function advanceParts(sys, sdt) {
  const d = sys.def;
  const ax = sys.axes;
  let removed = 0;
  for (let i = sys.parts.length - 1; i >= 0; i--) {
    const p = sys.parts[i];
    p.age += sdt;
    const t = p.age / p.life;
    if (t >= 1) {
      sys.parts.splice(i, 1);
      removed++;
      continue;
    }
    const res = stepMotion(p, sdt, {
      kV: ax.kV,
      tNorm: t,
      worldToLocal,
    });
    p.q = res.q;
    p.v = res.v;
    p.speedNow = res.speed;
    const [px, py] = goProj(ax, p.q[0], p.q[1], p.q[2], ax.sScale);
    p.x = px; p.y = py;
    p.frame = uvFrameIndex(d, t, p);
  }
  return removed;
}

/**
 * 由 trace 的 spawn 記錄建立粒子（不再抽 RNG）：讓參考模擬器以引擎的同一組
 * 出生參數重播運動。記錄缺少的欄位用中性值。
 */
export function particleFromSpawn(sys, rec) {
  const p = {
    id: rec.id,
    age: 0,
    life: rec.life ?? 1,
    q: rec.q.slice(),
    v: rec.v.slice(),
    f: rec.f ? rec.f.slice() : null,
    orb: rec.orb ? rec.orb.slice() : null,
    orbC: rec.orbC ? rec.orbC.slice() : null,
    rad: rec.rad || 0,
    spd: rec.spd ?? 1,
    clampSpec: rec.clampSpec ? { ...rec.clampSpec } : null,
    drag: rec.drag || 0,
    multDragBySize: !!rec.multDragBySize,
    multDragByVel: !!rec.multDragByVel,
    size: rec.size ?? 1,
    sizeY: rec.sizeY ?? null,
    sizeWorld: rec.sizeWorld ?? 1,
    rot0: rec.rot0 || 0,
    rotX0: rec.rotX0 || 0,
    rotY0: rec.rotY0 || 0,
    rgb: rec.rgb ? rec.rgb.slice() : [1, 1, 1],
    baseAlpha: rec.baseAlpha ?? 1,
    gradU: rec.gradU ?? 0.5,
    uvR: rec.uvR ?? 0,
    uvStartFrame: rec.uvStartFrame || 0,
    uvRow: rec.uvRow ?? null,
    flip: rec.flip || null,
    gravWorld: rec.gravWorld || 0,
    gravCurve: rec.gravCurve || null,
    gravRot: rec.gravRot || null,
    gravMul: rec.gravMul ?? 1,
    speedNow: Math.hypot(rec.v[0], rec.v[1], rec.v[2]),
    frame: 0,
  };
  const [px, py] = goProj(sys.axes, p.q[0], p.q[1], p.q[2], sys.axes.sScale);
  p.x = px; p.y = py;
  sys.parts.push(p);
  return p;
}

/** 預熱：向前模擬一個 duration（native 公式 5 的固定步語意）。 */
export function prewarm(sys, dt = 1 / 60) {
  const dur = sys.def.duration ?? 5;
  const steps = Math.max(1, Math.round(dur / dt));
  for (let i = 0; i < steps; i++) tickSystem(sys, dt);
}

/** 觀測一顆粒子的當下外觀（供 trace 對照／題庫）。 */
export function particleView(sys, p) {
  const d = sys.def;
  const t = p.age / p.life;
  const [solX, solY] = sizeOverLifetime(d, t, p.gradU);
  const rotOL = d.rotationOL ? rotationOverLifetime(d.rotationOL, t, p.age, p.gradU) : 0;
  let sepX = 0, sepY = 0;
  if (d.rotSeparateAxes) {
    sepX = rotationOverLifetime(d.rotationOLx, t, p.age, p.gradU);
    sepY = rotationOverLifetime(d.rotationOLy, t, p.age, p.gradU);
  }
  const col = colorOverLifetime(d, t, p.gradU, sys.rng);
  // P6（libunity.so ColorModule::Update 0x968890，0x968a28-0x968a3c）：colorOverLifetime 與
  // startColor（p.rgb）逐通道相乘（u8 4 通道乘法），不是取代。
  let rgb = col.rgb ? [p.rgb[0] * col.rgb[0], p.rgb[1] * col.rgb[1], p.rgb[2] * col.rgb[2]] : p.rgb;
  let a = col.a;
  const cb = colorBySpeed(d, p.speedNow);
  if (cb.rgbMul) rgb = [rgb[0] * cb.rgbMul[0], rgb[1] * cb.rgbMul[1], rgb[2] * cb.rgbMul[2]];
  a *= cb.aMul;
  const [ssX, ssY] = sizeBySpeed(d, p.speedNow);
  const W = p.size * solX * ssX;
  const H = (p.sizeY != null ? p.sizeY : p.size) * solY * ssY;
  const rx = (p.rotX0 || 0) + sepX;
  const ry = (p.rotY0 || 0) + sepY;
  let bx = W, by = H;
  if (Math.abs(rx) > 1e-6 || Math.abs(ry) > 1e-6) {
    const cx = Math.max(0.05, Math.abs(Math.cos(rx)));
    const cy = Math.max(0.05, Math.abs(Math.cos(ry)));
    bx = W * cy;
    by = H * cx + W * Math.abs(Math.sin(ry)) * Math.abs(Math.sin(rx));
  }
  if (sys.axes.capPx != null) { bx = Math.min(bx, sys.axes.capPx); by = Math.min(by, sys.axes.capPx); }
  if (sys.axes.floorPx != null) { bx = Math.max(bx, sys.axes.floorPx); by = Math.max(by, sys.axes.floorPx); }
  return {
    id: p.id,
    age: p.age,
    t,
    x: p.x, y: p.y,
    q: p.q.slice(),
    v: p.v.slice(),
    speed: p.speedNow,
    sizeX: bx, sizeY: by,
    alpha: Math.max(0, Math.min(1, p.baseAlpha * a)),
    alphaRaw: p.baseAlpha * a,
    rgb: rgb.slice(),
    rot: -(p.rot0 + rotOL),
    rotX: rx, rotY: ry,
    frame: p.frame,
  };
}
