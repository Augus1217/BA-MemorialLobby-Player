#!/usr/bin/env node
/*
 * 工單 15 · T4（第一層）— 用「我們的 runtime」(spine-core 4.2.119，與 renderer 同一套件)
 * 在 Node 裡載入 .skel＋.atlas，凍結在指定 t，匯出中間值：
 *   骨骼世界變換 / slot 狀態（color, attachment, blendMode）/ attachment 世界頂點＋UV。
 *
 * 這是「runtime 實際算出多少」的那一側；獨立期望值由 skel_parser.py + anim_eval.py + vertex_eval.py
 * 產生（Python，不 import 本檔）。兩側 JSON 結構一致，可直接 diff。
 *
 * 用法：
 *   node runtime_dump_core.js <skel> <atlas> <animation> <t> <out.json> [--skin <name>]
 */
'use strict';
const fs = require('fs');
const path = require('path');

// 定位 spine-core：優先本 repo 的 node_modules（＝renderer 用的同一份）
const CANDIDATES = [
  path.join(__dirname, '..', '..', 'node_modules/@esotericsoftware/spine-core/dist'),
  path.join(process.cwd(), 'node_modules/@esotericsoftware/spine-core/dist'),
];
let spine = null;
for (const c of CANDIDATES) {
  try {
    spine = require(c);
    break;
  } catch (e) { /* next */ }
}
if (!spine) {
  console.error('找不到 spine-core；請在 BA-MemorialLobby-Player 下執行');
  process.exit(2);
}

const [skelPath, atlasPath, animName, tStr, outPath] = process.argv.slice(2);
const skinArg = (() => {
  const i = process.argv.indexOf('--skin');
  return i > 0 ? process.argv[i + 1] : null;
})();
if (!skelPath || !atlasPath || !animName || tStr === undefined || !outPath) {
  console.error('usage: runtime_dump_core.js <skel> <atlas> <animation> <t> <out.json> [--skin <name>]');
  process.exit(2);
}
const t = Number(tStr);

const { TextureAtlas, AtlasAttachmentLoader, SkeletonBinary, Skeleton, Physics, MixBlend, MixDirection } = spine;

const atlasText = fs.readFileSync(atlasPath, 'utf8');
const atlas = new TextureAtlas(atlasText);   // 純文字解析，不載貼圖
const loader = new AtlasAttachmentLoader(atlas);
const bin = new SkeletonBinary(loader);
bin.scale = 1;                                // Spine.from 不設 scale → 遊戲 0.01 是 SkeletonDataAsset 層
const skeletonData = bin.readSkeletonData(fs.readFileSync(skelPath));

// Skin：與 app.js 一致——Spine.from 不設 skeleton.skin（預設 null）；
// attachment 解析走 Skeleton.getAttachment 的 defaultSkin fallback（TS Skeleton.js）。
// --skin 僅供除錯覆寫。
const skeleton = new Skeleton(skeletonData);
const skinName = skinArg;
if (skinName) {
  const skin = skeletonData.findSkin(skinName);
  if (!skin) { console.error('skin 不存在: ' + skinName); process.exit(3); }
  skeleton.skin = skin;
} else {
  skeleton.skin = null;
}
skeleton.setToSetupPose();

const anim = skeletonData.findAnimation(animName);
if (!anim) {
  console.error(`animation ${animName} 不存在；可用：${skeletonData.animations.map(a => a.name).join(', ')}`);
  process.exit(3);
}

// 凍結：單一動畫、alpha=1、blend=setup、loop（t % duration）——與 Python 期望值同語意
anim.apply(skeleton, t, t, true, [], 1, MixBlend.setup, MixDirection.mixIn);
skeleton.updateWorldTransform(Physics.none);

const RPREC = Number(process.env.BA15_PRECISION || 10);
const r6 = (x) => Number(x.toPrecision(RPREC));
const dumpBone = (b) => ({
  name: b.data.name,
  parent: b.parent ? b.parent.data.name : null,
  local: { x: b.x, y: b.y, rotation: b.rotation, scaleX: b.scaleX, scaleY: b.scaleY, shearX: b.shearX, shearY: b.shearY },
  world: { x: r6(b.worldX), y: r6(b.worldY), a: r6(b.a), b: r6(b.b), c: r6(b.c), d: r6(b.d) },
});

