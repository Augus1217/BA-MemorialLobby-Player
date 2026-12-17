// backdrop-blur.js — SpineBlurPanel 背景模糊的「資料面」接線（純模組，不 import pixi）。
//
// 來源（只讀，別 repo）：
//   /home/augus/BA-Agent-Output39/data/prep/spineblur_verdict.json      (verdict=PROVEN)
//   /home/augus/BA-Agent-Output39/data/prep/ngui_panel_verdict.json     (UIPanel alpha 語意)
//   /home/augus/BA-MemorialLobby-Player/assets/data/lobby_ui_kit_v4.json (Lobby*/panels[go=SpineBlurPanel].alpha)
//   dump.cs:131958 FxComputeBlur（shader/computeShader/blurPerFrame/iteration）
//   ComputeShader 'BlurCS' / kernel 'BlurCSMain'（GLSL ES 3.10，12703 bytes，已抽出）
//   libunity / il2cpp Dispatch@0x33a29d8、CalcShaderParams@0x33a2a7c
//
// 為什麼這樣等價 / 不宣稱等價：
//  - 每一廳的 UIPanel.alpha 是「容器內 widget 的 finalAlpha 乘數」
//    （UIPanel.mAlpha dump.cs:12205 + CalculateFinalAlpha@12405），該容器唯一子 widget
//    NGUITextureBlur 的 mColor.a=1.0，故模糊疊層的實際 alpha = panel.alpha × 1.0。
//    模糊結果以該 alpha 疊在銳利背景上 → 65%+35%(0.35) / 70%+30%(0.3) / 60%+40%(0.4)。
//  - FxComputeBlur 序列化只有 3 欄（shader=BlurCS, blurPerFrame=1, iteration=4），
//    **沒有**序列化的半徑/sigma/降採樣層級——kernelX/Y=ceil(camera.pixel/8) 每趟減半是執行期衍生。
//    所以本模組只落地「實測到的常數」（kernel 權重、taps、4 趟、2/4/8/16 pyramid），
//    **不填**任何未量測的 sigma 值；視覺 sigma 必須用同變體逐幀 diff 校準。
//  - 這是資料面接線：把 7 廳的正確參數與 kernel 規格帶進 Player，供 live 模糊與探針共用。
//    live 渲染是否開啟由呼叫端（app.js）的逃生閘決定，本模組不碰 DOM / pixi。

/** BlurCSMain 的分離式 9-tap Gaussian 權重（HLSLCC 機器碼常數 [1,8,28,56,70,56,28,8,1]/256）。
 *  σ=√2 tap、radius=4 texel；H/V 兩趟在一個 dispatch 的 TGSM 內完成。 */
export const BLUR_CS_KERNEL = Object.freeze({
  weights: Object.freeze([1, 8, 28, 56, 70, 56, 28, 8, 1]),
  weightSum: 256,
  taps: 9,
  radius: 4,
  sigma: Math.SQRT2,
  shader: 'BlurCS',
  kernel: 'BlurCSMain',
  shaderPathId: -6700570094459659086,
  blurPerFrame: 1,
  iteration: 4,
  downsampleSizes: Object.freeze([2, 4, 8, 16]), // full → 1/2 → 1/4 → 1/8 → 1/16
});

/** 7 廳 SpineBlurPanel 的 UIPanel.alpha（逐欄位實抽，跨廳有 0.35/0.30/0.40 三種值）。
 *  key 用 Player 的 lobby hall_key（小寫 *_home），與 app.js currentLobby 對齊。 */
export const BACKDROP_BLUR_HALLS = Object.freeze({
  kayoko_home: 0.35,   // LobbyKayoko
  neru_home: 0.30,     // LobbyNeru
  hina_home: 0.35,     // LobbyHina
  aru_home: 0.35,      // LobbyAru
  tsurugi_home: 0.30,  // LobbyTsurugi
  zunko_home: 0.40,    // LobbyZunko
  hoshino_home: 0.30,  // LobbyHoshino
});

