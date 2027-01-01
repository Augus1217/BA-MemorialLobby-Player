// bgfx_parity_test.mjs — 工作頁（Arona_home）BGFX 修復 P1–P7 可重跑純 node 迴歸探針（2026-12-29）
//
// 每一項都從 renderer/app.js 的**真實程式碼**抽取（slice／new Function 重播）或做字面守衛，
// 再代入 assets/data/arona_workpage.json 的真實系統（Floor Shadow／SUN_Flare_00）驗期望值；
// 不寫自洽假測試（參考：notes_native_p2.md、notes_impact.md）。
//   P1 傾斜矩陣 c/d 符號（det>0）            libunity/notes_impact §4.1
//   P2 工作頁停用 All_Layer boneFollow      notes_impact §2.4
//   P3 scalingMode=1 用 UIRoot 1/S=wpLc      notes_native_p2 §4.1–4.2（0x1C4DC24）
//   P4 透視 kz=wpZc/(wpZc+z)、支點 962       notes_native_p2 §4.4
//   P5 分層 wpFrontLayer/wpStandee 次序      notes_impact §3.4
//   P6 ColorModule 逐通道相乘                 libunity ColorModule::Update 0x968890（0x968a28-0x968a3c）
//   P7 maxParticleSize 等比例 keep-aspect     libunity 0xac1f3c（0xac29f8-0xac2aec）
//
// 執行：cd /home/augus/BA-MemorialLobby-Player && node tests/bgfx_parity_test.mjs → 全過 exit 0。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const WP = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/arona_workpage.json'), 'utf8'));
const LP = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); pass++; console.log(`  PASS ${msg}`); };
const near = (a, b, eps) => Math.abs(a - b) <= eps;

// ── 共用：工作頁 BGFX 過濾（與 app.js bgfxAllowed 同義）─────────────────────────
const bgfxAllowed = (s, scene) => {
  if (s.psrEnabled === false || s.tex === 'ParticlesUnlit') return false;
  if (s.goActive === false || s.ancInactive === true) return false;
  return String(s.goPath || '').slice(scene.length).split('/').length > 1;
};
const NIGHT_SCENE = 'UIWorkAronaScene_02_Night/', DAY_SCENE = 'UIWorkAronaScene_02_Day/';
const nightBgfx = WP.fx.night.systems.filter((s) => s.group === 'BGFX' && bgfxAllowed(s, NIGHT_SCENE));
const dayBgfx = WP.fx.day.systems.filter((s) => s.group === 'BGFX' && bgfxAllowed(s, DAY_SCENE));
const floorShadow = nightBgfx.find((s) => s.name === 'Floor Shadow');
const nightSun00 = nightBgfx.find((s) => s.name === 'SUN_Flare_00');
const daySun00 = dayBgfx.find((s) => s.name === 'SUN_Flare_00');
assert.ok(floorShadow && nightSun00 && daySun00, '資料：夜 Floor Shadow／夜 SUN_Flare_00／日 SUN_Flare_00 應存在');

// 工作頁透視常數（P3/P4 真值 @1920×1040）
const WP_LC_1040 = 801.5;
const wpZc = 11.43 * WP_LC_1040;
const kzOf = (z) => wpZc / (wpZc + (z || 0));

console.log('[P1] 傾斜矩陣 c/d 符號（det>0）');
{
  // 抽 app.js 真實的 MatriX 引數（container.setFromMatrix(new Matrix( ... , bx0, by0))）
  const m = src.match(/container\.setFromMatrix\(new Matrix\(([\s\S]*?)bx0, by0\)\)/);
  assert.ok(m, '找不到 container.setFromMatrix(new Matrix(... bx0, by0))');
  ok(/-\s*AXY\[0\] \/ scaleDiv,\s*AXY\[1\] \/ scaleDiv/.test(m[1]),
    'P1a 矩陣引數含 c=-AXY[0]/scaleDiv、d=AXY[1]/scaleDiv');
  ok(!/[^-]AXY\[0\] \/ scaleDiv, -AXY\[1\] \/ scaleDiv/.test(m[1]),
    'P1b 舊符號（AXY[0]/scaleDiv, -AXY[1]/scaleDiv）已不存在');
  const mk = new Function('AXX', 'AXY', 'scaleDiv', 'bx0', 'by0', `return [${m[1]} bx0, by0];`);
  const VA = floorShadow.vAxes;
  const AXX = [VA[0][0], VA[0][1]], AXY = [VA[1][0], VA[1][1]];
  const kz = kzOf(floorShadow.world3d[2]);
  const scaleDiv = (floorShadow.fullNet ?? 1) * (floorShadow.pxu ?? 1) * kz;
  const [a, b, c, d] = mk(AXX, AXY, scaleDiv, 0, 0);
  const det = a * d - b * c;
  const cross = AXX[0] * AXY[1] - AXX[1] * AXY[0];
  ok(det > 0, `P1c 夜 Floor Shadow 真實 vAxes：det=${det.toFixed(5)} > 0（＝cross/scaleDiv²=${(cross / (scaleDiv * scaleDiv)).toFixed(5)}）`);
  ok(near(det, cross / (scaleDiv * scaleDiv), 1e-9), 'P1d det 逐位＝cross/scaleDiv²（保向）');
  ok(c < 0 && d > 0, `P1e Floor Shadow c=${c.toFixed(5)} < 0、d=${d.toFixed(5)} > 0（AXY=[${AXY[0].toFixed(1)},${AXY[1].toFixed(1)}]）`);
  // 舊符號（c=+AXY[0]/scaleDiv, d=-AXY[1]/scaleDiv）為鏡射 det<0
  const detOld = a * (-AXY[1] / scaleDiv) - b * (AXY[0] / scaleDiv);
  ok(detOld < 0, `P1f 舊符號 det=${detOld.toFixed(5)} < 0（＝本次修掉的鏡射）`);
}

console.log('[P2] 工作頁停用 All_Layer boneFollow（init 16727／tick 17340 guard）');
{
  const wpBlock = src.match(/const WORKPAGE_LOBBIES = \{[\s\S]*?\n\};/);
  const wpFn = src.match(/function workpageFor\(lobbyKey\) \{[\s\S]*?\n\}/);
  assert.ok(wpBlock && wpFn, '找不到 WORKPAGE_LOBBIES／workpageFor');
  const workpageFor = new Function(`${wpBlock[0]}\n${wpFn[0]}\nreturn workpageFor;`)();
  ok(!!workpageFor('Arona_home') && workpageFor('Hanako_home') === null && workpageFor(null) === null,
    'P2a workpageFor：Arona_home=工作頁、Hanako_home/null=非工作頁');

  const ma = src.match(/const bfName = (!bfOff && !workpageFor\(lobbyKey\) && spine\.skeleton \? layerBoneName\(spine\.skeleton\) : null);/);
  assert.ok(ma, '找不到 16727 的 bfName 式（需含 !workpageFor(lobbyKey) guard）');
  const bfNameFn = new Function('bfOff', 'workpageFor', 'lobbyKey', 'spine', 'layerBoneName', `return ${ma[1]};`);
  let calls = 0;
  const lbn = () => { calls++; return 'All_Layer'; };
  const skel = { skeleton: {} };
  ok(bfNameFn(false, workpageFor, 'Arona_home', skel, lbn) === null && calls === 0,
    'P2b 工作頁：bfName=null、layerBoneName 未被呼叫（boneFollow 不啟用→particleLayer 留 (0,0)）');
  ok(bfNameFn(false, workpageFor, 'Hanako_home', skel, lbn) === 'All_Layer' && calls === 1,
    'P2c 非工作頁（Hanako_home）：行為不變（仍取 layerBoneName）');
  ok(bfNameFn(true, workpageFor, 'Hanako_home', skel, lbn) === null, 'P2d boneFollow=0 逃生閘不變');

  const mb = src.match(/const bf0 = (!workpageFor\(currentLobby\) && particleSystems\.length \? particleSystems\[0\]\.boneFollow : null);/);
  assert.ok(mb, '找不到 17340 的 bf0 式（需含 !workpageFor(currentLobby) guard）');
  const bf0Fn = new Function('workpageFor', 'currentLobby', 'particleSystems', `return ${mb[1]};`);
  const bf = { bone: { worldX: 1 }, ref: {}, cur: null, epoch: 0 };
  ok(bf0Fn(workpageFor, 'Arona_home', [{ boneFollow: bf }]) === null,
    'P2e tick 保險：工作頁 bf0=null（不會把 (0,500) 套回）');
  ok(bf0Fn(workpageFor, 'Hanako_home', [{ boneFollow: bf }]) === bf,
    'P2f 非工作頁：bf0 仍取 particleSystems[0].boneFollow');
  ok(/refreshFollowMat\(boneFollow\);/.test(src) && /refreshFollowMat\(bf0\);/.test(src),
    'P2g 兩個 refreshFollowMat 呼叫字面保留（particle_world_sim_test 契約）');
  ok((src.match(/findBone\('All_Layer'\)/g) || []).length === 2,
    "P2h findBone('All_Layer') 仍為 2 次（layer_bone_name_test 契約）");
}

console.log('[P3] scalingMode=1 用 UIRoot 執行期 1/S（wpLc=activeHeight/2）');
{
  // 抽 app.js 真實的 wpLc 計算段
  const wm = src.match(/const sw = app\.screen\?\.width \|\| 1920, sh = app\.screen\?\.height \|\| 1040;[\s\S]*?const wpLc = wpActiveH \/ 2;/);
  assert.ok(wm, '找不到 wpLc 計算段（sw/sh/asp/wpActiveH/wpLc）');
  const wpLcFn = new Function('app', `${wm[0]}\nreturn { wpActiveH, wpLc };`);
  const r1040 = wpLcFn({ screen: { width: 1920, height: 1040 } });
  ok(r1040.wpActiveH === 1603 && r1040.wpLc === 801.5,
    `P3a 1920×1040 → activeHeight=${r1040.wpActiveH}、wpLc=${r1040.wpLc}（＝1/S；不是 400、不是序列化 1271.5）`);
  const r1080 = wpLcFn({ screen: { width: 1920, height: 1080 } });
  ok(r1080.wpActiveH === 1665 && r1080.wpLc === 832.5,
    `P3b 1920×1080 → activeHeight=${r1080.wpActiveH}、wpLc=${r1080.wpLc}（2960/(1920/1080)=1665）`);
  const rWide = wpLcFn({ screen: { width: 2560, height: 1080 } });
  ok(rWide.wpActiveH === 1440 && rWide.wpLc === 720,
    `P3c 2560×1080（asp 2.37≥2960/1440）→ activeHeight=${rWide.wpActiveH}、wpLc=${rWide.wpLc}（走 manualHeight 1440）`);
  ok(/wpLocalScale: wpLc/.test(src), 'P3d sysRec 有存 wpLocalScale: wpLc');

  // 抽真實 sysAxes（與 particle_size_cap_test 同法）
  const start = src.indexOf('function particleSizeCap(');
  const end = src.indexOf('function goProj(');
  assert.ok(start > 0 && end > start, '找不到 particleSizeCap..goProj 區段');
  const { sysAxes } = new Function('PSLOCAL', 'charScale', 'cam', 'particleLayer', 'app',
    `${src.slice(start, end)}; return { particleSizeCap, sysAxes };`)(
    400, 1920 / 2800, { scale: 1 }, { scale: { x: 1 } }, { screen: { height: 1040 } });
  const dMode1 = { scalingMode: 1, selfScale: 1, fullNet: 1, pxu: 1 };
  const axWp = sysAxes({ def: dMode1, wpGroup: 'FxEnter', wpLocalScale: 801.5 });
  ok(axWp.sizeMul === 801.5, `P3e sysAxes：wpGroup 存在 → lc=wpLocalScale=${axWp.sizeMul}（＝801.5）`);
  const axWpDef = sysAxes({ def: dMode1, wpGroup: 'FxExit' });
  ok(axWpDef.sizeMul === 801.5, `P3f sysAxes：wpGroup 無 wpLocalScale → fallback 801.5（${axWpDef.sizeMul}）`);
  const axOther = sysAxes({ def: dMode1 });
  ok(axOther.sizeMul === 400, `P3g 非工作頁（無 wpGroup）→ lc=PSLOCAL=400 不變（${axOther.sizeMul}）`);
  const axMode0 = sysAxes({ def: { scalingMode: 0, fullNet: 100, pxu: 1 } });
  ok(axMode0.sizeMul === 100, `P3h scalingMode=0 不受 lc 影響（${axMode0.sizeMul}＝fullNet×pxu）`);
  ok(!/PSLOCAL_WORKPAGE|WP_PSLOCAL/.test(src), 'P3i sysAxes 未引入新自由變數（particle_size_cap_test new Function 契約）');
}

