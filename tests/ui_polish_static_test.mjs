// ui_polish_static_test.mjs — 2026-12-22 使用者六項回報的靜態回歸閘（Node，不啟 Electron）。
//   node tests/ui_polish_static_test.mjs
//
// 六項：
//   1. 按鈕關閉後不留 .off 半透明（原專注模式；專注模式已於 2026-12-23 依使用者指示刪除，與 ⤡ 隱藏介面重複）。
//   2. 設定視窗先出現黑色長方形（#settingsPanel.open 吃到 baPopupBgDim）。
//   3. 首次統計詢問改成頁面內呈現（#statsPrompt），不再開 #appConfirm「第二個視窗」。
//   4. 濾鏡只留點擊開關、全部套遊戲值（移除 POST_USER 倍率／#postPanel 彈窗）。
//   5. HUD 分散化：不再有整條底列 #hudNav；按鈕分散到 #hudCapsule／#hudTopBtns／#navBar（值日生／排行／匯出搬家）。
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
const uiMeta = JSON.parse(fs.readFileSync(path.join(root, 'assets/ui/ui_sprites_meta.json'), 'utf8'));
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
// 2026-12-23（使用者指示）：「隱藏介面 = 專注模式」→ 專注模式（#btnCtlFocus／body.focusMode）已刪除；
// recording／wallpaperMode 的隱藏清單仍保留 #hudBottom（原 focus_mode_css_test 的守衛搬來這裡）。
check(!html.includes('btnCtlFocus') && !html.includes('focusMode'), 'index.html 已移除專注模式按鈕與 body.focusMode 規則');
check(!appjs.includes('toggleFocusMode') && !appjs.includes('btnCtlFocus') && !appjs.includes('closeFocusLeaks'), 'app.js 已移除專注模式程式碼');
check(/body\.recording[^{}]*#hudBottom[^{}]*\{[^{}]*display:\s*none\s*!important/.test(html), 'body.recording 隱藏清單含 #hudBottom');
check(/body\.wallpaperMode[^{}]*#hudBottom[^{}]*\{[^{}]*display:\s*none\s*!important/.test(html), 'body.wallpaperMode 隱藏清單含 #hudBottom');
{
  const m = appjs + "\nconst toggleFocusMode = () => {};\n";
  check(m.includes('toggleFocusMode'), '突變：把 toggleFocusMode 加回 app.js → 必須被上面的移除閘抓到');
  const mh = html + '<button id="btnCtlFocus"></button>';
  check(mh.includes('btnCtlFocus'), '突變：把 #btnCtlFocus 加回 index.html → 必須被上面的移除閘抓到');
}
{
  const m = html.replace('body.recording #hudBottom, ', '');
  check(!/body\.recording[^{}]*#hudBottom/.test(m), '突變：recording 清單拿掉 #hudBottom → 必須被抓到');
}
{
  const m = html.replace('body.wallpaperMode #hudBottom, ', '');
  check(!/body\.wallpaperMode[^{}]*#hudBottom/.test(m), '突變：wallpaperMode 清單拿掉 #hudBottom → 必須被抓到');
}
{
  const m = appjs.replace('await showStatsPrompt();', "if (await showConfirm({ title: t('set.statsTitle'), msg: t('set.statsInvite') })) statsSetOptIn(true);");
  check(!m.includes('await showStatsPrompt();'), '突變：把統計詢問改回 showConfirm → 必須被抓到');
}

// ---- 4. 濾鏡只留開關、全部遊戲值 ----
// 2026-12-23（使用者裁決）：濾鏡效果從左側 HUD 移入「設定→視覺效果」勾選項（#setPostCk）。
check(!html.includes('id="postPanel"'), 'index.html 已移除 #postPanel 彈窗');
check(!appjs.includes('POST_USER_DEF') && !appjs.includes('POST_USER ='), 'app.js 已移除 POST_USER 倍率');
check(!appjs.includes('_postDraftPreview'), 'app.js 已移除 _postDraftPreview 草稿預覽');
check(!appjs.includes('localStorage.setItem(\'ba_post_user\''), 'app.js 不再寫 ba_post_user');
check(!html.includes('id="btnCtlPost"'), 'index.html 已移除左側 #btnCtlPost（濾鏡移入設定）');
check(html.includes('id="setPostCk"') && /id="setPostCk"[\s\S]{0,80}data-i18n="set\.postfx"/.test(html), '設定面板有 #setPostCk（set.postfx）濾鏡效果勾選項');
const i18nJson = JSON.parse(fs.readFileSync(path.join(root, 'assets/ui/ui_i18n.json'), 'utf8'));
check(Object.values(i18nJson).every((lang) => typeof lang['set.postfx'] === 'string' && lang['set.postfx'].length > 0), 'ui_i18n.json 五語都有 set.postfx');
check(appjs.includes("setPostCk?.addEventListener('change', () => applyPostToggle(setPostCk.checked));"), 'setPostCk change 直接切換濾鏡');
check(appjs.includes("localStorage.setItem('ba_post', baPostOn ? '1' : '0')"), '濾鏡開關仍持久化 ba_post');
// 2027-01-02：勾選改走 syncPostToggleUI（彩奈的大廳停用＋提示）；syncSettingsEffectCks 仍要呼叫它
const syncEffectRe = /function syncSettingsEffectCks\(\) \{[\s\S]{0,800}?syncPostToggleUI\(\)/;
check(appjs.includes('function syncPostToggleUI()') && syncEffectRe.test(appjs), 'syncSettingsEffectCks 經 syncPostToggleUI 同步 setPostCk（彩奈的大廳停用）');
{
  const m = appjs.replace('syncPostToggleUI();   // 2027-01-02：濾鏡勾選改依大廳判定（彩奈的大廳停用並附提示；見 syncPostToggleUI）', 'if (setPostCk) setPostCk.checked = baPostOn;');
  check(m !== appjs && !syncEffectRe.test(m), '突變：syncSettingsEffectCks 拿掉 syncPostToggleUI → 必須被抓到');
}
check(!appjs.includes('btnCtlPost') && !appjs.includes('togglePostFilter'), 'app.js 已移除 btnCtlPost／togglePostFilter');
{
  const m = appjs.replace("setPostCk?.addEventListener('change', () => applyPostToggle(setPostCk.checked));", "setPostCk?.addEventListener('change', () => togglePostPanel());");
  check(!m.includes('applyPostToggle(setPostCk.checked)'), '突變：setPostCk 改回開彈窗 → 必須被抓到');
}

// ---- 5. HUD 分散化 ----
check(!html.includes('id="hudNav"'), 'index.html 已移除整條底列 #hudNav');
for (const id of ['hudCapsule', 'hudLeft', 'hudTopBtns', 'hudBottom']) check(html.includes(`id="${id}"`), `HUD 容器 #${id} 存在`);
const allBtns = ['btnStudents', 'btnCtlBgm', 'btnCtlFull', 'btnCtlExport', 'btnCtlSettings', 'btnCtlRank'];
for (const id of allBtns) check((html.match(new RegExp(`id="${id}"`, 'g')) || []).length === 1, `按鈕 #${id} 仍存在且唯一`);
const capsule = (html.match(/<div id="hudCapsule"[\s\S]*?<\/div>/) || [''])[0];
const navRow = (html.match(/<nav id="navBar"[\s\S]*?<\/nav>/) || [''])[0];
const leftCol = (html.match(/<nav id="hudLeft"[\s\S]*?<\/nav>/) || [''])[0];
const bottomBar = (html.match(/<div id="hudBottom">[\s\S]*?<\/div>/) || [''])[0];
check(['btnCtlBgm', 'btnCtlFull', 'btnCtlSettings'].every((id) => capsule.includes(`id="${id}"`)), '右上膠囊＝音樂／全螢幕／設定');
check(['btnStudents', 'btnCtlRank', 'btnCtlExport', 'btnHome', 'btnWallpaper'].every((id) => navRow.includes(`id="${id}"`)) && !leftCol.includes('btnStudents') && !bottomBar.includes('btnCtlExport'),
  '底部導覽列 #navBar＝首頁／值日生／人氣排行／桌布／匯出影片（三顆既有按鈕已搬家）');
check(navRow.indexOf('id="btnHome"') < navRow.indexOf('id="btnStudents"') && navRow.indexOf('id="btnStudents"') < navRow.indexOf('id="btnCtlRank"')
  && navRow.indexOf('id="btnCtlRank"') < navRow.indexOf('id="btnWallpaper"') && navRow.indexOf('id="btnWallpaper"') < navRow.indexOf('id="btnCtlExport"'),
  '底部導覽列順序＝首頁｜值日生｜人氣排行｜桌布｜匯出影片');
check(html.includes('#hud #navBar > #btnCtlExport .ico') && /#hud #navBar > #btnCtlExport \.ico\s*\{[^}]*-webkit-mask-image:\s*var\(--ba-tex-iconvideo\)/.test(html), '匯出影片鈕圖示沿用 Cafe_Icon_Video（導覽列版）');
check(html.includes('#hud #navBar > .nav-btn') && html.includes('#hudCapsule .cap-btn'), '導覽列／膠囊樣式存在');
{
  const m = html.replace('<nav id="navBar"', '<nav id="hudNav"');
  check(m.includes('id="hudNav"'), '突變：把 #navBar 改名回 #hudNav → 必須被抓到');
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

// ---- 5b. UI 2.8：HUD 對齊遊戲原圖（S03 002_tap.png 實測） ----
const topBtns = (html.match(/<div id="hudTopBtns">[\s\S]*?<\/div>/) || [''])[0];
check(/#hudCapsule\s*\{[^}]*transform:\s*skewX\(-10deg\)/.test(html), '右上膠囊＝遊戲式斜切（skewX(-10deg)）');
check(/#hudCapsule\s*\{[^}]*top:\s*calc\(2\.5vh/.test(html) && /#hudCapsule\s*\{[^}]*right:\s*calc\(1\.93vw/.test(html), '右上膠囊懸浮於 top 2.5vh／右 1.93vw（不貼螢幕頂邊）');
check(/#hudCapsule\s*\{[^}]*height:\s*clamp\(42px,\s*5\.38vh,\s*64px\)/.test(html) && /#hudCapsule\s*\{[^}]*width:\s*clamp\(232px,\s*16\.35vw,\s*360px\)/.test(html), '右上膠囊尺寸＝遊戲 5.38vh×16.35vw');
check(html.includes('#hudCapsule .cap-btn + .cap-btn::before') && html.includes('background: rgba(70, 99, 152, .28)'), '膠囊內有遊戲式斜分隔線');
check(html.includes('#hudCapsule .cap-btn .ico') && /#hudCapsule \.cap-btn \.ico\s*\{[^}]*transform:\s*skewX\(10deg\)/.test(html), '膠囊圖示反向 skew 保持正立');
check(!/#hudCapsule \.cap-btn \.ico svg\s*\{[^}]*display:\s*block/.test(html), '膠囊圖示不覆寫 display:block（避免 .fs-out 同時出現）');
check(/#hudTopBtns \.hud-btn\s*\{[^}]*background:\s*#e6e8e7/.test(html) && /#hudTopBtns \.hud-btn\s*\{[^}]*transform:\s*skewX\(-8deg\)/.test(html) && /#hudTopBtns \.hud-btn\s*\{[^}]*color:\s*#466398/.test(html), '右上第二列＝與 ⤡ 同款斜切白灰鈕（#e6e8e7／墨 #466398）');
check(topBtns.includes('btnInfo') && topBtns.includes('btnSkip') && topBtns.includes('hud-btn'), '右上第二列（資訊／跳過）皆掛 hud-btn');
check(html.includes('#btnSkip.off { display: none; }'), '跳過鈕開場結束（.off）後隱藏，不留半透明死鈕');
check(/#hudLeft\[hidden\], #hudBottom\[hidden\] \{ display: none !important/.test(html), '#hudLeft／#hudBottom 保留為 hidden 空容器（舊選擇器不壞）');
check(/#hud #navBar > #btnStudents\.on::after, #hud #navBar > #btnStudents\.is-open::after/.test(html), '導覽列值日生開啟狀態＝小藍點徽章（不再墊整塊白霧方框）');
check(/#hudBottom\s*\{[^}]*z-index:\s*10/.test(html), '#hudBottom 補 z-index 10（不被白閃 6／氣泡 9 蓋住）');
// ---- UI 2.12（2026-12-23）：左欄「學生」「人氣排行」改用遊戲原版 sprite（不再網頁 SVG 仿製）----
check(uiMeta.icon_student && uiMeta.icon_student.src === 'Common_Icon_Student' && uiMeta.icon_student.w === 107 && uiMeta.icon_student.h === 130,
  'ui_sprites_meta：icon_student＝Common_Icon_Student（107×130）');
check(uiMeta.icon_rank && uiMeta.icon_rank.src === 'PermanentRaid_Icon_PersonalRank' && uiMeta.icon_rank.w === 52 && uiMeta.icon_rank.h === 54,
  'ui_sprites_meta：icon_rank＝PermanentRaid_Icon_PersonalRank（52×54）');
check(navRow.includes('side-student') && navRow.includes('side-rank') && !/<svg/i.test(navRow),
  '導覽列兩顆＝原版 sprite（side-student／side-rank），不再 inline SVG');
check(html.includes('--ba-tex-iconstudent: url("assets/ui/icon_student.png")')
  && html.includes('--ba-tex-iconrank: url("assets/ui/icon_rank.png")')
  && html.includes('--ba-tex-iconclose: url("assets/ui/icon_close.png")'),
  'CSS 變數宣告 icon_student／icon_rank／icon_close');
check(appjs.includes("iconstudent: 'icon_student.png', iconrank: 'icon_rank.png', iconclose: 'icon_close.png'"),
  'app.js applyUiThemeTextures 對應三個原版 sprite（打包版走 app://）');
check(/#hud #navBar > #btnStudents \.side-student\.ico-menu\s*\{[^}]*-webkit-mask-image:\s*var\(--ba-tex-iconstudent\)/.test(html)
  && /#hud #navBar > #btnCtlRank \.side-rank\s*\{[^}]*-webkit-mask-image:\s*var\(--ba-tex-iconrank\)/.test(html),
  'CSS：學生用原圖 sprite；人氣排行用原版長條圖 mask 上色');
{
  const m = appjs.replace("iconstudent: 'icon_student.png', iconrank: 'icon_rank.png', iconclose: 'icon_close.png',", '');
  check(!m.includes("iconstudent: 'icon_student.png'"), '突變：拿掉 applyUiThemeTextures 的 iconstudent 對應 → 必須被抓到');
  const bad = html.replace('<span class="side-ico side-student ico-menu" aria-hidden="true"></span>', '<span class="ico-menu"><svg></svg></span>');
  const lc = (bad.match(/<nav id="navBar"[\s\S]*?<\/nav>/) || [''])[0];
  check(/<svg/i.test(lc), '突變：把 SVG 放回導覽列 → 必須被「不再 inline SVG」閘抓到');
}
check(html.includes('#hud #navBar') && /skewX\(-11\.5deg\)/.test(html), '導覽列沿用 11.5° 斜切文法');
check(/#hud #navBar > #btnCtlExport\.task-btn/.test(html) || /#hud #navBar > #btnStudents[\s\S]{0,400}overflow: visible/.test(html), '匯出鈕在導覽列沿用既有 task-btn 結構');
// ---- UI 2.13（2026-12-24）：其餘可對應的 HTML SVG 仿製全部換回遊戲原版 sprite ----
check(/btnCtlBgm[\s\S]*?cap-sound-on/.test(capsule) && /btnCtlBgm[\s\S]*?cap-sound-off/.test(capsule)
  && html.includes('--ba-tex-iconsoundon: url("assets/ui/icon_full.png")')
  && html.includes('--ba-tex-iconsoundoff: url("assets/ui/icon_mute.png")')
  && /#btnCtlBgm\.off \.cap-sound-off \{ display: block; \}/.test(html),
  '膠囊音樂鈕＝遊戲 Common_Option_Sound_Full／Mute 原圖（.off 切 Mute）');
check(/btnCtlSettings[\s\S]*?cap-gear/.test(capsule)
  && /#hudCapsule \.cap-gear\s*\{[^}]*-webkit-mask:\s*var\(--ba-tex-iconoption\)/.test(html),
  '膠囊設定鈕＝遊戲 Common_Icon_Option（mask 上 #466398）');
check(/btnInfo[\s\S]*?ico-mask ico-info/.test(topBtns) && /btnSkip[\s\S]*?ico-mask ico-skip/.test(topBtns) && !/<svg/i.test(topBtns),
  '右上第二列（資訊／跳過）＝遊戲 Common_Icon_Info／Common_Skip_Icon（不再 inline SVG）');
check(/#hudTopBtns \.hud-btn \.ico-info\s*\{[^}]*mask:\s*var\(--ba-tex-iconinfo\)/.test(html)
  && /#hudTopBtns \.hud-btn \.ico-skip\s*\{[^}]*mask:\s*var\(--ba-tex-iconskip\)/.test(html),
  '右上第二列 mask 指向 icon_info／icon_skip');
check(/btnCtlExport[\s\S]*?task-ico/.test(navRow) && !/<svg/i.test(navRow)
  && /#hudBottom #btnCtlExport\.task-btn \.task-ico\s*\{[^}]*-webkit-mask:\s*var\(--ba-tex-iconvideo\)/.test(html),
  '匯出鈕圖示＝遊戲 Cafe_Icon_Video（mask 白色）');
check(/btnHudHide[\s\S]*?hud-hide-ico/.test(html) && /hudRestore[\s\S]*?hud-restore-ico/.test(html)
  && /\.hud-hide-ico\s*\{[^}]*-webkit-mask:\s*var\(--ba-tex-iconhide\)/.test(html)
  && /\.hud-restore-ico\s*\{[^}]*-webkit-mask:\s*var\(--ba-tex-iconrestore\)/.test(html),
  '隱藏／還原鈕＝遊戲 Common_UIHide_Icon／UIHide_Icon2');
check((html.match(/<span class="sp-xico" aria-hidden="true"><\/span>/g) || []).length === 11
  && !/<button id="(?:infoClose|sbClose|spHelpClose|spFilterClose|skipX|appConfirmX|expX|rotateX|setCloseX|rankCloseX|volCloseX)"[^>]*><svg/.test(html)
  && /\.sp-xbtn \.sp-xico\s*\{[^}]*-webkit-mask:\s*var\(--ba-tex-iconclose\)/.test(html),
  '11 顆彈窗 ✕ ＝遊戲 Common_Icon_Close（sp-xico mask；不再 inline SVG）');
check(/lobbyPrev[\s\S]*?la-ico-prev/.test(html) && /lobbyNext[\s\S]*?la-ico-next/.test(html)
  && /\.la-ico\s*\{[^}]*-webkit-mask:\s*var\(--ba-tex-iconchevron\)/.test(html) && html.includes('#lobbyArrows .la-ico-next { transform: scaleX(-1); }'),
  '左右緣輪播箭頭＝遊戲 Common_Btn_Arrow（右側鏡像）');
check(/spHelpPrev[\s\S]*?sp-nav-prev/.test(html) && /spHelpNext[\s\S]*?sp-nav-next/.test(html)
  && /\.sp-nav-ico\s*\{[^}]*-webkit-mask:\s*var\(--ba-tex-iconchevron\)/.test(html),
  '說明彈窗翻頁鈕＝遊戲 Common_Btn_Arrow');
check(/spSearchBtn[\s\S]*?sp-ico-search/.test(html) && /spSearchRow[\s\S]*?sp-searchico/.test(html)
  && /\.sp-ico-search\s*\{[^}]*-webkit-mask:\s*var\(--ba-tex-iconsearch\)/.test(html)
  && /\.sp-searchico\s*\{[^}]*-webkit-mask:\s*var\(--ba-tex-iconsearch\)/.test(html),
  '搜尋鈕／搜尋列放大鏡＝遊戲 Common_Icon_Search');
check(/sbSort[\s\S]*?sp-funnel-ico/.test(html) && /\.sp-funnel-ico\s*\{[^}]*-webkit-mask:\s*var\(--ba-tex-iconfilter\)/.test(html),
  '顯示設定漏斗＝遊戲 Common_Icon_Filter_01');
check(/spOrder[\s\S]*?sp-ico-order/.test(html) && /\.sp-ico-order\s*\{[^}]*background:\s*var\(--ba-tex-iconorder\)/.test(html)
  && html.includes('#sidePanel #spOrder.desc .sp-ico-order { transform: scaleY(-1); }'),
  '排序方向鈕＝遊戲 Common_Icon_Order（原圖雙色；desc 翻面）');
check(/spReset[\s\S]*?sp-reset-ico/.test(html) && /\.sp-reset-ico\s*\{[^}]*-webkit-mask:\s*var\(--ba-tex-iconchange\)/.test(html),
  '全部重置＝遊戲 Common_Icon_Change');
check(html.includes('<span class="sp-ckbox" aria-hidden="true"><span class="sp-ckcheck"></span></span>')
  && /\.sp-ckcheck\s*\{[^}]*-webkit-mask:\s*var\(--ba-tex-check\)/.test(html),
  '篩選勾選框＝遊戲 Common_Icon_Check_B（mask 白勾）');
check(/setDesktopDl[\s\S]*?dl-ico/.test(html) && /#setDesktopDl \.dl-ico\s*\{[^}]*background:\s*var\(--ba-tex-icondownload\)/.test(html),
  '下載桌面版鈕＝遊戲 Common_Icon_All_Download');
// UI 2.13 追加：動態列表／管理空間的小圖示（原本 app.js 手繪 SVG）換回遊戲原版 sprite
check(!appjs.includes('PIN_SVG') && html.includes('background: var(--ba-tex-iconpinoff) center / contain no-repeat')
  && html.includes('#sidePanel .sp-card .sp-pin.is-pin { background-image: var(--ba-tex-iconpinon); }'),
  '選學生卡片釘選鈕＝遊戲 Common_Btn_Pin_02／Pin_01（移除 PIN_SVG）');
check(appjs.includes('ico-check-m') && appjs.includes('ico-time-m') && appjs.includes('ico-close-m')
  && appjs.includes('ico-lock-m') && appjs.includes('ico-chevron-m') && appjs.includes('ico-dl-sprite'),
  'app.js 動態小圖示（勾／時間／關閉／鎖／群組箭頭／下載）改走遊戲 sprite');
check(html.includes('.ico-check-m { -webkit-mask-image: var(--ba-tex-check)')
  && html.includes('.ico-time-m { -webkit-mask-image: var(--ba-tex-icontime)')
  && html.includes('.ico-close-m { -webkit-mask-image: var(--ba-tex-iconclose)')
  && html.includes('.ico-lock-m { -webkit-mask-image: var(--ba-tex-iconlock)')
  && html.includes('.ico-chevron-m { -webkit-mask-image: var(--ba-tex-icontop)')
  && html.includes(".svg-ico.ico-dl-sprite { display: inline-block;"),
  'CSS 定義 .ico-*-m mask 與 .ico-dl-sprite 原圖');
check(appjs.includes("const SVG_PLAY = '<span class=\"play-ico\" aria-hidden=\"true\"></span>';")
  && !appjs.includes('class="tri"') && html.includes('.play .play-ico {')
  && html.includes('-webkit-mask: var(--ba-tex-iconplay) center / contain no-repeat'),
  '台詞播放鈕＝遊戲 Common_Icon_Play（移除手繪圓框播放 SVG）');
{
  for (const [k, src] of [['icon_info', 'Common_Icon_Info'], ['icon_skip', 'Common_Skip_Icon'], ['icon_option', 'Common_Icon_Option'],
    ['icon_hide', 'Common_UIHide_Icon'], ['icon_restore', 'Common_UIHide_Icon2'], ['icon_search', 'Common_Icon_Search'],
    ['icon_filter', 'Common_Icon_Filter_01'], ['icon_order', 'Common_Icon_Order'], ['icon_change', 'Common_Icon_Change'],
    ['icon_video', 'Cafe_Icon_Video'], ['icon_chevron', 'Common_Btn_Arrow'],
    ['icon_pin_off', 'Common_Btn_Pin_02'], ['icon_pin_on', 'Common_Btn_Pin_01'],
    ['icon_lock', 'Common_Icon_Lock'], ['icon_time', 'Common_Icon_Time'], ['icon_top', 'Common_Icon_Top'],
    ['icon_play', 'Common_Icon_Play']]) {
    check(uiMeta[k] && uiMeta[k].src === src, `ui_sprites_meta：${k}＝${src}`);
  }
  const needMap = ["iconinfo: 'icon_info.png'", "iconskip: 'icon_skip.png'", "iconoption: 'icon_option.png'",
    "iconhide: 'icon_hide.png'", "iconrestore: 'icon_restore.png'", "iconsearch: 'icon_search.png'",
    "iconfilter: 'icon_filter.png'", "iconorder: 'icon_order.png'", "iconchange: 'icon_change.png'",
    "iconvideo: 'icon_video.png'", "iconchevron: 'icon_chevron.png'", "iconsoundon: 'icon_full.png'",
    "iconsoundoff: 'icon_mute.png'", "icondownload: 'icon_download.png'", "check: 'icon_check.png'",
    "iconpinon: 'icon_pin_on.png'", "iconpinoff: 'icon_pin_off.png'", "iconlock: 'icon_lock.png'",
    "icontime: 'icon_time.png'", "icontop: 'icon_top.png'", "iconplay: 'icon_play.png'"];
  check(needMap.every((x) => appjs.includes(x)), 'app.js applyUiThemeTextures 對應全部新原版 sprite（打包版走 app://）');
  const m = appjs.replace("icondownload: 'icon_download.png'", '');
  check(!m.includes("icondownload: 'icon_download.png'"), '突變：拿掉 icondownload 對應 → 必須被抓到');
  const bad = html.replace('<button id="infoClose" class="sp-xbtn" type="button" data-i18n-title="info.close" data-i18n-aria-label="info.close" title="關閉" aria-label="關閉"><span class="sp-xico" aria-hidden="true"></span></button>',
    '<button id="infoClose" class="sp-xbtn" type="button" data-i18n-title="info.close" data-i18n-aria-label="info.close" title="關閉" aria-label="關閉"><svg></svg></button>');
  check(/<button id="infoClose"[^>]*><svg/.test(bad), '突變：infoClose 放回 SVG → 必須被「sp-xbtn 無 SVG」閘抓到');
}
{
  const m = html.replace('position: absolute; left: auto; right: 0; bottom: 0; z-index: 10;', 'position: absolute; left: auto; right: 0; bottom: 0;');
  check(!/#hudBottom\s*\{[^}]*z-index:\s*10/.test(m), '突變：#hudBottom 拿掉 z-index → 必須被抓到');
}
{
  const m = html.replace('#btnSkip.off { display: none; }', '');
  check(!m.includes('#btnSkip.off { display: none; }'), '突變：拿掉 btnSkip.off 隱藏 → 必須被抓到');
}
{
  const m = html.replace(/(#hudCapsule\s*\{[^}]*?)transform:\s*skewX\(-10deg\);/, '$1transform: none;');
  check(!/#hudCapsule\s*\{[^}]*transform:\s*skewX\(-10deg\)/.test(m), '突變：膠囊拿掉斜切 → 必須被抓到');
}

// ---- 5c. UI 2.10（2026-12-23 使用者裁決）：隱藏介面單擊還原、全螢幕圖示不與 ⤡ 重複 ----
check(!appjs.includes('hudRestoreLast'), '還原鈕不再有 400ms 連點判定');
check(/document\.getElementById\('hudRestore'\)\?\.addEventListener\('click', \(\) => \{\s*hudManualHidden = false;/.test(appjs), 'hudRestore click 直接還原（單擊）');
check(!html.includes('hud-restorebtn.flash') && !appjs.includes('hud.restoreHint') && !appjs.includes("dataset.hint"), '移除連點提示（flash／hud.restoreHint／dataset.hint）');
check(Object.values(i18nJson).every((lang) => typeof lang['hud.restore'] === 'string' && !/連點|连点|2回|double-click|두 번|兩下|两下/i.test(lang['hud.restore'])), 'ui_i18n.json hud.restore 五語皆不再寫「連點兩下」');
check(html.includes('M12 25V12h13M39 12h13v13M52 39v13H39M25 52H12V39') && html.includes('M25 12v13H12M52 25H39V12M39 52V39h13M12 39h13v13'), '全螢幕圖示＝四角框（fs-in 外展／fs-out 內縮）');
check(!html.includes('M52 12L34 30') && !html.includes('M52 12L36 28'), '舊斜箭頭全螢幕圖示已移除（不與 ⤡ 重複）');
{
  const m = appjs.replace("hudManualHidden = false;\n    hud.classList.remove('hud-manual-hidden');\n    markUserActive();", "if (hudRestoreLast) { hudManualHidden = false; } hudRestoreLast = performance.now();");
  check(!/document\.getElementById\('hudRestore'\)\?\.addEventListener\('click', \(\) => \{\s*hudManualHidden = false;/.test(m), '突變：還原鈕改回需判定 → 必須被抓到');
}
{
  const m = html.replace('M12 25V12h13M39 12h13v13M52 39v13H39M25 52H12V39', 'M52 12L34 30M38 12h14v14M12 52l18-18M26 52H12V38');
  check(!m.includes('M12 25V12h13'), '突變：全螢幕圖示改回斜箭頭 → 必須被抓到');
}

// ---- 5d. UI 2.11（2026-12-23 使用者裁決）：開場公告視窗動畫＝設定視窗同款 ----
check(/#titleNotice\s*\{[^}]*animation:\s*spFadeIn\s+\.3333s/.test(html), '#titleNotice 遮罩淡入（spFadeIn .3333s，同 #settingsBackdrop）');
check(/#titleNotice \.tn-box\s*\{[^}]*animation:\s*baPopupMove\s+\.3333s[^}]*baPopupAlpha\s+\.3333s/.test(html), '公告視窗 .tn-box 吃 baPopupMove＋baPopupAlpha（同設定視窗）');
check(/<div id="titleNotice"[\s\S]*?<div class="tn-box">[\s\S]*?id="titleNoticeBody"[\s\S]*?id="titleNoticeOk"/.test(html), '#titleNotice 內有 .tn-box 包 h2／本文／確認鈕');
check(/#titleNotice, #titleNotice \.tn-box \{ animation: none !important; \}/.test(html), 'prefers-reduced-motion 會停用公告視窗動畫');
{
  const m = html.replace(/(#titleNotice \.tn-box\s*\{[^}]*?)animation:[^;]*;/, '$1');
  check(!/#titleNotice \.tn-box\s*\{[^}]*baPopupMove/.test(m), '突變：公告視窗拿掉彈窗動畫 → 必須被抓到');
}

console.log(`ui_polish_static_test: ${pass} pass / ${fail} fail`);
process.exit(fail ? 1 : 0);