/** 模糊金字塔層數（iteration=4 → 4 次 dispatch，解析度鏈 full→1/2→1/4→1/8→1/16）。 */
export function backdropBlurLevels(iteration = BLUR_CS_KERNEL.iteration) {
  return Math.max(1, Math.floor(Number(iteration) || 1));
}

/** 查某廳的模糊疊層設定；非 7 廳回 null（那些廳的 prefab 沒有 SpineBlurPanel）。
 *  回傳物件含 panelAlpha（UIPanel.alpha）與 kernel（分離 Gaussian 規格）。 */
export function backdropBlurConfigFor(hallKey) {
  // app.js 的 currentLobby 是首字母大寫（"Kayoko_home"），BACKDROP_BLUR_HALLS 的 key 是小寫
  // （"kayoko_home"，與判定表 hall_key 對齊）。这里正規化大小寫再查，否則逐廳查表永遠 null。
  const key = typeof hallKey === 'string' ? hallKey.toLowerCase() : hallKey;
  if (!Object.prototype.hasOwnProperty.call(BACKDROP_BLUR_HALLS, key)) return null;
  return Object.freeze({
    hall: key,
    panelAlpha: BACKDROP_BLUR_HALLS[key],
    depth: -10,          // SpineBlurPanel UIPanel.mDepth，7 廳全 -10（在 bg depth 1 之後）
    clipping: 0,         // clipping=None → softness 不生效
    kernel: BLUR_CS_KERNEL,
    levels: backdropBlurLevels(),
  });
}

/** 9-tap Gaussian 的單軸權重取樣（i=0..8）；給 live Filter 直接或探針驗證用。
 *  公式：weights[i] / weightSum（整數權重和恰 256）。 */
export function blurWeightAt(i) {
  const w = BLUR_CS_KERNEL.weights;
  if (!Number.isInteger(i) || i < 0 || i >= w.length) return 0;
  return w[i] / BLUR_CS_KERNEL.weightSum;
}

// ============================================================================
// 以下為任務 A 新增：可執行的模糊層（不改 app.js；接線由下一階段做）。
// 所有常數逐值抄自 /home/augus/BA-Agent-Output39/data/prep/_spineblur_work/
// BlurCS_main_glsl.txt（BlurCSMain，GLSL ES 3.10，HLSLCC 機器碼）。
//
// 本檔刻意維持「頂層不 import pixi」：node 自檢只讀 BLUR_CS_TAPS 就可跑，
// 不必載入瀏覽器版 pixi。createBackdropBlur 需要的 pixi 類別用動態 import 取得。
// ============================================================================

/** BlurCSMain 分離式 9-tap 的「實際取樣位置與權重」，逐值抄自 GLSL。
 *
 *  offsets：GLSL 以整數 texel 步長取樣。在第 69-78 行以 base=localID*2-4（0xFFFFFFFC=-4）
 *    建立取樣基準，第 112 行 `u_xlati3 = u_xlati0.xxxx + ivec4(1,2,3,4)` 取 +1..+4，
 *    連同中心 0 → 9 個間隔 1 texel 的位置：[-4,-3,-2,-1,0,+1,+2,+3,+4]。
 *  weights：GLSL 浮點常數 0.00390625/0.03125/0.109375/0.21875/0.2734375 出現在
 *    水平累加（行 144-145,157-159,171-172,185-187）與垂直累加（行 218-219,224,229,235），
 *    即整數 [1,8,28,56,70,56,28,8,1]/256（二項式 n=8），中心 70/256，σ=√2 tap。
 *  half-res：第 264-266 行 `gl_GlobalInvocationID>>1` + `imageStore(_Result,...)` 寫半解析度。
 *  單 dispatch 內 H→barrier(行105-106)→V→barrier(行195-196/236-237) 分離卷積。 */