console.log('[P4] 工作頁透視 kz＝wpZc/(wpZc+z)、支點 962');
{
  // 工作頁迴圈（for (const s0 of wpFxDef.systems)）內的真實 kz 段
  //（2027-01-01：11.43 字面改用模組常數 WP_UI_ROOT_Z＝UI Root Transform#76 local z，值同 11.43）
  const wpLoopAt = src.indexOf('for (const s0 of wpFxDef.systems)');
  assert.ok(wpLoopAt > 0, '找不到 workpage 系統迴圈');
  const seg = src.slice(wpLoopAt, wpLoopAt + 6000);
  const km = seg.match(/const wpZc = WP_UI_ROOT_Z \* wpLc;\s*\n\s*kz = wpZc \/ \(wpZc \+ \(w3\[2\] \|\| 0\)\);\s*\n\s*bx0 = w3\[0\] \* kz;\s*\n\s*by0 = -\(962 \+ \(w3\[1\] - 962\) \* kz\);/);
  assert.ok(km, '找不到工作頁 kz 公式（wpZc=WP_UI_ROOT_Z*wpLc；支點 962）');
  const kzFn = new Function('wpLc', 'w3', `const WP_UI_ROOT_Z = 11.43;\nlet kz, bx0, by0;\n${km[0]}\nreturn { kz, bx0, by0 };`);
  const f = kzFn(801.5, floorShadow.world3d);   // [-761.609, 1044.066, 340.272]
  ok(f.kz < 1 && near(f.kz, 0.964187, 1e-5), `P4a z=340.272 → kz=${f.kz.toFixed(6)} < 1（≈0.9642）`);
  const expBx = floorShadow.world3d[0] * f.kz;
  const expBy = -(962 + (floorShadow.world3d[1] - 962) * f.kz);
  ok(near(f.bx0, expBx, 1e-9) && near(f.by0, expBy, 1e-9) && near(f.by0, -1041.127, 1e-2),
    `P4b 位置 bx0=${f.bx0.toFixed(3)}、by0=${f.by0.toFixed(3)}（支點 962：by0=−(962+(y−962)·kz)）`);
  const z0 = kzFn(801.5, nightSun00.world3d);   // z=0
  ok(z0.kz === 1 && z0.bx0 === nightSun00.world3d[0] && z0.by0 === -nightSun00.world3d[1],
    `P4c z=0 → kz=1、bx0=${z0.bx0}、by0=${z0.by0} 逐位不變`);
  // 277 廳主迴圈（非 wp）仍是舊式（不得被本次改動）
  const mainLoopAt = src.indexOf('for (const sys of (def ? def.systems : []))');
  assert.ok(mainLoopAt > 0 && mainLoopAt < wpLoopAt, '找不到 277 廳主迴圈');
  const mainSeg = src.slice(mainLoopAt, wpLoopAt);
  ok(/kz = 8720 \/ Math\.max\(500, 8720 - \(w3\[2\] \|\| 0\)\);/.test(mainSeg),
    'P4d 277 廳主迴圈 kz 公式原樣保留（零迴歸）');
  ok(!/8720 \/ Math\.max\(500/.test(seg.slice(km.index, km.index + km[0].length + 200)),
    'P4e 工作頁 kz 段無舊式 8720 殘留');
}

console.log('[P5] 分層：wpFrontLayer（立繪前）／wpStandee／particleLayer（立繪後）');
{
  const iParticle = src.indexOf('let particleLayer = null');
  const iBehind = src.indexOf('let particleBehind = null');
  const iFront = src.indexOf('let wpFrontLayer = null');
  ok(iParticle > 0 && iBehind > iParticle && iFront > iBehind,
    'P5a let wpFrontLayer 宣告在 let particleBehind = null 之後（mesh_particles/psr_render 抽取終點不被污染）');

  const td = src.match(/function teardownLobbyParticles\(\) \{[\s\S]*?\n\}/);
  assert.ok(td, '找不到 teardownLobbyParticles');
  ok(/wpFrontLayer\.destroy\(\{ children: true \}\)/.test(td[0]) && /wpFrontLayer = null/.test(td[0]),
    'P5b teardownLobbyParticles 銷毀並置空 wpFrontLayer');

  ok(/const wpFront = !!wpFrontLayer && \(group === 'FxEnter' \|\| group === 'FxExit'\) && s0\.tex !== 'ParticlesUnlit';/.test(src),
    'P5c 分類規則：FxEnter/FxExit 且 s0.tex !== ParticlesUnlit → wpFrontLayer');
  const zm = src.match(/container\.zIndex = (String\(s0\.material\?\.m_PathID\) === '7038234006417956607' \? 1 : 0);/);
  assert.ok(zm, '找不到 wpFront 容器 zIndex 式（Touch_Tri 2 pathId 7038234006417956607 → 1）');
  const zFn = new Function('s0', `return ${zm[1]};`);
  ok(zFn({ material: { m_PathID: '7038234006417956607' } }) === 1,
    'P5d Touch_Tri 2（m_PathID 7038234006417956607，RQ 4550）→ zIndex=1（最前）');
  ok(zFn({ material: { m_PathID: '8604554290704419946' } }) === 0 && zFn({}) === 0,
    'P5e 其他（Blk_Arona_04 RQ3000／無 material）→ zIndex=0');

  // 抽真實 reorderWorkpageLayers，用 pixi 同語意（splice-out + splice-in）的假 spine 跑多組次序
  const rm = src.match(/function reorderWorkpageLayers\(\) \{[\s\S]*?\n\}/);
  assert.ok(rm, '找不到 reorderWorkpageLayers');
  const mkSpine = (kids) => {
    const sp = {
      children: [...kids],
      getChildIndex(c) { return this.children.indexOf(c); },
      setChildIndex(c, idx) {
        const i = this.children.indexOf(c);
        if (i < 0) throw new Error('not child');
        if (idx < 0 || idx >= this.children.length) throw new Error('index out of bounds ' + idx + '/' + this.children.length);
        this.children.splice(i, 1);
        this.children.splice(idx, 0, c);
      },
    };
    for (const c of sp.children) c.parent = sp;
    return sp;
  };
  const run = (kids) => {
    const PL = { tag: 'particleLayer' }, ST = { tag: 'wpStandee' }, FR = { tag: 'wpFrontLayer' }, EX = { tag: 'extraMesh' };
    const map = { PL, ST, FR, EX };
    const sp = mkSpine(kids.map((k) => map[k]));
    const fn = new Function('spine', 'particleLayer', 'wpStandee', 'wpFrontLayer', `${rm[0]}; return reorderWorkpageLayers;`)(sp, PL, ST, FR);
    fn();
    return sp.children.map((c) => c.tag).join(',');
  };
  ok(run(['ST', 'PL']) === 'particleLayer,wpStandee', 'P5f [wpStandee, particleLayer] → [particleLayer, wpStandee]');
  ok(run(['PL', 'ST', 'FR']) === 'particleLayer,wpStandee,wpFrontLayer', 'P5g [particleLayer, wpStandee, wpFrontLayer] 不動');
  ok(run(['ST', 'PL', 'FR']) === 'particleLayer,wpStandee,wpFrontLayer', 'P5h [wpStandee, particleLayer, wpFrontLayer] → [particleLayer, wpStandee, wpFrontLayer]');
  ok(run(['FR', 'ST', 'PL']) === 'particleLayer,wpStandee,wpFrontLayer', 'P5i [wpFrontLayer, wpStandee, particleLayer] → [particleLayer, wpStandee, wpFrontLayer]');
  ok(run(['EX', 'ST', 'PL']) === 'extraMesh,particleLayer,wpStandee', 'P5j 其他 child（extra mesh）不丟、不換位');
  ok(run(['PL', 'FR']) === 'particleLayer,wpFrontLayer', 'P5k 無立繪（wpStandee=null）→ [particleLayer, wpFrontLayer]');
  ok((src.match(/reorderWorkpageLayers\(\);/g) || []).length >= 2
    && /spine\.addChildAt\(st, pIdx\);\n\s*reorderWorkpageLayers\(\);/.test(src),
    'P5l wpCreateStandee 與 initLobbyParticles workpage 尾端都有呼叫 reorderWorkpageLayers()');
  ok(/wpFrontLayer = new Container\(\);\s*\n\s*wpFrontLayer\.eventMode = 'none';\s*\n\s*wpFrontLayer\.label = 'wpFrontParticles';\s*\n\s*wpFrontLayer\.sortableChildren = true;/.test(src),
    'P5m wpFrontLayer 建立（eventMode=none、label=wpFrontParticles、sortableChildren=true）');
  // 資料面：夜／日 front 兩層應掛的顆數（非 POS FxEnter/FxExit）與 Touch_Tri 2 zIndex1 顆數
  const countFront = (v, scene) => {
    let front = 0, touch = 0;
    for (const s of WP.fx[v].systems) {
      const gp = s.goPath || '';
      if (!gp.startsWith(scene)) continue;
      const g = s.group || 'BGFX';
      if ((g === 'FxEnter' || g === 'FxExit') && s.tex !== 'ParticlesUnlit') {
        front++;
        if (String(s.material?.m_PathID) === '7038234006417956607') touch++;
      }
    }
    return { front, touch };
  };
  const dn = countFront('night', NIGHT_SCENE), dd = countFront('day', DAY_SCENE);
  ok(dn.front === 31 && dn.touch === 11 && dd.front === 26 && dd.touch === 15,
    `P5n 資料：night front=${dn.front}（Touch_Tri 2=${dn.touch}）／day front=${dd.front}（Touch_Tri 2=${dd.touch}）`);
}

console.log('[P6] ColorModule 逐通道相乘（startColor × colorOverLifetime）');
{
  const p6m = src.match(/const colRgb = colRgbAt\(d\.colorOverLifetime, t, p\.gradU, \[1, 1, 1\]\);\n\s*let rgb = \[p\.rgb\[0\] \* colRgb\[0\], p\.rgb\[1\] \* colRgb\[1\], p\.rgb\[2\] \* colRgb\[2\]\];/);
  assert.ok(p6m, '找不到 P6 呼叫點（colRgbAt(..., [1,1,1]) 後逐通道乘 p.rgb）');
  ok(!/let rgb = colRgbAt\(d\.colorOverLifetime, t, p\.gradU, p\.rgb\);/.test(src),
    'P6a 舊「取代」呼叫點已移除');
  ok(/const a = p\.baseAlpha \* aMul;/.test(src), 'P6b alpha 仍為 p.baseAlpha × aMul（與 libunity 4 通道相乘一致）');

  // 抽真實 gradRgbAt/colRgbAt 重播（與 interp_diff_test 同法）
  const slice = (a, b) => { const s = src.indexOf(a); const e = src.indexOf(b, s + a.length); assert.ok(s > 0 && e > s, `slice 失敗 ${a}`); return src.slice(s, e); };
  const { colRgbAt } = new Function(`
    ${slice('function gradRgbAt(', '\n// colorOverLifetime 的 MinMaxGradient')}
    ${slice('function colRgbAt(', '\n\n// ---- 工單14')}
    return { colRgbAt };
  `)();
  const p6Fn = new Function('colRgbAt', 'd', 't', 'p', `${p6m[0]}\nreturn { colRgb, rgb };`);

  // 夜 SUN_Flare_00：startColor [0.2338,0.2157,0.7451]，CoL rgb 梯度全 [1,1,1] → 相乘後＝startColor（淡藍紫）
  const sc = nightSun00.startColor.rgba;
  const r1 = p6Fn(colRgbAt, nightSun00, 0.5, { gradU: 0.5, rgb: sc.slice(0, 3) });
  ok(r1.colRgb.every((v) => v === 1) && near(r1.rgb[0], 0.233815, 1e-6) && near(r1.rgb[1], 0.215686, 1e-6) && near(r1.rgb[2], 0.745098, 1e-6),
    `P6c 夜 SUN_Flare_00 uTint [${r1.rgb.map((v) => v.toFixed(4)).join(', ')}] ＝ startColor 淡藍紫（舊取代法＝[1,1,1] 白）`);
  ok(!(r1.rgb[0] === 1 && r1.rgb[1] === 1 && r1.rgb[2] === 1), 'P6d 夜 SUN_Flare_00 不再是白 [1,1,1]');

  // 全庫對照：找一顆 startColor 與 CoL 梯度皆非白的真實系統（277 廳），驗逐通道乘積 ≠ 梯度單獨
  let sample = null;
  for (const [lb, h] of Object.entries(LP)) {
    if (lb === '_meta' || !h.systems) continue;
    for (const s of h.systems) {
      const col = s.colorOverLifetime;
      if (!col || !['gradient', 'two-gradients'].includes(col.mode)) continue;
      const st = s.startColor && s.startColor.mode === 'constant' ? s.startColor.rgba : null;
      if (!st) continue;
      if (st[0] === 1 && st[1] === 1 && st[2] === 1) continue;
      const g = colRgbAt(col, 0.5, 0.5, [1, 1, 1]);
      if (g.every((v) => v === 1)) continue;
      sample = { s, st, g, colRgbAt };
      break;
    }
    if (sample) break;
  }
  assert.ok(sample, '找不到 startColor 與 CoL 梯度皆非白的樣本');
  const r2 = p6Fn(sample.colRgbAt, sample.s, 0.5, { gradU: 0.5, rgb: sample.st.slice(0, 3) });
  const exp2 = [0, 1, 2].map((j) => sample.st[j] * sample.g[j]);
  ok(r2.rgb.every((v, j) => near(v, exp2[j], 1e-12)),
    `P6e ${sample.s.name}：rgb＝startColor×梯度（${r2.rgb.map((v) => v.toFixed(4)).join(', ')}）`);
  ok(r2.rgb.some((v, j) => Math.abs(v - sample.g[j]) > 1e-3),
    'P6f 與舊「取代」語意（只取梯度）可區分');

  // 兩梯度缺 rgb 鍵 → gradRgbAt 回 fallback [1,1,1]（白＝相乘恆等；舊版 fallback=startColor 會搞混）
  const fakeBoth = { mode: 'two-gradients', min: { rgb: [], alpha: [{ t: 0, a: 1 }, { t: 1, a: 1 }] },
    max: { rgb: [], alpha: [{ t: 0, a: 1 }, { t: 1, a: 1 }] } };
  const r3 = p6Fn(colRgbAt, { colorOverLifetime: fakeBoth }, 0.5, { gradU: 0.5, rgb: sc.slice(0, 3) });
  ok(r3.colRgb.every((v) => v === 1) && r3.rgb.every((v, j) => near(v, sc[j], 1e-12)),
    'P6g two-gradients 缺 rgb 鍵 → gradRgbAt 回 [1,1,1]（白＝恆等）→ rgb＝startColor');
  // 資料面：全庫生效 CoL 系統無任何一側 <2 rgb 鍵（回 [1,1,1] 恆等路徑不改變任何現有系統）
  let thin = 0;
  const scan = (list) => { for (const s of list) {
    const col = s.colorOverLifetime;
    if (!col || !['gradient', 'two-gradients'].includes(col.mode)) continue;
    const gs = col.mode === 'two-gradients' ? [col.min, col.max] : [col.max];
    for (const g of gs) if (!g || (g.rgb || []).length < 2) thin++;
  } };
  for (const [lb, h] of Object.entries(LP)) if (lb !== '_meta' && h.systems) scan(h.systems);
  scan(WP.fx.day.systems); scan(WP.fx.night.systems);
  ok(thin === 0, `P6h 資料面：lobby_particles＋workpage 生效 CoL 無任何一側 rgb 鍵 <2（thin=${thin}）`);

  // 參考模型同步（tools/unityref/system.mjs）
  const sysRef = fs.readFileSync(path.join(root, 'tools/unityref/system.mjs'), 'utf8');
  ok(/let rgb = col\.rgb \? \[p\.rgb\[0\] \* col\.rgb\[0\], p\.rgb\[1\] \* col\.rgb\[1\], p\.rgb\[2\] \* col\.rgb\[2\]\] : p\.rgb;/.test(sysRef),
    'P6i tools/unityref/system.mjs particleView 同步改為逐通道相乘');
}

console.log('[P7] maxParticleSize 等比例 keep-aspect clamp');
{
  const at = src.indexOf('if (ax.floorPx != null || ax.capPx != null) {');
  assert.ok(at > 0, '找不到 keep-aspect clamp 起點');
  // 括號配對取完整 block
  let depth = 0, i = at, end = -1;
  for (; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) { end = i + 1; break; } }
    if (i - at > 2000) break;
  }
  assert.ok(end > at, 'clamp block 括號不配對');
  const block = src.slice(at, end);
  ok(/const m = Math\.max\(bx, by, 1e-6\);/.test(block) && /const r = cl \/ m; bx \*= r; by \*= r;/.test(block),
    'P7a 抽到真實 keep-aspect block（m=max(bx,by,1e-6)、同一 ratio 乘兩軸）');
  ok(!/bx = Math\.min\(bx, ax\.capPx\); by = Math\.min\(by, ax\.capPx\);/.test(src),
    'P7b 舊逐軸 clamp 已移除');
  const clampFn = new Function('ax', 'bx0', 'by0', `let bx = bx0, by = by0;\n${block}\nreturn [bx, by];`);
  const r1 = clampFn({ capPx: 7681.82, floorPx: null }, 10652464, 30552);
  ok(near(r1[0], 7681.82, 1e-6) && near(r1[1], 22.03, 0.05),
    `P7c 日 SUN_Flare_00 (10652464, 30552, cap 7681.82) → (${r1[0].toFixed(2)}, ${r1[1].toFixed(2)})（非 7681.82×7681.82）`);
  ok(r1[1] < 30 && r1[1] / r1[0] < 0.01, 'P7d 長寬比 ≈ 0.06/20.92（細光帶）');
  const expScreenH = r1[1] * (1920 / 2800);
  ok(expScreenH > 9 && expScreenH < 21, `P7e 螢幕高 ≈ ${expScreenH.toFixed(1)} px（長寬比 0.06/20.92；舊 5200×5200）`);
  const r2 = clampFn({ capPx: null, floorPx: 100 }, 50, 50);
  ok(r2[0] === 100 && r2[1] === 100, `P7f (50,50,floor 100) → (${r2.join(', ')})`);
  const r3 = clampFn({ capPx: null, floorPx: 100 }, 20, 10);
  ok(r3[0] === 100 && r3[1] === 50, `P7g (20,10,floor 100) → (${r3[0]}, ${r3[1]})（同比例 ×5）`);
  const r4 = clampFn({ capPx: null, floorPx: null }, 5, 3);
  ok(r4[0] === 5 && r4[1] === 3, 'P7h 無夾限（floor/cap 皆 null）→ 原值');
  const r5 = clampFn({ capPx: 100, floorPx: 100 }, 20, 10);
  ok(near(r5[0], 100, 1e-9) && near(r5[1], 50, 1e-9), 'P7i floor=cap=100 → 依 max 軸夾到 100（同比例）');
}

