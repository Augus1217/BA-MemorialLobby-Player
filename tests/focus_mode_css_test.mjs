// focus_mode_css_test.mjs — 專注模式「只留角色＋場景＋粒子＋對話氣泡」的靜態回歸閘（Node，不啟 Electron）。
//   node tests/focus_mode_css_test.mjs
//
// 2026-12-22：UI 2.0 把底部導覽列搬成 body 直屬的 #hudBottom（不再是 #hud 的子樹），而 focusMode／
// recording／wallpaperMode 三個隱藏清單還只寫舊的 #hud／#btnStudents → 進專注模式整條底列仍看得到
// （真 Electron 行為探針＝tests/focus_mode_probe_main.js）。這支釘住：
//   A. index.html 的 body.focusMode 隱藏清單包含所有播放器 UI（含 #hudBottom、#toast、#statsPrompt、各彈窗），
//      且不得誤藏對話氣泡 #chatDialog／canvas／黑邊。
//   B. body.recording／body.wallpaperMode 也要有 #hudBottom（同型漏清單）。
//   C. renderer/app.js：showToast 在專注模式早退；toggleFocusMode 進入時呼叫 closeFocusLeaks，
//      後者收掉 preview／sidePanel／settingsPanel／infoPanel／rankPanel／volPanel／
//      exportPanel／skipConfirm／statsPrompt／toast；且關閉時不可留 .off（按鈕半透明回歸）。
//   D. 突變測試：把上面任一守衛拿掉（記憶體內）→ 本測試的檢查必須紅。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const appjs = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
let pass = 0, fail = 0;
const check = (cond, msg) => { if (cond) { pass++; console.log('  OK   ' + msg); } else { fail++; console.log('  FAIL ' + msg); } };

// ---- A. focusMode 隱藏清單 ----
const FOCUS_REQUIRED = ['hud', 'hudBottom', 'btnStudents', 'sidePanel', 'exportPanel', 'settingsPanel',
  'settingsBackdrop', 'skipConfirm', 'infoPanel', 'previewBar', 'rankPanel', 'volPanel',
  'spHelpPop', 'spFilterPop', 'toast', 'statsPrompt'];
const FOCUS_KEEP = ['chatDialog', 'app', 'lbTop', 'lbBottom', 'whiteflash', 'fade', 'appConfirm', 'err', 'loadingScreen', 'rotateHint'];

function focusRule(text) {
  const m = /body\.focusMode[^{}]*\{[^{}]*\}/g.exec(text) || [];
  return m[0] || '';
}
function idsOf(ruleText, sel) {
  const out = new Set();
  const re = new RegExp(`body\\.${sel}\\s+#([A-Za-z0-9_-]+)`, 'g');
  let m;
  while ((m = re.exec(ruleText))) out.add(m[1]);
  return out;
}
function bodyRule(text, sel) {
  const m = new RegExp(`body\\.${sel}[^{}]*\\{[^{}]*\\}`).exec(text) || [];
  return m[0] || '';
}
function auditFocus(text) {
  const rule = focusRule(text);
  const ids = idsOf(rule, 'focusMode');
  const missing = FOCUS_REQUIRED.filter((id) => !ids.has(id));
  const wrong = FOCUS_KEEP.filter((id) => ids.has(id));
  return { rule, ids, ok: !!rule && rule.includes('display: none !important') && missing.length === 0 && wrong.length === 0, missing, wrong };
}

const a = auditFocus(html);
check(!!a.rule, 'index.html 有 body.focusMode 隱藏規則');
check(a.rule.includes('display: none !important'), 'focusMode 規則是 display: none !important');
check(a.missing.length === 0, `focusMode 隱藏清單不得漏任何播放器 UI（漏=${a.missing.join(',') || '無'}）`);
check(a.wrong.length === 0, `focusMode 不得誤藏保留元素（誤藏=${a.wrong.join(',') || '無'}）`);

// ---- B. recording／wallpaperMode 同型清單 ----
const rec = idsOf(bodyRule(html, 'recording'), 'recording');
const wp = idsOf(bodyRule(html, 'wallpaperMode'), 'wallpaperMode');
check(rec.has('hudBottom'), 'body.recording 隱藏清單含 #hudBottom');
check(wp.has('hudBottom'), 'body.wallpaperMode 隱藏清單含 #hudBottom');

// ---- C. app.js：showToast 早退＋toggleFocusMode closeFocusLeaks＋關閉不留 .off ----
function extractFn(src, marker) {
  const i = src.indexOf(marker);
  if (i < 0) return '';
  return src.slice(i, i + 1600);
}
const toastFn = extractFn(appjs, 'function showToast(msg) {');
const toastGuard = "if (document.body.classList.contains('focusMode')) return;";
check(toastFn.includes(toastGuard), 'showToast 在 focusMode 早退（不顯示、退出後也不補放）');