export const BLUR_CS_TAPS = Object.freeze({
  offsets: Object.freeze([-4, -3, -2, -1, 0, 1, 2, 3, 4]),
  // GLSL 浮點字面值（精確等於整數權重 /256）；中心 0.2734375 = 70/256。
  weights: Object.freeze([
    0.00390625, 0.03125, 0.109375, 0.21875, 0.2734375,
    0.21875, 0.109375, 0.03125, 0.00390625,
  ]),
  integerWeights: Object.freeze([1, 8, 28, 56, 70, 56, 28, 8, 1]),
  weightSum: 256,
  radius: 4,
  shader: 'BlurCS',
  kernel: 'BlurCSMain',
  glslSource: '/home/augus/BA-Agent-Output39/data/prep/_spineblur_work/BlurCS_main_glsl.txt',
  evidenceLines: Object.freeze({
    offsets: '69-78,112',
    weightsHorizontal: '144-145,157-159,171-172,185-187',
    weightsVertical: '218-219,224,229,235',
    barriers: '105-106,195-196,236-237',
    halfResolutionStore: '264-266',
  }),
});

/** 產生一個分離式 9-tap GPU pass 的 GLSL fragment（權重直接由 BLUR_CS_TAPS 展開）。
 *  axis='h' → 水平（texel 步長沿 x）；axis='v' → 垂直（沿 y）。
 *  與 repo 內既有的 bloom downH/downV（app.js:10108-10139）同構，
 *  但這裡的權重是抄自 BlurCSMain 的 [1,8,28,56,70,56,28,8,1]/256，
 *  **不是** pixi 內建 BlurFilter 的 5-tap／URP 的 9-tap 逼近值。 */
function buildBlurGLSL(axis) {
  const { offsets, weights } = BLUR_CS_TAPS;
  const step = axis === 'h' ? 'vec2(o * uTexel.x, 0.0)' : 'vec2(0.0, o * uTexel.y)';
  let body = '  vec3 sum = vec3(0.0);\n';
  for (let i = 0; i < 9; i++) {
    body += `  { float o = ${offsets[i].toFixed(1)}; sum += texture(uTex, vUV + ${step}).rgb * ${String(weights[i])}; }\n`;
  }
  return `precision highp float;
in vec2 vUV; out vec4 finalColor;
uniform sampler2D uTex;
uniform vec2 uTexel;
void main(void){
${body}  finalColor = vec4(sum, 1.0);
}`;
}

/** RT→RT pass 用的全屏顶点/几何：與 app.js:9887-9888 (FS_VERT) 與
 *  app.js:10157-10161 (fsGeoFlip) 完全一致，維持恆等映射（不翻轉）。 */
const BLUR_FS_VERT = `in vec2 aPosition; in vec2 aUV; out vec2 vUV;
  void main(void){ vUV = vec2(aUV.x, 1.0 - aUV.y); gl_Position = vec4(aPosition, 0.0, 1.0); }`;

const BLUR_MK_RT = (PIXI, w, h) => PIXI.RenderTexture.create({
  width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)),
  resolution: 1, antialias: false, dynamic: true,
});