console.log('[P8] tilted DSFX UV v 鏡射補償（uCD[1]；notes_fs_cull_color §1.7）');
{
  // (1) 現況讀碼：dsfx 全程不翻 uCD[1]（vertex uv=aUV+uUVBase、fragment 直通 T3.zw）
  const dsfxSrc = fs.readFileSync(path.join(root, 'renderer/dsfx.js'), 'utf8');
  ok(/vec2 uv = aUV \+ uUVBase;/.test(dsfxSrc), 'P8a dsfx.js vertex 無 v 翻轉（uv = aUV + uUVBase）');
  // (2) 資料面：夜 Floor Shadow ST=(1,2,0,0)、CD1.y=−0.88
  const stFS = [floorShadow.matTexST[0], floorShadow.matTexST[1], floorShadow.matTexST[2], floorShadow.matTexST[3]];
  ok(stFS.join(',') === '1,2,0,0', `P8b 夜 Floor Shadow matTexST=${JSON.stringify(stFS)}（ST.y=2、ST.w=0）`);
  ok(near(floorShadow.cd.cd1.y.scalar, -0.88, 1e-6) && floorShadow.cd.enabled === true,
    `P8c 夜 Floor Shadow cd.enabled=true、CD1.y=${floorShadow.cd.cd1.y.scalar}`);
  // (3) 只對 align=2 命中 tilted 的 active BGFX：夜=Floor Shadow、日=0（與 app.js 17017-17025 同式）
  const tiltedOf = (s) => {
    if (!s.renderer || s.renderer.alignment !== 2 || !Array.isArray(s.vAxes) || s.vAxes.length !== 3) return false;
    const A = [s.vAxes[0][0], s.vAxes[0][1]], B = [s.vAxes[1][0], s.vAxes[1][1]];
    const cross = A[0] * B[1] - A[1] * B[0];
    const lx = Math.hypot(...A), ly = Math.hypot(...B);
    const sd = (s.fullNet ?? 1) * (s.pxu ?? 1) * kzOf(s.world3d ? s.world3d[2] : 0);
    return (lx > 1e-6 && ly > 1e-6 && Math.abs(cross) / (lx * ly) < 0.85)
      || Math.hypot(s.vAxes[2][0], s.vAxes[2][1]) > 0.1 * sd;
  };
  const nT = nightBgfx.filter(tiltedOf).map((s) => s.name);
  const dT = dayBgfx.filter(tiltedOf).map((s) => s.name);
  ok(nT.length === 1 && nT[0] === 'Floor Shadow', `P8d 夜 active BGFX 命中 tilted 恰為 [${nT.join(', ')}]`);
  ok(dT.length === 0, `P8e 日 active BGFX 命中 tilted=[${dT.join(', ')}]（日 Floor Shadow 被 ancInactive 過濾）`);
  // (4) 字面守衛＋功能性重播：旗標在 wp tilted 分支設、補償式真的把 −0.88 算成 −0.12
  ok(/if \(tilted && scaleDiv > 1e-6\) \{[\s\S]{0,300}?sys\._wpTilted = true;/.test(src),
    'P8f tilted 分支設 sys._wpTilted = true（不寫死系統名）');
  const mc = src.match(/if \(sys\.wpBgfx && d\._wpTilted && p\.layers\[0\]\.dsfx\) \{ const st = p\.layers\[0\]\.dsfx\.__dsfx\.material\._Texture_ST; u\.uCD\[1\] = ([^;]+); \}/);
  assert.ok(mc, '找不到 tilted uCD[1] 補償行（sys.wpBgfx && d._wpTilted）');
  const comp = new Function('st', 'cd', `const u = { uCD: [0, cd, 0, 0] }; return ${mc[1].replace(/u\.uCD\[1\]/g, 'u.uCD[1]')};`);
  const cdNew = comp(stFS, -0.88);
  ok(near(cdNew, -0.12, 1e-6), `P8g 重播補償式：ST=(1,2,0,0)、CD1.y=−0.88 → ${cdNew}（＝−0.12）`);
  ok(near(comp([1, 1, 0, 0], 0), 0, 1e-12), 'P8h 通用式對 ST=(1,1,0,0)/CD=0 為 no-op（0）');
  // (5) 語意：Pixi 取樣 coord = ST.y·aUV.y + ST.w + CD1.y，aUV.y=1−v_U
  const coord = (vU, cdY) => stFS[1] * (1 - vU) + stFS[3] + cdY;
  ok(near(coord(0.181, -0.88), 0.758, 0.01), `P8i 舊：v_U=0.181 → coord=${coord(0.181, -0.88).toFixed(3)}（白平台僅 v_U≤0.06＝6%）`);
  ok(coord(0.181, cdNew) >= 1 - 1e-9 && coord(0.44, cdNew) <= 1 + 1e-9 && coord(0.44, cdNew) >= 1 - 1e-9,
    `P8j 新：v_U=0.181 → coord=${coord(0.181, cdNew).toFixed(3)}≥1（白）、v_U=0.44 → ${coord(0.44, cdNew).toFixed(3)}＝1（平台 44%）`);
}

console.log('[P9] 工作頁 Spine RQ 2997/2998/2999 夾層（邊界 slot 選擇＋wpBgfxCompensate 逆矩陣；2026-12-29）');
{
  // (1) 資料：pageQueues（材質 m_CustomRenderQueue 直讀）＋ BGFX matRenderQueue（bundle 直讀）
  const pqD = WP.fx.day.pageQueues, pqN = WP.fx.night.pageQueues;
  ok(!!pqD && !!pqN && pqD['arona_workpage_daytime_2.png'] === 2999 && pqD['arona_workpage_daytime_2_2.png'] === 2997,
    `P9a 日 pageQueues=${JSON.stringify(pqD)}（_2_2.png→2997、_2.png→2999）`);
  ok(pqN['arona_workpage_nighttime_2.png'] === 2999 && pqN['arona_workpage_nighttime_2_2.png'] === 2997,
    `P9b 夜 pageQueues=${JSON.stringify(pqN)}`);
  const rqOf = (v, nm) => { const s = (v === 'day' ? dayBgfx : nightBgfx).find((x) => x.name === nm); return s ? s.matRenderQueue : null; };
  ok(rqOf('night', 'Floor Shadow') === 2998 && rqOf('night', 'SUN_Flare_00') === 2998 && rqOf('night', 'Floor 01_2') === 2999,
    `P9c 夜 BGFX matRenderQueue：Floor Shadow=${rqOf('night', 'Floor Shadow')}、SUN_Flare_00=${rqOf('night', 'SUN_Flare_00')}、Floor 01_2=${rqOf('night', 'Floor 01_2')}`);
  ok(rqOf('day', 'SUN_Flare_02') === 2999 && rqOf('day', 'SUN_Flare_00') === 2998 && rqOf('day', 'SUN_Flare_01') === 2998,
    `P9d 日 BGFX matRenderQueue：SUN_Flare_02=${rqOf('day', 'SUN_Flare_02')}、SUN_Flare_00=${rqOf('day', 'SUN_Flare_00')}、SUN_Flare_01=${rqOf('day', 'SUN_Flare_01')}`);
  ok(dayBgfx.length === 4 && nightBgfx.length === 8, `P9e 有效 BGFX：日 ${dayBgfx.length}、夜 ${nightBgfx.length}（皆掛 wpBgfxComp）`);

  // (2) app.js 結構守衛
  const iFront = src.indexOf('let wpFrontLayer = null');
  const iDecl = src.indexOf('let wpBgfxLayer = null, wpBgfxComp = null, wpBgfxBoundaryName = null;');
  ok(iDecl > iFront && iFront > 0, 'P9f wpBgfx 三變數宣告在 let wpFrontLayer = null 之後（不污染 mesh/psr 抽取終點）');
  ok(/window\.__wpBgfxLayerRef = wpBgfxComp;/.test(src) && /window\.__particleLayerRef = particleLayer;/.test(src),
    'P9g window.__wpBgfxLayerRef = wpBgfxComp 且保留 window.__particleLayerRef = particleLayer');
  const td9 = src.match(/function teardownLobbyParticles\(\) \{[\s\S]*?\n\}/);
  assert.ok(td9, '找不到 teardownLobbyParticles');
  const iRm = td9[0].indexOf('spine?.removeSlotObject?.(wpBgfxLayer)');
  const iDst = td9[0].indexOf('wpBgfxLayer.destroy({ children: true })');
  const iNull = td9[0].indexOf('wpBgfxLayer = null');
  ok(iRm > 0 && iDst > iRm && iNull > iDst && /wpBgfxComp = null; wpBgfxBoundaryName = null;/.test(td9[0]),
    'P9h teardown：先 removeSlotObject 再 destroy 再置空 wpBgfxLayer/wpBgfxComp/wpBgfxBoundaryName');
  const rm9 = src.match(/function reorderWorkpageLayers\(\) \{[\s\S]*?\n\}/);
  ok(!!rm9 && !/wpBgfx/.test(rm9[0]), 'P9i reorderWorkpageLayers 不碰 wpBgfxLayer（只重排 [particleLayer, wpStandee, wpFrontLayer]）');
  ok(/} else if \(wpBgfx && wpBgfxComp\) \{[\s\S]{0,300}?wpBgfxComp\.addChild\(container\);/.test(src),
    'P9j 掛載分類：wpBgfx && wpBgfxComp → wpBgfxComp.addChild(container)');
  ok(/wpBgfxCompensate\(\);   \/\/ 機制 A：本幀 spine\.internalUpdate/.test(src), 'P9k tickLobbyParticles 每幀開頭呼叫 wpBgfxCompensate()');
  ok(/wpBgfxCompensate\(\);   \/\/ 掛載當下立即套 M⁻¹/.test(src), 'P9l 掛載當下立即呼叫 wpBgfxCompensate()');
  // 空系統早退分支也要清 wpBgfxLayer
  ok(/if \(!particleSystems\.length\) \{[\s\S]{0,600}?spine\?\.removeSlotObject\?\.\(wpBgfxLayer\)/.test(src),
    'P9m 空系統早退分支：removeSlotObject(wpBgfxLayer) → destroy → 置空');

  // (3) computeWorkpageBgfxBoundary：抽真函式，用合成骨架重播（頁名／slot 顏色 timeline 規則同 notes_spine_boundary_anim.md）
  const bSrc = src.match(/function computeWorkpageBgfxBoundary\(pageQueues, cutoffQueue = 2999\) \{[\s\S]*?\n\}/);
  assert.ok(bSrc, '找不到 computeWorkpageBgfxBoundary');
  const mkBoundary = (skel) => new Function('spine', `${bSrc[0]}; return computeWorkpageBgfxBoundary;`)({ skeleton: skel });
  const PG2 = 'arona_workpage_nighttime_2_2.png', PG1 = 'arona_workpage_nighttime_2.png';
  const PG2D = 'arona_workpage_daytime_2_2.png', PG1D = 'arona_workpage_daytime_2.png';
  const mkSlot = (i, name, page, a) => ({ data: { index: i, name, color: { a: a === undefined ? 1 : a } }, getAttachment: () => (page ? { region: { page: { name: page } } } : null) });
  const nightSlots = [];
  for (let i = 0; i < 32; i++) nightSlots.push(mkSlot(i, i === 31 ? 'BG_floor' : ('s' + i), PG2));
  for (let i = 32; i < 36; i++) nightSlots.push(mkSlot(i, 's' + i, PG1));
  const nSkel = { drawOrder: nightSlots, data: { defaultSkin: { attachments: [] }, animations: [] } };
  const bN = mkBoundary(nSkel)(pqN, 2999);
  ok(!!bN && bN.slotName === 'BG_floor' && bN.index === 31 && bN.page === PG2 && bN.pageQueue === 2997,
    `P9n 夜（真實 pageQueues）：邊界＝slot[${bN && bN.index}] ${bN && bN.slotName}（pq=${bN && bN.pageQueue}）`);
  const daySlots = [];
  for (let i = 0; i <= 13; i++) daySlots.push(mkSlot(i, i === 2 ? 'Black_Waterlight_01' : ('d' + i), i <= 2 ? PG2D : null));
  for (let i = 14; i < 20; i++) daySlots.push(mkSlot(i, 'd' + i, PG1D));
  const dayAtts = [];
  for (let i = 3; i <= 13; i++) dayAtts[i] = { ['Black00_' + i]: { region: { page: { name: PG2D } } } };
  const rgbaTl = (slotIndex, ...alphas) => {
    const f = [];
    alphas.forEach((a, k) => { f.push(k * 0.5, 1, 1, 1, a); });
    return { slotIndex, getFrameEntries: () => 5, frames: Float32Array.from(f) };
  };
  const dayTouchM = { timelines: [] };
  for (let i = 3; i <= 13; i++) dayTouchM.timelines.push(rgbaTl(i, 1, 1, 1, 0));
  const dSkel = { drawOrder: daySlots, data: { defaultSkin: { attachments: dayAtts }, animations: [{ timelines: [] }, dayTouchM] } };
  const bD = mkBoundary(dSkel)(pqD, 2999);
  ok(!!bD && bD.slotName === 'Black_Waterlight_01' && bD.index === 2 && bD.page === PG2D,
    `P9o 日（Idle_12_Touch_M 式 alpha=0 排除 slots 3..13；setup 無附件靠 defaultSkin 查頁）：邊界退到 slot[${bD && bD.index}] ${bD && bD.slotName}`);
  const dayNear = { timelines: [] };
  for (let i = 3; i <= 13; i++) dayNear.timelines.push(rgbaTl(i, 1, 1, 0.0039));
  const bD2 = mkBoundary({ drawOrder: daySlots, data: { defaultSkin: { attachments: dayAtts }, animations: [dayNear] } })(pqD, 2999);
  ok(!!bD2 && bD2.index === 13, `P9p 對照：alpha 僅降到 0.0039（1/255，非 0）仍可用 → index=${bD2 && bD2.index}（真正的 0.0 才排除）`);
  ok(mkBoundary(nSkel)(null, 2999) === null, 'P9q 無 pageQueues → null（呼叫端退回 particleLayer，不炸）');
  ok(mkBoundary({ drawOrder: nightSlots.slice(32), data: nSkel.data })(pqN, 2999) === null, 'P9r 全部 slot pq≥2999 → null');
  // (3b) 真骨架重播：用 spine-core SkeletonBinary 解析 repo 內的日夜 skel/atlas（與 runtime 同一份二進位），
  //      把真 Skeleton（drawOrder、SlotData、defaultSkin、20 動畫 timeline）餵進同一支 computeWorkpageBgfxBoundary。
  {
    const spineCore = await import('../node_modules/@esotericsoftware/spine-core/dist/index.js');
    const realBoundary = (dir, skelFile, atlasFile, pq) => {
      const atlas = new spineCore.TextureAtlas(fs.readFileSync(path.join(root, 'assets/spine', dir, atlasFile), 'utf8'));
      const bin = new spineCore.SkeletonBinary(new spineCore.AtlasAttachmentLoader(atlas));
      const data = bin.readSkeletonData(new Uint8Array(fs.readFileSync(path.join(root, 'assets/spine', dir, skelFile))));
      const sk = new spineCore.Skeleton(data);
      sk.setToSetupPose();
      return { n: data.slots.length, a: data.animations.length, r: mkBoundary(sk)(pq, 2999) };
    };
    const rN = realBoundary('Arona_home_night', 'arona_workpage_nighttime_2.skel', 'arona_workpage_nighttime_2.atlas', pqN);
    const rD = realBoundary('Arona_home', 'arona_workpage_daytime_2.skel', 'arona_workpage_daytime_2.atlas', pqD);
    ok(rN.n === 381 && rN.a === 20 && rN.r && rN.r.slotName === 'BG_floor' && rN.r.index === 31 && rN.r.page === PG2,
      `P9r2 真夜骨架（${rN.n} slots/${rN.a} 動畫，SkeletonBinary 實解析）→ 邊界 slot[${rN.r && rN.r.index}] ${rN.r && rN.r.slotName}（頁 ${rN.r && rN.r.page}）`);
    ok(rD.n === 297 && rD.a === 20 && rD.r && rD.r.slotName === 'Black_Waterlight_01' && rD.r.index === 2 && rD.r.page === PG2D,
      `P9r3 真日骨架（${rD.n} slots/${rD.a} 動畫）→ 邊界 slot[${rD.r && rD.r.index}] ${rD.r && rD.r.slotName}（頁 ${rD.r && rD.r.page}；Idle_12_Touch_M alpha=0 排除 3..13）`);
  }

  // (4) wpBgfxCompensate：抽真函式重播——M（Spine.js:562-572 形式）· comp = identity、alpha 反除
  const cSrc = src.match(/function wpBgfxCompensate\(\) \{[\s\S]*?\n\}/);
  assert.ok(cSrc, '找不到 wpBgfxCompensate');
  class FakeMatrix {
    constructor(a = 1, b = 0, c = 0, d = 1, tx = 0, ty = 0) { Object.assign(this, { a, b, c, d, tx, ty }); }
    invert() {
      const det = this.a * this.d - this.b * this.c;
      const a = this.d / det, b = -this.b / det, c = -this.c / det, d = this.a / det;
      const tx = (this.c * this.ty - this.d * this.tx) / det;
      const ty = (this.b * this.tx - this.a * this.ty) / det;
      Object.assign(this, { a, b, c, d, tx, ty });
      return this;
    }
  }
  const bone9 = { a: 0.9, b: 0.15, c: -0.2, d: 1.1, worldX: 12.5, worldY: -34.25 };
  const slot9 = { bone: bone9, color: { a: 0.5 } };
  const sk9 = { skeleton: { findSlot: (n) => (n === 'BG_floor' ? slot9 : null), color: { a: 1 } } };
  const comp9 = { alpha: 1, m: null, setFromMatrix(m) { this.m = { a: m.a, b: m.b, c: m.c, d: m.d, tx: m.tx, ty: m.ty }; } };
  const compFn = new Function('wpBgfxComp', 'wpBgfxBoundaryName', 'spine', 'Matrix', `${cSrc[0]}; return wpBgfxCompensate;`)(comp9, 'BG_floor', sk9, FakeMatrix);
  compFn();
  const M9 = new FakeMatrix(bone9.a, bone9.c, -bone9.b, -bone9.d, bone9.worldX, bone9.worldY);
  const C9 = comp9.m;
  const apply9 = (T, x, y) => [T.a * x + T.c * y + T.tx, T.b * x + T.d * y + T.ty];
  let idErr = 0;
  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [37, -52]]) {
    const [ux, uy] = apply9(C9, x, y); const [wx, wy] = apply9(M9, ux, uy);
    idErr = Math.max(idErr, Math.abs(wx - x), Math.abs(wy - y));
  }
  ok(idErr < 1e-9, `P9s M·M⁻¹＝identity（最大殘差 ${idErr.toExponential(2)}）→ updateSlotObject 寫入的骨矩陣／位移被完全抵消`);
  ok(Math.abs(comp9.alpha - 2) < 1e-12, `P9t alpha 反除：skeleton.a=1 × slot.a=0.5 → comp.alpha=${comp9.alpha}（容器淨 alpha＝1）`);
  const spineJs = fs.readFileSync(path.join(root, 'node_modules/@esotericsoftware/spine-pixi-v8/dist/Spine.js'), 'utf8');
  ok(/matrix\.a = bone\.a;\s*\n\s*matrix\.b = bone\.c;\s*\n\s*matrix\.c = -bone\.b;\s*\n\s*matrix\.d = -bone\.d;\s*\n\s*matrix\.tx = bone\.worldX;\s*\n\s*matrix\.ty = bone\.worldY;/.test(spineJs),
    'P9u Spine.js:562-572 的 slot-bone matrix 形狀（a=bone.a,b=bone.c,c=−bone.b,d=−bone.d,tx=worldX,ty=worldY）與 wpBgfxCompensate 同形');
  const pipeJs = fs.readFileSync(path.join(root, 'node_modules/@esotericsoftware/spine-pixi-v8/dist/SpinePipe.js'), 'utf8');
  ok(/const containerAttachment = spine\._slotsObject\[slot\.data\.name\];[\s\S]{0,400}?container\.collectRenderables\(instructionSet, this\.renderer, null\);/.test(pipeJs),
    'P9v SpinePipe.js:135-141：slot 附件之後才 collectRenderables（BGFX 插在邊界 slot 之後）');
}