const tmp = new Float32Array(4096);
const dumpAttachment = (slot) => {
  const att = slot.getAttachment();
  if (!att) return null;
  const o = { name: att.name, type: undefined };
  if (att.offset && att.uvs && att.worldVerticesLength === undefined && typeof att.computeWorldVertices === 'function') {
    // RegionAttachment：offset 8 頂點
  }
  if (typeof att.computeWorldVertices === 'function' && (att.offset || att.vertices)) {
    if (att.offset && !att.vertices) {
      const world = new Float32Array(8);
      att.computeWorldVertices(slot, world, 0, 2);
      o.type = 'region';
      o.worldVerticesLength = 8;
      o.vertices = Array.from(world).map(r6);
    } else if (att.vertices && att.worldVerticesLength) {
      const n = att.worldVerticesLength;
      const out = n > tmp.length ? new Float32Array(n) : tmp;
      att.computeWorldVertices(slot, 0, n, out, 0, 2);
      o.type = att.bones ? 'mesh-weighted' : 'mesh';
      o.worldVerticesLength = n;
      o.vertices = Array.from(out.slice(0, n)).map(r6);
    }
  }
  if (att.uvs) o.uvs = Array.from(att.uvs).map(r6);
  if (att.triangles) o.triangles = Array.from(att.triangles);
  if (att.color) o.color = { r: att.color.r, g: att.color.g, b: att.color.b, a: att.color.a };
  if (att.region && att.region.name) o.region = att.region.name;
  if (att.region && att.region.page) o.page = att.region.page.name;
  if (att.sequence !== null && att.sequence !== undefined) o.sequenceIndex = att.sequence.setupIndex;
  return o;
};

const slots = skeleton.slots.map((s) => {
  const att = s.getAttachment();
  const ac = att && att.color ? att.color : null;
  const sk = skeleton.color;
  // spine-pixi cacheData.color（Spine.js:462-466）＝sk×slot×att straight 積
  const straight = ac ? [sk.r * s.color.r * ac.r, sk.g * s.color.g * ac.g, sk.b * s.color.b * ac.b,
                         sk.a * s.color.a * ac.a] : null;
  return ({
  name: s.data.name,
  bone: s.bone.data.name,
  blendMode: ['normal', 'additive', 'multiply', 'screen'][s.data.blendMode],
  color: { r: s.color.r, g: s.color.g, b: s.color.b, a: s.color.a },
  skeletonColor: { r: sk.r, g: sk.g, b: sk.b, a: sk.a },
  attachmentColor: ac ? { r: ac.r, g: ac.g, b: ac.b, a: ac.a } : null,
  straightVertexColor: straight ? straight.map((v) => Number(v.toPrecision(9))) : null,
  darkColor: s.darkColor ? { r: s.darkColor.r, g: s.darkColor.g, b: s.darkColor.b } : null,
  attachmentName: s.data.attachmentName,
  currentAttachment: s.getAttachment() ? s.getAttachment().name : null,
  attachment: dumpAttachment(s),
  });
});

const out = {
  meta: {
    skel: skelPath, atlas: atlasPath, animation: animName, t, skin: skinName,
    spineCore: require(require.resolve('@esotericsoftware/spine-core/package.json', { paths: CANDIDATES })).version,
    duration: anim.duration,
  },
  skeleton: {
    x: skeletonData.x, y: skeletonData.y, width: skeletonData.width, height: skeletonData.height,
    referenceScale: skeletonData.referenceScale,
    bones: skeletonData.bones.length, slots: skeletonData.slots.length,
    ik: skeletonData.ikConstraints.length, transform: skeletonData.transformConstraints.length,
    path: skeletonData.pathConstraints.length, physics: skeletonData.physicsConstraints.length,
    animations: skeletonData.animations.length, events: skeletonData.events.length,
  },
  constraints: {
    transform: skeleton.transformConstraints.map(c => ({ name: c.data.name, mixRotate: c.mixRotate, mixX: c.mixX, mixY: c.mixY, mixScaleX: c.mixScaleX, mixScaleY: c.mixScaleY, mixShearY: c.mixShearY, active: c.active })),
    ik: skeleton.ikConstraints.map(c => ({ name: c.data.name, mix: c.mix, softness: c.softness, bendDirection: c.bendDirection, compress: c.compress, stretch: c.stretch, active: c.active })),
    path: skeleton.pathConstraints.map(c => ({ name: c.data.name, position: c.position, spacing: c.spacing, mixRotate: c.mixRotate, mixX: c.mixX, mixY: c.mixY, active: c.active })),
  },
  bones: skeleton.bones.map(dumpBone),
  slots,
  drawOrder: skeleton.drawOrder.map((s) => s.data.name),
};

fs.writeFileSync(outPath, JSON.stringify(out, null, 1));
console.log(`written ${outPath} (bones=${out.bones.length} slots=${out.slots.length})`);
