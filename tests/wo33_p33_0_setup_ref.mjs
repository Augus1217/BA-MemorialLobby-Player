// WO33 §T0 P33-0 動態證明（node 級，免 Electron）：
//  1. 幽靈 Skeleton（setup pose）的 All_Layer 值 ＝「playStart tick 內同步捕捉」的 runtime 值（好路徑等價）
//  2. 把骨架推進到 mid-intro（Start_Idle_01 t=2s）後，runtime bone ≠ setup，
//     幽靈 ref 仍 == setup ⇒ 舊「同步捕捉」在 intro 期間重入會抓錯、幽靈推導不會。
//  3. setup 值＝凍結裁決 §0.2 (0,−962, a=1, d=−1)（容差 1e-3）。
// 可重跑：node tests/wo33_p33_0_setup_ref.mjs
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const core = await import('@esotericsoftware/spine-core');
core.Skeleton.yDown = true;   // spine-pixi-v8/Spine.js:33（本 app 的實際設定）

const atlasText = fs.readFileSync(path.join(root, 'assets/spine/Hanako_home/Hanako_home.atlas'), 'utf8');
const skelBuf = fs.readFileSync(path.join(root, 'assets/spine/Hanako_home/Hanako_home.skel'));
const atlas = new core.TextureAtlas(atlasText);
const data = new core.SkeletonBinary(new core.AtlasAttachmentLoader(atlas)).readSkeletonData(new Uint8Array(skelBuf));

function runtimeRefAt(animName, t) {
  const sk = new core.Skeleton(data);
  sk.updateWorldTransform(core.Physics.none);        // setup
  const pre = sk.findBone('All_Layer');
  const preRef = { x: pre.worldX, y: pre.worldY, sx: Math.hypot(pre.a, pre.b), sy: Math.hypot(pre.c, pre.d), rot: Math.atan2(pre.b, pre.a) };
  const ghost = ghostRef(sk);
  if (animName) {
    const st = new core.AnimationState(new core.AnimationStateData(data));
    st.setAnimation(0, animName, false);
    sk.update(0);
    st.update(t);
    st.apply(sk);
    sk.updateWorldTransform(core.Physics.update);
  }
  const b = sk.findBone('All_Layer');
  const runtime = { x: b.worldX, y: b.worldY, sx: Math.hypot(b.a, b.b), sy: Math.hypot(b.c, b.d), rot: Math.atan2(b.b, b.a) };
  return { preRef, ghost, runtime };
}
function ghostRef(skeleton) {
  const g = new core.Skeleton(skeleton.data);
  g.updateWorldTransform(core.Physics.none);
  const b = g.findBone('All_Layer');
  return { x: b.worldX, y: b.worldY, sx: Math.hypot(b.a, b.b), sy: Math.hypot(b.c, b.d), rot: Math.atan2(b.b, b.a) };
}
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const sameRef = (p, q, eps = 1e-6) => near(p.x, q.x, eps) && near(p.y, q.y, eps) && near(p.sx, q.sx, eps) && near(p.sy, q.sy, eps) && near(p.rot, q.rot, eps);

const results = [];
const check = (name, ok, detail) => { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}  ${detail}`); };

// 1) setup 期：幽靈 == runtime（好路徑等價）
{
  const { preRef, ghost } = runtimeRefAt(null, 0);
  check('ghost==runtime@setup（好路徑等價）', sameRef(preRef, ghost), `ghost=(${ghost.x.toFixed(4)},${ghost.y.toFixed(4)},sx=${ghost.sx.toFixed(4)},sy=${ghost.sy.toFixed(4)},rot=${ghost.rot.toFixed(6)})`);
  // 2) 凍結裁決 §0.2
  check('ghost==§0.2 (0,−962,a=1,d=−1)', near(ghost.x, 0, 1e-3) && near(ghost.y, -962, 1e-3) && near(ghost.sx, 1, 1e-3) && near(ghost.sy, 1, 1e-3) && near(ghost.rot, 0, 1e-4),
    `x=${ghost.x.toFixed(5)} y=${ghost.y.toFixed(3)} sx=${ghost.sx.toFixed(5)} sy=${ghost.sy.toFixed(5)} rot=${ghost.rot.toFixed(7)}`);
}
// 3) mid-intro：runtime ≠ setup、ghost == setup（舊法會抓錯、新法不會）
for (const t of [1.0, 2.5, 5.0]) {
  const { ghost, runtime } = runtimeRefAt('Start_Idle_01', t);
  const runtimeIsSetup = sameRef(runtime, ghost);
  check(`mid-intro t=${t}s: runtime≠setup（舊法會抓錯）`, !runtimeIsSetup,
    `runtime=(${runtime.x.toFixed(1)},${runtime.y.toFixed(1)},sx=${runtime.sx.toFixed(3)},rot=${runtime.rot.toFixed(4)})`);
  const ghostStillSetup = near(ghost.x, 0, 1e-3) && near(ghost.y, -962, 1e-3) && near(ghost.sx, 1, 1e-3) && near(ghost.rot, 0, 1e-4);
  check(`mid-intro t=${t}s: ghost==setup（新法不會抓錯）`, ghostStillSetup, `ghost=(${ghost.x.toFixed(4)},${ghost.y.toFixed(4)})`);
}
// 4) idle 期（Idle_01，All_Layer 0 條 timeline）：runtime == ghost
{
  const { ghost, runtime } = runtimeRefAt('Idle_01', 3.0);
  check('idle t=3s: runtime==ghost（Idle_01 對 All_Layer 0 條 timeline）', sameRef(runtime, ghost, 1e-6),
    `runtime=(${runtime.x.toFixed(4)},${runtime.y.toFixed(4)})`);
}
const fails = results.filter(r => !r.ok).length;
console.log(`\nP33-0 dynamic: ${results.length - fails}/${results.length} 通過`);
process.exit(fails ? 1 : 0);
