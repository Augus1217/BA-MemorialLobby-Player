// vendor Touch-Effect（MIT，https://github.com/ZM-Kimu/Blue-Archive-Touch-Effect）
// 將上游 packages/touch-effect/src/unity-runtime/ 的完整 runtime（模擬＋材質＋bloom 後處理）
// 轉成純 ESM .js 放進 vendor/blue-archive-touch-effect/。本專案由 renderer/clickfx-touch-effect.js
// 以獨立 DOM 覆蓋層（原生 ogl WebGL2 context）呼叫原裝 createRebuiltTouchFx，不共用 Pixi context。
//
// 用法：
//   node scripts/vendor_touch_effect.mjs [--src /path/to/Blue-Archive-Touch-Effect/packages/touch-effect/src]
//
// 與上游差異（BA-Player patch，皆有探針鎖住）：
//  1. world.vert / trail-unity.vert：正交半高 0.5 改 uniform uOrthoSize（預設 0.5 與上游等價）；
//     localToWorld / clientToWorld 以 uOrthoSize 換算世界座標（上游寫死 orthoSize=0.5）。
//     本專案傳遊戲 level1 UICamera.orthographicSize = 1.0，尺寸／速度／拖尾寬／距離閾值即全部對齊遊戲。
//  2. renderer 貼圖 import 改指專案既有 assets/clickfx/（?url，不進 git），並加錄影用手動時鐘
//     （manualMode / manualClockSec / setManualMode / stepManual）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const si = argv.indexOf('--src');
const UP = si >= 0 ? path.resolve(argv[si + 1]) : '/home/augus/.cache/ba-probe/refs/Blue-Archive-Touch-Effect/packages/touch-effect/src';
const SRC = path.join(UP, 'unity-runtime');
const OUT = path.join(root, 'vendor', 'blue-archive-touch-effect');

const TS_FILES = [
  'bloom.ts', 'config.ts', 'curves.ts', 'geometry.ts',
  'particle-renderer.ts', 'state.ts', 'trail-geometry.ts',
  'trail-renderer.ts', 'gpu-lifecycle.ts', 'post-process.ts', 'frame-scheduler.ts', 'input-controller.ts',
  'pointer-events.ts', 'texture-loader.ts', 'renderer.ts', 'types.ts',
];
const SHADERS = [
  'core.frag', 'dissolve.frag', 'sprite.frag', 'world.vert',
  'trail.frag', 'trail-unity.vert', 'fullscreen.vert', 'copy.frag', 'bloom-downsample.frag', 'bloom-prefilter.frag', 'bloom-upsample.frag', 'bloom-final.frag',
];

fs.mkdirSync(path.join(OUT, 'shaders'), { recursive: true });

