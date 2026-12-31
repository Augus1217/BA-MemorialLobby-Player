// wallpaper_display_change_test.mjs — 2026-12-23「桌面起不來」迴歸閘（Node，不啟 Electron）。
//   node tests/wallpaper_display_change_test.mjs
//
// 事故：launch --wallpaper → main console 每 1.5s 重印一次 `worker hash: wallpaper=1&autostart=1`
// （createWorker 被反覆呼叫），worker 永遠到不了 ready。根因：
//   Electron 45 在 Wayland 下每次建立 BrowserWindow 都會發一次 display-metrics-changed
//   （changedMetrics=[]、colorSpace 跳 SRGB→GAMMA22，幾何完全沒變）；XWayland 上甚至每 ~0.6s
//   空發一次。wallpaper.js 的 1.5s debounce 照單全收 → restartWorkers → 新視窗再發事件 →
//   無限重啟。修法＝顯示器指紋（id／bounds／workArea／scaleFactor／rotation；不含 colorSpace）
//   去重：指紋沒變就 return，不排 timer 也不清待重建的 timer；真有變化才 1.5s 後重建。
//   （曾試把 main.js 的 ozone pin 從失效的 ozone-platform-hint 改成 ozone-platform=x11，
//    實測 Electron 45 X11 GPU process 立即 segfault（exit 139）→ WebGL2 不可用，已撤回。）
//
// 本探針把 wallpaper.js 的 `displaySignature`／`onDisplayChanged` 原文抽出來在 Node 內執行
// （假 screen／假 timer），對真行為做斷言；再做突變測試（拿掉去重守衛／把 colorSpace 算進指紋）
// 必須紅。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const wp = fs.readFileSync(path.join(root, 'wallpaper.js'), 'utf8');
let pass = 0, fail = 0;
const check = (cond, msg) => { if (cond) { pass++; console.log('  OK   ' + msg); } else { fail++; console.log('  FAIL ' + msg); } };

// ---- 抽出原文（行為測試直接用產品碼，不另抄一份）----
const sigFnSrc = (wp.match(/function displaySignature\(displays\) \{[\s\S]*?\n\}/) || [''])[0];
const onChangedSrc = (wp.match(/function onDisplayChanged\(\) \{[\s\S]*?\n\}/) || [''])[0];
check(!!sigFnSrc, 'wallpaper.js 有 displaySignature(displays)');
check(!!onChangedSrc, 'wallpaper.js 有 onDisplayChanged()');
assert(sigFnSrc && onChangedSrc, '抽不到函式原文，停止');

function buildHarness(sigSrc, onSrc) {
  const timers = new Map();
  let tid = 0;
  const fakeSetTimeout = (fn) => { timers.set(++tid, fn); return tid; };
  const fakeClearTimeout = (id) => { timers.delete(id); };
  const state = { displays: [] };
  const factory = new Function('screen', 'setTimeout', 'clearTimeout', `
    let active = true;
    let displayDebounce = null;
    let lastDisplaySig = '';
    let restarts = 0;
    const restartWorkers = () => { restarts++; };
    ${sigSrc}
    ${onSrc}
    return {
      onDisplayChanged,
      seed() { lastDisplaySig = displaySignature(screen.getAllDisplays()); },
      setActive(v) { active = v; },
      restarts: () => restarts,
    };
  `);
  const h = factory({ getAllDisplays: () => state.displays }, fakeSetTimeout, fakeClearTimeout);
  const flush = () => { const fns = [...timers.values()]; timers.clear(); for (const f of fns) f(); };
  return { h, state, flush, pending: () => timers.size };
}
function disp(over = {}) {
  return {
    id: 1,
    bounds: { x: 0, y: 0, width: 1920, height: 1080 },
    workArea: { x: 0, y: 0, width: 1920, height: 1040 },
    scaleFactor: 1,
    rotation: 0,
    colorSpace: '{primaries:BT709, transfer:SRGB, matrix:RGB, range:FULL}',
    label: 'BenQ EW2775ZH',
    displayFrequency: 60,
    ...over,
  };
}

