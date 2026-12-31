// DSFX shader → Pixi v8 Mesh 的最小包裝。
// 只重用 fragment（真正的材質邏輯）；vertex 用 Pixi 的投影/世界矩陣，
// 依家族把 UV／custom data 接到它期待的 varying（每家族不同，見 DSFX_FAMILIES）。
import { GlProgram, Shader, Mesh, MeshGeometry, ImageSource, UniformGroup, Texture } from 'pixi.js';
import {
  ADDITIVE_FRAG,
  DSFX_ADDITIVE_MATERIAL,
  DSFX_FAMILIES,
  CH0172_OIL01,
  patchFragment,
  uvOffsetForFrame,
} from './dsfx-shader.js';

export { dsfxBindingFor, DSFX_FAMILIES } from './dsfx-shader.js';

// 每個家族的 fragment 對 TEXCOORD 的用法不同（夜班 7 A4 的坑）：
//   Additive_0 / AlphaBlend_0 : UV=T3, CD=T4.xy
//   AlphaBlend_Add            : UV=T3, CD=T3.zw
//   AlphaBlend_Add_Mask_0     : UV=T4, CD1=T3(xy 主圖、zw 遮罩)
//   AlphaBlend_Add_Distort_0  : UV=T5, CD1=T3, CD2=T4.xy
// uCD/uCD2 目前恆 0（CustomDataModule 為 true 的系統一律不綁 DSFX）。
const VERT_HEAD = `in vec2 aPosition;
in vec2 aUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform vec3 uTint;
uniform float uAlpha;
uniform vec2 uUVBase;
uniform vec2 uUVOffset;
uniform vec4 uCD;
uniform vec4 uCD2;
uniform vec4 uCD3;
uniform vec4 uCD4;
out vec4 vs_TEXCOORD3;
out vec4 vs_TEXCOORD4;
out vec4 vs_TEXCOORD5;
out vec4 vs_TEXCOORD6;
out vec4 vs_COLOR0;
void main(void) {
  mat3 m = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((m * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vec2 uv = aUV + uUVBase;
`;

function vertexFor(family) {
  // 家族可直接給 varyings 表達式（Step_0 這種「UV 在 T3、CD1 在 T4、CD2 在 T5」
  // 的配置用推導很容易寫錯）；否則用 uvSlot/cd1/cd2 推導。
  if (family.varyings) {
    const body = ['vs_TEXCOORD3', 'vs_TEXCOORD4', 'vs_TEXCOORD5', 'vs_TEXCOORD6']
      .map((n) => `  ${n} = ${family.varyings[n] || 'vec4(0.0)'};`)
      .join('\n');
    return `${VERT_HEAD}${body}\n  vs_COLOR0 = vec4(uTint, uAlpha);\n}`;
  }
  const uvSlot = family.uvSlot || 'T3';
  const cd1 = family.cd1 || 'T4';      // 舊三家族的 CD1 在 T4.xy
  const cd2 = family.cd2 || null;
  const lines = [];
  const t3 = [], t4 = [], t5 = [];
  // UV
  const uvVec = 'vec4(uv, 0.0, 0.0)';
  if (uvSlot === 'T3') t3.push('uv'); else if (uvSlot === 'T4') t4.push('uv'); else t5.push('uv');
  // CD1
  if (cd1 === 'T3') { if (uvSlot === 'T3') t3.push('uCD.xy'); t3.push('uCD.zw'); }
  else if (cd1 === 'T4') { if (uvSlot !== 'T4') t4.push('uCD.xy'); }
  // CD2
  if (cd2 === 'T4' && uvSlot !== 'T4') t4.push('uCD2.xy');

  const mk = (name, parts) => {
    if (name === 'vs_TEXCOORD3' && uvSlot === 'T3') {
      // UV 在 T3 時，CD1 進 T3.zw（AlphaBlend_Add 的用法）
      return `  vs_TEXCOORD3 = vec4(uv, ${cd1 === 'T3' ? 'uCD.xy' : '0.0, 0.0'});`;
    }
    if (name === 'vs_TEXCOORD3' && cd1 === 'T3') {
      return `  vs_TEXCOORD3 = vec4(uCD.xy, uCD.zw);`;
    }
    if (!parts.length) return `  ${name} = vec4(0.0);`;
    if (parts.length === 1) return `  ${name} = vec4(${parts[0]}, 0.0, 0.0);`;
    return `  ${name} = vec4(${parts[0]}, 0.0, 0.0);`;
  };
  lines.push(mk('vs_TEXCOORD3', t3));
  lines.push(mk('vs_TEXCOORD4', t4));
  lines.push(mk('vs_TEXCOORD5', t5));
  lines.push('  vs_TEXCOORD6 = vec4(0.0);');
  lines.push('  vs_COLOR0 = vec4(uTint, uAlpha);');
  lines.push('}');
  return VERT_HEAD + lines.join('\n');
}

