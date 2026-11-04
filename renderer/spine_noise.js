// spine_noise.js — 工單 18 T9：spine 材質時間動畫（MX Standard - NoiseFlowAnimation /
// MX Portrait Noise）的引擎實作。
//
// 方法＝自訂 pixi v8 Batcher（帶自己的 Shader），在既有 BatchableSpineSlot.setData
// patch（app.js）按「頁」分流 batcherName——batcher 邊界自動斷批、draw order 不變。
// 可行性證據與落點：SPINE_NOISE_HOOK.md（BatcherPipe.js L10/L36-45、Batcher.js L97、
// BatchableSpineSlot.js setData 尾行）。
//
// 公式＝SPINE_NOISE_SPEC.md（編譯 ESSL 逐行轉寫）。座標/翻轉裁定：
//   - mask 域（vLocalPos）＝骨架空間（spine y-up），與 Unity object space 同向；
//     頂點段的線性變換（center/scale/rotate/skew）挪到 FS 對插值位置做＝線性等價。
//   - 主頁 UV 位移：Unity finalUV = uv + (off, off)；pixi 頁 UV y 翻轉 ⇒ 套 (off, −off)。
//   - noise/scanline 貼圖取樣：Unity v=0 是圖底、pixi v=0 是圖頂 ⇒ GLSL 用 1−v；
//     參考實作（Python）直接在 PNG 空間取 row=(1−v)·h——三方（ref/JS probe/GLSL）
//     在 PNG 空間對齊。
//   - Portrait 的 glitch 橫移：雜湊是幀常數 → CPU 算好傳 uniform（uGlitchShift）；
//     GPU sin 大參數精度與 JS 不同＝時間抖動層級差異（事件機率/幅度同），已知偏差。
//
// 逃生閘：URL `spineNoise=0` → 全部分流不生效（回現狀靜態外觀）；非 WebGL renderer
// 同樣不生效。預設 on（工單 §3 T9），只影響 spine_noise.json 列出的 4 廳 5 頁。
import {
  Assets,
  Buffer,
  BufferUsage,
  Geometry,
  GlProgram,
  RendererType,
  Shader,
  Texture,
  UniformGroup,
  UPDATE_PRIORITY,
} from 'pixi.js';

const NOISE_UNIT_HINT = 15;   // noise 貼圖固定佔用的 GL texture unit（batch 只用 0..n-1）

let _state = null;   // { enabled, table, batchPipe, adaptor, liveBatchers:Set, textureByKey }

// ── 資料載入 ─────────────────────────────────────────────────────────────────

async function loadTable(baseUrl) {
  const res = await fetch(`${baseUrl}data/spine_noise.json`);
  if (!res.ok) throw new Error(`spine_noise.json ${res.status}`);
  return res.json();
}

// ── GLSL ─────────────────────────────────────────────────────────────────────
// 頂點段（兩種 fragment 共用）：模板數學（MVP/roundPixels）＋直通頂點色（未 fold，
// 遊戲 MX 語意）＋骨架空間位置（mask 域）＋NDC Y（Portrait 螢幕域）。
function vertSrc(maxTextures) {
  return `#version 300 es
precision highp float;
in vec2 aPosition;
in vec2 aUV;
in vec4 aColor;
in vec2 aTextureIdAndRound;
in vec2 aLocalPos;
out vec2 vUV;
out vec4 vColor;
out float vTextureId;
out vec2 vLocalPos;
out float vNdcY;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform vec2 uResolution;
uniform float uGlitchShift;   // Portrait 幀常數橫移（CPU 算雜湊；noflow 恆 0）
vec2 baRoundPixels(vec2 p, vec2 s){
  return (floor(((p * 0.5 + 0.5) * s) + 0.5) / s) * 2.0 - 1.0;
}
void main(void){
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix;
  vec2 clip = (mvp * vec3(aPosition, 1.0)).xy;
  gl_Position = vec4(clip, 0.0, 1.0);
  if (aTextureIdAndRound.x == 1.0) {
    gl_Position.xy = baRoundPixels(clip, uResolution);
  }
  gl_Position.x += uGlitchShift;   // spec §2.1：h≥_GlitchFreq 時整頁橫移（L104-105）
  vUV = aUV;
  vColor = aColor;
  vTextureId = aTextureIdAndRound.y;
  vLocalPos = aLocalPos;
  vNdcY = clip.y;   // gl_Position.w 恆為 1（2D 管線）⇒ NDC y = clip.y（shift 前的 Y 同值）
}`;
}

