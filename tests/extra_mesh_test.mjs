// 工單14 F5（C5）迴歸測試：extra mesh 層的資料檔與渲染層接線。
// 規格：BA-Agent-Output13/spec/mesh_layers.md（31 GO 三類；§3 Lobby_Order frag：
// rgb = tex×_Color0×vColor、a=1.0、One/One、Cull Back）；audit/conformance_table.md C5。
// 範圍限制（工單）：本班只渲染 A（全屏 quad）＋B（LensDirt）中 formula=lobby_order 者；
// C 類／additive_0／distort 標 UNRESOLVED（資料已備、不硬做）。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const assetsRoot = path.join(root, '..', 'BA-MemorialLobby-Assets');
const app = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); pass++; };

// ---- 1. 資料檔：19 廳 31 GO、三類、來源對帳 ----
const data = JSON.parse(fs.readFileSync(path.join(assetsRoot, 'data', 'lobby_extra_mesh.json'), 'utf8'));
{
  const c = data._meta.counts;
  ok(c.lobbies === 19 && c.gos === 31, `應為 19 廳 31 GO，實得 ${c.lobbies}/${c.gos}`);
  ok(c.A === 13 && c.B === 7 && c.C_unresolved === 11,
    `分類應 A=13/B=7/C=11（13 班 §1 三類；A 含 akane Quad_2 雙材質條目），實得 ${c.A}/${c.B}/${c.C_unresolved}`);
  let gos = 0, dirt = 0, quad = 0;
  for (const v of Object.values(data.lobbies)) for (const r of v.meshes) {
    gos++;
    if (r.category === 'B') { dirt++; ok(r.quad, `LensDirt GO ${r.go} 應為 Unity Quad`); }
    if (r.quad) quad++;
    if (r.category === 'C') ok(r.renderable === false, `C 類 ${r.go} 應標記不渲染（UNRESOLVED）`);
  }
  ok(gos === 31 && dirt === 7, `GO 計數 31、LensDirt 7（13 班 §1 B 類），實得 ${gos}/${dirt}`);
  ok(quad === 20, `Unity Quad 應 20 GO（13 班 mesh=10210），實得 ${quad}`);
}
// ---- 2. renderable GO 的語義：lobby_order、blend One/One、貼圖檔存在 ----
{
  let rendered = 0;
  for (const [lobby, v] of Object.entries(data.lobbies)) {
    for (const r of v.meshes) {
      if (!r.renderable) continue;
      rendered++;
      const m = (r.materials || []).find((x) => x.formula === 'lobby_order');
      ok(m, `renderable GO ${lobby}/${r.go} 應有 lobby_order 材質`);
      assert(m);
      ok(JSON.stringify(m.blend) === '["One","One"]', `blend 應為 One/One（mesh_layers §3），實得 ${JSON.stringify(m.blend)}`);
      ok(m.texture_file && m.texture_file.startsWith('assets/particles/common/'),
        `texture_file 應沿用粒子貼圖慣例：${m.texture_file}`);
      ok(fs.existsSync(path.join(root, m.texture_file)), `貼圖應已抽取：${m.texture_file}`);
      ok(typeof m.color0?.[0] === 'number', `_Color0 應為數值陣列（材質 dump 真值）`);
      // 對位欄位：pos/size 已鏈疊乘（prefab 根空間 1 單位=1px）
      ok(r.pos?.length === 2 && r.size?.length === 2 && r.size[0] > 0 && r.size[1] > 0,
        `pos/size 應為鏈疊乘後的 2D 值：${JSON.stringify(r.size)}`);
      ok(Array.isArray(r.chain) && r.chain.length >= 1, 'chain 應保留（審計用）');
    }
  }
  ok(rendered >= 12, `renderable GO 應 ≥12（lobby_order 系；全 17 中 additive/distort 另計），實得 ${rendered}`);
}
// ---- 3. app.js 渲染層接線 ----
{
  ok(app.includes('function initLobbyExtraMesh('), 'initLobbyExtraMesh 應存在');
  ok(app.includes('initLobbyExtraMesh(name, spine, alive)'), 'loadLobby 應呼叫 mesh 層（alive 守衛）');
  ok(app.includes('teardownLobbyExtraMesh();   // 工單14 F5'), 'loadLobby teardown 應拆 mesh 層');
  // 2026-11-17 更新：WO32-§A 起主 frag 保留貼圖 alpha（t.a×uAlphaMul），
  // ADD 變體維持 C5 的 a=1.0。舊斷言（a 恆 1.0）與現行 shader 不符＝stale。
  ok(/oColor = vec4\(t\.rgb \* uColor0, t\.a \* uAlphaMul\)/.test(app),
    'EXTRA_MESH_FRAG 應為 rgb×uColor0、a=t.a×uAlphaMul（WO32-§A）');
  ok(/oColor = vec4\(t\.rgb \* uColor0 \* t\.a, 1\.0\)/.test(app),
    'EXTRA_MESH_FRAG_ADD 應維持 rgb×uColor0×t.a、a=1.0（C5）');
  // 2026-11-17 更新（WO32-§A/§A2）：blend 依 formula 分流；掛點改 spine child（§A2 尺度/錨點修正）。
  ok(/mesh\.blendMode = \(m\.formula === 'alpha_blend_distort' \|\| pma\) \? 'normal' : 'add'/.test(app),
    'blend 應依 formula 分流（alpha_blend_distort/pma＝normal，其餘＝add One/One；WO32-§A）');
  // 2026-12-17 R5：骨骼名改由 layerBoneName() 解析（精確 All_Layer → 唯一 /all_layer/i 變體）
  ok(app.includes('layerBoneName(spineObj.skeleton)'), '對位應用 All_Layer 骨骼跟隨（粒子同款；layerBoneName 解析）');
  ok(/spineObj\.addChild\(layer\);/.test(app),
    '層級應掛 spine child（§A2：繼承 charScale/相機變換，渲染序在 skeleton 之後）');
  ok(app.includes('GAMMA_TO_LINEAR(p.u8[i] / 255)'), '貼圖 bake 應 G2L 不預乘（frag 不用 tex.a 混色）');
  ok(!/EXTRA_MESH[\s\S]{0,400}['"]multiply['"]/.test(app.slice(app.indexOf('EXTRA_MESH_VERT'))),
    'mesh 層不應引入 multiply blend（工單範圍）');
}
console.log(`extra_mesh_test: ${pass} 斷言通過`);