let patchedRot = 0, patchedWorld = 0, patchedTrailVert = 0;
for (const f of TS_FILES) {
  let src = fs.readFileSync(path.join(SRC, f), 'utf8');
  if (f === 'state.ts') {
    // BA-Player: localToWorld / clientToWorld 支援任意正交半高 orthoSize（上游寫死 0.5）
    src = src.replace(
      /export const clientToWorld = \(clientX: number, clientY: number, rect: Pick<DOMRect, 'left' \| 'top' \| 'width' \| 'height'>\) => \(\{\s*x: \(clientX - rect\.left - rect\.width \* 0\.5\) \/ Math\.max\(rect\.height, 1\),\s*y: \(rect\.height \* 0\.5 - \(clientY - rect\.top\)\) \/ Math\.max\(rect\.height, 1\),\s*\}\)\s*export const localToWorld = \(x: number, y: number, width: number, height: number\) => \(\{\s*x: \(x - width \* 0\.5\) \/ Math\.max\(height, 1\), y: \(height \* 0\.5 - y\) \/ Math\.max\(height, 1\),\s*\}\)/,
      `export const clientToWorld = (clientX: number, clientY: number, rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>, orthoSize = 0.5) => ({
  x: (clientX - rect.left - rect.width * 0.5) * 2 * orthoSize / Math.max(rect.height, 1),
  y: (rect.height * 0.5 - (clientY - rect.top)) * 2 * orthoSize / Math.max(rect.height, 1),
})
export const localToWorld = (x: number, y: number, width: number, height: number, orthoSize = 0.5) => ({
  x: (x - width * 0.5) * 2 * orthoSize / Math.max(height, 1), y: (height * 0.5 - y) * 2 * orthoSize / Math.max(height, 1),
})`,
    );
    if (!src.includes('orthoSize = 0.5')) throw new Error('patch state.ts localToWorld 失敗');
    patchedRot++;
  }
  if (f === 'particle-renderer.ts') {
    // uOrthoSize uniform 由 config.scene.camera.orthographicSize 驅動
    src = src.replace(
      'uUvRect: { value: [0, 0, 1, 1] }, uTexture: { value: null as Texture | null },',
      'uUvRect: { value: [0, 0, 1, 1] }, uOrthoSize: { value: 0.5 }, uTexture: { value: null as Texture | null },',
    );
    src = src.replace(
      'uniforms.uUvRect.value = [column / tilesX, row / tilesY, 1 / tilesX, 1 / tilesY]',
      'uniforms.uUvRect.value = [column / tilesX, row / tilesY, 1 / tilesX, 1 / tilesY]\n      uniforms.uOrthoSize.value = config.scene.camera.orthographicSize',
    );
    if (!src.includes('uniforms.uOrthoSize.value')) throw new Error('patch particle-renderer uOrthoSize 失敗');
  }
  if (f === 'trail-renderer.ts') {
    src = src.replace(
      'uViewport: { value: [1, 1] },',
      'uViewport: { value: [1, 1] }, uOrthoSize: { value: 0.5 },',
    );
    src = src.replace(
      'uniforms.uViewport.value = [dimensions.cssWidth, dimensions.cssHeight]',
      'uniforms.uViewport.value = [dimensions.cssWidth, dimensions.cssHeight]\n    uniforms.uOrthoSize.value = config.scene.camera.orthographicSize',
    );
    if (!src.includes('uniforms.uOrthoSize.value')) throw new Error('patch trail-renderer uOrthoSize 失敗');
  }
  if (f === 'renderer.ts') {
    // BA-Player: 上游 4 張貼圖不進 git；改指向專案既有的 assets/clickfx/（已隨 build.files 出貨），
    // 用相對於專案根目錄的相對路徑（dev 與打包 build 都解析一致）。
    src = src.replace("import circleUrl from './assets/FX_TEX_Circle_01.png'", "import circleUrl from '../../assets/clickfx/FX_TEX_Circle_01.png?url'")
      .replace("import ringUrl from './assets/FX_TEX_Grad_Ring3.png'", "import ringUrl from '../../assets/clickfx/FX_TEX_Grad_Ring3.png?url'")
      .replace("import trailUrl from './assets/FX_TEX_Trail_03.png'", "import trailUrl from '../../assets/clickfx/FX_TEX_Trail_03.png?url'")
      .replace("import triangleUrl from './assets/FX_TEX_Triangle_02_1.png'", "import triangleUrl from '../../assets/clickfx/FX_TEX_Triangle_02_1.png?url'");
    // BA-Player: 錄影匯出用手動模式（關內部 rAF，且手動模式下所有時間來源統一用手動時鐘 manualClockSec，
    // 否則 pointer 事件用真實 now() 會讓 startTime 領先模擬時間 currentTime 而導致 age=0 不畫）
    src = src.replace(
      `  const now = () => performance.now() * 0.001`,
      `  const now = () => (manualMode ? manualClockSec : performance.now() * 0.001)`,
    ).replace(
      `  const renderLoop = createDemandRenderLoop({
    getMaxFps: () => config.performance.maxFps,`,
      `  let manualMode = false
  let manualClockSec = performance.now() * 0.001
  const renderLoop = createDemandRenderLoop({
    getMaxFps: () => (manualMode ? 0 : config.performance.maxFps),`,
    ).replace(
      `  const wake = () => renderLoop.wake()`,
      `  const wake = () => { if (!manualMode) renderLoop.wake() }`,
    );
    if (!src.includes('let manualClockSec')) throw new Error('patch renderer.ts manualClockSec 失敗');
    // 落點世界座標轉換必須同步使用 config.scene.camera.orthographicSize（否則 shader 用 1.0、落點用 0.5 壓向中心）
    src = src.replaceAll(
      'localToWorld(x, y, dimensions.cssWidth, dimensions.cssHeight)',
      'localToWorld(x, y, dimensions.cssWidth, dimensions.cssHeight, config.scene.camera.orthographicSize)',
    ).replaceAll(
      'clientToWorld(clientX, clientY, rect)',
      'clientToWorld(clientX, clientY, rect, config.scene.camera.orthographicSize)',
    );
    src = src.replace(
      `    updateConfig, resize, dispose,
  }`,
      `    updateConfig, resize, dispose,
    setManualMode(value: boolean) {
      if (value && !manualMode) manualClockSec = performance.now() * 0.001
      manualMode = value
      if (manualMode) renderLoop.suspend(); else renderLoop.resume()
    },
    stepManual(timeSeconds: number) {
      if (disposed || contextLost) return
      manualClockSec = timeSeconds
      currentTime = timeSeconds
      return drawFrame()
    },
  }`,
    );
  }
  const code = stripTypeScriptTypes(src, { mode: 'transform' });
  // 補相對 import 副檔名（Node ESM / 瀏覽器原生 ESM 皆需要），並改指既有 assets/clickfx 貼圖
  const withExt = code.replace(/(from\s+['"])(\.\.?\/[^'"]+)(['"])/g, (_, a, p, b) => {
    if (p.includes('?')) return `${a}${p}${b}`;
    if (p.endsWith('.json')) return `${a}${p}${b} with { type: 'json' }`;
    return `${a}${p}.js${b}`;
  });
  fs.writeFileSync(path.join(OUT, f.replace(/\.ts$/, '.js')), withExt);
}

