// CSP 不含 'unsafe-eval'：Pixi 8 預設用 new Function 產生 shader/UBO 同步程式碼，
// 這裡改載入官方 polyfill 版（純 JS 實作），否則 WebGLRenderer 直接拒絕啟動。
import 'pixi.js/unsafe-eval';
import { Application, Assets, Texture, Sprite, MeshSimple, Container, BlurFilter, ColorMatrixFilter, Cache, UniformGroup, GlProgram, Filter, BufferImageSource, RenderTexture, Mesh, MeshGeometry, Shader, UPDATE_PRIORITY, Rectangle } from 'pixi.js';
import { Spine, ScaleTimeline, SpineTexture } from '@esotericsoftware/spine-pixi-v8';
import { BatchableSpineSlot } from '@esotericsoftware/spine-pixi-v8/dist/BatchableSpineSlot.js';
import { Vector2 } from '@esotericsoftware/spine-core';
import { i as initClickFx } from '../assets/clickfx/clickFx.js';
import { initClickFxAuthentic } from './clickfx-authentic.js';
import { initClickFxAuthenticPixi } from './clickfx-authentic-pixi.js';
import { fetchWithRetry } from './net-retry.js';

window.addEventListener('error', (e) => console.error('[renderer][uncaught]', e.message, e.filename, e.lineno));
window.addEventListener('unhandledrejection', (e) => console.error('[renderer][unhandled]', e.reason));

const app = new Application();

// ---- minimal HUD refs ----
const hud = document.getElementById('hud');
const charNameEl = document.getElementById('charName');
const loadingEl = document.getElementById('loading');
const loadingText = document.getElementById('loadingText');

const errEl = document.getElementById('err');
const fadeEl = document.getElementById('fade');
const whiteFlashEl = document.getElementById('whiteflash');
const btnSkip = document.getElementById('btnSkip');
const btnStudents = document.getElementById('btnStudents');
const sidePanel = document.getElementById('sidePanel');
const sbSearch = document.getElementById('sbSearch');
const sbList = document.getElementById('sbList');
const sbClose = document.getElementById('sbClose');
const sbSort = document.getElementById('sbSort');
let _sbSort = 'name';
try { _sbSort = localStorage.getItem('ba_sbSort') === 'top' ? 'top' : 'name'; } catch {}
function syncSbSort() {
  if (!sbSort) return;
  const top = _sbSort === 'top';
  if (top) sbSort.innerHTML = ICO.flame;
  else sbSort.textContent = 'A↓';
  sbSort.title = t(top ? 'sidebar.sortTop' : 'sidebar.sortName');
}
function groupBestRank(g) {
  let best = Infinity;
  for (const c of (g.children || [])) {
    const r = statsRankOf(c.key);
    if (r && r.rank < best) best = r.rank;
  }
  return best;
}
const btnCtlBgm = document.getElementById('btnCtlBgm');
const btnCtlFull = document.getElementById('btnCtlFull');
const btnCtlFocus = document.getElementById('btnCtlFocus');
const btnCtlExport = document.getElementById('btnCtlExport');
const btnCtlSettings = document.getElementById('btnCtlSettings');
const btnCtlRank = document.getElementById('btnCtlRank');
const btnCtlPost = document.getElementById('btnCtlPost');
const ctlVoiceSegs = document.getElementById('ctlVoiceSegs');
const exportPanel = document.getElementById('exportPanel');
const expChar = document.getElementById('expChar');
const expStart = document.getElementById('expStart');
const expCancel = document.getElementById('expCancel');
const expBgm = document.getElementById('expBgm');
const expVoice = document.getElementById('expVoice');
const expDialog = document.getElementById('expDialog');
const expDialogCk = document.getElementById('expDialogCk');
const expTalkRow = document.getElementById('expTalkRow');
const expTalkSel = document.getElementById('expTalkSel');
const expCustomRow = document.getElementById('expCustomRow');
const expCustomW = document.getElementById('expCustomW');
const expCustomH = document.getElementById('expCustomH');
const expFpsR = document.getElementById('expFpsR');
const expFpsN = document.getElementById('expFpsN');
const recBadge = document.getElementById('recBadge');
const recTime = document.getElementById('recTime');
const recDur = document.getElementById('recDur');
const recStop = document.getElementById('recStop');
const toastEl = document.getElementById('toast');
const chatDialog = document.getElementById('chatDialog');
const chatBubble = document.getElementById('chatBubble');
const chatName = document.getElementById('chatName');
const chatText = document.getElementById('chatText');
// ---- 角色介紹面板（ⓘ）----
const btnInfo = document.getElementById('btnInfo');
const infoPanel = document.getElementById('infoPanel');
const infoClose = document.getElementById('infoClose');
const infoIcon = document.getElementById('infoIcon');
const infoName = document.getElementById('infoName');
const infoStatus = document.getElementById('infoStatus');
const infoMeta = document.getElementById('infoMeta');
const infoIntro = document.getElementById('infoIntro');
const infoLines = document.getElementById('infoLines');
// Screen point the balloon is placed from for the CURRENT dialog. Round-3:
// the balloon lives in the lobby container's NGUI space, NOT on the head bone.
// Game data (LobbyCH*.prefab, all 262 prefabs extracted from the uilobbyelement
// bundles): the ChatDialog root sits at the container origin and its Talk child
// (Sprite pivot bottom-left) has a per-lobby offset; the SkeletonAnimation child
// is ALWAYS at (0, -962) scale 100, so the container origin sits 962 UI units
// ABOVE the spine root on screen. assets/data/lobby_chat_anchors.json holds the
// per-lobby combined NGUI offset (tx, ty) = chatDialog.pos + talk.pos, and
//   balloonBtmLeft = (spine root global) + (tx, -962, +ty) * bs   (y-up → up)
//                  = (spine.x + tx·bs, spine.y - (962+ty)·bs)
// with the box growing up/right from its bottom-left (sprite pivot bottom-left)
// and the tail hanging on the LEFT edge. No head alignment; the container is
// fixed, so capture the spine root once per dialog. Cleared on hide.
let chatAnchor = null;
let CHAT_ANCHORS = {};   // app lobby key -> { tx, ty, skY, skScale } from lobby_chat_anchors.json
let BODYTOUCH = {};      // app lobby key -> [{ cx, cy, w, h }] tap-to-talk boxes
// (skeleton-root units, from SpineCharacterBodyTouch + BoxCollider in the
// lobby prefab). Missing/empty -> fall back to tap-anywhere (old behaviour).
let IKZONES = {};        // app lobby key -> { eye, hairpat, pat2[], pinch, touch, hand }
// per-gesture press zones from the lobby prefab (SpineDragIK + BoxCollider +
// UIWidget, assets/data/lobby_ikzones.json). Each zone: { cx, cy, w, h,
// depth, trigDelay, dragSpd, relSpd, dragBone, drag:{ox,oy,x0,y0,x1,y1,
// offx,offy,scale}, [clip, end] }. Missing lobby -> legacy circle behaviour.

// ---- i18n (UI language, bound to the settings/側欄語言 cycle) ----
// Dictionary: assets/ui/ui_i18n.json — flat "key": text per UI lang
// (zh-TW / zh-CN / ja / en / ko). The chosen mode also drives student-name
// fields (LANG_MODES below), so one button switches both. zh-TW is the source
// of truth; t() falls back to it and finally to the raw key.
const I18N_UI = {
  tw: 'zh-TW', jp: 'ja', cn: 'zh-CN', en: 'en', kr: 'ko',
};
const I18N_TAG_FALLBACK = 'zh-TW';
let i18nDict = null;       // loaded dict (all langs)
let uiLang = null;         // active LANG_MODES key ('tw'|'jp'|'cn'|'en'|'kr')

// 唯一除錯開關（正式版預設全關）：PROBE=1（headless 自檢）／LAYOUT=1（版面量測）／
// autostart=1（自動化跳過等待）。診斷程式一律走這裡，不在正常路徑散落正則。
const BA_DEBUG = (() => {
  const q = location.search + location.hash;
  return {
    probe: /PROBE=1/.test(q),
    probeInteract: /probeInteract=1/.test(q),
    probeBeam: /probeBeam=1/.test(q),
    cameraOff: /camera=0/.test(q),
    probeWater: /probeWater=1/.test(q),
    layout: /LAYOUT=1/.test(q),
    auto: /autostart=1|PROBE=1/.test(q),
    cursorOff: /cursorOff=1/.test(q),
  };
})();

function i18nTag(mode) {
  return I18N_UI[mode] || I18N_TAG_FALLBACK;
}

function langParamToMode(v) {
  if (!v) return null;
  let mode = Object.keys(I18N_UI).find(k => k === v);
  if (!mode) mode = Object.keys(I18N_UI).find(k => I18N_UI[k].toLowerCase() === v.toLowerCase());
  return mode || null;
}

function fromUrlLang() {
  const m = location.hash.match(/[?#&]lang=([\w-]+)/) || location.search.match(/[?&]lang=([\w-]+)/);
  return m ? langParamToMode(m[1]) : null;
}

function detectUiLang() {
  // Priority: explicit ?lang= URL param (deep links/automation) -> saved
  // choice -> navigator.language -> en.
  const fromUrl = fromUrlLang();
  if (fromUrl) return fromUrl;
  try {
    const saved = localStorage.getItem('ba_lang');
    if (saved && I18N_UI[saved]) return saved;
  } catch {}
  const n = String(navigator.language || 'en').toLowerCase();
  if (n.startsWith('zh')) return /hans|cn|sg|my/.test(n) ? 'cn' : 'tw';
  if (n.startsWith('ja')) return 'jp';
  if (n.startsWith('ko')) return 'kr';
  return 'en';
}

async function loadI18n() {
  uiLang = detectUiLang();
  // Keep the name-language mode in sync so character names follow the UI
  // language on first load / explicit override; 設定切語言後再同步。
  try {
    if (fromUrlLang() || !localStorage.getItem('ba_lang')) {
      localStorage.setItem('ba_lang', uiLang);
      langMode = uiLang;
    }
  } catch {}
  try {
    i18nDict = await fetchRetry('assets/ui/ui_i18n.json').then(r => r.json());
  } catch (e) {
    console.warn('[lobby] ui_i18n 載入失敗，UI 文字退回原始碼字串', e);
    i18nDict = null;
  }
}

// 本機備援字典：正常保持空白。正式字串一律進 assets/ui/ui_i18n.json（單一來源）。
// 例外：SW 若快取到舊版 ui 檔、新 key 會短暫顯示原文——屬已知取捨（清快取即復原），
// 不要為了它把翻譯複製一份回來（曾有 21 條雙份殘留，json 優先導致本機版永遠不生效，
// 修了等於沒修；scripts/check_i18n.py 會擋下任何與 json 重複的 key）。
const LOCAL_I18N = {
};

function t(key, params) {
  const tag = i18nTag(uiLang);
  let s =
    i18nDict?.[tag]?.[key]
    ?? i18nDict?.[I18N_TAG_FALLBACK]?.[key]
    ?? LOCAL_I18N[key]?.[tag]
    ?? LOCAL_I18N[key]?.[I18N_TAG_FALLBACK]
    ?? key;
  if (params) for (const [k, v] of Object.entries(params)) s = s.replaceAll(`{${k}}`, v);
  return s;
}

// 桌布模式：下載期間定期回報 stage（main 的 watchdog 以「最後生命跡象」判定
// boot 逾時，慢網首訪下載數百 MB 才不會被判死），同時讓 main 能提早通知使用者。
let _lastWpStage = 0;
function wpStageThrottled(stage) {
  if (typeof WALLPAPER_MODE === 'undefined' || !WALLPAPER_MODE) return;
  const now = performance.now();
  if (now - _lastWpStage < 5000) return;
  _lastWpStage = now;
  try { window.ba?.wallpaperStage?.(stage); } catch {}
}

// 速度字串（慢網提示/進度顯示共用）
function fmtSpeed(bps) {
  if (!Number.isFinite(bps) || bps <= 0) return '';
  if (bps >= 1048576) return (bps / 1048576).toFixed(1) + ' MB/s';
  if (bps >= 1024) return (bps / 1024).toFixed(0) + ' KB/s';
  return Math.round(bps) + ' B/s';
}
// 低於此速度且已持續一段時間 → 顯示「網路較慢」提示（不影響下載）
const SLOW_NET_BPS = 150 * 1024;

// 技術性錯誤 → 可翻譯的說明（原始訊息保留給 console）。下載失敗最常見的是
// HTTP 4xx/5xx、sha 不符、磁碟滿；直接把 "HTTP 404 for https://…" 丟給使用者
// 沒有意義。
function friendlyErr(err) {
  const s = String((err && err.message) || err || '');
  const code = (err && typeof err === 'object' && typeof err.code === 'string') ? err.code : '';
  if (code && /^[a-z0-9_]+$/.test(code)) {
    const v = t('err.' + code);
    if (v !== 'err.' + code) return v;
  }
  const m = /\bHTTP\s+(\d{3})\b/.exec(s);
  if (m) {
    const st = Number(m[1]);
    if (st === 404) return t('err.packMissing');
    if (st === 403 || st === 401) return t('err.forbidden');
    return t('err.serverError', { status: st });
  }
  if (/sha256/i.test(s)) return t('err.checksum');
  if (/ENOSPC|no space left|quota exceeded|disk (?:is )?full/i.test(s)) return t('err.diskFull');
  if (/\babort(ed)?\b/i.test(s)) return t('set.paused');
  return s;
}

// 主進程回傳的錯誤碼 → i18n（未知碼原樣顯示，兼容技術性錯誤與舊版）
function tMainErr(code) {
  const s = String(code ?? '');
  if (/^[a-z0-9_]+$/.test(s)) {
    try {
      const v = t('err.' + s);
      if (v && v !== 'err.' + s) return v;
    } catch {}
  }
  return s;
}

// ---- 側欄控制區文字：自建小字典，不依賴 pack 的 ui_i18n（SW 快取會蓋過
// Pages 副本，改 pack 字典需整個資源重建）。放 app.js 立即對所有語言生效。
const CTL_I18N = {
  bgm:       { 'zh-TW': '音樂',          'zh-CN': '音乐',      'ja': '音楽',                'en': 'Music',                'ko': '음악' },
  full:      { 'zh-TW': '全螢幕',        'zh-CN': '全屏',      'ja': 'フルスクリーン',      'en': 'Fullscreen',           'ko': '전체 화면' },
  fullExit:  { 'zh-TW': '結束全螢幕',    'zh-CN': '退出全屏',  'ja': 'フルスクリーン解除',  'en': 'Exit fullscreen',      'ko': '전체 화면 종료' },
  focus:     { 'zh-TW': '專注模式',      'zh-CN': '专注模式',  'ja': 'フォーカスモード',    'en': 'Focus mode',           'ko': '집중 모드' },
  export:    { 'zh-TW': '匯出影片',      'zh-CN': '导出视频',  'ja': '動画を書き出す',      'en': 'Export video',         'ko': '영상 내보내기' },
  settings:  { 'zh-TW': '設定',          'zh-CN': '设置',      'ja': '設定',                'en': 'Settings',             'ko': '설정' },
  rank:      { 'zh-TW': '人氣排行',      'zh-CN': '人气排行',  'ja': '人気ランキング',      'en': 'Top lobbies',          'ko': '인기 순위' },
  post:      { 'zh-TW': '濾鏡效果',        'zh-CN': '滤镜效果',       'ja': 'フィルター効果',      'en': 'Filter',               'ko': '필터 효과' },
  voiceLang: { 'zh-TW': '語音',          'zh-CN': '语音',      'ja': 'ボイス',              'en': 'Voice',                'ko': '보이스' },
  voiceJp:   { 'zh-TW': '日文',          'zh-CN': '日文',      'ja': '日本語',              'en': 'JP',                   'ko': '일본어' },
  voiceKr:   { 'zh-TW': '韓文',          'zh-CN': '韩文',      'ja': '韓国語',              'en': 'KR',                   'ko': '한국어' },
};

function ctlText(key) {
  const m = CTL_I18N[key];
  return m ? (m[i18nTag(uiLang)] || m['zh-TW'] || key) : key;
}

function applyCtlI18n() {
  const setLabel = (key, el) => {
    if (!el) return;
    const tt = el.querySelector?.('.tt');
    if (tt) tt.textContent = ctlText(key);
    el.title = ctlText(key);
  };
  setLabel('bgm', btnCtlBgm);
  setLabel('export', btnCtlExport);
  setLabel('settings', btnCtlSettings);
  setLabel('rank', btnCtlRank);
  setLabel('focus', btnCtlFocus);
  setLabel('post', btnCtlPost);
  const vl = document.getElementById('ctlVoiceLbl');
  if (vl) vl.textContent = ctlText('voiceLang');
  for (const b of (ctlVoiceSegs?.querySelectorAll('button') ?? [])) {
    b.textContent = ctlText(b.dataset.ck || (b.dataset.v === 'kr' ? 'voiceKr' : 'voiceJp'));
  }
}

// ---- 聊天/對話 UI 字體：不再寫死在 index.html @font-face（官方字體不 static
// 散佈），改為 runtime 從 assets/fonts/（pack 安裝後由 SW 快取提供）動態
// 註冊 FontFace。未載入前以系統字體 fallback，註冊成功後瀏覽器自動重繪。
async function loadGameFonts() {
  const defs = [
    // MPLUS 已隨 Assets repo cb8687d 停用（改用遊戲真實對話字體）——
    // 舊引用會在全新用戶端 404（core 包無此檔），一律以 BA MalgunGothic 領頭。
    { family: 'BA NotoSansTC', file: 'assets/fonts/BA-NotoSansTC-Medium.otf',   fmt: 'opentype' },
    { family: 'BA NotoSans',   file: 'assets/fonts/BA-NotoSans-Regular.ttf',    fmt: 'truetype' },
    // 對話框主字體（ja/jp/kr/en 設計意圖＝JP client UseLocalizeFont 解析到 Malgun
    // Gothic；cmap 已驗 kana+kanji+Hangul+Latin 覆蓋——TW 簡碼位缺故 tw 走 NotoSansTC）
    { family: 'BA MalgunGothic', file: 'assets/fonts/BA-MalgunGothic.ttf',       fmt: 'truetype' },
    // kr 的 Malgun 之後備位（Hangul 完整）
    { family: 'BA NotoSansKR', file: 'assets/fonts/BA-NotoSansKR-Regular.otf',  fmt: 'opentype' },
  ];
  for (const { family, file, fmt } of defs) {
    try {
      const face = new FontFace(family, `url('${assetUrl(file)}') format('${fmt}')`);
      await face.load();
      document.fonts.add(face);
    } catch {
      // core 已保證就位：仍失敗表示 pack 損壞，退回系統字體（不重試）
    }
  }
}

// Walk static DOM: data-i18n -> textContent, data-i18n-title -> title,
// data-i18n-ph -> placeholder.
function applyI18n(root = document) {
  // 字典載入失敗時不動 DOM：index.html 內的靜態文字是可讀的繁中，硬套 t()
  // 會把它換成 hud.students 這種 raw key，比原文更糟。
  if (!i18nDict) return;
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of root.querySelectorAll('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle);
  for (const el of root.querySelectorAll('[data-i18n-ph]')) el.placeholder = t(el.dataset.i18nPh);
  for (const el of root.querySelectorAll('[data-i18n-aria-label]')) el.setAttribute('aria-label', t(el.dataset.i18nAriaLabel));
}

let toastTimer = null;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2800);
}

function showErr(msg) {
  errEl.style.display = 'block';
  errEl.textContent = String(msg);
  console.error('[renderer]', msg?.stack || msg);
}
function hideErr() {
  errEl.style.display = 'none';
  errEl.textContent = '';
}
const log = (s) => console.log('[lobby]', s);

// ---- state ----
  let spine = null;          // character skeleton
   let scene = null;          // room overlay skeleton (when available)
   let bg = null;             // lobby background skeleton (Akari_bg / Yuzu_bg)
   let extras = [];           // 額外骨架（timeline 上非本體的 skeleton，如 CH0184_00 / Shigure_00）
   let extraVisibility = [];  // Control 軌可見窗 {obj, showAt, hideAt}（CH0184_00 類互補層）
   let sceneIndependent = false;   // scene 骨架 ≠ 角色骨架（獨立背景，需另行定位）
  let sceneBoundsMaxY = 0;   // scene 內容的世界座標最大 Y（供底部對齊）
  let sceneBoundsCenterY = 0; // scene 內容的世界座標中心 Y（供置中對齊）
   let bgCenterX = 0, bgCenterY = 0;   // bg 內容的世界座標中心
   let sceneCenterX = 0, sceneCenterY = 0; // scene 內容的世界座標中心
  let sceneStabTimer = null; // (unused)
  let currentLobby = null;
  let LOBBY_INDEX = {};
  // 由 Unity dump 抽出的每 lobby Transform（scripts/extract_lobby_transforms.py）：
  // bg.mode "char"=與本體同變換（如 CH0060BG_home），"fill"=獨立座標系（如 Akari/Yuzu_BG）
  let LOBBY_TRANSFORMS = null;
  // SpineClip IntroMix 資料（從 assets/spine/<Lobby>/<Lobby>-*.json 讀取）
  // key = 動畫名（如 "Talk_01_M"），value = { IntroMix, UseDefaultIntroMix }
  let CLIP_CONFIGS = {};
  // per-lobby SpineClip 互動圖（assets/data/clip_graph.json，由遊戲 bundle 的
  // SpineClip ScriptableObject 直接解析）：key = lobby 資料夾名（如 CH0242_home）
  // → 動畫名 → { Track, PlayMode, FinishMode, Loop, NextClip, Sync, ... }。
  // 進階手勢沿用真實遊戲的 Track / FM=PlayNext(_01 → _02 循環) / End 命名。
  let CLIP_GRAPH = {};
  // per-skeleton mix 資料（assets/data/spine_mix.json，由各骨架的 SkeletonData
  // 資產萃取）：key = skel 檔基名小寫（如 hoshino_home）→ { mix?, custom? }。
  // 沒收錄＝遊戲也沒給（dump 缺件），退回多數值 0.2（259/270 具皆是）。
  let SPINE_MIX = null;
  // Title 開場喊聲索引（assets/data/title_voices.json）：
  // { "JP_Aru": ["Aru_Title.ogg"], ... } → assets/voice_title/<folder>/<file>
  let TITLE_VOICES = null;
 let SCHEDULE = null;
 let BGM_MAP = {};
 let ORDER = [];
 let STUDENT_ICONS = {};

// kivo.wiki 光線修復公式：Additive 槽且名稱含 light/flare → Screen 混色。
// 比對 kivo _fix skel 實證（Hanako 3/3、CH0220 8/8、Seia 1/1 個 Additive 槽全改）。
// 不能「全部 Additive→Screen」：全庫 4296 個 Additive 槽中有眼睛/背景/光暈等
// 非光效槽（kivo 未修角色在站上仍維持 Additive），名稱過濾才不會改壞眼睛。
// 光槽全數走自研像素級管線（2026-10-02 用戶指示：移除 kivo 來源的 Screen 修復，
// 每行代碼以遊戲資料把關）。hdr=0 時本函式退化為 kivo 行為（退場機制保留）。
// 遊戲資料依據：
//   - 材質 dump（Hanako/CH0070）：頁面材質 Blend 固定 One OneMinusSrcAlpha，
//     _SrcBlend/_DstBlend 與 skel blendMode 一緻；blendModeMaterials 空
//     （applyAdditiveMaterial=0）→ additive 槽也用頁面材質渲染，additive 性質由
//     頂點色與合成空間承擔。
//   - 貼圖簽章（零 alpha 區 rgb）：Hanako 頁=洋紅亮色（straight，_StraightAlphaInput=1
//     在 shader 內預乘）；CH0070 page3=黑（PMA，材質 _StraightAlphaInput=0 不再預乘）。
//     烘焙預乘跟隨頁面簽章：straight 頁 ×texA（零 alpha 洩漏保護）、PMA 頁不再乘。
const fixAdditiveSlots = (obj) => {
  // plain=1：完全跳過 slot 處理＝純 pixi spine 直渲（對照 Skeleton Viewer 語義用）
  if (/(?:[&?#])plain=1/.test(location.hash + location.search)) return 0;
  if (RENDER_MODE === 'plain') return 0;   // 逐廳 plain 模式＝同上
  let n = 0;
  for (const slot of obj.skeleton.slots) {
    if (HDR_MODE && /light|flare/i.test(slot.data.name)) continue;   // hdr：prepareHdrLights 全權
    if (slot.data.blendMode === 1 && /light|flare/i.test(slot.data.name)) { slot.data.blendMode = 3; n++; }
  }
  return n;
};

// ---- 自研像素級光線公式（預設開啟；hdr=0 退回 kivo screen 基準）-----------------
// 依據：docs/game_shader_ref/（遊戲 Spine/Skeleton 4.2 著色器原始碼＋材質 dump）。
// 遊戲逐像素（線性空間；頂點色為 PMA 合成，pmaVertexColors=true 詮釋）：
//   v.rgb = GammaToLinear(skRGB×slRGB×attRGB / (skA×slA×attA)) × (skA×slA×attA)
//   v.a   = skA×slA×attA
//   frag.rgb = tex.rgb(線性) × tex.a × v.rgb      [_STRAIGHT_ALPHA_INPUT=1]
//   frag.a   = tex.a × v.a
//   out = frag + dst×(1−frag.a)
// 實作：光槽 region 烘成 rgba16float（rgb=線性×texA、alpha=texA，零魔法因子），
// UV 重映射到烘焙圖、att.color 不中和——PMA 摺疊自然供給 ×attA；
// blend 尊重 skel（additive=One/One、normal=OMISA）。因子 ×4.89 的 straight 頂點色
// 詮釋已被實測否定（全屏飽和；實機 beam 細微），詳見 docs/game_shader_ref/README.md。
const HDR_MODE = !/(?:^|&)hdr=0/.test(location.hash + location.search);

// ---- 桌布模式（wallpaper.js worker 專用，#wallpaper=1&autostart=1）----
// 無 HUD、無 TTS、ticker.maxFPS=fps、BGM 預設靜音；游標/暫停/fps 由 main 下發。
const WALLPAPER_MODE = /(?:^|[?#&])wallpaper=1/.test(location.search + location.hash);
let WCFG = { fps: 30, sound: false, interact: false };
const GAMMA_TO_LINEAR = (x) => x <= 0.04045 ? x/12.92 : Math.pow((x+0.055)/1.055, 2.4);

// ---- 頂點色 PMAGammaToTargetSpace（九輪 shader 鐵譜）--------------------------------
// 遊戲（URP 線性專案）shader：vertexColor = PMAGammaToTargetSpace(v.vertexColor)。
// spine-unity runtime 打包 PMA 頂點色（rgb×a）→ shader 端 G2L(rgb/a)×a＝G2L(straight)×a。
// pixi-spine 打包 straight rgb（Spine.js transformAttachments：skeleton×slot×att）、
// fold 在 shader（vColor.rgb = aColor.rgb×aColor.a）——故在打包點對 straight rgb 做 G2L、
// alpha 原樣，fold 後乘數＝G2L(r)×a，與遊戲逐項相等（白頂點色兩者同為 a，基線不受影響）。
// 精度：8-bit unorm 屬性，G2L 後為線性域量化（暗色 tint 階梯略粗）；clamp 防爆位。
// 十輪裁定：plain 模式（LGG 組廳）＝gamma 語義，頂點色走原始邏輯（VC_G2L_ACTIVE=false）。
let VC_G2L_ACTIVE = false;   // loadLobby 依 RENDER_MODE 更新（模組載入期先關）
if (HDR_MODE && !/(?:^|[?&])vcg2l=0/.test(location.hash + location.search) && !(globalThis.__BA_TEST_DISABLE_VCG2L)) {
  Object.defineProperty(BatchableSpineSlot.prototype, 'color', {
    get() {
      const slotColor = this.data.color;
      const parentColor = this.renderable.groupColor;
      const parentAlpha = this.renderable.groupAlpha;
      const mixedA = (slotColor.a * parentAlpha) * 255;
      let r = slotColor.r, g = slotColor.g, b = slotColor.b;
      if (VC_G2L_ACTIVE) {
        if (parentColor !== 0xFFFFFF) {   // 容器 tint 併入 straight 域（ABGR 低 Byte=R，同原實作）
          r *= (parentColor & 0xFF) / 255;
          g *= ((parentColor >> 8) & 0xFF) / 255;
          b *= ((parentColor >> 16) & 0xFF) / 255;
        }
        const R = Math.min(255, Math.max(0, Math.round(GAMMA_TO_LINEAR(Math.max(r, 0)) * 255)));
        const G = Math.min(255, Math.max(0, Math.round(GAMMA_TO_LINEAR(Math.max(g, 0)) * 255)));
        const B = Math.min(255, Math.max(0, Math.round(GAMMA_TO_LINEAR(Math.max(b, 0)) * 255)));
        return ((mixedA << 24) | (B << 16) | (G << 8) | R);
      }
      // 原始邏輯（plain 語義：gamma 域直乘，pixi fold 補 ×a）
      if (parentColor !== 0xFFFFFF) {
        const pr = parentColor & 0xFF, pg = (parentColor >> 8) & 0xFF, pb = (parentColor >> 16) & 0xFF;
        return ((mixedA << 24) | (((slotColor.b * pb) | 0) << 16) | (((slotColor.g * pg) | 0) << 8) | ((slotColor.r * pr) | 0));
      }
      return ((mixedA << 24) | ((slotColor.b * 255) << 16) | ((slotColor.g * 255) << 8) | (slotColor.r * 255));
    },
  });
}

// ---- 逐廳渲染模式（十輪裁定）----------------------------------------------
// 分隔特徵 4/4：lobby_post_config 有 LGG 覆寫（g/gm）→ plain（gamma 合成＝遊戲觀感）；
// 無 LGG → v2（線性合成原貌）。URL mode=v2|plain 強制、mode=auto 走規則；
// 預設 v2（現行行為不變；auto 是 opt-in）。
const RENDER_MODE_URL = /(?:[&?#])mode=(v2|plain|auto)/.exec(location.hash + location.search)?.[1] || null;
let RENDER_MODE = 'v2';   // 當前 lobby 生效模式（loadLobby 開頭依規則更新；未指定 mode＝auto）
// Float32 → half float（three.js DataUtils 同款位元轉換）
const _f32view = new Float32Array(1);
const _i32view = new Int32Array(_f32view.buffer);
const toHalf = (val) => {
  _f32view[0] = val;
  const x = _i32view[0];
  let bits = (x >> 16) & 0x8000;
  let m = (x >> 12) & 0x07ff;
  const e = (x >> 23) & 0xff;
  if (e < 103) return bits;
  if (e > 142) { bits |= 0x7c00; bits |= ((e === 255) ? 0 : 1) && (x & 0x007fffff); return bits; }
  if (e === 142) { bits |= ((x & 0x007fffff) | 0x00800000) >> 13; return bits; }
  bits |= ((e - 112) << 10) | (m >> 1);
  bits += (m & 1);
  return bits;
};

const _hdrPageData = new Map();   // pageUrl -> {w, h, u8}：整頁只解碼一次（跨 region/跨骨架共用）
async function hdrPageData(pageUrl) {
  let p = _hdrPageData.get(pageUrl);
  if (!p) {
    const bmp = await createImageBitmap(await (await fetchRetry(pageUrl)).blob(), { premultiplyAlpha: 'none' });
    const cnv = document.createElement('canvas');
    cnv.width = bmp.width; cnv.height = bmp.height;
    const ctx = cnv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bmp, 0, 0);
    p = { w: bmp.width, h: bmp.height, u8: ctx.getImageData(0, 0, bmp.width, bmp.height).data };
    _hdrPageData.set(pageUrl, p);
    if (_hdrPageData.size > 4) {   // 每頁 ~16MB：只留最近 4 頁，跨大廳不積記憶體
      const oldest = _hdrPageData.keys().next().value;
      _hdrPageData.delete(oldest);
    }
  }
  return p;
}
async function prefillHdrPageData(atlasUrl) {
  if (!HDR_MODE || !atlasUrl) return;
  const base = atlasUrl.slice(0, atlasUrl.lastIndexOf('/') + 1);
  const text = await (await fetchRetry(atlasUrl)).text();
  for (const line of text.split(/\r?\n/)) {
    if (/^\S+\.png$/.test(line.trim())) await hdrPageData(base + line.trim());
  }
}

// ---- 自研像素級光線管線 v2：頁面級線性化＋線性 RT＋sRGB encode ----------------
// 遊戲（URP 線性專案）的機制：sRGB 貼圖硬體解碼取樣 → 線性緩衝合成（Blend One/OMISA，
// 頂點色 PMA 合成經 PMAGammaToTargetSpace）→ 輸出前 encode。我們逐項複刻：
//   ① 頁面線性化（本函式）：**兩族統一 G2L(rgb)×a（線性域預乘）**。
//      straight 族＝硬體 sRGB 解碼後 shader 乘 a；PMA 族＝自訂 loader 解碼到線性後
//      預乘上傳（shader 不再 ×a）——兩族最終貢獻相同＝G2L(rgb)×a。
//      【十一輪更正】曾依「CPU byte 運算必在 gamma 域」推論 PMA 族 bake=G2L(rgb×a)，
//      被用戶實機否證：CH0070 BG/window_Blur（22.5% mid-alpha）在 G2L(rgb×a) 下
//      貢獻只剩 0.38×＝「背景窗光不見了」；遊戲窗區實測＝G2L(rgb)×a（舊烘焙）命中。
//      pmaBake=1（m=1 無預乘）保留供查證（CH0284 flare ×1.66 已否證）。
//   ② 頂點色：batcher 打包點 G2L(straight rgb)（上方 PMAGammaToTargetSpace patch）、
//      fold（×a）自然供給，與遊戲 shader 逐項相等。
//   ③ blend 尊重 skel（材料 dump 證實 _SrcBlend/_DstBlend=One/OMISA 與 skel 一致；
//      blendModeMaterials 空 → additive 槽同用頁面材質）。
//   ④ 線性 RT＋encode（app.init 後的 hdrTwoPass）。
// kivo 的 Screen 修復全面移除（fixAdditiveSlots 在 hdr 下跳過光槽）。
const MAT_FAMILY_CACHE = {};
let MAT_FAMILY_LOAD = null;
const LIGHT_TIER_CACHE = {};
let LIGHT_TIER_LOAD = null;
function loadLightTier() {   // census 光層層級（T3→plain 規則用）
  if (!LIGHT_TIER_LOAD) {
    LIGHT_TIER_LOAD = fetch(assetUrl('assets/data/lobby_light_tier.json'))
      .then((r) => r.json())
      .then((t) => { Object.assign(LIGHT_TIER_CACHE, t); return t; })
      .catch(() => null);
  }
  return LIGHT_TIER_LOAD;
}
const MODE_OVERRIDE = {};
const IDLE_COV = {};   // idle 期 additive 光覆蓋（slotsIdle 儀器普查；v2 規則用）
let MODE_OVERRIDE_LOAD = null;
function loadModeOverride() {
  if (!MODE_OVERRIDE_LOAD) {
    MODE_OVERRIDE_LOAD = Promise.all([
      fetch(assetUrl('assets/data/lobby_render_mode_override.json')).then((r) => r.json()).then((m) => { Object.assign(MODE_OVERRIDE, m); }).catch(() => {}),
      fetch(assetUrl('assets/data/lobby_idle_cov.json')).then((r) => r.json()).then((m) => { Object.assign(IDLE_COV, m); }).catch(() => {}),
    ]);
  }
  return MODE_OVERRIDE_LOAD;
}
function loadMatFamily() {   // 惰性載入（IS_ELECTRON_PROD 屬模組後段，top-level fetch 會 TDZ）
  if (!MAT_FAMILY_LOAD) {
    MAT_FAMILY_LOAD = fetch(assetUrl('assets/data/lobby_mat_family.json'))
      .then((r) => r.json())
      .then((fam) => { Object.assign(MAT_FAMILY_CACHE, fam); log('[hdr] 材質族映射載入：' + Object.keys(fam).length + ' 廳'); return fam; })
      .catch((e) => { log('[hdr] 材質族映射載入失敗: ' + (e?.message || e)); return null; });
  }
  return MAT_FAMILY_LOAD;
}
async function prepareHdrLights(obj, atlasUrl) {
  if (!HDR_MODE || RENDER_MODE === 'plain' || !obj?.skeleton || !atlasUrl) return;
  const t0 = performance.now();
  const base = atlasUrl.slice(0, atlasUrl.lastIndexOf('/') + 1);
  // hdrOnly=<regex>：隔離診斷——名稱不符的光槽整個移除（color.a=0 會被動畫 RGBA 軌贖身）
  const onlyRe = /(?:[&?#])hdrOnly=([^&\s]+)/.exec(location.hash + location.search)?.[1];
  const atlas = Assets.get(atlasUrl);
  if (!atlas?.pages) { log('[hdr] atlas 未快取：' + atlasUrl); return; }
  let n = 0;
  // 頁面族判定：spine 目錄名（atlasUrl 路徑段；URL 可能含 ./ 段，先正規化）
  // → census 材質族；PMA 族頁面走 gamma 域預乘語義（上註），其餘 straight。
  const _segs = atlasUrl.split('?')[0].split('#')[0].split('/').filter((s) => s && s !== '.' && s !== '..');
  const dirName = _segs[_segs.length - 2] || '';
  await loadMatFamily();
  let fam = null;
  try { fam = (globalThis.__MAT_FAMILY || {})[dirName] || MAT_FAMILY_CACHE[dirName] || null; } catch {}
  // pmaBake=1（實驗旗標）：m=1 無預乘（lin(rgb) 無衰減）——CH0284 flare ×1.66 已否證，存查證用。
  const pmaBake = /(?:[&?#])pmaBake=1/.test(location.hash + location.search);
  for (const page of atlas.pages) {
    const p = await hdrPageData(base + page.name);
    const out = new Uint16Array(p.w * p.h * 4);
    // 頁面烘焙乘數語義：straight=線性域預乘（×a）；PMA=gamma 域預乘後線性化（G2L(rgb×a)）
    for (let i = 0, j = 0; i < p.u8.length; i += 4, j += 4) {
      const a = p.u8[i+3] / 255;
      let r = p.u8[i] / 255, g = p.u8[i+1] / 255, b = p.u8[i+2] / 255;
      if (pmaBake) {
        r = GAMMA_TO_LINEAR(r); g = GAMMA_TO_LINEAR(g); b = GAMMA_TO_LINEAR(b);   // m=1：無預乘
      } else {
        // 兩族統一：線性域預乘 = G2L(rgb)×a（十一輪更正，見函式頭註）
        r = GAMMA_TO_LINEAR(r) * a; g = GAMMA_TO_LINEAR(g) * a; b = GAMMA_TO_LINEAR(b) * a;
      }
      out[j] = toHalf(r); out[j+1] = toHalf(g); out[j+2] = toHalf(b); out[j+3] = toHalf(a);
    }
    const src = new BufferImageSource({ resource: out, width: p.w, height: p.h, format: 'rgba16float', alphaMode: 'premultiplied-alpha' });
    try { src.style.addressModeU = 'clamp-to-edge'; src.style.addressModeV = 'clamp-to-edge'; } catch {}
    page.setTexture(SpineTexture.from(src));   // 官方 API：page.texture＋全 region.texture 一次更新
    n++;
  }
  if (onlyRe) {
    const re = new RegExp(onlyRe, 'i');
    for (const slot of obj.skeleton.slots) {
      if (/light|flare/i.test(slot.data.name) && !re.test(slot.data.name)) {
        try { slot.setAttachment(null); } catch {}
      }
    }
  }
  log('[hdr] 頁面線性化 ' + n + ' 頁（fam=' + (fam || 'null') + ', dir=' + dirName + ', url=' + atlasUrl + '），耗時 ' + (performance.now() - t0).toFixed(0) + 'ms');
}


// ---- camera (lobby_camera_config.json) ----
const CAMERA = { maxScale: 4, weight: 0.5 };
let cam = { x: 0, y: 0, scale: 1 };
let charScale = 1;
let sceneScale = 1;
let sceneXTarget = 0;        // 場景內容水平置中目標（stabilize 依動畫表演空間校正）
let sceneBiasY = 0;
let fitted = false;
let cameraTargetY = 0;     // 相機線骨架（Camera_Pos/Root/All_Layer）的 setup-pose 世界 Y
let downTime = 0;
let downPos = null;
let longPressTimer = null;
let patting = false;
let userActiveAt = 0;
let idleTimer = null;
// HUD idle 的正確語義：任何輸入都是活躍（立刻清除 idle＋刷新時間＋重起計時），
// 只有真正安靜 2.6 秒才進 idle。舊寫法在事件裡拿過期時間戳判斷，導致第一次
// 移動反而關掉 HUD 點擊（且 pointermove 從不刷新，觸控拖曳後 HUD 會卡死）。
function markUserActive() {
  userActiveAt = performance.now();
  hud.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => hud.classList.add('idle'), 2600);
}

// ---- eyes follow cursor (drives the same bones Look_01_M animates) ----
let mouse = { x: -9999, y: -9999, active: false };

function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
const rand = (a, b) => a + Math.random() * (b - a);

// Compute per-layer base fit.
// The in-game camera centres on a marker bone (Camera_Pos / Camera_Root,
// or All_Layer for e.g. CH0070). We scale with the measured visible width
// (view width / 2300 spine units, from device metrology) and place
// the camera line at the vertical centre of the view, which puts the
// character's chest/face mid-screen with the ground near the bottom edge.
function boneWorldY(bone) {
  let y = 0;
  for (let b = bone; b; b = b.parent) y += b.data.y;
  return y;
}
// 以骨架 region/mesh 附著物（attachment）的世界頂點量測實際繪製範圍，
// 排除 setup bounds 中未繪製的空白區域，避免 fit 基準偏移。
// （不依賴 extract.canvas，其座標基準會受 scale/position 影響而失真）
function contentWorldBounds(obj) {
  try {
    const sk = obj.skeleton;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const errs = [];
    for (const slot of sk.slots) {
      const att = slot.getAttachment();
      if (!att) continue;
      if (typeof att.computeWorldVertices !== 'function') { errs.push(`no fns: ${slot.data.name}`); continue; }
      try {
        const len = (att.worldVerticesLength || 8);
        const arr = new Float32Array(Math.max(len, 8));
        if (att.type === 2) att.computeWorldVertices(slot, 0, len, arr, 0, 2);   // mesh
        else att.computeWorldVertices(slot, arr, 0, 2);                          // region 等
        for (let i = 0; i < len; i += 2) {
          const x = arr[i], y = arr[i + 1];
          if (!isFinite(x) || !isFinite(y)) continue;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      } catch (e) { errs.push(`${slot.data.name}: ${e.message}`); }
    }
    if (!isFinite(minX) || maxX <= minX) return { err: errs.slice(0, 4).join(' | ') || 'no content' };
    return { minX, minY, maxX, maxY, errs: errs.slice(0, 2) };
  } catch { return null; }
}

// 遊戲黑邊（UILetterBox，二進制驗證常數）：
//   aspect = max(w,h)/min(w,h)；< 4/3 上下蓋，> 2.17333 左右蓋，中間不管。
// 只蓋畫面不動內容（跟遊戲一致）；HUD/面板在上層不受影響。
const LB_NARROW = 4 / 3, LB_WIDE = 2.173333;
function updateLetterbox() {
  const vw = window.innerWidth || 0, vh = window.innerHeight || 0;
  const bars = {
    lbTop: document.getElementById('lbTop'),
    lbBottom: document.getElementById('lbBottom'),
    lbLeft: document.getElementById('lbLeft'),
    lbRight: document.getElementById('lbRight'),
  };
  if (!vw || !vh) return;
  const landscape = vw >= vh;
  const aspect = Math.max(vw, vh) / Math.min(vw, vh);
  let t = 0, b = 0, l = 0, r = 0;
  if (aspect < LB_NARROW) {
    // 有效高度＝長邊/1.333，差額上下蓋
    const eff = Math.max(vw, vh) / LB_NARROW;
    const bar = (Math.min(vw, vh) - eff) / 2;
    if (landscape) { t = b = Math.max(0, bar); } else { l = r = Math.max(0, bar); }
  } else if (aspect > LB_WIDE) {
    // 有效寬度＝短邊×2.17333，差額左右蓋（橫屏）／上下蓋（直屏）
    const eff = Math.min(vw, vh) * LB_WIDE;
    const bar = (Math.max(vw, vh) - eff) / 2;
    if (landscape) { l = r = Math.max(0, bar); } else { t = b = Math.max(0, bar); }
  }
  const set = (el, x, y, w, h) => {
    if (!el) return;
    if (w <= 0 || h <= 0) { el.style.display = 'none'; return; }
    el.style.display = 'block';
    el.style.left = x + 'px'; el.style.top = y + 'px';
    el.style.width = w + 'px'; el.style.height = h + 'px';
  };
  set(bars.lbTop, 0, 0, vw, t);
  set(bars.lbBottom, 0, vh - b, vw, b);
  set(bars.lbLeft, 0, 0, l, vh);
  set(bars.lbRight, vw - r, 0, r, vh);
}
let lastFitW = -1, lastFitH = -1;   // 上次 fitScene 實際套用的 renderer 尺寸
function fitScene() {
  const vw = app.renderer.width, vh = app.renderer.height;
  updateLetterbox();

  const fitObj = bg || scene;
  let ox = 0, oy = 0, ow = 0, oh = 0;
  if (fitObj) {
    if (bg) {
      // 背景以實際渲染內容為準（貼圖內容 ≠ setup bounds，後者含大量空白）
      try {
        const cb = contentWorldBounds(bg);
        if (cb && cb.maxX > cb.minX && cb.maxY > cb.minY) {
          ox = cb.minX; oy = cb.minY; ow = cb.maxX - cb.minX; oh = cb.maxY - cb.minY;
        }
      } catch {}
    }
    if (!(ow > 0 && oh > 0)) {
      const off = new Vector2(), size = new Vector2();
      try { fitObj.skeleton.getBounds(off, size); } catch { /* fall through to getBounds */ }
      if (size.x > 0 && size.y > 0) {
        ox = off.x; oy = off.y; ow = size.x; oh = size.y;
      } else {
        const b = fitObj.getBounds();
        if (b && b.maxX > b.minX) { ox = b.minX; oy = b.minY; ow = b.maxX - b.minX; oh = b.maxY - b.minY; }
      }
    }
  }
  if (ow > 0 && oh > 0) {
    sceneScale = Math.max(vw / ow, vh / oh);
    sceneBoundsMaxY = oy + oh;
    sceneBoundsCenterY = oy + oh / 2;
    sceneXTarget = vw / 2 - (ox + ow / 2) * sceneScale;
  } else {
    sceneScale = 1;
    sceneXTarget = vw / 2;
  }
  if (bg) {
    const off = new Vector2(), size = new Vector2();
    try { bg.skeleton.getBounds(off, size); } catch {}
    if (size.x > 0 && size.y > 0) { bgCenterX = off.x + size.x / 2; bgCenterY = off.y + size.y / 2; }
  }
  if (scene) {
    const off = new Vector2(), size = new Vector2();
    try { scene.skeleton.getBounds(off, size); } catch {}
    if (size.x > 0 && size.y > 0) { sceneCenterX = off.x + size.x / 2; sceneCenterY = off.y + size.y / 2; }
  }

  if (spine) {
    const camPos =
      spine.skeleton.findBone('Camera_Pos') ||
      spine.skeleton.findBone('Camera_Root') ||
      spine.skeleton.findBone('All_Layer');
    cameraTargetY = camPos ? boneWorldY(camPos) : 962;   // 962 = 遊戲標準相機線
    // 遊戲相機為透視（CameraFovScaler 保持水平 fov 恆定，SPEC §2.1），可見高 =
    // 2·D·tan(vfov/2)；以 spine 單位計除數 = 200·tan(5°)·4/3·D = 23.33·D。
    // 2800 目測值反解 D=119.99 ≈ 120（整數 authored 值）；舊 2900 反解 D=124.3
    // 不整 → 2800 為真值。D=120 → 16:9 可見高 1574.8 spine 單位。
    // 水平 fov 恆定 ⇒ 可見寬固定 2800 spine 單位：charScale = vw/2800。
    // （16:9 時 = vh/1575，與舊值一致；非 16:9 時舊 vh/1575 會過度放大，
    //   實測 1.2565:1 下 ~1.42×——CH0230 與實機錄影並排比對發現。）
    charScale = vw / 2800;
    sceneBiasY = cameraTargetY * charScale;               // 相機線置於畫面垂直中央
  }

  cam.scale = 1;   // 無使用者縮放（zoom/scroll/pinch 已移除）
  cam.x = 0;
  cam.y = 0;
  fitted = true;
  lastFitW = vw; lastFitH = vh;   // resize 自癒守衛用（見 ticker）
  applyCamera(1);
}

function applyCamera(w) {
  const k = clamp(w, 0, 1);
  const vw = app.renderer.width, vh = app.renderer.height;

  if (bg || scene || extras.length) {
    const setTransform = (obj, tx, ty, sc) => {
      const target = (sc !== undefined ? sc : sceneScale) * cam.scale;
      obj.scale.set(
        obj.scale.x + (target - obj.scale.x) * k,
        obj.scale.y + (target - obj.scale.y) * k,
      );
      obj.x += (tx - cam.x - obj.x) * k;
      obj.y += (ty - cam.y - obj.y) * k;
    };
    if (sceneIndependent) {
      // 三獨立物件（Akari）：由 BA 資料堆的 GameObject Transform 還原——
      //   - Akari_home 與 Akari_Scene 的 localPosition(0,-962)/localScale(100) 與父節點完全相同，
      //     故 scene（壽司特寫）在 BA 中與本體共用「完全相同」的變換（同座標系、前景繪製），
      //     沿用本體同一變換（spine.x, spine.y）。
      //   - Akari_BG 的 localPosition(0,0,0) 是 GameObject 軸心；BA 中可視底圖以該軸心為中心繪製、
      //     填滿視窗（lobby root 位於視窗中心）。本專案匯出的骨架原點並非底圖中心（量得偏移約
      //     (748,-196)），故以「內容中心對齊視窗中心」還原 BA 的填滿效果，三者統一以 charScale 繪製。
      const cs = charScale * cam.scale;
      if (bg) {
        // 背景一律沿用人物同一變換（spine.x, spine.y, charScale）。實證：
        // kivo 合併骨架（Yuzu_home_Combined）中 90 個 bg 骨骼的世界座標與我們的
        // 分離 yuzu_bg 完全相同（誤差 <0.001）——合併是「恆等變換」，bg 骨架座標
        // == 人物骨架座標系；CH0060BG_home 的 GameObject 變換亦與本體相同
        // （lobby_transforms.json mode "char"）。底圖大於視窗屬正常（視窗是背景
        // 的檢視區）；舊的「內容置中/cover 縮放」會把底圖縮小下移，正是黑帶來源。
        setTransform(bg, spine.x, spine.y, cs);
      }
      if (scene) setTransform(scene, spine.x, spine.y, cs);
      // 額外骨架（CH0184_00 等）與本體同世界座標系（共享相機線），沿用本體同一變換。
      for (const ex of extras) setTransform(ex, spine.x, spine.y, cs);
    } else {
      const s = sceneScale * cam.scale;
      const csx = charScale * cam.scale;
      if (bg) {
        // 背景填滿視窗：內容中心對齊視窗中心
        setTransform(bg, sceneXTarget, vh * 0.5 - bgCenterY * s);
      }
      if (scene) {
        if (bg) {
          // 前景場景與背景同世界座標系：相對背景中心偏移
          setTransform(scene, sceneXTarget + (sceneCenterX - bgCenterX) * s, vh * 0.5 + (sceneBoundsCenterY - bgCenterY) * s);
        } else {
          // 獨立場景（背景骨架 ≠ 角色骨架）：內容中心對齊視窗中心，避免被推到視窗外；
          // 同骨架場景（場景即角色，如 Fuuka/Momoi/Wakamo）沿用「相機線」定位。
          const sceneYTarget = sceneIndependent
            ? vh * 0.5 - sceneBoundsCenterY * s
            : vh * 0.5 + sceneBiasY;
          setTransform(scene, sceneXTarget, sceneYTarget);
        }
      }
      for (const ex of extras) setTransform(ex, spine.x, spine.y, csx);
    }
  }
  if (spine) {
    const targetS = charScale * cam.scale;
    spine.scale.set(
      spine.scale.x + (targetS - spine.scale.x) * k,
      spine.scale.y + (targetS - spine.scale.y) * k,
    );
    spine.x += (vw / 2 - cam.x - spine.x) * k;
    spine.y += (vh * 0.5 + sceneBiasY - cam.y - spine.y) * k;
  }
}



// ---- voice + lip-sync ----
let audioCtx = null;
let lipAnalyser = null;
let lipActive = false;
const lipBuf = new Uint8Array(1024);

// In-memory lookup of the AudioBuffer (or fallback to a 'duration' probe) for the
// most recently started voice. The reversed-engineered CoDialog coroutine waits
// `audioClip.length + 0.5` seconds after each line — relying on the spine animation
// duration (as the old code did) was wrong because talk_01_M may end before the
// voice finishes (or vice-versa) when the line is short or has trailing ambience.
const voiceLengthCache = new Map();   // voiceId (lower) -> seconds (Promise)

function ensureAudio() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    audioCtx = new AC();
    lipAnalyser = audioCtx.createAnalyser();
    lipAnalyser.fftSize = 512;
    lipAnalyser.smoothingTimeConstant = 0.6;
    lipAnalyser.connect(audioCtx.destination);
  }
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

// Probe the ogg for its duration without downloading it twice: fetch as ArrayBuffer,
// decodeAudioData into an AudioBuffer, cache the length.  Falls back to <audio>
// element's .duration if WebAudio is unavailable.
async function probeVoiceLength(name) {
  const lower = name.toLowerCase();
  const cacheKey = (voiceLang === 'kr' ? 'kr:' : '') + lower;
  if (voiceLengthCache.has(cacheKey)) return voiceLengthCache.get(cacheKey);
  const url = voiceUrl(currentLobbyVoiceFolder, lower);
  const p = (async () => {
    try {
      const ctx = ensureAudio();
      if (ctx) {
        const buf = await fetchRetry(url).then((r) => r.arrayBuffer());
        const ab = await ctx.decodeAudioData(buf);
        return ab.duration;
      }
    } catch (e) {
      // 換格式重試一次（過渡期舊包缺 m4a；解碼不支援也算失敗）
      try {
        const alt = altAudioExt(url);
        if (alt !== url) {
          const buf = await fetchRetry(alt).then((r) => r.arrayBuffer());
          const ab = await ensureAudio().decodeAudioData(buf);
          return ab.duration;
        }
      } catch {}
      // KR 缺檔 → 退回 JP 檔的長度（JP 一定存在；保持 CoDialog 節奏正確）
      if (voiceLang === 'kr') {
        try {
          const jpUrl = withAudioExt(`assets/voice/${currentLobbyVoiceFolder}/${lower}.ogg`);
          const buf = await fetchRetry(jpUrl).then((r) => r.arrayBuffer());
          const ab = await ensureAudio().decodeAudioData(buf);
          return ab.duration;
        } catch {}
      }
      // fall through
    }
    try {
      const a = new Audio(url);
      await new Promise((res) => {
        if (a.readyState >= 1) return res();
        a.addEventListener('loadedmetadata', res, { once: true });
        a.addEventListener('error', res, { once: true });
      });
      return Number.isFinite(a.duration) ? a.duration : 1.5;
    } catch {
      return 1.5;
    }
  })();
  voiceLengthCache.set(cacheKey, p);
  return p;
}

// Drive the mouth bones from live voice amplitude (on top of the baked _M lip sync),
// and the eye bones from the cursor (eyes follow cursor).
//
// Many characters have a CHAINED mouth rig (e.g. Midori: Mouth -> Mouth2 -> ...
// -> Mouth7 -> F_Mouth_11 — 7 levels deep). Applying `scaleY *= boost` to every
// bone in such a chain compounds through the parenting (child inherits an already
// boosted scaleY, then multiplies again), exponentially inflating the mouth.
// To stay within the baked _M animation shape only the ROOT bone of each mouth
// sub-tree (the one with no mouth-named ancestor) gets the boost; all descendants
// inherit the boost naturally via the parent's world transform.
//
// Second hazard: for rigs whose root mouth bone has NO ScaleTimeline in any
// animation (e.g. CH0288 — only the child mouth_XXXX bones are animated), the
// baked animation never resets the root bone's scaleY between frames. A plain
// `scaleY *= boost` then accumulates (1.35^60 ≈ 66M after 1s of loud audio),
// blowing the mouth up. For such bones we must REBASE from the setup value each
// frame (`setupY * boost`) instead of compounding. Whether a bone is safe to
// compound is judged dynamically against the CURRENTLY PLAYING tracks (the Idle
// loop on track 0 + the Talk/Look/Pat clip on track 1), because coverage varies
// per animation (some Talk clips scale the root bone, others don't).
function setupLipHook(target) {
  const skeletonData = target.state.data.skeletonData;
  const bones = skeletonData.bones;
  const mouthRe = /mouth/i;
  const indices = [];
  // Per-animation set of bone indices that have a ScaleTimeline, so the
  // per-frame check is a cheap lookup instead of re-scanning timelines.
  const animScale = new Map();  // Animation -> Set<boneIndex>
  for (const anim of skeletonData.animations) {
    const set = new Set();
    for (const tl of anim.timelines) {
      if (tl instanceof ScaleTimeline) set.add(tl.boneIndex);
    }
    if (set.size) animScale.set(anim, set);
  }
  for (let i = 0; i < bones.length; i++) {
    if (!mouthRe.test(bones[i].name)) continue;
    // Walk up ancestors; if any is also a "mouth" bone, this is a child — skip it.
    let ancestor = bones[i].parent;
    let isRoot = true;
    while (ancestor) {
      if (mouthRe.test(ancestor.name)) { isRoot = false; break; }
      ancestor = ancestor.parent;
    }
    if (isRoot) indices.push(i);
  }
  target._mouthIndices = indices;
  target._mouthAnimScale = animScale;
  target.beforeUpdateWorldTransforms = (self) => {
    // Bones whose scaleY the animation state rewrites this frame (all tracks,
    // including the mixing-out clip). These are reset before we multiply, so
    // compounding is safe; the rest must be rebased every frame.
    const resetSet = new Set();
    const tracks = self.state.tracks;
    for (let t = 0; t < tracks.length; t++) {
      let e = tracks[t];
      while (e) {
        const set = e.animation && self._mouthAnimScale.get(e.animation);
        if (set) for (const i of set) resetSet.add(i);
        e = e.mixingFrom;
      }
    }
    if (lipActive && lipAnalyser && self._mouthIndices.length) {
      lipAnalyser.getByteTimeDomainData(lipBuf);
      let sum = 0;
      for (let i = 0; i < lipAnalyser.fftSize; i++) {
        const v = lipBuf[i] - 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / lipAnalyser.fftSize) / 128;
      const boost = 1 + Math.min(1, rms * 6) * 0.35;
      for (const i of self._mouthIndices) {
        const b = self.skeleton.bones[i];
        if (resetSet.has(i)) b.scaleY *= boost;         // animation resets it every frame
        else b.scaleY = b.data.scaleY * boost;          // never touched by animation — rebase
      }
    } else {
      // No voice: bones that the animation does NOT rewrite must return to their
      // setup scaleY or they'd stay frozen at the last boosted value.
      for (const i of self._mouthIndices) {
        if (resetSet.has(i)) continue;
        const b = self.skeleton.bones[i];
        if (b.scaleY !== b.data.scaleY) b.scaleY = b.data.scaleY;
      }
    }
    applyEyeFollow(self);
    updateIkDrag();   // generic SpineDragIK bone driver (zone path; no-op otherwise)
    if (pinchActive && interactionMode === 'pinch') updatePinch();
    if (handFollowActive && interactionMode === 'handfollow' && !ikDrag) updateHandFollow();
  };
}

// ---- eyes follow the pointer ----
// Mechanism (VERIFIED against the skeleton rig + BA2LW MainControl recreation):
//   * Every lobby skeleton rigs the whole face on two master "touch" bones:
//     `Touch_Point` (pat) and `Touch_Eye` (look). Transform constraints bind the
//     eye globes (mix ~0.10-0.15), eyebrows, nose, mouth, halo and hair to
//     `Touch_Eye_Key` (a CHILD of Touch_Eye) — so moving `Touch_Eye` makes the
//     eyes track.
//   * Look_01_M is only a single-keyframe pose on the 4 eye-globe bones
//     (dur 0.00). The game plays it on Track 1 (Loop=1) as the "look mode" clip,
//     but the actual tracking is the per-frame Touch_Eye movement toward the
//     pointer, clamped to a radius and eased with a look speed (BA2LW:
//     lookBone.SetPositionSkeletonSpace(clamp(mouse)) + MoveTowards).
let lookBone = null;
let LOOK_RADIUS_UNITS = 180;  // max Touch_Eye offset from its rest pose (spine units)
let LOOK_SPEED = 6;           // ease rate (1/s)

function setupEyes() {
  lookBone = null;
  if (!spine) return;
  lookBone = spine.skeleton.findBone('Touch_Eye') || spine.skeleton.findBone('Touch_Eye_Key') || null;
  log(lookBone ? `眼睛跟隨: ${lookBone.data.name} 骨骼` : '眼睛跟隨: 無 Touch_Eye 骨骼');
}

// Place `bone` at the given world (skeleton space) position by solving its local
// transform against its parent (bone.x/y are relative to the parent).
function setBoneWorld(bone, wx, wy) {
  const p = bone.parent;
  if (!p) { bone.x = wx; bone.y = wy; return; }
  const l = p.worldToLocal({ x: wx, y: wy });
  bone.x = l.x; bone.y = l.y;
}

let lastEyeFollowT = 0;
function applyEyeFollow(self) {
  const bone = lookBone;
  if (!bone || !self.skeleton) return;
  const now = performance.now() / 1000;
  const dt = Math.min(0.05, Math.max(0, now - (lastEyeFollowT || now)));
  lastEyeFollowT = now;
  if (state.busy === 'look') {
    // Zone path drives Touch_Eye through the generic IK driver (per-lobby
    // rect + speed from the prefab); legacy path keeps the circle clamp.
    if (ikDrag && ikDrag.kind === 'look') return;
    // 抓眼：Touch_Eye 朝指標移動（clamp 到 LOOK_RADIUS_UNITS 內），constraints 帶動全臉。
    const c = self.worldTransform.applyInverse({ x: mouse.x, y: mouse.y });
    const rest = bone.parent.localToWorld({ x: bone.data.x, y: bone.data.y });
    let dx = c.x - rest.x, dy = c.y - rest.y;
    const d = Math.hypot(dx, dy);
    if (d > LOOK_RADIUS_UNITS) { dx *= LOOK_RADIUS_UNITS / d; dy *= LOOK_RADIUS_UNITS / d; }
    const k = clamp(LOOK_SPEED * dt, 0, 1);
    setBoneWorld(bone,
      bone.worldX + (rest.x + dx - bone.worldX) * k,
      bone.worldY + (rest.y + dy - bone.worldY) * k);
  } else {
    // 其餘情況（idle / talk / pat / 釋放後）緩慢回歸 setup pose，眼睛不再盯指標。
    const k = Math.max(clamp(LOOK_SPEED * dt, 0, 1), 0.06);
    if (Math.abs(bone.x - bone.data.x) < 0.01 && Math.abs(bone.y - bone.data.y) < 0.01) {
      bone.setToSetupPose();
      return;
    }
    bone.x += (bone.data.x - bone.x) * k;
    bone.y += (bone.data.y - bone.y) * k;
  }
}

// ---- advanced interactions: Pinch (拖曳捏頰) / Touch (戳) / HandFollow (手部跟隨) ----
// VERIFIED straight from the game skeletons (all 277 lobbies scanned):
// only 10 newer lobbies carry non-standard gesture animations, each with a
// distinct clip set & trigger (see assets/data scan notes):
//   Pinch_01_M / Pinch_02_M + PinchEnd_01_M   -> drag-stretch on the face
//   Touch_01_M / Touch_02_M + TouchEnd_01_M   -> tap / poke on the face
//   HandFollow_01_M / _02_M + HandFollowEnd   -> drag anywhere, hand follows cursor
// Detection is per-lobby and driven by the loaded skeleton's animation names
// (no external config file to keep in sync). These special gestures take priority
// over the base 摸頭 (Pat) on the face region for the characters that own them.
let interactionMode = null;    // 'pinch' | 'touch' | 'handfollow' | null
let pinchActive = false;       // pinch drag in progress
let handFollowBone = null;     // skeleton position bone driven toward the cursor
let handFollowActive = false;

function setupInteraction() {
  interactionMode = null;
  pinchActive = false;
  handFollowBone = null;
  handFollowActive = false;
  if (!spine) return;
  // mode priority: pinch > touch > handfollow (mirrors each lobby's primary gesture)
  if (has('Pinch_01_M') || has('Pinch_01') || hasAny('Pinch_')) interactionMode = 'pinch';
  else if (has('Touch_01_M') || hasAny('Touch_')) interactionMode = 'touch';
  else if (has('HandFollow_01_M') || hasAny('HandFollow_')) interactionMode = 'handfollow';
  if (interactionMode) {
    // pick a hand/arm position bone for the HandFollow cursor-tracking (in order
    // of preference; the game keys these `*_hand_Pos*` / `*_LowArm_Pos` bones).
    const pref = ['R_hand_Pos', 'L_hand_Pos2', 'R_LowArm_Pos', 'L_LowArm_Pos',
      'R_lowerarm_rot', 'R_hand_rot', 'L_hand_rot', 'R_UpperArm_Pos', 'L_UpperArm_Pos'];
    for (const name of pref) {
      const b = spine.skeleton.findBone(name);
      if (b) { handFollowBone = b; break; }
    }
  }
  if (interactionMode) log(`進階互動: ${interactionMode}${handFollowBone ? ` (hand=${handFollowBone.data.name})` : ''}`);
  else log('進階互動: 無 (標準 Pat/Look/Talk)');
}

// ---- Pinch (拖曳捏頰) ----
// 按住 → 依 clip_graph 播 Pinch_01_M（舊 lobby 直接循環 / 現代 lobby 一次後自動
// 接 Pinch_02_M 循環）。釋放 → PinchEnd。遊戲本身即「01 一次 → 02
// 循環」的 SpineClip 鏈（FM=PlayNext，見 clip_graph.json），不需額外距離推圖。
function startPinch(rec = null) {
  if (!spine || pinchActive) return;
  if (state.busy === 'preview') return;
  if (state.introBlock) return;
  if (!isInteractionAvailable() || !isIdleForInteraction()) return; // OnPress gates
  if (state.busy === 'talk' && !isInteractionAvailable()) return;
  const fallback = has('Pinch_01_M') ? 'Pinch_01_M' : (has('Pinch_01') ? 'Pinch_01' : null);
  const clips = gestureClips(rec, fallback, () => resolveEndClip(fallback || 'Pinch_01_M'));
  if (!clips.exact && !clips.main) return;
  clearTimers();
  pinchActive = true;
  state.busy = 'pinch';
  state.pinchClipEnd = clips.end;
  blockInteraction('pinch', true);
  if (clips.main) playHoldGesture(clips.main);
  else spine.state.setEmptyAnimation(3, 0);
  log('捏頰 (拖曳)');
}

function updatePinch() {
  // 臉頰拉伸深度已由動畫自身鏈（Pinch_01→Pinch_02 循環）演進，此處保留為空。
  if (!spine || !pinchActive) return;
}

function endPinch() {
  if (!spine || !pinchActive) return;
  pinchActive = false;
  state.busy = null;
  const endName = state.pinchClipEnd === undefined ? resolveEndClip('Pinch_01_M') : state.pinchClipEnd;
  playGestureEnd(endName);
  state.pinchClipEnd = null;
  finishGestureBlock('pinch', endName, 1200);
  log('捏頰結束');
}

// ---- Touch (戳) ----
// 按住臉部 → Touch_01_M（一次）自動接 Touch_02_M 循環至釋放；點一下 → quick
// poke（._01 短暫後 immediately TouchEnd）。釋放播 TouchEnd —— CH0347 底線
// 版 Touch_End_01_M 由 resolveEndClip 解析。移除舊的 700ms 硬排程（遊戲是
// press-and-hold，非 tap-and-release-after-timeout）。
function startTouch(rec = null) {
  if (!spine) return;
  if (state.busy === 'preview') return;
  if (state.introBlock) return;
  if (!isInteractionAvailable() || !isIdleForInteraction()) return; // OnPress gates
  if (state.busy === 'talk' && !isInteractionAvailable()) return;
  const fallback = has('Touch_01_M') ? 'Touch_01_M' : (has('Touch_02_M') ? 'Touch_02_M' : null);
  const clips = gestureClips(rec, fallback, () => resolveEndClip(fallback || 'Touch_01_M'));
  if (!clips.exact && !clips.main) return;
  clearTimers();
  state.busy = 'touch';
  state.touchClipEnd = clips.end;
  blockInteraction('touch', true);
  if (clips.main) playHoldGesture(clips.main);
  else spine.state.setEmptyAnimation(3, 0);
  log('戳 / 觸摸');
}
function endTouch() {
  if (!spine || state.busy !== 'touch') return;
  state.busy = null;
  const endName = state.touchClipEnd === undefined ? resolveEndClip('Touch_01_M') : state.touchClipEnd;
  playGestureEnd(endName);
  state.touchClipEnd = null;
  finishGestureBlock('touch', endName, 1200);
  log('觸摸結束');
}

// ---- HandFollow (手部跟隨) ----
// 拖曳任意處：hand bone 朝指標移動（eased），動畫走 HandFollow_01→02 循環鏈
// （CH0310 Track2 / CH0334 Track1）。釋放播 HandFollowEnd。移除舊的
// pointer-move pulse 換圖——遊戲的 02 是循環維持，由 PlayNext 鏈自動接上。
function startHandFollow(rec = null) {
  if (!spine || handFollowActive) return;
  if (state.busy === 'preview') return;
  if (state.introBlock) return;
  if (!isInteractionAvailable() || !isIdleForInteraction()) return; // OnPress gates
  if (state.busy === 'talk' && !isInteractionAvailable()) return;
  const clips = gestureClips(rec, 'HandFollow_01_M', () => resolveEndClip('HandFollow_01_M'));
  if (!clips.exact && !clips.main) return;
  clearTimers();
  handFollowActive = true;
  state.busy = 'handfollow';
  state.handClipEnd = clips.end;
  blockInteraction('handfollow', true);
  if (clips.main) playHoldGesture(clips.main);
  else spine.state.setEmptyAnimation(3, 0);
  log('手部跟隨');
}

function updateHandFollow() {
  if (!spine || !handFollowActive || !handFollowBone) return;
  // drive the hand position bone toward the cursor (eased), inside its rig.
  const rest = handFollowBone.parent.localToWorld({ x: handFollowBone.data.x, y: handFollowBone.data.y });
  const c = spine.worldTransform.applyInverse({ x: mouse.x, y: mouse.y });
  let dx = c.x - rest.x, dy = c.y - rest.y;
  const d = Math.hypot(dx, dy);
  const max = 220;
  if (d > max) { dx *= max / d; dy *= max / d; }
  const k = 0.35;
  setBoneWorld(handFollowBone,
    handFollowBone.worldX + (rest.x + dx - handFollowBone.worldX) * k,
    handFollowBone.worldY + (rest.y + dy - handFollowBone.worldY) * k);
}

function endHandFollow() {
  if (!spine || !handFollowActive) return;
  handFollowActive = false;
  state.busy = null;
  const endName = state.handClipEnd === undefined ? resolveEndClip('HandFollow_01_M') : state.handClipEnd;
  playGestureEnd(endName);
  state.handClipEnd = null;
  finishGestureBlock('handfollow', endName, 1400);
  log('手部跟隨結束');
}

// ---- input routing for the special gestures ----
// Dispatched directly inside the pointer handlers (see onPointerDown / Move / Up):
//   pinch / touch consume the face region (replacing Pat), handfollow owns the
//   drag anywhere (replacing Look). Detection is driven by setupInteraction().

let currentLobbyVoiceFolder = null;
// 語音語言：jp（預設）/ kr。KR 資料夾 = voice/KR_<Folder 去 JP_>；缺檔 fallback JP。
let voiceLang = (() => {
  try { return localStorage.getItem('ba_voiceLang') === 'kr' ? 'kr' : 'jp'; }
  catch { return 'jp'; }
})();
function voiceUrl(folder, name) {
  const f = (voiceLang === 'kr') ? folder.replace(/^JP_/, 'KR_') : folder;
  return assetUrl(`assets/voice/${f}/${name}.${audioExt}`);
}
// 音訊格式選擇（iOS WebKit 不播 ogg）：ogg 優先（現有行為不變），
// 不支援才用包內同名 m4a；兩者皆無才提示。swap 集中在此一處。
let audioExt = 'ogg';
function probeAudioFormat() {
  try {
    const a = new Audio();
    if (!a.canPlayType) return 'ogg';
    // 只有 "probably" 才算真的能播 ogg：iOS Safari 17.4~18.3 對
    // `audio/ogg; codecs="vorbis"` 回 "maybe"（認 codec 但容器不支援）——
    // 舊版把 "maybe" 當可以，結果 iOS 選了 ogg → 語音/BGM 全靜音，
    // 而且不會去下載 voice-m4a 包。m4a 一定可用（Safari 原生 AAC）。
    const ogg = a.canPlayType('audio/ogg; codecs="vorbis"');
    if (ogg === 'probably') return 'ogg';
    const m4a = a.canPlayType('audio/mp4; codecs="mp4a.40.2"') || a.canPlayType('audio/x-m4a') || a.canPlayType('audio/aac');
    if (m4a) return 'm4a';
    if (ogg) return 'ogg';   // 只有 maybe：沒有 m4a 時仍可一試（失敗會退回）
  } catch {}
  return 'ogg';
}
function withAudioExt(url) {
  if (audioExt === 'm4a') return String(url).replace(/\.ogg$/i, '.m4a');
  return url;
}
// 另一個格式的同名檔（fallback 用；相同即回傳原值）
function altAudioExt(url) {
  const u = String(url);
  if (/\.m4a$/i.test(u)) return u.replace(/\.m4a$/i, '.ogg');
  if (/\.ogg$/i.test(u)) return u.replace(/\.ogg$/i, '.m4a');
  return u;
}
// 單次換格式重試（過渡期舊包缺 m4a、或檔案損壞時）：同 element 換 src 再播一次。
function armAudioFallback(audio, url) {
  try {
    audio.addEventListener('error', () => {
      if (audio.dataset.extFb) return;
      audio.dataset.extFb = '1';
      const alt = altAudioExt(url);
      if (alt === url) return;
      audio.dataset.extSwapped = '1';
      try { audio.src = alt; audio.play().catch(() => {}); } catch {}
    });
  } catch {}
}
let voiceCalls = 0;
// 逐字稿查詢（lobby_subtitle.json：voiceId -> { jp, tw, en } 或字串）。
// GL dump 未含 memorial lobby 逐字稿，此檔現為空，放入資料即可自動顯示。
let SUBTITLES = null;
let CHAR_PROFILES = null;   // char_profiles.json（角色檔案/簡介，LocalizeCharProfile）
// lobby_timelines.json：BA PlayableDirector 的 spine 播放軌道（每 lobby 多段開場排程）
let TIMELINES = null;
// lobby_spine_pools.json：主 SpineBase 序列化的 idle / idleBaseRandom clip pool
// （PlayBaseRandomClip 只為這份 pool 開隨機 coroutine；不是所有 PlayMode=3）
let POOLS = null;
// DialogType per voice (assets/data/lobby_dialog_types.json, from the GL
// CharacterDialogExcel table): "Talk" (Lobby_balloon) / "Think" (Lobby_balloon2)
// / "UITalk" (Common_Balloon_Type2). Missing voice -> "Talk" (newest JP-only
// lobbies are not in the GL table yet).
let DIALOG_TYPES = null;
async function loadSubtitles() {
  try {
    SUBTITLES = await fetchRetry('assets/data/lobby_subtitle.json').then(r => r.json());
  } catch (e) {
    SUBTITLES = {};
  }
  try {
    DIALOG_TYPES = await fetchRetry('assets/data/lobby_dialog_types.json').then(r => r.json());
  } catch (e) {
    DIALOG_TYPES = {};
  }
}
function dialogTypeFor(voiceId) {
  if (!DIALOG_TYPES) return 'Talk';
  return DIALOG_TYPES[voiceId] ?? DIALOG_TYPES[voiceId.toLowerCase()] ?? 'Talk';
}
function subtitlePick(voiceId) {
  if (!SUBTITLES) return null;
  // 序幕音效（memoriallobby_0_N，如睡衣優香咀嚼聲）：當 SFX 處理——有聲音、
  // 不彈氣泡、不列入台詞表（同 Airi 舔冰淇淋的裸 _0）。表格裡若掛著文字
  // 也是誤植（whisper/規則稿錯位），一律視同 miss。
  if (/_memoriallobby_0_\d+$/i.test(voiceId)) return null;
  const id = voiceId.toLowerCase();
  // 先命中者若是「空殼」（dict 內 jp/tw/en/kr 全空字串，fuse 管線對未匹配
  // 事件的佔位條目，v2026.0827.1 起混入 2,527 筆）視同 miss，繼續往下找
  // lowercase/退化匹配——否則骨架事件字串（MixedCase）會被空殼擋掉，氣泡全滅。
  const useful = (x) => x != null && (typeof x === 'string' ? !!x : Object.values(x).some(Boolean));
  let hit = [SUBTITLES[voiceId], SUBTITLES[id]].find(useful);
  // 表格條數與音檔拆句不同步（如 Shiroko：表格 G1..G4 各1條，音檔 _1.._4 單檔；
  // 但同角色另一皮膚 DevName 撞名時，規則稿可能只剩 _G_I 形式）——
  // 單 index 語音退化匹配「同群組第一條」的翻譯。
  if (hit == null) {
    const m = id.match(/^(.+_memoriallobby_\d+)$/);
    if (m) hit = SUBTITLES[m[1] + '_1'];
  }
  if (!useful(hit)) return null;
  if (typeof hit === 'string') return { text: hit, lang: null };
  // 字幕語言跟隨介面語言（langMode：tw/jp/cn/en/kr）；無該語言時 fallback：
  // cn→tw、kr→jp，再退到任一可用語言。
  const pref = [];
  if (langMode) pref.push(langMode);
  if (langMode === 'cn') pref.push('tw');
  if (langMode === 'kr') pref.push('jp');
  pref.push('jp', 'tw', 'en');
  for (const k of pref) {
    if (hit[k]) return { text: hit[k], lang: k === 'cn' ? 'tw' : k };
  }
  for (const k of ['jp', 'tw', 'en', 'kr']) {
    if (hit[k]) return { text: hit[k], lang: k };
  }
  return null;
}
function subtitleFor(voiceId) {
  const r = subtitlePick(voiceId);
  return r ? r.text : null;
}
// Language the balloon text was picked from (drives the game's font swap:
// tw/zh -> Noto Sans TC, ja/jp/kr/en -> Malgun Gothic, en fallback Noto Sans).
function subtitleLang(voiceId) {
  const r = subtitlePick(voiceId);
  return r ? r.lang : null;
}
function showChat(name, text) {
  chatName.textContent = name || '';
  chatText.textContent = text || '';
  if (!chatDialog.classList.contains('show')) {
    // First show of this dialog: capture the spine ROOT (the lobby container
    // origin in the app's model) as the anchor so the box stays put for the
    // whole talk; later lines only re-fit the text. The container never moves.
    if (spine) {
      const g = spine.toGlobal({ x: 0, y: 0 });
      chatAnchor = { x: g.x, y: g.y };
    }
  }
  chatDialog.classList.add('show');
  positionChat();
}
function hideChat() {
  chatAnchor = null;
  chatDialog.classList.remove('show');
}

// The balloon auto-sizes to its text (label + NGUI anchor padding L79 R59 T45
// B44); the 9-slice borders stay at their native sprite size (L80 R50 T84 B60
// × bs) and only the middle stretches, exactly like an NGUI sliced sprite, with
// the tail jutting out of the sprite's LEFT edge (measured apex: balloon x3/y66,
// balloon2 x4/y51).
// Each lobby carries its own sprite flip (see positionChat: H moves the tail to
// the right edge, V mirrors it vertically), mirroring the LobbyCH*.prefab mFlip.
// Round-3 position: the box is placed by its TOP-left corner at the Talk
// origin (frame top = Talk height exactly) and grows downward with line
// count. Talk/ChatDialog offsets (tx, ty) live in the LOBBY ROOT's unit space
// (scale 1 — e.g. CH0239 = (-208,+429)), and skUp=962 is the spine-root offset
// in the same space (lobby root → spine root localPosition (0,-962)).
// They share the character's world projection (charScale), NOT the balloon's
// own UI render scale (bs = vw/3000, which sizes only the sprite/text).
// Mixing them (old code) drifts the balloon off the head as charScale changes.
function positionChat() {
  if (!chatDialog.classList.contains('show')) return;
  const bs = window.innerWidth / 3000;   // NGUI canvas scale (balloon SIZE only)
  const ws = charScale * (cam?.scale || 1);   // 世界投影（角色同款）：定位用
  chatDialog.style.bottom = 'auto';
  chatDialog.style.transform = 'none';
  const bw = chatDialog.offsetWidth, bh = chatDialog.offsetHeight;
  const ax = chatAnchor ? chatAnchor.x : (spine ? spine.x : window.innerWidth / 2);
  const ay = chatAnchor ? chatAnchor.y : (spine ? spine.y : window.innerHeight);
  const a = CHAT_ANCHORS[currentLobby] || { tx: 0, ty: 0, skY: -962 };
  // Think (OS) bubble sits at a DIFFERENT position from Talk in the prefab
  // (extracted per-lobby as thinkOffsetX/Y in lobby_chat_anchors.json).
  let tx = a.tx, ty = a.ty;
  if (chatDialog.dataset.dtype === 'Think') {
    tx += (a.thinkOffsetX || 0);
    ty += (a.thinkOffsetY || 0);
  }
  // Per-lobby NGUI UISprite mFlip (0=none,1=H,2=V,3=both, from LobbyCH*.prefab).
  // The balloon sprite's tail hangs on the LEFT edge, so H mirrors it to point
  // right and V mirrors it vertically. chatText is a sibling above the bubble,
  // so it is NOT flipped; only the 9-slice border + tail are.
  const flip = a.flip || 0;
  const tfx = (flip & 1) ? 'scaleX(-1)' : '';
  const tfy = (flip & 2) ? 'scaleY(-1)' : '';
  chatBubble.style.transform = tfx + (tfx && tfy ? ' ' : '') + tfy || 'none';
  const skUp = -a.skY;
  let x = ax + tx * ws;
  // Flipped lobbies (mFlip bit0 = H) mirror the whole box about the spine root:
  // the tail (now on the right edge) must face the character, so the balloon
  // sits on the OPPOSITE side at the same tail-to-root distance the prefab
  // authored. Verified vs game data: 76/98 mFlip=1 lobbies have tx>0, which
  // unmirrored would leave the right-pointing tail facing AWAY from the head.
  if (flip & 1) x = ax - tx * ws - bw;
  // 頂固定：遊戲框頂＝Talk 原點高度（錨點證明：框頂＝label 頂＋45＝Talk 高），
  // 行數增加向下長。舊碼底固定向上長，多行時整顆上飄。
  let y = ay - (skUp + ty) * ws;
  const maxX = window.innerWidth - bw - 6;
  if (x < 6) x = 6;
  if (x > maxX) x = maxX;
  if (y < 6) y = 6;
  if (y + bh > window.innerHeight - 6) y = window.innerHeight - 6 - bh;
  if (y < 6) y = 6;
  chatDialog.style.left = x + 'px';
  chatDialog.style.top = y + 'px';
}
function speakerName() {
  const rec = studentForLobby(currentLobby);
  return (rec && rec[langField(langMode)]) || (rec && (rec.name_tw || rec.name_en || rec.name_jp)) || prettyName(currentLobby);
}
// 目前角色的邏輯 ID（如 "Airi"），來自 lobby_voice_schedule.json。
function speakerCharacterId() {
  return SCHEDULE?.lobbies?.[currentLobby]?.characterId || null;
}

// Returned by playVoice() so callers (CoDialog-style coroutines) can `await` the
// end-of-line event with the precise `audioClip.length + 0.5` pacing that the
// real client uses.
function playVoice(voiceId) {
  voiceCalls++;
  const name = voiceId.toLowerCase();
  const jpBase = withAudioExt(`assets/voice/${currentLobbyVoiceFolder}/${name}.ogg`);
  const base = voiceUrl(currentLobbyVoiceFolder, name);
  const audio = new Audio(base);
  armAudioFallback(audio, base);
  lastVoiceAudio = audio;   // 單句試播用：中斷暫停＋進度條
  const ctx = ensureAudio();
  if (ctx) {
    try {
      const src = ctx.createMediaElementSource(audio);
      src.connect(lipAnalyser);
    } catch (e) {
      console.warn('[lobby] media element source 失敗', e);
    }
  }
  const stopLip = () => { lipActive = false; };
  // Resolves on ended/error/play-rejection so playTalk() can never hang waiting
  // on a voice that neither ends nor errors (e.g. autoplay-blocked audio).
  let resolveEnd;
  const endPromise = new Promise((r) => { resolveEnd = r; })
    .then(() => new Promise((r) => setTimeout(r, 500)));
  const done = () => {
    stopLip();
    if (!dialogActive) {
      // CoDialog pacing: a standalone line (intro greeting) holds the balloon
      // for `audioClip.length + 0.5` then closes it — never instantly.
      endPromise.then(() => hideChat());
    }
    resolveEnd();
  };
  audio.onplay = () => {
    lipActive = true;
    // 字幕：lobby_subtitle.json（whisper 驗證逐句稿 + GL 多語）。
    // 查無條目＝SFX（如 airi_memoriallobby_0 舔冰淇淋音效，設計上就沒有台詞）
    // → 直接跳過氣泡。絕不可 fallback 到隨機台詞池（會冒出不相干的日文）。
    const text = subtitleFor(voiceId);
    const lang = subtitleLang(voiceId);
    if (!text) return;
    chatDialog.dataset.lang = lang || '';
    // Balloon style follows the line's DialogType (Think = OS bubble
    // Lobby_balloon2, Talk = Lobby_balloon; UITalk would use Common_Balloon_Type2).
    chatDialog.dataset.dtype = dialogTypeFor(voiceId);
    showChat(speakerName(), text);
  };
  audio.onended = done;
  // 介紹面板同步：播出聲才標記（play 事件），播完/失敗立刻清（不等氣泡）。
  // preview 進行中一律讓路（由試播自己管理 UI）。
  audio.addEventListener('play', () => onTalkVoicePlay(voiceId, audio));
  audio.addEventListener('ended', () => onTalkVoiceEnd(voiceId));
  audio.addEventListener('error', () => onTalkVoiceEnd(voiceId));
  audio.onerror = () => {    // KR 模式缺檔 → 靜默退回 JP 語音（換 src 重播一次）
    if (audio.dataset.extSwapped && !audio.dataset.extPlayed) {
      audio.dataset.extPlayed = '1';   // 換格式重播中，等它的 ended/error 再結
      return;
    }
    if (voiceLang === 'kr' && !audio.dataset.jpFallback) {
      audio.dataset.jpFallback = '1';
      audio.src = jpBase;
      audio.play().catch(done);
      return;
    }
    done();
  };
  audio.play().catch(done);
  // Save as last seen voice promise so playTalk() can await it for CoDialog pacing.
  lastVoicePromise = endPromise;
  lastVoiceName = voiceId;
  nextVoiceToken();   // bump the token so playTalk() detects a new voice fired
  return endPromise;
}

function onAnimationEvent(_entry, ev) {
  // Voice-event format in BA MemorialLobby skeletons — VERIFIED by dumping the
  // SkeletonBinary EventTimelines: the generic marker event is named "Talk"
  // (ev.data.name) while the REAL voice id lives in ev.stringValue, e.g.
  //   EventTimeline frames=2
  //     t=1.333 ev.data.name="Talk"  ev.stringValue="Airi_MemorialLobby_1_1"
  //     t=8.600 ev.data.name="Talk"  ev.stringValue="Airi_MemorialLobby_1_2"
  // (Reading ev.data.name alone made every line fire a bogus playVoice("Talk")
  // against the non-existent talk.ogg, erroring instantly and cutting the whole
  // talk animation short.) lowercase id + voiceFolder -> /assets/voice/<Folder>/<id>.ogg.
  if (animActive) return;   // 逐幀匯出自行驅動語音/嘴型/對話框（非即時，時間軸驅動）
  if (preview) return;        // 單句試播中：時間軸上的其他句不許插播（防重音/搶氣泡）
  if (!ev || !ev.data) return;
  let voiceId = (ev.stringValue || ev.data.stringValue || ev.data.name || '').trim();
  if (!voiceId) return;
  // Strip path-like prefixes some JP skeletons use (e.g. "Sound/CH0344_…", "sound/…", "Talk/…").
  voiceId = voiceId.replace(/^[A-Za-z]+\//, '');
  // VERIFIED: Media stores files by lowercase id (e.g. airi_memoriallobby_1_1.ogg)
  // and missingMedia records that FILENAME. Compare against the lower id, exactly
  // the key playVoice() uses, so the two known-missing files are actually skipped.
  if (voiceSkip.has(voiceId.toLowerCase())) return;
  // The generic "Talk" marker (and any other non-voice id) has no matching .ogg;
  // filter against the character's known voice list so it never fires a bogus
  // playVoice (which errored and cut the whole talk short).
  if (validVoices && !validVoices.has(voiceId.toLowerCase())) return;
  // Some events fire twice in close succession (e.g. from overlapping tracks);
  // dedupe identical voices within 500 ms.
  const now = performance.now();
  if (voiceId === lastVoiceId && now - lastVoiceTime < 500) return;
  lastVoiceId = voiceId;
  lastVoiceTime = now;
  playVoice(voiceId);
}

let lastVoiceId = null;
let lastVoiceTime = 0;
const voiceSkip = new Set();
// CoDialog balloon lifecycle: the box is ONE persistent element for the whole
// talk (text switches in place per line) and only closes after the LAST line's
// `audioClip.length + 0.5` hold — never at each voice's end. Non-dialog lines
// (e.g. the Start_Idle_01 greeting) still close on their own.
let dialogActive = false;   // true while a playTalk() dialog is running
let dialogSession = 0;      // guards the balloon watcher against stale closes
let validVoices = null;   // 合法語音檔名集合（voice_index.json[characterId]），過濾泛用事件
let VOICE_INDEX = {};     // characterId -> 該角色語音檔名清單

// ---- BGM ----
let bgmAudio = null;
let bgmOn = true;

let bgmFilename = null;   // 目前 lobby 的 BGM 檔名（串流下載完成後重試用）
function setBgm(filename) {
  bgmFilename = filename || null;
  if (bgmAudio) {
    bgmAudio.pause();
    bgmAudio.src = '';
    bgmAudio = null;
  }
  // 標題 BGM 接手時停掉 intro PV 音軌，避免兩首同時響
  if (_introAudio) { _introAudio.pause(); _introAudio = null; }
  if (!bgmOn || !filename) return;
  const bgmUrl = withAudioExt(assetUrl(`assets/bgm/${filename}`));
  const audio = new Audio(bgmUrl);
  audio.loop = true;
  audio.volume = 0.42;
  // 串流模式首次進大廳：pack 下載中 SW cache 尚無此檔 → network 404。
  // 標記失敗，等 ensureLobbyAssets 完成後由 retryBgm() 再播一次。
  // 換格式重試一次（過渡期舊包缺 m4a）：成功就不算失敗。
  audio.addEventListener('error', () => {
    if (!audio.dataset.extFb) {
      audio.dataset.extFb = '1';
      const alt = altAudioExt(bgmUrl);
      if (alt !== bgmUrl) {
        try { audio.src = alt; audio.play().catch(() => {}); return; } catch {}
      }
    }
    if (bgmAudio === audio) bgmAudio = null;
    console.warn(`[bgm] ${filename} 無法載入（串流包未含或尚在下載）`);
  });
  audio.play().catch(() => {});
  bgmAudio = audio;
}
// BGM 檔案隨 lobby pack 下載；串流首入時可能晚於 setBgm() 就緒 → 補播一次
function retryBgmIfSilent() {
  if (!bgmOn && !bgmAudio) return;
  if (bgmAudio && !bgmAudio.paused && bgmAudio.readyState > 2) return;   // 正常播放中
  const file = bgmFilename || (currentLobby && bgmForLobby(currentLobby));
  if (file && bgmOn) setBgm(file);
}

function toggleBgm() {
  bgmOn = !bgmOn;
  btnCtlBgm.classList.toggle('off', !bgmOn);
  if (!bgmOn && bgmAudio) {
    bgmAudio.pause();
  } else if (bgmOn) {
    setBgm(bgmForLobby(currentLobby));
  }
  log(`BGM: ${bgmOn ? '開' : '關'}`);
}

// ---- 桌布：全螢幕前景/電池暫停（main 端 wallpaper.js 下發）----
// 暫停＝ticker 停止＋BGM 靜音（使用者正看全螢幕內容時，背景不該耗 GPU/出聲）
let wallpaperPaused = false;
function setWallpaperPaused(p) {
  p = !!p;
  if (p === wallpaperPaused) return;
  wallpaperPaused = p;
  try { if (p) app.ticker.stop(); else app.ticker.start(); } catch {}
  try {
    if (bgmAudio) {
      if (p) bgmAudio.pause();
      else if (bgmOn) bgmAudio.play().catch(() => {});
    }
  } catch {}
}

// BGM 對照以角色核心名建檔（如 Airi_home），但 currentLobby 可能是資源複製版
// （Airi0_home）。用 lobbyGroupInfo 的核心名 + 大小寫不敏感去比對。
function bgmForLobby(name) {
  if (!name || !BGM_MAP) return null;
  if (BGM_MAP[name]) return BGM_MAP[name];
  const core = lobbyGroupInfo(name).core;
  if (!core) return null;
  const want = core + '_home';
  const hit = Object.keys(BGM_MAP).find(k => k.toLowerCase() === want.toLowerCase() || k.toLowerCase() === core);
  return hit ? BGM_MAP[hit] : null;
}

// ---- behavior (mimics the in-game spine playback model) ----
//   Track 0: Start_Idle_01 (once) -> Idle_01 (loop)
//   Track 1: reactive _M (talk/look/pat, lip + mouth)
//   Track 2: reactive _A (secondary, synced with _M)
// State mirrors the fields at [SpineCharacter+0xc8 / +0xa8 / +0xa0]:
//   blockList               ⇔ List<object> [+0xc8] – requester instances that are
//                                               currently blocking interactions
//                                               (in-game: ChatDialog.<CoDialog>
//                                               calls BlockInteraction(this, true)
//                                               when a dialog starts, and
//                                               BlockInteraction(this, false) only
//                                               after the last line finishes).
//   blockInteractionOnPlay  – Player-side guard: a hold gesture or dialog owns the
//                                               character, so autonomy/voice lines
//                                               stay paused.  NOTE: this is NOT
//                                               SpineCharacter+0xb0 — that byte is
//                                               MuteVoice.  The real
//                                               BlockInteractionOnPlay is a
//                                               per-clip field (SpineClip+0x68)
//                                               used by IsIdle rule 2 below.
const state = {
  busy: null,                 // 'talk' | 'look' | 'pat' | null
  blockInteractionOnPlay: false,  // Player-side guard (not a game field; see above)
  blockList: [],                   // mirrors SpineCharacter+0xc8 (List<object>)
  autonomy: null,
  timers: [],
  introBlock: false,          // memorial intro timeline (Start_Idle_01) locks input
};

// BlockInteraction-equivalent: any object (e.g. a dialog box) can register itself
// as a blocker; BodyTouch (pat) checks the list before allowing input.  Used here
// to suppress pat while a Talk animation is mid-play.
function blockInteraction(requester, block) {
  const i = state.blockList.indexOf(requester);
  if (block && i < 0) state.blockList.push(requester);
  else if (!block && i >= 0) state.blockList.splice(i, 1);
}
function isInteractionAvailable() {
  return state.blockList.length === 0 && !state.blockInteractionOnPlay;
}

// ---- IsIdle(true) — the second gate of both game entry points ----
// BodyTouch.OnClick (RVA 0x34D6B40) and SpineDragIK.OnPress (RVA 0x340DB78) are:
//     if (spine == null) return;
//     if (!spine.IsInteractive()) return;        // Slot 11, vtable 0x1e8
//     if (!spine.IsIdle(true)) return;           // Slot 9,  vtable 0x1c8
//     ...
// IsIdle (RVA 0x34D39F0) walks **every** AnimationState track:
//   1) entry.Animation == IdleClipIncludingSyncsTable[track]  → idle
//      (that table = idleClipPool + each idle clip's SyncPlayClipObjects)
//   2) entry.Animation == IdleBaseRandomClipTable[track]
//      && !clip.BlockInteractionOnPlay (SpineClip+0x68)        → idle
//   3) entry.loop                                              → NOT idle
//   4) entry.IsComplete() (trackTime ≥ animationEnd−animationStart) → idle
//   5) otherwise                                               → NOT idle
// So while Talk/Look/Pat/Pinch/Touch/HandFollow — or their End clip — is still
// running, the game ignores OnClick and OnPress outright (it never supersedes).
// The proxy below uses the runtime track entries + clip_graph metadata:
//   * the lobby's idle loop (and any Loop clip on the base track) is idle;
//   * PlayMode=BaseRandom (3) clips with BlockInteractionOnPlay=false are idle
//     (these are the Eye_Close random clips — blinks never block input);
//   * a looping non-idle entry never becomes complete → not idle;
//   * a finished entry is idle even during its mix-out (Spine's IsComplete).
function trackEntryIsIdle(e) {
  if (!e || !e.animation) return true;
  const name = e.animation.name;
  if (name === resolveIdleClip()) return true;                 // rule 1
  const cfg = clipCfg(name);
  if (cfg && cfg.PlayMode === 0 && cfg.Track === 0 && cfg.Loop) return true; // rule 1
  if (cfg && cfg.PlayMode === 3 && !cfg.BlockInteractionOnPlay) return true; // rule 2
  if (e.loop) return false;                                    // rule 3
  if (typeof e.isComplete === 'function') return e.isComplete(); // rule 4
  // spine 4.2 always has isComplete(); keep a numeric fallback for safety.
  const at = e.getAnimationTime ? e.getAnimationTime() : (e.animationTime ?? 0);
  const end = e.animationEnd ?? e.animation.duration ?? 0;
  return at >= end - 1e-4;
}
function isIdleForInteraction() {
  if (!spine) return false;
  const tracks = spine.state.tracks || [];
  for (const e of tracks) if (!trackEntryIsIdle(e)) return false;
  return true;
}

function animNames() {
  return spine.state.data.skeletonData.animations.map(a => a.name);
}
function has(name) { return spine && animNames().includes(name); }
// 手勢 clip 決策：zone 資料帶 clip/end（由 prefab SpineClip 引用解析，遊戲真值）
// 就嚴格照資料——clip/end 為 null 表示遊戲該欄位就是空的（例如 CH0259/Hiyori/
// Saya_casual 的 EyeIK IngClip=null：不播起始 clip 但仍抓眼、釋放播 LookEnd）。
// 沒有資料（6 廳缺 zone 資料、舊資料）才用命名慣例 fallback。
// 回傳 { exact, main, end }；exact=true 時 main/end 可為 null（=不播）。
function gestureClips(rec, fallbackMain, fallbackEnd) {
  if (rec && ('clip' in rec || 'end' in rec)) {
    return { exact: true,
      main: (rec.clip && has(rec.clip)) ? rec.clip : null,
      end: (rec.end && has(rec.end)) ? rec.end : null };
  }
  const mains = Array.isArray(fallbackMain) ? fallbackMain : [fallbackMain];
  const main = mains.find((c) => c && has(c)) || null;
  const end = (typeof fallbackEnd === 'function') ? fallbackEnd() : (fallbackEnd || null);
  return { exact: false, main, end };
}
function hasAny(prefix) { return animNames().some(n => n.startsWith(prefix)); }

// 本體（主）骨架的規範名：lobby_index 的 skel 檔名主幹（小寫）。timeline 的 per-clip
// skeleton 欄位與此比對來區分「本體」vs「額外骨架」。
function mainSkeletonName() {
  const e = LOBBY_INDEX[currentLobby];
  const s = e && (e.skel || '');
  const clean = (s.startsWith('./') ? s.slice(2) : s).replace(/\.(skel|json)$/i, '');
  const base = clean.includes('/') ? clean.slice(clean.lastIndexOf('/') + 1) : clean;
  return base.toLowerCase() || String(currentLobby).toLowerCase();
}
function skelNorm(name) { return (name || '').toLowerCase(); }
// 找已載入的物件（spine/bg/scene/extras）中 skelName 相符者。
function findLoadedSkeleton(skelName) {
  const target = skelNorm(skelName);
  for (const obj of [spine, bg, scene, ...extras]) {
    if (obj && skelNorm(obj.skelName) === target) return obj;
  }
  return null;
}
// Control 軌可見窗配對：單一 control 窗＋單一 extra clip 組＋起點對齊時，
// 該 extra 是與本體互補遮擋的前置動作層（CH0184_00 [4→10.667] 對 control
// [4→10.4]），只在窗內顯示並蓋住本體。多窗/多組（如 Shigure）維持現狀。
function matchControlWindow(tl, nExtraGroups, clips) {
  const ctl = tl?.control;
  if (!Array.isArray(ctl) || ctl.length !== 1 || nExtraGroups !== 1) return null;
  if (!clips?.length) return null;
  const first = [...clips].sort((a, b) => a.start - b.start)[0];
  if (Math.abs(first.start - ctl[0].start) > 0.02) return null;
  return { showAt: ctl[0].start, hideAt: ctl[0].end };
}
// Control 可見窗 tick：intro 時鐘驅動（export 用虛擬時鐘），窗外隱藏
function tickExtraVisibility() {
  if (!extraVisibility.length) return;
  let t = -1;
  try {
    if (typeof animActive !== 'undefined' && animActive) t = introVirtualTime;
    else if (typeof introClockStart !== 'undefined' && introClockStart >= 0) {
      t = (performance.now() - introClockStart) / 1000;
    }
  } catch {}
  if (t < 0) return;
  for (const e of extraVisibility) {
    if (!e.obj || e.obj.destroyed) continue;
    e.obj.visible = t >= e.showAt && t < e.hideAt;
  }
}
// 依 timeline 的 per-clip skeleton 播放額外骨架（非本體）的 clips。skeleton 檔案從
// assets/spine/{lobby}/{skel}/{skel}.skel 載入；若該 skeleton 已作為 bg/scene/…載入
// 則沿用（資料驅動、不特判、不重複載入）。額外骨架按 clips 的 start 排 delay 鏈。
async function playExtraSkeleton(skelName, clips, vis) {
  // skelName 保留原始大小寫（資料/檔案名的實際大小寫，如 CH0184_00）
  const skRaw = String(skelName).replace(/\.(skel|json)$/i, '');
  let obj = findLoadedSkeleton(skRaw);
  if (!obj) {
    const base = `assets/spine/${currentLobby}/${skRaw}/`;
    const skelUrl = assetUrl(`${base}${skRaw}.skel`);
    try {
      await Assets.load(skelUrl);
      // atlas 檔名與 skel 同名；png 由 atlas 文字列出（其上層載入會帶入）
      const atlasUrl = assetUrl(`${base}${skRaw}.atlas`);
      await Assets.load(atlasUrl);
      obj = Spine.from({ skeleton: skelUrl, atlas: atlasUrl });
      fixAdditiveSlots(obj);
      try { await prepareHdrLights(obj, atlasUrl); } catch (e) { log('[hdr] prepare 失敗: ' + (e?.message || e)); }
      obj.skelName = skelNorm(skRaw);
      applySkeletonMix(obj, skRaw);
      extras.push(obj);
      // 圖層：Control 可見窗的互補層（CH0184_00）在本體「上方」（動作時蓋住本體，
      // 窗外隱藏）；一般額外骨架（Shigure 小配件）在本體下方。本體未載入時退回置頂。
      if (spine && app.stage.children.includes(spine)) {
        const si = app.stage.getChildIndex(spine);
        app.stage.addChildAt(obj, vis ? Math.min(si + 1, app.stage.children.length) : si);
      } else {
        app.stage.addChild(obj);
      }
      // 可見窗初始態（t=0）：窗外即隱藏，避免 setup 全身遮住本體開場
      if (vis) {
        obj.visible = 0 >= vis.showAt && 0 < vis.hideAt;
        extraVisibility.push({ obj, showAt: vis.showAt, hideAt: vis.hideAt });
      }
    } catch (e) {
      console.warn(`[timeline] 額外骨架載入失敗 ${skRaw}:`, e?.message);
      return;
    }
  } else if (vis) {
    // 已載入過（不應發生：每 lobby 一次）——仍登記可見窗
    extraVisibility.push({ obj, showAt: vis.showAt, hideAt: vis.hideAt });
  }
  // 依 start 排 delay 鏈（與本體相同的起點錨邏輯：delay 是相對前一段起點的
  // 絕對 start 差），額外骨架一般是播一次即停（如 CH0184_00 的 Start_Idle_01），
  // 不額外補 idle loop。
  const available = new Set(obj.state.data.skeletonData.animations.map(a => a.name));
  const playable = clips.filter(c => available.has(c.anim));
  if (!playable.length) return;
  let prevStart = 0;
  let first = true;
  let queuedIdle = false;
  for (const clip of playable) {
    const isIdle = /^idle/i.test(clip.anim);
    if (first) {
      obj.state.setAnimation(0, clip.anim, isIdle || false, Math.max(0, clip.start));
      if (clip.start > 0) { const e = obj.state.getCurrent(0); if (e) e.delay = clip.start; }
      first = false;
    } else {
      const gap = Math.max(0, clip.start - prevStart);
      addObjAnim(obj, 0, clip.anim, isIdle || false, gap);
    }
    prevStart = clip.start;
    if (isIdle) { queuedIdle = true; break; }
  }
  if (!queuedIdle && available.size) {
    const idleName = resolveIdleClipFor(obj);
    if (available.has(idleName)) addObjAnim(obj, 0, idleName, true, 0);
  }
}
function resolveIdleClipFor(obj) {
  if (!obj || !obj.state) return 'Idle_01';
  const names = obj.state.data.skeletonData.animations.map(a => a.name);
  for (const n of ['S2_01', 'Idle_01']) if (names.includes(n)) return n;
  return names.find(n => /^idle/i.test(n)) || (names.find(n => !/^(start|dummy)/i.test(n)) || names[0]);
}
// Pick the looping idle animation from the actual skeleton. Some lobbies name
// it Idle_01 / S2_01, others (e.g. Fuuka: "bub") use an unrelated name — never
// assume the name exists (a missing clip would throw in setAnimation). Placeholder
// zero-length clips like "Dummy" fire `complete` every frame, which would clear
// the intro lock instantly, so they are never used as the idle loop.
function resolveIdleClip() {
  if (!spine) return 'Idle_01';
  const names = animNames();
  for (const n of ['S2_01', 'Idle_01']) if (names.includes(n)) return n;
  const byPattern = names.find(n => /^idle/i.test(n) || /^s\d/i.test(n));
  if (byPattern) return byPattern;
  const usable = names.filter(n => !/^(start|talk|look|pat|dummy|smok)/i.test(n));
  if (usable.length) return usable[0];
  const start = names.find(n => /^start/i.test(n));
  return start || names[0] || 'Idle_01';
}
// Start_Idle intro clip resolver. Almost every lobby names it "Start_Idle_01",
// but some skeletons ship a lowercase variant (e.g. 武裝星野 CH0258_home:
// "Start_idle_01") — resolve case-insensitively instead of hardcoding.
function resolveStartClip() {
  if (!spine) return null;
  const names = animNames();
  return names.find(n => /^start_idle/i.test(n)) || names.find(n => /^start/i.test(n)) || null;
}

function after(ms, fn) {
  const id = setTimeout(fn, ms);
  state.timers.push(id);
  return id;
}
function clearTimers() {
  for (const id of state.timers) clearTimeout(id);
  state.timers = [];
  clearTimeout(state.autonomy);
}

function restTracks() {
  if (!spine) return;
  // Track 5：CH0346 Touch 系動畫運行於 Track 5；Track 2：Pinch/HandFollow Sync
  // （Pinch_01_A）+ 舊 lobby Pat/Look 的 _A。只處理互動軌，idle(track0) 不碰。
  spine.state.setEmptyAnimation(1, 0.45);
  spine.state.setEmptyAnimation(2, 0.45);
  spine.state.setEmptyAnimation(5, 0.45);
}

// 動畫播放 wrapper：讀取 SpineClip 的 IntroMix，覆蓋 defaultMix
// SpineClip.IntroMix (UseDefaultIntroMix=false) 比 state.defaultMix 更精確，
// 遊戲的 SkeletonDataAsset 是靜態值，BA code 在播放時用 IntroMix 覆蓋。
// spine.js 不知道 SpineClip，所以要這裡手動設定 entry.mixDuration。
function setAnimationWithClipMix(track, animName, loop, delay = 0) {
  const entry = spine.state.setAnimation(track, animName, loop);
  if (delay > 0) entry.delay = delay;
  // 只有 UseDefault=0 才覆寫；否則保留 runtime 的 getMix 結果
  //（defaultMix 或 setMix 自定義，兩者都對）。
  const cfg = CLIP_CONFIGS[animName];
  if (cfg && !cfg.UseDefaultIntroMix) {
    entry.mixDuration = cfg.IntroMix;
  }
  return entry;
}

function addAnimationWithClipMix(track, animName, loop, delay = 0) {
  const entry = spine.state.addAnimation(track, animName, loop, delay);
  const cfg = CLIP_CONFIGS[animName];
  if (cfg && !cfg.UseDefaultIntroMix) {
    entry.mixDuration = cfg.IntroMix;
  }
  return entry;
}

// ---- per-skeleton mix（spine_mix.json；本體/bg/scene/extras 全都要設）----
// skel 路徑（entry.skel / res.skel / skRaw，大小寫不定）→ 檔基名小寫。
function skelBaseOf(p) {
  try {
    return String(p || '').split('/').pop().replace(/^\.\//, '').replace(/\.(skel|json)$/i, '').toLowerCase();
  } catch { return ''; }
}
// 單一真相：某具 spine 該用什麼 defaultMix＋自定義過渡。raw 的 set/addAnimation
// 也會經 getMix 吃到 defaultMix，所以 bg 鯨魚這類 raw 路徑同樣受此表驅動——
// 而 UseDefault=0 的 clip（如鯨魚 IntroMix 0.0）必須走下面的 obj wrapper。
function applySkeletonMix(obj, skelBase) {
  if (!obj || !obj.state || !obj.state.data) return;
  const m = (SPINE_MIX || {})[skelBaseOf(skelBase)] || {};
  try { obj.state.data.defaultMix = (typeof m.mix === 'number') ? m.mix : 0.2; } catch {}
  for (const [from, to, dur] of (m.custom || [])) {
    try { obj.state.data.setMix(from, to, dur); } catch {}
  }
}
function mixForObj(obj, animName) {
  const cfg = CLIP_CONFIGS[animName];
  if (cfg && !cfg.UseDefaultIntroMix) return cfg.IntroMix;
  return null;   // null＝不覆寫，沿用 runtime getMix（defaultMix／setMix 自定義）
}
function setObjAnim(obj, track, animName, loop, delay = 0) {
  const entry = obj.state.setAnimation(track, animName, loop);
  if (delay > 0) entry.delay = delay;
  const m = mixForObj(obj, animName);
  if (m !== null) entry.mixDuration = m;
  return entry;
}
function addObjAnim(obj, track, animName, loop, delay = 0) {
  const entry = obj.state.addAnimation(track, animName, loop, delay);
  const m = mixForObj(obj, animName);
  if (m !== null) entry.mixDuration = m;
  return entry;
}

// ---- per-lobby clip graph (資產 clip_graph.json) ----
// 回傳目前 lobby 的某動畫 SpineClip 設定，無此 lobby / 動畫時回傳 null（非特殊
// lobby 保持既有行為）。欄位直接來自遊戲解剖：Track、Loop、FinishMode(PlayNext=3,
// 播完接 NextClip)、Sync（同一 Clip 於另一 Track 同時播放）、BlockInteractionOnPlay。
function clipCfg(name) {
  const L = CLIP_GRAPH && CLIP_GRAPH[currentLobby];
  return (L && L[name]) || null;
}

// 依遊戲資料播「按住手勢」動畫：
//   * 現代 lobby（Loop=false, FinishMode=PlayNext）：_01_M 播一次後自動接
//     NextClip（_02_M, Loop）並維持循環——按住期間即 02 循環。
//   * 舊 lobby（Loop=true）：直接循環 _01_M。
//   * Sync 清單（如 CH0242 Pinch_01_A）依各自 Track 同時播放。
// syncHint：無 clip_graph 資料（一般 lobby）時的手動 _A 對應清單。
// 這份 clip_graph 是否已含 PPtr 解出的真值。舊 pack 的 Talk_MM sync 全是
// 空（PathID 解不出），新版每個 Talk_xx_M 都有 Talk_xx_A；用這個簽名判斷，
// 避免舊資料裡少數「內嵌 components」已解的 clip（例：Pinch_01_A）讓判斷
// 誤以為整廳都解好了。未解時才允許 _A/_02 慣例回退（過渡期相容）。
function graphRefsResolved() {
  const L = CLIP_GRAPH && CLIP_GRAPH[currentLobby];
  if (!L) return false;
  for (const k in L) {
    if (!/^Talk_\d+_M$/.test(k)) continue;
    const e = L[k];
    if (e && e.Sync && e.Sync.length) return true;
  }
  return false;
}
function playHoldGesture(main, syncHint = null) {
  if (!spine || !has(main)) return null;
  spine.state.setEmptyAnimation(3, 0);   // 暫停眼球隨機眨眼 overlay（Eye_Close_01）
  const cfg = clipCfg(main);
  const track = cfg ? (cfg.Track || 1) : 1;
  if (cfg && !cfg.Loop) {
    setAnimationWithClipMix(track, main, false);
    // FM=PlayNext 的續播目標＝SpineClip.NextClipObject 的真值（已由
    // NextClipObject PPtr 解出）。null 就是遊戲沒有設定下一段——不再用
    // 「_02 同族」猜測：CH0346 Look_01_M/Touch_01_M 的 NextClipObject 是 0，
    // 遊戲按住時並不會自動接 Look_02_M/Touch_02_M。
    let next = cfg.NextClip;
    if (!next && !graphRefsResolved()) {
      // 舊 pack 過渡期：資料完全沒有真值時退回舊的 _02 慣例。
      const sib = main.replace(/_(0\d)(_M)?$/, '_02$2');
      if (sib !== main && has(sib)) next = sib;
    }
    if (next && has(next)) addAnimationWithClipMix(track, next, true, 0);
  } else {
    setAnimationWithClipMix(track, main, true);
  }
  let syncs = cfg ? (cfg.Sync || []) : (syncHint || []);
  for (const s0 of syncs) {
    const s = (typeof s0 === 'string') ? s0 : (s0.name || s0);
    if (!s || !has(s)) continue;
    const scfg = clipCfg(s);
    setAnimationWithClipMix(scfg ? (scfg.Track || 2) : 2, s, scfg ? !!scfg.Loop : true);
  }
  return cfg;
}

// 釋放時播放 End 動畫（從 mainName 依遊戲命名規則解析：
// TouchStart→TouchEnd / Touch_End，HandFollow→HandFollowEnd 等），含 Sync 對應。
function playGestureEnd(endName) {
  if (!spine || !has(endName)) return;
  spine.state.setEmptyAnimation(3, 0);   // 收斂時同樣暫停眨眼 overlay
  const cfg = clipCfg(endName);
  const track = cfg ? (cfg.Track || 1) : 1;
  setAnimationWithClipMix(track, endName, false);
  // 只播 SpineClip.SyncPlayClipObjects 的真值（已由 PPtr 解出）：有的廳
  // End 有 _A sync（例：Hare LookEnd_01_A），有的廳沒有（例：CH0334
  // LookEnd_01_M）——不可再用 _M→_A 慣例一概而論。舊 pack（整廳都無真值）
  // 才退回 _A 慣例，等新 Assets release 換上真值。
  let syncs = cfg ? (cfg.Sync || []) : [];
  if (!syncs.length && !graphRefsResolved()) {
    const twin = endName.replace(/_M$/, '_A');
    if (twin !== endName && has(twin)) syncs = [twin];
  }
  for (const s0 of syncs) {
    const s = (typeof s0 === 'string') ? s0 : (s0.name || s0);
    if (!s || !has(s)) continue;
    const scfg = clipCfg(s);
    setAnimationWithClipMix(scfg ? (scfg.Track || 2) : 2, s, false);
  }
}
// End clip 的實際長度（含 Sync 軌）：遊戲讓 FinishMask/PlayIdle 的 End clip
// 完整播完，且 IsComplete 之前 IsIdle(false) 會擋掉所有互動。固定 500/1200/
// 1400ms 會把較長的 End（例：CH0334 HandFollowEnd 2.33s）提前切掉，連帶讓
// 互動閘門提早打開，因此改用 skeleton 的真實 duration。
function gestureEndMs(endName, fallbackMs) {
  if (!endName || !spine) return fallbackMs;
  let ms = 0;
  const cfg = clipCfg(endName);
  const names = [endName];
  // 與 playGestureEnd 播的軌完全一致：End + 真值 SyncPlayClipObjects（PPtr 已解）。
  const syncs = cfg ? (cfg.Sync || []) : [];
  for (const s0 of syncs) {
    names.push(typeof s0 === 'string' ? s0 : (s0.name || s0));
  }
  if (!syncs.length && !graphRefsResolved()) {
    const twin = endName.replace(/_M$/, '_A');
    if (twin !== endName && has(twin)) names.push(twin);
  }
  let found = false;
  for (const n of names) {
    if (!n) continue;
    const a = spine.state.data.skeletonData.findAnimation(n);
    if (a) { found = true; ms = Math.max(ms, (a.duration || 0) * 1000); }
  }
  return found ? ms + 50 : fallbackMs;   // 真的有 0 秒 End clip 的廳不套 fallback
}
// SpineDragIK.CoMoveBone（RVA 0x340DE00）的生命週期：
//   start：SpineBase.BlockInteraction(this, true) → PlaySpineClip(IngClip)，
//          之後每幀把 Bone.localPosition 緩向 destLocalPos。
//   release：StopSpineClipMask(IngClip) →（EndClip 非空才）PlaySpineClip(EndClip)
//          → 把 Bone 緩回 OrigLocalPos → WaitUntil(自放開起算已達 EndClip 長度)
//          → ReturnToIdle(-1,true) → BlockInteraction(this, false)。
// 也就是說：EndClip 播完後，只要 IK 骨骼還在緩返，遊戲的 IsInteractive()
// 仍為 false，OnClick/OnPress 都會被擋（不是只看 IsIdle）。這裡用同一條件
// 才移除 blockList：max(EndClip 長度, 骨骼回 OrigLocalPos)。
function finishGestureBlock(kind, endName, fallbackMs) {
  const lobby = currentLobby;
  const settle = () => {
    if (currentLobby !== lobby) { blockInteraction(kind, false); return; }
    if (ikDrag && ikDrag.kind === kind) { setTimeout(settle, 32); return; }
    if (!state.busy && !exporting && !preview) { restTracks(); scheduleAutonomy(); }
    blockInteraction(kind, false);
  };
  setTimeout(settle, gestureEndMs(endName, fallbackMs));
}

// 依「_01_M → End_01_M / _End_01_M」的遊戲命名對照找出釋放動畫（吃 CH0347
// 底線版 Touch_End_01_M，也吃一般 TouchEnd_01_M）。
function resolveEndClip(mainName) {
  const candidates = [
    mainName.replace(/_(0\d)_M$/, 'End_01_M'),
    mainName.replace(/_(0\d)_M$/, '_End_01_M')
  ];
  if (/^Pat2_/.test(mainName)) {
    candidates.unshift(mainName.replace(/^Pat2_(0\d)_M$/, 'PatEnd2_01_M'));
  }
  for (const c of candidates) {
    if (has(c)) return c;
  }
  return candidates[0];
}

async function playTalk() {
  if (!spine) return;
  if (preview) { log('Talk: 拒絕 (試播中)'); return; }
  // ---- OnClick 的兩個前置條件（RVA 0x34D6B40 反組譯）----
  //   if (!IsInteractive()) return;   // [SpineCharacter+0xc8] 無 blocker
  //   if (!IsIdle(true)) return;      // 所有 track 都在 idle / 已完成
  // 對話框進行中 ChatDialog 會把自己 BlockInteraction(this, true) 加入 0xc8；
  // 手勢/End clip 尚未播完則 IsIdle(false)。兩種情況遊戲都直接忽略這次點擊，
  // 不會中斷 / 重啟現有動作。
  if (!isInteractionAvailable()) { log('Talk: 拒絕 (blocked)'); return; }
  if (!isIdleForInteraction()) { log('Talk: 拒絕 (not idle)'); return; }

  state.busy = 'talk';
  blockInteraction('talk', true);           // mirrors [this+0xc8].Add(requester)
  state.blockInteractionOnPlay = true;      // mirrors byte [+0xb0] ← from dialog start
  const session = ++dialogSession;          // this talk's balloon session
  dialogActive = true;

  try {
    const talks = animNames().filter(n => n.startsWith('Talk_') && n.endsWith('_M'));
    if (!talks.length) return;

    // Prefer Talk animations that have voice events (lobby_voice_schedule.json).
    // In-game the dialog excel (CharacterDialogInfo.AnimationName) hands the
    // exact clip name, but server doesn't expose MemorialLobby dialogs — the
    // closest determinism we can deliver is to filter to clips that actually
    // emit voice events. Falls back to all Talk_N_M if schedule is unavailable.
    // Order is SEQUENTIAL per lobby (round-robin, persisted): the game cycles
    // Talk_01 → 02 → … → N → 01 on successive taps, never random.
    const schAnim = SCHEDULE?.lobbies?.[currentLobby]?.animations || {};
    const withVoice = talks.filter(n => (schAnim[n]?.voice || []).length > 0);
    const pool = [...(withVoice.length ? withVoice : talks)].sort((a, b) =>
      (parseInt((a.match(/Talk_(\d+)/) || [])[1] || '0', 10) - parseInt((b.match(/Talk_(\d+)/) || [])[1] || '0', 10)) || (a < b ? -1 : 1));
    const seqKey = `ba_talkSeq_${currentLobby}`;
    let seq = 0;
    try { seq = parseInt(localStorage.getItem(seqKey) || '0', 10) || 0; } catch {}
    const m = pool[((seq % pool.length) + pool.length) % pool.length];
    try { localStorage.setItem(seqKey, String(seq + 1)); } catch {}
    setAnimationWithClipMix(1, m, false);
    // Sync 軌＝遊戲 SpineClip.SyncPlayClipObjects 真值（Talk_01_M → Talk_01_A
    // 已由 PPtr 解出）；舊 pack 還沒有 Sync 時才退回 _M→_A 命名慣例。
    const tcfg = clipCfg(m);
    let tsyncs = (tcfg && tcfg.Sync) ? tcfg.Sync.slice() : [];
    if (!tsyncs.length) {
      const a = m.replace(/_M$/, '_A');
      if (has(a)) tsyncs = [a];
    }
    if (tsyncs.length) {
      for (const s0 of tsyncs) {
        const s = (typeof s0 === 'string') ? s0 : (s0.name || s0);
        if (!s || !has(s)) continue;
        const scfg = clipCfg(s);
        setAnimationWithClipMix(scfg ? (scfg.Track || 2) : 2, s, false);
      }
    } else {
      spine.state.setEmptyAnimation(2, 0.3);
    }

    // ---- Balloon lifecycle (reversed ChatDialog.<CoDialog>d__43.MoveNext) ----
    // The balloon is ONE persistent element for the whole talk: each recorded
    // Talk voice event (lobby_voice_schedule.json) switches the text in place,
    // and the balloon stays up until the Talk animation on track 1 plays all the
    // way through — 收合時機是「Talk 動作做完」，不是最後一句音檔播完
    // （音檔常比動畫早結束，例如 Talk_04_M 跑 40s、最後一句卻在 32.9s）。
    // 由下方輪詢偵測動畫結束的瞬間收合（CSS .4s fade）；supersede 時
    // dialogSession 已換代 → finally 的收尾不會誤關新一輪的氣泡。
    const anim = spine.state.data.skeletonData.findAnimation(m);
    const animMs = (anim?.duration ?? 2.0) * 1000;
    const startToken = voiceToken;
    const t0 = performance.now();

    // Poll until the talk animation on track 1 has played through (animationTime
    // reached its end). This keeps `busy` / blockInteractionOnPlay held (mirroring
    // byte [+0xb0]) so a new line can't start until the current talk clip finishes,
    // and doubles as the balloon's close trigger: 對話框在 Talk 動作做完的那一幀收合
    // （不是最後一句音檔播完時）。Guarantees multi-line talks (e.g. Talk_01_M:
    // events at 1.33s and 8.60s) run to completion instead of cutting after the
    // first line. Bail early if the interaction was superseded.
    let voiceFired = false;
    const deadline = t0 + animMs + 500;
    while (performance.now() < deadline) {
      if (state.busy !== 'talk') return;
      const tr = spine.state.tracks[1];
      const animEnd = tr?.animationEnd || animMs;
      const animDone = tr ? tr.getAnimationTime ? tr.getAnimationTime() >= animEnd - 0.05 : tr.animationTime >= animEnd - 0.05 : true;
      if (animDone) {
        voiceFired = voiceToken > startToken;
        // Talk 動作已完成 — 對話框此刻才收（而非追最後一句音檔）。
        if (session === dialogSession) {
          dialogActive = false;
          hideChat();
        }
        break;
      }
      await new Promise((r) => setTimeout(r, 60));
    }

    // Wait for the most-recently-fired voice to finish. `lastVoicePromise` was
    // reassigned by playVoice() during the run; re-read it here so we await the
    // last line actually played. If nothing fired, wait out the anim remainder.
    if (voiceFired) {
      await lastVoicePromise;
    } else {
      const remain = animMs - (performance.now() - t0);
      if (remain > 0) await new Promise((r) => setTimeout(r, remain + 200));
    }

    if (state.busy !== 'talk') return;
    restTracks();
  } finally {
    // Always close the balloon and release the talk's blocking state — a lobby
    // switch or pat that superseded this talk must never leave the box stuck
    // open or blockInteractionOnPlay stuck (or every later talk would be refused,
    // "Talk: 拒絕 (voice busy)").
    if (session === dialogSession) {
      dialogActive = false;
      hideChat();
    }
    blockInteraction('talk', false);
    state.blockInteractionOnPlay = false;
    if (state.busy === 'talk') {
      state.busy = null;
      scheduleAutonomy();
    }
  }
}

// Track the last voice end-Promise so playTalk() can use it for CoDialog pacing.
// `voiceToken` is a monotonically increasing counter, bumped every time a new
// voice starts; playTalk() can compare its snapshot to detect that a new voice
// has fired (and await the corresponding `lastVoicePromise`).
let lastVoicePromise = Promise.resolve();
let lastVoiceName = null;
let lastVoiceAudio = null;   // 最近一次 playVoice 的 Audio（單句試播：暫停＋進度）
let voiceToken = 0;
function nextVoiceToken() { return ++voiceToken; }

// Look (抓眼) — a hold interaction, VERIFIED:
//   * BA2LW recreation (Look.cs) uses IPointerDownHandler/IPointerUpHandler, so
//     Look = press-and-hold, not a tap.
//   * SpineClip assets (clip_graph.json, 直接解析自遊戲 bundle) show the hold
//     semantics per lobby: 現代 lobby Look_01_M Loop=0 + FinishMode=PlayNext →
//     Look_02_M Loop=1（CH0310 全部 Track2）；舊 lobby Look_01_M Loop=1（直接
//     循環）。釋放播 LookEnd_01_M（CH0326 有 Sync LookEnd_01_A）。
//   * Look_01_M is a single-keyframe pose on the eye-globe bones (dur 0.00) — it
//     flags "look mode"; the actual eye tracking is the per-frame Touch_Eye bone
//     movement that applyEyeFollow() performs (see setupEyes), which the face
//     transform constraints relay to the eyes.
// On release the LookEnd plays and Touch_Eye eases back to its setup pose.
// BodyTouchCB carries no screen coordinate, so Pat-vs-Look is routed here by the
// head region test (Touch_Eye/Touch_Point anchor).
function startLook(rec = null) {
  if (!spine) return;
  if (state.busy === 'preview') return;
  if (state.introBlock) return;                 // intro timeline locks input
  if (!isInteractionAvailable() || !isIdleForInteraction()) return; // OnPress gates
  if (state.blockInteractionOnPlay) { log('Look: 拒絕 (voice busy)'); return; }
  if (state.busy === 'pat') { log('Look: 拒絕 (pat)'); return; }
  if (state.busy === 'look') return;
  const clips = gestureClips(rec, 'Look_01_M', () => resolveEndClip('Look_01_M'));
  if (!clips.exact && !clips.main) return;      // 無資料又無慣例 clip（舊行為）

  clearTimers();                       // interrupt an ongoing talk
  state.busy = 'look';
  state.lookClipEnd = clips.end;
  blockInteraction('look', true);      // mirrors [this+0xc8].Add(requester)
  state.blockInteractionOnPlay = true; // mirrors byte [+0xb0]

  // 依 clip_graph：現代 lobby = Look_01_M 一次 → Look_02_M 循環（Track 依圖）；
  // 舊 lobby = Loop=true 直接循環。Sync（如 Look_01_A）同現行規則。
  // 遊戲 EyeIK IngClip=null 的廳（CH0259/Hiyori）不播起始 clip，但眼球仍跟手。
  if (clips.main) playHoldGesture(clips.main, has('Look_01_A') ? ['Look_01_A'] : null);
  else spine.state.setEmptyAnimation(3, 0);
  log('抓眼 (hold)');
}

function endLook() {
  if (!spine || state.busy !== 'look') return;
  state.busy = null;
  state.blockInteractionOnPlay = false;
  const endName = state.lookClipEnd === undefined ? resolveEndClip('Look_01_M') : state.lookClipEnd;
  playGestureEnd(endName);
  state.lookClipEnd = null;
  finishGestureBlock('look', endName, 500);
  log('抓眼結束');
}

// CH0346/CH0347 同時帶 Pat 與 Pat2 兩組摸頭（骨骼/觸發區完全相同，SpineClip 欄位
// 除名稱外無差異——遊戲端差異只在 prefab 對應的觸碰區，本地無該資料）。以隨機
// 交替模擬其兩組動畫皆有可播放性的行為（對應遊戲 UILobby.MemoryRandom 圖樣）。
function pickPatGroup() {
  return has('Pat2_01_M') && Math.random() < 0.5 ? 'Pat2' : 'Pat';
}

function startPat(rec = null) {
  if (!spine || patting) return;
  if (state.busy === 'preview') return;      // 單句試播中不接受手勢
  if (state.introBlock) return;                 // intro timeline locks input
  if (!isInteractionAvailable() || !isIdleForInteraction()) return; // OnPress gates
  if (state.busy === 'talk' && !isInteractionAvailable()) return; // blocked by dialog
  // 遊戲真值：rec 帶 clip/end 就照資料（clip=null → 不播起始 clip，骨骼照跟）。
  // 無資料才用 Pat/Pat2 隨機交替的命名慣例。
  const exact = !!(rec && ('clip' in rec || 'end' in rec));
  let main = null, end = null;
  if (exact) {
    main = (rec.clip && has(rec.clip)) ? rec.clip : null;
    end = (rec.end && has(rec.end)) ? rec.end : null;
    state.patGroup = null;
  } else {
    state.patGroup = pickPatGroup();
    main = state.patGroup + '_01_M';
    if (!has(main)) { state.patGroup = null; return; }
  }
  patting = true;
  clearTimers();              // interrupt an ongoing talk / look
  state.busy = 'pat';
  blockInteraction('pat', true);   // SpineDragIK.CoMoveBone 起點（RVA 0x340DE00）
  state.patMain = main;
  state.patEndOverride = end;
  state.patEndExact = exact;
  const syncA = main ? (state.patGroup ? (state.patGroup + '_01_A') : main.replace(/_M$/, '_A')) : null;
  if (main) playHoldGesture(main, (syncA && has(syncA)) ? [syncA] : null);
  else spine.state.setEmptyAnimation(3, 0);
  log('摸頭 (' + (state.patGroup || main || 'clip=null') + ')');
}

function endPat() {
  if (!spine || !patting) return;
  patting = false;
  if (state.busy !== 'pat') {
    state.patGroup = null; state.patMain = null;
    state.patEndOverride = null; state.patEndExact = false;
    blockInteraction('pat', false);
    return;
  }
  state.busy = null;
  const main = state.patMain;
  const endName = state.patEndExact ? state.patEndOverride
    : (main ? resolveEndClip(main) : null);
  state.patGroup = null;
  state.patMain = null;
  state.patEndOverride = null;
  state.patEndExact = false;
  playGestureEnd(endName);
  finishGestureBlock('pat', endName, 1200);
  log('摸頭結束');
}

// ---- BaseRandom 待機點綴（反組譯 SpineBase.PlayBaseRandomClip，0x34D2004）----
// 遊戲對 `idleBaseRandomClipPool` 的每個 clip 各開一條無限 coroutine：
//   1. 依 SpineClip 隨機欄位等延遲（0=Immediate、1=Random、2=DelayedRandom）
//   2. 條件 IsInteractive() && IsIdle(true) && !IsPressing 才播；
//      BlockInteractionOnPlay=true 的 clip 整段持有 BlockInteraction
//   3. 播 Random.Range(AddRandomLoopMin, AddRandomLoopMax+1)+1 次（一律非 loop）
//   4. 結束後重新等下一輪
// pool 真值＝主 SpineBase 序列化的 idleBaseRandomClipPool（lobby_spine_pools.json）；
// 不是「所有 PlayMode=3」（例：CH0166 的 Idle_01_R 是 PlayMode=3 但不在 pool）。
let baseRandomJobs = [];
const baseRandomLog = [];
const baseRandomOff = (location.search + location.hash).includes('baseRandomOff=1');
const baseRandomManual = (location.search + location.hash).includes('brManual=1');

function randIntRange(a, b) {   // Unity Random.Range(int,int) = [min, max)
  const lo = Math.ceil(Number(a) || 0), hi = Math.ceil(Number(b) || 0);
  return hi <= lo ? lo : lo + Math.floor(Math.random() * (hi - lo));
}
function baseRandomDelayMs(cfg, extraMs = 0) {
  const min = (Number.isFinite(cfg.RandomDelayMin) ? cfg.RandomDelayMin : 5) * 1000;
  const max = (Number.isFinite(cfg.RandomDelayMax) ? cfg.RandomDelayMax : 15) * 1000;
  const r = max > min ? min + Math.random() * (max - min) : min;
  return Math.max(0, r + extraMs);
}
function baseRandomInitialDelayMs(cfg) {
  const mode = cfg.RandomTimingIntroDelayMode ?? 1;
  if (mode === 0) return 0;
  return baseRandomDelayMs(cfg, mode === 2 ? (cfg.IntroDelayDuration || 0) * 1000 : 0);
}
function baseRandomPool() {
  const p = POOLS && POOLS[currentLobby];
  if (p && Array.isArray(p.baseRandom)) return p.baseRandom.filter(n => has(n));
  // 舊 pack 沒有 pool 檔：只排非阻擋的 PlayMode=3 clip，避免加上遊戲沒有的
  // 隨機擋輸入（過渡期；新 release 後走上面的真值 pool）。
  const L = CLIP_GRAPH && CLIP_GRAPH[currentLobby];
  if (!L) return [];
  return Object.keys(L).filter(n => L[n] && L[n].PlayMode === 3 && !L[n].BlockInteractionOnPlay && has(n));
}
function stopBaseRandom() {
  for (const j of baseRandomJobs) clearTimeout(j.timer);
  baseRandomJobs = [];
}
function startBaseRandom(force = false) {
  stopBaseRandom();
  if (baseRandomOff || (baseRandomManual && !force) || !spine) return;
  for (const name of baseRandomPool()) {
    const cfg = clipCfg(name);
    if (!cfg) continue;
    const job = { name, cfg, lobby: currentLobby, timer: 0 };
    baseRandomJobs.push(job);
    job.timer = setTimeout(() => runBaseRandomJob(job), baseRandomInitialDelayMs(cfg));
  }
}
function ensureBaseRandom() {
  if (baseRandomOff) return;
  if (baseRandomJobs.length && baseRandomJobs[0].lobby === currentLobby) return;
  startBaseRandom();
}
function runBaseRandomJob(job) {
  if (!spine || job.lobby !== currentLobby) return;
  const cfg = job.cfg;
  const ok = !exporting && !preview && !state.introBlock && !state.busy && !dialogActive &&
             !ikDrag && !pressSess && isInteractionAvailable() && isIdleForInteraction();
  if (!ok) { job.timer = setTimeout(() => runBaseRandomJob(job), Math.max(250, baseRandomDelayMs(cfg))); return; }
  const loopCount = randIntRange(cfg.AddRandomLoopMin || 0, (cfg.AddRandomLoopMax || 0) + 1) + 1;
  const anim = spine.state.data.skeletonData.findAnimation(job.name);
  const durMs = Math.max(50, ((anim && anim.duration) || 0) * 1000);
  const block = !!cfg.BlockInteractionOnPlay;
  const key = 'baserandom:' + job.name;
  const log = (ev) => {
    baseRandomLog.push({ t: performance.now(), ev, name: job.name, track: cfg.Track, block });
    if (baseRandomLog.length > 200) baseRandomLog.shift();
  };
  log('play');
  let i = 0;
  const finish = () => {
    if (block) blockInteraction(key, false);
    log('end');
    job.timer = setTimeout(() => runBaseRandomJob(job), baseRandomDelayMs(cfg));
  };
  const step = () => {
    if (!spine || job.lobby !== currentLobby) { if (block) blockInteraction(key, false); return; }
    if (exporting || preview || state.busy || dialogActive) { finish(); return; }
    if (block) { if (!state.blockList.includes(key)) blockInteraction(key, true); }
    else if (!isInteractionAvailable() || !isIdleForInteraction()) { finish(); return; }
    const track = cfg.Track || 1;
    // 遊戲：SetEmptyAnimation(track, 0) → AddAnimation(track, clip, false, 0.01)
    spine.state.setEmptyAnimation(track, 0);
    const e = setAnimationWithClipMix(track, job.name, false);
    if (e) e.delay = 0.01;
    i++;
    // 每一次（含最後一次）都要撐完整個 clip 長度；遊戲是
    // for i<loopCount { AddAnimation; WaitForSeconds(ClipDuration+buffer) }，
    // 最後一輪也在 loop 內 —— block 要持有到最後一輪播完才 BlockInteraction(false)。
    if (i < loopCount) job.timer = setTimeout(step, durMs + 10);
    else job.timer = setTimeout(finish, durMs + 10);
  };
  step();
}
function scheduleAutonomy() {
  // BaseRandom 是常駐排程（互動期間只延後、不取消）；這裡確保 lobby 載入後
  // 或任何路徑把它清掉時會重新接上。舊版隨機眨眼已由 pool 內的 Eye_Close 接手。
  ensureBaseRandom();
}

// ---- idle clip switching (reversed PortraitSpineCharacter.set_ClipToPlayOnIdle) ----
// The in-game UILobbyContainer.Init loads [x21+0x24] (isMemorial) and then sets
// either "01" (default portrait idle) or "S2_01" (memorial lobby timeline intro).
// We load this from the lobby_index metadata entry and switch the idle clip name.
//
// Idle chain: Start_Idle_01 once → Idle_01 (or S2_01) loop on track 0.
// The reversed RefreshClipToPlayOnIdle looks up the animation in the dictionary
// [this+0x58] for the given clip name, then plays it via the standard flow.
let idleClip = null;   // effective idle loop name

function loadIdleClip(entry) {
  const isMemorial = !!(entry?.isMemorial);
  idleClip = isMemorial ? 'S2_01' : 'Idle_01';
  if (isMemorial && !has(idleClip)) idleClip = 'Idle_01'; // fallback
}

// ---- memorial intro white flash (rebuilt 1:1 from the game Timeline) ----
// Per-character curves are extracted from every spinelobbies bundle's
// `<char>_Timeline` -> "Animation Track (1)" infinite clip `Recorded` and shipped
// as `assets/data/flash_curves.json`. Each lobby drives its own exposure /
// white-sprite / depth-of-field curves; the template below (Airi) is only a
// fallback when the data file fails to load. The white screen is driven by:
//   * Volume.weight -> ColorAdjustments postExposure 5.5  (PPPV_Lobby_Airi_C)
//   * SpriteRenderer.m_Color.a -> 4x4 pure-white sprite  (FX_White_01_F_01)
//   * Volume.weight -> DepthOfField gaussian blur         (PPPV_Lobby_Airi_D)
// Unity stores the streamed curve as cubic coefficients applied from each key
// to the next: v = d + dx*(c + dx*(b + dx*a)), dx = t - key.t.
const FALLBACK_FLASH_KEYS = {
  // ColorAdjustments exposure volume weight
  exposure: [
    { t: 0, a: 9.9432, b: -7.1023, c: 0, d: 1 },            // 1 -> 0.5 @0.4s
    { t: 0.4, a: 1.0602, b: -0.4638, c: -0.9091, d: 0.5 },  // 0.5 -> 0 @1.1s
    { t: 1.1, a: 0, b: 0, c: 0, d: 0 },
    { t: 15.4, a: -53.9997, b: 26.9999, c: 0, d: 0 },       // 0 -> 1 @15.733s
    { t: 15.7333333, a: 0, b: 0, c: 0, d: 1 },
    { t: 15.9, a: 29.618, b: -16.1727, c: 0, d: 1 },        // 1 -> 0.3 @16.233s
    { t: 16.2333333, a: -0.2152, b: 0.8403, c: -0.9091, d: 0.3 },
    { t: 17, a: 0, b: 0, c: 0, d: 0 },
  ],
  // white sprite alpha (opening overlay only)
  sprite: [
    { t: 0, a: 843.7498, b: -168.75, c: 0, d: 1 },          // 1 -> 0 @0.133s
    { t: 0.1333333, a: 0, b: 0, c: 0, d: 0 },
  ],
  // DepthOfField volume weight (subtle focus-snap on the flashes)
  dof: [
    { t: 0, a: 0.432, b: -1.08, c: 0, d: 1 },               // 1 -> 0 @1.667s
    { t: 1.6666667, a: 0, b: 0, c: 0, d: 0 },
    { t: 15.8666667, a: -54002.4727, b: 2700.0825, c: 0, d: 0 }, // 0 -> 1 @15.9s
    { t: 15.9, a: 7.8729, b: -7.4792, c: 0, d: 1 },
    { t: 16.5333333, a: 0, b: 0, c: 0, d: 0 },
  ],
};

// Evaluate a Unity streamed cubic at time t (seconds). Holds the last value.
function cubicAt(keys, t) {
  if (!keys || !keys.length) return 0;
  if (t <= keys[0].t) return keys[0].d;
  for (let i = 0; i < keys.length - 1; i++) {
    const k = keys[i], n = keys[i + 1];
    if (t <= n.t) {
      const dx = t - k.t;
      return k.d + dx * (k.c + dx * (k.b + dx * k.a));
    }
  }
  return keys[keys.length - 1].d;
}

// Per-character flash table (loaded from assets/data/flash_curves.json).
let FLASH_TABLE = null;
function normalizeFlashKeys(list) {
  if (!list) return undefined;
  return list.map(k => ({ t: k[0], a: k[1], b: k[2], c: k[3], d: k[4] }));
}
// Volume 參數（pppvParams）：原樣帶進 runtime，欄位語意見 dofEffective()。
function normalizeFlashParams(p) {
  if (!p || typeof p !== 'object') return undefined;
  const out = {};
  if (p.dof) {
    const d = p.dof;
    const pv = (n) => (d[n] ? { ov: d[n].ov ? 1 : 0, v: d[n].v } : undefined);
    out.dof = { active: d.active ? 1 : 0, mode: pv('mode'), start: pv('start'),
                end: pv('end'), maxRadius: pv('maxRadius'), focus: pv('focus') };
  }
  if (p.color) {
    const c = p.color;
    const pv = (n) => (c[n] ? { ov: c[n].ov ? 1 : 0, v: c[n].v } : undefined);
    out.color = { active: c.active ? 1 : 0, postExposure: pv('postExposure'),
                  contrast: pv('contrast'), filter: pv('filter'),
                  hueShift: pv('hueShift'), saturation: pv('saturation') };
  }
  return (out.dof || out.color) ? out : undefined;
}
function normalizeFlashTable(raw) {
  const out = {};
  for (const [name, entry] of Object.entries(raw || {})) {
    const e = {};
    for (const n of ['exposure', 'sprite', 'dof']) e[n] = normalizeFlashKeys(entry[n]);
    // tint：白閃 sprite 的 m_Color.r/g/b（灰階；tintG/tintB 只在 r/g/b 不同時出現）
    e.tint = normalizeFlashKeys(entry.tint);
    e.tintG = normalizeFlashKeys(entry.tintG);
    e.tintB = normalizeFlashKeys(entry.tintB);
    // flourish（目前僅 nonomi）：eyeframe_1/2 的 scale-y（眼簾開合）
    e.eyeframe1 = normalizeFlashKeys(entry.eyeframe1);
    e.eyeframe2 = normalizeFlashKeys(entry.eyeframe2);
    // params 的「缺席」與「空」語意不同：缺席＝bundle 沒掃到（退回標準 `_D`）、
    // 空＝掃到了但沒有 `_C`/`_D`（Volume 不覆寫 → URP 預設、mode=Off）
    if ('params' in entry) e.params = normalizeFlashParams(entry.params) || {};
    if (entry.body_start != null) e.bodyStart = entry.body_start;
    if (e.exposure || e.sprite || e.dof || e.bodyStart || e.eyeframe1 || e.eyeframe2) out[name.toLowerCase()] = e;
  }
  return out;
}
// Curves for the current lobby. null when the intro has no flash (the table is
// authoritative — a few non-standard lobbies are intentionally excluded rather
// than force-fitting the shared template); FALLBACK only if the file never loaded.
function flashCurves() {
  const t = FLASH_TABLE;
  if (t && currentLobby) {
    const e = t[currentLobby.toLowerCase()];
    if (e) return withInheritedFlashParams(e, currentLobby.toLowerCase());
    return null;
  }
  return t === null ? FALLBACK_FLASH_KEYS : null;
}
// variant 廳（*_teen/*_gl/*_multi）沒有自己的 bundle——rig 與本體共用（曲線
// 逐字相同實證 2026-10-24），params（_C/_D override 真值）由本體條目繼承，
// 後綴剝離順序同 baPostCfgFor。淺拷貝避免污染表。
function withInheritedFlashParams(e, key) {
  if (e.params !== undefined) return e;
  let b = key;
  for (;;) {
    let next = null;
    for (const suf of ['_gl', '_teen', '_multi', '_home']) {
      if (b.endsWith(suf) && b.length > suf.length) { next = b.slice(0, -suf.length); break; }
    }
    if (!next) return e;
    const base = FLASH_TABLE[next];
    if (base && base.params !== undefined) return Object.assign({}, e, { params: base.params });
    b = next;
  }
}

// ---- 開場白閃，第 3 階語意 ------------------------------------------------
// 遊戲的開場白閃由兩個獨立來源疊成：
//   1) Glow sprite（白色四角quad，m_Color 染色）——sprite 曲線＝其 alpha，
//      tint 曲線＝其 m_Color（灰階；0=黑幕、1=白閃）。這是真「疊層」。
//   2) `_C` Volume（ColorAdjustments）——weight 曲線（exposure 通道）把
//      postExposure 從 0 lerp 到 override 值（多數廳 5.5EV）：有效增益
//      = 2^(v·w)，是線性域的「真正曝光」，不是白紗。全庫 w 峰值 0.1~1.0：
//      w=1（21 廳）→ 45× 全屏爆白（與白紗 alpha=1 同視覺）；w≤0.5 → 亞白
//      閃（POST_FRAG 的線性 clamp 讓亮部先爆，比固定白紗忠實）。
// 曝光增益掛 baPostFilter 的 uIntroExp（lin *= uExp * uIntroExp）：idle 恆 1、
// 逐位元組不變；intro 中 = 2^(v·w)。post 路徑不可用（POST=0/baPost 關/無 cfg/
// chain=1）時，exposure 退回舊近似（權重當白紗 alpha，與 sprite 取 max）。
// Sprite overlay alpha（Glow quad 的 alpha 曲線）。
function whiteFlashSpriteAlpha(t) {
  if (t < 0) return 0;
  const c = flashCurves();
  if (!c) return 0;
  return clamp(cubicAt(c.sprite, t), 0, 1);
}
// 曝光有效增益（倍率，1=不變）。`_C` 的 postExposure override 值：
// params.color.postExposure；params 缺席（bundle 沒掃到的 10 廳）退回全庫
// 主流值 5.5（同 DOF_STANDARD_D 慣例）；掃到但無 `_C` → 遊戲無此 Volume → 1。
function whiteFlashExpGain(t) {
  if (t < 0) return 1;
  const c = flashCurves();
  if (!c) return 1;
  const w = clamp(cubicAt(c.exposure, t), 0, 1);
  if (w <= 0) return 1;
  const col = c.params ? c.params.color : undefined;
  let v;
  if (c.params === undefined) v = 5.5;                        // 沒掃到：標準慣例
  else if (col && col.postExposure && col.postExposure.ov) v = Number(col.postExposure.v) || 0;
  else return 1;                                              // 掃到、無 `_C`
  return Math.pow(2, v * w);
}
// 曝光增益是否走真正的線性路徑（uIntroExp）。
function flashExpGainPath() {
  return !!(baPostOn && baPostFilter && !HDR_POST.on && currentLobby && baPostCfgFor(currentLobby));
}
// 疊層淨 alpha：post 路徑可用 → 只畫 sprite（exposure 已是真增益）；
// 否則退回舊近似 max(sprite, exposure)。
function whiteFlashAlpha(t) {
  const sp = whiteFlashSpriteAlpha(t);
  if (flashExpGainPath() || t < 0) return sp;
  const c = flashCurves();
  if (!c) return sp;
  return clamp(Math.max(sp, clamp(cubicAt(c.exposure, t), 0, 1)), 0, 1);
}
// 疊層顏色：tint 曲線（Glow 的 m_Color，灰階；tintG/tintB 僅在 r/g/b 不同時有）。
// 回傳 ''＝不設色（維持 CSS #fff）。tint 值 0=黑（ch0310/ch0318 恆黑開場）、
// 1=白；ch0080 尾段 0→1 由白轉黑。
function whiteFlashColor(t) {
  if (t < 0) return '';
  const c = flashCurves();
  if (!c || (!c.tint && !c.tintG && !c.tintB)) return '';
  const r = clamp(cubicAt(c.tint, t), 0, 1);
  const g = c.tintG ? clamp(cubicAt(c.tintG, t), 0, 1) : r;
  const b = c.tintB ? clamp(cubicAt(c.tintB, t), 0, 1) : r;
  const ri = Math.round(r * 255), gi = Math.round(g * 255), bi = Math.round(b * 255);
  return (ri === 255 && gi === 255 && bi === 255) ? '' : `rgb(${ri},${gi},${bi})`;
}
// flourish 眼簾（目前僅 nonomi）：eyeframe_1/2 白簾從閉到開（scale-y 曲線）。
// 座標＝spine 編輯單位（畫面 2800×1575，與 fitScene 同源）；nonomi prefab
// 序列化實測：簾中心 y=±950、quad 高 5.12 單位、x-scale 600×5.12=3072>2800
// ＝全寬。Sprite 為軟邊漸層，此處以硬邊全寬矩形近似——可見段（0~0.77s）與
// 白閃高度重疊，邊緣差異大部分被白閃蓋住。排序在 Square_1 之上（6>5）→
// z-index 高於 #whiteflash。
let eyeframeEls = null;       // [top, bottom]
let lastEyeframe = '';
function updateEyeframes(sTop, sBottom) {
  if (sTop <= 0 && sBottom <= 0) {
    if (lastEyeframe !== '0') {
      lastEyeframe = '0';
      if (eyeframeEls) for (const el of eyeframeEls) el.style.height = '0';
    }
    return;
  }
  if (!eyeframeEls) {
    eyeframeEls = [0, 1].map((i) => {
      const el = document.createElement('div');
      el.style.cssText = 'position:fixed;left:0;right:0;background:#fff;z-index:7;' +
        `pointer-events:none;height:0;will-change:height;${i ? 'top:auto;bottom:0;' : 'top:0;'}`;
      document.body.appendChild(el);
      return el;
    });
  }
  const vh = window.innerHeight || 0;
  if (!vh) return;
  const k = vh / 1575, vc = vh / 2;
  // top 簾（中心 y=+950）：底緣 edit yb = 950 − 2.56·s → 高度 = vc − yb·k
  const hTop = Math.max(0, Math.min(vh, vc - (950 - 2.56 * sTop) * k));
  // bottom 簾（中心 y=−950）：頂緣 edit yt = −950 + 2.56·s → 高度 = vc + yt·k
  const hBot = Math.max(0, Math.min(vh, vc + (-950 + 2.56 * sBottom) * k));
  const sig = `${hTop.toFixed(1)}|${hBot.toFixed(1)}`;
  if (sig !== lastEyeframe) {
    lastEyeframe = sig;
    eyeframeEls[0].style.height = `${hTop.toFixed(1)}px`;
    eyeframeEls[1].style.height = `${hBot.toFixed(1)}px`;
  }
}

// Current intro timeline time, or -1 when the memorial intro is not playing
// (idle loop / after skip / interactions) — the flash only exists in the intro.
// The flash window is the PlayableDirector timeline, which is often LONGER than
// the skeleton's Start_Idle_01 clip (Fuuka/Momoi: ~2s spine intro but flashes up
// to 6-9s). So drive the flash from a pure virtual clock armed at intro start and
// advanced by real/frame time — NEVER from spine trackTime (which loops / fades /
// switches clips and is not the game's timeline clock).
let introVirtual = false;    // virtual intro clock armed
let introVirtualTime = 0;
let introWindowEnd = 0;      // flash window length for the current lobby (0 = no flash)
let introClockStart = -1;    // performance.now() when armed (live wall-clock source)
function introFlashWindow() {
  const c = flashCurves();
  if (!c) return 0;
  let mx = 0;
  for (const k of ['exposure', 'sprite', 'dof', 'tint']) {
    const arr = c[k];
    if (Array.isArray(arr)) for (const key of arr) {
      if (!key) continue;
      const t = Array.isArray(key) ? key[0] : key.t;
      if (t > mx) mx = t;
    }
  }
  return mx;
}
function startIntroClock() {
  introWindowEnd = introFlashWindow();
  introVirtual = introWindowEnd > 0;
  introVirtualTime = 0;
  introClockStart = performance.now();
}
// 分頁切走時 rAF 停火 → Spine/背景都暫停，但 flash 是 wall-clock，回來會超前
// （使用者回報：切回分頁時 Spine 從原處續播、白霧已經跑掉）。把開場相關的
// wall-clock 原點在 hidden 期間整體平移，兩者就同步。
let introHiddenAt = -1;
document.addEventListener('visibilitychange', () => {
  const now = performance.now();
  if (document.hidden) { introHiddenAt = now; return; }
  if (introHiddenAt < 0) return;
  const hiddenMs = now - introHiddenAt;
  introHiddenAt = -1;
  if (introClockStart >= 0) introClockStart += hiddenMs;
  if (closeupArmAt >= 0) closeupArmAt += hiddenMs;
});
// Timeline body-spine start time for the current lobby: 本體 track 的第一個 clip
// start（lobby_timelines.json），flash_curves 的 body_start 為 fallback。
// Akari=3.0s（特寫先跑 0→5s）、CH0184=0s（home 即本體，00 副層 4s 才進）。
function timelineBodyStart() {
  try {
    const tl = TIMELINES?.[currentLobby] ?? TIMELINES?.[String(currentLobby).toLowerCase()];
    const mainSkel = mainSkeletonName();
    const body = (tl?.tracks || [])
      .filter((t) => skelNorm(t.skeleton || '') === mainSkel)
      .sort((a, b) => a.start - b.start);
    if (body.length) return Math.max(0, body[0].start);
  } catch {}
  // fallback：flash_curves 的 body_start（僅 akari 有資料）
  try {
    const e = FLASH_TABLE?.[String(currentLobby).toLowerCase()];
    if (e?.bodyStart) return e.bodyStart;
  } catch {}
  return 0;
}
// Export (animActive) drives the clock by frame time via advanceIntroClock(dt);
// live view drives it by wall-clock time — independent of the app ticker, so a
// render hiccup can never freeze the flash.
function advanceIntroClock(dt) {
  if (introVirtual && dt > 0) introVirtualTime += dt;
}

function introFlashTime() {
  if (!introWindowEnd) return -1;
  if (!animActive && introVirtual && introClockStart >= 0) introVirtualTime = (performance.now() - introClockStart) / 1000;
  return introVirtualTime < introWindowEnd ? introVirtualTime : -1;
}

let lastFlashAlpha = -1;
let lastFlashTick = null;   // debug: last (t, alpha) seen inside tickWhiteFlash
// DepthOfField gaussian blur (Volume.weight -> PPPV_Lobby_Airi_D, gaussianMaxRadius=1.5).
// Attached to the whole stage only while the intro flash blur is active; a zero
// strength filter would still force an offscreen render pass every frame, so it is
// added/removed rather than kept at 0.
const flashBlur = new BlurFilter({ strength: 0, quality: 3 });
let flashBlurOn = false;
// DOF 模糊的 filter 掛載點：pixi v8 的 RenderGroup 會忽略 root stage filter，
// 必須掛 postWrap，且與 baPostFilter 共存（順序 [flashBlur, baPostFilter]＝
// 先模糊、後 CA/調色，對應 URP 的 DOF-before-post）。所有異動走 syncFlashFilters。
//
// ---- 半徑公式（URP 2022.3 DoGaussianDepthOfField 逐行換算）------------------
// Volume 混合（VolumeManager.OverrideData）：weight 先 Clamp01，float 參數線性內插、
// enum 取 t>0 ? to : from。base profile 的 DepthOfField 一律 active=0（VolumeManager
// 直接跳過該 component），唯一會動到 DoF 的是 `<X>_D`，其 override 由 flash_curves
// 的 params.dof 帶入（全庫 248/254 廳是 start=0/end=0/maxRadius=1.5 全 override）：
//   start = 10(1-w)、end = 30(1-w)、maxRadius = 1 + 0.5w、mode = (w>0 ? Gaussian : Off)
// start==end==0 時 coc = saturate(depth/0) = 1 ⇒ **w=1 這一刻整屏都是遠景半徑**，
// 第 1 階（全屏 coc=1）在峰值點與遊戲完全一致。w<1 的 ramp 期間 coc 由場景深度
// 決定——URP Gaussian 是 far blur only（官方 FragCoC：saturate((depth-FarStart)/
// (FarEnd-FarStart))，start/end 為絕對深度、不讀 focusDistance），而 lobby prefab
// 全元素 z=0＝單一深度平面（無分層可言）→ ramp 形狀由整幕深度 D 決定，見
// 下方 DOF_SCENE_DEPTH（dofDepth 校準旋鈕，預設 off＝coc=1）。
// 其餘廳依 params.dof 的 override 實值混合（例：tsurugi start/end/maxRadius 不 override
// → 恆為 10/30/1；5 廳 mode=Off → 完全沒有 DoF；19 廳沒有 `_D` → 只有 URP 預設值）。
// 半徑：wh = W/2（downSample=2）、maxRadiusPx = min(gaussianMaxRadius*(wh/1080), 2)
//       Blur 的 3-tap offset = ±1.33333 * coc * maxRadiusPx（半解析 texel）
//       取樣權重 0.35294118 / 0.29411765 / 0.35294118
// 等效 σ（full-res px）：3-tap 變異數 2*0.35294118*(4/3*o)^2，加上 composite 從
// 半解析 bilinear 上採樣的 tent 1/6 半解析 texel²（×4 換回 full-res）：
//   σ² = 2.8235294 * (4/3 * maxRadiusPx)² + 2/3 = 5.019608*maxRadiusPx² + 2/3
// Pixi BlurFilter（5-tap, GAUSSIAN_VALUES[5]，_applyOptimized 已做變異數歸一化，
// 故 quality 不改變 σ）：σ = 1.29229 * strength（unit test: tests/dof_psf.html
// 量到 1.299，差 0.5% 為 8-bit 量化）。
// filter texel = 容器 local px（Filter.defaultOptions.resolution=1），故 strength 需
// 除以 renderer resolution 換算。dofScale 僅為校準乘數（預設 1）。
const DOF_GAUSS_K = 1.29229;       // σ / strength（Pixi 5-tap 逼近）
const DOF_W_ADJ = 5.019608;        // σ² 係數（URP 3-tap + bilinear)
const DOF_W_CONST = 2 / 3;
const dofScaleHash = (() => {
  const m = /(?:^|[&?#])dofScale=(\d+(?:\.\d+)?)/.exec(location.hash + location.search);
  return m ? parseFloat(m[1]) : 1;
})();
function dofWeight(curveValue) {
  return clamp(Number(curveValue) || 0, 0, 1);   // VolumeManager: Mathf.Clamp01(weight)
}
// URP DepthOfField 預設值（VolumeParameter 初始值；override=0 的欄位維持此值）
const DOF_DEFAULTS = { mode: 0, start: 10, end: 30, maxRadius: 1, focus: 10 };
// 全庫 248/254 廳 `<X>_D` 的 override 值；bundle 不在本地 dump（10 廳）時回退用。
const DOF_STANDARD_D = { mode: 1, start: 0, end: 0, maxRadius: 1.5, focus: 10 };
// Volume 混合後的有效 DoF 參數。語意（VolumeManager.OverrideData）：
//   * 沒有 `<X>_D`（params.dof 缺席）→ 沒有任何 volume 覆寫 → 全預設（mode=Off）
//   * weight<=0 → 整個 volume 跳過 → 全預設（mode=Off）
//   * component active=0 → 跳過
//   * 逐參數 ov ? lerp(default, v, w) : default；mode 是 enum：t>0 ? v : Off
function dofEffective(w, curves) {
  const k = dofWeight(w);
  // p = 該廳的 `<X>_D`：null = 掃過 bundle 但沒有這個 profile；undefined = 沒掃到
  // （bundle 缺失，10 廳）。
  const p = (curves && curves.params) ? (curves.params.dof || null) : undefined;
  const source = p === undefined ? 'fallback' : (p ? 'params' : 'no-volume');
  if (p === undefined) {
    // 沒掃到 bundle：退回標準 `_D`（248/254 廳的唯一慣例），否則這些廳的 DoF
    // 曲線會變成「完全沒有 DoF」，與遊戲落差更大。w<=0 時仍回到 URP 預設。
    return k > 0 ? { ...DOF_STANDARD_D, source } : { ...DOF_DEFAULTS, source };
  }
  // 有 `<X>_D` 但在 w<=0（volume 整組跳過）、或 component active=0（整組跳過）
  // → 沒有任何覆寫進入 stack → URP 預設值（mode=Off ⇒ 遊戲不跑 DoF pass）。
  if (!p || !p.active || k <= 0) return { ...DOF_DEFAULTS, source };
  const lerp = (node, def) => (node && node.ov ? def + ((Number(node.v) || 0) - def) * k : def);
  return {
    mode: p.mode && p.mode.ov ? Number(p.mode.v) : DOF_DEFAULTS.mode,  // enum：t>0 ? v : Off
    start: lerp(p.start, DOF_DEFAULTS.start),
    end: lerp(p.end, DOF_DEFAULTS.end),
    maxRadius: lerp(p.maxRadius, DOF_DEFAULTS.maxRadius),
    focus: lerp(p.focus, DOF_DEFAULTS.focus),
    source,
  };
}
// URP 等效 σ（full-res px）→ Pixi BlurFilter strength（filter texel）。
// 第 1 階近似：coc=1（全屏遠景半徑），只與 maxRadius 混合連動。
// 場景深度校準旋鈕（dofDepth=<D>，公尺）。URP Gaussian DoF 官方語意
// （2022.3 GaussianDepthOfField.shader FragCoC）＝far blur only：
//   coc = saturate((eyeDepth - FarStart) / (FarEnd - FarStart))
// FarStart/FarEnd＝volume 的 start/end（絕對深度，Gaussian 不讀 focusDistance）；
// 標準 _D 混合後 start=10(1-w)、end=30(1-w)。lobby prefab 全元素 z=0（單一
// 深度平面，spine/BG/互動區同層）→ 遊戲的 intro DoF 是整幕統一 coc，沒有
// 分層。D 未錨定（相機不在 lobby prefab 內）→ 預設 off＝coc=1（第 1 階近似，
// 峰值 w=1 時精確）；帶 dofDepth 時 ramp 期間 coc 縮放模糊半徑，供遊戲截圖
// 校準（Q&A 協議）。
const DOF_SCENE_DEPTH = (() => {
  const m = /(?:^|[&?#])dofDepth=(\d+(?:\.\d+)?)/.exec(location.hash + location.search);
  return m ? parseFloat(m[1]) : NaN;
})();
function dofBlurStrength(w, curves) {
  const canvasW = (app.canvas && app.canvas.width) || 0;
  const res = (app.renderer && app.renderer.resolution) || 1;
  if (!canvasW) return 0;
  const eff = dofEffective(w, curves === undefined ? flashCurves() : curves);
  if (eff.mode !== 1) return 0;                  // Off：URP 不執行 DoF pass
  let coc = 1;                                   // 預設（dofDepth 未設）：全屏 coc=1
  if (!Number.isNaN(DOF_SCENE_DEPTH)) {
    const denom = eff.end - eff.start;
    // start==end==0（w=1）時 URP＝除以零 → depth>start 全取 1（FragCoC saturate）
    coc = denom > 0
      ? clamp((DOF_SCENE_DEPTH - eff.start) / denom, 0, 1)
      : (DOF_SCENE_DEPTH > eff.start ? 1 : 0);
  }
  const maxRadiusPx = Math.min(eff.maxRadius * (canvasW / 2 / 1080), 2) * coc;
  const sigmaPx = Math.sqrt(DOF_W_ADJ * maxRadiusPx * maxRadiusPx + DOF_W_CONST);
  return (sigmaPx / DOF_GAUSS_K) / res * dofScaleHash;
}
let bgBlurFilter = null;
function syncBgBlur() {
  // 全層模糊（Q&A 實驗：遊戲 DoF 為深度制，本骨架無深度——先以全層近似驗證方向）
  const targets = [bg, scene, ...extras, spine].filter(Boolean);
  if (!BG_BLUR) {
    for (const t of targets) { try { t.filters = null; } catch {} }
    return;
  }
  if (!bgBlurFilter) bgBlurFilter = new BlurFilter({ strength: BG_BLUR, quality: 3 });
  bgBlurFilter.strength = BG_BLUR * ((app.renderer && app.renderer.height) / 1080 || 1);
  for (const t of targets) { try { t.filters = [bgBlurFilter]; } catch {} }
}
function syncFlashFilters() {
  if (!postWrap) return;
  const fs = [];
  if (flashBlurOn && flashBlur) fs.push(flashBlur);
  if (baPostOn && baPostFilter) fs.push(baPostFilter);
  postWrap.filters = fs;
  syncBgBlur();
}
// Drive the #whiteflash DOM overlay (live view) + keep it in sync each frame.
function tickWhiteFlash() {
  // 特寫壽司退場：本體進場（introDelay 到，白閃起）時移除 scene 物件
  if (closeupArmAt >= 0 && performance.now() - closeupArmAt >= timelineBodyStart() * 1000) {
    closeupArmAt = -1;
    removeSceneCloseup();
  }
  const t = introFlashTime();
  const alpha = whiteFlashAlpha(t);
  lastFlashTick = { t, alpha };
  if (alpha !== lastFlashAlpha) {
    lastFlashAlpha = alpha;
    whiteFlashEl.style.opacity = alpha > 0 ? String(alpha) : '0';
  }
  const c = flashCurves();
  const dof = (c && t >= 0) ? cubicAt(c.dof, t) : 0;
  const w = dofWeight(dof);
  // mode Off（5 廳）＝遊戲完全不跑 DoF pass；w 極小時黑閃未起、開了只會多一次
  // offscreen pass，故與 mode 一起當開關。第 1 階的 coc=1 近似在 w→0+ 會高估
  // 近景模糊（見上方註解），0.01 死區即為此保留。
  const on = dofEffective(w, c).mode === 1 && w > 0.01;
  if (on !== flashBlurOn) {
    flashBlurOn = on;
    if (on) ensurePostWrap();   // flashBlur 需 postWrap（v8 root stage filter 無效）
    syncFlashFilters();
  }
  if (on) flashBlur.strength = dofBlurStrength(w, c);
  // intro 期間的 _C 動態分級（第 3 階）：增益 2^(v·w_C)＋contrast/colorFilter
  // 加權 lerp(1, v, w_C)。contrast 的 v 為 URP 原值（乘數＝1+v×0.01，恰為
  // lobby_post_config 的 c 換算）。僅 gain path（mild）套用；faithful/chain
  // 視為 idle 已在全值（模型一致，見 DOF 註解）。離開 intro 全部回 1。
  let gain = 1, con = 1, cf = [1, 1, 1];
  if (c && t >= 0 && flashExpGainPath()) {
    const wC = clamp(cubicAt(c.exposure, t), 0, 1);
    gain = whiteFlashExpGain(t);
    const colP = c.params ? c.params.color : undefined;
    if (colP && wC > 0) {
      if (colP.contrast && colP.contrast.ov) con = 1 + (Number(colP.contrast.v) || 0) * 0.01 * wC;
      if (colP.filter && colP.filter.ov) {
        const v = colP.filter.v || [];
        cf = [0, 1, 2].map((i) => 1 + ((Number(v[i]) || 1) - 1) * wC);
      }
    }
  }
  setFlashPostIntro(gain, con, cf);
  // 眼簾（flourish，目前僅 nonomi）
  updateEyeframes((c && t >= 0) ? cubicAt(c.eyeframe2, t) : 0,
                  (c && t >= 0) ? cubicAt(c.eyeframe1, t) : 0);
  // 疊層顏色（tint）；''＝回 CSS #fff。
  const col = (c && t >= 0) ? whiteFlashColor(t) : '';
  if (col !== lastFlashColor) {
    lastFlashColor = col;
    whiteFlashEl.style.backgroundColor = col;
  }
}
let lastFlashGain = 1;      // 目前套用的 uIntroExp（1=無增益）
let lastFlashGrade = '';    // uIntroCon/uIntroCF 快取簽章
let lastFlashColor = '';    // 目前疊層 backgroundColor（''=CSS 預設 #fff）
function setFlashPostIntro(gain, con, cf) {
  let dirty = false;
  const u = baPostFilter ? baPostFilter.resources.baPostUniforms.uniforms : null;
  if (Math.abs(gain - lastFlashGain) >= 1e-4) {
    lastFlashGain = gain;
    if (u) u.uIntroExp = gain;
    dirty = true;
  }
  const sig = `${con.toFixed(4)}|${cf.map((v) => v.toFixed(3)).join(',')}`;
  if (sig !== lastFlashGrade) {
    lastFlashGrade = sig;
    if (u) { u.uIntroCon = con; u.uIntroCF = cf; }
    dirty = true;
  }
  if (dirty && u) {
    try { baPostFilter.resources.baPostUniforms.update(); } catch {}
  }
}
function resetWhiteFlash() {
  lastFlashAlpha = -1;
  whiteFlashEl.style.opacity = '0';
  setFlashPostIntro(1, 1, [1, 1, 1]);
  updateEyeframes(0, 0);
  if (lastFlashColor) { lastFlashColor = ''; whiteFlashEl.style.backgroundColor = ''; }
  if (flashBlurOn) {
    flashBlurOn = false;
    syncFlashFilters();
  }
}

// ---- Akari 開場壽司特寫（獨立 scene spine）退場 ----
// BA 中 Akari_Scene 是獨立 spine：開場特寫播完、本體進場（白閃）時整隻移除。
// 這裡直接把 scene 物件從舞台移除並銷毀，對應遊戲「切換後移除 scene 骨架」的行為。
let closeupArmAt = -1;        // 特寫開始時間戳（performance.now()），用於判斷本體進場時機
function armSceneCloseup() { closeupArmAt = performance.now(); }
function removeSceneCloseup() {
  if (!scene) return;          // 已移除（冪等）
  const s = scene;
  scene = null;               // 先置空，避免 loadLobby 拆卸時重複銷毀
  if (s.parent) s.parent.removeChild(s);
  destroyTextures(collectTextures(s));
  s.destroy();
  log('scene closeup removed');
}

function playStart() {
  if (!spine) return;
  // 桌布模式：不播開場演出（Start_Idle／開場 timeline／白閃／特寫／額外骨架進場），
  // 直接進 Idle loop——桌布要的是常駐正確狀態，開機/熱替換都重播開場沒有意義。
  // BG 常駐動畫（水族館鯨魚等 idle 迴圈）照常驅動。
  if (WALLPAPER_MODE) {
    if (!idleClip) idleClip = resolveIdleClip();
    setAnimationWithClipMix(0, idleClip, true);
    startBgSequence();
    log(`[wallpaper] 直接進 Idle（跳過開場）→ ${idleClip}`);
    return;
  }
  const introName = resolveStartClip();
  const hasStart = !!introName;
  if (!idleClip) idleClip = resolveIdleClip();
  // ---- BA PlayableDirector 播放軌道（lobby_timelines.json）----
  // 有排程資料就精確照播：把「本體骨架」的 clips 依 start 排進 track 0
  // （delay 鏈），Idle_01 之後 loop。多段開場（體育服優香 Start_Idle_01 →
  // 10.67s Start_Idle_02 → 24s Idle_01）自動正確，不再一個一個改。
  // timeline 查找：本體 key → 小寫 → GL/Teen 變體退回基底 key（基底時間軸的 clip
  // 由下方 bodyClips 的 has() 過濾把關，變體 skel 缺的 clip 自動跳過）。
  const tlVariantBase = (k) => String(k).replace(/_(?:gl|teen)$/i, '');
  let tl = TIMELINES?.[currentLobby] ?? TIMELINES?.[currentLobby.toLowerCase()];
  if (!tl) {
    const vb = tlVariantBase(currentLobby);
    if (vb !== currentLobby) tl = TIMELINES?.[vb] ?? TIMELINES?.[vb.toLowerCase()];
  }
  if (tl?.tracks?.length) {
    // timeline 的多條 spine track：每條屬於某個 skeleton（extract_timelines.py 的 per-clip
    // skeleton 欄位）。本體骨架的 clips 播在 spine（track-agnostic 依 start 排 delay 鏈），
    // 非本體的額外 skeleton（CH0184_00 / Shigure_00 / Akari_Scene...）各自載入獨立 spine
    // 物件、按其骨架的 clips 播放——不再「只挑 t≈0 的 track、丟掉其他 track」。
    const mainSkel = mainSkeletonName();
    const e0 = LOBBY_INDEX[currentLobby];
    const s0 = e0 && (String(e0.skel).startsWith('./') ? String(e0.skel).slice(2) : String(e0.skel));
    const mainSkelOrig = s0 ? s0.replace(/\.(skel|json)$/i, '').split('/').pop() : '';
    const bySkel = new Map();
    for (const t of tl.tracks) {
      // 保留 skeleton 原始大小寫（檔案/資料夾名的實際大小寫），比對用正規化小寫。
      const skRaw = t.skeleton || mainSkelOrig;
      const sk = skelNorm(skRaw);
      if (!bySkel.has(sk)) bySkel.set(sk, []);
      bySkel.get(sk).push({ ...t, skelRaw: skRaw });
    }
    const bodyClips = (bySkel.get(mainSkel) || [])
      .filter(t => has(t.anim))
      .sort((a, b) => a.start - b.start);
    if (bodyClips.length) {
      state.introBlock = true;
      startIntroClock();
      // 排隊鏈：第一個 clip setAnimation（delay=首 clip.start），後續 addAnimation
      // 的 delay 是「相對前一段起點」的絕對 start 差——spine 在
      // current.trackLast >= next.delay 時切換（trackLast 從前一段成為 current
      // 起算，不含它自己的 delay），所以錨點是前一段起點而非終點。
      // （曾誤用終點錨，CH0184 的 home Start_Idle_02 被提前到 4s，和 00 重疊。）
      let prevStart = 0;   // 前一個 clip 的絕對 start（資料時間）
      let first = true;
      let queuedIdle = false;
      for (const clip of bodyClips) {
        const isIdle = clip.anim === idleClip;
        if (first) {
          setAnimationWithClipMix(0, clip.anim, isIdle, Math.max(0, clip.start));
          first = false;
        } else {
          const gap = Math.max(0, clip.start - prevStart);
          addAnimationWithClipMix(0, clip.anim, isIdle, gap);
        }
        prevStart = clip.start;
        if (isIdle) { queuedIdle = true; break; }
      }
      if (!queuedIdle) spine.state.addAnimation(0, idleClip, true, 0);
      // 額外 skeleton：每個非本體 skeleton 載入獨立物件並依其 clips 播放。該 skeleton
      // 若已作為 bg/scene 載入（Yuzu_bg/Akari_Scene...）即由既有機制（startBgSequence）
      // 驅動，這裡不重複碰——只有真正缺席的（CH0184_00 / Shigure_00 / Shigure_01）才新建。
      // 此為資料驅動——不需逐一特判。
      const handledByExisting = new Set();
      for (const obj of [bg, scene]) if (obj && obj.skelName) handledByExisting.add(skelNorm(obj.skelName));
      const extraGroupKeys = [...bySkel.keys()].filter((k) => k !== mainSkel && (bySkel.get(k) || []).length);
      for (const [sk, clipsA] of bySkel) {
        if (sk === mainSkel) continue;
        const extraClips = clipsA
          .slice()
          .sort((a, b) => a.start - b.start);
        if (!extraClips.length) continue;
        if (handledByExisting.has(sk)) continue;   // 已有 bg/scene 物件映同骨架 → 跳過
        playExtraSkeleton(clipsA[0].skelRaw || sk, extraClips,
          matchControlWindow(tl, extraGroupKeys.length, extraClips));
      }
      startBgSequence();
      log(`[timeline] ${currentLobby}: ${bodyClips.length} body clips, ${bySkel.size - 1} extra skeleton(s), total ${tl.duration}s`);
      syncSkipBtn();
      return;
    }
  }
  if (hasStart) {
    // Memorial intro timeline (PlayableDirector) occupies the screen and locks
    // interaction until it finishes (matching UILobby memory lobby flow). Track 0
    // completion of the intro clears the lock (see onTrackComplete).
    state.introBlock = true;
    startIntroClock();
    const introEntry = setAnimationWithClipMix(0, introName, false);
    // Hold track 0 in the setup pose for the Timeline's body start delay (Akari:
    // 3.0s — the Akari_Scene spine + opening flash run first), so the intro clip
    // runs bodyStart -> bodyStart+10.3333s and the Idle hand-off lands at
    // 13.3333s exactly like the PlayableDirector.
    introEntry.delay = timelineBodyStart();
    spine.state.addAnimation(0, idleClip, true, 0);
    // 背景序列與特寫（獨立 spine 物件）依 BA PlayableDirector 由 startBgSequence 統一驅動：
    // bg 與本體同在 bodyStart(3s) 進場；scene 特寫從 0s 播放，本體進場（白閃）時移除。
    startBgSequence();
  } else {
    setAnimationWithClipMix(0, idleClip, true);
    startBgSequence();
  }
  syncSkipBtn();
  ensureBaseRandom();   // introBlock 期間 job 會自行等待，不會提前播
}

// ---- MemoryLobbySkip (reversed UILobbySpineController.MemoryLobbySkip) ----
// The in-game logic sets `PlayableDirector.set_time = duration` followed by
// `SpineBase.SkipToIdleImmediately()`.  On the Electron side, this translates
// to immediately cutting from the Idle_01 intro animation (Start_Idle_01) to
// the final Idle_01 looping track.
function memoryLobbySkip() {
  if (!spine) return;
  state.introBlock = false;
  ensureBaseRandom();
  introVirtual = false;
  introWindowEnd = 0;
  closeupArmAt = -1;
  removeSceneCloseup();
  // Control 可見窗的互補層直接隱藏（跳過開場＝穩定態：只有本體 idle）
  for (const e of extraVisibility) {
    try { if (e.obj && !e.obj.destroyed) e.obj.visible = false; } catch {}
  }
  extraVisibility = [];
  setAnimationWithClipMix(0, idleClip || 'Idle_01', true);
  startBgSequence({ skip: true });
  log('skip to idle');
  syncSkipBtn();
}

// ---- 跳過按鈕可用性：Start_Idle 播完就不開放 ----
// 可按 ⟺ 正在播開場（introBlock）且 track 0 還沒交棒給循環 idle。
// 多段開場（Start_Idle_01 → 02 → Idle_01）靠 track 0 當前 entry 的 loop 旗標
// 精確判斷交棒點；spine 未就緒時沿用 introBlock，避免誤鎖。
function skipAvailable() {
  try {
    if (!spine || exporting || !state.introBlock) return false;
    const cur = spine.state.getCurrent(0);
    if (!cur || !cur.animation) return true;
    return !cur.loop;
  } catch { return false; }
}
function syncSkipBtn() {
  if (!btnSkip) return;
  const on = skipAvailable();
  btnSkip.classList.toggle('off', !on);
  try { btnSkip.disabled = !on; } catch {}
}

// ---- debug surface for the reversed state ----
// `ba_debug.state` is a frozen-ish snapshot that other tools (or the devtools
// console) can use to inspect the BlockInteraction / Talk / Voice state machine.
// blockList ⇔ SpineCharacter+0xc8; `idle` is the live IsIdle(true) gate result.
window.ba_debug = {
  state: () => ({
    busy: state.busy,
    blockInteractionOnPlay: state.blockInteractionOnPlay,
    blockList: [...state.blockList],
    introBlock: state.introBlock,
    idle: isIdleForInteraction(),
    pendingVoiceName: lastVoiceName,
    idleClip,
    validVoices: validVoices ? [...validVoices].sort().slice(0, 8) : null,
  }),
  isIdle: () => isIdleForInteraction(),
  triggerTalk: () => playTalk(),
  subtitleProbe: (v) => subtitleFor(v),
  playVoiceProbe: (v) => playVoice(v),
  typeProbe: (v) => dialogTypeFor(v),
  timelinesProbe: (lobby) => {
    const tl = TIMELINES?.[lobby] ?? TIMELINES?.[lobby?.toLowerCase()];
    return tl ? { n: tl.tracks.length, dur: tl.duration, first: tl.tracks[0] } : null;
  },
  timelinesCount: () => (TIMELINES ? Object.keys(TIMELINES).length : -1),
  queueProbe: () => {
    if (!spine) return null;
    return [0, 1, 2].map(t => {
      const q = spine.state.tracks?.[t];
      const arr = [];
      let cur = q;
      while (cur) { arr.push(`${cur.animation?.name}${cur.loop ? '(loop)' : ''}@${(cur.trackLast||0).toFixed(1)}/${cur.trackEnd?.toFixed(1)}`); cur = cur.next; }
      return arr;
    });
  },
  // 目前 track0/1/1 播放中的動畫名（headless 測試 Start_Idle 解析用）
  animProbe: () => {
    if (!spine) return null;
    return [0, 1, 2].map(t => {
      const e = spine.state.getCurrent(t);
      return e && e.animation ? `${t}:${e.animation.name}` : `${t}:null`;
    });
  },
  subtitleKeys: () => (SUBTITLES ? Object.keys(SUBTITLES).length : -1),
  // headless 驗證「對話框在 Talk 動畫跑完後才收」(PROBE only)：記錄 balloon
  // open/close 時刻與 track1 動畫進度。回傳 [{t, animTime, remain, close}]。
  talkTiming: async () => {
    if (!spine) return null;
    const c = document.getElementById('chatDialog');
    const rec = { events: [], anim: [], e: null };
    let open = c.classList.contains('show');
    const t0 = performance.now();
    const mark = (s) => rec.events.push({ s, t: +(performance.now() - t0) / 1000 });
    if (open) mark('wasOpen');
    const obs = new MutationObserver(() => {
      const on = c.classList.contains('show');
      if (on !== open) { open = on; mark(on ? 'open' : 'close'); }
    });
    obs.observe(c, { attributes: true, attributeFilter: ['class'] });
    const iv = setInterval(() => {
      try {
        const e = spine.state.getCurrent(1);
        if (!e || !e.animation) return;
        const at = typeof e.getAnimationTime === 'function' ? e.getAnimationTime() : (e.animationTime ?? 0);
        const end = e.animationEnd ?? e.animation.duration;
        if (!(at > 0) && !(end > 0)) return;
        rec.anim.push({
          t: +((performance.now() - t0) / 1000).toFixed(2),
          at: +at.toFixed(2),
          end: +end.toFixed(2),
          rem: +((end - at)).toFixed(2),
          nm: e.animation.name,
          tt: +((e.trackTime ?? 0)).toFixed(2),
          autom: spine.autoUpdate === true,
          ts: spine.state.timeScale,
        });
      } catch (err) { rec.e = String(err); }
    }, 30);
    await playTalk();
    clearInterval(iv);
    const e = spine.state.getCurrent(1);
    rec.final = {
      anim: e && e.animation ? e.animation.name : null,
      at: e ? +((typeof e.getAnimationTime === 'function' ? e.getAnimationTime() : 0)).toFixed(2) : null,
      end: e ? +((e.animationEnd ?? e.animation?.duration ?? 0)).toFixed(2) : null,
      balloonOpen: c.classList.contains('show'),
    };
    return rec;
  },
  triggerLook: (on) => on ? startLook() : endLook(),
  trackProbe: () => {
    if (!spine) return null;
    const snapTrack = (i) => {
      const e = spine.state.getCurrent(i);
      if (!e || !e.animation) return null;
      return { nm: e.animation.name,
        at: +((typeof e.getAnimationTime === 'function' ? e.getAnimationTime() : 0)).toFixed(3),
        tt: +((e.trackTime ?? 0)).toFixed(3) };
    };
    return { t0: snapTrack(0), t1: snapTrack(1) };
  },
  voiceProbe: () => {
    if (!lastVoiceAudio) return null;
    try {
      return { t: +lastVoiceAudio.currentTime.toFixed(3), d: +lastVoiceAudio.duration.toFixed(3),
               paused: lastVoiceAudio.paused, ended: lastVoiceAudio.ended,
               name: lastVoiceName };
    } catch { return null; }
  },
  avTrace: (ms) => new Promise((resolve) => {
    const rows = [];
    const t0 = performance.now();
    const tick = () => {
      const now = (performance.now() - t0) / 1000;
      let tn = null, ta = null;
      try {
        const e = spine && spine.state.getCurrent(1);
        if (e && e.animation) {
          tn = e.animation.name;
          ta = +((typeof e.getAnimationTime === 'function' ? e.getAnimationTime() : 0)).toFixed(3);
        }
      } catch {}
      let au = null;
      try {
        if (lastVoiceAudio) au = +lastVoiceAudio.currentTime.toFixed(3);
      } catch {}
      rows.push({ t: +now.toFixed(3), tn, ta, au });
      if (now * 1000 < ms) requestAnimationFrame(tick);
      else resolve(rows);
    };
    requestAnimationFrame(tick);
  }),
  triggerPat: (on) => on ? startPat() : endPat(),
  skipMemoryLobby: () => memoryLobbySkip(),
  headPos: () => {
    const b = headBone();
    if (!spine || !b) return null;
    const g = spine.toGlobal({ x: b.worldX, y: b.worldY });
    return { x: g.x, y: g.y, scale: spine.scale.x, radius: HEAD_PAT_RADIUS * spine.scale.x };
  },
  touchBoxes: () => {
    if (!spine) return null;
    return (BODYTOUCH[currentLobby] || []).map((b) => ({ quad: zoneCornersScreen(b) }));
  },
  touchHit: (x, y) => isBodyTouchRegion(x, y),
  ikZones: () => {
    if (!spine) return null;
    const Z = IKZONES[currentLobby] || {};
    const out = {};
    const put = (k, rec) => { if (rec) out[k] = { quad: zoneCornersScreen(rec), depth: rec.depth ?? -89, src: rec.src,
      clip: rec.clip ?? null, end: rec.end ?? null, trigDelay: rec.trigDelay ?? null }; };
    put('eye', Z.eye);
    put('hairpat', Z.hairpat);
    out.pat2 = (Z.pat2 || []).map((b) => ({ quad: zoneCornersScreen(b), depth: b.depth ?? -89, src: b.src,
      clip: b.clip ?? null, end: b.end ?? null, trigDelay: b.trigDelay ?? null }));
    put('pinch', Z.pinch);
    put('touch', Z.touch);
    put('hand', Z.hand);
    return out;
  },
  zoneAt: (x, y) => { const z = zoneAt(x, y); return z ? { kind: z.kind, depth: z.d, src: z.rec?.src || null,
    clip: z.rec?.clip ?? null, end: z.rec?.end ?? null } : { kind: 'none' }; },
  // 骨骼 parent-local（spine data 系、y 朝上）——SpineDragIK 的真正工作座標；
  // 供探針量「眼是否真的被拖動」（世界座標會含頭部 idle 擺動，不能當判據）。
  boneLocal: (name) => {
    const b = spine && spine.skeleton.findBone(name);
    if (!b) return null;
    const p = b.parent;
    const l = p ? p.worldToLocal({ x: b.worldX, y: b.worldY }) : { x: b.worldX, y: b.worldY };
    return { x: +l.x.toFixed(3), y: +l.y.toFixed(3) };
  },
  tracks: () => (spine ? spine.state.tracks.map((e, i) => e && e.animation
    ? { i, name: e.animation.name, t: +e.trackTime.toFixed(3), loop: !!e.loop } : null) : null),
  baseRandom: () => baseRandomJobs.map(j => ({ name: j.name, track: j.cfg.Track,
    block: !!j.cfg.BlockInteractionOnPlay })),
  baseRandomLog: () => baseRandomLog.slice(-60),
  startBaseRandom: () => { startBaseRandom(true); return baseRandomJobs.length; },
  ikState: () => ikDrag ? { kind: ikDrag.kind, pressing: ikDrag.pressing, local: !!ikDrag.local,
    restLocal: ikDrag.restLocal || null, rect: ikDrag.rect || null,
    pointer: (() => ({ x: +ikPointer.x.toFixed(1), y: +ikPointer.y.toFixed(1) }))(),
    target: (() => { if (!ikDrag.local) return null; const t = ikDragTargetLocal();
      return { x: +t.x.toFixed(3), y: +t.y.toFixed(3) }; })(),
    bone: (() => { const b = ikDrag.bone; return { x: +b.x.toFixed(3), y: +b.y.toFixed(3) }; })() } : null,
  boneBounds: () => {
    if (!spine) return null;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const b of spine.skeleton.bones) {
      if (b.worldX < x0) x0 = b.worldX;
      if (b.worldY < y0) y0 = b.worldY;
      if (b.worldX > x1) x1 = b.worldX;
      if (b.worldY > y1) y1 = b.worldY;
    }
    return { x0, y0, x1, y1 };
  },
  boneNames: () => {
    if (!spine) return null;
    return spine.skeleton.bones.map((b) => ({
      n: b.data.name, x: Math.round(b.worldX), y: Math.round(b.worldY) }));
  },
  lobbyKey: () => currentLobby,
  clipBones: (clipName) => {
    if (!spine) return null;
    const a = spine.state.data.skeletonData.findAnimation(clipName);
    if (!a) return null;
    const bones = {};
    for (const t of a.timelines) {
      const b = (t.boneIndex != null && spine.skeleton.bones[t.boneIndex])
        ? spine.skeleton.bones[t.boneIndex].data.name : null;
      const k = (t.constructor && t.constructor.name || '?') + (b ? ':' + b : '');
      bones[k] = (bones[k] || 0) + 1;
    }
    return { clip: clipName, dur: a.duration, timelines: bones };
  },
  boneScale: (name) => {
    if (!spine) return null;
    const b = spine.skeleton.findBone(name);
    if (!b) return null;
    const m = b;
    const p = b.parent;
    return { worldScaleX: Math.hypot(m.a, m.c), worldScaleY: Math.hypot(m.b, m.d),
             worldX: b.worldX, worldY: b.worldY,
             localScale: [b.data.scaleX, b.data.scaleY],
             parent: p ? p.data.name : null,
             parentWorldScaleX: p ? Math.hypot(p.a, p.c) : null };
  },
  railPos: () => {
    if (!spine) return null;
    const b = spine.skeleton.findBone('rail_left');
    const t3 = spine.state.getCurrent(3);
    return b ? {
      x: Math.round(b.worldX), y: Math.round(b.worldY),
      t3: t3 ? t3.animation.name : null,
    } : null;
  },
  spineInfo: () => {
    if (!spine) return null;
    const cur = spine.state.getCurrent(0);
    return {
      cur: cur ? cur.animation.name : null,
      dur: cur ? cur.animation.duration : null,
      anims: animNames(),
      idleClip,
      slots: spine.skeleton.slots.map(s => s.data.name),
    };
  },
  freeze: (on) => {
    const list = [spine, scene, bg].filter(Boolean);
    for (const s of list) { try { s.state.timeScale = on ? 0 : 1; } catch {} }
    return on ? 'frozen' : 'unfrozen';
  },
  lightSlots: () => {
    if (!spine) return null;
    const out = [];
    for (const s of spine.skeleton.slots) {
      if (/light/i.test(s.data.name)) out.push(`${s.data.name}=${s.data.blendMode}`);
    }
    return out;
  },
  post: {
    on: () => { baPostOn = true; try { localStorage.setItem('ba_post', '1'); } catch {} applyPostGrade(currentLobby); return baPostOn; },
    off: () => { baPostOn = false; try { localStorage.setItem('ba_post', '0'); } catch {} syncFlashFilters(); return baPostOn; },
    mode: (m) => { if (m === 'faithful' || m === 'mild') { POST_MODE = m; try { localStorage.setItem('ba_post_mode', m); } catch {} applyPostGrade(currentLobby); } return POST_MODE; },
    get status() { return { on: baPostOn, mode: POST_MODE, cfg: baPostCfgFor(currentLobby), filter: !!baPostFilter, stageF: app?.stage?.filters?.length ?? 0, onStage: !!(baPostFilter && app?.stage?.filters?.some(f => f === baPostFilter)) }; },
    apply: (lobby) => applyPostGrade(lobby || currentLobby),
    cpu: (rgb, lobby) => baPostCpu(rgb, baPostCfgFor(lobby || currentLobby)),
    test: (rgb, lobby) => { const c = baPostCfgFor(lobby || currentLobby); return c ? { in: rgb, cfg: c, out: baPostCpu(rgb, c) } : null; },
    reload: async () => { for (const k of Object.keys(POST_CONFIG)) delete POST_CONFIG[k]; POST_CONFIG_LOAD = null; await loadPostConfig(); return Object.keys(POST_CONFIG).length; },
    stageTint: (v) => { try { app.stage.filters = [new ColorMatrixFilter({ brightness: Number(v) ?? 3 })]; return app.stage.filters.length + ''; } catch (e) { return 'ERR ' + e.message; } },
    clearFilters: () => { app.stage.filters = []; return app.stage.filters.length; },
    renderNow: () => { app.render(); return 'rendered'; },
    setChroma: (v) => { const f = postWrap && postWrap.filters && postWrap.filters[0]; if (!f) return 'NOFILTER'; f.resources.baPostUniforms.uniforms.uChroma = Number(v); return f.resources.baPostUniforms.uniforms.uChroma; },
    postInfo: () => {
      const r = app.renderer;
      const w = postWrap;
      const f = w && w.filters && w.filters[0];
      return {
        rendererW: r.width, rendererH: r.height, resolution: r.resolution,
        postWrapBounds: w ? (() => { const b = w.getBounds(); return { x: b.x, y: b.y, w: b.width, h: b.height }; })() : null,
        postWrapScale: w ? [w.scale.x, w.scale.y] : null,
        filterOn: !!(w && w.filters && w.filters.length),
        uChroma: f ? f.resources.baPostUniforms.uniforms.uChroma : null,
        uPanini: f ? Array.from(f.resources.baPostUniforms.uniforms.uPanini ?? []) : null,
        gUOutputFrame: Array.from(app.renderer.filter._filterGlobalUniforms.uniforms.uOutputFrame ?? []),
        gUInputSize: Array.from(app.renderer.filter._filterGlobalUniforms.uniforms.uInputSize ?? []),
        gUOutputTexture: Array.from(app.renderer.filter._filterGlobalUniforms.uniforms.uOutputTexture ?? []),
      };
    },
    present: async () => { app.render(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); return 'presented'; },
    readPix: (fx, fy) => {
      try {
        app.render();
        const gl = app.canvas.getContext('webgl2') || app.canvas.getContext('webgl');
        const cw = gl.drawingBufferWidth, ch = gl.drawingBufferHeight;
        const px = new Uint8Array(4);
        gl.readPixels(Math.min(Math.max(0, Math.floor((fx ?? 0.5) * cw)), cw - 1), Math.min(Math.max(0, Math.floor((fy ?? 0.5) * ch)), ch - 1), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        return [...px];
      } catch (e) { return 'ERR ' + e.message; }
    },
  },
  sceneInfo: () => {
    if (!scene) return null;
    const cur = scene.state.getCurrent(0);
    return {
      cur: cur ? cur.animation.name : null,
      dur: cur ? cur.animation.duration : null,
      anims: scene.state.data.skeletonData.animations.map(a => a.name),
      slots: scene.skeleton.slots.map(s => s.data.name),
      visible: scene.visible,
    };
  },
  sceneBoundsNow: () => {
    if (!scene) return null;
    try {
      const b = scene.getBounds();
      return { x: Math.round(b.minX), y: Math.round(b.minY), w: Math.round(b.maxX - b.minX), h: Math.round(b.maxY - b.minY) };
    } catch (e) { return { err: e.message }; }
  },
  skeletonInfo: () => {
    const dump = (obj) => {
      if (!obj) return null;
      const data = obj.skeleton ? obj.skeleton.data : obj.skeletonData;
      if (!data) return null;
      const attach = {};
      for (const skin of data.skins || []) {
        if (!skin || !skin.attachments) continue;
        for (const [slotName, atts] of Object.entries(skin.attachments)) {
          attach[slotName] = (attach[slotName] || 0) + Object.keys(atts || {}).length;
        }
      }
      return {
        bones: (data.bones || []).map(b => b.name),
        slots: (data.slots || []).map(s => s.name),
        skins: (data.skins || []).map(s => s.name),
        animations: (data.animations || []).map(a => a.name),
        attachments: attach,
      };
    };
    return { scene: dump(scene), bg: dump(bg), spine: dump(spine) };
  },
  spineBoundsNow: () => {
    if (!spine) return null;
    try {
      const b = spine.getBounds();
      return { x: Math.round(b.minX), y: Math.round(b.minY), w: Math.round(b.maxX - b.minX), h: Math.round(b.maxY - b.minY) };
    } catch (e) { return { err: e.message }; }
  },
  sceneViewport: () => {
    if (!scene) return { err: 'no scene' };
    try {
      const b = scene.getBounds();
      const sk = scene.skeleton;
      const off = new Vector2(), size = new Vector2();
      let setup = null;
      try { sk.getBounds(off, size); setup = { x: Math.round(off.x), y: Math.round(off.y), w: Math.round(size.x), h: Math.round(size.y) }; } catch (e) { setup = { err: e.message }; }
      return {
        vw: app.canvas.width, vh: app.canvas.height,
        scenePos: [Math.round(scene.x), Math.round(scene.y)],
        sceneScale: scene.scale.x.toFixed(3),
        sceneGlobal: { x: Math.round(b.minX), y: Math.round(b.minY), w: Math.round(b.maxX - b.minX), h: Math.round(b.maxY - b.minY) },
        setup,
        sceneVisible: !(b.maxX <= 0 || b.maxY <= 0 || b.minX >= app.canvas.width || b.minY >= app.canvas.height),
      };
    } catch (e) { return { err: e.message }; }
  },
  bgViewport: () => {
    if (!bg) return { err: 'no bg' };
    try {
      const cb = contentWorldBounds(bg);
      const b = bg.getBounds();
      const sk = bg.skeleton;
      const off = new Vector2(), size = new Vector2();
      let setup = null;
      try { sk.getBounds(off, size); setup = { x: Math.round(off.x), y: Math.round(off.y), w: Math.round(size.x), h: Math.round(size.y) }; } catch (e) { setup = { err: e.message }; }
      return {
        vw: app.canvas.width, vh: app.canvas.height,
        bgPos: [Math.round(bg.x), Math.round(bg.y)],
        bgScale: bg.scale.x.toFixed(3),
        bgGlobal: { x: Math.round(b.minX), y: Math.round(b.minY), w: Math.round(b.maxX - b.minX), h: Math.round(b.maxY - b.minY) },
        setup,
        content: (() => { try { const cb = contentWorldBounds(bg); if (!cb) return null; if (cb.err) return { err: cb.err }; return { x: Math.round(cb.minX), y: Math.round(cb.minY), w: Math.round(cb.maxX - cb.minX), h: Math.round(cb.maxY - cb.minY), cxs: Math.round((cb.minX + cb.maxX) / 2), cys: Math.round((cb.minY + cb.maxY) / 2) }; } catch (e) { return { err: e.message }; } })(),
        bgVisible: !(b.maxX <= 0 || b.maxY <= 0 || b.minX >= app.canvas.width || b.minY >= app.canvas.height),
      };
    } catch (e) { return { err: e.message }; }
  },
  fitState: () => ({
    sceneScale, sceneXTarget, sceneBoundsCenterY, bgCenterX, bgCenterY, sceneCenterX,
    camW: (typeof CAMERA !== 'undefined') && CAMERA ? CAMERA.weight : null,
    spine: spine ? { x: Math.round(spine.x), y: Math.round(spine.y), s: +spine.scale.x.toFixed(3) } : null,
    scene: scene ? { x: Math.round(scene.x), y: Math.round(scene.y), s: +scene.scale.x.toFixed(3) } : null,
    bg: bg ? { x: Math.round(bg.x), y: Math.round(bg.y), s: +bg.scale.x.toFixed(3) } : null,
  }),
  gridView: (cols = 20, rows = 9) => {
    try {
      app.render();
      const w = app.canvas.width, h = app.canvas.height;
      if (!w || !h) return { err: 'no view' };
      const gl = app.renderer.gl;
      const buf = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      const ramp = ' .:-=+*#%@';
      const out = [];
      const px = (x, y) => { const i = ((h - 1 - y) * w + x) * 4; return [buf[i], buf[i + 1], buf[i + 2]]; };
      for (let r = 0; r < rows; r++) {
        const y0 = Math.floor(r * h / rows), y1 = Math.floor((r + 1) * h / rows);
        let line = '';
        for (let c = 0; c < cols; c++) {
          const x0 = Math.floor(c * w / cols), x1 = Math.floor((c + 1) * w / cols);
          let R = 0, G = 0, B = 0, n = 0, col = 0;
          for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
            const [pr, pg, pb] = px(x, y);
            R += pr; G += pg; B += pb; n++;
            if (Math.abs(pr - pg) > 24 || Math.abs(pg - pb) > 24) col++;
          }
          const br = (R + G + B) / 3 / n / 255;
          const ch = ramp[Math.min(9, Math.floor(br * 10))];
          line += (col / n > 0.3 ? 'C' : ' ') + ch + ' ';
        }
        out.push(line);
      }
      return { grid: out, w, h };
    } catch (e) { return { err: e.message }; }
  },
  gridShot: (cols = 20, rows = 9, which = 'stage') => {
    try {
      app.render();
      const obj = which === 'scene' ? scene : which === 'spine' ? spine : which === 'bg' ? bg : app.stage;
      if (!obj) return { err: 'no ' + which };
      const cv = app.renderer.extract.canvas(obj);
      if (!cv.width || !cv.height) return { err: 'empty' };
      const ctx = cv.getContext('2d');
      const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
      const ramp = ' .:-=+*#%@';
      const out = [];
      for (let r = 0; r < rows; r++) {
        const y0 = Math.floor(r * cv.height / rows), y1 = Math.floor((r + 1) * cv.height / rows);
        let line = '';
        for (let c = 0; c < cols; c++) {
          const x0 = Math.floor(c * cv.width / cols), x1 = Math.floor((c + 1) * cv.width / cols);
          let R = 0, G = 0, B = 0, n = 0, col = 0;
          for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
            const i = (y * cv.width + x) * 4;
            R += d[i]; G += d[i + 1]; B += d[i + 2]; n++;
            if (Math.abs(d[i] - d[i + 1]) > 24 || Math.abs(d[i + 1] - d[i + 2]) > 24) col++;
          }
          const br = (R + G + B) / 3 / n / 255;
          const ch = ramp[Math.min(9, Math.floor(br * 10))];
          line += (col / n > 0.3 ? 'C' : ' ') + ch + ' ';
        }
        out.push(line);
      }
      return { grid: out, w: cv.width, h: cv.height };
    } catch (e) { return { err: e.message }; }
  },
  shotStats: (which = 'stage') => {
    try {
      app.render();
      const obj = which === 'scene' ? scene : which === 'spine' ? spine : which === 'bg' ? bg : app.stage;
      if (!obj) return { err: 'no ' + which };
      const cv = app.renderer.extract.canvas(obj);
      if (!cv.width || !cv.height) return { err: 'empty' };
      const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      const n = cv.width * cv.height;
      let nonBlack = 0, colorful = 0, bright = 0;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        if (r > 8 || g > 8 || b > 8) nonBlack++;
        if (Math.abs(r - g) > 24 || Math.abs(g - b) > 24) colorful++;
        if ((r + g + b) / 3 > 180) bright++;
      }
      return {
        w: cv.width, h: cv.height,
        nonBlack: (nonBlack / n * 100).toFixed(1),
        colorful: (colorful / n * 100).toFixed(1),
        bright: (bright / n * 100).toFixed(1),
      };
    } catch (e) { return { err: e.message }; }
  },
  stageShot: (maxW = 900) => {
    try {
      app.render();
      const cv = app.renderer.extract.canvas(app.stage);
      if (!cv.width || !cv.height) return { err: 'empty canvas' };
      const s = maxW / cv.width;
      const t = document.createElement('canvas');
      t.width = maxW;
      t.height = Math.round(cv.height * s);
      const c = t.getContext('2d');
      c.drawImage(cv, 0, 0, t.width, t.height);
      return { w: t.width, h: t.height, b64: t.toDataURL('image/jpeg', 0.85).split(',')[1] };
    } catch (e) { return { err: e.message }; }
  },
  sceneShot: (maxW = 900) => {
    if (!scene) return { err: 'no scene' };
    try {
      app.render();
      const cv = app.renderer.extract.canvas(scene);
      if (!cv.width || !cv.height) return { err: 'empty scene canvas' };
      const s = maxW / cv.width;
      const t = document.createElement('canvas');
      t.width = maxW;
      t.height = Math.round(cv.height * s);
      const c = t.getContext('2d');
      c.drawImage(cv, 0, 0, t.width, t.height);
      return { w: t.width, h: t.height, b64: t.toDataURL('image/jpeg', 0.85).split(',')[1] };
    } catch (e) { return { err: e.message }; }
  },
  sceneDetail: () => {
    if (!scene) return null;
    const cur = scene.state.getCurrent(0);
    let bounds = null;
    try {
      const b = scene.getBounds();
      bounds = { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.maxX - b.minX), h: Math.round(b.maxY - b.minY), empty: !(b.maxX > b.minX && b.maxY > b.minY) };
    } catch (e) { bounds = { err: e.message }; }
    const slots = [];
    for (const s of scene.skeleton.slots) {
      slots.push({ name: s.data.name, att: s.attachment ? s.attachment.name : null, blend: s.data.blendMode });
    }
    return {
      cur: cur ? cur.animation.name : null,
      dur: cur ? cur.animation.duration : null,
      time: cur ? cur.time : null,
      loop: cur ? cur.loop : null,
      timeScale: scene.state.timeScale,
      anims: scene.state.data.skeletonData.animations.map(a => a.name),
      visible: scene.visible,
      alpha: scene.alpha,
      scale: [scene.scale.x, scene.scale.y],
      pos: [scene.x, scene.y],
      bounds,
      skin: scene.skeleton.skin ? scene.skeleton.skin.name : null,
      slots: slots.slice(0, 16),
      slotCount: scene.skeleton.slots.length,
    };
  },
  texUids: () => {
    const collect = (obj) => {
      if (!obj) return [];
      const out = [];
      if (obj.attachmentCacheData) {
        for (const row of obj.attachmentCacheData) {
          if (!row) continue;
          for (const cd of Object.values(row)) {
            if (cd && cd.texture) out.push({ uid: cd.texture.uid, srcUid: cd.texture.source ? cd.texture.source.uid : null, destroyed: cd.texture.source ? cd.texture.source.destroyed : 'no-src' });
          }
        }
      }
      return out;
    };
    return { spine: collect(spine), scene: collect(scene) };
  },
  scanAttachments: () => {
    const report = (obj, label) => {
      if (!obj) return { label, bad: [], count: 0 };
      const bad = [];
      let count = 0;
      if (obj.attachmentCacheData) {
        for (const row of obj.attachmentCacheData) {
          if (!row) continue;
          for (const [name, cd] of Object.entries(row)) {
            if (!cd || !cd.texture) continue;
            count++;
            const src = cd.texture.source;
            if (!src || src.destroyed || src.style === null) {
              bad.push({ name, uid: cd.texture.uid, srcUid: src ? src.uid : null, destroyed: src ? src.destroyed : 'no-src', styleNull: src ? src.style === null : 'n/a' });
            }
          }
        }
      }
      return { label, bad, count };
    };
    return { spine: report(spine, 'spine'), scene: report(scene, 'scene') };
  },
  look: {
    radius: () => LOOK_RADIUS_UNITS,
    speed: () => LOOK_SPEED,
    setRadius: (v) => { LOOK_RADIUS_UNITS = v; },
    setSpeed: (v) => { LOOK_SPEED = v; },
  },
  boneWorld: (name) => {
    if (!spine) return null;
    const b = spine.skeleton.findBone(name);
    return b ? { x: b.worldX, y: b.worldY } : null;
  },
  boneGlobal: (name) => {
    if (!spine) return null;
    const b = spine.skeleton.findBone(name);
    if (!b) return null;
    const g = spine.toGlobal({ x: b.worldX, y: b.worldY });
    return { x: g.x, y: g.y };
  },
  spineSlot: (name) => {
    if (!spine) return null;
    const slot = spine.skeleton.findSlot(name);
    if (!slot) return null;
    return {
      blendMode: slot.data.blendMode,
      bone: slot.bone ? slot.bone.data.name : null,
      attachment: slot.getAttachment() ? slot.getAttachment().name : null,
      color: slot.color ? { r: slot.color.r, g: slot.color.g, b: slot.color.b, a: slot.color.a } : null,
    };
  },
  dbgTopLight: () => {
    if (!spine) return null;
    return spine.skeleton.slots
      .filter(s => s.data.blendMode === 3 || s.data.blendMode === 1)
      .map(s => `${s.data.name}=${s.data.blendMode}`);
  },
  setTimeScale: (v) => { if (spine) spine.state.timeScale = v; },
  setSlotBlend: (name, m) => { const s = spine?.skeleton?.findSlot(name); if (s) s.data.blendMode = m; },
  flash: {
    alphaAt: (t) => whiteFlashAlpha(t),
    curveAt: (name, t) => cubicAt((flashCurves() || {})[name], t),
    introTime: () => introFlashTime(),
    windowEnd: () => introWindowEnd,
    virtual: () => (introVirtual ? introVirtualTime : null),
    lastTick: () => lastFlashTick,
    elOpacity: () => lastFlashAlpha,
    blurOn: () => flashBlurOn,
    blurStrength: () => flashBlur.strength,
    dofWeight: (t) => dofWeight(cubicAt((flashCurves() || {}).dof, t)),
    dofStrength: (w) => dofBlurStrength(w, flashCurves()),
    dofEffective: (w) => dofEffective(w, flashCurves()),
    // 合成 `_D` 參數的測試鉤（本地多數廳都是標準 _D，非標準值用這個驗）
    dofEffectiveFor: (dof, w) => dofEffective(w, { params: { dof } }),
    dofStrengthFor: (dof, w) => dofBlurStrength(w, { params: { dof } }),
    dofParams: () => ((flashCurves() || {}).params || {}).dof || null,
    colorParams: () => ((flashCurves() || {}).params || {}).color || null,
    tintAt: (t) => cubicAt((flashCurves() || {}).tint, t),
    expGainAt: (t) => whiteFlashExpGain(t),
    overlayAlphaAt: (t) => whiteFlashAlpha(t),
    eyeframeAt: (t) => { const c = flashCurves();
      return [cubicAt(c && c.eyeframe1, t), cubicAt(c && c.eyeframe2, t)]; },
    gainNow: () => lastFlashGain,
    gradeNow: () => lastFlashGrade,
    colorNow: () => lastFlashColor,
    dofFormula: () => ({ k: DOF_GAUSS_K, adj: DOF_W_ADJ, c: DOF_W_CONST, scale: dofScaleHash,
                         canvasW: (app.canvas && app.canvas.width) || 0,
                         res: (app.renderer && app.renderer.resolution) || 1 }),
    defaultMix: () => (spine ? spine.state.data.defaultMix : null),
    audioFmt: (v) => {   // 音訊格式診斷/測試鉤：無參讀取，'ogg'/'m4a' 強制切換
      if (v === 'ogg' || v === 'm4a') { try { audioExt = v; } catch {} }
      try { return audioExt; } catch { return null; }
    },
    lobbyCurves: () => (flashCurves() || null),
    tableLoaded: () => !!FLASH_TABLE,
  },
  dbgRenderer: () => ({ type: app.renderer.type, w: app.canvas.width, h: app.canvas.height, spineVisible: spine ? spine.visible : null }),
  pixelSum: () => {
    try {
      app.render();
      const pixels = app.renderer.extract.pixels(app.stage);
      let sum = 0;
      for (let i = 0; i < pixels.length; i += 4) sum += pixels[i] + pixels[i+1] + pixels[i+2];
      return { w: app.renderer.width, h: app.renderer.height, sum, px: pixels.length / 4 };
    } catch (e) { return { err: String(e) }; }
  },
  swapStageChildren: () => {
    if (app.stage.children.length >= 2) {
      const c0 = app.stage.children[0];
      const c1 = app.stage.children[1];
      app.stage.setChildIndex(c0, 1);
      app.stage.setChildIndex(c1, 0);
      return 'swapped';
    }
    return 'not-enough-children';
  },
  pixelStats: () => {
    try {
      app.render();
      const c = app.renderer.extract.canvas(app.stage);
      const ctx = c.getContext('2d');
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      let nonBlack = 0, bright = 0, colored = 0, rSum = 0, gSum = 0, bSum = 0;
      const px = c.width * c.height;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i+1], b = d[i+2], a = d[i+3];
        if (r + g + b > 30) nonBlack++;
        if (r > 100 && g > 100 && b > 100) bright++;
        if (Math.max(r,g,b) - Math.min(r,g,b) > 40) colored++;
        rSum += r; gSum += g; bSum += b;
      }
      return {
        w: c.width, h: c.height,
        nonBlackPct: (nonBlack / px * 100).toFixed(1),
        brightPct: (bright / px * 100).toFixed(1),
        coloredPct: (colored / px * 100).toFixed(1),
        avgRGB: [Math.round(rSum/px), Math.round(gSum/px), Math.round(bSum/px)],
      };
    } catch (e) { return { err: String(e) }; }
  },
  patchRender: () => {
    const tb = app.renderer.texture.bind.bind(app.renderer.texture);
    app.renderer.texture.bind = (source, ...rest) => {
      try { return tb(source, ...rest); } catch (e) {
        window.__badSrc = { uid: source && source.uid, label: source && (source.label || source.label2), styleNull: source ? source.style === null : 'null', destroyed: source ? source.destroyed : 'na', w: source && source.width, h: source && source.height };
        throw e;
      }
    };
    const orig = app.renderer.render.bind(app.renderer);
    app.renderer.render = (...a) => {
      try { return orig(...a); } catch (e) {
        window.__renderErr = { msg: String(e && e.message), stack: (e && e.stack || '').split('\n').slice(0, 3).join('|') };
        const bad = [];
        const walk = (c) => {
          if (!c) return;
          if (c.texture) bad.push({ type: c.constructor?.name, hasSource: !!c.texture.source, sd: c.texture.source ? c.texture.source.destroyed : 'na', styleNull: c.texture.source ? c.texture.source.style === null : 'na' });
          if (c.filters) bad.push({ filters: c.filters.map(f => f.constructor?.name) });
          if (c.children) for (const ch of c.children) walk(ch);
        };
        walk(app.stage);
        window.__renderBad = bad;
        throw e;
      }
    };
    return 'patched';
  },
  scanStage: () => {
    const bad = [];
    const walk = (c) => {
      if (!c) return;
      if (c.texture && c.texture.source === null) bad.push({ type: c.constructor?.name || '?', tex: 'null-source' });
      if (c.texture && c.texture.source && c.texture.source.destroyed) bad.push({ type: c.constructor?.name || '?', tex: 'destroyed-source' });
      if (c.children) for (const ch of c.children) walk(ch);
    };
    walk(app.stage);
    return bad;
  },
  extractProbe: async () => {
    try {
      const w = app.renderer.width, h = app.renderer.height;
      app.render();
      const gl = app.canvas.getContext('webgl2') || app.canvas.getContext('webgl');
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return { ok: true, w, h, hasExtract: !!app.renderer.extract, bytes: px.length, avg: Math.round(px.reduce((s, v, i) => (i % 4 === 0 ? s + v : s), 0) / (w * h)) };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  },
  dbgLobby: () => currentLobby,
  stageOrder: () => app.stage.children.map((c, i) => {
    let b = null;
    try { const bb = c.getBounds(); b = { x: Math.round(bb.x), y: Math.round(bb.y), w: Math.round(bb.width), h: Math.round(bb.height) }; } catch {}
    return { i, type: c.constructor?.name, label: c.label || null, slots: c.skeleton ? c.skeleton.slots.length : null, bounds: b };
  }),
  selectLobby: (key) => selectLobby(key),
  showProbe: (text) => showChat('TEST', text),
  dbgSpineTree: () => {
    const walk = (o, d, lim) => {
      if (!o || d > lim) return [];
      const p = [];
      if (o.texture !== undefined && o.texture !== null) p.push('tex');
      if (o.skeleton) p.push('skeleton');
      if (o.mesh) p.push('mesh');
      const out = [{ d, c: o.constructor?.name || '?', p: p.join(','), nc: o.children?.length }];
      if (o.children) for (const c of o.children.slice(0, 4)) out.push(...walk(c, d + 1, lim));
      return out;
    };
    const a = spine ? walk(spine, 0, 5) : [];
    const s = scene ? walk(scene, 0, 5) : [];
    return { spine: a, scene: s };
  },
  dbgMem: () => {
    let textures = 0;
    let spineKeys = [];
    try {
      for (const k of Assets.cache.keys()) {
        const v = Assets.cache.get(k);
        if (v && v.baseTexture) { textures++; spineKeys.push(k); }
      }
    } catch { /* not exposed */ }
    const live = [];
    for (const o of [spine, scene]) if (o) for (const t of collectTextures(o)) live.push(t);
    return { textures, spineKeys, liveTextures: live.length };
  },
  setSpineVisible: (v) => { if (spine) spine.visible = v; },
  dbgTexPixels: () => {
    if (!spine) return 'no-spine';
    const slot = spine.skeleton.findSlot('top_light');
    const at = slot && slot.getAttachment();
    const res = at && at.region && at.region.texture && at.region.texture.source ? at.region.texture.source.resource : null;
    if (!res) return 'no-resource';
    const c = document.createElement('canvas');
    const N = 8;
    c.width = N; c.height = N;
    const ctx = c.getContext('2d');
    ctx.drawImage(res, 0, 0, N, N);
    const d = ctx.getImageData(0, 0, N, N).data;
    const out = [];
    for (let y = 0; y < N; y++) { const row = []; for (let x = 0; x < N; x++) { const i = (y * N + x) * 4; row.push(`${d[i]},${d[i + 1]},${d[i + 2]},${d[i + 3]}`); } out.push(row.join(' ')); }
    return { resType: res.constructor.name, grid: out };
  },
  dbgClearMeshes: () => {
    try {
      for (const k of ['__dbgMesh', '__dbgWhiteMesh', '__dbgLightQuad', '__dbgSpr']) {
        if (window[k]) { app.stage.removeChild(window[k]); window[k] = null; }
      }
      return 'cleared';
    } catch (e) { return 'EXC: ' + String(e); }
  },
  dbgTestRegion: () => {
    try {
      const slot = spine.skeleton.findSlot('top_light');
      const at = slot && slot.getAttachment();
      const cd = spine.attachmentCacheData[slot.data.index][at.name];
      if (!window.__dbgRegQuad) {
        const m = new MeshSimple({
          texture: cd.texture,
          vertices: new Float32Array([-200, -200, 200, -200, 200, 200, -200, 200]),
          uvs: new Float32Array([0.002, 0.002, 0.994, 0.002, 0.994, 0.739, 0.002, 0.739]),
          indices: new Uint16Array([0, 1, 2, 0, 2, 3]),
        });
        window.__dbgRegQuad = m;
        app.stage.addChild(m);
      }
      const m = window.__dbgRegQuad;
      m.scale.set(1, 1);
      m.position.set(app.renderer.width / 2, app.renderer.height / 2);
      return 'region quad added';
    } catch (e) { return 'EXC: ' + String(e); }
  },
  dbgShowMeshTint: (hex) => {
    try {
      const slot = spine.skeleton.findSlot('top_light');
      const at = slot && slot.getAttachment();
      const cd = spine.attachmentCacheData[slot.data.index][at.name];
      if (!window.__dbgMesh2) {
        const m = new MeshSimple({
          texture: cd.texture,
          vertices: cd.vertices,
          uvs: cd.uvs,
          indices: new Uint16Array(cd.indices),
        });
        window.__dbgMesh2 = m;
        app.stage.addChild(m);
      }
      const m = window.__dbgMesh2;
      m.texture = cd.texture;
      m.vertices = cd.vertices;
      m.tint = hex || 0xffffff;
      m.alpha = 1;
      m.blendMode = 'normal';
      m.scale.set(spine.scale.x, spine.scale.y);
      m.position.set(spine.x, spine.y);
      return 'tint mesh added: ' + (hex || 'white');
    } catch (e) { return 'EXC: ' + String(e); }
  },
  dbgShowMeshUVs: (mode) => {
    try {
      const slot = spine.skeleton.findSlot('top_light');
      const at = slot && slot.getAttachment();
      const cd = spine.attachmentCacheData[slot.data.index][at.name];
      if (!window.__dbgMesh3) {
        const m = new MeshSimple({
          texture: cd.texture,
          vertices: cd.vertices,
          uvs: cd.uvs,
          indices: new Uint16Array(cd.indices),
        });
        window.__dbgMesh3 = m;
        app.stage.addChild(m);
      }
      const m = window.__dbgMesh3;
      m.texture = cd.texture;
      m.vertices = cd.vertices;
      const n = cd.vertices.length / 2;
      let uvs;
      if (mode === 'zero') uvs = new Float32Array(n * 2);
      else if (mode === 'region') {
        uvs = new Float32Array(n * 2);
        for (let i = 0; i < n; i++) { uvs[i * 2] = 0.25 + 0.5 * (i % 2); uvs[i * 2 + 1] = 0.15 + 0.3 * ((i >> 1) % 2); }
      } else uvs = cd.uvs;
      m.geometry.getBuffer('aUv').data = uvs;
      m.geometry.getBuffer('aUv').update();
      m.tint = 0xffffff;
      m.scale.set(spine.scale.x, spine.scale.y);
      m.position.set(spine.x, spine.y);
      return { mode, n, texSrc: cd.texture.source?.resource?.url || cd.texture.source?.resource?.constructor?.name };
    } catch (e) { return 'EXC: ' + String(e); }
  },
  dbgShowMeshAlpha: (alpha, blend) => {
    try {
      const slot = spine.skeleton.findSlot('top_light');
      const at = slot && slot.getAttachment();
      const cd = spine.attachmentCacheData[slot.data.index][at.name];
      if (!window.__dbgMeshA) {
        const m = new MeshSimple({
          texture: cd.texture,
          vertices: cd.vertices,
          uvs: cd.uvs,
          indices: new Uint16Array(cd.indices),
        });
        window.__dbgMeshA = m;
        app.stage.addChild(m);
      }
      const m = window.__dbgMeshA;
      m.texture = cd.texture;
      m.vertices = cd.vertices;
      m.alpha = alpha;
      m.blendMode = blend || 'normal';
      m.scale.set(spine.scale.x, spine.scale.y);
      m.position.set(spine.x, spine.y);
      return 'mesh alpha=' + alpha + ' blend=' + (blend || 'normal');
    } catch (e) { return 'EXC: ' + String(e); }
  },
  dbgDrawOrder: () => {
    try {
      const do_ = spine.skeleton.drawOrder;
      const idx = do_.findIndex(s => s.data.name === 'top_light');
      return { total: do_.length, lightIdx: idx, around: do_.slice(Math.max(0, idx - 3), idx + 4).map(s => s.data.name) };
    } catch (e) { return 'EXC: ' + String(e); }
  },
  dbgLightLive: () => {
    try {
      const slot = spine.skeleton.findSlot('top_light');
      const at = slot && slot.getAttachment();
      const cd = at && spine.attachmentCacheData[slot.data.index] ? spine.attachmentCacheData[slot.data.index][at.name] : null;
      const skColor = spine.skeleton.color;
      const slColor = slot ? slot.color : null;
      const atColor = at ? at.color : null;
      return {
        hasCd: !!cd,
        skipRender: cd ? cd.skipRender : null,
        clipped: cd ? cd.clipped : null,
        darkTint: cd ? cd.darkTint : null,
        darkColor: cd && cd.darkColor ? { r: cd.darkColor.r, g: cd.darkColor.g, b: cd.darkColor.b, a: cd.darkColor.a } : null,
        verts: cd ? cd.vertices.length : null,
        vertsVals: cd ? [...cd.vertices].slice(0, 8).map(x => +x.toFixed(0)) : null,
        uvs: cd ? [...cd.uvs].slice(0, 8).map(x => +x.toFixed(3)) : null,
        idx: cd ? cd.indices.length : null,
        tex: cd ? { w: cd.texture.width, h: cd.texture.height, src: cd.texture.source?.resource?.constructor?.name, uid: cd.texture.uid } : null,
        skA: skColor.a, slotA: slColor ? slColor.a : null, attA: atColor ? atColor.a : null,
        alpha: skColor.a * (slColor ? slColor.a : 0) * (atColor ? atColor.a : 0),
        spineAlpha: spine.alpha, groupAlpha: spine.groupAlpha,
      };
    } catch (e) { return 'EXC: ' + String(e); }
  },
  dbgBatchState: () => {
    try {
      const pipe = app.renderer.renderPipes.spine;
      if (!pipe || !pipe.gpuSpineData) return 'no-spine-pipe';
      const gpu = pipe.gpuSpineData[spine.uid];
      if (!gpu) return 'no-gpu-data';
      const slot = spine.skeleton.findSlot('top_light');
      const at = slot && slot.getAttachment();
      const cd = spine.attachmentCacheData[slot.data.index][at.name];
      const b = gpu.slotBatches[cd.id];
      const slotNames = Object.keys(gpu.slotBatches);
      return {
        batchCount: slotNames.length,
        lightBatchable: b ? {
          batcherName: b.batcherName,
          texture: b.texture ? b.texture.uid : null,
          indexSize: b.indexSize, attributeSize: b.attributeSize,
          blendMode: b.blendMode,
          positions0: b.positions ? [...b.positions].slice(0, 4).map(x => +x.toFixed(0)) : null,
          uvs0: b.uvs ? [...b.uvs].slice(0, 4).map(x => +x.toFixed(3)) : null,
        } : null,
        hasDirty: spine.spineAttachmentsDirty,
        hasTexDirty: spine.spineTexturesDirty,
      };
    } catch (e) { return 'EXC: ' + String(e); }
  },
  dbgForceDirty: () => {
    try {
      spine.spineAttachmentsDirty = true;
      spine.spineTexturesDirty = true;
      return 'forced dirty';
    } catch (e) { return 'EXC: ' + String(e); }
  },
  dbgTraceBatches: (on) => {
    try {
      const pipe = app.renderer.renderPipes.batch;
      const adaptor = pipe._adaptor;
      if (!window.__trOrigExecute && on) {
        window.__trOrigExecute = adaptor.execute.bind(adaptor);
        window.__trBatches = [];
        adaptor.execute = (batchPipe, batch) => {
          if (window.__trBatches.length < 4000) {
            window.__trBatches.push({
              blend: batch.blendMode,
              size: batch.size,
              tex: batch.textures && batch.textures.count,
              texUid: batch.textures && batch.textures.textures ? batch.textures.textures[0]?.uid : null,
            });
          }
          return window.__trOrigExecute(batchPipe, batch);
        };
        return 'tracing on';
      }
      if (!on && window.__trOrigExecute) {
        adaptor.execute = window.__trOrigExecute;
        window.__trOrigExecute = null;
        return 'tracing off, collected=' + (window.__trBatches ? window.__trBatches.length : 0);
      }
      return 'already ' + (on ? 'on' : 'off');
    } catch (e) { return 'EXC: ' + String(e); }
  },
  dbgTransform: () => {
    try {
      const gt = spine.groupTransform;
      const pipe = app.renderer.renderPipes.spine;
      const gpu = pipe.gpuSpineData[spine.uid];
      const slot = spine.skeleton.findSlot('top_light');
      const at = slot.getAttachment();
      const cd = spine.attachmentCacheData[slot.data.index][at.name];
      const b = gpu.slotBatches[cd.id];
      return {
        spineScale: [spine.scale.x, spine.scale.y],
        spinePos: [spine.x, spine.y],
        groupTransform: { a: gt.a, b: gt.b, c: gt.c, d: gt.d, tx: gt.tx, ty: gt.ty },
        batchableTransform: b.transform === gt ? 'same-object' : 'different',
        batchTransform: b.transform ? { a: b.transform.a, b: b.transform.b, c: b.transform.c, d: b.transform.d, tx: b.transform.tx, ty: b.transform.ty } : null,
      };
    } catch (e) { return 'EXC: ' + String(e); }
  },
  dbgSwapLightTex: () => {
    try {
      const pipe = app.renderer.renderPipes.spine;
      const gpu = pipe.gpuSpineData[spine.uid];
      const slot = spine.skeleton.findSlot('top_light');
      const at = slot.getAttachment();
      const cd = spine.attachmentCacheData[slot.data.index][at.name];
      const b = gpu.slotBatches[cd.id];
      const other = Object.values(gpu.slotBatches).find(x => x.texture && x.texture !== b.texture && x.texture.width === 2048);
      if (!other) return 'no-other-texture';
      b.texture = other.texture;
      cd.texture = other.texture;
      spine.spineAttachmentsDirty = true;
      spine.spineTexturesDirty = true;
      return { swappedTo: { w: other.texture.width, h: other.texture.height, uid: other.texture.uid } };
    } catch (e) { return 'EXC: ' + String(e); }
  },
  dbgScreenSprite: (mode) => {
    try {
      if (!window.__dbgSpr2) {
        const s = new Sprite(Texture.WHITE);
        s.width = 300;
        s.height = 300;
        s.tint = 0xff0000;
        s.position.set(200, 600);
        window.__dbgSpr2 = s;
        app.stage.addChild(s);
      }
      window.__dbgSpr2.blendMode = mode || 'screen';
      return 'sprite blend=' + (mode || 'screen');
    } catch (e) { return 'EXC: ' + String(e); }
  },
  dbgTexAlphaMode: () => {
    try {
      const slot = spine.skeleton.findSlot('top_light');
      const at = slot.getAttachment();
      const cd = spine.attachmentCacheData[slot.data.index][at.name];
      const out = { light: { uid: cd.texture.uid, alphaMode: cd.texture.alphaMode, srcAlphaMode: cd.texture.source.alphaMode } };
      const pipe = app.renderer.renderPipes.spine;
      const gpu = pipe.gpuSpineData[spine.uid];
      const others = Object.values(gpu.slotBatches).map(b => ({ uid: b.texture?.uid, alphaMode: b.texture?.alphaMode, srcAlphaMode: b.texture?.source?.alphaMode, w: b.texture?.width }));
      const unique = {};
      for (const o of others) { const k = o.uid + '|' + o.srcAlphaMode + '|' + o.w; unique[k] = o; }
      out.all = Object.values(unique).slice(0, 20);
      return out;
    } catch (e) { return 'EXC: ' + String(e); }
  },
  dbgShowTex: () => {
    if (!spine) return 'no-spine';
    const slot = spine.skeleton.findSlot('top_light');
    const at = slot && slot.getAttachment();
    const tex = at && at.region ? at.region.texture : null;
    const cacheTex = spine.attachmentCacheData[slot?.data?.index]?.[at?.name]?.texture;
    const pixiTex = cacheTex instanceof Texture ? cacheTex : (tex && tex.texture instanceof Texture ? tex.texture : null);
    const info = {
      regionTexCtor: tex && tex.constructor ? tex.constructor.name : null,
      regionTexW: tex ? tex.width : null,
      cacheTexCtor: cacheTex && cacheTex.constructor ? cacheTex.constructor.name : null,
      cacheTexW: cacheTex ? cacheTex.width : null,
      cacheTexH: cacheTex ? cacheTex.height : null,
      pixiTex: pixiTex ? { w: pixiTex.width, h: pixiTex.height, src: pixiTex.source ? pixiTex.source.constructor.name : null } : null,
    };
    if (!pixiTex) { info.msg = 'no pixi texture'; return info; }
    try {
      if (!window.__dbgSprite) {
        const s = new Sprite(Texture.EMPTY);
        s.anchor.set(0.5);
        window.__dbgSprite = s;
        app.stage.addChild(s);
      }
      window.__dbgSprite.texture = pixiTex;
      window.__dbgSprite.width = app.renderer.width * 0.8;
      window.__dbgSprite.height = app.renderer.height * 0.8;
      window.__dbgSprite.position.set(app.renderer.width / 2, app.renderer.height / 2);
    } catch (e) { info.drawErr = String(e); }
    return info;
  },
  dbgLight: async () => {
    if (!spine) return 'no-spine';
    const slot = spine.skeleton.findSlot('top_light');
    if (!slot) return 'no-slot';
    const at = slot.getAttachment();
    const r = at && at.region ? { name: at.region.name, w: at.region.width, h: at.region.height } : null;
    let cache = [];
    try { cache = [...Assets.cache.keys()].slice(0, 60); } catch (e) { cache = ['err:' + e.message]; }
    const texOf = (nm) => {
      const s = spine.skeleton.findSlot(nm);
      const a = s && s.getAttachment();
      const t = a && a.region ? a.region.texture : null;
      if (!t) return 'no-tex';
      return {
        name: a.region.name, w: t.width, h: t.height,
        res: t.source && t.source.resource ? t.source.resource.constructor.name : null,
        isEmpty: t === Texture.EMPTY,
      };
    };
    const bodies = [];
    for (const nm of ['body_01', 'body_02', 'hair_01', 'Face', 'L_Arm_01', 'R_eye_01']) {
      const s = spine.skeleton.findSlot(nm);
      if (s) bodies.push([nm, texOf(nm)]);
    }
    return {
      attachType: at && at.constructor ? at.constructor.name : null,
      region: r,
      uvLen: at.uvs ? at.uvs.length : null,
      uvs: at.uvs ? [...at.uvs].map(x => +x.toFixed(3)) : null,
      regionUVs: at.regionUVs ? [...at.regionUVs].map(x => +x.toFixed(3)) : null,
      worldVerticesLength: at.worldVerticesLength,
      bodies,
      cache,
    };
  },
  dbgShowMesh: () => {
    if (!spine) return 'no-spine';
    const slot = spine.skeleton.findSlot('top_light');
    const at = slot && slot.getAttachment();
    const cd = at && spine.attachmentCacheData[slot.data.index] ? spine.attachmentCacheData[slot.data.index][at.name] : null;
    if (!cd) return 'no-cache';
    try {
      if (!window.__dbgMesh) {
        const m = new MeshSimple({
          texture: cd.texture,
          vertices: cd.vertices,
          uvs: cd.uvs,
          indices: new Uint16Array(cd.indices),
        });
        window.__dbgMesh = m;
        app.stage.addChild(m);
      }
      const m = window.__dbgMesh;
      m.texture = cd.texture;
      m.vertices = cd.vertices;
      m.scale.set(spine.scale.x, spine.scale.y);
      m.position.set(spine.x, spine.y);
      return { verts: cd.vertices.length, vertsVals: [...cd.vertices].map(x => +x.toFixed(1)), uvs: cd.uvs.length, idx: cd.indices.length, texW: cd.texture.width };
    } catch (e) { return 'EXC: ' + String(e); }
  },
  dbgShowMeshWhite: () => {
    try {
      const slot = spine.skeleton.findSlot('top_light');
      const at = slot && slot.getAttachment();
      const cd = spine.attachmentCacheData[slot.data.index][at.name];
      if (!window.__dbgMeshW) {
        const m = new MeshSimple({
          texture: Texture.WHITE,
          vertices: cd.vertices,
          uvs: cd.uvs,
          indices: new Uint16Array(cd.indices),
        });
        window.__dbgMeshW = m;
        app.stage.addChild(m);
      }
      const m = window.__dbgMeshW;
      m.texture = Texture.WHITE;
      m.vertices = cd.vertices;
      m.tint = 0x00ff00;
      m.scale.set(spine.scale.x, spine.scale.y);
      m.position.set(spine.x, spine.y);
      return 'white mesh added';
    } catch (e) { return 'EXC: ' + String(e); }
  },
  dbgTestLight: () => {
    try {
      const slot = spine.skeleton.findSlot('top_light');
      const at = slot && slot.getAttachment();
      const cd = spine.attachmentCacheData[slot.data.index][at.name];
      if (!window.__dbgLightQuad) {
        const m = new MeshSimple({
          texture: cd.texture,
          vertices: new Float32Array([-150, -150, 150, -150, 150, 150, -150, 150]),
          uvs: new Float32Array([0.25, 0.15, 0.75, 0.15, 0.75, 0.45, 0.25, 0.45]),
          indices: new Uint16Array([0, 1, 2, 0, 2, 3]),
        });
        window.__dbgLightQuad = m;
        app.stage.addChild(m);
      }
      const m = window.__dbgLightQuad;
      m.scale.set(1, 1);
      m.position.set(app.renderer.width / 2, app.renderer.height / 2);
      return 'light quad added at center';
    } catch (e) { return 'EXC: ' + String(e); }
  },
  dbgTestQuad: () => {
    try {
      if (!window.__dbgQuad) {
        const m = new MeshSimple({
          texture: Texture.WHITE,
          vertices: new Float32Array([0, 0, 400, 0, 400, 400, 0, 400]),
          uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
          indices: new Uint16Array([0, 1, 2, 0, 2, 3]),
        });
        window.__dbgQuad = m;
        app.stage.addChild(m);
      }
      window.__dbgQuad.tint = 0xff0000;
      window.__dbgQuad.position.set(100, 100);
      window.__dbgQuad.scale.set(1, 1);
      return 'quad added';
    } catch (e) { return 'EXC: ' + String(e); }
  },
  dbgLightBounds: () => {
    if (!spine) return 'no-spine';
    const slot = spine.skeleton.findSlot('top_light');
    if (!slot) return 'no-slot';
    const at = slot.getAttachment();
    if (!at || !at.vertices || !at.triangles) return { msg: 'no-mesh', v: at && at.vertices ? at.vertices.length : null, t: at && at.triangles ? at.triangles.length : null };
    const world = new Float32Array(at.worldVerticesLength);
    if (at.computeWorldVertices) at.computeWorldVertices(slot, 0, at.worldVerticesLength, world, 0, 2);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < world.length; i += 2) { minX = Math.min(minX, world[i]); minY = Math.min(minY, world[i + 1]); maxX = Math.max(maxX, world[i]); maxY = Math.max(maxY, world[i + 1]); }
    const g0 = spine.toGlobal({ x: minX, y: minY });
    const g1 = spine.toGlobal({ x: maxX, y: maxY });
    return {
      world: [minX.toFixed(1), minY.toFixed(1), maxX.toFixed(1), maxY.toFixed(1)],
      screen: [g0.x.toFixed(1), g0.y.toFixed(1), g1.x.toFixed(1), g1.y.toFixed(1)],
      vw: app.renderer.width, vh: app.renderer.height,
      spineX: spine.x.toFixed(1), spineY: spine.y.toFixed(1), spineScale: spine.scale.x.toFixed(4),
      verts: at.vertices.length, tris: at.triangles.length,
    };
  },
  layout: () => ({
    vw: app.renderer.width,
    vh: app.renderer.height,
    charScale,
    sceneScale,
    spineScale: spine ? +spine.scale.x.toFixed(4) : null,
    cameraTargetY,
  }),
  dbgExport: () => ({ exporting, animActive, animAbort, exportingDlg: !!exportBalloonActive }),
  anim: {
    start: () => startAnimExport(),
    stop: () => stopAnimExport(true),
    active: () => animActive,
    dbg: () => ({ animActive, animAbort, exporting, tickerStarted: app.ticker.started, autoUpdate: spine ? spine.autoUpdate : null }),
  },
};

// ---- 動畫匯出 ----
// 逐幀編碼：暫停 app.ticker 與 spine 的 autoUpdate，每幀以固定 dt=1/fps 手動推進
// 動畫並 renderer.extract 讀出畫面，把 WebP 幀串流進 main 的 ffmpeg 編碼，產出
// 精確 fps / 精確時長的 MP4 / WebM。支援三種動畫：Idle（loop，可選時長）、
// Start_Idle（一次）、Talk（Idle 底 + 指定 Talk clip 一次）。
// 語音不即時播放：依 lobby_voice_schedule.json 用 OfflineAudioContext 預混成 PCM
// 給 ffmpeg；對話框是 DOM 疊層（readPixels 拍不到），由時間軸驅動直接畫進 canvas。
let exporting = false;
let recRestore = null;     // renderer 原狀態（resize 復原用）
let recSizeStr = '';
let animActive = false;
let animAbort = false;
let animPrevAutoUpdate = true;
let animPixels = null;        // 重複使用的 readPixels 緩衝
let animScratchCanvas = null; // 重複使用的幀編碼 canvas
let animFlipCanvas = null;   // readPixels 翻正用的暫存 canvas
let exportBalloonActive = false;
let balloonImg = null;
let balloonImg2 = null;

const nextFrame = () => new Promise((r) => requestAnimationFrame(r));

function fmtClock(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function segVal(id) {
  const on = document.querySelector(`#${id} .on`);
  if (!on) return null;
  if (on.dataset.v !== undefined) return on.dataset.v;
  if (on.dataset.w !== undefined) return on.dataset.w;
  if (on.dataset.r !== undefined) return on.dataset.r;
  if (on.dataset.k !== undefined) return on.dataset.k;
  if (on.dataset.ratio !== undefined) return on.dataset.ratio;
  return on.dataset.fmt;
}

function exportClipType() { return segVal('expClip') || 'idle'; }

// ---- 應用內確認框（取代 window.confirm）----
// 原生 confirm 的按鈕文字由 OS/瀏覽器語言決定（app 語言常不同），且會凍結
// 動畫執行緒。這裡走 app 自己的對話框，文字全部可翻譯。
let _confirmResolve = null;
function showConfirm({ title = '', msg = '', ok = null, cancel = null, danger = false } = {}) {
  const box = document.getElementById('appConfirm');
  if (!box) return Promise.resolve(false);
  document.getElementById('appConfirmTitle').textContent = title;
  document.getElementById('appConfirmMsg').textContent = msg;
  const yes = document.getElementById('appConfirmYes');
  yes.textContent = ok || t('dlg.ok');
  yes.classList.toggle('danger', !!danger);
  document.getElementById('appConfirmNo').textContent = cancel || t('dlg.cancel');
  box.classList.add('show');
  box.setAttribute('aria-hidden', 'false');
  try { yes.focus(); } catch {}
  return new Promise((resolve) => { _confirmResolve = resolve; });
}
function closeConfirm(value) {
  const box = document.getElementById('appConfirm');
  if (box) { box.classList.remove('show'); box.setAttribute('aria-hidden', 'true'); }
  const r = _confirmResolve;
  _confirmResolve = null;
  if (r) r(!!value);
}
function confirmOpen() {
  const box = document.getElementById('appConfirm');
  return !!box && box.classList.contains('show');
}

function openExportPanel() {
  if (!spine) { showToast(t('msg.noChar')); return; }
  // 用在地化角色名（同 HUD）：日文模式顯示 "Aru" 這種 ASCII 名很突兀
  const expRec = (typeof studentForLobby === 'function') ? studentForLobby(currentLobby) : null;
  expChar.textContent = (typeof studentDisplay === 'function' ? studentDisplay(expRec) : null) || prettyName(currentLobby);
  const talks = animNames().filter(n => n.startsWith('Talk_') && n.endsWith('_M')).sort();
  expTalkSel.innerHTML = '';
  for (const t of talks) {
    const opt = document.createElement('option');
    opt.value = t;
    opt.textContent = t;
    expTalkSel.appendChild(opt);
  }
  expTalkSel.disabled = talks.length === 0;
  updateClipUI();
  // 開面板：W 取目前渲染寬、H 按比例重算（16:9 視窗即原「目前視窗」行為）
  try { expCustomW.value = Math.round(app.renderer.width || 1920); } catch {}
  updateResUI();
  exportPanel.classList.add('open');
}
function closeExportPanel() { exportPanel.classList.remove('open'); }

// ---- settings panel (language / download mode / assets) ----
const settingsPanel = document.getElementById('settingsPanel');
const setClose = document.getElementById('setClose');
const settingsBackdrop = document.getElementById('settingsBackdrop');
const setLangSegs = document.getElementById('setLangSegs');
const setCursorCk = document.getElementById('setCursorCk');
const setClickFxCk = document.getElementById('setClickFxCk');
const setClickFxStyle = document.getElementById('setClickFxStyle');
const setJpOnlyCk = document.getElementById('setJpOnlyCk');
const setAssetsStatus = document.getElementById('setAssetsStatus');
const setDownloadBtn = document.getElementById('setDownloadBtn');
const setAssetsProgress = document.getElementById('setAssetsProgress');
const setProgressFill = document.getElementById('setProgressFill');
const setProgressText = document.getElementById('setProgressText');

function setUiLanguage(mode) {
  langMode = mode;
  try { localStorage.setItem('ba_lang', mode); } catch {}
  uiLang = mode;                     // UI language follows the name-language cycle
  applyI18n();
  applyDocLang();
  if (currentLobby) renderStudentName(currentLobby);
  if (sidePanel.classList.contains('open')) renderSidebar();
  if (infoPanel?.classList.contains('open')) renderInfoPanel();
  syncSettingsLangSegs();
  applyCtlI18n();
  // 主程序端（系統匣/桌布通知）需要知道使用者選的語言（OS locale 常不同）
  try { window.ba?.setUiLang?.(i18nTag(mode)); } catch {}
  log(t('log.lang', { label: langLabel(langMode), ui: i18nTag(mode) }));
}

// <html lang> 沒跟著換的話：螢幕閱讀器會用錯的發音唸內容、瀏覽器斷字/拼字
// 與 CJK 字型選擇也會用錯（index.html 寫死 zh-Hant）。
function applyDocLang() {
  try { document.documentElement.lang = i18nTag(uiLang); } catch {}
}

function buildLangSegs() {
  setLangSegs.innerHTML = '';
  for (const [mode, label] of LANG_MODES) {
    const b = document.createElement('button');
    b.textContent = label;
    b.dataset.lang = mode;
    b.title = LANG_SELF_NAME[mode] || label;
    b.setAttribute('aria-label', LANG_SELF_NAME[mode] || label);
    b.addEventListener('click', () => setUiLanguage(mode));
    setLangSegs.appendChild(b);
  }
}

function syncSettingsLangSegs() {
  for (const b of setLangSegs.querySelectorAll('button')) {
    b.classList.toggle('on', b.dataset.lang === langMode);
  }
}

// ---- 語音語言（jp/kr）：側欄控制區為主；settings 殘留 segs（若有）同步 ----
const setVoiceLangSegs = document.getElementById('setVoiceLangSegs');
function syncVoiceLangSegs() {
  for (const root of [setVoiceLangSegs, ctlVoiceSegs]) {
    if (!root) continue;
    for (const b of root.querySelectorAll('button')) {
      b.classList.toggle('on', b.dataset.v === voiceLang);
    }
  }
}
function onVoiceLangClick(e) {
  const b = e.target.closest('button');
  if (!b || b.dataset.v === voiceLang) return;
  voiceLang = b.dataset.v;
  try { localStorage.setItem('ba_voiceLang', voiceLang); } catch {}
  syncVoiceLangSegs();
  log('voice lang: ' + voiceLang);
}
setVoiceLangSegs?.addEventListener('click', onVoiceLangClick);
ctlVoiceSegs?.addEventListener('click', onVoiceLangClick);

function fmtBytes(n) {
  if (!Number.isFinite(n)) return '?';
  if (n >= 1073741824) return (n / 1073741824).toFixed(2) + ' GB';
  if (n >= 1048576) return (n / 1048576).toFixed(0) + ' MB';
  return (n / 1024).toFixed(0) + ' KB';
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

let _settingsAssetInfo = null;

async function refreshSettingsAssets() {
  try {
    _settingsAssetInfo = await window.ba.checkAssets({ voice: voiceLang, audioFmt: audioExt });
  } catch {
    _settingsAssetInfo = null;
  }
  renderSettingsAssets();
  // 管理空間的「可下載」清單依賴這裡的 lobbies/packages。checkAssets 是網路
  // 呼叫，第一次切到管理空間時它還沒回來 → 版面會顯示 0 間待下載且不會自己
  // 更新（只有重開面板才會）。回來後補畫一次。
  if (document.getElementById('setTabSpace')?.style.display !== 'none') {
    renderSpaceSummary();
    renderSpaceList();
  }
  try {
    renderStorageLine(await window.ba?.quotaInfo?.());
  } catch {}
}

function renderSettingsAssets() {
  const info = _settingsAssetInfo;
  if (!info || !info.remoteVersion) {
    setAssetsStatus.innerHTML = `<span class="warn">${t('set.statusOffline')}</span>`;
    setDownloadBtn.style.display = 'none';
    return;
  }
  const local = info.localVersion;
  const verRow = t('set.statusVersion', { remote: info.remoteVersion, local: local || t('dl.localNone') });
  let html = `${info.needsDownload ? `<span class="warn">${ICO.warn}</span>` : '<span class="ok">✓</span> '}${verRow}`;
  if (info.needsDownload && Array.isArray(info.needsDownloadPacks) && info.needsDownloadPacks.length) {
    const packs = info.packages || {};
    let bytes = 0;
    for (const k of info.needsDownloadPacks) bytes += packs[k]?.size || 0;
    html += `<br><span class="warn">⤓</span> ${t('set.pending', { n: info.needsDownloadPacks.length, size: fmtBytes(bytes) })}`;
    // 講清楚「更新 ≠ 重下」：已安裝且 sha 相符的包直接沿用（桌機留在原地、
    // 網頁跨版本搬進新快取），只有上面列出的缺包會走網路。
    try {
      const inst = info.installed || {};
      let haveN = 0, haveBytes = 0;
      for (const k of Object.keys(inst)) {
        if (k.startsWith('__')) continue;
        if (packs[k] && inst[k] === packs[k].sha256) { haveN++; haveBytes += packs[k].size || 0; }
      }
      if (haveN) {
        html += `<br><span class="ok">✓</span> ${t('set.updateOnly')}`;
        html += `<br><span class="ok">✓</span> ${t('set.reuse', { n: haveN, size: fmtBytes(haveBytes) })}`;
      }
    } catch {}
    // 下載中重開面板：保持暫停鈕＋進度可見，不重貼標籤
    if (_dlRunning) {
      try { setDownloadBtn.textContent = t('set.pause'); } catch {}
      setDownloadBtn.style.display = 'block';
      setAssetsProgress.style.display = 'block';
    } else {
    // 主按鈕：預先下載全部（寫明大小；平時大廳隨點隨下，不經此鈕）
    try {
      setDownloadBtn.textContent = t('set.downloadAll', { size: fmtBytes(bytes) });
    } catch {}
    setDownloadBtn.style.display = 'block';
    }
  } else {
    setDownloadBtn.style.display = 'none';
  }
  setAssetsStatus.innerHTML = html;
}

// ---- 完整安裝門檻：鎖定儲存＋配額檢查 ----
function pendingBytes(info) {
  let bytes = 0;
  const packs = info?.packages || {};
  for (const k of info?.needsDownloadPacks || []) bytes += packs[k]?.size || 0;
  return bytes;
}
async function ensureStorageForFull() {
  const info = _settingsAssetInfo;
  try { await window.ba?.ensurePersistent?.(); } catch {}
  let persisted = false;
  try {
    persisted = await navigator.storage?.persisted?.() ?? true;
  } catch { persisted = true; }
  if (!persisted) {
    setAssetsStatus.innerHTML += `<br><span class="warn">${ICO.warn} ${t('set.persistWarn')}</span>`;
  }
  let quota = { usage: 0, quota: 0 };
  try { quota = await window.ba?.quotaInfo?.() || quota; } catch {}
  renderStorageLine(quota);
  const need = pendingBytes(info);
  const free = (quota.quota || 0) - (quota.usage || 0);
  if (quota.quota > 0 && need > free) {
    setAssetsStatus.innerHTML += `<br><span class="warn">${ICO.warn} ${t('set.quotaLow', { need: fmtBytes(need), free: fmtBytes(Math.max(0, free)) })}</span>`;
    return false;
  }
  return true;
}
function renderStorageLine(quota) {
  let el = document.getElementById('setStorageLine');
  if (!el) {
    el = document.createElement('div');
    el.id = 'setStorageLine';
    el.style.cssText = 'font-size: 14px; color:#c6d2f5; margin-top:6px;';
    setAssetsStatus.after(el);
  }
  if (quota?.quota > 0) {
    el.textContent = t('set.storage', { used: fmtBytes(quota.usage || 0), quota: fmtBytes(quota.quota) });
    el.style.display = '';
  } else {
    el.style.display = 'none';
  }
}

// 雙進度條狀態（本包％＋總量％，按 manifest 標稱大小加權）
let _dlTotal = { done: 0, total: 0 };
function packSizeOf(name) {
  try { return _settingsAssetInfo?.packages?.[name]?.size || 0; }
  catch { return 0; }
}
function updateTotalProgress(curName, curPct) {
  const tfill = document.getElementById('setProgressFillTotal');
  const ttxt = document.getElementById('setProgressTextTotal');
  if (!tfill && !ttxt) return;
  const total = _dlTotal.total || 0;
  const pct = total > 0
    ? Math.min(100, Math.floor(((_dlTotal.done + packSizeOf(curName) * (curPct / 100)) / total) * 100))
    : 0;
  if (tfill) tfill.style.width = pct + '%';
  if (ttxt) ttxt.textContent = t('set.total', { pct });
}
// 設定頁下載執行狀態（暫停鈕用）
let _dlRunning = false;
let _dlPromise = null;
async function onSettingsDownloadBtn() {
  if (_dlRunning) {
    try { await window.ba.cancelDownload?.(); } catch {}
    return;   // 收尾由 _dlPromise 的 then 處理
  }
  startSettingsDownload();
}
async function startSettingsDownload() {
  const info = _settingsAssetInfo;
  // packages 是 {包名: 資訊} 物件（不是陣列）——之前用 Array.isArray 擋掉一切。
  if (!info?.remoteVersion || !info.packages) return;
  _dlRunning = true;
  try { setDownloadBtn.textContent = t('set.pause'); } catch {}
  setDownloadBtn.style.display = 'block';
  setAssetsProgress.style.display = 'block';
  setProgressText.textContent = t('dl.start');
  _dlTotal.done = 0;
  _dlTotal.total = pendingBytes(_settingsAssetInfo);
  // 總進度以「已裝＋待下」為分母：已裝包的大小先計入，續跑/重開不再從 0%
  try {
    const pkgs = _settingsAssetInfo?.packages || {};
    const inst = _settingsAssetInfo?.installed || {};
    let have = 0;
    for (const k of Object.keys(inst)) {
      if (k.startsWith('__')) continue;
      if (pkgs[k] && inst[k] === pkgs[k].sha256) have += pkgs[k].size || 0;
    }
    _dlTotal.done = have;
    _dlTotal.total = have + pendingBytes(_settingsAssetInfo);
  } catch {}
  updateTotalProgress('', 0);
  setProgressFill.style.width = '0%';
  setProgressAria(0);
  const tfill = document.getElementById('setProgressFillTotal');
  if (tfill) tfill.style.width = '0%';
  const ttxt = document.getElementById('setProgressTextTotal');
  if (ttxt) ttxt.textContent = '';
  // 進度由全域 handler 更新（開機時註冊一次；這裡只確保可見）
  // 預先下載全部：把缺包一次補滿（一次性動作，不是模式；平時大廳隨點隨下）。
  // 先過儲存門檻，空間不夠就不開始，避免抓一半失敗更亂。
  if (!(await ensureStorageForFull())) return;
  const version = info.remoteVersion || '1.0.0';
  _dlPromise = window.ba.downloadAssets({ version, packages: info.packages, voice: voiceLang, audioFmt: audioExt }).then(async (res) => {
    _dlRunning = false;
    _dlPromise = null;
    const arr = Array.isArray(res) ? res : (res?.results || []);
    const cancelled = !!(res && res.cancelled) || arr.some((r) => r?.error === 'cancelled');
    setAssetsProgress.style.display = 'none';
    await refreshSettingsAssets();
    if (cancelled) {
      try { setAssetsStatus.innerHTML += `<br><span class="warn">⏸ ${t('set.paused')}</span>`; } catch {}
    }
  }).catch((e) => {
    _dlRunning = false;
    _dlPromise = null;
    setProgressText.innerHTML = `${ICO.warn} ${escapeHtml(friendlyErr(e) || '')}`;
  });
}

// 螢幕閱讀器讀得到下載進度（aria-valuenow 要跟著實際百分比更新）
function setProgressAria(pct) {
  try {
    const bar = document.getElementById('setProgressBar');
    if (bar) bar.setAttribute('aria-valuenow', String(Math.max(0, Math.min(100, Math.round(pct) || 0))));
  } catch {}
}

function settingsPref(key, dflt) {
  try {
    const v = localStorage.getItem(key);
    return v === null ? dflt : v === '1';
  } catch { return dflt; }
}

// 字串型設定（settingsPref 只回 boolean，字串值不可用它讀）
function settingsStr(key, dflt) {
  try {
    const v = localStorage.getItem(key);
    return v === null || v === '' ? dflt : v;
  } catch { return dflt; }
}

function syncSettingsEffectCks() {
  if (setCursorCk) setCursorCk.checked = settingsPref('ba_cursor', true);
  if (setClickFxCk) setClickFxCk.checked = settingsPref('ba_clickfx', true);
  if (setClickFxStyle) setClickFxStyle.value = settingsStr('ba_clickfx_style', 'legacy');
  if (setJpOnlyCk) setJpOnlyCk.checked = settingsPref('ba_jpOnly', true);
  if (setStatsCk) setStatsCk.checked = statsEnabled();
  const pck = document.getElementById('setParticlesCk');
  if (pck) pck.checked = particlesFxEnabled();
}

// ---- 管理空間（已下載資源包檢視 + 刪除 + 完整性 + 孤兒／BGM 清理）----
// 版面：摘要 → 工具列 → BGM 列（只有需要時出現）→ 分組卡片（系統／大廳／
// 語音／BGM／其他）。每組一張卡、四欄對齊，不再把 300 多列混成一長串。
const setSpaceSummary = document.getElementById('setSpaceSummary');
const setSpaceList = document.getElementById('setSpaceList');
const setSpaceMsg = document.getElementById('setSpaceMsg');
let _spaceInfo = null;
let _spaceQuery = '';
let _spaceSort = 'size';
let _spaceBroken = {};
// 收合中的群組（記憶體狀態，重開面板重置）。待下載清單預設收合：一次列出
// 近 300 間會把已安裝的清單整個淹掉，需要時再展開／用搜尋。
const _spaceCollapsed = new Set(['missing']);
const _spaceProgress = new Map();    // lobbyKey → 目前下載百分比

function spaceKindLabel(kind) {
  const map = {
    core: t('set.space.kindCore'), meta: t('set.space.kindMeta'), intro: t('set.space.kindIntro'),
    lobby: t('set.space.kindLobby'), voice: t('set.space.kindVoice'),
    'voice-m4a': t('set.space.kindVoiceM4a'), bgm: t('set.space.groupBgm'),
  };
  return map[kind] || kind;
}

// BGM 對照表給 web 版用（舊包 backfill、未使用統計、清除）。key 一律小寫：
// lobby 目錄名（Airi0_home／CH0070_home）由 bgmForLobbyDir 正規化後查表。
function bgmByLobbyMap() {
  try {
    const out = {};
    for (const k of Object.keys(BGM_MAP || {})) out[String(k).toLowerCase()] = BGM_MAP[k];
    return Object.keys(out).length ? out : null;
  } catch { return null; }
}

async function refreshSpaceManager() {
  let bgmByLobby = bgmByLobbyMap();
  try {
    _spaceInfo = bgmByLobby
      ? await window.ba.assetsManageList?.({ bgmByLobby })
      : await window.ba.assetsManageList?.();
  } catch { _spaceInfo = null; }
  renderSpaceSummary();
  renderSpaceList();
}

// pack → 使用它的大廳（manifest lobbies 表反查；語音包顯示用）
function spaceUsedBy() {
  const map = {};
  try {
    const lobs = _settingsAssetInfo?.lobbies || {};
    for (const [lob, v] of Object.entries(lobs)) {
      for (const pk of v?.packs || []) {
        (map[pk] = map[pk] || new Set()).add(lob);
      }
    }
  } catch {}
  return map;
}

function setSpaceMessage(text, warn) {
  if (!setSpaceMsg) return;
  setSpaceMsg.textContent = text || '';
  setSpaceMsg.classList.toggle('warn', !!warn && !!text);
}

function renderSpaceSummary() {
  if (!setSpaceSummary) return;
  const n = _spaceInfo?.packs?.length || 0;
  let summary = n
    ? `${t('set.space.summary', { n, size: fmtBytes(_spaceInfo.totalSize) })} · v${_spaceInfo.version || '?'}`
    : t('set.space.empty');
  try {
    const m = spaceMissingLobbies().length;
    if (m > 0) summary += ` · ${t('set.space.notDownloaded', { n: m })}`;
  } catch {}
  setSpaceSummary.textContent = summary;

  const orphans = _spaceInfo?.orphans || 0;
  const or = document.getElementById('setSpaceOrphanRow');
  const ot = document.getElementById('setSpaceOrphans');
  if (or) or.style.display = orphans > 0 ? '' : 'none';
  if (ot) ot.textContent = t('set.space.orphans', { n: orphans });

  // BGM 的磁碟用量：BGM 檔不在任何單一 pack 的目錄裡（同曲多廳共用），
  // 所以獨立一行顯示「總量 · 其中未使用」，讓使用者知道空間被什麼佔著。
  const bgm = _spaceInfo?.bgm;
  const bgmRow = document.getElementById('setSpaceBgmRow');
  const bgmTxt = document.getElementById('setSpaceBgmText');
  const bgmBtn = document.getElementById('setSpaceCleanBgm');
  if (bgmRow && bgmTxt) {
    if (bgm && bgm.totalFiles) {
      // web 版舊快取的 Response 沒有 Content-Length（大小未知）→ 只顯示檔數
      let line = bgm.totalBytes > 0
        ? t('set.space.bgmStat', { n: bgm.totalFiles, size: fmtBytes(bgm.totalBytes) })
        : t('set.space.bgmStatNoSize', { n: bgm.totalFiles });
      if (bgm.unusedFiles) {
        line += ' · ' + (bgm.unusedBytes > 0
          ? t('set.space.bgmUnused', { n: bgm.unusedFiles, size: fmtBytes(bgm.unusedBytes) })
          : t('set.space.bgmUnusedNoSize', { n: bgm.unusedFiles }));
      }
      bgmTxt.textContent = line;
      bgmRow.style.display = '';
      if (bgmBtn) bgmBtn.style.display = bgm.unusedFiles ? '' : 'none';
    } else {
      bgmRow.style.display = 'none';
    }
  }
}

function spacePackName(p) {
  const key = p.key || '';
  const human = (rec, fb) =>
    (rec && (rec[langField(langMode)] || rec.name_tw || rec.name_en || rec.name_jp)) || fb;
  // 標題給人看（角色名），副標只放「還有意義」的資訊：語音放語言，其餘不放
  // 原始 pack key——`voice/JP_Hanako`、`lobby/Hanako_home` 對使用者是雜訊。
  const vf = key.startsWith('voice/') ? key.slice('voice/'.length)
    : key.startsWith('voice-m4a/') ? key.slice('voice-m4a/'.length) : null;
  if (vf !== null) {
    const lang = /^KR_/i.test(vf) ? t('pack.voiceKr') : /^JP_/i.test(vf) ? t('pack.voiceJp') : '';
    const f = vf.replace(/^(JP|KR|CN|EN|TW)_/i, '');
    const rec = (typeof studentForLobby === 'function') ? studentForLobby(f) : null;
    return { title: human(rec, prettyName(f)), sub: lang };
  }
  if (p.kind === 'lobby') {
    const lk = key.replace(/^lobby\//, '');
    const rec = (typeof studentForLobby === 'function') ? studentForLobby(lk) : null;
    return { title: human(rec, prettyName(lk)), sub: '' };
  }
  return { title: p.name || key, sub: '' };
}

// ---- 儲存空間：未下載大廳（逐一下載） ----
const _spaceDownloading = new Set(); // 下載中的 lobbyKey
function spaceMissingLobbies() {
  const out = [];
  try {
    const lobs = _settingsAssetInfo?.lobbies || {};
    const installed = new Set((_spaceInfo?.packs || []).map(p => p.key));
    for (const key of (ORDER || [])) {
      try {
        if (lobbyGroupInfo(key).isDup) continue; // 資源複本不顯示
      } catch { continue; }
      // 只看當前語音語言需要的包（另一語言的 voice 包本來就不會下載，不算缺）
      const wantKr = String(typeof voiceLang !== 'undefined' ? voiceLang : '').toLowerCase() === 'kr';
      const need = (lobs[key]?.packs || []).filter((pk) => {
        if (!String(pk).startsWith('voice/')) return true;
        return wantKr ? !pk.startsWith('voice/JP_') : !pk.startsWith('voice/KR_');
      });
      if (!need.length) continue;
      // 任一格式已裝即視為齊全（ogg/m4a 成對，同目錄）
      const audioAltKey = (k) => k.startsWith('voice/') ? 'voice-m4a/' + k.slice('voice/'.length)
        : k.startsWith('voice-m4a/') ? 'voice/' + k.slice('voice-m4a/'.length) : null;
      const missing = need.filter(pk => !installed.has(pk) && !(audioAltKey(pk) && installed.has(audioAltKey(pk))));
      if (!missing.length) continue;
      // 待下載量：manifest 標稱大小加總（與上表同欄位對齊用）
      const pkgs = _settingsAssetInfo?.packages || {};
      let bytes = 0;
      for (const pk of missing) bytes += pkgs[pk]?.size || 0;
      out.push({ key, bytes });
    }
  } catch {}
  return out;
}
function spaceLobbyDisplay(key) {
  let info = null;
  try { info = lobbyGroupInfo(key); } catch {}
  const rec = (typeof studentForLobby === 'function') ? studentForLobby(key) : null;
  const base = (typeof studentDisplay === 'function' ? studentDisplay(rec) : null) || prettyName(key);
  const v = (info && info.labels.length) ? `（${info.labels.join('・')}）` : '';
  return base + v;
}
// 一列：名稱 ／ 資訊（key・檔案數・共用） ／ 大小 ／ 操作
function spaceInstalledRow(p, usedBy) {
  const dn = spacePackName(p);
  const delTxt = t('set.space.delete');
  const delBtn = p.deletable
    ? `<button class="spaceDel" data-key="${escapeHtml(p.key)}" title="${escapeHtml(delTxt)}" aria-label="${escapeHtml(delTxt)}">✕</button>`
    : `<span class="spaceLock" data-i18n-title="set.space.locked" title="${escapeHtml(t('set.space.locked'))}">${ICO.lock}</span>`;
  const info = [];
  if (dn.sub) info.push(`<span class="spaceKey">${escapeHtml(dn.sub)}</span>`);
  if (_spaceBroken[p.key]) info.push(`<span class="spaceBroken">${ICO.warn} ${t('set.space.broken')}</span>`);
  if (typeof p.files === 'number') {
    info.push(`<span class="spaceMeta">${escapeHtml(t('set.space.files', { n: p.files }))}</span>`);
  }
  if (usedBy[p.key]?.size > 1) {
    info.push(`<span class="spaceMeta">${escapeHtml(t('set.space.usedBy', { n: usedBy[p.key].size }))}</span>`);
  }
  if (!p.present) info.push(`<span class="warn">${ICO.warn}</span>`);
  return `<div class="spaceRow" data-key="${escapeHtml(p.key)}" title="${escapeHtml(p.key)}">`
    + `<span class="spaceName sg-cell" title="${escapeHtml(dn.title)}">${escapeHtml(dn.title)}</span>`
    + `<span class="sg-cell sg-info">${info.join(' ')}</span>`
    + `<span class="spaceSize sg-num">${fmtBytes(p.size)}</span>`
    + `<span class="sg-act">${delBtn}</span>`
    + `</div>`;
}

function spaceMissingRow(m) {
  const k = m.key;
  const busy = _spaceDownloading.has(k);
  const pct = _spaceProgress.get(k);
  // 按鈕與刪除鈕同形（20px 圓形圖示；文字放 title/aria-label，不換行撐開動作格）
  const label = busy ? t('set.space.downloading') : t('set.space.download');
  const info = busy
    ? `<span class="spaceKey">${escapeHtml(pct != null
        ? t('set.space.dlPct', { pct: Math.round(pct) })
        : t('set.space.downloading'))}</span>`
    : `<span class="spaceKey">${escapeHtml(k)}</span>`;
  return `<div class="spaceRow" data-lobby="${escapeHtml(k)}">`
    + `<span class="spaceName sg-cell">${escapeHtml(spaceLobbyDisplay(k))}</span>`
    + `<span class="sg-cell sg-info">${info}</span>`
    + `<span class="spaceSize sg-num">${m.bytes > 0 ? fmtBytes(m.bytes) : '—'}</span>`
    + `<span class="sg-act"><button class="spaceDl" data-key="${escapeHtml(k)}"${busy ? ' disabled' : ''} title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}">${busy ? '…' : '⤓'}</button></span>`
    + `</div>`;
}

let _rankDays = 30;
async function renderRankList(force = false) {
  const list = document.getElementById('setRankList');
  const summary = document.getElementById('setRankSummary');
  if (!list) return;
  for (const b of document.querySelectorAll('#setRankSegs button')) {
    b.classList.toggle('on', String(_rankDays) === b.dataset.d);
  }
  list.innerHTML = `<div style="font-size: 14px;color:#9aa4e0;padding:8px;" class="sg-empty">${t('loading.loading')}</div>`;
  if (summary) summary.textContent = '';
  let top = null;
  try { top = await statsFetchTop(_rankDays, force); }
  catch { list.innerHTML = `<div style="font-size: 14px;color:#9aa4e0;padding:8px;" class="sg-empty">${t('set.statusOffline')}</div>`; return; }
  const rows = Object.entries(top.byLobby || {})
    .map(([lobby, v]) => ({ lobby, ...v }))
    .sort((a, b) => a.rank - b.rank);
  if (!rows.length) {
    list.innerHTML = `<div style="font-size: 14px;color:#9aa4e0;padding:8px;" class="sg-empty">${t('set.rankEmpty')}</div>`;
    return;
  }
  // 參與人數取各間去重數的最大值（不同間有重疊，這是下界，誠實不灌水）
  const parts = Math.max(0, ...rows.map(r => r.installs || 0));
  if (summary) summary.textContent = t('set.rankSummary', { days: _rankDays, n: rows.length, m: parts });
  list.innerHTML = rows.map(r => {
    const medal = r.rank <= 3
      ? ICO.medal(['#ffd76b', '#cfd6ff', '#e8a06b'][r.rank - 1], r.rank)
      : `<span class="rankNo">${r.rank}</span>`;
    return `<div class="spaceRow">`
      + `<span class="sg-act">${medal}</span>`
      + `<span class="spaceName sg-cell">${escapeHtml(spaceLobbyDisplay(r.lobby))}</span>`
      + `<span class="spaceKey sg-cell">${escapeHtml(r.lobby)}</span>`
      + `<span class="sg-num">${ICO.eye} ${r.views}</span>`
      + `<span class="sg-num">${ICO.timer} ${fmtDur(r.seconds)}</span>`
      + `<span class="sg-num">${ICO.users} ${r.installs}</span>`
      + `</div>`;
  }).join('');
}

// 群組卡片：標題列（箭頭／名稱／數量·大小）＋內容 grid
function spaceGroupCard(id, title, rowsHtml, sub, collapsed) {
  return `<section class="spaceGroup${collapsed ? ' collapsed' : ''}" data-group="${id}">`
    + `<button class="spaceGroupHead" data-group="${id}" aria-expanded="${collapsed ? 'false' : 'true'}">`
    + `<span class="sg-arrow" aria-hidden="true">▾</span>`
    + `<span class="sg-title">${escapeHtml(title)}</span>`
    + `<span class="sg-sub">${escapeHtml(sub)}</span>`
    + `</button>`
    + `<div class="spaceGrid sg-spaces">${rowsHtml}</div>`
    + `</section>`;
}

function renderSpaceList() {
  if (!setSpaceList) return;
  const usedBy = spaceUsedBy();
  const q = (_spaceQuery || '').toLowerCase();
  const packs = _spaceInfo?.packs || [];
  const byKey = new Map(packs.map(p => [p.key, p]));
  const matchPack = (p) => {
    if (!q) return true;
    const dn = spacePackName(p);
    return p.key.toLowerCase().includes(q) || String(p.name || '').toLowerCase().includes(q)
        || dn.title.toLowerCase().includes(q);
  };
  const matchMiss = (m) => !q || m.key.toLowerCase().includes(q)
    || spaceLobbyDisplay(m.key).toLowerCase().includes(q);
  const sortName = (ta, tb) => ta.localeCompare(tb, undefined, { sensitivity: 'base' });
  const sortPacks = (arr) => [...arr].sort((a, b) => _spaceSort === 'name'
    ? sortName(spacePackName(a).title, spacePackName(b).title)
    : (b.size - a.size) || a.key.localeCompare(b.key));

  // 系統包固定 core → meta → intro（大小排序對三列沒有意義）
  const SYS_ORDER = { core: 0, meta: 1, intro: 2 };
  const sys = packs.filter(p => p.kind in SYS_ORDER && matchPack(p))
    .sort((a, b) => SYS_ORDER[a.kind] - SYS_ORDER[b.kind]);
  const voice = sortPacks(packs.filter(p => (p.kind === 'voice' || p.kind === 'voice-m4a') && matchPack(p)));
  const bgmPk = sortPacks(packs.filter(p => p.kind === 'bgm' && matchPack(p)));
  const other = sortPacks(packs.filter(p => !(p.kind in SYS_ORDER)
    && !['lobby', 'voice', 'voice-m4a', 'bgm'].includes(p.kind) && matchPack(p)));

  // 大廳：已安裝與「可下載」分開兩組。混在一起排序時，近 300 間待裝會把
  // 已安裝的清單淹掉；分組後預設收合待裝那組，需要時再展開或搜尋。
  const instLob = [];
  const missLob = [];
  const seen = new Set();
  try {
    const missByKey = new Map();
    for (const m of spaceMissingLobbies()) missByKey.set(m.key, m);
    for (const key of (ORDER || [])) {
      try { if (lobbyGroupInfo(key).isDup) continue; } catch { continue; }
      seen.add(key);
      const p = byKey.get('lobby/' + key);
      const m = missByKey.get(key);
      if (p) { if (matchPack(p)) instLob.push(p); }
      else if (m && matchMiss(m)) missLob.push(m);
    }
    // manifest 沒列但本地有的 lobby 包（資源複本等）也顯示，避免刪不掉
    for (const p of packs) {
      if (p.kind !== 'lobby' || !matchPack(p)) continue;
      const lk = p.key.replace(/^lobby\//, '');
      if (!seen.has(lk)) instLob.push(p);
    }
  } catch {}
  const sortRows = (arr, nameOf, sizeOf) => arr.sort((a, b) => _spaceSort === 'name'
    ? sortName(nameOf(a), nameOf(b))
    : (sizeOf(b) - sizeOf(a)) || sortName(nameOf(a), nameOf(b)));
  sortRows(instLob, p => spacePackName(p).title, p => p.size);
  sortRows(missLob, m => spaceLobbyDisplay(m.key), m => m.bytes);

  const sumSize = (arr) => arr.reduce((a, p) => a + (p.size || 0), 0);
  const groups = [];
  if (sys.length) {
    groups.push({
      id: 'system', title: t('set.space.groupSystem'),
      rows: sys.map(p => spaceInstalledRow(p, usedBy)),
      sub: t('set.space.groupMeta', { n: sys.length, size: fmtBytes(sumSize(sys)) }),
    });
  }
  if (voice.length) {
    groups.push({
      id: 'voice', title: t('set.space.groupVoice'),
      rows: voice.map(p => spaceInstalledRow(p, usedBy)),
      sub: t('set.space.groupMeta', { n: voice.length, size: fmtBytes(sumSize(voice)) }),
    });
  }
  if (instLob.length) {
    groups.push({
      id: 'lobby', title: t('set.space.groupLobby'),
      rows: instLob.map(p => spaceInstalledRow(p, usedBy)),
      sub: t('set.space.groupMeta', { n: instLob.length, size: fmtBytes(sumSize(instLob)) }),
    });
  }
  if (missLob.length) {
    // 待裝：大小是 manifest 標稱下載量（含語音），不是目前佔用
    const missBytes = missLob.reduce((a, m) => a + (m.bytes || 0), 0);
    groups.push({
      id: 'missing', title: t('set.space.groupMissing'),
      rows: missLob.map(spaceMissingRow),
      sub: t('set.space.groupMeta', { n: missLob.length, size: fmtBytes(missBytes) }),
    });
  }
  if (bgmPk.length) {
    groups.push({
      id: 'bgm', title: t('set.space.groupBgm'),
      rows: bgmPk.map(p => spaceInstalledRow(p, usedBy)),
      sub: t('set.space.groupMeta', { n: bgmPk.length, size: fmtBytes(sumSize(bgmPk)) }),
    });
  }
  if (other.length) {
    groups.push({
      id: 'other', title: t('set.space.groupOther'),
      rows: other.map(p => spaceInstalledRow(p, usedBy)),
      sub: t('set.space.groupMeta', { n: other.length, size: fmtBytes(sumSize(other)) }),
    });
  }

  // 搜尋時一律展開（收合會把命中的列藏起來）
  const html = groups.map(g => spaceGroupCard(g.id, g.title, g.rows.join(''), g.sub,
    !q && _spaceCollapsed.has(g.id))).join('');
  setSpaceList.innerHTML = html || `<div class="sg-empty">${t('set.space.empty')}</div>`;
  // 動態注入的列帶 data-i18n-title（刪除/必要資源 tooltip）——applyI18n 只在
  // 初始化與切語言時跑，不補這行就會永遠停在模板裡的繁中原文。
  applyI18n(setSpaceList);
}

// ---- 列表事件（委派一次；列會整個重繪，逐列綁定會累積 listener）----
if (setSpaceList) {
  setSpaceList.addEventListener('click', async (e) => {
    const head = e.target.closest('.spaceGroupHead');
    if (head) {
      const id = head.dataset.group;
      const sec = head.parentElement;
      if (_spaceCollapsed.has(id)) _spaceCollapsed.delete(id);
      else _spaceCollapsed.add(id);
      const collapsed = _spaceCollapsed.has(id);
      sec?.classList.toggle('collapsed', collapsed);
      head.setAttribute('aria-expanded', String(!collapsed));
      return;
    }
    const del = e.target.closest('.spaceDel');
    if (del) {
      const key = del.dataset.key;
      if (!await showConfirm({
        title: t('set.space.confirmTitle'),
        msg: t('set.space.confirm', { key }),
        ok: t('set.space.delete'), danger: true,
      })) return;
      del.disabled = true;
      try {
        await window.ba.assetsManageDelete([key]);
        _spaceBroken = {};
        setSpaceMessage('');
        await refreshSpaceManager();
        await refreshSettingsAssets();
      } finally {
        del.disabled = false;
      }
      return;
    }
    const dl = e.target.closest('.spaceDl');
    if (!dl) return;
    const key = dl.dataset.key;
    if (!key || _spaceDownloading.has(key)) return;
    _spaceDownloading.add(key);
    _spaceProgress.delete(key);
    renderSpaceList();
    try {
      // quiet：不彈中央遮罩（會蓋住設定頁）；進度就地更新在這一列
      await ensureLobbyAssets(key, {
        quiet: true,
        onProgress: (p) => updateSpaceProgress(key, p),
      });
    } catch (err) {
      console.warn('[space] 下載大廳失敗', key, err?.message);
    } finally {
      _spaceDownloading.delete(key);
      _spaceProgress.delete(key);
    }
    _spaceBroken = {};
    setSpaceMessage('');
    await refreshSpaceManager();
    await refreshSettingsAssets();
  });
}

// 就地更新某一列的下載百分比（節流：chunk 級事件不重繪整個列表）
let _spaceProgAt = 0;
function updateSpaceProgress(key, p) {
  if (p?.percent != null) _spaceProgress.set(key, p.percent);
  const now = performance.now();
  if (now - _spaceProgAt < 120) return;
  _spaceProgAt = now;
  if (!setSpaceList) return;
  let row = null;
  try { row = setSpaceList.querySelector(`.spaceRow[data-lobby="${CSS.escape(key)}"]`); } catch {}
  if (!row) return;
  const info = row.querySelector('.sg-info');
  if (!info) return;
  const pct = _spaceProgress.get(key);
  info.innerHTML = `<span class="spaceKey">${escapeHtml(
    pct != null ? t('set.space.dlPct', { pct: Math.round(pct) }) : t('set.space.downloading'))}</span>`;
}

async function spaceDeleteKeys(keys) {
  keys = (keys || []).filter((k) => (_spaceInfo?.packs || []).some((p) => p.key === k && p.deletable));
  if (!keys.length) return;
  let bytes = 0;
  for (const k of keys) bytes += (_spaceInfo.packs.find((p) => p.key === k)?.size || 0);
  if (!await showConfirm({
    title: t('set.space.confirmTitle'),
    msg: t('set.space.confirmAll', { n: keys.length, size: fmtBytes(bytes) }),
    ok: t('set.space.delete'), danger: true,
  })) return;
  await window.ba.assetsManageDelete(keys);
  _spaceBroken = {};
  setSpaceMessage('');
  await refreshSpaceManager();
  await refreshSettingsAssets();
}

function toggleSettingsPanel(force) {
  // force 可能是 addEventListener 傳入的 Event 物件（truthy）——只接受真正的 boolean。
  const open = typeof force === 'boolean' ? force : !settingsPanel.classList.contains('open');
  // 自開追蹤（BA_DEBUG.layout）：記錄是誰打開設定面板（查 Tap 後自開用）
  if (open && BA_DEBUG.layout) {
    try {
      const stk = new Error('trace').stack.split('\n').slice(1, 6).join(' <- ');
      window.__lastSettingsStack = { at: Date.now(), force: String(force), stack: stk };
      console.warn('[trace] settings opened', stk);
    } catch {}
  }
  if (open) {
    exportPanel.classList.remove('open');
    sidePanel.classList.remove('open');
    syncSettingsLangSegs();
    syncVoiceLangSegs();
    syncSettingsEffectCks();
    refreshSettingsAssets();
    refreshSpaceManager();
  }
  settingsPanel.classList.toggle('open', open);
  settingsBackdrop?.classList.toggle('open', open);
  if (open) switchSettingsTab('main');   // 開啟預設回設定頁
  // 焦點衛生：關閉時若焦點還在面板內（或開面板的鈕上），收回 body；
  // 否則之後按 Space/Enter 會重新觸發隱藏按鈕（Esc 關閉後最常見）。
  if (!open) {
    try {
      const ae = document.activeElement;
      if (ae && ae !== document.body && (settingsPanel.contains(ae) || ae === btnCtlSettings || ae === btnCtlRank)) ae.blur();
    } catch {}
  }
}

// ---- 直向小螢幕：提示橫向使用 ----
let _rotateDismissed = false;
function syncRotateHint() {
  const el = document.getElementById('rotateHint');
  if (!el) return;
  let portrait = false, narrow = false;
  try {
    portrait = !!window.matchMedia?.('(orientation: portrait)').matches;
    narrow = !!window.matchMedia?.('(max-width: 640px)').matches;
  } catch {}
  el.classList.toggle('open', !!(portrait && narrow && !_rotateDismissed));
}
// ---- 設定／關於／管理空間分頁（共用視窗）----
function switchSettingsTab(tab) {
  for (const k of ['Main', 'Wall', 'Space', 'Rank', 'Exp', 'About']) {
    document.getElementById('setTab' + k).style.display = tab === k.toLowerCase() ? '' : 'none';
    document.getElementById('setTabBtn' + k)?.classList.toggle('on', tab === k.toLowerCase());
  }
  settingsPanel.scrollTop = 0;   // 分頁共用同一捲動容器，切頁回頂部
  if (tab === 'about') { syncAboutSection(); fitSteamWidget(); }
  if (tab === 'space') refreshSpaceManager();
  if (tab === 'rank') renderRankList();
  if (tab === 'wall') refreshWallTab();
}

// ---- 桌布分頁狀態同步（wallpaper.js host → UI）----
let _wallStatus = null;
function wallSegSync(fps) {
  document.querySelectorAll('#setWallFpsSegs button').forEach((b) => {
    b.classList.toggle('on', Number(b.dataset.f) === Number(fps));
  });
}
// 桌布大廳列表（取代下拉選單）：搜尋＋圖示列，點擊即換（無縫熱替換）
let _wallLobbyQuery = '';
function renderWallLobbyList(current) {
  const list = document.getElementById('setWallList');
  if (!list) return;
  const q = (_wallLobbyQuery || '').toLowerCase();
  const frag = document.createDocumentFragment();
  const mkRow = (key, label, ico, hint) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sb-item' + ((key || '') === (current || '') ? ' cur' : '');
    b.dataset.key = key || '';
    if (ico) {
      const img = document.createElement('img');
      img.className = 'sb-ico';
      img.src = assetUrl(`assets/students/${ico}`);
      img.alt = '';
      b.appendChild(img);
    }
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = label;
    b.appendChild(name);
    // 同名不同造型（labels 為空）時補上 key，否則列表上兩列「栗村愛莉」分不出來
    if (hint) {
      const h = document.createElement('span');
      h.className = 'sb-keyhint';
      h.textContent = hint;
      h.title = hint;
      b.appendChild(h);
    }
    return b;
  };
  // 重名統計（造型標籤為空時才需要 keyhint）
  const nameCount = {};
  for (const key of ORDER) {
    const d = (studentDisplay(studentForLobby(key)) || prettyName(key)).toLowerCase();
    nameCount[d] = (nameCount[d] || 0) + 1;
  }
  if (!q) frag.appendChild(mkRow('', t('set.wall.followPlayer'), null));
  let shown = 0;
  for (const key of ORDER) {
    const info = lobbyGroupInfo(key);
    const rec = studentForLobby(key);
    const disp = studentDisplay(rec) || prettyName(key);
    const label = disp + (info.labels.length ? ' · ' + info.labels.join(' ') : '');
    if (q && !(label.toLowerCase().includes(q) || key.toLowerCase().includes(q))) continue;
    const ico = STUDENT_ICONS[costumeIconKey(key) || info.core] || STUDENT_ICONS[info.core];
    const hint = (!info.labels.length && (nameCount[disp.toLowerCase()] || 0) > 1) ? key : '';
    frag.appendChild(mkRow(key, label, ico, hint));
    shown++;
  }
  if (q && shown === 0) {
    const d = document.createElement('div');
    d.className = 'sb-empty';
    d.textContent = t('set.wall.noMatch');
    frag.appendChild(d);
  }
  list.replaceChildren(frag);
}
// ---- 桌布啟動過渡：_wallStarting 起至「active 且全部 worker ready」----
// worker 載資產需數秒，期間按鈕/狀態列顯示「啟動中…」並鎖鈕，避免「已啟動但桌面還沒變」空窗。
let _wallStarting = false;
function wallBootPending(s) {
  return _wallStarting && !(s?.active && s.workers?.length && s.workers.every((w) => w.ready));
}
function syncWallRunState(s) {
  const booting = wallBootPending(s);
  const st = document.getElementById('setWallStatus');
  if (st) {
    st.textContent = booting
      ? t('set.wall.starting')
      : (s.active
        ? (s.paused ? t('set.wall.statusPaused') : t('set.wall.statusOn', { n: Math.max(1, s.workers.length) }))
        : t('set.wall.statusOff'));
  }
  const btn = document.getElementById('setWallToggle');
  if (btn) {
    btn.disabled = booting;
    btn.textContent = booting ? t('set.wall.starting') : (s.active ? t('set.wall.stop') : t('set.wall.start'));
  }
}
function pollWallBoot() {
  const t0 = Date.now();
  const timer = setInterval(async () => {
    let s = null;
    try { s = await window.ba.wallpaperStatus(); } catch {}
    // 就緒（或 20s 逾時保險）→ 解除過渡；期間只輕量刷新狀態列＋按鈕，不重建大廳列表
    if (!s || !wallBootPending(s) || Date.now() - t0 > 20000) {
      _wallStarting = false;
      clearInterval(timer);
      refreshWallTab();
      return;
    }
    syncWallRunState(s);
  }, 600);
}
async function refreshWallTab() {
  if (!window.ba?.wallpaperStatus) return;
  let s = null;
  try { s = await window.ba.wallpaperStatus(); } catch {}
  if (!s) return;
  _wallStatus = s;
  renderWallLobbyList(s.config.lobby);
  syncWallRunState(s);
  const cks = {
    setWallSoundCk: !!s.config.sound,
    setWallInteractCk: !!s.config.interact,
    setWallFullCk: !!s.config.pauseFullscreen,
    setWallBatteryCk: !!s.config.pauseBattery,
    setWallAutostartCk: !!s.autostart,
  };
  for (const [id, v] of Object.entries(cks)) {
    const el = document.getElementById(id);
    if (el) el.checked = v;
  }
  wallSegSync(s.config.fps);
  const note = document.getElementById('setWallNote');
  if (note) {
    const c = s.capabilities || {};
    const bits = [];
    if (c.x11Available === false) bits.push(t('set.wall.noteWayland'));
    if (c.workerW) bits.push(t('set.wall.noteWin'));
    if (c.fullscreenPause === false) bits.push(t('set.wall.noteNoFs'));
    note.textContent = bits.join(' ');
  }
}
// ---- Steam widget 自動縮放（原生 646px，窄視窗等比縮）----
function fitSteamWidget() {
  const wrap = document.getElementById('steamWidgetWrap');
  const frame = document.getElementById('steamWidget');
  if (!wrap || !frame) return;
  const w = wrap.clientWidth || 646;
  const s = Math.min(1, w / 646);
  frame.style.transform = `scale(${s})`;
  wrap.style.height = `${Math.round(190 * s)}px`;
}
function syncAboutSection() {
  const row = document.getElementById('setDesktopDlRow');
  if (!row) return;
  let isElectron = false;
  try { isElectron = !!window.ba?.__electron; } catch {}
  row.style.display = isElectron ? 'none' : '';
}


function showRecBadge(duration) {
  recTime.textContent = '0:00';
  recDur.textContent = fmtClock(duration);
  recBadge.classList.add('show');
}
function hideRecBadge() { recBadge.classList.remove('show'); }

// 解析度：比例列（expRatio）＋常駐 W×H 輸入框連動。輸出四捨五入到偶數（H.264 yuv420p）。
async function resolveExportSize() {
  const w = clamp(Math.round(+expCustomW.value || 0), 64, 7680) & ~1;
  const h = clamp(Math.round(+expCustomH.value || 0), 64, 4320) & ~1;
  if (w > 0 && h > 0) return { w, h };
  return { w: app.renderer.width, h: app.renderer.height };
}

// 比例連動：改一欄、另一欄按比例跟著變（偶數化＋上下限內再反推，保持比例精確）。
function expRatioWH() {
  const m = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(segVal('expRatio') || '16:9');
  const a = m ? +m[1] : 16, b = m ? +m[2] : 9;
  return (a > 0 && b > 0) ? [a, b] : [16, 9];
}
function fitExpSize(fromW = true) {
  const [a, b] = expRatioWH();
  if (fromW) {
    let w = clamp(Math.round(+expCustomW.value || 0), 64, 7680);
    let h = Math.round((w * b) / a);
    if (h > 4320) { h = 4320; w = Math.round((h * a) / b); }
    if (h < 64) { h = 64; w = Math.round((h * a) / b); }
    expCustomW.value = w & ~1;
    expCustomH.value = h & ~1;
  } else {
    let h = clamp(Math.round(+expCustomH.value || 0), 64, 4320);
    let w = Math.round((h * a) / b);
    if (w > 7680) { w = 7680; h = Math.round((w * b) / a); }
    if (w < 64) { w = 64; h = Math.round((w * b) / a); }
    expCustomW.value = w & ~1;
    expCustomH.value = h & ~1;
  }
}
function expFpsSet(v, src) {
  v = clamp(Math.round(+v || 30), 10, 60);
  if (src !== expFpsR && expFpsR) expFpsR.value = v;
  if (src !== expFpsN && expFpsN) expFpsN.value = v;
  return v;
}

// ---- 語音時間軸 ----
// 從 lobby_voice_schedule.json 把指定動畫的語音事件展開成 {start, end, voiceId, text,
// dtype, lang}，end = 事件時間 + 實際語音長度（probeVoiceLength 有快取）。
async function buildVoiceTimeline(animName, duration) {
  const schAnim = SCHEDULE?.lobbies?.[currentLobby]?.animations?.[animName];
  const lines = schAnim?.voice || [];
  const out = [];
  for (const l of lines) {
    if (!l || typeof l.name !== 'string') continue;
    // Strip path-like prefixes (Sound/, Talk/, etc.) consistent with onAnimationEvent.
    const raw = l.name.replace(/^[A-Za-z]+\//, '');
    const lower = raw.toLowerCase();
    if (voiceSkip.has(lower)) continue;
    if (validVoices && !validVoices.has(lower)) continue;
    const len = await probeVoiceLength(raw);
    out.push({
      start: l.t,
      end: Math.min(duration, l.t + len),
      voiceId: raw,
      text: subtitleFor(raw),
      dtype: dialogTypeFor(raw),
      lang: subtitleLang(raw),
    });
  }
  out.sort((a, b) => a.start - b.start);
  return out;
}

// OfflineAudioContext 把語音混成一條 s16le PCM（不含 BGM — 動畫匯出不放 BGM，
// BGM 只有「匯出 BGM」會輸出原檔）。來源多為單聲道，接進立體 dest 會置中。
async function mixVoicePcm(timeline, duration) {
  if (!timeline || !timeline.length) return null;
  const sr = 44100;
  const total = Math.max(1, Math.ceil(duration * sr));
  let offline;
  try {
    offline = new OfflineAudioContext(2, total, sr);
  } catch (e) {
    console.warn('[anim] OfflineAudioContext 不可用，匯出無語音', e);
    return null;
  }
  for (const e of timeline) {
    if (e.start >= duration || !currentLobbyVoiceFolder) continue;
    try {
      const buf = await fetchRetry(voiceUrl(currentLobbyVoiceFolder, e.voiceId.toLowerCase())).then(r => r.arrayBuffer());
      const ab = await offline.decodeAudioData(buf);
      const src = offline.createBufferSource();
      src.buffer = ab;
      src.connect(offline.destination);
      src.start(Math.max(0, e.start));
    } catch (err) {
      console.warn('[anim] 語音混音失敗', e.voiceId, err);
    }
  }
  const rendered = await offline.startRendering();
  const n = rendered.length;
  const L = rendered.getChannelData(0);
  const R = rendered.numberOfChannels > 1 ? rendered.getChannelData(1) : L;
  const out = new Int16Array(n * 2);
  for (let i = 0; i < n; i++) {
    let l = L[i], r = R[i];
    l = l < -1 ? -1 : l > 1 ? 1 : l;
    r = r < -1 ? -1 : r > 1 ? 1 : r;
    out[i * 2] = l < 0 ? l * 0x8000 : l * 0x7fff;
    out[i * 2 + 1] = r < 0 ? r * 0x8000 : r * 0x7fff;
  }
  return { pcm: new Uint8Array(out.buffer), sampleRate: sr, channels: 2 };
}

// ---- 對話框繪進 canvas ----
// readPixels 只拍得到 WebGL canvas，DOM 對話框不會入鏡；這裡用與 #chatDialog 相同
// 的 CSS 規則（9-slice Lobby_balloon/2.png、padding、min-height、字體/行高/間距、
// positionChat 錨點 + flip）把氣泡直接畫上輸出畫布。
function balloonFont(lang) {
  // 與 #chatDialog 的 --chatFont 同步（導出畫面必須跟螢幕一致）：
  // ja/kr/en 以 BA MalgunGothic 領頭（見 index.html 對話框字體統一輪）
  if (lang === 'ja' || lang === 'jp') return `'BA MalgunGothic','Malgun Gothic','Noto Sans JP','Noto Sans TC',sans-serif`;
  if (lang === 'en') return `'BA MalgunGothic','Malgun Gothic','BA NotoSans','Noto Sans','Segoe UI',sans-serif`;
  // kr 以前落到 TC 堆疊（Hangul 只能靠系統 fallback，導出畫面的字距/換行與
  // 螢幕上的 #chatDialog（BA MalgunGothic → BA NotoSansKR）不一致
  if (lang === 'kr') return `'BA MalgunGothic','Malgun Gothic','BA NotoSansKR','Noto Sans KR','Malgun Gothic',sans-serif`;
  return `'BA NotoSansTC','Noto Sans TC','Microsoft JhengHei','PingFang TC',sans-serif`;
}
function wrapCanvasText(ctx, text, maxW) {
  const lines = [];
  for (const raw of String(text).split('\n')) {
    if (raw === '') { lines.push(''); continue; }
    let line = '';
    for (const ch of raw) {
      const test = line + ch;
      if (line && ctx.measureText(test).width > maxW) { lines.push(line); line = ch; }
      else line = test;
    }
    lines.push(line);
  }
  return lines;
}
function loadBalloonImages() {
  return new Promise((res) => {
    if (!balloonImg) {
      balloonImg = new Image();
      balloonImg.src = assetUrl('assets/ui/Lobby_balloon.png');
      balloonImg2 = new Image();
      balloonImg2.src = assetUrl('assets/ui/Lobby_balloon2.png');
    }
    const ok = () => balloonImg.complete && balloonImg2.complete;
    if (ok()) return res(true);
    const done = () => (ok() ? res(true) : res(false));
    balloonImg.onload = done;
    balloonImg2.onload = done;
    setTimeout(() => res(ok()), 3000);
  });
}
function drawNineSlice(c2, img, boxX, boxY, bw, bh, bs, brd, flip) {
  const [t, r, b, l] = brd;
  const sw = img.naturalWidth, sh = img.naturalHeight;
  const mw = sw - l - r, mh = sh - t - b;
  const tl = l * bs, tr = r * bs, tt = t * bs, tb = b * bs;
  const slice = (sx, sy, sw2, sh2, dx, dy, dw, dh) => {
    if (dw <= 0 || dh <= 0 || sw2 <= 0 || sh2 <= 0) return;
    c2.drawImage(img, sx, sy, sw2, sh2, dx, dy, dw, dh);
  };
  c2.save();
  if (flip) {
    c2.translate(boxX + bw / 2, boxY + bh / 2);
    if (flip & 1) c2.scale(-1, 1);
    if (flip & 2) c2.scale(1, -1);
    c2.translate(-(boxX + bw / 2), -(boxY + bh / 2));
  }
  slice(0, 0, l, t, boxX, boxY, tl, tt);
  slice(sw - r, 0, r, t, boxX + bw - tr, boxY, tr, tt);
  slice(0, sh - b, l, b, boxX, boxY + bh - tb, tl, tb);
  slice(sw - r, sh - b, r, b, boxX + bw - tr, boxY + bh - tb, tr, tb);
  slice(l, 0, mw, t, boxX + tl, boxY, bw - tl - tr, tt);
  slice(l, sh - b, mw, b, boxX + tl, boxY + bh - tb, bw - tl - tr, tb);
  slice(0, t, l, mh, boxX, boxY + tt, tl, bh - tt - tb);
  slice(sw - r, t, r, mh, boxX + bw - tr, boxY + tt, tr, bh - tt - tb);
  slice(l, t, mw, mh, boxX + tl, boxY + tt, bw - tl - tr, bh - tt - tb);
  c2.restore();
}
// 畫一幀白閃（mirror of #whiteflash, drawn into the export canvas like the
// balloon — readPixels 拍不到 DOM 疊層）。在氣泡之前畫：遊戲的 post-processing
// 作用於相機畫面，NGUI 對話框在它之上。
function drawExportWhiteFlash(c2, vw, vh, alpha, color) {
  if (alpha <= 0) return;
  c2.save();
  c2.globalAlpha = clamp(alpha, 0, 1);
  c2.fillStyle = color || '#fff';
  c2.fillRect(0, 0, vw, vh);
  c2.restore();
}

// 畫一幀氣泡。layout 完全對應 #chatDialog CSS + positionChat()（以輸出寬度為 vw）。
function drawExportBalloon(c2, vw, vh, line) {  if (!balloonImg || !balloonImg2) return;
  const bs = vw / 3000;
  const isThink = line.dtype === 'Think';
  const img = isThink ? balloonImg2 : balloonImg;
  const padL = (isThink ? 130 : 79) * bs, padR = (isThink ? 52 : 59) * bs;
  const padT = (isThink ? 43 : 45) * bs, padB = (isThink ? 47 : 44) * bs;
  const minH = (isThink ? 90 : 89) * bs;
  const maxW = 740 * bs;
  const fontSize = 52 * bs, lineH = 68 * bs, ls = -2 * bs;
  const fam = balloonFont(line.lang || '');
  const prevLs = c2.letterSpacing;
  c2.font = `${fontSize}px ${fam}`;
  c2.letterSpacing = ls + 'px';
  const lines = wrapCanvasText(c2, line.text || '', maxW);
  let maxLineW = 0;
  for (const l of lines) { const w = c2.measureText(l).width; if (w > maxLineW) maxLineW = w; }
  c2.letterSpacing = prevLs;

  const textH = (lines.length - 1) * lineH + 48 * bs;   /* 首行緊貼 48u，其餘整行 68u */
  const bw = Math.ceil(maxLineW) + padL + padR;
  const bh = Math.max(minH, Math.ceil(textH) + padT + padB);

  const a = CHAT_ANCHORS[currentLobby] || { tx: 0, ty: 0, skY: -962 };
  let tx = a.tx, ty = a.ty;
  if (isThink) { tx += (a.thinkOffsetX || 0); ty += (a.thinkOffsetY || 0); }
  const flip = a.flip || 0;
  const skUp = -a.skY;
  const g = spine ? spine.toGlobal({ x: 0, y: 0 }) : { x: vw / 2, y: vh };
  let x = g.x + tx * bs;
  if (flip & 1) x = g.x - tx * bs - bw;
  let y = g.y - (skUp + ty) * bs;
  const maxX = vw - bw - 6;
  if (x < 6) x = 6;
  if (x > maxX) x = maxX;
  if (y < 6) y = 6;
  if (y + bh > vh - 6) y = vh - 6 - bh;
  if (y < 6) y = 6;

  drawNineSlice(c2, img, x, y, bw, bh, bs, isThink ? [85, 50, 55, 130] : [84, 50, 60, 80], flip);

  const contentH = bh - padT - padB;
  const textTop = padT;   /* 頂固定：字從框頂＋padT 開始（遊戲同），不垂直置中 */
  c2.save();
  c2.font = `${fontSize}px ${fam}`;
  c2.letterSpacing = ls + 'px';
  c2.fillStyle = '#3E444A';
  c2.textBaseline = 'top';
  c2.textAlign = 'left';
  for (let i = 0; i < lines.length; i++) c2.fillText(lines[i], x + padL, y + textTop + i * lineH);
  c2.restore();
  c2.letterSpacing = '0px';
}

// ---- 逐幀動畫匯出主流程 ----
async function startAnimExport() {
  if (!spine || animActive || exporting) return;
  // 網頁版無 ffmpeg 後端：shim 回 false，之前會靜悄悄什麼都不發生
  if (!IS_ELECTRON) { closeExportPanel(); showErr(t('exp.webOnly')); return; }
  // 先確認 ffmpeg 存在：否則要等到整段動畫錄完才失敗（幾分鐘白等）
  try {
    const ff = await window.ba?.ffmpegAvailable?.();
    if (ff && ff.ok === false) { closeExportPanel(); showErr(t('exp.ffmpegMissing')); return; }
  } catch {}
  const clipType = exportClipType();
  const fps = expFpsSet(expFpsN ? expFpsN.value : 30);
  const fmt = segVal('expFmt') || 'mp4';
  const withVoice = expVoice.checked;
  const withDialog = expDialog.checked;

  let animName, track1 = null, track2 = null;
  if (clipType === 'talk') {
    const m = expTalkSel.value;
    if (!m || !has(m)) { showErr(t('msg.noTalk')); return; }
    animName = m;
    track1 = m;
    const a2 = m.replace(/_M$/, '_A');
    track2 = has(a2) ? a2 : null;
  } else if (clipType === 'start') {
    const startClip = resolveStartClip();
    if (!startClip) { showErr(t('msg.noStartIdle')); return; }
    animName = startClip;
  } else {
    animName = idleClip || 'Idle_01';
  }
  const clipDur = has(animName) ? (spine.state.data.skeletonData.findAnimation(animName)?.duration || 10) : 10;
  const duration = clipDur;

  exporting = true;
  animActive = true;
  animAbort = false;

  // 先停 ticker / autoUpdate：後續 await（語音混音、儲存對話框）期間動畫不能推進
  app.ticker.stop();
  animPrevAutoUpdate = spine.autoUpdate;
  spine.autoUpdate = false;
  spine.state.timeScale = 1;

  memoryLobbySkip();          // 先固定 Idle 底
  clearTimers();
  scheduleAutonomy();         // 取消隨機說話

  // setAnimation 一律會 crossfade（mix，本資料 0.2s = SkeletonData.defaultMix）。若直接開始輸出，
  // 片頭幾幀會混入舊動畫 pose，影片頭尾對不上（loop 播放會有明顯接縫）。
  // 先把 track0 的 transition 跑完、倒帶到 loop 起點，頭部即為乾淨的 Idle pose。
  const _t0 = spine.state.getCurrent(0);
  if (_t0) {
    const _settle = (_t0.mixDuration || 0) + 0.05;
    if (_settle > 0) spine.update(_settle);
    const _cur = spine.state.getCurrent(0);
    if (_cur && _cur.animation === _t0.animation) {
      _cur.trackTime = 0;
      spine.update(0);
    }
  }

  if (clipType === 'talk') {
    setAnimationWithClipMix(1, track1, false);
    if (track2) setAnimationWithClipMix(2, track2, false);
    else spine.state.setEmptyAnimation(2, 0.3);
  } else if (clipType === 'start') {
    spine.state.setEmptyAnimation(1, 0.3);
    spine.state.setEmptyAnimation(2, 0.3);
    setAnimationWithClipMix(0, animName, false);   // animName = resolveStartClip()
    startIntroClock();
  } else {
    restTracks();             // idle：清掉可能殘留的 talk/摸頭 track
  }

  const timeline = (clipType === 'idle' || !withVoice) ? [] : await buildVoiceTimeline(animName, duration);
  const audio = timeline.length ? await mixVoicePcm(timeline, duration) : null;

  recRestore = { resizeTo: app.renderer.resizeTo, w: app.renderer.width, h: app.renderer.height };
  const { w, h } = await resolveExportSize();
  if (w !== app.renderer.width || h !== app.renderer.height) {
    try {
      app.renderer.resizeTo = null;
      app.renderer.resize(w, h);
      await nextFrame();
      fitScene();
      // resize 會清空已合成幀；手動步進迴圈的 render 不保證 present，
      // 先呈一幀避免錄製中預覽全黑（與迴圈內每 15 幀的 present 呼應）。
      app.render();
      await nextFrame();
      await nextFrame();
    } catch (e) {
      console.warn('[anim] resize 失敗，改用視窗解析度', e);
      await restoreRendererState();
    }
  }
  recSizeStr = `${app.renderer.width}x${app.renderer.height}`;

  const total = Math.max(1, Math.round(duration * fps));
  const dt = 1 / fps;
  const ext = fmt === 'mp4' ? 'mp4' : 'webm';
  const clipTag = clipType === 'idle' ? 'idle' : clipType === 'start' ? 'start' : 'talk';
  const sess = await window.ba.startAnimVideo({
    w: app.renderer.width,
    h: app.renderer.height,
    fps,
    duration,
    ext,
    defaultName: `${currentLobby}_${clipTag}_${Math.round(duration)}s_${recSizeStr}.${ext}`,
    audioPcm: audio ? audio.pcm : null,
    sampleRate: audio ? audio.sampleRate : 44100,
    channels: audio ? audio.channels : 2,
    labels: { title: t('exp.title'), videoFilter: t('dlg.filterVideo', { ext }), allFiles: t('dlg.allFiles') },
  });
  if (!sess || sess.canceled) { await cleanupAnimExport(); return; }
  if (sess.error) { await cleanupAnimExport(); showErr(t('msg.expStartFail', { err: tMainErr(sess.error) })); return; }

  document.body.classList.add('recording');

  let balloonReady = false;
  if (withDialog && timeline.length) {
    try {
      await document.fonts.ready;
      await Promise.all([
        document.fonts.load('52px "BA NotoSansTC"'),
        document.fonts.load('52px "BA MalgunGothic"'),
        document.fonts.load('52px "BA NotoSans"'),
      ]);
      balloonReady = await loadBalloonImages();
    } catch (e) {
      console.warn('[anim] 對話框資源預載失敗', e);
    }
  }

  showRecBadge(duration);
  log(`動畫匯出開始: ${clipType} ${duration}s ${recSizeStr} ${fps}fps ${ext} frames=${total} voice=${timeline.length}`);

  const vw = app.renderer.width, vh = app.renderer.height;
  const need = vw * vh * 4;
  if (!animPixels || animPixels.length !== need) animPixels = new Uint8Array(need);
  if (!animScratchCanvas) animScratchCanvas = document.createElement('canvas');
  const scratch = animScratchCanvas;
  if (scratch.width !== vw || scratch.height !== vh) { scratch.width = vw; scratch.height = vh; }
  const c2 = scratch.getContext('2d');
  c2.imageSmoothingEnabled = true;
  c2.imageSmoothingQuality = 'high';
  // readPixels 的內容是 bottom-up（第一列在最底下）。putImageData 會忽略
  // canvas transform，所以以前那組 translate/scale 沒生效、影片是上下顛倒的。
  // 先把原始資料放進 flip canvas，再用 drawImage（會套用 transform）翻正。
  if (!animFlipCanvas) animFlipCanvas = document.createElement('canvas');
  const flip = animFlipCanvas;
  if (flip.width !== vw || flip.height !== vh) { flip.width = vw; flip.height = vh; }
  const f2 = flip.getContext('2d');

  let tlIdx = 0;
  for (let i = 0; i < total; i++) {
    if (animAbort) break;
    const T = i / fps;
    spine.update(dt);
    advanceIntroClock(dt);
    try {
      app.render();
      const gl = app.canvas.getContext('webgl2') || app.canvas.getContext('webgl');
      gl.readPixels(0, 0, vw, vh, gl.RGBA, gl.UNSIGNED_BYTE, animPixels);
      const img = new ImageData(new Uint8ClampedArray(animPixels.buffer, 0, need), vw, vh);
      f2.putImageData(img, 0, 0);
      c2.setTransform(1, 0, 0, 1, 0, 0);
      c2.translate(0, vh);
      c2.scale(1, -1);
      c2.drawImage(flip, 0, 0, vw, vh);
      c2.setTransform(1, 0, 0, 1, 0, 0);

      while (tlIdx < timeline.length && timeline[tlIdx].start <= T) tlIdx++;
      let active = null;
      if (tlIdx > 0) { const prev = timeline[tlIdx - 1]; if (prev.end > T) active = prev; }
      lipActive = !!active;
      const flashT = introFlashTime();
      const flashA = whiteFlashAlpha(flashT);
      drawExportWhiteFlash(c2, vw, vh, flashA, whiteFlashColor(flashT));
      tickWhiteFlash();
      exportBalloonActive = !!(balloonReady && active && active.text);
      if (exportBalloonActive) drawExportBalloon(c2, vw, vh, active);

      const blob = await new Promise((r) => scratch.toBlob(r, 'image/webp', 90));
      if (blob && blob.size) window.ba.animFrame(await blob.arrayBuffer());
    } catch (e) {
      console.error('[anim] 幀處理失敗', e);
      animAbort = true;
    }
    recTime.textContent = fmtClock(T);
    recDur.textContent = `${i + 1}/${total}`;
    // 錄製中預覽：重繪當前步進態＋留兩個 rAF 給合成器 present，
    // 否則手動 render 不呈幀、預覽全黑（迴圈本來就會 render，這裡只補 present）。
    if (i % 15 === 0) { app.render(); await nextFrame(); await nextFrame(); }
  }

  let res = null;
  if (animAbort) { window.ba.abortAnimVideo(); }
  else {
    try { res = await window.ba.finishAnimVideo(); } catch (e) { res = { error: e.message }; }
  }

  await cleanupAnimExport();
  if (res?.path) { log(`動畫匯出完成: ${res.path}`); showToast(t('msg.animSaved')); }
  else if (animAbort) log('動畫匯出已取消');
  else {
    // ffmpeg 相關失敗帶參數（結束碼/找不到執行檔），其餘走錯誤碼表
    const msg = (res?.error === 'ffmpeg_exit')
      ? t('err.ffmpeg_exit', { code: res.code ?? '?' })
      : (res?.error === 'ffmpeg_missing' ? t('err.ffmpeg_missing') : (tMainErr(res?.error) || t('msg.unknown')));
    showErr(t('msg.animFail', { err: msg }));
  }
}

function stopAnimExport(abort = false) {
  animAbort = true;
  if (abort) log('動畫匯出取消中…');
}

async function cleanupAnimExport() {
  animActive = false;
  exporting = false;
  lipActive = false;
  exportBalloonActive = false;
  hideRecBadge();
  document.body.classList.remove('recording');
  try { app.ticker.start(); } catch {}
  if (spine) {
    spine.autoUpdate = animPrevAutoUpdate;
    restTracks();              // 清掉匯出用的 track1/track2 殘留
    memoryLobbySkip();         // 回到 Idle 循環
  }
  await restoreRendererState();
  scheduleAutonomy();
}

async function restoreRendererState() {
  if (!recRestore) return;
  try {
    app.renderer.resizeTo = recRestore.resizeTo;
    app.renderer.resize(recRestore.w, recRestore.h);
    app.canvas.style.width = '';
    app.canvas.style.height = '';
    await nextFrame();
    fitScene();
  } catch (e) {
    console.warn('[anim] 復原 renderer 失敗', e);
  }
  recRestore = null;
}

// ---- 匯出 BGM（原檔複製，不做混音）----
async function exportBgm() {
  const file = bgmForLobby(currentLobby);
  if (!file) { showErr(t('msg.noBgm')); return; }
  try {
    const res = await window.ba.exportBgm({ filename: file, defaultName: file,
      labels: { title: t('exp.bgm'), audioFilter: t('dlg.audioFilter'), allFiles: t('dlg.allFiles') } });
    if (res?.canceled) log('BGM 匯出已取消');
    else if (res?.path) { log(`BGM 匯出完成: ${res.path}`); showToast(t('msg.bgmSaved')); }
    else showErr(t('msg.bgmFail', { err: tMainErr(res?.error) || t('msg.noResult') }));
  } catch (e) {
    showErr(t('msg.bgmFail', { err: friendlyErr(e) }));
  }
}

function updateClipUI() {
  const k = exportClipType();
  const isTalk = k === 'talk';
  const talks = spine ? animNames().filter(n => n.startsWith('Talk_') && n.endsWith('_M')).sort() : [];
  expTalkRow.style.display = isTalk ? '' : 'none';
  const canVoice = k !== 'idle';
  expDialogCk.classList.toggle('dis', !canVoice);
  if (!canVoice) expDialog.checked = false;
  for (const b of document.querySelectorAll('#expClip button')) {
    const bb = b.dataset.k;
    const dis = (bb === 'start' && !resolveStartClip()) || (bb === 'talk' && talks.length === 0);
    b.classList.toggle('dis', dis);
    if (dis && b.classList.contains('on')) {
      b.classList.remove('on');
      document.querySelector('#expClip button[data-k="idle"]').classList.add('on');
    }
  }
}
function updateResUI() {
  // 比例列切換 → 維持 W、重算 H
  fitExpSize(true);
}

// ---- asset loading ----
const IS_ELECTRON = typeof window !== 'undefined' && !!window.ba?.__electron;
// Electron prod 用 file: 載入 + app:// 協議服務資產；dev（vite http）與網頁版都用相對路徑
const IS_ELECTRON_PROD = IS_ELECTRON && location.protocol === 'file:';
// 網頁版（GitHub Pages）：無 Electron preload，由 ba-web.js 提供 window.ba
const WEB_MODE = typeof window !== 'undefined' && !IS_ELECTRON && !!window.ba;
function assetUrl(p) {
  return IS_ELECTRON_PROD ? 'app://' + p : p;
}

// 韌性抓取：實作在 ./net-retry.js（可單元測試）。這裡只負責把 'assets/…'
// 轉成實際 URL（app:// 或相對路徑）。
function fetchRetry(url, retries = 4) {
  return fetchWithRetry(url.startsWith('assets/') ? assetUrl(url) : url, { retries });
}

function prettyName(name) {
  return name.replace(/_home$/, '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

// ---- lobby grouping (same character -> one sidebar group) ----
// lobby_index.json keys come from resource-bundle names, so one character can
// appear several times: official costume variants (_swimsuit/_newyear/_ridingsuit/
// _casual), the Abydos "multi" lobbies (Lobby*_multi / UILobbySpecial2), _Teen
// packs, and plain resource copies (Airi0_home, *_home_GL) that duplicate the
// main lobby and should be hidden from the picker.
function lobbyGroupInfo(key) {
  const low = key.toLowerCase();
  let rest = low;
  let isDup = false;
  const labels = [];
  // Outer suffixes (strip repeatedly so e.g. Izumi_swimsuit_home_Teen resolves).
  while (true) {
    let changed = false;
    if (rest.endsWith('_home_gl')) { rest = rest.slice(0, -'_home_gl'.length); isDup = true; changed = true; }
    else if (rest.endsWith('_home')) { rest = rest.slice(0, -'_home'.length); changed = true; }
    else if (rest.endsWith('_gl')) { rest = rest.slice(0, -'_gl'.length); isDup = true; changed = true; }
    else if (rest.endsWith('_multi')) { rest = rest.slice(0, -'_multi'.length); labels.push(t('variant.multi')); changed = true; }
    else if (rest.endsWith('_teen')) { rest = rest.slice(0, -'_teen'.length); labels.push(t('variant.teen')); changed = true; }
    if (!changed) break;
  }
  if (rest.startsWith('lobby')) rest = rest.slice(5);
  // Inner costume suffixes (sit between the name and "_home").
  for (const [suf, key] of [['_swimsuit', 'variant.swimsuit'], ['_newyear', 'variant.newyear'], ['_ridingsuit', 'variant.ridingsuit'], ['_casual', 'variant.casual']]) {
    if (rest.endsWith(suf)) { rest = rest.slice(0, -suf.length); labels.push(t(key)); }
  }
  labels.reverse();
  // Airi0_home duplicates Airi_home -> treat the trailing 0 as a duplicate copy.
  if (rest.endsWith('0') && LOBBY_INDEX) {
    const target = rest.slice(0, -1) + '_home';
    if (Object.keys(LOBBY_INDEX).some(k => k.toLowerCase() === target)) {
      rest = rest.slice(0, -1);
      isDup = true;
    }
  }
  return { core: rest, labels, isDup };
}

// Per-costume sidebar icon key: keep the costume suffix (_swimsuit/...),
// strip only the outer suffixes (_home/_teen/_multi/_gl) and leading "lobby".
// e.g. hoshino_swimsuit_home -> hoshino_swimsuit. Returns null if nothing changes.
function costumeIconKey(key) {
  let rest = key.toLowerCase();
  if (rest.startsWith('lobby')) rest = rest.slice(5);
  let prev;
  do {
    prev = rest;
    for (const suf of ['_home_gl', '_home', '_teen', '_multi', '_gl']) {
      if (rest.endsWith(suf)) { rest = rest.slice(0, -suf.length); break; }
    }
  } while (rest !== prev);
  if (rest === key.toLowerCase() || rest === (key.toLowerCase().replace(/^lobby/, ''))) return null;
  return rest || null;
}

// ---- student display names (students_data.csv, keyed by file_id) ----
// The same mode also selects the UI language via I18N_UI (see t()/applyI18n).
// 語言選擇器：按鈕維持短標（繁/日/簡/EN/한——各自語言的寫法），另附完整
// 自稱 tooltip＋aria-label（繁/簡 對韓文使用者不直覺，且螢幕閱讀器需要文字）
const LANG_MODES = [
  ['tw', '繁', 'name_tw'],
  ['jp', '日', 'name_jp'],
  ['cn', '簡', 'name_cn'],
  ['en', 'EN', 'name_en'],
  ['kr', '한', 'name_kr'],
];
const LANG_SELF_NAME = { tw: '繁體中文', jp: '日本語', cn: '简体中文', en: 'English', kr: '한국어' };
let STUDENTS = null;
let langMode = null;
try { langMode = localStorage.getItem('ba_lang') || 'tw'; } catch { langMode = 'tw'; }

function parseCSV(text) {
  const rows = [];
  let row = [], field = '', inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQ = false;
      } else field += c;
    } else if (c === '"') inQ = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some(f => f !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

async function loadStudents() {
  try {
    const r = await fetchRetry('assets/data/students_data.csv');
    const rows = parseCSV(await r.text());
    if (!rows.length) return;
    const header = rows[0].map(h => h.trim());
    const map = {};
    for (let i = 1; i < rows.length; i++) {
      const rec = {};
      for (let j = 0; j < header.length; j++) rec[header[j]] = (rows[i][j] ?? '').trim();
      const key = (rec.file_id || '').toLowerCase();
      if (key && !map[key]) map[key] = rec;
    }
    STUDENTS = map;
  } catch (e) {
    console.warn('[lobby] 學生名單載入失敗', e);
  }
}

function studentForLobby(lobbyKey) {
  if (!STUDENTS) return null;
  const cands = [lobbyKey.toLowerCase()];
  let b = lobbyKey.toLowerCase();
  let prev;
  while (b !== prev) {
    prev = b;
    for (const suf of ['_home_gl', '_home', '_gl', '_teen', '_multi']) {
      if (b.endsWith(suf)) { b = b.slice(0, -suf.length); break; }
    }
    if (b.length > 5 && b.startsWith('lobby')) b = b.slice(5);
  }
  cands.push(b);
  const s = b.replace(/[0-9]+$/, '');
  if (s !== b && s) cands.push(s);
  for (const c of cands) {
    if (STUDENTS[c]) return STUDENTS[c];
  }
  return null;
}

// ---- 角色介紹（char_profiles.json，官方 LocalizeCharProfile）----
// lobby → 語音排程的 characterId（最權威，如 CH0184）→ byAlias 別名索引 → profile。
function profileForLobby(lobbyKey) {
  if (!CHAR_PROFILES?.profiles || !CHAR_PROFILES.byAlias) return null;
  const byAlias = CHAR_PROFILES.byAlias, profiles = CHAR_PROFILES.profiles;
  const hit = (alias) => {
    const id = alias && byAlias[alias.toLowerCase()];
    return id != null ? profiles[String(id)] || null : null;
  };
  // 1) 語音排程的 characterId（官方 DevName 形，如 CH0184 / AruNewyear）
  const ch = SCHEDULE?.lobbies?.[lobbyKey]?.characterId
          ?? SCHEDULE?.[lobbyKey]?.characterId;
  let p = hit(ch);
  if (p) return p;
  // 2) lobby 名剝後綴（同 studentForLobby 的候選鏈）
  let b = String(lobbyKey).toLowerCase();
  let prev;
  while (b !== prev) {
    prev = b;
    for (const suf of ['_home_gl', '_home', '_gl', '_teen', '_multi']) {
      if (b.endsWith(suf)) { b = b.slice(0, -suf.length); break; }
    }
    if (b.length > 5 && b.startsWith('lobby')) b = b.slice(5);
  }
  for (const c of [b, b.replace(/_[a-z0-9]+$/, ''), b.replace(/[0-9]+$/, '')]) {
    p = hit(c);
    if (p) return p;
  }
  return null;
}

function langField(mode) {
  return (LANG_MODES.find(l => l[0] === mode) || LANG_MODES[0])[2];
}
function langLabel(mode) {
  return (LANG_MODES.find(l => l[0] === mode) || LANG_MODES[0])[1];
}

function renderStudentName(lobbyKey) {
  const rec = studentForLobby(lobbyKey);
  const label = rec ? rec[langField(langMode)] : null;
  charNameEl.textContent = label || prettyName(lobbyKey);
}

// ---- 角色介紹面板（ⓘ btnInfo / #infoPanel）----
// 顯示目前播放角色的官方檔案（LocalizeCharProfile）：頭貼、名稱、打招呼、
// 檔案欄位（生日/年齡/身高/學年/興趣/CV）、簡介、紀念大廳台詞（字幕表）。
// 台詞來源：voice_index（該 lobby 的語音檔清單）逐檔查 lobby_subtitle；
// 無字幕 = SFX，設計上就不列。
function lobbyLinesFor(lobbyKey) {
  const sch = SCHEDULE?.lobbies?.[lobbyKey] ?? SCHEDULE?.[lobbyKey];
  // voice_index 的 key 是 characterId（如 CH0184）；voiceFolder（JP_CH0184）僅用於 URL
  const files = (sch?.characterId && VOICE_INDEX?.[sch.characterId])
             || (sch?.voiceFolder && VOICE_INDEX?.[sch.voiceFolder.replace(/^(JP|KR)_/, '')])
             || null;
  if (!Array.isArray(files)) return [];
  const keyOf = (id) => {
    const m = id.match(/_memoriallobby_(\d+)(?:_(\d+))?$/);
    if (!m) return [1e9, 0];
    return [parseInt(m[1], 10), parseInt(m[2] || '0', 10)];
  };
  const out = [];
  for (const f of files) {
    const id = String(f).replace(/\.ogg$/i, '');
    const sub = subtitlePick(id);
    if (!sub?.text) continue;                     // SFX（含序幕音效 0_N）/ 空殼條目不列
    out.push({ id, no: keyOf(id), text: sub.text });
  }
  out.sort((a, b) => a.no[0] - b.no[0] || a.no[1] - b.no[1]);
  return out;
}

function infoProfileLang(profile) {
  // profile 欄位的語言偏好：跟隨介面語言，缺該語言時 fallback（cn→tw、kr→jp）
  const pref = [];
  if (langMode) pref.push(langMode);
  if (langMode === 'cn') pref.push('tw');
  if (langMode === 'kr') pref.push('jp');
  pref.push('jp', 'tw', 'en', 'kr');
  for (const k of pref) {
    if (profile?.[k]) return profile[k];
  }
  return null;
}

// 面板重繪時記住是在哪個大廳捲動，避免切換後沿用舊捲動把第一行切掉
let infoScrollLobby = null;
function renderInfoPanel() {
  if (!infoPanel) return;
  const name = currentLobby;
  if (!name) return;
  const scrollReset = infoScrollLobby !== name;
  infoScrollLobby = name;
  const rec = studentForLobby(name);
  const displayName = (rec && rec[langField(langMode)]) || prettyName(name);
  infoName.textContent = displayName;
  // 頭貼（與側欄同源：icon_index.json → assets/students/）
  const core = (SCHEDULE?.lobbies?.[name]?.characterId
             ?? SCHEDULE?.[name]?.characterId)?.toLowerCase();
  let g = name.toLowerCase(), prev;
  while (g !== prev) {
    prev = g;
    for (const suf of ['_home_gl', '_home', '_gl', '_teen', '_multi']) {
      if (g.endsWith(suf)) { g = g.slice(0, -suf.length); break; }
    }
    if (g.length > 5 && g.startsWith('lobby')) g = g.slice(5);
  }
  const ico = STUDENT_ICONS[costumeIconKey(name)] || STUDENT_ICONS[core] || STUDENT_ICONS[g] || STUDENT_ICONS[g.replace(/_[a-z0-9]+$/, '')] || STUDENT_ICONS[g.replace(/[0-9]+$/, '')];
  if (ico) { infoIcon.src = assetUrl(`assets/students/${ico}`); infoIcon.style.display = ''; }
  else infoIcon.style.display = 'none';

  const p = profileForLobby(name);
  // 打招呼
  const status = infoProfileLang(p?.statusMessage);
  infoStatus.textContent = status ? `「${status.replace(/^「|」$/g, '')}」` : '';
  // 檔案欄位（生日/年齡/身高/學年/興趣/CV）
  infoMeta.innerHTML = '';
  const addRow = (label, value) => {
    if (!value) return;
    const div = document.createElement('div');
    div.className = 'row';
    const k = document.createElement('span');
    k.className = 'k';
    k.textContent = t(label);
    div.appendChild(k);
    div.appendChild(document.createTextNode(value));
    infoMeta.appendChild(div);
  };
  if (p) {
    addRow('info.birthday', infoProfileLang(p.birthday));
    addRow('info.age', infoProfileLang(p.age));
    addRow('info.height', infoProfileLang(p.height));
    addRow('info.schoolYear', infoProfileLang(p.schoolYear));
    addRow('info.hobby', infoProfileLang(p.hobby));
    addRow('info.cv', p.characterVoice?.jp || null);
  }
  // 簡介
  infoIntro.textContent = infoProfileLang(p?.introduction) || '';
  // 紀念大廳台詞
  infoLines.innerHTML = '';
  const lines = lobbyLinesFor(name);
  if (!lines.length) {
    const empty = document.createElement('div');
    empty.className = 'info-empty';
    empty.textContent = t('info.noLines');
    infoLines.appendChild(empty);
  } else {
    // 同組且文字完全相同的連續列合併為一列顯示（如 Hina 每組 2~3 個 segment
    // 共用整組文案，否則看起來像重複 bug）。音訊仍逐檔播（engine 照 id 走），
    // 高亮/進度追整列；不同組或文字不同絕不合併。
    const runs = [];
    {
      let cur = null;
      const gkeyOf = (id) => { try { return previewGroupFor(id).key; } catch { return 'solo:' + id; } };
      lines.forEach((ln) => {
        const gkey = gkeyOf(ln.id);
        if (cur && cur.gkey === gkey && cur.text === ln.text) cur.ids.push(ln.id);
        else { cur = { ids: [ln.id], text: ln.text, gkey }; runs.push(cur); }
      });
    }
    const seenGroups = new Set();
    runs.forEach((run, i) => {
      const div = document.createElement('div');
      div.className = 'line';
      div.dataset.vid = run.ids[0];
      if (run.ids.length > 1) div.dataset.vids = run.ids.join(' ');
      // 播放鈕只在每組第一列（同 canonical clip＝同組；孤句自成一組），
      // 放框右邊讓句首對齊；組與組之間加分割線（首組之前不加）
      const gkey = run.gkey;
      const isFirst = !seenGroups.has(gkey);
      if (seenGroups.size > 0 && isFirst) {
        const sep = document.createElement('div');
        sep.className = 'gsep';
        sep.setAttribute('aria-hidden', 'true');
        infoLines.appendChild(sep);
      }
      seenGroups.add(gkey);
      const no = document.createElement('span');
      no.className = 'no';
      no.textContent = String(i + 1).padStart(2, '0');
      div.appendChild(no);
      const txt = document.createElement('span');
      txt.className = 'txt';
      txt.textContent = run.text;
      div.appendChild(txt);
      if (isFirst) {
        const btn = document.createElement('button');
        btn.className = 'play';
        btn.title = t('info.playLine');
        btn.setAttribute('aria-label', t('info.playLine'));
        btn.innerHTML = SVG_PLAY;
        btn.addEventListener('click', (ev) => { ev.stopPropagation(); playPreviewLine(run.ids[0], div); });
        div.appendChild(btn);
      }
      const prog = document.createElement('div');
      prog.className = 'prog';
      prog.innerHTML = '<i></i>';
      div.appendChild(prog);
      infoLines.appendChild(div);
    });
    markPreviewLine();   // 面板重繪時恢復試播中的行（進度條不斷）
    if (!preview) markTalkLine();   // 否則恢復點按說話播出中的行
  }
  if (scrollReset) infoBody.scrollTop = 0;   // 換大廳後從頂部看起
}

function toggleInfoPanel(force) {
  const on = force !== undefined ? force : !infoPanel.classList.contains('open');
  if (on) {
    infoScrollLobby = null;   // 重新開啟一律回頂部
    renderInfoPanel();
  }
  infoPanel.classList.toggle('open', on);
  // 焦點衛生（同設定面板）：關閉時收回焦點，避免 Space/Enter 觸發隱藏按鈕重開
  if (!on) {
    try {
      const ae = document.activeElement;
      if (ae && ae !== document.body && (infoPanel.contains(ae) || ae === btnInfo)) ae.blur();
    } catch {}
  }
}

// ---- 整組試播（介紹面板：每組第一句才有播放鈕）----
// 遊戲沒有「只播第二句」這種操作——Talk clip 是一組連續表演，直接播該組
// 全程。關鍵教訓（實測 pose 能量）：clip 內是「動→靜止→動」結構，語音永遠
// 落在靜止段（Airi Talk_01：0.25-1.0s 動、1.33s 出聲、5-9s 再動、8.6s 出聲）。
// 所以各句語音必須照該 clip 的事件時間出——提前播就會壓在靜止 pose 上，
// 看起來動作慢半拍。按下後動作立刻開始（跟點按 Talk 一模一樣），
// 第一句聲音在事件時間到，後面逐句跟上。
//  * 組＝同一 canonical clip 的台詞（Talk_*_M 優先無前綴版；
//    talk/talk2/Dev_Talk 變體只在別無選擇時認領）
//  * 語音照 clip 事件 t 排時（setTimeout 鏈；找不到 t 的行立即播）
//  * 氣泡靠 dialogActive 常駐跨句；進度條逐句走
//  * busy='preview'＋自有 block requester：點按/按住手勢全部拒絕（見各 starter）
let preview = null;   // { groupKey, lobby, lines, idx, audio, lineEl, barEl }
const SVG_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="ring" d="M12 2.9c5-.4 9.1 3.7 8.9 8.8-.2 5-4.3 8.7-9.2 8.5-4.9-.2-8.7-4.4-8.4-9.3.2-4.8 3.8-7.7 8.7-8z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path class="tri" d="M10.1 8.7l4.9 3-4.8 3.1z" fill="currentColor"/><rect class="stop" x="9" y="9" width="6" height="6" rx="1.2" fill="currentColor"/></svg>';

function previewClipFor(voiceId) {
  const anims = SCHEDULE?.lobbies?.[currentLobby]?.animations || {};
  const want = voiceId.toLowerCase();
  let fallback = null;
  for (const [clip, cfg] of Object.entries(anims)) {
    if (!clip.endsWith('_M')) continue;
    const vs = cfg?.voice || [];
    if (!vs.some(v => String(v?.name || v).toLowerCase() === want)) continue;
    if (clip.startsWith('Talk_')) return clip;   // canonical 優先
    if (!fallback) fallback = clip;
  }
  if (fallback) return fallback;
  // 無排程資料（如 CH0184 精簡條目）：talk 編號直連 Talk_%02d_M。
  // 比「全塞進第一個 Talk」正確——否則整 lobby 併成一組、計時全 0，
  // 按下去全部同時爆音。
  const m = want.match(/_memoriallobby_(\d+)/);
  if (m) {
    const c = `Talk_${String(parseInt(m[1], 10)).padStart(2, '0')}_M`;
    if (has(c)) return c;
  }
  const talks = animNames().filter(n => n.startsWith('Talk_') && n.endsWith('_M'));
  return talks[0] || null;
}
// 同組＝同一 canonical clip 的面板台詞（面板順序）；找不到 clip 則自成一組。
function previewGroupFor(voiceId) {
  const clip = previewClipFor(voiceId);
  if (!clip) return { key: 'solo:' + voiceId, clip: null, lines: [voiceId] };
  const lines = [];
  for (const ln of lobbyLinesFor(currentLobby)) {
    if (previewClipFor(ln.id) === clip) lines.push(ln.id);
  }
  if (!lines.includes(voiceId)) lines.push(voiceId);
  return { key: 'clip:' + clip, clip, lines };
}
function refreshPreviewButtons() {
  if (!infoLines) return;
  const playingKey = (preview && preview.lobby === currentLobby) ? preview.groupKey : null;
  for (const el of infoLines.querySelectorAll('.line')) {
    const btn = el.querySelector('.play');
    if (!btn) continue;
    const active = !!playingKey && previewGroupFor(el.dataset.vid).key === playingKey;
    btn.title = t(active ? 'info.stopLine' : 'info.playLine');
    btn.setAttribute('aria-label', btn.title);
  }
}
function markPreviewLineEl(voiceId) {
  if (!preview || preview.lobby !== currentLobby) return;
  clearAllLinePlaying();
  const el = talkLineEl(voiceId);
  preview.lineEl = el || null;
  preview.barEl = el?.querySelector('.prog i') || null;
  if (el) el.classList.add('playing');
  refreshPreviewButtons();
}
function markPreviewLine() {
  if (!preview || preview.lobby !== currentLobby) return;
  const vid = preview.lineEl?.dataset?.vid || preview.lines[0];
  if (vid) markPreviewLineEl(vid);
}
function stopPreview() {
  if (!preview) return;
  const p = preview;
  preview = null;
  if (p.timers) for (const id of p.timers) { try { clearTimeout(id); } catch {} }
  try { p.audio?.pause(); } catch {}
  lipActive = false;
  dialogActive = false;
  clearAllLinePlaying();
  refreshPreviewButtons();
  blockInteraction('preview', false);
  if (state.busy === 'preview') {
    state.busy = null;
    restTracks();
    scheduleAutonomy();
  }
  hideChat();
}
async function advancePreview() {
  // 旧单句直播路径已改由 scheduleGroupVoices 按事件时间出声；保留空壳以防外部引用。
  return;
}
// 整組試播共用：播出一句、接好進度條，回傳 end promise。
// 世代檢查由呼叫端負責（preview !== p 即停）。
function previewFireLine(p, vid) {
  markPreviewLineEl(vid);
  const done = playVoice(vid);
  const audio = lastVoiceAudio;
  p.audio = audio;
  p.barEl = p.lineEl?.querySelector('.prog i') || null;
  if (audio && p.barEl) {
    audio.addEventListener('timeupdate', () => {
      if (preview !== p || p.audio !== audio || !p.barEl) return;
      const d = audio.duration;
      if (d && isFinite(d) && d > 0) p.barEl.style.width = `${Math.min(100, audio.currentTime / d * 100)}%`;
    });
  }
  return done;
}
// 整组语音按 clip 事件时间排播（t 秒后出声；全组都有事件时间才用这条路）。
// 任一句缺事件时间 → 整组改串接（逐句播完再下一句；缺计时硬排 t=0 会同时
// 爆音，如 CH0184 精简条目）。每句播出时推进高亮＋进度条；最后一句播完收尾。
function scheduleGroupVoices() {
  const p = preview;
  if (!p || p.lobby !== currentLobby || !spine) { stopPreview(); return; }
  const anims = SCHEDULE?.lobbies?.[currentLobby]?.animations || {};
  const schedVoices = (p.clip && anims[p.clip]?.voice) || [];
  const hasT = (vid) => schedVoices.some(v => String(v?.name || v).toLowerCase() === vid.toLowerCase());
  const tOf = (vid) => {
    const v = schedVoices.find(v => String(v?.name || v).toLowerCase() === vid.toLowerCase());
    return v ? Math.max(0, v.t || 0) : 0;
  };
  p.timers = [];
  if (!p.lines.every(hasT)) {
    const runChain = async () => {
      for (let i = 0; i < p.lines.length; i++) {
        if (preview !== p) return;
        let done;
        try { done = previewFireLine(p, p.lines[i]); } catch { return; }
        if (preview !== p) return;
        try { await done; } catch {}
      }
      if (preview === p) stopPreview();
    };
    runChain();
    return;
  }
  p.lines.forEach((vid, i) => {
    const id = setTimeout(() => {
      if (preview !== p) return;
      const done = previewFireLine(p, vid);
      if (preview !== p) return;
      const last = i === p.lines.length - 1;
      done.then(() => { if (last && preview === p) stopPreview(); });
    }, Math.max(0, tOf(vid)) * 1000);
    p.timers.push(id);
  });
}
// ---- 台詞行播放態（介紹面板；試播＋點按說話共用）----
// preview 擁有 UI 時一切讓路（由試播自己的 mark/stop 處理）。點按說話的
// 語音走這裡：只認真的播出聲（play 事件），播完/失敗立刻清，不等氣泡 +0.5s。
function talkLineEl(voiceId) {
  if (!infoLines) return null;
  try {
    const exact = infoLines.querySelector(`[data-vid="${CSS.escape(String(voiceId).toLowerCase())}"]`);
    if (exact) return exact;
    // 合併列：segment id 藏在 data-vids（空白分隔），高亮/進度追整列
    const low = String(voiceId).toLowerCase();
    for (const el of infoLines.querySelectorAll('.line[data-vids]')) {
      if ((el.dataset.vids || '').split(' ').includes(low)) return el;
    }
    return null;
  } catch { return null; }
}
function clearAllLinePlaying() {
  if (!infoLines) return;
  for (const el of infoLines.querySelectorAll('.line.playing')) {
    el.classList.remove('playing');
    const bar = el.querySelector('.prog i');
    if (bar) bar.style.width = '0';
  }
}
function bindLineProgress(audio, barEl) {
  if (!audio || !barEl) return;
  audio.addEventListener('timeupdate', () => {
    if (!document.contains(barEl)) return;
    const d = audio.duration;
    if (d && isFinite(d) && d > 0) barEl.style.width = `${Math.min(100, audio.currentTime / d * 100)}%`;
  });
}
// 標記某句播出中（會先清掉其他行；回傳行元素或 null）
function setLinePlaying(voiceId, audio) {
  clearAllLinePlaying();
  const el = talkLineEl(voiceId);
  if (!el) return null;
  el.classList.add('playing');
  bindLineProgress(audio, el.querySelector('.prog i'));
  return el;
}
function onTalkVoicePlay(voiceId, audio) {
  if (preview) return;
  setLinePlaying(voiceId, audio);
}
function onTalkVoiceEnd(voiceId) {
  if (preview) return;
  const el = talkLineEl(voiceId);
  if (el && el.classList.contains('playing')) {
    el.classList.remove('playing');
    const bar = el.querySelector('.prog i');
    if (bar) bar.style.width = '0';
  }
}
// 面板（重）繪時恢復：試播優先，否則看有沒有說話音訊播出中
function markTalkLine() {
  if (preview || !lastVoiceAudio || !lastVoiceName) return;
  try {
    if (lastVoiceAudio.paused || lastVoiceAudio.ended) return;
  } catch { return; }
  setLinePlaying(lastVoiceName, lastVoiceAudio);
}
function playPreviewLine(voiceId, lineEl) {
  if (!spine || state.introBlock || exporting) return;
  const g = previewGroupFor(voiceId);
  // 同組播中再按＝停止
  if (preview && preview.groupKey === g.key && preview.lobby === currentLobby) {
    stopPreview();
    return;
  }
  // 取代：先停舊的（含正在跑的 Talk 手勢收尾由各 ender 自理）
  stopPreview();
  // 若有非試播的說話音訊還在播（點按 Talk 中途轉試播），暫停它以免重音
  try {
    if (lastVoiceAudio && !lastVoiceAudio.paused && !lastVoiceAudio.ended) lastVoiceAudio.pause();
  } catch {}
  if (pinchActive) endPinch();
  else if (handFollowActive) endHandFollow();
  else if (state.busy === 'touch') endTouch();
  else if (state.busy === 'look') endLook();
  else if (patting) endPat();
  dialogSession++;   //  supersede 進行中的 Talk：它的 finally 不會誤關新氣泡
  if (g.clip && has(g.clip)) {
    setAnimationWithClipMix(1, g.clip, false);
    const twin = g.clip.replace(/_M$/, '_A');
    if (has(twin)) setAnimationWithClipMix(2, twin, false);
    else spine.state.setEmptyAnimation(2, 0.3);
  }
  state.busy = 'preview';
  // 手勢的 blockList 條目由 finishGestureBlock 在 IK 緩返完成後才移除；
  // 試播會接手畫面，先把殘餘手勢 block 清掉以免卡住（stopPreview 只清 preview）。
  for (const k of ['pinch', 'touch', 'handfollow', 'look', 'pat']) blockInteraction(k, false);
  blockInteraction('preview', true);
  dialogActive = true;   // 氣泡整組常駐、逐句換字（CoDialog 式），收尾才關
  preview = { groupKey: g.key, lobby: currentLobby, lines: g.lines, idx: -1,
              audio: null, lineEl: null, barEl: null,
              clip: (g.clip && has(g.clip)) ? g.clip : null, timers: [] };
  scheduleGroupVoices();
}

// ---- collapsible student sidebar ----
const SIDEBAR_FIELDS = ['full_name', 'name', 'skin_name', 'spine_remark', 'name_cn', 'name_jp', 'name_tw', 'name_en', 'name_kr'];

function studentDisplay(rec) {
  if (!rec) return null;
  return rec[langField(langMode)] || rec.name_tw || rec.name_en || rec.name_jp || rec.full_name || rec.name || null;
}

function buildSidebarGroups() {
  const groups = new Map();
  for (const key of ORDER) {
    const info = lobbyGroupInfo(key);
    if (info.isDup) continue;                 // resource copies (Airi0_home, *_home_GL)
    if (!groups.has(info.core)) groups.set(info.core, { core: info.core, display: null, rec: null, children: [] });
    groups.get(info.core).children.push({ key, info });
  }
  for (const g of groups.values()) {
    // main variant first, then the rest in index order
    g.children.sort((a, b) => {
      const am = a.info.labels.length === 0 ? 0 : 1;
      const bm = b.info.labels.length === 0 ? 0 : 1;
      if (am !== bm) return am - bm;
      return ORDER.indexOf(a.key) - ORDER.indexOf(b.key);
    });
    // group display name comes from the main variant (if any), else the first child
    const mainChild = g.children.find(c => c.info.labels.length === 0) || g.children[0];
    const rec = studentForLobby(mainChild.key);
    g.rec = rec;
    g.display = studentDisplay(rec) || prettyName(mainChild.key);
  }
  // 排序語系跟著 UI 語言：日文模式用漢字中文讀音排會像亂排
  return [...groups.values()].sort((a, b) => a.display.localeCompare(b.display, i18nTag(uiLang)));
}

function variantText(g, c) {
  if (c.info.labels.length === 0) return g.display;
  return c.info.labels.join(' ');
}

function groupMatches(g, q) {
  if (!q) return true;
  if (g.display.toLowerCase().includes(q)) return true;
  if (g.rec && SIDEBAR_FIELDS.some(f => g.rec[f] && g.rec[f].toLowerCase().includes(q))) return true;
  return g.children.some(c => c.key.toLowerCase().includes(q) || variantText(g, c).toLowerCase().includes(q));
}

const PIN_SVG_OUTLINE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 10.2C19 15 12 21 12 21S5 15 5 10.2a7 7 0 0 1 14 0z"/><circle cx="12" cy="10.2" r="2.6"/></svg>';
const PIN_SVG_FILLED  = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 10.2C19 15 12 21 12 21S5 15 5 10.2a7 7 0 0 1 14 0z" fill="currentColor" stroke="none"/><circle cx="12" cy="10.2" r="2.6"/></svg>';

// ---- 手繪 SVG 小圖示（取代彩色 emoji，跨平台一致；同 PIN_SVG 筆觸） ----
const SVG_OPEN = '<svg class="svg-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
const ICO = {
  flame: SVG_OPEN + '<path d="M12 21.5c-4.2 0-7.2-2.9-7.2-6.8 0-2.6 1.5-4.9 3.1-6.6.5 1.5 1.1 2.6 2.1 3.4-.4-2.5.5-5.3 2.5-7.2 2.7 2.1 4.7 5 4.7 8.4 0 3.9-3 8.8-5.2 8.8z"/><path d="M12 21.5c-1.9 0-3.4-1.4-3.4-3.1 0-1.2.7-2.2 1.4-3 .2.7.5 1.2 1 1.6-.2-1.2.2-2.5 1-3.4 1.3 1 2.4 2.4 2.4 4.2 0 1.9-1.2 3.7-2.4 3.7z"/></svg>',
  eye: SVG_OPEN + '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/></svg>',
  timer: SVG_OPEN + '<circle cx="12" cy="13.5" r="6.5"/><path d="M12 10.2v3.6l2.3 1.4M9.5 2.5h5M12 2.5V7"/></svg>',
  users: SVG_OPEN + '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19.5c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5"/><circle cx="16.8" cy="9.5" r="2.4"/><path d="M16.6 14.7c2.1.3 3.6 1.8 4 4.3"/></svg>',
  lock: SVG_OPEN + '<rect x="5.5" y="10.5" width="13" height="9.5" rx="2"/><path d="M8.5 10.5V7.8a3.5 3.5 0 0 1 7 0v2.7"/></svg>',
  warn: SVG_OPEN + '<path d="M12 3.5 22 20H2z"/><path d="M12 9.5v4.5"/><circle cx="12" cy="17" r=".6" fill="currentColor" stroke="none"/></svg>',
  medal: (color, n) => '<svg class="svg-ico" viewBox="0 0 24 24" fill="none" stroke="' + color + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="14" r="5"/><path d="M8.6 10.2 6 3.5h3.8L12 7.6l2.2-4.1H18l-2.6 6.7"/><text x="12" y="17" text-anchor="middle" font-size="7" fill="' + color + '" stroke="none">' + n + '</text></svg>',
};

const PIN_KEY = 'ba_pinned';
function readPins() {
  try { return new Set(JSON.parse(localStorage.getItem(PIN_KEY) || '[]')); } catch { return new Set(); }
}
function writePins(set) {
  try { localStorage.setItem(PIN_KEY, JSON.stringify([...set])); } catch {}
}
function togglePin(core) {
  const s = readPins();
  if (s.has(core)) s.delete(core); else s.add(core);
  writePins(s);
  if (sidePanel.classList.contains('open')) renderSidebar();
}

// 日服限定（僅日文語音）判斷：看最新版 manifest 有沒有該角色的韓文語音包
// （voice/KR_<Core>，manifest key 保留原始大小寫、sidebar core 為小寫 → 忽略大小寫）。
// 解析前/未知 → 視為有（不隱藏）。
function groupHasKrVoice(core) {
  const p = _assetInfo?.packages;
  if (!p) return true;
  const low = core.toLowerCase();
  return Object.keys(p).some(k => k.length > 9 && k.startsWith('voice/KR_') && k.slice(9).toLowerCase() === low);
}

function renderSidebar() {
  const q = sbSearch.value.trim().toLowerCase();
  const showJpOnly = settingsPref('ba_jpOnly', true);
  const pinned = readPins();
  sbList.innerHTML = '';
  let shown = 0;

  const renderGroup = (g) => {
    const nameMatch = !q || g.display.toLowerCase().includes(q)
      || (g.rec && SIDEBAR_FIELDS.some(f => g.rec[f] && g.rec[f].toLowerCase().includes(q)));
    const kids = nameMatch
      ? g.children
      : g.children.filter(c => c.key.toLowerCase().includes(q) || variantText(g, c).toLowerCase().includes(q));
    for (const c of kids) {
      const b = document.createElement('button');
      b.className = 'sb-item';
      b.dataset.key = c.key;
      const ico = STUDENT_ICONS[costumeIconKey(c.key) || c.info.core] || STUDENT_ICONS[c.info.core];
      if (ico) {
        const img = document.createElement('img');
        img.className = 'sb-ico';
        img.src = assetUrl(`assets/students/${ico}`);
        img.alt = '';
        b.appendChild(img);
      }
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = variantText(g, c);
      b.appendChild(name);
      if (c.info.labels.length === 0 && (_dupCount[(g.display || '').toLowerCase()] || 0) > 1) {
        const hint = document.createElement('span');
        hint.className = 'sb-keyhint';
        hint.textContent = c.key;
        hint.title = c.key;
        b.appendChild(hint);
      }
      const rk = statsRankOf(c.key);
      if (rk && rk.rank <= 10 && _statsTop) {
        const hot = document.createElement('span');
        hot.className = 'sb-hot';
        hot.innerHTML = ICO.flame + '<span>' + rk.rank + '</span>';
        hot.title = t('sidebar.hotTitle', { days: _statsTop.days, rank: rk.rank, views: rk.views });
        b.appendChild(hot);
      }
      const isPin = pinned.has(g.core);
      const pin = document.createElement('span');
      pin.className = 'sb-pin' + (isPin ? ' is-pin' : '');
      pin.title = t('sidebar.pinned');
      pin.innerHTML = isPin ? PIN_SVG_FILLED : PIN_SVG_OUTLINE;
      pin.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        togglePin(g.core);
      });
      b.appendChild(pin);
      if (c.key === currentLobby) b.classList.add('cur');
      sbList.appendChild(b);
      shown++;
    }
  };

  const groups = [];
  for (const g of buildSidebarGroups()) {
    if (!groupMatches(g, q)) continue;
    if (!showJpOnly && !groupHasKrVoice(g.core)) continue;   // 日服限定過濾
    groups.push(g);
  }
  const pinnedGroups = groups.filter(g => pinned.has(g.core));
  const restGroups = groups.filter(g => !pinned.has(g.core));
  // 同名組消歧義（如兩個「砂狼白子」：Shiroko_home vs CH0263_home 為不同大廳）：
  // 無 variant 標籤的光桿列才會撞名，撞名者在名字後附 lobby key。
  const _dupCount = {};
  for (const g of groups) {
    const d = (g.display || '').toLowerCase();
    _dupCount[d] = (_dupCount[d] || 0) + 1;
  }
  if (_sbSort === 'top') {
    // 人氣排序：組內最佳名次小的在前；無排行壓底（維持名稱序）
    const cmp = (a, b) => (groupBestRank(a) - groupBestRank(b))
      || a.display.localeCompare(b.display, i18nTag(uiLang));
    pinnedGroups.sort(cmp);
    restGroups.sort(cmp);
  }

  if (pinnedGroups.length) {
    const h = document.createElement('div');
    h.className = 'sb-group-head pinned-head';
    h.textContent = `${t('sidebar.pinned')} (${pinnedGroups.length})`;
    sbList.appendChild(h);
    for (const g of pinnedGroups) renderGroup(g);
  }
  if (pinnedGroups.length && restGroups.length) {
    const h = document.createElement('div');
    h.className = 'sb-group-head';
    h.textContent = t('sidebar.others');
    sbList.appendChild(h);
  }
  for (const g of restGroups) renderGroup(g);
  if (!shown) {
    const e = document.createElement('div');
    e.className = 'sb-empty';
    e.textContent = t('sidebar.noMatch');
    sbList.appendChild(e);
  }
}

function toggleSidebar(force) {
  const open = typeof force === 'boolean' ? force : !sidePanel.classList.contains('open');
  sidePanel.classList.toggle('open', open);
  btnStudents.textContent = open ? '✕' : '☰';
  if (open) renderSidebar();
  // 焦點衛生（同設定面板）：關閉時收回焦點，避免 Space/Enter 觸發隱藏按鈕重開
  if (!open) {
    try {
      const ae = document.activeElement;
      if (ae && ae !== document.body && (sidePanel.contains(ae) || ae === btnStudents)) ae.blur();
    } catch {}
  }
}

// ==================== BA 後製色調還原（各 lobby 的 Volume 資料復刻） ====================
// 資料來源：spinelobbies-<lobby>-_mxdependency-assets-* bundle 內的
// ColorAdjustments / LiftGammaGain / DepthOfField / PaniniProjection / ChromaticAberration。
// 以單一 full-screen Filter 附加到 app.stage，模擬 URP：sRGB→linear→exposure→gain/lift→(選用 tone)→gamma→contrast/saturation。
const POST_VERT = `
in vec2 aPosition;
out vec2 vTextureCoord;
uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;
vec4 filterVertexPosition( void ) {
  vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
  position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
  position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
  return vec4(position, 0.0, 1.0);
}
vec2 filterTextureCoord( void ) {
  return aPosition * (uOutputFrame.zw * uInputSize.zw);
}
void main(void) {
  gl_Position = filterVertexPosition();
  vTextureCoord = filterTextureCoord();
}
`;
const POST_FRAG = `
in vec2 vTextureCoord;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform highp vec4 uInputSize;
uniform highp vec4 uOutputFrame;
uniform float uOn;
uniform float uExp;
uniform float uIntroExp;   // 開場 _C 曝光增益 2^(v·w)（tickWhiteFlash 驅動；idle 恆 1）
uniform float uIntroCon;   // 開場 _C contrast 加權乘數（1+v×0.01×w）；idle 恆 1
uniform vec3 uIntroCF;     // 開場 _C colorFilter 加權 lerp(1,v,w)；idle 恆 (1,1,1)
uniform float uCon;
uniform float uSat;
uniform float uChroma;
uniform vec3 uGain;
uniform vec3 uLift;
uniform vec3 uGam;
uniform vec3 uCF;
uniform vec4 uPanini;
const float MIDGRAY = 0.4135884;
float srgb2lin(float c) { return c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4); }
float lin2srgb(float c) { return c <= 0.0031308 ? c * 12.92 : 1.055 * pow(c, 1.0 / 2.4) - 0.055; }
float log10f(float x) { return log(x) / 2.302585093; }
// URP PaniniProjection.shader — Panini_Generic（d>0 時）；座標空間：uv→view(ndc*viewExtents*scale)→cyl→回 uv
vec2 paniniUv(vec2 uv) {
  float d = uPanini.z;
  if (d <= 0.001) return uv;
  vec2 vp = (2.0 * uv - 1.0) * uPanini.xy * uPanini.w;
  float viewDist = 1.0 + d;
  float hypSq = vp.x * vp.x + viewDist * viewDist;
  float isectD = vp.x * d;
  float disc = max(hypSq - isectD * isectD, 0.0);
  float cylDistMinusD = (-isectD * vp.x + viewDist * sqrt(disc)) / hypSq;
  float cylDist = cylDistMinusD + d;
  vec2 cylPos = vp * (cylDist / viewDist);
  return (cylPos / (cylDist - d)) / uPanini.xy * 0.5 + 0.5;
}
// URP UberPost — ChromaticAberration（3 sample，r@uv / g@uv+d / b@uv+2d）
// 官方 uv 為屏幕空間；pixi 的 vTextureCoord 覆蓋 [0, uOutputFrame.zw*uInputSize.zw]
// （uInputSize 是濾鏡紋理尺寸，通常大於屏幕），故先還原屏幕相對 uv 再算 c2。
vec3 sampleWarp(vec2 tcoord) {
  vec2 k = uOutputFrame.zw * uInputSize.zw;
  vec2 uv = tcoord / k;
  vec2 c2 = 2.0 * uv - 1.0;
  vec2 end = uv - c2 * dot(c2, c2) * uChroma;
  vec2 delta = (end - uv) / 3.0;
  float r = texture(uTexture, paniniUv(uv) * k).r;
  float g = texture(uTexture, paniniUv(delta + uv) * k).g;
  float b = texture(uTexture, paniniUv(delta * 2.0 + uv) * k).b;
  return vec3(r, g, b);
}
void main() {
  vec4 c = texture(uTexture, vTextureCoord);
  if (uOn <= 0.5 || c.a <= 0.003) { finalColor = c; return; }
  vec3 rgb = sampleWarp(vTextureCoord);
  // === URP LutBuilderHdr（HDR grading）+ UberPost 等價管線 ===
  vec3 lin = vec3(srgb2lin(max(rgb.r, 0.0)), srgb2lin(max(rgb.g, 0.0)), srgb2lin(max(rgb.b, 0.0)));
  // uber：input *= postExposure（線性）；LUT 索引前 saturate(LinearToLogC(input))
  // uIntroExp＝開場 _C Volume 的增益（idle 恆 1，×1.0 位元組精確等價）。
  lin *= uExp * uIntroExp;
  vec3 lg = vec3(0.241514 * log10f(max(5.555556 * lin.r, 1e-6)) + 0.584878,
                 0.241514 * log10f(max(5.555556 * lin.g, 1e-6)) + 0.584878,
                 0.241514 * log10f(max(5.555556 * lin.b, 1e-6)) + 0.584878);
  lg = clamp(lg, 0.0, 1.0);
  // LUT builder：contrast（LogC 空間）；uIntroCon＝開場 _C 加權（idle 恆 1）
  lg = (lg - MIDGRAY) * uCon * uIntroCon + MIDGRAY;
  lin = vec3((pow(10.0, (lg.r - 0.584878) / 0.241514) - 0.047995) / 5.555556,
             (pow(10.0, (lg.g - 0.584878) / 0.241514) - 0.047995) / 5.555556,
             (pow(10.0, (lg.b - 0.584878) / 0.241514) - 0.047995) / 5.555556);
  // LUT builder：colorFilter → max(0) → Lift/Gamma/Gain → saturation
  // uIntroCF＝開場 _C 加權 lerp(1,v,w)（idle 恆 1，逐位元組等價）
  lin *= uCF * uIntroCF;
  lin = max(lin, 0.0);
  lin = lin * uGain + uLift;
  lin = sign(lin) * pow(abs(lin), uGam);
  float luma = dot(lin, vec3(0.2126, 0.7152, 0.0722));
  lin = vec3(luma) + uSat * (lin - vec3(luma));
  // uber：LinearToSRGB 輸出
  vec3 outc = vec3(lin2srgb(clamp(lin.r, 0.0, 1.0)), lin2srgb(clamp(lin.g, 0.0, 1.0)), lin2srgb(clamp(lin.b, 0.0, 1.0)));
  finalColor = vec4(outc * c.a, c.a);
}
`;
let baPostFilter = null;
let postWrap = null;
// pixi v8 的 RenderGroup 忽略 root stage 上的 filter（實測 built-in 亦無作用），
// 故把動態場景全部掛到 stage 下的 wrapper，filter 綁在 wrapper 上。
function ensurePostWrap() {
  if (!postWrap) { postWrap = new Container(); postWrap.name = 'postWrap'; app.stage.addChild(postWrap); }
  for (const c of [...app.stage.children]) {
    if (c === postWrap) continue;
    app.stage.removeChild(c);
    postWrap.addChild(c);
  }
  return postWrap;
}
function ensurePostFilter() {
  if (baPostFilter) return baPostFilter;
  try {
    const baPostUniforms = new UniformGroup({
      uOn: { value: 0, type: 'f32' },
      uExp: { value: 1, type: 'f32' },
      uIntroExp: { value: 1, type: 'f32' },
      uIntroCon: { value: 1, type: 'f32' },
      uIntroCF: { value: [1, 1, 1], type: 'vec3<f32>' },
      uCon: { value: 1, type: 'f32' },
      uSat: { value: 1, type: 'f32' },
      uChroma: { value: 0, type: 'f32' },
      uGain: { value: [1, 1, 1], type: 'vec3<f32>' },
      uLift: { value: [0, 0, 0], type: 'vec3<f32>' },
      uGam: { value: [1, 1, 1], type: 'vec3<f32>' },
      uCF: { value: [1, 1, 1], type: 'vec3<f32>' },
      uPanini: { value: [1.1547, 0.57735, 0, 1], type: 'vec4<f32>' },
    });
    baPostFilter = new Filter({
      glProgram: GlProgram.from({ vertex: POST_VERT, fragment: POST_FRAG }),
      resources: { baPostUniforms },
    });
    baPostFilter._uniforms = baPostUniforms;
  } catch (e) { baPostFilter = null; log('post filter 初始化失敗: ' + e.message); }
  return baPostFilter;
}

const POST_CONFIG = {};
// lobby_post_components.json：夜車 Agent volumes.json 的後製元件資料真值
// （LGG gain/gamma、panini active、CA intensity）。與 legacy lobby_post_config
// 零重疊（legacy g 的廳 ↔ 非 identity LGG 的廳互斥，2026-10-25 檢查）＝並存不雙套。
const POST_COMPONENTS = {};
let POST_CONFIG_LOAD = null;
function loadPostConfig() {
  if (POST_CONFIG_LOAD) return POST_CONFIG_LOAD;
  if (globalThis.__BA_TEST_CFG) Object.assign(POST_CONFIG, globalThis.__BA_TEST_CFG);
  POST_CONFIG_LOAD = (async () => {
    try { Object.assign(POST_CONFIG, await (await fetch(assetUrl('assets/data/lobby_post_config.json'))).json()); }
    catch (e) { log('[post] config 載入失敗: ' + e.message); }
  })();
  return POST_CONFIG_LOAD;
}
let baPostOn = true;   // 預設開：還原遊戲內建後製（光環色散等全 lobby 都有）
try { if (localStorage.getItem('ba_post') === '0') baPostOn = false; } catch {}
// mild 模式跳過 exposure（官方 5.5EV 是補償遊戲內更暗的客製 shader；我們的
// unlit 重現直接套會爆白）。panini/chroma/LGG 兩種模式都套。
let POST_MODE = 'mild';
try { POST_MODE = localStorage.getItem('ba_post_mode') === 'faithful' ? 'faithful' : 'mild'; } catch {}
// ---- 任務3：URP 後處理鏈（encode 內、線性域；鐵譜順序見 FS_FRAG.encode）----
// chain=1 才啟用（v2 基線逐位元組保留）。tm：none（遊戲 PPPV 無 Tonemapping
// 元件＝URP 預設 None）/ neutral / aces。ex：曝光覆寫（預設跟隨 lobby cfg.e）。
// con/sat/gain/lift/gam：鏈參數覆寫（預設跟隨 lobby cfg）。
const HDR_POST = (() => {
  const q = location.search + location.hash;
  const num = (name, dflt) => {
    const m = new RegExp(`[&?#]${name}=(-?[\\d.eE+]+)`).exec(q);
    return m ? parseFloat(m[1]) : dflt;
  };
  const tmS = /(?:[&?#])tm=(\w+)/.exec(q);
  return {
    on: /(?:[&?#])chain=1/.test(q),
    tm: tmS ? ({ none: 0, neutral: 1, aces: 2 }[tmS[1]] ?? 0) : 0,
    exOverride: num('ex', NaN),
    conOverride: num('con', NaN),
    satOverride: num('sat', NaN),
    gainOverride: num('gain', NaN),
    liftOverride: num('lift', NaN),
    gamOverride: num('gam', NaN),
  };
})();
let hdrPostU = null;   // encode 的鏈 uniforms（applyPostGrade 依 lobby 更新）
let hdrPostCfgPending = null;   // encode 建立前套用的 cfg（buildEncodeStage 補套）
const setVec3InPlace = (u, vals) => (u && u.length === 3 && u.set) ? (u.set(vals), true) : false;
// __setPost：鏈參數熱調（CDP console）。__getPost：讀目前 uniforms（診斷）。
window.__setPost = (k, v) => {
  if (!hdrPostU) return 'NO-GROUP';
  const p = hdrPostU.uniforms;
  if (k === 'ex') p.uExp = Number(v);
  else if (k === 'con') p.uCon = Number(v);
  else if (k === 'sat') p.uSat = Number(v);
  else if (k === 'gam') setVec3InPlace(p.uGam, [v, v, v]);
  else if (k === 'gain') setVec3InPlace(p.uGain, [v, v, v]);
  else if (k === 'tm') p.uTone = Number(v);
  else if (k === 'chain') p.uChain = Number(v);
  else return `unknown ${k}`;
  hdrPostU.update();
  return true;
};
window.__getPost = () => hdrPostU ? { uChain: hdrPostU.uniforms.uChain, uExp: hdrPostU.uniforms.uExp, uCon: hdrPostU.uniforms.uCon, uGam: Array.from(hdrPostU.uniforms.uGam || []), uTone: hdrPostU.uniforms.uTone, pending: hdrPostCfgPending } : null;
window.__grabMean = () => {
  const gl2 = app.canvas.getContext('webgl2');
  app.render();
  const pw = gl2.drawingBufferWidth, ph = gl2.drawingBufferHeight;
  const px = new Uint8Array(pw * ph * 4);
  gl2.readPixels(0, 0, pw, ph, gl2.RGBA, gl2.UNSIGNED_BYTE, px);
  let r = 0, g = 0, b = 0, n = 0;
  const cx = Math.floor(pw / 2), cy = Math.floor(ph / 2);
  for (let dy = -50; dy <= 50; dy += 10) for (let dx = -50; dx <= 50; dx += 10) {
    const o = ((cy + dy) * pw + (cx + dx)) * 4; r += px[o]; g += px[o+1]; b += px[o+2]; n++;
  }
  return [Math.round(r/n), Math.round(g/n), Math.round(b/n)];
};
// 後製元件資料真值（LGG/panini；與 legacy cfg 並存——零重疊已驗證）
const postComponentsFor = (lobby) => {
  if (/(?:[&?#])lgg=0/.test(location.search + location.hash)) return null;   // 診斷開關：關閉 LGG/panini 資料層
  const key = (lobby || '').toLowerCase();
  if (POST_COMPONENTS[key]) return POST_COMPONENTS[key];
  let b = key;
  for (;;) {
    let next = null;
    for (const suf of ['_gl', '_home', '_teen', '_multi']) {
      if (b.endsWith(suf) && b.length > suf.length) { next = b.slice(0, -suf.length); break; }
    }
    if (!next) return null;
    if (POST_COMPONENTS[next]) return POST_COMPONENTS[next];
    b = next;
  }
};
const baPostCfgFor = (lobby) => {
  const key = (lobby || '').toLowerCase();
  if (POST_CONFIG[key]) return POST_CONFIG[key];
  // 變體 lobby 沿用本體配置（如 ako_home_teen → ako_home、
  // ch0070_home_gl → ch0070_home；全表僅 4 間缺）。一次剝一層，
  // 先 _gl（否則 _home_gl 會被剝成裸名而錯過本體）。
  let b = key;
  for (;;) {
    let next = null;
    for (const suf of ['_gl', '_home', '_teen', '_multi']) {
      if (b.endsWith(suf) && b.length > suf.length) { next = b.slice(0, -suf.length); break; }
    }
    if (!next) return null;
    if (POST_CONFIG[next]) return POST_CONFIG[next];
    b = next;
  }
};
// URP Panini：viewExtents = (aspect*tan(fov/2), tan(fov/2))；fov 取自遊戲
// 相機系統（STANDARD_FOV=10° 經 CameraFovScaler 換長寬比縮放，見
// MEMORIAL_LOBBY_SPEC §2.1；16:9 時垂直 7.51°）。曾誤假設 fov=60，
// warp 強 ~8 倍（中央 1.16x＋頂部裁 9%，即回報的「被放大」）。
function postPaniniParams(cfg) {
  const d = cfg.p ? cfg.p[0] : 0;
  const crop = cfg.p ? (cfg.p.length > 1 ? cfg.p[1] : 1) : 0;
  const aspect = app.renderer.width / Math.max(1, app.renderer.height);
  const vfov = 2 * Math.atan(Math.tan(10 * Math.PI / 360) * 1.3333 / aspect) * 360 / (2 * Math.PI);
  const tanH = Math.tan(vfov * Math.PI / 360);
  const vex = [aspect * tanH, tanH];
  let scaleF = 1;
  if (d > 0) {
    const fit = (v) => { const hyp = Math.sqrt(v * v + 1); const cd = 1 / hyp + d; return (1 / hyp) * ((1 + d) / cd); };
    scaleF = Math.min(fit(vex[0]), fit(vex[1]));
  }
  const s = 1 + (scaleF - 1) * crop;
  return [vex[0], vex[1], d, s];
}
function applyPostGrade(lobby) {
  if (!ensurePostFilter()) return null;
  const cfg = baPostOn ? baPostCfgFor(lobby) : null;
  const w = ensurePostWrap();
  // chain=1：逐像素分級移入 encode（線性域、URP 順序），baPostFilter 只留
  // 空間效果（panini/CA，分級參數中和＝srgb2lin/lin2srgb 往返恆等）。
  if (HDR_POST.on) hdrPostCfgPending = cfg ?? false;   // encode 未建時暫存（首次 render 才建）
  if (HDR_POST.on && hdrPostU) {
    const p = hdrPostU.uniforms;
    if (cfg) {
      const ex = Number.isNaN(HDR_POST.exOverride) ? (cfg.e ?? 1) : HDR_POST.exOverride;
      const con = Number.isNaN(HDR_POST.conOverride) ? (cfg.c ?? 1) : HDR_POST.conOverride;
      const sat = Number.isNaN(HDR_POST.satOverride) ? (cfg.s ?? 1) : HDR_POST.satOverride;
      const gain = Number.isNaN(HDR_POST.gainOverride) ? (cfg.g || [1, 1, 1]) : [HDR_POST.gainOverride, HDR_POST.gainOverride, HDR_POST.gainOverride];
      const lift = Number.isNaN(HDR_POST.liftOverride) ? (cfg.l || [0, 0, 0]) : [HDR_POST.liftOverride, HDR_POST.liftOverride, HDR_POST.liftOverride];
      const gam = Number.isNaN(HDR_POST.gamOverride) ? (cfg.gm || [1, 1, 1]) : [HDR_POST.gamOverride, HDR_POST.gamOverride, HDR_POST.gamOverride];
      const cf = cfg.cf || [1, 1, 1];
      const pc = postComponentsFor(lobby);
      if (pc?.lg) {
        for (let i = 0; i < 3; i++) { gain[i] *= pc.lg.gain[i]; gam[i] *= pc.lg.gamma[i]; }
      }
      setVec3InPlace(p.uGain, gain); setVec3InPlace(p.uLift, lift);
      setVec3InPlace(p.uGam, gam); setVec3InPlace(p.uCF, cf);
      p.uChain = 1; p.uExp = ex; p.uCon = con; p.uSat = sat; p.uTone = HDR_POST.tm;
      log(`[chain-diag] hdrPostU=${!!hdrPostU} uExp=${p.uExp} uCon=${p.uCon} uGam=${Array.from(p.uGam||[])} uTone=${p.uTone}`);
    } else {
      p.uChain = 0;   // 無 cfg：純 encode（＝基線行為）
    }
    hdrPostU.update();
  }
  if (!cfg) { syncFlashFilters(); return null; }
  const u = baPostFilter.resources.baPostUniforms.uniforms;
  u.uOn = 1;
  u.uExp = HDR_POST.on ? 1 : (POST_MODE === 'mild' ? 1 : (cfg.e ?? 1));
  u.uCon = HDR_POST.on ? 1 : (cfg.c ?? 1);
  u.uSat = HDR_POST.on ? 1 : (cfg.s ?? 1);
  u.uChroma = cfg.ch ?? 0;
  const pc = postComponentsFor(lobby);
  const lggGain = pc?.lg?.gain || [1, 1, 1], lggGam = pc?.lg?.gamma || [1, 1, 1];
  u.uGain = HDR_POST.on ? [1, 1, 1] : (cfg.g || [1, 1, 1]).map((v, i) => v * lggGain[i]);
  u.uLift = HDR_POST.on ? [0, 0, 0] : (cfg.l || [0, 0, 0]);
  u.uGam = HDR_POST.on ? [1, 1, 1] : (cfg.gm || [1, 1, 1]).map((v, i) => v * lggGam[i]);
  u.uCF = HDR_POST.on ? [1, 1, 1] : (cfg.cf || [1, 1, 1]);
  u.uPanini = postPaniniParams(cfg);
  {
    const pc = postComponentsFor(lobby);
    if (pc?.panini && !pc.panini.active) u.uPanini = postPaniniParams({});   // d=0＝線性投影恆等（xy 仍需視口半徑）
  }
  baPostFilter.resources.baPostUniforms.update();
  syncFlashFilters();   // flashBlur（DOF）需與 baPostFilter 共存，統一走 sync
  return { lobby, mode: POST_MODE };
}
// CPU 對照版：與 shader 完全同序（空間效果 chroma/panini 不在內，驗證時 config 需拿掉 ch/p）
function baPostCpu(rgb, cfg) {
  const G2L = c => c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  const L2G = c => c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  const MID = 0.4135884;
  const e = POST_MODE === 'mild' ? 1 : (cfg.e ?? 1);
  let lin = rgb.map(v => G2L(Math.max(v, 0)));
  lin = lin.map(v => v * e);
  let lg = lin.map(v => 0.241514 * Math.log10(Math.max(5.555556 * v, 1e-6)) + 0.584878);
  lg = lg.map(v => Math.min(Math.max(v, 0), 1));
  lg = lg.map(v => (v - MID) * (cfg.c ?? 1) + MID);
  lin = lg.map(v => (Math.pow(10, (v - 0.584878) / 0.241514) - 0.047995) / 5.555556);
  const cf = cfg.cf || [1, 1, 1];
  lin = lin.map((v, i) => v * cf[i]);
  lin = lin.map(v => Math.max(v, 0));
  const gain = cfg.g || [1, 1, 1], lift = cfg.l || [0, 0, 0], gam = cfg.gm || [1, 1, 1];
  lin = lin.map((v, i) => v * gain[i] + lift[i]);
  lin = lin.map((v, i) => Math.sign(v) * Math.pow(Math.abs(v), gam[i]));
  const luma = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  const sat = cfg.s ?? 1;
  lin = lin.map(v => luma + sat * (v - luma));
  return lin.map(v => Math.round(L2G(Math.min(Math.max(v, 0), 1)) * 255));
}

function selectLobby(key) {
  if (exporting) return;
  if (key === currentLobby) { toggleSidebar(false); return; }
  toggleSidebar(false);
  fadeIn().then(() => loadLobby(key));
}

async function loadScene(entry) {
  const s = entry?.scene;
  const b = entry?.bg;
  // 允許只有 bg（背景）而無 scene（特寫）的角色（如 Yuzu：僅有 Yuzu_BG，無 Yuzu_Scene）
  if (!s && !b) return;
  // 如果主骨架已合併場景（has Start_Idle_03），不需要載入獨立 scene/bg
  const animNames = spine?.state?.data?.skeletonData?.animations?.map(a => a.name) || [];
  if (animNames.includes('Start_Idle_03')) return;
  try {
    const loadOne = async (res) => {
      if (!res || !res.skel || !res.atlas) return null;
      const base = `assets/scene/${currentLobby}/`;
      const skel = assetUrl(base + res.skel), atlas = assetUrl(base + res.atlas);
      await Assets.load(skel);
      await Assets.load(atlas);
      const obj = Spine.from({ skeleton: skel, atlas });
      fixAdditiveSlots(obj);
      try { await prepareHdrLights(obj, atlas); } catch (e) { log('[hdr] prepare 失敗: ' + (e?.message || e)); }
      obj.skelName = (res.skel.startsWith('./') ? res.skel.slice(2) : res.skel).replace(/\.(skel|json)$/i, '').toLowerCase();
      applySkeletonMix(obj, obj.skelName);
      // 不在此自動播放——由 startBgSequence 依 BA 時間軸統一驅動（避免搶在
      // intro 之前就跑 idle 迴圈，導致 startBgSequence 的冪等判斷誤判而跳過開場）。
      return obj;
    };
    scene = await loadOne(s);
    bg = await loadOne(b);
    // 圖層：bg 插到最底，scene 置頂（特寫前景）；spine 由 loadLobby 排在 bg 之上、scene 之下。
    if (bg) app.stage.addChildAt(bg, 0);
    if (scene) app.stage.addChild(scene);
    if (scene || bg) log(`場景: ${currentLobby}`);
  } catch (e) {
    console.warn('[lobby] 場景載入失敗，略過', e);
    if (scene) { destroyTextures(collectTextures(scene)); scene.destroy(); scene = null; }
    if (bg) { destroyTextures(collectTextures(bg)); bg.destroy(); bg = null; }
  }
}

// 收集顯示物件樹上的 texture（含 children / spine attachmentCacheData）
function collectTextures(obj) {
  const set = new Set();
  const stack = [obj];
  while (stack.length) {
    const c = stack.pop();
    if (!c) continue;
    if (c.texture && !c.texture.destroyed) set.add(c.texture);
    if (c.attachmentCacheData) {
      for (const row of c.attachmentCacheData) {
        if (!row) continue;
        for (const cd of Object.values(row)) {
          if (cd && cd.texture && !cd.texture.destroyed) set.add(cd.texture);
        }
      }
    }
    if (c.children) for (const ch of c.children) stack.push(ch);
  }
  return set;
}
// 銷毀舊 spine/scene 的 texture，釋放 GPU 記憶體
function destroyTextures(set) {
  for (const t of set) {
    try { if (!t.destroyed) t.destroy(true); } catch { /* ignore */ }
  }
}

// 切換 lobby 時卸載上一隻的 assets（含 scene），避免 texture 記憶體無限累積
function unloadLobbyAssets(lobbyName) {
  if (!lobbyName) return;
  const entry = LOBBY_INDEX[lobbyName];
  if (!entry || typeof entry !== 'object') return;
  const urls = [];
  const push = (rel, base) => { if (rel) urls.push(assetUrl(base + rel.replace(/^\.\//, ''))); };
  const charBase = `assets/spine/${lobbyName}/`;
  push(entry.skel, charBase);
  push(entry.atlas, charBase);
  for (const p of entry.png || []) push(p, charBase);
  if (entry.scene) {
    const sceneBase = `assets/scene/${lobbyName}/`;
    push(entry.scene.skel, sceneBase);
    push(entry.scene.atlas, sceneBase);
    for (const p of entry.scene.png || []) push(p, sceneBase);
  }
  if (entry.bg) {
    const bgBase = `assets/scene/${lobbyName}/`;
    push(entry.bg.skel, bgBase);
    push(entry.bg.atlas, bgBase);
    for (const p of entry.bg.png || []) push(p, bgBase);
  }
  // 額外 skeleton（timeline 非本體骨架，如 CH0184_00 / Shigure_00）位於 spine/<lobby>/<skel>/
  const spineCacheKeys = [];
  const mainSkel = entry.skel ? entry.skel.replace(/^\.\//, '').replace(/\.(skel|json)$/i, '').split('/').pop().toLowerCase() : '';
  const tl = TIMELINES?.[lobbyName] ?? TIMELINES?.[String(lobbyName).toLowerCase()];
  if (tl?.tracks) {
    const extraSkel = [...new Set(tl.tracks.map(t => (t.skeleton || '').toLowerCase()).filter(s => s && s !== mainSkel))];
    for (const sk of extraSkel) {
      const base = `assets/spine/${lobbyName}/${sk}/`;
      const skUrl = assetUrl(`${base}${sk}.skel`);
      const atUrl = assetUrl(`${base}${sk}.atlas`);
      push(sk, `${base}`);
      try { Assets.unload(skUrl); } catch {}
      try { Assets.unload(atUrl); } catch {}
      spineCacheKeys.push(`${skUrl}-${atUrl}-1`);
    }
  }
  for (const u of urls) { try { Assets.unload(u); } catch {} }
  // 清除 Spine.from 的全域 skeletonData cache：Assets.unload 會銷毀 atlas texture，
  // 但 Spine.from 的 Cache（key = `${skeleton}-${atlas}-${scale}`）仍保留舊 skeletonData，
  // 下次載入同一角色會復用已銷毀 texture 的 attachment，導致 render 每幀拋錯。
  const charSkel = assetUrl(`assets/spine/${lobbyName}/${entry.skel}`);
  const charAtlas = assetUrl(`assets/spine/${lobbyName}/${entry.atlas}`);
  if (entry.skel && entry.atlas) spineCacheKeys.push(`${charSkel}-${charAtlas}-1`);
  if (entry.scene && entry.scene.skel && entry.scene.atlas) {
    const sceneSkel = assetUrl(`assets/scene/${lobbyName}/${entry.scene.skel}`);
    const sceneAtlas = assetUrl(`assets/scene/${lobbyName}/${entry.scene.atlas}`);
    spineCacheKeys.push(`${sceneSkel}-${sceneAtlas}-1`);
  }
  if (entry.bg && entry.bg.skel && entry.bg.atlas) {
    const bgSkel = assetUrl(`assets/scene/${lobbyName}/${entry.bg.skel}`);
    const bgAtlas = assetUrl(`assets/scene/${lobbyName}/${entry.bg.atlas}`);
    spineCacheKeys.push(`${bgSkel}-${bgAtlas}-1`);
  }
  for (const k of spineCacheKeys) { try { if (Cache.has(k)) Cache.remove(k); } catch {} }
}

// ---- 匿名使用統計（opt-in，預設關） ----
// 只記「lobby 看幾次、共幾秒」，每日彙總一次 POST 到 Worker D1；
// installId 是本地隨機 UUID（可重置），server 只存其 pepper 雜湊，不存 IP/UA。
const STATS_URL = 'https://ba-assets.imlindora.workers.dev/api/stats';
// 爆紅擴充：再開 Cloudflare 帳號、把 Worker+D1 同樣 deploy 一份後，加進這個陣列即可。
// 寫入按 installId 分片（一台裝置永遠打同一個，榜單不重複計）；讀榜全查再合併。
// 目前只有一組，上線行為與單 URL 完全一致。
const STATS_URLS = [
  STATS_URL,
  'https://ba-assets.linaugus499.workers.dev/api/stats',
  'https://ba-assets.cihaolin.workers.dev/api/stats',
  'https://ba-assets.imdorami.workers.dev/api/stats',
];
function statsShardUrl(key) {
  const urls = (STATS_URLS && STATS_URLS.length ? STATS_URLS : [STATS_URL]).filter(Boolean);
  if (urls.length === 1) return urls[0];
  let h = 2166136261; // FNV-1a（分片只要穩定散開，不用加密強度）
  const s = String(key || '');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return urls[(h >>> 0) % urls.length];
}
// 純函數：合併多庫 top（views/seconds 相加、installs 取 max 當下界、重排 rank）
function statsMergeTops(lists) {
  const merged = {};
  for (const top of (lists || [])) {
    for (const row of (top || [])) {
      if (!row || !row.lobby) continue;
      const m = merged[row.lobby] || (merged[row.lobby] = { views: 0, seconds: 0, installs: 0 });
      m.views += row.views || 0;
      m.seconds += row.seconds || 0;
      m.installs = Math.max(m.installs, row.installs || 0);
    }
  }
  const byLobby = {};
  Object.entries(merged)
    .sort((a, b) => b[1].views - a[1].views)
    .forEach(([lobby, v], i) => { byLobby[lobby] = { rank: i + 1, views: v.views, seconds: v.seconds, installs: v.installs }; });
  return byLobby;
}
const setStatsCk = document.getElementById('setStatsCk');
function statsEnabled() {
  try { return localStorage.getItem('ba_stats_optin') === '1'; } catch { return false; }
}
// 邀請只問一次（開機面板 / 首次進大廳共用此旗標）
function statsAsked() {
  try { return localStorage.getItem('ba_stats_asked') === '1'; } catch { return true; }
}
function markStatsAsked() {
  try { localStorage.setItem('ba_stats_asked', '1'); } catch {}
}
function statsSetOptIn(on) {
  try {
    if (on) {
      localStorage.setItem('ba_stats_optin', '1');
      statsInstallId(true);
      // 從現在開始計，不補算 views（避免打開那一下灌水）
      _statsLobby = (typeof currentLobby === 'string' && currentLobby) || null;
      _statsLobbySince = Date.now();
    } else {
      localStorage.setItem('ba_stats_optin', '0');
      try { localStorage.removeItem('ba_stats_pending'); } catch {}
      _statsLobby = null;
    }
  } catch {}
}
function statsInstallId(create = true) {
  try {
    let id = localStorage.getItem('ba_install_id');
    if (!id && create) {
      id = (crypto?.randomUUID
        ? crypto.randomUUID()
        : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
      localStorage.setItem('ba_install_id', id);
    }
    return id || null;
  } catch { return null; }
}
function statsLocalDate(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function statsLoadPending() {
  try {
    const p = JSON.parse(localStorage.getItem('ba_stats_pending') || 'null');
    if (p && typeof p === 'object' && p.dates && typeof p.dates === 'object') return p;
  } catch {}
  return { dates: {} };
}
function statsSavePending(p) {
  try {
    const ks = Object.keys(p.dates || {}).sort();
    while (ks.length > 8) delete p.dates[ks.shift()]; // 最多留 8 天
    localStorage.setItem('ba_stats_pending', JSON.stringify(p));
  } catch {}
}
let _statsLobby = null, _statsLobbySince = 0;
function statsSettle() {
  // 結算當前 lobby 的秒數（不算一次進入）
  if (!statsEnabled()) { _statsLobby = null; return; }
  if (!_statsLobby) return;
  const secs = Math.floor((Date.now() - _statsLobbySince) / 1000);
  _statsLobbySince = Date.now();
  if (secs <= 0) return;
  const p = statsLoadPending();
  const day = statsLocalDate();
  const d = p.dates[day] || (p.dates[day] = {});
  const e = d[_statsLobby] || (d[_statsLobby] = { views: 0, seconds: 0 });
  e.seconds = Math.min(86400, (e.seconds || 0) + secs);
  statsSavePending(p);
}
function statsEnterLobby(name) {
  statsSettle();
  _statsLobby = null;
  if (!name || !statsEnabled()) return;
  _statsLobby = name;
  _statsLobbySince = Date.now();
  const p = statsLoadPending();
  const day = statsLocalDate();
  const d = p.dates[day] || (p.dates[day] = {});
  const e = d[name] || (d[name] = { views: 0, seconds: 0 });
  e.views = Math.min(10000, (e.views || 0) + 1);
  statsSavePending(p);
}
async function statsFlush(useBeacon = false) {
  // 只送「今天以前」的完整天；今天的繼續累積（server 端 REPLACE，冪等重送安全）
  if (!statsEnabled()) return;
  const id = statsInstallId(false);
  if (!id) return;
  const p = statsLoadPending();
  const today = statsLocalDate();
  const days = Object.keys(p.dates || {}).filter((d) => d < today).sort();
  for (const day of days) {
    const entries = Object.entries(p.dates[day] || {})
      .filter(([, v]) => v && ((v.views || 0) > 0 || (v.seconds || 0) > 0))
      .map(([lobby, v]) => ({ lobby, views: v.views || 0, seconds: v.seconds || 0 }));
    if (!entries.length) { delete p.dates[day]; continue; }
    const payload = JSON.stringify({ installId: id, date: day, entries });
    // 分片寫入；beacon 只能發射不管（回來也讀不到），fetch 才逐個 failover
    const shard = statsShardUrl(id);
    const order = [shard, ...((STATS_URLS && STATS_URLS.length ? STATS_URLS : [STATS_URL]).filter((u) => u && u !== shard))];
    let ok = false;
    if (useBeacon && navigator.sendBeacon) {
      try { ok = navigator.sendBeacon(shard, new Blob([payload], { type: 'application/json' })); } catch { ok = false; }
    } else {
      for (const u of order) {
        try {
          const r = await fetch(u, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: payload, keepalive: true,
          });
          if (r.ok) { ok = true; break; }
        } catch { /* 下一個 */ }
      }
    }
    if (ok) delete p.dates[day];
    else break; // 網路不行就留著下次送
  }
  statsSavePending(p);
}
// 離開頁面：結算秒數＋嘗試送出完整天；平時每 5 分鐘結算＋送（跨日時順便送出昨天）
window.addEventListener('pagehide', () => { statsSettle(); statsFlush(true); });
setInterval(() => { statsSettle(); statsFlush(false); }, 5 * 60 * 1000);
setTimeout(() => { statsFlush(false); }, 45000); // 開機 45s 後送一次積壓（避開開機下載尖峰）

// ---- 人氣排行讀取（公開 top API；看榜不需要 opt-in） ----
let _statsTop = null; // { days, at, byLobby: {lobby: {rank, views, seconds, installs}} }
async function statsFetchTop(days = 30, force = false) {
  days = (days === 7) ? 7 : 30;
  const ck = 'ba_stats_top_' + days;
  if (!force) {
    if (_statsTop && _statsTop.days === days && Date.now() - _statsTop.at < 24 * 3600e3) return _statsTop;
    try {
      const c = JSON.parse(localStorage.getItem(ck) || 'null');
      if (c && c.days === days && Date.now() - (c.at || 0) < 24 * 3600e3 && c.byLobby) {
        if (!_statsTop || _statsTop.days !== days) _statsTop = c;
        return c;
      }
    } catch {}
  }
  // 讀榜：全部 endpoint 都查再合併（單 URL 時就是一次請求，行為不變）
  const urls = (STATS_URLS && STATS_URLS.length ? STATS_URLS : [STATS_URL]).filter(Boolean);
  let lists;
  if (urls.length === 1) {
    const r = await fetch(urls[0] + '/top?days=' + days + '&limit=200');
    if (!r.ok) throw new Error('top ' + r.status);
    const j = await r.json();
    lists = [j.top || []];
  } else {
    const settled = await Promise.allSettled(urls.map(async (u) => {
      const r = await fetch(u + '/top?days=' + days + '&limit=200');
      if (!r.ok) throw new Error('top ' + r.status);
      return (await r.json()).top || [];
    }));
    lists = settled.filter((s) => s.status === 'fulfilled').map((s) => s.value);
    if (!lists.length) throw new Error('top all failed');
  }
  const byLobby = statsMergeTops(lists);
  _statsTop = { days, at: Date.now(), byLobby };
  try { localStorage.setItem(ck, JSON.stringify(_statsTop)); } catch {}
  return _statsTop;
}
function statsRankOf(lobbyKey) {
  return (_statsTop && _statsTop.byLobby && _statsTop.byLobby[lobbyKey]) || null;
}
// 時長單位要在地化（'12m 5s' 對日/韓使用者很突兀）
function fmtDur(s) {
  s = Math.max(0, Math.floor(s || 0));
  if (s < 60) return s + t('unit.s');
  if (s < 3600) return Math.floor(s / 60) + t('unit.m');
  return (s / 3600).toFixed(1) + t('unit.h');
}
// 開機 60s 後抓一次 30 天榜（避開開機下載尖峰）；失敗靜默，下次開設定/側欄再說
setTimeout(() => {
  statsFetchTop(30).then(() => {
    try { if (sidePanel?.classList.contains('open')) renderSidebar(); } catch {}
  }).catch(() => {});
}, 60000);

let loadGen = 0;   // loadLobby 世代計數（見 loadLobby 內 alive 守衛）
async function loadLobby(name) {
  if (exporting) return;
  hideErr();   // 新載入嘗試清除舊錯誤列（桌布重試成功後不殘留）
  // 逐廳渲染模式（十/十一輪裁定，十二輪起為預設）：T3（無光層）或有 LGG 覆寫 →
  // plain（gamma 合成＝viewer 語義）；其餘（T1/T2 無 LGG）→ v2（線性合成）。
  // 用戶裁定錨點：T3→plain；Hanako/CH0070→v2；CH0230/CH0284→plain。
  // URL mode=v2|plain 可強制覆寫（舊全庫 v2 行為＝mode=v2）。
  await Promise.all([loadLightTier(), loadModeOverride()]);
  RENDER_MODE = (() => {
    if (RENDER_MODE_URL && RENDER_MODE_URL !== 'auto') return RENDER_MODE_URL;
    const k = String(name).toLowerCase();
    if (MODE_OVERRIDE[k]) return MODE_OVERRIDE[k];   // 用戶裁定錨點
    if (LIGHT_TIER_CACHE[String(name)] === 'T3' || LIGHT_TIER_CACHE[k] === 'T3') return 'plain';
    const c = baPostCfgFor(name);
    if (c && (c.g || c.gm)) return 'plain';          // LGG 覆寫 → plain（ch0230/ch0284/koharu 錨點）
    // 無 LGG：全屏軟光層存在（idle 覆蓋 ≥0.8 視口）→ v2（hanako 1.59/ch0070 1.00 錨點）；
    // 覆蓋低（yuuka 0.14）→ plain（合成誤差不可見）。無普查資料的廳 → v2（保守=舊行為）。
    const cov = IDLE_COV[String(name)] ?? IDLE_COV[k];
    return (cov != null && cov < 0.8) ? 'plain' : 'v2';
  })();
  VC_G2L_ACTIVE = HDR_MODE && RENDER_MODE !== 'plain';
  // 世代守衛：快速連切（或開機與側欄點擊撞期）時，只有最新一次能跑完；
  // 被超車的舊流程在每個 await 檢查點安靜出局，避免回頭拆掉新大廳的資源。
  const gen = ++loadGen;
  const alive = () => gen === loadGen && !exporting;
  stopPreview();   // 切 lobby：停掉單句試播（音訊＋氣泡＋busy 一併收）
  clearTimeout(sceneStabTimer);
  const oldLobby = currentLobby;
  let oldTextures = new Set();
  if (spine) {
    oldTextures = collectTextures(spine);
    spine.state.clearListeners?.();
    teardownLobbyParticles();   // 粒子層是 spine child，先拆 ticker/層再 destroy
    spine.destroy();
    spine = null;
  }
  // Tear down the old scene BEFORE unloading its assets: Assets.unload destroys
  // the atlas Textures, and rendering a still-mounted scene whose textures were
  // just destroyed throws inside pixi's texture system on every frame (which in
  // turn kills the app ticker and the white-flash clock).
  if (scene) {
    for (const t of collectTextures(scene)) oldTextures.add(t);
    scene.destroy();
    scene = null;
  }
  if (bg) {
    for (const t of collectTextures(bg)) oldTextures.add(t);
    bg.destroy();
    bg = null;
  }
  for (const ex of extras) {
    for (const t of collectTextures(ex)) oldTextures.add(t);
    ex.destroy();
  }
  extras = [];
  extraVisibility = [];
  unloadLobbyAssets(oldLobby);
  destroyTextures(oldTextures);
  clearTimers();
  stopBaseRandom();      // 換廳：取消上一個 lobby 的 BaseRandom 排程
  resetWhiteFlash();
  state.busy = null;
  state.blockInteractionOnPlay = false;
  state.blockList = [];
  state.introBlock = false;
  introVirtual = false;
  syncSkipBtn();
  introWindowEnd = 0;
  patting = false;
  headAnchorBone = null;

  const entry = LOBBY_INDEX[name];
  if (!entry) { showErr(t('msg.notInIndex', { name })); return; }
  // web 模式：等 Service Worker 接管頁面。首次訪問/硬重載後 SW 在 installing，
  // 未接管的頁面 fetch 不經 SW → Cache Storage 裡剛下載的 spine/voice 全部 404。
  if (WEB_MODE && navigator.serviceWorker) {
    try {
      await Promise.race([
        (async () => {
          if (navigator.serviceWorker.controller) return;
          await navigator.serviceWorker.ready;
          await new Promise((r) => {
            const chk = () => (navigator.serviceWorker.controller ? r() : setTimeout(chk, 100));
            chk();
          });
        })(),
        new Promise((_, rej) => setTimeout(() => rej(new Error('sw ready timeout')), 3000)),
      ]);
    } catch (e) {
      console.warn('[lobby] SW 未及時接管', e.message);
    }
    // 強制重新載入（Ctrl+Shift+R）會讓「本次導航」完全繞過 SW：controller 恒 null，
    // Cache Storage 的 spine/voice 全部讀不到 → 打網路 404。
    // 對策：此頁面注定拿不到快取 → 存旗標自動一般重載一次（reload 後 SW 接管即恢復；
    // sessionStorage 防止無限循環——使用者若連按硬重載，最多自動重載一次）。
    if (!navigator.serviceWorker.controller && !sessionStorage.getItem('ba_forceReloaded')) {
      try {
        sessionStorage.setItem('ba_forceReloaded', '1');
        location.reload();
        return;   // 不 return 之後的程式碼會在 reload 前繼續跑
      } catch {}
    }
  }
  // 按需補齊：確保該 lobby 的資源已在本地（隨播隨下）
  if (!_assetInfo && window.ba?.checkAssets) {
    // 首訪/硬重載後 checkAssets 可能尚未完成；deep-link 直接進大廳時在此補跑一次
    try { _assetInfo = await window.ba.checkAssets({ voice: voiceLang, audioFmt: audioExt }); } catch {}
    if (!alive()) return;
  }
  if (_assetInfo?.lobbies?.[name]) {
    try { await ensureLobbyAssets(name); retryBgmIfSilent(); } catch (e) { console.warn('[lobby] 隨播隨下失敗', e.message); }
    if (!alive()) return;
  }
  loadIdleClip(entry);
  loadingEl.classList.add('show');
  const ldRec = (typeof studentForLobby === 'function') ? studentForLobby(name) : null;
  loadingText.textContent = t('loading.load', {
    name: (typeof studentDisplay === 'function' ? studentDisplay(ldRec) : null) || prettyName(name),
  });
  try {
    const charAssets = entry.skel && entry.atlas
      ? [assetUrl(`assets/spine/${name}/${entry.skel}`), assetUrl(`assets/spine/${name}/${entry.atlas}`)]
      : [];
    await Promise.all(charAssets.map(a => Assets.load(a)));
    if (!alive()) return;   // 被超車：不可再建 spine，否則蓋掉新大廳
    spine = Spine.from({ skeleton: charAssets[0], atlas: charAssets[1] });
    fixAdditiveSlots(spine);
    // hdr 烘焙必須在 addChild/開播前完成（先好再播）：異步跑到一半會讓光槽逐槽換貼圖，
    // 開場出現「怪怪的→閃一下」。頁面解碼有快取，整體遞增延遲 <0.5s。
    try { await prepareHdrLights(spine, charAssets[1]); } catch (e) { log('[hdr] prepare 失敗: ' + (e?.message || e)); }
    if (!alive()) return;
    const sch = SCHEDULE?.lobbies?.[name];
    currentLobbyVoiceFolder = sch?.voiceFolder || null;
    voiceSkip.clear();
    for (const m of sch?.missingMedia || []) voiceSkip.add(m);
    validVoices = new Set((VOICE_INDEX[sch?.characterId] || []).map(f => f.toLowerCase().replace(/\.ogg$/, '')));
    spine.state.addListener({ event: onAnimationEvent, complete: onTrackComplete });
    applySkeletonMix(spine, entry.skel);
    setupLipHook(spine);
    setupEyes();
    setupInteraction();
    app.stage.addChild(spine);
    currentLobby = name;
    try { localStorage.setItem('ba_lastLobby', name); } catch {}
    statsEnterLobby(name);
    // 首次進大廳邀請一次（自動化流程跳過，避免 confirm 擋住 PROBE）
    try {
      if (!BA_DEBUG.auto && !statsAsked()) {
        markStatsAsked();
        if (await showConfirm({ title: t('set.statsTitle'), msg: t('set.statsInvite'), ok: t('dlg.ok') })) statsSetOptIn(true);
        if (setStatsCk) setStatsCk.checked = statsEnabled();
      }
    } catch {}
  } catch (e) {
    showErr(t('msg.loadFail', { name, err: friendlyErr(e) }));
    loadingEl.classList.remove('show');
    return;
  }

  await loadScene(entry);
  if (!alive()) return;
  // Akari 為三獨立 spine（spine=本體 / bg=背景 / scene=特寫）：本體無 Start_Idle_03，
  // 故 sceneIndependent=true，由 fitScene/applyCamera 對獨立 scene 物件個別定位。
  const animNames2 = spine?.state?.data?.skeletonData?.animations?.map(a => a.name) || [];
  sceneIndependent = animNames2.includes('Start_Idle_03')
    ? false
    : !!(entry.bg) || !!(entry.scene && entry.scene.skel && entry.scene.skel !== entry.skel);
  // 圖層順序：bg 最底 → spine（本體）中 → scene（特寫）最頂（前景）。其餘 UI/對話在互動時
  // 才 addChild，自然位於最上層。
  // 注意：baPostOn 時 ticker 的 ensurePostWrap 會把 stage children 搬進 postWrap——
  // loadScene 的 await 期間必定發生（Hoshino 等有場景的大廳），bg/spine/scene 可能散在
  // 兩個容器，直接 app.stage.setChildIndex 會拋「The supplied Container must be a child
  // of the caller」。統一收進當前圖層根（postWrap 或 stage）再排序。
  const layerRoot = (baPostOn && postWrap && postWrap.parent === app.stage) ? postWrap : app.stage;
  for (const c of [bg, spine, scene]) {
    if (c && c.parent !== layerRoot) layerRoot.addChild(c);   // addChild 自動脫離舊 parent
  }
  if (bg && scene) {
    layerRoot.setChildIndex(bg, 0);
    layerRoot.setChildIndex(spine, 1);
    layerRoot.setChildIndex(scene, layerRoot.children.length - 1);
  } else if (scene) {
    layerRoot.setChildIndex(scene, layerRoot.children.length - 1);
    layerRoot.setChildIndex(spine, Math.max(0, layerRoot.children.length - 2));
  } else {
    layerRoot.setChildIndex(spine, Math.max(0, layerRoot.children.length - 1));
  }
  fitted = false;
  // frame on the Idle pose (mesh geometry only exists after a render), then play the intro
  idleClip = resolveIdleClip();
  setAnimationWithClipMix(0, idleClip, true);
  let frames = 0;
  const waitFit = () => {
    if (++frames < 3) requestAnimationFrame(waitFit);
    else {
      if (!alive()) return;
      fitScene();
      playStart();
      initLobbyParticles(name);   // 大廳 Unity 粒子層（資料驅動，見 lobby_particles.json）
      log(`[layout] ${name}: scene=${!!scene} charScale=${charScale.toFixed(3)} cameraTargetY=${cameraTargetY.toFixed(0)}`);
    }
  };
  requestAnimationFrame(waitFit);
  if (!alive()) return;   // 被超車：BGM/名稱/自動演出/fade 都留給最新一次
  setBgm(bgmForLobby(name));
  renderStudentName(name);
  if (infoPanel?.classList.contains('open')) renderInfoPanel();
  scheduleAutonomy();
  loadingEl.classList.remove('show');
  fadeOut();
  try { await loadPostConfig(); } catch (e) {}
  if (!alive()) return;
  applyPostGrade(name);
  log(`${name} 載入完成 — ${prettyName(name)}`);
}

let fadeTimer = null;
function fadeIn() {
  fadeEl.classList.add('on');
  return new Promise((res) => {
    clearTimeout(fadeTimer);
    fadeTimer = setTimeout(res, 720);
  });
}
function fadeOut() {
  fadeEl.classList.remove('on');
}

function switchLobby(dir) {
  if (exporting || !ORDER.length || loadingEl.classList.contains('show')) return;
  const order = ORDER.filter(k => !lobbyGroupInfo(k).isDup);   // skip resource copies
  if (!order.length) return;
  const i = Math.max(0, order.indexOf(currentLobby));
  const next = order[(i + dir + order.length) % order.length];
  if (next === currentLobby) return;
  fadeIn().then(() => loadLobby(next));
}

// spine track completion -> return reactive tracks to rest
function onTrackComplete(entry) {
  // Intro (Start_Idle_01) finished on track 0 -> release the interaction lock so
  // the player can tap/pat; track 0 now loops the idle clip.
  // 背景序列（track 3）自 t=0 獨立運行，與 track 0 完成與否無關——
  // 不在此重啟，否則輸送帶會跳回起點（見 startBgSequence 冪等註解）。
  if (entry.trackIndex === 0 && state.introBlock) {
    state.introBlock = false;
    ensureBaseRandom();   // 開場結束後才讓 BaseRandom 隨機點綴接手
  }
  if (entry.trackIndex === 1 && !state.busy) {
    if (state.busy === 'talk') return; // handled by timer
    restTracks();
  }
  syncSkipBtn();
}

// Background + closeup sequence. Akari_home 為三個獨立物件：spine=角色本體、
// bg=背景骨架、scene=開場壽司特寫。時間軸還原自各 lobby 的 SpineClip 資產
// （spinelobbies-<char>_home dependency-assets，非猜測）：
//   - scene(特寫): Start_Idle_01 @0s，播完本體進場（白閃）時移除
//   - bg(背景)   : track0 = main idle（IsTrackMainIdle=1）立即循環；
//                  若有 BaseRandom clip（Akari_bg: Start_Idle_01 IntroDelay=3.0 → Next=Idle_01）
//                  則以「Start_X 延遲 → X 迴圈」取代 track0 播法。
//   - spine(本體): 由 playStart 驅動（HoshinoTimeline/Akari_Timeline 的 Spine Animation State Track）
// 星野（Hoshino_home_background）特殊：Idle_01 是 main idle（水族館常駐循環），
// 鯨魚序列在 track1 疊加——Start_WhaleMove_01_R 於 RandomTiming delay 3~4s 後播一次，
// FinishType=PlayNext 接 WhaleMove_01_R（loop）。此為遊戲 Hoshino_home_background
// SpineClip 的 PlayMode/Track/IntroDelay 實際欄位值。
function startBgSequence({ skip = false } = {}) {
  // ---- BG（獨立 spine 物件）----
  if (bg && bg.state) {
    const bgAnims = bg.state.data.skeletonData.animations.map(a => a.name);
    const has = n => bgAnims.includes(n);
    const bgLoopMain = has('Idle_01') ? 'Idle_01' : bgAnims[0];
    // 星野鯨魚序列（track1 疊加）：僅當骨架同時具備三者才走此路徑
    const whaleIntro = has('Start_WhaleMove_01_R') && has('WhaleMove_01_R') && has('Idle_01');
    if (!skip) {
      // 冪等：已在目標狀態就別重啟——setAnimation 會從 t=0 重播造成頓挫。
      const cur = bg.state.getCurrent(whaleIntro ? 1 : 0);
      if (cur && cur.animation &&
          cur.animation.name === (whaleIntro ? 'Start_WhaleMove_01_R' : bgLoopMain) &&
          (whaleIntro || cur.loop)) return;
      if (whaleIntro) {
        // track0：水族館常駐 idle 立即循環（遊戲 IsTrackMainIdle 行為）
        setObjAnim(bg, 0, 'Idle_01', true);
        // track1：鯨魚進場事件——RandomTimingIntroDelayMode=Random(1), 3~4s
        const delay = 3 + Math.random();
        setObjAnim(bg, 1, 'Start_WhaleMove_01_R', false, delay);
        // FinishType=PlayNext(3)：接 WhaleMove_01_R loop（IntroMix 0.0＝硬切，照數據）
        addObjAnim(bg, 1, 'WhaleMove_01_R', true, 0);
        log(`bg: Idle_01@0 + 鯨魚序列 track1 (+${delay.toFixed(2)}s)`);
      } else {
        // 一般 lobby：Start_X 延遲 timelineBodyStart() 後播一次 → X 迴圈
        const bgIntro = bgAnims.find(n => n.startsWith('Start_') && bgAnims.includes(n.slice(6)));
        const bgLoop = bgIntro ? bgIntro.slice(6) : bgLoopMain;
        if (bgIntro) {
          setObjAnim(bg, 0, bgIntro, false, timelineBodyStart());
          addObjAnim(bg, 0, bgLoop, true, 0);
        } else {
          setObjAnim(bg, 0, bgLoop, true);
        }
      }
    } else {
      // skip（略過開場）：直接進入穩定態。鯨魚序列維持完整（遊戲 skip 只跳 timeline，
      // bg 的 BaseRandom 事件照常排程），但為了畫面即時穩定，直接把鯨魚放到 loop。
      if (whaleIntro) {
        bg.state.setAnimation(0, 'Idle_01', true);
        bg.state.setAnimation(1, 'WhaleMove_01_R', true);
      } else {
        const bgIntro = bgAnims.find(n => n.startsWith('Start_') && bgAnims.includes(n.slice(6)));
        bg.state.setAnimation(0, bgIntro ? bgIntro.slice(6) : bgLoopMain, true);
      }
    }
  }
  // ---- SCENE（開場壽司特寫，獨立 spine 物件）----
  if (scene && scene.state) {
    if (!skip) {
      // 特寫從 0s 起播一次（BA 時間軸 m_Start=0）；播至本體進場（白閃）時由
      // removeSceneCloseup 整個移除（見 tickWhiteFlash）。動畫名由 scene 骨架
      // 實際內容解析（防大小寫變體，同 resolveStartClip 的處理）。
      const sa = scene.state.data.skeletonData.animations.map(a => a.name);
      const sIntro = sa.find(n => /^start_idle/i.test(n)) || sa.find(n => /^start/i.test(n));
      if (sIntro) { scene.state.setAnimation(0, sIntro, false); armSceneCloseup(); }
    } else {
      removeSceneCloseup();
    }
  }
}

// Head anchor for the Pat-vs-Look hold region test. Every lobby skeleton ships a
// Touch_Point / Touch_Eye bone pair under head_Rot (Airi: Touch_Point≈(582,66),
// Touch_Eye≈(493,82) in the 3000-unit skeleton) — the very bones the Pat_01_M /
// Look_01_M animations key, so they mark the head region.
let headAnchorBone = null;
const HEAD_PAT_RADIUS = 130;   // spine units around the head anchor

function headBone() {
  if (headAnchorBone) return headAnchorBone;
  if (!spine) return null;
  headAnchorBone =
    spine.skeleton.findBone('Touch_Eye') ||
    spine.skeleton.findBone('Touch_Point') ||
    spine.skeleton.findBone('head') ||
    null;
  return headAnchorBone;
}
function isHeadRegion(sx, sy) {
  const b = headBone();
  if (!b) return false;   // no anchor → whole body is Look (no Pat region)
  const g = spine.toGlobal({ x: b.worldX, y: b.worldY });
  const r = HEAD_PAT_RADIUS * spine.scale.x;
  return Math.hypot(sx - g.x, sy - g.y) <= r;
}

// 臉頰（Touch_Point 骨）區：骨架自帶 Touch_Point_Key_press / Touch_Point_Rot_press
// 按壓 keyframe（例：CH0347），即「特別反應」的嵌入點——Pinch/Touch/HandFollow 按
// 住該區播放，頭區維持 Pat/Pat2 摸頭。
let faceAnchorBone = null;
const FACE_PAT_RADIUS = 85;    // spine units around the Touch_Point cheek anchor
const FACE_GESTURE = { pinch: 'Pinch', touch: 'Touch', handfollow: 'HandFollow' };
function faceBone() {
  if (faceAnchorBone) return faceAnchorBone;
  if (!spine) return null;
  faceAnchorBone =
    spine.skeleton.findBone('Touch_Point') ||
    spine.skeleton.findBone('Touch_Eye') ||
    null;
  return faceAnchorBone;
}
// 該 lobby 是否擁有某特別手勢（依實際 clip 名稱判斷，相容舊 lobby）。
function ownsFaceGesture(mode) {
  const base = FACE_GESTURE[mode];
  if (!base) return false;
  return animNames().some(n => n.startsWith(base + '_'));
}
function isFaceRegion(sx, sy) {
  const b = faceBone();
  if (!b) return false;
  const g = spine.toGlobal({ x: b.worldX, y: b.worldY });
  const r = FACE_PAT_RADIUS * spine.scale.x;
  return Math.hypot(sx - g.x, sy - g.y) <= r;
}

// tap-to-talk 碰撞盒：遊戲本體用掛在 BodyTouch 物件上的 BoxCollider 接 NGUI
// OnClick（SpineCharacterBodyTouch → BodyTouch()），點中盒內才 Talk，
// 點外不說話。盒座標是骨架-root 單位（prefab arb），經 spine.toGlobal 轉螢幕
//（含翻轉/縮放），與頭/臉頰判定同路。無資料 lobby 回 true（舊行為：點哪都 Talk）。
function isBodyTouchRegion(sx, sy) {
  const boxes = BODYTOUCH[currentLobby];
  if (!spine || !boxes || !boxes.length) return true;
  for (const b of boxes) {
    if (pointInQuad(sx, sy, zoneCornersScreen(b))) return true;
  }
  return false;
}

// 按住區路由：臉頰→特別手勢（Pinch/Touch/HandFollow），頭→Pat/Pat2，其餘→Look。
// 特別 lobby 在臉頰區保留特別反應，頭區仍可撫摸（Pat/Pat2 交替）。
function gestureForHold(sx, sy) {
  if (interactionMode && ownsFaceGesture(interactionMode) && isFaceRegion(sx, sy)) {
    return interactionMode;
  }
  if (isHeadRegion(sx, sy)) return 'head';
  return 'look';
}

// ---- game-faithful input model (SpineDragIK + SpineCharacterBodyTouch) ----
// The client gates every gesture behind its own prefab BoxCollider with NGUI
// depth priority: Pinch(0) > Pat/Touch/Hand(-89) > Talk BodyTouch(-90) >
// Look EyeIK(-100, near-fullscreen). Press arms the topmost zone; after its
// TriggerDelay (0.1s, Touch 0.0) the IngClip plays and the zone's bone lerps
// toward the pointer (clamped to its Min/Max); release plays the EndClip and
// eases the bone back. Talk has NO time limit (OnClick has no timing check).
function zoneCornersScreen(rec) {
  // rot 為 skeleton 幀角（y 朝下系，直接可用）；無 rot 時退化為 AABB。
  const rot = rec.rot || 0;
  const c = Math.cos(rot), s = Math.sin(rot);
  const hw = rec.w / 2, hh = rec.h / 2;
  const pts = [];
  for (const [lx, ly] of [[hw, hh], [-hw, hh], [-hw, -hh], [hw, -hh]]) {
    pts.push(spine.toGlobal({ x: rec.cx + lx * c - ly * s, y: rec.cy + lx * s + ly * c }));
  }
  return pts;
}
function zoneRectScreen(rec) {
  const q = zoneCornersScreen(rec);
  const xs = q.map(p => p.x), ys = q.map(p => p.y);
  return { x0: Math.min(...xs), y0: Math.min(...ys),
           x1: Math.max(...xs), y1: Math.max(...ys) };
}
function pointInQuad(px, py, q) {
  let inside = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
    const xi = q[i].x, yi = q[i].y, xj = q[j].x, yj = q[j].y;
    if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}
function hasZoneData() {
  return !!(IKZONES[currentLobby] || BODYTOUCH[currentLobby]);
}
// Topmost zone at the press point（NGUI Raycast：依 depth 只取最上層單一物件，
// 同深度時取離中心近者）。pat2 entries (CH0346/47) carry their own clip/end。
// BodyTouch(depth −90) 是真正的 OnClick→Talk 目標，壓在 EyeIK(−100) 之上：
// 軀幹/頸部被 bodytouch 蓋到的位置按住時，遊戲只會收到 bodytouch 的
// OnPress/OnClick（沒有任何 handler）→ 不會啟動 EyeIK（眼不跟手），僅在
// 原地乾淨點擊（見 onPointerUp 的位移門檻）時 Talk。無命中回 null（遊戲端
// 就是沒有任何 collider 收到事件）。
function zoneAt(sx, sy) {
  const Z = IKZONES[currentLobby];
  const cands = [];
  if (Z) {
    if (Z.pinch) cands.push({ kind: 'pinch', rec: Z.pinch });
    if (Z.hairpat) cands.push({ kind: 'pat', rec: Z.hairpat });
    for (const b of (Z.pat2 || [])) cands.push({ kind: 'pat', rec: b });
    if (Z.touch) cands.push({ kind: 'touch', rec: Z.touch });
    if (Z.hand) cands.push({ kind: 'hand', rec: Z.hand });
    if (Z.eye) cands.push({ kind: 'look', rec: Z.eye });
  }
  for (const b of (BODYTOUCH[currentLobby] || [])) {
    if (pointInQuad(sx, sy, zoneCornersScreen(b))) { cands.push({ kind: 'talk', rec: b }); break; }
  }
  let best = null;
  for (const c of cands) {
    const q = zoneCornersScreen(c.rec);
    if (!pointInQuad(sx, sy, q)) continue;
    const r = zoneRectScreen(c.rec);
    const d = c.rec.depth ?? (c.kind === 'talk' ? -90 : -89);   // bodytouch UIWidget depth = −90（278/278 廳）
    const nc = Math.hypot(sx - (r.x0 + r.x1) / 2, sy - (r.y0 + r.y1) / 2);
    if (!best || d > best.d || (d === best.d && nc < best.nc)) best = { ...c, d, nc };
  }
  return best;
}

let pressSess = null;   // { kind, rec, timer, triggered }
let ikPointer = { x: 0, y: 0 };  // NGUI 語意的拖曳位置：按下時固定，超過 dragThreshold 才更新
let ikDrag = null;      // { bone, kind, rest:{x,y}, T:{x,y}, rect, off, spd, relSpd, pressing }
let lastIkT = 0;

// SpineDragIK 忠實版（parent-local）：目標計算與緩動都在骨骼的 parent local
// 座標（spine data 系、y 朝上）進行，等同遊戲直接寫 Bone.localPosition 的空間。
//   * 抽出值（rect/ox/oy/off）是 y 朝下的骨架單位 → clamp 前翻回 y-up：
//     Min=(x0, −y1)、Max=(x1, −y0)、OrigLocalPos=(ox, −oy)、OffY=−offy。
//   * BoneCenterOffset 依遊戲 UpdateDestLocalPos：clamp「前」相加、不扣回。
//   * CoTrigger 觸發時遊戲先 Bone.localPosition = OrigLocalPos（snap 回原點）再
//     起跑，這裡同序處理。
function ikSetupDrag(kind, rec) {
  if (!spine || !rec || !rec.dragBone || !rec.drag) return false;
  const bone = spine.skeleton.findBone(rec.dragBone);
  if (!bone) return false;
  const g = rec.drag;
  const restLocal = { x: g.ox || 0, y: -(g.oy || 0) };
  ikDrag = { bone, kind, local: !!bone.parent,
    restLocal,
    rest: { x: bone.worldX, y: bone.worldY },
    T: { x: bone.worldX - (g.ox || 0), y: bone.worldY - (g.oy || 0) },
    rect: { x0: g.x0, y0: g.y0, x1: g.x1, y1: g.y1 },
    off: { x: g.offx || 0, y: g.offy || 0 },
    // 遊戲 |d|² < 5e-5 視為到位（Unity local；local = 骨架/100 → 骨架單位² = 5e-5×100²）
    eps2: 0.5,
    spd: rec.dragSpd || 0.1, relSpd: rec.relSpd || 0.1, pressing: true };
  if (ikDrag.local) { bone.x = restLocal.x; bone.y = restLocal.y; }   // CoTrigger 的 OrigLocalPos 重置
  return true;
}
// 指標 → 目標（parent local，y-up）。等價遊戲 UpdateDestLocalPos：
//   parent.InverseTransformPoint(Camera.ScreenToWorldPoint(screenPos))
//   → clamp(local + BoneCenterOffset, Min, Max)。
function ikDragTargetLocal() {
  const d = ikDrag;
  const c = spine.worldTransform.applyInverse({ x: ikPointer.x, y: ikPointer.y });
  const p = d.bone.parent;
  const l = p ? p.worldToLocal({ x: c.x, y: c.y }) : { x: c.x, y: c.y };
  const ox = l.x + d.off.x, oy = l.y - d.off.y;
  return {
    x: Math.min(Math.max(ox, d.rect.x0), d.rect.x1),
    y: Math.min(Math.max(oy, -d.rect.y1), -d.rect.y0),
  };
}
// 舊版世界座標近似（無 zone 資料的 fallback 用；skeleton 幀的軸對齊 clamp）。
function ikDragTargetWorld() {
  const c = spine.worldTransform.applyInverse({ x: ikPointer.x, y: ikPointer.y });
  const d = ikDrag;
  const plx = c.x - d.T.x + d.off.x, ply = c.y - d.T.y + d.off.y;
  const dx = Math.min(Math.max(plx, d.rect.x0), d.rect.x1) - d.off.x;
  const dy = Math.min(Math.max(ply, d.rect.y0), d.rect.y1) - d.off.y;
  return { x: d.T.x + dx, y: d.T.y + dy };
}
function updateIkDrag() {
  if (!spine || !ikDrag || !ikDrag.bone) return;
  const now = performance.now() / 1000;
  const dt = Math.min(0.05, Math.max(0, now - (lastIkT || now)));
  lastIkT = now;
  const d = ikDrag;
  if (d.local) {
    // SpineDragIK.CoMoveBone：k = clamp(Speed01·dt·60, 0, 1)，直接在 parent local 緩動；
    // 放開後沿 OrigLocalPos 緩返，|d|² < 5e-5（Unity local）到位即停。
    const b = d.bone;
    const k = Math.min(1, Math.max(0, (d.pressing ? d.spd : d.relSpd) * dt * 60));
    if (k <= 0) return;
    if (d.pressing) {
      const t = ikDragTargetLocal();
      b.x += (t.x - b.x) * k;
      b.y += (t.y - b.y) * k;
    } else {
      b.x += (d.restLocal.x - b.x) * k;
      b.y += (d.restLocal.y - b.y) * k;
      const dx = d.restLocal.x - b.x, dy = d.restLocal.y - b.y;
      if (dx * dx + dy * dy < d.eps2) {
        b.x = d.restLocal.x; b.y = d.restLocal.y;
        if (ikDrag === d) ikDrag = null;
      }
    }
    return;
  }
  let tx, ty, k;
  if (d.pressing) {
    const t = ikDragTargetWorld();
    tx = t.x; ty = t.y;
    k = Math.min(1, Math.max(0, d.spd * dt * 60));
  } else {
    tx = d.rest.x; ty = d.rest.y;
    k = Math.min(1, Math.max(0, d.relSpd * dt * 60));
  }
  if (k <= 0) return;
  setBoneWorld(d.bone,
    d.bone.worldX + (tx - d.bone.worldX) * k,
    d.bone.worldY + (ty - d.bone.worldY) * k);
  if (!d.pressing && Math.hypot(tx - d.bone.worldX, ty - d.bone.worldY) < 0.05) {
    setBoneWorld(d.bone, d.rest.x, d.rest.y);
    if (ikDrag === d) ikDrag = null;
  }
}

function pressTrigger() {
  const sess = pressSess;
  if (!sess || sess.triggered || !spine || sess.lobby !== currentLobby) return;
  let ok = false;
  if (sess.kind === 'pinch') { startPinch(sess.rec); ok = pinchActive; }
  else if (sess.kind === 'touch') { startTouch(sess.rec); ok = state.busy === 'touch'; }
  else if (sess.kind === 'hand') { startHandFollow(sess.rec); ok = handFollowActive; }
  else if (sess.kind === 'pat') { startPat(sess.rec); ok = patting; }
  else if (sess.kind === 'look') { startLook(sess.rec); ok = state.busy === 'look'; }
  sess.triggered = ok;
  if (ok && sess.rec) ikSetupDrag(sess.kind, sess.rec);
  else if (ok && sess.kind === 'look') ikSetupLookFallback();
}
// No-zone lobbies (or missing eye rec): legacy circle clamp as the drag rect.
function ikSetupLookFallback() {
  if (!spine) return;
  const b = lookBone || headBone();
  if (!b) return;
  const r = LOOK_RADIUS_UNITS;
  ikDrag = { bone: b, kind: 'look', local: false,
    rest: { x: b.worldX, y: b.worldY }, T: { x: b.worldX, y: b.worldY },
    rect: { x0: -r, y0: -r, x1: r, y1: r }, off: { x: 0, y: 0 },
    spd: 0.1, relSpd: 0.1, pressing: true };
}

// ---- input (legacy path: lobbies without prefab zone data only) ----
function onPointerDown(e) {
  if (exporting) return;
  ensureAudio();
  markUserActive();
  if (bgmOn && !bgmAudio) setBgm(bgmForLobby(currentLobby));
  if (e.pointerType === 'touch') e.preventDefault();
  downTime = performance.now();
  downPos = { x: e.clientX, y: e.clientY };
  // NGUI ProcessPress：OnPress 當下把 screenPos 定在按壓點；之後只有
  // dragStarted（位移超過 mouseDragThreshold=4 / touchDragThreshold=40）才會
  // 由 OnDrag 更新 screenPos/UpdateDestLocalPos。在那之前 IK 的目標點不變。
  ikPointer.x = e.clientX;
  ikPointer.y = e.clientY;
  if (hasZoneData() && spine) {
    // Game path: arm the topmost zone; its TriggerDelay fires the gesture.
    // (Talk needs no timer — release inside the box clicks. Movement never
    // cancels the trigger: NGUI OnPress already fired.)
    const z = zoneAt(e.clientX, e.clientY);
    // 無命中（所有 collider 都沒蓋到）：只設一個 no-op session，避免 pointerup
    // 落入 legacy 快點路徑憑空觸發互動。
    // left：NGUI 在按下期間只要 current 換過物件（含拖出所有 collider）就把
    // clickNotification 設 None，之後即使拖回原點也不會 OnClick。
    const sess = pressSess = { kind: z ? z.kind : 'none', rec: (z && z.rec) || null,
      timer: 0, triggered: false, left: false, lobby: currentLobby,
      dragStarted: false, pointerType: e.pointerType || 'mouse' };
    // 遊戲的 SpineDragIK.OnPress 在按下的那一刻就檢查 IsInteractive + IsIdle；
    // 不合格時連 TriggerDelay 的 coroutine 都不會啟動。talk 區沒有 OnPress。
    if (z && z.kind !== 'talk' && isInteractionAvailable() && isIdleForInteraction()) {
      const delayMs = Math.max(0, ((z.rec && z.rec.trigDelay) ?? 0.1)) * 1000;
      sess.timer = setTimeout(() => { if (pressSess === sess) pressTrigger(); }, delayMs);
    }
    return;
  }
  longPressTimer = setTimeout(() => {
    if (state.busy === 'preview') return;      // 單句試播中不接受按住手勢
    if (downPos && Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) < 10) {
      // Hold gesture: cheek → the lobby's special Pinch/Touch/HandFollow when it
      // owns one, head → Pat (or Pat2 alternate), anywhere else → Look.
      const g = gestureForHold(e.clientX, e.clientY);
      if (g === 'pinch') startPinch();
      else if (g === 'touch') startTouch();
      else if (g === 'handfollow') startHandFollow();
      else if (g === 'head') startPat();
      else startLook();
    }
  }, 420);
}

function onPointerMove(e) {
  mouse.x = e.clientX;
  mouse.y = e.clientY;
  mouse.active = true;
  markUserActive();
  // Press-and-drag gesture — legacy path only. (Game path: the trigger timer
  // is never cancelled by movement; the drag only steers the bone.)
  if (pressSess) {
    // NGUI ProcessPress：位移（totalDelta 向量和）超過 dragThreshold 才把
    // dragStarted 設 true，之後才由 OnDrag 更新 screenPos → IK 目標。
    if (!pressSess.dragStarted) {
      const thr = dragThresholdPx(pressSess.pointerType);
      if (downPos && Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) >= thr) {
        pressSess.dragStarted = true;
        ikPointer.x = e.clientX;
        ikPointer.y = e.clientY;
      }
    } else {
      ikPointer.x = e.clientX;
      ikPointer.y = e.clientY;
    }
    // NGUI ProcessPress：按壓期間 currentTouch.last != currentTouch.current
    // → dragStarted 且 clickNotification=None（永久取消這次 OnClick）。
    if (pressSess.kind === 'talk' && !pressSess.left) {
      const z = zoneAt(e.clientX, e.clientY);
      if (!z || z.rec !== pressSess.rec) pressSess.left = true;
    }
    return;
  }
  if (longPressTimer && downPos && Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 7) {
    clearTimeout(longPressTimer);
    if (state.busy === null) {
      // HandFollow owns any drag (hand chases the finger anywhere) — the wiki's
      //特有手札 lesson: 掻きむしり/手に乗せる follow the finger; Pinch/Touch own
      // only the cheek (Touch_Point) gesture, head keeps Pat, rest is Look.
      if (interactionMode === 'handfollow' && has('HandFollow_01_M')) { startHandFollow(); }
      else {
        const g = gestureForHold(downPos.x, downPos.y);
        if (g === 'pinch') startPinch();
        else if (g === 'touch') startTouch();
        else if (g === 'head') startPat();
        else startLook();
      }
    }
  }
}

// NGUI OnClick（level0 主場景 UICamera 實例序列化值，UnityPy 解出：
// eventType=1(UI_3D)、mouseDragThreshold=4、mouseClickThreshold=10、
// touchDragThreshold=40、touchClickThreshold=40、allowMultiTouch=1、
// tooltipDelay=1；此版 NGUI 沒有 longPressDelay 欄位 → 沒有長按取消 click）。
// ProcessPress 以 totalDelta += delta 累積（向量和＝起訖直線位移，反組譯
// fadd v0.2s/str totalDelta 證實）；totalDelta² 超過 clickThreshold、或按壓
// 期間 current 換過物件，都會把 clickNotification 設 None → 收不到 OnClick。
function clickThresholdPx(e) {
  return (e && e.pointerType === 'touch') ? 40 : 10;
}
function dragThresholdPx(pointerType) {
  // level0 UICamera 序列化值：mouseDragThreshold=4、touchDragThreshold=40。
  return pointerType === 'touch' ? 40 : 4;
}
function onPointerUp(e) {
  clearTimeout(longPressTimer);
  if (pressSess) {
    const sess = pressSess;
    pressSess = null;
    clearTimeout(sess.timer);
    const dist = downPos ? Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) : 1e9;
    if (sess.triggered) {
      // Release: the hold branches end the gesture (EndClip + bone eases back).
      if (ikDrag) ikDrag.pressing = false;
    } else if (sess.kind === 'talk' && !state.introBlock) {
      // NGUI OnClick（pressed == current 且 totalDelta < clickThreshold）：
      // totalDelta 是 delta 的向量和（反組譯 ProcessPress：fadd totalDelta+delta），
      // 因此「起訖直線距離」正確（不是路徑長）。另外按壓期間換過物件（sess.left）
      // 或放開時最上層不是同一顆 BodyTouch（pressed != current）都不算 click。
      // 無時間限制（此版 UICamera 沒有 longPress 欄位／流程）。
      const z = zoneAt(e.clientX, e.clientY);
      if (!sess.left && z && z.kind === 'talk' && z.rec === sess.rec &&
          dist < clickThresholdPx(e)) playTalk();
    }
    if (window.__probeT0) console.log('[interact-probe] ' + JSON.stringify({ tag: 'up-debug', kind: sess.kind, triggered: sess.triggered, dist: +dist.toFixed(1), thr: clickThresholdPx(e), inBox: isBodyTouchRegion(e.clientX, e.clientY) }));
  } else if (downPos) {
    const dt = performance.now() - downTime;
    const d = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
    // Quick tap (short, still) → Talk (one-shot _M + _A + voice), but only
    // inside the lobby's BodyTouch box (the real client's BoxCollider gate);
    // a tap outside the box does nothing. For Touch lobbies a face-region
    // tap is the poke reaction instead. A tap while a hold is active is
    // ignored — the hold branches below handle the release.
    if (dt < 340 && d < 10 && !state.introBlock && state.busy !== 'look' &&
        state.busy !== 'pat' && state.busy !== 'pinch' && state.busy !== 'handfollow' && state.busy !== 'touch' && state.busy !== 'preview') {
      if (interactionMode === 'touch' && isFaceRegion(e.clientX, e.clientY)) startTouch();
      else if (isBodyTouchRegion(e.clientX, e.clientY)) playTalk();
    }
  }
  if (pinchActive) endPinch();
  else if (handFollowActive) endHandFollow();
  else if (state.busy === 'touch') endTouch();
  else if (state.busy === 'look') endLook();
  else if (patting) endPat();
  downPos = null;
  downTime = 0;
}

// ---- Tap To Start：asset check 完成後顯示，點擊進入 lobby ----
// loadingScreen 的影片背景持續播放；此處只把 spinner 換成 TAP TO START，
// 並接手 pv-a.ogg 音軌（音軌在 init() 一啟動就提前起播，不被更新檢查擋住）。

// 提前起播的 intro 音軌（pv-a.ogg）；showTapToStart 重用同一元素
let _introAudio = null;
function tryStartIntroAudio() {
  if (_introAudio) return Promise.resolve(true);
  try {
    return Promise.resolve(window.ba?.introMedia?.()).then((media) => {
      if (!media?.audio || _introAudio) return false;
      const a = new Audio(withAudioExt(media.audio));
      armAudioFallback(a, a.src);
      a.loop = true;
      _introAudio = a;
      // Web 自動播放政策：無手勢時 play() 會被拒（rejected）——呼叫端在
      // 手勢後重試；此處只靜默吞錯。
      return a.play().then(() => true, () => { _introAudio = null; return false; });
    }).catch(() => false);
  } catch { return Promise.resolve(false); }
}
function startIntroAudioEarly() {
  // fire-and-forget：任何失敗都靜默（web 首訪 intro 包未裝 → introMedia 為 null；
  // 無手勢自動播放被擋 → 等 unlockIntroAudioOnGesture 重試）
  tryStartIntroAudio();
}
// Web：第一個用戶手勢（點擊/按鍵）解鎖音訊——開機更新檢查期間點一下就有音樂，
// 不用等到 TAP TO START。Electron 預設允許自動播放，此監聽無害。
function unlockIntroAudioOnGesture() {
  const onGesture = () => {
    tryStartIntroAudio().then((ok) => {
      if (ok) {
        window.removeEventListener('pointerdown', onGesture);
        window.removeEventListener('keydown', onGesture);
      }
    });
  };
  window.addEventListener('pointerdown', onGesture);
  window.addEventListener('keydown', onGesture);
}

function showTapToStart() {
  return new Promise(async (resolve) => {
    const ls = document.getElementById('loadingScreen');
    const indicator = document.getElementById('loadingIndicator');
    const tts = document.getElementById('tapToStart');
    if (!ls || ls.classList.contains('hidden')) { resolve(); return; }
    // dev：URL 帶 autostart=1 時跳過等待（自動化測試 / hash 直連 lobby）
    if (BA_DEBUG.auto) { fadeOutLoadingScreen(); resolve(); return; }
    let finished = false;
    let guard = null;
    // 音軌已由 startIntroAudioEarly()/手勢解鎖提前起播；此處只在尚未起播時補播
    // （TAP 本身就是手勢，這裡播一定成功）
    try { await tryStartIntroAudio(); } catch {}
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(guard);
      document.removeEventListener('keydown', onKey);
      // TAP 後不掐 intro 音軌：讓它續播進大廳，由標題 BGM 接手時停掉
      // （playTitleBgm 會 pause _introAudio；靜音設定時亦然）——Web 版否則永遠聽不到。
      fadeOutLoadingScreen();
      resolve();
    };
    const onKey = (e) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); finish(); }
    };
    if (indicator) indicator.style.display = 'none';
    if (tts) tts.style.display = 'block';
    // 標題畫面出現：隨機播放一位學生的「ブルーアーカイブ！」開場喊聲
    // （遊戲同款時機；語音位於 core 包 voice_title/，此時必已下載）
    try {
      if (TITLE_VOICES) {
        const folders = Object.keys(TITLE_VOICES);
        const folder = folders[Math.floor(Math.random() * folders.length)];
        const files = TITLE_VOICES[folder] || [];
        const file = files[Math.floor(Math.random() * files.length)];
        if (folder && file) {
          const shout = new Audio(withAudioExt(assetUrl(`assets/voice_title/${folder}/${file}`)));
          armAudioFallback(shout, shout.src);
          shout.volume = 1.0;
          shout.play().catch(() => {});
        }
      }
    } catch {}
    document.addEventListener('pointerdown', finish, { once: true });
    document.addEventListener('keydown', onKey);
    // 60 秒保險：無論如何都放行，避免卡在標題畫面
    guard = setTimeout(finish, 60000);
  });
}

// ---- init ----
function fadeOutLoadingScreen() {
  const ls = document.getElementById('loadingScreen');
  if (!ls || ls.classList.contains('hidden')) return;
  const lv = document.getElementById('loadingVideo');
  if (lv) { try { lv.pause(); } catch {} }
  ls.classList.add('fade-out');
  setTimeout(() => ls.classList.add('hidden'), 900);
}

let _assetInfo = null; // 全域快取（供串流模式隨播隨下）

// 資源包的顯示名稱：raw key（lobby/Hanako_home、voice/JP_Airi）對使用者沒有
// 意義，下載進度一律經過這裡換成「花子」「Airi（日語）」這種說法。
function packLabel(key) {
  const k = String(key || '');
  if (!k) return '';
  if (k === 'core') return t('pack.core');
  if (k === 'meta') return t('pack.meta');
  if (k === 'intro') return t('pack.intro');
  if (k.startsWith('lobby/')) {
    const lk = k.slice('lobby/'.length);
    try { return spaceLobbyDisplay(lk) || lk; } catch { return lk; }
  }
  if (k.startsWith('voice/') || k.startsWith('voice-m4a/')) {
    const f = k.startsWith('voice-m4a/') ? k.slice('voice-m4a/'.length) : k.slice('voice/'.length);
    const name = f.replace(/^(JP|KR|CN|EN|TW)_/i, '');
    const lang = /^KR_/i.test(f) ? t('pack.voiceKr') : /^JP_/i.test(f) ? t('pack.voiceJp') : '';
    return lang ? `${name}（${lang}）` : name;
  }
  if (k.startsWith('bgm/')) return t('pack.bgm');
  return k;
}

async function ensureLobbyAssets(lobbyName, opts = {}) {
  if (!window.ba?.ensureLobby || !_assetInfo?.packages || !_assetInfo?.lobbies) return;
  const need = _assetInfo.lobbies[lobbyName];
  if (!need) return;
  const quiet = opts.quiet === true;   // 管理空間：不彈遮罩，進度就地顯示
  const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : null;
  // 快速檢查：若本地已齊，ensureLobby 會立刻返回 cached
  const loading = document.getElementById('loading');
  const loadingText = document.getElementById('loadingText');
  let shown = false;
  const showLoading = (msg) => {
    if (quiet) return;
    if (!shown) { loading.classList.add('show'); shown = true; }
    if (loadingText) loadingText.textContent = msg;
  };
  // 作用域內註冊、用完即刪（之前每次進大廳註冊一個不清，之後任何下載
  // 都會彈出中央遮罩擋住畫面）
  const onLobbyProgress = (p) => {
    if (quiet) { try { onProgress?.(p); } catch {} return; }
    showLoading(t('dl.lobbyDl', {
      pkg: packLabel(p.package), i: (p.index ?? 0) + 1, n: p.total ?? 1, pct: p.percent || 0,
    }));
  };
  window.ba.onDownloadProgress?.(onLobbyProgress);
  try {
    const res = await window.ba.ensureLobby({
      lobby: lobbyName,
      version: _assetInfo.remoteVersion,
      packages: _assetInfo.packages,
      lobbies: _assetInfo.lobbies,
      voice: voiceLang,
      audioFmt: audioExt,
    });
    if (res && !res.cached && res.results) {
      const failed = res.results.filter(r => !r.ok);
      if (failed.length) console.warn('[lobby] 部分資源下載失敗', failed);
    }
  } catch (e) {
    console.warn('[lobby] ensureLobby 失敗:', e.message);
  } finally {
    try { window.ba.offDownloadProgress?.(onLobbyProgress); } catch {}
    if (shown) { loading.classList.remove('show'); if (loadingText) loadingText.textContent = t('loading.loading'); }
  }
}

// Boot 官方素材（title_h264.mp4 / spinner.png / font.otf）在 vite build 時已被
// 拷進 dist/assets/（靜態檔案），首屏通常正常載入。若首屏載入失敗（舊版部署
// 或 edge case），在 core pack 就緒後由本函式補救。
async function applyBootAssets() {
  const url = (p) => assetUrl(p);
  const v = document.getElementById('loadingVideo');
  // 影片：若首屏已正常播放或快取有，不動；只在 error 時重試
  if (v && v.error) {
    const src = v.querySelector('source');
    if (src) src.remove();
    v.removeAttribute('src');
    v.src = url('assets/loading/title_h264.mp4');
    try { v.load(); } catch {}
  }
  // Spinner：通常首屏已載入，不動
  // Boot 字體：@font-face 首屏若失敗，以 FontFace API 補註冊（只一次）
  try {
    if (!document.fonts.check('1em "BA Font"')) {
      const f = new FontFace('BA Font', `url("${url('assets/loading/font.otf')}")`);
      await f.load();
      document.fonts.add(f);
    }
  } catch { /* 靜默降級系統字體 */ }
}

// ---- ensureReady：唯一的資產 gate（下載 core，不 block intro） ----
async function ensureReady() {
  const bootText = document.getElementById('bootLoadingText');
  // 網頁版開機進度：%數＋速度＋ETA（慢網使用者要能看到「有在動」）＋
  // 斷線重試提示。包級 index/total 由 ba-web 提供（多包併發才有意義）。
  const showP = (() => {
    let meter = { t: 0, b: 0, ema: 0 };
    const rate = (received) => {
      const now = performance.now();
      if (!meter.t) { meter.t = now; meter.b = received; return 0; }
      const dt = now - meter.t;
      if (dt < 700) return meter.ema;
      const inst = (received - meter.b) * 1000 / dt;
      meter.ema = meter.ema ? meter.ema * 0.6 + inst * 0.4 : inst;
      meter.t = now; meter.b = received;
      return meter.ema;
    };
    const startedAt = performance.now();
    return (p) => {
      if (!bootText || !p) return;
      if (p.status === 'retrying') {
        bootText.textContent = t('dl.stalled', { i: p.attempt ?? 2, n: p.total ?? 3 });
        return;
      }
      if (p.status === 'extracting') { bootText.textContent = t('dl.extracting', { pkg: packLabel(p.package) }); return; }
      if (p.status === 'done') { bootText.textContent = t('dl.packDone', { pkg: packLabel(p.package) }); return; }
      if (p.status === 'error') { bootText.textContent = friendlyErr(p.error) || t('dl.giveUp', { n: 3 }); return; }
      if (p.status !== 'downloading') return;
      if (p.migrated) { bootText.textContent = t('dl.reuse', { pkg: packLabel(p.package) }); return; }
      wpStageThrottled('downloading');
      let line = t('dl.downloading', { pkg: packLabel(p.package), i: (p.index ?? 0) + 1, n: p.total ?? 1 });
      if (p.percent != null) line += ` ${p.percent}%`;
      else if (p.received) line += ` ${fmtBytes(p.received)}`;
      const bps = p.bps || (p.received ? rate(p.received) : 0);
      if (bps > 4096) {
        line += ` · ${fmtSpeed(bps)}`;
        if (p.received && p.bytesTotal && p.bytesTotal > p.received) {
          const eta = fmtClock((p.bytesTotal - p.received) / bps);
          if (eta) line += ` · ${t('dl.eta', { t: eta })}`;
        }
      }
      if (bps > 0 && bps < SLOW_NET_BPS && performance.now() - startedAt > 20000) {
        line += ` · ${t('dl.slowNet', { speed: fmtSpeed(bps) })}`;
      }
      bootText.textContent = line;
    };
  })();

  if (/(?:^|&)skipUpdate=1/.test(location.search + location.hash)) return;

  // 開機 gate 只擋 core+meta；intro（5.5MB）改背景補齊——慢網進場少等一截，
  // 開場音樂/影片沒到位前缺席，下次進場就有（開機影片由內建 title_h264.mp4 頂著）
  if (window.ba?.ensureAssets) {
    try { await window.ba.ensureAssets(['core', 'meta'], showP); } catch (e) {
      console.warn('[lobby] ensureAssets failed:', e.message);
    }
    window.ba.ensureAssets(['intro'], showP).catch((e) =>
      console.warn('[lobby] intro 背景下載失敗:', e.message));
  }
  // 舊 API fallback（Electron preload）
  else if (window.ba?.checkAssets) {
    // 開機進度：main 端 download-progress → boot 文字（包名 %、速度、ETA）；
    // main 端 downloadFile 已含 Range 續傳/自動重試/吞吐 watchdog
    const showBootProgress = () => {
      if (!window.ba?.onDownloadProgress || !bootText) return () => {};
      let last = null, emaBps = 0;
      const fmtEta = (s) => (!Number.isFinite(s) || s < 0)
        ? '' : `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;
      const cb = (p) => {
        if (!p) return;
        if (p.status === 'extracting') { bootText.textContent = t('dl.extracting', { pkg: packLabel(p.package) }); return; }
        if (p.status !== 'downloading') return;
        wpStageThrottled('downloading');
        const now = performance.now();
        if (last && p.downloaded != null && p.downloaded > last.b) {
          const inst = (p.downloaded - last.b) * 1000 / Math.max(1, now - last.t);
          emaBps = emaBps ? emaBps * 0.7 + inst * 0.3 : inst;
        }
        if (p.downloaded != null) last = { t: now, b: p.downloaded };
        let line = t('dl.downloading', { pkg: packLabel(p.package), i: (p.index ?? 0) + 1, n: p.total ?? 1 });
        if (p.percent != null) line += ` ${p.percent}%`;
        if (emaBps > 4096) {
          line += ` · ${(emaBps / 1048576).toFixed(1)} MB/s`;
          if (p.downloaded != null && p.bytesTotal) {
            const eta = fmtEta((p.bytesTotal - p.downloaded) / emaBps);
            if (eta) line += ` · ${t('dl.eta', { t: eta })}`;
          }
        }
        bootText.textContent = line;
      };
      window.ba.onDownloadProgress(cb);
      return () => { try { window.ba.offDownloadProgress?.(cb); } catch {} };
    };
    const bootDownload = async () => {
      const info = await Promise.race([
        window.ba.checkAssets({ voice: voiceLang, audioFmt: audioExt }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('checkAssets timeout')), 10000)),
      ]);
      _assetInfo = info;
      // 開機只等 core/meta（其餘缺包不擋進入，隨點隨下）
      if (!(info.needsBootDownload && info.bootPacks?.length)) return;
      const dlOnce = () => window.ba.downloadAssets({
        version: info.remoteVersion, packages: info.packages,
        onlyPacks: info.bootPacks, voice: voiceLang, audioFmt: audioExt,
      });
      const stopBootProgress = showBootProgress();
      try {
        let results = await dlOnce().catch(() => []);
        // 包級保險自動重試：downloadFile 內部已重試 5 次含續傳，這裡再兜兩輪
        for (let round = 1;
             (results || []).some((r) => !r.ok && r.error !== 'cancelled') && round <= 2;
             round++) {
          if (bootText) bootText.textContent = t('dl.retrying', { n: round });
          await new Promise((r) => setTimeout(r, 3000));
          results = await dlOnce().catch(() => []);
        }
      } finally {
        stopBootProgress();
      }
      try { _assetInfo = await window.ba.checkAssets({ voice: voiceLang, audioFmt: audioExt }); } catch {}
    };
    try {
      await bootDownload();
    } catch (e) {
      console.warn('[lobby] checkAssets failed/skipped:', e.message);
    }
    // intro 背景補齊（嚴格 sha：已安裝就不重抓；dev 模式跳過——assets/ 是管線管理區）
    try {
      const isLocalDev = /^(127\.0\.0\.1|localhost)$/.test(location.hostname);
      if (!isLocalDev && _assetInfo?.remoteVersion && _assetInfo?.packages?.intro &&
          _assetInfo.installed?.['intro'] !== _assetInfo.packages.intro.sha256) {
        window.ba.downloadAssets({
          version: _assetInfo.remoteVersion, packages: _assetInfo.packages,
          onlyPacks: ['intro'], requireMissing: true, voice: voiceLang, audioFmt: audioExt,
        }).catch((e) => console.warn('[lobby] intro 背景下載失敗:', e.message));
      }
    } catch {}
  }
  // 確保 _assetInfo 有值（ensureLobbyAssets 會用到）
  if (!_assetInfo && window.ba?.checkAssets) {
    try { _assetInfo = await window.ba.checkAssets({ voice: voiceLang, audioFmt: audioExt }); } catch {}
  }
}

// ---- loadBootData：core 就位後，併發載入所有 boot 資料 ----
async function loadBootData() {
  const settle = (p) => p.catch(() => null);
  const json = async (path) => {
    const r = await fetchRetry(path);
    return r.json();
  };
  const txt = async (path) => {
    const r = await fetchRetry(path);
    return r.text();
  };

  const [camera, idx, transforms, icons, chat, touch, zones, schedule, voiceIdx,
         timelines, clipMix, clipGraph, spineMix, titleVoices, flash,
         bgmCsv, studentsCsv, subtitles, dialogTypes, postConfig, charProfiles, lobbyParticles,
         pools, postComponents, activationWins] = await Promise.all([
    settle(json('assets/data/lobby_camera_config.json')),
    settle(json('assets/data/lobby_index.json').catch(() => json('assets/lobby_index.json'))),
    settle(json('assets/data/lobby_transforms.json')),
    settle(json('assets/students/icon_index.json')),
    settle(json('assets/data/lobby_chat_anchors.json')),
    settle(json('assets/data/lobby_bodytouch.json')),
    settle(json('assets/data/lobby_ikzones.json')),
    settle(json('assets/data/lobby_voice_schedule.json')),
    settle(json('assets/data/voice_index.json')),
    settle(json('assets/data/lobby_timelines.json')),
    settle(json('assets/data/clip_intro_mix.json')),
    settle(json('assets/data/clip_graph.json')),
    settle(json('assets/data/spine_mix.json')),
    settle(json('assets/data/title_voices.json')),
    settle(json('assets/data/flash_curves.json')),
    settle(txt('assets/data/lobby_bgm_mapping.csv')),
    settle(txt('assets/data/students_data.csv')),
    settle(json('assets/data/lobby_subtitle.json')),
    settle(json('assets/data/lobby_dialog_types.json')),
    settle(json('assets/data/lobby_post_config.json')),
    settle(json('assets/data/char_profiles.json')),
    settle(json('assets/data/lobby_particles.json')),
    settle(json('assets/data/lobby_spine_pools.json')),
    settle(json('assets/data/lobby_post_components.json')),
    settle(json('assets/data/activation_windows.json')),
  ]);

  if (camera?.MaxScale != null) CAMERA.maxScale = camera.MaxScale;
  if (camera?.Weight != null) CAMERA.weight = camera.Weight;
  if (idx) { LOBBY_INDEX = idx; ORDER = Object.keys(idx); }
  if (postComponents) Object.assign(POST_COMPONENTS, postComponents);
  LOBBY_TRANSFORMS = transforms;
  STUDENT_ICONS = icons || {};
  CHAT_ANCHORS = chat || {};
  BODYTOUCH = touch || {};
  IKZONES = zones || {};
  SCHEDULE = schedule;
  VOICE_INDEX = voiceIdx || {};
  TIMELINES = timelines;
  POOLS = pools || null;
  CLIP_CONFIGS = clipMix || {};
  CLIP_GRAPH = clipGraph || {};
  SPINE_MIX = spineMix || {};
  TITLE_VOICES = titleVoices;
  FLASH_TABLE = flash ? normalizeFlashTable(flash) : null;
  SUBTITLES = subtitles || {};
  DIALOG_TYPES = dialogTypes || {};
  CHAR_PROFILES = charProfiles || null;
  if (postConfig) Object.assign(POST_CONFIG, postConfig);
  LOBBY_PARTICLES = lobbyParticles || {};
  ACTIVATION_WINDOWS = activationWins || {};

  // BGM mapping（CSV → object）
  if (bgmCsv) {
    for (const line of bgmCsv.trim().split('\n').slice(1)) {
      const cols = line.split(',');
      if (cols.length < 5) continue;
      BGM_MAP[cols[1].trim() + '_home'] = cols[4].trim();
    }
  }
  // Students CSV → map（與 loadStudents 相同邏輯，但併入 batch）
  if (studentsCsv) {
    const rows = parseCSV(studentsCsv);
    if (rows.length) {
      const header = rows[0].map(h => h.trim());
      const map = {};
      for (let i = 1; i < rows.length; i++) {
        const rec = {};
        for (let j = 0; j < header.length; j++) rec[header[j]] = (rows[i][j] ?? '').trim();
        const key = (rec.file_id || '').toLowerCase();
        if (key && !map[key]) map[key] = rec;
      }
      STUDENTS = map;
    }
  }
  // POST query override
  try {
    let postVal = new URL(location.href).searchParams.get('POST');
    if (postVal === null) { const m = /(?:^|[?#])POST=([01])/.exec(location.hash); postVal = m ? m[1] : null; }
    if (postVal !== null) { baPostOn = postVal === '1'; try { localStorage.setItem('ba_post', baPostOn ? '1' : '0'); } catch {} }
  } catch {}
}

// ---- init：四個純粹的 stage ----
async function init() {
  // 桌布模式：main 端 wallpaper.js 拉起的 worker。設定由 host 下發（fps/sound/interact）。
  // 常駐桌面不該出聲 → BGM 預設靜音（config.sound=true 才開）。
  if (WALLPAPER_MODE) {
    document.body.classList.add('wallpaperMode');
    try {
      const wcfg = await window.ba?.wallpaperConfig?.();
      if (wcfg) WCFG = { ...WCFG, ...wcfg };
    } catch {}
    if (!WCFG.sound) bgmOn = false;
    try { window.ba?.wallpaperStage?.('booting'); } catch {}
  }

  // Stage 0：intro 音軌 fire-and-forget（首訪 intro 未裝 → 靜默）；桌布不起音軌
  if (!WALLPAPER_MODE) {
    startIntroAudioEarly();
    // Web 自動播放需手勢解鎖：loading 期間點一下即有音樂
    unlockIntroAudioOnGesture();
  }

  // Stage 1：i18n（Pages 靜態檔案，瞬間完成）
  await loadI18n();
  buildLangSegs();
  applyI18n();
  applyDocLang();
  // 主程序（系統匣/桌面通知）也需要 app 語言：OS 語言常與 app 語言不同
  try { window.ba?.setUiLang?.(i18nTag(uiLang)); } catch {}

  // 音訊格式探測（iOS WebKit 不吃 .ogg）：ogg 優先，不行就用包內同名 .m4a；
  // 兩者皆無才提示一次。audioExt 必須在任何語音/BGM 建出來之前決定。
  try {
    audioExt = probeAudioFormat();
    const a = new Audio();
    const oggOk = !!a.canPlayType?.('audio/ogg; codecs="vorbis"');
    const aacOk = !!(a.canPlayType?.('audio/mp4; codecs="mp4a.40.2"') || a.canPlayType?.('audio/x-m4a'));
    if (!oggOk && !aacOk) {
      setTimeout(() => { try { showToast(t('msg.noOgg')); } catch {} }, 4000);
    }
  } catch {}

  // Stage 2：ensureReady — 下載 core（唯一的 gate）
  await ensureReady();

  // Stage 3：補救 boot 素材（若首屏失敗）
  applyBootAssets();

  // Stage 4：Pixi 初始化（Pixi v8 需 WebGL2：先驗，不過就直說不讓它炸在深處）
  try {
    if (!document.createElement('canvas').getContext('webgl2')) {
      showErr(t('msg.noWebGL2'));
      return;
    }
  } catch { showErr(t('msg.noWebGL2')); return; }
  // 背景色＝遊戲 clear 透出色：CH0284 實機最暗 0.5% 像素 [30.5,23.6,36.5]（十六輪獵紗結論——
  // 舊 0x05060d 讓所有半透明層底下墊近黑，暗部紗全滅）。URL bgOverride=0xRRGGBB 可實驗。
  const bgOv = /(?:[&?#])bgOverride=0x([0-9a-fA-F]{6})/.exec(location.hash + location.search);
  await app.init({ resizeTo: window, antialias: true, backgroundColor: bgOv ? parseInt(bgOv[1], 16) : 0x1f1825, autoDensity: true });
  const canvas = app.canvas;
  document.getElementById('app').appendChild(canvas);

  // GPU context 遺失（手機切到背景、驅動 TDR、省電重置）→ 畫面會永久凍結、
  // 使用者只能自己重開。這裡在恢復後重載目前大廳（貼圖/RT 全部重建）。
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    try { log('[gl] context lost — 等待恢復'); } catch {}
  });
  canvas.addEventListener('webglcontextrestored', () => {
    try { log('[gl] context restored — 重新載入大廳'); } catch {}
    setTimeout(() => {
      try { if (currentLobby && typeof loadLobby === 'function') loadLobby(currentLobby); }
      catch (e) { log('[gl] reload 失敗: ' + e.message); }
    }, 0);
  });

  // fps 上限：桌布預設 30（電池/設定變更由 main 下發 onWallpaperFps）；玩家模式
  // 預設 60——超過 60 只是把同一段 60fps 動畫重複算，高刷螢幕上等於白白多燒
  // 2.4 倍 GPU/電量。#fps=0 可解除（診斷用），#fps=120 可指定。
  {
    const fpsOverride = /(?:[&?#])fps=(\d+)/.exec(location.search + location.hash);
    if (WALLPAPER_MODE) {
      app.ticker.maxFPS = Math.max(10, Number(WCFG.fps) || 30);
    } else if (fpsOverride) {
      app.ticker.maxFPS = Math.max(0, Number(fpsOverride[1]) || 0);
    } else {
      app.ticker.maxFPS = 60;
    }
  }

  // ---- 自研線性合成管線（hdr；hdr=0 退回直渲）--------------------------------
  // 遊戲在線性緩衝合成、輸出前 sRGB encode。sRGB 畫布直渲會讓線性烘焙值與 dst 項
  // 產生空間誤差（Seia 案：全 frame R-B 系統性 +8~12 暖罩）。兩段式：
  //   stage → rgba16float 線性 RT（光槽頁面已線性化、batcher blend 逐項等於遊戲）
  //         → [bloom：prefilter→down 鏈→up 鏈] → 全屏 quad sRGB encode → 畫面。
  // bloom（URP 復刻，鏈路結構＝tests/bloom_unit.html B1-B5 驗證版）：**預設關閉**——
  // 對像素級校準的管線加後處理必先預設關＋單獨校準（6a2ca09 教訓）；URL 帶
  // bloomInt>0 才啟用。RT 一律 antialias:false：MSAA RT（renderbuffer+blit
  // resolve，GlRenderTargetAdaptor）在自訂 shader 雙 sampler 下取樣失效，是上輪
  // 整合失敗的頭號嫌疑（1ecc44d 筆記）；鏈上 RT 全部同一工廠建立、尺寸變化時
  // 只 resize source（綁定不變）；重建時棄引用不 destroy（destroy 會連坐釋放
  // shader resources 引用的共享 source）。
  let hdrRT = null;
  let hdrEncodeStage = null;
  let bloomChain = null;   // { pre, down[], up[], preS, downS[], upS[], w, h }
  let bloomAddMesh = null; // 鏈末 bloom 疊加 quad（blend 'add'，疊進 hdrRT）
  let encodeBloomU = null; // encode 的 bloom uniforms（__setBloom 熱調）
  const BLOOM = (() => {
    const q = location.search + location.hash;
    const num = (name, dflt) => {
      const m = new RegExp(`[&?#]${name}=(-?[\\d.]+)`).exec(q);
      return m ? parseFloat(m[1]) : dflt;
    };
    return {
      thr: num('bloomThr', 1.0),      // URP 語義：gamma 空間值，bake 時轉線性；knee 硬編碼 thr×0.5
      int: num('bloomInt', 0),
      scatter: num('bloomScatter', 0.7),   // URP UI 語義 0..1 → 實際 lerp(0.05,0.95,v)
      tint: [num('bloomTintR', 1), num('bloomTintG', 1), num('bloomTintB', 1)],
      lv: Math.max(2, Math.min(10, Math.round(num('bloomLv', 7)))),
    };
  })();
  const mkLinearRT = (w, h) => RenderTexture.create({
    width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)),
    format: 'rgba16float', resolution: 1, antialias: false, dynamic: true,
  });
  const FS_VERT = `in vec2 aPosition; in vec2 aUV; out vec2 vUV;
    void main(void){ vUV = vec2(aUV.x, 1.0 - aUV.y); gl_Position = vec4(aPosition, 0.0, 1.0); }`;
  const L2S_GLSL = `vec3 l2s(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0/2.4)) - 0.055, step(0.0031308, c)); }`;
  const FS_FRAG = {
    // encode＝原始單取樣版（v2 基線逐位元組同）。bloom 不在此疊加——
    // pixi v8 GL 後端「同 draw 雙 sampler（不同 source＋UniformGroup 共存）」
    // 第二取樣器回黑（bloom_unit B1/B2 確定性重現；單取樣皆正常）——
    // bloom 改由鏈末的 blend 'add' pass 疊進 hdrRT（單取樣＋混合＝已驗證模式）。
    // chain=1：URP LutBuilderHdr 等價逐像素鏈（線性域，鐵譜順序＝
    //   ×postExposure → saturate(LinearToLogC)（LUT 域）→ LogCToLinear →
    //   contrast(LogC) → ×ColorFilter → LGG(c×gain 後 pow(c,gamma)) → sat →
    //   tonemap(none/Neutral/ACES，LUT builder 末端) → LinearToSRGB）。
    // 遊戲 PPPV 無 Tonemapping 元件（URP 預設 None）→ tm 預設 none。
    // uChain=0 時走原始 encode（基線逐位元組不變）。
    encode: `precision highp float;
      in vec2 vUV; out vec4 finalColor; uniform sampler2D uTexture;
      uniform float uChain; uniform float uExp; uniform float uCon; uniform float uSat;
      uniform vec3 uGain; uniform vec3 uLift; uniform vec3 uGam; uniform vec3 uCF;
      uniform float uTone;
      ${L2S_GLSL}
      const float MIDGRAY = 0.4135884;
      float srgb2linE(float c) { return c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4); }
      float lin2srgbE(float c) { return c <= 0.0031308 ? c * 12.92 : 1.055 * pow(c, 1.0 / 2.4) - 0.055; }
      float log10E(float x) { return log(x) / 2.302585093; }

      // ===== URP 2021.3 鐵譜移植：Color.hlsl（NeutralTonemap/LinearToLogC）＋ACES.hlsl（AcesTonemap fitting）=====
      // HLSL row-major → GLSL column-major 已轉置；mul(M,v) → M*v
      const mat3 AP1_2_XYZ_MAT = mat3(0.6624541811, 0.2722287168, -0.0055746495, 0.1340042065, 0.6740817658, 0.0040607335, 0.1561876870, 0.0536895174, 1.0103391003);
      const mat3 XYZ_2_AP1_MAT = mat3(1.6410233797, -0.6636628587, 0.0117218943, -0.3248032942, 1.6153315917, -0.0082844420, -0.2364246952, 0.0167563477, 0.9883948585);
      const mat3 D60_2_D65_CAT = mat3(0.98722400, -0.00759836, 0.00307257, -0.00611327, 1.00186000, -0.00509595, 0.0159533, 0.0053302, 1.0816800);
      const mat3 XYZ_2_REC709_MAT = mat3(3.2409699419, -0.9692436363, 0.0556300797, -1.5373831776, 1.8759675015, -0.2039769589, -0.4986107603, 0.0415550574, 1.0569715142);
      const mat3 AP0_2_AP1_MAT = mat3(1.4514393161, -0.0765537734, 0.0083161484, -0.2365107469, 1.1762296998, -0.0060324498, -0.2149285693, -0.0996759264, 0.9977163014);
      const vec3 AP1_RGB2Y = vec3(0.272229, 0.674082, 0.0536895);
      const float RRT_GLOW_GAIN = 0.05;
      const float RRT_GLOW_MID = 0.08;
      const float RRT_RED_SCALE = 0.82;
      const float RRT_RED_PIVOT = 0.03;
      const float RRT_RED_HUE = 0.0;
      const float RRT_RED_WIDTH = 135.0;
      const float RRT_SAT_FACTOR = 0.96;
      const float ODT_SAT_FACTOR = 0.93;
      const float DIM_SURROUND_GAMMA = 0.9811;
      float urpMin3(float a, float b, float c) { return min(a, min(b, c)); }
      float urpMax3(float a, float b, float c) { return max(a, max(b, c)); }
      float rgb_2_saturation(vec3 rgb) {
        const float TINY = 1e-4;
        float mi = urpMin3(rgb.r, rgb.g, rgb.b);
        float ma = urpMax3(rgb.r, rgb.g, rgb.b);
        return (max(ma, TINY) - max(mi, TINY)) / max(ma, 1e-2);
      }
      float rgb_2_yc(vec3 rgb) {
        const float ycRadiusWeight = 1.75;
        float r = rgb.x, g = rgb.y, b = rgb.z;
        float k = b * (b - g) + g * (g - r) + r * (r - b);
        k = max(k, 0.0);
        float chroma = sqrt(k);
        return (b + g + r + ycRadiusWeight * chroma) / 3.0;
      }
      float sigmoid_shaper(float x) {
        float t = max(1.0 - abs(x / 2.0), 0.0);
        float y = 1.0 + sign(x) * (1.0 - t * t);
        return y / 2.0;
      }
      float glow_fwd(float ycIn, float glowGainIn, float glowMid) {
        float glowGainOut;
        if (ycIn <= 2.0 / 3.0 * glowMid) glowGainOut = glowGainIn;
        else if (ycIn >= 2.0 * glowMid) glowGainOut = 0.0;
        else glowGainOut = glowGainIn * (glowMid / ycIn - 1.0 / 2.0);
        return glowGainOut;
      }
      float rgb_2_hue(vec3 rgb) {
        float hue;
        if (rgb.x == rgb.y && rgb.y == rgb.z) hue = 0.0;
        else hue = (180.0 / 3.14159265358979) * atan(sqrt(3.0) * (rgb.y - rgb.z), 2.0 * rgb.x - rgb.y - rgb.z);
        if (hue < 0.0) hue = hue + 360.0;
        return hue;
      }
      float center_hue(float hue, float centerH) {
        float hueCentered = hue - centerH;
        if (hueCentered < -180.0) hueCentered = hueCentered + 360.0;
        else if (hueCentered > 180.0) hueCentered = hueCentered - 360.0;
        return hueCentered;
      }
      vec3 XYZ_2_xyY(vec3 XYZ) {
        float divisor = max(dot(XYZ, vec3(1.0)), 1e-4);
        return vec3(XYZ.xy / divisor, XYZ.y);
      }
      vec3 xyY_2_XYZ(vec3 xyY) {
        float m = xyY.z / max(xyY.y, 1e-4);
        vec3 XYZ = vec3(xyY.x, xyY.z, 1.0 - xyY.x - xyY.y);
        XYZ.xz *= m;
        return XYZ;
      }
      vec3 darkSurround_to_dimSurround(vec3 linearCV) {
        vec3 XYZ = AP1_2_XYZ_MAT * linearCV;
        vec3 xyY = XYZ_2_xyY(XYZ);
        xyY.z = clamp(xyY.z, 0.0, 65504.0);
        xyY.z = pow(xyY.z, DIM_SURROUND_GAMMA);
        XYZ = xyY_2_XYZ(xyY);
        return XYZ_2_AP1_MAT * XYZ;
      }
      vec3 NeutralCurve(vec3 x, float a, float b, float c, float d, float e, float f) {
        return ((x * (a * x + c * b) + d * e) / (x * (a * x + b) + d * f)) - e / f;
      }
      vec3 neutralTonemap(vec3 x) {
        x = max(vec3(0.0), x);
        const float a = 0.2, b = 0.29, c = 0.24, d = 0.272, e = 0.02, f = 0.3;
        const float whiteLevel = 5.3;
        const float whiteClip = 1.0;
        vec3 whiteScale = vec3(1.0) / NeutralCurve(vec3(whiteLevel), a, b, c, d, e, f);
        x = NeutralCurve(x * whiteScale, a, b, c, d, e, f);
        x *= whiteScale;
        x /= vec3(whiteClip);
        return x;
      }
      vec3 acesTonemap(vec3 aces) {
        // --- Glow module ---
        float saturation = rgb_2_saturation(aces);
        float ycIn = rgb_2_yc(aces);
        float s = sigmoid_shaper((saturation - 0.4) / 0.2);
        float addedGlow = 1.0 + glow_fwd(ycIn, RRT_GLOW_GAIN * s, RRT_GLOW_MID);
        aces *= addedGlow;
        // --- Red modifier ---
        float hue = rgb_2_hue(aces);
        float centeredHue = center_hue(hue, RRT_RED_HUE);
        float hueWeight = smoothstep(0.0, 1.0, 1.0 - abs(2.0 * centeredHue / RRT_RED_WIDTH));
        hueWeight *= hueWeight;
        aces.r += hueWeight * saturation * (RRT_RED_PIVOT - aces.r) * (1.0 - RRT_RED_SCALE);
        // --- ACES to RGB rendering space ---
        vec3 acescg = max(vec3(0.0), AP0_2_AP1_MAT * aces);
        // --- Global desaturation ---
        acescg = mix(vec3(dot(acescg, AP1_RGB2Y)), acescg, RRT_SAT_FACTOR);
        // --- Luminance fitting (RRT.a1.0.3 + ODT.Academy.RGBmonitor_100nits_dim.a1.0.3) ---
        const float a = 2.785085, b = 0.107772, c = 2.936045, d = 0.887122, e = 0.806889;
        vec3 x = acescg;
        vec3 rgbPost = (x * (a * x + b)) / (x * (c * x + d) + e);
        // --- Dim surround ---
        vec3 linearCV = darkSurround_to_dimSurround(rgbPost);
        // --- Desaturation ---
        linearCV = mix(vec3(dot(linearCV, AP1_RGB2Y)), linearCV, ODT_SAT_FACTOR);
        // --- AP1 → XYZ → D60→D65 → Rec709 ---
        vec3 XYZ = AP1_2_XYZ_MAT * linearCV;
        XYZ = D60_2_D65_CAT * XYZ;
        return XYZ_2_REC709_MAT * XYZ;
      }
      // Alexa LogC (El1000)，Unity 2021.3 Color.hlsl ParamsLogC 鐵譜（含線性 toe）
      const float LOGC_CUT = 0.011361, LOGC_A = 5.555556, LOGC_B = 0.047996;
      const float LOGC_C = 0.244161, LOGC_D = 0.386036, LOGC_E = 5.301883, LOGC_F = 0.092819;
      float lin2logc(float x) { return x > LOGC_CUT ? LOGC_C * log10E(max(LOGC_A * x + LOGC_B, 0.0)) + LOGC_D : LOGC_E * x + LOGC_F; }
      float logc2lin(float x) { return x > LOGC_E * LOGC_CUT + LOGC_F ? (pow(10.0, (x - LOGC_D) / LOGC_C) - LOGC_B) / LOGC_A : (x - LOGC_F) / LOGC_E; }
      vec3 gradeChain(vec3 lin) {
        lin *= uExp;
        vec3 lg = vec3(lin2logc(lin.r), lin2logc(lin.g), lin2logc(lin.b));
        lg = clamp(lg, 0.0, 1.0);   // UberPost: saturate(LinearToLogC(input))（LUT 域 [0,1]）
        lg = (lg - MIDGRAY) * uCon + MIDGRAY;
        lin = vec3(logc2lin(lg.r), logc2lin(lg.g), logc2lin(lg.b));
        lin *= uCF;
        lin = max(lin, 0.0);
        lin = lin * uGain + uLift;
        lin = sign(lin) * pow(abs(lin), uGam);
        float luma = dot(lin, vec3(0.2126, 0.7152, 0.0722));
        lin = vec3(luma) + uSat * (lin - vec3(luma));
        if (uTone > 1.5) lin = acesTonemap(lin);
        else if (uTone > 0.5) lin = neutralTonemap(lin);
        return lin;
      }
      void main(void){
        vec4 c = texture(uTexture, vUV);
        if (uChain > 0.5) {
          vec3 lin = clamp(c.rgb, 0.0, 1.0);
          lin = clamp(gradeChain(lin), 0.0, 1.0);
          finalColor = vec4(l2s(lin), 1.0);
        } else {
          finalColor = vec4(l2s(clamp(c.rgb, 0.0, 1.0)), 1.0);
        }
      }`,
    bloomAdd: `precision highp float;
      in vec2 vUV; out vec4 finalColor; uniform sampler2D uBloomTex;
      uniform float uBloomInt; uniform vec3 uBloomTint;
      void main(void){
        // URP：tint 先做 luma 正規化（SetupBloom：tint×1/luminance）
        vec3 tint = uBloomTint / max(dot(uBloomTint, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
        vec3 bloom = texture(uBloomTex, vUV).rgb * tint * uBloomInt;
        finalColor = vec4(bloom, 1.0); }`,
    // 以下 bloom 鏈 shader 逐項複刻 URP 2021.3 Bloom.shader（鐵譜）：
    // prefilter＝半解析度 13-tap HQ kernel＋soft-knee（knee=thr×0.5 硬編碼）；
    // downH/downV＝逐級 9-tap 高斯（H: source texel×2、V: 5-tap 最佳化）；
    // up＝lerp(down[i], prevUp, scatter) 純雙線性（無 tent）——深層模糊才能
    // 傳播到全畫面（舊 tent+mix 深層貢獻 0.3^lv≈0，這就是 veil 消失的原因）。
    prefilter: `precision highp float;
      in vec2 vUV; out vec4 finalColor; uniform sampler2D uTex;
      uniform vec2 uTexel; uniform float uThr; uniform float uKnee;
      void main(void){
        vec2 t = uTexel;
        vec4 A = texture(uTex, vUV + t * vec2(-1.0, -1.0));
        vec4 B = texture(uTex, vUV + t * vec2( 0.0, -1.0));
        vec4 C = texture(uTex, vUV + t * vec2( 1.0, -1.0));
        vec4 D = texture(uTex, vUV + t * vec2(-0.5, -0.5));
        vec4 E = texture(uTex, vUV + t * vec2( 0.5, -0.5));
        vec4 F = texture(uTex, vUV + t * vec2(-1.0,  0.0));
        vec4 G = texture(uTex, vUV);
        vec4 H = texture(uTex, vUV + t * vec2( 1.0,  0.0));
        vec4 I = texture(uTex, vUV + t * vec2(-0.5,  0.5));
        vec4 J = texture(uTex, vUV + t * vec2( 0.5,  0.5));
        vec4 K = texture(uTex, vUV + t * vec2(-1.0,  1.0));
        vec4 L = texture(uTex, vUV + t * vec2( 0.0,  1.0));
        vec4 M = texture(uTex, vUV + t * vec2( 1.0,  1.0));
        vec2 div = (1.0 / 4.0) * vec2(0.5, 0.125);
        vec4 o = (D + E + I + J) * div.x;
        o += (A + B + G + F) * div.y;
        o += (B + C + H + G) * div.y;
        o += (F + G + L + K) * div.y;
        o += (G + H + M + L) * div.y;
        vec3 c = o.rgb;
        float br = max(c.r, max(c.g, c.b));
        float knee = uKnee;
        float soft = clamp(br - uThr + knee, 0.0, 2.0 * knee);
        soft = (soft * soft) / (4.0 * knee + 1e-4);
        float multiplier = max(br - uThr, soft) / max(br, 1e-4);
        c *= multiplier;
        finalColor = vec4(max(c, vec3(0.0)), 1.0); }`,
    downH: `precision highp float;
      in vec2 vUV; out vec4 finalColor; uniform sampler2D uTex;
      uniform vec2 uTexel;
      void main(void){
        float tx = uTexel.x * 2.0;
        vec3 c0 = texture(uTex, vUV - vec2(tx * 4.0, 0.0)).rgb;
        vec3 c1 = texture(uTex, vUV - vec2(tx * 3.0, 0.0)).rgb;
        vec3 c2 = texture(uTex, vUV - vec2(tx * 2.0, 0.0)).rgb;
        vec3 c3 = texture(uTex, vUV - vec2(tx, 0.0)).rgb;
        vec3 c4 = texture(uTex, vUV).rgb;
        vec3 c5 = texture(uTex, vUV + vec2(tx, 0.0)).rgb;
        vec3 c6 = texture(uTex, vUV + vec2(tx * 2.0, 0.0)).rgb;
        vec3 c7 = texture(uTex, vUV + vec2(tx * 3.0, 0.0)).rgb;
        vec3 c8 = texture(uTex, vUV + vec2(tx * 4.0, 0.0)).rgb;
        vec3 color = c0 * 0.01621622 + c1 * 0.05405405 + c2 * 0.12162162 + c3 * 0.19459459
                   + c4 * 0.22702703
                   + c5 * 0.19459459 + c6 * 0.12162162 + c7 * 0.05405405 + c8 * 0.01621622;
        finalColor = vec4(color, 1.0); }`,
    downV: `precision highp float;
      in vec2 vUV; out vec4 finalColor; uniform sampler2D uTex;
      uniform vec2 uTexel;
      void main(void){
        float ty = uTexel.y;
        vec3 c0 = texture(uTex, vUV - vec2(0.0, ty * 3.23076923)).rgb;
        vec3 c1 = texture(uTex, vUV - vec2(0.0, ty * 1.38461538)).rgb;
        vec3 c2 = texture(uTex, vUV).rgb;
        vec3 c3 = texture(uTex, vUV + vec2(0.0, ty * 1.38461538)).rgb;
        vec3 c4 = texture(uTex, vUV + vec2(0.0, ty * 3.23076923)).rgb;
        vec3 color = c0 * 0.07027027 + c1 * 0.31621622
                   + c2 * 0.22702703
                   + c3 * 0.31621622 + c4 * 0.07027027;
        finalColor = vec4(color, 1.0); }`,
    up: `precision highp float;
      in vec2 vUV; out vec4 finalColor; uniform sampler2D uHigh; uniform sampler2D uLow;
      uniform float uScatter;
      void main(void){
        // URP Upsample：lerp(highMip=down[i], lowMip=prevUp, Scatter)——雙線性
        vec3 highMip = texture(uHigh, vUV).rgb;
        vec3 lowMip = texture(uLow, vUV).rgb;
        finalColor = vec4(mix(highMip, lowMip, uScatter), 1.0); }`,
  };
  const fsGeo = new MeshGeometry({
    positions: new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]),
    uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),  });
  // v2 求加用：UV 的 y 反轉（FS_VERT 內建 1-aUV.y → 有效取樣 v=aUV.y）。
  // 鏈輸出 up[0] 存向與視覺同向（straight）時：
  //   plain add → screen：取樣 v=1-a 顯示正確
  //   v2    add → hdrRT：需取樣 v=a 才能讓 encode(env 同 (x,1-y)) 顯示正確
  const fsGeoFlip = new MeshGeometry({
    positions: new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]),
    uvs: new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
  });
  const bloomQuadStage = new Container();
  // 鏈 pass（RT→RT）必須「恆等映射」保持儲存慣例：fsGeoFlip + FS_VERT 內建 1−aUV.y
  // 淨效果 = dst-v-p ← src-v-p（無翻轉）。若用 fsGeo，每個 pass 慣例翻一次 →
  // down[] 成 raw、up[] 成 image，upS 同座標 mix 兩向 → 最終 bloom 摻入 34% 鏡像
  // 鬼影（實測：down0 鏡像 peak 255、up0 鏡像 peak 86/255，跟點擊走的光暈就是它）。
  // 顯示 pass（bloomAdd/encode → 螢幕）才用 fsGeo＋FS_VERT 內建翻轉。已實測驗證。
  const bloomQuadMesh = new Mesh({ geometry: fsGeoFlip, shader: null });
  bloomQuadStage.addChild(bloomQuadMesh);
  const bloomAddStage = new Container();   // 裝 bloomAddMesh（blend 'add' 疊加 pass 用）
  const buildEncodeStage = (bloomSrc) => {
    encodeBloomU = new UniformGroup({
      uBloomInt: { value: BLOOM.int, type: 'f32' },
      uBloomTint: { value: new Float32Array(BLOOM.tint), type: 'vec3<f32>' },
    });
    // bloomAdd pass（鏈末）：單取樣 uBloomTex＋blend 'add' 疊進 hdrRT。
    // uBloomInt=0 時整個 pass 跳過 → hdrRT 原封不動 → 基線等同無 bloom。
    const addShader = new Shader({
      glProgram: GlProgram.from({ vertex: FS_VERT, fragment: FS_FRAG.bloomAdd }),
      resources: {
        uBloomTex: bloomSrc,
        bloomAddU: encodeBloomU,
      },
    });
    bloomAddMesh = new Mesh({ geometry: fsGeo, shader: addShader });
    bloomAddMesh.blendMode = 'add';
    bloomAddStage.removeChildren();   // 棄舊引用不 destroy（鏈重建時避免雙 mesh 疊加鬼影）
    bloomAddStage.addChild(bloomAddMesh);
    hdrPostU = new UniformGroup({
      uChain: { value: HDR_POST.on ? 1 : 0, type: 'f32' },
      uExp: { value: 1, type: 'f32' },
      uCon: { value: 1, type: 'f32' },
      uSat: { value: 1, type: 'f32' },
      uTone: { value: HDR_POST.tm, type: 'f32' },
      uGain: { value: new Float32Array([1, 1, 1]), type: 'vec3<f32>' },
      uLift: { value: new Float32Array([0, 0, 0]), type: 'vec3<f32>' },
      uGam: { value: new Float32Array([1, 1, 1]), type: 'vec3<f32>' },
      uCF: { value: new Float32Array([1, 1, 1]), type: 'vec3<f32>' },
    });
    const encodeShader = new Shader({
      glProgram: GlProgram.from({ vertex: FS_VERT, fragment: FS_FRAG.encode }),
      resources: { uTexture: hdrRT.source, hdrPostU },
    });
    hdrEncodeStage = new Container();
    hdrEncodeStage.addChild(new Mesh({ geometry: fsGeo, shader: encodeShader }));
    if (HDR_POST.on && hdrPostCfgPending) applyPostGradePending();
  };
  const applyPostGradePending = () => {   // 把暫存 cfg 套進剛建好的 hdrPostU
    const cfg = hdrPostCfgPending;
    const p = hdrPostU.uniforms;
    if (cfg) {
      const ex = Number.isNaN(HDR_POST.exOverride) ? (cfg.e ?? 1) : HDR_POST.exOverride;
      const con = Number.isNaN(HDR_POST.conOverride) ? (cfg.c ?? 1) : HDR_POST.conOverride;
      const sat = Number.isNaN(HDR_POST.satOverride) ? (cfg.s ?? 1) : HDR_POST.satOverride;
      const gain = Number.isNaN(HDR_POST.gainOverride) ? (cfg.g || [1, 1, 1]) : [HDR_POST.gainOverride, HDR_POST.gainOverride, HDR_POST.gainOverride];
      const lift = Number.isNaN(HDR_POST.liftOverride) ? (cfg.l || [0, 0, 0]) : [HDR_POST.liftOverride, HDR_POST.liftOverride, HDR_POST.liftOverride];
      const gam = Number.isNaN(HDR_POST.gamOverride) ? (cfg.gm || [1, 1, 1]) : [HDR_POST.gamOverride, HDR_POST.gamOverride, HDR_POST.gamOverride];
      const cf = cfg.cf || [1, 1, 1];
      const pc = postComponentsFor(lobby);
      if (pc?.lg) {
        for (let i = 0; i < 3; i++) { gain[i] *= pc.lg.gain[i]; gam[i] *= pc.lg.gamma[i]; }
      }
      setVec3InPlace(p.uGain, gain); setVec3InPlace(p.uLift, lift);
      setVec3InPlace(p.uGam, gam); setVec3InPlace(p.uCF, cf);
      p.uChain = 1; p.uExp = ex; p.uCon = con; p.uSat = sat; p.uTone = HDR_POST.tm;
    } else {
      p.uChain = 0;
    }
    hdrPostU.update();
  };
  const downSize = (w, h, i) => [Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1))];
  // URP 流程（SetupBloom 鐵譜）：down[0]=prefilter(半解析度)、down[i]=BlurV(BlurH(down[i-1]))、
  // up[i]=lerp(down[i], prevUp, scatter)（i=lv-2..0；首個 up 的 prevUp=down[lv-1]）、
  // 最終 bloom=up[0]。thr 為 gamma 空間語義（URP: GammaToLinearSpace(threshold)）。
  const buildBloomChain = (w, h) => {
    const half = downSize(w, h, 0);
    const down = [], up = [];
    for (let i = 0; i < BLOOM.lv; i++) down.push(mkLinearRT(downSize(w, h, i)[0], downSize(w, h, i)[1]));
    for (let i = 0; i < BLOOM.lv - 1; i++) up.push(mkLinearRT(downSize(w, h, i)[0], downSize(w, h, i)[1]));
    const thrLin = GAMMA_TO_LINEAR(BLOOM.thr);
    const preS = new Shader({
      glProgram: GlProgram.from({ vertex: FS_VERT, fragment: FS_FRAG.prefilter }),
      resources: {
        uTex: hdrRT.source,
        preU: new UniformGroup({
          uTexel: { value: [1 / w, 1 / h], type: 'vec2<f32>' },
          uThr: { value: thrLin, type: 'f32' },
          uKnee: { value: thrLin * 0.5, type: 'f32' },
        }),
      },
    });
    // down[i] = BlurV(BlurH(down[i-1]))：H 以 up[i] 當暫存
    const blurHS = down.map((rt, i) => {
      if (i === 0) return null;
      const [sw, sh] = downSize(w, h, i - 1);   // 取樣源＝down[i-1]
      return new Shader({
        glProgram: GlProgram.from({ vertex: FS_VERT, fragment: FS_FRAG.downH }),
        resources: {
          uTex: down[i - 1].source,
          blurHU: new UniformGroup({ uTexel: { value: [1 / sw, 1 / sh], type: 'vec2<f32>' } }),
        },
      });
    });
    const blurVS = down.map((rt, i) => {
      if (i === 0) return null;
      const [sw, sh] = downSize(w, h, i);       // H pass 目標＝up[i]（與 down[i] 同尺寸）
      return new Shader({
        glProgram: GlProgram.from({ vertex: FS_VERT, fragment: FS_FRAG.downV }),
        resources: {
          uTex: up[i - 1].source,
          blurVU: new UniformGroup({ uTexel: { value: [1 / sw, 1 / sh], type: 'vec2<f32>' } }),
        },
      });
    });
    const upS = up.map((rt, i) => {
      const last = i === BLOOM.lv - 2;
      return new Shader({
        glProgram: GlProgram.from({ vertex: FS_VERT, fragment: FS_FRAG.up }),
        resources: {
          uHigh: down[i].source,                                  // highMip=down[i]
          uLow: last ? down[BLOOM.lv - 1].source : up[i + 1].source,   // lowMip=prevUp
          upU: new UniformGroup({ uScatter: { value: 0.05 + 0.9 * BLOOM.scatter, type: 'f32' } }),
        },
      });
    });
    bloomChain = { half, down, up, preS, blurHS, blurVS, upS, w, h };
    buildEncodeStage(up[0].source);
  };
  const resizeBloomChain = (w, h) => {
    // 尺寸變化直接整鏈重建（棄引用不 destroy）；resize 事件罕見，簡單正確優先
    bloomChain = null;
    buildBloomChain(w, h);
  };
  const ensureHdrRT = () => {
    const w = app.renderer.width, h = app.renderer.height;
    try {
      if (!hdrRT) {
        hdrRT = mkLinearRT(w, h);
        if (BLOOM.int > 0) buildBloomChain(w, h);   // 內部會重掛 encode（uBloom→up[0]）
        else buildEncodeStage(hdrRT.source);
      } else if (hdrRT.width !== w || hdrRT.height !== h) {
        hdrRT.source.resize(w, h);   // 綁定不變，shader 續用同一 source
        if (bloomChain) resizeBloomChain(w, h);
      }
      if (BLOOM.int > 0 && !bloomChain) buildBloomChain(w, h);   // __setBloom 動態開啟
      return true;
    } catch (e) {
      console.warn('[hdr] 線性 RT 初始化失敗，退回直渲:', e?.message || e);
      try { hdrRT?.destroy(true); } catch {}
      hdrRT = null; bloomChain = null;
      return false;
    }
  };
  const runBloomChain = () => {
    const draw = (target, shader) => {
      bloomQuadMesh.shader = shader;
      app.renderer.render({ container: bloomQuadStage, target, clear: true });
    };
    draw(bloomChain.down[0], bloomChain.preS);              // prefilter → down[0]（半解析度）
    for (let i = 1; i < BLOOM.lv; i++) {
      draw(bloomChain.up[i - 1], bloomChain.blurHS[i]);     // BlurH → up[i]（暫存）
      draw(bloomChain.down[i], bloomChain.blurVS[i]);       // BlurV → down[i]
    }
    for (let i = BLOOM.lv - 2; i >= 0; i--) draw(bloomChain.up[i], bloomChain.upS[i]);
  };
  const hdrTwoPass = () => {
    // 原版重製(Pixi HDR) 後端；未啟用時為 null
    const fx = window.__baClickFxPixi;
    const fxStep = () => {
      if (fx && typeof fx.step === 'function') { try { fx.step(performance.now()); } catch (e) { /* 單幀失敗不致命 */ } }
    };
    if (RENDER_MODE === 'plain') {   // 逐廳 plain：跳過線性 RT/encode，直渲 gamma 畫布
      fxStep();
      app.renderer.render({ container: app.stage, clear: true });
      // plain 模式的 bloom：fx.rt()（HDR 特效）→ 降採鏈 → 鏈末以 blend 'add' 疊回
      // 螢幕 canvas（clear:false 保留已渲的 plain 幀）。大廳不泛光；只有 FX 光暈。
      if (BLOOM.int > 0 && bloomChain && bloomAddMesh && fx && fx.hasContent && fx.hasContent()) {
        window.__hdrStats && (window.__hdrStats.bloomRuns++);
        const prevSrc = bloomChain.preS.resources.uTex;
        bloomChain.preS.resources.uTex = fx.rt().source;
        runBloomChain();
        bloomChain.preS.resources.uTex = prevSrc;
        bloomAddMesh.geometry = fsGeo;   // plain：取樣 v=1-aUV.y（FS_VERT 內建翻轉 ⇒ 螢幕直疊正確）
        app.renderer.render({ container: bloomAddStage, clear: false });
      }
      window.__hdrStats && (window.__hdrStats.frames++);
      return true;
    }
    if (!ensureHdrRT()) return false;
    fxStep();   // 先把 FX 畫進自己的 rgba16float rt（bloom 的 prefilter 來源），再把 stage 渲進 hdrRT
    app.renderer.render({ container: app.stage, target: hdrRT, clear: true });
    // bloom：只在 FX 有內容時跑，且 prefilter 來源切成 FX 的 HDR rt →
    // 只泛光觸控特效、不動大廳（大廳維持既有無泛光觀感）。
    // 參數對齊 APK MXBloomSettings（Threshold 1.0 / Diffusion 1.7，見下方 __setBloom 呼叫）。
    if (BLOOM.int > 0 && bloomChain && bloomAddMesh && fx && fx.hasContent && fx.hasContent()) {
      window.__hdrStats && (window.__hdrStats.bloomRuns++);
      const prevSrc = bloomChain.preS.resources.uTex;
      bloomChain.preS.resources.uTex = fx.rt().source;
      runBloomChain();
      // 鏈末疊加：up[0]×tint×int 以 blend 'add' 疊進 hdrRT（clear:false 保留場景內容）
      bloomAddMesh.geometry = fsGeoFlip;   // v2：add 進 hdrRT 儲存同向，encode 再翻出來顯示
      app.renderer.render({ container: bloomAddStage, target: hdrRT, clear: false });
      bloomChain.preS.resources.uTex = prevSrc;
    }
    app.renderer.render({ container: hdrEncodeStage, clear: true });
    window.__hdrStats && (window.__hdrStats.frames++);
    return true;
  };
  if (HDR_MODE) {
    const appRender = app.render;   // ticker 內持有者（Application.prototype.render）
    try { app.ticker.remove(appRender, app); } catch {}
    app.render = () => { hdrTwoPass(); };   // ba_debug/exporting 等散點呼叫也走兩段式
    app.ticker.add(() => { hdrTwoPass(); }, null, UPDATE_PRIORITY.LOW);
    // 校準用熱調（CDP console）：__setBloom('int', 0.3) 等；鏈未建時下幀自動補建
    window.__setBloom = (k, v) => {
      const n = Number(v);
      if (k === 'int') { BLOOM.int = n; if (encodeBloomU) encodeBloomU.uniforms.uBloomInt = n; return { int: BLOOM.int, chain: !!bloomChain }; }
      if (k === 'thr') {
        BLOOM.thr = n;   // 先記住：鏈還沒建時也要生效（ensureHdrRT 之後才會拿它建鏈）
        if (!bloomChain) return BLOOM.thr;
        const thrLin = GAMMA_TO_LINEAR(n);
        bloomChain.preS.resources.preU.uniforms.uThr = thrLin;
        bloomChain.preS.resources.preU.uniforms.uKnee = thrLin * 0.5;
        return BLOOM.thr;
      }
      if (!bloomChain) return 'NO-CHAIN';
      if (k === 'scatter') { BLOOM.scatter = n; bloomChain.upS.forEach((s) => { s.resources.upU.uniforms.uScatter = 0.05 + 0.9 * n; }); return BLOOM.scatter; }
      if (k === 'tint') { BLOOM.tint = n; if (encodeBloomU) encodeBloomU.uniforms.uBloomTint = n; return BLOOM.tint; }
      return `unknown key ${k}`;
    };
    // bloom 鏈探針（校準用）：中繼皆 8-bit RT，extract 可讀回（float hdrRT 不可）
    window.__bloomDbg = () => bloomChain ? { dw: bloomChain.down[0].width, dh: bloomChain.down[0].height,
      down0: bloomChain.down[0], up0: bloomChain.up[0], lv: BLOOM.lv, preS: bloomChain.preS, hdrRT: () => hdrRT } : null;
    window.__bloomQuadStage = () => bloomQuadStage;
    window.__bloomGate = () => ({ mode: RENDER_MODE, int: BLOOM.int, chain: !!bloomChain, add: !!bloomAddMesh,
      hasContent: !!(window.__baClickFxPixi && window.__baClickFxPixi.hasContent && window.__baClickFxPixi.hasContent()) });
    window.__hdrStats = { frames: 0, bloomRuns: 0 };
  }

  // Stage 5：字型 + ClickFx（core 已就位，一次到位）
  await loadGameFonts();
  try {
    if (settingsPref('ba_clickfx', true)) {
      const style = settingsStr('ba_clickfx_style', 'legacy');
      if (style === 'legacy') initClickFx();
      else {
        // 原版重製：優先用 Pixi/WebGL HDR 後端（rgba16float ＋ app 現成 URP bloom），
        // 貼圖缺失或環境不支援時退回 Canvas2D 後端（幾何相同、只是沒有真 bloom）。
        const fx = await initClickFxAuthenticPixi({ app });
        if (fx) {
          // bloom 只對 FX 生效（hdrTwoPass 會把 prefilter 來源切成 FX 的 HDR rt）。
          // 參數對齊 APK MXBloomSettings：Threshold 1.0、Diffusion 1.7。
          try { window.__setBloom?.('thr', 1.0); } catch {}
          try { window.__setBloom?.('int', 1.7); } catch {}
        } else {
          initClickFxAuthentic();
        }
      }
    }
  } catch (e) {
    console.warn('[lobby] BAClickFX init failed:', e.message);
  }

  // Stage 6：boot data（一次 batch，各自 degrade）
  await loadBootData();

  // Stage 7：Tap To Start
  await showTapToStart();

  // camera smoothing
  app.ticker.add(() => {
    if (baPostOn) ensurePostWrap();
    if (spine && fitted && !BA_DEBUG.cameraOff) applyCamera(CAMERA.weight);
    // resize 自癒守衛：resize 事件後 fitScene 走 80ms debounce，pixi 的
    // renderer.resize 走 rAF 佇列——rAF 晚於 debounce 時 fit 讀到舊尺寸且無人補救。
    // 每 tick 比對尺寸，任何漏掉的 resize 一個 tick 內補 fit。
    if (spine && fitted && !exporting
        && (app.renderer.width !== lastFitW || app.renderer.height !== lastFitH)) fitScene();
    tickWhiteFlash();
    tickExtraVisibility();
  });
  // Re-fit on window resize (resizeTo resizes the canvas, but charScale/sceneScale
  // are only recomputed in fitScene — re-run it so the layout doesn't go stale
  // until the next character switch).
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { if (spine && fitted) fitScene(); positionChat(); }, 80);
  });
  // input
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  document.addEventListener('mousemove', (e) => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    mouse.active = true;
    markUserActive();
  });
  document.addEventListener('mouseleave', () => { mouse.active = false; });
  window.addEventListener('blur', () => { mouse.active = false; });
  if (WALLPAPER_MODE) {
    // Linux 無 setIgnoreMouseEvents forward → main 端輪詢游標下發（眼球/相機跟隨）；
    // Win/mac 走原生 forward，此監聽不會被觸發（main 不發）。
    window.ba?.onWallpaperCursor?.((p) => {
      if (!p) return;
      mouse.x = p.x;
      mouse.y = p.y;
      mouse.active = true;
    });
    window.ba?.onWallpaperFps?.((v) => {
      const n = Number(v);
      if (n >= 5) app.ticker.maxFPS = n;
    });
    window.ba?.onWallpaperPaused?.((p) => setWallpaperPaused(p));
    // 心跳：watchdog 偵測 renderer 掛死 → 自動 reload
    setInterval(() => { try { window.ba?.wallpaperBeat?.(); } catch {} }, 2000);
  }
  btnCtlBgm.addEventListener('click', toggleBgm);
  // Skip button mirrors the game: UILobby.OnClickMemoryLobbySkip opens a
  // UIPopup_System confirm first; MemoryLobbySkip() runs only on OK.
  const skipConfirmEl = document.getElementById('skipConfirm');
  const openSkipConfirm = () => skipConfirmEl && skipConfirmEl.classList.add('show');
  const closeSkipConfirm = () => skipConfirmEl && skipConfirmEl.classList.remove('show');
  btnSkip.addEventListener('click', () => { if (skipAvailable()) openSkipConfirm(); });
  // ---- 角色介紹面板（ⓘ）----
  btnInfo?.addEventListener('click', () => toggleInfoPanel());
  infoClose?.addEventListener('click', () => toggleInfoPanel(false));
  document.getElementById('skipYes')?.addEventListener('click', () => { closeSkipConfirm(); memoryLobbySkip(); });
  document.getElementById('skipNo')?.addEventListener('click', closeSkipConfirm);
  // 應用內確認框按鈕＋Esc（原生 confirm 沒得選，這兩條是等價鍵盤操作）
  document.getElementById('appConfirmYes')?.addEventListener('click', () => closeConfirm(true));
  document.getElementById('appConfirmNo')?.addEventListener('click', () => closeConfirm(false));
  document.getElementById('appConfirm')?.addEventListener('click', (e) => {
    if (e.target && e.target.id === 'appConfirm') closeConfirm(false);
  });
  document.getElementById('skipConfirm')?.addEventListener('click', (e) => {
    if (e.target && e.target.id === 'skipConfirm') closeSkipConfirm();   // 點背景也可關
  });
  skipConfirmEl?.addEventListener('click', (e) => { if (e.target === skipConfirmEl) closeSkipConfirm(); });
  // ---- focus mode (cinema) ---- 側欄「專注模式」開關
  const toggleFocusMode = (on) => {
    if (on === undefined) on = !document.body.classList.contains('focusMode');
    document.body.classList.toggle('focusMode', on);
    btnCtlFocus?.classList.toggle('on', on);
    btnCtlFocus?.classList.toggle('off', !on);
    log('focus mode ' + (on ? 'on' : 'off'));
  };
  btnCtlFocus.addEventListener('click', () => toggleFocusMode());
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.classList.contains('focusMode')) {
      toggleFocusMode(false);
      e.preventDefault();
    }
  });
  // 應用內確認框：Esc ＝ 取消（原生 confirm 的鍵盤行為）
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && confirmOpen()) { closeConfirm(false); e.preventDefault(); }
  });

  // ---- 後製濾鏡（Volume 色散/LGG/Panini）開關，持久化（預設開） ----
  const syncPostUI = () => {
    btnCtlPost?.classList.toggle('on', baPostOn);
    btnCtlPost?.classList.toggle('off', !baPostOn);
  };
  btnCtlPost?.addEventListener('click', () => {
    if (baPostOn) {
      baPostOn = false;
      try { localStorage.setItem('ba_post', '0'); } catch {}
      syncFlashFilters();
    } else {
      baPostOn = true;
      try { localStorage.setItem('ba_post', '1'); } catch {}
      applyPostGrade(currentLobby);
    }
    syncPostUI();
  });
  syncPostUI();

  // ---- settings panel ----
  btnCtlSettings.addEventListener('click', toggleSettingsPanel);
  if (btnCtlRank) btnCtlRank.addEventListener('click', () => {
    toggleSettingsPanel(true);
    switchSettingsTab('rank');
  });
  setClose.addEventListener('click', () => toggleSettingsPanel(false));
  settingsBackdrop?.addEventListener('click', () => toggleSettingsPanel(false));
  document.getElementById('setTabBtnMain')?.addEventListener('click', () => switchSettingsTab('main'));
  document.getElementById('setTabBtnSpace')?.addEventListener('click', () => switchSettingsTab('space'));
  document.getElementById('setTabBtnRank')?.addEventListener('click', () => switchSettingsTab('rank'));
  document.getElementById('setTabBtnExp')?.addEventListener('click', () => switchSettingsTab('exp'));
  document.getElementById('setRankSegs')?.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    _rankDays = b.dataset.d === '7' ? 7 : 30;
    renderRankList();
  });
  document.getElementById('setRankRefresh')?.addEventListener('click', () => renderRankList(true));
  document.getElementById('setRankJoin')?.addEventListener('click', () => switchSettingsTab('main'));
  document.getElementById('setTabBtnAbout')?.addEventListener('click', () => switchSettingsTab('about'));
  // ---- 桌布設定分頁（W3）：僅 Electron 顯示；控制 wallpaper.js host ----
  if (!window.ba?.__electron) {
    document.getElementById('setTabBtnWall')?.remove();
  } else {
    document.getElementById('setTabBtnWall')?.addEventListener('click', () => switchSettingsTab('wall'));
    document.getElementById('setWallToggle')?.addEventListener('click', async () => {
      const s = _wallStatus || (await window.ba.wallpaperStatus?.().catch(() => null));
      if (!s) return;
      if (s.active) {
        await window.ba.wallpaperStop?.();
        refreshWallTab();
      } else {
        // 過渡：立即顯示「啟動中…」並鎖鈕，全部 worker 就緒後才轉「停止桌布」
        _wallStarting = true;
        syncWallRunState({ ...s, active: true, workers: [] });
        try { await window.ba.wallpaperStart?.(); } catch { _wallStarting = false; }
        pollWallBoot();
      }
    });
    document.getElementById('setWallList')?.addEventListener('click', (e) => {
      const b = e.target.closest('.sb-item');
      if (!b) return;
      // 即時標選＋套用（config 廣播後 refreshWallTab 會再對齊）
      document.querySelectorAll('#setWallList .sb-item.cur').forEach((x) => x.classList.remove('cur'));
      b.classList.add('cur');
      window.ba.wallpaperSetConfig?.({ lobby: b.dataset.key || '' });
    });
    document.getElementById('setWallSearch')?.addEventListener('input', (e) => {
      _wallLobbyQuery = e.target.value || '';
      renderWallLobbyList(_wallStatus?.config.lobby);
    });
    document.getElementById('setWallSoundCk')?.addEventListener('change', (e) => {
      window.ba.wallpaperSetConfig?.({ sound: !!e.target.checked });
    });
    document.getElementById('setWallInteractCk')?.addEventListener('change', (e) => {
      window.ba.wallpaperSetConfig?.({ interact: !!e.target.checked });
    });
    document.getElementById('setWallFullCk')?.addEventListener('change', (e) => {
      window.ba.wallpaperSetConfig?.({ pauseFullscreen: !!e.target.checked });
    });
    document.getElementById('setWallBatteryCk')?.addEventListener('change', (e) => {
      window.ba.wallpaperSetConfig?.({ pauseBattery: !!e.target.checked });
    });
    document.getElementById('setWallAutostartCk')?.addEventListener('change', async (e) => {
      const on = await window.ba.wallpaperSetAutostart?.(!!e.target.checked).catch(() => null);
      if (on !== null && e.target.checked !== !!on) e.target.checked = !!on;
    });
    document.getElementById('setWallFpsSegs')?.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const fps = Number(b.dataset.f) || 30;
      wallSegSync(fps);
      window.ba.wallpaperSetConfig?.({ fps });
    });
    // host 廣播狀態變更（tray/worker 啟停）→ 分頁開著就即時同步
    window.ba.onWallpaperState?.(() => {
      if (document.getElementById('setTabWall')?.style.display === '') refreshWallTab();
    });
    // tray「選擇桌布大廳」→ 開設定並跳桌布分頁
    window.ba.onOpenWallpaperSettings?.(() => {
      toggleSettingsPanel(true);
      switchSettingsTab('wall');
    });
  }
  // 管理空間工具列（靜態元素，只綁一次）
  document.getElementById('setSpaceSearch')?.addEventListener('input', (e) => {
    _spaceQuery = e.target.value || '';
    renderSpaceList();
  });
  document.getElementById('setSpaceSort')?.addEventListener('change', (e) => {
    _spaceSort = e.target.value || 'size';
    renderSpaceList();
  });
  document.getElementById('setSpaceVerify')?.addEventListener('click', onSpaceVerify);
  document.getElementById('setSpaceDelLobbies')?.addEventListener('click', () => spaceDeleteKeys(
    (_spaceInfo?.packs || []).filter((p) => p.kind === 'lobby').map((p) => p.key)));
  document.getElementById('setSpaceDelOtherVoice')?.addEventListener('click', () => {
    const other = voiceLang === 'kr' ? 'JP_' : 'KR_';
    spaceDeleteKeys((_spaceInfo?.packs || []).filter((p) => {
      const f = p.key.startsWith('voice-m4a/') ? p.key.slice('voice-m4a/'.length)
        : p.key.startsWith('voice/') ? p.key.slice('voice/'.length) : null;
      return f !== null && f.startsWith(other);
    }).map((p) => p.key));
  });
  document.getElementById('setSpaceCleanOrphans')?.addEventListener('click', async () => {
    const r = await window.ba.cleanOrphans?.().catch(() => null);
    await refreshSpaceManager();
    if (!r) { setSpaceMessage(t('set.space.orphansFail')); return; }
    if (r.skipped) { setSpaceMessage(t('set.space.orphansSkipped')); return; }
    setSpaceMessage(t('set.space.orphans', { n: r.removed || 0 }));
  });
  // 未使用的 BGM（舊 assets-player 留下的整份目錄）：先確認再刪
  document.getElementById('setSpaceCleanBgm')?.addEventListener('click', async () => {
    const bgm = _spaceInfo?.bgm;
    if (!bgm?.unusedFiles) return;
    if (!await showConfirm({
      title: t('set.space.bgmConfirmTitle'),
      msg: bgm.unusedBytes > 0
        ? t('set.space.bgmConfirm', { n: bgm.unusedFiles, size: fmtBytes(bgm.unusedBytes) })
        : t('set.space.bgmConfirmNoSize', { n: bgm.unusedFiles }),
      ok: t('set.space.bgmClean'), danger: true,
    })) return;
    // web 版需要 BGM 對照表才知道哪些曲子還被已裝大廳引用；Electron 自己讀 CSV
    const bgmByLobby = bgmByLobbyMap();
    let r = null;
    try { r = await window.ba.assetsCleanBgm?.({ bgmByLobby }); } catch { r = null; }
    await refreshSpaceManager();
    if (!r || r.skipped) { setSpaceMessage(t('set.space.bgmFail'), true); return; }
    setSpaceMessage((r.bytes || 0) > 0
      ? t('set.space.bgmDone', { n: r.removed || 0, size: fmtBytes(r.bytes || 0) })
      : t('set.space.bgmDoneNoSize', { n: r.removed || 0 }));
  });

// ---- 完整性檢查：缺檔的包去掉 sha（保留檔案清單），下次下載自動補回 ----
async function onSpaceVerify() {
  setSpaceMessage('');
  let res = null;
  try { res = await window.ba.verifyPacks?.(); } catch { res = null; }
  const broken = Object.keys(res || {});
  _spaceBroken = {};
  for (const k of broken) _spaceBroken[k] = true;
  if (!broken.length) {
    setSpaceMessage(t('set.space.verifyOk'));
    await refreshSpaceManager();
    return;
  }
  try { await window.ba.repairPacks?.(broken); } catch {}
  await refreshSpaceManager();
  await refreshSettingsAssets();
  setSpaceMessage(t('set.space.brokenFound', { n: broken.length }), true);
}
  window.addEventListener('resize', () => {
    if (document.getElementById('setTabAbout')?.style.display !== 'none') fitSteamWidget();
  });
  // 直向小螢幕旋轉提示（點一下當次不再顯示）
  syncRotateHint();
  window.addEventListener('resize', syncRotateHint);
  window.addEventListener('orientationchange', syncRotateHint);
  document.getElementById('rotateHint')?.addEventListener('click', () => {
    _rotateDismissed = true; syncRotateHint();
  });

  btnStudents.addEventListener('click', () => toggleSidebar());
  sbClose.addEventListener('click', () => toggleSidebar(false));
  if (sbSort) sbSort.addEventListener('click', () => {
    _sbSort = _sbSort === 'top' ? 'name' : 'top';
    try { localStorage.setItem('ba_sbSort', _sbSort); } catch {}
    syncSbSort();
    renderSidebar();
  });
  syncSbSort();
  sbSearch.addEventListener('input', () => renderSidebar());
  sbList.addEventListener('click', (e) => {
    const item = e.target.closest('.sb-item');
    if (item) selectLobby(item.dataset.key);
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sidePanel.classList.contains('open')) toggleSidebar(false);
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && infoPanel?.classList.contains('open')) toggleInfoPanel(false);
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && settingsPanel.classList.contains('open')) toggleSettingsPanel(false);
  });

  // ---- video export UI ----
  btnCtlExport.addEventListener('click', openExportPanel);
  expCancel.addEventListener('click', closeExportPanel);
  expStart.addEventListener('click', () => { closeExportPanel(); startAnimExport(); });
  expBgm.addEventListener('click', () => { closeExportPanel(); exportBgm(); });
  recStop.addEventListener('click', () => { if (animActive) stopAnimExport(true); });

  // ---- settings panel wiring ----
  if (setCursorCk) setCursorCk.addEventListener('change', () => {
    const on = setCursorCk.checked;
    try { localStorage.setItem('ba_cursor', on ? '1' : '0'); } catch {}
    document.documentElement.classList.toggle('ba-cursor-off', !on);
  });
  if (setClickFxCk) setClickFxCk.addEventListener('change', () => {
    try { localStorage.setItem('ba_clickfx', setClickFxCk.checked ? '1' : '0'); } catch {}
    showToast(t('set.restartHint'));
  });
  if (setClickFxStyle) setClickFxStyle.addEventListener('change', () => {
    try { localStorage.setItem('ba_clickfx_style', setClickFxStyle.value); } catch {}
    showToast(t('set.restartHint'));
  });
  // 實驗性：環境粒子（大廳特殊效果）——切換立即套用於目前大廳（免重啟）
  const setParticlesCk = document.getElementById('setParticlesCk');
  if (setParticlesCk) setParticlesCk.addEventListener('change', () => {
    try { localStorage.setItem('ba_particles', setParticlesCk.checked ? '1' : '0'); } catch {}
    if (currentLobby) {
      if (setParticlesCk.checked) initLobbyParticles(currentLobby);
      else teardownLobbyParticles();
    }
    log(`[particles] 特殊效果 ${setParticlesCk.checked ? '開啟' : '關閉'}（實驗性設定）`);
  });
  if (setJpOnlyCk) setJpOnlyCk.addEventListener('change', () => {
    try { localStorage.setItem('ba_jpOnly', setJpOnlyCk.checked ? '1' : '0'); } catch {}
    if (sidePanel.classList.contains('open')) renderSidebar();
  });
  if (setStatsCk) setStatsCk.addEventListener('change', () => {
    statsSetOptIn(setStatsCk.checked);
  });
  document.getElementById('setStatsReset')?.addEventListener('click', () => {
    try {
      localStorage.removeItem('ba_stats_pending');
      localStorage.setItem('ba_install_id',
        (crypto?.randomUUID ? crypto.randomUUID() : 'id-' + Date.now().toString(36)));
    } catch {}
    _statsLobby = null;
    _statsLobbySince = Date.now();
    const done = document.getElementById('setStatsResetDone');
    if (done) {
      done.textContent = t('set.statsResetDone');
      setTimeout(() => { if (done.textContent) done.textContent = ''; }, 3000);
    }
  });
  setDownloadBtn.addEventListener('click', onSettingsDownloadBtn);
  // 雙進度條狀態：本包％＋總量％（總量按 manifest 標稱大小加權）
  // 全域下載進度（註冊一次；模式切換觸發的下載也經這裡顯示）
  try {
    window.ba?.onDownloadProgress?.((p) => {
      if (!p) return;
      if (p.status === 'retrying') {
        // 斷線/停滯自動重試（main 端與網頁版都會發）
        setAssetsProgress.style.display = 'block';
        setProgressText.textContent = t('dl.stalled', { i: p.attempt ?? 2, n: p.total ?? 3 });
      } else if (p.status === 'downloading' && p.migrated) {
        // 網頁版跨版本：把 sha 未變的包從舊快取搬過來（純本機，無網路）。
        // 不講清楚會被誤認成「改版又要重下 4GB」。
        setAssetsProgress.style.display = 'block';
        setProgressText.textContent = t('dl.reuse', { pkg: packLabel(p.package) });
        if (p.percent != null) { setProgressFill.style.width = p.percent + '%'; setProgressAria(p.percent); }
      } else if (p.status === 'downloading') {
        setAssetsProgress.style.display = 'block';
        const pct = p.percent != null ? `${p.percent}%`
          : p.received != null ? `${(p.received / 1048576).toFixed(0)}MB` : '…';
        // 速度＋ETA（慢網使用者最需要的兩個數字）
        let extra = '';
        const bps = p.bps;
        if (bps > 4096) {
          extra = ` · ${fmtSpeed(bps)}`;
          const done = p.downloaded ?? p.received;
          const total = p.bytesTotal;
          if (done && total && total > done) extra += ` · ${t('dl.eta', { t: fmtClock((total - done) / bps) })}`;
          if (bps < SLOW_NET_BPS) extra += ` · ${t('dl.slowNet', { speed: fmtSpeed(bps) })}`;
        }
        setProgressText.textContent = `${p.package} (${(p.index ?? 0) + 1}/${p.total ?? '?'}) — ${pct}${extra}`;
        if (p.percent != null) { setProgressFill.style.width = p.percent + '%'; setProgressAria(p.percent); }
        updateTotalProgress(p.package, p.percent ?? 0);
      } else if (p.status === 'done') {
        setProgressFill.style.width = '100%';
        setProgressAria(100);
        if (p.package) {
          _dlTotal.done += packSizeOf(p.package);
          updateTotalProgress(p.package, 0);
        }
      } else if (p.status === 'error') {
        setAssetsProgress.style.display = 'block';
        setProgressText.innerHTML = `${ICO.warn} ${escapeHtml(friendlyErr(p.error))}`;
      }
    });
  } catch {}

  for (const id of ['expClip', 'expRatio', 'expFmt']) {
    const box = document.getElementById(id);
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.classList.contains('dis')) return;
      for (const sib of box.children) sib.classList.remove('on');
      b.classList.add('on');
      if (id === 'expClip') updateClipUI();
      if (id === 'expRatio') updateResUI();
    });
  }
  if (expCustomW) expCustomW.addEventListener('change', () => fitExpSize(true));
  if (expCustomH) expCustomH.addEventListener('change', () => fitExpSize(false));
  if (expFpsR) expFpsR.addEventListener('input', () => expFpsSet(expFpsR.value, expFpsR));
  if (expFpsN) expFpsN.addEventListener('change', () => expFpsSet(expFpsN.value, expFpsN));
  expTalkSel.addEventListener('change', () => {});
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && exportPanel.classList.contains('open')) closeExportPanel();
  });
  // fullscreen toggle (button + F11 / F)
  const updateFullBtn = () => {
    const on = !!document.fullscreenElement;
    btnCtlFull.classList.toggle('is-full', on);
    btnCtlFull.querySelector('.tt').textContent = ctlText(on ? 'fullExit' : 'full');
    btnCtlFull.title = ctlText(on ? 'fullExit' : 'full');
    btnCtlFull.classList.toggle('off', false);
  };
  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen?.();
    } else {
      document.documentElement.requestFullscreen?.();
    }
  };
  btnCtlFull.addEventListener('click', toggleFullscreen);
  document.addEventListener('fullscreenchange', () => {
    updateFullBtn();
    if (spine && fitted) fitScene();
  });
  // fullscreen toggle (button + F11)。F 不綁定：在搜尋框打字會誤觸。
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'F11') return;
    const tag = (e.target?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) return;
    e.preventDefault();
    toggleFullscreen();
  });
  updateFullBtn();
  applyCtlI18n();
  syncVoiceLangSegs();

  if (ORDER.length) {
    const m = location.hash.match(/(?:[&?#])lobby=([^&]+)/);
    // 開機 lobby：deep-link > 上次看的（localStorage）> index 首位。
    // 自動化（autostart/PROBE）固定走首位，保證 determinism。
    let remembered = null;
    if (!BA_DEBUG.auto) {
      try { remembered = localStorage.getItem('ba_lastLobby'); } catch {}
    }
    const first = (m && LOBBY_INDEX[m[1]])
      ? m[1]
      : (remembered && LOBBY_INDEX[remembered] ? remembered : ORDER[0]);
    log(`[lobby] boot選擇 hash="${location.hash}" m=${m ? m[1] : 'null'} inIndex=${m ? !!LOBBY_INDEX[m[1]] : '-'} first=${first}`);
    let bootOk = false;
    if (WALLPAPER_MODE) {
      // dev vite 可能短暫掛掉（main watchdog 會把 server 帶回來，約 1-2s）→ 載入失敗自動重試。
      // loadLobby 內部吞錯（只 showErr＋return），以 currentLobby===first 判成敗（成功尾端才指派）。
      let okBoot = false;
      for (let i = 0; i < 4 && !okBoot; i++) {
        await loadLobby(first);
        okBoot = currentLobby === first;
        if (!okBoot && i < 3) {
          log(`[wallpaper] 大廳載入失敗（第 ${i + 1}/4 次），5s 後重試`);
          await new Promise((r) => setTimeout(r, 5000));
        }
      }
      bootOk = okBoot;
      if (!okBoot) log('[wallpaper] 大廳載入重試耗盡——維持錯誤列；vite 恢復後可從系統匣重啟桌布');
    } else {
      await loadLobby(first);
      bootOk = currentLobby === first;
    }
    // 桌布 worker：資產「真的」就緒才 show（免開機閃屏／黑桌面）。
    // 失敗時不回報 ready：worker 保持隱藏，watchdog 10 分鐘後重試，而不是把
    // 一張全黑視窗蓋到桌面上（舊版無論成敗都送 ready）。
    if (WALLPAPER_MODE && bootOk) { try { window.ba?.wallpaperStage?.('ready'); } catch {} }
  } else {
    showErr(t('msg.emptyIndex'));
  }
}

// Headless self-test: with PROBE=1 the renderer dumps i18n state to the console
// (main relays [renderer] lines). Must run before CAPTURE_DELAY elapses.
// LAYOUT=1 附加：暴露即時版面數值供多比例量測（charScale/sceneScale/黑邊）。
if (BA_DEBUG.layout) {
  window.__layout = () => {
    const bar = (id) => {
      const el = document.getElementById(id);
      if (!el || el.style.display === 'none') return 0;
      return Math.round(parseFloat(el.style.width || el.style.height || 0));
    };
    let spineBox = null;
    try {
      const b = spine ? spine.getBounds() : null;  // pixi 全域（螢幕像素）包圍盒
      if (b && b.maxX > b.minX && b.maxY > b.minY) {
        spineBox = {
          x: Math.round(b.minX), y: Math.round(b.minY),
          w: Math.round(b.maxX - b.minX), h: Math.round(b.maxY - b.minY),
        };
      }
    } catch {}
    return {
      vw: app.renderer.width, vh: app.renderer.height,
      lobby: currentLobby,
      charScale, sceneScale, cameraTargetY,
      spinePos: spine ? { x: Math.round(spine.x), y: Math.round(spine.y) } : null,
      spineBox,   // 螢幕像素包圍盒（世界包圍盒 × charScale）
      bars: { top: bar('lbTop'), bottom: bar('lbBottom'), left: bar('lbLeft'), right: bar('lbRight') },
    };
  };
}
if (BA_DEBUG.probe) {
  // 可選：PROBE 加 cursorOff=1 預置 ba_cursor=0，驗證游標關閉 class
  if (BA_DEBUG.cursorOff) {
    try { localStorage.setItem('ba_cursor', '0'); } catch {}
  }
  window.__probeRun = async () => {
    // 1) BGM：init 時就應該有 title BGM 在播
    const bgmEarly = !!bgmAudio && !bgmAudio.paused;
    // 2) 設定面板開 → 點 ✕ 關
    toggleSettingsPanel(true);
    await new Promise(r => setTimeout(r, 400));
    document.getElementById('setClose')?.click();
    await new Promise(r => setTimeout(r, 300));
    const panelClosed = !settingsPanel.classList.contains('open');
    // 3) 效果開關存在 + 游標 class 初始狀態
    toggleSettingsPanel(true);
    await new Promise(r => setTimeout(r, 200));
    // 游標即時關閉驗證：取消勾選 → html class 應切換
    const cursorCk2 = document.getElementById('setCursorCk');
    cursorCk2.checked = false;
    cursorCk2.dispatchEvent(new Event('change'));
    await new Promise(r => setTimeout(r, 100));
    const probe = {
      cursorOffAfterToggle: document.documentElement.classList.contains('ba-cursor-off'),
      bgmEarly,
      panelClosed,
      cursorCk: document.getElementById('setCursorCk')?.checked,
      clickfxCk: document.getElementById('setClickFxCk')?.checked,
      // cursorOffClass moved('ba-cursor-off'),
      fxCanvas: !!document.querySelector('.baclickfx, [id*="clickfx" i]'),
      uiLang,
      dictLoaded: !!i18nDict,
      ctlLabels: ['bgm', 'focus', 'post', 'voiceJp'].map(k => `${k}:${ctlText(k)}`).join(', '),
      skipTitle: t('skip.title'),
      skipOk: document.getElementById('skipYes')?.textContent,
      jpOnlyCk: document.getElementById('setJpOnlyCk')?.checked,
      postOn: baPostOn, postCfg: baPostCfgFor(currentLobby)?.ca?.postExposure ?? null,
      krPacks: Object.keys(_assetInfo?.packages ?? {}).filter(k => k.startsWith('voice/KR_')).length,
      krKeep: (() => { let n = 0; if (!_assetInfo?.packages) return -1; for (const g of buildSidebarGroups()) if (groupHasKrVoice(g.core)) n++; return n; })(),
      loadingText: loadingText?.textContent,
      expTitle: document.querySelector('#exportPanel .panel-title')?.childNodes[0]?.textContent?.trim(),
      resWin: document.querySelector('[data-r="win"]')?.textContent,
      voiceCk: document.querySelector('label.ck span[data-i18n="exp.voice"]')?.textContent,
      searchPh: sbSearch.placeholder,
      ctlVoiceLbl: document.getElementById('ctlVoiceLbl')?.textContent,
      settingsBtnTitle: document.getElementById('btnCtlSettings')?.title,
      setLangSegs: document.getElementById('setLangSegs')?.children.length,
      setAssetsStatus: document.getElementById('setAssetsStatus')?.textContent?.slice(0, 80),
      panelVisible: getComputedStyle(settingsPanel).display !== 'none',
      panelClass: settingsPanel.className,
      hasOpen: settingsPanel.classList.contains('open'),
      panelRect: (() => { const r = settingsPanel.getBoundingClientRect(); return `${Math.round(r.width)}x${Math.round(r.height)}@${Math.round(r.left)},${Math.round(r.top)}`; })(),
      langOn: [...setLangSegs.querySelectorAll('button')].map(b => `${b.dataset.lang}:${b.classList.contains('on') ? 1 : 0}`).join(','),
      charName: charNameEl.textContent,
      lobbyCount: ORDER.length,
    };
    console.log('[i18n-probe] ' + JSON.stringify(probe));
  };
}

// ---- 互動探針（PROBE=1&probeInteract=1&lobby=<key>&autostart=1&vignette=0）----
// 驗證抓眼/摸頭/說話/特殊互動的觸發區、時機、動畫、語音、字幕、字體、骨骼驅動。
// 合成 PointerEvent 驅動 app 自身的 onPointerDown/Move/Up 路徑，記錄內部狀態，
// 輸出 [interact-probe] JSON 行（electron console-message 轉發 → runner 收集比對）。
if (BA_DEBUG.probe && BA_DEBUG.probeInteract) {
  window.__probeRun = async () => {
    try {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const trace = [];
    const mark = (ev, extra = {}) => trace.push({ t: +((performance.now() - window.__probeT0) / 1000).toFixed(3), ev, ...extra });
    const emit = (tag, obj) => console.log(`[interact-probe] ${JSON.stringify({ tag, ...obj })}`);
    const fire = (type, x, y, extra = {}) => app.canvas.dispatchEvent(new PointerEvent(type, {
      clientX: x, clientY: y, bubbles: true, pointerId: 7, pointerType: 'mouse', isPrimary: true, ...extra,
    }));
    const quadCenter = (q) => {
      if (!q) return null;
      const xs = q.map((p) => p.x), ys = q.map((p) => p.y);
      return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
    };
    const trackAnim = () => {
      const ts = spine?.state?.tracks ?? [];
      return ts.filter(Boolean).map((t) => t.animation?.name).join('+') || null;
    };
    const boneOf = (name) => spine?.skeleton?.findBone(name);
    // Wait until the game would accept a new OnPress/OnClick: no busy action,
    // no dialog block, and IsIdle(true) (no End clip still running).
    const waitInteractive = async (maxMs = 25000) => {
      const t0 = performance.now();
      while (performance.now() - t0 < maxMs) {
        if (!state.busy && !dialogActive && isIdleForInteraction() && isInteractionAvailable()) return true;
        await sleep(200);
      }
      return false;
    };

    // 等大廳載入＋intro 收斂到 idle（introBlock 鎖互動；最長 45s）
    await sleep(4000);
    // ---- 0b) 開場 hitch 取樣（probeHitch=1）：每幀記 delta 與 track0 動畫，
    //          結束時回報長 frame 與動畫切換點（CH0184 多骨架開場頓挫用）。----
    if (/probeHitch=1/.test(location.hash)) {
      (async () => {
        const rows = [], changes = [];
        let last = performance.now(), lastKey = '';
        const loop = () => {
          const n = performance.now(), dd = n - last; last = n;
          const ts = (window.ba_debug.tracks() || []);
          const key = ts.map(t => t ? t.name + (t.loop ? 'L' : '') : '-').join('+') || 'null';
          rows.push([Math.round(n), +dd.toFixed(1), key]);
          if (key !== lastKey) { changes.push([Math.round(n), lastKey, key, +dd.toFixed(1)]); lastKey = key; }
          requestAnimationFrame(loop);
        };
        requestAnimationFrame(loop);
        await sleep(Number((/hitchMs=(\d+)/.exec(location.hash) || [])[1] || 32000));
        emit('hitch', { changes: changes.slice(0, 60), longs: rows.filter(r => r[1] > 33).slice(0, 80), n: rows.length });
      })();
    }
    // ---- 0) 開場白霧/flash 取樣（probeFlash=1）：非阻塞、從載入初期就開始 ----
    if (/probeFlash=1/.test(location.hash)) {
      (async () => {
        const n = Number((/flashSamples=(\d+)/.exec(location.hash) || [])[1] || 160);
        for (let i = 0; i < n; i++) {
          const fl = window.ba_debug.flash;
          const t = fl.introTime();
          emit('flash', { i, t: t != null ? +t.toFixed(3) : null, alpha: +fl.alphaAt(t).toFixed(3),
                          dom: fl.elOpacity(), blur: fl.blurOn(), blurStr: +fl.blurStrength().toFixed(1),
                          window: +fl.windowEnd().toFixed(2), intro: state.introBlock,
                          anims: trackAnim() });
          await sleep(150);
        }
      })();
    }
    const idleName = resolveIdleClip();
    for (let i = 0; i < 180; i++) {
      if (!state.introBlock && trackAnim() === idleName) break;
      if (i % 12 === 0) emit('wait-idle', { i, introBlock: state.introBlock, anim: trackAnim(), idleName, busy: state.busy });
      await sleep(250);
    }
    window.__probeT0 = performance.now();
    emit('lobby', { lobby: currentLobby, interactionMode, anim: trackAnim(),
      zones: { bodytouch: (BODYTOUCH[currentLobby] || []).length, ik: Object.keys(IKZONES[currentLobby] || {}) },
      scale: spine ? +spine.scale.x.toFixed(4) : null });



    // ---- 1) 說話：bodytouch 中心 down+up → Talk 動畫＋語音＋字幕（字體/語言/氣泡型）----
    const tb = (window.ba_debug?.touchBoxes() || [])[0];
    const talkC = tb ? quadCenter(tb.quad) : { x: innerWidth * 0.5, y: innerHeight * 0.5 };
    mark('talk-down', { at: talkC, zone: window.ba_debug.zoneAt(talkC.x, talkC.y) });
    fire('pointerdown', talkC.x, talkC.y);
    let lastBusy = null;
    const busyPoll = setInterval(() => {
      if (state.busy !== lastBusy) { lastBusy = state.busy; mark('busy', { busy: state.busy }); }
    }, 50);
    await sleep(140);
    fire('pointerup', talkC.x, talkC.y);
    let lastVoice = null, lastSub = null;
    for (let i = 0; i < 90; i++) {           // 9 秒觀察窗
      await sleep(100);
      if (lastVoiceName !== lastVoice) { lastVoice = lastVoiceName; mark('voice', { id: lastVoice, sub: !!subtitleFor(lastVoice) }); }
      if (chatDialog.classList.contains('show') && chatDialog.textContent !== lastSub) {
        lastSub = chatDialog.textContent;
        const cs = getComputedStyle(chatDialog);
        mark('subtitle', { text: (chatDialog.textContent || '').slice(0, 40), lang: chatDialog.dataset.lang, dtype: chatDialog.dataset.dtype, font: cs.fontFamily.split(',')[0], size: cs.fontSize });
      }
      if (i > 40 && !lastVoice && state.busy !== 'talk') break;   // 首個語音事件在動畫 ~1.3s 處，別跟它賽跑
    }
    mark('talk-end', { anim: trackAnim(), busy: state.busy });
    clearInterval(busyPoll);
    emit('talk', { trace: trace.slice() }); trace.length = 0;
    await sleep(2500);

    // ---- 1b) 軀幹拖曳（NGUI 語意）：bodytouch(−90) 蓋過 EyeIK(−100) → 按住拖曳
    //          不啟動抓眼（Touch_Eye 不動），位移 > clickThreshold 後釋放也不說話
    //          （clickNotification→None）。釋放點的位移確保 >10px。
    for (let i = 0; i < 100 && (state.busy || dialogActive); i++) await sleep(250);
    const teLoc0 = window.ba_debug.boneLocal('Touch_Eye');
    const eyeDev = () => {
      const l = window.ba_debug.boneLocal('Touch_Eye');
      const d = (spine && spine.skeleton.findBone('Touch_Eye'))?.data;
      return (l && d) ? +Math.hypot(l.x - d.x, l.y - d.y).toFixed(2) : null;   // parent-local 偏離 rest
    };
    mark('dragtalk-down', { at: talkC, zone: window.ba_debug.zoneAt(talkC.x, talkC.y), eyeLocal: teLoc0 });
    fire('pointerdown', talkC.x, talkC.y);
    for (let i = 1; i <= 6; i++) { fire('pointermove', talkC.x + i * 5, talkC.y - i * 2); await sleep(70); }
    mark('dragtalk-mid', { busy: state.busy, anim: trackAnim(), eyeDev: eyeDev(), ik: window.ba_debug.ikState() });
    fire('pointerup', talkC.x + 30, talkC.y - 12);
    await sleep(700);
    mark('dragtalk-up', { busy: state.busy, anim: trackAnim(), eyeDev: eyeDev() });
    emit('dragtalk', { trace: trace.slice() }); trace.length = 0;
    await sleep(400);

    // ---- 1c) NGUI clickNotification：拖出所有 collider 再拖回原點放開＝不說話 ----
    // ProcessPress 在 current(last) 換物件時就把 clickNotification=None（永久），
    // 之後即使總位移回到 0 也不會 OnClick。
    for (let i = 0; i < 100 && (state.busy || dialogActive); i++) await sleep(250);
    mark('return-down', { at: talkC, zone: window.ba_debug.zoneAt(talkC.x, talkC.y) });
    fire('pointerdown', talkC.x, talkC.y);
    await sleep(90);
    fire('pointermove', talkC.x + 220, talkC.y - 80);
    await sleep(90);
    mark('return-out', { zone: window.ba_debug.zoneAt(talkC.x + 220, talkC.y - 80) });
    fire('pointermove', talkC.x, talkC.y);
    await sleep(90);
    fire('pointerup', talkC.x, talkC.y);
    await sleep(350);
    mark('return-up', { busy: state.busy, anim: trackAnim(), zone: window.ba_debug.zoneAt(talkC.x, talkC.y) });
    emit('clickcases', { trace: trace.slice() }); trace.length = 0;

    // ---- 1d) 長按不動 1.2s 再放開：此版 UICamera 沒有 longPressDelay 欄位/流程，
    //          仍應 OnClick → Talk（只在 probeClickCases=1 時跑，避免每次多9秒語音）。
    if (/probeClickCases=1/.test(location.hash)) {
      for (let i = 0; i < 100 && (state.busy || dialogActive); i++) await sleep(250);
      mark('hold-down', { at: talkC });
      fire('pointerdown', talkC.x, talkC.y);
      await sleep(1200);
      fire('pointerup', talkC.x, talkC.y);
      await sleep(450);
      const t1 = spine?.state?.tracks?.[1];
      mark('hold-up', { busy: state.busy, anim: trackAnim(), session: dialogSession,
                        tt: t1 ? +t1.trackTime.toFixed(2) : null });
      // 對話進行中第二次乾淨點擊：ChatDialog 的 BlockInteraction(true) 還在
      // IsInteractive()=false，遊戲直接忽略；不可重啟／換 clip。session 與
      // track 時間都應延續（若被接受，dialogSession 會 +1、trackTime 會歸零）。
      fire('pointerdown', talkC.x, talkC.y);
      await sleep(60);
      fire('pointerup', talkC.x, talkC.y);
      await sleep(300);
      const t2 = spine?.state?.tracks?.[1];
      mark('hold-second', { busy: state.busy, anim: trackAnim(), session: dialogSession,
                            tt: t2 ? +t2.trackTime.toFixed(2) : null });
      emit('holdtalk', { trace: trace.slice() }); trace.length = 0;
    }

    // ---- 1e) IsIdle(true) 閘門（RVA 0x34D39F0）：End clip 尚未播完時，
    //          OnClick 與 OnPress 都被遊戲直接忽略（不是「中斷並重播」）。
    //          A) LookEnd 播放中點 talk → 不說話
    //          B) LookEnd 播放中按 hairpat → 不啟動 Pat
    //          C) End clip 結束、回到 idle 後點 talk → 正常說話
    if (/probeIdleGuard=1/.test(location.hash)) {
      const waitIdle = async (maxMs = 60000) => {
        const t0 = performance.now();
        while (performance.now() - t0 < maxMs) {
          // 遊戲可接受的完整條件：IsIdle(true) ＋ IsInteractive()（blockList 空）。
          // CoMoveBone 在 End clip 播完後、IK 骨骼回到 OrigLocalPos 前仍持有
          // BlockInteraction(this)；只等 IsIdle 會在緩返窗口內誤判。
          if (!state.busy && !dialogActive && isIdleForInteraction() && isInteractionAvailable()) return true;
          await sleep(120);
        }
        return false;
      };
      const bandPoint = (band, kind) => {
        if (!band?.quad) return null;
        const [p0, p1, p2, p3] = band.quad;
        const ok = (x, y) => { const z = window.ba_debug.zoneAt(x, y); return !!z && z.kind === kind; };
        for (let u = 0.3; u <= 0.9; u += 0.1) for (let v = 0.3; v <= 0.9; v += 0.1) {
          const x = (1-u)*(1-v)*p0.x + u*(1-v)*p1.x + u*v*p2.x + (1-u)*v*p3.x;
          const y = (1-u)*(1-v)*p0.y + u*(1-v)*p1.y + u*v*p2.y + (1-u)*v*p3.y;
          if (ok(x, y)) return { x, y };
        }
        return null;
      };
      const ikg = window.ba_debug?.ikZones();
      const lookPt = bandPoint(ikg?.eye, 'look');
      const patPt = bandPoint(ikg?.hairpat || (ikg?.pat2 || [])[0], 'pat');
      const ready1 = await waitIdle();
      if (!ready1) mark('guard-timeout', { where: 'initial', busy: state.busy, anim: trackAnim() });

      if (lookPt && ready1) {
        fire('pointerdown', lookPt.x, lookPt.y);
        await sleep(350);   // 等 IK 緩到「按壓點」目標
        mark('guard-thr-before', { ik: window.ba_debug.ikState(), anim: trackAnim() });
        // 3px < mouseDragThreshold(4)：NGUI 尚未 dragStarted，OnDrag 不更新
        // screenPos → IK 目標不應隨這 3px 改變（bone 值與 before 相同）。
        fire('pointermove', lookPt.x + 3, lookPt.y);
        await sleep(200);
        mark('guard-thr-small', { ik: window.ba_debug.ikState() });
        // 拖遠一點（眼球會 clamp 在 prefab 矩形角落），放開後 IK 緩返時間
        // 會拉長到超過 LookEnd clip 長度，才能測「End 播完、still returning」窗口。
        fire('pointermove', lookPt.x - 700, lookPt.y - 500);
        await sleep(300);
        mark('guard-look-hold', { busy: state.busy, idle: isIdleForInteraction(),
                                  ik: window.ba_debug.ikState(), anim: trackAnim() });
        fire('pointerup', lookPt.x, lookPt.y);
        await sleep(120);
        mark('guard-endclip', { busy: state.busy, idle: isIdleForInteraction(),
                                ik: window.ba_debug.ikState(), anim: trackAnim() });
        fire('pointerdown', talkC.x, talkC.y);
        await sleep(50);
        fire('pointerup', talkC.x, talkC.y);
        await sleep(120);
        mark('guard-talk-blocked', { busy: state.busy, idle: isIdleForInteraction(), anim: trackAnim() });
        // End clip 已播完（IsIdle true）但骨骼仍在緩返：CoMoveBone 尚未
        // ReturnToIdle/BlockInteraction(false)，遊戲仍會拒絕新的 OnClick。
        const tWin = performance.now();
        while (performance.now() - tWin < 4000 && ikDrag &&
               (state.busy || !isIdleForInteraction())) await sleep(50);
        mark('guard-window-end', { ik: window.ba_debug.ikState(), busy: state.busy,
                                   idle: isIdleForInteraction(), avail: isInteractionAvailable(),
                                   ms: Math.round(performance.now() - tWin) });
        if (ikDrag && !state.busy && isIdleForInteraction()) {
          mark('guard-ik-window', { idle: isIdleForInteraction(), avail: isInteractionAvailable(),
                                    ik: !!ikDrag, anim: trackAnim() });
          fire('pointerdown', talkC.x, talkC.y);
          await sleep(50);
          fire('pointerup', talkC.x, talkC.y);
          await sleep(150);
          mark('guard-ik-talk-blocked', { busy: state.busy, dialog: dialogActive,
                                          idle: isIdleForInteraction(), avail: isInteractionAvailable(),
                                          ik: !!ikDrag, anim: trackAnim() });
        }
      }

      const ready2 = await waitIdle();
      if (!ready2) mark('guard-timeout', { where: 'before-pat', busy: state.busy, anim: trackAnim() });
      if (lookPt && patPt && ready2) {
        fire('pointerdown', lookPt.x, lookPt.y);
        await sleep(500);
        fire('pointerup', lookPt.x, lookPt.y);
        await sleep(120);
        fire('pointerdown', patPt.x, patPt.y);
        await sleep(350);
        mark('guard-pat-blocked', { busy: state.busy, idle: isIdleForInteraction(), anim: trackAnim() });
        fire('pointerup', patPt.x, patPt.y);
        await sleep(300);
      }

      const ready3 = await waitIdle();
      if (!ready3) mark('guard-timeout', { where: 'before-talk', busy: state.busy, anim: trackAnim() });
      if (ready3) {
        fire('pointerdown', talkC.x, talkC.y);
        await sleep(60);
        fire('pointerup', talkC.x, talkC.y);
        await sleep(400);
        mark('guard-talk-ok', { busy: state.busy, idle: isIdleForInteraction(), anim: trackAnim() });
      }
      emit('idleguard', { trace: trace.slice() }); trace.length = 0;
      for (let i = 0; i < 160 && (state.busy || dialogActive); i++) await sleep(250);
    }

    // ---- 2) 摸頭：hairpat 區 down→hold→up，記錄動畫＋Touch_Point 驅動 ----
    // 等前一互動的對話/手勢收尾（BlockInteraction 窗口內 BodyTouch 無效＝遊戲行為）
    await waitInteractive();
    const ikz = window.ba_debug?.ikZones();
    // 所有摸頭帶：hairpat + 每個 pat2（CH0346/47 的 HairPatIK_N 各自對應
    // Pat_01_M 或 Pat2_01_M，prefab 的 SpineClip 已證實）。逐帶各按一次，
    // 取樣帶內且 zoneAt 命中同一 src 的點，避免測到被更高 depth 蓋掉的區。
    const patBands = [];
    if (ikz?.hairpat) patBands.push({ tag: 'hairpat', ...ikz.hairpat });
    (ikz?.pat2 || []).forEach((b, i) => patBands.push({ tag: 'pat2_' + i, ...b }));
    const findBandPoint = (band) => {
      if (!band?.quad) return null;
      const okHere = (x, y) => { const z = window.ba_debug.zoneAt(x, y);
        return z.kind === 'pat' && (!band.src || z.src === band.src); };
      const c = quadCenter(band.quad);
      if (okHere(c.x, c.y)) return c;
      const [p0, p1, p2, p3] = band.quad;
      for (let u = 0.1; u <= 0.9001; u += 0.1) {
        for (let v = 0.1; v <= 0.9001; v += 0.1) {
          const x = (1-u)*(1-v)*p0.x + u*(1-v)*p1.x + u*v*p2.x + (1-u)*v*p3.x;
          const y = (1-u)*(1-v)*p0.y + u*(1-v)*p1.y + u*v*p2.y + (1-u)*v*p3.y;
          if (okHere(x, y)) return { x, y };
        }
      }
      return null;
    };
    const tp = boneOf('Touch_Point');
    const patBone = [];
    for (const band of patBands) {
      const pt = findBandPoint(band);
      mark(band.tag + '-down', { at: pt, src: band.src, expect: { clip: band.clip ?? null, end: band.end ?? null },
        hit: pt ? window.ba_debug.zoneAt(pt.x, pt.y) : null });
      if (!pt) continue;
      fire('pointerdown', pt.x, pt.y);
      for (let i = 0; i < 12; i++) {
        await sleep(100);
        fire('pointermove', pt.x + i * 2, pt.y - i);
        if (tp) patBone.push({ t: +((performance.now() - window.__probeT0) / 1000).toFixed(2), x: +tp.worldX.toFixed(2), y: +tp.worldY.toFixed(2) });
        if (i === 1) mark(band.tag + '-anim', { anim: trackAnim(), busy: state.busy });
      }
      mark(band.tag + '-up', { anim: trackAnim() });
      fire('pointerup', pt.x + 20, pt.y - 10);
      await sleep(120);
      mark(band.tag + '-end-anim', { anim: trackAnim(), busy: state.busy });
      await sleep(2500);
      mark(band.tag + '-settled', { anim: trackAnim(), busy: state.busy });
      // End clip（例：CH0346 PatEnd_01_M 5.33s）完整播完前，遊戲的 IsIdle(false)
      // 會拒絕下一次 OnPress；等真值 idle 再測下一帶。
      await waitInteractive();
    }
    emit('pat', { trace: trace.slice(), bone: patBone, bands: patBands.map(b => ({ tag: b.tag, src: b.src, clip: b.clip, end: b.end })) }); trace.length = 0;

    // ---- 3) 抓眼：eye 區 down→拖曳→up，記錄 Touch_Eye 驅動 vs drag 關鍵影格 ----
    await waitInteractive();
    const eyeQ = ikz?.eye?.quad;
    const eyeC0 = eyeQ ? quadCenter(eyeQ) : { x: innerWidth * 0.5, y: innerHeight * 0.4 };
    const te = boneOf('Touch_Eye');
    // 抓眼取點必須在「臉」上：eye 區幾何中心＝畫面中心，常與 bodytouch 盒重疊
    // （遊戲端 bodytouch −90 在上，壓到就變 Talk）。用 Touch_Eye 骨骼的螢幕位置
    // （真正的眼部）作為按點，跨廳穩健。
    const eyeC = (te && spine) ? spine.toGlobal({ x: te.worldX, y: te.worldY }) : eyeC0;
    const eyeRec = IKZONES[currentLobby]?.eye;
    mark('look-down', { at: eyeC, bone: !!te, zone: window.ba_debug.zoneAt(eyeC.x, eyeC.y),
      expect: eyeRec ? { clip: eyeRec.clip ?? null, end: eyeRec.end ?? null } : null,
      dragKeys: eyeRec ? [eyeRec.drag?.x0, eyeRec.drag?.y0, eyeRec.drag?.x1, eyeRec.drag?.y1] : null });
    fire('pointerdown', eyeC.x, eyeC.y);
    const eyeBone = [];
    const dragPath = [[0.3, 0.3], [0.7, 0.35], [0.5, 0.6], [0.35, 0.45]];
    for (let i = 0; i < dragPath.length * 4; i++) {
      const [fx, fy] = dragPath[Math.floor(i / 4)];
      fire('pointermove', eyeC.x + fx * 60, eyeC.y + fy * 40);
      await sleep(120);
      if (te) eyeBone.push({ t: +((performance.now() - window.__probeT0) / 1000).toFixed(2), x: +te.worldX.toFixed(2), y: +te.worldY.toFixed(2) });
      if (i === 3) mark('look-anim', { anim: trackAnim(), busy: state.busy, eyeFollow: state.busy === 'look', eyeDev: eyeDev() });
    }
    // clamp 角驗證：沿 parent-local (+x,−y) 方向拖到遠超 rect → 目標必為角落
    // (x1, −y1)（y-up local；資料即 x1/y1）。驗證 F3 的座標系/翻轉/clamp 正確。
    let clampLocal = null;
    if (te && te.parent && spine) {
      const p = te.parent;
      // parent local (+x, −y) → world：x' = a·x + c·y、y' = b·x + d·y
      // （spine Matrix2x3 的 a,b 是第一欄、c,d 是第二欄；不能把 a,b 當列用）。
      const dx = p.a * 1 + p.c * -1, dy = p.b * 1 + p.d * -1;
      const n = Math.hypot(dx, dy) || 1;
      const farW = { x: te.worldX + dx / n * 700, y: te.worldY + dy / n * 700 };
      const farS = spine.toGlobal(farW);
      fire('pointermove', farS.x, farS.y);
      await sleep(900);
      clampLocal = window.ba_debug.boneLocal('Touch_Eye');
      mark('look-clamp', { at: { x: +farS.x.toFixed(1), y: +farS.y.toFixed(1) }, local: clampLocal,
        expect: eyeRec ? { x: eyeRec.drag.x1, y: -eyeRec.drag.y1 } : null,
        ik: window.ba_debug.ikState() });
    }
    mark('look-up', {});
    fire('pointerup', eyeC.x, eyeC.y);
    await sleep(120);
    mark('look-end-anim', { anim: trackAnim(), busy: state.busy });
    await sleep(1800);
    mark('look-settled', { anim: trackAnim(), busy: state.busy, eyeDev: eyeDev() });
    emit('look', { trace: trace.slice(), bone: eyeBone }); trace.length = 0;

    // ---- 4) 特殊互動（若有）：臉區按住 → 對應手勢 ----
    if (interactionMode) {
      await waitInteractive();
      const spKey = { pinch: 'pinch', touch: 'touch', handfollow: 'hand' }[interactionMode];
      const spQ = (ikz?.[spKey] || {}).quad;
      const faceC = spQ ? quadCenter(spQ) : { x: innerWidth * 0.5, y: innerHeight * 0.45 };
      const spRec = (IKZONES[currentLobby] || {})[spKey] || null;
      mark('special-zone', { quad: !!spQ });
      mark('special-down', { mode: interactionMode, at: faceC,
        expect: spRec ? { clip: spRec.clip ?? null, end: spRec.end ?? null } : null,
        hit: spQ ? window.ba_debug.zoneAt(faceC.x, faceC.y) : null });
      fire('pointerdown', faceC.x, faceC.y);
      const spBone = [];
      for (let i = 0; i < 14; i++) {
        await sleep(100);
        fire('pointermove', faceC.x + Math.sin(i / 3) * 40, faceC.y + i * 1.5);
        if (i === 1) mark('special-anim', { anim: trackAnim(), busy: state.busy, mode: state.busy });
        const hb = handFollowBone || boneOf('Touch_Point');
        if (hb) spBone.push({ t: +((performance.now() - window.__probeT0) / 1000).toFixed(2), x: +hb.worldX.toFixed(2), y: +hb.worldY.toFixed(2) });
      }
      fire('pointerup', faceC.x, faceC.y + 20);
      await sleep(120);
      mark('special-end-anim', { anim: trackAnim(), busy: state.busy });
      await sleep(2000);
      mark('special-settled', { anim: trackAnim(), busy: state.busy });
      emit('special', { trace: trace.slice(), bone: spBone }); trace.length = 0;
    }

    // ---- BaseRandom 待機點綴（pool 真值；probeBaseRandom=1 ＆ brManual=1 時
    //      由此處才開始排程，避免前面的固定段落被隨機擋輸入干擾）----
    if (/probeBaseRandom=1/.test(location.hash)) {
      if (!baseRandomJobs.length) window.ba_debug.startBaseRandom();
      const waitMs = Number((/brWaitMs=(\d+)/.exec(location.hash) || [])[1] || 90000);
      const t0 = performance.now();
      let sawBlock = null, sawNonBlock = null;
      while (performance.now() - t0 < waitMs) {
        const log = window.ba_debug.baseRandomLog();
        if (!sawNonBlock) {
          const e = log.find(x => x.ev === 'play' && !x.block);
          if (e) { sawNonBlock = e; mark('br-nonblock-play', { name: e.name, track: e.track, idle: isIdleForInteraction(), avail: isInteractionAvailable() }); }
        }
        if (!sawBlock) {
          const e = log.find(x => x.ev === 'play' && x.block);
          if (e) {
            sawBlock = e;
            mark('br-block-play', { name: e.name, track: e.track, idle: isIdleForInteraction(), avail: isInteractionAvailable() });
            fire('pointerdown', talkC.x, talkC.y);
            await sleep(50);
            fire('pointerup', talkC.x, talkC.y);
            await sleep(150);
            mark('br-block-talk', { busy: state.busy, dialog: dialogActive, idle: isIdleForInteraction(), avail: isInteractionAvailable() });
            break;
          }
        }
        await sleep(150);
      }
      if (!sawBlock) mark('br-no-block', { waitMs, jobs: window.ba_debug.baseRandom() });
      if (sawBlock) {
        const t1 = performance.now();
        while (performance.now() - t1 < 30000 && (!isInteractionAvailable() || !isIdleForInteraction() || state.busy || dialogActive)) await sleep(150);
        mark('br-unblocked', { idle: isIdleForInteraction(), avail: isInteractionAvailable(), log: window.ba_debug.baseRandomLog().slice(-4) });
        fire('pointerdown', talkC.x, talkC.y);
        await sleep(60);
        fire('pointerup', talkC.x, talkC.y);
        await sleep(400);
        mark('br-after-talk', { busy: state.busy, dialog: dialogActive, anim: trackAnim() });
      }
      emit('baserandom', { trace: trace.slice() }); trace.length = 0;
      for (let i = 0; i < 200 && (state.busy || dialogActive); i++) await sleep(250);
    }

    emit('done', { lobby: currentLobby, steps: trace.length });
    } catch (e) {
      console.log('[interact-probe] ' + JSON.stringify({ tag: 'error', err: String(e?.message || e), stack: (e?.stack || '').split('\n').slice(1, 3).join(' | ') }));
    }
  };
}

// ---- beam 覆蓋探針（PROBE=1&probeBeam=1&lobby=<key>&autostart=1&vignette=0）----
// 量 toplight beam（light_BG3/light_BG4）的世界覆蓋足跡隨 timeline 的變化：
// 重建確定性序列（Start_Idle_01 → Idle_01，固定 dt=1/30），每 4s 取樣
//   1) beam mesh 世界頂點 → 螢幕多邊形（spine.toGlobal）
//   2) floor/piano 槽頂點被 beam 多邊形覆蓋比例（資料層涵蓋）
//   3) beam 覆蓋/未覆蓋頂點處的畫面像素均值（渲染層貢獻）——gl.readPixels 直讀
//     兩段式管線的 sRGB 編碼輸出（app.render() 後的 drawing buffer）
// 輸出 [interact-probe] JSON 行（沿用 runner 轉發）；capture 標記由 runner 存 PNG。
if (BA_DEBUG.probe && BA_DEBUG.probeBeam) {
  window.__probeBeamRun = async () => {
    const emit = (tag, obj) => console.log(`[interact-probe] ${JSON.stringify({ tag, ...obj })}`);
    try {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const idleName = resolveIdleClip();
      await sleep(4000);
      let waited = 0;
      for (let i = 0; i < 600; i++) {   // 載入影片 >55s 屬正常：等 intro 收斂到 idle（最長 150s）
        if (spine && !state.introBlock && spine.state.tracks?.[0]?.animation?.name === idleName) break;
        if (i % 20 === 0) emit('wait', { i, hasSpine: !!spine, introBlock: state.introBlock, anim: spine?.state?.tracks?.[0]?.animation?.name || null });
        await sleep(250); waited += 250;
      }
      if (!spine) return emit('done', { err: 'no spine' });
      emit('ready', { waitedMs: waited, idleName, lobby: currentLobby });
      // 上報 app 自身的 world→screen 變換（GT 框架對位用：screen = a×world + t）
      try {
        const wt = spine.worldTransform;
        emit('view', { a: +wt.a.toFixed(6), d: +wt.d.toFixed(6), tx: +wt.tx.toFixed(2), ty: +wt.ty.toFixed(2) });
      } catch {}

      // 凍結自動驅動，改固定步長手動推進（確定性；Spine.from 的 autoUpdate 用 Ticker.shared）
      const prevAuto = spine.autoUpdate;
      spine.autoUpdate = false;
      clearTimers();                       // 停掉自主互動計時器，避免採樣中插入互動動畫
      const st = spine.state;
      const startName = resolveStartClip();
      // 重建確定性序列：setup pose 起播 Start_Idle_01 → Idle_01 loop（與遊戲同鏈）
      spine.skeleton.setToSetupPose();
      st.clearTracks();
      if (startName) st.setAnimation(0, startName, false);
      st.addAnimation(0, idleName, true, 0);
      // setToSetupPose 會救回 hdrOnly 移除的附件——隔離實驗須在重建後重套
      const onlyRe = /(?:[&?#])hdrOnly=([^&\s]+)/.exec(location.hash + location.search)?.[1];
      if (onlyRe) {
        const re = new RegExp(onlyRe, 'i');
        for (const slot of spine.skeleton.slots) {
          if (/light|flare/i.test(slot.data.name) && !re.test(slot.data.name)) {
            try { slot.setAttachment(null); } catch {}
          }
        }
      }
      for (let tr = 1; tr <= 5; tr++) st.setEmptyAnimation(tr, 0);   // 互動軌淨空
      st.update(0);

      const world = new Float32Array(4096);
      const toScreen = (slotName) => {
        const slot = spine.skeleton.findSlot(slotName);
        const att = slot?.getAttachment();
        if (!att || !att.computeWorldVertices) return null;
        const n = att.worldVerticesLength;
        if (n > world.length) return null;
        att.computeWorldVertices(slot, 0, n, world, 0, 2);
        const pts = [];
        for (let i = 0; i < n; i += 2) {
          const g = spine.toGlobal({ x: world[i], y: world[i+1] });
          pts.push({ x: g.x, y: g.y });
        }
        return { n: pts.length, pts, att: att.name };
      };
      const inPoly = (p, poly) => {
        let inside = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const xi = poly[i].x, yi = poly[i].y, xj = poly[j].x, yj = poly[j].y;
          if (((yi > p.y) !== (yj > p.y)) && (p.x < (xj - xi) * (p.y - yi) / (yj - yi) + xi)) inside = !inside;
        }
        return inside;
      };
      const bboxOf = (pts) => {
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
        return { x0: +x0.toFixed(1), x1: +x1.toFixed(1), y0: +y0.toFixed(1), y1: +y1.toFixed(1) };
      };
      // 像素取樣：readPixels 直讀編碼後輸出（bottom-up → y 翻轉），頂點處 5×5 均值
      const gl2 = app.canvas.getContext('webgl2');
      let px = null, pw = 0, ph = 0, pScale = 1;
      const grabFrame = () => {
        app.render();
        pw = gl2.drawingBufferWidth; ph = gl2.drawingBufferHeight;
        pScale = pw / window.innerWidth;
        px = new Uint8Array(pw * ph * 4);
        gl2.readPixels(0, 0, pw, ph, gl2.RGBA, gl2.UNSIGNED_BYTE, px);
      };
      const sampleAt = (sx, sy) => {   // 螢幕 CSS 座標 → 5×5 均值 [r,g,b]
        const cx = Math.round(sx * pScale), cy = ph - 1 - Math.round(sy * pScale);
        let r = 0, g = 0, b = 0, n = 0;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const x = cx + dx, y = cy + dy;
          if (x < 0 || y < 0 || x >= pw || y >= ph) continue;
          const o = (y * pw + x) * 4;
          r += px[o]; g += px[o+1]; b += px[o+2]; n++;
        }
        return n ? [r/n, g/n, b/n] : null;
      };
      const regionStats = (target, beam) => {
        if (!target || !beam) return null;
        let hit = 0;
        const cov = [], unc = [];
        for (const p of target.pts) {
          const s = sampleAt(p.x, p.y);
          if (!s) continue;
          if (inPoly(p, beam.pts)) { hit++; cov.push(s); } else { unc.push(s); }
        }
        const mean = (arr) => arr.length ? [0,1,2].map(k => +(arr.reduce((a,s)=>a+s[k],0)/arr.length).toFixed(1)) : null;
        return { verts: target.n, covFrac: +(hit/target.pts.length).toFixed(3),
          covRGB: mean(cov), uncRGB: mean(unc), nCov: cov.length, nUnc: unc.length };
      };

      const DT = 1/30, STEP4 = Math.round(4/DT);
      const introDur = (spine.skeleton.data.findAnimation(startName || '')?.duration) || 12.833;
      const totalDur = introDur + (spine.skeleton.data.findAnimation(idleName)?.duration || 40);
      const anchors = [];
      const stepS = Number(/(?:[&?#])beamStep=(\d+)/.exec(location.hash + location.search)?.[1]) || 4;
      for (let s = Math.round(stepS/DT); s * DT <= totalDur; s += Math.round(stepS/DT)) anchors.push(s);
      anchors.push(Math.round(35/DT));   // 任務錨點
      anchors.push(Math.round(totalDur/DT));
      anchors.sort((a,b) => a-b);
      let ai = 0;
      const introStart = performance.now();
      for (let s = 1; s <= anchors[anchors.length-1]; s++) {
        spine.update(DT);
        if (s !== anchors[ai]) continue;
        ai++;
        const T = +(s * DT).toFixed(3);
        // 首個錨點：dump 所有非 normal 槽（additive 等）的螢幕足跡與顏色（找光斑歸屬用）
        if (ai === 1) {
          const world2 = new Float32Array(4096);
          const additive = [];
          for (const slot of spine.skeleton.slots) {
            if (slot.data.blendMode === 0) continue;
            const att = slot.getAttachment();
            if (!att || !att.computeWorldVertices) continue;
            const n = att.worldVerticesLength;
            if (n > world2.length) continue;
            att.computeWorldVertices(slot, 0, n, world2, 0, 2);
            let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
            for (let i = 0; i < n; i += 2) {
              const g = spine.toGlobal({ x: world2[i], y: world2[i+1] });
              x0 = Math.min(x0, g.x); x1 = Math.max(x1, g.x);
              y0 = Math.min(y0, g.y); y1 = Math.max(y1, g.y);
            }
            const ac = att.color;
            additive.push({ slot: slot.data.name, bm: slot.data.blendMode,
              a: +slot.color.a.toFixed(2), attA: ac ? +ac.a.toFixed(2) : null,
              bbox: [Math.round(x0), Math.round(y0), Math.round(x1), Math.round(y1)] });
          }
          emit('slots', { slots: additive });
        }
        // 最後錨點（idle 末）：同款 additive 槽 dump——idle 期光覆蓋（逐廳渲染模式規則用）
        if (ai === anchors.length) {
          const world3 = new Float32Array(4096);
          const additiveIdle = [];
          for (const slot of spine.skeleton.slots) {
            if (slot.data.blendMode === 0) continue;
            const att = slot.getAttachment();
            if (!att || !att.computeWorldVertices) continue;
            const n = att.worldVerticesLength;
            if (n > world3.length) continue;
            att.computeWorldVertices(slot, 0, n, world3, 0, 2);
            let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
            for (let i = 0; i < n; i += 2) {
              const g = spine.toGlobal({ x: world3[i], y: world3[i+1] });
              x0 = Math.min(x0, g.x); x1 = Math.max(x1, g.x);
              y0 = Math.min(y0, g.y); y1 = Math.max(y1, g.y);
            }
            const ac = att.color;
            additiveIdle.push({ slot: slot.data.name, bm: slot.data.blendMode,
              a: +slot.color.a.toFixed(2), attA: ac ? +ac.a.toFixed(2) : null,
              bbox: [Math.round(x0), Math.round(y0), Math.round(x1), Math.round(y1)] });
          }
          emit('slotsIdle', { slots: additiveIdle });
        }
        const phase = T < introDur ? `intro ${T.toFixed(1)}` : `idle ${(T - introDur).toFixed(1)}`;
        const beam = toScreen('light_BG3');
        const floor = toScreen('floor');
        const piano = toScreen('piano');
        const b5 = spine.skeleton.findBone('light_BG5');
        const slot = spine.skeleton.findSlot('light_BG3');
        grabFrame();
        const fs = regionStats(floor, beam);
        const ps = regionStats(piano, beam);
        // Light_00/Light_01（角色上方 additive 槽）：頂點處畫面亮度＝它們的實際貢獻
        const lightVerts = (name) => {
          const lp = toScreen(name);
          if (!lp) return null;
          const samples = [];
          const step = Math.max(1, Math.floor(lp.pts.length / 12));
          for (let i = 0; i < lp.pts.length; i += step) {
            const s2 = sampleAt(lp.pts[i].x, lp.pts[i].y);
            if (s2) samples.push(s2);
          }
          const mean = samples.length ? [0,1,2].map(k => +(samples.reduce((a,s3)=>a+s3[k],0)/samples.length).toFixed(1)) : null;
          return { n: lp.n, bbox: bboxOf(lp.pts), vertRGB: mean, nS: samples.length };
        };
        const rec = { tag: 'sample', t: T, phase,
          beamBone: b5 ? { rot: +b5.getWorldRotationX().toFixed(2), x: +b5.worldX.toFixed(0), y: +b5.worldY.toFixed(0) } : null,
          slotA: slot ? +slot.color.a.toFixed(3) : null,
          beamBbox: beam ? bboxOf(beam.pts) : null,
          floor: fs, piano: ps,
          Light_00: lightVerts('Light_00'), Light_01: lightVerts('Light_01'),
          skirt: (() => { const sp = toScreen('skirt_02'); return sp ? { n: sp.n, bbox: bboxOf(sp.pts),
            mean: (() => { const ss = sp.pts.map(p => sampleAt(p.x, p.y)).filter(Boolean);
              return ss.length ? [0,1,2].map(k => +(ss.reduce((a,s3)=>a+s3[k],0)/ss.length).toFixed(1)) : null; })() } : null; })() };
        emit('sample', rec);
        // dumpMesh=1：在 t35 錨點 dump 全槽 mesh（CPU 黃金模型輸入——同姿勢零混淆，
        // 隔離「柵格化/混合/紋理語義」與 runtime 差異）
        if (/(?:[&?#])dumpMesh=1/.test(location.hash + location.search) && Math.abs(T - 35) < 0.2) {
          const f32b64 = (arr) => { const u8 = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength); let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
          const dump = [];
          const wt = spine.worldTransform;   // spine 容器全鏈 transform（charScale/位移）
          const mtx = [wt.a, wt.b, wt.c, wt.d, wt.tx, wt.ty];
          for (const sl of spine.skeleton.slots) {
            const att = sl.getAttachment();
            if (!att || !att.computeWorldVertices) continue;
            let n = 0;
            try { n = att.worldVerticesLength; } catch {}
            if (!n || n > 8192) continue;
            const wv = new Float32Array(n);
            try { att.computeWorldVertices(sl, 0, n, wv, 0, 2); } catch { continue; }
            for (let vi = 0; vi < n; vi += 2) {
              const x = wv[vi], y = wv[vi + 1];
              wv[vi] = wt.a * x + wt.c * y + wt.tx;
              wv[vi + 1] = wt.b * x + wt.d * y + wt.ty;
            }
            const uvs = att.uvs ? Float32Array.from(att.uvs.slice(0, n)) : null;
            if (!uvs) continue;
            const region = att.region || {};
            const page = region.page?.name || region.texture?._source?.label || null;
            dump.push({
              slot: sl.data.name, i: sl.data.index, bm: sl.data.blendMode,
              att: att.name, type: att.constructor.name, page,
              nTri: (n / 2) | 0,
              wv: f32b64(wv), uvs: f32b64(uvs),
              tris: att.triangles ? f32b64(new Uint16Array(att.triangles)) : null,
              sc: [sl.color.r, sl.color.g, sl.color.b, sl.color.a].map((v) => +v.toFixed(4)),
              ac: att.color ? [att.color.r, att.color.g, att.color.b, att.color.a].map((v) => +v.toFixed(4)) : [1, 1, 1, 1],
            });
          }
          for (let k = 0; k < dump.length; k += 12) {
            emit('meshdump', { t: T, chunk: k / 12, total: Math.ceil(dump.length / 12), mtx, slots: dump.slice(k, k + 12) });
          }
          emit('meshdumpDone', { t: T, slots: dump.length, mtx });
        }
        // 採樣後凍結姿勢存證幀（runner capturePage）；之後繼續推進
        emit('capture', { t: T, file: `beam_t${String(Math.round(T)).padStart(2,'0')}` });
        await sleep(450);
        px = null;
      }
      spine.autoUpdate = prevAuto;
      emit('done', { lobby: currentLobby, wallMs: Math.round(performance.now() - introStart) });
    } catch (e) {
      console.log('[interact-probe] ' + JSON.stringify({ tag: 'error', err: String(e?.message || e), stack: (e?.stack || '').split('\n').slice(1, 3).join(' | ') }));
    }
  };
}

// ---- 大廳 Unity 粒子層重建（lobby_particles.json；Hanako 先行）----------------
// 遊戲大廳 = spine（場景+角色+水效靜態層）+ Unity ParticleSystem 層（來源
// ui-uilobbyelement-_mxload-prefabs bundle 的 lobby prefab；Hanako 原始 15 個
// ParticleSystem：Star_01-04 四芒星閃爍 ×7、boke 前景散景 ×4、dust 灰塵 ×2、
// FX/intro_fx_3 無材質引用不重建。Star 家族曾依用戶裁定封鎖、2026-10-26 核可
// 解禁——現在與其他粒子統一由實驗性設定（ba_particles，預設關閉）管理。
// 參數由 bundle typetree dump，資料驅動：
// assets/data/lobby_particles.json[lobbyKey].systems[]。座標為 prefab 骨架
// local 累積（Unity 米制、與 spine ×0.01 後同空間），掛 spine child 繼承
// 相機/縮放變換；y 以 spine child 實測方向（遊戲截圖對位校準）。
let LOBBY_PARTICLES = {};   // lobbyKey -> { systems: [...] }
// activation 窗（activation_windows.json，derive_activation_windows.py 產出）：
// lobbyKey -> { path_id -> [[t0,t1],…] }。t1=1e9 表開到 ∞；無條目=常駐。
// 資料源＝Recorded m_IsActive 曲線（kayoko boke_start [0,4]／boke_ing [4,∞) 交叉）
// ＋control track 開窗（hanako intro_fx_3 [0,4]）。t 以 intro flash 時鐘近似
// （Glow 曲線與 Recorded 同一 director 時間軸）；flash 結束/skip 後 t=∞——
// 「clip 末保持最後值」的遊戲語意（recorded 不回滾）。
let ACTIVATION_WINDOWS = {};
let particleLayer = null;   // Spine 的 child；裝各系統的 Container（前景，z≥0）
let particleBehind = null; // spine 的前一個 sibling；z<0 的系統（透明佇列 back-to-front：
                           // 遊戲裡 z<0 的粒子排序在角色後→被角色蓋住。airi boke_R_3(4)
                           // z=−0.9m 壓在 Airi 裙子上＝遊戲看不到的原因，2026-10-25）
let particleSystems = [];   // { def, container, parts:[{sp, age, life, vx, vy, spin}], emitT }
let particleTickerFn = null;
// prefab 粒子資料是 Unity 米制（SkeletonData scale 0.01 後）；pixi spine 的 local
// 單位是 spine 編輯單位（.skel 原始座標，fitScene charScale=vw/2800 證實未套 0.01）
// →米制 ×100＝編輯單位。
const PARTICLE_M2E = 100;
// Local 模式粒子的尺寸/發射盒額外乘數＝400。語意已由夜班工單 2 以 libunity.so
// 反彙編釘死（FORMULA.md 公式 1）：kLocal=×|自身 localScale|、kHierarchy=×|lossy|；
// 大廳 prefab 之上存在場景父層縮放 S*=0.0025——kHierarchy 的 lossy 含 S* 自相消
// （×100 不變）、kLocal 的自身 scale 不含（編輯px 係數=1/S*=400）。400 從「boke
// 家族校準值」升格為全量 kLocal 規則（2026-10-26）：全庫 323 顆 kLocal 系統
// selfScale 全=1、fullNet∈{1,0.01}——與舊啟發式（netScale==0.01 && selfScale==1）
// 在現有庫等價（視覺零變化），但對未來新角色自動正確。
const PSLOCAL_DEFAULT = 400;

// 材質 path_id → 貼圖資產名（assets/particles/{lobbyKey}/<name>.png）。
// 貼圖抽自遊戲共用特效材質的 _MainTex；對應關係以材質 dump 為準。
const PARTICLE_TEX_BY_MAT = {
  '-9196344600820910457': 'star_a',
  '-4667760338569166115': 'star_b',
  '-7072478924192317810': 'boke_a',
  '-6724683030127153740': 'boke_b',
  '5832294079426220345': 'dust',
};

// 程式生成佔位貼圖：真貼圖抽檔到位前的開發驗證用（星＝四芒星芒、圓＝軟邊散景）。
function makePlaceholderTex(name) {
  const S = 128;
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const c = cv.getContext('2d');
  if (name.startsWith('star')) {
    const g = c.createRadialGradient(S/2, S/2, 0, S/2, S/2, S/2);
    g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.25, 'rgba(255,255,255,0.35)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, S, S);
    c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 3; c.lineCap = 'round';
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      c.beginPath(); c.moveTo(S/2, S/2); c.lineTo(S/2 + dx*S*0.46, S/2 + dy*S*0.46); c.stroke();
    }
  } else {
    const g = c.createRadialGradient(S/2, S/2, 0, S/2, S/2, S/2);
    g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(0.6, 'rgba(255,255,255,0.22)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, S, S);
  }
  const t = Texture.from(cv);
  t.source.label = 'lobby-particle-placeholder-' + name;
  return t;
}

function particleTex(lobbyKey, texName, matColor) {
  // DSFX/FX_SHADER_Additive_0 的 _Color HDR 倍率：**均勻色（r=g=b，全庫慣例）
  // 不烘焙**——改由 spawnParticle 疊加繪製（audit #4：烘進 8-bit 會 clip 在 1.0，
  // dust ×4 變硬白點＋加法亮度剩 ×1）。非均勻色才烘焙（罕見 fallback）。
  const uniform = matColor && matColor[0] === matColor[1] && matColor[1] === matColor[2];
  const cKey = (!uniform && matColor && (matColor[0] !== 1 || matColor[1] !== 1 || matColor[2] !== 1))
    ? `${texName}@${matColor.join(',')}` : texName;
  const key = `${lobbyKey}/${cKey}`;
  if (!particleTexCache[key]) {
    // 貼圖解析順序：assets/particles/common/<tex>.png（2026-10-24 批次 dump，
    // 材質名命名，全廳共用）→ assets/particles/<lobby>/<tex>.png（舊 per-lobby
    // 慣例，Hanako 的 star_a/boke_a 等）→ 佔位貼圖（開發期）。
    const urls = [assetUrl(`assets/particles/common/${texName}.png`),
                  assetUrl(`assets/particles/${lobbyKey}/${texName}.png`)];
    particleTexUrl[key] = urls[0];
    particleTexCache[key] = Assets.load(urls[0])
      .catch(() => Assets.load(urls[1]))
      .then((t) => {
        if (uniform || !matColor || (matColor[0] === 1 && matColor[1] === 1 && matColor[2] === 1)) return t;
        try {
          const cv = document.createElement('canvas');
          cv.width = t.width; cv.height = t.height;
          const cx = cv.getContext('2d');
          cx.drawImage(t.source.resource, 0, 0);
          const id = cx.getImageData(0, 0, cv.width, cv.height);
          for (let i = 0; i < id.data.length; i += 4) {
            id.data[i] = Math.min(255, id.data[i] * matColor[0]);
            id.data[i + 1] = Math.min(255, id.data[i + 1] * matColor[1]);
            id.data[i + 2] = Math.min(255, id.data[i + 2] * matColor[2]);
          }
          cx.putImageData(id, 0, 0);
          const t2 = Texture.from(cv);
          t2.source.label = 'lobby-particle-hdr-' + cKey;
          return t2;
        } catch (e) { log('[particles] _Color 烘焙失敗: ' + e.message); return t; }
      })
      .then((t) => (particleTexCache[key] = t))
      .catch(() => (particleTexCache[key] = makePlaceholderTex(texName)));
    return null;   // 首幀未就緒，下一幀起用
  }
  const v = particleTexCache[key];
  return v && typeof v.then === 'function' ? null : v || null;
}
// UVModule 貼圖集幀貼圖（audit #1）：base 貼圖切 grid 幀（row-major）。
const particleFrameTexCache = new Map();
function frameTexture(sys, fi) {
  const base = particleTex(sys.pKey, sys.texName, sys.def.matColor);
  if (!base) return null;
  const key = `${sys.pKey}/${sys.texName}@f${fi}`;
  let ft = particleFrameTexCache.get(key);
  if (!ft) {
    const tx = sys.def.uvTiles[0], ty = sys.def.uvTiles[1];
    const fw = base.width / tx, fh = base.height / ty;
    const col = fi % tx, row = Math.floor(fi / tx);
    ft = new Texture({ source: base.source, frame: new Rectangle(col * fw, row * fh, fw, fh) });
    particleFrameTexCache.set(key, ft);
  }
  return ft;
}
const particleTexCache = {};
const particleTexUrl = {};   // key → URL（Assets.unload 用；釋放時需要原 URL）

// Unity MinMaxCurve 常數取樣（支援 scalar / two-constants / curve with keys /
// two-curves——state 2：兩條曲線以隨數插值，Evaluate: Lerp(min,max,rnd)）
function mmcAt(mm, t, rng) {
  if (!mm) return 1;
  if (mm.mode === 'scalar' || mm.mode === 'constant') return mm.v ?? 1;
  if (mm.mode === 'two-constants') return mm.min + (mm.max - mm.min) * rng();
  const curveAt = (keys, s) => {
    const k = keys || [];
    if (!k.length) return s;
    if (t <= k[0].t) return k[0].v * s;
    for (let i = 1; i < k.length; i++) {
      if (t <= k[i].t) {
        const a = k[i-1], b = k[i];
        const u = (t - a.t) / Math.max(1e-6, b.t - a.t);
        // 線性近似 Unity 貝茲（斜率只在端點顯著，視覺差可忽略）
        return (a.v + (b.v - a.v) * u) * s;
      }
    }
    return k[k.length-1].v * s;
  };
  if (mm.mode === 'two-curves') {
    const s = mm.mul ?? 1;
    const mn = curveAt(mm.min, 1), mx = curveAt(mm.max, 1);
    return (mn + (mx - mn) * rng()) * s;
  }
  if (mm.mode === 'curve') return curveAt(mm.keys, mm.mul ?? 1);
  return 1;
}
function gradAlphaAt(grad, t) {
  if (!grad) return 1;
  const ks = grad.alpha || [];
  if (!ks.length) return 1;
  if (t <= ks[0].t) return ks[0].a;
  for (let i = 1; i < ks.length; i++) {
    if (t <= ks[i].t) {
      const a = ks[i-1], b = ks[i];
      const u = (t - a.t) / Math.max(1e-6, b.t - a.t);
      return a.a + (b.a - a.a) * u;
    }
  }
  return ks[ks.length-1].a;
}
function rgbTint(rgb) {
  return (Math.round(Math.max(0, Math.min(1, rgb[0])) * 255) << 16) |
         (Math.round(Math.max(0, Math.min(1, rgb[1])) * 255) << 8) |
          Math.round(Math.max(0, Math.min(1, rgb[2])) * 255);
}
function gradRgbAt(grad, t, fallback) {
  const ks = grad?.rgb || [];
  if (ks.length < 2) return fallback;
  for (let i = 1; i < ks.length; i++) {
    if (t <= ks[i].t) {
      const a = ks[i-1], b = ks[i];
      const u = (t - a.t) / Math.max(1e-6, b.t - a.t);
      return [0,1,2].map((j) => a.rgb[j] + (b.rgb[j] - a.rgb[j]) * u);
    }
  }
  return ks[ks.length-1].rgb;
}
// colorOverLifetime 的 MinMaxGradient 語意（state 3=TwoGradients）：每顆粒子以出生時
// 固定的隨數 u 在 min/max 兩條梯度間插值（ParticleSystemStructs.cs Evaluate：
// Lerp(min.Evaluate(t), max.Evaluate(t), rnd)）。boke 的 max＝雙閃爍、min＝單長閃＋回光；
// dust 的 max＝單閃、min＝三連閃——per-particle 插值＝遊戲的有機明滅（2026-10-25 修：
// 舊版只讀 max＝全部粒子同一節奏的機械感）。
function colAlphaAt(col, t, u) {
  if (!col || col.mode === 'scalar' || col.mode === 'constant') return 1;
  if (col.mode === 'two-gradients' && col.min) {
    const mn = gradAlphaAt(col.min, t), mx = gradAlphaAt(col.max, t);
    return mn + (mx - mn) * u;
  }
  return gradAlphaAt(col.max, t);
}
function colRgbAt(col, t, u, fallback) {
  if (!col || col.mode === 'scalar' || col.mode === 'constant') return fallback;
  if (col.mode === 'two-gradients' && col.min) {
    const mn = gradRgbAt(col.min, t, fallback), mx = gradRgbAt(col.max, t, fallback);
    return [0,1,2].map((j) => mn[j] + (mx[j] - mn[j]) * u);
  }
  return gradRgbAt(col.max, t, fallback);
}

function teardownLobbyParticles() {
  if (particleTickerFn) { app.ticker.remove(particleTickerFn); particleTickerFn = null; }
  if (particleBehind) { try { particleBehind.destroy({ children: true }); } catch {} particleBehind = null; }
  if (particleLayer) { particleLayer.destroy({ children: true }); particleLayer = null; }
  particleSystems = [];
  destroyLobbyWater();
  // 粒子貼圖是 per-lobby 快取的，換大廳不清就會一直累積（Assets 快取 + GPU
  // 貼圖兩份）；只清「不是目前大廳」的鍵。必須走 Assets.unload（只 destroy
  // texture 的話 Assets 的 URL 快取還留著已銷毀的貼圖，下次進同一大廳會壞）。
  try {
    for (const key of Object.keys(particleTexCache)) {
      const bases = [currentLobby.toLowerCase()];
      {
        let b = bases[0];
        for (;;) {
          let nx = null;
          for (const suf of ['_gl', '_teen', '_multi', '_home']) {
            if (b.endsWith(suf) && b.length > suf.length) { nx = b.slice(0, -suf.length); break; }
          }
          if (!nx) break;
          bases.push(nx); b = nx;
        }
      }
      if (bases.some((bx) => key.startsWith(bx + '/'))) continue;
      if (particleTexCache[key] && typeof particleTexCache[key].then === 'function') continue;
      const url = particleTexUrl[key];
      delete particleTexCache[key];
      delete particleTexUrl[key];
      if (url && typeof Assets.unload === 'function') {
        Promise.resolve(Assets.unload(url)).catch(() => {});
      }
    }
  } catch {}
}

// __particleDebug：全部粒子系統的螢幕位置（實機對位仲裁用——與遊戲錄影的
// 閃爍事件比對，定案 pFrame 與 Star 家族歸屬）。
window.__particleDebug = () => {
  const out = { stars: [], others: [], iw: window.innerWidth, ih: window.innerHeight };
  try {
    const gp = (o) => { const p = o.getGlobalPosition(); return [+p.x.toFixed(1), +p.y.toFixed(1)]; };
    out.spineOrigin = spine ? gp(spine) : null;
    const b = spine && spine.skeleton ? spine.skeleton.findBone('All_Layer') : null;
    if (b) {
      const tmp = new Container(); spine.addChild(tmp); tmp.position.set(b.worldX, b.worldY);
      out.allLayerBone = gp(tmp); out.allLayerScale = [+b.scaleX.toFixed(3), +b.scaleY.toFixed(3)];
      tmp.destroy();
    }
  } catch (e) { out.frameErr = e.message; }
  for (const sys of particleSystems) {
    const gp = sys.container.getGlobalPosition();
    const rec = { name: sys.def.name, intro: !!sys.intro, x: +gp.x.toFixed(1), y: +gp.y.toFixed(1),
                  world: sys.def.world, live: sys.parts.length,
                  parts: sys.parts.slice(0, 24).map((p) => {
                    const g = p.sp.getGlobalPosition();
                    return [+g.x.toFixed(0), +g.y.toFixed(0), +p.sp.alpha.toFixed(2)];
                  }) };
    (/Star/.test(sys.def.name) ? out.stars : out.others).push(rec);
  }
  return out;
};

// 實驗性設定：大廳環境粒子（特殊效果）總開關——預設關閉（2026-10-26 用戶
// 核可上架設定分頁；Star 家族同日解禁，由本開關統一管理）。URL fx=1/0 可強制
// 覆寫（probe/開發用）。
function particlesFxEnabled() {
  const m = /(?:[&?#])fx=([01])/.exec(location.hash + location.search);
  if (m) return m[1] === '1';
  return settingsPref('ba_particles', false);
}

function initLobbyParticles(lobbyKey) {
  teardownLobbyParticles();
  if (!particlesFxEnabled()) { log(`[particles] ${lobbyKey}: 特殊效果未啟用（實驗性設定，預設關閉）`); return; }
  // variant 廳（*_teen/*_gl/*_multi）無自己的 prefab——粒子層與本體共用，
  // 後綴剝離 fallback（同 flashCurves/baPostCfgFor 慣例）。
  let def = LOBBY_PARTICLES?.[lobbyKey];
  let pKey = lobbyKey;
  if (!def) {
    let b = (lobbyKey || '').toLowerCase();
    for (;;) {
      let next = null;
      for (const suf of ['_gl', '_teen', '_multi', '_home']) {
        if (b.endsWith(suf) && b.length > suf.length) { next = b.slice(0, -suf.length); break; }
      }
      if (!next) break;
      if (LOBBY_PARTICLES?.[next]) { def = LOBBY_PARTICLES[next]; pKey = next; break; }
      if (LOBBY_PARTICLES?.[next + '_home']) { def = LOBBY_PARTICLES[next + '_home']; pKey = next + '_home'; break; }
      b = next;
    }
  }
  if (!def?.systems?.length || !spine) { log(`[particles] ${lobbyKey}: 跳過（def=${def ? def.systems?.length ?? 0 : 'null'} spine=${!!spine}）`); return; }
  particleLayer = new Container();
  particleLayer.eventMode = 'none';
  particleLayer.label = 'lobbyParticles';
  spine.addChild(particleLayer);   // 繼承 spine 的相機/縮放變換（遊戲中粒子掛 SkeletonUtility root 下，同空間）
  // 背景宿主：spine 的前一個 sibling（畫在角色之下、bg 之上），變換每幀同步 spine
  if (spine.parent) {
    particleBehind = new Container();
    particleBehind.eventMode = 'none';
    particleBehind.label = 'lobbyParticlesBehind';
    spine.parent.addChild(particleBehind);
    spine.parent.setChildIndex(particleBehind, spine.parent.getChildIndex(spine));
  }
  // 骨骼跟隨（SkeletonUtility Follow 語意，2026-10-25 以 il2cpp+spine-unity 4.2 源碼定案）：
  // 大廳 350 顆 SkeletonUtilityBone 全部 mode=0(Follow)、無約束 → 只有 UpdateLocal 相位
  // 訂閱（SkeletonUtility.ResubscribeDependentEvents：無 Override/約束不訂 UpdateWorld）
  // → GO localPos = bone.X/Y（局部座標）×PositionScale(=1)。GO 樹鏡射骨骼樹，星/boke/dust
  // 是 All_Layer GO 下的「靜態」孫（無跟隨腳本），移動全數來自 All_Layer 骨骼動畫經
  // GO 樹傳遞。等價實作＝layer 變換 M(t)M(ref)⁻¹（位置=骨骼世界絕對值、旋轉/縮放=相對
  // ref），容器 rebase 到 (靜態−ref)：ref 在組合中自消（任意時刻捕捉皆精確），idle
  // （骨骼=ref）時 layer=恆等＝靜態位置。前提：靜態=骨架 setup 時的世界位置（dump 即此）。
  const boneFollow = { bone: null, ref: null };
  // 2026-10-25 起預設開啟：idle 已驗證與靜態 d=0.0 位精確一致（骨骼靜止在 ref），
  // intro 期依遊戲機制（All_Layer GO Follow 傳遞給整個 FX 子樹）追蹤縮放。
  // boneFollow=0 可退回純靜態（診斷用）。
  const bfOff = /(?:[&?#])boneFollow=0/.test(location.hash + location.search);
  const fb = !bfOff && spine.skeleton ? spine.skeleton.findBone('All_Layer') : null;
  if (fb) {
    boneFollow.bone = fb;
    boneFollow.ref = { x: fb.worldX, y: fb.worldY,
                       sx: Math.hypot(fb.a, fb.b) || 1, sy: Math.hypot(fb.c, fb.d) || 1,
                       rot: Math.atan2(fb.b, fb.a) };
    log(`[particles] 骨骼跟隨：All_Layer ref=(${fb.worldX.toFixed(1)},${fb.worldY.toFixed(1)}) scale=${boneFollow.ref.sx.toFixed(3)}`);
  }
  // psOnly=<regex>：單系統隔離（診斷用——一次只看一個 ParticleSystem 的視覺）
  const psOnlyRe = /(?:[&?#])psOnly=([^&\s]+)/.exec(location.hash + location.search)?.[1];
  const psOnly = psOnlyRe ? new RegExp(psOnlyRe, 'i') : null;
  // pFrame：GO 空間 ↔ spine 空間的 y 符號。靜態資料無法定案（SkeletonUtility
  // 的映射方向未證實）——legacy（預設）＝舊慣例 −y；flip＝另一候選 +y。
  // 待一張遊戲截圖以 psOnly 對位仲裁（Q&A 協議）。
  const PF = /(?:[&?#])pFrame=(\w+)/.exec(location.hash + location.search)?.[1] || 'legacy';
  const ySign = PF === 'flip' ? 1 : -1;
  // 用戶裁定（2026-10-11）：四芒星閃爍（Star_01-04）移除——做在程式層而非改
  // lobby_particles.json（assets/data 由 private pack 串流，改資料檔會被同步
  // 覆寫）。Star 家族 2026-10-26 用戶核可解禁——與其他粒子統一由實驗性
  // 開關（ba_particles）管理，不再個別封鎖。
  for (const sys of def.systems) {
    if (sys.goActive === false) continue;   // GO active=False：遊戲 idle 不渲染（airi particle_Idle 族——2026-10-25 用戶截圖抓包）
    if (!sys.material || Number(sys.material.m_PathID) === 0) continue;   // FX/intro_fx 無材質引用（JSON 內 m_PathID 為字串）
    // 貼圖：sys.tex（2026-10-24 批次 dump，材質名＝common/ 檔名）→ 舊映射
    // PARTICLE_TEX_BY_MAT（per-lobby 舊檔）→ 跳過。
    const texName = sys.tex || PARTICLE_TEX_BY_MAT[String(sys.material.m_PathID)];
    if (!texName) { log(`[particles] 無貼圖映射: ${sys.name} mat=${sys.material.m_PathID}`); continue; }
    if (psOnly && !psOnly.test(sys.name)) continue;
    const container = new Container();
    container.eventMode = 'none';
    // 系統原點：dump world＝<X>_home 系 GO 鏈相對 SkeletonUtility root 的米制
    // 位置（程式化累積）→ 編輯單位；y 符號見 pFrame 註解。
    // 骨骼跟隨時 rebase：容器＝絕對位置−骨骼參考位置（layer 每幀補回骨骼 delta）。
    // 位置：world3d（3D 鏈累積，含 All_Layer/particle 的旋轉與非均勻縮放）
    // 優先；透視 kz=D/(D−z)——z 朝相機放大、遠離縮小（airi 櫻花樹 z=−248m＝遠景）。
    // D=21.8 世界單位＝8720 spine px：fov 10°＋1 spine px=0.0025 單位（S* 推導，
    // 夜班工單 2 native/FORMULA.md 公式 1 副產物）取代舊 fitScene 擬合值 12000；
    // hanako 全系統 z≈0（kz≤1.0013）→ 行為不變。無 world3d 時退回 2D world。
    const w3 = sys.world3d;
    let bx0, by0, kz = 1;
    if (w3) {
      kz = 8720 / Math.max(500, 8720 - (w3[2] || 0) * PARTICLE_M2E);
      bx0 = w3[0] * PARTICLE_M2E * kz;
      by0 = -(w3[1]) * PARTICLE_M2E * kz;
    } else {
      bx0 = sys.world[0] * PARTICLE_M2E;
      by0 = ySign * sys.world[1] * PARTICLE_M2E;
    }
    if (boneFollow.bone) container.position.set(bx0 - boneFollow.ref.x, by0 - boneFollow.ref.y);
    else container.position.set(bx0, by0);
    // 透明佇列 back-to-front：z<−0.05m 的系統排序在角色之後（被蓋住）；
    // z≥0（含 z=0 同平面）照舊前景。hanako 全系統 z≈0→行為不變（迴歸安全）。
    const zWorld = w3 ? (w3[2] || 0) : 0;
    if (zWorld < -0.05 && particleBehind) particleBehind.addChild(container);
    else particleLayer.addChild(container);
    // activation 窗（timeline m_IsActive/control track 真值；無條目=常駐）。
    // 窗表 key＝小寫（dump 慣例，如 kayoko_home）。
    const actWin = ACTIVATION_WINDOWS[pKey.toLowerCase()]?.[String(sys.path_id)] || null;
    particleSystems.push({ def: sys, texName, pKey, intro: !!sys.intro, actWin, wasInWin: true, boneFollow, container, parts: [], emitT: 0, rng: Math.random, kz,
                           burstState: (sys.bursts || []).map((b) => ({ ...b, next: b.t, firedLoop: -1 })) });
  }
  if (!particleSystems.length) { particleLayer.destroy(); particleLayer = null; log(`[particles] ${lobbyKey}: 全系統被濾`); return; }
  // prewarm 填充（見下方模組級 prewarmRefill）：init 只對 t=0 在窗內者填。
  for (const sys of particleSystems) {
    if (sys.actWin && !sys.actWin.some(([a, b]) => 0 >= a && 0 < b)) continue;
    prewarmRefill(sys);
  }
  log(`[particles] ${lobbyKey}: ${particleSystems.length} 系統（Star=${particleSystems.filter(p=>p.def.name.startsWith('Star')).length} boke=${particleSystems.filter(p=>p.def.name.startsWith('boke')).length} dust=${particleSystems.filter(p=>p.def.name.startsWith('dust')).length}）`);
  // 診斷：3.5s 後回報各系統活粒子數與樣本螢幕位置（定位座標/可見性問題用）
  setTimeout(() => {
    if (!particleLayer || !spine) return;
    for (const sys of particleSystems) {
      const gp = sys.container.getGlobalPosition();
      const sample = sys.parts[0];
      log(`[particles] ${sys.def.name}: live=${sys.parts.length} layerGlobal=(${gp.x.toFixed(0)},${gp.y.toFixed(0)}) scale=${spine.scale.x.toFixed(3)}` +
        (sample ? ` sample=(${sample.x.toFixed(2)},${sample.y.toFixed(2)}) a=${sample.sp.alpha.toFixed(2)} w=${(sample.sp.width*Math.abs(spine.scale.x)).toFixed(0)}px tex=${!!sample.sp.texture?.source}` : ' sample=none'));
    }
  }, 3500);
  let prev = performance.now();
  particleTickerFn = () => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - prev) / 1000);
    prev = now;
    tickLobbyParticles(dt);
    tickLobbyWater(dt);
  };
  initLobbyWater(lobbyKey);
  app.ticker.add(particleTickerFn, null, UPDATE_PRIORITY.LOW);
}

// prewarm 填充（Unity looping+prewarm=True＝開場已播完一個迴圈）：近似＝穩態
// 人口 rate×平均壽命（上限 maxParticles），出生時間均勻撒在生命週期。bursts 補
// t=0 無限批殘留（native 公式 5＝夜班工單 2：prewarm 模擬一個 duration，cycles=0
// burst 每 repeat 發一次含 t=0 → 穩態殘留=最後 ceil(life/repeat) 批共存；boke
// 開場一波，舊版缺此）。模組級＝activation 窗開啟瞬間（tickLobbyParticles
// gating 轉入）也要重填；貼圖未載入時略過——steady state 數秒內自然到達。
function prewarmRefill(sys) {
  const d = sys.def;
  if (!d.prewarm || d.looping === false) return;   // 非循環系統 Unity 不做 prewarm
  let life = 1;
  const sl = d.startLifetime;
  if (sl?.mode === 'scalar' || sl?.mode === 'constant') life = sl.v ?? 1;
  else if (sl?.mode === 'two-constants') life = (sl.min + sl.max) / 2;
  const cap = d.maxParticles || 1000;
  if (d.emissionRate > 0) {
    const n = Math.min(cap, Math.ceil(d.emissionRate * life));
    for (let i = 0; i < n; i++) {
      spawnParticle(sys);
      const p = sys.parts[sys.parts.length - 1];
      if (!p) break;
      p.age = sys.rng() * p.life;
    }
  }
  for (const bs of (d.bursts || [])) {
    if (bs.cycles !== 0 || (bs.t ?? 0) > 0) continue;   // 僅 t=0 無限批（boke 實況）
    const rep = Math.max(bs.repeat || 0.01, 0.01);
    const nPer = Math.round(mmcAt(bs.count, 0, sys.rng));
    const nB = Math.max(1, Math.ceil(life / rep));
    const span = Math.min(life, nB * rep);
    for (let i = 0; i < nB * nPer && sys.parts.length < cap; i++) {
      spawnParticle(sys);
      const p = sys.parts[sys.parts.length - 1];
      if (!p) break;
      p.age = sys.rng() * Math.min(p.life, span);
    }
    // t=0 那發已含在殘留：burst clock 跳到下一週期，避免首幀重發
    for (const st of sys.burstState) {
      if (st.cycles === 0 && (st.t ?? 0) <= 0) st.next = rep;
    }
  }
}

function tickLobbyParticles(dt) {
  if (!particleLayer || !spine) return;
  // 骨骼跟隨：layer 變換＝M(t)M(ref)⁻¹——位置=骨骼世界座標「絕對值」（不是 delta：
  // delta 配合容器 rebase 會殘留 −ref 常數誤差，2026-10-25 修正）、旋轉/縮放=相對 ref
  // 的差/比。ref 任意時刻捕捉皆精確（組合中自消）；idle（骨骼靜止在 ref）＝恆等。
  const bf0 = particleSystems.length ? particleSystems[0].boneFollow : null;
  if (bf0 && bf0.bone) {
    const b = bf0.bone, ref = bf0.ref;
    particleLayer.position.set(b.worldX, b.worldY);
    particleLayer.rotation = Math.atan2(b.b, b.a) - ref.rot;
    particleLayer.scale.set(Math.hypot(b.a, b.b) / ref.sx, Math.hypot(b.c, b.d) / ref.sy);
  }
  if (particleBehind && particleLayer && spine) {
    // 世界變換＝spine 變換 ∘ 前景層局部變換（含 bone-follow）。behind 是 spine 的
    // sibling（父=layerRoot），必須把 spine 的 position/scale 一併組合進來——
    // 舊版只複製局部變換＝漏掉 spine 的 0.6857 縮放與原點位移，背後層系統以
    // 全尺寸渲染在錯誤位置（airi 頂部巨圓殘留，2026-10-25 抓包）。
    particleBehind.position.set(
      spine.x + particleLayer.x * spine.scale.x,
      spine.y + particleLayer.y * spine.scale.y);
    particleBehind.scale.set(spine.scale.x * particleLayer.scale.x, spine.scale.y * particleLayer.scale.y);
    particleBehind.rotation = spine.rotation + particleLayer.rotation;
  }
  for (const sys of particleSystems) {
    const d = sys.def;
    // activation 窗 gating（activation_windows.json＝timeline m_IsActive/control
    // track 真值）：t=intro flash 時鐘（skip/結束後=∞——recorded 曲線「clip 末保持
    // 最後值」語意，kayoko boke_ing [4,∞) 正是 idle 常開）。窗外清空；剛轉入窗內
    // → prewarm 重填（GO 開啟瞬間＝已播一個 loop 的穩態）。舊 intro 旗標（dump
    // 祖先 inactive 啟發式，2026-10-24 錄影聚類）保留為無窗條目的 fallback。
    {
      const ft = introFlashTime();
      const t = ft >= 0 ? ft : Infinity;
      const inWin = !sys.actWin || sys.actWin.some(([a, b]) => t >= a && t < b);
      if (!inWin || (sys.intro && !sys.actWin && ft < 0)) {
        if (sys.parts.length) {
          for (const p of sys.parts) destroyParts(p);
          sys.parts.length = 0;
        }
        sys.wasInWin = false;
        continue;
      }
      if (sys.actWin && !sys.wasInWin) prewarmRefill(sys);
      sys.wasInWin = true;
    }
    // 發射（Unity rateOverTime；prewarm=True 的系統在 init 已預填滿編）。
    // simulationSpeed：Unity 粒子模擬時鐘倍率——dust=0.3、Star_04=0.8、全庫分佈
    // 0.01~5.0（2229 顆 0.5×、463 顆 0.15×）＝明滅節奏的資料真值；舊版恆用 1.0×
    // ＝dust 快閃 3.3 倍（2026-10-25 用戶指認「dust 一直在各處閃爍，遊戲沒有」）。
    const sdt = dt * (d.simulationSpeed ?? 1);
    // looping=False＝一次性系統（audit #5）：播完 duration（模擬秒）停發；
    // 已生粒子繼續老化至消失（Unity 語意）。startDelay：延遲後才開始發射。
    sys.clock = (sys.clock || 0) + sdt;
    const delayed = sys.clock < (d.startDelay || 0);
    const oneShotDone = delayed || (d.looping === false && sys.clock > (d.duration ?? 5) + (d.startDelay || 0));
    sys.emitT -= sdt;
    const rate = oneShotDone ? 0 : (d.emissionRate || 0);
    while (sys.emitT <= 0) {
      sys.emitT += rate > 0 ? 1 / rate : Infinity;
      if (rate <= 0) break;
      const live = sys.parts.length;
      if (live < (d.maxParticles || 1000)) spawnParticle(sys);
    }
    // Bursts（爆發發射——3626 系統 58%，2026-10-25 第二輪挖）：cycles=0 無限重複
    // （每 repeat 模擬秒一次；airi 櫻花/SUN_Flare 全靠此發射＝舊版一顆都不發）；
    // cycles>=1 每個 loop 週期在 t 時發（looping），一次性系統只發首輪。
    if (d.bursts && !oneShotDone) {
      const cap = d.maxParticles || 1000;
      const dur = d.duration ?? 5;
      for (const bs of sys.burstState) {
        if (bs.cycles === 0) {
          let guard = 0;
          while (sys.clock >= bs.next && guard++ < 64) {
            const n = Math.round(mmcAt(bs.count, 0, sys.rng));
            for (let i = 0; i < n && sys.parts.length < cap; i++) spawnParticle(sys);
            bs.next += Math.max(bs.repeat || 0.01, 0.01);
          }
        } else {
          const loopIdx = d.looping === false ? 0 : Math.floor(sys.clock / dur);
          const tt = sys.clock - loopIdx * dur;
          if (tt >= bs.t && bs.firedLoop !== loopIdx) {
            bs.firedLoop = loopIdx;
            const n = Math.round(mmcAt(bs.count, 0, sys.rng));
            for (let i = 0; i < n && sys.parts.length < cap; i++) spawnParticle(sys);
          }
        }
      }
    }
    // 更新
    for (let i = sys.parts.length - 1; i >= 0; i--) {
      const p = sys.parts[i];
      p.age += sdt;
      const t = p.age / p.life;
      if (t >= 1) { destroyParts(p); sys.parts.splice(i, 1); continue; }
      // 運動：velocityOverLifetime 漂移（spawn 取樣，勻速近似）＋重力（audit #2/#7）。
      // GO 空間 y-up → pixi y 向下取負。
      if (p.grav) p.vy += p.grav * sdt;
      if (p.fx) p.vx += p.fx * sdt;
      if (p.fy) p.vy += p.fy * sdt;
      p.x += p.vx * sdt; p.y += p.vy * sdt;
      const sizeOL = d.sizeOverLifetime?.length ? mmcAt({mode:'curve', keys:d.sizeOverLifetime}, t, sys.rng) : 1;
      // UVModule 貼圖集幀（audit #1）：grid 依生命進度換幀（cycles 圈）。
      const uvN = d.uvTiles ? (d.uvTiles[0] * d.uvTiles[1]) : 0;
      if (uvN > 1) {
        const fi = Math.min(uvN - 1, Math.floor(t * (d.uvAnim?.cycles ?? 1) * uvN)) % uvN;
        if (fi !== p.frame) {
          p.frame = fi;
          const ft = frameTexture(sys, fi);
          if (ft) for (const L of p.layers) L.sp.texture = ft;
        }
      }
      const rotOL = d.rotationOL ? rotOLAt(d.rotationOL, t, p.gradU) : 0;
      const a = p.baseAlpha * colAlphaAt(d.colorOverLifetime, t, p.gradU);
      const rgb = colRgbAt(d.colorOverLifetime, t, p.gradU, p.rgb);
      const tint = rgbTint(rgb);
      const texW = p.layers[0].sp.texture?.width || 128;
      const scale = (p.baseSize * sizeOL) / texW;
      for (const L of p.layers) {
        const sp = L.sp;
        sp.position.set(p.x, p.y);
        sp.scale.set(scale);
        sp.rotation = -(p.rot0 + rotOL);
        sp.alpha = Math.max(0, Math.min(1, a * L.w));
        sp.tint = tint;
      }
    }
  }
}

function spawnParticle(sys) {
  const d = sys.def;
  const tex = particleTex(sys.pKey, sys.texName, d.matColor);
  if (!tex) { sys.emitT = 0.25; return; }   // 貼圖載入中，稍後再發
  // 尺寸/發射範圍縮放（scalingMode 三模式，native 語意＝libunity 0x94ceac 三路
  // 分支，夜班工單 2 公式 1）：0=Hierarchy（×|lossy|）→ size/shape/vel 全乘
  // fullNet（S* 自相消後=prefab 鏈積）；1=Local（×|自身 localScale|）→ 全乘
  // selfScale×PSLOCAL（1/S*，見 PSLOCAL_DEFAULT 註）——全量規則，不再限家族；
  // 2=Shape（尺寸寫死 1）→ 只縮放發射形狀（×selfScale）。airi 花瓣（mode2）曾誤乘
  // fullNet=217：尺寸放大 217 倍＋雲寬 ±677px。
  const PSLOCAL = Number(/(?:[&?#])psLocal=([\d.]+)/.exec(location.search + location.hash)?.[1]) || PSLOCAL_DEFAULT;
  const lc = d.scalingMode === 1 ? PSLOCAL : 1;
  const kz = sys.kz ?? 1;   // 透視：z 朝相機放大（world3d，見 initLobbyParticles）
  const sizeMul = (d.scalingMode === 1 ? (d.selfScale ?? 1) * lc : d.scalingMode === 2 ? 1 : (d.fullNet ?? 1)) * kz;
  const shapeMul = (d.scalingMode === 0 ? (d.fullNet ?? 1) : (d.selfScale ?? 1) * lc) * kz;
  const velMul = sizeMul;
  // GO→螢幕（pixi）空間變換（vAxes＝dump 端 GO 三軸的世界 xy 投影，2026-10-26）：
  // mode0(Hierarchy) 用原始軸——長度積 s3×100≡fullNet（全庫 <X>_home ×100 補償
  // 結構恆等式），配 kz 即現行 velMul 量綱；mode1/2 用正規化軸（純方向）配現行
  // velMul（Local=×selfScale 的 native 語意不含鏈積）。修正：airi particle 鏈
  // （−90°X 非均勻 (2.17,.005,2.17)）下 GO y=深度軸＝舊 2D 假設把深度速度畫成
  // 向下漂——巨圓飄進畫面的真凶；hanako dust 的 66° 鏈旋轉、boke_L_2 的 23°
  // 同步修正。fallback（無 vAxes 舊條目）＝恆等＝舊行為。
  const VA = Array.isArray(d.vAxes) && d.vAxes.length === 3 ? d.vAxes : null;
  let AXx = [1, 0], AXy = [0, 1], AXz = [0, 0];
  let vScale = velMul, sScale = shapeMul;
  if (VA) {
    if (d.scalingMode === 0) {
      AXx = [VA[0][0] * 100, VA[0][1] * 100];
      AXy = [VA[1][0] * 100, VA[1][1] * 100];
      AXz = [VA[2][0] * 100, VA[2][1] * 100];
      vScale = sScale = kz;
    } else {
      const nrm = (a) => { const l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; };
      AXx = nrm(VA[0]); AXy = nrm(VA[1]); AXz = nrm(VA[2]);
    }
  }
  // GO 空間向量 → pixi 位移/速度（編輯 y-up → pixi y-down 於此翻轉）
  const goVec = (gx, gy, gz, sc) => [
    (gx * AXx[0] + gy * AXy[0] + gz * AXz[0]) * sc,
    -(gx * AXx[1] + gy * AXy[1] + gz * AXz[1]) * sc,
  ];
  // 發射位置：shape 各型取樣（audit #3——舊版只做 Box，Cone 1081/Circle 86/Edge 66
  // 等非 Box 系統全落原點）。GO 空間 3D 取樣（box 三軸；circle/cone 平面徑向）
  // 後經 goVec 投影——box 的 GO y 在空間鏈下常為深度（螢幕近零）、z 才是高度。
  const sh = d.shape || {};
  const st = sh.type ?? 5;
  const rng = sys.rng;
  let gx0 = 0, gy0 = 0, gz0 = 0;
  const rr = sh.radius ?? 1;
  if (st === 5 || st === 15 || st === 16 || st === 18) {
    gx0 = (rng() - 0.5) * (sh.scale?.[0] || 0);
    gy0 = (rng() - 0.5) * (sh.scale?.[1] || 0);
    gz0 = (rng() - 0.5) * (sh.scale?.[2] || 0);
  } else if (st === 10 || st === 11 || st === 0 || st === 2 || st === 4 || st === 8 || st === 9) {
    const a2 = rng() * Math.PI * 2;
    const rad = (st === 11 ? rr : rr * Math.sqrt(rng()));
    gx0 = Math.cos(a2) * rad; gy0 = Math.sin(a2) * rad;
  } else if (st === 12) {
    gx0 = (rng() * 2 - 1) * rr;
  }
  // shape 局部偏移（audit #8）＋z 旋轉（GO 空間 XY 平面內，34 系統）
  gx0 += sh.pos?.[0] || 0; gy0 += sh.pos?.[1] || 0; gz0 += sh.pos?.[2] || 0;
  const rz = (sh.rotZ || 0) * Math.PI / 180;
  if (rz) { const c = Math.cos(rz), s2 = Math.sin(rz); const nx = gx0 * c - gy0 * s2, ny = gx0 * s2 + gy0 * c; gx0 = nx; gy0 = ny; }
  const [ox, oy] = goVec(gx0, gy0, gz0, sScale);
  const life = mmcAt(d.startLifetime, 0, sys.rng);
  const size = mmcAt(d.startSize, 0, sys.rng) * sizeMul;
  const rot0 = mmcAt(d.startRotation, 0, sys.rng);
  // velocityOverLifetime（audit #2：2141 系統 x/y 非零；z 分量 2026-10-26 補抽）
  // 與 ForceModule（564 系統非零——hanako Star fx=−0.5、atsuko fx=500）：GO 空間
  // 三分量經 goVec 投影（空間鏈方向真值）。重力為世界空間向下（非 GO 空間），
  // pixi vy 正向累加（量綱維持舊式 velMul 近似——已驗收系統零回歸）。
  let vx = 0, vy = 0, grav = 0, fx = 0, fy = 0;
  if (d.velocityOL) {
    [vx, vy] = goVec(mmcAt(d.velocityOL.x, 0, sys.rng), mmcAt(d.velocityOL.y, 0, sys.rng), mmcAt(d.velocityOL.z, 0, sys.rng), vScale);
  }
  if (d.gravity) grav = d.gravity * 9.81 * velMul;
  if (d.forceOL) {
    [fx, fy] = goVec(mmcAt(d.forceOL.x, 0, sys.rng), mmcAt(d.forceOL.y, 0, sys.rng), mmcAt(d.forceOL.z, 0, sys.rng), vScale);
  }
  // startSpeed 的 2D 投影（audit 尾項；2026-10-26 改經 goVec）：Box/Circle/Edge
  // 發射方向＝+Z（正視無投影）；Cone 系＝半角展開的徑向；Sphere＝徑向投影。
  {
    const spd = mmcAt(d.startSpeed, 0, sys.rng);
    if (spd > 1e-9) {
      let sx0 = 0, sy0 = 0;
      if (st === 4 || st === 8 || st === 9) {
        const half = (sh.angle ?? 25) * Math.PI / 180;
        const phi = sys.rng() * Math.PI * 2;
        const m = spd * Math.tan(half * sys.rng());
        sx0 = Math.cos(phi) * m; sy0 = Math.sin(phi) * m;
      } else if (st === 0 || st === 2) {
        const phi = sys.rng() * Math.PI * 2;
        const m = spd * Math.sqrt(sys.rng());
        sx0 = Math.cos(phi) * m; sy0 = Math.sin(phi) * m;
      }
      if (sx0 || sy0) {
        const [dvx, dvy] = goVec(sx0, sy0, 0, vScale);
        vx += dvx; vy += dvy;
      }
    }
  }
  // HDR _Color（audit #4）：均勻色（全庫慣例）改疊加繪製——舊版烘進 8-bit 貼圖
  // clip 在 1.0（dust ×4 變硬白點＋加法亮度剩 ×1）。k 拆 floor+frac 層，各層
  // alpha×權重，加法累加＝k×亮度且保留光暈衰減。非均勻色退回烘焙（罕見）。
  const mc = d.matColor;
  const k = (mc && mc[0] === mc[1] && mc[1] === mc[2] && mc[0] > 0) ? mc[0] : 1;
  const nFull = Math.max(1, Math.floor(k + 1e-6));
  const frac = Math.max(0, k - nFull);
  // UVModule 幀貼圖（audit #1）
  const uvN = d.uvTiles ? (d.uvTiles[0] * d.uvTiles[1]) : 0;
  const tex0 = uvN > 1 ? (frameTexture(sys, 0) || tex) : tex;
  const layers = [];
  for (let i = 0; i < nFull; i++) layers.push({ sp: makeLayerSprite(tex0), w: 1 });
  if (frac > 0.02) layers.push({ sp: makeLayerSprite(tex0), w: frac });
  if (!layers.length) layers.push({ sp: makeLayerSprite(tex0), w: 1 });
  function makeLayerSprite(t0) {
    const sp = new Sprite(t0);
    sp.anchor.set(0.5);
    sp.blendMode = 'add';
    sp.position.set(ox, -oy);
    sp.rotation = -rot0;
    sys.container.addChild(sp);
    return sp;
  }
  const p = { sp: layers[0].sp, layers, age: 0, life: Math.max(0.05, life), baseSize: size, baseAlpha: 1, rgb: [1,1,1],
              x: ox, y: oy, vx, vy, grav, fx, fy, rot0, frame: 0,
              gradU: sys.rng() };   // TwoGradients/rotOL 插值用 per-particle 隨數（Unity Evaluate 語意）
  if (d.startColor?.mode === 'two-constants') {
    const c = d.startColor, u = sys.rng();
    p.rgb = [0,1,2].map((j) => c.min[j] + (c.max[j] - c.min[j]) * u);
    p.baseAlpha = c.min[3] + (c.max[3] - c.min[3]) * u;
  } else if (d.startColor?.mode === 'constant') {
    p.rgb = d.startColor.rgba.slice(0, 3); p.baseAlpha = d.startColor.rgba[3];
  }
  const tint = rgbTint(p.rgb);
  for (const L of layers) { L.sp.tint = tint; L.sp.alpha = p.baseAlpha * L.w; }
  sys.parts.push(p);
}
function destroyParts(p) {
  for (const L of p.layers) L.sp.destroy();
}
// rotationOverLifetime：僅 dump state 0/3（scalar/two-constants）；state 3 以
// 出生時 gradU 插值（常量自旋近似）。
function rotOLAt(mm, t, u) {
  if (!mm) return 0;
  if (mm.mode === 'scalar' || mm.mode === 'constant') return (mm.v ?? 0) * t;
  if (mm.mode === 'two-constants') return (mm.min + (mm.max - mm.min) * u) * t;
  return 0;
}

// ---- 大廳水面波光層（waterMesh）-------------------------------------------
// 遊戲的「一層白色半透明的水」＝lobby prefab 的 water GameObject：
// FX_water_wave_1 mesh（xz 水平面路徑，y=0，95 頂點弧形）＋ FX_TEX_Waterwave_01
// 波光貼圖；自訂 shader 以 waterwave_02 噪聲（2×15 平鋪）扭曲 UV、
// _Dis_Speed_X=-1.5 流動、加法合成（材質 _SrcBlend=One/_DstBlend=Zero）。
// 遊戲以透視相機把 mesh 的 z（深度）投成畫面上的弧形；pixi 端以線性係數
// WATER_Z2Y 近似（對遊戲截圖校準）。貼圖：assets/particles/{lobby}/waterwave_0*.png。
let waterLayer = null, waterUniforms = null;
// 世代號：貼圖是非同步載入的，換大廳後舊的 Promise 仍會回來；只有同一世代
// 才准把 mesh 掛上去（否則 A 的水波會畫在 B 的水面上）。
let waterGen = 0;
const WATER_Z2Y = 0.25;   // mesh z（米制深度）→ pixi y 係數（透視近似，截圖校準）
// 弧光強度：遊戲端弧光明顯亮於貼圖原值（mesh 頂點色通道含負值、機制未明），
// 以遊戲截圖校準（waterStr=3.0≈遊戲弧線亮度）。
const WATER_STR = Number(/(?:[&?#])waterStr=([\d.]+)/.exec(location.search + location.hash)?.[1]) || 0;
// bgBlur=<px>：BG/scene 層持續高斯模糊（遊戲 DoF 失焦模擬實驗；0=關）
const BG_BLUR = Number(/(?:[&?#])bgBlur=([\d.]+)/.exec(location.search + location.hash)?.[1]) || 0;
// 預設 0（關閉）：FX_water_wave_1 的資料存在，但遊戲 idle 畫面中找不到可指認的
// 弧形波光（伽馬提亮檢視左下水面只有短線光斑＋彩虹色散＋白亮水體）——
// mesh 的視覺貢獻未證實（材質 _Color alpha=0＋頂點色負值，實際渲染可能極淡/不可見）。
// waterStr=3.0 可開啟實驗性波光，但在實機序列幀證實其遊戲內樣貌前不應預設開啟。

function destroyLobbyWater() {
  waterGen++;
  if (waterLayer) { waterLayer.destroy({ children: true }); waterLayer = null; waterUniforms = null; }
}

function initLobbyWater(lobbyKey) {
  destroyLobbyWater();
  const gen = waterGen;
  const def = LOBBY_PARTICLES?.[lobbyKey]?.waterMesh;
  if (!def?.verts_xz?.length || !spine) { log(`[particles] water 跳過（def=${!!def} spine=${!!spine}）`); return; }
  // screen_map＝對遊戲截圖的單幀校準；十七輪背景色變更後校準失效已標記為
  // screen_map_obsolete——缺 calibration 就跳過，不可硬炸（有 mesh 無 map 的 lobby 會整頁 uncaught）
  const sm = def.screen_map;
  if (!sm) { log('[particles] water 跳過（screen_map 校準缺失，待重校）'); return; }
  log('[particles] water 前置 OK，載入貼圖…');
  const n = def.vertCount;
  // mesh (x, z) → pixi 編輯單位：x 水平、z 深度（遊戲透視相機投成畫面 y）。
  const positions = new Float32Array(n * 2);
  const uvs = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    positions[i*2] = sm.x_offset + def.verts_xz[i][0] * sm.x_scale;
    positions[i*2+1] = sm.y_offset + def.verts_xz[i][1] * sm.y_scale;
    uvs[i*2] = def.uv[i][0]; uvs[i*2+1] = def.uv[i][1];
  }
  waterLayer = new Container();
  waterLayer.eventMode = 'none';
  waterLayer.label = 'lobbyWater';
  spine.addChild(waterLayer);   // 與粒子層同空間（繼承相機/縮放）
  const geo = new MeshGeometry({
    positions, uvs,
    indices: new Uint32Array(def.indices),
  });
  const mat = def.material;
  const base = `assets/particles/${lobbyKey}/`;
  Promise.all([
    Assets.load(assetUrl(base + mat.tex_main + '.png')),
    Assets.load(assetUrl(base + mat.tex_distort + '.png')),
  ]).then(([texMain, texDistort]) => {
    if (gen !== waterGen || !waterLayer) return;   // 已換大廳／teardown 競態防護
    waterUniforms = new UniformGroup({
      uTime: { value: 0, type: 'f32' },
      uDistortScale: { value: mat.distort_scale, type: 'vec2<f32>' },
      uDisSpeed: { value: [mat.dis_speed_x, 0], type: 'vec2<f32>' },
      uDistortPower: { value: [mat.distortion_power_x, 0], type: 'vec2<f32>' },
      uMainSpeed: { value: mat.main_speed, type: 'vec2<f32>' },
      uMainOffset: { value: mat.main_offset, type: 'vec2<f32>' },
      uWaterStrength: { value: WATER_STR, type: 'f32' },
    });
    const shader = new Shader({
      glProgram: GlProgram.from({
        vertex: `in vec2 aPosition; in vec2 aUV; out vec2 vUV;
          uniform mat3 uProjectionMatrix; uniform mat3 uWorldTransformMatrix; uniform mat3 uTransformMatrix;
          void main(void){
            mat3 m = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
            vUV = aUV; gl_Position = vec4((m * vec3(aPosition, 1.0)).xy, 0.0, 1.0); }`,
        fragment: `precision highp float;
          in vec2 vUV; out vec4 finalColor;
          uniform sampler2D uMain; uniform sampler2D uDistort;
          uniform float uTime; uniform vec2 uDistortScale; uniform vec2 uDisSpeed;
          uniform vec2 uDistortPower; uniform vec2 uMainSpeed; uniform vec2 uMainOffset;
          uniform float uWaterStrength;
          void main(void){
            vec2 duv = texture(uDistort, vUV * uDistortScale + uDisSpeed * uTime).rg * 2.0 - 1.0;
            vec2 uv = vUV + uMainOffset + uMainSpeed * uTime + duv * uDistortPower;
            vec4 c = texture(uMain, uv);
            float a = c.a * 0.9;
            finalColor = vec4(c.rgb * a * uWaterStrength, a); }`,
      }),
      resources: { uWaterUniforms: waterUniforms, uMain: texMain.source, uDistort: texDistort.source },
    });
    const mesh = new Mesh({ geometry: geo, shader });
    mesh.blendMode = 'add';
    waterLayer.addChild(mesh);
    log(`[particles] ${lobbyKey}: 水面波光層就緒（${n} 頂點）`);
    // 診斷：mesh 編輯 bbox 與螢幕 bbox（校準 screen_map 用）
    setTimeout(() => {
      if (gen !== waterGen || !waterLayer) return;
      const xs = [], ys = [];
      for (let i = 0; i < n; i++) {
        const g = spine.toGlobal({ x: positions[i*2], y: positions[i*2+1] });
        xs.push(g.x); ys.push(g.y);
      }
      log(`[particles] water screen bbox: x ${Math.min(...xs).toFixed(0)}~${Math.max(...xs).toFixed(0)}, y ${Math.min(...ys).toFixed(0)}~${Math.max(...ys).toFixed(0)}`);
    }, 2500);
  }).catch((e) => { if (gen === waterGen) log('[particles] 水面貼圖載入失敗: ' + e.message); });
}

function tickLobbyWater(dtMs) {
  // UniformGroup 的值在 .uniforms 裡；寫 waterUniforms.uTime 只是多一個
  // 沒人讀的屬性，shader 的 uTime 永遠是 0（水面完全靜止）。
  if (waterUniforms) waterUniforms.uniforms.uTime = (performance.now() / 1000) % 3600;
}

// ---- 水槽渲染探針（PROBE=1&probeWater=1&lobby=<key>&autostart=1&vignette=0）----
// Hanako 案：遊戲實機噴泉上有白色半透明水波紋＋水面光點，骨架資料有對應槽
//（fountain_scattering_effect / fountain_light_effect_* / F_water / Lens_flare / halo / L_R_scattering）
// 但畫面上沒有。本探針用幀差法量每槽的實際渲染貢獻：
//   基準幀＝全部水槽 setAttachment(null) → grab；恢復 → grab；
//   逐槽在自己螢幕 bbox 內算 mean|ΔRGB|＝該槽實際貢獻（0＝有附件沒畫出/被蓋住）。
// 凍結姿勢下操作（水槽多無動畫軌，姿勢任意時刻皆有效）。
if (BA_DEBUG.probe && BA_DEBUG.probeWater) {
  window.__probeWaterRun = async () => {
    const emit = (tag, obj) => console.log(`[interact-probe] ${JSON.stringify({ tag, ...obj })}`);
    try {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const idleName = resolveIdleClip();
      await sleep(4000);
      for (let i = 0; i < 600; i++) {
        if (spine && !state.introBlock && spine.state.tracks?.[0]?.animation?.name === idleName) break;
        if (i % 20 === 0) emit('wait', { i, hasSpine: !!spine, anim: spine?.state?.tracks?.[0]?.animation?.name || null });
        await sleep(250);
      }
      if (!spine) return emit('done', { err: 'no spine' });
      emit('ready', { lobby: currentLobby, anim: spine.state.tracks?.[0]?.animation?.name || null });

      // 顯示樹快照：找出「背景」實體（iso 全移除 spine 槽後仍可見的東西）
      const dumpTree = (obj, depth, out) => {
        if (depth > 4 || !obj) return;
        const b = obj.getBounds?.();
        out.push('  '.repeat(depth) + `${obj.constructor?.name ?? '?'}${obj.name ? ':' + obj.name : ''}` +
          ` vis=${obj.visible !== false} kids=${obj.children?.length ?? 0}` +
          (b ? ` bounds=[${Math.round(b.x)},${Math.round(b.y)},${Math.round(b.width)}x${Math.round(b.height)}]` : ''));
        for (const c of obj.children ?? []) dumpTree(c, depth + 1, out);
      };
      { const out = []; dumpTree(app.stage, 0, out); emit('tree', { lines: out }); }

      const prevAuto = spine.autoUpdate;
      spine.autoUpdate = false;
      clearTimers();
      spine.update(0);

      const RE = /fountain|water|flare|halo|scatter/i;
      const isoRe = /(?:[&?#])iso=([^&\s]+)/.exec(location.hash + location.search)?.[1];
      const slots = spine.skeleton.slots.filter((s) => RE.test(s.data.name) || RE.test(s.getAttachment()?.name ?? ''));

      const world = new Float32Array(4096);
      const gl2 = app.canvas.getContext('webgl2');
      let px = null, pw = 0, ph = 0, pScale = 1;
      const grabFrame = () => {
        app.render();
        pw = gl2.drawingBufferWidth; ph = gl2.drawingBufferHeight;
        pScale = pw / window.innerWidth;
        px = new Uint8Array(pw * ph * 4);
        gl2.readPixels(0, 0, pw, ph, gl2.RGBA, gl2.UNSIGNED_BYTE, px);
      };

      // single=<slotName>：單槽差異存證——移除該槽 grab → 恢復 grab，差異×6 輸出 PNG。
      // 看該槽在完整場景中的實際貢獻位置與顏色（幀差統計只給均值，看不出形狀）。
      const singleName = /(?:[&?#])single=([^&\s]+)/.exec(location.hash + location.search)?.[1];
      if (singleName) {
        const target = spine.skeleton.slots.find((s) => s.data.name === singleName);
        if (!target) { emit('done', { err: 'no slot ' + singleName }); return; }
        const orig = target.getAttachment();
        target.setAttachment(null);
        spine.update(0);
        grabFrame();
        const base2 = px;
        target.setAttachment(orig);
        spine.update(0);
        grabFrame();
        // 差異圖：|Δ|×6（bottom-up 翻正）
        const img = new Uint8ClampedArray(pw * ph * 4);
        for (let i = 0; i < pw * ph; i++) {
          const o = i * 4;
          const y = ph - 1 - Math.floor(i / pw), x = i % pw;
          const s = ((y * pw) + x) * 4;
          img[o] = Math.min(255, Math.abs(px[s] - base2[s]) * 6);
          img[o+1] = Math.min(255, Math.abs(px[s+1] - base2[s+1]) * 6);
          img[o+2] = Math.min(255, Math.abs(px[s+2] - base2[s+2]) * 6);
          img[o+3] = 255;
        }
        const cnv = document.createElement('canvas');
        cnv.width = pw; cnv.height = ph;
        cnv.getContext('2d').putImageData(new ImageData(img, pw, ph), 0, 0);
        cnv.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:99999;';
        document.body.appendChild(cnv);
        // 數值化差異統計（readPixels 直算、無 capturePage 競態）：全域＋12×8 網格
        // |Δ| 均值（0-255 encode 域）——判斷單槽在完整場景的實際視覺足跡
        {
          const gh = 8, gw = 12;
          const grid = [];
          for (let gy = 0; gy < gh; gy++) {
            const row = [];
            for (let gx = 0; gx < gw; gx++) {
              const y0 = Math.floor(gy * ph / gh), y1 = Math.floor((gy + 1) * ph / gh);
              const x0 = Math.floor(gx * pw / gw), x1 = Math.floor((gx + 1) * pw / gw);
              let acc = 0, cnt = 0;
              for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) {
                const s = ((y * pw) + x) * 4;
                acc += (Math.abs(px[s] - base2[s]) + Math.abs(px[s+1] - base2[s+1]) + Math.abs(px[s+2] - base2[s+2])) / 3;
                cnt++;
              }
              row.push(+(acc / Math.max(1, cnt)).toFixed(2));
            }
            grid.push(row);
          }
          emit('singleStats', { slot: singleName, grid });
        }
        emit('single', { slot: singleName });
        emit('capture', { file: `single_${singleName}` });
        await sleep(600);
        cnv.remove();
        spine.autoUpdate = prevAuto;
        emit('done', { lobby: currentLobby, single: singleName });
        return;
      }

      // iso=<regex>：受控隔離——只保留名稱匹配的槽（其餘全部移除），凍結姿勢存證。
      // 用途：逐群驗證水槽是否能單獨渲染（幀差全 0 時分辨「沒進 batch」vs「被上層蓋住」）。
      // 陷阱：pixi-spine v8 batcher 有快取，setAttachment 後必須 spine.update(0) 才 rebuild，
      // 否則 capturePage 抓到舊幾何（首次探針的假 0 幀差與「隔離無效」皆源於此）。
      if (isoRe) {
        const re = new RegExp(isoRe, 'i');
        let kept = 0;
        for (const s of spine.skeleton.slots) {
          const hit = re.test(s.data.name) || re.test(s.getAttachment()?.name ?? '');
          if (!hit) { try { s.setAttachment(null); } catch {} } else kept++;
        }
        spine.update(0);
        emit('iso', { iso: isoRe, kept });
        grabFrame();
        emit('capture', { file: `iso_${isoRe.replace(/[^a-z0-9]/gi, '_')}` });
        await sleep(400);
        spine.autoUpdate = prevAuto;
        emit('done', { lobby: currentLobby, iso: isoRe, kept });
        return;
      }
      const meta = [];
      const boxes = [];
      for (const s of slots) {
        const att = s.getAttachment();
        const rec = { slot: s.data.name, drawOrder: spine.skeleton.slots.indexOf(s), bm: s.data.blendMode,
          slotA: +s.color.a.toFixed(3), att: att?.name ?? null,
          attA: att?.color ? +att.color.a.toFixed(3) : null,
          region: att?.region?.page?.name ?? null, type: att?.constructor?.name ?? null };
        if (att?.computeWorldVertices) {
          const n = Math.min(att.worldVerticesLength, world.length);
          att.computeWorldVertices(s, 0, n, world, 0, 2);
          let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
          for (let i = 0; i < n; i += 2) {
            const g = spine.toGlobal({ x: world[i], y: world[i+1] });
            x0 = Math.min(x0, g.x); x1 = Math.max(x1, g.x);
            y0 = Math.min(y0, g.y); y1 = Math.max(y1, g.y);
          }
          if (x1 >= x0) { rec.bbox = [Math.round(x0), Math.round(y0), Math.round(x1), Math.round(y1)]; boxes.push(rec); }
        }
        meta.push(rec);
      }
      emit('slots', { n: meta.length, slots: meta });

      // 幀差：全移除 → 基準幀；全恢復 → 一次 grab，逐槽 bbox 統計
      // （每次 attachment 異動後 spine.update(0) 強制 batcher rebuild——見上方陷阱註解）
      const orig = slots.map((s) => s.getAttachment());
      for (const s of slots) s.setAttachment(null);
      spine.update(0);
      grabFrame();
      const base = px;
      for (let i = 0; i < slots.length; i++) slots[i].setAttachment(orig[i]);
      spine.update(0);
      grabFrame();
      const stats = boxes.map((rec) => {
        const [bx0, by0, bx1, by1] = rec.bbox;
        const px0 = Math.max(0, Math.round(bx0 * pScale)), px1 = Math.min(pw - 1, Math.round(bx1 * pScale));
        const py0 = Math.max(0, ph - 1 - Math.round(by1 * pScale)), py1 = Math.min(ph - 1, ph - 1 - Math.round(by0 * pScale));
        let cnt = 0, sum = 0, maxD = 0;
        for (let y = py0; y <= py1; y++) for (let x = px0; x <= px1; x++) {
          const o = (y * pw + x) * 4;
          const d = (Math.abs(px[o] - base[o]) + Math.abs(px[o+1] - base[o+1]) + Math.abs(px[o+2] - base[o+2])) / 3;
          sum += d; cnt++;
          if (d > maxD) maxD = d;
        }
        return { slot: rec.slot, drawOrder: rec.drawOrder, meanD: cnt ? +(sum / cnt).toFixed(2) : null, maxD: +maxD.toFixed(1), px: cnt };
      });
      stats.sort((a, b) => b.meanD - a.meanD);
      emit('diff', { top: stats.slice(0, 20), zero: stats.filter((s) => s.meanD === 0).map((s) => s.slot) });
      emit('capture', { file: 'water_full' });
      await sleep(600);
      spine.autoUpdate = prevAuto;
      emit('done', { lobby: currentLobby, nSlots: slots.length, nDiff: stats.filter((s) => s.meanD > 0).length });
    } catch (e) {
      console.log('[interact-probe] ' + JSON.stringify({ tag: 'error', err: String(e?.message || e), stack: (e?.stack || '').split('\n').slice(1, 3).join(' | ') }));
    }
  };
}

init().then(() => (window.__probeWaterRun || window.__probeBeamRun || window.__probeRun)?.()).catch((e) => { console.error('[probe] init failed:', e); showErr(e); });