console.log('[P10] 工作頁 3D 逐頂點透視 8×8 網格（機制 B；夜 Floor Shadow；2026-12-29）');
{
  const dsfxMod = await import('../renderer/dsfx.js');
  const geo0 = dsfxMod.createSubdividedQuadGeometry(8, 1, 1);
  ok(geo0.positions.length === 162 && geo0.uvs.length === 162 && geo0.indices.length === 384,
    `P10a createSubdividedQuadGeometry(8)：${geo0.positions.length / 2} 頂點（(8+1)²）、${geo0.indices.length / 3} 三角形（8×8×2）`);
  ok(geo0.indices[0] === 0 && geo0.indices[1] === 1 && geo0.indices[2] === 10 && geo0.indices[3] === 0 && geo0.indices[4] === 10 && geo0.indices[5] === 9
    && geo0.uvs[0] === 0 && geo0.uvs[1] === 1 && geo0.uvs[2] === 1 / 8 && geo0.uvs[3] === 1,
    'P10b 索引繞序 (i00,i10,i11),(i00,i11,i01) 與 aUV=(u,1−v) 同 quadGeometry 方向（(u0,v0)→uv(0,1)、(u1,v0)→uv(1/8,1)）');
  const pSrc = src.match(/function updateWpPersp3dLayer\(sys, L, p, rotOL, bx, by\) \{[\s\S]*?\n\}/);
  assert.ok(pSrc, '找不到 updateWpPersp3dLayer');
  // 擷取的函式引用模組級常數 WP_UI_ROOT_Z/WP_CAM_NEAR（2027-01-01 近平面裁切）→ harness 補同值宣告
  const updatePersp = new Function(`const WP_UI_ROOT_Z = 11.43; const WP_CAM_NEAR = 9;\n${pSrc[0]}; return updateWpPersp3dLayer;`)();
  const fsP = floorShadow;
  ok(Array.isArray(fsP.axes3d) && fsP.axes3d.length === 3
    && fsP.axes3d.every((r, i) => Math.abs(r[0] - fsP.vAxes[i][0]) < 1e-3 && Math.abs(r[1] - fsP.vAxes[i][1]) < 1e-3)
    && Math.abs(fsP.axes3d[0][2]) > 100,
    `P10c 資料：Floor Shadow axes3d=${JSON.stringify(fsP.axes3d)}（xy＝vAxes、z 分量 ${fsP.axes3d[0][2]}）`);
  ok(Array.isArray(fsP.rotQuat) && Array.isArray(fsP.localScale) && fsP.localScale.every((s) => Math.abs(s - fsP.fullNet) < 0.01),
    `P10d 資料：rotQuat=${JSON.stringify(fsP.rotQuat)}、localScale=${JSON.stringify(fsP.localScale)}（＝fullNet）`);

  const wpLc10 = WP_LC_1040;
  const wpZc10 = 11.43 * wpLc10;
  const kz10 = wpZc10 / (wpZc10 + fsP.world3d[2]);
  const bx010 = fsP.world3d[0] * kz10, by010 = -(962 + (fsP.world3d[1] - 962) * kz10);
  const bx10 = fsP.startSize.v * (fsP.fullNet * fsP.pxu) * kz10;
  const by10 = fsP.startSizeY.v * (fsP.fullNet * fsP.pxu) * kz10;
  const geo = dsfxMod.createSubdividedQuadGeometry(8, 1, 1);
  // 真實 runtime 形狀（app.js initLobbyParticles wp 迴圈）：_wpPersp3d/_wpAxes3d/_wpZc/_wpPivot 寫在
  // 「def 物件」（`const sys = Object.assign({}, s0, …)`；sysRec.def === sys），tick／spawn 以 d._wp* 讀取
  //（同 d._wpTilted 慣例）。旗標若改寫在 sysRec 上會讀不到（第 1 輪落地探針 0b FAIL 的真因）。
  const fsPdef = Object.assign({}, fsP, { _wpPersp3d: true, _wpAxes3d: fsP.axes3d, _wpZc: wpZc10, _wpPivot: fsP.renderer.pivot });
  const sysF = { def: fsPdef, kz: kz10, container: { position: { x: bx010, y: by010 } } };
  const L10 = { perspGeo: geo, perspKey: null };
  const p10 = { rot0: fsP.startRotation.v, anchorRoll: 0 };
  updatePersp(sysF, L10, p10, 0, bx10, by10);
  const posArr = geo.positions;
  const cornerAt = (iu, iv) => { const i = (iv * 9 + iu) * 2; return [bx010 + posArr[i], by010 + posArr[i + 1]]; };   // app UI-px（含 container 平移）
  // 獨立解析式（notes_fs_edge_sim_rot §2.3／§3：libunity 0xac1f3c 套 R(−θ)）重算，防「函式自己對自己」
  const ax3 = fsP.axes3d, sc3 = (fsP.fullNet || 1) * (fsP.pxu || 1);
  const Wu = bx10 / kz10, Hu = by10 / kz10, th = fsP.startRotation.v;
  const analyticLocal = (u, v) => {
    const lx = (u - 0.5 + fsP.renderer.pivot[0]) * Wu, ly = (v - 0.5 + fsP.renderer.pivot[1]) * Hu;
    const rx = lx * Math.cos(th) + ly * Math.sin(th), ry = -lx * Math.sin(th) + ly * Math.cos(th);
    const X = fsP.world3d[0] + rx * ax3[0][0] / sc3 + ry * ax3[1][0] / sc3;
    const Y = fsP.world3d[1] + rx * ax3[0][1] / sc3 + ry * ax3[1][1] / sc3;
    const Z = (fsP.world3d[2] || 0) + rx * ax3[0][2] / sc3 + ry * ax3[1][2] / sc3;
    const kzi = wpZc10 / Math.max(100, wpZc10 + Z);
    return [X * kzi - bx010, -(962 + (Y - 962) * kzi) - by010];
  };
  let anaErr = 0;
  for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1], [0.5, 0.5]]) {
    const a = analyticLocal(u, v), c = cornerAt(Math.round(u * 8), Math.round(v * 8));
    anaErr = Math.max(anaErr, Math.abs(a[0] - (c[0] - bx010)), Math.abs(a[1] - (c[1] - by010)));
  }
  ok(anaErr < 1e-2, `P10e 網格頂點＝獨立解析式（<0.01 px；實測 ${anaErr.toExponential(2)}，float32 buffer 截斷量級）`);
  // Unity 黃框四角（notes_fs_edge_sim_rot §2.2／§3：libunity 0xac1f3c e2e emu rotZ=+π/2 → S+；
  // screen=(960+kU·px, 520+kU·(py+962))，kU=520/wpLc）
  const kU = 520 / WP_LC_1040;
  const toUnityScreen = ([px, py]) => [960 + kU * px, 520 + kU * (py + 962)];
  const unityTruth = { '0,0': [483.57, 468.66], '1,0': [-1654.13, 789.88], '1,1': [-553.67, 979.69], '0,1': [1578.35, 543.63] };
  let maxErrU = 0;
  for (const [k, exp] of Object.entries(unityTruth)) {
    const [u, v] = k.split(',').map(Number);
    const got = toUnityScreen(cornerAt(Math.round(u * 8), Math.round(v * 8)));
    maxErrU = Math.max(maxErrU, Math.abs(got[0] - exp[0]), Math.abs(got[1] - exp[1]));
  }
  ok(maxErrU < 1.0, `P10f 四角對 Unity 黃框（notes_fs_edge_sim_rot §2.2 S+）最大誤差 ${maxErrU.toFixed(3)} px < 1px`);
  // Player 螢幕座標：工作頁 charScale＝vh/activeHeight（遊戲工作頁無 aspect 層；2027-01-01 轉預設，見 wpKprojScale）
  // @1920×1040：1040/1603＝0.648784、spine=(960, 520+962·charScale)；一般廳仍是 vw/3000 × aspectScaleFor
  const kP = 1040 / Math.round(2960 / (1920 / 1040));
  const spinePosP = [960, 520 + 962 * kP];
  ok(Math.abs(kP - 0.648784) < 1e-5 && Math.abs(spinePosP[1] - 1144.13) < 0.05,
    `P10g Player 工作頁縮放 charScale=${kP.toFixed(6)}、spine=(${spinePosP[0]}, ${spinePosP[1].toFixed(1)})`);
  const toPlayerScreen = ([px, py]) => [spinePosP[0] + kP * px, spinePosP[1] + kP * py];
  const ps = { '0,0': toPlayerScreen(cornerAt(0, 0)), '1,0': toPlayerScreen(cornerAt(8, 0)), '1,1': toPlayerScreen(cornerAt(8, 8)), '0,1': toPlayerScreen(cornerAt(0, 8)) };
  const ysP = Object.values(ps).map((c) => c[1]);
  const yMinP = Math.min(...ysP), yMaxP = Math.max(...ysP);
  ok(yMinP >= 460 && yMaxP <= 1010, `P10h Player 螢幕四角 y 範圍 [${yMinP.toFixed(1)}, ${yMaxP.toFixed(1)}]（S+ 全在地平線以下 y≈469..980，不碰海面帶 y 261..395）`);
  const segYAtX = (A, B, x) => A[1] + ((x - A[0]) / (B[0] - A[0])) * (B[1] - A[1]);
  // x=1200 縱切：u=0 邊（(0,0)→(0,1)）與 v=1 邊（(0,1)→(1,1)）之間
  const yLow = segYAtX(ps['0,0'], ps['0,1'], 1200);
  const yHigh = segYAtX(ps['0,1'], ps['1,1'], 1200);
  ok(yHigh - yLow >= 95 && yHigh - yLow <= 125 && Math.abs(yLow - 517) <= 12,
    `P10i x=1200：高度 ${(yHigh - yLow).toFixed(1)} px、上緣 y=${yLow.toFixed(1)}（≈517；S+ 在地平線下）`);
  // 快取：未變動不重寫、Wu 變動就重寫
  geo.positions[0] = 12345;
  updatePersp(sysF, L10, p10, 0, bx10, by10);
  const skipped = geo.positions[0] === 12345;
  updatePersp(sysF, L10, p10, 0, bx10 * 1.1, by10);
  ok(skipped && geo.positions[0] !== 12345, 'P10j 頂點只在 W_ui/H_ui/theta 變動時重寫（perspKey 快取）並 geo.getBuffer("aPosition").update()');
  // 原始碼守衛
  const iSysObj = src.indexOf('const sys = Object.assign({}, s0, {');
  const iSysRec = src.indexOf('const sysRec = { def: sys, texName: wpTex');
  ok(/if \(Array\.isArray\(s0\.axes3d\) && s0\.axes3d\.length === 3\) \{[\s\S]{0,400}?sys\._wpPersp3d = true;/.test(src)
    && iSysObj > 0 && iSysRec > iSysObj && iSysRec - iSysObj < 12000,
    'P10k tilted 分支：有 axes3d → sys._wpPersp3d = true（不寫死系統名；sys 即 sysRec.def 的 def 物件）');
  ok(/const perspL = !!\(L\.perspGeo && d\._wpPersp3d\);/.test(src) && /updateWpPersp3dLayer\(sys, L, p, rotOL, bx, by\);/.test(src),
    'P10l tick 逐粒子分支：perspL → sp 純平移 0／無旋轉／單位縮放 + updateWpPersp3dLayer');
  ok(/const ax3 = d\._wpAxes3d;/.test(src) && /const piv = d\._wpPivot \|\| \[0, 0, 0\];/.test(src) && /const wpZc = d\._wpZc;/.test(src),
    'P10l2 updateWpPersp3dLayer 由 sys.def（d）讀 _wpAxes3d/_wpPivot/_wpZc（旗標在 def；讀 sysRec 會 undefined→網格不更新＝第 1 輪 0b 根因）');
  ok(/if \(L\.perspGeo\) \{ try \{ L\.perspGeo\.destroy\(\); \} catch \{\} \}/.test(src), 'P10m destroyParts 釋放 per-particle 細分幾何（不洩漏）');
  ok(/function makeLayerDsfxPersp\(t0\) \{/.test(src) && /if \(d\._wpPersp3d\) return makeLayerDsfxPersp\(t0\);/.test(src),
    'P10n spawnParticle：d._wpPersp3d（＝sys.def）→ makeLayerDsfxPersp（createDsfxMesh + createSubdividedQuadGeometry）');
  const dsfxSrcP10 = fs.readFileSync(path.join(root, 'renderer/dsfx.js'), 'utf8');
  ok(/export function createSubdividedQuadGeometry\(n = 8, tx = 1, ty = 1(, extraVerts = 0)?\)/.test(dsfxSrcP10)
    && /const _quadGeomCache = new Map\(\);\s*\nfunction quadGeometry\(tx, ty\) \{\s*\n\s*const k = `\$\{tx\}x\$\{ty\}`;/.test(dsfxSrcP10)
    && !/createSubdividedQuadGeometry[\s\S]{0,400}_quadGeomCache/.test(dsfxSrcP10.split('export function createSubdividedQuadGeometry')[1] || ''),
    'P10o dsfx.js：新建 createSubdividedQuadGeometry；_quadGeomCache 共用的 4 頂點 quadGeometry 未動');
  ok(/if \(window\.__baTraceOn\) \{ p\.drawW = bx; p\.drawH = by; \}/.test(src), 'P10p __baTraceOn 的 drawW/drawH 記錄仍保留（探針相容）');
  // 落地探針 0b 期望四角算式守衛（第 2 輪 0b 真因：fsAnalytic 沒扣 bx0/by0，fsExpCorner 又加 rawBx/rawBy → 多加一次）
  const probeSrc10 = fs.readFileSync(path.join(root, 'tests/arona_landing_probe_main.js'), 'utf8');
  ok(/return \[X \* kzi - rawBx, -\(962 \+ \(Y - 962\) \* kzi\) - rawBy\];/.test(probeSrc10)
    && /return \[spinePosL\[0\] \+ csL \* \(rawBx \+ a\[0\]\), spinePosL\[1\] \+ csL \* \(rawBy \+ a\[1\]\)\];/.test(probeSrc10),
    'P10q 落地探針 0b：fsAnalytic 回 container-local（扣 rawBx/rawBy）→ fsExpCorner 只加一次 rawBx/rawBy');
}

console.log('[P11] 粒子背面剔除（renderMode=0 + _Cull_Mode=2；local −Z 正面；notes_lane_order_final／notes_fix2_particles）');
{
  const at = src.indexOf('function unityGammaToLinear(');
  const end = src.indexOf('function spawnParticle(');
  assert.ok(at > 0 && end > at, '找不到粒子 helper 區（unityGammaToLinear..spawnParticle）');
  const cull = new Function(`const WP_UI_ROOT_Z = 11.43;\n${src.slice(at, end)}; return { unityGammaToLinear, particleCullMode, particleCullBack, particleAxes3, particleCamPos, particleCenter3d, particleBackfaceCulled };`)();

  // (1) 規則閘門：只認 renderMode=0 且 _Cull_Mode 明確 === 2（缺鍵不剔除）
  ok(cull.particleCullBack({ renderMode: 0, matFloats: { _Cull_Mode: 2 } }) === true,
    'P11a renderMode=0 + matFloats._Cull_Mode=2 → 啟用剔除判定');
  ok(cull.particleCullBack({ renderMode: 0, matFloats: {}, matParams: { floats: { _Cull_Mode: 2 } } }) === true,
    'P11b matFloats 缺鍵但 matParams.floats._Cull_Mode=2 → 啟用（2025-26 dump 材質全表位置；實庫 matFloats 從無此鍵）');
  ok(cull.particleCullBack({ renderMode: 0, matFloats: {} }) === false && cull.particleCullBack({ renderMode: 0 }) === false,
    'P11c 缺 _Cull_Mode 鍵 → 不剔除');
  ok(cull.particleCullBack({ renderMode: 0, matFloats: { _Cull_Mode: 0 } }) === false
    && cull.particleCullBack({ renderMode: 0, matFloats: { _Cull_Mode: 1 } }) === false,
    'P11d _Cull_Mode=0(Off)／1(Front) → 不套 Cull Back 規則');
  ok(cull.particleCullBack({ renderMode: 4, matFloats: { _Cull_Mode: 2 } }) === false
    && cull.particleCullBack({ renderMode: 1, matFloats: { _Cull_Mode: 2 } }) === false,
    'P11e 非 renderMode=0（mesh 4／stretch 1）→ 不套本規則');

  // (2) 工作頁框（z 朝遠；axes3d 欄＝R_node·e_i×fullNet×pxu）：正面法線＝−normalize(axis3)
  const wpSys = { wpGroup: 'BGFX', wpLocalScale: WP_LC_1040 };
  const mkDef = (axes3d, extra = {}) => ({
    renderMode: 0, renderer: { alignment: 2 }, matFloats: { _Cull_Mode: 2 },
    axes3d, world3d: [0, 0, 0], ...extra,
  });
  const frontDef = mkDef([[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
  ok(cull.particleBackfaceCulled(wpSys, frontDef, { q: [0, 0, 0] }, { sScale: 1 }) === false,
    'P11f 正面朝相機（axes3d=[x,y,+z] → 正面法線 −z 指向相機 z=−wpZc）→ 可見');
  const backDef = mkDef([[1, 0, 0], [0, 1, 0], [0, 0, -1]]);
  ok(cull.particleBackfaceCulled(wpSys, backDef, { q: [0, 0, 0] }, { sScale: 1 }) === true,
    'P11g 背面朝相機（正面法線 +z 背向相機）→ 剔除');
  const viewDef = mkDef([[1, 0, 0], [0, 1, 0], [0, 0, -1]], { renderer: { alignment: 0 } });
  ok(cull.particleBackfaceCulled(wpSys, viewDef, { q: [0, 0, 0] }, { sScale: 1 }) === false,
    'P11h alignment=0（View billboard 朝相機建面）→ 永不剔除');
  const noKeyDef = mkDef([[1, 0, 0], [0, 1, 0], [0, 0, -1]]);
  delete noKeyDef.matFloats._Cull_Mode;
  ok(cull.particleBackfaceCulled(wpSys, noKeyDef, { q: [0, 0, 0] }, { sScale: 1 }) === false,
    'P11i 背面幾何但缺 _Cull_Mode → 不剔除（缺鍵就不剔除）');

  // (3) 277 廳框（z 朝相機；kz=8720/(8720−z)）：vAxes（三軸螢幕投影）+ axLen 還原 axis3
  const lobbySys = { wpGroup: null };
  const faceLobby = {
    renderMode: 0, renderer: { alignment: 2 }, matParams: { floats: { _Cull_Mode: 2 } },
    vAxes: [[100, 0], [0, 100], [0, 0]], axLen: [100, 100, 100], world3d: [0, 0, 0],
  };
  const Aface = cull.particleAxes3(faceLobby, lobbySys);
  ok(!!Aface && Math.abs(Aface[2][2] + 100) < 1e-6,
    `P11j 277 廳還原：vAxes[2]=0、axLen=100 → axis3 z=${Aface && Aface[2][2]}（det<0 框手性；30 顆可見面相機系統要求）`);
  ok(cull.particleBackfaceCulled(lobbySys, faceLobby, { q: [0, 0, 0] }, { sScale: 1 }) === false,
    'P11k 277 廳面相機 quad（normal=+z 朝相機 z=+8720）→ 可見');
  const backLobby = { ...faceLobby, vAxes: [[0, 100], [100, 0], [0, 0]] };
  ok(cull.particleBackfaceCulled(lobbySys, backLobby, { q: [0, 0, 0] }, { sScale: 1 }) === true,
    'P11l 277 廳反向（vAxes[0]/[1] 對調 → det>0 → axis3=+z、normal=−z 背向相機）→ 剔除');

  // (3b) rotation3D=true：正面法線＝−normalize(R_node·R_euler·ẑ)，R_euler＝Ry(−ey)·Rx(−ex)·Rz(−ez)
  //      （notes_fs_edge_sim_rot §2.2–2.3：libunity 0xac1f3c 對模擬端寫入的字面角度套 R(−θ)，三軸皆負）。
  //      合成節點 axes3d＝單位矩陣（R_node＝I）；wpSys 相機 z＝−11.43×801.5＝−9161.145。
  const rotDef = (extra = {}) => mkDef([[1, 0, 0], [0, 1, 0], [0, 0, 1]], { rot3D: true, ...extra });
  // rotY0=+π/2 → ey=−π/2 → R_euler·ẑ=(−1,0,0) → normal=(1,0,0)；world3d=[5000,0,0] → cam−center=(−5000,962,−9161.1)
  const rYp = rotDef({ world3d: [5000, 0, 0] });
  ok(cull.particleBackfaceCulled(wpSys, rYp, { q: [0, 0, 0], rot0: 0, rotX0: 0, rotY0: Math.PI / 2 }, { sScale: 1 }) === true
    && cull.particleBackfaceCulled(wpSys, rYp, { q: [0, 0, 0], rot0: 0, rotX0: 0, rotY0: -Math.PI / 2 }, { sScale: 1 }) === false,
    'P11u rotation3D 法線隨 startRotationY 轉（R(−θ)）：+90° → 法線(1,0,0)·(cam−c)=−5000<0 剔除；−90° → +5000>0 可見');
  // rotX0=−π/2 → ex=+π/2 → R_euler·ẑ=(0,−1,0) → normal=(0,1,0)；world3d=[0,5000,0] → cam−center=(0,−4038,−9161)
  const rXp = rotDef({ world3d: [0, 5000, 0] });
  ok(cull.particleBackfaceCulled(wpSys, rXp, { q: [0, 0, 0], rot0: 0, rotX0: -Math.PI / 2, rotY0: 0 }, { sScale: 1 }) === true
    && cull.particleBackfaceCulled(wpSys, rXp, { q: [0, 0, 0], rot0: 0, rotX0: Math.PI / 2, rotY0: 0 }, { sScale: 1 }) === false
    && cull.particleBackfaceCulled(wpSys, rXp, { q: [0, 0, 0], rot0: 0, rotX0: 0, rotY0: 0 }, { sScale: 1 }) === false,
    'P11v rotation3D 法線隨 startRotationX 轉（R(−θ)）：−90° → 法線(0,1,0)·(cam−c)=−4038<0 剔除；+90° 與 0° → 可見');
  // 歐拉順序 R＝Ry(−ey)·Rx(−ex)·Rz(−ez)（非 Rx·Ry）：x=y=45°、world3d=[0,−7038,0] → cam−center=(0,8000,−9161)；
  // Ry(−45)·Rx(−45)·ẑ=(−0.5,0.7071,0.5) → normal=(0.5,−0.7071,−0.5)·(cam−c)=−1076.3<0 剔除（若誤用 Rx·Ry 會是 +580.6 → 可見）。
  const rEuler = rotDef({ world3d: [0, -7038, 0] });
  ok(cull.particleBackfaceCulled(wpSys, rEuler, { q: [0, 0, 0], rot0: 0, rotX0: Math.PI / 4, rotY0: Math.PI / 4 }, { sScale: 1 }) === true,
    'P11w rotation3D 歐拉順序＝Ry(−ey)·Rx(−ex)·Rz(−ez)（x=y=45°：dot=−1076.3<0 → 剔除；Rx·Ry 會 +580.6 → 可見）');
  // rotationOverLifetime：sepRotY 併入歐拉 y（R(−θ)：sepRotY=−90° → ey=+90°）；rotOL 繞 local Z 不改變正面法線。
  ok(cull.particleBackfaceCulled(wpSys, rYp, { q: [0, 0, 0], rot0: 0, rotX0: 0, rotY0: 0 }, { sScale: 1 }, 0, 0, -Math.PI / 2) === false
    && cull.particleBackfaceCulled(wpSys, rYp, { q: [0, 0, 0], rot0: 0, rotX0: 0, rotY0: 0 }, { sScale: 1 }, 0, 0, Math.PI / 2) === true
    && cull.particleBackfaceCulled(wpSys, rYp, { q: [0, 0, 0], rot0: 0, rotX0: 0, rotY0: 0 }, { sScale: 1 }, 1.234, 0, 0) === false,
    'P11x rotationOverLifetime（R(−θ)）：sepRotY=−90° → 可見、+90° → 剔除；rotOL=1.234（繞 local Z 的 roll）不改法線 → 可見');
  // rotation3D=false 維持現狀：忽略粒子自身旋轉（startRotationX/Y、rotationOverLifetime），法線＝−normalize(axis3)。
  const flatDef = mkDef([[1, 0, 0], [0, 1, 0], [0, 0, 1]], { world3d: [5000, 0, 0], rot3D: false });
  ok(cull.particleBackfaceCulled(wpSys, flatDef, { q: [0, 0, 0], rot0: 0, rotX0: 0, rotY0: -Math.PI / 2 }, { sScale: 1 }, 0, 0, -Math.PI / 2) === false
    && cull.particleBackfaceCulled(wpSys, backDef, { q: [0, 0, 0], rot0: 0, rotX0: 0, rotY0: -Math.PI / 2 }, { sScale: 1 }, 0, 0, -Math.PI / 2) === true,
    'P11y rotation3D=false：維持現狀——上面的 −90° 旋轉不影響結果（正面節點 → 可見；背面節點 → 剔除）');

  // (4) 資料統計（lobby_particles + arona_workpage）
  const cullModeOf = (s) => {
    if (s.matFloats && typeof s.matFloats._Cull_Mode === 'number') return s.matFloats._Cull_Mode;
    const pf = s.matParams && s.matParams.floats;
    return pf && typeof pf._Cull_Mode === 'number' ? pf._Cull_Mode : null;
  };
  // 粒子出生 3D 旋轉（startRotation＝z／startRotationX／startRotationY；two-constants 取中點，
  // scalar/constant 取值）→ 逐粒子 p{rot0,rotX0,rotY0}（與 app.js spawnParticle 同名欄位）。
  const mmcMid = (c, dflt = 0) => {
    if (!c) return dflt;
    if (typeof c.v === 'number') return c.v;
    if (typeof c.min === 'number' && typeof c.max === 'number') return (c.min + c.max) / 2;
    return dflt;
  };
  const spawnRotOf = (s) => ({ rot0: mmcMid(s.startRotation),
    rotX0: s.rot3D ? mmcMid(s.startRotationX) : 0, rotY0: s.rot3D ? mmcMid(s.startRotationY) : 0 });
  const lobbyCull2 = [], lobbyCull2r0 = [];
  for (const [lb, h] of Object.entries(LP)) {
    if (lb === '_meta' || !h.systems) continue;
    for (const s of h.systems) {
      if (cullModeOf(s) === 2) { lobbyCull2.push([lb, s]); if (s.renderMode === 0) lobbyCull2r0.push([lb, s]); }
    }
  }
  const lobbiesHit = new Set(lobbyCull2r0.map(([lb]) => lb));
  const nAlign0 = lobbyCull2r0.filter(([, s]) => s.renderer && s.renderer.alignment === 0).length;
  const nAlign2 = lobbyCull2r0.filter(([, s]) => s.renderer && s.renderer.alignment === 2).length;
  ok(lobbyCull2.length === 215 && lobbyCull2r0.length === 79 && lobbiesHit.size === 22 && nAlign0 === 46 && nAlign2 === 33,
    `P11m 資料 lobby_particles（5849 系統）：_Cull_Mode=2 ${lobbyCull2.length} 顆；renderMode=0 ${lobbyCull2r0.length} 顆／${lobbiesHit.size} 廳（View ${nAlign0}、Local ${nAlign2}）`);
  let culledLobby = 0, visibleLobby = 0, noN = 0;
  const culledNames = [];
  for (const [lb, s] of lobbyCull2r0) {
    if (!s.renderer || s.renderer.alignment !== 2) continue;
    if (!cull.particleAxes3(s, lobbySys)) { noN++; continue; }
    const p = { q: [0, 0, 0], ...spawnRotOf(s) };
    if (cull.particleBackfaceCulled(lobbySys, s, p, { sScale: (s.fullNet ?? 1) * (s.pxu ?? 1) })) { culledLobby++; culledNames.push(`${lb} ${s.name}`); }
    else visibleLobby++;
  }
  ok(noN === 0 && visibleLobby === 33 && culledLobby === 0,
    `P11n 資料 277 廳 Local billboard（33；rot3D 粒子用 libunity 0xac1f3c R(−θ)：R_node·Ry(−ey)·Rx(−ex)·Rz(−ez)）：正面可見 ${visibleLobby}、背向剔除 ${culledLobby}（${culledNames.join('、')}）、法線解不出 ${noN}`);
  const wpAll = [...WP.fx.night.systems.map((s) => ['night', s]), ...WP.fx.day.systems.map((s) => ['day', s])];
  const wpCull2r0 = wpAll.filter(([, s]) => cullModeOf(s) === 2 && s.renderMode === 0);
  const nightActive11 = wpCull2r0.filter(([v, s]) => v === 'night' && s.group === 'BGFX' && bgfxAllowed(s, NIGHT_SCENE));
  ok(wpCull2r0.length === 7 && nightActive11.length === 3
    && wpCull2r0.every(([, s]) => Array.isArray(s.axes3d) && s.axes3d.length === 3),
    `P11o 資料 arona_workpage（150 系統）：_Cull_Mode=2 ∧ renderMode=0 ${wpCull2r0.length} 顆（夜 4／日 3；皆 axes3d）；夜 active BGFX ${nightActive11.length} 顆（${nightActive11.map(([, s]) => s.name).join('/')}）`);
  let wpCulled = 0;
  for (const [v, s] of wpCull2r0) {
    const sysW = { wpGroup: s.group, wpLocalScale: WP_LC_1040 };
    const p = { q: [0, 0, 0], ...spawnRotOf(s) };
    if (cull.particleBackfaceCulled(sysW, s, p, { sScale: (s.fullNet ?? 1) * (s.pxu ?? 1) })) wpCulled++;
  }
  ok(wpCulled === 0,
    `P11p 工作頁 7 顆 cull2 billboard（axes3d[2]=(0,0,+700) → normal=−z 朝相機 z=−wpZc；rot3D 完整旋轉下 7 顆全含 startRotationX/Y=0）全部正面可見（剔除 ${wpCulled}）`);

  // (5) Floor Shadow：matFloats 無 _Cull_Mode（缺鍵不剔除）＋幾何正面（notes_lane_order_final §5 dot=+1044.01）
  ok(cull.particleCullMode(floorShadow) === null && cull.particleCullBack(floorShadow) === false,
    `P11q 夜 Floor Shadow：資料無 _Cull_Mode 鍵 → 不剔除（matFloats=${JSON.stringify(floorShadow.matFloats)}）`);
  const fsSys = { wpGroup: 'BGFX', wpLocalScale: WP_LC_1040 };
  const fsA = cull.particleAxes3(floorShadow, fsSys);
  const fsLen = Math.hypot(fsA[2][0], fsA[2][1], fsA[2][2]);
  const fsN = [-fsA[2][0] / fsLen, -fsA[2][1] / fsLen, -fsA[2][2] / fsLen];
  const fsCam = cull.particleCamPos(fsSys);
  const fsC = cull.particleCenter3d(floorShadow, { q: [0, 0, 0] }, { sScale: floorShadow.fullNet * floorShadow.pxu }, fsA);
  const fsDot = fsN[0] * (fsCam[0] - fsC[0]) + fsN[1] * (fsCam[1] - fsC[1]) + fsN[2] * (fsCam[2] - fsC[2]);
  ok(Math.abs(fsN[0] + 0.03051) < 1e-4 && Math.abs(fsN[1] - 0.99220) < 1e-4 && Math.abs(fsN[2] + 0.12089) < 1e-4
    && fsDot > 1000 && Math.abs(fsDot - 1044.01) < 1.0,
    `P11r Floor Shadow 正面法線 n=(${fsN.map((v) => v.toFixed(5)).join(', ')})、cam−center=(${fsCam.map((v, i) => (v - fsC[i]).toFixed(1)).join(', ')}) → dot=${fsDot.toFixed(2)} > 0（正面朝相機）`);
  const fsForced = { ...floorShadow, matFloats: { ...floorShadow.matFloats, _Cull_Mode: 2 } };
  const fsP = { q: [0, 0, 0], ...spawnRotOf(floorShadow) };   // Floor Shadow rot3D=true、startRotation(z)=π/2、X/Y=0
  ok(cull.particleBackfaceCulled(fsSys, fsForced, fsP, { sScale: floorShadow.fullNet * floorShadow.pxu }) === false
    && Math.abs(fsP.rot0 - Math.PI / 2) < 1e-6 && fsP.rotX0 === 0 && fsP.rotY0 === 0,
    'P11s Floor Shadow 若視為 _Cull_Mode=2 仍正面 → 可見（rot3D 完整旋轉：startRotation z=π/2 只繞 local Z，法線不變；仍不剔除）');

  // (6) tick 繪製管線守衛
  ok(/const cullBack = particleCullBack\(d\);\n\s*const culledBack = cullBack \? particleBackfaceCulled\(sys, d, p, ax, rotOL, sepRotX, sepRotY\) : false;/.test(src)
    && /if \(cullBack\) sp\.visible = !culledBack;/.test(src)
    && /const rotOL = d\.rotationOL \? rotOLAt\(d\.rotationOL, t, p\.age, p\.gradU\) : 0;/.test(src)
    && /sepRotY = rotOLAt\(d\.rotationOLy, t, p\.age, p\.gradU\);/.test(src),
    'P11t tick 逐粒子繪製：命中系統以 sp.visible=!culledBack 控制繪製，法線收到當幀 rotationOverLifetime（rotOL／sepRotX／sepRotY）；非命中系統不寫 visible');
}

console.log('[P12] Linear 色彩空間：startColor sRGB→Linear，材質 _Color bit30=0 直通（libunity 0xf4458 / 0x30989c / 0x31d9b4 / 0x320fec；notes_fs_deep2_bit30_final.md）');
{
  const dsfxMod12 = await import('../renderer/dsfx-shader.js');
  const g2l = dsfxMod12.unityGammaToLinear;
  // (1) 公式三分支
  ok(Math.abs(g2l(0.02) - 0.02 / 12.92) < 1e-15 && Math.abs(g2l(0.04045) - 0.04045 / 12.92) < 1e-15,
    'P12a v ≤ 0.04045 → v/12.92');
  ok(Math.abs(g2l(0.5) - Math.pow((0.5 + 0.055) / 1.055, 2.4)) < 1e-15
    && Math.abs(g2l(0.999) - Math.pow((0.999 + 0.055) / 1.055, 2.4)) < 1e-15,
    'P12b 0.04045 < v < 1 → ((v+0.055)/1.055)^2.4');
  ok(Math.abs(g2l(5.992157) - Math.pow(5.992157, 2.2)) < 1e-9 && Math.abs(g2l(5.992157) - 51.3669) < 5e-3
    && Math.abs(g2l(5.992157) - 66.0567) > 10,
    `P12c v ≥ 1 → v^2.2（5.992157→${g2l(5.992157).toFixed(4)}，非 sRGB 曲線 66.0567）`);
  const appG2l = new Function(`${src.slice(src.indexOf('function unityGammaToLinear('), src.indexOf('function particleCullMode('))}; return unityGammaToLinear;`)();
  ok([-0.1, 0, 0.02, 0.04045, 0.2, 0.5, 0.999, 1, 2, 5.992157].every((v) => appG2l(v) === g2l(v)),
    'P12d app.js 與 dsfx-shader.js 的 unityGammaToLinear 逐位相同');

  // (2) Floor Shadow（夜 BGFX）真實數值：startColor 進 shader 前轉線性、alpha 不轉
  const scSample = src.slice(src.indexOf("if (d.startColor?.mode === 'two-constants')"), src.indexOf('\n  // randomizeRotationDirection'));
  const convLine = src.match(/  p\.rgb = \[unityGammaToLinear\(p\.rgb\[0\]\), unityGammaToLinear\(p\.rgb\[1\]\), unityGammaToLinear\(p\.rgb\[2\]\)\];/);
  assert.ok(convLine, '找不到 startColor 的 p.rgb = [unityGammaToLinear(...)] 轉換行');
  const scFn = new Function('gradRgbAt', 'gradAlphaAt', 'd', 'p', 'rng', 'unityGammaToLinear',
    scSample.replace(/sys\.rng\(\)/g, 'rng()') + '\n' + convLine[0] + '\nreturn p;');
  const p12 = { gradU: 0.5, rgb: [1, 1, 1], baseAlpha: 1 };
  const rr12 = scFn(() => [1, 1, 1], () => 1, floorShadow, p12, () => 0.5, g2l);
  const scLin = floorShadow.startColor.rgba.slice(0, 3).map(g2l);
  ok(rr12.rgb.every((v, j) => Math.abs(v - scLin[j]) < 1e-12)
    && Math.abs(rr12.baseAlpha - floorShadow.startColor.rgba[3]) < 1e-12,
    `P12e Floor Shadow startColor → 線性 [${rr12.rgb.map((v) => v.toFixed(6)).join(', ')}]；alpha=${rr12.baseAlpha} 不轉`);

  // (3) 材質 _Color：m_Flags=16（bit5=0）⇒ PropertySheet bit30=0 ⇒ 序列化值直通，不 g2l（H3）
  const fam12 = dsfxMod12.DSFX_FAMILIES[floorShadow.matShader];
  ok(!!fam12, `P12f Floor Shadow matShader=${floorShadow.matShader} 在 DSFX_FAMILIES`);
  const mat12 = dsfxMod12.materialFromSystem(floorShadow, fam12);
  ok(mat12._Color[0] === 5.992157 && mat12._Color[1] === 5.992157 && mat12._Color[2] === 5.992157
    && mat12._Color[3] === 1,
    `P12g 材質 _Color (${floorShadow.matColor.join(',')},1) 直通（m_Flags=16 bit5=0 ⇒ bit30=0；不是 pow2.2 的 51.3669）`);
  // 顏色屬性直通（_Color0、matParams.colors）；float 屬性不轉（_Multiply 等）
  ok(Array.isArray(mat12._Color0) && mat12._Color0[0] === mat12._Color[0] && mat12._Color0[3] === 1
    && mat12._Multiply === 1 && mat12._Custom_Data_Offset_Use === 1,
    'P12g2 _Color0 同為 m_Colors 直通；_Multiply/_Custom_Data_Offset_Use 等 float 屬性維持原值');
  const p12b = dsfxMod12.materialFromSystem(
    { matColor: [1, 0, 0.04265], matParams: { floats: { _Float0: 1.35 }, colors: { _Color0: [2.297, 2.297, 2.297, 1] } } },
    { paramSource: 'matParams', matFloats: ['_Float0'] },
  );
  ok(p12b._Color0[0] === 2.297 && p12b._Float0 === 1.35,
    'P12g3 matParams.colors 直通序列化值（bit30=0；float 不動）');

  // (4) 參考模型 tools/unityref/system.mjs 同步（實際 spawn 一顆 Floor Shadow）
  const refMod12 = await import('../tools/unityref/system.mjs');
  const refSys12 = refMod12.createSystem(floorShadow, { seed: 7 });
  const refP12 = refMod12.spawnParticle(refSys12);
  ok(refP12.rgb.every((v, j) => Math.abs(v - rr12.rgb[j]) < 1e-12) && refP12.baseAlpha === rr12.baseAlpha,
    `P12h tools/unityref/system.mjs spawnParticle rgb=[${refP12.rgb.map((v) => v.toFixed(6)).join(', ')}] 與引擎一致；alpha 不轉`);

  // (5) t=1 輸出：shader out.rgb = tex.rgb·vColor.rgb·(tex.r·_Color.rgb·_Multiply)，tex=白(t=1)、_Multiply=1
  //     = 1²·_Color(直通)·startColor_lin（H3；不會是 H1b 的 8.57× 淡藍紫亮帶）
  const out12 = [0, 1, 2].map((j) => 1 * rr12.rgb[j] * (1 * mat12._Color[j] * (mat12._Multiply ?? 1)));
  ok(Math.abs(out12[0] - 0.0284) < 2e-3 && Math.abs(out12[1] - 0.0443) < 2e-3 && Math.abs(out12[2] - 0.1467) < 2e-3,
    `P12i Floor Shadow t=1 輸出 out.rgb=(${out12.map((v) => v.toFixed(4)).join(', ')}) ≈ (0.0284, 0.0443, 0.1467)（H3）`);

  // (6) tick 的 DSFX/mesh uTint 直接送浮點線性 rgb（不經 rgbTint 8-bit 量化；0.0047→1/255 會讓 R 掉到 0.2015）
  ok(/const tr = Math\.max\(0, Math\.min\(1, rgb\[0\]\)\), tg = Math\.max\(0, Math\.min\(1, rgb\[1\]\)\), tb = Math\.max\(0, Math\.min\(1, rgb\[2\]\)\);/.test(src)
    && /u\.uTint = \[tr, tg, tb\];/.test(src),
    'P12j tick：DSFX/mesh 的 u.uTint 用浮點線性 rgb（Sprite packed tint 仍走 rgbTint）');
  const refSrc12 = fs.readFileSync(path.join(root, 'tools/unityref/system.mjs'), 'utf8');
  ok(/export function unityGammaToLinear\(v\)/.test(refSrc12) && /rgb: \[unityGammaToLinear\(sc\.rgb\[0\]\)/.test(refSrc12),
    'P12k 參考模型 system.mjs 同步：unityGammaToLinear + startColor rgb 轉換');
  const dsfxSrc12 = fs.readFileSync(path.join(root, 'renderer/dsfx-shader.js'), 'utf8');
  ok(/0x31d9b4/.test(dsfxSrc12) && /0x320fec/.test(dsfxSrc12) && /0x30989c/.test(dsfxSrc12)
    && !/linearColor4/.test(dsfxSrc12)
    && /_Color: \[c\[0\], c\[1\], c\[2\], ca\]/.test(dsfxSrc12)
    && /m\[k\] = \[v\[0\], v\[1\], v\[2\], v\[3\]\];/.test(dsfxSrc12),
    'P12l dsfx-shader.js：m_Colors（_Color/_Color0/matParams.colors）依 bit30=0 直通，不再重複 g2l；floats 不動');
}

console.log(`\nbgfx_parity_test: ${pass} assertions PASS`);