const tf = extractFn(appjs, 'const closeFocusLeaks = () => {');
const tfGuard = 'if (on) closeFocusLeaks();';
check(tf.includes('const closeFocusLeaks = () => {'), 'app.js 有 closeFocusLeaks');
check(tf.includes(tfGuard), 'toggleFocusMode 進入時呼叫 closeFocusLeaks');
const CLOSE_TOKENS = ['stopPreview()', 'toggleSidebar(false)', 'toggleSettingsPanel(false)', 'toggleInfoPanel(false)',
  'toggleRankPanel(false)', 'toggleVolPanel(false)', 'closeExportPanel()', 'closeSkipConfirm()', 'closeStatsPrompt(false)', 'toastEl'];
const missingClose = CLOSE_TOKENS.filter((t) => !tf.includes(t));
check(missingClose.length === 0, `closeFocusLeaks 收掉所有開著的彈窗／提示（漏=${missingClose.join(',') || '無'}）`);

const focusOff = appjs.includes("btnCtlFocus?.classList.remove('off')");
const focusOldOff = appjs.includes("btnCtlFocus?.classList.toggle('off', !on)");
check(focusOff && !focusOldOff, 'toggleFocusMode 關閉時移除 .off（不再把預設狀態變半透明）');

// ---- D. 突變測試：守衛拿掉必須紅 ----
function mutateRemove(text, needle) {
  assert(text.includes(needle), `突變字樣沒命中：${needle}`);
  return text.replace(needle, '');
}
// D1: focusMode 清單拿掉 #hudBottom
{
  const m = mutateRemove(html, 'body.focusMode #hudBottom, ');
  const r = auditFocus(m);
  check(!r.ok && r.missing.includes('hudBottom'), '突變：focusMode 清單拿掉 #hudBottom → 必須被抓到');
}
// D2: focusMode 清單拿掉 #toast
{
  const m = mutateRemove(html, ', body.focusMode #toast');
  const r = auditFocus(m);
  check(!r.ok && r.missing.includes('toast'), '突變：focusMode 清單拿掉 #toast → 必須被抓到');
}
// D3: focusMode 清單誤加 #chatDialog
{
  const m = html.replace('body.focusMode #hud, ', 'body.focusMode #hud, body.focusMode #chatDialog, ');
  const r = auditFocus(m);
  check(!r.ok && r.wrong.includes('chatDialog'), '突變：focusMode 清單誤藏 #chatDialog → 必須被抓到');
}
// D4: recording 清單拿掉 #hudBottom
{
  const m = mutateRemove(html, 'body.recording #hudBottom, ');
  const r = idsOf(bodyRule(m, 'recording'), 'recording');
  check(!r.has('hudBottom'), '突變：recording 清單拿掉 #hudBottom → 必須被抓到');
}
// D5: wallpaperMode 清單拿掉 #hudBottom
{
  const m = mutateRemove(html, 'body.wallpaperMode #hudBottom, ');
  const r = idsOf(bodyRule(m, 'wallpaperMode'), 'wallpaperMode');
  check(!r.has('hudBottom'), '突變：wallpaperMode 清單拿掉 #hudBottom → 必須被抓到');
}
// D6: showToast 早退拿掉
{
  const m = toastFn.replace(toastGuard, '');
  check(!m.includes(toastGuard), '突變：showToast 拿掉 focusMode 早退 → 必須被抓到');
}
// D7: toggleFocusMode 不呼叫 closeFocusLeaks
{
  const m = tf.replace(tfGuard, '');
  check(!m.includes(tfGuard), '突變：toggleFocusMode 拿掉 closeFocusLeaks 呼叫 → 必須被抓到');
}
// D8: focusMode 清單拿掉 #statsPrompt
{
  const m = mutateRemove(html, ', body.focusMode #statsPrompt');
  const r = auditFocus(m);
  check(!r.ok && r.missing.includes('statsPrompt'), '突變：focusMode 清單拿掉 #statsPrompt → 必須被抓到');
}
// D9: toggleFocusMode 又把 .off 加回來
{
  const m = appjs.replace("btnCtlFocus?.classList.remove('off');", "btnCtlFocus?.classList.toggle('off', !on);");
  check(!m.includes("btnCtlFocus?.classList.remove('off')"), '突變：toggleFocusMode 關閉時加回 .off → 必須被抓到');
}

console.log(`focus_mode_css_test: ${pass} pass / ${fail} fail`);
process.exit(fail ? 1 : 0);