// 診斷計數（探針用）：建立 vs 釋放是否平衡＝洩漏是否止住。
globalThis.__dsfxStats = globalThis.__dsfxStats || { created: 0, released: 0 };

// quad 幾何快取：所有 billboard DSFX 粒子共用「依 (tx,ty) 分」的 1×1 方形幾何。
// 每顆粒子原本各建一份（實測 489 次/幀的 VAO 切換全部 miss）；Mesh.destroy() 不會
// 銷毀 geometry（只把參考設 null），所以共用安全。
const _quadGeomCache = new Map();
function quadGeometry(tx, ty) {
  const k = `${tx}x${ty}`;
  let g = _quadGeomCache.get(k);
  if (!g) {
    g = new MeshGeometry({
      positions: new Float32Array([-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5]),
      uvs: new Float32Array([0, 0, 1 / tx, 0, 1 / tx, 1 / ty, 0, 1 / ty]),
      indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
    });
    _quadGeomCache.set(k, g);
    globalThis.__dsfxStats.geometries = _quadGeomCache.size;
  }
  return g;
}

// 2026-12-29：工作頁 tilted 3D 系統（機制 B：夜 Floor Shadow 等）的「逐頂點 3D 透視投影」細分網格。
// 有意**不進** `_quadGeomCache`（那是所有 billboard DSFX 共用的 4 頂點 1×1 方形，不能改）：
// 每顆粒子自建一份獨立 MeshGeometry（W_ui/H_ui/theta 逐幀可變 → 由 app.js 寫 positions 並
// 呼叫 geo.getBuffer('aPosition').update()），粒子銷毀時由 destroyParts 自行 geo.destroy()
// （Pixi 的 Mesh.destroy() 不會銷毀幾何，見 quadGeometry 註解）。
// 版面：side=(n+1) 頂點/邊 → side² 頂點、n²×2 三角形；索引繞序 (i00,i10,i11),(i00,i11,i01)
// 與 quadGeometry 的 [0,1,2,0,2,3]（(u,v)=(0,0),(1,0),(1,1),(0,1)）完全一致。
// UV：aUV = (u/tx, (1-v)/ty)（tx=ty=1 時＝(u,1-v)，與既有 quad 方向一致；P8 的 uCD[1] 補償無縫沿用）。
// extraVerts（2027-01-01，機制 B 近平面裁切）：預留的**額外頂點槽位**數（預設 0），給 app.js 的
// updateWpPersp3dLayer 存 Sutherland–Hodgman 交點頂點用（每輸入三角形最多 2 個交點 → 呼叫端傳
// N*N*4）。extraVerts>0 時 positions/uvs 長度 = (side²+extraVerts)×2、indices 容量 = N²×12（每輸入
// 三角形最多輸出 2 個三角形＝裁切後 3 或 4 頂點扇形），多出槽位與索引尾端由呼叫端填。
// extraVerts=0（含未傳）時三個陣列與舊版逐位相同 → 既有呼叫者零影響。
export function createSubdividedQuadGeometry(n = 8, tx = 1, ty = 1, extraVerts = 0) {
  const N = Math.max(1, n | 0);
  const side = N + 1;
  const ev = Math.max(0, extraVerts | 0);
  const positions = new Float32Array((side * side + ev) * 2);   // 先填 0；由 app.js persp 分支寫入
  const uvs = new Float32Array((side * side + ev) * 2);
  const indices = new Uint32Array(N * N * (ev > 0 ? 12 : 6));
  for (let iv = 0; iv < side; iv++) {
    for (let iu = 0; iu < side; iu++) {
      const i = iv * side + iu;
      uvs[i * 2] = (iu / N) / tx;
      uvs[i * 2 + 1] = (1 - iv / N) / ty;
    }
  }
  let k = 0;
  for (let iv = 0; iv < N; iv++) {
    for (let iu = 0; iu < N; iu++) {
      const i00 = iv * side + iu, i10 = i00 + 1, i11 = i00 + side + 1, i01 = i00 + side;
      indices[k++] = i00; indices[k++] = i10; indices[k++] = i11;
      indices[k++] = i00; indices[k++] = i11; indices[k++] = i01;
    }
  }
  return new MeshGeometry({ positions, uvs, indices });
}