// NoiseFlow 片段段：SPINE_NOISE_SPEC.md §1.2 逐行（L59-110）。
function sampleBatchFn(maxTextures) {
  const branches = [];
  for (let i = 0; i < maxTextures - 1; i++) {
    branches.push(`  else if (vTextureId < ${i + 0.5}) return texture(uTextures[${i}], uv);`);
  }
  branches.push(`  return texture(uTextures[${maxTextures - 1}], uv);`);
  return `vec4 sampleBatch(vec2 uv){
  if (vTextureId < 0.5) return texture(uTextures[0], uv);
${branches.join('\n')}
}`;
}

function noFragSrc(maxTextures) {
  return `#version 300 es
precision highp float;
in vec2 vUV;
in vec4 vColor;
in float vTextureId;
in vec2 vLocalPos;
in float vNdcY;
uniform sampler2D uTextures[${maxTextures}];
uniform sampler2D uNoiseTex;
uniform vec4 uTilingSpeed;    // (_NoiseTexTillingX, _NoiseTexTillingY, _PixelNoiseSpeedX, _PixelNoiseSpeedY)
uniform vec4 uPowerCenter;    // (_PixelNoisePower, _CenterX, _CenterY, -)
uniform vec4 uRotateSkew;     // (_Rotate(deg), _SkewedX, _SkewedY, -)
uniform vec4 uSlope;          // (_SlopeForward, _SlopeSide, -, -)
uniform float uTime;
out vec4 finalColor;
${sampleBatchFn(maxTextures)}
void main(void){
  // —— 頂點段線性變換（center/×0.01/rotate/skew）在 FS 對插值位置做＝線性等價 ——
  vec2 d = (vLocalPos - vec2(uPowerCenter.y, uPowerCenter.z)) * 0.01;
  float rad = uRotateSkew.x * 0.0174532924;
  float sn = sin(rad), cs = cos(rad);
  float rx = cs * d.x - sn * d.y;
  float ry = sn * d.x + cs * d.y;
  float zc = rx + ry * uRotateSkew.y;          // TEXCOORD0.z
  float wc = zc * uRotateSkew.z + ry;          // TEXCOORD0.w
  // —— mask 域（spec L59-96 逐行）——
  vec4 u0; vec2 u1; vec2 u6; float u3;
  u0.x = wc;
  u0.y = 25.0;
  u0.xy = u0.xy * vec2(uSlope.x, uSlope.y);
  u0.x = (-u0.x) * 25.0 + 1.0;
  u6.x = max(u0.x, 0.0);
  u0.x = min(u0.x, -0.0);
  u0.xw = vec2(zc, wc) / u0.xx;
  u1.xy = vec2(zc, wc) / u6.xx;
  u6.x = (-u1.x) * u0.y + 1.0;
  u3 = (-u0.x) * u0.y + 1.0;
  u3 = min(u3, -0.0);
  u0.xy = u0.xw / vec2(u3);
  u6.x = max(u6.x, 0.0);
  u0.zw = u1.xy / u6.xx;
  u0 = clamp(u0 + vec4(0.5), 0.0, 1.0);
  u1.xy = (-u0.zw) + u0.xy;
  vec2 m7 = vec2(greaterThanEqual(u0.xy, vec2(0.001))) ;
  vec2 m0 = vec2(greaterThanEqual(vec2(0.999), u0.xy));
  vec2 sel01 = u0.xy * m7 * m0;                       // xy 兩分量都在界內 → 1
  float selMask = sel01.x * sel01.y;
  u0.xy = selMask * u1.xy + u0.zw;                    // 選路：界內用 neg 路徑，否則 pos
  vec2 m6a = vec2(greaterThanEqual(u0.xy, vec2(0.001)));
  vec2 m6b = vec2(greaterThanEqual(vec2(0.999), u0.xy));
  float mask = m6a.x * m6a.y * m6b.x * m6b.y;         // 選後再查界（spec L87-96）
  // —— noise 捲動與取樣（核心時間軸；_Time.yy=(t,t)）——
  vec2 scroll = vec2(uTime) * uTilingSpeed.zw;
  vec2 noiseUV = u0.xy * uTilingSpeed.xy + scroll;
  noiseUV = fract(noiseUV);
  float n = texture(uNoiseTex, vec2(noiseUV.x, 1.0 - noiseUV.y)).x;  // pixi 貼圖 y 翻轉補償
  // —— UV 位移（標量；L101-106）——
  float off = (n * mask - 1.0) * uPowerCenter.x * 0.001 * vColor.w * mask;
  vec2 finalUV = vUV + vec2(off, -off);               // pixi 頁 UV y 翻轉 ⇒ y 反號
  vec4 tex = sampleBatch(finalUV);
  finalColor = vec4(tex.rgb * tex.a * vColor.rgb, tex.a * vColor.a);
}`;
}