// ---- 行為：假事件去重、真變動重建、debounce、不會自我延長迴圈 ----
{
  const { h, state, flush, pending } = buildHarness(sigFnSrc, onChangedSrc);
  state.displays = [disp()];
  h.seed();

  h.onDisplayChanged(); flush();
  check(h.restarts() === 0 && pending() === 0, '同值 display-metrics-changed → 不排 timer、不重啟');

  state.displays = [disp({ colorSpace: '{primaries:BT709, transfer:GAMMA22, matrix:RGB, range:FULL}', label: '其他', displayFrequency: 0 })];
  h.onDisplayChanged(); flush();
  check(h.restarts() === 0 && pending() === 0, '只變 colorSpace／label／displayFrequency → 不重啟（指紋不含這些）');

  state.displays = [disp({ bounds: { x: 0, y: 0, width: 2560, height: 1440 }, workArea: { x: 0, y: 0, width: 2560, height: 1400 } })];
  h.onDisplayChanged(); h.onDisplayChanged(); h.onDisplayChanged();
  check(pending() === 1, 'debounce：真變動的重複事件只留一個 timer');
  state.displays = [disp({ bounds: { x: 0, y: 0, width: 2560, height: 1440 }, workArea: { x: 0, y: 0, width: 2560, height: 1400 }, colorSpace: '{primaries:BT709, transfer:GAMMA22, matrix:RGB, range:FULL}' })];
  h.onDisplayChanged();   // 真變動期間又來一次同值假事件（例如視窗建立）：不得清掉待重建 timer
  check(pending() === 1, '待重建期間的同值假事件不清掉 timer');
  flush();
  check(h.restarts() === 1, 'bounds／workArea 真變 → 重啟一次');

  h.onDisplayChanged(); flush();
  check(h.restarts() === 1 && pending() === 0, '重啟後新視窗發同值事件 → 不再重啟（不會無限迴圈）');

  state.displays = [disp({ bounds: { x: 0, y: 0, width: 2560, height: 1440 }, workArea: { x: 0, y: 0, width: 2560, height: 1400 }, scaleFactor: 2 })];
  h.onDisplayChanged(); flush();
  check(h.restarts() === 2, 'scaleFactor 變 → 重啟');

  state.displays = [disp({ bounds: { x: 0, y: 0, width: 2560, height: 1440 }, workArea: { x: 0, y: 0, width: 2560, height: 1400 }, scaleFactor: 2, rotation: 1 })];
  h.onDisplayChanged(); flush();
  check(h.restarts() === 3, 'rotation 變 → 重啟');

  const two = [
    disp({ id: 1, bounds: { x: 0, y: 0, width: 2560, height: 1440 }, workArea: { x: 0, y: 0, width: 2560, height: 1400 }, scaleFactor: 2 }),
    disp({ id: 2, bounds: { x: 2560, y: 0, width: 1920, height: 1080 } }),
  ];
  state.displays = two;
  h.onDisplayChanged(); flush();
  check(h.restarts() === 4, '多螢幕新增 → 重啟');

  state.displays = [two[1], two[0]];
  h.onDisplayChanged(); flush();
  check(h.restarts() === 4, '顯示器陣列重排（集合不變）→ 不重啟');

  state.displays = [two[0]];
  h.onDisplayChanged(); flush();
  check(h.restarts() === 5, '多螢幕移除 → 重啟');

  h.setActive(false);
  state.displays = [disp({ id: 9, bounds: { x: 0, y: 0, width: 1280, height: 720 } })];
  h.onDisplayChanged(); flush();
  check(h.restarts() === 5, '非 active 時不重啟');
}

// ---- 整合：start() 建 worker 前先種指紋；stop() 清指紋 ----
check(/function start\(\)[\s\S]*?lastDisplaySig = displaySignature\(screen\.getAllDisplays\(\)\);\s*\n\s*createWorkers\(\);/.test(wp),
  'start() 在 createWorkers() 之前先種下顯示器指紋');
check(/function stop\(\)[\s\S]*?lastDisplaySig = '';/.test(wp), 'stop() 清掉顯示器指紋');

// ---- 突變：守衛拿掉／把 colorSpace 算進指紋 → 必須被抓到 ----
{
  const noGuard = onChangedSrc.replace(/\n\s*if \(sig === lastDisplaySig\) return;/, '');
  assert(noGuard !== onChangedSrc, '突變字樣沒命中：guard');
  const { h, state, flush } = buildHarness(sigFnSrc, noGuard);
  state.displays = [disp()];
  h.seed();
  h.onDisplayChanged(); flush();
  check(h.restarts() === 1, '突變：拿掉指紋守衛 → 同值事件也重啟（被本探針抓到）');
}
{
  const withColor = sigFnSrc.replace('d.scaleFactor, d.rotation,', "d.scaleFactor, d.rotation, d.colorSpace,");
  assert(withColor !== sigFnSrc, '突變字樣沒命中：colorSpace');
  const { h, state, flush } = buildHarness(withColor, onChangedSrc);
  state.displays = [disp()];
  h.seed();
  state.displays = [disp({ colorSpace: '{primaries:BT709, transfer:GAMMA22, matrix:RGB, range:FULL}' })];
  h.onDisplayChanged(); flush();
  check(h.restarts() === 1, '突變：把 colorSpace 納入指紋 → 假事件會觸發重啟（被本探針抓到）');
}

console.log(`\n== wallpaper_display_change_test: ${pass} pass / ${fail} fail ==`);
process.exit(fail ? 1 : 0);