for (const s of SHADERS) {
  let text = fs.readFileSync(path.join(SRC, 'shaders', s), 'utf8');
  if (s === 'world.vert' || s === 'trail-unity.vert') {
    const before = text;
    text = text.replace('uniform vec4 uUvRect;', 'uniform vec4 uUvRect;\nuniform float uOrthoSize;')
      .replace('uniform vec2 uViewport;\nvarying vec2 vUv;\nvarying vec4 vColor;', 'uniform vec2 uViewport;\nuniform float uOrthoSize;\nvarying vec2 vUv;\nvarying vec4 vColor;');
    text = text.replace(/gl_Position = vec4\(world\.x \/ \(aspect \* 0\.5\), world\.y \/ 0\.5, position\.z, 1\.0\);/,
      'gl_Position = vec4(world.x / (aspect * uOrthoSize), world.y / uOrthoSize, position.z, 1.0);');
    text = text.replace(/gl_Position = vec4\(position\.x \/ \(aspect \* 0\.5\), position\.y \/ 0\.5, 0\.0, 1\.0\);/,
      'gl_Position = vec4(position.x / (aspect * uOrthoSize), position.y / uOrthoSize, 0.0, 1.0);');
    if (text === before || !text.includes('uOrthoSize')) throw new Error(`patch ${s} uOrthoSize 失敗`);
    if (s === 'world.vert') patchedWorld++; else patchedTrailVert++;
  }
  fs.writeFileSync(path.join(OUT, 'shaders', `${s}.js`), `// 由上游 ${s} 轉出（勿手改；重跑 scripts/vendor_touch_effect.mjs）\nexport default ${JSON.stringify(text)};\n`);
}

fs.copyFileSync(path.join(SRC, 'unity-scene.json'), path.join(OUT, 'unity-scene.json'));
const repoRoot = path.resolve(UP, '../../..');
const licSrc = fs.existsSync(path.join(repoRoot, 'LICENSE')) ? path.join(repoRoot, 'LICENSE')
  : '/home/augus/.cache/ba-probe/refs/Blue-Archive-Touch-Effect/LICENSE';
fs.copyFileSync(licSrc, path.join(OUT, 'LICENSE'));
const info = {
  name: 'blue-archive-touch-effect',
  version: '2.0.0',
  license: 'MIT',
  upstream: 'https://github.com/ZM-Kimu/Blue-Archive-Touch-Effect',
  commit: '17c6b56b82a462a83c74de05c21bf97ac6aa1b67',
  patches: [
    'uOrthoSize (game UICamera.orthographicSize=1.0)',
    'state.ts localToWorld/clientToWorld orthoSize param',
    'renderer.ts texture imports -> assets/clickfx ?url',
    'renderer.ts manualMode/manualClockSec/setManualMode/stepManual (export clock; setManualMode(false) uses renderLoop.resume)',
  ],
};
fs.writeFileSync(path.join(OUT, 'vendor-meta.json'), JSON.stringify(info, null, 2) + '\n');
console.log(`[vendor-touch-effect] OK -> ${path.relative(root, OUT)} (TS ${TS_FILES.length}, shaders ${SHADERS.length}, patches rot=${patchedRot} w=${patchedWorld} t=${patchedTrailVert})`);