const _vertCache = new Map();
function vertexShader(family) {
  const k = family.key;
  if (!_vertCache.has(k)) _vertCache.set(k, vertexFor(family));
  return _vertCache.get(k);
}

const _patchedCache = new Map();
function patchedFragment(src = ADDITIVE_FRAG) {
  if (!_patchedCache.has(src)) _patchedCache.set(src, patchFragment(src));
  return _patchedCache.get(src);
}

// Pixi 預設以「預乘 alpha」上傳貼圖，但 DSFX fragment 是 Unity 直通 alpha 語意
// （最後再乘一次 texture.a）。若共用原本 source，邊緣 α²。為 DSFX 建直通 alpha
// 的 ImageSource（同一 resource，WeakMap 快取）。
// 必須是 ImageSource 而非裸 TextureSource：Pixi v8 的上傳按 source 類別分派，
// 裸 TextureSource 沒有上傳器 → 永不上傳 → 採樣全透明（additive 下完全隱形）。
const _straightSources = new WeakMap();
function straightAlphaSource(source) {
  // 註解承諾「缺貼圖的 slot 綁 1×1 白圖」，但舊版第一行把 null 原樣放回，
  // 讓 buildResources 把 null 放進 shader.resources ⇒ new Shader 讀 .source 崩潰。
  // 這是 Yuuka_home 偶發 TypeError: Cannot read properties of null (reading 'source')
  // 的唯一入口（貼圖載入競態／HMR 後 Texture.source 尚未初始化時命中）。
  if (!source) return Texture.WHITE.source;
  if (source.alphaMode === 'no-premultiply-alpha') return source;
  if (!(source instanceof ImageSource)) return source;
  let s = _straightSources.get(source);
  if (!s) {
    s = new ImageSource({
      resource: source.resource,
      alphaMode: 'no-premultiply-alpha',
      resolution: source.resolution,
    });
    s.label = `${source.label || 'dsfx'}-straight`;
    _straightSources.set(source, s);
  }
  return s;
}

// _Time（Unity 慣例：(t/20, t, 2t, 3t)）——Mask／Distort 家族的捲動全靠它。
// 每個家族一個共享 UniformGroup，由 updateDsfxTime() 每幀寫一次（不逐粒子更新）。
const _timeGroups = new Map();
function timeGroup(family) {
  let ug = _timeGroups.get(family.key);
  if (!ug) {
    ug = new UniformGroup({ _Time: { value: new Float32Array([0, 0, 0, 0]), type: 'vec4<f32>' } });
    _timeGroups.set(family.key, ug);
  }
  return ug;
}
export function updateDsfxTime(t) {
  if (!_timeGroups.size) return;
  const a = [t / 20, t, 2 * t, 3 * t];
  for (const ug of _timeGroups.values()) {
    const v = ug.uniforms._Time;
    v[0] = a[0]; v[1] = a[1]; v[2] = a[2]; v[3] = a[3];
    ug.update();
  }
}