// Portrait Noise 片段段：SPINE_NOISE_SPEC.md §2.2 逐行（L46-71）。
function portraitFragSrc(maxTextures) {
  return `#version 300 es
precision highp float;
in vec2 vUV;
in vec4 vColor;
in float vTextureId;
in vec2 vLocalPos;
in float vNdcY;
uniform sampler2D uTextures[${maxTextures}];
uniform sampler2D uNoiseTex;
uniform vec4 uPortraitA;      // (_GlitchThickness, _ScanLineSpeed, _GlitchOffset, -)
uniform vec3 uPortraitTint;   // _PortraitNoiseTint.rgb
uniform vec4 uColor;          // _Color.rgba
uniform vec3 uBlack;          // _Black.rgb
uniform float uTime;
uniform float uGlitchShift;
out vec4 finalColor;
${sampleBatchFn(maxTextures)}
void main(void){
  float z = clamp(vNdcY * 0.5 + 0.5, 0.0, 1.0);       // 螢幕正規化 Y（spec §2.1）
  if (sin(z * uPortraitA.x + uTime) < 0.0) discard;   // 條紋鏤空（comb）
  float sv = z * 10.0 + uTime * uPortraitA.y;         // 掃描線取樣 v（Unity 域）
  vec4 s = texture(uNoiseTex, vec2(0.5, 1.0 - sv));   // pixi 貼圖 y 翻轉補償
  vec4 tex = sampleBatch(vUV);
  vec3 c = tex.rgb * uColor.rgb + uBlack.rgb * (1.0 - tex.rgb);   // spec L57-58
  float lum = dot(c, vec3(0.17008, 0.57216, 0.05776));
  vec2 sx = s.xy * vec2(0.72, 0.03);
  float v = s.x * lum + sx.y;
  vec3 col = c * sx.x + v * uPortraitTint.rgb;
  float w = vColor.a * uColor.a;                       // 頂點段 w=vertA×_Color.a（spec §2.1）
  float mask = clamp(w, 0.0, 1.0) * tex.a;
  finalColor = vec4(col * mask, mask);
}`;
}

// ── Geometry / Batcher ───────────────────────────────────────────────────────

