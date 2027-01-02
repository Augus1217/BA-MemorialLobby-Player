// arona_home_post_off_test.mjs — 彩奈的大廳（Arona_home／Arona_home_night）不套用後製濾鏡 迴歸探針
// 2027-01-02 使用者裁示：「彩奈的大廳不要、也不可以開濾鏡。」
// 涵蓋：
//   1. 判定函式：postDisabledFor／postOnFor（大小寫、日夜兩變體、其他大廳不受影響）
//   2. syncFlashFilters：停用的大廳不掛 baPostFilter（即使全域 baPostOn=true、filter 仍是上個大廳的）
//   3. applyPostGrade：停用的大廳回 null、不建／不搬 postWrap、不寫 uOn
//   4. 所有套用點都改走 postOnFor（ticker ensurePostWrap／layerRoot 兩處／flashExpGainPath）
//   5. 設定頁：勾選在停用的大廳 disabled＋未勾選＋提示顯示（#setPostCkHint、set.postfxOff 五語）
//   6. applyPostToggle 在停用的大廳不改全域偏好；換廳（loadLobby）後同步 UI
//   7. 資料面：lobby_post_config／components 沒有這廳（baPostCfgFor 回 null）
//   8. 突變：把 syncFlashFilters 的閘改回 baPostOn → 行為探針必須抓到
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const appSrc = fs.readFileSync(path.join(ROOT, 'renderer/app.js'), 'utf8');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const i18n = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/ui/ui_i18n.json'), 'utf8'));

let pass = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  pass++;
}

// 從 appSrc 抽出從 startNeedle 起、大括號配對完整的函式／區塊原文
function grabBlock(src, startNeedle) {
  const i = src.indexOf(startNeedle);
  if (i < 0) return '';
  let j = src.indexOf('{', i);
  let depth = 0;
  for (let k = j; k < src.length; k++) {
    const ch = src[k];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return src.slice(i, k + 1);
    }
  }
  return '';
}
const grabLine = (src, needle) => {
  const i = src.indexOf(needle);
  if (i < 0) return '';
  const a = src.lastIndexOf('\n', i) + 1;
  const b = src.indexOf('\n', i);
  return src.slice(a, b < 0 ? src.length : b);
};

const DISABLED_CONST = grabLine(appSrc, 'const POST_DISABLED_LOBBIES = new Set(');
const FN_DISABLED = grabBlock(appSrc, 'function postDisabledFor(lobby)');
const FN_ON = grabBlock(appSrc, 'function postOnFor(lobby)');
const FN_SYNC_FLASH = grabBlock(appSrc, 'function syncFlashFilters()');
const FN_APPLY = grabBlock(appSrc, 'function applyPostGrade(lobby) {');
const FN_TOGGLE_UI = grabBlock(appSrc, 'function syncPostToggleUI()');

ok(!!DISABLED_CONST && !!FN_DISABLED && !!FN_ON && !!FN_SYNC_FLASH && !!FN_APPLY && !!FN_TOGGLE_UI,
  'app.js 應含 POST_DISABLED_LOBBIES／postDisabledFor／postOnFor／syncFlashFilters／applyPostGrade／syncPostToggleUI');