// 材質 → UniformGroup。數字 → f32、長度 3 → vec3、長度 4 → vec4。
function materialUniforms(material, uvOffset) {
  const defs = {
    uUVBase: { value: new Float32Array(uvOffset), type: 'vec2<f32>' },
    // vs_TEXCOORD4 是 Unity 的 custom data offset，不是 UV module frame。
    uUVOffset: { value: new Float32Array([0, 0]), type: 'vec2<f32>' },
    uCD: { value: new Float32Array([0, 0, 0, 0]), type: 'vec4<f32>' },
    uCD2: { value: new Float32Array([0, 0, 0, 0]), type: 'vec4<f32>' },
    uCD3: { value: new Float32Array([0, 0, 0, 0]), type: 'vec4<f32>' },
    uCD4: { value: new Float32Array([0, 0, 0, 0]), type: 'vec4<f32>' },
    // ★ 必須在「建構時」就宣告：Pixi 的 uniformStructures 在 UniformGroup 建構時
    // 固定，之後才掛上去的鍵永遠不會被 sync（= 不送 GPU）。逐粒子的 tint/alpha
    // 若缺席，vertex 的 vs_COLOR0 恆為 0 → 加法混合下整批粒子隱形。
    uTint: { value: new Float32Array([1, 1, 1]), type: 'vec3<f32>' },
    uAlpha: { value: 1, type: 'f32' },
  };
  for (const [k, v] of Object.entries(material)) {
    if (typeof v === 'number') defs[k] = { value: v, type: 'f32' };
    else if (Array.isArray(v) && v.length === 4) defs[k] = { value: new Float32Array(v), type: 'vec4<f32>' };
    else if (Array.isArray(v) && v.length === 3) defs[k] = { value: new Float32Array(v), type: 'vec3<f32>' };
  }
  return new UniformGroup(defs);
}

function buildResources(family, textures, ug) {
  const res = { uMat: ug };
  if (family.usesTime) res.uTime = timeGroup(family);
  const slots = family.textures || ['_Texture'];
  for (const slot of slots) {
    const tex = textures && textures[slot];
    // 缺貼圖的 slot 綁 1×1 白圖：Step_0 的 `_Tex_Main` 本來就是 null（Unity 端
    // def_texture="white"，夜班 A5），不綁 sampler 會讓 shader 編譯/取樣失敗。
    // 雙保險：tex 可能是「已存在但 .source 尚未初始化」的 Texture（非同步載入／HMR
    // 競態），此時不能把 null 傳進 straightAlphaSource，也不能讓 null 進 resources。
    const src = (tex && tex.source) || Texture.WHITE.source;
    res[slot] = straightAlphaSource(src);
  }
  return res;
}

function makeMesh({ family, textures, material, geometry, uvTiles, frame, tint, alpha, extra }) {
  const tx = Math.max(1, (uvTiles && uvTiles[0]) | 0);
  const ty = Math.max(1, (uvTiles && uvTiles[1]) | 0);
  const offset = uvOffsetForFrame(frame || 0, [tx, ty]);
  const ug = materialUniforms(material, offset);
  const shader = new Shader({
    glProgram: GlProgram.from({ vertex: vertexShader(family), fragment: patchedFragment(family.frag) }),
    resources: buildResources(family, textures, ug),
  });
  const mesh = new Mesh({ geometry, shader });
  mesh.blendMode = family.blendMode;
  // 每顆粒子的 tint／alpha 走 uTint/uAlpha（vertex 端乘進 vs_COLOR0）。
  ug.uniforms.uTint = new Float32Array((tint || [1, 1, 1]).slice(0, 3));
  ug.uniforms.uAlpha = alpha ?? 1;
  ug.update?.();
  mesh.__dsfx = { ug, frame: frame || 0, family, material, textures, ...(extra || {}) };
  globalThis.__dsfxStats.created++;
  mesh.setFrame = (f) => {
    const o = uvOffsetForFrame(f, [tx, ty]);
    const v = ug.uniforms.uUVBase;
    v[0] = o[0]; v[1] = o[1];
    ug.update?.();
    mesh.__dsfx.frame = f;
  };
  return mesh;
}