class SpineNoiseGeometry extends Geometry {
  constructor() {
    const attributeBuffer = new Buffer({
      data: new Float32Array(1),
      label: 'ba-spine-noise-attribute-buffer',
      usage: BufferUsage.VERTEX | BufferUsage.COPY_DST,
      shrinkToFit: false,
    });
    const indexBuffer = new Buffer({
      data: new Uint32Array(1),
      label: 'ba-spine-noise-index-buffer',
      usage: BufferUsage.INDEX | BufferUsage.COPY_DST,
      shrinkToFit: false,
    });
    const stride = 8 * 4;   // vertexSize=8（DefaultBatcher 6 ＋ 骨架空間位置 xy）
    super({
      attributes: {
        aPosition: { buffer: attributeBuffer, format: 'float32x2', stride, offset: 0 },
        aUV: { buffer: attributeBuffer, format: 'float32x2', stride, offset: 8 },
        aColor: { buffer: attributeBuffer, format: 'unorm8x4', stride, offset: 16 },
        aTextureIdAndRound: { buffer: attributeBuffer, format: 'uint16x2', stride, offset: 20 },
        aLocalPos: { buffer: attributeBuffer, format: 'float32x2', stride, offset: 24 },
      },
      indexBuffer,
    });
  }
}

// SpineNoiseShader：DefaultShader 同構（uTextures 批次取樣群）＋自訂公式。
class SpineNoiseShader extends Shader {
  constructor(maxTextures, kind, config) {
    const texCount = Math.max(1, maxTextures - 1);   // 留 1 unit 給 uNoiseTex
    const frag = kind === 'portrait' ? portraitFragSrc(texCount) : noFragSrc(texCount);
    const uniforms = {
      // noise/scanline 貼圖佔固定 unit（GlBatchAdaptor.execute patch 每批綁定）
      uNoiseTex: { value: NOISE_UNIT_HINT, type: 'i32' },
      uTime: { value: 0, type: 'f32' },
      uGlitchShift: { value: 0, type: 'f32' },
    };
    if (kind === 'portrait') {
      const p = config.params;
      uniforms.uPortraitA = { value: new Float32Array([
        p._GlitchThickness || 0, p._ScanLineSpeed || 0, p._GlitchOffset || 0, 0]), type: 'vec4<f32>' };
      const tint = config.colors._PortraitNoiseTint || [0, 0, 0];
      uniforms.uPortraitTint = { value: new Float32Array([tint[0], tint[1], tint[2]]), type: 'vec3<f32>' };
      const col = config.colors._Color || [1, 1, 1, 1];
      uniforms.uColor = { value: new Float32Array(col), type: 'vec4<f32>' };
      const blk = config.colors._Black || [0, 0, 0];
      uniforms.uBlack = { value: new Float32Array([blk[0], blk[1], blk[2]]), type: 'vec3<f32>' };
    } else {
      const p = config.params;
      uniforms.uTilingSpeed = { value: new Float32Array([
        p._NoiseTexTillingX || 0, p._NoiseTexTillingY || 0,
        p._PixelNoiseSpeedX || 0, p._PixelNoiseSpeedY || 0]), type: 'vec4<f32>' };
      uniforms.uPowerCenter = { value: new Float32Array([
        p._PixelNoisePower || 0, p._CenterX || 0, p._CenterY || 0, 0]), type: 'vec4<f32>' };
      uniforms.uRotateSkew = { value: new Float32Array([
        p._Rotate || 0, p._SkewedX || 0, p._SkewedY || 0, 0]), type: 'vec4<f32>' };
      uniforms.uSlope = { value: new Float32Array([
        p._SlopeForward || 0, p._SlopeSide || 0, 0, 0]), type: 'vec4<f32>' };
    }
    super({
      // GlProgram 建構子吃 GLSL 字串（非 {source} 包裝；from() 才是包裝形式）
      glProgram: new GlProgram({
        vertex: vertSrc(maxTextures),
        fragment: frag,
      }),
      resources: {
        uTimeGroup: new UniformGroup(uniforms),
      },
    });
    this.kind = kind;
    this.config = config;
  }
}

// ── 註冊與分流 ───────────────────────────────────────────────────────────────