// ---- 1. 判定函式 ----
function pureCtx() {
  const ctx = vm.createContext({});
  vm.runInContext(DISABLED_CONST, ctx);
  vm.runInContext(FN_DISABLED, ctx);
  vm.runInContext(FN_ON, ctx);
  return ctx;
}
{
  const ctx = pureCtx();
  ctx.baPostOn = true;
  ok(ctx.postDisabledFor('Arona_home') === true, 'Arona_home 應停用濾鏡');
  ok(ctx.postDisabledFor('Arona_home_night') === true, 'Arona_home_night 應停用濾鏡');
  ok(ctx.postDisabledFor('arona_home') === true, '大小寫不敏感（arona_home）');
  ok(ctx.postDisabledFor('ARONA_HOME') === true, '大小寫不敏感（ARONA_HOME）');
  ok(ctx.postDisabledFor('Hanako_home') === false, 'Hanako_home 不受影響');
  ok(ctx.postDisabledFor('Arona_home_gl') === false && ctx.postDisabledFor('arona') === false, '只停用這廳本身，不波及相似名');
  ok(ctx.postDisabledFor(null) === false && ctx.postDisabledFor(undefined) === false, 'null／undefined 不停用');
  ok(ctx.postOnFor('Arona_home') === false && ctx.postOnFor('Arona_home_night') === false,
    '全域開關為開時，彩奈的大廳仍為關');
  ok(ctx.postOnFor('Hanako_home') === true, '其他大廳照全域開關（開）');
  ok(ctx.postOnFor(null) === true, '未知大廳照全域開關（既有行為）');
  ctx.baPostOn = false;
  ok(ctx.postOnFor('Hanako_home') === false, '全域開關為關時其他大廳也不套用');
  ok(ctx.postOnFor('Arona_home') === false, '全域開關為關時彩奈的大廳仍為關');
}

// ---- 2. syncFlashFilters ----
function flashCtx(src = appSrc) {
  const fn = grabBlock(src, 'function syncFlashFilters()');
  const ctx = vm.createContext({
    postWrap: { filters: ['STALE'] },
    flashBlurOn: true,
    flashBlur: 'BLUR',
    baPostFilter: 'POST',
    baPostOn: true,
    currentLobby: 'Arona_home',
    syncBgBlur: () => {},
  });
  vm.runInContext(DISABLED_CONST, ctx);
  vm.runInContext(FN_DISABLED, ctx);
  vm.runInContext(FN_ON, ctx);
  vm.runInContext(fn, ctx);
  return ctx;
}
{
  const ctx = flashCtx();
  ctx.syncFlashFilters();
  ok(ctx.postWrap.filters.length === 1 && ctx.postWrap.filters[0] === 'BLUR',
    `彩奈的大廳：baPostFilter 不得掛上（實得 ${JSON.stringify(ctx.postWrap.filters)}）`);
  ctx.currentLobby = 'Arona_home_night';
  ctx.postWrap.filters = ['STALE'];
  ctx.syncFlashFilters();
  ok(!ctx.postWrap.filters.includes('POST'), '夜間變體同樣不掛 baPostFilter');
  ctx.currentLobby = 'Hanako_home';
  ctx.postWrap.filters = [];
  ctx.syncFlashFilters();
  ok(ctx.postWrap.filters.includes('POST'), '其他大廳：baPostOn 為開時照舊掛 baPostFilter');
  ctx.flashBlurOn = false;
  ctx.currentLobby = 'Arona_home';
  ctx.postWrap.filters = ['STALE'];
  ctx.syncFlashFilters();
  ok(ctx.postWrap.filters.length === 0, '彩奈的大廳：連殘留 filter 都被清空');
}