// 建一顆 DSFX quad（billboard 粒子）。單貼圖家族傳 `texture`；多貼圖傳 `textures`。
export function createDsfxQuad({
  texture,
  textures,
  family = DSFX_FAMILIES['DSFX/FX_SHADER_Additive_0'],
  material = DSFX_ADDITIVE_MATERIAL,
  system = CH0172_OIL01,
  uvTiles = system.uvTiles,
  startColor = system.startColor,
  frame = system.frame ?? 0,
} = {}) {
  const tx = Math.max(1, (uvTiles && uvTiles[0]) | 0);
  const ty = Math.max(1, (uvTiles && uvTiles[1]) | 0);
  const texMap = { ...(textures || {}) };
  if (texture) texMap._Texture = texMap._Texture || texture;
  if (texture) texMap._Tex_Main = texMap._Tex_Main || texture;
  // 多貼圖家族（family.textures）只採樣自己列出的 slot，主貼圖可以不存在
  // （WAKAMOFire 的系統 tex 是材質名、_TextureSample0 預設白圖）。
  // 單貼圖家族仍要求一張主貼圖，否則一定是資料沒接好。
  const slots = (family && family.textures) || [];
  if (!slots.length && !texMap._Texture && !texMap._Tex_Main) {
    throw new Error('createDsfxQuad: texture required');
  }
  const geometry = quadGeometry(tx, ty);
  return makeMesh({
    family, textures: texMap, material, geometry, uvTiles, frame,
    tint: startColor, alpha: startColor?.[3] ?? 1, extra: { system },
  });
}

// 建一顆 DSFX mesh 粒子（renderMode=4）：幾何由 MESH_GEOM 提供。
export function createDsfxMesh({
  geometry,
  textures,
  family,
  material,
  uvTiles = [1, 1],
  frame = 0,
  tint = [1, 1, 1],
  alpha = 1,
  extra,
} = {}) {
  if (!geometry) throw new Error('createDsfxMesh: geometry required');
  return makeMesh({ family, textures, material, geometry, uvTiles, frame, tint, alpha, extra });
}

// 釋放一顆 DSFX mesh。
//
// 為什麼不能只 `mesh.destroy()`：Pixi 的 `GlUniformGroupSystem.updateUniformGroup()`
// 會把 `programData.uniformDirtyGroups[group.uid] = dirtyId` 寫進一個**只增不刪**的
// 物件（GlProgramData 建、永不清理）。每顆粒子都有自己的 UniformGroup，所以高生成率
// 的廳會以 ~95 B/spawn 的速度長記憶體（實測 4,040 spawn/s ≈ 1.3 GB/小時）。
// 這裡在銷毀前把該 key 刪掉，把洩漏歸零。
export function releaseDsfxMesh(mesh, renderer) {
  try {
    const ug = mesh.__dsfx && mesh.__dsfx.ug;
    const prog = mesh.shader && mesh.shader.glProgram;
    if (ug && prog && renderer && renderer.shader && renderer.shader._getProgramData) {
      const pd = renderer.shader._getProgramData(prog);
      if (pd && pd.uniformDirtyGroups) { delete pd.uniformDirtyGroups[ug.uid]; globalThis.__dsfxStats.released++; }
    }
  } catch { /* 渲染器已毀或 API 變動 → 退回單純 destroy */ }
  mesh.destroy();
}
