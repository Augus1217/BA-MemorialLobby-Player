// particle_world_sim_test.mjs — World simulationSpace（moveWithTransform=1）回歸探針（2026-12-17）
//
// 語意（R1 PROVEN）：moveWithTransform = MainModule.simulationSpace enum（0=Local、1=World、2=Custom）。
// World：粒子出生後留在世界座標（不跟發射器走）；新粒子在發射器當下世界位置出生。
// 實作（R4 設計）：出生凍結層矩陣 M_τ（p.wa..wd/wtx/wty）；draw 時 r = A_t⁻¹(W−T_t) − c，
//   wRatio=√|det K|、wRotAdd=atan2(K.b,K.a)（K=A_t⁻¹A_τ）；M_τ==M_t → 逐位同 Local。
//
// 驗證：
//  1) followMatFromBone 的矩陣＝R(θ−ref.rot)·S(sx/ref.sx, sy/ref.sy) 接 T=(worldX,worldY)
//  2) 任意 M_τ、M_t：補償後 M_t(c+r) == M_τ(c+P)（<1e-9）
//  3) M_τ==M_t → r==P、wRatio==1、wRotAdd==0
//  4) 相似變換：wRatio==s_τ/s_t、wRotAdd==θ_τ−θ_t
//  5) refreshFollowMat：不變不 bump epoch、變了 bump
//  6) 資料：lobby_particles.json moveWithTransform true=50／false=5799／無其他
//  7) app.js 接線（WORLD_SIM_OFF、worldSim 欄位、spawn 凍結、draw 補償、tick refresh）
//
// 執行：cd ~/BA-MemorialLobby-Player && node tests/particle_world_sim_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');

let pass = 0;
function check(cond, msg, detail) {
  assert.ok(cond, `${msg}\n  ${detail}`);
  pass++;
  console.log(`  PASS ${msg} — ${detail}`);
}

// 抽 helper
const m1 = src.match(/function followMatFromBone\(bf\) \{[\s\S]*?\n\}/);
const m2 = src.match(/function refreshFollowMat\(bf\) \{[\s\S]*?\n\}/);
assert.ok(m1 && m2, '找不到 followMatFromBone / refreshFollowMat');
const helpers = new Function(`${m1[0]}; ${m2[0]}; return { followMatFromBone, refreshFollowMat };`)();
const { followMatFromBone, refreshFollowMat } = helpers;

// 1) followMatFromBone：骨骼世界矩陣 → 層矩陣
{
  // ref：setup 值（x,y,sx,sy,rot）；bone 世界值用 a,b,c,d（spine Bone 欄位）
  const ref = { x: 100, y: -50, sx: 2, sy: 2, rot: 0.3 };
  const th = 0.9, s = 3;
  const b = { worldX: 400, worldY: 250, a: Math.cos(th) * s, b: Math.sin(th) * s,
    c: -Math.sin(th) * s, d: Math.cos(th) * s };
  const bf = { bone: b, ref };
  const M = followMatFromBone(bf);
  const rot = th - ref.rot, sx = s / ref.sx, sy = s / ref.sy;
  const co = Math.cos(rot), si = Math.sin(rot);
  const ok = Math.abs(M.a - co * sx) < 1e-12 && Math.abs(M.b - si * sx) < 1e-12
    && Math.abs(M.c + si * sy) < 1e-12 && Math.abs(M.d - co * sy) < 1e-12
    && M.tx === 400 && M.ty === 250;
  check(ok, 'followMatFromBone = R(θ−ref.rot)·S(sx/ref.sx,sy/ref.sy) 接 T', JSON.stringify(M));
}

// 2–4) 補償公式性質（與 app.js draw 段同式）
const comp = (p, P, c, Mtau, Mt) => {
  // W = T_τ + A_τ(c+P)
  const Wx = Mtau.tx + Mtau.a * (c.x + P.x) + Mtau.c * (c.y + P.y);
  const Wy = Mtau.ty + Mtau.b * (c.x + P.x) + Mtau.d * (c.y + P.y);
  const det = Mt.a * Mt.d - Mt.b * Mt.c;
  const ia = Mt.d / det, ib = -Mt.b / det, ic = -Mt.c / det, id = Mt.a / det;
  const sx0 = Wx - Mt.tx, sy0 = Wy - Mt.ty;
  const r = { x: ia * sx0 + ic * sy0 - c.x, y: ib * sx0 + id * sy0 - c.y };
  const ka = ia * Mtau.a + ic * Mtau.b, kb = ib * Mtau.a + id * Mtau.b;
  const kc = ia * Mtau.c + ic * Mtau.d, kd = ib * Mtau.c + id * Mtau.d;
  const wRatio = Math.sqrt(Math.abs(ka * kd - kb * kc));
  const wRotAdd = Math.atan2(kb, ka);
  return { r, wRatio, wRotAdd, W: { x: Wx, y: Wy } };
};
const mkM = (th, sx, sy, tx, ty) => ({ a: Math.cos(th) * sx, b: Math.sin(th) * sx, c: -Math.sin(th) * sy, d: Math.cos(th) * sy, tx, ty });
{
  let worst = 0;
  let seed = 12345;
  const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) | 0; return ((seed >>> 8) & 0xffff) / 65536; };
  for (let i = 0; i < 200; i++) {
    const Mtau = mkM(rnd() * 6 - 3, 0.5 + rnd() * 4, 0.5 + rnd() * 4, rnd() * 2000 - 1000, rnd() * 2000 - 1000);
    // 相似（均勻縮放）的 M_t
    const st = 0.5 + rnd() * 4;
    const Mt = mkM(rnd() * 6 - 3, st, st, rnd() * 2000 - 1000, rnd() * 2000 - 1000);
    const c = { x: rnd() * 100 - 50, y: rnd() * 100 - 50 };
    const P = { x: rnd() * 500 - 250, y: rnd() * 500 - 250 };
    const o = comp({}, P, c, Mtau, Mt);
    // 檢查 M_t(c+r) == W
    const x = Mt.tx + Mt.a * (c.x + o.r.x) + Mt.c * (c.y + o.r.y);
    const y = Mt.ty + Mt.b * (c.x + o.r.x) + Mt.d * (c.y + o.r.y);
    worst = Math.max(worst, Math.hypot(x - o.W.x, y - o.W.y));
  }
  check(worst < 1e-8, '200 組隨機 M_τ/M_t：M_t(c+r) == M_τ(c+P)', `worst=${worst.toExponential(2)}`);
}
{
  const M = mkM(0.4, 2, 2, 300, -200);
  const c = { x: 10, y: 20 }, P = { x: 12.5, y: -7.25 };
  const o = comp({}, P, c, M, M);
  check(Math.abs(o.r.x - P.x) < 1e-12 && Math.abs(o.r.y - P.y) < 1e-12
    && Math.abs(o.wRatio - 1) < 1e-12 && Math.abs(o.wRotAdd) < 1e-12,
    'M_τ==M_t → r==P、wRatio==1、wRotAdd==0', JSON.stringify(o.r));
}
{
  const Mtau = mkM(0.5, 2.5, 2.5, 100, 100);
  const Mt = mkM(0.8, 3.2, 3.2, 400, 700);
  const o = comp({}, { x: 1, y: 2 }, { x: 3, y: 4 }, Mtau, Mt);
  check(Math.abs(o.wRatio - 2.5 / 3.2) < 1e-12 && Math.abs(o.wRotAdd - (0.5 - 0.8)) < 1e-12,
    '相似矩陣：wRatio=s_τ/s_t、wRotAdd=θ_τ−θ_t', `ratio=${o.wRatio} rotAdd=${o.wRotAdd}`);
}

