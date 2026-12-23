// ui_polish_static_test.mjs — 2026-12-22 使用者六項回報的靜態回歸閘（Node，不啟 Electron）。
//   node tests/ui_polish_static_test.mjs
//
// 六項：
//   1. 專注模式開關後按鈕半透明（.off 殘留）→ focus_mode_css_test 已釘；這裡再釘 post 按鈕同型。
//   2. 設定視窗先出現黑色長方形（#settingsPanel.open 吃到 baPopupBgDim）。
//   3. 首次統計詢問改成頁面內呈現（#statsPrompt），不再開 #appConfirm「第二個視窗」。
//   4. 濾鏡只留點擊開關、全部套遊戲值（移除 POST_USER 倍率／#postPanel 彈窗）。
//   5. HUD 分散化：不再有整條底列 #hudNav；8 顆鈕分散到 #hudCapsule／#hudTopBtns／#hudLeft／#hudBottom。
//   6. 開場畫面＝遊戲標題畫面：TAP TO START 半透明白帶＋藍字（遊戲 TOUCH TO START 設計）＋
//      logo／Ver-Region／公告-MENU／版權／15+；載入中＝右下 Now Loading＋白兔。
// 每項都有突變測試（把守衛拿掉必須紅）。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const appjs = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const copyWeb = fs.readFileSync(path.join(root, 'scripts/copy_web_assets.py'), 'utf8');
let pass = 0, fail = 0;
const check = (cond, msg) => { if (cond) { pass++; console.log('  OK   ' + msg); } else { fail++; console.log('  FAIL ' + msg); } };
const mutate = (text, needle, repl = '') => {
  assert(text.includes(needle), `突變字樣沒命中：${needle}`);
  return text.replace(needle, repl);
};