/**
 * 建立一層「先模糊、再以 alpha 疊在銳利背景上」的背景模糊，對應 7 廳 SpineBlurPanel。
 *
 * 簽名：createBackdropBlur(pixiApp, bgSpriteOrContainer, config) → Promise<{apply, destroy, ...}>
 *  - pixiApp：pixi v8 Application（用其 renderer 做 RT→RT 渲染）。
 *  - bgSpriteOrContainer：要被當「螢幕抓取來源」的背景顯示物件（app.js 的 bg / scene 層）。
 *  - config：backdropBlurConfigFor(hallKey) 的回傳值（含 panelAlpha/alpha、kernel、levels），
 *    或任何含 { alpha | panelAlpha, levels } 的物件。alpha 缺省 0.35。
 *
 * 回傳物件：
 *  - apply(alpha?)：每幀重算（blurPerFrame=1）。先將背景 render 進 capture RT，
 *    再跑 levels 層「分離 9-tap → 半解析度」金字塔，最後把最底層 RT 當半透明疊層
 *    （alpha = 傳入值 ?? config.alpha ?? config.panelAlpha）放在背景正上方 →
 *    淨結果 = 銳利背景*(1-alpha) + 模糊圖*alpha。
 *  - destroy()：移除疊層並釋放私有 RT / shader / mesh。
 *  - blurredTexture / overlaySprite / levels / taps：供除錯與探針讀取。
 *
 * 金字塔層數：預設 4（=iteration=4），逐層 1/2→1/4→1/8→1/16，
 *  與 BlurCSMain 的半解析輸出＋native DOWNSAMPLING_SIZE_2/4/8/16 一致。
 *  pixi v8 已在本 repo 的 bloom 鏈（app.js:9856-10322）驗證可做多層 RT 金字塔，
 *  故此處**如實做滿 4 層**，無須縮減。
 *
 * 等效 sigma：**unmeasured**。4 級金字塔的全解析等效 σ 取決於硬體像素尺寸與
 *  upsample/composite 滤鏡，未與遊戲截圖逐幀 diff 校準（spineblur_verdict.json gaps），
 *  因此本模組不提供任何 σ 數字，也不宣稱與遊戲等價。
 */