// 5) refreshFollowMat epoch
{
  const ref = { x: 0, y: 0, sx: 1, sy: 1, rot: 0 };
  const bone = { worldX: 0, worldY: 0, a: 1, b: 0, c: 0, d: 1 };
  const bf = { bone, ref, cur: null, epoch: 0 };
  refreshFollowMat(bf);
  const e1 = bf.epoch;
  refreshFollowMat(bf);
  const e2 = bf.epoch;
  bone.worldX = 5;
  refreshFollowMat(bf);
  const e3 = bf.epoch;
  check(e1 === 1 && e2 === 1 && e3 === 2, 'refreshFollowMat：不變不 bump、變了 bump', `${e1},${e2},${e3}`);
}

// 6) 資料盤點
{
  const DATA = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));
  let t = 0, f = 0, other = 0, miss = 0, halls = new Set();
  for (const [lb, h] of Object.entries(DATA)) {
    if (lb === '_meta') continue;
    for (const s of h.systems || []) {
      if (!('moveWithTransform' in s)) { miss++; continue; }
      const v = s.moveWithTransform;
      if (v === true) { t++; halls.add(lb); }
      else if (v === false) f++;
      else other++;
    }
  }
  check(t === 50 && f === 5799 && other === 0 && miss === 0,
    '資料：moveWithTransform true=50／false=5799／無其他', `true=${t} false=${f} other=${other} miss=${miss} halls=${halls.size}`);
}

// 7) app.js 接線
{
  const ok = [
    [/const WORLD_SIM_OFF = /, 'WORLD_SIM_OFF 旗標'],
    [/worldSim: !WORLD_SIM_OFF && \(sys\.moveWithTransform === true \|\| sys\.moveWithTransform === 1\)/, 'sysRec.worldSim'],
    [/p\.wa = m\.a; p\.wb = m\.b; p\.wc = m\.c; p\.wd = m\.d;/, 'spawn 凍結 M_τ'],
    [/p\.we = bf \? \(bf\.epoch \| 0\) : 0;/, 'spawn 記 epoch'],
    [/let wx = p\.x, wy = p\.y, wRatio = 1, wRotAdd = 0;/, 'draw 補償初始值'],
    [/wRatio = Math\.sqrt\(Math\.abs\(ka \* kd - kb \* kc\)\);/, 'draw wRatio'],
    [/wRotAdd = Math\.atan2\(kb, ka\);/, 'draw wRotAdd'],
    [/sp\.position\.set\(wx \+ \(piv \? piv\[0\] : 0\), wy \+ \(piv \? piv\[1\] : 0\)\);/, 'draw 位置用 wx/wy'],
    [/sp\.rotation = rotOut \+ wRotAdd;/, 'draw 旋轉加 wRotAdd'],
    [/sp\.scale\.set\(bx \* fx \* wRatio, by \* fy \* wRatio\);/, 'DSFX 縮放乘 wRatio'],
    [/sp\.scale\.set\(bx \* wRatio, by \* wRatio\);/, 'Mesh 縮放乘 wRatio'],
    [/sp\.scale\.set\(scaleX \* wRatio, scaleY \* wRatio\);/, 'Sprite 縮放乘 wRatio'],
    [/refreshFollowMat\(bf0\);/, 'tick refresh'],
    [/refreshFollowMat\(boneFollow\);/, 'init refresh'],
  ];
  let bad = 0;
  for (const [re, nm] of ok) if (!re.test(src)) { bad++; console.log('  MISSING', nm); }
  check(bad === 0, 'app.js 接線 14 項', `bad=${bad}`);
}

console.log(`\nparticle_world_sim: PASS ${pass} checks`);
