// layer_bone_name_test.mjs — layerBoneName() 回歸探針（2026-12-17 R5）
//
// 背景：粒子/水/extraMesh 的 boneFollow 以 All_Layer 為層根。290 廳骨架中 61 廳沒有
// 精確 All_Layer（prefab GO 樹顯示 27 廳全部 PS 掛在唯一 *All_Layer* 骨骼 GO 下）。
// layerBoneName 規則：精確 All_Layer 優先 → 唯一 /all_layer/i 骨骼 → 否則 null。
//
// 驗證：
//  1) 精確 All_Layer（即使另有變體）→ 'All_Layer'
//  2) 唯一變體（01_All_Layer / 1_All_Layer / All_Layer1 / All_layer / All_Layer_Camera）→ 該名
//  3) 多個候選（All_Layer_Idle＋All_Layer_Intro）→ null（不猜）
//  4) 無候選 → null；skeleton=null → null
//  5) 真實骨架（Player/assets/spine 43 廳）：CH0172_home → 01_All_Layer、Hanako_home → All_Layer、
//     CH0355_home → null（2 候選）、CH0092_home → null（無）
//  6) app.js 所有 boneFollow 呼叫點不再寫死 findBone('All_Layer')（只剩相機線 fallback 與 helper 內部）
//
// 執行：cd ~/BA-MemorialLobby-Player && node tests/layer_bone_name_test.mjs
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

// 抽 layerBoneName
const m = src.match(/function layerBoneName\(skeleton\) \{[\s\S]*?\n\}/);
assert.ok(m, '找不到 layerBoneName 函式');
const layerBoneName = new Function(`${m[0]}; return layerBoneName;`)();

const skel = (names, exact = true) => ({
  findBone: (n) => (exact && n === 'All_Layer' && names.includes('All_Layer') ? { name: n } : null),
  data: { bones: names.map((n) => ({ name: n })) },
});

// 1) 精確 All_Layer 優先
check(layerBoneName(skel(['root', 'All_Layer', 'All_Layer_01'])) === 'All_Layer',
  '精確 All_Layer 優先（即使另有變體）', layerBoneName(skel(['root', 'All_Layer', 'All_Layer_01'])));

// 2) 唯一變體
for (const nm of ['01_All_Layer', '1_All_Layer', 'All_Layer1', 'All_layer', 'All_Layer_Camera']) {
  const got = layerBoneName(skel(['root', nm, 'Chest'], false));
  check(got === nm, `唯一變體 ${nm} → 回傳它`, String(got));
}

// 3) 多候選 → null
check(layerBoneName(skel(['root', 'All_Layer_Idle', 'All_Layer_Intro'], false)) === null,
  '多候選（Idle＋Intro）→ null（不猜）', String(layerBoneName(skel(['root', 'All_Layer_Idle', 'All_Layer_Intro'], false))));

// 4) 無候選 / null
check(layerBoneName(skel(['root', 'Chest'], false)) === null, '無候選 → null', 'ok');
check(layerBoneName(null) === null && layerBoneName(undefined) === null, 'skeleton null/undefined → null', 'ok');

// 5) 真實骨架（Player/assets/spine 有檔的廳）
{
  const { SkeletonBinary } = await import('../node_modules/@esotericsoftware/spine-core/dist/SkeletonBinary.js');
  const { AtlasAttachmentLoader } = await import('../node_modules/@esotericsoftware/spine-core/dist/AtlasAttachmentLoader.js');
  const { TextureAtlas } = await import('../node_modules/@esotericsoftware/spine-core/dist/TextureAtlas.js');
  const spDir = path.join(root, 'assets/spine');
  const expect = { CH0172_home: '01_All_Layer', Hanako_home: 'All_Layer', CH0355_home: null, CH0092_home: null };
  const dirs = fs.existsSync(spDir) ? fs.readdirSync(spDir).filter((d) => fs.statSync(path.join(spDir, d)).isDirectory()) : [];
  let checked = 0, skipped = 0;
  for (const d of dirs) {
    const dir = path.join(spDir, d);
    const files = fs.readdirSync(dir);
    const skelF = files.find((f) => f.endsWith('.skel'));
    const atlasF = files.find((f) => f.endsWith('.atlas'));
    if (!skelF || !atlasF) continue;
    let data;
    try {
      const atlas = new TextureAtlas(fs.readFileSync(path.join(dir, atlasF), 'utf8'));
      data = new SkeletonBinary(new AtlasAttachmentLoader(atlas)).readSkeletonData(new Uint8Array(fs.readFileSync(path.join(dir, skelF))));
    } catch { skipped++; continue; }   // 2026-12-17：assets/spine 擴充後有 atlas/skel 不相容的廳（如 01/2nd_fountain...）→ 略過
    const s = { findBone: (n) => data.bones.find((b) => b.name === n) || null, data };
    const got = layerBoneName(s);
    if (d in expect) {
      check(got === expect[d], `真實骨架 ${d} → ${expect[d]}`, String(got));
    }
    checked++;
  }
  check(checked >= 40, `真實骨架掃描 ≥40 廳`, `checked=${checked} skipped=${skipped}`);
}

// 6) 呼叫點：boneFollow 相關不再寫死 findBone('All_Layer')
{
  const hard = (src.match(/findBone\('All_Layer'\)/g) || []).length;
  // 允許：相機線 fallback（1333-1335）1 處 + helper 內部 1 處 = 2
  check(hard === 2, 'findBone(\'All_Layer\') 只剩 相機線 fallback + helper 內部', `count=${hard}`);
  const uses = (src.match(/layerBoneName\(/g) || []).length;
  check(uses >= 8, 'layerBoneName 呼叫點 ≥8（宣告1 + 粒子/水/extraMesh/2 debug/2 waterRef）', `count=${uses}`);
}

console.log(`\nlayer_bone_name: PASS ${pass} checks`);
