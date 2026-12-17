// tween_fade_test.mjs — 對話框淡入「與淡出」（TweenAlpha 語意）回歸探針（純 node，不開瀏覽器）
//
// 語意來源（本探針只驗 app.js 是否照此落地，公式與 native 證據見
//   BA-Agent-Output39/data/prep/tweenalpha_verdict.json + tween_fade_result.json）：
//   UITweener.PlayReverse()@0x20C84A4 → 虛擬 Play(false)@0x20C84B4：tst w1,#1 + fcsel 把
//   mAmountPerDelta 翻成 −1/duration、mStarted=false、set_enabled(true)、尾呼
//   DoUpdate()@0x20C7CA8。DoUpdate 每幀 mFactor += delta·amountPerDelta·timeScale
//   （fadd@0x20c7e1c；timeScale 由 ctor@0x20c61b8 設 1.0f、typetree 不序列化），
//   style=0 clamp [0,1] → Sample(mFactor)：同一條 AnimationCurve.Evaluate(mFactor)
//   （0x20c5fdc），OnUpdate@0x215126C 再 lerp from/to。
//   ⇒ 反向＝「同一條正向曲線」用「遞減的 factor」取樣（累加器倒帶，起點＝現值 mFactor）。
//   淡入（PlayForward+ResetToBeginning@0x20c9580/0x20c9598，box 已 active 時 CoDialog 跳過
//   @0x32c9520）：factor 0→1；氣球 from=0.01/to=1、2-key (0,0,out2)→(1,1,in0) ⇒ curve=2t−t²。
//   淡入 alpha(t)=0.01+0.99·(2t−t²)，t=0.5 ⇒ 0.7525；
//   淡出 alpha(t)=0.01+0.99·(2(1−t)−(1−t)²)=0.01+0.99·(1−t²)，t=0.5 ⇒ 0.7525
//   （＝淡入軌跡的時間鏡像 alpha_out(t)=alpha_in(1−t)。NOT 0.2575——0.2575 是「from/to 對調
//   但曲線仍正向取樣」的另一種 easing 方向（先快後慢），遊戲的 PlayReverse 不這麼做。）
//
// 本探針驗：
//   1. 從 app.js 抽出真正的 taCurveAt/taAlphaAt/taTimeAt（exec，不重寫邏輯），
//      淡入 0.01→1 在 t=0/0.5/1 ＝ 0.01/0.7525/1；淡出 1→0.01（factor 1−t）在
//      t=0/0.5/1 ＝ 1/0.7525/0.01（反向語意依 native 證明：0.7525 而非 0.2575）。
//   2. TA_LIVE 預設開：不帶 query ⇒ true；帶 ta=0 ⇒ false（退回 CSS 的 A/B 退路）。
//   3. hideChat 路徑啟動淡出（不是瞬間 reset）：淡出中 .show 維持、opacity 逐幀遞減、
//      播完才清 opacity＋收 .show；淡入途中 hideChat 從現值 factor 倒帶（累加器語意）；
//      淡出中再 showChat ⇒ 重頭淡入（ResetToBeginning 語意）；同一對話下一句不重淡入
//      （CoDialog 對已 active 的 box 跳過 PlayForward+ResetToBeginning）。
//   4. 匯出安全：app.js 的 nextFrame=requestAnimationFrame 且匯出迴圈（exporting=true
//      之後）仍在 await nextFrame()；index.html 的 body.recording 規則把 #chatDialog
//      display:none —— 匯出不受 rAF/淡出狀態影響、不會卡 opacity。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const appPath = path.join(root, 'renderer', 'app.js');
const htmlPath = path.join(root, 'index.html');
const app = fs.readFileSync(appPath, 'utf8');
const html = fs.readFileSync(htmlPath, 'utf8');

let pass = 0;
function ok(cond, msg) {
  if (!cond) { console.error('FAIL:', msg); throw new Error(msg); }
  pass++;
}
const near = (a, b, msg, eps = 1e-9) =>
  ok(Math.abs(Number(a) - b) <= eps, `${msg}: 實際 ${a}, 期望 ${b}`);