// ---- 3. applyPostGrade（停用的大廳路徑）----
{
  const calls = { wrap: 0, flash: 0 };
  const ctx = vm.createContext({
    postWrap: null,
    baPostFilter: { resources: { baPostUniforms: { uniforms: { uOn: 0 }, update() {} } } },
    HDR_POST: { on: false },
    hdrPostU: null,
    hdrPostCfgPending: null,
    POST_MODE: 'mild',
    baPostOn: true,
    ensurePostFilter: () => ctx.baPostFilter,
    effectivePostCfg: (l, c) => c,
    baPostCfgFor: () => ({ e: 1, c: 1, s: 1 }),
    ensurePostWrap: () => { calls.wrap++; return { filters: [] }; },
    syncFlashFilters: () => { calls.flash++; },
    postPaniniParams: () => [1, 1, 0, 1],
    postComponentsFor: () => null,
  });
  vm.runInContext(DISABLED_CONST, ctx);
  vm.runInContext(FN_DISABLED, ctx);
  vm.runInContext(FN_ON, ctx);
  vm.runInContext(FN_APPLY, ctx);
  const r = ctx.applyPostGrade('Arona_home');
  ok(r === null, 'applyPostGrade(Arona_home) 應回 null（不套用）');
  ok(calls.wrap === 0, '停用的大廳不得建立／搬進 postWrap');
  ok(calls.flash === 1, '停用的大廳應改走 syncFlashFilters（清掉殘留 filter）');
  ok(ctx.baPostFilter.resources.baPostUniforms.uniforms.uOn === 0, '停用的大廳不得把 uOn 寫成 1');
  calls.wrap = 0;
  calls.flash = 0;
  ctx.applyPostGrade('Hanako_home');
  ok(calls.wrap === 1, '其他大廳照舊走 ensurePostWrap（控制組）');
  ok(ctx.baPostFilter.resources.baPostUniforms.uniforms.uOn === 1, '其他大廳照舊套用（uOn=1，控制組）');
}

// ---- 4. 套用點全部改走 postOnFor ----
ok(/if \(postOnFor\(currentLobby\)\) ensurePostWrap\(\);/.test(appSrc), 'ticker 的 ensurePostWrap 應依 postOnFor');
ok(!/if \(baPostOn\) ensurePostWrap\(\)/.test(appSrc), '不得再有 if (baPostOn) ensurePostWrap()');
ok((appSrc.match(/const layerRoot = \(postOnFor\(currentLobby\) && postWrap && postWrap\.parent === app\.stage\) \? postWrap : app\.stage;/g) || []).length === 2,
  '兩處 layerRoot 都應依 postOnFor');
ok(!/baPostOn && postWrap/.test(appSrc), '不得再有 baPostOn && postWrap');
ok(!/baPostOn && baPostFilter/.test(appSrc), '不得再有 baPostOn && baPostFilter');
ok(/return !!\(postOnFor\(currentLobby\) && baPostFilter && !HDR_POST\.on && currentLobby && baPostCfgFor\(currentLobby\)\);/.test(appSrc),
  'flashExpGainPath 應依 postOnFor');
ok(/const onNow = postOnFor\(lobby\);/.test(appSrc), 'applyPostGrade 應以 postOnFor(lobby) 判定');
ok(/const w = postDisabledFor\(lobby\) \? postWrap : ensurePostWrap\(\);/.test(appSrc), 'applyPostGrade 對停用的大廳不得建 postWrap');

// ---- 5. 設定頁勾選與提示 ----
ok(html.includes('id="setPostCkHint"') && /id="setPostCkHint"[^>]*hidden/.test(html) && html.includes('data-i18n="set.postfxOff"'),
  'index.html 應有預設隱藏的 #setPostCkHint（set.postfxOff）');