function registerNoiseBatcher(key, kind, config, maxTextures) {
  const registry = _state.batchPipe.constructor._availableBatchers;
  const Base = registry.default;
  const C = class extends Base {
    constructor(opts) {
      super(opts);
      this.vertexSize = 8;
      this.geometry = new SpineNoiseGeometry();
      this.name = key;
      this.shader = new SpineNoiseShader(opts.maxTextures, kind, config);
      this.__baNoiseSource = config.__source;
      _state.liveBatchers.add(this);
    }
    // DefaultBatcher.packAttributes ＋ 骨架空間位置（mask 域/Portrait 螢幕域的輸入）
    packAttributes(element, float32View, uint32View, index, textureId) {
      const textureIdAndRound = textureId << 16 | element.roundPixels & 65535;
      const wt = element.transform;
      const a = wt.a, b = wt.b, c = wt.c, d = wt.d, tx = wt.tx, ty = wt.ty;
      const { positions, uvs } = element;
      const argb = element.color;
      const offset = element.attributeOffset;
      const end = offset + element.attributeSize;
      for (let i = offset; i < end; i++) {
        const i2 = i * 2;
        const x = positions[i2];
        const y = positions[i2 + 1];
        float32View[index++] = a * x + c * y + tx;
        float32View[index++] = d * y + b * x + ty;
        float32View[index++] = uvs[i2];
        float32View[index++] = uvs[i2 + 1];
        uint32View[index++] = argb;
        uint32View[index++] = textureIdAndRound;
        float32View[index++] = x;
        float32View[index++] = y;
      }
    }
  };
  C.KEY = key;
  registry[key] = C;
}

// 頁名 → batcher key（在 setData patch 內每 slot 呼叫；cacheData 記憶體化）。
function spineNoiseRouteInner(renderable, cacheData) {
  if (!_state || !_state.enabled || !_state.table) return null;   // 表沒載好前不定型（不 memo）
  if (cacheData.__baNoiseKey !== undefined) return cacheData.__baNoiseKey;
  cacheData.__baNoiseKey = null;
  try {
    // JOIN 紀律（工單 §0.5）：__baLobby 是 MixedCase（CH0355_home）、表 key 是小寫
    const lobbyKey = String((renderable && renderable.__baLobby) || '').toLowerCase();
    if (!lobbyKey) return null;
    const dash = String(cacheData.id).indexOf('-');
    const slot = renderable?.skeleton?.slots?.[+String(cacheData.id).slice(0, dash)];
    const pageName = slot?.attachment?.region?.page?.name || null;
    if (!pageName) return null;
    const lob = _state.table[lobbyKey];
    if (!lob) return null;
    const bare = pageName.replace(/\.png$/i, '');
    for (const [matName, cfg] of Object.entries(lob)) {
      const cfgPage = (cfg.page_tex || '').replace(/\.png$/i, '');
      if (cfgPage === bare) {
        const key = `baSpineNoise:${lobbyKey}:${matName}`;
        if (!_state.batchPipe.constructor._availableBatchers[key]) {
          registerNoiseBatcher(key, cfg.shader.includes('Portrait') ? 'portrait' : 'noflow',
            cfg, _state.maxTextures);
        }
        cacheData.__baNoiseKey = key;
        break;
      }
    }
  } catch (e) {
    if (!_state._routeErrLogged) {
      _state._routeErrLogged = true;
      console.log('[spineNoise] route 錯誤（首次）:', e && e.message);
    }
    cacheData.__baNoiseKey = null;
  }
  return cacheData.__baNoiseKey;
}

// ── init / tick ──────────────────────────────────────────────────────────────