export async function createBackdropBlur(pixiApp, bgSpriteOrContainer, config = {}) {
  // 動態載入 pixi：讓本檔在 node 自檢（只驗 tap 權重）時不需瀏覽器版 pixi。
  const PIXI = await import('pixi.js');
  const {
    RenderTexture, GlProgram, Shader, Mesh, MeshGeometry, UniformGroup, Container, Sprite,
  } = PIXI;

  const kernel = config.kernel || BLUR_CS_KERNEL;
  const levels = Math.max(1, Math.floor(Number(config.levels ?? kernel.iteration ?? 4) || 1));
  const defaultAlpha = Number(config.alpha ?? config.panelAlpha);
  const alpha0 = Number.isFinite(defaultAlpha) ? Math.min(1, Math.max(0, defaultAlpha)) : 0.35;

  const renderer = pixiApp.renderer;
  const W = Math.max(1, Math.round(renderer.width || pixiApp.screen?.width || 1));
  const H = Math.max(1, Math.round(renderer.height || pixiApp.screen?.height || 1));
  const lvlSize = (i) => [Math.max(1, W >> (i + 1)), Math.max(1, H >> (i + 1))];

  // 幾何（fsGeoFlip：RT→RT 恆等映射）與 draw helper（mirrors app.js:10168/10312-10315）。
  const geo = new MeshGeometry({
    positions: new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]),
    uvs: new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
  });
  const quadStage = new Container();
  const quadMesh = new Mesh({ geometry: geo, shader: null });
  quadStage.addChild(quadMesh);
  const draw = (target, shader) => {
    quadMesh.shader = shader;
    renderer.render({ container: quadStage, target, clear: true });
  };

  const hFrag = buildBlurGLSL('h');
  const vFrag = buildBlurGLSL('v');
  const hGl = GlProgram.from({ vertex: BLUR_FS_VERT, fragment: hFrag });
  const vGl = GlProgram.from({ vertex: BLUR_FS_VERT, fragment: vFrag });

  // 確保 shader 每次看到的是目前的來源 texture；RT 只在建鏈時配置一次。
  const makePass = (gl, srcSource, srcW, srcH) => new Shader({
    glProgram: gl,
    resources: {
      uTex: srcSource,
      blurU: new UniformGroup({ uTexel: { value: [1 / srcW, 1 / srcH], type: 'vec2<f32>' } }),
    },
  });

  const captureRT = BLUR_MK_RT(PIXI, W, H);
  const temps = [];   // 每層 { hRT, downRT, hShader, vShader }
  for (let i = 0; i < levels; i++) {
    const srcW = Math.max(1, W >> i), srcH = Math.max(1, H >> i);
    const [dw, dh] = lvlSize(i);
    const hRT = BLUR_MK_RT(PIXI, srcW, srcH);        // H pass 輸出（輸入解析度）
    const downRT = BLUR_MK_RT(PIXI, dw, dh);          // V pass 輸出（半解析度）
    temps.push({
      hRT, downRT,
      hShader: null, vShader: null, srcW, srcH,
    });
  }

  // 疊層 sprite：放在背景正上方（下一 stage 接線可再調整 z 與座標）。
  const overlaySprite = new Sprite(captureRT);
  overlaySprite.position.set(0, 0);
  overlaySprite.width = W;
  overlaySprite.height = H;
  overlaySprite.alpha = alpha0;
  let mounted = false;

  const mountOverlay = () => {
    if (mounted || !bgSpriteOrContainer) return;
    const parent = bgSpriteOrContainer.parent;
    if (parent) {
      const idx = parent.getChildIndex
        ? parent.getChildIndex(bgSpriteOrContainer)
        : (parent.children ? parent.children.indexOf(bgSpriteOrContainer) : -1);
      if (idx >= 0) parent.addChildAt(overlaySprite, idx + 1);
      else parent.addChild(overlaySprite);
      mounted = true;
    }
  };

  let destroyed = false;
  const api = {
    levels,
    taps: BLUR_CS_TAPS,
    blurredTexture: null,
    overlaySprite,
    sigma_measured: false,
    effectiveSigma: 'unmeasured',

    apply(alpha) {
      if (destroyed) return false;
      const a = Number(alpha);
      overlaySprite.alpha = Number.isFinite(a) ? Math.min(1, Math.max(0, a)) : alpha0;
      if (!bgSpriteOrContainer || typeof renderer.render !== 'function') return false;

      // 1) 螢幕抓取等價：把背景層 render 進 capture RT。
      renderer.render({ container: bgSpriteOrContainer, target: captureRT, clear: true });

      // 2) levels 層「H→V→半解析度」金字塔（BlurCSMain 的每趟 = 分離 9-tap + 1/2 downsample）。
      let srcSource = captureRT.source;
      for (let i = 0; i < levels; i++) {
        const t = temps[i];
        t.hShader = makePass(hGl, srcSource, t.srcW, t.srcH);
        draw(t.hRT, t.hShader);
        // V 取樣 H 的結果，texel 步長仍以輸入解析度為準（與 BlurCSMain 一致）。
        t.vShader = makePass(vGl, t.hRT.source, t.srcW, t.srcH);
        draw(t.downRT, t.vShader);
        srcSource = t.downRT.source;
      }

      // 3) 最底層（1/2^levels）即為遊戲顯示的模糊 RT；雙線性上採樣由精靈縮放完成。
      overlaySprite.texture = temps[levels - 1].downRT;
      api.blurredTexture = temps[levels - 1].downRT;
      mountOverlay();
      return true;
    },

    destroy() {
      if (destroyed) return;
      destroyed = true;
      try { if (overlaySprite.parent) overlaySprite.parent.removeChild(overlaySprite); } catch {}
      try { overlaySprite.destroy(); } catch {}
      try { quadStage.destroy({ children: true }); } catch {}
      for (const t of temps) {
        try { t.hShader?.destroy(); } catch {}
        try { t.vShader?.destroy(); } catch {}
        try { t.hRT?.destroy(true); } catch {}
        try { t.downRT?.destroy(true); } catch {}
      }
      try { captureRT.destroy(true); } catch {}
      try { hGl.destroy(); } catch {}
      try { vGl.destroy(); } catch {}
    },
  };
  return api;
}