for (const lang of ['zh-TW', 'zh-CN', 'ja', 'en', 'ko']) {
  ok(typeof i18n[lang]?.['set.postfxOff'] === 'string' && i18n[lang]['set.postfxOff'].length > 0, `ui_i18n.json ${lang} 有 set.postfxOff`);
}
ok(i18n['zh-TW']['set.postfxOff'] === '彩奈的大廳不套用濾鏡', 'zh-TW 提示文字');
ok(/ck\.disabled = blocked;/.test(FN_TOGGLE_UI) && /ck\.checked = baPostOn && !blocked;/.test(FN_TOGGLE_UI), 'syncPostToggleUI 應停用並改勾選狀態');
ok(/hint\.hidden = !blocked;/.test(FN_TOGGLE_UI), 'syncPostToggleUI 應切換提示顯示');
ok(/label\.classList\.toggle\('ck-disabled', blocked\)/.test(FN_TOGGLE_UI), 'syncPostToggleUI 應加停用樣式');
{
  // 行為：模擬 DOM
  const ctx = vm.createContext({
    currentLobby: 'Arona_home',
    baPostOn: true,
    setPostCk: { disabled: false, checked: true, closest: () => label },
  });
  const label = { cls: new Set(), classList: { toggle(n, on) { on ? label.cls.add(n) : label.cls.delete(n); } } };
  const hint = { hidden: false };
  ctx.document = { getElementById: (id) => (id === 'setPostCkHint' ? hint : null) };
  vm.runInContext(DISABLED_CONST, ctx);
  vm.runInContext(FN_DISABLED, ctx);
  vm.runInContext(FN_TOGGLE_UI, ctx);
  ctx.syncPostToggleUI();
  ok(ctx.setPostCk.disabled === true && ctx.setPostCk.checked === false, '彩奈的大廳：勾選 disabled 且未勾選');
  ok(hint.hidden === false, '彩奈的大廳：提示顯示');
  ok(label.cls.has('ck-disabled'), '彩奈的大廳：label 加 ck-disabled');
  ctx.currentLobby = 'Hanako_home';
  ctx.syncPostToggleUI();
  ok(ctx.setPostCk.disabled === false && ctx.setPostCk.checked === true, '其他大廳：勾選恢復可用並反映全域偏好');
  ok(hint.hidden === true, '其他大廳：提示隱藏');
  ok(!label.cls.has('ck-disabled'), '其他大廳：label 移除 ck-disabled');
  ctx.baPostOn = false;
  ctx.syncPostToggleUI();
  ok(ctx.setPostCk.checked === false && ctx.setPostCk.disabled === false, '其他大廳全域偏好為關：未勾選且可用');
}

// ---- 6. 事件處理與換廳同步 ----
ok(/if \(postDisabledFor\(currentLobby\)\) \{ syncPostUI\(\); return; \}/.test(appSrc),
  'applyPostToggle 在停用的大廳不得改全域偏好');
ok(/applyPostGrade\(name\);\s*\n\s*syncPostToggleUI\(\);/.test(appSrc), 'loadLobby 換廳後應同步濾鏡勾選 UI');
ok(/function syncSettingsEffectCks\(\)[\s\S]*?syncPostToggleUI\(\);/.test(appSrc), 'syncSettingsEffectCks 應呼叫 syncPostToggleUI');
ok(/effective: postOnFor\(currentLobby\), disabled: postDisabledFor\(currentLobby\)/.test(appSrc), '__filter.status 應回報 effective／disabled');

// ---- 7. 資料面：這廳本來就沒有後製資料 ----
for (const f of ['lobby_post_config.json', 'lobby_post_components.json']) {
  const j = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data', f), 'utf8'));
  const keys = Object.keys(j).map((k) => k.toLowerCase());
  ok(!keys.some((k) => k.startsWith('arona')), `${f} 不應含 Arona 廳（若日後補資料需重新審視本裁示）`);
}

// ---- 8. 突變：閘改回 baPostOn → 行為探針必須抓到 ----
{
  const mut = appSrc.replace('if (postOnFor(currentLobby) && baPostFilter) fs.push(baPostFilter);', 'if (baPostOn && baPostFilter) fs.push(baPostFilter);');
  ok(mut !== appSrc, '突變替換應生效');
  const ctx = flashCtx(mut);
  ctx.syncFlashFilters();
  ok(ctx.postWrap.filters.includes('POST'), '突變（syncFlashFilters 改回 baPostOn）：彩奈的大廳會被掛上 filter → 探針抓到');
  const mut2 = appSrc.replace('const onNow = postOnFor(lobby);', 'const onNow = baPostOn;');
  ok(mut2 !== appSrc, '突變 2 替換應生效');
  ok(/const onNow = baPostOn;/.test(mut2) && !/const onNow = postOnFor\(lobby\);/.test(mut2), '突變 2：applyPostGrade 改回全域旗標（會被第 4 節與 applyPostGrade 行為檢查抓到）');
}

console.log(`arona_home_post_off_test: ${pass} pass / 0 fail`);