export async function initSpineNoise(app, baseUrl) {
  if (_state) return _state.ready;
  const enabled = !/(?:^|[?&])spineNoise=0/.test(location.hash + location.search)
    && app.renderer.type === RendererType.WEBGL;
  const ready = (async () => {
    const table = await loadTable(baseUrl);
    // noise 貼圖載入（5 張；key=檔名去 .png）
    const texByKey = {};
    const need = new Set();
    for (const [lob, mats] of Object.entries(table)) {
      if (lob.startsWith('_')) continue;
      for (const [mn, cfg] of Object.entries(mats)) {
        need.add(cfg.noise_tex);
      }
    }
    for (const n of need) {
      const tex = await Assets.load(`${baseUrl}spine_noise/${n}`);
      texByKey[n] = tex;
    }
    _state.textureByKey = texByKey;
    for (const [lob, mats] of Object.entries(table)) {
      if (lob.startsWith('_')) continue;
      for (const [mn, cfg] of Object.entries(mats)) {
        cfg.__source = texByKey[cfg.noise_tex].source;
      }
    }
    _state.table = table;
    return table;
  })().catch((e) => {
    console.warn('[spineNoise] 初始化失敗，退回靜態：', e);
    _state.enabled = false;
    return null;
  });
  _state = {
    enabled,
    table: null,
    batchPipe: app.renderer.renderPipes.batch,
    adaptor: app.renderer.renderPipes.batch._adaptor,
    liveBatchers: new Set(),
    textureByKey: {},
    maxTextures: app.renderer.limits.maxBatchableTextures,
    ready,
  };
  await ready;
  if (_state.enabled) {
    patchAdaptor(_state.adaptor);
    // _Time 驅動（與 app.js updateDsfxTime 同鐘 now/1000；冪等——initSpineNoise 只跑一次）
    app.ticker.add(() => tickSpineNoise(performance.now() / 1000), null, UPDATE_PRIORITY.LOW);
  }
  // 驗收探針掛點（read-only）
  globalThis.__baSpineNoiseDebug = spineNoiseDebug;
  console.log(`[spineNoise] init（enabled=${_state.enabled}，noise 貼圖 ${Object.keys(_state.textureByKey).length}）`);
  return ready;
}

// GlBatchAdaptor.execute patch：noise batch 畫之前把該頁的 noise 貼圖綁到固定 unit
//（batch 主貼圖只佔 0..n-1 且 noise batch 內單一頁 ⇒ unit 15 恆空）。
function patchAdaptor(adaptor) {
  if (adaptor.__baNoisePatched) return;
  adaptor.__baNoisePatched = true;
  const orig = adaptor.execute;
  adaptor.execute = function (pipe, batch) {
    const src = batch.batcher && batch.batcher.__baNoiseSource;
    if (src) pipe.renderer.texture.bind(src, NOISE_UNIT_HINT);
    return orig.call(this, pipe, batch);
  };
}

// 每幀：uTime（與 updateDsfxTime 同鐘）；Portrait 的 glitch 雜湊（幀常數，CPU 算）。
export function tickSpineNoise(tSeconds) {
  if (!_state || !_state.enabled || !_state.table) return;
  for (const b of _state.liveBatchers) {
    if (!b.shader || b.shader.kind === undefined) continue;
    const g = b.shader.resources.uTimeGroup;
    g.uniforms.uTime = tSeconds;
    if (b.shader.kind === 'portrait') {
      const p = b.shader.config.params;
      // h = fract(sin(dot(_Time.yy,(12.9898,78.233)))·43758.5469)；_Time.yy=(t,t)
      const h = (() => {
        const x = Math.sin(tSeconds * 12.9898005 + tSeconds * 78.2330017) * 43758.5469;
        return x - Math.floor(x);
      })();
      g.uniforms.uGlitchShift = h >= (p._GlitchFreq || 0) ? (p._GlitchOffset || 0) : 0;
    }
    g.update();
  }
}

// ── T10 探針：runtime uniforms＋同公式 JS 求值（與 ref 對照） ─────────────────