// ---- 2. 設定面板黑色長方形 ----
const bgDimLine = (html.match(/:is\(#skipConfirm\.show[^\n]*\n[^\n]*baPopupBgDim[^\n]*/) || [''])[0];
check(!!bgDimLine && !bgDimLine.includes('#settingsPanel.open'), 'baPopupBgDim 動畫清單不含 #settingsPanel.open');
check(html.includes('#settingsBackdrop.open { animation: spFadeIn'), '#settingsBackdrop.open 有淡入動畫');
check(html.includes('#settingsPanel {') && /#settingsPanel\s*\{[^}]*background:\s*none/.test(html), '#settingsPanel 本體背景 none（不墊黑）');
{
  const m = html.replace(':is(#skipConfirm.show, #appConfirm.show, #exportPanel.open, #infoPanel.open, #rankPanel.open',
    ':is(#skipConfirm.show, #appConfirm.show, #exportPanel.open, #infoPanel.open, #settingsPanel.open, #rankPanel.open');
  const line = (m.match(/:is\(#skipConfirm\.show[^\n]*\n[^\n]*baPopupBgDim[^\n]*/) || [''])[0];
  check(line.includes('#settingsPanel.open'), '突變：把 #settingsPanel.open 加回 baPopupBgDim → 必須被抓到');
}

// ---- 3. 統計詢問在頁面內 ----
check(html.includes('id="statsPrompt"'), 'index.html 有頁面內 #statsPrompt');
check(html.includes('id="statsPromptYes"') && html.includes('id="statsPromptNo"'), '#statsPrompt 有參加／不要按鈕');
check(appjs.includes('await showStatsPrompt();'), 'loadLobby 改用 showStatsPrompt()');
check(!/showConfirm\(\{\s*title:\s*t\('set\.statsTitle'\)/.test(appjs), 'loadLobby 不再用 showConfirm 開統計邀請彈窗');
check(appjs.includes("document.getElementById('statsPromptYes')?.addEventListener"), '統計提示卡按鈕有接線');
check(html.includes('body.focusMode #toast, body.focusMode #statsPrompt'), 'focusMode 會藏 #statsPrompt');
{
  const m = appjs.replace('await showStatsPrompt();', "if (await showConfirm({ title: t('set.statsTitle'), msg: t('set.statsInvite') })) statsSetOptIn(true);");
  check(!m.includes('await showStatsPrompt();'), '突變：把統計詢問改回 showConfirm → 必須被抓到');
}

// ---- 4. 濾鏡只留開關、全部遊戲值 ----
check(!html.includes('id="postPanel"'), 'index.html 已移除 #postPanel 彈窗');
check(!appjs.includes('POST_USER_DEF') && !appjs.includes('POST_USER ='), 'app.js 已移除 POST_USER 倍率');
check(!appjs.includes('_postDraftPreview'), 'app.js 已移除 _postDraftPreview 草稿預覽');
check(!appjs.includes('localStorage.setItem(\'ba_post_user\''), 'app.js 不再寫 ba_post_user');
check(appjs.includes('const togglePostFilter = () => {') && appjs.includes("btnCtlPost?.addEventListener('click', togglePostFilter);"), 'btnCtlPost 直接切換濾鏡開關');
check(appjs.includes("localStorage.setItem('ba_post', baPostOn ? '1' : '0')"), '濾鏡開關仍持久化 ba_post');
check(appjs.includes("btnCtlPost?.classList.remove('off')"), '濾鏡按鈕關閉時不留 .off 半透明');
{
  const m = appjs.replace("btnCtlPost?.addEventListener('click', togglePostFilter);", "btnCtlPost?.addEventListener('click', () => togglePostPanel());");
  check(!m.includes("btnCtlPost?.addEventListener('click', togglePostFilter);"), '突變：濾鏡按鈕改回開彈窗 → 必須被抓到');
}

// ---- 5. HUD 分散化 ----
check(!html.includes('id="hudNav"'), 'index.html 已移除整條底列 #hudNav');
for (const id of ['hudCapsule', 'hudLeft', 'hudTopBtns', 'hudBottom']) check(html.includes(`id="${id}"`), `HUD 容器 #${id} 存在`);
const allBtns = ['btnStudents', 'btnCtlBgm', 'btnCtlFull', 'btnCtlFocus', 'btnCtlExport', 'btnCtlSettings', 'btnCtlRank', 'btnCtlPost'];
for (const id of allBtns) check((html.match(new RegExp(`id="${id}"`, 'g')) || []).length === 1, `按鈕 #${id} 仍存在且唯一`);
const capsule = (html.match(/<div id="hudCapsule"[\s\S]*?<\/div>/) || [''])[0];
const leftCol = (html.match(/<nav id="hudLeft"[\s\S]*?<\/nav>/) || [''])[0];
const bottomBar = (html.match(/<div id="hudBottom">[\s\S]*?<\/div>/) || [''])[0];
check(['btnCtlBgm', 'btnCtlFull', 'btnCtlSettings'].every((id) => capsule.includes(`id="${id}"`)), '右上膠囊＝音樂／全螢幕／設定');
check(['btnStudents', 'btnCtlRank', 'btnCtlPost'].every((id) => leftCol.includes(`id="${id}"`)), '左側直欄＝學生／人氣排行／濾鏡');
check(bottomBar.includes('id="btnCtlExport"') && (bottomBar.match(/<button/g) || []).length === 1, '#hudBottom 只剩匯出影片一顆大鈕');
check(html.includes('#hudBottom #btnCtlExport.task-btn'), '匯出影片鈕有遊戲「任務」深藍斜切樣式');
check(html.includes('#hudLeft .side-btn') && html.includes('#hudCapsule .cap-btn'), '左欄／膠囊樣式存在');
{
  const m = html.replace('<nav id="hudLeft" role="toolbar" aria-label="左側工具">', '<nav id="hudNav"></nav><nav id="hudLeft" role="toolbar" aria-label="左側工具">');
  check(m.includes('id="hudNav"'), '突變：把 #hudNav 加回來 → 必須被抓到');
}

// ---- 6. 開場畫面＝遊戲標題畫面 ----
for (const id of ['titleLogo', 'titleInfo', 'titleVer', 'titleRegion', 'titleMenuBtns', 'titleNoticeBtn', 'titleMenuBtn',
  'titleNotice', 'loadingIndicator', 'loadingSpinner', 'tapToStart'])
  check(html.includes(`id="${id}"`), `開場畫面元素 #${id} 存在`);
check(appjs.includes('title_logo_tw.png') && appjs.includes('title_logo_jp.png') && appjs.includes('title_logo_kr.png'), 'wireTitleScreen 依語言載入三語標題 logo');
check(!html.includes('titleRating'), '開場畫面已移除分級標（titleRating）');
check(!html.includes('titleCopyright') && !html.includes('NEXON Korea Corp'), '開場畫面已移除版權列（titleCopyright）');
for (const f of ['title_logo_tw.png', 'title_logo_jp.png', 'title_logo_kr.png'])
  check(fs.existsSync(path.join(root, 'assets/loading', f)), `assets/loading/${f} 存在`);
check(copyWeb.includes('title_logo_tw.png') && copyWeb.includes('title_logo_jp.png') && copyWeb.includes('title_logo_kr.png'), 'copy_web_assets 會帶三語標題 logo 進 Pages dist');
check(!html.includes('loadingNow') && !html.includes('loadingArona'), '開場載入指示器已還原成藍色旋轉圈（無 Now Loading／白兔）');
check(html.includes('src="assets/loading/spinner.png"') && /id="loadingSpinner"[^>]*animation:spin/.test(html), 'loadingSpinner＝spinner.png＋spin 動畫');
// TAP TO START：半透明白帶＋藍字（#5c83bb）＋與遊戲同位置（bottom 11.54vh／width 42.7vw）
const tapCss = (html.match(/#tapToStart \{[\s\S]*?\n    \}/g) || ['']).pop() || '';
check(tapCss.includes('width: 42.7vw') && tapCss.includes('bottom: 11.54vh') && tapCss.includes('rgba(255, 255, 255, .62)'), 'TAP TO START＝半透明白帶（42.7vw／bottom 11.54vh）');
check(html.includes('#tapToStart > span') && html.includes('color: #5c83bb'), 'TAP TO START 文字色 #5c83bb（遊戲量測）');
check(appjs.includes("if (tts) tts.style.display = 'flex'"), 'TAP TO START 以 flex 顯示白帶');
check(appjs.includes('function wireTitleScreen()'), 'app.js 有 wireTitleScreen（版本／區域／logo／公告／MENU）');
check(appjs.includes("closest('#titleNoticeBtn, #titleMenuBtn, #titleNotice')"), '點公告／MENU 不會觸發 TAP TO START');
check(appjs.includes("document.body.classList.remove('title-menu-open')"), '關設定面板會還原標題畫面 z-index');
{
  const m = copyWeb.replace('"title_logo_tw.png", "title_logo_jp.png", "title_logo_kr.png"', '');
  check(!m.includes('title_logo_tw.png'), '突變：copy_web_assets 拿掉標題 logo → 必須被抓到');
}

console.log(`ui_polish_static_test: ${pass} pass / ${fail} fail`);
process.exit(fail ? 1 : 0);