// ---- 從 app.js 抽出 TA 區塊（含 taCurveAt…hideChat，exec 原始碼，不重寫邏輯）----
const blockStartMark = '// ---- TweenAlpha Hermite 取樣';
const blockEndMark = '// The balloon auto-sizes to its text';
const blockStart = app.indexOf(blockStartMark);
ok(blockStart >= 0, 'app.js 應含 TA 取樣區塊起點註記');
const blockEnd = app.indexOf(blockEndMark, blockStart);
ok(blockEnd > blockStart, 'app.js 應含 TA 區塊結尾註記（hideChat 之後）');
const taBlock = app.slice(blockStart, blockEnd);
for (const fn of ['function taCurveAt(', 'function taAlphaAt(', 'function taTimeAt(',
  'function taRunForward(', 'function taRunReverse(', 'function taSettleHide(',
  'function taReset(', 'function showChat(', 'function hideChat(']) {
  ok(taBlock.includes(fn), `TA 區塊應含 ${fn}…）`);
}
ok(/const TA_LIVE = !\/\(\?:\[&\?#\]\)ta=0/.test(taBlock), 'TA_LIVE 應為「ta=0 退回 CSS」的預設開寫法');

// ---- 執行環境 stub：location / chatDialog / rAF / performance.now ----
function makeEnv(loc) {
  let NOW = 0;
  let rafSeq = 0;
  const rafMap = new Map();   // id -> pending step
  const requestAnimationFrame = (fn) => { rafMap.set(++rafSeq, fn); return rafSeq; };
  const cancelAnimationFrame = (id) => { rafMap.delete(id); };
  const pump = (t) => {
    NOW = t;
    const fns = [...rafMap.values()];
    rafMap.clear();
    for (const fn of fns) fn(t);
    return fns.length;
  };
  const show = new Set();
  const chatDialog = {
    style: {},
    classList: {
      contains: (c) => show.has(c),
      add: (c) => show.add(c),
      remove: (c) => show.delete(c),
    },
    _show: show,
  };
  const chatName = { textContent: '' };
  const chatText = { textContent: '' };
  const spineStub = { toGlobal: () => ({ x: 111, y: 222 }) };
  let positionChatCalls = 0;
  const positionChat = () => { positionChatCalls++; };
  const api = new Function(
    'location', 'chatDialog', 'chatName', 'chatText', 'spine', 'positionChat',
    'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'chatAnchorInit',
    `${taBlock}
let chatAnchor = chatAnchorInit;
return { TA_LIVE, TA_BALLOON_KEYS, TA_BALLOON,
  taCurveAt, taAlphaAt, taTimeAt, taRunForward, taRunReverse, taSettleHide, taReset,
  showChat, hideChat,
  taState: () => ({ raf: taRaf, factor: taFactor, mode: taMode }),
  getAnchor: () => chatAnchor };`,
  )(loc, chatDialog, chatName, chatText, spineStub, positionChat,
    { now: () => NOW }, requestAnimationFrame, cancelAnimationFrame, null);
  return { api, pump, chatDialog, chatName, chatText, positionChatCalls: () => positionChatCalls };
}
const opacity = (env) => (env.chatDialog.style.opacity === '' || env.chatDialog.style.opacity === undefined)
  ? '' : Number(env.chatDialog.style.opacity);
const KEYS = [
  { time: 0, value: 0, inSlope: 2, outSlope: 2 },
  { time: 1, value: 1, inSlope: 0, outSlope: 0 },
];
const FROM = 0.01, TO = 1, DUR = 0.4;

// ---- 1. 曲線取樣：淡入與淡出都走同一支 taCurveAt ----
{
  const { api } = makeEnv({ search: '', hash: '' });
  ok(api.TA_LIVE === true, '預設（無 query）TA_LIVE 應為 true');
  // 淡入：factor=t
  near(api.taAlphaAt(api.TA_BALLOON_KEYS, FROM, TO, 0), 0.01, '淡入 t=0 → from 0.01');
  near(api.taAlphaAt(api.TA_BALLOON_KEYS, FROM, TO, 0.5), 0.7525, '淡入 t=0.5 → 0.01+0.99·(2·0.5−0.25)=0.7525');
  near(api.taAlphaAt(api.TA_BALLOON_KEYS, FROM, TO, 1), 1, '淡入 t=1 → to 1');
  // 淡出：PlayReverse 累加器反向 ⇒ factor=1−t，同一條曲線同一支 taCurveAt 取樣。
  // （ask 中的 0.2575 為「from/to 對調、曲線仍正向取樣」的假設；native 已證遊戲不這麼做，
  //   故正確值為 0.7525——淡出軌跡＝淡入軌跡的時間鏡像。）
  const fadeOutAt = (t) => api.taAlphaAt(api.TA_BALLOON_KEYS, FROM, TO, 1 - t);
  near(fadeOutAt(0), 1, '淡出 t=0 → 現值全顯（factor 1）');
  near(fadeOutAt(0.5), 0.7525, '淡出 t=0.5 → factor 0.5 → 0.7525（時間鏡像；非 0.2575）');
  near(fadeOutAt(1), 0.01, '淡出 t=1 → from 0.01');
  // 曲線端點行為（ClampForever）：超出 [0,1] 的 t 一律 clamp
  near(api.taAlphaAt(api.TA_BALLOON_KEYS, FROM, TO, -0.5), 0.01, '淡入 t<0 clamp → 0.01');
  near(api.taAlphaAt(api.TA_BALLOON_KEYS, FROM, TO, 1.5), 1, '淡入 t>1 clamp → 1');
  // taTimeAt：正規化時間 + clamp（taRunForward 的每幀 factor 來源；全 ms 單位——
  // 舊版誤把 0.4 秒當 ms 除數，t 在 0.4ms 就到 1，形同瞬間；本版以 ms 一致計算）
  near(api.taTimeAt(0, 0, 0, DUR * 1000), 0, 'taTimeAt 起點 0（ms）');
  near(api.taTimeAt(DUR * 500, 0, 0, DUR * 1000), 0.5, 'taTimeAt 0.2s → t=0.5（ms）');
  near(api.taTimeAt(DUR * 1000, 0, 0, DUR * 1000), 1, 'taTimeAt 0.4s → 終點 1');
  near(api.taTimeAt(DUR * 2000, 0, 0, DUR * 1000), 1, 'taTimeAt 超時 clamp 1');
}

// ---- 2. TA_LIVE 預設值與 ta=0 退路 ----
{
  ok(makeEnv({ search: '', hash: '' }).api.TA_LIVE === true, '無 query → TA_LIVE true');
  ok(makeEnv({ search: '?ta=0', hash: '' }).api.TA_LIVE === false, '?ta=0 → TA_LIVE false');
  ok(makeEnv({ search: '?a=1&ta=0', hash: '' }).api.TA_LIVE === false, '?a=1&ta=0 → TA_LIVE false');
  ok(makeEnv({ search: '?ta=0&x=2', hash: '' }).api.TA_LIVE === false, '?ta=0&x=2 → TA_LIVE false');
  ok(makeEnv({ search: '', hash: '#ta=0' }).api.TA_LIVE === false, '#ta=0 → TA_LIVE false');
  ok(makeEnv({ search: '?ta=1', hash: '' }).api.TA_LIVE === true, '?ta=1（舊 opt-in）仍接受 → true');
  ok(makeEnv({ search: '?ta=10', hash: '' }).api.TA_LIVE === true, 'ta=10 不誤傷（需完整 token ta=0）→ true');
}

// ---- 3. hideChat 啟動淡出（對稱、非瞬間 reset）；多句不重淡入；淡出中重現＝重頭淡入 ----
{
  // 3a. 正常淡入 → 完整播完 → 下一句不重淡入 → hideChat 淡出播完才收。
  const env = makeEnv({ search: '', hash: '' });
  const { api, chatDialog } = env;
  api.showChat('S', 'line1');
  ok(chatDialog.classList.contains('show'), 'showChat 後 .show');
  ok(api.taState().mode === 'in', 'showChat（首次）→ mode in');
  env.pump(0);
  near(opacity(env), 0.01, '淡入第一幀 opacity=0.01（rAF 寫入）');
  env.pump(200);
  near(opacity(env), 0.7525, '淡入 0.2s（t=0.5）opacity=0.7525');
  env.pump(400);
  near(opacity(env), 1, '淡入完成 opacity=1');
  ok(api.taState().mode === null && api.taState().raf === 0, '淡入完成後停止 rAF');

  const before = env.positionChatCalls();
  api.showChat('S', 'line2');           // 同一對話下一句
  ok(api.taState().mode === null, '下一句 showChat 不重淡入（mode 仍 null）');
  ok(env.positionChatCalls() > before, '下一句仍 positionChat（重排版）');
  near(opacity(env), 1, '下一句 opacity 維持 1（不回到 0.01）');
  ok(chatDialog._show.has('show'), '下一句 .show 維持');

  api.hideChat();                        // 淡出開始
  ok(api.taState().mode === 'out', 'hideChat → mode out（PlayReverse 語意）');
  ok(chatDialog.classList.contains('show'), '淡出中 .show 維持（不是瞬間 reset）');
  ok(api.taState().factor === 1, '淡出起點 factor=1（淡入已完成）');
  ok(chatDialog.classList.contains('ta-live'), '淡出中 .ta-live（transition:none）');
  ok(env.chatDialog.style.opacity !== '', '淡出中 inline opacity 由 rAF 接管');
  env.pump(600);                         // u=0.5
  ok(chatDialog.classList.contains('show'), '淡出半程 .show 仍在');
  near(opacity(env), 0.7525, '淡出半程（t=0.5）opacity=0.7525（時間鏡像）');
  env.pump(700);                         // u=0.75
  near(opacity(env), 0.01 + 0.99 * (1 - 0.75 * 0.75), '淡出 t=0.75 → 0.01+0.99·(1−0.5625)');
  env.pump(800);                         // u=1 → 播完
  ok(api.taState().mode === null && api.taState().raf === 0, '淡出完成停止');
  ok(!chatDialog.classList.contains('show'), '淡出完成才移除 .show');
  ok(opacity(env) === '', '淡出完成清 inline opacity');
  ok(!chatDialog.classList.contains('ta-live'), '淡出完成移除 .ta-live');
  ok(api.getAnchor() === null, 'hideChat 清 chatAnchor');

  // 3b. 淡入途中 hideChat → 從現值 factor 倒帶（累加器語意，不是從 1 重算）。
  const env2 = makeEnv({ search: '', hash: '' });
  const api2 = env2.api;
  api2.showChat('S', 'x');
  env2.pump(0);
  env2.pump(100);                        // t=0.25 → factor 0.25
  near(opacity(env2), 0.01 + 0.99 * (2 * 0.25 - 0.25 * 0.25), '淡入 t=0.25 opacity=0.443125');
  api2.hideChat();
  ok(api2.taState().mode === 'out', '淡入途中 hideChat → mode out');
  ok(env2.chatDialog.classList.contains('show'), '淡出中 .show 維持');
  env2.pump(150);                        // hide 後 50ms：u=0.125，factor=0.25−0.125=0.125
  near(opacity(env2), 0.01 + 0.99 * (2 * 0.125 - 0.125 * 0.125), '倒帶自 0.25 起：50ms 後 factor=0.125');
  env2.pump(350);                        // u=0.625 ≥ f0=0.25 → 收
  ok(!env2.chatDialog.classList.contains('show'), '倒帶至 0 收 .show');
  ok(opacity(env2) === '', '倒帶收尾清 opacity');

  // 3c. 淡出途中 showChat → 視同新的 DialogBox 激活：ResetToBeginning，從 0.01 重淡入。
  const env3 = makeEnv({ search: '', hash: '' });
  const api3 = env3.api;
  api3.showChat('S', 'x');
  env3.pump(400);
  api3.hideChat();
  env3.pump(500);                        // 淡出 t=0.25 → factor 0.75
  near(opacity(env3), 0.01 + 0.99 * (2 * 0.75 - 0.75 * 0.75), '淡出進行中 0.938125');
  api3.showChat('S', 'y');               // 淡出中重現
  ok(api3.taState().mode === 'in', '淡出中 showChat → mode in（重頭淡入）');
  env3.pump(500);
  near(opacity(env3), 0.01, '重現第一幀從 0.01 起（ResetToBeginning 語意）');
  ok(env3.chatDialog.classList.contains('show'), '重現後 .show 維持');
  ok(api3.getAnchor() !== null, '重現重抓 chatAnchor（hideChat 清空過）');
  env3.pump(900);
  near(opacity(env3), 1, '重現淡入完成 opacity=1');

  // 3d. ta=0（CSS 退路）：rAF 完全不碰 opacity，.show 即時收（CSS transition 接手）。
  const env4 = makeEnv({ search: '?ta=0', hash: '' });
  const api4 = env4.api;
  ok(api4.TA_LIVE === false, 'ta=0 → TA_LIVE false');
  api4.showChat('S', 'x');
  ok(env4.chatDialog.classList.contains('show'), 'ta=0：showChat 仍加 .show');
  ok(env4.chatDialog.style.opacity === undefined || env4.chatDialog.style.opacity === '',
    'ta=0：不寫 inline opacity（CSS transition 接手）');
  env4.pump(100);
  ok(api4.taState().mode === null, 'ta=0：不啟動 rAF 淡入');
  api4.hideChat();
  ok(!env4.chatDialog.classList.contains('show'), 'ta=0：hideChat 即時移除 .show');
  ok(api4.taState().mode === null, 'ta=0：不啟動 rAF 淡出');
}

// ---- 4. 匯出安全（rAF 仍在跑；#chatDialog 在 body.recording 下 display:none）----
{
  // 4a. nextFrame = requestAnimationFrame（app.js），且匯出迴圈（exporting=true 之後）
  //     仍 await nextFrame() —— taRaf 是獨立 rAF 鏈，匯出時照樣推進（app.ticker 停了也不影響）。
  const nfLine = app.indexOf('const nextFrame = () => new Promise((r) => requestAnimationFrame(r));');
  ok(nfLine >= 0, 'app.js 應含 nextFrame=requestAnimationFrame（匯出逐幀推進依賴）');
  const expStart = app.indexOf('exporting = true;');
  ok(expStart >= 0, 'app.js 應含 exporting = true（匯出進入點）');
  const expEnd = app.indexOf('exporting = false;', expStart);
  ok(expEnd > expStart, 'app.js 應含 exporting = false（匯出收尾）');
  const expBody = app.slice(expStart, expEnd);
  ok(expBody.includes('await nextFrame()'), '匯出迴圈內應 await nextFrame()（rAF 在匯出時仍跑）');
  // 匯出時不能有新的 showChat／淡出：talk 路徑被 exporting 擋住。
  ok(/if \(!exporting/.test(app) || /exporting \|\|/.test(app) || /!exporting &&/.test(app),
    'app.js 應有 exporting 閘門擋住互動／talk（匯出中不會有新氣泡）');
  // 匯出氣泡走 canvas 直繪，不依賴 #chatDialog 的 opacity。
  ok(app.includes('function drawExportBalloon('), 'app.js 應含 drawExportBalloon（匯出氣泡 canvas 直繪）');

  // 4b. index.html：body.recording 規則必須把 #chatDialog display:none ——
  //     就算 hideChat 的淡出尚未收尾（.show 還在、inline opacity 殘留），錄製畫面也不會顯示它。
  const recLine = html.split('\n').find((l) => l.includes('body.recording') && l.includes('#chatDialog'));
  ok(!!recLine, 'index.html 應有 body.recording … #chatDialog 規則');
  ok(/display:\s*none\s*!important/.test(recLine), 'body.recording 下 #chatDialog 應 display:none !important');
}

// ---- 5. 既有斷言不動：taCurveAt 公式與 verdict 數值一致（抽樣對照）----
{
  const { api } = makeEnv({ search: '', hash: '' });
  // tweenalpha_verdict.json curve_interpolation.css_vs_game 的 game 值：
  //   t=0.25 → 0.443125、t=0.5 → 0.7525、t=0.75 → 0.938125
  near(api.taAlphaAt(api.TA_BALLOON_KEYS, FROM, TO, 0.25), 0.443125, 'verdict 對照 t=0.25 → 0.443125');
  near(api.taAlphaAt(api.TA_BALLOON_KEYS, FROM, TO, 0.5), 0.7525, 'verdict 對照 t=0.5 → 0.7525');
  near(api.taAlphaAt(api.TA_BALLOON_KEYS, FROM, TO, 0.75), 0.938125, 'verdict 對照 t=0.75 → 0.938125');
}

console.log(`tween_fade_test: ${pass} assertions passed`);