// 純計算（不碰 GL state）：NoiseFlow UV 位移。noise={w,h,data:Uint8Array}（PNG 空間，
// row 0 = 圖頂）；sel 為 mask 域 UV（探針點 mask=1）、vertA=1。
// 與 GLSL 的對應：GLSL 取樣 vec2(u, 1−v)（pixi 貼圖翻轉補償）⇒ PNG row=(1−v)·h。
export function computeNoflowOffset(params, noise, t, sel, vertA = 1) {
  const fract = (x) => x - Math.floor(x);
  const u = fract(sel[0] * params._NoiseTexTillingX + t * params._PixelNoiseSpeedX);
  const v = fract(sel[1] * params._NoiseTexTillingY + t * params._PixelNoiseSpeedY);
  const { w, h, data } = noise;
  const x = u * w - 0.5, y = (1 - v) * h - 0.5;
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const at = (ix, iy) => data[((iy % h) + h) % h * w + ((ix % w) + w) % w] / 255;
  const n = at(x0, y0) * (1 - fx) * (1 - fy) + at(x0 + 1, y0) * fx * (1 - fy)
    + at(x0, y0 + 1) * (1 - fx) * fy + at(x0 + 1, y0 + 1) * fx * fy;
  return (n - 1) * params._PixelNoisePower * 0.001 * vertA;
}

// Portrait 探針（無貼圖取樣的純量部分）：discard 相位／掃描線 v／glitch 位移。
export function computePortraitState(params, t, screenY) {
  const sin = Math.sin;
  const comb = sin(screenY * params._GlitchThickness + t);
  const hx = sin(t * 12.9898005 + t * 78.2330017) * 43758.5469;
  const h = hx - Math.floor(hx);
  return {
    discard: comb < 0,
    scan_v: screenY * 10 + t * params._ScanLineSpeed,
    glitch_shift: h >= params._GlitchFreq ? params._GlitchOffset : 0,
  };
}

export function spineNoiseProbe(key, t, sel) {
  if (!_state || !_state.table) return null;
  const [lobby, matName] = key.split(':').slice(1);
  const cfg = _state.table[lobby]?.[matName];
  if (!cfg) return null;
  const p = cfg.params;
  const uniforms = {
    uTime: t,
    uTilingSpeed: [p._NoiseTexTillingX, p._NoiseTexTillingY, p._PixelNoiseSpeedX, p._PixelNoiseSpeedY],
    uPowerCenter: [p._PixelNoisePower, p._CenterX, p._CenterY],
    uRotateSkew: [p._Rotate, p._SkewedX, p._SkewedY],
    uSlope: [p._SlopeForward, p._SlopeSide],
  };
  let offset = null;
  if (cfg.shader.includes('NoiseFlow') && _state.probeNoise && _state.probeNoise[cfg.noise_tex]) {
    offset = computeNoflowOffset(p, _state.probeNoise[cfg.noise_tex], t, sel);
  }
  return { key, uniforms, offset };
}

// 探針用 PNG 像素餵入（由測試端解碼；spine_noise.js 不自行解碼圖檔）
export function feedProbeNoise(name, w, h, data) {
  if (!_state) return;
  _state.probeNoise = _state.probeNoise || {};
  _state.probeNoise[name] = { w, h, data };
}

export function spineNoiseEnabled() {
  return !!(_state && _state.enabled && _state.table);
}

// 探針/驗收用（tests/spine_noise_probe_main.js 經 executeJavaScript 讀取）：
// 分流計數＋活躍 batcher 名單。不暴露 GL 物件，只暴露可序列化狀態。
let _routedCount = 0;
export function spineNoiseRoute(renderable, cacheData) {
  const k = spineNoiseRouteInner(renderable, cacheData);
  if (k) _routedCount++;
  return k;
}

export function spineNoiseDebug() {
  const keys = [];
  if (_state) for (const b of _state.liveBatchers) keys.push(b.name || '?');
  return {
    enabled: spineNoiseEnabled(),
    routed: _routedCount,
    batchers: keys,
    tableLobbies: _state && _state.table
      ? Object.keys(_state.table).filter((k) => !k.startsWith('_')).length : 0,
  };
}
