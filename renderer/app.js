// CSP 不含 'unsafe-eval'：Pixi 8 預設用 new Function 產生 shader/UBO 同步程式碼，
// 這裡改載入官方 polyfill 版（純 JS 實作），否則 WebGLRenderer 直接拒絕啟動。
import 'pixi.js/unsafe-eval';
import { Application, Assets, Texture, Sprite, MeshSimple, Container, BlurFilter, ColorMatrixFilter, Cache, UniformGroup, GlProgram, Filter, BufferImageSource, RenderTexture, Mesh, MeshGeometry, Shader, UPDATE_PRIORITY, Rectangle, Matrix } from 'pixi.js';
import { Spine, ScaleTimeline, SpineTexture, DrawOrderTimeline } from '@esotericsoftware/spine-pixi-v8';
import { BatchableSpineSlot } from '@esotericsoftware/spine-pixi-v8/dist/BatchableSpineSlot.js';
import { initSpineNoise, spineNoiseRoute, tickSpineNoise } from './spine_noise.js';   // 工單18 T9
import { Vector2, Skeleton, Physics } from '@esotericsoftware/spine-core';
import { i as initClickFx } from '../assets/clickfx/clickFx.js';
import { initClickFxTouchEffect } from './clickfx-touch-effect.js';
import { createDsfxQuad, createDsfxMesh, createSubdividedQuadGeometry, dsfxBindingFor, DSFX_FAMILIES, updateDsfxTime, releaseDsfxMesh } from './dsfx.js';
import { cdVecInto, distort1aVecs, doubleDistort1aVecs } from './custom-data.js';
// 背景模糊：SpineBlurPanel 7 廳逐廳 alpha + FxComputeBlur kernel（spineblur_verdict.json PROVEN）。
import { backdropBlurConfigFor, BLUR_CS_KERNEL, createBackdropBlur } from './backdrop-blur.js';
import { particleSortKey, drawZOldestFirst, drawZByDepth } from './particle-sort.js';
import { fetchWithRetry } from './net-retry.js';

window.addEventListener('error', (e) => console.error('[renderer][uncaught]', e.message, e.filename, e.lineno));
window.addEventListener('unhandledrejection', (e) => console.error('[renderer][unhandled]', e.reason));

const app = new Application();
// 診斷鉤子：像素探針需要 renderer.extract（見 tests/particle_pixels_probe_main.js）
window.__baApp = app;

// ---- minimal HUD refs ----
const hud = document.getElementById('hud');
const charNameEl = document.getElementById('charName');
const loadingEl = document.getElementById('loading');
const loadingText = document.getElementById('loadingText');

const errEl = document.getElementById('err');
const fadeEl = document.getElementById('fade');
const whiteFlashEl = document.getElementById('whiteflash');
const btnSkip = document.getElementById('btnSkip');
const btnHome = document.getElementById('btnHome');
const btnWallpaper = document.getElementById('btnWallpaper');
const navBar = document.getElementById('navBar');
const btnStudents = document.getElementById('btnStudents');
const sidePanel = document.getElementById('sidePanel');
const sbSearch = document.getElementById('sbSearch');
const sbList = document.getElementById('sbList');
const sbClose = document.getElementById('sbClose');
const sbSort = document.getElementById('sbSort');
let _sbSort = 'name';
try { _sbSort = localStorage.getItem('ba_sbSort') === 'top' ? 'top' : 'name'; } catch {}
// 2026-12-25（使用者要求）：「已選擇優先」＝核取方塊（可與名字／人氣排行並用，不是第三種排序鍵）。
let _sbSelFirst = false;
try { _sbSelFirst = localStorage.getItem('ba_sbSelFirst') === '1'; } catch {}
// UI 2.5：排序按鈕＝遊戲「Lv 下拉」盒（漏斗＋目前排序名稱），點了開「顯示設定」彈窗；排序方向另一顆按鈕即時切換。
let _sbDir = 'asc';
try { _sbDir = localStorage.getItem('ba_sbDir') === 'desc' ? 'desc' : 'asc'; } catch {}
function syncSbSort() {
  const el = document.getElementById('spSortLabel');
  if (el) el.textContent = t(_sbSort === 'top' ? 'picker.sortTop' : 'picker.sortName');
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
const btnCtlExport = document.getElementById('btnCtlExport');
const btnCtlSettings = document.getElementById('btnCtlSettings');
const btnCtlRank = document.getElementById('btnCtlRank');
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

// ---- UI 2.6（2026-12-20）模態對話框可及性共用：aria-hidden 同步＋焦點移入／focus trap／焦點歸還 ----
// 修 S02-F1/S04-F1/S05-F3/S08-F2（六個 role=dialog 打開時 aria-hidden 仍 true）、
// S03-F1/S04-F2/S07-F2（無 focus trap、開不焦點移入、關不歸還）、S07-F3（對話框缺可及名稱，HTML 補 aria-labelledby）。
const MODAL_TOP_ORDER = ['spHelpPop', 'spFilterPop', 'appConfirm', 'skipConfirm', 'rotateHint', 'volPanel', 'exportPanel', 'rankPanel', 'settingsPanel', 'infoPanel', 'sidePanel'];
const MODAL_FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
const _modalPrevFocus = new WeakMap();
let _sharedLobbyHint = null;
// 記住本次點擊的按鈕（click 捕捉階段）——程式化 .click() 不會移動 activeElement，
// 模態關閉時仍要能歸還焦點到「真正開啟它的按鈕」。
let _lastClickTarget = null;
window.addEventListener('click', (e) => {
  try {
    const t = e.target && e.target.closest ? e.target.closest('button,[role="button"],a') : null;
    if (t) { _lastClickTarget = t; setTimeout(() => { if (_lastClickTarget === t) _lastClickTarget = null; }, 0); }
  } catch {}
}, true);
function modalIsOpen(el) {
  if (!el) return false;
  if (el.id === 'appConfirm' || el.id === 'skipConfirm') return el.classList.contains('show');
  return el.classList.contains('open');
}
function modalTop() {
  if (document.body.classList.contains('preview-stage')) return null;   // 語音試播舞台：非模態（由播放條操作）
  for (const id of MODAL_TOP_ORDER) {
    const el = document.getElementById(id);
    if (modalIsOpen(el)) return el;
  }
  return null;
}
function modalFocusables(el) {
  if (!el) return [];
  return [...el.querySelectorAll(MODAL_FOCUSABLE)].filter((n) => {
    if (n.hidden || n.disabled) return false;
    const cs = getComputedStyle(n);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = n.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });
}
function modalOpened(el, trigger, focusEl) {
  if (!el) return;
  el.setAttribute('aria-hidden', 'false');
  const prev = (trigger && trigger.focus) ? trigger
    : (document.activeElement && document.activeElement !== document.body && document.activeElement.focus ? document.activeElement : null);
  if (prev) _modalPrevFocus.set(el, prev);
  else if (!_modalPrevFocus.has(el)) _modalPrevFocus.set(el, null);
  setTimeout(() => {
    if (!modalIsOpen(el) || modalTop() !== el) return;
    if (focusEl == null && el.contains(document.activeElement) && document.activeElement !== el) return;
    const tgt = focusEl || modalFocusables(el)[0] || el;
    try { tgt.focus({ preventScroll: true }); } catch { try { tgt.focus(); } catch {} }
  }, 30);
}
function modalClosed(el) {
  if (!el) return;
  el.setAttribute('aria-hidden', 'true');
  const prev = _modalPrevFocus.get(el);
  _modalPrevFocus.delete(el);
  if (!prev || !prev.isConnected || prev.disabled) return;
  setTimeout(() => {
    if (modalTop()) return;   // 已由另一個模態接手焦點
    try { if (prev.isConnected && !prev.disabled) prev.focus({ preventScroll: true }); } catch {}
  }, 30);
}
// Tab／Shift+Tab 只在最上層模態內循環（背景 HUD 不可被鍵盤觸發）
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab') return;
  const top = modalTop();
  if (!top) return;
  const fs = modalFocusables(top);
  if (!fs.length) { e.preventDefault(); return; }
  const first = fs[0], last = fs[fs.length - 1];
  const ae = document.activeElement;
  if (!top.contains(ae)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); return; }
  if (!e.shiftKey && ae === last) { e.preventDefault(); first.focus(); }
  else if (e.shiftKey && ae === first) { e.preventDefault(); last.focus(); }
}, true);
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
// ============================================================================
// Per-hall balloon padding — NGUI UISprite.left/right/top/bottomAnchor.absolute.
// PROVEN 2026-11-20 (sprite_anchor_verdict.json): each value is the bubble's
// padding relative to its aligned Label (target = Transform of Label;
// sprite.w = label.w + |L| + R, sprite.h = label.h + T + |B|). Talk uses
// Lobby_balloon, Think uses Lobby_balloon2. Generated from the 295-hall
// UnityPy re-extraction (extract_all_anchors.py / all_anchors.json, 919 sprites);
// stored lobby_ui_kit_v4.json anchors are all 0 due to a field-name bug
// (mAbsolute/mTarget/mRelative read instead of absolute/target/relative).
// Values: [padL, padR, padT, padB] = [|L|, R, T, |B|] * bs. A hall missing
// from this table falls back to the legacy constants (79,59,45,44)/(130,52,43,47).
// NOTE: BALLOON_PAD is kept as a pre-boot / no-network fallback only. At runtime
// the authoritative per-hall values come from assets/data/lobby_balloon_padding.json
// (extract_balloon_padding.py, 295 halls x talk/think, 885 sprites), loaded into
// BALLOON_PADDING_DATA in loadBootData(). For talk/think the two sources are
// bit-for-bit equal; the JSON additionally archives uitalk/Common_Balloon_Type2,
// which is flagged used_by_player=false and is not drawn by the Player.
const BALLOON_PAD = {
  'LobbyAiri':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyAkane':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyAkari':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyAko':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyAris':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyAru':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyAru_newyear':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyAsuna':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyAtsuko':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyAyane':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyAyane_multi':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyAzusa':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyAzusa_swimsuit':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0058':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0060':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0063':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0064':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0066':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0069':{Talk:[59,79,54,35],Think:[52,130,43,47]},
  'LobbyCH0070':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0071':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0079':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0080':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0081':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0082':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0086':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0087':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyCH0088':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0089':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0092':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyCH0095':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0098':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0099':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0100':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0101':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0107':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0109':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0110':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0113':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0114':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0123':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0124':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0135':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0137':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0138':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0139':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0141':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0144':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0145':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0152':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0155':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyCH0156':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0158':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyCH0159':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0160':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyCH0161':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyCH0163':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0164':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0165':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0166':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0167':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0169':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0170':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0172':{Talk:[79,59,54,35],Think:[130,52,57,33]},
  'LobbyCH0173':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0174':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0175':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0176':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0177':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0178':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0179':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0180':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0181':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0182':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0183':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0184':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0185':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0186':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0187':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0188':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0189':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0190':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0191':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0192':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0193':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0194':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0195':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0196':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0197':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyCH0198':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0200':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0201':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0202':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyCH0203':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyCH0204':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0205':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0209':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0210':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0211':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0214':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0215':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0216':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0217':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyCH0218':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0219':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0220':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0221':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0222':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0224':{Talk:[79,59,54,35],Think:[130,52,57,33]},
  'LobbyCH0225':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0228':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0229':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0230':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0231':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0232':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0233':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0235':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0238':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0239':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0240':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0242':{Talk:[79,59,54,35],Think:[130,52,57,33]},
  'LobbyCH0243':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0245':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0246':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0247':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0250':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0251':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyCH0255':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyCH0257':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyCH0258':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0259':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyCH0260':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0261':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0262':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0263':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0264':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0266':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyCH0267':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0268':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0269':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0270':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0271':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0273':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyCH0274':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0275':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0280':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyCH0281':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0282':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0284':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyCH0285':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0286':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0287':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0288':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0291':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0292':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0293':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyCH0294':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyCH0295':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyCH0296':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0297':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0300':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0301':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0302':{Talk:[79,59,54,35],Think:[130,52,57,33]},
  'LobbyCH0303':{Talk:[79,59,54,35],Think:[130,52,57,33]},
  'LobbyCH0304':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyCH0305':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0306':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0307':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0309':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0310':{Talk:[79,59,54,35],Think:[130,52,57,33]},
  'LobbyCH0317':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0318':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0319':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyCH0325':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH0326':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyCH0331':{Talk:[79,59,54,35],Think:[130,52,57,33]},
  'LobbyCH0332':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0333':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0334':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0335':{Talk:[79,59,54,35],Think:[130,52,57,33]},
  'LobbyCH0336':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyCH0337':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0344':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0345':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH0346':{Talk:[79,59,60,29],Think:[130,52,63,27]},
  'LobbyCH0347':{Talk:[79,59,60,29],Think:[130,52,63,27]},
  'LobbyCH0348':{Talk:[79,59,60,29],Think:[130,52,63,27]},
  'LobbyCH0355':{Talk:[79,59,60,29],Think:[130,52,63,27]},
  'LobbyCH0356':{Talk:[59,79,60,29],Think:[52,130,63,27]},
  'LobbyCH9996':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCH9997':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH9998':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCH9999':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyCherino':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyChinatsu':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyChise':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyCommon':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyCommonNight':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyEimi':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyErika':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyFuuka':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyHanae':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyHanako':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyHare':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyHaruka':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyHaruna':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyHasumi':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyHibiki':{Talk:[59,79,45,44],Think:[53,129,43,47]},
  'LobbyHihumi':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyHina':{Talk:[94,44,45,44],Think:[130,52,43,47]},
  'LobbyHinata':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyHiyori':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyHoshino':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyHoshino_multi':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyHoshino_swimsuit':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyIbuki':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyIori':{Talk:[51,87,45,44],Think:[53,129,43,47]},
  'LobbyIzumi':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyIzumi_swimsuit':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyIzuna':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyJuri':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyKaede':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyKarin':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyKayoko':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyKazusa':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyKirara':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyKirino':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyKoharu':{Talk:[79,59,45,44],Think:[130,52,57,33]},
  'LobbyKotama':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyKotori':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyMaki':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyMari':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyMarina':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyMashiro':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyMashiro_swimsuit':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyMidori':{Talk:[59,79,45,44],Think:[53,129,43,47]},
  'LobbyMimori':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyMisaki':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyMiyako':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyMoe':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyMomiji':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyMomoi':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyMutsuki':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyMutsuki_newyear':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyNagisa':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyNeru':{Talk:[59,79,45,44],Think:[53,129,43,47]},
  'LobbyNodoka':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyNonomi':{Talk:[60,78,54,35],Think:[130,52,57,33]},
  'LobbyNonomi_multi':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyPina':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyReizyo':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbySakurako':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbySaori':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbySaya':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbySaya_casual':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbySerika':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbySerika_multi':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbySerika_newyear':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbySerina':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyShigure':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyShimiko':{Talk:[79,59,54,35],Think:[130,52,57,33]},
  'LobbyShiroko':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyShiroko_multi':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyShiroko_ridingsuit':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyShizuko':{Talk:[59,79,54,35],Think:[52,130,57,33]},
  'LobbyShun':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbySumire':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbySuzumi':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyTomoe':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyTsubaki':{Talk:[54,84,54,35],Think:[54,128,57,33]},
  'LobbyTsurugi':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyUtaha':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyWakamo':{Talk:[59,79,45,44],Think:[52,130,43,47]},
  'LobbyYoshimi':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyYuuka':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'LobbyYuzu':{Talk:[79,59,54,35],Think:[130,52,57,33]},
  'LobbyZunko':{Talk:[54,84,45,44],Think:[54,128,43,47]},
  'SC11000_01':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'SC12000_01_01':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'SC12000_01_02':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'SC12000_02':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'SC200004_01':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'SC200004_02':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'SC211000_01':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'SC51000_01':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'SC51000_02':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'SC52000_01':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'SC52000_02':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'SC61000_01':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'SC62000_01':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'SC63000_01':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'SC90002000_01':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'SC90002000_02':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'SC90002000_03':{Talk:[79,59,45,44],Think:[130,52,43,47]},
  'SC90002000_04':{Talk:[79,59,45,44],Think:[130,52,43,47]},
};
// Authoritative per-hall padding loaded from assets/data/lobby_balloon_padding.json
// in loadBootData(). Declared here (inside the balloon block) so the pure-node
// padding probe can extract this whole region and inject it with its own data.
// Shape: { hallKey: { talk:{L,R,T,B,...}, think:{L,R,T,B,...}, uitalk:{...} } }.
let BALLOON_PADDING_DATA = null;
// Return [padL, padR, padT, padB] in UI units for a lobby+dtype (fallback = legacy).
function balloonPadding(lobby, isThink) {
  const field = isThink ? 'think' : 'talk';
  if (BALLOON_PADDING_DATA) {
    // JSON is the authority once boot data is loaded. Stored L/R/T/B are already
    // positive padding (|absolute|); see _meta.sign_rule in the data file.
    const f = BALLOON_PADDING_DATA[lobby] && BALLOON_PADDING_DATA[lobby][field];
    if (f && Number.isFinite(f.L) && Number.isFinite(f.R) &&
        Number.isFinite(f.T) && Number.isFinite(f.B)) {
      return [f.L, f.R, f.T, f.B];
    }
    // Data loaded but this hall/field is absent → legacy constants.
    return isThink ? [130, 52, 43, 47] : [79, 59, 45, 44];
  }
  // Pre-boot / no-network fallback: the embedded table (identical to the JSON
  // for talk/think), then the legacy constants for a hall in neither source.
  const dtype = isThink ? 'Think' : 'Talk';
  const row = BALLOON_PAD[lobby] && BALLOON_PAD[lobby][dtype];
  return row || (isThink ? [130, 52, 43, 47] : [79, 59, 45, 44]);
}
// Apply the same per-hall padding to the live DOM balloon (index.html CSS keeps
// the legacy values as a fallback before JS wiring / if this helper is skipped).
// CSS shorthand order is top right bottom left; keep scale responsive via var(--bs).
function applyBalloonPadding() {
  const isThink = chatDialog.dataset.dtype === 'Think';
  const [pL, pR, pT, pB] = balloonPadding(currentLobby, isThink);
  chatDialog.style.padding =
    `calc(${pT} * var(--bs)) calc(${pR} * var(--bs)) calc(${pB} * var(--bs)) calc(${pL} * var(--bs))`;
}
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
  post:      { 'zh-TW': '濾鏡效果',      'zh-CN': '滤镜效果',  'ja': 'フィルター効果',      'en': 'Filter',               'ko': '필터 효과' },
  // 首頁底部導覽列新增兩項＋值日生（UX-SPEC §2）
  home:      { 'zh-TW': '首頁',          'zh-CN': '首页',      'ja': 'ホーム',              'en': 'Home',                 'ko': '홈' },
  duty:      { 'zh-TW': '值日生',        'zh-CN': '值日生',    'ja': '当番',                'en': 'Duty students',        'ko': '당번' },
  wallpaper: { 'zh-TW': '桌布',          'zh-CN': '壁纸',      'ja': '壁紙',                'en': 'Wallpaper',            'ko': '배경화면' },
  rank:      { 'zh-TW': '人氣排行',      'zh-CN': '人气排行',  'ja': '人気ランキング',      'en': 'Top lobbies',          'ko': '인기 순위' },
  // 2026-12-27：#navBar 的 aria-label（原寫死繁中「底部導覽」）→ 跟介面語言五語
  navAria:   { 'zh-TW': '底部導覽',      'zh-CN': '底部导航',  'ja': 'ボトムナビゲーション', 'en': 'Bottom navigation',    'ko': '하단 내비게이션' },
  voiceLang: { 'zh-TW': '語音',          'zh-CN': '语音',      'ja': 'ボイス',              'en': 'Voice',                'ko': '보이스' },
  // NIGHT-SPEC §2：首頁右上第二列日夜兩段式開關（純文字標籤，無自繪太陽／月亮圖示）；下方 3 項＝2026-12-29 #wpTimeToggle 的 aria／title 五語
  wpDay:     { 'zh-TW': '白天',          'zh-CN': '白天',      'ja': '昼',                  'en': 'Day',                  'ko': '낮' },
  wpNight:   { 'zh-TW': '夜晚',          'zh-CN': '夜晚',      'ja': '夜',                  'en': 'Night',                'ko': '밤' },
  wpAuto:    { 'zh-TW': '自動',          'zh-CN': '自动',      'ja': '自動',                'en': 'Auto',                 'ko': '자동' },
  wpTogAria: { 'zh-TW': '日夜切換',      'zh-CN': '日夜切换',  'ja': '昼夜切替',            'en': 'Day/night switch',     'ko': '낮/밤 전환' },
  wpAutoTip: { 'zh-TW': '依本機時鐘 07:00–19:00 白天、其餘夜間（套用到工作頁屬推論）', 'zh-CN': '依本机时钟 07:00–19:00 白天、其余夜间（套用到工作页属推论）', 'ja': '本機時計で 07:00–19:00 は昼、それ以外は夜（ワークページへの適用は推論）', 'en': 'Local clock 07:00–19:00 = day, otherwise night (applying this to the work page is inferred)', 'ko': '로컬 시계 07:00–19:00은 낮, 그 외는 밤 (워크 페이지 적용은 추론)' },
  wpTimeTip: { 'zh-TW': '%cur%｜%auto%＝本機時鐘 07:00–19:00 %day%（套用到工作頁屬推論）', 'zh-CN': '%cur%｜%auto%＝本机时钟 07:00–19:00 %day%（套用到工作页属推论）', 'ja': '%cur%｜%auto%＝本機時計 07:00–19:00 %day%（ワークページへの適用は推論）', 'en': '%cur%｜%auto%＝07:00–19:00 local time %day% (applying this to the work page is inferred)', 'ko': '%cur%｜%auto%＝로컬 시계 07:00–19:00 %day% (워크 페이지 적용은 추론)' },
  voiceJp:   { 'zh-TW': '日語',          'zh-CN': '日语',      'ja': '日本語',              'en': 'JP',                   'ko': '일본어' },
  voiceKr:   { 'zh-TW': '韓語',          'zh-CN': '韩语',      'ja': '韓国語',              'en': 'KR',                   'ko': '한국어' },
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
  setLabel('home', btnHome);
  setLabel('duty', btnStudents);
  setLabel('wallpaper', btnWallpaper);
  const wt = document.getElementById('wpTimeToggle');
  if (wt) {
    const d = wt.querySelector('[data-v="day"]'), n = wt.querySelector('[data-v="night"]'), a = wt.querySelector('[data-v="auto"]');
    if (d) d.textContent = ctlText('wpDay');
    if (n) n.textContent = ctlText('wpNight');
    if (a) { a.textContent = ctlText('wpAuto'); a.title = ctlText('wpAutoTip'); }
    // 說明文字明寫「套用到工作頁屬推論」（Landing-SPEC §6）：自動＝本機時鐘 07:00–19:00 白天
    // （近似伺服器時間；遊戲常數 LobbyDayTimeFrom=7／LobbyNightTimeFrom=19）；三種模式都帶推論說明，title／aria 五語走 CTL_I18N。
    const cur = wpTimeModeRaw() === 'auto' ? `${ctlText('wpAuto')}（07:00–19:00 ${ctlText('wpDay')}）` : ctlText(wpVariant === 'night' ? 'wpNight' : 'wpDay');
    wt.setAttribute('aria-label', ctlText('wpTogAria')); wt.title = ctlText('wpTimeTip').replace('%cur%', cur).replace('%auto%', ctlText('wpAuto')).replace('%day%', ctlText('wpDay'));
  }
  // UI 2.6（S05-F1）：全螢幕鈕也要跟介面語言（原本 applyCtlI18n 漏了它，切 EN 仍是「全螢幕」）
  setLabel(!!document.fullscreenElement ? 'fullExit' : 'full', btnCtlFull);
  const vl = document.getElementById('ctlVoiceLbl');
  if (vl) vl.textContent = ctlText('voiceLang');
  // 2026-12-27：#navBar 的 aria-label 原寫死繁中「底部導覽」→ 跟介面語言（CTL_I18N.navAria 五語）
  const nb = document.getElementById('navBar');
  if (nb) nb.setAttribute('aria-label', ctlText('navAria'));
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
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 5000);   // UI 2.5k（P12）：遊戲氣泡 t=0..5s 穩定、5.33 起 0.5s 淡出
}

function showErr(msg) {
  console.error('[renderer]', msg?.stack || msg);
  // UI 2.5k（P12）：會中斷的錯誤改開遊戲「通知」框（單顆確認）；errEl 只當沒有確認框時的 fallback
  if (typeof showConfirm === 'function' && document.getElementById('appConfirm')) {
    showConfirm({ msg: String(msg), ok: t('dlg.ok'), single: true });
    return;
  }
  errEl.style.display = 'block';
  errEl.textContent = String(msg);
}
function hideErr() {
  errEl.style.display = 'none';
  errEl.textContent = '';
  const box = document.getElementById('appConfirm');
  if (box?.classList.contains('show') && box.classList.contains('err-notice')) closeConfirm(false);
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
const CHAR_ID_BY_NAME = new Map();   // 工單33：角色名→CharacterId（dialog 樣式鍵轉換用）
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
// 工單14 F4（C11）：遊戲兩個 shader 家族的頂點輸入都沒有 dark 通道 ⇒ 遊戲完全忽略 darkColor
// （conformance_table.md C11：7 廳 8 槽）。Spine.from 預設不開 darkTint；darkTint=on 保留 A/B 對照。
const DARK_TINT_MODE = /(?:^|[?&])darkTint=on/.test(location.hash + location.search) ? undefined : false;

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
// 工單14 F1（C3）：G2L 分流下推到「頁」粒度——official 頁（418）做 G2L；MX 頁（268）直通
// 零轉換（spec/spine_render_spec.md §C.1/§C.2；編譯 ESSL 對照：official 三項式 vs
// mx_standard `vs_COLOR0 = in_COLOR0`；U1 反組譯 0x2E75DBC 證實 CPU 端無色彩補償）。
// 頁家族表 data/spine_page_family.json（13 班 census 生成）；受影響 98 廳＝97 MX-only＋fuuka 混用。
let VC_G2L_ACTIVE = false;   // loadLobby 依 RENDER_MODE 更新（模組載入期先關）
const PAGE_FAMILY_CACHE = {};   // lobby -> { pages, default_family, mixed, screen_material }
let PAGE_FAMILY_LOAD = null;
function loadPageFamily() {   // 工單14 F1：惰性載入（同 loadMatFamily 模式）
  if (!PAGE_FAMILY_LOAD) {
    PAGE_FAMILY_LOAD = fetch(assetUrl('assets/data/spine_page_family.json'))
      .then((r) => r.json())
      .then((t) => { Object.assign(PAGE_FAMILY_CACHE, t.lobbies || {}); log('[c3] 頁家族載入：' + Object.keys(PAGE_FAMILY_CACHE).length + ' 廳'); return t; })
      .catch((e) => { log('[c3] 頁家族載入失敗（全退 official/G2L 保守）: ' + (e?.message || e)); return null; });
  }
  return PAGE_FAMILY_LOAD;
}
const _pageFamLogOnce = new Set();
// slot→頁家族＋blend 覆蓋（C3 頂點色分流、C9 頁材質乘法、C10 screen 退 normal）。
// 回傳 { fam, blendMode }；fam=null＝查不到（保守＝official 語義：G2L）。
// 呼叫點＝BatchableSpineSlot.setData patch（SpinePipe.js:124-129 逐 slot 打包處）。
function pageConformanceOverride(spineObj, cacheData, blendMode) {
  let fam = null;
  let tbl = null;
  try {
    tbl = (spineObj && spineObj.__baLobby) ? PAGE_FAMILY_CACHE[spineObj.__baLobby] : null;
    if (cacheData.__baFam !== undefined) {
      fam = cacheData.__baFam;   // per-attachment memo（attachment→region→page 恆定）
    } else {
      let pageName = null;
      const dash = String(cacheData.id).indexOf('-');
      const slot = spineObj?.skeleton?.slots?.[+String(cacheData.id).slice(0, dash)];
      pageName = slot?.attachment?.region?.page?.name || null;   // 工單14 F1 指定路徑
      if (tbl && pageName && tbl.pages[pageName]) fam = tbl.pages[pageName];
      else if (tbl) {
        fam = tbl.default_family;   // 拿不到頁名 → 廳唯一家族；混用廳 default=official（保守）
        if (tbl.mixed && pageName == null && !_pageFamLogOnce.has(spineObj.__baLobby)) {
          _pageFamLogOnce.add(spineObj.__baLobby);
          log(`[c3] ${spineObj.__baLobby}: 混用廳 slot 頁名拿不到（${cacheData.id}）→ 退 official/G2L（保守）`);
        }
      }
      cacheData.__baFam = fam;
    }
  } catch { fam = null; }
  let bm = blendMode;
  if (fam === 'multiply') bm = 'multiply';                                  // C9：頁材質優先
  else if (bm === 'screen' && tbl && !tbl.screen_material) bm = 'normal';   // C10：全庫僅 ch0166 有 screen 材質
  return { fam, blendMode: bm };
}
// 頂點色打包核心（工單14 抽出供單元測試；getter 與測試共用同一實作）。
// pageFam：'official'|'multiply'|null → G2L；'mx' → 直通。vcG2lActive=false → plain 原始邏輯。
function packSpineSlotColor(slotColor, parentColor, parentAlpha, pageFam, vcG2lActive) {
  const mixedA = (slotColor.a * parentAlpha) * 255;
  let r = slotColor.r, g = slotColor.g, b = slotColor.b;
  if (vcG2lActive) {
    if (pageFam === 'mx') {
      // 工單14 F1（C3）：MX 頁直通——gamma 值直接進線性合成（遊戲 MX shader 零轉換語義）。
      // 打包風格與 official 分支同款（round＋clamp），僅不套 GAMMA_TO_LINEAR。
      if (parentColor !== 0xFFFFFF) {
        r *= (parentColor & 0xFF) / 255;
        g *= ((parentColor >> 8) & 0xFF) / 255;
        b *= ((parentColor >> 16) & 0xFF) / 255;
      }
      const R = Math.min(255, Math.max(0, Math.round(Math.max(r, 0) * 255)));
      const G = Math.min(255, Math.max(0, Math.round(Math.max(g, 0) * 255)));
      const B = Math.min(255, Math.max(0, Math.round(Math.max(b, 0) * 255)));
      return ((mixedA << 24) | (B << 16) | (G << 8) | R);
    }
    // official / multiply / 未知（保守）：G2L（既有行為，§C.1/§C.3）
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
}
// 工單18 T9：spine noise（MX 時間動畫材質）逃生閘——URL `spineNoise=0` 關閉分流
//（＝回現狀靜態外觀，A/B 用）；預設 on。renderer 非 WebGL 時 initSpineNoise 內再擋。
//（typeof location 防護：單元測試會抽出此段在 node 裡 eval。）
const SPINE_NOISE_ON = (typeof location === 'undefined') ? true
  : !/(?:^|[?&])spineNoise=0/.test(location.hash + location.search);
if (HDR_MODE && !/(?:^|[?&])vcg2l=0/.test(location.hash + location.search) && !(globalThis.__BA_TEST_DISABLE_VCG2L)) {
  // blend/頁家族 patch（工單14 F2/F3）：setData 是 SpinePipe 逐 slot 打包點（SpinePipe.js:129），
  // blendMode 參數來自 spineBlendModeMap[slot.data.blendMode]（SpinePipe.js:124）。
  const _origSetData = BatchableSpineSlot.prototype.setData;
  BatchableSpineSlot.prototype.setData = function (renderable, cacheData, blendMode, roundPixels) {
    const ov = pageConformanceOverride(renderable, cacheData, blendMode);
    this._baPageFam = ov.fam;   // color getter 的 C3 分流依據
    const r = _origSetData.call(this, renderable, cacheData, ov.blendMode, roundPixels);
    // 工單18 T9：noise 頁分流到自訂 batcher（在 _origSetData 之後——它會改寫 batcherName）。
    if (SPINE_NOISE_ON) {
      const nk = spineNoiseRoute(renderable, cacheData);
      if (nk) this.batcherName = nk;
    }
    return r;
  };
  Object.defineProperty(BatchableSpineSlot.prototype, 'color', {
    get() {
      return packSpineSlotColor(this.data.color, this.renderable.groupColor, this.renderable.groupAlpha, this._baPageFam, VC_G2L_ACTIVE);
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
  // pmaBake=2：**對照遊戲 shader 的組合**——貼圖給「未預乘的線性值」，
  // 由 spine 的 `_STRAIGHT_ALPHA_INPUT` 在 fragment 內自己乘 tex.a
  // （frag.rgb = tex.rgb × tex.a × v.rgb）。pmaBake=1 只拿掉預乘卻仍宣告
  // premultiplied → shader 不再乘 → 整張過亮（實測全圖 mean 224.7 vs 遊戲 210.0）。
  // 工單20：兩個旗標必須在 texel 迴圈「之前」算好——原本宣告在迴圈尾端（L717-718），
  // 讓 `if (noPma)` 踩 TDZ、每頁第一個 texel 就 ReferenceError，三處呼叫點 try/catch
  // 吞掉 ⇒ 整頁 bake 從未執行，sRGB byte 被當線性值送進 hdrRT ⇒ 全圖白霧。
  const BAKE2 = /(?:[&?#])pmaBake=2/.test(location.hash + location.search);
  const noPma = pmaBake || BAKE2;
  for (const page of atlas.pages) {
    const p = await hdrPageData(base + page.name);
    const out = new Uint16Array(p.w * p.h * 4);
    // 頁面烘焙乘數語義：straight=線性域預乘（×a）；PMA=gamma 域預乘後線性化（G2L(rgb×a)）
    for (let i = 0, j = 0; i < p.u8.length; i += 4, j += 4) {
      const a = p.u8[i+3] / 255;
      let r = p.u8[i] / 255, g = p.u8[i+1] / 255, b = p.u8[i+2] / 255;
      if (noPma) {
        r = GAMMA_TO_LINEAR(r); g = GAMMA_TO_LINEAR(g); b = GAMMA_TO_LINEAR(b);   // m=1/2：無預乘
      } else {
        // 兩族統一：線性域預乘 = G2L(rgb)×a（十一輪更正，見函式頭註）
        r = GAMMA_TO_LINEAR(r) * a; g = GAMMA_TO_LINEAR(g) * a; b = GAMMA_TO_LINEAR(b) * a;
      }
      out[j] = toHalf(r); out[j+1] = toHalf(g); out[j+2] = toHalf(b); out[j+3] = toHalf(a);
    }
    const src = new BufferImageSource({ resource: out, width: p.w, height: p.h, format: 'rgba16float',
      alphaMode: BAKE2 ? 'straight-alpha' : 'premultiplied-alpha' });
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

// ── 可見寬（spine 單位）：3000（2026-11-01 重校）──
// 舊值 2800 的註解自承是「目測值反解 D=120」，而 D=120 與 boot 相機 far=100
// 矛盾（角色會在遠平面外）→ 那個推導是錯的，但它**碰巧算對了總量**：
// 用同一種量法（綠色遮罩取兩顆眼球的質心距離）對 4 張遊戲幀與我們舊版截圖量：
//   game  g02/g28/game_15s/game_16s = 130.0 / 129.5 / 129.8 / 130.0  → 129.82
//   ours  ours_0 / ours_1           = 131.0 / 131.3                 → 131.15
//   ⇒ 舊版只大 1.02%（單一 aspect，1.836:1，1920×1046）
// 但舊版沒有 aspect 層；把新實作的 UIManualScaleByAspect（×1.0596 @1.836:1）
// 算進去，基準必須同步放大：2800 × 1.0102 × 1.0596 = 2997.2 → **3000**（殘餘 +0.10%）。
// 3000 同時是個整數 authored 值，比 2800 更像真值。
// 交叉驗證：boot level1 的 UI Root（z=11.43、scale=0.0007864727）推出的可見高
// 2543 spine 單位 ⇒ 寬 3391——與量測差 13%，故**不採用**那條鏈（大廳的執行期
// 父階層不在 prefab 內，靜態取不到；UI Root 只是候選之一）。
const VISIBLE_W_SPINE = 3000;

// ── UIManualScaleByAspect：遊戲對大廳角色容器的 aspect 縮放（2026-11-01 APK 取證）──
// 每個大廳 prefab 都掛一個 UIManualScaleByAspect，scaleTransforms 指向
// HanakoLobbySpine 這類「角色容器」節點。序列化值（275/277 廳有）：
//   mostWideScale   = 1.0   （Header：「19.5:9 일 때의 확대량」）
//   mostNarrowScale = 1.15  （Header：「4:3 일 때의 확대량」，274/277 廳）
// 公式取自 native `UIManualScaleByAspect.Refresh`（libil2cpp 0x3B6DE20，
// 主路徑 0x3B6E044–0x3B6E0C8）：把 aspect 從 MostWide(2.1667) 線性映射到
// MostNarrow(1.3333)，t 夾在 [0,1]，再 scale = 1 + (mostNarrowScale−1)·t。
// 也就是：19.5:9 → ×1.0、4:3 → ×1.15、更窄一律 ×1.15、更寬一律 ×1.0。
//
// 預設**開啟**：基準已由 authored 值釘住（VISIBLE_W_SPINE，見上方），
// 這一層是遊戲實作的事實，沒有理由關掉。`?aspectScale=off` 可 A/B。
const ASPECT_SCALE_OFF = /(?:[&?#])aspectScale=off/.test(location.search + location.hash);
const ASPECT_WIDE = 2.1666667;      // ScreenService.MostWideAspectRatio
const ASPECT_NARROW = 1.3333333;    // ScreenService.MostNarrowAspectRatioDefault
let LOBBY_ASPECT = null;            // { lobby: {wide, narrow} }
const _UNSET = Symbol('unset');   // 哨兵：不能用 null（資料未載入時 null===null 會讓快取判斷失效）
let _aspectLower = null, _aspectFor = _UNSET;

// GCL fix M7：回傳目前 aspect 插值 t（0=MostWide、1=MostNarrow），供逐 node 位移。
function aspectT(vw, vh) {
  if (!vh) return 0;
  const a = vw / vh;
  if (a >= ASPECT_WIDE) return 0;
  if (a <= ASPECT_NARROW) return 1;
  return (ASPECT_WIDE - a) / (ASPECT_WIDE - ASPECT_NARROW);
}
// 找當前廳的 UIManualScaleByAspect offset node（Talk/Think）。
function aspectNodeFor(lobby, name) {
  const rec = LOBBY_ASPECT?.[lobby] || LOBBY_ASPECT?.[String(lobby).toLowerCase()];
  return (rec?.nodes || []).find((n) => n.name === name) || null;
}
function aspectScaleFor(lobbyKey, vw, vh) {
  if (ASPECT_SCALE_OFF || !vh) return 1;
  // 資料鍵是小寫目錄名（hanako_home），lobby_index 是混合大小寫（Hanako_home）
  // → 建一張小寫索引（275 筆，成本可忽略）。
  if (_aspectFor !== LOBBY_ASPECT) {
    _aspectLower = new Map();
    for (const [k, v] of Object.entries(LOBBY_ASPECT || {})) _aspectLower.set(k.toLowerCase(), v);
    _aspectFor = LOBBY_ASPECT;
  }
  const rec = LOBBY_ASPECT?.[lobbyKey] || _aspectLower.get(String(lobbyKey).toLowerCase());
  const narrow = rec ? rec.narrow : 1.15;   // 沒有資料 → 用 274/277 廳的標準值
  const wide = rec ? rec.wide : 1.0;
  const aspect = vw / vh;
  if (aspect >= ASPECT_WIDE) return wide;
  if (aspect <= ASPECT_NARROW) return narrow;
  const t = (ASPECT_WIDE - aspect) / (ASPECT_WIDE - ASPECT_NARROW);
  // 兩端各用各的端點值（wide 端 9 廳不是 1.0，native 對稱處理）
  return wide + (narrow - wide) * t;
}

// ── 2026-12-26（使用者要求）：「彩奈的大廳」＝遊戲「任務」畫面的 Arona workpage spine ──
// 來源 bundle：assets-_mx-spinebackground-arona_workpage_daytime_02（2026-03-24，skel/atlas/2 png，
// 由 scripts/install_arona_lobby.py 安裝為 assets/spine/Arona_home）。骨架本身＝教室背景＋彩奈＋普拉娜
// （不含任務畫面的按鈕 UI）。
// 2026-12-26（使用者追問「把她在這場合的互動、語音、BGM 從遊戲資料堆挖出來」）：
//   · 狀態機／互動＝prefab UIWorkAronaScene_02_Day 的 SpineSceneActor（7 個 actor）＋ il2cpp 反組譯
//   · 對話／語音＝ExcelDB CharacterDialogDB（DialogCategory 12/18/19/20/51/54/78）＋ VoiceDB
//   · BGM＝BGMUI xxhash32("UIWork") → BGMId 22 → Audio/BGM/Theme_22
//   全數由 scripts/install_arona_workpage.py 抽成 assets/data/arona_workpage.json。
// 骨架的 All_Layer 在 y=-500（不是大廳相機線 962；內容仍以 y≈962 為螢幕中線）→ 取景用 cameraY 962。
const WORKPAGE_LOBBIES = {
  Arona_home: {
    bgAnim: 'Idle_background_00',   // track 0（SkeletonAnimation.animationName，loop）
    bgm: 'Theme_22.ogg',            // BGMUI(UIWork) → BGMId 22 → Audio/BGM/Theme_22
    cameraY: 962,
  },
};
function workpageFor(lobbyKey) {
  return (lobbyKey && WORKPAGE_LOBBIES[lobbyKey]) || null;
}
// 2026-12-26（使用者要求）：啟動預設大廳＝彩奈的大廳（除非 URL hash 明確指定 lobby=）。
const DEFAULT_START_LOBBY = 'Arona_home';
let WP_DATA = null;   // assets/data/arona_workpage.json（狀態機／對話／語音表）
let WP_NAV_LINES = null;  // assets/data/arona_nav_lines.json（app-written 導覽台詞，只給 wpNavSay）
// Landing-SPEC §3：工作頁說話口型（SpineLipsyncDBSchema → install_arona_lipsync.py）。
// voices[clip 名] = { voiceId, characterId, items:[{begin,end,shape}] }（begin/end＝百分之一秒）；
// mouthAttachments 記兩個站姿立繪骨架的嘴形 attachment 實名（彩奈 Mouse_01..13、普拉娜 Mouth_01..12）。
let WP_LIPSYNC = null;

let sceneXTarget = 0;        // 場景內容水平置中目標（stabilize 依動畫表演空間校正）
let sceneBiasY = 0;
let cameraTargetY = 0;       // 相機線骨架（Camera_Pos/Root/All_Layer）的 setup-pose 世界 Y
let fitted = false;
// ⚠️ 2026-11-08 撤回「相機線每幀跟隨」（WO32-§B (vi)）。
// 原構想是把 All_Layer 的 runtime worldY 每幀餵給 sceneBiasY，但使用者目視
// 「鏡頭整個偏掉」⇒ 親手看 T12 逐幀表才發現框架錯了：
//   All_Layer 是 **skeleton 內部的一根骨骼**，它帶動的是它底下的 slot；
//   sceneBiasY 卻是 **spine 容器** 的定位項（spine.y += vh*0.5 + sceneBiasY ...）。
// t=0 時 All_Layer ty=3436、tx=-2257、scale=2.39（setup 是 962/1.0）
// ⇒ 把骨骼的內部運動外推成容器位移，開場就把整張畫面甩出視窗。
// 正確行為＝fitScene() 用 boneWorldY(setup pose) 算一次常數 962×charScale，
// 這正是 WO32-§A 交付、使用者已目視接受過的狀態。不再是 no-op，是**不該做**。


let downTime = 0;
let downPos = null;
let longPressTimer = null;
let patting = false;
let userActiveAt = 0;
let idleTimer = null;
// HUD idle 的正確語義：任何輸入都是活躍（立刻清除 idle＋刷新時間＋重起計時），
// 只有真正安靜 2.6 秒才進 idle。舊寫法在事件裡拿過期時間戳判斷，導致第一次
// 移動反而關掉 HUD 點擊（且 pointermove 從不刷新，觸控拖曳後 HUD 會卡死）。
const HUD_IDLE_MS = 75000; let hudManualHidden = false;   // UI 2.5e（P15）：遊戲實測 >70s → 取下界 75s；手動隱藏旗標
function markUserActive() {
  userActiveAt = performance.now(); hud.classList.remove('idle'); clearTimeout(idleTimer);
  if (hudManualHidden) return;   // 手動隱藏態：點畫面只觸發角色對話、不還原（GAME_UI_SPEC §10.5）
  idleTimer = setTimeout(() => hud.classList.add('idle'), HUD_IDLE_MS);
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

// ── 工作頁縮放＝遊戲真值（2027-01-01；預設開，?wpScale=off 回舊公式 A/B）──
// 遊戲的工作頁（UIWork Arona 場景）沒有 UIManualScaleByAspect：prefab 210 MB typetree 全掃 0 命中、
// libil2cpp 全 .text 窮舉（工作頁類別無 AddComponent、不讀 screenSize／ScreenService；level1 UIRoot
// 元件＝UIManager／UIPanel／UIRoot／CameraFovScaler）——notes_arona_workpage_aspect_verdict.md §0–§5。
// ⇒ 遊戲工作頁的 spine px/單位＝NGUI 的 vh/activeHeight（UIRoot.get_activeHeight 0x1C4D4DC：
// aspect<2960/1440 取 round(2960/aspect)，否則 manualHeight=1440；桌面 IndicatorBarRatio=0）；
// 超寬帶（aspect>2960/1440）InitSpine 補掛的 UIBackgroundExtender（0x3B6BA18）再乘
// min(2.1667, aspect)/(2960/1440)。1920×1040 → 0.648784（舊公式給 0.676923，大 4.34%）。
// 工作頁的對話泡（positionWorkpageChat）、點擊熱區（wpColliderRect）、立繪（spine 子節點）全以
// 骨架／UI 單位乘 charScale 定位，隨本值等比縮放、無需重校。一般廳不受影響（仍走 aspect 層）。
const WP_SCALE_GAME = !/(?:[&?#])wpScale=off/.test(location.search + location.hash);
const WP_STD_ASPECT = 2960 / 1440;   // ScreenService.StandardAspectRatio（UIRoot manualWidth/manualHeight）
// UIRoot.get_activeHeight（與 initLobbyParticles 的 wpActiveH 同式）
function wpActiveHeight(vw, vh) {
  if (!vh) return 1603;
  const asp = vw / vh;
  return Math.round(asp < WP_STD_ASPECT ? 2960 / asp : 1440);
}
// 回傳工作頁在「遊戲真值」下的 charScale；非工作頁或未開旗標 → 0（呼叫端 fallback 預設公式）
function wpKprojScale(lobbyKey, vw, vh) {
  if (!WP_SCALE_GAME || !workpageFor(lobbyKey)) return 0;
  const asp = vw / vh;
  let s = vh / wpActiveHeight(vw, vh);
  if (asp > WP_STD_ASPECT) s *= Math.min(ASPECT_WIDE, asp) / WP_STD_ASPECT;
  return s;
}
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
    // 彩奈的大廳（workpage）：骨架的 All_Layer 在 y=-500（不是大廳相機線），內容仍以 y≈962 為螢幕中線
    const wp = workpageFor(currentLobby);
    cameraTargetY = wp ? wp.cameraY : (camPos ? boneWorldY(camPos) : 962);   // 962 = 遊戲標準相機線
    // 遊戲相機為透視（CameraFovScaler 保持水平 fov 恆定，SPEC §2.1），可見高 =
    // 2·D·tan(vfov/2)；以 spine 單位計除數 = 200·tan(5°)·4/3·D = 23.33·D。
    // 2800 目測值反解 D=119.99 ≈ 120（整數 authored 值）；舊 2900 反解 D=124.3
    // 不整 → 2800 為真值。D=120 → 16:9 可見高 1574.8 spine 單位。
    // 水平 fov 恆定 ⇒ 可見寬固定 2800 spine 單位：charScale = vw/2800。
    // （16:9 時 = vh/1575，與舊值一致；非 16:9 時舊 vh/1575 會過度放大，
    //   實測 1.2565:1 下 ~1.42×——CH0230 與實機錄影並排比對發現。）
    //
    // 2026-11-01（APK 取證）：boot 場景的常駐相機是 perspective、vfov 10°、
    // near 9 / far 100；lobby_camera_config 的 SetClipPlane=0／SetFieldOfView=0
    // ⇒ 大廳不改這三個值。**far=100 意味 D<100，與上式反解的 D=120 矛盾**——
    // 除數裡的「200」＝2×節點 scale 100 這個假設尚未被 authored 值證實。
    // 2800 暫時不動（單一 aspect 的錄影量測不足以分離兩個未知數），但新增
    // 遊戲確實有的 UIManualScaleByAspect 層（見 aspectScaleFor）做 A/B。
    charScale = vw / VISIBLE_W_SPINE;
    // 工作頁（預設；?wpScale=off 關閉，見 wpKprojScale）：遊戲工作頁沒有 aspect 層 → vh/activeHeight，不乘 aspScale。
    const wpK = wpKprojScale(currentLobby, vw, vh);
    if (wpK) charScale = wpK;
    const aspScale = wpK ? 0 : aspectScaleFor(currentLobby, vw, vh);
    if (aspScale) charScale *= aspScale;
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
        // 背景填滿視窗：內容中心對齊視窗中心。
        setTransform(bg, sceneXTarget, vh * 0.5 - bgCenterY * s);
      }
      if (scene) {
        if (bg) {
          // 前景場景與背景同世界座標系：相對背景中心偏移
          setTransform(scene, sceneXTarget + (sceneCenterX - bgCenterX) * s,
            vh * 0.5 + (sceneBoundsCenterY - bgCenterY) * s);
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
  let v = DIALOG_TYPES[voiceId] ?? DIALOG_TYPES[voiceId.toLowerCase()];
  if (v === undefined && CHAR_ID_BY_NAME && typeof voiceId === 'string') {
    // 工單33 §T（2026-11-08）：dialog 表鍵＝<charId>_MemorialLobby…（CharacterDialogExcel
    // 的鍵），voiceId＝<CharName>_MemorialLobby…（spine 事件名）——兩個命名域差一層
    // 角色名→id 轉換。修前 98 行（94 Think＋4 UITalk，26 角色）永不命中 ⇒ 一律退
    // 'Talk'＝氣泡樣式錯（Think 應用 OS 氣泡 Lobby_balloon2、UITalk 用 Type2）。
    const m = /^(.+?)_MemorialLobby_/i.exec(voiceId);
    const id = m && CHAR_ID_BY_NAME.get(m[1].toLowerCase());
    if (id) {
      const k2 = id + voiceId.slice(m[1].length);
      v = DIALOG_TYPES[k2] ?? DIALOG_TYPES[k2.toLowerCase()];
    }
  }
  return v ?? 'Talk';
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
// ---- TweenAlpha Hermite 取樣（tweenalpha_verdict.json PARTIAL 落地）----
// 來源欄位/VA：tweenalpha_verdict.json（1,842 實抽；1,830 個 2-key 氣球曲線全同）；
//   TweenAlpha.OnUpdate@0x215126c（ldp from,to @+0x7c，value=from+factor*(to−from)）；
//   UITweener.Sample@0x20c5e88 → AnimationCurve.Evaluate@0x4b22f6c →
//   libunity AnimationCurve::Evaluate@0x80cf2c（三次 Hermite，無 fdiv）。
// 公式（key[k0]→key[k1]，dt=k1.time−k0.time，u=(t−k0.time)/dt）：
//   h00=2u³−3u²+1, h10=u³−2u²+u, h01=−2u³+3u², h11=u³−u²；
//   y = h00*k0.value + h10*dt*k0.outSlope + h01*k1.value + h11*dt*k1.inSlope。
//   本庫 weightedMode=0（無 weight 參與）；m_PreInfinity/m_PostInfinity=2 → 端點 ClampForever。
// 2-key 氣球曲線 (0,0,out=2)→(1,1,in=0) 化簡 2t−t²；from=0.01/to=1 →
//   alpha=0.01+0.99*(2t−t²)，Sprite dur=0.4s（Label 0.5 Talk/1 Think，見 notes）。
function taCurveAt(keys, t) {
  if (!Array.isArray(keys) || !keys.length) return 0;
  const n = keys.length;
  const kFirst = keys[0], kLast = keys[n - 1];
  const t0 = Number(kFirst.time) || 0, tN = Number(kLast.time) || 0;
  if (n === 1 || t <= t0) return Number(kFirst.value) || 0;   // m_PreInfinity=2 ClampForever
  if (t >= tN) return Number(kLast.value) || 0;                // m_PostInfinity=2 ClampForever
  for (let i = 1; i < n; i++) {
    const b = keys[i];
    if (t <= Number(b.time) || i === n - 1) {
      const a = keys[i - 1];
      const taT = Number(a.time) || 0, tbT = Number(b.time) || 0;
      const dt = tbT - taT;
      const u = dt > 1e-12 ? (t - taT) / dt : 0;
      const u2 = u * u, u3 = u2 * u;
      const h00 = 2 * u3 - 3 * u2 + 1;
      const h10 = u3 - 2 * u2 + u;
      const h01 = -2 * u3 + 3 * u2;
      const h11 = u3 - u2;
      const va = Number(a.value) || 0, vb = Number(b.value) || 0;
      const oa = Number(a.outSlope) || 0, ib = Number(b.inSlope) || 0;
      return h00 * va + h10 * dt * oa + h01 * vb + h11 * dt * ib;
    }
  }
  return Number(kLast.value) || 0;
}
// alpha = from + curve(t)*(to−from)：OnUpdate 直接 lerp；from/to 無 -1 sentinel（[Range(0,1)] 常值）。
function taAlphaAt(keys, from, to, t) {
  const f = Number(from) || 0, e = Number(to) || 0;
  return f + taCurveAt(keys, t) * (e - f);
}
// 正規化時間 t = clamp((now−start−delay)/duration, 0, 1)；style=0 Once 單程。
// 單位全 ms（rAF 時戳與 performance.now 同源）：duration/delay 需先 ×1000（遊戲欄位是秒）。
// （舊 taRun 誤把 0.4 秒直接當 ms 除數，t 在 0.4ms 就到 1——淡入形同瞬間，本版修正。）
// （12 個 style=2 PingPong 全在背景 HaloAni 的 UITexture，Player 走 Spine 不渲染 → 免。）
function taTimeAt(now, start, delay, duration) {
  const d = Number(duration) || 0;
  if (d <= 0) return 1;
  return Math.max(0, Math.min(1, (now - start - (Number(delay) || 0)) / d));
}
// ---- /TweenAlpha Hermite 取樣

// TweenAlpha live（預設開）：把 #chatDialog 的 CSS ease 換成 rAF 驅動的 Hermite 取樣，
// 淡入淡出對稱（淡出走遊戲 PlayReverse 的累加器反向語意，見 taRunReverse）。
// 歷史：tween_default_verdict.json（2026-11-20）判 KEEP_FLAG（預設關），blocker 有二：
//   (a) ta-live 殺掉 CSS transition → hideChat 瞬間消失；(b) showChat 每行 re-run 重淡入。
// 2026-11-20 使用者確認「遊戲對話框的確有淡入淡出」後改為預設開，兩個 blocker 同日補齊：
//   (a) native 已證 PlayReverse＝mAmountPerDelta 翻負、mFactor 現值起遞減、同一條曲線
//       連續取樣（0x20C84A4→0x20C84B4→DoUpdate@0x20C7CA8→Sample@0x20C5E88）→ 淡出不再是
//       瞬間消失，而是與淡入對稱的 Hermite 倒帶（alpha(t)=0.01+0.99·(1−t²)）。
//   (b) native 已證 CoDialog 對已 active 的 DialogBox 跳過 ImageTween 的
//       PlayForward+ResetToBeginning（0x32c9520 tbnz 跳過）→ 已顯示時只更新文字、不重淡入。
// URL 加 ta=0 退回 CSS ease（保留 A/B 退路）；ta=1 仍接受（預設已開，無副作用）。
// ta-live 關掉 CSS transition 避免 transition 與 rAF 搶同一個 opacity（index.html:577）。
const TA_LIVE = !/(?:[&?#])ta=0(?:&|$|#)/.test((location.search || '') + (location.hash || ''));
// 真實 915 個氣球 Sprite 實例的 2-key 曲線與欄位（tweenalpha_verdict.json instances[]）。
const TA_BALLOON_KEYS = [
  { time: 0, value: 0, inSlope: 2, outSlope: 2 },
  { time: 1, value: 1, inSlope: 0, outSlope: 0 },
];
const TA_BALLOON = Object.freeze({ from: 0.01, to: 1, duration: 0.4, delay: 0 });
// workpage（UIWork prefab 實測）：42 個 Label TextTween 為獨立線性 0.5s(Talk/UITalk) / 1.0s(Think)。
const TA_WP_LABEL_DUR = (dtype) => (dtype === 'Think' ? 1.0 : 0.5);
let taRaf = 0;
let taFactor = 0;   // 對應 native mFactor（0..1 累加器）；淡入寫到 1 收尾、淡出寫到 0 收尾。
let taLabelFactor = 0;
let taMode = null;  // 'in' | 'out' | null
function taStop() { if (taRaf) { cancelAnimationFrame(taRaf); taRaf = 0; } }
function taWrite() {
  chatDialog.style.opacity =
    String(taAlphaAt(TA_BALLOON_KEYS, TA_BALLOON.from, TA_BALLOON.to, taFactor));
  if (chatDialog.dataset.wp === '1') {
    chatText.style.opacity = String(0.01 + 0.99 * Math.max(0, Math.min(1, taLabelFactor)));
  } else if (chatText.style.opacity) {
    chatText.style.opacity = '';
  }
}
// 正向＝CoDialog 的 PlayForward()+ResetToBeginning()（0x20c9580/0x20c9598）：
//   Play(false→true) 把 mAmountPerDelta 設 +1/duration（0x20c84b4 的 fcsel 正號），
//   ResetToBeginning(0x20c854c) 設 mStarted=false、mFactor=(amountPerDelta<0)?1:0=0、
//   Sample(0,false) → alpha=from=0.01。之後每幀 DoUpdate mFactor += delta·amountPerDelta
//   （0x20c7e1c），style=0 clamp [0,1] → Sample(mFactor)。⇒ factor 0→1，同一支 taCurveAt。
function taRunForward() {
  taStop();
  taMode = 'in';
  chatDialog.classList.add('ta-live');
  const start = performance.now();
  const isWp = chatDialog.dataset.wp === '1';
  const lDur = isWp ? TA_WP_LABEL_DUR(chatDialog.dataset.dtype) * 1000 : 0;
  const step = (now) => {
    if (!chatDialog.classList.contains('show')) { taStop(); taMode = null; return; }
    const t = taTimeAt(now, start, (TA_BALLOON.delay || 0) * 1000, TA_BALLOON.duration * 1000);
    const tl = isWp ? taTimeAt(now, start, 0, lDur) : 1;
    taFactor = t;
    taLabelFactor = tl;
    taWrite();
    if (t < 1 || tl < 1) taRaf = requestAnimationFrame(step);
    else { taRaf = 0; taMode = null; }
  };
  taRaf = requestAnimationFrame(step);
}
// 反向＝PlayReverse()（0x20c84a4 → 虛擬 Play(false)@0x20c84b4）：tst w1,#1 + fcsel 把
//   mAmountPerDelta 翻成 −1/duration、mStarted=false、set_enabled(true)（0x4b30948），
//   尾呼 DoUpdate()。DoUpdate 每幀 mFactor += delta·amountPerDelta·timeScale
//   （0x20c7e1c fadd），style=0 clamp [0,1]（0x20c806c）→ Sample(mFactor)：
//   同一條 AnimationCurve.Evaluate(mFactor)（0x20c5fdc）、同一組 from/to lerp
//   （OnUpdate@0x215126c）。⇒ 反向播放＝同一條正向曲線用「遞減的 factor」取樣
//   （累加器倒帶，起點＝現值 mFactor）：不是把曲線 key 反排，也不是先對時間做 1−t 再取
//   另一條曲線——1−t 只是「起點 factor=1」時遞減 factor 的等價式。淡出（factor 1→0）
//   alpha(t)=0.01+0.99·curve(1−t)=0.01+0.99·(1−t²)，t=0.5 ⇒ 0.7525＝淡入軌跡的時間鏡像。
//   淡出結束時才收 .show（對應遊戲 reverse 播完後才 teardown）。
function taRunReverse() {
  taStop();
  taMode = 'out';
  chatDialog.classList.add('ta-live');
  const f0 = Math.max(0, Math.min(1, taFactor));
  const l0 = Math.max(0, Math.min(1, taLabelFactor));
  const isWp = chatDialog.dataset.wp === '1';
  const lDur = isWp ? TA_WP_LABEL_DUR(chatDialog.dataset.dtype) * 1000 : 0;
  const start = performance.now();
  const step = (now) => {
    if (!chatDialog.classList.contains('show')) { taStop(); taMode = null; return; }
    const u = Math.max(0, (now - start - (TA_BALLOON.delay || 0) * 1000) /
      (TA_BALLOON.duration * 1000));
    taFactor = Math.max(0, f0 - u);
    taLabelFactor = isWp && lDur > 0 ? Math.max(0, l0 - Math.max(0, (now - start) / lDur)) : 0;
    taWrite();
    if (taFactor > 0 || (isWp && taLabelFactor > 0)) taRaf = requestAnimationFrame(step);
    else { taRaf = 0; taMode = null; taSettleHide(); }
  };
  taRaf = requestAnimationFrame(step);
}
function taSettleHide() {
  chatDialog.style.opacity = '';
  chatText.style.opacity = '';
  chatDialog.classList.remove('ta-live');
  chatDialog.classList.remove('show');
}
function taReset() {
  taStop();
  taMode = null;
  if (TA_LIVE) { chatDialog.style.opacity = ''; chatText.style.opacity = ''; chatDialog.classList.remove('ta-live'); }
}
function showChat(name, text) {
  chatName.textContent = name || '';
  chatText.textContent = text || '';
  if (chatDialog.classList.contains('show') && taMode !== 'out') {
    // 已顯示（同一對話的下一句）：CoDialog 對已 active 的 DialogBox 跳過 ImageTween 的
    // PlayForward+ResetToBeginning（0x32c9520 tbnz 跳過）→ 不重淡入，只更新文字；
    // 進行中的 tween（含淡入未完）維持現狀。
    positionChat();
    return;
  }
  // First show of this dialog (or a re-show during fade-out = new DialogBox
  // activation): capture the spine ROOT (the lobby container origin in the
  // app's model) as the anchor so the box stays put for the whole talk; later
  // lines only re-fit the text. The container never moves. hideChat 清空
  // chatAnchor，故以 chatAnchor===null 判「需要重抓」（淡出中重現也會重抓）。
  if (chatAnchor === null && spine) {
    const g = spine.toGlobal({ x: 0, y: 0 });
    chatAnchor = { x: g.x, y: g.y };
  }
  chatDialog.classList.add('show');
  if (TA_LIVE) taRunForward();
  positionChat();
}
function hideChat() {
  chatAnchor = null;
  if (!TA_LIVE || !chatDialog.classList.contains('show')) {
    // CSS 退路（ta=0）或本來就沒顯示：維持舊行為——CSS transition 接手淡出。
    taReset();
    chatDialog.classList.remove('show');
    return;
  }
  if (taMode === 'out') return; // 淡出已在進行：讓它跑完（重複 hideChat 只清錨點）。
  taRunReverse();               // PlayReverse 語意：從現值 mFactor 倒帶到 0，播完才收 .show。
}

// The balloon auto-sizes to its text (label + NGUI anchor padding L79 R59 T45
// B44); the 9-slice borders stay at their native sprite size (L80 R50 T84 B60
// × bs) and only the middle stretches, exactly like an NGUI sliced sprite, with
// the tail jutting out of the sprite's LEFT edge (measured apex: balloon x3/y66,
// balloon2 x4/y51).
// Each lobby carries its own sprite flip (see positionChat: H moves the tail to
// the right edge, V mirrors it vertically), mirroring the LobbyCH*.prefab mFlip.
// UILabel.mPivot 接線判定（pivot_geom_verdict.json verdict=PROVEN）：EQUIVALENT，
// Player 不消費 mPivot、一個字都不用改——(a) 帳本：UILabel 繼承 UIWidget 的 mPivot
// （offset 0xA0，UILabel 未自宣告）；(b) libil2cpp ProcessText@0x1C21FE8 只在
// mAlignment==0（Automatic）時才用 pivot 推對齊（bitmask 0x49→Left、0x124→Right、
// 其餘 Center），本庫 talk/think label 295/295 mAlignment=1(Left) 明確值 ⇒ pivot
// 對排字零觸發，Player 的 textAlign:left＋框頂固定 baseline 等價；(c) pivot 只決定
// rect 相對節點的擺放（get_localCorners@0x214AB04 corner0=(-px·w,-py·h)），擺放差異
// 已被 lobby_chat_anchors 的 mFlip bits 全數吸收（flip&1↔pivot 欄 135+140、
// flip&2↔pivot 列 224+51，275/275 零例外）。若未來要畫 uitalk：對齊須由 pivot
// 推導（{0,3,6}→Left、{2,5,8}→Right、{1,4,7}→Center），現況無需動作。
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
  if (workpageFor(currentLobby)) return positionWorkpageChat();   // 2026-12-26：彩奈的大廳（workpage 泡泡定位）
  if (chatDialog.dataset.wp === '1') { delete chatDialog.dataset.wp; wpClearBoxStyle(); }
  applyBalloonPadding();   // per-hall NGUI anchor padding before measuring the box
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
  const isThink = chatDialog.dataset.dtype === 'Think';
  let tx = a.tx, ty = a.ty;
  if (isThink) {
    tx += (a.thinkOffsetX || 0);
    ty += (a.thinkOffsetY || 0);
  }
  // GCL fix M7：UIManualScaleByAspect.offsetSettings —— 逐 node（Talk/Think）的
  // MostWideAdd/MostNarrowAdd 位移，依 aspect 插值 t 線性混合，乘世界投影 ws。
  // 與 tx/ty 同一單位（lobby root space）；z 分量 2D 忽略。
  if (!ASPECT_SCALE_OFF) {
    const node = aspectNodeFor(currentLobby, isThink ? 'Think' : 'Talk');
    if (node) {
      const t = aspectT(window.innerWidth, window.innerHeight);
      const nav = node.narrowAdd || [0, 0, 0], wav = node.wideAdd || [0, 0, 0];
      tx += ((wav[0] || 0) + ((nav[0] || 0) - (wav[0] || 0)) * t);
      ty += ((wav[1] || 0) + ((nav[1] || 0) - (wav[1] || 0)) * t);
    }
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
  return (rec && rec[langField(langMode)]) || (rec && (rec.name_tw || rec.name_en || rec.name_jp)) || lobbyDisplayLabel(currentLobby);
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
  const audio = graphAudio(base);
  armAudioFallback(audio, base);
  lastVoiceAudio = audio;   // 單句試播用：中斷暫停＋進度條
  const ctx = ensureAudio();
  if (ctx) {
    try {
      const src = ctx.createMediaElementSource(audio);
      src.connect(voiceGainNode(ctx));   // UI 2.5l（P11）：語音滑桿（GainNode → lipAnalyser）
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
  // 2026-11-20 終審（BA-Agent-Output39/data/prep/audio_semantics_verdict.json）—
  // 事件→clip 的遊戲規則是 il2cpp 事件表查表，不是 name_index 字串規則：
  //   spine 事件字串（=語音 id，動畫 frame 可覆寫成別的 id）→ XXHashService.CalculateHash
  //   （XXHash32，dump.cs:477285）→ AudioData.TryGetSpineVoice（dump.cs:608345）→
  //   VoiceSpineExcel 列（Id=hash，每 Nation 一條 Path+SoundVolume）→
  //   MediaService.LoadVoiceAsync（OGG，dump.cs:372204）→ SoundManager.PlayVoice。
  // skel EventData.audioPath（如 CH0334_MemorialLobby_2.ogg）只是 Spine 編輯器欄位，
  // 遊戲不播它：dump.cs 無 SpineAudioManager/PlayEventAudio（grep=0），且 JP media
  // 沒有 ch0334_memoriallobby_2.ogg。舊廳 Path≡id 恆等成立（CH0113：skel 9 事件≡media
  // 9 檔）；CH0334 的 _2／_2_1A 是表驅動重錄/變體例外，最終 Path 需 VoiceSpine Excel
  // 表（本機無 rows 不可判定 _2 對應 _2_1 或 _2_2）。本處 validVoices 過濾使 _2／_2_1A
  // 靜默、_2_1／_2_2 正常播——與「不虛接不存在檔案」一致，維持不變是安全解
  // （切勿虛接不存在的 ch0334_memoriallobby_2.ogg）。回歸探針＝tests/audio_semantics_test.mjs。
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

// ---- 大廳音訊三鏈（2026-11-17 落地）----
// 資料（Assets repo 產出、npm run copy-assets 同步；extract_hy4_pack_a 全量掃證）：
//   lobby_timeline_audio.json  TimeLineAudioController 2,465 cue／271 廳
//     （census_timeline_tracks.py 只認 "Playable Track" 軌名，自訂軌名 SFX 1/2/3 全漏
//      ⇒ 本檔直接掃 PlayableTrack 物件補齊；AudioType 全 0=SFX）
//   lobby_ambient.json         SpineBase.ambientEvent 256 廳／84 個 AmbientAudioEvent
//   lobby_soundkeys.json       SpineClip.SoundKeys 40 clip／100 key（CoPlaySoundKeys 觸發）
//   lobby_sfx_manifest.json    549 個 AudioClip → assets/sfx/<name>.ogg
// IL2CPP 語意（dump.cs 120005-120110／767172-767195＋disasm libil2cpp.so）：
//   TimeLineAudioController.OnBehaviourPlay：Audio=0(SFX)→AudioPlayer 路徑（本引擎）；
//   PlaySoundManager=1 走 SoundManager 全域混音（全庫僅 5/2465 筆，皆在 aru_home）；
//   此處以同一 playSfxClip 路徑近似接上，不再無條件跳過；
//   2026-11-20 終審（BA-Agent-Output39/data/prep/audio_semantics_verdict.json，全庫 276 bundle
//   ／2465 cue typetree 實測）：SoundManager 對這 5 cue 的四項差異全 NO_MATTERS——
//   (1) bus/group：5 cue 與普通 cue 同一顆 mixer group（MasterMixer→Master→MasterUserSettings→
//       FXUserSettings→Fx Bus→LobbySpine，CAB-324df3896… pathID -1488460819483178012 逐字對上）；
//       序列化 GroupId=0..4 是中斷分組鍵（FindSourceObjectOnProgress(groupId)）非音量 bus；
//       mixer user 音量桿（MasterUserSettingsVolume/FxUserSettingsVolume/MusicUserSettingsVolume/
//       VoiceUserSettingsVolume）全 SFX 共用、非這 5 cue 專屬，Player 亦無此桿 → 相對混音一致。
//   (2) ducking：cue 級唯一觸發＝AudioSourceData.AudioMixerSnapshot（dump.cs:744782-744804）
//       非 null 才轉場；全庫 2465 cue 全 null（含 5 個 psm=1）→ 無觸發。
//   (3) voice limit：真實機制＝同 GroupId 互搶（isInterruptDelay/isInterruptPlay，
//       dump.cs:745746-745747）＋pool 動態擴充（AddSourceObject）；5 cue GroupId 各異且
//       IgnoreInterruptPlay=IgnoreInterruptDelay=1 → 彼此不互搶；WebAudio 節點無上限＝5 聲並播，
//       與資料語意一致。
//   (4) SyncEndTimeByClipLength：全庫分佈 {0:2465} → 功能在整個大廳語料一次都沒啟用。
//   AudioSourceData.SetAudioSources 0x503b698：Pitch 僅在 >0 時套用（負值＝未設）；
//   AmbientAudioEvent：clip/loop/volume/pitch 直接套用，CrossFadeDuration 交叉淡化，
//   觸發＝SpineBase.PlaySoundKeyEvent → AmbientAudioPlayer（單例 3-slot pool）；
//   開場觸發點未逐幀驗證（NEEDS 目視）：以「進廳即起 loop、換廳 0.5s 淡出」近似
//   （AmbientAudioPlayer.Stop 預設 fadeOutDuration=0.5）。
let TL_AUDIO = null;       // lobby_timeline_audio.json
let AMBIENT_DATA = null;   // lobby_ambient.json
let SKEYS_DATA = null;     // lobby_soundkeys.json
let SFX_MANIFEST = null;   // lobby_sfx_manifest.json
let BGM_MIXER = null;      // lobby_bgm_mixer.json（GCL fix M1：Music Bus snapshot dB）
const sfxBufCache = new Map();      // name -> Promise<AudioBuffer|null>
let sfxLive = [];          // 進行中的 SFX 節點（skip/換廳全停）
let ambientLive = null;    // 目前環境音 {src, gain}
let tlAudioCues = null;    // 當前廳 intro cue 清單（start 排序）
let tlAudioFired = 0;
let skByClip = null;       // clip_name(小寫) → SoundKeys[]
let skArmed = [];          // {entry, keys, fired}

function sfxBuffer(name) {
  if (!sfxBufCache.has(name)) {
    sfxBufCache.set(name, (async () => {
      try {
        const r = await fetchRetry(assetUrl(`assets/sfx/${name}.ogg`));
        const ab = await ensureAudio().decodeAudioData(await r.arrayBuffer());
        return ab;
      } catch { return null; }
    })());
  }
  return sfxBufCache.get(name);
}
// 播一顆 SFX。pitch 語意依 IL2CPP：<=0 視為未設（=1）。
function playSfxClip(name, o = {}) {
  if (!SFX_MANIFEST || !SFX_MANIFEST[name]) return;
  ensureAudio();
  sfxBuffer(name).then((buf) => {
    if (!buf) return;
    const ctx = ensureAudio();
    const src = ctx.createBufferSource();
    src.buffer = buf;
    if (o.loop) src.loop = true;
    src.playbackRate.value = (o.pitch && o.pitch > 0) ? o.pitch : 1;
    const gain = ctx.createGain();
    const vol = (o.volume != null ? o.volume : 1) * volGain('sfx');   // UI 2.5l（P11）：音效滑桿
    const when = ctx.currentTime + Math.max(0, o.delay || 0);
    const clipIn = Math.max(0, o.clipIn || 0);
    // GCL v3 row14/16/20：PlayableTrack clip 的 blend-in/out 與整軌 muted。
    // 全庫 2465 cue 中 5 顆有正 blend（0.0666667/0.1/0.1333333/0.2，其餘 -1=無混合），
    // 1 軌 muted（kayoko_home 'Sound' / UI_FX_BG_Rain_L，m_Muted=1）。
    // blend_in：when 從 0 linearRamp 到 vol；blend_out：尾巴 blend_out 秒 ramp 回 0；
    // muted：gain 全程 0（仍進 cue、仍 start，聽感等同遊戲靜音），不影響播放排程。
    const bIn = o.blend_in > 0 ? o.blend_in : 0;
    const bOut = o.blend_out > 0 ? o.blend_out : 0;
    if (o.muted) {
      gain.gain.value = 0;
    } else if (bIn > 0 || bOut > 0) {
      const rate = src.playbackRate.value || 1;
      const playLen = o.loop ? Infinity : Math.max(0, (buf.duration - clipIn) / rate);
      const end = when + playLen;
      gain.gain.setValueAtTime(bIn > 0 ? 0 : vol, when);
      if (bIn > 0) gain.gain.linearRampToValueAtTime(vol, when + bIn);
      if (bOut > 0 && isFinite(end) && end > when + bIn) {
        gain.gain.setValueAtTime(vol, end - bOut);
        gain.gain.linearRampToValueAtTime(0, end);
      }
    } else {
      gain.gain.value = vol;
    }
    // StereoPan（AudioData.StereoPan，dump.cs AudioData 欄）：非零時插 StereoPannerNode
    // src→gain→panner→destination。GCL fix M5（48 颗非零，如 ch0088_home SFX 3=0.38）。
    if (o.pan != null && Math.abs(o.pan) > 1e-6 && ctx.createStereoPanner) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, o.pan));
      src.connect(gain).connect(panner).connect(ctx.destination);
    } else {
      src.connect(gain).connect(ctx.destination);
    }
    try { src.start(when, clipIn); } catch { try { src.start(); } catch {} }
    const rec = { src, gain };
    sfxLive.push(rec);
    src.onended = () => { sfxLive = sfxLive.filter((x) => x !== rec); };
  }).catch(() => {});
}
function stopLobbySfx(fade = 0.15) {
  for (const r of sfxLive) {
    try {
      const ctx = ensureAudio();
      r.gain.gain.setTargetAtTime(0, ctx.currentTime, Math.max(0.01, fade / 3));
      r.src.stop(ctx.currentTime + fade);
    } catch { try { r.src.stop(); } catch {} }
  }
  sfxLive = [];
}
function startLobbyAmbient() {
  stopLobbyAmbient();
  const key = String(currentLobby || '');
  const arr = AMBIENT_DATA?.lobbies?.[key] || AMBIENT_DATA?.lobbies?.[key.toLowerCase()];
  if (!arr || !arr.length) return;
  const evName = arr.find((x) => x.event)?.event;
  const ev = AMBIENT_DATA?.events?.[evName];
  if (!ev || ev.command !== 0 || !ev.clip?.name) return;   // command: 0=Play／1=Stop
  ensureAudio();
  sfxBuffer(ev.clip.name).then((buf) => {
    if (!buf || currentLobby !== key) return;   // 已切廳 → 放棄
    const ctx = ensureAudio();
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = !!ev.loop;
    src.playbackRate.value = (ev.pitch && ev.pitch > 0) ? ev.pitch : 1;
    const gain = ctx.createGain();
    const vol = ev.volume != null ? ev.volume : 1;
    const fade = Math.max(0.05, ev.cross_fade || 0.5);
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(vol, ctx.currentTime + fade);
    src.connect(gain).connect(ctx.destination);
    try { src.start(); } catch {}
    ambientLive = { src, gain };
  }).catch(() => {});
}
function stopLobbyAmbient() {
  if (!ambientLive) return;
  const { src, gain } = ambientLive;
  ambientLive = null;
  try {
    const ctx = ensureAudio();
    gain.gain.cancelScheduledValues(ctx.currentTime);
    gain.gain.setValueAtTime(gain.gain.value, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.5);
    src.stop(ctx.currentTime + 0.55);
  } catch { try { src.stop(); } catch {} }
}
// intro cue 排程：intro 虛擬時鐘（introVirtualTime）推進時逐顆發射。
function armLobbyTimelineAudio() {
  tlAudioCues = null; tlAudioFired = 0;
  const key = String(currentLobby || '');
  const v = TL_AUDIO?.lobbies?.[key] || TL_AUDIO?.lobbies?.[key.toLowerCase()];
  if (!v?.cues?.length) return;
  tlAudioCues = v.cues.slice().sort((a, b) => a.start - b.start);
}
function tickLobbyTimelineAudio() {
  if (!tlAudioCues || !introVirtual || animActive) return;   // 逐幀匯出無聲（與語音同慣例）
  const t = introVirtualTime;
  while (tlAudioFired < tlAudioCues.length && tlAudioCues[tlAudioFired].start <= t) {
    const c = tlAudioCues[tlAudioFired++];
    // PlaySoundManager=1（5/2465，全在 aru_home：SE_Phone_01／SE_HangUp_02／SFX_Swing_01/02/03）
    // 的 clip 全部本機 resolved。2026-11-20 終審（audio_semantics_verdict.json）：SoundManager
    // 對這 5 cue 的 bus/ducking/voice-limit/sync_end 四項全 NO_MATTERS（snapshot 全 null、
    // sync_end 全 0、GroupId 0..4 各異不互搶、與普通 cue 同一顆 mixer group）——以同一播放
    // 路徑即為正確近似。移除舊的無條件 skip，讓這 5 cue 與既有 2,460 cue 走同一條 playSfxClip 路徑。
    // SyncEndTimeByClipLength（dump.cs:120093，欄位 sync_end）：這 5 cue 的 sync_end 全為 0
    // （未啟用），且 WebAudio buffer 播到尾即自然結束（= clip 長度），故無須另外排停止時機。
    // GCL fix M2：AudioClips[] 全數播（9 颗多音 cue：len 2..6）。舊版只取 clip[0]
    // 丟掉其餘片；dump 已把完整 clips 陣列寫進資料（name/bundle/pid）。
    const clips = Array.isArray(c.clips) && c.clips.length ? c.clips
                : (Array.isArray(c.clip) ? c.clip : [c.clip]);
    // RandomPitch（AudioData.RandomPitchMin/Max）：pitch<=0（未指定）且 min/max 非 0
    // 時，照 dump.cs CalcRandomPitch 語意取 min+rand*(max-min)。pitch>0 用指定值。
    let pitch = c.pitch;
    if (!(pitch > 0)) {
      const pmin = c.pitch_min || 0, pmax = c.pitch_max || 0;
      if (pmin !== 0 || pmax !== 0) pitch = pmin + Math.random() * (pmax - pmin);
    }
    const pan = c.stereo_pan || 0;
    for (const cl of clips) {
      if (!cl?.name) continue;
      // GCL v3 row14/16/20：muted/blend_in/blend_out 隨 cue 傳入 playSfxClip。
      // 2465 cue 仍全部呼叫（既有測試要求），muted 軌用 gain=0 靜音而非跳過。
      playSfxClip(cl.name, { volume: c.volume, pitch, pan, clipIn: c.clipIn,
                           muted: !!c.muted, blend_in: c.blend_in, blend_out: c.blend_out,
                           // AudioData.Delay：遊戲 PlayByAudioData 讀 Delay(+0x50) 後
                           // StartCoroutine 等 delay 秒才播（0x503e96c ldr s0,[x8,#0x50]
                           // → str s8,[x19,#0x14] → MonoBehaviour$$StartCoroutine；
                           // 2026-11-19 帳本翻案。2465 cues 現值全 0＝零聽感變化）。
                           delay: Math.max(0, c.start - t) + Math.max(0, c.delay || 0) });
    }
  }
  if (tlAudioFired >= tlAudioCues.length) tlAudioCues = null;
}
function armLobbySoundKeys() {
  skByClip = null; skArmed = [];
  const key = String(currentLobby || '').toLowerCase();
  const rows = (SKEYS_DATA?.clips || []).filter((c) => String(c.lobby || '').toLowerCase() === key);
  if (!rows.length) return;
  skByClip = {};
  for (const r of rows) skByClip[String(r.clip_name || '').toLowerCase()] = r.keys || [];
}
// spine 'start' 事件命中 SpineClip → 排程 SoundKeys；poll 以 entry.trackTime 對 key.time
// （dump.cs CoPlaySoundKeys：lastTime 對 SoundKeys[k].Time，clip 重播時重置）。
function tickLobbySoundKeys() {
  if (!skArmed.length || animActive) return;   // 逐幀匯出無聲
  skArmed = skArmed.filter((a) => {
    try {
      if (!a.entry || a.entry.animation == null) return false;
      const t = a.entry.trackTime;
      while (a.fired < a.keys.length && a.keys[a.fired].time <= t) {
        const k = a.keys[a.fired++];
        if (!k.clip?.name) continue;
        playSfxClip(k.clip.name, { volume: k.volume, pitch: k.pitch, delay: Math.max(0, k.time - t) + (k.delay || 0) });
      }
      return a.fired < a.keys.length;
    } catch { return false; }
  });
}

// ---- BGM ----
let bgmAudio = null;
let bgmOn = true;
// GCL fix M1：Music Bus snapshot dB → 線性增益。intro 期用 LobbySpine(-10dB)、
// tail 用 DefaultMix(-3dB)。10^(dB/20) 是 Unity AudioMixer 音量線性化公式。
// 沒有 mixer 資料（載入失敗）時退回原常數 0.42（不改變既有行為）。
const BGM_BASE_VOLUME = 0.42;
function bgmDbToGain(db) { return Math.pow(10, (db || 0) / 20); }
function bgmSnapshotGain(which) {
  const snaps = BGM_MIXER?.music_bus?.snapshots_db;
  if (!snaps || typeof snaps[which] !== 'number') return null;
  return bgmDbToGain(snaps[which]);
}
// UI 2.5l（P11）：音量彈窗的 4 條滑桿（0..1，localStorage ba_vol）——乘進各音源增益
const AUDIO_VOL_DEF = { master: 1, bgm: 1, sfx: 1, voice: 1 };
let AUDIO_VOL = { ...AUDIO_VOL_DEF };
try {
  const raw = JSON.parse(localStorage.getItem('ba_vol') || 'null');
  if (raw && typeof raw === 'object') for (const k of Object.keys(AUDIO_VOL_DEF)) if (typeof raw[k] === 'number' && isFinite(raw[k])) AUDIO_VOL[k] = Math.min(1, Math.max(0, raw[k]));
} catch {}
function saveAudioVol() { try { localStorage.setItem('ba_vol', JSON.stringify(AUDIO_VOL)); } catch {} }
function volGain(kind) { return (AUDIO_VOL.master ?? 1) * (AUDIO_VOL[kind] ?? 1); }
let _voiceGainNode = null;
function voiceGainNode(ctx) {
  if (!_voiceGainNode) { _voiceGainNode = ctx.createGain(); _voiceGainNode.connect(lipAnalyser); }
  _voiceGainNode.gain.value = volGain('voice');
  return _voiceGainNode;
}
function applyAudioVolumes() {
  try { if (bgmAudio) bgmApplyGain(bgmAudio, false); } catch {}
  try { if (_voiceGainNode) _voiceGainNode.gain.value = volGain('voice'); } catch {}
}
// 目前的 Snapshot：intro 虛擬時鐘還在跑（進場白霧期）用 LobbySpine，否則 DefaultMix。
function bgmActiveGain() {
  const intro = (introVirtual && introVirtualTime < introWindowEnd);
  const g = bgmSnapshotGain(intro ? 'LobbySpine' : 'DefaultMix');
  return (g != null ? g : BGM_BASE_VOLUME) * volGain('bgm');
}
// MediaElementSource + GainNode：一個 <audio> 只能 createMediaElementSource 一次，
// 故把 node 挂在 audio element 上（_bgmGain）。headless/無 AudioContext 時退回 audio.volume。
function bgmApplyGain(audio, immediate) {
  if (!audio) return;
  const g = bgmActiveGain();
  try {
    const ctx = ensureAudio();
    if (ctx) {
      let nodes = audio.__bgmNodes;
      if (!nodes) {
        const src = ctx.createMediaElementSource(audio);
        const gain = ctx.createGain();
        src.connect(gain).connect(ctx.destination);
        nodes = audio.__bgmNodes = { gain };
      }
      if (immediate) nodes.gain.gain.setValueAtTime(g, ctx.currentTime);
      else nodes.gain.gain.setTargetAtTime(g, ctx.currentTime, 0.15);
      return;
    }
  } catch {}
  audio.volume = g;
}

let bgmFilename = null;   // 目前 lobby 的 BGM 檔名（串流下載完成後重試用）
function setBgm(filename) {
  bgmFilename = filename || null;
  // UI 2.6（S08-F1）：大廳 BGM 接手＝收回開場音軌的手勢解鎖監聽（autostart 路徑不再重播 PV）
  try { disarmIntroAudioOnGesture(); } catch {}
  if (bgmAudio) {
    // 2026-12-20 修「切換大廳時上個大廳 BGM 沒停」：`src=''` 會觸發舊元素的 error 事件，
    // error 監聽的 .ogg→.m4a 回退會把已換掉的舊元素重新 play（孤兒元素，bgmAudio 已指向新曲）。
    // 先標 dead 讓 error 監聽忽略、拆 src 再 load() 釋放。
    const old = bgmAudio;
    bgmAudio = null;
    old.__bgmDead = true;
    old.pause();
    old.removeAttribute('src');
    try { old.load(); } catch {}
  }
  // 標題 BGM 接手時停掉 intro PV 音軌，避免兩首同時響
  if (_introAudio) { _introAudio.pause(); _introAudio = null; }
  if (!bgmOn || !filename) return;
  const bgmUrl = withAudioExt(assetUrl(`assets/bgm/${filename}`));
  const audio = graphAudio(bgmUrl);
  audio.loop = true;
  // GCL fix M1：ode 不再固定 audio.volume=0.42；改用 snapshot 線性增益
  // （intro=LobbySpine -10dB → 0.316、tail=DefaultMix -3dB → 0.708）。
  audio.volume = 1;   // 實際增益由 GainNode（或 headless 退回 audio.volume）控制
  bgmApplyGain(audio, true);
  // 串流模式首次進大廳：pack 下載中 SW cache 尚無此檔 → network 404。
  // 標記失敗，等 ensureLobbyAssets 完成後由 retryBgm() 再播一次。
  // 換格式重試一次（過渡期舊包缺 m4a）：成功就不算失敗。
  audio.addEventListener('error', () => {
    if (audio.__bgmDead || bgmAudio !== audio) return;   // 已換掉/停止的舊元素：不可回退重播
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

// ---- UI 2.5l（P11）：音量彈窗（遊戲「選項→音量」分頁）----
function syncVolUI() {
  const v = (id, val) => { const el = document.getElementById(id); if (el) el.value = String(Math.round(val * 100)); };
  const l = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = String(Math.round(val * 100)); };
  v('volMaster', AUDIO_VOL.master); v('volBgm', AUDIO_VOL.bgm); v('volSfx', AUDIO_VOL.sfx); v('volVoice', AUDIO_VOL.voice);
  l('volMasterV', AUDIO_VOL.master); l('volBgmV', AUDIO_VOL.bgm); l('volSfxV', AUDIO_VOL.sfx); l('volVoiceV', AUDIO_VOL.voice);
  const mute = document.getElementById('volMute'); if (mute) mute.checked = !bgmOn;
  btnCtlBgm?.classList.toggle('off', !bgmOn);
}
function toggleVolPanel(force) {
  const vp = document.getElementById('volPanel');
  if (!vp) return;
  const on = typeof force === 'boolean' ? force : !vp.classList.contains('open');
  const wasOpen = vp.classList.contains('open');
  const trigger = on ? (_lastClickTarget || (document.activeElement && document.activeElement !== document.body ? document.activeElement : null) || btnCtlBgm) : null;
  if (on) {
    syncVolUI();
    try { if (exportPanel.classList.contains('open')) closeExportPanel(); } catch {}
    try { toggleSettingsPanel(false); } catch {}
  }
  vp.classList.toggle('open', on);
  if (on) modalOpened(vp, trigger || btnCtlBgm);
  else if (wasOpen) modalClosed(vp);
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
  // 2026-12-26：彩奈的大廳（workpage）＝遊戲任務畫面 BGM：BGMUI(UIWork) → BGMId 22 → Theme_22
  const wp = workpageFor(name);
  if (wp) return (WP_DATA && WP_DATA.lobby === name && WP_DATA.bgm && WP_DATA.bgm.file) || wp.bgm || null;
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
      obj = Spine.from({ skeleton: skelUrl, atlas: atlasUrl, darkTint: DARK_TINT_MODE });
      obj.__baLobby = currentLobby;   // 工單14 F1/F2/F3：頁家族查表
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
  const wp = workpageFor(currentLobby);
  if (wp && has(wp.bgAnim)) return wp.bgAnim;   // 2026-12-26：彩奈的大廳（workpage）→ track 0 背景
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
  // 2026-12-26：彩奈的大廳（workpage）track 1..6 由 wpSetState 狀態機擁有，不可被大廳互動清掉
  if (workpageFor(currentLobby)) return;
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

function loadIdleClip(entry, lobbyKey = currentLobby) {
  const wp = workpageFor(lobbyKey);
  if (wp) { idleClip = wp.bgAnim; return; }   // 2026-12-26：彩奈的大廳（workpage）→ track 0＝背景常駐
  const isMemorial = !!(entry?.isMemorial);
  idleClip = isMemorial ? 'S2_01' : 'Idle_01';
  if (isMemorial && !has(idleClip)) idleClip = 'Idle_01'; // fallback
}

// ═══════════════════════════════════════════════════════════════════════════════
// 2026-12-26 彩奈的大廳（workpage）互動／語音／BGM —— 資料：assets/data/arona_workpage.json
// 遊戲真值（il2cpp 反組譯 SpineScenePlayer / SpineSceneActor / ChatDialog）：
//   · OnEnable：全部 actor 關閉 → 隨機挑一個 isIdle 的 actor（Sleep/Watch/Sit/AronaSleepSit/
//     AronaSleepPeek/Watering，等機率）SetAnimation
//   · SetAnimation(actor)：清舊 actor 軌（SetEmptyAnimation(track,0)）→ 套 idleTracks
//     （mix＝track.MixDuration 0 → SkeletonData.defaultMix 0.2）→ PlayDialog(Enter=1)
//   · PlayDialog(cond)：chatDialog.Init(category, characterId, costumeId, cond) → StartDialog(true)；
//     cond==Enter 時起 CoPlayIdleDialog：每 random(min,max) 秒 StartDialog(false) → 隨機一組 Idle
//     （GroupId 一組、群內照 DisplayOrder 逐句；每句一個泡泡框：Talk/Think/UITalk＋語音＋時長）
//   · 點擊（BoxCollider）→ SpineScenePlayer.Interact(actor)：套 interactionTracks（每軌一次）→
//     actor.Interact(duration)：PlayDialog(Exit=2) → 等 duration → SetAnimation(stateAfterInteraction)
//     duration = max(TrackEntry.delay(0) + clip.duration)——MixDuration 不計（il2cpp Actor.Interact 複核）
//   · Stand 的 idleTracks 是 Dummy → idle 計時 min=max=0 → 連續播類別 12（UIWork）的 Idle 群組
// 泡泡框：位置＝prefab ChatDialog 子框 localPosition（actor 本地座標 ×100 = UI px）＋ sprite 左上角
// 偏移；表上 ApplyPosition=true 的句子用表上 PosX/PosY 蓋掉框原點。泡泡左上角座標相對 spine 骨架原點。
// ═══════════════════════════════════════════════════════════════════════════════
let wpState = null;        // 目前 SpineSceneActor state（arona_workpage.json 的 states[] 元素）
let wpTok = 0;             // 對話／狀態 session token（換廳、換狀態、重置時 ++）
let wpDialogSeq = 0;       // 對話 session（新對話打斷舊對話：ChatDialog.Clear→StartDialog 語意）
let wpDialogBusy = false;  // 對話播放中（對應 ChatDialog.IsPlaying）
let wpBusy = false;        // 點擊互動（CoInteract duration）進行中
let wpIdleTimer = null;    // CoPlayIdleDialog 計時器
let wpBubbleTL = null;     // 泡泡框左上角 [x,y]：UI px，相對 spine 骨架原點
// 2026-12-27（NIGHT-SPEC §2/§3 → Landing-SPEC §6）：日夜開關三段〔白天｜夜晚｜自動〕。
// 「自動」＝依本機時鐘 07:00–19:00 白天、其餘夜間（近似伺服器時間；遊戲量到的常數
// LobbyDayTimeFrom=7／LobbyNightTimeFrom=19，UILobbyService.IsDay()＝7≤hour<19，
// 主線親手解 FlatBuffer 與反組譯確認）。**把大廳規則套用到工作頁屬推論**（工作頁
// 的日夜橋接 set_TargetSpineId 無呼叫端，靜態分析定不了）——選項 title／程式註解
// 都明寫。預設值維持手動 'day'，不改變既有行為。
const WP_TIME_KEY = 'ba_wpTime';
const WP_DAY_HOUR_FROM = 7;    // 遊戲量到的 LobbyDayTimeFrom（ConstContentsExcel）
const WP_NIGHT_HOUR_FROM = 19; // 遊戲量到的 LobbyNightTimeFrom（7 ≤ hour < 19 白天）
function wpTimeMode() { return wpTimeModeRaw() === 'auto' ? 'auto' : 'manual'; }
function wpTimeModeRaw() {
  try { return localStorage.getItem(WP_TIME_KEY) || 'day'; } catch { return 'day'; }
}
function wpAutoVariant(now = new Date()) {
  const h = now.getHours();   // 本機時鐘近似伺服器時間（推論，見上）
  return (h >= WP_DAY_HOUR_FROM && h < WP_NIGHT_HOUR_FROM) ? 'day' : 'night';
}
function wpVariantFromHash() {
  const m = /(?:^|[?&#])wpTime=(day|night|auto)\b/.exec(location.hash + location.search);
  if (!m) return null;
  return m[1] === 'auto' ? wpAutoVariant() : m[1];
}
function wpVariantStored() {
  const v = wpTimeModeRaw();
  if (v === 'auto') return wpAutoVariant();
  return v === 'night' ? 'night' : 'day';
}
let wpVariant = wpVariantFromHash() || wpVariantStored();   // 'day' (彩奈 9009000) | 'night' (普拉娜 9009005)
function syncWpTimeToggle() {
  const el = document.getElementById('wpTimeToggle');
  if (!el) return;
  const mode = wpTimeModeRaw();   // 'day' | 'night' | 'auto'（持久化的是**模式**，不是解析後的變體）
  for (const b of el.querySelectorAll('button')) {
    b.classList.toggle('on', b.dataset.v === mode || (mode === 'auto' && b.dataset.v === 'auto'));
    b.setAttribute('aria-pressed', (b.dataset.v === mode) ? 'true' : 'false');
  }
  el.dataset.variant = wpVariant;
  el.dataset.mode = mode;
}
// 骨架選取：同一座 Arona_home 的兩個變體共用 lobby_index 以外的骨架檔（Arona_home_night
// 只是骨架資源鍵，不是一座廳，絕不進值日生／排行／桌布清單／匯出選擇器）。
function wpSpineEntry(lobbyName = currentLobby, variant = wpVariant) {
  if (!workpageFor(lobbyName) || !LOBBY_INDEX) return null;
  if (variant === 'night') return LOBBY_INDEX.Arona_home_night || LOBBY_INDEX.Arona_home;
  return LOBBY_INDEX.Arona_home;
}
function wpSpineKey(variant = wpVariant) { return variant === 'night' ? 'Arona_home_night' : 'Arona_home'; }
let wpActiveBox = null;    // 目前套用的 prefab DialogBox 欄位
let wpLog = [];            // 探針用事件記錄（上限 300）
// Stand 站立立繪（SpineChatDialogContainer → CharacterSpine_arona_npc / _NP0035_npc）
let wpStandee = null;      // Spine 實例（掛於 spine 之下，隨 spine 繼承 vw/2, vh/2+sceneBiasY, cs）
let wpStandeeCfg = null;   // WP_DATA.standee[variant]
let wpStandeeUrls = null;  // { skelUrl, atlasUrl, cacheKey }供 teardown 卸載
let wpBlinkTimer = null;   // CoPlayRandomBlink（Eye_Close_01）排程
let wpBlinkCount = 0;      // 探針用：眨眼觸發次數
let wpStandPress = null;   // Stand 期間 pointerdown/up 互動 session
let wpStandIk = null;      // Stand 期間 SpineDragIK 骨骼驅動
let wpStandLastIkT = 0;
let wpSwitchTok = 0;       // NIGHT-SPEC §2：日夜切換重建代次（換廳／連點時讓舊重建作廢）
let wpSwitchTokAtPlayStart = 0;  // playStart 呼叫當下的代次快照（startWorkpageScene 比對用）
try { window.__wpDebug = () => ({ wpVariant, wpSwitchTok, wpSwitchTokAtPlayStart, wpStates: wpStates().map(s => s.name) }); } catch {}
let wpStandBusy = null;    // 'look' | 'pat' | null
let wpStandEndTimer = null;
let wpNavSayPanel = null;    // wpNavSay 排程 350ms 後要開的目標面板（若先被換狀態／換廳則取消）
let wpNavTimer = null;       // wpNavSay 的 350ms 開面板計時器（收合／切換時一併清除）
let wpNavHoldTimer = null;   // wpNavSay 的 2200ms 導覽泡泡收尾計時器（解除 wpDialogBusy）
// 工作頁特效（SPEC §3.2；資料：arona_workpage.json 的 fx.day / fx.night）：
// 單一粒子引擎接線——不另寫第二套。wpFxGates 只記「目前哪些 GO 分支開著」，
// particleGate 依它判每顆系統的 actWin/toggleWin，tickLobbyParticles 照既有
// actWin 窗机制執行硬清／prewarm 重填。
let wpFxApi = null;          // { bgfx, enter, exit, emoticonRoot }，見 initLobbyParticles
let wpFxGates = null;        // { enter:bool, exit:bool, emoticonActor:go|null }
const wpFxTimers = new Set();
const wpAudios = new Set();
const wpWaiters = new Set();
const wpClipFins = new Set();
try { window.__wpLog = wpLog; } catch {}
function wpNote(tag, extra) {
  try {
    wpLog.push(Object.assign({ t: Math.round(performance.now()), tag }, extra || {}));
    if (wpLog.length > 300) wpLog.splice(0, wpLog.length - 300);
  } catch {}
}
function wpActive() { return !!(workpageFor(currentLobby) && WP_DATA && Array.isArray(WP_DATA.states)); }
// UX-SPEC §3：目前廳是工作頁（Arona_home）時 body.home 存在；決定面板靠右與帶路台詞。
function syncHomeBody() {
  const on = !!wpActive();
  document.body.classList.toggle('home', on);
  btnHome?.classList.toggle('show', !on);
  btnWallpaper?.classList.toggle('show', !!(IS_ELECTRON && document.getElementById('setTabBtnWall')));
}
// UX-SPEC §2：標題畫面／#loadingScreen 淡出 0.8s 期間 #navBar 不可互動
function syncNavLoadingLock() {
  const ls = document.getElementById('loadingScreen');
  const locked = !!(ls && !ls.classList.contains('hidden'));
  if (navBar) navBar.style.pointerEvents = locked ? 'none' : '';
}
function wpStates() {
  if (!wpActive()) return [];
  if (wpVariant === 'night' && Array.isArray(WP_DATA.nightStates) && WP_DATA.nightStates.length) return WP_DATA.nightStates;
  return WP_DATA.states;
}
function wpIdleStates() { return wpStates().filter(s => s.isIdle); }
function wpFindState(name) {
  if (!name) return null;
  return wpStates().find(s => s.name === name) || null;
}
function wpDialogs(cat) {
  if (!WP_DATA) return null;
  const tbl = (wpVariant === 'night' && WP_DATA.dialogsNight) ? WP_DATA.dialogsNight : WP_DATA.dialogs;
  return (tbl && tbl[String(cat)]) || null;
}
// 語音語言：跟既有 voiceLang（jp/kr，語音滑桿旁的語言鈕）＋ langMode（介面語言）。
// 2026-12-27（Landing-SPEC §1）：UI 語言為繁中（tw／cn）時顯示 tw 台詞（國際服
// CharacterDialogExcel.LocalizeTW，由 install_arona_workpage.py --gl-db join）；語音仍依
// 使用者的語音語系設定（voiceLang jp／kr）——文字語言與語音語言是兩個獨立開關。
function wpLineLang(line) {
  if ((langMode === 'tw' || langMode === 'cn') && line.tw) return 'tw';
  const want = (voiceLang === 'kr' || langMode === 'kr') ? 'kr' : 'jp';
  if (want === 'kr' && line.kr) return 'kr';
  return line.jp ? 'jp' : 'kr';
}
function wpLineText(line) {
  const lang = wpLineLang(line);
  const raw = lang === 'tw' ? (line.tw || line.jp || line.kr || '')
    : lang === 'kr' ? (line.kr || line.jp || '') : (line.jp || line.kr || '');
  // CharacterDialogDB 含 [USERNAME] 佔位符（遊戲填入玩家名）；Player 無帳號系統，去掉佔位符避免字面印出。
  return String(raw).replace(/\[USERNAME\]\s*/g, '');
}
function wpSpeakerName(key) {
  const sp = WP_DATA && WP_DATA.speakers && WP_DATA.speakers[key];
  if (!sp) return key || '';
  const l = (langMode === 'cn') ? 'tw' : langMode;
  return sp[l] || sp.tw || sp.jp || sp.en || key;
}

function wpStopAudio() {
  for (const a of [...wpAudios]) {
    try { a.__wpDead = true; a.pause(); } catch {}
    wpAudios.delete(a);
  }
  // 中斷播放中的 clip promise（pause 不會觸發 ended/error，不 resolve 會卡住 coroutine）
  for (const f of [...wpClipFins]) { try { f(); } catch {} }
}
function wpWakeAll() {
  for (const f of [...wpWaiters]) { try { f(); } catch {} }
}
function wpSleep(ms, tok) {
  return new Promise((resolve) => {
    if (tok !== wpTok) return resolve();
    let done = false;
    const fin = () => {
      if (done) return;
      done = true;
      clearTimeout(id);
      wpWaiters.delete(fin);
      resolve();
    };
    const id = setTimeout(fin, Math.max(0, ms));
    wpWaiters.add(fin);
  });
}
// 播一句語音（folder=JP_Arona / JP_NP0035；voiceLang=kr 換 KR_ 目錄，缺檔退回 JP）
// speaker＝該句台詞的說話者（arona_workpage.json dialogs[].speaker：'Arona' | 'Plana'）——口型
// 只驅動說話者本人的骨架（wpLipStart 會核對；注意 lipsync.json 的 characterId 是 DialogCategory
// 的角色（夜間類別 79 全部是 9009005 Plana），不能用來區分 coexist 裡實際說話的是誰）。
function wpPlayClip(folder, name, tok, speaker) {
  return new Promise((resolve) => {
    if (tok !== wpTok) return resolve();
    const f = (voiceLang === 'kr') ? String(folder).replace(/^JP_/, 'KR_') : folder;
    wpNote('voice', { folder: f, name });
    const url = assetUrl(`assets/voice/${f}/${name}.${audioExt}`);
    const audio = graphAudio(url);
    armAudioFallback(audio, url);
    try { audio.volume = Math.max(0, Math.min(1, volGain('voice'))); } catch {}
    let done = false;
    const fin = () => {
      if (done) return;
      done = true;
      try { audio.onended = null; audio.onerror = null; } catch {}
      wpAudios.delete(audio);
      wpClipFins.delete(fin);
      // 口型收尾（Landing-SPEC §3）：clip 播完／被打斷＝還原待機嘴形
      wpLipStop(tok);
      resolve();
    };
    // 口型起點：語音開播的同一刻（遊戲＝PlayVoice 之後立刻 TryPlayLipsync，§6.1 呼叫點）。
    // 有 lip 資料才掛；wpLipStart 內部檢查骨架／slot／資料，缺任何一項就不動嘴。
    if (WP_LIPSYNC && WP_LIPSYNC.voices && WP_LIPSYNC.voices[name]) {
      try { audio.addEventListener('playing', () => wpLipStart({ __wpLipClip: name, __wpLipSpeaker: speaker }, audio, tok), { once: true }); } catch {}
      // 'playing' 事件在某些 muted/headless 管線不觸發——保險：canplay 後 100ms 再試一次（wpLipStart 冪等：先 Stop）
      try { audio.addEventListener('canplay', () => setTimeout(() => { if (audio.currentTime > 0 || !audio.paused) wpLipStart({ __wpLipClip: name, __wpLipSpeaker: speaker }, audio, tok); }, 60), { once: true }); } catch {}
    }
    wpClipFins.add(fin);
    audio.onended = fin;
    audio.onerror = () => {
      if (audio.dataset.extSwapped && !audio.dataset.extPlayed) { audio.dataset.extPlayed = '1'; return; }
      if (voiceLang === 'kr' && !audio.dataset.jpFallback) {
        audio.dataset.jpFallback = '1';
        try { audio.src = assetUrl(`assets/voice/${folder}/${name}.${audioExt}`); audio.play().catch(fin); return; } catch {}
      }
      fin();
    };
    audio.play().catch(fin);
    wpAudios.add(audio);
    const chk = () => { if (done) return; if (tok !== wpTok) { try { audio.pause(); } catch {} fin(); } else setTimeout(chk, 120); };
    setTimeout(chk, 120);
  });
}

function wpClearBoxStyle() {
  try {
    chatDialog.style.padding = '';
    chatDialog.style.minWidth = '';
    chatDialog.style.minHeight = '';
    chatBubble.style.transform = '';
    chatText.style.fontSize = '';
    chatText.style.lineHeight = '';
    chatText.style.letterSpacing = '';
    chatText.style.color = '';
    chatText.style.textAlign = '';
    chatText.style.maxWidth = '';
    chatText.style.opacity = '';
    delete chatDialog.dataset.wpSprite;
  } catch {}
}
function wpNguiAlign(box) {
  // NGUI UILabel.mAlignment：0=Automatic（由 textPivot 推導）、1=Left、2=Center、3=Right（ProcessText@0x1C21FE8）
  const al = box && box.align;
  if (al === 1) return 'left';
  if (al === 2) return 'center';
  if (al === 3) return 'right';
  const piv = (box && box.textPivot) | 0;
  if (piv === 1 || piv === 4 || piv === 7) return 'center';
  if (piv === 2 || piv === 5 || piv === 8) return 'right';
  return 'left';
}
// ---- 說話口型（Landing-SPEC §3）────────────────────────────────────────────
// 遊戲機制（game-nav-survey.md §6.1，反組譯量到的）：
//   ChatDialog.<CoDialog> 每句「開始播」時呼叫 TryPlayLipsync（0x32C8F88 無語音分支／
//   0x32C9A80 語音分支，都緊接 PlayVoice）→ LipsyncDataRepository.TryPlayLipsync →
//   SpineMouthInfo 以 SkeletonData＋slot 解析嘴形 attachment → SpineProcess.
//   AddMouthAnimation → Spine.AnimationState.SetAnimation(track, anim, loop=false)。
//   時間來源＝AnimJson 關鍵幀（MouthSegmentData.BeginTime×0.01s＝百分之一秒，
//   0x3115D54 fmul 0.01），由 Spine 的 AttachmentTimeline 播放（非音訊時鐘、非輪詢）。
//   關閉＝ChatDialog.Clear → SpineBase.StopAllTracks(-1) → SetEmptyAnimations 清軌。
//   AnimJsonKr 全表 null（113 列 vtable vsize=8）＝KR 語音也用 AnimJson（JP 資料）
//   ——install_arona_lipsync.py 對 113 列逐列實測，native 端 get_AnimJsonKr 只在
//   nationVoice==KR 且欄位存在時才讀（0x357FCF8 分支）；欄位不存在＝退回 AnimJson。
// Player 實作：以 rAF 幀驅動站立立繪 wpStandee（arona_spr／np0035_spr；shape 1–6 →
// Mouse/Mouth_01..06）的 Spine 嘴形 slot 的 attachment（時間錨＝audio.currentTime，語音實播
// 時鐘——AnimJson 的絕對秒；無語音的句子無口型，與遊戲「TryGetMouthSegmentKeyFrames 回
// false 直接 return」一致）。
//   · 只在 Stand 狀態（站立立繪 wpStandee 可見）啓動：非 Stand 的 SpineSceneActor.PlayDialog
//     （0x3141c10）呼叫 ChatDialog.Init 時傳 spineCharacter=null（0x3141d54 mov x5, xzr），
//     ChatDialog.TryPlayLipsync（0x32c8948 ldr x4,[x20,#0x30]）把它交給
//     LipsyncDataRepository.TryPlayLipsync（0x357fcf8），後者對 null 直接回 false
//     （0x357fe50 Object.op_Implicit → tbz w0 → 0x357ff28 mov w0, wzr）⇒ 遊戲在非 Stand 狀態
//     不播嘴形（場景骨架 SpineBackground 的嘴形附件維持 idle 不動）。
//   · 說話者核對（對 Stand 也成立）：台詞 speaker → characterId 必須等於 wpState.characterId
//     （Stand 立繪只畫該狀態的角色：日 彩奈／夜 普拉娜），否則不驅動（不猜）。
// shape 1–6（MouthShape A–F＝dump.cs:1362559；attachment 實名由 skel/atlas 確認）。
let wpLip = null;   // { clip, items, skel, slot, pattern, audio, tok, idleAtt, last }
function wpLipAttachmentName(pattern, shape) {
  // shape 1–6 → <pattern>01..06（MouthShape A–F，dump.cs:1362559）
  return pattern + String(shape).padStart(2, '0');
}
function wpLipFindSlot(standee, entries) {
  // 嘴形 slot：優先「目前 attachment 名稱符合 Mouse_／Mouth_ 慣例」的 slot（skel 實測
  // 兩骨架的 slot 名與 attachment 名同名：arona_spr slot 'Mouse_01'、np0035_spr 'Mouth_01'）。
  try {
    for (const slot of standee.skeleton.slots) {
      const att = slot.getAttachment && slot.getAttachment();
      const nm = att && att.name;
      if (nm && entries.includes(nm)) return slot;
    }
    // 退路：slot 名本身符合慣例
    return standee.skeleton.slots.find((s) => entries.includes(s.data.name)) || null;
  } catch { return null; }
}
function wpLipStart(line, audio, tok) {
  wpLipStop(tok);
  if (!WP_LIPSYNC || tok !== wpTok) return;
  // 多語音句（如 Enter 的 default_tts＋work_in_1）：遊戲對每個 VoiceId 各自 TryPlayLipsync
  // （CharacterDialogInfo.VoiceId[] 逐項、index 對應）；這裡對「正在播的這個 clip」
  // 用它的 items——由呼叫端在每段 clip 開播時呼叫本函式。
  const v = line && line.__wpLipClip && WP_LIPSYNC.voices[line.__wpLipClip];
  if (!v || !Array.isArray(v.items) || !v.items.length) return;   // 無資料句：不動嘴（遊戲一致）
  // 只有 Stand 狀態（站立立繪）會啓動嘴形；非 Stand 的 SpineSceneActor.PlayDialog 傳
  // spineCharacter=null（0x3141d54）→ TryPlayLipsync 回 false（0x357fe50→0x357ff28），故這裡不動。
  if (!wpIsStand(wpState)) return;
  // 說話者（台詞資料的 speaker 欄位）→ CharacterId；Stand 立繪只畫 wpState 的角色
  // （日 彩奈／夜 普拉娜）→ 說話者必須就是該角色，否則不驅動（不猜）。
  const speakerCharId = wpLipSpeakerCharId(line && line.__wpLipSpeaker);
  if (speakerCharId == null || !wpState || wpState.characterId == null) return;
  if (speakerCharId !== wpState.characterId) return;
  if (!wpStandee || !wpStandee.visible) return;
  const isArona = speakerCharId === 9009000;
  const meta = WP_LIPSYNC.mouthAttachments && (isArona ? WP_LIPSYNC.mouthAttachments.arona : WP_LIPSYNC.mouthAttachments.plana);
  if (!meta || !Array.isArray(meta.attachments) || !meta.pattern) return;
  const slot = wpLipFindSlot(wpStandee, meta.attachments);
  if (!slot) return;
  const idleAtt = (() => { try { const a = slot.getAttachment && slot.getAttachment(); return a ? a.name : null; } catch { return null; } })();
  wpLip = { items: v.items, skel: wpStandee, slot, pattern: meta.pattern, idleAtt, audio, tok,
            clip: line.__wpLipClip, last: null, speaker: line.__wpLipSpeaker || null };
  wpNote('lipsyncStart', { clip: wpLip.clip, items: v.items.length, slot: slot.data.name,
    skel: 'standee', speaker: wpLip.speaker, charId: speakerCharId });
}
function wpLipTick() {
  const L = wpLip;
  if (!L || L.tok !== wpTok || !L.skel) { return; }
  // 時間＝語音實播時鐘（AnimJson 是絕對秒序列）。音訊未就緒/被清 → 還原待機嘴。
  const t = L.audio && Number.isFinite(L.audio.currentTime) ? L.audio.currentTime : null;
  let shape = null;
  if (t != null) {
    // 百分之一秒→秒：items 的 begin/end 已是 0.01s 單位的整數（0x3115D54 fmul 0.01）
    for (const it of L.items) {
      if (t >= it.begin / 100 && t < it.end / 100) { shape = it.shape; break; }
    }
  }
  try {
    if (shape == null) {
      if (L.last == null) return;
      L.last = null;
      // 句子結束／Clear：還原待機嘴形（StopAllTracks → SetEmptyAnimations 的等價；
      // 復位到播口型前的 attachment）
      if (L.idleAtt) {
        try {
          const named = L.skel.skeleton.getAttachmentByName(L.slot.data.name, L.idleAtt);
          L.slot.setAttachment(named || null);
        } catch { L.slot.setAttachment(null); }
      } else {
        L.slot.setAttachment(null);
      }
      // setAttachment 後 update(0) 讓 pixi-spine rebuild（見水槽探針）。
      try { L.skel.update(0); } catch {}
      return;
    }
    L.last = shape;
    // 逐幀確認目前附件是否等於該 shape 的附件（不只是 shape 變了才換；立繪的 idle
    // AttachmentTimeline 在迴圈起點可能把嘴形寫回待機附件）。
    const nm = wpLipAttachmentName(L.pattern, shape);
    if (!nm) return;
    const cur = L.slot.getAttachment ? L.slot.getAttachment() : L.slot.attachment;
    if (cur && cur.name === nm) return;
    const named = L.skel.skeleton.getAttachmentByName(L.slot.data.name, nm);
    if (!named) return;
    L.slot.setAttachment(named);
    try { L.skel.update(0); } catch {}
  } catch {}
}
function wpLipStop(tok) {
  const L = wpLip;
  if (!L) return;
  if (tok != null && L.tok !== tok) return;
  wpLip = null;
  // 還原待機嘴形（等同遊戲 StopAllTracks 清口型軌）
  try {
    if (L.skel) {
      if (L.idleAtt) {
        try {
          const named = L.skel.skeleton.getAttachmentByName(L.slot.data.name, L.idleAtt);
          L.slot.setAttachment(named || null);
        } catch { try { L.slot.setAttachment(null); } catch {} }
      }
      try { L.skel.update(0); } catch {}
    }
  } catch {}
  try { wpNote('lipsyncEnd', { clip: L.clip }); } catch {}
}
// 泡泡框顯示一句（位置／貼圖／padding／字級／字色／對齊／mFlip 全由 prefab box 驅動）
function wpShowBubble(line) {
  const st = wpState;
  const box = st && st.boxes && (st.boxes[line.type] || st.boxes.UITalk || st.boxes.Talk);
  wpActiveBox = box || null;
  const origin = (line.applyPosition && line.pos) ? line.pos : (box ? box.pos : [0, 0]);
  const off = (box && box.offset) ? box.offset : [0, 0];
  const apos = st ? st.pos : [0, 0];
  wpBubbleTL = [apos[0] * 100 + origin[0] + off[0], apos[1] * 100 + origin[1] + off[1]];
  chatDialog.dataset.dtype = line.type || 'Talk';
  chatDialog.dataset.lang = wpLineLang(line);
  chatDialog.dataset.wp = '1';
  if (box) {
    if (box.sprite) chatDialog.dataset.wpSprite = box.sprite;
    else delete chatDialog.dataset.wpSprite;
    if (Array.isArray(box.anchor) && box.anchor.length === 4) {
      const [aL, aR, aT, aB] = box.anchor.map((v) => Math.abs(Number(v) || 0));
      chatDialog.style.padding =
        `calc(${aT} * var(--bs)) calc(${aR} * var(--bs)) calc(${aB} * var(--bs)) calc(${aL} * var(--bs))`;
    }
    const fs = Number(box.fontSize) || 52;
    const sy = Number(box.spacingY) || 0;
    const sx = box.spacingX != null ? Number(box.spacingX) : -2;
    chatText.style.fontSize = `calc(${fs} * var(--bs))`;
    chatText.style.lineHeight = `calc(${fs + sy} * var(--bs))`;
    chatText.style.letterSpacing = `calc(${sx} * var(--bs))`;
    if (Array.isArray(box.color) && box.color.length === 3) {
      const [r, g, b] = box.color.map((c) => Math.round(Math.max(0, Math.min(1, c)) * 255));
      chatText.style.color = `rgb(${r},${g},${b})`;
    }
    chatText.style.textAlign = wpNguiAlign(box);
    // NGUI overflow=0(ShrinkContent) 照框寬限制換行；overflow=2(ResizeFreely) 照作者換行展開（不硬鎖 88px）。
    if (box.overflow === 0 && box.textW > 0) {
      chatText.style.maxWidth = `calc(${box.textW} * var(--bs))`;
    } else {
      chatText.style.maxWidth = 'none';
    }
    if (box.sprite === 'Common_Balloon_Type2' && box.w > 0 && box.h > 0) {
      chatDialog.style.minWidth = `calc(${box.w} * var(--bs))`;
      chatDialog.style.minHeight = `calc(${box.h} * var(--bs))`;
    } else if (box.sprite === 'Common_Balloon_LargeType') {
      chatDialog.style.minWidth = 'calc(164 * var(--bs))';
      chatDialog.style.minHeight = 'calc(156 * var(--bs))';
    } else {
      chatDialog.style.minWidth = '';
      chatDialog.style.minHeight = box.h ? `calc(${Math.min(box.h, 173)} * var(--bs))` : '';
    }
    const flip = box.mFlip | 0;
    const tfx = (flip & 1) ? 'scaleX(-1)' : '';
    const tfy = (flip & 2) ? 'scaleY(-1)' : '';
    chatBubble.style.transform = tfx + (tfx && tfy ? ' ' : '') + tfy || 'none';
  }
  showChat(wpSpeakerName(line.speaker), wpLineText(line));
  wpNote('bubble', { speaker: line.speaker, type: line.type, sprite: box?.sprite || null, text: wpLineText(line) });
}
function positionWorkpageChat() {
  if (!wpBubbleTL) return;
  const vw = app.renderer.width, vh = app.renderer.height;
  const cs = charScale * (cam?.scale || 1);
  // spine 骨架原點螢幕座標（applyCamera：spine.x = vw/2、spine.y = vh/2 + sceneBiasY）
  const ax = vw / 2, ay = vh * 0.5 + sceneBiasY;
  chatDialog.style.bottom = 'auto';
  chatDialog.style.transform = 'none';
  const bw = chatDialog.offsetWidth, bh = chatDialog.offsetHeight;
  // 遊戲 UI 座標：spine GO 原點在 UI root 中心下方 962px（= cameraTargetY）；1 UI px = 1 骨架單位。
  // X 往右、Y 往上 → 螢幕 x = ax + X*cs、y = ay − Y*cs。
  // Bg.mPivot=2/5/8（TopRight 等）時以右緣對齊 box origin，文字變長往左長（尾巴對準角色）。
  let x = ax + wpBubbleTL[0] * cs;
  if (wpActiveBox && (wpActiveBox.mPivot === 2 || wpActiveBox.mPivot === 5 || wpActiveBox.mPivot === 8) && wpActiveBox.w > 0) {
    x = ax + (wpBubbleTL[0] + wpActiveBox.w) * cs - bw;
  }
  let y = ay - wpBubbleTL[1] * cs;
  const maxX = vw - bw - 6;
  if (x < 6) x = 6;
  if (x > maxX) x = maxX;
  if (y < 6) y = 6;
  if (y + bh > vh - 6) y = vh - 6 - bh;
  if (y < 6) y = 6;
  chatDialog.style.left = x + 'px';
  chatDialog.style.top = y + 'px';
}

// 播一句（泡泡＋語音；CoDialog 0x32C9F48..0x32C9FCC：有語音＝clip.length+0.5s，無語音＝Duration(ms)）
// 口型：對「正在播的這個 clip」掛上它的唇形資料——掛載／逐幀／收尾都在 wpPlayClip
// （wpLipStart 由 audio 'playing' 事件觸發＝語音開播同一刻；fin() 呼叫 wpLipStop 還原）。
// 無唇形資料的 clip 不掛（wpPlayClip 的 WP_LIPSYNC.voices 查表），與遊戲「TryGet 回
// false 直接 return」一致。遊戲＝每個 VoiceId 各自 TryPlayLipsync（§6.1 呼叫點）。
async function wpRunLine(line, tok, seq) {
  const live = () => tok === wpTok && seq === wpDialogSeq;
  if (!live()) return;
  wpShowBubble(line);
  let voiced = false;
  for (const v of (line.voices || [])) {
    if (!live()) return;
    voiced = true;
    await wpPlayClip(v.folder, v.name, tok, line.speaker);
    if (!live()) return;
  }
  if (!live()) return;
  if (voiced) await wpSleep(500, tok);
  else if (line.duration > 0) await wpSleep(line.duration, tok);
}
// 選句：Idle＝隨機一組（群組內依序）；Enter/Exit＝PickRandomOne 隨機一句
function wpPickLines(cond) {
  const st = wpState;
  if (!st) return [];
  const d = wpDialogs(st.category);
  if (!d) return [];
  if (cond === 0) {
    const g = d.idle || [];
    return g.length ? g[Math.floor(Math.random() * g.length)] : [];
  }
  const arr = cond === 1 ? (d.enter || []) : (d.exit || []);
  return arr.length ? [arr[Math.floor(Math.random() * arr.length)]] : [];
}
async function wpPlayDialog(cond, tok) {
  // 面板試播中不插播（同 wpStandBodyTouch 的 preview 守衛）：資訊面板的工作頁試播也走 wpPlayClip／
  // 共用 wpAudios，這裡開頭的 wpStopAudio 會把試播的音掐掉、兩路語音也會重疊。
  if (tok !== wpTok || preview) return;
  const lines = wpPickLines(cond);
  wpNote('dialog', { cond, cat: wpState && wpState.category, n: lines.length, lines: lines.map(l => l.jp) });
  if (!lines.length) return;
  // 新對話打斷舊對話（遊戲：PlayDialog → chatDialog.Clear(false) → StartDialog）
  const seq = ++wpDialogSeq;
  wpStopAudio();
  wpWakeAll();
  wpDialogBusy = true;
  try {
    for (const line of lines) {
      if (tok !== wpTok || seq !== wpDialogSeq) return;
      await wpRunLine(line, tok, seq);
    }
  } finally {
    if (tok === wpTok && seq === wpDialogSeq) {
      wpDialogBusy = false;
      hideChat();
    }
  }
}
// CoPlayIdleDialog：每 random(min,max) 秒試一次 StartDialog(false)（對話中＝跳過，等下一輪）
// 遊戲真值：StandActor 的 BoxCollider 停用 ⇒ SpineSceneActor.PlayDialog 被擋掉、不起此計時器。
function wpArmIdle(tok) {
  if (tok !== wpTok) return;
  const st = wpState;
  if (!st || wpIsStand(st)) return;
  const lo = Math.max(0, st.minDuration || 0), hi = Math.max(lo, st.maxDuration || 0);
  if (!(hi > 0)) return;
  const sec = lo + Math.random() * (hi - lo);
  const ms = Math.max(16, sec * 1000);
  wpIdleTimer = setTimeout(() => {
    if (tok !== wpTok || !spine) return;
    if (!wpDialogBusy && !wpBusy && !wallpaperPaused) wpPlayDialog(0, tok);
    wpArmIdle(tok);
  }, ms);
}
function wpApplyTracks(state) {
  if (!spine) return;
  // 舊 actor 軌清空（SpineScenePlayer.SetAnimation：SetEmptyAnimation(trackIndex, 0)）
  for (let t = 1; t <= 6; t++) { try { spine.state.setEmptyAnimation(t, 0); } catch {} }
  for (const tr of (state.idleTracks || [])) {
    if (!has(tr.anim)) continue;
    try {
      const e = spine.state.setAnimation(tr.track, tr.anim, !!tr.loop);
      if (e) e.mixDuration = tr.mix || 0.2;   // 遊戲：MixDuration 0 → SkeletonData.defaultMix 0.2
    } catch {}
  }
}
function wpIsStand(state) {
  return !!(state && (state.name === 'Stand' || (!state.isIdle && state.category === 12)));
}
function wpStandHas(name) {
  if (!wpStandee || !name || !wpStandee.state?.data?.skeletonData) return false;
  return !!wpStandee.state.data.skeletonData.findAnimation(name);
}
function wpStopBlink() {
  if (wpBlinkTimer) { clearTimeout(wpBlinkTimer); wpBlinkTimer = null; }
}
function wpArmBlink(tok, extraSec = 0) {
  wpStopBlink();
  const b = wpStandeeCfg && wpStandeeCfg.blink;
  if (!b || !wpStandee || !wpStandee.visible || tok !== wpTok) return;
  if (!wpStandHas(b.anim)) return;
  const lo = Number.isFinite(b.minDelay) ? b.minDelay : 2.5;
  const hi = Number.isFinite(b.maxDelay) ? b.maxDelay : 4.5;
  const waitMs = Math.max(100, (extraSec + lo + Math.random() * Math.max(0, hi - lo)) * 1000);
  wpBlinkTimer = setTimeout(() => {
    wpBlinkTimer = null;
    if (tok !== wpTok || !wpStandee || !wpStandee.visible) return;
    if (wpStandBusy || exporting || animActive || wallpaperPaused) { wpArmBlink(tok, 0); return; }
    try {
      const tr = b.track ?? 2;
      const e0 = wpStandee.state.setAnimation(tr, b.anim, false);
      const extra = randIntRange(b.addMin ?? 0, (b.addMax ?? 1) + 1);
      for (let i = 0; i < extra; i++) wpStandee.state.addAnimation(tr, b.anim, false, 0);
      wpBlinkCount++;
      wpNote('standBlink', { anim: b.anim, extra });
      const dur = (e0 && e0.animation ? e0.animation.duration : 0.133) * (1 + extra);
      wpArmBlink(tok, dur);
    } catch { wpArmBlink(tok, 0); }
  }, waitMs);
}
function wpStandShow(on, tok) {
  wpStopBlink();
  clearTimeout(wpStandEndTimer); wpStandEndTimer = null;
  clearTimeout(wpStandPress?.timer); wpStandPress = null;
  wpStandIk = null;
  wpStandBusy = null;
  if (!wpStandee || !wpStandeeCfg) return;
  if (!on) {
    wpStandee.visible = false;
    wpStandee.autoUpdate = false;
    return;
  }
  const idleAnim = wpStandeeCfg.idle || 'Idle_01';
  wpStandee.visible = true;
  wpStandee.autoUpdate = true;
  try {
    wpStandee.state.clearTracks();
    wpStandee.skeleton.setToSetupPose();
    if (wpStandHas(idleAnim)) {
      const e = wpStandee.state.setAnimation(0, idleAnim, true);
      if (e) e.mixDuration = 0;
    }
    wpStandee.update(0);
  } catch {}
  wpArmBlink(tok !== undefined ? tok : wpTok, 0);
}
async function wpCreateStandee(lobbyName, variant, alive) {
  wpDestroyStandee();
  if (!workpageFor(lobbyName)) return;
  const cfg = WP_DATA && WP_DATA.standee && WP_DATA.standee[variant || 'day'];
  if (!cfg || !cfg.skel || !cfg.atlas || !spine) return;
  const skelUrl = assetUrl(`assets/spine/${lobbyName}/${cfg.skel}`);
  const atlasUrl = assetUrl(`assets/spine/${lobbyName}/${cfg.atlas}`);
  const pngUrls = (cfg.png || []).map((p) => assetUrl(`assets/spine/${lobbyName}/${p}`));
  wpStandeeUrls = { skelUrl, atlasUrl, pngUrls, cacheKey: `${skelUrl}-${atlasUrl}-1` };
  try {
    await Promise.all([Assets.load(skelUrl), Assets.load(atlasUrl)]);
    await ensureLiveAtlas(atlasUrl);
    if (!alive() || !spine || currentLobby !== lobbyName) { wpDestroyStandee(); return; }
    const st = Spine.from({ skeleton: skelUrl, atlas: atlasUrl, darkTint: DARK_TINT_MODE });
    st.ticker = app.ticker;
    st.state.data.defaultMix = 0;
    st.__baLobby = lobbyName;
    fixAdditiveSlots(st);
    try { await prepareHdrLights(st, atlasUrl); } catch (e) { log('[wp-standee] hdr prepare 失敗: ' + (e?.message || e)); }
    if (!alive() || !spine || currentLobby !== lobbyName) {
      try { const ts = collectTextures(st); st.destroy(); destroyTextures(ts); } catch {}
      wpDestroyStandee();
      return;
    }
    const pos = cfg.pos || [-691, -216];
    const sc = cfg.scale || 1.3000319;
    st.position.set(pos[0], -pos[1]);
    st.scale.set(sc, sc);
    st.visible = false;
    st.autoUpdate = false;
    st.beforeUpdateWorldTransforms = () => wpUpdateStandIk();
    wpStandee = st;
    wpStandeeCfg = cfg;
    const pIdx = particleLayer && particleLayer.parent === spine ? spine.getChildIndex(particleLayer) : spine.children.length;
    spine.addChildAt(st, pIdx);
    reorderWorkpageLayers();   // P5：[ particleLayer, wpStandee(此 st), wpFrontLayer ]
    log(`[wp-standee] 已載入 ${variant || 'day'} (${cfg.skel}) pos=(${pos[0]},${-pos[1]}) scale=${sc}`);
  } catch (e) {
    console.warn('[wp-standee] 載入失敗', e?.message || e);
    wpDestroyStandee();
  }
}
function wpDestroyStandee() {
  wpStopBlink();
  clearTimeout(wpStandEndTimer); wpStandEndTimer = null;
  clearTimeout(wpStandPress?.timer); wpStandPress = null;
  wpStandIk = null;
  wpStandBusy = null;
  wpStandeeCfg = null;
  const st = wpStandee;
  wpStandee = null;
  let ts = null;
  if (st) {
    try { ts = collectTextures(st); } catch {}
    try { st.removeFromParent(); } catch {}
    try { st.destroy(); } catch {}
  }
  const u = wpStandeeUrls;
  wpStandeeUrls = null;
  if (u) {
    const safeUnload = (url) => {
      try { if (Assets.cache?.has?.(url)) Assets.unload(url); } catch {}
    };
    safeUnload(u.skelUrl);
    safeUnload(u.atlasUrl);
    for (const pu of (u.pngUrls || [])) safeUnload(pu);
    try { if (Cache.has(u.cacheKey)) Cache.remove(u.cacheKey); } catch {}
  }
  if (ts) destroyTextures(ts);
}
function wpStandCorners(rec) {
  if (!wpStandee || !rec) return [];
  const hw = rec.w / 2, hh = rec.h / 2;
  return [[hw, hh], [-hw, hh], [-hw, -hh], [hw, -hh]].map(([lx, ly]) =>
    wpStandee.toGlobal({ x: rec.cx + lx, y: rec.cy + ly }));
}
function wpStandZoneAt(sx, sy) {
  if (!wpStandee || !wpStandee.visible || !wpStandeeCfg) return null;
  const cands = [];
  if (wpStandeeCfg.ik?.hairpat) cands.push({ kind: 'pat', rec: wpStandeeCfg.ik.hairpat });
  if (wpStandeeCfg.bodyTouch) cands.push({ kind: 'talk', rec: wpStandeeCfg.bodyTouch });
  if (wpStandeeCfg.ik?.eye) cands.push({ kind: 'look', rec: wpStandeeCfg.ik.eye });
  let best = null;
  for (const c of cands) {
    const q = wpStandCorners(c.rec);
    if (!q.length || !pointInQuad(sx, sy, q)) continue;
    const xs = q.map(p => p.x), ys = q.map(p => p.y);
    const nc = Math.hypot(sx - (Math.min(...xs) + Math.max(...xs)) / 2, sy - (Math.min(...ys) + Math.max(...ys)) / 2);
    const d = c.rec.depth ?? -90;
    if (!best || d > best.d || (d === best.d && nc < best.nc)) best = { ...c, d, nc };
  }
  return best;
}
function wpStandBodyTouch() {
  if (!wpActive() || !wpStandee || !wpStandee.visible) return false;
  if (exporting || animActive || preview || state.introBlock || wallpaperPaused) return false;
  // ChatDialog.StartDialog (0x32c8598)：若 coroutine != null (正在播) 直接 return false
  if (wpDialogBusy) return false;
  wpNote('standTouch', { cat: wpState && wpState.category });
  wpPlayDialog(0, wpTok);
  return true;
}
function wpSetupStandIk(kind, rec) {
  if (!wpStandee || !rec || !rec.dragBone || !rec.drag) return false;
  const bone = wpStandee.skeleton.findBone(rec.dragBone);
  if (!bone) return false;
  const g = rec.drag;
  const restLocal = { x: g.ox || 0, y: -(g.oy || 0) };
  wpStandIk = {
    bone, kind, restLocal,
    rect: { x0: g.x0, y0: g.y0, x1: g.x1, y1: g.y1 },
    off: { x: g.offx || 0, y: g.offy || 0 },
    eps2: 0.5, spd: rec.dragSpd || 0.16, relSpd: rec.relSpd || 0.07, pressing: true,
  };
  bone.x = restLocal.x; bone.y = restLocal.y;
  wpStandLastIkT = 0;
  return true;
}
function wpUpdateStandIk() {
  if (!wpStandee || !wpStandIk || !wpStandIk.bone) return;
  const now = performance.now() / 1000;
  const dt = Math.min(0.05, Math.max(0, now - (wpStandLastIkT || now)));
  wpStandLastIkT = now;
  const d = wpStandIk;
  const b = d.bone;
  const k = Math.min(1, Math.max(0, (d.pressing ? d.spd : d.relSpd) * dt * 60));
  if (k <= 0) return;
  if (d.pressing) {
    const c = wpStandee.worldTransform.applyInverse({ x: ikPointer.x, y: ikPointer.y });
    const l = b.parent ? b.parent.worldToLocal({ x: c.x, y: c.y }) : { x: c.x, y: c.y };
    const tx = Math.min(Math.max(l.x + d.off.x, d.rect.x0), d.rect.x1);
    const ty = Math.min(Math.max(l.y - d.off.y, -d.rect.y1), -d.rect.y0);
    b.x += (tx - b.x) * k;
    b.y += (ty - b.y) * k;
  } else {
    b.x += (d.restLocal.x - b.x) * k;
    b.y += (d.restLocal.y - b.y) * k;
    const dx = d.restLocal.x - b.x, dy = d.restLocal.y - b.y;
    if (dx * dx + dy * dy < d.eps2) {
      b.x = d.restLocal.x; b.y = d.restLocal.y;
      if (wpStandIk === d) wpStandIk = null;
    }
  }
}
function wpStandPressTrigger() {
  const sess = wpStandPress;
  if (!sess || sess.triggered || !wpStandee || !wpStandee.visible || sess.tok !== wpTok) return;
  if (wpStandBusy || exporting || animActive || wallpaperPaused) return;
  const rec = sess.rec;
  if (!rec || !rec.clip || !wpStandHas(rec.clip)) return;
  wpStopBlink();
  wpStandBusy = sess.kind;
  sess.triggered = true;
  try {
    wpStandee.state.setAnimation(1, rec.clip, true);
    const syncs = rec.sync || [];
    if (syncs.length && wpStandHas(syncs[0])) wpStandee.state.setAnimation(2, syncs[0], true);
    else wpStandee.state.setEmptyAnimation(2, 0);
  } catch {}
  wpSetupStandIk(sess.kind, rec);
  wpNote('standGesture', { kind: sess.kind, clip: rec.clip });
}
function wpStandEndGesture(kind, rec) {
  if (!wpStandee || wpStandBusy !== kind) return;
  if (wpStandIk) wpStandIk.pressing = false;
  let durMs = 150;
  try {
    if (rec?.end && wpStandHas(rec.end)) {
      const e1 = wpStandee.state.setAnimation(1, rec.end, false);
      if (e1?.animation) durMs = Math.max(durMs, e1.animation.duration * 1000);
    } else wpStandee.state.setEmptyAnimation(1, 0);
    const endSyncs = rec?.endSync || [];
    if (endSyncs.length && wpStandHas(endSyncs[0])) {
      const e2 = wpStandee.state.setAnimation(2, endSyncs[0], false);
      if (e2?.animation) durMs = Math.max(durMs, e2.animation.duration * 1000);
    } else wpStandee.state.setEmptyAnimation(2, 0);
  } catch {}
  const tok = wpTok;
  const settle = () => {
    if (tok !== wpTok || !wpStandee || !wpStandee.visible) return;
    if (wpStandIk && wpStandIk.kind === kind) { wpStandEndTimer = setTimeout(settle, 32); return; }
    wpStandEndTimer = null;
    try { wpStandee.state.setEmptyAnimation(1, 0); wpStandee.state.setEmptyAnimation(2, 0); } catch {}
    wpStandBusy = null;
    wpArmBlink(tok, 0);
  };
  clearTimeout(wpStandEndTimer);
  wpStandEndTimer = setTimeout(settle, durMs + 50);
  wpNote('standGestureEnd', { kind, end: rec?.end || null });
}
// wpFxWaiters 只存 wpFxSleep 的 coroutine 等待回呼（state 切換時由 wpFxWakeAll() 中斷）；
// wpFxTimers 只存 navTimer／kickTimer 的 setTimeout 數字 ID（wpReset 用 clearTimeout 清除），兩者分開避免誤呼叫非函式。
const wpFxWaiters = new Set();
function wpFxSleep(ms, tok) {
  return new Promise((resolve) => {
    if (tok !== wpTok) return resolve();
    let done = false;
    const fin = () => {
      if (done) return;
      done = true;
      clearTimeout(id);
      wpFxWaiters.delete(fin);
      resolve();
    };
    const id = setTimeout(fin, Math.max(0, ms));
    wpFxWaiters.add(fin);
  });
}
function wpFxWakeAll() {
  for (const f of [...wpFxWaiters]) { try { f(); } catch {} }
}
// Player.OnEnable → 所有 actor SetActive(false)、EnableFxEnter(false)、EnableFxExit(false)
// → Actor.OnEnable → EnableFxEnter(true)、EnableFxExit(false)（SPEC §3.2）。
// 工作頁 GO 分支：ON 時在 sys.actWin 帶代表窗 [0,1e9)（particleGate 放行），
// OFF 由 g.enabled=false 讓 tickLobbyParticles 的 inWin 判為窗外硬清；
// 兩者共用同一條 actWin／inWin 路徑，不另造第二套粒子引擎。
const WP_WIN_ON = [[0, 1e9]];
function wpSetBranch(on, groups) {
  for (const g of groups) g.enabled = !!on;
}
let wpEnterOnBeforeInit = false;   // wpSetState 先於 initLobbyParticles 時保存 Enter 分支
// 2026-12-27：FxExit 改成 per-actor 閘（遊戲 prefab SpineSceneActor.fxExitRoot＝各 actor 自己的
// *ActorFxExit GO；StandActor 沒有 fxExitRoot）。key＝state.go（白天/夜間同名 Sit 以 go 區分），
// 值＝該 FxExit 系統 goPath 裡的根 GO 名（day_tree/night_tree 的 fxExitRoot Transform 對照：
// Sleep→SleepActorFxExit、Watch→WatchActorFxExit、Sit→SitActorFxExit、AronaSleepSit→SleepSitActorFxExit、
// AronaSleepPeek→BlackAronaPeekActorFxExit、PotActor→PotActorFxExit；夜間 PlanaCabinet→CabinetActorFxExit、
// PlanaSit→SitActorFxExit、PlanaUmbrella→UmbrellaActorFxExit、PlanaWatchSky→BothWatchSkyFxExit、
// PlanaSitPeek→AronaPeekActorFxExit、PlanaPotActor→PotActorFxExit）。
const WP_FX_EXIT_ROOT = {
  SleepActor: 'SleepActorFxExit',
  WatchActor: 'WatchActorFxExit',
  SitActor: 'SitActorFxExit',
  AronaSleepSitActor: 'SleepSitActorFxExit',
  AronaSleepPeekActor: 'BlackAronaPeekActorFxExit',
  PotActor: 'PotActorFxExit',
  PlanaCabinetActor: 'CabinetActorFxExit',
  PlanaSitActor: 'SitActorFxExit',
  PlanaUmbrellaActor: 'UmbrellaActorFxExit',
  PlanaWatchSkyActor: 'BothWatchSkyFxExit',
  PlanaSitPeekActor: 'AronaPeekActorFxExit',
  PlanaPotActor: 'PotActorFxExit',
};
function wpEnableFxEnter(on, tok = wpTok) {
  if (!wpFxApi) { if (tok === wpTok) wpEnterOnBeforeInit = !!on; return; }
  if (tok !== wpTok) return;
  wpSetBranch(on, wpFxApi.enter);
  if (!wpFxGates) wpFxGates = { enter: false, exit: false, exitRoot: null, emoticonActor: null };
  wpFxGates.enter = !!on;
  wpNote('fxEnter', { on: !!on, n: wpFxApi.enter.length });
}
// 只開「目前 state 的 actor」自己的 fxExitRoot 底下系統；on=false 全關。
function wpEnableFxExit(on, tok = wpTok) {
  if (!wpFxApi || tok !== wpTok) return;
  const root = on ? (WP_FX_EXIT_ROOT[(wpState && wpState.go) || ''] || null) : null;
  let n = 0;
  for (const [name, g] of wpFxApi.exit) {
    const en = !!on && !!root && name === root;
    g.enabled = en;
    if (en) n++;
  }
  if (!wpFxGates) wpFxGates = { enter: false, exit: false, exitRoot: null, emoticonActor: null };
  wpFxGates.exit = !!on;
  wpFxGates.exitRoot = root;
  wpNote('fxExit', { on: !!on, root, n });
}
// PlayEmoticon() (0x3141F1C)：emoticonParent.localScale=1/SceneScale（prefab 100 → 0.01）
// 再 Utility.SetActive(emoticonParent,true) → 表情三粒子爆發；表情是 actor GO 子節點。
function wpPlayEmoticon(state, tok = wpTok) {
  if (!wpFxApi || !state || tok !== wpTok) return;
  // (c) 表情縮放已在資料 fullNet/sizeWorld=800.0064/800.006 烘焙，emoG.scale 是死碼：
  // 只按 actor 開關 g.enabled，不再寫 g.scale=0.01／1。
  const actor = state.go || state.name;
  let on = 0;
  for (const g of wpFxApi.emoticonRoot) {
    const en = (g.actor === actor);
    g.enabled = en;
    if (en) on++;
  }
  if (wpFxGates) wpFxGates.emoticonActor = actor;
  wpNote('emoticon', { state: actor, n: on });
}
function wpHideEmoticon() {
  if (!wpFxApi) return;
  for (const g of wpFxApi.emoticonRoot) g.enabled = false;
  if (wpFxGates) wpFxGates.emoticonActor = null;
}
// CoPlayFxExit(delay)：delay>0 才 WaitForSeconds(delay)，≤0 不等直接 EnableFxExit(true)
function wpCoPlayFxExit(delay, tok) {
  (async () => {
    if (delay > 0) await wpFxSleep(delay * 1000, tok);
    if (tok !== wpTok || !wpActive()) return;
    wpEnableFxExit(true, tok);
    wpNote('fxExitGo', { delay: +delay.toFixed(3), root: wpFxGates && wpFxGates.exitRoot,
      at: +performance.now().toFixed(0) });
  })();
}
function wpSetState(state) {
  if (!spine || !state) return;
  const tok = ++wpTok;
  wpStopAudio();
  wpWakeAll();
  wpFxWakeAll();
  if (wpIdleTimer) { clearTimeout(wpIdleTimer); wpIdleTimer = null; }
  wpDialogBusy = false;
  wpBusy = false;
  wpNavSayPanel = null;
  wpNavClearTimers();
  wpState = state;
  const isStand = wpIsStand(state);
  wpNote('state', { name: state.name, go: state.go, cat: state.category, stand: isStand });
  // Actor.OnEnable：emoticonParent SetActive(false) → EnableFxEnter(true) → EnableFxExit(false)
  // 2026-12-27：遊戲 prefab 的 SpineSceneActor.fxEnterRoot 只有 StandActor 非 null
  // （StandActorFxEnter：MeshTri 剪影＋Ring (3)/(5)）；其餘 6 個 actor（Sleep/Watch/Sit×2/
  // AronaSleepSit/AronaSleepPeek）的 fxEnterRoot=null，EnableFxEnter(true) 是 no-op
  // （il2cpp：if (fxEnterRoot != null) Utility.SetActive(fxEnterRoot, enable)）。
  // 舊版不分 state 一律 wpEnableFxEnter(true) → 非 Stand 待機也把 StandActorFxEnter 打開。
  wpHideEmoticon();
  wpEnableFxEnter(isStand, tok);
  wpEnableFxExit(false, tok);
  wpApplyTracks(state);
  wpStandShow(isStand, tok);
  if (isStand) {
    // 遊戲真值（UIWorkAronaScene.OnAnimationSet 0x3844F9C → SpineChatDialogContainer.OnOpened 0x3B69DD0）：
    //   1. StandActor 的 BoxCollider 停用 ⇒ SpineSceneActor.PlayDialog 被擋掉、不起 CoPlayIdleDialog（不會 16ms 連播）。
    //   2. OnOpened() → InitChatDialog(cat 12, cond 1) → BodyTouch() → ChatDialog.StartDialog()：
    //      播一次 Enter 對話並把 condition 轉為 Idle(0)；之後點立繪 BodyTouch 才播下一組 cat 12 Idle 對話。
    wpPlayDialog(1, tok);
  } else {
    wpPlayDialog(1, tok);   // Enter 對話（cond=1）＋ CoPlayIdleDialog
    wpArmIdle(tok);
  }
}
// 2026-12-27（複核回報）：首頁導覽列＝互斥的 toggle——一次只開一個面板。
//   背景：body.home #sidePanel.open 設 pointer-events:none（index.html:3903-3907）讓導覽列在值日生面板
//   開著時可點之後，才露出「#sidePanel 開著時點排行／匯出 → 目標面板疊在還開著的值日生面板上」這個
//   狀態（toggleRankPanel(true) 只關設定面板、openExportPanel() 誰都不關）。
//   · 目前開著的正是「同一個」導覽項（duty↔#sidePanel、rank↔#rankPanel、export↔#exportPanel、
//     settings／wallpaper↔#settingsPanel 依桌布分頁區分）→ 關閉它、不播台詞（toggle 直覺）。
//   · 開著的是別的面板 → wpNavCloseAll() 先全部關掉，再走原本的 wpNavSay 台詞＋350ms openNav 開目標。
//   一般廳不走這裡（navAction 的 wpActive() 為 false → 直接呼叫原本的 toggle*／openExportPanel）。
function wpNavOpenKey() {
  const on = (el) => !!(el && el.classList && el.classList.contains('open'));
  if (on(sidePanel)) return 'duty';
  if (on(document.getElementById('rankPanel'))) return 'rank';
  if (on(exportPanel)) return 'export';
  if (on(document.getElementById('settingsPanel'))) {
    const wb = document.getElementById('setTabBtnWall');
    return (wb && wb.classList.contains('on')) ? 'wallpaper' : 'settings';
  }
  return null;
}
function wpNavCloseAll() {
  if (sidePanel.classList.contains('open')) toggleSidebar(false);
  const rp = document.getElementById('rankPanel');
  if (rp && rp.classList.contains('open')) toggleRankPanel(false);
  if (exportPanel.classList.contains('open')) closeExportPanel();
  const spn = document.getElementById('settingsPanel');
  if (spn && spn.classList.contains('open')) toggleSettingsPanel(false);
}
// UX-SPEC §3：彩奈帶路——切 Stand → 用既有站姿 LargeType 泡泡顯示 app 自寫導覽台詞
// → 約 350ms 後再開目標面板。台詞無語音，停留時間沿用既有泡泡時長規則。
// exporting 中完全不反應（沿用既有鎖定）；不在首頁或資料未就位時不做任何事。
function wpNavSay(key) {
  // exporting 中完全不反應（沿用既有鎖定，REC_LOCK_EVENTS 亦擋）；其餘動畫中不打斷
  if (exporting || animActive) return false;
  if (!['duty', 'rank', 'wallpaper', 'export', 'settings'].includes(key)
      || !wpActive() || !WP_NAV_LINES) return false;
  const lineObj = WP_NAV_LINES[key];
  const lang = (uiLang === 'cn') ? 'tw' : (uiLang in { tw: 1, jp: 1, en: 1, kr: 1 } ? uiLang : 'tw');
  const text = lineObj?.[lang] || lineObj?.tw;
  if (!text) return false;
  // 2026-12-27（複核回報）：首頁互斥＋同項 toggle（見上方 wpNavOpenKey／wpNavCloseAll）。
  // 同一個導覽項＝目前開著的面板 → 關閉、不重播台詞（不回 false，navAction 才不會再跑 action）。
  const curOpen = wpNavOpenKey();
  if (curOpen === key) {
    wpNavEnd();
    wpNavCloseAll();
    wpNote('navClose', { key });
    return true;
  }
  if (curOpen) {
    wpNavEnd();
    wpNavCloseAll();
    wpNote('navSwitch', { from: curOpen, to: key });
  }
  wpNavSayPanel = null;   // 先取消上一輪未開的面板
  wpNavClearTimers();
  if (!wpIsStand(wpState)) wpSetState(wpFindState('Stand'));
  wpNavSayPanel = key;
  const tok = wpTok, seq = ++wpDialogSeq;
  wpStopAudio();
  wpWakeAll();
  wpDialogBusy = true;
  // 站姿 UITalk 泡泡（Common_Balloon_Type2 / LargeType 由 box 決定），無語音
  const standBox = wpState && wpState.boxes && (wpState.boxes.UITalk || wpState.boxes.Talk);
  wpActiveBox = standBox || null;
  const origin = standBox ? (standBox.pos || [0, 0]) : [0, 0];
  const off = standBox ? (standBox.offset || [0, 0]) : [0, 0];
  const apos = wpState ? (wpState.pos || [0, 0]) : [0, 0];
  wpBubbleTL = [apos[0] * 100 + origin[0] + off[0], apos[1] * 100 + origin[1] + off[1]];
  chatDialog.dataset.dtype = (standBox && standBox.sprite === 'Common_Balloon_Type2') ? 'UITalk' : 'UITalkLarge';
  chatDialog.dataset.lang = lang;
  chatDialog.dataset.wp = '1';
  if (standBox) {
    if (standBox.sprite) chatDialog.dataset.wpSprite = standBox.sprite;
    if (Array.isArray(standBox.anchor) && standBox.anchor.length === 4) {
      const [aL, aR, aT, aB] = standBox.anchor.map((v) => Math.abs(Number(v) || 0));
      chatDialog.style.padding = `calc(${aT} * var(--bs)) calc(${aR} * var(--bs)) calc(${aB} * var(--bs)) calc(${aL} * var(--bs))`;
    }
    const fs = Number(standBox.fontSize) || 52;
    chatText.style.fontSize = `calc(${fs} * var(--bs))`;
    chatText.style.lineHeight = `calc(${fs + (Number(standBox.spacingY) || 0)} * var(--bs))`;
    chatText.style.letterSpacing = `calc(${standBox.spacingX != null ? Number(standBox.spacingX) : -2} * var(--bs))`;
    if (Array.isArray(standBox.color) && standBox.color.length === 3) {
      const [r, g, b] = standBox.color.map((c) => Math.round(Math.max(0, Math.min(1, c)) * 255));
      chatText.style.color = `rgb(${r},${g},${b})`;
    }
    chatText.style.textAlign = wpNguiAlign(standBox);
    if (standBox.overflow === 0 && standBox.textW > 0) chatText.style.maxWidth = `calc(${standBox.textW} * var(--bs))`;
    else chatText.style.maxWidth = 'none';
    if (standBox.sprite === 'Common_Balloon_Type2' && standBox.w > 0 && standBox.h > 0) {
      chatDialog.style.minWidth = `calc(${standBox.w} * var(--bs))`;
      chatDialog.style.minHeight = `calc(${standBox.h} * var(--bs))`;
    }
    chatBubble.style.transform = 'none';
  }
  showChat(wpSpeakerName('Arona'), text);
  wpNote('navSay', { key, lang, text });
  const openNav = () => {
    if (wpNavSayPanel !== key || tok !== wpTok || seq !== wpDialogSeq || exporting || !wpActive()) return;
    wpNavSayPanel = null;
    if (key === 'duty') toggleSidebar(true);
    else if (key === 'rank') toggleRankPanel(true);
    else if (key === 'wallpaper') { toggleSettingsPanel(true); switchSettingsTab('wall'); }
    else if (key === 'export') openExportPanel();
    else if (key === 'settings') toggleSettingsPanel(true);
  };
  const navTimer = setTimeout(() => {
    wpFxTimers.delete(navTimer);
    if (wpNavTimer === navTimer) wpNavTimer = null;
    openNav();
  }, 350);
  wpNavTimer = navTimer;
  wpFxTimers.add(navTimer);
  // 2026-12-27：導覽台詞是「無語音」句 → 沿用既有泡泡時長規則＝表上 Duration（ms）或預設 2.2s
  // （docs/ui-theme.md:1121；arona_nav_lines.json 沒有 duration → 2.2s）。到時收泡泡＋清 wpDialogBusy。
  // 舊版設了 wpDialogBusy=true 就沒人清（wpPlayDialog 的 finally 要 seq 相符，但這裡沒跑 wpPlayDialog）
  // → Stand 的 BodyTouch（wpStandBodyTouch：if (wpDialogBusy) return false）從第一次按導覽列後永久失效，
  // 泡泡也永不自動收。seq 守衛：期間若被新對話／新導覽／換 state 打斷，舊計時器不動作。
  const WP_NAV_HOLD_MS = 2200;
  const holdTimer = setTimeout(() => {
    wpFxTimers.delete(holdTimer);
    if (wpNavHoldTimer === holdTimer) wpNavHoldTimer = null;
    if (tok !== wpTok || seq !== wpDialogSeq) return;
    wpDialogBusy = false;
    hideChat();
  }, WP_NAV_HOLD_MS);
  wpNavHoldTimer = holdTimer;
  wpFxTimers.add(holdTimer);
  return true;
}
// 進廳（playStart／memoryLobbySkip 呼叫）：背景 track 0 常駐 → 隨機挑一個 idle state
function startWorkpageScene() {
  const wp = workpageFor(currentLobby);
  if (!wp || !spine) return;
  // Player.OnEnable（SPEC §3.2）：所有 actor 先停用、EnableFxEnter(false)、EnableFxExit(false)，
  // 再隨機挑一個 isIdle actor SetActive(true) → Actor.OnEnable。
  wpEnableFxEnter(false, wpTok);
  wpEnableFxExit(false, wpTok);
  // NIGHT-SPEC §2：日夜開關重建時由 wpSetVariant 接管進場；正常進廳仍走 startWorkpageScene。
  // 以 wpSwitchTok 快照比對：wpSetVariant 會 ++wpSwitchTok，令本輪 startWorkpageScene 讓路。
  if (wpSwitchTok !== wpSwitchTokAtPlayStart) return;
  // NIGHT-SPEC §3：startWorkpageScene 認得目前變體（wpVariant），
  // 骨架／狀態／台詞／立繪／粒子已由 wpSetVariant 或 loadLobby 依變體建好。
  const bgName = (WP_DATA && WP_DATA.bgAnim) || wp.bgAnim;
  if (bgName && has(bgName)) {
    try {
      const cur = spine.state.getCurrent(0);
      if (!cur || cur.animation?.name !== bgName) {
        const e = spine.state.setAnimation(0, bgName, true);
        if (e) e.mixDuration = 0;
      }
    } catch {}
  }
  if (exporting || animActive) {   // 匯出：固定一個 idle 姿勢，不跑對話／語音計時
    const pool = wpIdleStates();
    const st = pool[0] || wpStates()[0];
    if (st) {
      wpTok++; wpState = st;
      wpEnableFxEnter(wpIsStand(st), wpTok);   // fxEnterRoot 只有 StandActor 非 null（見 wpSetState）
      wpEnableFxExit(false, wpTok);
      wpHideEmoticon();
      wpApplyTracks(st); wpStandShow(wpIsStand(st), wpTok);
    }
    return;
  }
  const pool = wpIdleStates();
  if (!pool.length) return;
  const st = pool[Math.floor(Math.random() * pool.length)];   // OnEnable：Random.Range(0, idleActors.Count)
  wpNote('start', { pick: st.go || st.name });
  wpNavSayPanel = null;   // 面板已由 wpNavSay 接手，取消待開排程
    // 2026-12-26：進場第一句 Enter 對話不可被 Now Loading 黑場（#fade 淡出 0.4s）吃掉——
  // startWorkpageScene 在 fadeOut() 後 3 個 rAF 就被呼叫，此時黑場還蓋著畫面。
  // 等 #fade 真正淡完（transitionend／保險 700ms）再起狀態機。
  // 若 transitionend 未到、setTimeout 又被背景節流／超車，進場狀態機不能停擺：
  // 以一次性補發排程（wpSetState 由 wpTok／目前大廳雙重守衛，重入無害）。
  const lobbyAt = currentLobby;
  const kick = () => {
    if (currentLobby !== lobbyAt || !workpageFor(currentLobby) || !spine) return;
    if (exporting || animActive) return;
    if (wpState && wpState.go === st.go) return;
    wpSetState(st);
  };
  wpAfterFade(kick);
  const kickTimer = setTimeout(() => { wpFxTimers.delete(kickTimer); kick(); }, 900);
  wpFxTimers.add(kickTimer);
}
// NIGHT-SPEC §2 切換流程：既有 fadeIn() 黑場（含 Now Loading）→ 完整拆掉目前變體
// （場景骨架、立繪、粒子、語音、閒置計時器）→ 以另一個變體重建 → wpAfterFade() 起 Enter 對話。
// BGM 日夜同曲（Theme_22）：不重播、不停，不經 bgm.transition crossfade。
async function wpSetVariant(next, { persist = true, force = false } = {}) {
  // 'auto' 不是變體：把**模式**存檔、換算當下該用的變體後照常切（wpTimeMode 給探針／
  // toggle 外觀讀；wpAutoVariant 07:00–19:00 白天＝遊戲量到的常數，套用到工作頁屬推論）。
  if (next === 'auto') {
    const auto = wpAutoVariant();
    if (persist) { try { localStorage.setItem(WP_TIME_KEY, 'auto'); } catch {} }
    if (auto === wpVariant && currentLobby === 'Arona_home' && spine) { syncWpTimeToggle(); return true; }
    const r = await wpSetVariant(auto, { persist: false, force: true });
    if (r) syncWpTimeToggle();
    return r;
  }
  if (next !== 'day' && next !== 'night') return false;
  if (!force && next === wpVariant && currentLobby === 'Arona_home' && spine) return false;
  if (exporting || animActive) return false;
  const prev = wpVariant;
  // 先驗證目標索引條目，避免缺條目時先毀掉現有骨架或寫壞 localStorage。
  const wpEntry = (currentLobby === 'Arona_home' && spine) ? wpSpineEntry('Arona_home', next) : null;
  if (currentLobby === 'Arona_home' && spine && (!wpEntry || !wpEntry.skel || !wpEntry.atlas)) {
    console.warn('[wp-time] 找不到目標變體骨架條目:', next);
    syncWpTimeToggle();
    return false;
  }
  // 讓正在進行的 loadLobby(wpSetVariant) 重建流程作廢
  const token = ++wpSwitchTok;
  const alive = () => token === wpSwitchTok && currentLobby === 'Arona_home' && !!spine;
  if (currentLobby !== 'Arona_home' || !spine) {
    wpVariant = next;
    if (persist) { try { localStorage.setItem(WP_TIME_KEY, next); } catch {} }
    syncWpTimeToggle();
    return true;
  }
  const prevKey = wpSpineKey(prev);
  const prevEntry = wpSpineEntry('Arona_home', prev);
  const nextKey = wpSpineKey(next);
  const skelUrl = assetUrl(`assets/spine/${nextKey}/${wpEntry.skel}`);
  const atlasUrl = assetUrl(`assets/spine/${nextKey}/${wpEntry.atlas}`);
  await fadeIn();
  try {
    if (!alive()) return false;
    // 串流／網頁版：切換前先確保 Arona_home 的包（含 lobby/Arona_home_night）到位。
    if (_assetInfo?.lobbies?.Arona_home) {
      try { await ensureLobbyAssets('Arona_home', { quiet: true }); } catch (e) {
        console.warn('[wp-time] 補下載 Arona_home 失敗', e?.message || e);
      }
      if (!alive()) return false;
    }
    try {
      await Promise.all([Assets.load(skelUrl), Assets.load(atlasUrl)]);
      await ensureLiveAtlas(atlasUrl);
    } catch (e) {
      console.warn('[wp-time] 骨架載入失敗（保留原變體）', e?.message || e);
      syncWpTimeToggle();
      try { showErr(t('msg.loadFail', { name: 'Arona_home' })); } catch {}
      return false;
    }
    if (!alive()) return false;
    wpVariant = next;
    if (persist) { try { localStorage.setItem(WP_TIME_KEY, next); } catch {} }
    syncWpTimeToggle();
    wpReset();
    wpDestroyStandee();
    teardownLobbyParticles();
    try {
      const oldTex = collectTextures(spine);
      try { spine.removeFromParent(); } catch {}
      try { spine.destroy(); } catch {}
      destroyTextures(oldTex);
    } catch {}
    // 清除舊背景變體的 Spine.from 全域 Cache 與 Assets（切回原變體時避免復用已銷毀貼圖）；
    // 只清背景骨架本身，不動共用的 arona_spr / np0035_spr。
    if (prevEntry && prevEntry.skel && prevEntry.atlas && prevKey !== nextKey) {
      const oldSkelUrl = assetUrl(`assets/spine/${prevKey}/${prevEntry.skel}`);
      const oldAtlasUrl = assetUrl(`assets/spine/${prevKey}/${prevEntry.atlas}`);
      const ck = `${oldSkelUrl}-${oldAtlasUrl}-1`;
      try { if (Cache.has(ck)) Cache.remove(ck); } catch {}
      try { Assets.unload(oldSkelUrl); } catch {}
      try { Assets.unload(oldAtlasUrl); } catch {}
      for (const p of (prevEntry.png || [])) {
        const dir = prevEntry.atlas.includes('/') ? prevEntry.atlas.slice(0, prevEntry.atlas.lastIndexOf('/') + 1) : '';
        try { Assets.unload(assetUrl(`assets/spine/${prevKey}/${dir}${p}`)); } catch {}
      }
    }
    spine = Spine.from({ skeleton: skelUrl, atlas: atlasUrl, darkTint: DARK_TINT_MODE });
    spine.__baLobby = 'Arona_home';
    spine.__baSpineKey = nextKey;
    spine.ticker = app.ticker;
    fixAdditiveSlots(spine);
    try { await prepareHdrLights(spine, atlasUrl); } catch (e) { log('[wp-time] hdr prepare 失敗: ' + (e?.message || e)); }
    if (!alive()) return false;
    const layerRoot = (postOnFor(currentLobby) && postWrap && postWrap.parent === app.stage) ? postWrap : app.stage;
    layerRoot.addChild(spine);
    loadIdleClip(null, 'Arona_home');
    idleClip = resolveIdleClip();
    setAnimationWithClipMix(0, idleClip, true);
    fitted = false;
    fitScene();
    syncBackdropBlurConfig();
    await wpCreateStandee('Arona_home', wpVariant, alive);
    if (!alive()) return false;
    initLobbyParticles('Arona_home');
    syncHomeBody();
    log(`[wp-time] ${prev} → ${wpVariant} 骨架=${nextKey} (${skelUrl}) bgm=${bgmFilename}`);
    const pool = wpIdleStates();
    const st = pool[Math.floor(Math.random() * pool.length)] || wpStates()[0];
    if (st) wpAfterFade(() => { if (alive()) wpSetState(st); });
    return true;
  } finally {
    if (token === wpSwitchTok) fadeOut();
  }
}
function wpAfterFade(cb) {
  let el = null;
  try { el = document.getElementById('fade'); } catch {}
  let op = 0;
  try { op = el ? (parseFloat(getComputedStyle(el).opacity) || 0) : 0; } catch {}
  if (!el || (!el.classList.contains('on') && op <= 0.02)) { cb(); return; }
  let done = false;
  const fin = () => {
    if (done) return; done = true;
    try { el.removeEventListener('transitionend', onEnd); } catch {}
    clearTimeout(tid);
    cb();
  };
  const onEnd = (e) => { if (e.target === el && e.propertyName === 'opacity') fin(); };
  el.addEventListener('transitionend', onEnd);
  const tid = setTimeout(fin, 700);
}
// 點擊命中：目前 state 的 BoxCollider（actor 本地座標 ×100 = UI px；螢幕座標同 positionWorkpageChat）
function wpColliderRect(state) {
  const col = state && state.collider;
  if (!col || !col.enabled) return null;
  const cs = charScale * (cam?.scale || 1);
  const vw = app.renderer.width, vh = app.renderer.height;
  const ax = vw / 2, ay = vh * 0.5 + sceneBiasY;
  const cx = ax + (state.pos[0] * 100 + col.center[0] * 100) * cs;
  const cy = ay - (state.pos[1] * 100 + col.center[1] * 100) * cs;
  const hw = col.size[0] * 50 * cs, hh = col.size[1] * 50 * cs;
  return { x0: cx - hw, x1: cx + hw, y0: cy - hh, y1: cy + hh };
}
function wpInteract() {
  if (!wpActive() || !spine || !wpState) return false;
  if (wpBusy) return false;
  const st = wpState;
  const tracks = st.interactionTracks || [];
  if (!tracks.length) return false;   // Stand：無互動軌（collider 也停用）
  const tok = wpTok;
  wpBusy = true;
  wpNote('interact', { state: st.go || st.name, tracks: tracks.map(t => t.anim) });
  let dur = 0;
  for (const tr of tracks) {
    if (!has(tr.anim)) continue;
    try {
      const e = spine.state.setAnimation(tr.track, tr.anim, false);
      const mix = tr.mix || 0.2;
      if (e) e.mixDuration = mix;
      const anim = spine.state.data.skeletonData.findAnimation(tr.anim);
      const d = anim ? anim.duration : 0;   // 遊戲：max(TrackEntry.delay(0) + clip.duration)，MixDuration 不計（il2cpp Actor.Interact 複核）
      if (d > dur) dur = d;
    } catch {}
  }
    const fxOff = st.fxExitTimeOffset ?? -0.4;
    const fxDelay = Math.max(0, fxOff + dur);
    wpNote('fx', { phase: 'interact', state: st.go || st.name, dur: +dur.toFixed(3),
      offset: fxOff, delay: +fxDelay.toFixed(3) });

  wpPlayDialog(2, tok);   // actor.Interact(duration) → PlayDialog(Exit=2)
  wpPlayEmoticon(st, tok);   // → emoticonParent.localScale=0.01 + SetActive(true)
  wpCoPlayFxExit(fxDelay, tok);   // CoPlayFxExit(delay)：表情起後 duration−0.4（idle）／0（Stand）
  wpFxSleep(Math.max(0, dur * 1000), tok).then(() => {
    if (tok !== wpTok) return;
    wpBusy = false;
    const next = wpFindState(st.after || 'Stand');
    if (next) wpSetState(next);   // SetAnimation(stateAfterInteraction) → Stand.OnEnable → FxEnter 開、FxExit 關
  });
  return true;
}
function wpTapAt(px, py) {
  if (!wpActive() || !spine) return false;
  if (exporting || animActive || preview) return false;
  if (state.introBlock) return false;
  const r = wpColliderRect(wpState);
  if (!r) return false;
  if (px < r.x0 || px > r.x1 || py < r.y0 || py > r.y1) return false;
  return wpInteract();
}
function wpReset() {
  wpTok++;
  wpLipStop();   // 口型收尾（重建／換廳時還原待機嘴形；wpLipTick 的 tok 守衛也會讓它停擺）
  wpNavSayPanel = null;
  wpNavClearTimers();
  wpDialogBusy = false;
  wpBusy = false;
  wpState = null;
  wpBubbleTL = null;
  wpActiveBox = null;
  if (wpIdleTimer) { clearTimeout(wpIdleTimer); wpIdleTimer = null; }
  for (const fin of [...wpFxTimers]) { try { clearTimeout(fin); } catch {} wpFxTimers.delete(fin); }
  for (const fin of [...wpFxWaiters]) { try { clearTimeout(fin); } catch {} wpFxWaiters.delete(fin); }
  wpFxWakeAll();
  wpFxApi = null;
  wpFxGates = null;
  wpDestroyStandee();
  wpStopAudio();
  wpWakeAll();
  try {
    if (chatDialog.classList.contains('show')) hideChat();
    delete chatDialog.dataset.wp;
    wpClearBoxStyle();
  } catch {}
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
// idle 靜態 _C 增益：2^(eEV×w_static)（URP：timeline 未播放時 Volume weight＝序列化值）
function staticCGain() {
  const sc = postSlotsFor(currentLobby)?.C;
  if (!sc || sc.eEV == null) return 1;
  const w = Math.min(Math.max(typeof sc.w === 'number' ? sc.w : 0, 0), 1);
  return Math.pow(2, sc.eEV * w);
}
// 曝光有效增益（倍率，1=不變）。`_C` 的 postExposure override 值：
// params.color.postExposure；params 缺席（bundle 沒掃到的 10 廳）退回全庫
// 主流值 5.5（同 DOF_STANDARD_D 慣例）；掃到但無 `_C` → 遊戲無此 Volume → 1。
// 2026-11-17 修：idle（t<0）＝靜態 2^(eEV×w_static)（mild 的 uExp 被硬中和 1，
// 靜態值由 uIntroExp 補；faithful 的 uExp 已帶靜態 ⇒ 恆 1）；intro 中＝
// 曲線全值（mild）或 full/static 比值（faithful：uExp×uIntroExp=full）。
function whiteFlashExpGain(t) {
  if (t < 0) return POST_MODE === 'mild' ? staticCGain() : 1;
  const c = flashCurves();
  const w = c ? clamp(cubicAt(c.exposure, t), 0, 1) : 0;
  let full = 1;
  if (c && w > 0) {
    const col = c.params ? c.params.color : undefined;
    let v;
    if (c.params === undefined) v = 5.5;                      // 沒掃到：標準慣例
    else if (col && col.postExposure && col.postExposure.ov) v = Number(col.postExposure.v) || 0;
    else v = null;                                            // 掃到、無 `_C`
    if (v != null) full = Math.pow(2, v * w);
  }
  if (full === 1) {
    // flash 表沒有 exposure 曲線（hoshino：_C 軌峰值 0.3×6EV）→ 用 Volume.weight 的 _C 軌。
    const sc = postSlotsFor(currentLobby)?.C;
    if (sc && sc.keys && sc.eEV != null) {
      const w2 = clamp(weightAtKeys(sc.keys, t), 0, 1);
      if (w2 > 0) full = Math.pow(2, sc.eEV * w2);
    }
  }
  const st = staticCGain();
  return POST_MODE === 'mild' ? full : (st > 0 ? full / st : full);
}
// 曝光增益是否走真正的線性路徑（uIntroExp）。
function flashExpGainPath() {
  return !!(postOnFor(currentLobby) && baPostFilter && !HDR_POST.on && currentLobby && baPostCfgFor(currentLobby));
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
  armLobbyTimelineAudio();   // intro cue 依同一虛擬時鐘發射（音訊三鏈 2026-11-17）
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
// 逐廳背景模糊設定（spineblur_verdict.json PROVEN）：7 廳 SpineBlurPanel 的 UIPanel.alpha
// 與 FxComputeBlur kernel（分離 9-tap Gaussian、4 趟、1/2..1/16 pyramid）。這是資料面接線——
// 查出目前廳的 Panel alpha/kernel 供 live 路徑與探針共用。不據此改 BG_BLUR 預設行為：
// kernel 的等效 sigma 未對遊戲截圖實測（verdict gaps），且 BG_BLUR 是既有已驗收的全層實驗旗標；
// 逐幀精確 pyramid 需同變體目視校準後再 opt-in，避免歸零既有渲染校準（AGENTS.md 硬規則 3/5）。
let activeBackdropBlur = null;
function syncBackdropBlurConfig() {
  activeBackdropBlur = backdropBlurConfigFor(currentLobby);
  // 供 live 檢查與除錯：目前廳是否有 SpineBlurPanel、其 alpha/kernel 規格。
  try { window.__backdropBlur = activeBackdropBlur; } catch {}
  return activeBackdropBlur;
}

// ---- 逐廳精確背景模糊的 live 接線（默認開，bdBlur=0 關閉）----
//  PURPOSE：把任務 A 的可執行模組 createBackdropBlur 真正接進渲染路徑——bg 層建立後建立、
//  換廳 destroy/重建、每幀 apply（blurPerFrame=1）。這不是「只把 config 掛到 window」。
//  為什麼默認開：7 廳的 UIPanel alpha（0.35/0.30/0.40）＋ BlurCS 4 級金字塔
//  （iteration=4、[1,8,28,56,70,56,28,8,1]/256 分離 9-tap、2/4/8/16 降採樣）是
//  native 反彙編＋typetree 證實的遊戲行為（spineblur_verdict.json verdict=PROVEN）——
//  「遊戲有、我們不能沒有」的判定，不是猜。
//  等效 σ 未量測（unmeasured）：4 級金字塔的 full-res 等效 σ 未與遊戲逐幀 diff 校準
//  （backdrop_blur_impl.json gaps：sigma_measured:false；模組如實標 effectiveSigma:'unmeasured'）。
//  若目視不對，URL 加 bdBlur=0 關閉（逃生閘語法比照 ta/bgBlur，退回純銳利背景）。
const BD_BLUR_ON = !/(?:[&?#])bdBlur=0(?:&|$|#)/.test((location.search || '') + (location.hash || ''));
let liveBackdropBlur = null;   // createBackdropBlur 回傳的 {apply, destroy, ...}；非 7 廳／bdBlur=0 時 null

function teardownBackdropBlur() {
  if (!liveBackdropBlur) return;
  try { liveBackdropBlur.destroy(); } catch (e) { console.warn('[backdropBlur] destroy 失敗', e?.message || e); }
  liveBackdropBlur = null;
}

// bg 層就位（loadScene + layerRoot 排序）後呼叫。cfg 由 syncBackdropBlurConfig 查好。
// stillAlive()：換廳世代守衛——await 期間被超車時拆掉剛建的實例，避免掛到新廳。
async function rebuildBackdropBlur(stillAlive = () => true) {
  teardownBackdropBlur();
  const cfg = activeBackdropBlur;
  if (!BD_BLUR_ON || !cfg || !bg || !app?.renderer) return;
  try {
    const api = await createBackdropBlur(app, bg, {
      alpha: cfg.panelAlpha,
      levels: cfg.levels,
      kernel: cfg.kernel,
    });
    if (!stillAlive()) { try { api.destroy(); } catch {} return; }
    liveBackdropBlur = api;
    // 立刻 apply 一次：跑金字塔並把疊層掛到 bg 之後（spine/scene 仍在其上）。
    api.apply(cfg.panelAlpha);
    log(`[backdropBlur] ${currentLobby}: alpha=${cfg.panelAlpha} levels=${cfg.levels}（σ unmeasured, 默認開；bdBlur=0 可關）`);
  } catch (e) {
    liveBackdropBlur = null;
    console.warn('[backdropBlur] 建立失敗，略過', e?.message || e);
  }
}
// 除錯鉤子：目視驗收用（現況／目前.alpha／σ 狀態），比照 __bloomGate。
try {
  window.__bdBlur = () => ({
    enabled: BD_BLUR_ON,
    active: !!liveBackdropBlur,
    hall: activeBackdropBlur?.hall ?? null,
    cfg: activeBackdropBlur,
    levels: liveBackdropBlur?.levels ?? null,
    alpha: liveBackdropBlur?.overlaySprite?.alpha ?? null,
    sigma_measured: liveBackdropBlur?.sigma_measured ?? false,
    effectiveSigma: liveBackdropBlur?.effectiveSigma ?? 'unmeasured',
  });
} catch {}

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
  if (postOnFor(currentLobby) && baPostFilter) fs.push(baPostFilter);   // 停用濾鏡的大廳（彩奈大廳）不掛，避免殘留 uniforms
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
  // GCL fix M1：intro 白霧期 BGM 用 LobbySpine(-10dB)，白霧結束那一幀切到
  // DefaultMix(-3dB)。用邊緣觸發（t 由 ≥0 變 -1）避免每幀重設增益。
  if (t < 0 && lastFlashTick && lastFlashTick.t >= 0 && bgmAudio) bgmApplyGain(bgmAudio, false);
  const alpha = whiteFlashAlpha(t);
  lastFlashTick = { t, alpha };
  if (alpha !== lastFlashAlpha) {
    lastFlashAlpha = alpha;
    whiteFlashEl.style.opacity = alpha > 0 ? String(alpha) : '0';
  }
  const c = flashCurves();
  // PPV_D 掛 null profile（chise）＝遊戲沒有 DoF Volume；flash 表卻仍有 dof 曲線，
  // 不該套（4c 步驟 4 §0.6 的反向多套）。
  const noD = !!postSlotsFor(currentLobby)?.noD;
  const dof = (!noD && c && t >= 0) ? cubicAt(c.dof, t) : 0;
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
  if (flashExpGainPath()) {
    gain = whiteFlashExpGain(t);   // t<0（idle）＝靜態 2^(eEV·w_static)／faithful 1；intro＝曲線
    if (c && t >= 0) {
      const wC = clamp(cubicAt(c.exposure, t), 0, 1);
      const colP = c.params ? c.params.color : undefined;
      if (colP && wC > 0) {
        if (colP.contrast && colP.contrast.ov) con = 1 + (Number(colP.contrast.v) || 0) * 0.01 * wC;
        if (colP.filter && colP.filter.ov) {
          const v = colP.filter.v || [];
          cf = [0, 1, 2].map((i) => 1 + ((Number(v[i]) || 1) - 1) * wC);
        }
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
    startWorkpageScene();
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
      startWorkpageScene();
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
  startWorkpageScene();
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
  try { if (infoPanel && infoPanel.classList.contains('open')) refreshPreviewButtons(); } catch {}
  ensureBaseRandom();
  introVirtual = false;
  introWindowEnd = 0;
  closeupArmAt = -1;
  tlAudioCues = null;        // skip 開場＝未發射的 cue 全部作廢
  stopLobbySfx();
  removeSceneCloseup();
  // Control 可見窗的互補層直接隱藏（跳過開場＝穩定態：只有本體 idle）
  for (const e of extraVisibility) {
    try { if (e.obj && !e.obj.destroyed) e.obj.visible = false; } catch {}
  }
  extraVisibility = [];
  setAnimationWithClipMix(0, idleClip || 'Idle_01', true);
  startBgSequence({ skip: true });
  startWorkpageScene();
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
  // 2026-12-26：彩奈的大廳（workpage）狀態機／對話／語音探針
  wpCollider: () => wpColliderRect(wpState),
  wpProbe: () => ({
    active: wpActive(),
    lobby: currentLobby,
    variant: wpVariant,
    spineKey: spine ? (spine.__baSpineKey || (workpageFor(currentLobby) ? wpSpineKey() : null)) : null,
    // Spine 執行期 SkeletonData 沒有 .skeleton.name 欄位（實測恆 null），
    // 改由載入時標記的 __baSpineKey 對應 lobby_index 的 skel 檔名，讓探針能驗證骨架真換過。
    spineSkel: (() => {
      const key = spine && spine.__baSpineKey;
      return key && LOBBY_INDEX[key] ? LOBBY_INDEX[key].skel : null;
    })(),
    state: wpState ? { name: wpState.name, go: wpState.go, category: wpState.category, isIdle: wpState.isIdle, characterId: wpState.characterId } : null,
    busy: wpBusy,
    dialogBusy: wpDialogBusy,
    wpTimers: wpFxTimers.size,
    bubble: chatDialog.classList.contains('show')
      ? { text: chatText.textContent, dtype: chatDialog.dataset.dtype, lang: chatDialog.dataset.lang } : null,
    // 2026-12-30：口型探針（只驅動站立立繪 wpStandee；sceneMouths＝場景骨架嘴形 slot 現值、stateGo＝狀態 go 名）
    lip: wpLipProbe(),
    // 2026-12-26：Stand 的 Dummy 動畫沒有 AttachmentTimeline（setup pose 只有 11 個背景 slot），
    // 真正角色由另載的 wpStandee（arona_spr / np0035_spr）渲染；兩者分開量測。
    visible: (() => {
      if (!wpActive() || !spine || !spine.skeleton) return null;
      try {
        const sk = spine.skeleton;
        let attached = 0;
        for (const slot of sk.slots) if (slot.attachment) attached++;
        return { slots: sk.slots.length, attached, bones: sk.bones.length,
          t0: (() => { const e = spine.state.tracks[0]; return e && e.animation ? e.animation.name : null; })() };
      } catch { return null; }
    })(),
    standee: (() => {
      if (!wpStandee || !wpStandee.skeleton) return null;
      try {
        const sk = wpStandee.skeleton;
        let attached = 0;
        for (const slot of sk.slots) if (slot.attachment) attached++;
        const tr = (i) => { const e = wpStandee.state.tracks[i]; return e && e.animation ? e.animation.name : null; };
        const g = wpStandee.toGlobal({ x: 0, y: 0 });
        return {
          visible: !!wpStandee.visible, slots: sk.slots.length, attached,
          t0: tr(0), t1: tr(1), t2: tr(2),
          x: +g.x.toFixed(1), y: +g.y.toFixed(1), scale: +wpStandee.scale.x.toFixed(5),
          blinkCount: wpBlinkCount, busy: wpStandBusy,
          // Landing-SPEC §3 探針：嘴形 slot 的**目前 attachment 名**（Mouse_／Mouth_…）
          // 與掛載中的 clip 名——探針在語音播放的指定時間點量這個值。
          mouth: wpLipProbe(),
          bodyTouch: wpStandeeCfg?.bodyTouch ? wpStandCorners(wpStandeeCfg.bodyTouch) : null,
          hairpat: wpStandeeCfg?.ik?.hairpat ? wpStandCorners(wpStandeeCfg.ik.hairpat) : null,
        };
      } catch { return null; }
    })(),
    // 2026-12-27：工作頁特效（同一份 particleSystems 的 gate 狀態，非第二套引擎）。
    // groups 列出目前作用中的 GO 分支與各群組存活粒子數；bgfx 列位置與存活數（Day 4／Night 8）。
    fx: (() => {
      if (!wpActive() || !wpFxApi || !particlesFxEnabled()) return null;
      const groups = {};
      const bgfx = [];
      for (const sys of particleSystems) {
        const g = sys.wpGroup;
        if (!g) continue;
        if (g === 'BGFX') {
          // 與 tickLobbyParticles 同一判準：g.enabled=false 時不列（突变测试 (d)① 要能變紅）
          if (sys.wpBgfx && sys.wpEnabled) bgfx.push({ name: sys.def.name, world: sys.def.world,
            world3d: sys.def.world3d, prewarm: !!sys.def.prewarm, live: sys.parts.length,
            container: [Math.round(sys.container.position.x), Math.round(sys.container.position.y)] });
          continue;
        }
        const cur = groups[g] || (groups[g] = { enabled: false, systems: 0, live: 0 });
        cur.systems++;
        cur.live += sys.parts.length;
        if (sys.wpEnabled) cur.enabled = true;
      }
      return {
        enabled: true,
        bgfxEnabled: !!(wpFxApi && wpFxApi.bgfx && wpFxApi.bgfx.enabled),
        gates: wpFxGates ? { ...wpFxGates } : null,
        groups,
        bgfx: bgfx.sort((a, b) => a.name.localeCompare(b.name)),
        total: particleSystems.reduce((n, s) => n + s.parts.length, 0),
      };
    })(),
    log: wpLog.slice(-30),
  }),
  wpInteract: () => wpInteract(),
  wpTapAt: (x, y) => wpTapAt(x, y),
  wpLipProbe: () => wpLipProbe(),
  // 2026-12-28 落地探針：直接指定狀態（探針驗類別 79 的 watchpot 語音時不必等隨機挑選）。
  // 只包 wpFindState＋wpSetState，守衛同 wpSetState 自身的 wpTok／exporting。
  wpSetState: (name) => {
    // 接受 state.name 或 state.go（夜間有兩個同名 'PlanaSit'（cat 48/79），go 不同：
    // PlanaSitActor／PlanaPotActor——探針以 go 指定類別 79 的 watchpot 狀態）
    const st = wpStates().find((s) => s.name === name || s.go === name);
    if (st) wpSetState(st);
    return !!st;
  },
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
    on: () => { baPostOn = true; try { localStorage.setItem('ba_post', '1'); } catch {} applyPostGrade(currentLobby); syncPostToggleUI(); return baPostOn; },
    off: () => { baPostOn = false; try { localStorage.setItem('ba_post', '0'); } catch {} syncFlashFilters(); syncPostToggleUI(); return baPostOn; },
    mode: (m) => { if (m === 'faithful' || m === 'mild') { POST_MODE = m; try { localStorage.setItem('ba_post_mode', m); } catch {} applyPostGrade(currentLobby); } return POST_MODE; },
    get status() { return { on: baPostOn, effective: postOnFor(currentLobby), disabled: postDisabledFor(currentLobby), mode: POST_MODE, cfg: baPostCfgFor(currentLobby), filter: !!baPostFilter, stageF: app?.stage?.filters?.length ?? 0, onStage: !!(baPostFilter && app?.stage?.filters?.some(f => f === baPostFilter)) }; },
    apply: (lobby) => applyPostGrade(lobby || currentLobby),
    cpu: (rgb, lobby) => baPostCpu(rgb, effectivePostCfg(lobby || currentLobby, baPostCfgFor(lobby || currentLobby))),
    test: (rgb, lobby) => {
      const k = lobby || currentLobby;
      const c = effectivePostCfg(k, baPostCfgFor(k));
      return c ? { in: rgb, cfg: c, out: baPostCpu(rgb, c) } : null;
    },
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
    dofWeight: (t) => (postSlotsFor(currentLobby)?.noD ? 0 : dofWeight(cubicAt((flashCurves() || {}).dof, t))),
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
  // 深度版：scanStage 只看得到 children 的 .texture，看不到 pixi-spine 物件內部的頁貼圖
  // （attachmentCacheData）。這裡連 spine 頁貼圖一起查，並回傳每個子物件的路徑／身分，
  // 用來抓「貼圖已銷毀、物件卻還掛在舞臺上」的孤兒（2026-12-20 切廳開場卡死案）。
  deadTexScan: () => {
    const out = [], tree = [];
    const deadTex = (t) => !!t && (t._source === null || t.source === null || t.destroyed === true || !!t.source?.destroyed);
    const walk = (c, path, depth) => {
      if (!c || typeof c !== 'object') return;
      let dead = 0, total = 0;
      if (c.texture) { total = 1; if (deadTex(c.texture)) dead = 1; }
      if (c.attachmentCacheData) {
        for (const row of c.attachmentCacheData) {
          if (!row) continue;
          for (const cd of Object.values(row)) {
            if (!cd || !cd.texture) continue;
            total++;
            if (deadTex(cd.texture)) dead++;
          }
        }
      }
      if (depth <= 2) tree.push({ path, type: c.constructor?.name || '?', label: c.label ?? null, lobby: c.__baLobby ?? null, skel: c.skelName ?? null, destroyed: c.destroyed === true, visible: c.visible !== false, dead, total, kids: c.children?.length ?? 0 });
      if (dead) out.push({ path, type: c.constructor?.name || '?', label: c.label ?? null, lobby: c.__baLobby ?? null, dead, total });
      if (c.children) c.children.forEach((ch, i) => walk(ch, `${path}/${i}`, depth + 1));
    };
    walk(app.stage, 'stage', 0);
    return { dead: out, tree };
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
  wpSetVariant: (v, opts) => wpSetVariant(v, opts),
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
  ui: { toast: showToast, err: showErr, fadeIn, fadeOut, nlTipFixed: () => {}, nlTipInfo: () => ({ lang: uiLang, key: null, fixed: null }) },
  hudHide: () => ({ idle: hud.classList.contains('idle'), manual: hudManualHidden, ms: HUD_IDLE_MS }),
  bgm: () => ({ file: bgmFilename, src: bgmAudio ? String(bgmAudio.src).split('/').pop() : null, paused: bgmAudio ? bgmAudio.paused : null, dead: bgmAudio ? !!bgmAudio.__bgmDead : null }),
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
// 匯出影片期間鎖定互動（2026-12-25 使用者要求）：大廳點擊、UI 按鈕、鍵盤快捷、滾輪、右鍵全部擋掉，
// 只放行錄製徽章的停止鈕（#recBadge 內）。window capture 階段 stopImmediatePropagation → 事件不會
// 傳到 document／目標元素，window 上的 bubble listener（大廳 onGesture、Touch-Effect input-controller）
// 也收不到。為什麼要鎖：匯出是離線逐幀推進（app.ticker 已停、spine.autoUpdate=false），期間的點擊／
// 按鍵會觸發語音、換廳、開面板或改到匯出狀態，讓影片內容與畫面對不上。
const REC_LOCK_EVENTS = [
  'pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'mousedown', 'mouseup', 'click', 'dblclick',
  'auxclick', 'contextmenu', 'wheel', 'touchstart', 'touchmove', 'touchend', 'dragstart', 'dragover', 'drop',
  'keydown', 'keypress', 'keyup',
];
for (const ev of REC_LOCK_EVENTS) {
  window.addEventListener(ev, (e) => {
    if (!exporting) return;
    const t = e.target;
    if (t && typeof t.closest === 'function' && t.closest('#recBadge')) return;   // 只放行停止鈕
    e.stopImmediatePropagation();
    e.preventDefault();
  }, true);
}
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
function showConfirm({ title = '', msg = '', ok = null, cancel = null, danger = false, single = false } = {}) {
  const box = document.getElementById('appConfirm');
  if (!box) return Promise.resolve(false);
  // UI 2.5b：遊戲的確認框標題一律是「通知」，呼叫端給的標題併進本文第一行
  document.getElementById('appConfirmTitle').textContent = t('dlg.notify');
  document.getElementById('appConfirmMsg').textContent = title ? title + '\n' + msg : msg;
  const yes = document.getElementById('appConfirmYes');
  yes.textContent = ok || t('dlg.ok');
  yes.classList.toggle('danger', !!danger);
  document.getElementById('appConfirmNo').textContent = cancel || t('dlg.cancel');
  document.getElementById('appConfirmBtns')?.classList.toggle('single', !!single);   // UI 2.5k：通知框單顆確認
  box.classList.toggle('err-notice', !!single);
  const trig = _lastClickTarget || (document.activeElement && document.activeElement !== document.body ? document.activeElement : null);
  box.classList.add('show');
  modalOpened(box, trig, yes);
  return new Promise((resolve) => { _confirmResolve = resolve; });
}
function closeConfirm(value) {
  const box = document.getElementById('appConfirm');
  if (box) { box.classList.remove('show'); modalClosed(box); }
  const r = _confirmResolve;
  _confirmResolve = null;
  if (r) r(!!value);
}
function confirmOpen() {
  const box = document.getElementById('appConfirm');
  return !!box && box.classList.contains('show');
}

// UX-SPEC §3「從首頁匯出」：清單沿用設定→桌布分頁的同一份已安裝大廳（ORDER），
// 排除夜間骨架 Arona_home_night 與資源複本；預設＝ba_lastLobby 若是一般廳，否則第一座。
// Arona_home_night 只是彩奈工作頁的夜間變體骨架，不是獨立大廳：排除於值日生／輪播／隨機／匯出／管理空間獨立列。
function isHiddenLobbyKey(k) { return k === 'Arona_home_night'; }
let _homeExportTarget = '';
function homeExportChoices() {
  return (ORDER || []).filter((k) => k !== 'Arona_home_night' && !lobbyGroupInfo(k).isDup);
}
function syncHomeExportSelector() {
  const row = document.getElementById('expHomeRow');
  const sel = document.getElementById('expHomeSel');
  const note = document.getElementById('expHomeEmpty');
  const start = expStart;
  if (!row) return;
  const home = wpActive();
  row.hidden = !home;
  const choices = home ? homeExportChoices() : [];
  if (sel) {
    sel.replaceChildren();
    for (const key of choices) {
      const opt = document.createElement('option');
      opt.value = key;
      const info = lobbyGroupInfo(key);
      opt.textContent = lobbyDisplayLabel(key) + (info.labels.length ? ' · ' + info.labels.join(' ') : '');
      sel.appendChild(opt);
    }
    let remembered = '';
    try { remembered = localStorage.getItem('ba_lastLobby') || ''; } catch {}
    // UX-SPEC §3 原文：「預設＝ba_lastLobby 若是一般廳，否則第一座」。
    // 一般廳＝非首頁工作頁（workpageFor(k)==null；Arona_home 是首頁不是一般廳——loadLobby('Arona_home')
    // 會把 ba_lastLobby 寫成 'Arona_home'，不能因此把首頁當預設）。2026-12-27 移除舊版「Arona_home 優先」。
    const general = choices.filter((k) => !workpageFor(k));
    const target = choices.includes(_homeExportTarget) ? _homeExportTarget
      : (general.includes(remembered) ? remembered : (general[0] || ''));
    _homeExportTarget = target;
    sel.value = target;
    sel.disabled = choices.length === 0;
  }
  if (note) note.hidden = !home || choices.length > 0;
  if (start) {
    start.dataset.homeTarget = home ? (_homeExportTarget || '') : '';
    if (home && choices.length === 0) start.classList.add('dis');
    else start.classList.remove('dis');
  }
}
function openExportPanel() {
  if (exporting) return;
  if (!spine) { showToast(t('msg.noChar')); return; }
  syncHomeExportSelector();
  const trigger = _lastClickTarget || (document.activeElement && document.activeElement !== document.body ? document.activeElement : null) || btnCtlExport;
  // 用在地化角色名（同 HUD）：日文模式顯示 "Aru" 這種 ASCII 名很突兀
  const expRec = (typeof studentForLobby === 'function') ? studentForLobby(currentLobby) : null;
  expChar.textContent = (typeof studentDisplay === 'function' ? studentDisplay(expRec) : null) || lobbyDisplayLabel(currentLobby);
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
  // UI 2.6（S06-F1）：開面板時把幀率兩欄正規化，避免上次輸入的超界值殘留
  try { expFpsSet((expFpsN && expFpsN.value) || (expFpsR && expFpsR.value) || 30); } catch {}
  exportPanel.classList.add('open');
  modalOpened(exportPanel, trigger || btnCtlExport);
}
function closeExportPanel() {
  const was = exportPanel.classList.contains('open');
  exportPanel.classList.remove('open');
  if (was) modalClosed(exportPanel);
}

// ---- settings panel (language / download mode / assets) ----
const settingsPanel = document.getElementById('settingsPanel');
const setClose = document.getElementById('setClose');
const settingsBackdrop = document.getElementById('settingsBackdrop');
const setLangSegs = document.getElementById('setLangSegs');
const setCursorCk = document.getElementById('setCursorCk');
const setClickFxCk = document.getElementById('setClickFxCk');
const setPostCk = document.getElementById('setPostCk');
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
  if (document.getElementById('spHelpPop')?.classList.contains('open')) renderSpHelp();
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
  try { document.documentElement.style.setProperty('--uiFont', uiFontFor(uiLang)); } catch {}   // UI 2.0：介面字體跟遊戲（TW=Noto Sans TC／JP·KR·EN=Malgun）
  // 2026-12-25：Now Loading Tip 改文字提示（nlTip.*），不再預載/顯示遊戲 tip 原圖
}
// UI 2.0（2026-12-18）：介面字體按語言選——與 #chatDialog 的 --chatFont / balloonFont 同一套規則。
// 之前 :root 的 --uiFont 寫死 Malgun 領頭 → zh-TW 介面被 Malgun（韓文字型）渲染，與遊戲 TW 不符。
function uiFontFor(lang) {
  if (lang === 'ja' || lang === 'jp') return `'BA MalgunGothic','Malgun Gothic','Noto Sans JP','Noto Sans TC',sans-serif`;
  if (lang === 'kr') return `'BA MalgunGothic','Malgun Gothic','BA NotoSansKR','Noto Sans KR','Malgun Gothic',sans-serif`;
  if (lang === 'en') return `'BA MalgunGothic','Malgun Gothic','BA NotoSans','Noto Sans','Segoe UI',sans-serif`;
  return `'BA NotoSansTC','Noto Sans TC','Microsoft JhengHei','PingFang TC',sans-serif`;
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
  let html = `${info.needsDownload ? `<span class="warn">${ICO.warn}</span>` : `<span class="ok">${ICO.check}</span> `}${verRow}`;
  if (info.needsDownload && Array.isArray(info.needsDownloadPacks) && info.needsDownloadPacks.length) {
    const packs = info.packages || {};
    let bytes = 0;
    for (const k of info.needsDownloadPacks) bytes += packs[k]?.size || 0;
    html += `<br><span class="warn">${ICO.download}</span> ${t('set.pending', { n: info.needsDownloadPacks.length, size: fmtBytes(bytes) })}`;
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
        html += `<br><span class="ok">${ICO.check}</span> ${t('set.updateOnly')}`;
        html += `<br><span class="ok">${ICO.check}</span> ${t('set.reuse', { n: haveN, size: fmtBytes(haveBytes) })}`;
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
    el.style.cssText = 'font-size: 16px; color:var(--u20-ink2); margin-top:6px;';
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
      try { setAssetsStatus.innerHTML += `<br><span class="warn">${ICO.pause} ${t('set.paused')}</span>`; } catch {}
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

// 點擊特效樣式：2026-12-25 整包換 Touch-Effect 後預設改 'authentic'。
// 舊版本預設是 'legacy'，多數既有使用者 localStorage 已存了 ba_clickfx_style='legacy'（只是沿用預設，
// 並非明確偏好舊仿製），若只改 default 參數會讓他們永遠停在舊版。這裡做一次性遷移：
//   尚未有遷移標記且值為 'legacy' → 升為 'authentic' 並打標記；
//   遷移之後使用者若主動切回「舊版仿製」（change handler 也打標記），尊重其選擇不再覆蓋。
function resolveClickFxStyle() {
  const KEY = 'ba_clickfx_style', MIG = 'ba_clickfx_te_v1';
  try {
    const cur = localStorage.getItem(KEY);
    if (localStorage.getItem(MIG) !== '1') {
      if (cur === null || cur === 'legacy') {
        try { localStorage.setItem(KEY, 'authentic'); localStorage.setItem(MIG, '1'); } catch {}
        return 'authentic';
      }
      try { localStorage.setItem(MIG, '1'); } catch {}
    }
    return settingsStr(KEY, 'authentic');
  } catch { return 'authentic'; }
}

function syncSettingsEffectCks() {
  if (setCursorCk) setCursorCk.checked = settingsPref('ba_cursor', true);
  if (setClickFxCk) setClickFxCk.checked = settingsPref('ba_clickfx', true);
  syncPostToggleUI();   // 2027-01-02：濾鏡勾選改依大廳判定（彩奈的大廳停用並附提示；見 syncPostToggleUI）
  if (setClickFxStyle) setClickFxStyle.value = resolveClickFxStyle();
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
    return { title: human(rec, lobbyDisplayLabel(f + '_home')), sub: lang };
  }
  if (p.kind === 'lobby') {
    const lk = key.replace(/^lobby\//, '');
    const rec = (typeof studentForLobby === 'function') ? studentForLobby(lk) : null;
    return { title: human(rec, lobbyDisplayLabel(lk)), sub: '' };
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
        if (isHiddenLobbyKey(key) || lobbyGroupInfo(key).isDup) continue; // 隱藏變體與資源複本不顯示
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
  const base = lobbyDisplayLabel(key);
  const v = (info && info.labels.length) ? `（${info.labels.join('・')}）` : '';
  return base + v;
}
// 一列：名稱 ／ 資訊（key・檔案數・共用） ／ 大小 ／ 操作
function spaceInstalledRow(p, usedBy) {
  const dn = spacePackName(p);
  const delTxt = t('set.space.delete');
  const delBtn = p.deletable
    ? `<button class="spaceDel" data-key="${escapeHtml(p.key)}" title="${escapeHtml(delTxt)}" aria-label="${escapeHtml(delTxt)}">${ICO.close}</button>`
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
  return `<div class="spaceRow" data-key="${escapeHtml(p.key)}" title="${escapeHtml(dn.title)}">`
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
    : '';
  return `<div class="spaceRow" data-lobby="${escapeHtml(k)}">`
    + `<span class="spaceName sg-cell">${escapeHtml(spaceLobbyDisplay(k))}</span>`
    + `<span class="sg-cell sg-info">${info}</span>`
    + `<span class="spaceSize sg-num">${m.bytes > 0 ? fmtBytes(m.bytes) : '—'}</span>`
    + `<span class="sg-act"><button class="spaceDl" data-key="${escapeHtml(k)}"${busy ? ' disabled' : ''} title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}">${busy ? '…' : ICO.download}</button></span>`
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
  list.innerHTML = `<div style="font-size: 16px;color:var(--u20-muted);padding:10px 8px;" class="sg-empty">${t('loading.loading')}</div>`;
  if (summary) summary.textContent = '';
  let top = null;
  try { top = await statsFetchTop(_rankDays, force); }
  catch { list.innerHTML = `<div style="font-size: 16px;color:var(--u20-muted);padding:10px 8px;" class="sg-empty">${t('set.statusOffline')}</div>`; return; }
  const rows = Object.entries(top.byLobby || {})
    .map(([lobby, v]) => ({ lobby, ...v }))
    .sort((a, b) => a.rank - b.rank);
  if (!rows.length) {
    list.innerHTML = `<div style="font-size: 16px;color:var(--u20-muted);padding:10px 8px;" class="sg-empty">${t('set.rankEmpty')}</div>`;
    return;
  }
  // 參與人數取各間去重數的最大值（不同間有重疊，這是下界，誠實不灌水）
  const parts = Math.max(0, ...rows.map(r => r.installs || 0));
  if (summary) summary.textContent = t('set.rankSummary', { days: _rankDays, n: rows.length, m: parts });
  // 同 display 撞名（同角色多廳）→ 官方短名／「原版」標籤區隔；不顯示資源 key（CH####／*_home）
  const rankDisp = (k) => lobbyDisplayLabel(k);
  const rankDup = {};
  for (const r of rows) { const d = rankDisp(r.lobby).toLowerCase(); rankDup[d] = (rankDup[d] || 0) + 1; }
  list.innerHTML = rows.map(r => {
    const medal = r.rank <= 3
      ? ICO.medal(['#ffd76b', '#cfd6ff', '#e8a06b'][r.rank - 1], r.rank)
      : `<span class="rankNo">${r.rank}</span>`;
    const disp = rankDisp(r.lobby);
    const dup = (rankDup[disp.toLowerCase()] || 0) > 1;
    const tag = dup ? (lobbyVariantTag(r.lobby, disp) || t('variant.original')) : null;
    const ico = lobbyIconFile(r.lobby);
    const face = ico
      ? `<img src="${escapeHtml(assetUrl(`assets/students/${ico}`))}" alt="" loading="lazy" draggable="false" />`
      : `<span class="rank-face-ph" aria-hidden="true"></span>`;
    return `<div class="spaceRow">`
      + `<span class="sg-act">${medal}</span>`
      + `<span class="rank-face">${face}</span>`
      + `<span class="spaceName sg-cell" title="${escapeHtml(disp + (tag ? ' · ' + tag : ''))}">${escapeHtml(disp)}${tag ? `<span class="rank-tag">${escapeHtml(tag)}</span>` : ''}</span>`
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
    + `<span class="sg-arrow" aria-hidden="true">${ICO.chevron}</span>`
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
      try { if (isHiddenLobbyKey(key) || lobbyGroupInfo(key).isDup) continue; } catch { continue; }
      seen.add(key);
      const p = byKey.get('lobby/' + key);
      const m = missByKey.get(key);
      if (p) { if (matchPack(p)) instLob.push(p); }
      else if (m && matchMiss(m)) missLob.push(m);
    }
    // manifest 沒列但本地有的 lobby 包（資源複本等）也顯示，避免刪不掉（Arona_home_night 併入 Arona_home 管理）
    for (const p of packs) {
      if (p.kind !== 'lobby' || !matchPack(p)) continue;
      const lk = p.key.replace(/^lobby\//, '');
      if (isHiddenLobbyKey(lk)) continue;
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
        const delKeys = [key];
        if (key === 'lobby/Arona_home' && (_spaceInfo?.packs || []).some((p) => p.key === 'lobby/Arona_home_night')) {
          delKeys.push('lobby/Arona_home_night');
        }
        await window.ba.assetsManageDelete(delKeys);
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
  const wasOpen = settingsPanel.classList.contains('open');
  const trigger = open ? (_lastClickTarget || (document.activeElement && document.activeElement !== document.body ? document.activeElement : null) || btnCtlSettings) : null;
  // 自開追蹤（BA_DEBUG.layout）：記錄是誰打開設定面板（查 Tap 後自開用）
  if (open && BA_DEBUG.layout) {
    try {
      const stk = new Error('trace').stack.split('\n').slice(1, 6).join(' <- ');
      window.__lastSettingsStack = { at: Date.now(), force: String(force), stack: stk };
      console.warn('[trace] settings opened', stk);
    } catch {}
  }
  if (open) {
    closeExportPanel();
    toggleSidebar(false);
    syncSettingsLangSegs();
    syncVoiceLangSegs();
    syncSettingsEffectCks();
    refreshSettingsAssets();
    refreshSpaceManager();
  }
  settingsPanel.classList.toggle('open', open);
  settingsBackdrop?.classList.toggle('open', open);
  if (!open) document.body.classList.remove('title-menu-open');
  if (open) switchSettingsTab('main');   // 開啟預設回設定頁
  if (open) modalOpened(settingsPanel, trigger || btnCtlSettings);
  else if (wasOpen) modalClosed(settingsPanel);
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
  const open = !!(portrait && narrow && !_rotateDismissed);
  const was = el.classList.contains('open');
  el.classList.toggle('open', open);
  if (open && !was) modalOpened(el, document.activeElement, el.querySelector('#rotateOk'));
  else if (!open && was) modalClosed(el);
}
// ---- UI 2.5h（P09）：排行榜獨立彈窗（原設定分頁 #setTabRank 搬進 #rankPanelBody）----
function toggleRankPanel(force) {
  const rp = document.getElementById('rankPanel');
  if (!rp) return;
  const on = typeof force === 'boolean' ? force : !rp.classList.contains('open');
  const wasOpen = rp.classList.contains('open');
  const trigger = on ? (_lastClickTarget || (document.activeElement && document.activeElement !== document.body ? document.activeElement : null) || btnCtlRank) : null;
  if (on) {
    const tab = document.getElementById('setTabRank');
    if (tab) tab.style.display = '';
    toggleSettingsPanel(false);
    renderRankList();
  }
  rp.classList.toggle('open', on);
  if (on) modalOpened(rp, trigger || btnCtlRank);
  else if (wasOpen) modalClosed(rp);
}

// ---- 設定／關於／管理空間分頁（共用視窗）----
function switchSettingsTab(tab) {
  for (const k of ['Main', 'Wall', 'Space', 'Rank', 'Exp', 'About']) {
    document.getElementById('setTab' + k).style.display = tab === k.toLowerCase() ? '' : 'none';
    document.getElementById('setTabBtn' + k)?.classList.toggle('on', tab === k.toLowerCase());
  }
  settingsPanel.scrollTop = 0; { const _t = document.getElementById('setTab' + tab.charAt(0).toUpperCase() + tab.slice(1)); if (_t) _t.scrollTop = 0; }   // 分頁捲動容器歸零（UI 2.0：內容區各自捲動 → 切頁也歸零）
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
  // 重名統計（造型標籤為空時才需要區隔標籤；不露出 lobby key）
  const nameCount = {};
  for (const key of ORDER) {
    const d = lobbyDisplayLabel(key).toLowerCase();
    nameCount[d] = (nameCount[d] || 0) + 1;
  }
  if (!q) frag.appendChild(mkRow('', t('set.wall.followPlayer'), null));
  let shown = 0;
  for (const key of ORDER) {
    const info = lobbyGroupInfo(key);
    const disp = lobbyDisplayLabel(key);
    const label = disp + (info.labels.length ? ' · ' + info.labels.join(' ') : '');
    if (q && !(label.toLowerCase().includes(q) || key.toLowerCase().includes(q))) continue;
    const ico = lobbyIconFile(key);
    const hint = (!info.labels.length && (nameCount[disp.toLowerCase()] || 0) > 1)
      ? (lobbyVariantTag(key, disp) || t('variant.original')) : '';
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
  // UI 2.6（S06-F1）：兩欄都要回寫（原版 src 欄不回寫自己 → 數字框 999 與滑桿 60 不同步）
  v = clamp(Math.round(+v || 30), 10, 60);
  if (expFpsR) expFpsR.value = v;
  if (expFpsN) expFpsN.value = v;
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
  // UISprite.left/right/top/bottomAnchor.absolute = 氣泡對其 Label 的四邊 padding（PROVEN）。
  // 逐廳查表（BALLOON_PAD，由 295 廳 UnityPy 重抽產生）；資料缺該廳時 fallback 舊常數。
  //  pads = [L, R, T, B] in UI units；乘 bs 轉畫布像素（sprite.w=label.w+|L|+R、h=label.h+T+|B|）。
  const [padU0, padU1, padU2, padU3] = balloonPadding(currentLobby, isThink);
  const padL = padU0 * bs, padR = padU1 * bs, padT = padU2 * bs, padB = padU3 * bs;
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

  // 9-slice 邊框取自 atlas meta（來源：assets/ui/ui_sprites_meta.json）：
  // Talk L80/R50/T84/B60；Think L130/R50/T85/B55。此處的 130 = Think 左邊框，非 padding、非字級。
  drawNineSlice(c2, img, x, y, bw, bh, bs, isThink ? [85, 50, 55, 130] : [84, 50, 60, 80], flip);

  const contentH = bh - padT - padB;
  const textTop = padT;   /* 頂固定：字從框頂＋padT 開始（遊戲同），不垂直置中 */
  c2.save();
  c2.font = `${fontSize}px ${fam}`;
  c2.letterSpacing = ls + 'px';
  c2.fillStyle = '#3E444A';
  // UILabel.mPivot（真對話 stored pivot=2 TopRight + align=Left；Player 用 top-left pin）。
  // 2026-11-20 已證等價（pivot_geom_verdict.json）：pivot 只定 rect 相對節點原點
  // （get_localCorners@0x214AB04 corner0=(-px·w,-py·h)），不改尺寸也不改排字方向；
  // ProcessText@0x1C21FE8 在 mAlignment≠0 時直接回寫 NGUIText.alignment、不讀 pivot
  // （talk/think 全庫 mAlignment=1 Left 295/295）。pivot 造成的「框貼哪一角」已被
  // lobby_chat_anchors 的 flip bits 吸收（flip&1↔pivot 欄、flip&2↔pivot 列，275/275 零例外），
  // 故 Player 不需消費 mPivot。維持現狀＝正確，不是缺口。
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
    defaultName: `${lobbyFileBase(currentLobby)}_${clipTag}_${Math.round(duration)}s_${recSizeStr}.${ext}`,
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
    if (wpStandee && wpStandee.visible) wpStandee.update(dt);
    advanceIntroClock(dt);
    // §B 修復（2026-11-08）：匯出時 app.ticker 已 stop ⇒ tickLobbyWater 不跑 ⇒
    // wo31Comp（M⁻¹）與 waterFollow 凍結在匯出開始瞬間，官方 updateSlotObject
    // 每幀覆寫 waterLayer 卻沒人補償 ⇒ 匯出 start（含 intro）時水大幅飛移
    //（與 WO31 t10_gates 實證的「補償沒逐幀跟上」同型）。spine.update 之後、
    // render 之前逐幀補償＝與播放時（ticker 內 spine.update → tick → render）同序。
    tickLobbyWater(dt * 1000);
    // 匯出時 app.ticker 已 stop ⇒ liveBackdropBlur.apply 不在 ticker 跑；在每次手動
    // app.render 前補一次，讓背景模糊疊層與播放時同序（ bg→金字塔→render）。
    if (liveBackdropBlur) {
      try { liveBackdropBlur.apply(activeBackdropBlur?.panelAlpha); } catch { /* 不殺匯出 */ }
    }
    try {
      app.render();
      const fxTouch = window.__baClickFxTouch;
      if (fxTouch && typeof fxTouch.advanceForExport === 'function') {
        if (i === 0 && typeof fxTouch.setExporting === 'function') fxTouch.setExporting(true);
        fxTouch.advanceForExport(dt);
      }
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

      // 點擊特效圖層在 UI 之上：匯出影片同樣疊在最上層（含上游 bloom 光暈）
      const fxTouchCap = window.__baClickFxTouch;
      if (fxTouchCap && fxTouchCap.canvas) {
        try { c2.drawImage(fxTouchCap.canvas, 0, 0, vw, vh); } catch {}
      }

      const blob = await new Promise((r) => scratch.toBlob(r, 'image/webp', 90));
      if (blob && blob.size) window.ba.animFrame(await blob.arrayBuffer());
    } catch (e) {
      console.error('[anim] 幀處理失敗', e);
      animAbort = true;
    }
    recTime.textContent = fmtClock(T);
    // UI 2.6（S06-F6）：recDur 保持總時長（原被覆寫成幀計數 i/total，與左側 recTime 時間語意不一致）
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
  try { window.__baClickFxTouch?.setExporting?.(false); } catch {}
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
  // UI 2.6（S06-F3）：Idle 永遠建立空語音時間軸 → 「包含語音」要一起禁用並取消預勾；切回其他片段時還原
  if (expVoice) {
    const vlab = expVoice.closest('.ck') || expVoice.parentElement;
    expVoice.disabled = !canVoice;
    if (vlab) vlab.classList.toggle('dis', !canVoice);
    if (!canVoice) {
      if (expVoice.checked) { expVoice.dataset.autoOff = '1'; expVoice.checked = false; }
    } else if (expVoice.dataset.autoOff === '1') {
      delete expVoice.dataset.autoOff; expVoice.checked = true;
    }
  }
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
  // 已經是完整 URL（data:／blob:／http(s):／app:）就不加前綴：'app://' + 'data:image/png…'
  // 會變成破圖（2026-12-20 打包版實測）。只有相對資產路徑才需要 app://。
  if (!IS_ELECTRON_PROD || /^(?:[a-z][a-z0-9+.-]*:)/i.test(String(p))) return p;
  return 'app://' + p;
}
// 會接進 WebAudio 圖（createMediaElementSource → GainNode／脣形分析）的媒體元素一律從這裡建立。
// 打包版頁面是 file://、媒體是 app://（跨來源）：跨來源媒體接進 WebAudio 會被瀏覽器輸出成靜音
// （主控台「MediaElementAudioSource outputs zeroes due to CORS access restrictions」）——BGM 與語音
// 聽不到、脣形分析器也讀不到東西。dev／網頁版是同源、不受影響，所以只在打包版設 crossOrigin；
// app:// handler 對 Origin: null 會回 Access-Control-Allow-Origin: null（2026-12-20 打包版實測 rms 0 → 0.034）。
function graphAudio(url) {
  const a = new Audio(url);
  if (IS_ELECTRON_PROD) a.crossOrigin = 'anonymous';
  return a;
}

// UI 主題層的貼圖 URL（index.html 的 --ba-tex-* 變數）。
// 為什麼要在 JS 設、不寫死在 CSS：CSS 的相對路徑在打包版（file://）會指到 app 目錄，
// 但遊戲 UI 貼圖是**執行期從 core 包下載**到 userData/assets，只有 app:// 協議找得到。
// dev 與網頁版維持相對路徑（vite／Pages 直接服務 assets/）。
function applyUiThemeTextures() {
  const map = {
    // v3：遊戲 NGUI Common atlas sprite（出處對照見 index.html UI Kit v3 註解）
    popup: 'popup_bg.png', btnpri: 'btn_primary.png', btnwhite: 'btn_white.png',
    uitalk: 'Common_Balloon_Type2.png',   // 2026-12-26：彩奈的大廳（workpage）UITalk 氣泡
    uitalklarge: 'Common_Balloon_LargeType.png',   // 2026-12-26：workpage 6 個 idle actor UITalk / Peek Talk
    tab: 'tab_btn.png', menubg: 'menu_bg.png',
    raius5: 'raius5.png', raius10: 'raius10.png', raius10sel: 'raius10_sel.png',
    raius10btn: 'raius10_btn.png',
    raius20: 'raius20.png', titlebg: 'title_bg.png',
    radioon: 'radio_on.png', radiobg: 'radio_bg.png',
    dotline: 'dotline.png', slide: 'slide_bg.png', circle: 'btn_circle.png',
    // UI 2.12（2026-12-23）：左欄兩顆改用遊戲原版 sprite（切自 prolog NGUI Common atlas；
    // 出處見 ui_sprites_meta.json）——學生＝Common_Icon_Student、人氣排行＝
    // PermanentRaid_Icon_PersonalRank、列表開啟態 X＝Common_Icon_Close。
    iconstudent: 'icon_student.png', iconrank: 'icon_rank.png', iconclose: 'icon_close.png',
    iconhome: 'icon_home.png', iconphoto: 'icon_photo.png',   // 首頁導覽列：Common_Top_Home_Btn／Cafe_Icon_Photo
    // UI 2.13（2026-12-24）：其餘可對應的 SVG 仿製也換回遊戲原版 sprite
    // （Common_Icon_Info／Skip_Icon／Option／UIHide_Icon／UIHide_Icon2／Search／
    //  Filter_01／Order／Change／All_Download／Check_B／Option_Sound_Full／Mute／
    //  Btn_Arrow／Cafe_Icon_Video；拍自同一顆 prolog Common atlas）。
    iconinfo: 'icon_info.png', iconskip: 'icon_skip.png', iconoption: 'icon_option.png',
    iconhide: 'icon_hide.png', iconrestore: 'icon_restore.png',
    iconsearch: 'icon_search.png', iconfilter: 'icon_filter.png', iconorder: 'icon_order.png',
    iconchange: 'icon_change.png', iconvideo: 'icon_video.png', iconchevron: 'icon_chevron.png',
    iconsoundon: 'icon_full.png', iconsoundoff: 'icon_mute.png',
    icondownload: 'icon_download.png', check: 'icon_check.png',
    iconpinon: 'icon_pin_on.png', iconpinoff: 'icon_pin_off.png',
    iconlock: 'icon_lock.png', icontime: 'icon_time.png', icontop: 'icon_top.png', iconplay: 'icon_play.png',
    // v2 殘留（loading 等處仍在用）
    dots: 'tex_dots.png', angle: 'angle_deco.png',
    grad: 'grad.png', frame: 'frame_story.png',
  };
  // HUD 圖示：剩餘僅 #btnCtlFull／#recStop 等無遊戲原版對應者維持 inline SVG。
  const st = document.documentElement.style;
  for (const [k, f] of Object.entries(map)) {
    st.setProperty(`--ba-tex-${k}`, `url("${assetUrl('assets/ui/' + f)}")`);
  }
}
applyUiThemeTextures();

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
// lobbyGroupInfo 的快取（見下方 Airi0 去重分支）
let _lobbyIndexLower = null, _lobbyIndexLowerFor = null;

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
    // 預建小寫 Set：原本每次 lobbyGroupInfo 都 Object.keys(LOBBY_INDEX)（285 次
    // 配置＋比較，每次重繪 285 組 → 8 萬次），快取一次即可。
    if (!_lobbyIndexLowerFor || _lobbyIndexLowerFor !== LOBBY_INDEX) {
      _lobbyIndexLowerFor = LOBBY_INDEX;
      _lobbyIndexLower = new Set(Object.keys(LOBBY_INDEX).map((k) => k.toLowerCase()));
    }
    if (_lobbyIndexLower.has(target)) {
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
// 廳名（lobby_display_names.json）：官方 LocalizeEtcExcel 的
// 「<角色>的紀念大廳」。students_data.csv 只涵蓋有學生檔的角色，CH#### 系列
// （活動/限定廳）沒有學生列 → 以前側欄只能顯示代號。這份表用
// MemoryLobbyDBSchema.LocalizeEtcId → LocalizeEtcExcel.Key 直接查官方名稱，
// 176 廳（jp 176／tw 169，GL 表落後的 7 廳為 null）。出處：工單 11 T3。
let LOBBY_NAMES = null;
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

// 廳的官方名稱（LocalizeEtcExcel）。lobby_display_names.json 的鍵就是
// lobby_index 的鍵（CH0060_home 等），查不到回 null 讓呼叫端退回代號。
// cn（簡中）沒有官方表 → 退回繁中（BA 繁簡用字差異小於顯示代號的落差）。
let _lobbyNamesLower = null, _lobbyNamesFor = _UNSET;
function lobbyDisplayName(lobbyKey, short = false) {
  if (!LOBBY_NAMES || !lobbyKey) return null;
  // 鍵是 CH0060_home（混合大小寫），單獨 toLowerCase() 查不到 →
  // 首次使用時建一張全小寫索引（176 筆，成本可忽略）。
  if (_lobbyNamesFor !== LOBBY_NAMES) {
    _lobbyNamesLower = new Map();
    for (const [k, v] of Object.entries(LOBBY_NAMES)) _lobbyNamesLower.set(k.toLowerCase(), v);
    _lobbyNamesFor = LOBBY_NAMES;
  }
  const rec = LOBBY_NAMES[lobbyKey] || _lobbyNamesLower.get(lobbyKey.toLowerCase());
  if (!rec) return null;
  const l = langMode === 'cn' ? 'tw' : langMode;
  const full = rec[l] || rec.tw || rec.jp || null;
  if (!full || !short) return full;
  // 側欄/標題用短名：剝掉官方後綴（「…的紀念大廳」／「…のメモリアルロビー」／
  // 「…'s Recollection Lobby」／「…의 메모리얼 로비」）。
  const suf = [
    '的紀念大廳', 'のメモリアルロビー', "'s Recollection Lobby", '’s Recollection Lobby',
    '의 메모리얼 로비', '的回忆大厅',
  ].find((s) => full.endsWith(s));
  const cut = suf ? full.slice(0, -suf.length).trim() : full;
  return cut || full;
}

// ---- 大廳顯示名／頭貼／撞名區隔（2026-12-25 使用者要求）----
// UI 不露出 CH0070／Yuuka_home 這類資源 key：顯示名優先序＝學生名（students_data）→
// 官方廳名短名（LocalizeEtc）→ 通用名（C04 九廳等全表皆無名者，用「紀念大廳 N」）。
function lobbyDisplayLabel(lobbyKey) {
  const rec = (typeof studentForLobby === 'function') ? studentForLobby(lobbyKey) : null;
  const n = (rec && studentDisplay(rec)) || lobbyDisplayName(lobbyKey, true)
    || (rec && (rec.name_tw || rec.name_en || rec.name_jp)) || null;
  if (n) return n;
  const num = /(\d+)/.exec(String(lobbyKey || ''));
  return num ? `${t('lobby.unnamed')} ${Number(num[1])}` : t('lobby.unnamed');
}
// 同角色多廳撞名時的區隔標籤（不露出 key）：variant 標籤（泳裝／多人…）→ 官方廳名短名
// （若與顯示名不同，例「白子＊TERROR」「明日奈(制服)」）→ null（呼叫端再用「原版」）。
function lobbyVariantTag(lobbyKey, display) {
  try {
    const info = lobbyGroupInfo(lobbyKey);
    if (info.labels && info.labels.length) return info.labels.join(' ');
  } catch {}
  const off = lobbyDisplayName(lobbyKey, true);
  if (off && off !== display) return off;
  return null;
}
// 大廳頭貼檔名（assets/students/）：與側欄／角色介紹同一查找鏈（costumeIconKey → core → 剝後綴）。
function lobbyIconFile(lobbyKey) {
  try {
    const info = lobbyGroupInfo(lobbyKey);
    const ck = costumeIconKey(lobbyKey);
    if (ck && STUDENT_ICONS[ck]) return STUDENT_ICONS[ck];
    if (info.core && STUDENT_ICONS[info.core]) return STUDENT_ICONS[info.core];
  } catch {}
  let g = String(lobbyKey || '').toLowerCase(), prev;
  while (g !== prev) {
    prev = g;
    for (const suf of ['_home_gl', '_home', '_gl', '_teen', '_multi']) {
      if (g.endsWith(suf)) { g = g.slice(0, -suf.length); break; }
    }
    if (g.length > 5 && g.startsWith('lobby')) g = g.slice(5);
  }
  return STUDENT_ICONS[g] || STUDENT_ICONS[g.replace(/_[a-z0-9]+$/, '')] || STUDENT_ICONS[g.replace(/[0-9]+$/, '')] || null;
}
// 檔名用的大廳名（去掉檔案系統非法字元）
function lobbyFileBase(lobbyKey) {
  return String(lobbyDisplayLabel(lobbyKey) || '').replace(/[\\/:*?"<>|\r\n\t]+/g, '_').replace(/\s+/g, '_').replace(/^_+|_+$/g, '') || 'lobby';
}

function renderStudentName(lobbyKey) {
  const rec = studentForLobby(lobbyKey);
  const label = rec ? rec[langField(langMode)] : null;
  charNameEl.textContent = label || lobbyDisplayLabel(lobbyKey);
}

// ---- 角色介紹面板（ⓘ btnInfo / #infoPanel）----
// 顯示目前播放角色的官方檔案（LocalizeCharProfile）：頭貼、名稱、打招呼、
// 檔案欄位（生日/年齡/身高/學年/興趣/CV）、簡介、紀念大廳台詞（字幕表）。
// 台詞來源：voice_index（該 lobby 的語音檔清單）逐檔查 lobby_subtitle；
// 無字幕 = SFX，設計上就不列。
function lobbyLinesFor(lobbyKey) {
  if (workpageFor(lobbyKey)) return wpInfoLines(lobbyKey);   // 工作頁（Arona_home）：台詞表＝arona_workpage.json dialogs／dialogsNight（102 句）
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

// UI 2.6（S04-F4）：狀態引言引號——來源已是整句「」就原樣；英文用 “”；其餘把內層「」改『』再包一層「」，
// 避免相同引號疊兩層（喜歡形形「色色」）或頭尾不平衡（JP 原文「色々」…♪）。
function formatProfileStatus(status, lang) {
  const s = String(status || '').trim();
  if (!s) return '';
  if (s.startsWith('「') && s.endsWith('」')) return s;
  if (lang === 'en') return `“${s}”`;
  const inner = s.replace(/「/g, '『').replace(/」/g, '』');
  return `「${inner}」`;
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
  const displayName = studentDisplay(rec) || lobbyDisplayLabel(name);
  infoName.textContent = displayName;
  // 頭貼（與側欄同源：icon_index.json → assets/students/）
  const ico = lobbyIconFile(name);
  if (ico) { infoIcon.src = assetUrl(`assets/students/${ico}`); infoIcon.style.display = ''; }
  else infoIcon.style.display = 'none';

  const p = profileForLobby(name);
  // 打招呼
  const status = infoProfileLang(p?.statusMessage);
  // UI 2.6（S04-F4）：引號依語系與來源處理（不疊兩層同款引號、英文不用 CJK 引號）
  infoStatus.textContent = status ? formatProfileStatus(status, langMode) : '';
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
        // 工作頁列（ln.variant）每列自成組、不合併：102 句全列（標籤逐列不同）
        const gkey = ln.variant ? ('wp:' + ln.id) : gkeyOf(ln.id);
        if (cur && cur.gkey === gkey && cur.text === ln.text) cur.ids.push(ln.id);
        else { cur = { ids: [ln.id], text: ln.text, gkey, ln }; runs.push(cur); }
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
      // 工作頁列：speaker／變體（日・夜）／狀態（進場・閒置・退場）三個小標籤（文字走既有資料或 i18n）
      const tags = infoWorkpageTags(run.ln);
      if (tags.length) {
        const tg = document.createElement('span');
        tg.className = 'info-tags';
        for (const s of tags) {
          const b = document.createElement('span');
          b.className = 'info-tag';
          b.textContent = s;
          tg.appendChild(b);
        }
        div.appendChild(tg);
      }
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
  refreshPreviewButtons();   // S04-F5：intro/匯出中停用播放鈕（init 重繪時一併套用）
  if (scrollReset) infoBody.scrollTop = 0;   // 換大廳後從頂部看起
}

function toggleInfoPanel(force) {
  const on = force !== undefined ? force : !infoPanel.classList.contains('open');
  const trigger = on
    ? (_lastClickTarget || (document.activeElement && document.activeElement !== document.body ? document.activeElement : null) || btnInfo)
    : null;
  if (on) {
    infoScrollLobby = null;   // 重新開啟一律回頂部
    renderInfoPanel();
  }
  infoPanel.classList.toggle('open', on);
  if (on) {
    modalOpened(infoPanel, trigger || btnInfo);
  } else {
    stopPreview();            // UI 2.6（S04-F3）：關面板一定停試播（語音/氣泡/busy/block 全收）
    modalClosed(infoPanel);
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
// 台詞播放鈕＝遊戲 Common_Icon_Play（原版白色圓形播放圖示；mask 上 currentColor）
const SVG_PLAY = '<span class="play-ico" aria-hidden="true"></span>';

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
  // 工作頁台詞列（Arona_home）：無大廳 clip 排程 ⇒ 每列自成組、clip=null（試播改走 wpPlayClip）
  if (wpInfoLineFor(currentLobby, voiceId)) return { key: 'wp:' + voiceId, clip: null, lines: [voiceId] };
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
  const wait = !!state.introBlock || !!exporting;   // UI 2.6（S04-F5）：intro/匯出中播放鈕禁用並給提示
  for (const el of infoLines.querySelectorAll('.line')) {
    const btn = el.querySelector('.play');
    if (!btn) continue;
    const active = !!playingKey && previewGroupFor(el.dataset.vid).key === playingKey;
    btn.disabled = wait;
    btn.title = t(wait ? 'info.playWait' : (active ? 'info.stopLine' : 'info.playLine'));
    btn.setAttribute('aria-label', btn.title);
  }
}
function markPreviewLineEl(voiceId) {
  if (!preview || preview.lobby !== currentLobby) return;
  const prevVid = preview.lineEl?.dataset?.vid || '';
  clearAllLinePlaying();
  const el = talkLineEl(voiceId);
  preview.lineEl = el || null;
  preview.barEl = el?.querySelector('.prog i') || null;
  if (el) el.classList.add('playing');
  if ((el?.dataset?.vid || '') !== prevVid) { const pi = document.getElementById('pbProgI'); if (pi) pi.style.width = '0'; }
  refreshPreviewButtons();
  try { updatePreviewBar(); } catch {}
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
  if (p.wpLine) { try { wpStopAudio(); } catch {} }   // 工作頁列：中斷 wpPlayClip 的 audio／promise（pause 不會觸發 ended）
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
  try { exitPreviewStage(p); } catch {}
  hideChat();
}
// ---- UI 2.6：語音試播舞台（peek mode）----
// 按台詞列播放鈕 → 「學生介紹」面板收起、角色完整露出，底部只留輕量播放條；
// 播完／按「回台詞清單」／Esc 就回到清單（scroll 到剛播的那組）。S04-F3：關面板必停試播。
let _previewReturnFocus = null;
function previewBarLineText(vid) {
  const el = talkLineEl(vid);
  return (el?.querySelector('.txt')?.textContent || '').trim();
}
function updatePreviewBar() {
  const p = preview;
  const idxEl = document.getElementById('pbIdx');
  const textEl = document.getElementById('pbText');
  const progEl = document.getElementById('pbProgI');
  if (!p || !document.body.classList.contains('preview-stage')) {
    if (progEl) progEl.style.width = '0';
    if (idxEl) idxEl.textContent = '';
    if (textEl) textEl.textContent = '';
    return;
  }
  const cur = p.lineEl?.dataset?.vid || p.lines[0];
  let idx = p.lines.findIndex((v) => String(v).toLowerCase() === String(cur).toLowerCase());
  if (idx < 0) idx = 0;
  if (idxEl) idxEl.textContent = `${String(idx + 1).padStart(2, '0')} / ${String(p.lines.length).padStart(2, '0')}`;
  if (textEl) textEl.textContent = previewBarLineText(cur) || '';
}
function enterPreviewStage() {
  if (!preview) return;
  const wasStage = document.body.classList.contains('preview-stage');
  document.body.classList.add('preview-stage');
  if (!wasStage) {
    _previewReturnFocus = preview.lineEl?.querySelector('.play') || null;
    infoPanel?.setAttribute('aria-hidden', 'true');
    const hudEl = document.getElementById('hud');
    if (hudEl) hudEl.inert = true;
    if (infoPanel) infoPanel.inert = true;
    markPreviewLineEl(preview.lines[0]);   // 先顯示第一句台詞（語音照 clip 事件時間出聲）
    const progEl = document.getElementById('pbProgI'); if (progEl) progEl.style.width = '0';
    try { document.getElementById('pbBack')?.focus({ preventScroll: true }); } catch {}
  }
  updatePreviewBar();
}
function exitPreviewStage(p) {
  const wasStage = document.body.classList.contains('preview-stage');
  document.body.classList.remove('preview-stage');
  const hudEl = document.getElementById('hud');
  if (hudEl) hudEl.inert = false;
  if (infoPanel) infoPanel.inert = false;
  const progEl = document.getElementById('pbProgI'); if (progEl) progEl.style.width = '0';
  if (!wasStage) { updatePreviewBar(); return; }
  const ret = _previewReturnFocus || p?.lineEl?.querySelector('.play') || null;
  _previewReturnFocus = null;
  const lineEl = p?.lineEl || null;
  setTimeout(() => {
    if (document.body.classList.contains('preview-stage')) return;   // 同一輪已切去下一組試播
    if (infoPanel?.classList.contains('open')) {
      infoPanel.setAttribute('aria-hidden', 'false');
      try { lineEl?.scrollIntoView({ block: 'center' }); } catch {}
      try { if (ret && ret.isConnected && !ret.disabled) ret.focus({ preventScroll: true }); } catch {}
    }
  }, 30);
  updatePreviewBar();
}
async function advancePreview() {
  // 旧单句直播路径已改由 scheduleGroupVoices 按事件时间出声；保留空壳以防外部引用。
  return;
}
// 整組試播共用：播出一句、接好進度條，回傳 end promise。
// 世代檢查由呼叫端負責（preview !== p 即停）。
function previewFireLine(p, vid) {
  markPreviewLineEl(vid);
  p.barEl = p.lineEl?.querySelector('.prog i') || null;
  p.audio = null;
  // 進度條／stopPreview 的 pause 對象＝p.audio；timeupdate 只認「目前這段」的 audio
  // （工作頁多語音列逐段換 audio：previewPlayWpLine 每段開播時經 onAudio 重新綁定，否則進度條只追第 1 段）。
  const bindBar = (audio) => {
    p.audio = audio;
    audio.addEventListener('timeupdate', () => {
      if (preview !== p || p.audio !== audio) return;
      const d = audio.duration;
      if (d && isFinite(d) && d > 0) {
        const w = `${Math.min(100, audio.currentTime / d * 100)}%`;
        if (p.barEl) p.barEl.style.width = w;
        const pi = document.getElementById('pbProgI'); if (pi) pi.style.width = w;
      }
    });
  };
  // 工作頁台詞列（Arona_home）：沒有大廳語音索引／clip 排程 → 走 wpPlayClip（folder/name/speaker 取自該列；
  // KR 缺檔退 JP 在 wpPlayClip 內）。一般大廳列維持原鏈（playVoice）。
  const wpLn = wpInfoLineFor(currentLobby, vid);
  let done;
  if (wpLn) {
    done = previewPlayWpLine(p, wpLn, (a) => { if (preview === p) bindBar(a); });
  } else {
    done = playVoice(vid);
    if (lastVoiceAudio) bindBar(lastVoiceAudio);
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
    // 工作頁 id 為「folder/name」（folder 大寫 JP_Arona／JP_NP0035）：改以不分大小寫比對 data-vid
    const low = String(voiceId).toLowerCase();
    for (const el of infoLines.querySelectorAll('.line[data-vid]')) {
      if (String(el.dataset.vid || '').toLowerCase() === low) return el;
    }
    // 合併列：segment id 藏在 data-vids（空白分隔），高亮/進度追整列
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
  const wpLine = !!wpInfoLineFor(currentLobby, voiceId);
  if (wpLine) wpCancelDialogForPreview();   // 工作頁列：先結束進行中的工作頁對話（共用 wpAudios，不停會兩路重疊）
  dialogActive = true;   // 氣泡整組常駐、逐句換字（CoDialog 式），收尾才關
  preview = { groupKey: g.key, lobby: currentLobby, lines: g.lines, idx: -1,
              audio: null, lineEl: null, barEl: null,
              clip: (g.clip && has(g.clip)) ? g.clip : null, timers: [],
              wpLine };
  enterPreviewStage();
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
    if (isHiddenLobbyKey(key)) continue;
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
    g.display = lobbyDisplayLabel(mainChild.key);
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


// ---- 小圖示：可對應遊戲 Common atlas 者用原版 sprite（mask／原圖）；其餘才是手繪 SVG ----
const SVG_OPEN = '<svg class="svg-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
const ICO = {
  flame: SVG_OPEN + '<path d="M12 21.2c-3.9 0-6.7-2.7-6.7-6.4 0-2.4 1.3-4.6 2.9-6.2.4 1.4 1 2.5 1.9 3.2-.3-2.4.5-5 2.4-6.9 2.6 2 4.5 4.8 4.5 8 0 3.7-2.8 8.3-5 8.3z"/><path d="M12 21.2c-1.8 0-3.2-1.3-3.2-2.9 0-1.1.6-2.1 1.3-2.8.2.6.5 1.1.9 1.5-.2-1.1.2-2.3 1-3.2 1.2.9 2.2 2.2 2.2 3.9 0 1.8-1.1 3.5-2.2 3.5z"/></svg>', check: '<span class="svg-ico ico-mask ico-check-m" aria-hidden="true"></span>',
  eye: SVG_OPEN + '<path d="M2.6 12S6.1 5.6 12 5.6 21.4 12 21.4 12 17.9 18.4 12 18.4 2.6 12 2.6 12z"/><circle cx="12" cy="12" r="2.8"/></svg>', pause: SVG_OPEN + '<rect x="7" y="5.5" width="3.4" height="13" rx="1.3" fill="currentColor" stroke="none"/><rect x="13.6" y="5.5" width="3.4" height="13" rx="1.3" fill="currentColor" stroke="none"/></svg>',
  timer: '<span class="svg-ico ico-mask ico-time-m" aria-hidden="true"></span>', download: '<span class="svg-ico ico-dl-sprite" aria-hidden="true"></span>',
  users: SVG_OPEN + '<circle cx="9" cy="8.6" r="3"/><path d="M3.6 19.4c.6-3.1 2.7-4.9 5.4-4.9s4.8 1.8 5.4 4.9"/><circle cx="16.9" cy="9.6" r="2.3"/><path d="M16.7 14.7c2 .3 3.5 1.8 3.9 4.2"/></svg>', close: '<span class="svg-ico ico-mask ico-close-m" aria-hidden="true"></span>',
  lock: '<span class="svg-ico ico-mask ico-lock-m" aria-hidden="true"></span>', chevron: '<span class="svg-ico ico-mask ico-chevron-m" aria-hidden="true"></span>',
  warn: SVG_OPEN + '<path d="M12 3.5 22 20H2z"/><path d="M12 9.5v4.5"/><circle cx="12" cy="17" r=".6" fill="currentColor" stroke="none"/></svg>', sortName: SVG_OPEN + '<path d="M7.5 4.5v15M7.5 19.5l-3-3M7.5 19.5l3-3"/><path d="M13 6.5h6.5M13 11.5h4.5M13 16.5h2.5"/></svg>',
  medal: (color, n) => '<svg class="svg-ico" viewBox="0 0 24 24" fill="none" stroke="' + color + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="14" r="5"/><path d="M8.6 10.2 6 3.5h3.8L12 7.6l2.2-4.1H18l-2.6 6.7"/><text x="12" y="17" text-anchor="middle" font-size="7" fill="' + color + '" stroke="none">' + n + '</text></svg>', search: '<span class="svg-ico ico-mask ico-search-m" aria-hidden="true"></span>',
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
// KR 語音有無：預建 Set（原本每次呼叫都掃 manifest 的數千個 package key，
// 取消勾選「日服限定」時 = 270 組 × N 次 startsWith，單次重繪可達百萬次比對）。
let _krVoiceCores = null, _krVoiceFor = null;
function groupHasKrVoice(core) {
  const p = _assetInfo?.packages;
  if (!p) return true;
  if (_krVoiceFor !== p) {          // manifest 換了才重建
    _krVoiceFor = p;
    _krVoiceCores = new Set();
    for (const k of Object.keys(p)) {
      if (k.length > 9 && k.startsWith('voice/KR_')) _krVoiceCores.add(k.slice(9).toLowerCase());
    }
  }
  return _krVoiceCores.has(core.toLowerCase());
}

// ---- 值日生（UI 2.5）：遊戲「選擇值日生」彈窗的狀態 ----
// 遊戲語意：點卡片＝勾選（不是立刻切換），按「確認」才寫回；取消／✕／返回鍵／點遮罩一律丟棄草稿。
// ba_duty＝確認過的值日生（陣列，順序＝角標號碼）；ba_dutyRandom＝全部隨機；兩者決定左右緣箭頭在誰之間輪播。
const DUTY_MAX = 10;                                   // 遊戲說明：「最多可選擇10名值日生」
const DUTY_KEY = 'ba_duty', DUTY_RAND_KEY = 'ba_dutyRandom';
function readDuty() {
  try {
    const a = JSON.parse(localStorage.getItem(DUTY_KEY) || '[]');
    return Array.isArray(a) ? a.filter(k => typeof k === 'string') : [];
  } catch { return []; }
}
function writeDuty(list) { try { localStorage.setItem(DUTY_KEY, JSON.stringify(list)); } catch {} }
function dutyRandomOn() { try { return localStorage.getItem(DUTY_RAND_KEY) === '1'; } catch { return false; } }
let _spDraft = null;            // 彈窗草稿（Set，插入順序＝角標號碼）；null＝彈窗沒開
let _spDraftRandom = false;
let _spSearchOpen = false;

function renderSidebar() {
  if (!sbList) return;
  if (_spDraft === null) _spDraft = new Set(readDuty());        // 沒開彈窗時（釘選切換）以已儲存值繪
  const q = sbSearch.value.trim().toLowerCase();
  const showJpOnly = settingsPref('ba_jpOnly', true);
  const pinned = readPins();
  const random = _spDraftRandom;
  const keepScroll = sbList.scrollTop;
  const order = [..._spDraft];
  sbList.innerHTML = '';
  let shown = 0;

  // 卡片＝遊戲 Slot 244×337：頭像去飽和（未選）／選取框 #c9fd14＋號碼角標（已選）／姓名底板 #435266／
  // 左上變體標籤（原側欄的 variant 文字與同名消歧義 key）／右下釘選（Player 才有的功能，借遊戲職位圖示的位置）
  const renderGroup = (g) => {
    const nameMatch = !q || g.display.toLowerCase().includes(q)
      || (g.rec && SIDEBAR_FIELDS.some(f => g.rec[f] && g.rec[f].toLowerCase().includes(q)));
    const kids = nameMatch
      ? g.children
      : g.children.filter(c => c.key.toLowerCase().includes(q) || variantText(g, c).toLowerCase().includes(q));
    // 2026-12-25（使用者要求）：已選擇優先（核取方塊）＝已勾選的值日生排在前面（依角標號碼序）。
    // 同組內被選中的變體也排到該組最前；其餘維持原本順序（穩定排序）。
    const orderedKids = _sbSelFirst
      ? [...kids].sort((a, b) => {
          const ia = order.indexOf(a.key), ib = order.indexOf(b.key);
          const sa = ia < 0 ? Infinity : ia, sb = ib < 0 ? Infinity : ib;
          return sa === sb ? 0 : sa - sb;
        })
      : kids;
    for (const c of orderedKids) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sp-card';
      b.dataset.key = c.key;
      b.setAttribute('role', 'option');
      b.title = variantText(g, c);
      const num = order.indexOf(c.key);
      if (num >= 0) b.classList.add('sel');
      if (random) b.classList.add('rand');
      b.setAttribute('aria-selected', num >= 0 ? 'true' : 'false');
      const body = document.createElement('span');
      body.className = 'sp-body';
      b.appendChild(body);
      const face = document.createElement('span');
      face.className = 'sp-face';
      const ico = lobbyIconFile(c.key);
      if (ico) {
        const img = document.createElement('img');
        img.src = assetUrl(`assets/students/${ico}`);
        img.alt = '';
        img.loading = 'lazy';
        img.draggable = false;
        face.appendChild(img);
      }
      b.appendChild(face);
      // 左上標籤：變體（泳裝／新年…）；同角色多廳撞名（無 variant 標籤的光桿列）→
      // 用官方廳名短名／「原版」區隔，不再露出 CH#### 這類 lobby key。
      const tags = c.info.labels.slice();
      if (c.info.labels.length === 0 && (_bareDup[(g.display || '').toLowerCase()] || 0) > 1) {
        tags.push(lobbyVariantTag(c.key, g.display) || t('variant.original'));
      }
      const rk = statsRankOf(c.key);
      const hot = rk && rk.rank <= 10 && _statsTop ? rk : null;
      if (tags.length || hot) {
        const tl = document.createElement('span');
        tl.className = 'sp-topleft';
        for (const tg of tags) {
          const tag = document.createElement('span');
          tag.className = 'sp-tag';
          tag.textContent = tg;
          tl.appendChild(tag);
        }
        if (hot) {
          const h = document.createElement('span');
          h.className = 'sb-hot sp-hot';
          h.innerHTML = ICO.flame + '<span>' + hot.rank + '</span>';
          h.title = t('sidebar.hotTitle', { days: _statsTop.days, rank: hot.rank, views: hot.views });
          tl.appendChild(h);
        }
        b.appendChild(tl);
      }
      if (num >= 0) {
        const n = document.createElement('span');
        n.className = 'sp-num';
        n.textContent = String(num + 1);
        b.appendChild(n);
      }
      const isPin = pinned.has(g.core);
      const pin = document.createElement('span');
      pin.className = 'sp-pin' + (isPin ? ' is-pin' : '');
      pin.title = t('sidebar.pinned');
      pin.setAttribute('role', 'button');
      pin.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        togglePin(g.core);
      });
      b.appendChild(pin);
      const plate = document.createElement('span');
      plate.className = 'sp-plate';
      const nameLen = [...(g.display || '')].length;
      const name = document.createElement('span');
      // UI 2.6（S03-F4）：11 字以上再降一級 s4（原 s3 仍溢出被 ellipsis 截斷，例「一之瀬明日奈（兔女郎）」）
      name.className = nameLen >= 11 ? 's4' : nameLen >= 9 ? 's3' : nameLen >= 7 ? 's2' : nameLen >= 5 ? 's1' : '';
      name.textContent = g.display;
      plate.appendChild(name);
      b.appendChild(plate);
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
  // 只算「沒有 variant 標籤的光桿組」（有 label 的成員本來就靠 label 區隔）；
  // 撞名時用官方短名／「原版」標籤，不再露出 lobby key。
  const _bareDup = {};
  for (const g of groups) {
    if (!g.children.some(c => c.info.labels.length === 0)) continue;
    const d = (g.display || '').toLowerCase();
    _bareDup[d] = (_bareDup[d] || 0) + 1;
  }
  if (_sbSort === 'top') {
    // 人氣排序：組內最佳名次小的在前；無排行壓底（維持名稱序）
    const cmp = (a, b) => (groupBestRank(a) - groupBestRank(b))
      || a.display.localeCompare(b.display, i18nTag(uiLang));
    pinnedGroups.sort(cmp);
    restGroups.sort(cmp);
  }
  if (_sbDir === 'desc') { pinnedGroups.reverse(); restGroups.reverse(); }   // 排序方向鈕：即時切換、不開選單（S02 024/025）
  if (_sbSelFirst) {
    // 2026-12-25（使用者要求）：「已選擇優先」＝核取方塊（與名字／人氣排行並用），
    // 已勾選的值日生（同組取最小角標號碼）依號碼 1,2,… 排到前面；其餘維持上面算好的排序＋方向。
    // 釘選／其他兩段各自套用。
    const selIndex = (g) => {
      let best = Infinity;
      for (const c of (g.children || [])) {
        const i = order.indexOf(c.key);
        if (i >= 0 && i < best) best = i;
      }
      return best;
    };
    for (const arr of [pinnedGroups, restGroups]) {
      const sel = arr.filter(g => selIndex(g) < Infinity).sort((a, b) => selIndex(a) - selIndex(b));
      const rest = arr.filter(g => selIndex(g) === Infinity);
      arr.length = 0;
      arr.push(...sel, ...rest);
    }
  }

  if (pinnedGroups.length) {
    const h = document.createElement('div');
    h.className = 'sp-grouphead';
    h.textContent = `${t('sidebar.pinned')} (${pinnedGroups.length})`;
    sbList.appendChild(h);
    for (const g of pinnedGroups) renderGroup(g);
  }
  if (pinnedGroups.length && restGroups.length) {
    const h = document.createElement('div');
    h.className = 'sp-grouphead';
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
  sbList.scrollTop = keepScroll;          // 點卡片重繪時畫面不能跳回頂部
  syncDutyUI();
}

// 工具列與底部按鈕跟著草稿同步：「選擇中 N/10」（隨機時改「隨機選擇中」）、開關 ON/OFF、
// 搜尋鈕藍底、排序名稱、方向箭頭；沒選人也沒開隨機時「確認」停用（prefab Btn_Disable），
// 但「把既有值日生清空」允許確認。
function syncDutyUI() {
  const wrap = document.getElementById('spCountWrap');
  if (!wrap) return;
  const n = _spDraft ? _spDraft.size : 0;
  wrap.textContent = '';
  if (_spDraftRandom) {
    const s = document.createElement('span');
    s.textContent = t('picker.randomSelecting');
    wrap.appendChild(s);
  } else {
    wrap.appendChild(document.createTextNode(t('picker.selecting') + ' '));
    const b = document.createElement('b');
    b.id = 'spCount';
    b.textContent = `${n}/${DUTY_MAX}`;
    wrap.appendChild(b);
  }
  const rnd = document.getElementById('spRandom');
  if (rnd) rnd.setAttribute('aria-pressed', String(_spDraftRandom));
  const sw = document.getElementById('spSw');
  if (sw) sw.textContent = _spDraftRandom ? 'ON' : 'OFF';
  const sbtn = document.getElementById('spSearchBtn');
  if (sbtn) sbtn.setAttribute('aria-pressed', String(_spSearchOpen));
  if (sbtn) sbtn.classList.toggle('on', _spSearchOpen);
  sidePanel.classList.toggle('search-open', _spSearchOpen);
  syncSbSort();
  const ord = document.getElementById('spOrder');
  if (ord) {
    ord.classList.toggle('desc', _sbDir === 'desc');
    const s = t(_sbDir === 'desc' ? 'picker.orderDesc' : 'picker.orderAsc');
    ord.title = s;
    ord.setAttribute('aria-label', s);
  }
  const ok = document.getElementById('spOk');
  if (ok) ok.disabled = !_spDraftRandom && n === 0 && readDuty().length === 0;
}

function toggleSidebar(force) {
  const wasOpen = sidePanel.classList.contains('open');
  const open = typeof force === 'boolean' ? force : !wasOpen;
  const trigger = open ? (_lastClickTarget || (document.activeElement && document.activeElement !== document.body ? document.activeElement : null) || btnStudents) : null;
  if (open && !wasOpen) {
    // 開啟＝從已儲存的值日生複製一份草稿；搜尋列收起、文字清空
    _spDraft = new Set(readDuty());
    _spDraftRandom = dutyRandomOn();
    _spSearchOpen = false;
    sbSearch.value = '';
    closeSpSubs();
    if (typeof settingsPanel !== 'undefined' && settingsPanel.classList.contains('open')) toggleSettingsPanel(false);
    if (typeof exportPanel !== 'undefined' && exportPanel.classList.contains('open')) closeExportPanel();
    if (typeof infoPanel !== 'undefined' && infoPanel?.classList.contains('open')) toggleInfoPanel(false);
  }
  if (!open && wasOpen) { _spDraft = null; closeSpSubs(); }      // 關閉＝丟棄草稿（取消語意）
  sidePanel.classList.toggle('open', open);
  if (open) modalOpened(sidePanel, trigger || btnStudents);
  else if (wasOpen) modalClosed(sidePanel);
  btnStudents.classList.toggle('is-open', open);
  // 圖示切換由 CSS 做（#btnStudents.is-open 顯示 .ico-close、隱藏 .ico-menu）
  // （原本的 --ico PNG mask 已移除）
  if (open) renderSidebar();
}

// 只更新卡片的選取狀態（不重建整格：284 張卡重排會讓捲動位置、滑鼠懸停與圖片快取跳動）
function syncCardSelection() {
  if (!sbList) return;
  const order = _spDraft ? [..._spDraft] : [];
  for (const card of sbList.querySelectorAll('.sp-card')) {
    const num = order.indexOf(card.dataset.key);
    card.classList.toggle('sel', num >= 0);
    card.classList.toggle('rand', _spDraftRandom);
    card.setAttribute('aria-selected', num >= 0 ? 'true' : 'false');
    let n = card.querySelector('.sp-num');
    if (num >= 0) {
      if (!n) { n = document.createElement('span'); n.className = 'sp-num'; card.appendChild(n); }
      n.textContent = String(num + 1);
    } else if (n) n.remove();
  }
  syncDutyUI();
}

// 點卡片：勾選／取消勾選（號碼依選取順序重編）；滿 10 名時不再加入；明確點選＝離開全部隨機
function spToggleCard(key) {
  if (_spDraft === null) return;
  if (_spDraftRandom) _spDraftRandom = false;
  if (_spDraft.has(key)) _spDraft.delete(key);
  else if (_spDraft.size >= DUTY_MAX) { showToast(t('picker.maxReached')); return; }
  else _spDraft.add(key);
  // 2026-12-25：已選擇優先（核取方塊）的順序隨勾選變動 → 重建清單（renderSidebar 會保留捲動位置）；其餘排序只更新選取樣式
  if (_sbSelFirst) renderSidebar();
  else syncCardSelection();
}

// 「確認」：草稿寫回。隨機開啟時換一位隨機值日生；有選取且目前大廳不在集合裡時切到第一位
function spConfirm() {
  const ok = document.getElementById('spOk');
  if (!ok || ok.disabled) return;
  const random = _spDraftRandom;
  const list = _spDraft ? [..._spDraft].filter(k => ORDER.includes(k)) : [];
  writeDuty(list);
  try { localStorage.setItem(DUTY_RAND_KEY, random ? '1' : '0'); } catch {}
  toggleSidebar(false);
  syncLobbyArrows();
  if (exporting || !ORDER.length) return;
  const all = ORDER.filter(k => !isHiddenLobbyKey(k) && !lobbyGroupInfo(k).isDup);
  let target = null;
  if (random) {
    const pool = all.filter(k => k !== currentLobby);
    if (pool.length) target = pool[Math.floor(Math.random() * pool.length)];
  } else if (list.length && !list.includes(currentLobby)) {
    target = list[0];
  }
  if (target) fadeIn().then(() => loadLobby(target));
}

// 左右緣箭頭只在「有 2 位以上值日生」或「全部隨機」時出現
function syncLobbyArrows() {
  const el = document.getElementById('lobbyArrows');
  if (el) el.hidden = !(dutyRandomOn() || readDuty().length >= 2);
}

// ── 附屬彈窗：「?」說明（多頁輪播）與「顯示設定」（排序／篩選）──
// 第 1 頁兩句是遊戲說明原文（S02 026_026_help_open_png.png：「可點選學生使其成為出現在大廳的值日生」
// 「最多可選擇10名值日生」）；其餘頁是 Player 自己的操作說明。
const SP_HELP_KEYS = [['picker.help1a', 'picker.help1b'], ['picker.help2a'], ['picker.help3a'], ['picker.help4a']];
let _spHelpPage = 0;
function renderSpHelp() {
  const pages = document.getElementById('spHelpPages'), dots = document.getElementById('spHelpDots');
  if (!pages || !dots) return;
  const i = Math.min(_spHelpPage, SP_HELP_KEYS.length - 1);
  pages.textContent = '';
  dots.textContent = '';
  const page = document.createElement('div');
  page.className = 'sp-helppage';
  for (const k of SP_HELP_KEYS[i]) {
    const p = document.createElement('p');
    p.textContent = t(k);
    page.appendChild(p);
  }
  pages.appendChild(page);
  for (let j = 0; j < SP_HELP_KEYS.length; j++) {
    const d = document.createElement('i');
    if (j === i) d.className = 'on';
    dots.appendChild(d);
  }
  const prev = document.getElementById('spHelpPrev'), next = document.getElementById('spHelpNext');
  if (prev) prev.disabled = i === 0;
  if (next) next.disabled = i === SP_HELP_KEYS.length - 1;
}
function setSpSub(id, open) {
  const el = document.getElementById(id);
  if (!el) return;
  const was = el.classList.contains('open');
  el.classList.toggle('open', open);
  if (open) modalOpened(el, _lastClickTarget || document.activeElement);
  else if (was) modalClosed(el);
}
function closeSpSubs() { setSpSub('spHelpPop', false); setSpSub('spFilterPop', false); }
function anySpSubOpen() {
  return document.getElementById('spHelpPop')?.classList.contains('open')
    || document.getElementById('spFilterPop')?.classList.contains('open');
}

// 「顯示設定」也走草稿：左分頁（篩選／排序）＋右清單；確認才套用，全部重置只改草稿
let _spFTab = 'filter';
let _spFDraft = null;
function syncSpFilterUI() {
  if (!_spFDraft) return;
  document.getElementById('spTabFilter')?.classList.toggle('on', _spFTab === 'filter');
  document.getElementById('spTabSort')?.classList.toggle('on', _spFTab === 'sort');
  document.getElementById('spSecFilter')?.classList.toggle('on', _spFTab === 'filter');
  document.getElementById('spSecSort')?.classList.toggle('on', _spFTab === 'sort');
  const jp = document.getElementById('spFJpOnly');
  if (jp) jp.checked = _spFDraft.jpOnly;
  for (const [id, v] of [['spSortName', 'name'], ['spSortTop', 'top']]) {
    const el = document.getElementById(id);
    if (el) el.checked = _spFDraft.sort === v;
  }
  const sf = document.getElementById('spSelFirst');
  if (sf) sf.checked = !!_spFDraft.selFirst;
}
function openSpFilter() {
  _spFDraft = { sort: _sbSort, jpOnly: settingsPref('ba_jpOnly', true), selFirst: _sbSelFirst };
  syncSpFilterUI();
  setSpSub('spFilterPop', true);
}
function spFilterConfirm() {
  if (!_spFDraft) return;
  _sbSort = _spFDraft.sort === 'top' ? 'top' : 'name';
  _sbSelFirst = !!_spFDraft.selFirst;
  try { localStorage.setItem('ba_sbSort', _sbSort); } catch {}
  try { localStorage.setItem('ba_sbSelFirst', _sbSelFirst ? '1' : '0'); } catch {}
  try { localStorage.setItem('ba_jpOnly', _spFDraft.jpOnly ? '1' : '0'); } catch {}
  const ck = document.getElementById('setJpOnlyCk');
  if (ck) ck.checked = _spFDraft.jpOnly;
  _spFDraft = null;
  setSpSub('spFilterPop', false);
  if (sidePanel.classList.contains('open')) renderSidebar();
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
uniform float uHue;        // ColorAdjustments.hueShift（度；idle 值＝deg×w_static，ch0325 −86）
uniform vec4 uPanini;
// GCL fix M6：URP LensDistortion。uLens=(intensity,cx,cy,sx) uLens2=(sy,override,0,0)。
// override=0 時整件跳過（等價 uLens=(0,0.5,0.5,1)）。ch0123_home intensity=-0.5。
uniform vec4 uLens;
uniform vec2 uLens2;
const float MIDGRAY = 0.4135884;
// HSV 轉換（標準式；語意來源＝LutBuilderHdr.shader 的 RgbToHsv→hue shift→HsvToRgb）
vec3 rgb2hsv(vec3 c) {
  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  float e = 1.0e-10;
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
}
vec3 hsv2rgb(vec3 c) {
  vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}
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
// URP LensDistortionDistort（LensDistortion.shader）：p=center-0.5；
// r2=dot(p,p)；factor=1+intensity*r2；uv=p*factor*(scale?xMult:1,yMult)+0.5。
// 負 intensity（-0.5＝ch0123_home）→ r2 越大 factor 越小 → barrel 收縮。
vec2 lensDistortUv(vec2 uv) {
  if (uLens2.y < 0.5) return uv;
  vec2 p = vec2(uLens.y, uLens.z) - 0.5;
  float r2 = dot(uv - 0.5 - p, uv - 0.5 - p);
  float factor = 1.0 + uLens.x * r2;
  vec2 sc = vec2(uLens.w, uLens2.x);
  return (uv - 0.5) * factor * sc + 0.5;
}
vec3 sampleWarp(vec2 tcoord) {
  vec2 k = uOutputFrame.zw * uInputSize.zw;
  vec2 uv = tcoord / k;
  uv = lensDistortUv(uv);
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
  // Hue shift（LutBuilderHdr 鐵譜 126-128：hsv.x += _HueSatCon.x（=deg/360）後 wrap；
  // 無 HueVsHue 曲線 ⇒ offset=0。URP 序＝LGG 之後、saturation 之前）
  if (uHue != 0.0) {
    vec3 hsv = rgb2hsv(max(lin, vec3(0.0)));
    hsv.x = fract(hsv.x + uHue / 360.0);
    lin = hsv2rgb(hsv);
  }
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
  // UI 2.6（S01-F1 等）：PixiJS v8 Container.name 已淘汰（會吐一則只有堆疊、無本文的 deprecation warning）→ 改用 label
  if (!postWrap) { postWrap = new Container(); postWrap.label = 'postWrap'; app.stage.addChild(postWrap); }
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
      uHue: { value: 0, type: 'f32' },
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
      // GCL fix M6：LensDistortion（ch0123_home）。初始 override=0＝不作用。
      uLens: { value: [0, 0.5, 0.5, 1], type: 'vec4<f32>' },
      uLens2: { value: [1, 0], type: 'vec2<f32>' },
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
// （LGG gain/gamma、panini active、CA intensity）。2026-10-25 當時與 legacy
// lobby_post_config 零重疊；後續 cfg 補值後實際重疊 84 廳（gain）／29 廳（gamma），
// 所以現在一律走 resolveLGG 單一來源，不再相乘。
const POST_COMPONENTS = {};
// lobby_post_slots.json（工單 4c 步驟 2 產物，scripts/build_post_slots.py 壓縮）：
// 只收 base weight≠1（4 廳）、_C 靜態權重（11 廳）、PPV_D 掛 null（1 廳）。
const POST_SLOTS = {};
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
// 2026-12-22（使用者裁決）：濾鏡全部套用遊戲值，只留點擊開關——移除 UI 2.5m 的
// 使用者倍率（POST_USER／ba_post_user）與滑桿草稿預覽；舊設定殘留不再生效。
try { localStorage.removeItem('ba_post_user'); } catch {}
// 2027-01-02（使用者裁示）：彩奈的大廳（首頁工作頁 Arona_home，含夜間變體）不要、也不可以開濾鏡。
// 後製資料表（lobby_post_config／lobby_post_components）本來就沒有這廳，baPostCfgFor 回 null；
// 但全域開關為開時，syncFlashFilters 仍會把上一個大廳留下的 baPostFilter（uOn=1、殘留的
// 色散／panini／LGG uniforms）掛上舞臺——工作頁因此被套到別廳的後製。這裡把「是否套用」
// 改成依大廳判定：這廳一律不套用（postWrap 包裹、ticker ensurePostWrap、白閃曝光路徑、
// ?POST=1／__filter.on 都無效），設定頁的勾選在這廳停用；其他大廳行為不變。
const POST_DISABLED_LOBBIES = new Set(['arona_home', 'arona_home_night']);
function postDisabledFor(lobby) { return POST_DISABLED_LOBBIES.has(String(lobby || '').toLowerCase()); }
function postOnFor(lobby) { return baPostOn && !postDisabledFor(lobby); }
// 設定頁「濾鏡效果」勾選：在停用濾鏡的大廳顯示為未勾選並停用、附提示；全域偏好 baPostOn
// 本身不動（換到其他大廳仍照偏好生效）。
function syncPostToggleUI() {
  const ck = setPostCk || document.getElementById('setPostCk');
  if (!ck) return;
  const blocked = postDisabledFor(currentLobby);
  ck.disabled = blocked;
  ck.checked = baPostOn && !blocked;
  const hint = document.getElementById('setPostCkHint');
  if (hint) hint.hidden = !blocked;
  const label = ck.closest('label');
  if (label) label.classList.toggle('ck-disabled', blocked);
}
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
// __extractParticles()：把粒子層單獨渲染到 RT 後讀像素（診斷用）。
// 這是「正常路徑的 DSFX mesh 到底有沒有畫出來」最直接的自證：
// 粒子層不含角色/場景，非零像素＝粒子層真的輸出。
window.__extractParticles = () => {
  if (!particleLayer || !app.renderer?.extract) return null;
  try {
    const out = app.renderer.extract.pixels(particleLayer);
    const px = out.pixels || out;
    const w = out.width || app.renderer.width, h = out.height || app.renderer.height;
    let max = 0, sum = 0, bright = 0;
    for (let i = 0; i < px.length; i += 4) {
      const l = (px[i] + px[i + 1] + px[i + 2]) / 3;
      if (l > max) max = l;
      if (l > 2) bright++;
      sum += l;
    }
    return { w, h, max: Math.round(max), mean: +(sum / (px.length / 4)).toFixed(3), bright };
  } catch (e) { return { error: String(e?.message || e) }; }
};
// __grabStats(x,y,w,h)：任意矩形讀回統計（診斷用；readPixels 不需 preserveDrawingBuffer）。
// 座標同 __particleDebug（stage px、y 向下）。max/mean 為 RGB 平均亮度。
window.__grabStats = (x, y, w, h) => {
  const gl2 = app.canvas.getContext('webgl2');
  if (!gl2) return null;
  app.render();
  const pw = gl2.drawingBufferWidth, ph = gl2.drawingBufferHeight;
  const x0 = Math.max(0, Math.min(pw - 1, x | 0));
  const y0 = Math.max(0, Math.min(ph - 1, y | 0));
  const ww = Math.max(1, Math.min(w | 0, pw - x0));
  const hh = Math.max(1, Math.min(h | 0, ph - y0));
  const px = new Uint8Array(ww * hh * 4);
  gl2.readPixels(x0, ph - y0 - hh, ww, hh, gl2.RGBA, gl2.UNSIGNED_BYTE, px);
  let max = 0, sum = 0, bright = 0;
  for (let i = 0; i < px.length; i += 4) {
    const l = (px[i] + px[i + 1] + px[i + 2]) / 3;
    if (l > max) max = l;
    if (l > 25) bright++;
    sum += l;
  }
  return { x: x0, y: y0, w: ww, h: hh, max: Math.round(max), mean: +(sum / (ww * hh)).toFixed(2), bright };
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
// ---- Volume.weight（工單 4c 步驟 2）----
// 資料：assets/data/lobby_post_slots.json。URP 的多 Volume 混合是「按 weight
// 朝各 Volume 的值 lerp」，不是相乘、不是相加——本節把 base 權重與 _C 靜態
// 貢獻換算成有效 cfg；timeline 動畫的 _C 曝光走 flash/intro 路徑（見
// whiteFlashExpGain）。
const postSlotsFor = (lobby) => {
  const key = (lobby || '').toLowerCase();
  if (POST_SLOTS[key]) return POST_SLOTS[key];
  let b = key;
  for (;;) {
    let next = null;
    for (const suf of ['_gl', '_home', '_teen', '_multi']) {
      if (b.endsWith(suf) && b.length > suf.length) { next = b.slice(0, -suf.length); break; }
    }
    if (!next) return null;
    if (POST_SLOTS[next]) return POST_SLOTS[next];
    b = next;
  }
};
// 線性內插取樣（volume_weights 的 keys 是已取樣的 [t, weight]，不是 cubic）。
function weightAtKeys(keys, t) {
  if (!keys || !keys.length) return 0;
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (t <= b[0]) {
      const dt = b[0] - a[0];
      return dt <= 1e-9 ? b[1] : a[1] + (b[1] - a[1]) * (t - a[0]) / dt;
    }
  }
  return keys[keys.length - 1][1];
}
// URP ColorUtils.PrepareLiftGammaGain（core 2021.3）：components 存的是 profile
// 原值，要先換成乘數。2026-11-19 欄位×值域帳本 SEMANTIC_DIFF 翻案：該表已存完整
// vec4（lobby_post_components.json），w 通道依 ColorUtils.cs:157/166 併入 xyz——
// gain/gamma 都是 w+=1 後 xyz = v − lum + w。舊 3 分量輸入 w=0 → 輸出與舊行為
// 完全一致（tests/post_lgg_w_probe.mjs 驗 parity）；cfg.g 廳不受影響（單一來源優先）。
// lift（ColorUtils.cs:137-146）：G2L(v)×0.15 − lumLift + w；cfg.l 已實證同慣例
// （ch0058_home/ch0082_home 逐值吻合）——components 路徑的 lift 用同一支處理。
function prepareLGG(raw, kind) {
  const G2L = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const LUM = (v) => v[0] * 0.2126729 + v[1] * 0.7151522 + v[2] * 0.072175;
  const w4 = raw.length > 3 ? raw[3] : 0;
  const t = [raw[0], raw[1], raw[2]].map((v) => G2L(v) * (kind === 'lift' ? 0.15 : 0.8));
  const lum = LUM(t);
  if (kind === 'lift') return t.map((v) => v - lum + w4);
  const ww = 1 + w4;
  return kind === 'gamma'
    ? t.map((v) => 1 / Math.max(v - lum + ww, 1e-3))
    : t.map((v) => v - lum + ww);
}
// LGG 單一來源：cfg.g/gm 已是 PrepareLiftGammaGain 乘數（248/248 驗證過），
// 有它就不要再乘 components（雙套最壞 −17%）；只有 8 廳是 components 獨有。
// 2026-11-19：components 三通道全部 gate m_OverrideState（URP 語意＝override=0
// 的參數不參與堆疊、用預設值）——帳本翻案兩個既有錯誤：①12 廳 gain ov=0 卻被
// 套用（azusa/ch0080/ch0141…）②50 廳 lift ov=1 卻被丟掉（lift=[0,0,0]）。
// lg.gain/lift/gamma 是 5 元素 [x,y,z,w,override]。
function resolveLGG(cfg, pc) {
  const lg = pc?.lg;
  const gain = cfg?.g ? cfg.g.slice()
    : (lg && lg.gain?.[4] ? prepareLGG(lg.gain, 'gain') : [1, 1, 1]);
  const gam = cfg?.gm ? cfg.gm.slice()
    : (lg && lg.gamma?.[4] ? prepareLGG(lg.gamma, 'gamma') : [1, 1, 1]);
  const lift = cfg?.l ? cfg.l.slice()
    : (lg && lg.lift?.[4] ? prepareLGG(lg.lift, 'lift') : [0, 0, 0]);
  return { gain, gam, lift };
}
// 把 cfg 換成「含 Volume.weight 的有效值」。只影響 slots 列出的廳，其餘原樣。
function effectivePostCfg(lobby, cfg) {
  if (!cfg) return cfg;
  const s = postSlotsFor(lobby);
  const out = Object.assign({}, cfg);
  const lg = resolveLGG(cfg, postComponentsFor(lobby));
  out.g = lg.gain; out.gm = lg.gam; out.l = lg.lift;
  if (cfg.cf) out.cf = cfg.cf.slice();
  if (cfg.p) out.p = cfg.p.slice();
  const wB = s && typeof s.baseW === 'number' ? s.baseW : 1;
  if (wB !== 1) {
    // base weight：曝光在 EV 空間乘 w，其餘朝中性值（1／0）收斂。
    if (out.e != null) out.e = Math.pow(2, Math.log2(out.e) * wB);
    if (out.c != null) out.c = 1 + (out.c - 1) * wB;
    if (out.s != null) out.s = 1 + (out.s - 1) * wB;
    if (out.ch != null) out.ch *= wB;
    out.g = out.g.map((v) => 1 + (v - 1) * wB);
    out.gm = out.gm.map((v) => 1 + (v - 1) * wB);
    out.l = out.l.map((v) => v * wB);
    if (out.cf) out.cf = out.cf.map((v) => 1 + (v - 1) * wB);
    // panini：p=[distance, cropToFit]。weight 只縮 distance；crop 是混合係數，不能乘。
    if (out.p) out.p = [out.p[0] * wB, out.p.length > 1 ? out.p[1] : 1];
  }
  const c = s && s.C;
  // _C 靜態貢獻（2026-11-17 修，資料＝poststack.json＋volume_weights.json）：
  //  * base profile 0/277 廳帶 postExposure override ⇒ cfg.e>1.5 的 258 廳全是
  //    「_C 抽取洩漏」。舊版 `!c.keys` guard 讓有曲線的廳整塊跳過 ⇒
  //    faithful/chain 的 uExp=45.25 全白、非曲線 w>0 的廳也吃全值。
  //  * 正解＝URP idle 真值：weight 是單一值（timeline 未播放＝序列化靜態值），
  //    有效曝光 = 2^(eEV×w)。有 eEV 的廳完全取代 cfg.e；w=0 ⇒ 中性 1（洩漏殺掉）。
  //  * 7 廳（ako/aru/ch0101/hina/koharu/shizuko/tsubaki）曲線＋靜態 w>0：
  //    idle 套靜態貢獻（舊版漏掉）；intro 曲線由 whiteFlashExpGain 以比值接手。
  //  * hoshino（eOnly）維持中性 1。
  if (c) {
    const w = Math.min(Math.max(typeof c.w === 'number' ? c.w : 0, 0), 1);
    if (c.eEV != null) out.e = Math.pow(2, c.eEV * w);
    else if (c.eOnly) out.e = 1;
    // cfg 的 s/c/cf 在抽取時忽略 weight＝已是 _C 全值 → 換成加權值；
    // 若 cfg 值不是 _C 全值（base 自己也有 override），才從 cfg 值 lerp。
    const blend = (cur, full) => {
      if (cur == null || Math.abs(cur - full) < 1e-6) return 1 + (full - 1) * w;
      return cur + (full - cur) * w;
    };
    if (c.sat != null) out.s = blend(out.s, 1 + c.sat * 0.01);
    if (c.con != null) out.c = blend(out.c, 1 + c.con * 0.01);
    if (c.cf) {
      out.cf = (out.cf || [1, 1, 1]).map((v, i) => {
        const full = c.cf[i];
        return Math.abs(v - full) < 1e-6 ? 1 + (full - 1) * w : v + (full - v) * w;
      });
    }
    // hueShift（ch0325 −86°）：idle 值＝deg×w_static（URP _HueSatCon.x＝deg/360）
    if (c.hue != null) out.hue = c.hue * w;
  }
  // 2026-12-22：濾鏡只留開關、全部套用遊戲原值（不再乘使用者倍率）。
  return out;
}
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
  const onNow = postOnFor(lobby);   // 停用濾鏡的大廳（彩奈大廳）：全域開關為開也不套用
  const cfg = onNow ? effectivePostCfg(lobby, baPostCfgFor(lobby)) : null;
  // 停用濾鏡的大廳連 postWrap 都不建、不搬（既有物件留在 stage；空的 wrapper 雖無作用，
  // 但會讓之後 app.stage.setChildIndex 的層序判斷失準）。
  const w = postDisabledFor(lobby) ? postWrap : ensurePostWrap();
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
  u.uHue = HDR_POST.on ? 0 : (cfg.hue || 0);   // hueShift（ch0325 −86°；chain 的 encode 鏈未接）
  u.uChroma = cfg.ch ?? 0;
  u.uGain = HDR_POST.on ? [1, 1, 1] : (cfg.g || [1, 1, 1]);
  u.uLift = HDR_POST.on ? [0, 0, 0] : (cfg.l || [0, 0, 0]);
  u.uGam = HDR_POST.on ? [1, 1, 1] : (cfg.gm || [1, 1, 1]);
  u.uCF = HDR_POST.on ? [1, 1, 1] : (cfg.cf || [1, 1, 1]);
  u.uPanini = postPaniniParams(cfg);
  {
    const pc = postComponentsFor(lobby);
    if (pc?.panini && !pc.panini.active) u.uPanini = postPaniniParams({});   // d=0＝線性投影恆等（xy 仍需視口半徑）
    // GCL fix M6：LensDistortion（URP），由 postComponentsFor(lobby).lens 填入。
    // scale=0 時 x/y multiplier 都被忽略（URP 語意）；此處 scale 始終 1→用 sx/sy。
    const lens = pc?.lens;
    if (lens && lens.intensity_ov) {
      u.uLens = [lens.intensity, lens.cx, lens.cy, lens.scale ? lens.sx : 1];
      u.uLens2 = [lens.scale ? lens.sy : 1, 1];
    } else {
      u.uLens = [0, 0.5, 0.5, 1]; u.uLens2 = [1, 0];
    }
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
  // Hue shift（與 POST_FRAG 同步：HSV h += deg/360 後 wrap；LGG 後 sat 前）
  if (cfg.hue) {
    const rgb2hsv = (c) => {
      const [r, g, b] = c;
      const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
      let h = 0;
      if (d > 0) {
        if (max === r) h = ((g - b) / d) % 6;
        else if (max === g) h = (b - r) / d + 2;
        else h = (r - g) / d + 4;
        h /= 6;
        if (h < 0) h += 1;
      }
      return [h, max === 0 ? 0 : d / max, max];
    };
    const hsv2rgb = (h) => {
      const [H, S, V] = h;
      const i = Math.floor(H * 6), f = H * 6 - i;
      const p = V * (1 - S), q = V * (1 - f * S), t = V * (1 - (1 - f) * S);
      const m = i % 6;
      return [[V, t, p], [q, V, p], [p, V, t], [p, q, V], [t, p, V], [V, p, q]][m];
    };
    const hsv = rgb2hsv(lin.map(v => Math.max(v, 0)));
    hsv[0] = ((hsv[0] + cfg.hue / 360) % 1 + 1) % 1;
    lin = hsv2rgb(hsv);
  }
  const luma = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  const sat = cfg.s ?? 1;
  lin = lin.map(v => luma + sat * (v - luma));
  return lin.map(v => Math.round(L2G(Math.min(Math.max(v, 0), 1)) * 255));
}

function selectLobby(key) {
  if (exporting) return;
  wpSwitchTok++;   // 取消進行中的日夜重建流程，避免舊 spine 覆蓋新廳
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
      const obj = Spine.from({ skeleton: skel, atlas, darkTint: DARK_TINT_MODE });
      obj.__baLobby = currentLobby;   // 工單14 F1/F2/F3：頁家族查表（fuuka Scene 等場景 spine 也分流）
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

// Assets 快取裡的 atlas 必須是「活的」才能拿來建 spine：拆廳會銷毀上一輪的頁貼圖
// （destroyTextures），若 Assets 的快取項目沒被清掉（unload 的鍵沒對上載入鍵），下次
// Spine.from 重建的 SkeletonData 就沿用它——每個 attachment 都指向已銷毀的貼圖，渲染
// 第一個可見 slot 就拋例外，連帶殺死 app ticker 與開場時鐘（畫面永久停在白閃）。
// 這裡在建立 spine 前驗活：任一頁或 region 的貼圖已死，就用「載入時的同一個 URL 字串」
// 硬卸載（這樣鍵一定對得上）再重新載入。修正前的實測：打包版重訪 plain 模式廳必中，
// v2 廳只因為 HDR 烘焙會整本換掉頁貼圖才被順帶救回（2026-12-20）。
async function ensureLiveAtlas(atlasUrl) {
  if (!atlasUrl) return;
  const atlas = Assets.get(atlasUrl);
  if (!atlas || !atlas.pages?.length) return;
  const dead = (t) => !t || t.destroyed === true || t._source === null || t.source?.destroyed === true;
  if (!atlas.pages.some((p) => dead(p.texture)) && !(atlas.regions || []).some((r) => dead(r.texture))) return;
  log(`[lobby] atlas 快取是舊的（頁貼圖已銷毀），強制重載：${atlasUrl}`);
  try { await Assets.unload(atlasUrl); } catch {}
  await Assets.load(atlasUrl);
}

// 切換 lobby 時卸載上一隻的 assets（含 scene），避免 texture 記憶體無限累積
function unloadLobbyAssets(lobbyName) {
  if (!lobbyName) return;
  const entry = LOBBY_INDEX[lobbyName];
  if (!entry || typeof entry !== 'object') return;
  const urls = [];
  // 載入端用 index 的原始相對路徑（「./X.skel」）呼叫 Assets.load；Pixi Loader.load／unload 都以
  // path.toAbsolute(url) 當快取鍵——打包版 URL 帶協議（app://…）時原樣當鍵、不會消掉「./」，
  // 所以只卸載去掉「./」的寫法會找不到快取項目，變成無聲的 no-op（dev／網頁版是相對路徑，
  // join() 會正規化、兩種寫法同鍵，因此只在打包版出事：重訪 plain 模式廳時沿用舊 atlas 的
  // 已銷毀頁貼圖，渲染第一幀就拋例外、殺死 app ticker）。所以載入端的兩種寫法都要卸載（2026-12-20）。
  const push = (rel, base) => {
    if (!rel) return;
    const stripped = rel.replace(/^\.\//, '');
    urls.push(assetUrl(base + stripped));
    // 只有「以原始寫法經 Assets.load 載入」的項目（skel／atlas）才會以這個寫法進快取；頁貼圖是
    // atlas 解析器用正規化後的 URL 載入的，原始寫法從未進快取——對它呼 unload 只會多一梆
    // 「Asset id … was not found in the Cache」警告。
    if (stripped !== rel && typeof Assets.cache?.has === 'function' && Assets.cache.has(assetUrl(base + rel))) {
      urls.push(assetUrl(base + rel));
    }
  };
  const charBase = `assets/spine/${lobbyName}/`;
  // 頁貼圖是 atlas 解析器「相對於 atlas 檔所在目錄」載入的（pixi-spine atlasLoader：basePath + pageName）。
  // 多數廳的 atlas 在 lobby 目錄頂層（「./X.atlas」），但 8 廳是巢狀（「Aru_home/Aru_home.atlas」→ 頁在
  // assets/spine/Aru_home/Aru_home/Aru_home.png）：頁 URL 必須跟著 atlas 的目錄走，否則 unload 找錯 URL、
  // 頁貼圖永遠留在快取（2026-12-21 五廳修復時一併補）。
  const dirOf = (rel) => { const s = String(rel || '').replace(/\\/g, '/'); const i = s.lastIndexOf('/'); return i >= 0 ? s.slice(0, i + 1).replace(/^\.\//, '') : ''; };
  push(entry.skel, charBase);
  push(entry.atlas, charBase);
  const pageBase = charBase + dirOf(entry.atlas);
  for (const p of entry.png || []) push(p, pageBase);
  if (entry.scene) {
    const sceneBase = `assets/scene/${lobbyName}/`;
    push(entry.scene.skel, sceneBase);
    push(entry.scene.atlas, sceneBase);
    const sPageBase = sceneBase + dirOf(entry.scene.atlas);
    for (const p of entry.scene.png || []) push(p, sPageBase);
  }
  if (entry.bg) {
    const bgBase = `assets/scene/${lobbyName}/`;
    push(entry.bg.skel, bgBase);
    push(entry.bg.atlas, bgBase);
    const bPageBase = bgBase + dirOf(entry.bg.atlas);
    for (const p of entry.bg.png || []) push(p, bPageBase);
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
// 2026-12-22：首次統計詢問＝頁面內非模態提示卡（#statsPrompt），取代 #appConfirm 模態
// （使用者：「請也改成我們網頁自己呈現，而不是第二個視窗」）。
let _statsPromptResolve = null;
function closeStatsPrompt(join) {
  const el = document.getElementById('statsPrompt');
  if (el) { el.classList.remove('show'); el.hidden = true; }
  if (join === true) statsSetOptIn(true);
  else if (join === false) statsSetOptIn(false);
  if (setStatsCk) setStatsCk.checked = statsEnabled();
  const r = _statsPromptResolve; _statsPromptResolve = null;
  if (r) r(join === true);
}
function showStatsPrompt() {
  const el = document.getElementById('statsPrompt');
  if (!el) return Promise.resolve(false);
  el.hidden = false;
  el.classList.add('show');
  return new Promise((resolve) => { _statsPromptResolve = resolve; });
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
  // UI 2.5n（P13）：沒有經過 fadeIn 的入口（開機首載／桌布重試／webglcontext 重載）也要走 Now Loading
  if (!fadeEl.classList.contains('on')) showNowLoading();
  hideErr();   // 新載入嘗試清除舊錯誤列（桌布重試成功後不殘留）
  // 2026-12-25（使用者要求）：Now Loading Tip 卡上的「正在忙的項目＋進度」。
  // 先顯示「載入大廳＋檢查資源」，下載（ensureLobbyAssets）與各載入階段再更新。
  const ldRec = (typeof studentForLobby === 'function') ? studentForLobby(name) : null;
  const busyName = (typeof studentDisplay === 'function' ? studentDisplay(ldRec) : null) || lobbyDisplayLabel(name);
  nlBusySet(t('nlBusy.loadLobby', { name: busyName }), 0, t('nlBusy.check'));
  // 逐廳渲染模式（十/十一輪裁定，十二輪起為預設）：T3（無光層）或有 LGG 覆寫 →
  // plain（gamma 合成＝viewer 語義）；其餘（T1/T2 無 LGG）→ v2（線性合成）。
  // 用戶裁定錨點：T3→plain；Hanako/CH0070→v2；CH0230/CH0284→plain。
  // URL mode=v2|plain 可強制覆寫（舊全庫 v2 行為＝mode=v2）。
  await Promise.all([loadLightTier(), loadModeOverride(), loadPageFamily(),
    initSpineNoise(app, assetUrl('assets/'))]);   // 工單18 T9：noise 表＋noise 貼圖＋ticker（冪等；失敗自動退回靜態）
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
  const busyLoad = (pct, detail) => { if (alive()) nlBusySet(t('nlBusy.loadLobby', { name: busyName }), pct, detail); };
  busyLoad(5, t('nlBusy.check'));
  stopPreview();   // 切 lobby：停掉單句試播（音訊＋氣泡＋busy 一併收）
  clearTimeout(sceneStabTimer);
  const oldLobby = currentLobby;
  let oldTextures = new Set();
  if (spine) {
    wpDestroyStandee();         // 先拆 workpage 站立立繪（其為 spine child，卸載 Assets/Cache 與貼圖）
    oldTextures = collectTextures(spine);
    spine.state.clearListeners?.();
    teardownLobbyParticles();   // 粒子層是 spine child，先拆 ticker/層再 destroy
    teardownLobbyExtraMesh();   // 工單14 F5：extra mesh 層（stage 頂層，同步拆）
    teardownBackdropBlur();     // 逐廳背景模糊疊層（掛在 bg 父容器，先於 bg destroy 拆除）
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
  wpReset();             // 2026-12-26：彩奈的大廳（workpage）狀態機／對話／語音全部收掉
  stopBaseRandom();      // 換廳：取消上一個 lobby 的 BaseRandom 排程
  resetWhiteFlash();
  stopLobbySfx();            // 換廳：上一廳的 SFX／環境音全停（音訊三鏈）
  stopLobbyAmbient();
  tlAudioCues = null;
  skArmed = [];
  state.busy = null;
  state.blockInteractionOnPlay = false;
  state.blockList = [];
  state.introBlock = false;
  try { if (infoPanel && infoPanel.classList.contains('open')) refreshPreviewButtons(); } catch {}
  introVirtual = false;
  syncSkipBtn();
  introWindowEnd = 0;
  patting = false;
  headAnchorBone = null;

  // NIGHT-SPEC §3：Arona_home 的場景骨架依 wpVariant 切（Arona_home_night 只是骨架資源，不是廳）。
  const entry = workpageFor(name) ? (wpSpineEntry(name) || LOBBY_INDEX[name]) : LOBBY_INDEX[name];
  if (!entry) { nlBusyClear(); showErr(t('msg.notInIndex', { name })); return; }
  // 索引條目只有 scene／bg、缺本體 skel/atlas（例如 2026-11-19 以前的舊索引：Aru/Fuuka/Momoi/Wakamo/Yuzu
  // 五廳）→ 以前會把空 charAssets 丟給 Spine.from，炸出「Cannot read properties of undefined (reading 'length')」。
  // 明確說缺什麼，別讓使用者看到內部例外（2026-12-21）。
  if (!entry.skel || !entry.atlas) { nlBusyClear(); showErr(t('msg.noSpine', { name })); return; }
  // web 模式：等 Service Worker 接管頁面（首次訪問或硬重載後未接管會打網路 404）。
  if (await waitForSwController()) return;
  // 按需補齊：確保該 lobby 的資源已在本地（隨播隨下）
  if (!_assetInfo && window.ba?.checkAssets) {
    // 首訪/硬重載後 checkAssets 可能尚未完成；deep-link 直接進大廳時在此補跑一次
    try { _assetInfo = await window.ba.checkAssets({ voice: voiceLang, audioFmt: audioExt }); } catch {}
    if (!alive()) return;
  }
  if (_assetInfo?.lobbies?.[name]) {
    try { await ensureLobbyAssets(name, { busyName }); retryBgmIfSilent(); } catch (e) { console.warn('[lobby] 隨播隨下失敗', e.message); }
    if (!alive()) return;
  }
  busyLoad(10, t('nlBusy.spine'));
  loadIdleClip(entry, name);
  loadingEl.classList.add('show');
  loadingText.textContent = t('loading.load', { name: busyName });
  try {
    const spDir = workpageFor(name) ? wpSpineKey() : name;
    const charAssets = entry.skel && entry.atlas
      ? [assetUrl(`assets/spine/${spDir}/${entry.skel}`), assetUrl(`assets/spine/${spDir}/${entry.atlas}`)]
      : [];
    await Promise.all(charAssets.map(a => Assets.load(a)));
    await ensureLiveAtlas(charAssets[1]);
    busyLoad(25, t('nlBusy.spine'));
    if (!alive()) return;   // 被超車：不可再建 spine，否則蓋掉新大廳
    spine = Spine.from({ skeleton: charAssets[0], atlas: charAssets[1], darkTint: DARK_TINT_MODE });
    spine.__baLobby = name;   // 工單14 F1/F2/F3：頁家族查表依據（pageConformanceOverride）
    if (workpageFor(name)) spine.__baSpineKey = wpSpineKey();   // NIGHT-SPEC §3：標記日夜骨架資源鍵
    // 工單33 §A1（2026-11-08）：把本體 spine 的每幀 update（internalUpdate，內含
    // updateSlotObjects ⇒ waterLayer.localTransform 覆寫）從 Ticker.shared 搬進 app.ticker
    // ——先前兩條 ticker 分裂（App 未傳 sharedTicker ⇒ pixi TickerPlugin.mjs:15 預設
    // 自建；spine-pixi-v8/Spine.js:207-236 autoUpdate 掛 shared），render
    //（TickerPlugin.mjs:28，priority=LOW）與補償（particleTickerFn，LOW、後加入）都在
    // app.ticker，spine update 卻在 shared ⇒ 補償永遠晚一幀＋跨 ticker 相位抖動。
    // set ticker 存在（Spine.js:227-236）：先從舊 ticker remove internalUpdate 再 add 新的，
    // autoUpdate 語意不變；priority=預設 NORMAL ⇒ 同 tick 內先於 LOW 的 render。
    // 配套：particleTickerFn／extraMeshTickerFn 改掛 LOW+1（render 前、update 後），
    // 淨順序＝update → 補償/跟隨 → render（殘差=0，見 ~/BA-Agent-Output33/data/rulings/A1.md）。
    // 禁區未動：sceneBiasY/spine.y/fitScene（撤回案）。
    spine.ticker = app.ticker;
    fixAdditiveSlots(spine);
    busyLoad(40, t('nlBusy.hdr'));
    // hdr 烘焙必須在 addChild/開播前完成（先好再播）：異步跑到一半會讓光槽逐槽換貼圖，
    // 開場出現「怪怪的→閃一下」。頁面解碼有快取，整體遞增延遲 <0.5s。
    try { await prepareHdrLights(spine, charAssets[1]); } catch (e) { log('[hdr] prepare 失敗: ' + (e?.message || e)); }
    if (!alive()) return;
    busyLoad(55, t('nlBusy.build'));
    const sch = SCHEDULE?.lobbies?.[name];
    currentLobbyVoiceFolder = sch?.voiceFolder || null;
    voiceSkip.clear();
    for (const m of sch?.missingMedia || []) voiceSkip.add(m);
    validVoices = new Set((VOICE_INDEX[sch?.characterId] || []).map(f => f.toLowerCase().replace(/\.ogg$/, '')));
    spine.state.addListener({
      event: onAnimationEvent,
      complete: onTrackComplete,
      // SoundKeys（2026-11-17）：SpineClip 播放起點排程時間軸音效（CoPlaySoundKeys 語意）
      start: (entry) => {
        try {
          const keys = skByClip?.[String(entry?.animation?.name || '').toLowerCase()];
          if (keys?.length) skArmed.push({ entry, keys, fired: 0 });
        } catch {}
      },
    });
    armLobbySoundKeys();
    startLobbyAmbient();   // SpineBase.ambientEvent（進廳即起 loop；觸發點近似，NEEDS 目視）
    applySkeletonMix(spine, entry.skel);
    setupLipHook(spine);
    setupEyes();
    setupInteraction();
    app.stage.addChild(spine);
    initLobbyExtraMesh(name, spine, alive);   // 工單14 F5（C5）：extra mesh 層（異步、alive 守衛）
    currentLobby = name;
    syncHomeBody();            // UX-SPEC §3：body.home＝工作頁；#btnHome 僅非首頁顯示
    syncBackdropBlurConfig();   // 逐廳查 SpineBlurPanel 模糊設定（7 廳；其餘 null）
    try { localStorage.setItem('ba_lastLobby', name); } catch {}
    statsEnterLobby(name);
  } catch (e) {
    nlBusyClear();
    showErr(t('msg.loadFail', { name, err: friendlyErr(e) }));
    loadingEl.classList.remove('show');
    fadeOut();   // UI 2.5n（P13）：載入失敗不可把黑場永遠留在畫面上（#err z-index 50 > #fade 30，錯誤列看得到）
    return;
  }

  busyLoad(70, t('nlBusy.scene'));
  await loadScene(entry);
  if (!alive()) return;
  busyLoad(85, t('nlBusy.scene'));
  // Akari 為三獨立 spine（spine=本體 / bg=背景 / scene=特寫）：本體無 Start_Idle_03，
  // 故 sceneIndependent=true，由 fitScene/applyCamera 對獨立 scene 物件個別定位。
  const animNames2 = spine?.state?.data?.skeletonData?.animations?.map(a => a.name) || [];
  sceneIndependent = animNames2.includes('Start_Idle_03')
    ? false
    : !!(entry.bg) || !!(entry.scene && entry.scene.skel && entry.scene.skel !== entry.skel);
  // 圖層順序：bg 最底 → spine（本體）中 → scene（特寫）最頂（前景）。其餘 UI/對話在互動時
  // 才 addChild，自然位於最上層。
  // 注意：濾鏡生效（postOnFor）時 ticker 的 ensurePostWrap 會把 stage children 搬進 postWrap——
  // loadScene 的 await 期間必定發生（Hoshino 等有場景的大廳），bg/spine/scene 可能散在
  // 兩個容器，直接 app.stage.setChildIndex 會拋「The supplied Container must be a child
  // of the caller」。統一收進當前圖層根（postWrap 或 stage）再排序。
  const layerRoot = (postOnFor(currentLobby) && postWrap && postWrap.parent === app.stage) ? postWrap : app.stage;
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
  if (!alive()) return;
  if (workpageFor(name)) {
    await wpCreateStandee(name, wpVariant, alive);
    if (!alive()) return;
  }
  // createBackdropBlur 的真正接線點：bg 已建立且 layerRoot 排序完成。await 完成後再查一次
  // alive()——模組動態 import pixi 是非同步的，期間可能被下一次換廳超車（重複 destroy 守衛在
  // rebuildBackdropBlur 內還有一層）。疊層由模組掛到 bg 之後；spine/scene 仍在上頭。
  if (BD_BLUR_ON && activeBackdropBlur) rebuildBackdropBlur(alive);
  fitted = false;
  // frame on the Idle pose (mesh geometry only exists after a render), then play the intro
  idleClip = resolveIdleClip();
  setAnimationWithClipMix(0, idleClip, true);
  busyLoad(95, t('nlBusy.finish'));
  let frames = 0, fitDone = false;
  const runFit = () => {
    if (fitDone) return; fitDone = true;
    if (!alive()) return;
    fitScene();
    wpSwitchTokAtPlayStart = wpSwitchTok;
    playStart();
    initLobbyParticles(name);   // 大廳 Unity 粒子層（資料驅動，見 lobby_particles.json）
    log(`[layout] ${name}: scene=${!!scene} charScale=${charScale.toFixed(3)} cameraTargetY=${cameraTargetY.toFixed(0)}`);
  };
  const waitFit = () => { if (++frames < 3) requestAnimationFrame(waitFit); else runFit(); };
  requestAnimationFrame(waitFit);
  setTimeout(runFit, 1200);   // rAF 停擺保險（2026-12-28）：視窗被遮蔽時 Chromium 停 rAF → playStart／startWorkpageScene 不跑 → wpProbe().state 恆 null（探針 boot timeout 根因）；fitDone 保證只跑一次
  if (!alive()) return;   // 被超車：BGM/名稱/自動演出/fade 都留給最新一次
  setBgm(bgmForLobby(name));
  renderStudentName(name);
  if (infoPanel?.classList.contains('open')) renderInfoPanel();
  scheduleAutonomy();
  busyLoad(100, t('nlBusy.finish'));
  loadingEl.classList.remove('show');
  fadeOut();
  try { await loadPostConfig(); } catch (e) {}
  if (!alive()) return;
  applyPostGrade(name);
  syncPostToggleUI();   // 換廳後設定頁的濾鏡勾選／提示跟著大廳走（彩奈的大廳停用）
  log(`${name} 載入完成 — ${prettyName(name)}`);
  // UI 2.6（S01-F3）：首次匿名統計同意框改在淡出黑場、大廳真正顯示之後才問（原本 await 在 Now Loading 黑場上）。
  // 提示 toast（S01-F2 首次切廳入口、S08-F3 分享連結蓋過記住的大廳）排在同意框之後，避免疊在模態底下或互相搶位。
  try {
    const sharedName = _sharedLobbyHint && _sharedLobbyHint === name ? name : null;
    if (sharedName) _sharedLobbyHint = null;
    const afterPromptHints = () => {
      setTimeout(() => {
        try {
          if (!BA_DEBUG.auto && !readDuty().length && !dutyRandomOn() && !localStorage.getItem('ba_hint_switch')) {
            localStorage.setItem('ba_hint_switch', '1');
            showToast(t('hud.switchHint'));
          }
          if (sharedName) setTimeout(() => { try { showToast(t('hud.sharedLobby', { name: lobbyDisplayLabel(sharedName) })); } catch {} }, 5200);
        } catch {}
      }, 450);
    };
    if (!BA_DEBUG.auto && !statsAsked()) {
      markStatsAsked();
      setTimeout(async () => {
        try {
          await showStatsPrompt();
          if (setStatsCk) setStatsCk.checked = statsEnabled();
        } catch {}
        afterPromptHints();
      }, 280);
    } else {
      afterPromptHints();
    }
  } catch {}
}

let fadeTimer = null;
// UI 2.5n（P13）：換頁黑場＝Now Loading（淡出 0.05s；Tip 文字輪替）。body.fade-on 讓 CSS 隱藏舊 #loading 半透明層。
// 2026-12-25（使用者要求）：Tip 內容改為「載入／下載」相關提示文字（nlTip.*），不再顯示遊戲原圖
// （loading_tip_<lang>_<id>.webp 的 Tip 卡貼圖）；改走 CSS 卡框＋Tip! 標籤＋文字（比較不像遊戲，使用者接受）。
const NL_TIPS = ['nlTip.load1', 'nlTip.dl1', 'nlTip.load2', 'nlTip.dl2', 'nlTip.load3', 'nlTip.dl3', 'nlTip.load4',
  'nlTip.homeNav', 'nlTip.homePat'];   // UX-SPEC §6：首頁導覽／摸彩奈兩條提示
let _nlTipIdx = 0;
function showNowLoading() {
  const wasOn = fadeEl.classList.contains('on');
  const card = document.getElementById('nlCard');
  if (card) card.classList.remove('nl-tipimg');   // 永不顯示遊戲原圖（殘留 class 保險）
  clearTimeout(nlBusyClearTimer);
  nlBusyClear();   // 2026-12-25：新一次 Now Loading 先清掉上一輪的忙碌狀態，loadLobby 再逐段填
  const tip = document.getElementById('nlTipText');
  if (tip) { try { tip.textContent = t(NL_TIPS[_nlTipIdx++ % NL_TIPS.length]); } catch {} }
  fadeEl.classList.add('on');
  document.body.classList.add('fade-on');
  // UI 2.5r：Now Loading 事件音＝遊戲 UIRepeater 的 UIAudioPlay（audio address audio/sfx_ui/ui_loading；
  // volume 0.3、pitch 0.7、mixer Fx UI 疊 Fx Bus -2 dB）。黑場由關→開才播（對應遊戲 OnEnable 播一次）。
  if (!wasOn) { try { playUiSfx('loading', { vol: 0.3, rate: 0.7 }); } catch {} }
}
function fadeIn() {
  showNowLoading();
  syncWpTimeToggle();
  return new Promise((res) => {
    clearTimeout(fadeTimer);
    fadeTimer = setTimeout(res, 70);   // 黑場淡出 0.05s（原 720ms）
  });
}
function fadeOut() {
  fadeEl.classList.remove('on');
  document.body.classList.remove('fade-on');
  // 2026-12-25：忙碌列等黑場淡出（0.4s）後才清，期間仍看得到完成狀態；
  // 若期間又開始下一次載入（#fade.on）就不清，避免誤刪新進度。
  clearTimeout(nlBusyClearTimer);
  nlBusyClearTimer = setTimeout(() => {
    if (!fadeEl.classList.contains('on')) nlBusyClear();
  }, 450);
}

// 2026-12-25（使用者要求）：Tip 卡除教學文字外，也顯示「正在忙的項目＋進度」（下載大廳／載入大廳）。
// 由 loadLobby 各階段與 ensureLobbyAssets 的 onDownloadProgress 驅動；沒有進行中的工作時 #nlBusy hidden。
// showNowLoading 會先清空（不殘留上一輪進度），loadLobby 開始後再逐段填。
let _nlBusyPct = null;
let nlBusyClearTimer = null;
const _nlBusyLog = [];   // 除錯／探針用：每次 nlBusySet／nlBusyClear 的狀態序列（上限 200 筆）
try { window.__nlBusyLog = _nlBusyLog; } catch {}
function _nlBusyLogPush(rec) {
  try { _nlBusyLog.push(rec); if (_nlBusyLog.length > 200) _nlBusyLog.splice(0, _nlBusyLog.length - 200); } catch {}
}
function nlBusyClear() {
  _nlBusyPct = null;
  const box = document.getElementById('nlBusy');
  if (!box) return;
  box.hidden = true;
  box.classList.remove('indet');
  const title = document.getElementById('nlBusyTitle');
  const detail = document.getElementById('nlBusyDetail');
  const pct = document.getElementById('nlBusyPct');
  const fill = document.getElementById('nlBusyFill');
  const bar = document.getElementById('nlBusyBar');
  if (title) title.textContent = '';
  if (detail) detail.textContent = '';
  if (pct) pct.textContent = '';
  if (fill) fill.style.width = '0%';
  if (bar) bar.setAttribute('aria-valuenow', '0');
  _nlBusyLogPush({ t: Math.round(performance.now()), hidden: true });
}
function nlBusySet(title, pct, detail) {
  const box = document.getElementById('nlBusy');
  if (!box) return;
  const p = (typeof pct === 'number' && Number.isFinite(pct)) ? Math.max(0, Math.min(100, Math.round(pct))) : null;
  _nlBusyPct = p;
  box.hidden = false;
  box.classList.toggle('indet', p == null);
  const tEl = document.getElementById('nlBusyTitle');
  const dEl = document.getElementById('nlBusyDetail');
  const pEl = document.getElementById('nlBusyPct');
  const fEl = document.getElementById('nlBusyFill');
  const bEl = document.getElementById('nlBusyBar');
  if (tEl && title != null) tEl.textContent = title;
  if (dEl && detail != null) dEl.textContent = detail;
  if (pEl) pEl.textContent = p == null ? '' : `${p}%`;
  if (fEl) fEl.style.width = (p == null ? 0 : p) + '%';
  if (bEl) bEl.setAttribute('aria-valuenow', String(p == null ? 0 : p));
  _nlBusyLogPush({ t: Math.round(performance.now()), hidden: false, title: tEl ? tEl.textContent : (title || ''), pct: p, detail: dEl ? dEl.textContent : (detail || '') });
}
// 下載大廳：把 main/ba-web 的 download-progress 事件換算成跨包總進度（(index + 包內百分比) / total）
function nlBusyDlProgress(displayName, p) {
  const i = Math.max(0, Number(p?.index) || 0);
  const n = Math.max(1, Number(p?.total) || 1);
  const done = p?.status === 'done';
  // extracting 的 percent 固定送 0（main/ba-web 語意）→ 該包下載已完成，以 1 計，進度才不會倒退
  const frac = p?.status === 'extracting' ? 1
    : ((p?.percent != null) ? Math.max(0, Math.min(100, Number(p.percent) || 0)) / 100 : (done ? 1 : 0));
  const overall = ((i + (done ? 1 : frac)) / n) * 100;
  let detail = '';
  try {
    if (p?.status === 'extracting') detail = t('dl.extracting', { pkg: packLabel(p.package) });
    else if (done) detail = t('dl.packDone', { pkg: packLabel(p.package) });
    else if (p?.status === 'error') detail = friendlyErr(p.error);
    else detail = t('dl.downloading', { pkg: packLabel(p.package), i: i + 1, n });
  } catch {}
  nlBusySet(t('nlBusy.dlLobby', { name: displayName }), overall, detail);
}

// UI 2.5q：Now Loading 用遊戲真 sprite（assets/ui/loading_*.png，core pack 出貨）；
// Tip 卡自 2026-12-25 改文字提示（nlTip.*），不再使用 loading_tip 貼圖（核心包仍含舊圖，未引用）。
// 舊 core pack 缺檔時退回文字版（.nl-fallback）＋CSS 卡框。打包版（file://）必須走 app:// 才找得到 userData/assets，
// 所以 <img> 的 src 在這裡統一改寫成 assetUrl()（dev／網頁版維持相對路徑，改寫後相同）。
// ⚠ 可改寫的只有「源碼寫的相對路徑」（assets/ui/…）。vite build 會把小圖 inline 成 data: URL、其餘轉成
// ./dist/assets/<hash>——這兩種已經是可用位址，再加 app:// 就變成 app://data:image/png…／app://./dist/…
// → 打包版 16 張全破圖（右下角一排破圖圖示；2026-12-20 實打包抓到。dev 的 src 是相對路徑、網頁版 assetUrl 是恆等，兩邊都看不到）。
function nlSpriteSrc(rel) {
  return /^(?:[a-z][a-z0-9+.-]*:|\.?\/|#)/i.test(rel) ? rel : assetUrl(rel);
}
(() => {
  try {
    for (const img of document.querySelectorAll('#nlNow img')) {
      const rel = img.getAttribute('src');
      if (rel) img.src = nlSpriteSrc(rel);
    }
    const probe = new Image();
    probe.onerror = () => document.getElementById('nlNow')?.classList.add('nl-fallback');
    probe.src = assetUrl('assets/ui/loading_arona.png');
  } catch {}
})();

function switchLobby(dir) {
  if (exporting || !ORDER.length || loadingEl.classList.contains('show')) return;
  const all = ORDER.filter(k => !isHiddenLobbyKey(k) && !lobbyGroupInfo(k).isDup);   // skip hidden variants & resource copies
  if (!all.length) return;
  let next = null;
  // UI 2.5：在「確認過的值日生」之間輪播；全部隨機則每次抽一位（籤池＝沒設值日生時的全部大廳）
  if (dutyRandomOn()) {
    const pool = all.filter(k => k !== currentLobby);
    if (!pool.length) return;
    next = pool[Math.floor(Math.random() * pool.length)];
  } else {
    const duty = readDuty().filter(k => all.includes(k));
    const order = duty.length ? duty : all;
    const i = Math.max(0, order.indexOf(currentLobby));
    next = order[(i + dir + order.length) % order.length];
  }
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
    try { if (infoPanel && infoPanel.classList.contains('open')) refreshPreviewButtons(); } catch {}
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
  // 2026-12-26：彩奈的大廳（workpage）
  //   · Stand 狀態：由另載的 wpStandee 接手 BodyTouch（depth -90 點擊播 cat 12 Idle）／HairPatIK(-89)／EyeIK(-100)
  //   · 非 Stand（isIdle）：只有 BoxCollider 點擊（pointerup 的 wpTapAt）
  if (workpageFor(currentLobby)) {
    if (wpStandee && wpStandee.visible && wpIsStand(wpState) && !state.introBlock) {
      const z = wpStandZoneAt(e.clientX, e.clientY);
      const sess = wpStandPress = {
        kind: z ? z.kind : 'none', rec: (z && z.rec) || null,
        timer: 0, triggered: false, left: false, tok: wpTok,
        dragStarted: false, pointerType: e.pointerType || 'mouse',
      };
      if (z && z.kind !== 'talk' && !wpStandBusy && !animActive && !wallpaperPaused) {
        const delayMs = Math.max(0, (z.rec && z.rec.trigDelay) ?? 0.1) * 1000;
        sess.timer = setTimeout(() => { if (wpStandPress === sess) wpStandPressTrigger(); }, delayMs);
      }
    }
    return;
  }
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
  if (wpStandPress) {
    if (!wpStandPress.dragStarted) {
      const thr = dragThresholdPx(wpStandPress.pointerType);
      if (downPos && Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) >= thr) {
        wpStandPress.dragStarted = true;
        ikPointer.x = e.clientX; ikPointer.y = e.clientY;
      }
    } else {
      ikPointer.x = e.clientX; ikPointer.y = e.clientY;
    }
    if (wpStandPress.kind === 'talk' && !wpStandPress.left) {
      const z = wpStandZoneAt(e.clientX, e.clientY);
      if (!z || z.rec !== wpStandPress.rec) wpStandPress.left = true;
    }
    return;
  }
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
  if (wpStandPress) {
    const sess = wpStandPress;
    wpStandPress = null;
    clearTimeout(sess.timer);
    const dist = downPos ? Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) : 1e9;
    if (sess.triggered) {
      wpStandEndGesture(sess.kind, sess.rec);
    } else if (sess.kind === 'talk' && !state.introBlock && !exporting) {
      const z = wpStandZoneAt(e.clientX, e.clientY);
      if (!sess.left && z && z.kind === 'talk' && z.rec === sess.rec && dist < clickThresholdPx(e)) {
        wpStandBodyTouch();
      }
    }
    downPos = null; downTime = 0;
    return;
  }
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
    if (workpageFor(currentLobby)) {
      // 2026-12-26：彩奈的大廳（workpage）點擊＝BoxCollider 命中 → wpInteract（觸碰軌＋Exit→Stand）
      if (dt < 340 && d < 10 && !state.introBlock && !exporting) wpTapAt(e.clientX, e.clientY);
    } else if (dt < 340 && d < 10 && !state.introBlock && state.busy !== 'look' &&
        state.busy !== 'pat' && state.busy !== 'pinch' && state.busy !== 'handfollow' && state.busy !== 'touch' && state.busy !== 'preview') {
      // Quick tap (short, still) → Talk (one-shot _M + _A + voice), but only
      // inside the lobby's BodyTouch box (the real client's BoxCollider gate);
      // a tap outside the box does nothing. For Touch lobbies a face-region
      // tap is the poke reaction instead. A tap while a hold is active is
      // ignored — the hold branches below handle the release.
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
  // UI 2.6（S08-F1）：大廳 BGM 已接手後，任何手勢都不可再起播開場 PV 音軌（避免雙 BGM）
  try { if (bgmAudio && !bgmAudio.paused) return Promise.resolve(false); } catch {}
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
// UI 2.6（S08-F1）：autostart 會跳過 showTapToStart 的 tryStartIntroAudio，手勢監聽若還活著，
// 第一個 pointerdown 會在 BGM 接手後重建 _introAudio（pv-a.ogg）→ 與 Theme_xx 雙 BGM。
// 修：保存 handler、setBgm 接手時 disarm 移除，tryStartIntroAudio 也加 BGM 守衛。
let _introGestureCtl = null;
function disarmIntroAudioOnGesture() {
  if (!_introGestureCtl) return;
  try { window.removeEventListener('pointerdown', _introGestureCtl.onGesture); } catch {}
  try { window.removeEventListener('keydown', _introGestureCtl.onGesture); } catch {}
  _introGestureCtl = null;
}
function unlockIntroAudioOnGesture() {
  if (_introGestureCtl) return;
  const onGesture = () => {
    tryStartIntroAudio().then((ok) => {
      if (ok) disarmIntroAudioOnGesture();
    }).catch(() => {});
  };
  _introGestureCtl = { onGesture };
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
      document.removeEventListener('pointerdown', onPointer);
      // TAP 後不掐 intro 音軌：讓它續播進大廳，由標題 BGM 接手時停掉
      // （playTitleBgm 會 pause _introAudio；靜音設定時亦然）——Web 版否則永遠聽不到。
      fadeOutLoadingScreen();
      resolve();
    };
    const onKey = (e) => {
      // 從標題畫面 MENU 開起來的設定面板：按鍵先交給它（Esc 直接關），不可觸發 TAP TO START
      if (document.getElementById('settingsPanel')?.classList.contains('open')) {
        if (e.key === 'Escape') { e.preventDefault(); try { toggleSettingsPanel(false); } catch {} }
        return;
      }
      if (e.key === 'Escape') {
        const notice = document.getElementById('titleNotice');
        if (notice && !notice.hidden) { e.preventDefault(); notice.hidden = true; return; }
      }
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); finish(); }
    };
    const onPointer = (e) => {
      // 2026-12-22：標題畫面的「公告」「MENU」與公告面板不可觸發 TAP TO START
      if (e.target && e.target.closest && e.target.closest('#titleNoticeBtn, #titleMenuBtn, #titleNotice')) return;
      const notice = document.getElementById('titleNotice');
      if (notice && !notice.hidden) return;   // 公告面板開著時，點外面也不跳過標題畫面
      finish();
    };
    if (indicator) indicator.style.display = 'none';
    if (tts) tts.style.display = 'flex';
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
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    // 60 秒保險：無論如何都放行，避免卡在標題畫面
    guard = setTimeout(finish, 60000);
  });
}

// ---- 2026-12-22：標題畫面（遊戲標題畫面元素：logo／Ver-Region／公告／MENU）----
function wireTitleScreen() {
  try {
    const verEl = document.getElementById('titleVer');
    const appVer = (typeof __APP_VERSION__ !== 'undefined') ? __APP_VERSION__ : '0.5.0';
    if (verEl) verEl.textContent = `Ver : ${appVer}`;
    const regMap = { tw: 'TW', cn: 'CN', jp: 'JP', en: 'EN', kr: 'KR' };
    const regEl = document.getElementById('titleRegion');
    if (regEl) regEl.textContent = `Region : ${regMap[uiLang] || 'TW'}`;
    const logo = document.getElementById('titleLogo');
    if (logo) {
      logo.onerror = () => { logo.style.display = 'none'; };
      logo.src = `assets/loading/${uiLang === 'jp' ? 'title_logo_jp.png' : uiLang === 'kr' ? 'title_logo_kr.png' : 'title_logo_tw.png'}`;
    }
  } catch {}
  const notice = document.getElementById('titleNotice');
  const noticeBody = document.getElementById('titleNoticeBody');
  document.getElementById('titleNoticeBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!notice) return;
    if (noticeBody) {
      const appVer = (typeof __APP_VERSION__ !== 'undefined') ? __APP_VERSION__ : '0.5.0';
      noticeBody.textContent = `${t('set.aboutDesc')}\n\nVer : ${appVer}`;
    }
    notice.hidden = false;
  });
  document.getElementById('titleNoticeOk')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (notice) notice.hidden = true;
  });
  // 2026-12-23：#titleNotice 改為全螢幕遮罩＋內層 .tn-box（吃設定視窗同款彈窗動畫）；點遮罩空白處也可關閉
  notice?.addEventListener('click', (e) => { if (e.target === notice) notice.hidden = true; });
  document.getElementById('titleMenuBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    // 設定面板在標題畫面之上：body.title-menu-open 把 #loadingScreen z-index 50 降到面板（60）之下
    document.body.classList.add('title-menu-open');
    try { toggleSettingsPanel(true); } catch { document.body.classList.remove('title-menu-open'); }
  });
  // 標題畫面期間 init 還停在 await showTapToStart()：設定面板的關閉鈕／Esc 尚未接線 → 這裡先接
  document.getElementById('setCloseX')?.addEventListener('click', () => { if (document.body.classList.contains('title-menu-open')) toggleSettingsPanel(false); });
  document.getElementById('settingsBackdrop')?.addEventListener('click', () => { if (document.body.classList.contains('title-menu-open')) toggleSettingsPanel(false); });
}

// ---- init ----
function fadeOutLoadingScreen() {
  const ls = document.getElementById('loadingScreen');
  if (!ls || ls.classList.contains('hidden')) return;
  syncNavLoadingLock();   // UX-SPEC §2：fade-out 0.8s 期間 #navBar 仍不可點，等加 hidden 才解鎖
  const lv = document.getElementById('loadingVideo');
  if (lv) { try { lv.pause(); } catch {} }
  // 2026-12-26（垃圾測試班掛機班·2 複核）：TAP 後 #tapToStart 的 inline display:flex 沒被清，
  // 父層 #loadingScreen 隱藏後 getComputedStyle 仍回 display:flex（探針判準誤判 TAP 一直卡住）。
  const tts = document.getElementById('tapToStart');
  if (tts) tts.style.display = 'none';
  ls.classList.add('fade-out');
  setTimeout(() => { ls.classList.add('hidden'); syncNavLoadingLock(); }, 900);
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
  const busyName = opts.busyName || null;   // Tip 卡（loadLobby 傳入）用的顯示名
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
    // 2026-12-25：body.fade-on 期間 CSS 隱藏舊 #loading 遮罩 → 進度同步寫到 Tip 卡的忙碌列
    try { nlBusyDlProgress(busyName || lobbyDisplayLabel(lobbyName), p); } catch {}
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
    try {
      const r = await window.ba.ensureAssets(['core', 'meta'], showP);
      if (r && r.ok === false) console.warn('[lobby] ensureAssets failed:', r.error || r.version);
    } catch (e) {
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

// web 模式：等 Service Worker 接管頁面（首次訪問或硬重載後未接管的 fetch 不經 SW → Pages 404）。
// 回傳 true 代表已觸發一次一般重載，呼叫端應立即中止後續流程。
async function waitForSwController() {
  if (!WEB_MODE || !navigator.serviceWorker) return false;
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
  if (!navigator.serviceWorker.controller && !sessionStorage.getItem('ba_forceReloaded')) {
    try {
      sessionStorage.setItem('ba_forceReloaded', '1');
      location.reload();
      return true;
    } catch {}
  }
  return false;
}

// ---- loadBootData：core 就位後，併發載入所有 boot 資料 ----
async function loadBootData() {
  if (await waitForSwController()) return false;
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
         pools, postComponents, activationWins, postSlots, meshGeom, lobbyNames, lobbyAspect,
         toggleWins, controlWins, tlAudio, ambientAud, skeys, sfxManifest, bgmMixer, workpageData, navLines, lipsyncData] = await Promise.all([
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
    settle(json('assets/data/lobby_post_slots.json')),
    settle(json('assets/data/mesh_geom.json')),
    settle(json('assets/data/lobby_display_names.json')),
    settle(json('assets/data/lobby_aspect_scale.json')),
    settle(json('assets/data/lobby_toggles.json')),
    settle(json('assets/data/control_windows.json')),
    settle(json('assets/data/lobby_timeline_audio.json')),
    settle(json('assets/data/lobby_ambient.json')),
    settle(json('assets/data/lobby_soundkeys.json')),
    settle(json('assets/data/lobby_sfx_manifest.json')),
    settle(json('assets/data/lobby_bgm_mixer.json')),
    settle(json('assets/data/arona_workpage.json')),
    settle(json('assets/data/arona_nav_lines.json')),
    settle(json('assets/data/arona_lipsync.json')),
  ]);

  if (camera?.MaxScale != null) CAMERA.maxScale = camera.MaxScale;
  if (camera?.Weight != null) CAMERA.weight = camera.Weight;
  if (idx) { LOBBY_INDEX = idx; ORDER = Object.keys(idx); }
  if (postComponents) Object.assign(POST_COMPONENTS, postComponents);
  if (postSlots?.halls) Object.assign(POST_SLOTS, postSlots.halls);
  if (meshGeom) Object.assign(MESH_GEOM, meshGeom);
  // 逐廳氣泡 padding： assets/data/lobby_balloon_padding.json 為權威來源
  // （295 廳 talk/think，UnityPy typetree 重抽；L/R/T/B 存正數 |absolute|）。
  // 載入失敗時 BALLOON_PADDING_DATA 保持 null，balloonPadding 退回內嵌表/舊常數。
  try {
    const pad = await json('assets/data/lobby_balloon_padding.json');
    if (pad && typeof pad === 'object' && !pad._meta?.__error) BALLOON_PADDING_DATA = pad;
  } catch {}
  // 錨點 roll（工單 8 N2）：alignment=2（Local）的 billboard 粒子要跟發射器錨點的
  // 面內旋轉一起轉。資料＝BA-Agent-Output8/data/alignment_audit.json 的
  // {ps_pid: anchorRollDeg}（127 顆中 94 顆非零，waterfall 157°/178° 最極端）。
  try { Object.assign(ALIGN_ROLL, await json('assets/data/alignment_roll.json')); } catch {}
  // custom data 曲線（138 顆 enabled CDM 系統；工單 8 N3 定案 t＝正規化歲數）。
  try { Object.assign(CD_CURVES, await json('assets/data/custom_data_curves.json')); } catch {}
  try { Object.assign(ORB_OFFSETS, await json('assets/data/orbital_offsets.json')); } catch {}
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
  CONTROL_WINDOWS = controlWins || {};   // WO35 T03：intro 名稱啟發式的開源佐證
  // SpineEventToggleObjects（lobby_toggles.json，dump_lobby_toggles.py 產出）：
  // ch0217 等廳的 inactive FX 容器由 **spine 事件**（EnableObject/DisableObject +
  // Event.Int＝toggleObjects 索引）開關，不是 Timeline Control 軌——gate 原本把
  // 它們當「inactive 無窗」丟掉。窗是**動畫本地時間**，tick 端用當前 track 判定。
  TOGGLE_WINDOWS = toggleWins || {};
  LOBBY_NAMES = lobbyNames || null;
  LOBBY_ASPECT = lobbyAspect || null;
  // 音訊三鏈（2026-11-17）：缺檔時保持 null＝靜默降級（與其他資料檔同慣例）
  TL_AUDIO = tlAudio || null;
  AMBIENT_DATA = ambientAud || null;
  SKEYS_DATA = skeys || null;
  SFX_MANIFEST = sfxManifest || null;
  BGM_MIXER = bgmMixer || null;   // GCL fix M1：Music Bus snapshot dB
  WP_DATA = (workpageData && !workpageData.__error) ? workpageData : null;   // 2026-12-26：彩奈的大廳（workpage）狀態機／對話表
  // Landing-SPEC §3：說話口型表（缺檔＝null，句子不動嘴——與遊戲「無唇形資料直接 return」一致）
  WP_LIPSYNC = (lipsyncData && lipsyncData.voices) ? lipsyncData : null;
  // UX-SPEC §4：導覽台詞是 app 自寫文案（source=app-written），只給 wpNavSay() 讀，
  // 絕不併入 arona_workpage.json 的 dialogs／角色介紹台詞。
  WP_NAV_LINES = (navLines && navLines.source === 'app-written' && navLines.lines) ? navLines.lines : null;

  // BGM mapping（CSV → object）
  if (bgmCsv) {
    for (const line of bgmCsv.trim().split('\n').slice(1)) {
      const cols = line.split(',');
      if (cols.length < 5) continue;
      BGM_MAP[cols[1].trim() + '_home'] = cols[4].trim();
      // 工單33 §T（dialog 樣式修復）：角色名→CharacterId 對照——lobby_dialog_types.json
      // 的鍵是 <charId>_MemorialLobby…（CharacterDialogExcel），而語音 voiceId 是
      // <CharName>_MemorialLobby…（spine 事件名）⇒ dialogTypeFor 需要 id 轉換才能命中。
      CHAR_ID_BY_NAME.set(cols[1].trim().toLowerCase(), cols[2].trim());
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
  wireTitleScreen();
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

  // DSFX 探針（?dsfx=1）：用 ch0172_home/Oil_01 的實際材質
  // （FX_Dirt_02_F_04 → DSFX/FX_SHADER_Additive_0）在畫面中央畫一顆 texture-sheet
  // 粒子。只走 fragment 原碼；vertex/UBO 由 renderer/dsfx.js 轉成 Pixi 形式。
  // 僅診斷用，不影響正常粒子路徑。
  if (/(?:[&?#])dsfx=1/.test(location.search + location.hash)) {
    (async () => {
      try {
        // §G20 後改走 particleTex（與產品同條貼圖鏈：線性解碼＋快取），讓這個
        // 診斷 quad 變成 G20 的確定性 A/B 儀器（靜態單顆，無粒子隨機噪聲）。
        const tex = await new Promise((res) => {
          const tick = () => { const t = particleTex('__dsfx', 'FX_Dirt_02_F_04', null); t ? res(t) : setTimeout(tick, 50); };
          setTimeout(tick, 0);   // 模組 TDZ 之後才呼叫（particleTex 在下方宣告）
        });
        const q = createDsfxQuad({ texture: tex, frame: 3 });
        q.zIndex = 1e6;
        app.stage.sortableChildren = true;
        q.scale.set(320);
        q.position.set(app.screen.width / 2, app.screen.height / 2);
        app.stage.addChild(q);
        // §G20 A/B：幀不輪播（setFrame 循環會混入 sheet 幀差）——固定 frame 3 做確定性儀器
        log('[dsfx] ch0172 Oil_01 Additive_0 probe mounted');
      } catch (e) {
        log('[dsfx] probe failed: ' + (e?.message || e));
      }
    })();
  }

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
      // cfg 已在 applyPostGrade 走過 effectivePostCfg（LGG 單一來源＋weight）
      const ex = Number.isNaN(HDR_POST.exOverride) ? (cfg.e ?? 1) : HDR_POST.exOverride;
      const con = Number.isNaN(HDR_POST.conOverride) ? (cfg.c ?? 1) : HDR_POST.conOverride;
      const sat = Number.isNaN(HDR_POST.satOverride) ? (cfg.s ?? 1) : HDR_POST.satOverride;
      const gain = Number.isNaN(HDR_POST.gainOverride) ? (cfg.g || [1, 1, 1]) : [HDR_POST.gainOverride, HDR_POST.gainOverride, HDR_POST.gainOverride];
      const lift = Number.isNaN(HDR_POST.liftOverride) ? (cfg.l || [0, 0, 0]) : [HDR_POST.liftOverride, HDR_POST.liftOverride, HDR_POST.liftOverride];
      const gam = Number.isNaN(HDR_POST.gamOverride) ? (cfg.gm || [1, 1, 1]) : [HDR_POST.gamOverride, HDR_POST.gamOverride, HDR_POST.gamOverride];
      const cf = cfg.cf || [1, 1, 1];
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
    if (RENDER_MODE === 'plain') {   // 逐廳 plain：跳過線性 RT/encode，直渲 gamma 畫布
      app.renderer.render({ container: app.stage, clear: true });
      window.__hdrStats && (window.__hdrStats.frames++);
      return true;
    }
    if (!ensureHdrRT()) return false;
    app.renderer.render({ container: app.stage, target: hdrRT, clear: true });
    // 點擊特效已由 DOM 覆蓋層（Touch-Effect，自帶上游 bloom）畫在 UI 之上，不進 Pixi hdrRT；
    // 影片匯出在 capture 端另外把覆蓋層疊到影片上（見匯出迴圈）。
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
      hasContent: !!(window.__baClickFxTouch && window.__baClickFxTouch.hasContent && window.__baClickFxTouch.hasContent()) });
    window.__hdrStats = { frames: 0, bloomRuns: 0 };
  }

  // Stage 5：字型 + ClickFx（core 已就位，一次到位）
  await loadGameFonts();
  try {
    if (settingsPref('ba_clickfx', true)) {
      const style = resolveClickFxStyle();
      try { if (setClickFxStyle) setClickFxStyle.value = style; } catch {}
      if (style === 'legacy') initClickFx();
      else {
        // 原版重製＝整包 Touch-Effect（ZM-Kimu/Blue-Archive-Touch-Effect，MIT）：
        // 獨立的 DOM 覆蓋層 canvas（自帶 WebGL2 context 與上游 MXFinalBloomRebuilt 後處理），
        // 掛在 <body> 最頂層（UI 之上）；不進 Pixi hdrRT、不動大廳的 bloom 設定（大廳維持無泛光）。
        // 影片匯出在 capture 端把覆蓋層畫布疊到影片最上層（見匯出迴圈）。
        const fx = await initClickFxTouchEffect({ app });
        if (!fx) {
          console.warn('[lobby] Touch-Effect 後端不可用，退回舊版仿製 clickFx');
          initClickFx();
        }
      }
    }
  } catch (e) {
    console.warn('[lobby] BAClickFX init failed:', e.message);
  }

  // Stage 6：boot data（一次 batch，各自 degrade）
  if ((await loadBootData()) === false) return;

  // Stage 7：Tap To Start
  await showTapToStart();

  // camera smoothing
  app.ticker.add(() => {
    if (postOnFor(currentLobby)) ensurePostWrap();
    // 逐幀背景模糊（blurPerFrame=1）：在主 render（hdrTwoPass, LOW）之前以 NORMAL 優先序
    // 重算金字塔並刷新疊層 alpha。HDG/bloom 兩段式 render 也吃同一個 bg→RT 抓取。
    // apply 是非同步模組的同步方法，內部只做 renderer.render + shader 指派，不掛自己的 ticker。
    if (liveBackdropBlur && !exporting) {
      try { liveBackdropBlur.apply(activeBackdropBlur?.panelAlpha); } catch (e) { /* 單幀失敗不殺 ticker */ }
    }
    if (spine && fitted && !BA_DEBUG.cameraOff) applyCamera(CAMERA.weight);
    // resize 自癒守衛：resize 事件後 fitScene 走 80ms debounce，pixi 的
    // renderer.resize 走 rAF 佇列——rAF 晚於 debounce 時 fit 讀到舊尺寸且無人補救。
    // 每 tick 比對尺寸，任何漏掉的 resize 一個 tick 內補 fit。
    if (spine && fitted && !exporting
        && (app.renderer.width !== lastFitW || app.renderer.height !== lastFitH)) fitScene();
    tickWhiteFlash();
    tickExtraVisibility();
    tickLobbyTimelineAudio();   // 音訊三鏈（intro cue／SoundKeys 逐幀發射；export 模式不發）
    tickLobbySoundKeys();
  });
  // 2026-12-30 U2：口型在 Spine autoUpdate（NORMAL=0）之後、render（LOW=-25）之前（LOW+1=-24）套用——場景骨架 idle 的 AttachmentTimeline 每次 Spine.update 都會覆寫待機附件。
  app.ticker.add(() => { wpLipTick(); }, null, UPDATE_PRIORITY.LOW + 1);
  // Re-fit on window resize (resizeTo resizes the canvas, but charScale/sceneScale
  // are only recomputed in fitScene — re-run it so the layout doesn't go stale
  // until the next character switch).
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (spine && fitted) fitScene();
      positionChat();
      // Panini 的視口半徑（uPanini.xy）是由 **aspect** 算的，而 applyPostGrade 只在
      // 換廳/換模式時呼叫 → resize 之後快取的是舊 aspect，會有一幀（到下一幀為止）
      // 用錯的投影參數（桌布模式熱切換時看得到）。這裡補一次重算。
      try { if (baPostFilter) applyPostGrade(currentLobby); } catch {}
    }, 80);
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
  btnCtlBgm.addEventListener('click', () => toggleVolPanel());   // UI 2.5l（P11）：點底列開音量彈窗（不再直接靜音）
  // UI 2.5l（P11）：音量彈窗 wiring——4 條滑桿即時套用＋持久化、靜音核選同步 bgmOn、基本值還原預設
  for (const [id, key] of [['volMaster', 'master'], ['volBgm', 'bgm'], ['volSfx', 'sfx'], ['volVoice', 'voice']]) {
    document.getElementById(id)?.addEventListener('input', (e) => {
      AUDIO_VOL[key] = Math.min(1, Math.max(0, Number(e.target.value) / 100));
      saveAudioVol(); syncVolUI(); applyAudioVolumes();
    });
  }
  document.getElementById('volMute')?.addEventListener('change', (e) => {
    const wantOn = !e.target.checked;
    if (wantOn !== bgmOn) toggleBgm();
    syncVolUI();
  });
  document.getElementById('volReset')?.addEventListener('click', () => {
    AUDIO_VOL = { ...AUDIO_VOL_DEF };
    saveAudioVol(); applyAudioVolumes();
    if (!bgmOn) toggleBgm();
    syncVolUI();
  });
  document.getElementById('volCloseX')?.addEventListener('click', () => toggleVolPanel(false));
  document.getElementById('volPanel')?.addEventListener('click', (e) => { if (e.target === document.getElementById('volPanel')) toggleVolPanel(false); });
  // Skip button mirrors the game: UILobby.OnClickMemoryLobbySkip opens a
  // UIPopup_System confirm first; MemoryLobbySkip() runs only on OK.
  const skipConfirmEl = document.getElementById('skipConfirm');
  const openSkipConfirm = () => {
    if (!skipConfirmEl) return;
    skipConfirmEl.classList.add('show');
    modalOpened(skipConfirmEl, btnSkip, document.getElementById('skipYes'));
  };
  const closeSkipConfirm = () => {
    if (!skipConfirmEl) return;
    skipConfirmEl.classList.remove('show');
    modalClosed(skipConfirmEl);
  };
  btnSkip.addEventListener('click', () => { if (skipAvailable()) openSkipConfirm(); });
  // ---- 角色介紹面板（ⓘ）----
  btnInfo?.addEventListener('click', () => toggleInfoPanel());
  // NIGHT-SPEC §2：首頁右上第二列兩段式日夜開關（純文字標籤＋既有按鈕樣式）
  // 從首頁／一般廳進 #navBar 時同步開關外觀（變體讀 localStorage，不被記憶大廳蓋掉）
  btnHome?.addEventListener('click', syncWpTimeToggle);
  document.getElementById('wpTimeToggle')?.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest && e.target.closest('button[data-v]');
    if (!btn || !btn.dataset.v) return;
    if (exporting || animActive) return;
    wpSetVariant(btn.dataset.v).catch((e) => console.warn('[wp-time] 切換失敗', e?.message || e));
  });
  syncWpTimeToggle();
  // Landing-SPEC §6：自動模式下每分鐘重查本機時鐘，跨過 07:00／19:00 邊界時切換
  // （wpSetVariant('auto') 內部換算並在變體相同時 no-op）。**套用到工作頁屬推論**。
  setInterval(() => {
    try {
      if (wpTimeModeRaw() !== 'auto' || !wpActive() || exporting || animActive) return;
      wpSetVariant('auto', { force: false }).catch(() => {});
    } catch {}
  }, 60 * 1000);
  infoClose?.addEventListener('click', () => toggleInfoPanel(false));
  infoPanel?.addEventListener('click', (e) => { if (e.target === infoPanel) toggleInfoPanel(false); });   // UI 2.5d：點背景遮罩＝關（GAME_UI_SPEC §3.3）
  // UI 2.6：語音試播舞台條（重播這組 / 回台詞清單＝停止並回到清單）
  document.getElementById('pbReplay')?.addEventListener('click', () => {
    if (!preview) return;
    const vid = preview.lines[0];
    const el = talkLineEl(vid);
    stopPreview();
    playPreviewLine(vid, el);
  });
  document.getElementById('pbBack')?.addEventListener('click', () => { stopPreview(); });
  // ---- UI 2.5e（P15）：HUD 兩態隱藏——手動 ⤡ 淡出＋還原小鈕（2026-12-23 使用者指示：單擊即還原）----
  document.getElementById('btnHudHide')?.addEventListener('click', () => {
    hudManualHidden = true;
    clearTimeout(idleTimer);
    hud.classList.remove('idle');
    hud.classList.add('hud-manual-hidden');
  });
  document.getElementById('hudRestore')?.addEventListener('click', () => {
    hudManualHidden = false;
    hud.classList.remove('hud-manual-hidden');
    markUserActive();
  });
  document.getElementById('skipYes')?.addEventListener('click', () => { closeSkipConfirm(); memoryLobbySkip(); });
  document.getElementById('skipNo')?.addEventListener('click', closeSkipConfirm);
  // 應用內確認框按鈕＋Esc（原生 confirm 沒得選，這兩條是等價鍵盤操作）
  document.getElementById('appConfirmYes')?.addEventListener('click', () => closeConfirm(true));
  document.getElementById('appConfirmNo')?.addEventListener('click', () => closeConfirm(false));
  document.getElementById('appConfirmX')?.addEventListener('click', () => closeConfirm(false));   // ✕＝取消（遊戲通知框）
  document.getElementById('skipX')?.addEventListener('click', closeSkipConfirm);
  document.getElementById('appConfirm')?.addEventListener('click', (e) => {
    if (e.target && e.target.id === 'appConfirm') closeConfirm(false);
  });
  document.getElementById('skipConfirm')?.addEventListener('click', (e) => {
    if (e.target && e.target.id === 'skipConfirm') closeSkipConfirm();   // 點背景也可關
  });
  skipConfirmEl?.addEventListener('click', (e) => { if (e.target === skipConfirmEl) closeSkipConfirm(); });
  // 2026-12-22：頁面內統計詢問卡（非模態）——按鈕與 Esc
  document.getElementById('statsPromptYes')?.addEventListener('click', () => closeStatsPrompt(true));
  document.getElementById('statsPromptNo')?.addEventListener('click', () => closeStatsPrompt(false));
  // 2026-12-23（使用者指示）：「隱藏介面 = 專注模式」→ 專注模式已完全刪除，只留 ⤡ 手動隱藏。
  // 應用內確認框：Esc ＝ 取消（原生 confirm 的鍵盤行為）；統計詢問卡 Esc＝不要
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (confirmOpen()) { closeConfirm(false); e.preventDefault(); return; }
    if (document.getElementById('statsPrompt')?.classList.contains('show')) { closeStatsPrompt(false); e.preventDefault(); }
  });

  // ---- 後製濾鏡（Volume 色散/LGG/Panini）開關，持久化（預設開） ----
  // 2026-12-22（使用者裁決）：濾鏡全部套用遊戲值，只留點擊按鈕開關（不再開彈窗／滑桿倍率）。
  // 2026-12-23（使用者裁決）：濾鏡效果移入「設定→視覺效果」勾選項（#setPostCk），左側 HUD 不再有按鈕。
  const syncPostUI = () => {
    syncPostToggleUI();
  };
  const applyPostToggle = (on) => {
    // 停用濾鏡的大廳（彩奈的大廳）：勾選不可用，也不改全域偏好——直接還原 UI。
    if (postDisabledFor(currentLobby)) { syncPostUI(); return; }
    baPostOn = !!on;
    try { localStorage.setItem('ba_post', baPostOn ? '1' : '0'); } catch {}
    if (baPostOn) applyPostGrade(currentLobby); else syncFlashFilters();
    syncPostUI();
    log('filter ' + (baPostOn ? 'on' : 'off'));
  };
  setPostCk?.addEventListener('change', () => applyPostToggle(setPostCk.checked));
  syncPostUI();

  // ---- 首頁底部導覽列（UX-SPEC §2／§3）：三顆既有按鈕 + 首頁／桌布 ----
  // 首頁觸發 wpNavSay()，一般廳照既有入口；exporting 中不反應（REC_LOCK_EVENTS 亦擋）。
  const navAction = (key, action) => (e) => {
    if (exporting || animActive) return;
    const ls = document.getElementById('loadingScreen');
    if (ls && !ls.classList.contains('hidden')) return;
    if (wpActive() && wpNavSay(key)) return;
    action(e);
  };
  btnStudents.addEventListener('click', navAction('duty', () => toggleSidebar()));
  if (btnCtlRank) btnCtlRank.addEventListener('click', navAction('rank', () => toggleRankPanel()));
  btnCtlExport.addEventListener('click', navAction('export', openExportPanel));
  btnCtlSettings.addEventListener('click', navAction('settings', toggleSettingsPanel));
  btnWallpaper?.addEventListener('click', navAction('wallpaper', () => {
    toggleSettingsPanel(true);
    switchSettingsTab('wall');
  }));
  // 一般廳進首頁（#btnHome）時同步開關的外觀與目前變體
  btnHome?.addEventListener('click', () => {
    syncWpTimeToggle();
    if (exporting || animActive || wpActive()) return;
    const ls = document.getElementById('loadingScreen');
    if (ls && !ls.classList.contains('hidden')) return;
    fadeIn().then(() => loadLobby('Arona_home'));
  });
  syncHomeBody();
  syncNavLoadingLock();
  // ---- settings panel ----
  setClose.addEventListener('click', () => toggleSettingsPanel(false));
  document.getElementById('setCloseX')?.addEventListener('click', () => toggleSettingsPanel(false)); settingsBackdrop?.addEventListener('click', () => toggleSettingsPanel(false));
  // UI 2.5h（P09）：排行榜獨立彈窗——把原設定分頁 #setTabRank 搬進 #rankPanelBody、移除設定分頁鈕（ids 不變）
  (() => {
    const rp = document.getElementById('rankPanel'), body = document.getElementById('rankPanelBody'), tab = document.getElementById('setTabRank');
    if (rp && body && tab) body.appendChild(tab);
    document.getElementById('setTabBtnRank')?.remove();
    document.getElementById('rankCloseX')?.addEventListener('click', () => toggleRankPanel(false));
    document.getElementById('rankClose')?.addEventListener('click', () => toggleRankPanel(false));
    rp?.addEventListener('click', (e) => { if (e.target === rp) toggleRankPanel(false); });
  })();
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
  document.getElementById('setRankJoin')?.addEventListener('click', () => { toggleRankPanel(false); toggleSettingsPanel(true); switchSettingsTab('main'); });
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
  });   // UI 2.5j（P16）：通知框縮小版——點確認／✕／遮罩都關（同一 handler）

  // ── UI 2.5：「選擇值日生」彈窗事件（遊戲：取消／✕／返回鍵／點遮罩＝不存檔離開；確認才寫回） ──
  const spBy = (id) => document.getElementById(id);
  sbClose.addEventListener('click', () => toggleSidebar(false));
  spBy('spCancel')?.addEventListener('click', () => toggleSidebar(false));
  spBy('spOk')?.addEventListener('click', spConfirm);
  sidePanel.addEventListener('click', (e) => { if (e.target === sidePanel) toggleSidebar(false); });   // 點遮罩＝取消
  sbSort?.addEventListener('click', openSpFilter);                       // Lv 下拉 → 「顯示設定」彈窗
  spBy('spOrder')?.addEventListener('click', () => {                     // 排序方向：即時切換、不開選單
    _sbDir = _sbDir === 'desc' ? 'asc' : 'desc';
    try { localStorage.setItem('ba_sbDir', _sbDir); } catch {}
    renderSidebar();
  });
  spBy('spRandom')?.addEventListener('click', () => {                    // 全部隨機 ON／OFF（文字改「隨機選擇中」、選取框消失）
    if (_spDraft === null) toggleSidebar(true);
    _spDraftRandom = !_spDraftRandom;
    syncCardSelection();
  });
  spBy('spSearchBtn')?.addEventListener('click', () => {                 // 搜尋鈕：展開／收起輸入列
    if (_spDraft === null) toggleSidebar(true);
    _spSearchOpen = !_spSearchOpen;
    if (_spSearchOpen) { syncDutyUI(); setTimeout(() => sbSearch.focus(), 30); }
    else { sbSearch.value = ''; renderSidebar(); }
  });
  spBy('spHelp')?.addEventListener('click', () => {                      // 「?」→ 說明輪播
    if (_spDraft === null) toggleSidebar(true);
    _spHelpPage = 0;
    renderSpHelp();
    setSpSub('spHelpPop', true);
  });
  spBy('spHelpClose')?.addEventListener('click', () => setSpSub('spHelpPop', false));
  spBy('spHelpPop')?.addEventListener('click', (e) => { if (e.target === e.currentTarget) setSpSub('spHelpPop', false); });
  spBy('spHelpPrev')?.addEventListener('click', () => { _spHelpPage = Math.max(0, _spHelpPage - 1); renderSpHelp(); });
  spBy('spHelpNext')?.addEventListener('click', () => { _spHelpPage = Math.min(SP_HELP_KEYS.length - 1, _spHelpPage + 1); renderSpHelp(); });
  spBy('spFilterClose')?.addEventListener('click', () => { _spFDraft = null; setSpSub('spFilterPop', false); });
  spBy('spFilterCancel')?.addEventListener('click', () => { _spFDraft = null; setSpSub('spFilterPop', false); });
  spBy('spFilterOk')?.addEventListener('click', spFilterConfirm);
  spBy('spFilterPop')?.addEventListener('click', (e) => { if (e.target === e.currentTarget) { _spFDraft = null; setSpSub('spFilterPop', false); } });
  spBy('spTabFilter')?.addEventListener('click', () => { _spFTab = 'filter'; syncSpFilterUI(); });
  spBy('spTabSort')?.addEventListener('click', () => { _spFTab = 'sort'; syncSpFilterUI(); });
  spBy('spReset')?.addEventListener('click', () => {                     // 全部重置：只改草稿，按確認才生效
    if (!_spFDraft) return;
    _spFDraft = { sort: 'name', jpOnly: true, selFirst: false };
    syncSpFilterUI();
  });
  spBy('spFJpOnly')?.addEventListener('change', (e) => { if (_spFDraft) _spFDraft.jpOnly = e.target.checked; });
  spBy('spSelFirst')?.addEventListener('change', (e) => { if (_spFDraft) _spFDraft.selFirst = e.target.checked; });
  for (const id of ['spSortName', 'spSortTop']) {
    spBy(id)?.addEventListener('change', (e) => { if (_spFDraft && e.target.checked) _spFDraft.sort = e.target.value; });
  }
  spBy('lobbyPrev')?.addEventListener('click', () => switchLobby(-1));    // 左右緣箭頭：在值日生之間切換
  spBy('lobbyNext')?.addEventListener('click', () => switchLobby(1));
  syncSbSort();
  syncLobbyArrows();
  // 搜尋：debounce + IME 守衛。renderSidebar 會重建 ~284 張卡、約 2,000 個 DOM 節點，
  // 每鍵全量重建在 CJK 組字期間（composition 每鍵都觸發 input）會明顯卡頓。
  let sbSearchTimer = 0, sbComposing = false;
  sbSearch.addEventListener('compositionstart', () => { sbComposing = true; });
  sbSearch.addEventListener('compositionend', () => { sbComposing = false; clearTimeout(sbSearchTimer); renderSidebar(); });
  sbSearch.addEventListener('input', () => {
    if (sbComposing) return;                 // 組字中不重繪
    clearTimeout(sbSearchTimer);
    sbSearchTimer = setTimeout(renderSidebar, 150);
  });
  sbList.addEventListener('click', (e) => {
    const card = e.target.closest('.sp-card');
    if (card) {
      spToggleCard(card.dataset.key);
      // UI 2.6（S03-F3）：滑鼠點卡後焦點留在卡片上，接著按 Enter 會把剛選的卡又取消 →
      // 指標點擊（e.detail>0）後移走焦點；鍵盤 Enter 觸發（detail=0）維持可操作。
      if (e.detail > 0) {
        const ae = document.activeElement;
        if (ae && ae !== document.body && ae.closest && ae.closest('.sp-card')) ae.blur();
      }
    }
  });
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (anySpSubOpen()) { closeSpSubs(); return; }     // 先關附屬彈窗（說明／顯示設定），主彈窗留著
    if (sidePanel.classList.contains('open')) toggleSidebar(false);
  });
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    // UI 2.6：試播舞台中 Esc＝停止試播回清單（再按一次才關面板）
    if (preview && document.body.classList.contains('preview-stage')) { stopPreview(); return; }
    if (infoPanel?.classList.contains('open')) toggleInfoPanel(false);
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && settingsPanel.classList.contains('open')) toggleSettingsPanel(false);
    if (e.key === 'Escape' && document.getElementById('rankPanel')?.classList.contains('open')) toggleRankPanel(false);
    if (e.key === 'Escape' && document.getElementById('volPanel')?.classList.contains('open')) toggleVolPanel(false);
  });

  // ---- video export UI ----
  expCancel.addEventListener('click', closeExportPanel);
  document.getElementById('expX')?.addEventListener('click', closeExportPanel);
  exportPanel.addEventListener('click', (e) => { if (e.target === exportPanel) closeExportPanel(); });   // 點背景遮罩＝取消（GAME_UI_SPEC §3.3）
  document.getElementById('expHomeSel')?.addEventListener('change', (e) => {
    _homeExportTarget = e.target.value || '';
    if (expStart) expStart.dataset.homeTarget = _homeExportTarget;
  });
  // UX-SPEC §3：首頁按「開始匯出」先進選定的一般廳，載入完成後在該廳重開匯出面板
  // （選項帶過去，由使用者按開始）；Arona_home 已是首頁本身，直接開錄製。
  expStart.addEventListener('click', () => {
    if (exporting) return;
    const target = wpActive() ? (expStart.dataset.homeTarget || '') : '';
    if (target && target !== 'Arona_home' && LOBBY_INDEX[target]) {
      closeExportPanel();
      fadeIn().then(async () => {
        await loadLobby(target);
        if (!wpActive() && currentLobby === target && !exporting) openExportPanel();
      });
      return;
    }
    closeExportPanel();
    startAnimExport();
  });
  expBgm.addEventListener('click', () => { exportBgm(); });   // UI 2.5c：移到設定→音訊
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
    try { localStorage.setItem('ba_clickfx_style', setClickFxStyle.value); localStorage.setItem('ba_clickfx_te_v1', '1'); } catch {}
    showToast(t('set.restartHint'));
  });
  // 實驗性：環境粒子（大廳特殊效果）——切換立即套用於目前大廳（免重啟）
  const setParticlesCk = document.getElementById('setParticlesCk');
  if (setParticlesCk) setParticlesCk.addEventListener('change', () => {
    _fxUrlIgnored = true;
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
      if (id === 'expClip') {
        updateClipUI();
        // UI 2.6（S06-F4）：Talk 模式多一行下拉把「包含對話框」擠出捲動區 → 自動捲到它可見
        if (exportClipType() === 'talk') requestAnimationFrame(() => {
          try { expDialogCk?.scrollIntoView({ block: 'nearest' }); } catch {}
        });
      }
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
    // 2026-12-26（垃圾測試班亂點班·1 複核）：requestFullscreen 被拒（非 user gesture 的合成點擊）時
    // 會變成 unhandledrejection（TypeError: Permissions check failed）；接住它。
    try {
      const p = document.fullscreenElement
        ? document.exitFullscreen?.()
        : document.documentElement.requestFullscreen?.();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {}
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
    // 開機 lobby：deep-link > 彩奈的大廳（2026-12-26 使用者要求的啟動預設）> 上次看的 > index 首位。
    // 自動化（autostart/PROBE）固定走首位，保證 determinism。
    let remembered = null;
    if (!BA_DEBUG.auto) {
      try { remembered = localStorage.getItem('ba_lastLobby'); } catch {}
    }
    const first = (m && LOBBY_INDEX[m[1]])
      ? m[1]
      : (LOBBY_INDEX[DEFAULT_START_LOBBY] ? DEFAULT_START_LOBBY
        : (remembered && LOBBY_INDEX[remembered] ? remembered : ORDER[0]));
    if (!BA_DEBUG.auto && m && LOBBY_INDEX[m[1]] && remembered && remembered !== m[1]) _sharedLobbyHint = m[1];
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
    // skeleton 自身包圍盒（spine 單位，未乘 charScale）——用來核對
    // 「可見高 = 2543 spine 單位」這類推導（含 BG/Glow 的全域盒會被撐爆，不能用）
    let spineLocal = null;
    try {
      const lb = spine ? spine.getLocalBounds() : null;
      if (lb && lb.maxX > lb.minX && lb.maxY > lb.minY) {
        spineLocal = {
          x: Math.round(lb.minX), y: Math.round(lb.minY),
          w: Math.round(lb.maxX - lb.minX), h: Math.round(lb.maxY - lb.minY),
        };
      }
    } catch {}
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
      sceneBiasY,
      // §T0 動態驗證用（WO33）：水層 ref/模式/All_Layer 當前值——重掛路徑 runtime 互補
      //（P33-0 靜態探針的 runtime 對應；ref 應恆為 setup (0,−962)）
      waterRef: waterFollowRef ? { x: +waterFollowRef.x.toFixed(3), y: +waterFollowRef.y.toFixed(3),
        sx: +waterFollowRef.sx.toFixed(4), sy: +waterFollowRef.sy.toFixed(4), rot: +waterFollowRef.rot.toFixed(6) } : null,
      waterMode: wo31Mode,
      allLayer: (() => { try { const ln = layerBoneName(spine?.skeleton);
        const b = ln ? spine.skeleton.findBone(ln) : null;
        return b ? { x: +b.worldX.toFixed(3), y: +b.worldY.toFixed(3) } : null; } catch { return null; } })(),
      spinePos: spine ? { x: Math.round(spine.x), y: Math.round(spine.y) } : null,
      spineBox,   // 螢幕像素包圍盒（世界包圍盒 × charScale）
      spineLocal, // skeleton 本地包圍盒（spine 單位）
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
      ctlLabels: ['bgm', 'post', 'voiceJp'].map(k => `${k}:${ctlText(k)}`).join(', '),
      skipTitle: t('skip.title'),
      skipOk: document.getElementById('skipYes')?.textContent,
      jpOnlyCk: document.getElementById('setJpOnlyCk')?.checked,
      postOn: baPostOn, postCfg: baPostCfgFor(currentLobby)?.ca?.postExposure ?? null,
      krPacks: Object.keys(_assetInfo?.packages ?? {}).filter(k => k.startsWith('voice/KR_')).length,
      krKeep: (() => { let n = 0; if (!_assetInfo?.packages) return -1; for (const g of buildSidebarGroups()) if (groupHasKrVoice(g.core)) n++; return n; })(),
      loadingText: loadingText?.textContent,
      expTitle: document.querySelector('#exportPanel .sp-title')?.textContent?.trim(),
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
// 解禁——現在與其他粒子統一由特殊效果開關（ba_particles，2026-11-20 起預設開；
// fx=0 / ba_particles=0 可關）管理。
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
// WO35 T03：ControlTrack clip 的「真開源」原始窗（control_windows.json，工單 18
// derive_control_windows.py 從 prefab typetree 推出）。particleGate 的 intro 旗標
// 只是「鏈上有 intro* 祖先」的名稱啟發式；全庫 37 顆這種系統裡有 8 顆
// （ch0238×4／ch0155×2／ch0261×2）在 director exposed refs、ControlTrack clip、
// m_IsActive binding、prefab Animator/Animation 四個來源全部查無開啟機制 ⇒ 遊戲
// 不會畫、舊 gate 卻照畫。資料真值＝這張表有沒有該 pid 的 clip，而非名字。
let CONTROL_WINDOWS = {};
// SpineEventToggleObjects 開關窗（lobby_toggles.json）：
// lobbyKey -> { path_id -> [[anim, t_on, t_off], …] }，時間是**該動畫的本地秒數**。
// 與 ACTIVATION_WINDOWS 的差別：那邊是 director/intro 時間軸（單次），這邊是
// 動畫 loop 內的重複窗——所以 tick 端要用「當前 track 的動畫名＋trackTime%duration」。
let TOGGLE_WINDOWS = {};
// ---- Mesh 粒子（renderMode=4，253 顆／28 廳）----
// 幾何：assets/data/mesh_geom.json（從 bundle 抽出的真頂點/UV/索引；座標已是 2D
// 螢幕平面，50 個 mesh／3,898 頂點）。尺寸語意 H1（工單 4c 步驟 1＋工單 5 N1
// native 仲裁）：px＝mesh 頂點 × startSize × sizeMul —— 不除 bounds、不乘 0.05。
// 每個粒子一個 Mesh，共用 per-system 的 MeshGeometry；一次能畫的頂點數受
// Pixi 幾何上限約束（本庫最大 102 頂點）。
const MESH_GEOM = {};
// 粒子 path_id → 發射器錨點面內 roll（度，Unity 空間）。見 ALIGN_ROLL 載入處。
const ALIGN_ROLL = {};
// 粒子 path_id → custom data 曲線（cd1/cd2 各 4 通道）。工單 7 A4／工單 8 N3：
// t＝age/startLifetime（正規化歲數）、每顆粒子各自 Evaluate。
const CD_CURVES = {};
// velocityOverLifetime 的公轉中心偏移（工單 10 T2）：{path_id: [x,y,z]}，本地單位。
// Unity 語意＝"The position of the center of orbit"；2,061 顆系統非零（中位 0.5）。
// 舊版轉換器沒輸出這個欄位 → 引擎一律以發射器原點為公轉中心（中位 34px 偏差）。
const ORB_OFFSETS = {};
const MESH_PARTICLE_VERT = `in vec2 aPosition; in vec2 aUV; out vec2 vUV;
  uniform mat3 uProjectionMatrix; uniform mat3 uWorldTransformMatrix; uniform mat3 uTransformMatrix;
  void main(void){
    mat3 m = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
    vUV = aUV;
    gl_Position = vec4((m * vec3(aPosition, 1.0)).xy, 0.0, 1.0); }`;
const MESH_PARTICLE_FRAG = `precision highp float;
  in vec2 vUV; out vec4 finalColor;
  uniform sampler2D uTex; uniform vec3 uTint; uniform float uAlpha; uniform vec2 uFlip;
  void main(void){
    vec2 uv = mix(vUV, vec2(1.0) - vUV, uFlip);
    vec4 c = texture(uTex, uv);
    float a = c.a * uAlpha;
    finalColor = vec4(c.rgb * uTint * a, a); }`;   // additive 需預乘
function meshGeometryFor(sys) {
  if (sys._meshGeo !== undefined) return sys._meshGeo;
  const d = sys.def;
  let g = null;
  if (d.renderMode === 4) {
    for (const r of (d.renderer?.meshes || [])) {
      const key = r && String(r.path);
      if (key && key !== '0' && MESH_GEOM[key]) { g = MESH_GEOM[key]; break; }
    }
  }
  if (!g || !g.positions?.length) { sys._meshGeo = null; return null; }
  const n = g.positions.length;
  const pos = new Float32Array(n * 2), uv = new Float32Array(n * 2);
  // Unity 座標 y-up、UV v-up；Pixi 螢幕 y-down、貼圖 v-down → 兩者都要翻。
  for (let i = 0; i < n; i++) {
    pos[i * 2] = g.positions[i][0]; pos[i * 2 + 1] = -g.positions[i][1];
    const u = g.uvs[i] || [0, 0];
    uv[i * 2] = u[0]; uv[i * 2 + 1] = 1 - u[1];
  }
  // N6：8/50 mesh 的 UV 超出 [0,1]（sea2 U −0.0146..1.1714、sea3 −0.0531..0.668 等），
  // 引擎原本用 clamp-to-edge 會把 atlas wrapping 壓成邊緣色 → 標記後改用 repeat 取樣。
  const wrap = g.uvs.some((u2) => u2 && (u2[0] < -1e-4 || u2[0] > 1.0001 || u2[1] < -1e-4 || u2[1] > 1.0001));
  try {
    sys._meshGeo = new MeshGeometry({ positions: pos, uvs: uv, indices: new Uint32Array(g.indices) });
    sys._meshGeo.uvWrap = wrap;
  } catch (e) {
    log('[particles] mesh 幾何建立失敗: ' + (e?.message || e));
    sys._meshGeo = null;
  }
  return sys._meshGeo;
}
let particleLayer = null;   // Spine 的 child；裝各系統的 Container（前景，z≥0）
let particleBehind = null; // spine 的前一個 sibling；z<0 的系統（透明佇列 back-to-front：
// 遊戲裡 z<0 的粒子排序在角色後→被角色蓋住。airi boke_R_3(4)
// z=−0.9m 壓在 Airi 裙子上＝遊戲看不到的原因，2026-10-25）
let wpFrontLayer = null;   // 工作頁（Arona_home）立繪前層：FxEnter/FxExit 非 POS（P5）
// 僅工作頁使用；spine.children 次序 [ particleLayer, wpStandee, wpFrontLayer ]（見 reorderWorkpageLayers）。
// 機制 A（2026-12-29）：工作頁 Spine RQ 2997/2998/2999 三明治夾層——wpBgfxLayer 以
// spine.addSlotObject 插在邊界 slot（pq<2999 的最後安全 slot）之後，wpBgfxComp 是它的
// M⁻¹ 補償子容器（仿 wo31Comp：抵消 Spine.updateSlotObject 每幀覆寫的 bone 矩陣與 slotAlpha）。
// 只在工作頁 BGFX 有頁表且找到安全邊界時存在；否則保持 null（BGFX 退回 particleLayer）。
let wpBgfxLayer = null, wpBgfxComp = null, wpBgfxBoundaryName = null;
let particleSystems = [];   // { def, container, parts:[{sp, age, life, vx, vy, spin}], emitT }
let particleTickerFn = null;
let particleIdSeq = 0;   // 粒子穩定 id（probe/診斷用：跨取樣追同一顆粒子量速度）
// 粒子幾何（world3d／vAxes／axLen）自 2026-10-27「軸尺度模型定案」起，dump 端就
// 直接輸出 **spine 編輯單位（px）**——推導：SkeletonUtilityBone 的 localPosition
// = 骨骼 px × SkeletonData.scale 0.01 ⇒ 錨點（root 骨骼 GO）空間 1 單位 = 100 px；
// home GO ×100（A＝錨點→prefab 根 scale 積，全庫 =100）⇒ prefab 根空間
// 1 單位 = 100/A = 1 px。因此引擎端不再有米制→px 的乘數（舊 PARTICLE_M2E=100
// 已移除：它在「鏈停在 anchor」的廳與資料 ×100 恰好互消，在 FX 群/root 帶偏移的
// 廳則重複套用＝560 顆系統差 100 倍）。詳見 docs/particles-audit-2026-10-26.md §3.1。
// Local 模式粒子的尺寸/發射盒額外乘數＝400。語意已由夜班工單 2 以 libunity.so
// 反彙編釘死（FORMULA.md 公式 1）：kLocal=×|自身 localScale|、kHierarchy=×|lossy|；
// 大廳 prefab 之上存在場景父層縮放 S*=0.0025——kHierarchy 的 lossy 含 S* 自相消
// （×100 不變）、kLocal 的自身 scale 不含（編輯px 係數=1/S*=400）。400 從「boke
// 家族校準值」升格為全量 kLocal 規則（2026-10-26）：全庫 323 顆 kLocal 系統
// selfScale 全=1、fullNet∈{1,0.01}——與舊啟發式（netScale==0.01 && selfScale==1）
// 在現有庫等價（視覺零變化），但對未來新角色自動正確。
const PSLOCAL_DEFAULT = 400;
// URL psLocal=<f> 覆寫（開發校準用）；模組級只解析一次（舊版每顆粒子 spawn 都跑
// 一次 regex——每秒可達數千次）。
const PSLOCAL = Number(/(?:[&?#])psLocal=([\d.]+)/.exec(location.search + location.hash)?.[1]) || PSLOCAL_DEFAULT;
// 重力倍率（開發用）：重力是世界 -Y 加速度，native 0x98cc48 已證不隨
// scalingMode/lossyScale 縮放；M7 起走 GO 空間、不乘 velMul；GRAV_MUL 僅 A/B 旋鈕，
// 預設 1，native 正解=1。100 vs 400 是 kLocal/kHierarchy 尺寸規則，不是加速度縮放。
const GRAV_MUL = Number(/(?:[&?#])gravMul=([\d.]+)/.exec(location.search + location.hash)?.[1]) || 1;
// velmod=0：關閉「第二輪新增的速度語意」（orbital/radial/speedModifier/ClampVelocity/
// Box 系的 startSpeed +Z 投影）＝回到 2026-10-26 之前的行為，供 A/B 與迴歸比對。
const VELMOD_OFF = /(?:[&?#])velmod=0/.test(location.search + location.hash);
// orbital/radial 強度旋鈕（視覺仲裁用：量綱/語意有文獻不確定處，見 audit 文件）。
const ORB_MUL = Number(/(?:[&?#])orbMul=([\d.]+)/.exec(location.search + location.hash)?.[1]);
// orbOffset=off：關閉「公轉中心偏移」（工單 10 T2 的 A/B 閘；預設開）。
const ORB_OFF_ = /(?:[&?#])orbOffset=off/.test(location.search + location.hash);
const RAD_MUL = Number(/(?:[&?#])radMul=([\d.]+)/.exec(location.search + location.hash)?.[1]);
// wsp=0：關閉「世界空間（space=World）轉框」語意（velocityOL 線性＋orbital），供 A/B。
const WSP_OFF = /(?:[&?#])wsp=0/.test(location.search + location.hash);
// rng=time：關閉決定性隨數（autoRandomSeed=False 的系統改用 Math.random）供 A/B。
const RNG_TIME = /(?:[&?#])rng=time/.test(location.search + location.hash);
// sub=0／trail=0：關閉子發射器／緞帶拖尾層（A/B 與除錯用）。
const SUB_OFF = /(?:[&?#])sub=0/.test(location.search + location.hash);
const TRAIL_OFF = /(?:[&?#])trail=0/.test(location.search + location.hash);
// 頁內 Trail A/B（唯讀儀器）：重載會讓大廳時鐘重來，兩次跑的鏡頭相位不同，
// 截圖無法逐像素對照。__baSetTrail(false) 關拖尾層、true 開回來，同一載入內比較。
let trailOffRuntime = TRAIL_OFF;
window.__baSetTrail = (on) => {
  trailOffRuntime = !on;
  // 直接切換已存在的拖尾精靈可見度（tick 只在 off 時跳過更新，不會移除舊段）。
  try {
    for (const sys of particleSystems) {
      for (const p of sys.parts) {
        const sp = p.trailSp;
        if (sp) for (const s of sp) s.visible = !!on;
      }
    }
  } catch {}
};
// sortmode=0：關閉「系統內粒子排序」（sortMode=2 OldestInFront 的逐粒子 zIndex），
// 回到舊的插入順序（最新在前），供 A/B。
const SORTMODE_OFF = /(?:[&?#])sortmode=0/.test(location.search + location.hash);
// uvwrap=0：UV 貼圖集幀索引回舊的 clamp（夾到 n-1），供 A/B 與回退。
const UVWRAP_OFF = /(?:[&?#])uvwrap=0/.test(location.search + location.hash);
// stretch=0：關閉 Stretched billboard（renderMode=1，全庫 22 顆）回舊 billboard，
// 供 A/B。夜班 3 任務 1 公式：len = size×LengthScale（本庫 VelocityScale 全 0）、
// 軸＝速度方向、寬＝size。
const STRETCH_OFF = /(?:[&?#])stretch=0/.test(location.search + location.hash);
// rot3d=0：關閉 rotation3D（startRotationX/Y 的傾斜壓扁）供 A/B——這輪唯一會改動
// 已驗收廳（airi 櫻花花瓣 rot3D=±45°）的項，需目視復核時可一鍵回舊行為。
const ROT3D_OFF = /(?:[&?#])rot3d=0/.test(location.search + location.hash);
// pivot=0／flip=0：關閉 PSR pivot／flip（夜班 6 N4）供 A/B。
const PIVOT_OFF = /(?:[&?#])pivot=0/.test(location.search + location.hash);
const FLIP_OFF = /(?:[&?#])flip=0/.test(location.search + location.hash);
// DSFX 綁定模式（2026-10-30）：預設資料驅動（matShader 是 Additive_0 就綁，
// _Color 取 matColor、ST 取材質 tiling）。A/B 逃生閘：
//   dsfx=legacy → 只認舊的 4 個硬編 path_id（390 顆）
//   dsfx=off    → 全部退回 Sprite 路徑
const DSFX_MODE = /(?:[&?#])dsfx=(off|legacy)\b/.exec(location.search + location.hash)?.[1] || 'auto';
// sortingFudge 排序權重（renderer/particle-sort.js 有完整證據鏈）。A/B 逃生閘：
//   fudge=off → 忽略 renderFudge，退回純 renderOrder＋z 規則（改動前行為）
const FUDGE_MODE = /(?:[&?#])fudge=off\b/.test(location.search + location.hash) ? 'off' : 'on';
// 錨點 roll（alignment=2）：A/B 逃生閘 anchorRoll=off 可回到改動前（純 View 朝向）。
const ANCHOR_ROLL_OFF = /(?:[&?#])anchorRoll=off\b/.test(location.search + location.hash);
// alignMesh=1：opt-in A/B（預設關）——renderMode=4(Mesh)＋renderer.alignment=2(Local) 的發射器
// 面內 roll 補償（2026-12-17 R6：分派器 0xaa6fec Path A 讀 alignment→Local builder 0xaab300 用
// 發射器基底 PROVEN；roll 的資料等價量 atan2(vAxes[0]) 與既有 ALIGN_ROLL 95/95 差≤10°；
// 但 builder 輸出到 mesh 最終頂點仍 UNRESOLVED → 未目視驗收前預設關）。
const ALIGN_MESH_ON = /(?:[&?#])alignMesh=1\b/.test(location.search + location.hash);
// World simulationSpace（moveWithTransform=1，50 顆／13 廳；R1 PROVEN＝MainModule.simulationSpace
// enum 0=Local/1=World/2=Custom）：出生凍結發射器世界框、之後留在出生世界位置。A/B 逃生閘
// worldSim=0 可回到舊行為（全部當 Local）。
const WORLD_SIM_OFF = /(?:[&?#])worldSim=0\b/.test(location.search + location.hash);

// 材質 path_id → 貼圖資產名（assets/particles/{lobbyKey}/<name>.png）。
// 貼圖抽自遊戲共用特效材質的 _MainTex；對應關係以材質 dump 為準。
const PARTICLE_TEX_BY_MAT = {
  '-9196344600820910457': 'star_a',
  '-4667760338569166115': 'star_b',
  '-7072478924192317810': 'boke_a',
  '-6724683030127153740': 'boke_b',
  '5832294079426220345': 'dust',
  // 夜班 6（N7）：subEmitter 35 顆目標的材質在 per-lobby materials bundle，
  // dump 只索引 common → tex=None；材質→貼圖已在 bundle 內解出（跨 bundle 唯讀）。
  // 主貼圖以 _Tex_Mask（Splash／Noise）近似（DSFX 自訂 slot 名）。
  '2814450509714886293': 'FX_TEX_Splash_01',     // FX_MAT_Step_01_3100
  '133248031188445010': 'FX_TEX_Splash_01',       // FX_MAT_Step_01_3000
  '5864065064511787402': 'FX_TEX_Water_2',        // FX_MAT_Water_Flow_01（ch0095）
  '-6634388405081619492': 'FX_TEX_Water_Trail_1', // FX_MAT_Water_Flow_01（misaki）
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

// Unity 對重名資產會加「 1」「(1)」後綴；dump 記的是資產名，實際 PNG 是去後綴
// 的那一份（如 FX_TEX_Cherryblossom 1 → FX_TEX_Cherryblossom.png）。
function texNameVariants(texName) {
  const out = [texName];
  const m = String(texName || '').match(/^(.*?)[ _]\(?\d+\)?$/);
  if (m && m[1] && !out.includes(m[1])) out.push(m[1]);
  return out;
}

// Unity 的「材質沒有貼圖」＝取樣預設白貼圖（1×1 white）。gate 會給 '__white'。
const NOTEX_OFF = /(?:[&?#])notex=off/.test(location.search + location.hash);

// ── §G20：粒子貼圖 sRGB→線性解碼（waterLinearTexture 同款）──────────────────
// 依據：bundle typetree m_ColorSpace=1（普查 135/137＋掃描 151/157，見 TEX_GAME_TRUTH
// 表頭）⇒ Unity 線性專案由硬體 sRGB 解碼，shader 取樣到 G2L(byte)；我們原樣把
// sRGB byte 上傳到線性 RT＝取樣語意錯置（班級 G20 CONFIRMED）。此處在 CPU 解碼
// （GAMMA_TO_LINEAR，app.js:459，與 waterLinearTexture()/bakeLinearFlat() 同式），
// canvas byte 存「線性值編碼成 byte」，straightAlphaSource 只認 ImageSource 的
// 上傳路徑不變。alpha 原樣（Unity sRGB 貼圖的 alpha 不解碼；WO25 T05 同款）。
// ⚠️ 這不是「調亮乘數」：是補回遊戲端硬體解碼的取樣語意。班級判定既有視覺校準
// 是在此錯置下调平的，修正後粒子取樣值會變暗（趨近遊戲真值）——以 G11 儀器複測。
function particleLinearTexture(t, texName) {
  if (G20_OFF) return t;               // A/B：?g20=off＝修復前對照組
  const ent = texTruthEntry(texName);
  if (ent && ent[0] === 0) return t;   // 遊戲 cs=0＝線性資料圖（Glow/Noise 類）：不解碼
  try {
    const img = t.source && t.source.resource;
    if (!img || !img.width) return t;   // 拿不到 image ⇒ 安全退回原文（不硬炸）
    const cv = document.createElement('canvas');
    cv.width = img.width; cv.height = img.height;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.drawImage(img, 0, 0);
    const id = cx.getImageData(0, 0, cv.width, cv.height);
    const d = id.data;
    for (let i = 0; i < d.length; i += 4) {
      d[i] = Math.round(GAMMA_TO_LINEAR(d[i] / 255) * 255);
      d[i + 1] = Math.round(GAMMA_TO_LINEAR(d[i + 1] / 255) * 255);
      d[i + 2] = Math.round(GAMMA_TO_LINEAR(d[i + 2] / 255) * 255);
      // alpha 原樣
    }
    cx.putImageData(id, 0, 0);
    const t2 = Texture.from(cv);
    t2.source.label = 'lobby-particle-linear:' + texName;
    return t2;
  } catch (e) {
    log('[particles] 線性化失敗（退回原貼圖）: ' + texName + ' ' + (e && e.message));
    return t;
  }
}

// ── §G21：DSFX 取樣貼圖 wrap＝遊戲 m_TextureSettings 真值（逐貼圖逐軸）────────
// straightAlphaSource（dsfx.js:131）會為 DSFX 建 ImageSource 副本，shader.resources
// 放的是**副本**不是原 tex.source——只對原 source 設 addressMode 不會生效
// （與水層 14232-14242 同教訓：那裡直接對 resources 設）。此 helper 對「shader
// 實際取樣的 source」逐軸套表；表外名字維持現狀 clamp（_Texture 以外的槽 log-once）。
const _wrapLogOnce = new Set();
function applyDsfxWrap(resources, slotNames) {
  if (G21_OFF) return;                 // A/B：?g21=off＝全部維持 clamp（修復前對照組）
  if (!resources) return;
  for (const [slot, name] of Object.entries(slotNames || {})) {
    const src = resources[slot];
    const ent = texTruthEntry(name);
    if (!ent || !src || !src.style) {
      if (!ent && src && src.style && slot !== '_Texture' && !_wrapLogOnce.has(name)) {
        _wrapLogOnce.add(name);
        log(`[wo33] wrap 真值表缺 '${name}'（維持 clamp；捲動/tiling 槽請補普查）`);
      }
      continue;
    }
    try {
      src.style.addressModeU = ent[1] ? 'clamp-to-edge' : 'repeat';
      src.style.addressModeV = ent[2] ? 'clamp-to-edge' : 'repeat';
    } catch { /* style 不可寫＝維持預設 */ }
  }
}

// ── 工單 33 §G20/§G21：粒子貼圖色彩空間＋wrap 遊戲真值表 ─────────────────────
// 來源＝bundle typetree 直讀（m_ColorSpace / m_TextureSettings.m_WrapU/V）：
//   ~/.cache/ba-probe/wo33fix/scan_wrap_all.py（878 個 spinelobbies/characters/
//   npcs textures ＋ effectsfreezed-texture ＋ unitybuiltinshaders bundle，37s）→
//   wrap_map_all.json（8,959 名）；與 lobby_particles.json 粒子引用貼圖聯集
//   （335 名）取交集得 157 名；common textures bundle 普查另見 wrap_census_full.json
//   （137 名：135 sRGB＋2 線性）。值＝[m_ColorSpace, m_WrapU, m_WrapV]，
//   Unity 枚舉：cs 0=Linear/1=sRGB；wrap 0=Repeat/1=Clamp。
// 要點（普查實測，推翻「滾動家族一律 repeat」的草案）：
//   * wrap 是**逐貼圖、逐軸**的——同一批捲動材質裡 FX_TEX_Stretch_Scroll_04=(clamp,
//     repeat)、FX_TEX_Fire_01=(clamp,clamp)、FX_TEX_Noise_16=(repeat,repeat)；
//     美術還把語意寫進檔名（*_clamp／*_VClamp）。照表設，不猜家族。
//   * cs=0（線性資料圖，不解碼）共 6 名：FX_TEX_Mask_03／FX_TEX_Noise_01／
//     FX_TEX_Noise_05a／FX_TEX_Noise_16／FX_TEX_Smoke_Scroll_216_1／
//     FX_TEX_Smoke_Trail_RGB_01a（Glow_Trail/Noise 類＝查表資料，非顏色）。
//   * 未入表的名字（assets/particles/common 的材質名命名空間等，178 名）＝維持
//     現狀：解碼（sRGB 類）＋clamp；表未覆蓋到的捲動槽貼圖僅 4 名（log-once 列帳）。
function texTruthEntry(name) { return TEX_GAME_TRUTH[String(name || '')]; }
// h＝identity helper（表體想逐字對照 Unity 枚舉值時可讀性用；無運算）。
function h(v) { return v; }
// A/B 旋鈕：?g20=off＝退回 sRGB 直傳（修復前對照組）；?g21=off＝全部維持 clamp。
const G20_OFF = /(?:[&?#])g20=off/.test(location.search + location.hash);
const G21_OFF = /(?:[&?#])g21=off/.test(location.search + location.hash);
const TEX_GAME_TRUTH = {
  'Default-Particle':[h(1),h(0),h(0)],'FX_Bokhe_01_F_01':[h(1),h(0),h(0)],'FX_Bokhe_01_F_02':[h(1),h(0),h(0)],'FX_Bokhe_02_F_01':[h(1),h(0),h(0)],
  'FX_CH0183_Sky_Bokeh':[h(1),h(1),h(1)],'FX_CH0192_Steam':[h(1),h(1),h(1)],'FX_Dirt_01_F_01':[h(1),h(1),h(1)],'FX_Star_01_F_01':[h(1),h(0),h(0)],
  'FX_Star_01_F_02':[h(1),h(0),h(0)],'FX_Star_01_F_03':[h(1),h(0),h(0)],'FX_SunFlare_01_F_01':[h(1),h(1),h(1)],'FX_TEX_9999_PT_01':[h(1),h(1),h(1)],
  'FX_TEX_9999_PT_02':[h(1),h(1),h(1)],'FX_TEX_Aura_06':[h(1),h(0),h(0)],'FX_TEX_Bokhe_Source_00':[h(1),h(0),h(0)],'FX_TEX_Bokhe_Source_00_M':[h(1),h(0),h(0)],
  'FX_TEX_Bokhe_Source_01':[h(1),h(0),h(0)],'FX_TEX_Bubble_01':[h(1),h(0),h(0)],'FX_TEX_CH0069_Halo_01':[h(1),h(1),h(1)],'FX_TEX_CH0164_Smoke_Scroll_02':[h(1),h(0),h(0)],
  'FX_TEX_Cherryblossom':[h(1),h(1),h(1)],'FX_TEX_Cherryblossom 1':[h(1),h(1),h(1)],'FX_TEX_Circle_Glow_01':[h(1),h(1),h(1)],'FX_TEX_Circle_Glow_03':[h(1),h(1),h(1)],
  'FX_TEX_Circle_Glow_04':[h(1),h(1),h(1)],'FX_TEX_Circle_Glow_04_T':[h(1),h(1),h(1)],'FX_TEX_Circle_Glow_05':[h(1),h(1),h(1)],'FX_TEX_Circle_Glow_09':[h(1),h(1),h(1)],
  'FX_TEX_Circle_Ring_02':[h(1),h(1),h(1)],'FX_TEX_Cloud_01':[h(0),h(0),h(0)],'FX_TEX_Cloud_Dust_01':[h(1),h(1),h(1)],'FX_TEX_Cloud_Dust_02':[h(1),h(1),h(1)],
  'FX_TEX_Color_02':[h(1),h(1),h(1)],'FX_TEX_Dirt_03':[h(1),h(0),h(1)],'FX_TEX_Dust_04a':[h(1),h(1),h(1)],'FX_TEX_Dust_Glow_1':[h(1),h(0),h(0)],
  'FX_TEX_Dust_Glow_2':[h(1),h(1),h(1)],'FX_TEX_Fire_01':[h(1),h(1),h(1)],'FX_TEX_Fire_Lobby_01':[h(1),h(1),h(1)],'FX_TEX_Fire_Lobby_02':[h(1),h(1),h(1)],
  'FX_TEX_Flare_00':[h(1),h(1),h(1)],'FX_TEX_Flare_01':[h(1),h(1),h(1)],'FX_TEX_Flare_17b':[h(1),h(1),h(1)],'FX_TEX_Fog_01':[h(1),h(1),h(1)],
  // 2026-12-27 落地班（Landing-SPEC §4）：工作頁 BGFX 缺席的 6 張，主線從真實依賴
  // bundle 的 typetree 逐張讀出 [m_ColorSpace, m_WrapU, m_WrapV]（見 ask 已知事實 4）：
  //   Flare_01b（ch0195）/ Flare_10（effectsfreezed prolog，夜間 SUN_Flare_00 的主貼圖，
  //   缺它會退回 Texture.WHITE 畫出 6899×86 白橫條）/ Triangle_02_1（Ring (3)）＝sRGB+clamp；
  //   Gra_W_Line_03（perorozilla）／Noise_33（serika_newyear Voronoi）／SCN_Ball_3
  //   （effectsfreezed 柔邊圓）＝sRGB+repeat（缺登錄會被當 clamp 拉邊）。
  'FX_TEX_Flare_01b':[h(1),h(1),h(1)],'FX_TEX_Flare_10':[h(1),h(1),h(1)],'FX_TEX_Triangle_02_1':[h(1),h(1),h(1)],
  'FX_TEX_Gra_W_Line_03':[h(1),h(0),h(0)],'FX_TEX_Noise_33':[h(1),h(0),h(0)],'FX_TEX_SCN_Ball_3':[h(1),h(0),h(0)],
  'FX_TEX_Glow_Trail_01':[h(0),h(1),h(1)],'FX_TEX_Glow_Trail_01a':[h(1),h(1),h(1)],'FX_TEX_Gra_01':[h(1),h(1),h(1)],'FX_TEX_Gra_02b':[h(1),h(0),h(0)],
  'FX_TEX_Gra_L_01_clamp':[h(1),h(1),h(1)],'FX_TEX_Gra_L_03':[h(1),h(0),h(0)],'FX_TEX_Gra_W_01':[h(1),h(1),h(1)],'FX_TEX_Gra_W_02':[h(1),h(1),h(1)],
  'FX_TEX_Gra_W_05':[h(1),h(0),h(0)],'FX_TEX_Gra_W_05Clamp':[h(1),h(1),h(1)],'FX_TEX_Gra_W_17':[h(1),h(1),h(1)],'FX_TEX_Gra_W_18':[h(1),h(1),h(1)],
  'FX_TEX_Gra_W_Line_01':[h(1),h(0),h(0)],'FX_TEX_Grad_02h':[h(1),h(1),h(0)],'FX_TEX_Halo_01':[h(1),h(1),h(1)],'FX_TEX_Halo_02':[h(1),h(1),h(1)],
  'FX_TEX_Halo_02a':[h(1),h(1),h(1)],'FX_TEX_Hibiki_Aura_07':[h(1),h(0),h(0)],'FX_TEX_Hibiki_Bokeh_Source_01':[h(1),h(0),h(0)],'FX_TEX_Hibiki_Gra_W_15_clamp':[h(1),h(1),h(1)],
  'FX_TEX_Hibiki_Noise_17b 1':[h(1),h(0),h(0)],'FX_TEX_Img_Imo_04':[h(1),h(1),h(1)],'FX_TEX_Leaf_04':[h(1),h(1),h(1)],'FX_TEX_Lobby_Akane_Dust1':[h(1),h(1),h(1)],
  'FX_TEX_Lobby_Chinatsu_Snow':[h(1),h(1),h(1)],'FX_TEX_Lobby_Dirt':[h(1),h(0),h(0)],'FX_TEX_Lobby_Dirt 1':[h(1),h(1),h(1)],'FX_TEX_Mask_03':[h(1),h(0),h(1)],
  'FX_TEX_Mask_08':[h(1),h(1),h(1)],'FX_TEX_Matcap_Cartoon_01':[h(1),h(1),h(1)],'FX_TEX_Noise_01':[h(0),h(0),h(0)],'FX_TEX_Noise_03':[h(1),h(0),h(0)],
  'FX_TEX_Noise_05a':[h(0),h(0),h(0)],'FX_TEX_Noise_06':[h(1),h(0),h(0)],'FX_TEX_Noise_08':[h(1),h(0),h(0)],'FX_TEX_Noise_09a':[h(1),h(0),h(0)],
  'FX_TEX_Noise_10':[h(1),h(0),h(0)],'FX_TEX_Noise_14':[h(1),h(0),h(0)],'FX_TEX_Noise_15':[h(1),h(0),h(0)],'FX_TEX_Noise_16':[h(0),h(0),h(0)],
  'FX_TEX_Noise_17':[h(1),h(0),h(0)],'FX_TEX_Noise_17a':[h(1),h(0),h(0)],'FX_TEX_Noise_26':[h(1),h(0),h(0)],'FX_TEX_Noise_31':[h(1),h(0),h(0)],
  'FX_TEX_Noise_Dot_02':[h(1),h(0),h(0)],'FX_TEX_Noise_Wave_05':[h(1),h(0),h(0)],'FX_TEX_Noise_Wave_06':[h(1),h(0),h(0)],'FX_TEX_Rainbow_Gra_05':[h(1),h(0),h(0)],
  'FX_TEX_Rect_Glow_03':[h(1),h(0),h(0)],'FX_TEX_Smoke_Scroll_216_0':[h(1),h(0),h(0)],'FX_TEX_Smoke_Scroll_216_1':[h(0),h(0),h(0)],'FX_TEX_Smoke_Scroll_31_VClamp':[h(1),h(0),h(1)],
  'FX_TEX_Smoke_Trail_RGB_01a':[h(0),h(0),h(0)],'FX_TEX_Splash_01':[h(1),h(1),h(1)],'FX_TEX_Stretch_Line_09':[h(1),h(1),h(1)],'FX_TEX_Stretch_Scroll_01b':[h(1),h(0),h(0)],
  'FX_TEX_Stretch_Scroll_01c':[h(1),h(0),h(0)],'FX_TEX_Stretch_Scroll_04':[h(1),h(0),h(0)],'FX_TEX_Stretch_Scroll_08':[h(1),h(0),h(0)],'FX_TEX_Stretch_Scroll_08a':[h(1),h(0),h(0)],
  'FX_TEX_Top_light_01':[h(1),h(0),h(0)],'FX_TEX_Trail_Flare_01h':[h(1),h(1),h(1)],'FX_TEX_Triangle_05':[h(1),h(1),h(1)],'FX_TEX_Triangle_08':[h(1),h(1),h(1)],
  'FX_TEX_Wakamo_Lobby_Fire_01':[h(1),h(1),h(1)],'FX_TEX_Wakamo_Lobby_Fire_02':[h(1),h(1),h(1)],'FX_TEX_Wakamo_Lobby_Fire_03':[h(1),h(1),h(1)],'FX_TEX_Wakamo_Lobby_Fire_04':[h(1),h(1),h(1)],
  'FX_TEX_Water_1':[h(1),h(1),h(1)],'FX_TEX_Water_1 1':[h(1),h(1),h(1)],'FX_TEX_Water_2':[h(1),h(1),h(1)],'FX_TEX_Water_Trail_1':[h(1),h(1),h(1)],
  'FX_TEX_Waterfall_01':[h(1),h(0),h(0)],'FX_TEX_White_01':[h(1),h(1),h(1)],'FX_TEX_White_01_Tga':[h(1),h(1),h(1)],'FX_TEX_dust_Source_03':[h(1),h(1),h(1)],
  'FX_TEX_hibiki_Noise_07':[h(1),h(0),h(0)],'Flare_00_Glow_02':[h(1),h(1),h(1)],'Leaf_01':[h(1),h(1),h(1)],'SUN_Flare_00':[h(1),h(1),h(1)],
  'Spine_FoodSmoke_02':[h(1),h(0),h(0)],'Spine_Noise_01_F':[h(1),h(0),h(0)],'Spine_TEX_Bubble':[h(1),h(0),h(0)],'Spine_TEX_Bubble_02':[h(1),h(0),h(0)],
  'Spine_TEX_Bubble_1':[h(1),h(1),h(1)],'Spine_TEX_Bubble_Scroll':[h(1),h(0),h(0)],'Spine_TEX_Bubble_Source':[h(1),h(0),h(0)],'Spine_TEX_Circle_Ring_1':[h(1),h(1),h(1)],
  'Spine_TEX_Flare_1':[h(1),h(1),h(1)],'Spine_TEX_Noise_1':[h(1),h(0),h(0)],'Spine_TEX_Smoke_1':[h(1),h(0),h(0)],'Spine_TEX_Smoke_Seq_1':[h(1),h(1),h(1)],
  'Spine_TEX_Smoke_Trail_1':[h(1),h(0),h(0)],'Spine_TEX_Smoke_Trail_2':[h(1),h(0),h(0)],'Spine_TEX_Star_1':[h(1),h(1),h(1)],'Spine_TEX_Star_Source':[h(1),h(0),h(0)],
  'Spine_TEX_Star_Source_00':[h(1),h(0),h(0)],'Spine_TEX_Star_Source_01':[h(1),h(0),h(0)],'Spine_TEX_Star_Source_B':[h(1),h(0),h(0)],'Spine_TEX_Star_Source_s':[h(1),h(0),h(0)],
  'Spine_TEX_Trail_01':[h(1),h(1),h(1)],'Spine_TEX_Trail_02':[h(1),h(1),h(1)],'Spine_boke_00':[h(1),h(0),h(0)],'Spine_boke_01':[h(1),h(0),h(0)],
  'Spine_boke_02':[h(1),h(0),h(0)],'Spine_boke_03':[h(1),h(0),h(0)],'Spine_boke_04':[h(1),h(0),h(0)],'Spine_boke_05':[h(1),h(0),h(0)],
  'Spine_boke_06':[h(1),h(0),h(0)],'ring':[h(1),h(1),h(1)],'sakura':[h(1),h(1),h(1)],'sakura_00':[h(1),h(1),h(1)],
  'sakura_01':[h(1),h(1),h(1)],
};

function particleTex(lobbyKey, texName, matColor) {
  if (texName === '__white') return Texture.WHITE;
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
    // 每個候選名都試「原名」與「去重名後綴」兩種：Unity 的 " 1" 後綴不是檔名的一部分。
    const variants = texNameVariants(texName);
    const urls = [];
    for (const n of variants) {
      urls.push(assetUrl(`assets/particles/common/${n}.png`));
      urls.push(assetUrl(`assets/particles/${lobbyKey}/${n}.png`));
    }
    particleTexUrl[key] = urls[0];
    const tryLoad = (i) => (i >= urls.length
      ? Promise.reject(new Error('no variant: ' + texName))
      : Assets.load(urls[i]).catch(() => tryLoad(i + 1)));
    particleTexCache[key] = tryLoad(0)
      .then((t) => particleLinearTexture(t, texName))   // §G20：先解碼（遊戲取樣語意）
      .then((t) => {
        if (uniform || !matColor || (matColor[0] === 1 && matColor[1] === 1 && matColor[2] === 1)) return t;
        try {
          // _Color 烘焙（罕見 fallback，非均勻色才走）：在**線性域**乘——t 已是
          // §G20 解碼後的 canvas（byte 存線性值），matColor 是 Unity 線性色，
          // 遊戲 frag 順序＝G2L(texel)×_Color；此處同序（8-bit 夾 1.0 的限制不變，
          // 均勻色仍走 spawn 疊加路徑不吃這裡）。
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
}    // UVModule 貼圖集幀貼圖（audit #1）：base 貼圖切 grid 幀（row-major）。
// 快取 key 必須含 matColor 與 uvTiles：同一貼圖名在非均勻 _Color（罕見，會烘貼圖）
// 或不同 grid 的系統間共用時，舊 key 會回錯 source/幀（2026-10-26 audit）。
const particleFrameTexCache = new Map();
function frameTexture(sys, fi) {
  const base = particleTex(sys.pKey, sys.texName, sys.def.matColor);
  if (!base) return null;
  const key = `${sys.pKey}/${sys.texName}@${(sys.def.matColor || [1, 1, 1]).join(',')}@` +
              `${(sys.def.uvTiles || []).join('x')}@f${fi}`;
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
        const dt = Math.max(1e-6, b.t - a.t);
        const u = (t - a.t) / dt;
        // mech_audit M11：Unity AnimationCurve::Evaluate@0x80cf2c 是三次 Hermite；
        // 有 in/outSlope 的鍵（CD 曲線）必須用 Hermite，不能線性內插。
        const as = Number(a.outSlope), bs = Number(b.inSlope);
        if (Number.isFinite(as) && Number.isFinite(bs)) {
          const u2 = u * u, u3 = u2 * u;
          const h00 = 2*u3 - 3*u2 + 1, h10 = u3 - 2*u2 + u;
          const h01 = -2*u3 + 3*u2, h11 = u3 - u2;
          return (h00*a.v + h10*dt*as + h01*b.v + h11*dt*bs) * s;
        }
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

// UVModule 幀 index（2026-10-29，工單 4 新資料）：frameOverTime 完整 MinMaxCurve。
// 舊版一律 floor(t×cycles×N) 線性輪播——191 顆常數態（scalar 68／two-constants
// 123）在遊戲是「固定幀」，舊版卻跑完整張 sheet。scalar→全程同一幀；
// two-constants→出生抽一個固定值（p.uvR，獨立於顏色隨數）；curve→對
// (t×cycles mod 1) 取樣後映射到 0..N−1。animationType=1（SingleRow）只跑
// 第 0 列的 tilesX 幀（先前 8×8 被當 64 幀全跑）。
// GCL fix M11b：出生時求值 UVModule.startFrame（MinMaxCurve→正規化 0..1）。
// scalar 態不消耗隨數；two-constants/curve 態才抽（與引擎 Evaluate 一致），
// 避免影響無 startFrame 需求的系統之 RNG 序列。
function startFrameAt(d, sys) {
  const sf = d.uvStartFrame;
  if (!sf) return 0;
  if (sf.mode === 'scalar' || sf.mode === 'constant') return sf.v ?? 0;
  return mmcAt(sf, sys.rng(), sys.rng);
}
function uvFrameIndex(d, t, p, clampFrame = false) {
  const tiles = d.uvTiles;
  const uvN = tiles ? (tiles[0] * tiles[1]) : 0;
  if (uvN <= 1) return 0;
  // GCL fix M11b：UVModule.startFrame（正規化 0..1）＝貼圖集起始幀偏移。Unity 的
  // startFrame 直接偏移幀索引，對 scalar／curve 都成立：fi=floor((v+sf)*n)。
  // GCL fix M11b：UVModule.startFrame（正規化 0..1）＝貼圖集起始幀偏移。Unity 的
  // startFrame 直接偏移幀索引，對 scalar／curve 都成立：fi=floor((v+sf)*n)。
  // 偏移只由出生時存入的 p.uvStartFrame 帶入（live 路徑）；舊資料／golden／mesh 初始
  // 直接呼叫沒帶此欄 → 偏移 0，既有逐值斷言不變（見 tests/golden_uv_vectors_test.mjs）。
  const sf = (p && p.uvStartFrame) || 0;
  const anim = d.uvAnim || {};
  const single = anim.type === 1;                 // SingleRow：只跑一列的 tilesX 幀
  const nx = Math.max(1, tiles[0] | 0), ny = Math.max(1, tiles[1] | 0);
  const n = single ? nx : uvN;
  const cyc = anim.cycles ?? 1;
  let fi;
  if (d.uvFrame) {
    const tt = cyc > 0 ? (t * cyc) % 1 : 0;
    const v = mmcAt(d.uvFrame, tt, () => (p && p.uvR != null ? p.uvR : 0));
    // 2026-11-23：貼圖集序列是「會重複」的（Unity 手冊：Cycles＝序列在生命期內重複
    // 次數、Start Frame＝逐粒子相位），幀索引對 n 取模，不是夾到 n-1。舊版 clamp
    // 讓 1,567 顆／177 廳「frameOverTime 平 1.0 ＋隨機 startFrame」全部停在最後一格
    // （startFrame 的隨機完全失效、2×2 貼圖有 3/4 永遠不出現）。證據等級＝官方文件
    // 語意＋資料面作者意圖；指令級 native 取證尚未完成（見 t3_uvframe_verdict.md）。
    const raw = Math.floor((v + sf) * n);
    fi = clampFrame ? Math.min(n - 1, Math.max(0, raw)) : ((raw % n) + n) % n;
    if (!(fi >= 0)) fi = 0;                       // NaN 保險
  } else {
    fi = Math.max(0, Math.floor((t + sf) * cyc * n) % n);
  }
  if (single) {
    // Unity rowMode（ParticleSystemAnimationRowMode）：0=Custom（startFrame／
    // rowIndex 指定的列）、1=Random（逐粒子抽列）、2=MeshIndex。
    // GCL fix M11a：rowMode=0 時用 uvRowIndex（dump 新抽，saya Cough1/2 =1）取代
    // 硬編第 0 列；缺欄位（舊資料）仍退回第 0 列（N13 golden 不變）。
    let row;
    if ((d.uvRowMode ?? 0) === 1 && p && p.uvRow != null) {
      row = Math.floor(p.uvRow * ny);
    } else {
      row = d.uvRowIndex || 0;
    }
    row = Math.min(ny - 1, Math.max(0, row));
    fi += row * nx;
  }
  return fi;
}

// Mesh 初始幀（2026-10-29）：Mesh 的貼圖綁在 shader resources，不像 sprite 能逐幀
// 換 texture；71 顆帶 uvTiles 的 mesh 系統全是常數 frameOverTime，因此在出生時
// 直接選對固定幀（否則永遠第 0 幀）。two-constants 要在建立圖層前先抽 uvR，
// 回傳給粒子沿用（避免同一顆粒子的貼圖與狀態不一致）。
function meshInitialUV(d, sys) {
  const uvN = d.uvTiles ? (d.uvTiles[0] * d.uvTiles[1]) : 0;
  if (uvN <= 1 || !d.uvFrame) return { fi: 0, uvR: null, uvRow: null };
  const uvR = d.uvFrame.mode === 'two-constants' ? sys.rng() : null;
  const uvRow = (d.uvAnim?.type === 1 && (d.uvRowMode ?? 0) === 1) ? sys.rng() : null;
  // GCL fix M11b：startFrame 只帶給 live update（p.uvStartFrame）；mesh 的初始固定幀
  // 維持不偏移，以免破壞 golden 逐值契約（tests/golden_uv_vectors_test.mjs 7b/7c）。
  return { fi: uvFrameIndex(d, 0, { uvR: uvR ?? 0, uvRow }), uvR, uvRow };
}

// SizeModule 逐軸（2026-10-29）：separateAxes 的 81 顆——x 曲線＝寬、y 曲線＝高；
// z 對 billboard 面積無影響（正交投影下深度不進畫面），故只回 x/y。
// two-curves 態以出生隨數固定（與顏色梯度共用 gradU 是既有行為）。
function sizeOverLifetimeAt(d, t, p) {
  const x = d.sizeOverLifetime
    ? (Array.isArray(d.sizeOverLifetime)
        ? mmcAt({ mode: 'curve', keys: d.sizeOverLifetime }, t, () => p.gradU)
        : mmcAt(d.sizeOverLifetime, t, () => p.gradU))
    : 1;
  const y = d.sizeOverLifetimeY ? mmcAt(d.sizeOverLifetimeY, t, () => p.gradU) : x;
  return [x, y];
}
// 決定性隨數（2026-10-27 第四輪）：全庫 5723 顆系統 autoRandomSeed=False（固定種子
// ＝遊戲粒子是決定性的）——舊版一律 Math.random，同一廳每次載入的粒子分佈都不同，
// 逐幀與遊戲錄影比對時無法區分「語意錯」與「隨數不同」。mulberry32(seed) 只要種子
// 相同就同序列（非 Unity 的隨數演算法，故不保證逐顆與遊戲相同，但保證可重現）。
// 種子＝randomSeed 混入 path_id 的小雜湊（同廳多顆系統共用 seed 也各自獨立）。
function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
function mulberry32(a) {
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Unity Random 的 xorshift128（libunity.so 反彙編釘死，見 WO34 A2）：
//   InitState 0xf4c68：s1=seed*0x6C078965+1; s2=s1*K+1; s3=s2*K+1; state=(seed,s1,s2,s3)
//   get_value 0xf4d68：t=s0^(s0<<11); t^=t>>>8; t^=s3; t^=s3>>>19; s0=s1;s1=s2;s2=s3;s3=t
//   取值：(t & 0x7FFFFF) / 2^23
// 這是 Unity 的確定性語意——**不得**混 path_id（遊戲端每個系統各自 InitState(自己的 seed)）。
const UNITY_RNG_K = 0x6C078965;
function unityRng(seed) {
  let s0 = seed | 0;
  let s1 = (Math.imul(s0, UNITY_RNG_K) + 1) | 0;
  let s2 = (Math.imul(s1, UNITY_RNG_K) + 1) | 0;
  let s3 = (Math.imul(s2, UNITY_RNG_K) + 1) | 0;
  return function () {
    let t = s0 ^ (s0 << 11);
    t ^= t >>> 8;
    t ^= s3;
    t ^= s3 >>> 19;
    s0 = s1; s1 = s2; s2 = s3; s3 = t;
    return (t & 0x7FFFFF) / 8388608;
  };
}
// autoRandomSeed=true（444 顆／49 廳，25 個整廳）：遊戲端在 ParticleSystem Awake
// 時從**全域 Random** 抽一次 seed，之後該系統整場都用這一個 seed 走 UnityRandom
// （libil2cpp 0x48df4a0 SetRandomSeed 證：set_useAutoRandomSeed(false) 後
// set_randomSeed(seed)，subEmitters 遞迴 seed+1）。
// ⇒ 不是「每次取樣都 Math.random」（舊版錯），而是「一次抽 seed、其後確定性」。
// 資料檔裡 randomSeed=0 是序列化佔位值，執行期 seed 不可由資料重建；
// 但「單系統內序列確定性」可以閉合，且 seed 邊界（0..kMaxRandInt-1）已釘死。
function autoRandomSeedValue() {
  // Math.random 只在「取得 seed 的那一刻」用一次；之後整顆系統是 UnityRandom。
  // 0..9999 對應 dump.cs:386632 k_MaxRandInt=10000（Timeline clip 的 seed 上界）。
  return (Math.random() * 10000) | 0;
}
function sysRng(def) {
  if (RNG_TIME) return Math.random;
  if (def.autoRandomSeed !== false) {
    // 封閉不可決定性的邊界：一次抽 seed，其後同 UnityRandom 序列。
    return unityRng(autoRandomSeedValue());
  }
  return unityRng(def.randomSeed | 0);
}
// 世界軸→node 本地（velocityOL/forceOL space=World 的轉框）：wRot 的列＝三個世界
// 軸在本地座標的分量（dump 端 v_local = rot3⁻¹·v_world），故 v_local_i = Σ_j w_j·wRot[j][i]。
// 只轉軸、不轉量綱（見 dump 端註與 audit §4 的裁定）。
function worldToLocal(wr, w) {
  return [w[0] * wr[0][0] + w[1] * wr[1][0] + w[2] * wr[2][0],
          w[0] * wr[0][1] + w[1] * wr[1][1] + w[2] * wr[2][1],
          w[0] * wr[0][2] + w[1] * wr[1][2] + w[2] * wr[2][2]];
}
// E15（R7 2026-12-17 PROVEN）：burst.count 的 MinMaxCurve 以「tick 末系統時鐘 / duration」求值
// （native 0x969d4c fdiv end/dur → 0x9693ec；查表時間 fmin 夾 ≤0.9999899864＝0x3f7fff58）。
// looping：時鐘以 duration 回繞；非 looping：clamp 到 duration（native 0x972a44 非循環分支）。
// 舊版兩個 tick 呼叫點一律 t=0 → hibiki_home boke_L (1 (2) 的 burst1 8 顆變 ~17 顆。
function burstTNorm(clock, dur, looping) {
  if (!(dur > 1e-9)) return 0;
  let t = clock;
  if (looping === false) t = Math.min(t, dur);
  else t = t - Math.floor(t / dur) * dur;
  return Math.min(0.9999899864, Math.max(0, t / dur));
}
// 發射率真值（2026-10-26 第二輪）：scalar/constant 態用 emissionRate（＝scalar）；
// curve/two-constants 態（全庫 10 顆）必須用 emissionRateCurve——two-constants 的
// scalar 欄位是「上限值」不是率本身，舊版直接拿它當率＝永遠以最大速率發射。
function emissionRateOf(d, rng, tNorm = 0, sys = null) {
  // WO35 全庫統一前提（2026-11-11）：Unity 的 `EmissionModule.enabled=False`
  // ＝發射器整個停用，rateOverTime 的序列值只是殘留，不得拿來發射。
  // dumper 舊版在 disabled 時只把 `emissionRate` 歸零、`emissionRateCurve.v`
  // 仍留原始 10 ⇒ 下面「rc.v 優先」的舊規則讓 87 顆／44 廳的停用系統
  // 以 10 顆/秒持續噴（使用者目視「粒子種類太多太雜」的全庫根因）。
  // 原始 typetree 逐廳核實：這 87 顆全無 burst／subEmitter／rateOverDistance；
  // 連 WAKAMOFire 那 2 顆的 em.enabled 也是 False ⇒ 當年「rc.v=10 要保留」
  // 的特例是誤判，不是合法例外。資料端已增量修補（wo35_emission_enabled_fix.py），
  // 這裡補一道來源無關的防線：即使資料沒修到也不誤發。
  if (d.emissionEnabled === false) return 0;
  const rc = d.emissionRateCurve;
  if (rc) {
    // scalar／constant：真值在 rc.v（已由 dumper 在 disabled 時一併歸零）。
    if (rc.mode === 'scalar' || rc.mode === 'constant') {
      const v = typeof rc.v === 'number' ? rc.v : d.emissionRate;
      return Math.max(0, v || 0);
    }
    // mech_audit M2：rateOverTime 曲線要隨循環相位取樣（Unity 逐循環 Evaluate），
    // 不是凍在 t=0；two-constants 只在首次取樣一次，不能每幀重抽亂數。
    if (rc.mode === 'two-constants') {
      // 舊呼叫端（測試/工具）沒有 sys 時仍可單次取樣，不影響產品路徑的「只抽一次」。
      if (!sys) return Math.max(0, mmcAt(rc, 0, rng));
      if (sys.rateConst == null) sys.rateConst = mmcAt(rc, 0, rng);
      return Math.max(0, sys.rateConst);
    }
    return Math.max(0, mmcAt(rc, tNorm, rng));
  }
  return d.emissionRate || 0;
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
  // mech_audit round2：與 gradAlphaAt 同一個首鍵鉗位。舊版 t < 首鍵時線性外插，
  // 會把 rgb 推到 >1（ako Bokeh_00 實測 3.857），多數被 rgbTint 鉗回但非白首鍵仍差。
  if (t <= ks[0].t) return ks[0].rgb;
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

// ---- 工單14 F5（C5）：大廳 extra mesh 層（全屏 bg quad＋LensDirt）----------------
// 規格：BA-Agent-Output13/spec/mesh_layers.md（13 班 T14）；資料：assets/data/
// lobby_extra_mesh.json（19 廳 31 GO：A 全屏 quad 13／B LensDirt 7／C UNRESOLVED 11）。
// 渲染語義（本層只做 lobby_order 公式＝13 班 §3 已抽取 frag）：
//   rgb = tex.rgb(線性) × _Color0.rgb × vColor.rgb(白；MeshFilter 無色 ⇒ Unity 預設白)
//   a   = 1.0（shader 硬編）；blend One/One（＝pixi 'add'）、ZWrite Off、Cull Back
//   貼圖 bake：G2L(rgb) 不預乘上傳 rgba16float（frag 不以 tex.a 混色；同 prepareHdrLights
//   的線性化，渲染目標是同一個線性 RT）。
// 對位：mesh GO 是 All_Layer GO 子樹的靜態成員（chain[0]=All_Layer；與星/boke/dust 同
// 待遇）——照抄粒子引擎組合：layer 每幀 M(t)＝All_Layer 骨骼世界變換、GO container 位置
// = (static − ref)；y 符號沿用 pFrame legacy（−y，與粒子同一仲裁協議）。
// 疊序：掛 app.stage 頂層（spine 之後；LensDirt＝鏡頭污漬全屏 overlay、Akane light＝
// 全屏柔光——工單指定「spine 之後、粒子之前」，粒子在 pixi 樹是 spine child 故精確
// 「粒子之前」不可表達，取「spine 之後」同向）。與 scene 的相對序未定案（記 FIXES.md）。
// 範圍（2026-11-08 擴充）：原本只渲染 `lobby_order`（13/31 GO），現在補上
//   * `additive_0`（shun LensDirt ×4）：One/One 相加，frag 同 DSFX Additive_0
//   * `alpha_blend_distort`（maki Cloud_B1/B2、utaha WindowFX ×3）：One/OneMinusSrcAlpha
//   * 真 mesh 幾何（quad=false，8 個 GO）：頂點/UV/index 由
//     `scripts/extract_extra_mesh_geom.py` 從 prefab bundle 抽出（`lobby_extra_mesh_geom.json`）
//   * `spine_pma`（8 個背景平面：Shigure/Shigure/Yuzu/CH0184/Wakamo/CH0060/Hoshino/Akari）
//     ＝遊戲自己的 Spine/Skeleton shader，標準 PMA
//   * 真 mesh 幾何（quad=false，8 個 GO）：頂點/UV/index 由
//     `scripts/extract_extra_mesh_geom.py` 從 prefab bundle 抽出（`lobby_extra_mesh_geom.json`）
// 仍未接：`unresolved` 材質（6 個 GO，C 類自訂 shader／第二 spine）＋ 2 個沒有
//   MeshFilter 的 plug（CH0233_BG / Serika_newyearLobbySpine）——後兩者遊戲裡本來就不畫東西。
const EXTRA_MESH_VERT = `in vec2 aPosition;
in vec2 aUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
out vec2 vUV;
void main() {
  mat3 m = uProjectionMatrix * uWorldTransformMatrix;
  gl_Position = vec4((m * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vUV = aUV;
}`;
// lobby_order / alpha_blend_distort 共用：rgb×_Color0，alpha 由 uniform 決定
//   lobby_order          ：a = 1，blend One/One（mesh_layers §3）
//   alpha_blend_distort  ：a = tex.a × _Color0.a，blend One/OneMinusSrcAlpha
const EXTRA_MESH_FRAG = `in vec2 vUV;
out vec4 oColor;
uniform sampler2D uTexture;
uniform vec3 uColor0;
uniform float uAlphaMul;
void main() {
  vec4 t = texture(uTexture, vUV);
  oColor = vec4(t.rgb * uColor0, t.a * uAlphaMul);
}`;
// additive_0：DSFX/FX_SHADER_Additive_0 —— rgb 相加、a 不參與混合（One/One）
const EXTRA_MESH_FRAG_ADD = `in vec2 vUV;
out vec4 oColor;
uniform sampler2D uTexture;
uniform vec3 uColor0;
void main() {
  vec4 t = texture(uTexture, vUV);
  oColor = vec4(t.rgb * uColor0 * t.a, 1.0);
}`;
let EXTRA_MESH_PROGRAM = null;
let EXTRA_MESH_PROGRAM_ADD = null;
// 真 mesh 幾何（8 個 GO）
const EXTRA_MESH_GEOM = {};
let EXTRA_MESH_GEOM_LOAD = null;
function loadExtraMeshGeom() {
  if (!EXTRA_MESH_GEOM_LOAD) {
    EXTRA_MESH_GEOM_LOAD = fetch(assetUrl('assets/data/lobby_extra_mesh_geom.json'))
      .then((r) => r.json())
      .then((t) => { Object.assign(EXTRA_MESH_GEOM, t.meshes || {}); log('[c5] extra mesh 幾何載入：' + Object.keys(EXTRA_MESH_GEOM).length + ' 個'); return t; })
      .catch((e) => { log('[c5] extra mesh 幾何載入失敗: ' + (e?.message || e)); return null; });
  }
  return EXTRA_MESH_GEOM_LOAD;
}
const EXTRA_MESH_CACHE = {};
let EXTRA_MESH_LOAD = null;
let EXTRA_MATS_LOAD = null;    // lobby_extra_mesh_mats.json（材質真值補充：_Color HDR/_Multiply/UV/_Tex_Mask/full floats）
let extraMeshLayer = null;
let extraMeshTickerFn = null;
function loadExtraMesh() {   // 惰性載入（同 loadMatFamily 模式）
  if (!EXTRA_MESH_LOAD) {
    EXTRA_MESH_LOAD = fetch(assetUrl('assets/data/lobby_extra_mesh.json'))
      .then((r) => r.json())
      .then((t) => { Object.assign(EXTRA_MESH_CACHE, t.lobbies || {}); log('[c5] extra mesh 載入：' + Object.keys(EXTRA_MESH_CACHE).length + ' 廳'); return t; })
      .catch((e) => { log('[c5] extra mesh 載入失敗: ' + (e?.message || e)); return null; });
  }
  return EXTRA_MESH_LOAD;
}
function loadExtraMeshMats() {
  if (!EXTRA_MATS_LOAD) {
    EXTRA_MATS_LOAD = fetch(assetUrl('assets/data/lobby_extra_mesh_mats.json'))
      .then((r) => r.json())
      .then((t) => t.lobbies || {})
      .catch(() => null);
  }
  return EXTRA_MATS_LOAD;
}
// DSFX 家族 GO 的完整材質綁定（2026-11-17 材質真值班）：mats v2 的 full floats/colors
// 直接當 matParams 餵 dsfxBindingFor ⇒ 走與粒子同一條已驗證 DSFX fragment 鏈
// （_Color HDR、_Multiply、_Tex_Mask、_Time 捲動、blend 家族全部逐字，不重寫簡化 frag）。
async function extraMeshDsfxBinding(lobbyKey, rec, m, matsEntry) {
  if (!matsEntry || !matsEntry.shader) return null;
  const color = matsEntry.color || [1, 1, 1, 1];
  const st = matsEntry.main_tex_st || {};
  const slotNames = { _Tex_Main: m.texture_name, _Texture: m.texture_name };
  if (matsEntry.mask?.name) slotNames._Tex_Mask = matsEntry.mask.name;
  if (matsEntry.distort?.name) slotNames._Tex_Distort = matsEntry.distort.name;
  const def = {
    material: { m_PathID: m.path_id || 1 },
    matShader: matsEntry.shader,
    matSlots: Object.fromEntries(Object.entries(slotNames).map(([k, v]) => [k, { tex: v || null }])),
    matColor: [color[0], color[1], color[2]],
    matColorA: color[3] ?? 1,
    // normalizeTexST 形狀＝[sx, sy, ox, oy]
    matTexST: [st.scale?.[0] ?? 1, st.scale?.[1] ?? 1, st.offset?.[0] ?? 0, st.offset?.[1] ?? 0],
    matParams: { floats: matsEntry.all_floats || {}, colors: matsEntry.all_colors || {} },
  };
  return dsfxBindingFor(def, DSFX_MODE);
}
async function mountExtraMeshDsfx(lobbyKey, rec, m, matsEntry) {
  const binding = await extraMeshDsfxBinding(lobbyKey, rec, m, matsEntry);
  if (!binding) return null;
  const texMap = {};
  const slots = binding.family.textures || [];
  if (slots.length) {
    for (const slot of slots) {
      const nm = (slot === '_Tex_Main' || slot === '_Texture') ? m.texture_name
        : (slot === '_Tex_Mask' ? (matsEntry.mask?.name || null)
          : slot === '_Tex_Distort' ? (matsEntry.distort?.name || null) : null);
      texMap[slot] = nm ? await particleTex(lobbyKey, nm, null) : null;
    }
  } else {
    const t = await particleTex(lobbyKey, m.texture_name, null);
    texMap._Texture = t; texMap._Tex_Main = t;
  }
  // MeshRenderer 無 vertex color ⇒ vs_COLOR0=(1,1,1,1)；顏色全部來自材質 _Color（HDR 真值）
  const mk = createDsfxQuad({
    textures: texMap, texture: texMap._Tex_Main || texMap._Texture,
    family: binding.family, material: binding.material,
    uvTiles: [1, 1], startColor: [1, 1, 1, 1], frame: 0,
  });
  // quad 幾何 ±0.5 ⇒ scale=size（px）
  mk.scale.set(rec.size[0], rec.size[1]);
  return mk;
}
async function bakeLinearFlat(fileUrl) {   // 單張線性化：G2L(rgb) 不預乘 → rgba16float
  try {
    const p = await hdrPageData(fileUrl);   // 解碼快取跨 GO/廳共用（上限 4 張）
    const out = new Uint16Array(p.w * p.h * 4);
    for (let i = 0, j = 0; i < p.u8.length; i += 4, j += 4) {
      out[j] = toHalf(GAMMA_TO_LINEAR(p.u8[i] / 255));
      out[j+1] = toHalf(GAMMA_TO_LINEAR(p.u8[i+1] / 255));
      out[j+2] = toHalf(GAMMA_TO_LINEAR(p.u8[i+2] / 255));
      out[j+3] = toHalf(p.u8[i+3] / 255);
    }
    const src = new BufferImageSource({ resource: out, width: p.w, height: p.h, format: 'rgba16float',
      alphaMode: 'premultiplied-alpha' });
    const tex = new Texture({ source: src });
    tex.label = 'extraMesh:' + fileUrl.split('/').pop();
    return tex;
  } catch (e) { log('[c5] 貼圖 bake 失敗 ' + fileUrl + ': ' + (e?.message || e)); return null; }
}
// 幾何工廠（2026-11-08）：quad 類用 size 生成四邊形；非 quad 用抽出真 mesh。
// Unity Quad：中心原點、uv(0,0)=左下（v-up）。pixi v=0＝圖頂 ⇒ 下緣(+hh)→v=1、
// 上緣(−hh)→v=0（正立顯示，與 Unity 逐項一致）。
function extraMeshGeometry(rec) {
  if (rec.quad) {
    const [w, h] = rec.size || [0, 0];
    if (!(w > 0 && h > 0)) return null;
    const hw = w / 2, hh = h / 2;
    return new MeshGeometry({
      positions: Float32Array.from([-hw, hh, hw, hh, hw, -hh, -hw, -hh]),
      uvs: Float32Array.from([0, 1, 1, 1, 1, 0, 0, 0]),
      indices: [0, 1, 2, 0, 2, 3],
    });
  }
  const g = EXTRA_MESH_GEOM[rec.go];
  if (!g || g.err) return null;
  if (g.primitive === 'Quad') {   // 內建 Quad 但資料標了 quad=false 的（不該發生，保險）
    const [w, h] = rec.size || [0, 0];
    if (!(w > 0 && h > 0)) return null;
    const hw = w / 2, hh = h / 2;
    return new MeshGeometry({
      positions: Float32Array.from([-hw, hh, hw, hh, hw, -hh, -hw, -hh]),
      uvs: Float32Array.from([0, 1, 1, 1, 1, 0, 0, 0]),
      indices: [0, 1, 2, 0, 2, 3],
    });
  }
  const pos = g.positions || [];
  const idx = g.indices || [];
  if (pos.length < 3 || idx.length < 3) return null;
  const nv = pos.length;
  // uv 數量可能多於剔除後的頂點數（壞頂點被剔除但 uv 沒重排）⇒ 不足就以 0 補齊，
  // 多出就截斷。幾何本身才是主體，uv 缺失只會讓貼圖取樣退化，不該整塊不畫。
  const uvs = new Float32Array(nv * 2);
  const su = g.uvs || [];
  for (let i = 0; i < nv; i++) {
    uvs[i * 2] = su[i] ? su[i][0] : 0;
    uvs[i * 2 + 1] = su[i] ? 1 - su[i][1] : 0;   // Unity v-up → pixi v-down
  }
  const pf = new Float32Array(nv * 2);
  for (let i = 0; i < nv; i++) { pf[i * 2] = pos[i][0]; pf[i * 2 + 1] = pos[i][1]; }
  return new MeshGeometry({ positions: pf, uvs, indices: new Uint32Array(idx) });
}
function teardownLobbyExtraMesh() {
  if (extraMeshTickerFn) { app.ticker.remove(extraMeshTickerFn); extraMeshTickerFn = null; }
  if (extraMeshLayer) { try { extraMeshLayer.destroy({ children: true }); } catch {} extraMeshLayer = null; }
}
async function initLobbyExtraMesh(lobbyKey, spineObj, alive) {
  if (!HDR_MODE || RENDER_MODE === 'plain' || !spineObj) return;
  const data = await loadExtraMesh();
  if (!alive?.()) return;
  const def = data && (EXTRA_MESH_CACHE[lobbyKey] || EXTRA_MESH_CACHE[String(lobbyKey).toLowerCase()]);
  // 可渲染的公式（2026-11-08 由 1 種擴到 3 種）。`unresolved` 仍排除：材質/shader 讀不到。
  // spine_pma：材質 shader 是遊戲自己的 Spine/Skeleton（2026-11-08 親手挖 bundle 確認
  // pid -5951712945315178358），走標準 PMA 直接 alpha 混合，不是特效家族。
  const OK_FORMULA = new Set(['lobby_order', 'additive_0', 'alpha_blend_distort', 'spine_pma']);
  let cand = (def?.meshes || []).filter((rec) =>
    (rec.materials || []).some((m) => OK_FORMULA.has(m.formula) && m.texture_available));
  if (!cand.length) return;
  await loadExtraMeshGeom();   // 真 mesh 幾何（quad=false 的 GO）
  teardownLobbyExtraMesh();
  // 工單33 §A2（2026-11-08，rulings/A2.md）：三項裁決落地。
  // ① D 類（第二 spine GO，GO 名＝bg/scene/timeline-extra spine 資產名）整批排除——
  //    遊戲端那些 GO 由 spine 系統驅動，我們端已有動態 spine 在畫（entry.bg/entry.scene/
  //    playExtraSkeleton），把 spine atlas 烘成靜態 mesh 疊上去＝重複渲染。
  // ② 掛點改 spine child（繼承 charScale/相機；原 app.stage 掛點尺度錯 ×charScale 缺失
  //    且 All_Layer follow 的 (0,−962) 把整層推出螢幕）。
  // ③ 跟相機線二階：只有鏈根 All_Layer 的 GO 跟（followWrap＝兩層同構跟隨，ref 用
  //    boneSetupRef＝§T0 修復）；鏈根 <X>_BG 的靜態 quad 不跟（遊戲端 prefab 靜態）。
  const entry = LOBBY_INDEX?.[lobbyKey] || LOBBY_INDEX?.[String(lobbyKey).toLowerCase()];
  const dupSpine = new Set();
  for (const sec of [entry?.bg, entry?.scene]) {
    const sk = sec?.skel; if (sk) dupSpine.add(String(sk).replace(/.*\//, '').replace(/\.(skel|json)$/i, '').toLowerCase());
  }
  const tlv = TIMELINES?.[lobbyKey] ?? TIMELINES?.[String(lobbyKey).toLowerCase()];
  const mainSkelName = (() => { const s = entry?.skel; return s ? String(s).replace(/^\.\//, '').replace(/\.(skel|json)$/i, '').split('/').pop().toLowerCase() : ''; })();
  for (const t of tlv?.tracks || []) {
    const sk = String(t.skeleton || '').toLowerCase();
    if (sk && sk !== mainSkelName) dupSpine.add(sk);
  }
  const before = cand.length;
  cand = cand.filter((rec) => {
    if (!dupSpine.has(String(rec.go).toLowerCase())) return true;
    log(`[c5] extra mesh 排除重複（遊戲端是 spine GO，已有動態 spine）: ${rec.go}`);
    return false;
  });
  if (before !== cand.length) log(`[c5] extra mesh 重複排除：${before}→${cand.length} GO（D 類見 rulings/A2.md）`);
  if (!cand.length) return;
  const layer = new Container();
  layer.label = 'lobbyExtraMesh';
  layer.eventMode = 'none';
  // 骨骼跟隨（照抄粒子引擎：All_Layer 骨骼 M(t)；ref＝boneSetupRef 推導＝恆為 setup，
  // 不依賴捕捉時機——§T0 修復；原 runtime 捕捉有 §T0 P9 同症）
  const emLayerName = spineObj.skeleton ? layerBoneName(spineObj.skeleton) : null;
  const fb = emLayerName ? spineObj.skeleton.findBone(emLayerName) : null;
  const boneRef = (fb && boneSetupRef(spineObj.skeleton, emLayerName)) || null;
  // followWrap＝F 類（All_Layer 根）共用的跟隨容器：每幀 M(t)M(ref)⁻¹（ticker 內），
  // 子 holder＝靜態−ref（與粒子引擎/waterFollow 兩層同構）。S 類直接掛 layer（靜態）。
  let followWrap = null;
  if (boneRef) {
    followWrap = new Container();
    followWrap.eventMode = 'none';
    followWrap.label = 'lobbyExtraMeshFollow';
    layer.addChild(followWrap);
  }
  let n = 0;
  const matsV2 = await loadExtraMeshMats();
  if (!alive?.()) { teardownLobbyExtraMesh(); return; }
  for (const rec of cand) {
    // 幾何：quad 類（Unity 內建 Quad=10210）由 size 生成；非 quad 用抽出真 mesh
    const geo = extraMeshGeometry(rec);
    if (!geo) continue;
    const isFollow = Array.isArray(rec.chain) && rec.chain.length && rec.chain[0][0] === 'All_Layer';
    for (const m of rec.materials || []) {
      if (!OK_FORMULA.has(m.formula) || !m.texture_available || !m.texture_file) continue;
      // DSFX 家族（additive_0／alpha_blend_distort）＝完整 DSFX fragment（材質真值班
      // 2026-11-17）：_Color HDR（utaha 4.86/4.93/5.99）、_Multiply、_Tex_Mask、
      // _Time 捲動全逐字；utaha 舊路 alphaMul=_Color0.a=0 的全透明 bug 一併消滅。
      // 綁定失敗才退回下方簡化 frag（現行行為）。
      if (m.formula === 'additive_0' || m.formula === 'alpha_blend_distort') {
        const matsEntry = (matsV2?.[lobbyKey]?.[rec.go] || [])
          .find((x) => String(x.path_id) === String(m.path_id));
        const mk = matsEntry ? await mountExtraMeshDsfx(lobbyKey, rec, m, matsEntry) : null;
        if (mk) {
          if (!alive?.()) { try { mk.destroy(true); } catch {} teardownLobbyExtraMesh(); return; }
          const holder = new Container();
          holder.addChild(mk);
          if (isFollow && followWrap) {
            holder.position.set(rec.pos[0] - boneRef.x, -rec.pos[1] - boneRef.y);
            followWrap.addChild(holder);
          } else {
            holder.position.set(rec.pos[0], -rec.pos[1]);
            layer.addChild(holder);
          }
          holder.label = 'extraMesh:' + rec.go + ':' + m.formula + ':dsfx';
          n++;
          log(`[c5] extra mesh 渲染（DSFX 全材質）${lobbyKey} ${rec.go} (${m.formula})`);
          continue;
        }
      }
      const tex = await bakeLinearFlat(assetUrl(m.texture_file));
      if (!alive?.()) { try { tex?.destroy(true); } catch {} teardownLobbyExtraMesh(); return; }
      if (!tex) continue;
      const c0 = m.color0 || [1, 1, 1, 1];
      const additive = m.formula === 'additive_0';
      const pma = m.formula === 'spine_pma';
      // additive_0：One/One，rgb 相加（alpha 不參與）；其餘 One/OneMinusSrcAlpha 或 One/One
      // lobby_order：a 恆 1（frag 硬編）；其餘用 _Color0.a（spine_pma 常見 1.0）
      const alphaMul = m.formula === 'lobby_order' ? 0 : (c0[3] ?? 1);
      const ug = new UniformGroup({
        uColor0: { value: new Float32Array([c0[0], c0[1], c0[2]]), type: 'vec3<f32>' },
        uAlphaMul: { value: alphaMul, type: 'f32' },
      });
      let prog = EXTRA_MESH_PROGRAM;
      if (additive) {
        EXTRA_MESH_PROGRAM_ADD ||= GlProgram.from({ vertex: EXTRA_MESH_VERT, fragment: EXTRA_MESH_FRAG_ADD });
        prog = EXTRA_MESH_PROGRAM_ADD;
      } else {
        EXTRA_MESH_PROGRAM ||= GlProgram.from({ vertex: EXTRA_MESH_VERT, fragment: EXTRA_MESH_FRAG });
      }
      const mesh = new Mesh({ geometry: geo, shader: new Shader({ glProgram: prog,
        resources: { uTexture: tex.source, uMat: ug } }) });
      // lobby_order 與 additive_0 都是 One/One（相加）；alpha_blend_distort 是 One/OneMinusSrcAlpha
      // alpha_blend_distort / spine_pma：One/OneMinusSrcAlpha（pixi 'normal' 同義）；
      // lobby_order / additive_0：One/One（相加）
      mesh.blendMode = (m.formula === 'alpha_blend_distort' || pma) ? 'normal' : 'add';
      const holder = new Container();
      holder.addChild(mesh);
      // §A2 座標：F 類（followWrap 子）＝靜態−ref（兩層同構，ticker 補回 M(t)M(ref)⁻¹）；
      // S 類（layer 子，無跟隨）＝靜態直接（y 反轉：資料 y-up、pixi y-down）。
      if (isFollow && followWrap) {
        holder.position.set(rec.pos[0] - boneRef.x, -rec.pos[1] - boneRef.y);
        followWrap.addChild(holder);
      } else {
        holder.position.set(rec.pos[0], -rec.pos[1]);
        layer.addChild(holder);
      }
      holder.label = 'extraMesh:' + rec.go + ':' + m.formula;
      n++;
      log(`[c5] extra mesh 渲染 ${lobbyKey} ${rec.go} (${m.formula})`);
    }
  }
  if (!n) { layer.destroy({ children: true }); return; }
  if (followWrap && boneRef) {
    extraMeshTickerFn = () => {
      if (!extraMeshLayer || !extraMeshLayer.children.includes(followWrap)) return;
      const b = boneRef.bone || fb;
      if (!b) return;
      // §A2：只推 F 類共用的 followWrap（M(t)M(ref)⁻¹；layer 本身與 S 類不動）
      followWrap.position.set(b.worldX, b.worldY);
      followWrap.rotation = Math.atan2(b.b, b.a) - boneRef.rot;
      followWrap.scale.set(Math.hypot(b.a, b.b) / boneRef.sx, Math.hypot(b.c, b.d) / boneRef.sy);
    };
    boneRef.bone = fb;
    // §A3（工單33）：原寫法 `add(fn, UPDATE_PRIORITY.LOW)` 少 context 參數——LOW(-25)
    // 落在 context 槽、priority 缺省=NORMAL（誤打誤撞在 render 前但順序靠運氣）。
    // 修＝補 null context；priority 顯式 LOW+1（§A1 淨順序：update → 跟隨 → render）。
    // ⚠ 不能照字面補「LOW」：那會把跟隨搬到 render 後＝回歸（跟隨晚一幀）。
    app.ticker.add(extraMeshTickerFn, null, UPDATE_PRIORITY.LOW + 1);
  }
  extraMeshLayer = layer;
  // §A2 掛點：spine child（繼承 charScale/相機變換＝spine-px 空間；原 app.stage 掛點
  // 尺度/錨點雙錯＋follow 把整層推到 y≈−962 螢幕外）。渲染序＝skeleton 之後（在前），
  // 與原意相同；對角色的 Unity sorting 值不在 dump ⇒ 列 UNRESOLVED（rulings/A2.md §5）。
  spineObj.addChild(layer);
  log(`[c5] extra mesh 層：${lobbyKey} ${n} GO（${cand.map((r) => r.go).join('、')}）`);
}

// P5：工作頁分層次序——固定相對序 [ particleLayer（立繪後）, wpStandee, wpFrontLayer（立繪前） ]。
// 只重排這三者佔的 slot（其餘 child 如 extra mesh 不丟、不換位、相對序不變）。
function reorderWorkpageLayers() {
  if (!spine || !spine.children) return;
  const isChild = (n) => !!n && n.parent === spine;
  const A = isChild(particleLayer) ? particleLayer : null;
  const B = isChild(wpStandee) ? wpStandee : null;
  const C = isChild(wpFrontLayer) ? wpFrontLayer : null;
  const desired = [A, B, C].filter(Boolean);
  if (desired.length < 2) return;
  const kids = spine.children;
  const slots = [];
  for (let i = 0; i < kids.length; i++) if (desired.includes(kids[i])) slots.push(i);
  for (let k = 0; k < slots.length; k++) {
    if (spine.children[slots[k]] === desired[k]) continue;
    spine.setChildIndex(desired[k], slots[k]);
  }
}

function teardownLobbyParticles() {
  if (particleTickerFn) { app.ticker.remove(particleTickerFn); particleTickerFn = null; }
  if (particleBehind) { try { particleBehind.destroy({ children: true }); } catch {} particleBehind = null; }
  if (particleLayer) { particleLayer.destroy({ children: true }); particleLayer = null; }
  if (wpFrontLayer) { try { wpFrontLayer.destroy({ children: true }); } catch {} wpFrontLayer = null; }
  // 機制 A：BGFX 夾層先從 spine 的 slot 掛點摘除（removeSlotObject 清 _slotsObject 並還原
  // includeInBuild，Spine.js:670-690）再 destroy；三個模組級變數一併清空。
  if (wpBgfxLayer) {
    try { spine?.removeSlotObject?.(wpBgfxLayer); } catch {}
    try { wpBgfxLayer.destroy({ children: true }); } catch {}
    wpBgfxLayer = null;
  }
  wpBgfxComp = null; wpBgfxBoundaryName = null;
  particleSystems = [];
  wpFxApi = null;
  wpFxGates = null;
  wpFxWakeAll();
  // (e) kick／nav／hold 三支排程都登錄在 wpFxTimers，teardown 一併清除（wpReset 亦同）。
  for (const id of [...wpFxTimers]) { try { clearTimeout(id); } catch {} wpFxTimers.delete(id); }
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
    // 幀貼圖同樣要清：它只是 base source 的 frame 視圖，base 被 unload 後留著就是
    // 「已銷毀 source 的 Texture」——再進同一大廳時 frameTexture 會從快取回舊物件
    // 而整片不顯示（2026-10-26 audit）。當前大廳的鍵保留（source 還活著）。
    for (const [k, t] of particleFrameTexCache) {
      if (bases.some((bx) => k.startsWith(bx + '/'))) continue;
      particleFrameTexCache.delete(k);
      try { t.destroy(true); } catch {}
    }
  } catch {}
}

// __particleDebug：全部粒子系統的螢幕位置（實機對位仲裁用——與遊戲錄影的
// 閃爍事件比對，定案 pFrame 與 Star 家族歸屬）。
window.__particleDebug = () => {
  const out = { stars: [], others: [], iw: window.innerWidth, ih: window.innerHeight,
                lobby: typeof currentLobby === 'string' ? currentLobby : null };
  try {
    const gp = (o) => { const p = o.getGlobalPosition(); return [+p.x.toFixed(1), +p.y.toFixed(1)]; };
    out.spineOrigin = spine ? gp(spine) : null;
    const dbgLayer = layerBoneName(spine?.skeleton);
    const b = dbgLayer ? spine.skeleton.findBone(dbgLayer) : null;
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
                  // 透明佇列落點自證（particle-sort.js）：z＝容器 zIndex、
                  // force＝−1 強制前／+1 強制後／0 未觸發、behind＝在角色後容器。
                  z: sys.container.zIndex, force: sys.sortForce | 0,
                  behind: !!particleBehind && sys.container.parent === particleBehind,
                  // 繪製分支自證：Mesh＋__dsfx＝DSFX shader；Sprite＝fallback。
                  dsfx: sys.parts.some((p) => !!p.dsfx),
                  kinds: [...new Set(sys.parts.flatMap((p) => p.layers.map((L) => L.sp.constructor.name)))],
                  parts: sys.parts.slice(0, 24).map((p) => {
                    const g = p.sp.getGlobalPosition();
                    return [+g.x.toFixed(0), +g.y.toFixed(0), +p.sp.alpha.toFixed(2), p.id || 0];
                  }) };
    (/Star/.test(sys.def.name) ? out.stars : out.others).push(rec);
  }
  return out;
};

// 大廳環境粒子（特殊效果）總開關。2026-11-20 使用者裁定「遊戲怎麼做，我們就怎麼做」：
// 遊戲確實有此層（實測 277 廳／5,339 系統／268 廳有系統，且含 waterMesh 水層，
// initLobbyWater 在 initLobbyParticles 內、gate 之後），故改為**預設開**。
// 退路保留：URL fx=0 強制關（A/B／probe），或設定 localStorage ba_particles=0。
// （2026-10-26 用戶核可上架設定分頁；Star 家族同日解禁，由本開關統一管理。）
// UI 2.6（S05-F2）：fx= URL 覆寫只用於初始/探針；使用者手動切換粒子開關後，本 session 以切換為準，
// 避免「關掉開關（寫 ba_particles=0）重開設定又顯示 checked」的 UI／持久值分歧。
let _fxUrlIgnored = false;
function particlesFxEnabled() {
  if (!_fxUrlIgnored) {
    const m = /(?:[&?#])fx=([01])/.exec(location.hash + location.search);
    if (m) return m[1] === '1';
  }
  return settingsPref('ba_particles', true); // 2026-11-20 裁定：遊戲怎麼做，我們就怎麼做（預設開；fx=0 / ba_particles=0 可關）
}

// 粒子系統「會不會被畫」的**單一判準**——init 迴圈與 __particleCensus 共用同一份，
// 避免「普查用具重新實作的規則」這種自我安慰（2026-10-31）。
// 回 { reason } 表示不畫；reason 為 null 時另回 actWin 與 texName 供 init 使用。
//   inactive-no-window：自身或祖先 GO inactive，且沒有 activation 窗、也不是 intro 專屬
//                       （Unity 語意：GO 停用＝整棵子樹不渲染/不模擬）
//   no-material        ：沒有材質引用（FX/intro_fx 的空容器）
//   no-texture         ：材質沒有任何可用貼圖（連 DSFX slot 都沒有）→ 無從取樣
function particleGate(sys, pKey, mode = DSFX_MODE) {
  // 工作頁系統的分支代表窗直接帶在 sys.actWin（[0,1e9)），與其他 277 廳的
  // activation_windows 窗走同一條 actWin 判準；GO active 由 tick 端的 wpEnabled 過濾。
  const actWin = (sys.wpGroup ? sys.actWin : null)
    || (ACTIVATION_WINDOWS && ACTIVATION_WINDOWS[pKey.toLowerCase()]?.[String(sys.path_id)]) || null;
  // spine 事件開關窗（SpineEventToggleObjects）：inactive 容器由動畫事件打開，
  // 沒有 Timeline 窗。有窗＝遊戲會顯示，不得以 inactive 丟棄（工單 16 P7）。
  const toggleWin = (TOGGLE_WINDOWS && TOGGLE_WINDOWS[pKey.toLowerCase()]?.[String(sys.path_id)]) || null;
  // PSR m_Enabled=0（2026-11-03 工單 16 P1）：Unity 語意＝**模擬照跑、不渲染**。
  // 全庫 50 顆（27 廳）在產品資料卻 m_Enabled=0；Akari 4 顆 rate=1000/s 還會
  // 實際生粒子＝使用者看得到的光柱。它與 GO active 鏈無關（渲染器自己的開關），
  // 所以放在最前面。資料面：dump_lobby_particles.py 的 psrEnabled。
  if (sys.psrEnabled === false) return { reason: 'psr-off' };
  if (sys.goActive === false || sys.ancInactive === true) {
    // 沒有 activation 資料的廳（102/277）會讓「祖先 inactive 但 intro 期出現」的系統
    // 整批漏掉（全庫 37 顆，ch0092 的 particle1/particle2 就是）。intro 旗標是 dump 的
    // 名稱啟發式（鏈上有 intro* 祖先），可信度低於 timeline 窗但高於「一律丟」；tick 端
    // intro+無窗＝intro 期發射、intro 後停發自然死亡（sys.noEmit）。
    if (!actWin && !sys.intro && !toggleWin) return { reason: 'inactive-no-window' };
    // WO35 T03 裁決：37 顆 intro-fallback 裡 29 顆在 control_windows.json 有
    // ControlTrack clip 真開源（WO18 從 prefab typetree 推出），遊戲確實會畫；
    // 另 8 顆（ch0238×4／ch0155×2／ch0261×2）在 director exposed refs、ControlTrack
    // clip、m_IsActive binding、prefab Animator/Animation 四源全查無 ⇒ 遊戲不畫、
    // 舊 gate 卻照畫（product-extra）。⇒ intro 名稱還要有開源佐證才放行。
    // CONTROL_WINDOWS 未載入（缺檔／單元測試 stub）時退回舊語意，不靜默關掉整批特效。
    if (!actWin && sys.intro && !toggleWin && typeof CONTROL_WINDOWS !== 'undefined'
        && CONTROL_WINDOWS && Object.keys(CONTROL_WINDOWS).length > 1) {
      const opener = CONTROL_WINDOWS[pKey.toLowerCase()]?.[String(sys.path_id)];
      const hasOpener = Array.isArray(opener) ? opener.length > 0 : !!opener;
      if (!hasOpener) return { reason: 'intro-no-opener' };
    }
  }
  // playOnAwake=false 且沒有任何 activation 窗＝Unity 載入時不啟動（等 Timeline
  // Control 軌或腳本）。我們沒有觸發源，播了就是幽靈——ch0176 的 CameraFlash 在
  // 遊戲只於 intro 三個窗閃、我們載入即播（工單 16 G-4/P2）。全庫 7 顆：
  // ch0176 CameraFlash×2、CH0201 Star_02/03、CH0110/CH0201 的 FX（後 3 顆同時 PSR off）。
  if (sys.playOnAwake === false && !actWin && !toggleWin) return { reason: 'no-auto-play' };
  if (!sys.material || Number(sys.material.m_PathID) === 0) return { reason: 'no-material' };
  // 貼圖：sys.tex（2026-10-24 批次 dump，材質名＝common/ 檔名）→ 舊映射
  // PARTICLE_TEX_BY_MAT（per-lobby 舊檔）→ DSFX 家族的 slot 貼圖。
  // 多貼圖家族（Step_0 等）的主貼圖可以是 null（Unity def_texture="white"）——
  // 只要材質的某個 slot 有貼圖就放行，交給 shader 取樣。
  let texName = sys.tex || (PARTICLE_TEX_BY_MAT && PARTICLE_TEX_BY_MAT[String(sys.material.m_PathID)]);
  let binding = null;
  if (!texName) {
    binding = dsfxBindingFor(sys, mode);
    const t = binding && binding.textures;
    // 家族 slot 全掃（Matcap 用 _Main_Tex/_Matcap_Tex，舊版硬編四選一會把 50 顆全丟掉）
    const slotTex = t && (Object.values(t).find(Boolean));
    if (slotTex) texName = slotTex;
  }
  if (!texName) {
    // **Unity 語意**：材質沒有貼圖＝取樣預設白（1×1 white），不是「不要畫」。
    // 全庫 13 顆的材質 _MainTex 是 path 0，例如 ch0176 的 FX_MAT_Camera_Flash_3500：
    // _Color=(2.008,2.008,2.008,1)、shader=DSFX/Additive_0、blend One/Zero
    // ＝ HDR 白閃。舊版在這裡直接判 no-texture 丟掉 ⇒ 那 13 顆整顆不畫。
    // 只放行「認得出 DSFX shader 家族」的（連家族都認不出才丟）。
    if (!NOTEX_OFF && (binding || dsfxBindingFor(sys, mode))) {
      return { reason: null, actWin, toggleWin, texName: '__white' };
    }
    return { reason: 'no-texture' };
  }
  return { reason: null, actWin, toggleWin, texName };
}

// spine 事件開關窗是否在「現在」開啟（SpineEventToggleObjects）。
// 窗是動畫本地時間（[anim, t_on, t_off]），所以要用當前 track 的動畫名與
// trackTime%duration 判定；沒有在播那個動畫＝該窗不成立（容器維持關閉）。
function toggleOpenNow(windows) {
  const tracks = (spine && spine.state && spine.state.tracks) || [];
  for (const [anim, on, off] of windows) {
    for (const tr of tracks) {
      const an = tr && tr.animation && tr.animation.name;
      if (an !== anim) continue;
      const dur = (tr.animation && tr.animation.duration) || 0;
      if (!(dur > 0)) continue;
      const t = ((tr.trackTime % dur) + dur) % dur;
      if (t >= on && t < off) return true;
    }
  }
  return false;
}

function initLobbyParticles(lobbyKey) {
  teardownLobbyParticles();
  if (!particlesFxEnabled()) { log(`[particles] ${lobbyKey}: 特殊效果未啟用（fx=0 / ba_particles=0 已關閉）`); return; }
  // variant 廳（*_teen/*_gl/*_multi）無自己的 prefab——粒子層與本體共用，
  // 後綴剝離 fallback（同 flashCurves/baPostCfgFor 慣例）。
  let def = LOBBY_PARTICLES?.[lobbyKey];
  let pKey = lobbyKey;
  // 2026-10-31：資源包來的廳名帶 `Lobby` 前綴（LobbyAyane_multi），而 dump 的鍵是
  // 「剝前綴＋_home」（ayane_multi_home）。先試這個映射，再走後綴剝離 fallback。
  if (!def && /^lobby/i.test(lobbyKey)) {
    const b0 = lobbyKey.slice(5).toLowerCase();
    for (const c of [b0, b0 + '_home']) {
      if (LOBBY_PARTICLES?.[c]) { def = LOBBY_PARTICLES[c]; pKey = c; break; }
    }
  }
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
  // 工作頁（Arona_home／Plana_home）的粒子資料在 WP_DATA.fx（arona_workpage.json），
  // 不在 lobby_particles.json；仍走同一套 particleSystems／particleGate／tickLobbyParticles。
  const wpFxSceneDef = (workpageFor(lobbyKey) && WP_DATA && WP_DATA.fx)
    ? WP_DATA.fx[wpVariant === 'night' ? 'night' : 'day'] : null;
  if (!def?.systems?.length && !wpFxSceneDef?.systems?.length) {
    log(`[particles] ${lobbyKey}: 跳過（def=${def ? def.systems?.length ?? 0 : 'null'} wpFx=${wpFxSceneDef ? wpFxSceneDef.systems?.length ?? 0 : 'null'} spine=${!!spine}）`);
    return;
  }
  if (!spine) return;
  particleLayer = new Container();
  particleLayer.eventMode = 'none';
  particleLayer.label = 'lobbyParticles';
  // 診斷鉤子：像素探針（tests/particle_pixels_probe_main.js）需要直接抓粒子層。
  window.__particleLayerRef = particleLayer;
  // 系統內部狀態（探針用）：clock／emitT／burstState／noEmit／actWin。
  // 只讀不改——新接家族「綁定成功但一顆都不生」時，光看 live 分不出是
  // 發射率、burst 排程還是 activation 窗把它關掉。
  window.__particleSystemsRef = () => particleSystems.map((s) => ({
    name: s.def.name, live: s.parts.length, clock: +(s.clock || 0).toFixed(2), emitT: s.emitT,
    sim: s.def.simulationSpeed, loop: s.def.looping, dur: s.def.duration, delay: s.def.startDelay,
    rate: s.def.emissionRate, rc: s.def.emissionRateCurve,
    noEmit: !!s.noEmit, actWin: s.actWin || null, wasInWin: !!s.wasInWin,
    wpGroup: s.wpGroup || null, wpActor: s.wpActor || null,
    goPath: s.def.goPath || null,   // 2026-12-27：首頁探針要驗「互動後存活的 FxExit 系統屬於目前 actor」（*ActorFxExit 根在 goPath 裡）
    bursts: (s.burstState || []).map((b) => ({ t: b.t, cycles: b.cycles, repeat: b.repeat,
      prob: b.probability, next: b.next, firedCount: b.firedCount, firedLoop: b.firedLoop })),
    // 前 4 顆粒子的「畫面上實際大小/位置/透明度」——用來回答「有沒有生、生了多大」，
    // 光看 live 顆數看不出「活著但只有 2px」這種。
    sample: (s.parts || []).slice(0, 4).map((p) => ({
      x: Math.round(p.x), y: Math.round(p.y),
      baseSize: +(p.baseSize ?? 0).toFixed(2), sizeY: +(p.sizeY ?? 0).toFixed(2),
      draw: +(p.sp?.width ?? 0).toFixed(1),        // 畫面上實際寬（px，已乘 charScale）
      alpha: +(p.sp?.alpha ?? 0).toFixed(3), age: +(p.age || 0).toFixed(2),
    })),
    tex: s.texName || null, sizeMul: s._sizeMul ?? null,
    matColor: s.def.matColor || null, startColor: (s.def.startColor && s.def.startColor.rgba) || null,   // Landing-SPEC §4 MAT08 探針：runtime 著色真值（def＝arona_workpage.json 的 sys 物件原引用）
    // Landing-SPEC §5 探針：mesh 粒子（renderMode=4）的已解析幾何（meshGeometryFor 快取；
    // null＝走 sprite fallback）。_meshGeo 只在第一次 spawn 呼叫 meshGeometryFor 後存在。
    meshGeo: s._meshGeo === undefined ? null
      : (s._meshGeo ? { vertices: (s._meshGeo.positions?.length || 0) / 2,
          indices: s._meshGeo.indices?.length || 0 } : null),
  }));
  // __particleTrace：逐粒子 trace（唯讀）。?trace=1 或 window.__baTraceOn=true 才記錄；
  // 預設關閉＝零行為改變。spawn 時記一次完整出生參數（RNG 契約的實測值），
  // 每幀由 probe 呼叫 __particleTraceFrame() 取當前狀態——供 tools/unityref 的
  // 參考模擬器以同一出生參數重播、逐幀對照（tests/interp_trace_compare.mjs）。
  window.__baTraceOn = /(?:[&?#])trace=1/.test(location.search + location.hash);
  window.__baTraceSpawns = [];
  window.__baTraceReset = () => { window.__baTraceSpawns.length = 0; };
  window.__particleTraceFrame = () => particleSystems.map((s) => {
    // 2026-12-16：回傳並清空「自上次取樣以來的每 tick sdt」——對照器在跨多 tick 的
    // 取樣間隔要用真正逐步 sdt（只記 lastSdt 會把 0.01+0.005 拆成 3×0.005 →
    // clamp dampen 非線性 → 假分歧，CH0259 dust_1）。
    const sdtLog = (s.sdtLog && s.sdtLog.length) ? s.sdtLog.slice() : null;
    if (s.sdtLog) s.sdtLog.length = 0;
    return {
    name: s.def.name, path_id: String(s.def.path_id), clock: s.clock || 0,
    sdt: s.lastSdt || 0, sdtLog,
    floorPx: s._ax ? s._ax.floorPx : null, capPx: s._ax ? s._ax.capPx : null,
    emitT: s.emitT, noEmit: !!s.noEmit, live: s.parts.length,
    parts: s.parts.map((p) => {
      // DSFX/mesh 的 alpha 在 uniform（uAlpha），不是 sp.alpha；sp.alpha 只在出生時
      // 寫過一次 startColor，會讓 trace 讀到過期值。
      const ua = p.layers && p.layers[0] && p.layers[0].ug
        && p.layers[0].ug.uniforms && p.layers[0].ug.uniforms.uAlpha;
      return {
        id: p.id, age: p.age, life: p.life,
        x: p.x, y: p.y, q: [p.q[0], p.q[1], p.q[2]], v: [p.v[0], p.v[1], p.v[2]],
        w: p.drawW ?? p.sp?.width ?? 0, h: p.drawH ?? p.sp?.height ?? 0,
        alpha: (typeof ua === 'number') ? ua : (p.sp?.alpha ?? 0),
        frame: p.frame | 0,
        speedNow: p.speedNow || 0,
      };
    }),
    };
  });
  // 全庫普查（探針用）：對每個廳的每個系統跑**同一套** particleGate，回報
  // 「會畫 / 不畫的原因」。不依賴 spine 素材，所以能在任何一廳載入後掃全庫。
  // key 省略＝全部廳。
  window.__particleCensus = (onlyKey) => {
    const out = { total: 0, drawn: 0, dropped: {}, byLobby: {}, samples: {} };
    const keys = onlyKey ? [onlyKey] : Object.keys(LOBBY_PARTICLES || {});
    for (const k of keys) {
      const d = LOBBY_PARTICLES && LOBBY_PARTICLES[k];
      if (!d || !d.systems) { out.dropped['lobby-missing'] = (out.dropped['lobby-missing'] || 0) + 1; continue; }
      let drawn = 0;
      for (const sys of d.systems) {
        out.total++;
        const g = particleGate(sys, k);
        if (!g.reason) {
          drawn++;
          // 通過 gate 但「資料上永遠不會生粒子」：發射率 0、沒有 burst、沒有
          // rateOverDistance，也不是 subEmitter 的目標（那些由母系統觸發）。
          const rc = sys.emissionRateCurve;
          const rr = (rc && typeof rc.v === 'number') ? rc.v : (sys.emissionRate || 0);
          const noBurst = !(sys.bursts || []).some((b) => (b.count && (b.count.v ?? 1)) > 0);
          const noRod = !sys.rateOverDistance;
          if (rr <= 0 && noBurst && noRod) {
            out.neverEmits = (out.neverEmits || 0) + 1;
            (out.neverEmitsSamples || (out.neverEmitsSamples = [])).length < 8 &&
              out.neverEmitsSamples.push(`${k}/${sys.name}`);
          }
          continue;
        }
        out.dropped[g.reason] = (out.dropped[g.reason] || 0) + 1;
        (out.samples[g.reason] || (out.samples[g.reason] = [])).length < 8 &&
          out.samples[g.reason].push(`${k}/${sys.name}`);
      }
      out.drawn += drawn;
      out.byLobby[k] = { systems: d.systems.length, drawn };
    }
    return out;
  };
  // WO35 T06 唯讀匯出（零污染：只加匯出，不改任何邏輯）：給定 intro flash 時鐘 t，
  // 回傳該時刻 inWin===true 且已生粒子（parts.length>0）的系統清單＋world3d＋
  // shape.scale＋renderOrder。t 省略＝用當前 introFlashTime()（idle 時為 Infinity）。
  // inWin 與 tick 同一份語意（1e9 哨兵＝開到 ∞；toggle 窗以當前 spine 軌判定）。
  window.__baPresenceAt = (t) => {
    const ft = (t === undefined || t === null) ? introFlashTime() : Number(t);
    const tt = ft >= 0 ? ft : Infinity;
    return particleSystems.map((s) => {
      const inWin = (!s.actWin
        || s.actWin.some(([a, b]) => tt >= a && (b >= 1e9 ? true : tt < b)))
        && (!s.toggleWin || toggleOpenNow(s.toggleWin));
      return {
        pid: s.def.path_id, name: s.def.name, inWin, live: s.parts.length,
        world3d: s.def.world3d || null, world: s.def.world || null,
        shapeScale: (s.def.shape && s.def.shape.scale) || null,
        renderOrder: s.def.renderOrder ?? null,
      };
    }).filter((r) => r.inWin && r.live > 0);
  };
  // 手動生一顆（探針用）：回傳前後顆數與例外訊息。用於「burst 有跑但 live 恆 0」。
  window.__spawnTest = (name) => {
    const s = particleSystems.find((x) => (x.def.name || '').includes(name));
    if (!s) return { err: 'no such system' };
    const before = s.parts.length;
    try {
      const b = dsfxBindingFor(s.def, DSFX_MODE);
      spawnParticle(s);
      return { before, after: s.parts.length, err: null, texName: s.texName, pKey: s.pKey,
               dsfx: b ? b.family.key : null, slots: b ? b.textures : null,
               texResolved: !!particleTex(s.pKey, s.texName, s.def.matColor) };
    }
    catch (e) { return { before, after: s.parts.length, err: String(e && e.message || e) }; }
  };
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
  // ref），容器 rebase 到 (靜態−ref)：ref==setup 時 idle（骨骼=ref）＝layer 恆等＝靜態
  // 位置（「任意時刻捕捉皆精確」只在 ref==setup 時成立，§T0 起 ref 由 boneSetupRef
  // 推導＝恆為 setup）。前提：靜態=骨架 setup 時的世界位置（dump 即此）。
  const boneFollow = { bone: null, ref: null, cur: null, epoch: 0 };
  // 2026-10-25 起預設開啟：idle 已驗證與靜態 d=0.0 位精確一致（骨骼靜止在 ref），
  // intro 期依遊戲機制（All_Layer GO Follow 傳遞給整個 FX 子樹）追蹤縮放。
  // boneFollow=0 可退回純靜態（診斷用）。
  const bfOff = /(?:[&?#])boneFollow=0/.test(location.hash + location.search);
  // P2（2026-12-29 證據：notes_impact §2.2）：工作頁（Arona_home）的 68/64 顆粒子全部是
  // Arona_workpage_daytime/nighttime 骨架 GO 的子/兄弟 GO，**不跟 All_Layer 骨**（All_Layer
  // setup world=(0,−500)、20 個動畫 0 條 timeline 綁它）；layerBoneName 認到 All_Layer 會把
  // particleLayer 推到 (0,+500)（pixi yDown）→ 全部粒子低 338.46 px。工作頁停用 boneFollow。
  const bfName = !bfOff && !workpageFor(lobbyKey) && spine.skeleton ? layerBoneName(spine.skeleton) : null;
  const fb = bfName ? spine.skeleton.findBone(bfName) : null;
  if (fb) {
    boneFollow.bone = fb;
    // §T0：ref 由幽靈骨架推導（setup pose、不依賴捕捉時機）。設定面板無 introBlock
    // guard ⇒ intro 期間重入 initLobbyParticles 時 runtime bone 是 mid-intro 值，
    // 舊「任意時刻捕捉皆精確」註解只在 ref==setup 時成立（位置項 static−ref 的
    // ref 必須與靜態幾何同幀；見 boneSetupRef 上方註解）。
    boneFollow.ref = boneSetupRef(spine.skeleton, bfName) ||
                     { x: fb.worldX, y: fb.worldY,
                       sx: Math.hypot(fb.a, fb.b) || 1, sy: Math.hypot(fb.c, fb.d) || 1,
                       rot: Math.atan2(fb.b, fb.a) };
    log(`[particles] 骨骼跟隨：${bfName} ref=(${boneFollow.ref.x.toFixed(1)},${boneFollow.ref.y.toFixed(1)}) scale=${boneFollow.ref.sx.toFixed(3)}`);
  }
  // World simulationSpace 的層矩陣快取：init 就先取一次（prewarmRefill 的 World 粒子要用
  // 出生框；此刻骨骼＝setup ⇒ M=identity），並把 layer 變換立刻套上（與 tick 同式；避免
  // 第一幀前 layer 還停在 (0,0) 與 cur 不一致）。
  refreshFollowMat(boneFollow);
  if (boneFollow.bone) {
    const b0 = boneFollow.bone, r0 = boneFollow.ref;
    particleLayer.position.set(b0.worldX, b0.worldY);
    particleLayer.rotation = Math.atan2(b0.b, b0.a) - r0.rot;
    particleLayer.scale.set(Math.hypot(b0.a, b0.b) / r0.sx, Math.hypot(b0.c, b0.d) / r0.sy);
  }
  // psOnly=<regex>：單系統隔離（診斷用——一次只看一個 ParticleSystem 的視覺）
  const psOnlyRe = /(?:[&?#])psOnly=([^&\s]+)/.exec(location.hash + location.search)?.[1];
  const psOnly = psOnlyRe ? new RegExp(psOnlyRe, 'i') : null;
  // 工作頁（Arona_home／Plana_home）特效接線：同一份 particleSystems／particleGate／
  // tickLobbyParticles 引擎，只把 arona_workpage.json 的 fx.<variant>.systems 餵進來，
  // 並為每顆系統標註 GO 分支（BGFX 常駐／FxEnter／FxExit／表情 emoticonRoot）。
  const wpFxDef = wpFxSceneDef;
  const wpFxScene = wpFxDef && ((wpVariant === 'night' ? 'UIWorkAronaScene_02_Night'
    : 'UIWorkAronaScene_02_Day') + '/');
  const wpFxHolder = wpVariant === 'night' ? 'Arona_workpage_nighttime' : 'Arona_workpage_daytime';
  const wpEnterG = { enabled: false, group: 'FxEnter' };    // FxEnter 根（StandActorFxEnter）
  // 2026-12-27：FxExit 改成 per-actor 根閘（遊戲：每個 actor 的 fxExitRoot＝自己的 *ActorFxExit GO）。
  // Map<rootGO 名, { enabled, group:'FxExit', root }>；wpEnableFxExit 只開目前 state 的 actor 那個根。
  const wpExitGates = new Map();
  // BGFX 常駐（日間 SUN_Flare_00..03／夜間 Night_BGFX 8 顆；由資料欄位判斷，見 bgfxAllowed）
  const wpBgfxG = { enabled: true, group: 'BGFX' };
  const wpEmoRoot = [];                   // 表情：每 actor 的 EmoticonParent
  // 進廳 initLobbyParticles 在 wpSetState 之後才跑（waitFit 3 rAF），把已設好的
  // enter 分支窗同步到新建 sysRec。
  if (wpEnterOnBeforeInit) wpEnterG.enabled = true;
  wpFxApi = { bgfx: wpBgfxG, enter: [wpEnterG], exit: wpExitGates, emoticonRoot: wpEmoRoot };
  try { window.__wpFxApiRef = () => wpFxApi; } catch {}
  wpFxGates = { enter: !!wpEnterOnBeforeInit, exit: false, exitRoot: null, emoticonActor: null, variant: wpVariant };
  // pFrame：GO 空間 ↔ spine 空間的 y 符號。靜態資料無法定案（SkeletonUtility
  // 的映射方向未證實）——legacy（預設）＝舊慣例 −y；flip＝另一候選 +y。
  // 待一張遊戲截圖以 psOnly 對位仲裁（Q&A 協議）。
  const PF = /(?:[&?#])pFrame=(\w+)/.exec(location.hash + location.search)?.[1] || 'legacy';
  const ySign = PF === 'flip' ? 1 : -1;
  // 用戶裁定（2026-10-11）：四芒星閃爍（Star_01-04）移除——做在程式層而非改
  // lobby_particles.json（assets/data 由 private pack 串流，改資料檔會被同步
  // 覆寫）。Star 家族 2026-10-26 用戶核可解禁——與其他粒子統一由實驗性
  // 開關（ba_particles）管理，不再個別封鎖。
  for (const sys of (def ? def.systems : [])) {
    const wpBgfx = !!(wpFxDef && sys.wpGroup === 'BGFX');
    const gate = particleGate(sys, pKey);
    if (gate.reason) {
      if (gate.reason === 'no-texture') log(`[particles] 無貼圖映射: ${sys.name} mat=${sys.material && sys.material.m_PathID}`);
      continue;
    }
    const { actWin, toggleWin, texName } = gate;
    if (psOnly && !psOnly.test(sys.name)) continue;
    const container = new Container();
    container.eventMode = 'none';
    // sortMode（2026-11-23）：Unity ParticleSystemSortMode
    //   0=None／1=Distance／2=OldestInFront／3=YoungestInFront／4=Depth。
    // 引擎的系統內順序是「插入順序＝最新在最前」，等於 YoungestInFront，所以：
    //   mode 2 → 要反過來（越老越前）；mode 1/4 → 按深度 z（z 越大越近相機）；
    //   mode 3 已符合；mode 0 是 Unity 的「不排序」，維持插入順序。
    // 全庫只有 23 顆是 2、2 顆是 1、17 顆是 4（後者 additive 可交換）。
    // 只對這些開啟容器內排序（Pixi 每幀排序有成本）。?sortmode=0 回舊行為（A/B）。
    const sm = sys.renderer?.sortMode;
    const drawZMode = SORTMODE_OFF ? null
      : sm === 2 ? 'oldest' : (sm === 1 || sm === 4) ? 'depth' : null;
    if (drawZMode) container.sortableChildren = true;
    // 系統原點：dump world3d／world＝相對 SkeletonUtility root（骨架原點）的
    // prefab 根空間位置＝編輯單位（1 單位 = 1 px，2026-10-27 定案）；y 符號見 pFrame。
    // 骨骼跟隨時 rebase：容器＝絕對位置−骨骼參考位置（layer 每幀補回骨骼 delta）。
    // 位置：world3d（3D 鏈累積，含 All_Layer/particle 的旋轉與非均勻縮放）
    // 優先；透視 kz=D/(D−z)——z 朝相機放大、遠離縮小（airi 櫻花樹 z=−248m＝遠景）。
    // D=21.8 世界單位＝8720 spine px：fov 10°＋1 spine px=0.0025 單位（S* 推導，
    // 夜班工單 2 native/FORMULA.md 公式 1 副產物）取代舊 fitScene 擬合值 12000；
    // hanako 全系統 z≈0（kz≤1.0013）→ 行為不變。無 world3d 時退回 2D world。
    const w3 = sys.world3d;
    let bx0, by0, kz = 1;
    if (w3) {
      // world3d 已是 px（dump 端 100/A 換算過）；kz 的 D=8720 px 不變。
      kz = 8720 / Math.max(500, 8720 - (w3[2] || 0));
      bx0 = w3[0] * kz;
      by0 = -(w3[1]) * kz;
    } else {
      bx0 = sys.world[0];
      by0 = ySign * sys.world[1];
    }
    if (wpBgfx) container.position.set(bx0, by0);
    else if (boneFollow.bone) container.position.set(bx0 - boneFollow.ref.x, by0 - boneFollow.ref.y);
    else container.position.set(bx0, by0);
    // 透明佇列 back-to-front：z<−0.05m 的系統排序在角色之後（被蓋住）；
    // z≥0（含 z=0 同平面）照舊前景。hanako 全系統 z≈0→行為不變（迴歸安全）。
    // 透明佇列（2026-10-26 audit 修正）：遊戲同一 sorting layer、spine MeshRenderer
    // m_SortingOrder=0（dump 實測 <X>_home/water MeshRenderer order=0；Glow SR=6）→
    // 粒子 PSR 的 m_SortingOrder 才是真排序鍵：order>0 一律在角色前、order<0 一律
    // 在後、order=0 同層由距離決定（z<0 在後）。舊版只用 z 規則 → 2723 顆 order>0
    // （含 airi boke_R_3 的 order=1、z=−0.9）被錯放到背後、55 顆 order<0（star
    // intro 家族 order=−2）被錯放到前面。舊資料無 renderOrder → 退回純 z 規則。
    const zWorld = w3 ? (w3[2] || 0) : 0;
    // sortingFudge 排序權重（renderer/particle-sort.js）：|fudge|≥1000 當「強制前/後」
    // 布林旗標（夜班 4 FUDGE.md §7／夜班 5 FUDGE_N3：k×fudge 浮點深度不存在）。
    // 修正實例：ch0302 的 boke（order=6）原本壓在煙火（order=0、fudge=−50000）之上。
    const sortKey = particleSortKey({
      renderOrder: sys.renderOrder,
      renderFudge: FUDGE_MODE === 'off' ? 0 : sys.renderFudge,
      zWorld,
    });
    if (sortKey.behind && particleBehind) particleBehind.addChild(container);
    else particleLayer.addChild(container);
    container.zIndex = sortKey.zIndex;
    const sysRec = { def: sys, texName, pKey, intro: !!sys.intro, actWin, toggleWin, wasInWin: true, boneFollow, container, parts: [], emitT: 0,
                     drawZMode,
                     // World simulationSpace（R1 PROVEN：moveWithTransform＝simulationSpace enum；
                     // 0=Local、1=World、2=Custom（本庫 0 顆）；worldSim=0 可整批關回 A/B）。
                     worldSim: !WORLD_SIM_OFF && (sys.moveWithTransform === true || sys.moveWithTransform === 1),
                     rng: sysRng(sys), kz, subs: null, trail: null, trailDraw: null, lastEmitPos: null, rodAcc: 0, sortForce: sortKey.force,
                     alignDir: !!((sys.shape?.enabled !== false) && sys.dirMod && sys.dirMod.align),
                     burstState: (sys.bursts || []).map((b) => ({ ...b, next: b.t, firedLoop: -1 })) };
    // 軸安全閥旗標（見 sysAxes.zSane）：先算一次，否則 spawn 前 sys._ax 不存在→日誌
    // 會誤報 0（2026-10-26 修；旗標 2026-10-27 由 axOk 改為 zSane）。
    sysRec.axZOff = !sysAxes(sysRec).zSane;
    particleSystems.push(sysRec);
  }
  if (wpFxDef) {
    // 工作頁 fx 系統 appended 到既有引擎（粒子開關已由 particlesFxEnabled 守門）。
    let wpAdded = 0, wpFiltered = 0;
    const wpPKey = wpVariant === 'night' ? 'arona_workpage_nighttime' : 'arona_workpage_daytime';
    // P3（notes_native_p2 §4.1–4.2；level1 MB#168 UIRoot.UpdateScale 0x1C4DC24）：
    // 工作頁 UI Root 執行期尺度：scalingStyle=2、manualWidth=2960、manualHeight=1440（Fit）；
    // activeHeight = round(aspect < 2960/1440 ? 2960/aspect : 1440)（get_activeHeight 0x1C4D4DC）
    // → localScale S = 2/activeHeight → 1/S = activeHeight/2 = wpLc
    // （1920×1040 → 1603/2 = 801.5；1920×1080 → 1665/2 = 832.5）。序列化 0.0007864727 是舊殘值。
    // scalingMode=1（Local）粒子世界尺寸換算 UI-local px 要乘 1/S＝wpLc（不是 PSLOCAL=400）。
    const sw = app.screen?.width || 1920, sh = app.screen?.height || 1040;
    const asp = sh > 0 ? sw / sh : (1920 / 1040);
    const wpActiveH = Math.round(asp < (2960 / 1440) ? 2960 / asp : 1440);
    const wpLc = wpActiveH / 2;
    // P5（notes_impact §3.4）：工作頁立繪前層——FxEnter/FxExit 非 POS（MeshTri 剪影 RQ 3000、
    // Ring Blk_Arona_04 RQ 3000、Ring Touch_Tri_2 RQ 4550）在遊戲中畫在立繪前；BGFX（layer 12）
    // 與 Emotion（RQ 2998）在立繪後（留在 particleLayer）。spine.children 次序固定
    // [ particleLayer, wpStandee, wpFrontLayer ]（見 reorderWorkpageLayers）。
    if (!wpFrontLayer) {
      wpFrontLayer = new Container();
      wpFrontLayer.eventMode = 'none';
      wpFrontLayer.label = 'wpFrontParticles';
      wpFrontLayer.sortableChildren = true;
      spine.addChild(wpFrontLayer);
    }
    // 機制 A（2026-12-29）：BGFX 夾層掛載。頁表 wpFxDef.pageQueues（arona_workpage.json：頁名→RQ）
    // 查出「最後一個 pq<2999 且全動畫 alpha 永不≤0 的 slot」（computeWorkpageBgfxBoundary）；
    // 找到就以 spine.addSlotObject 插進 drawOrder（夜 slot 31 BG_floor／日 slot 2 Black_Waterlight_01），
    // 並墊 wpBgfxComp 補償子容器；找不到（無頁表／無安全邊界）→ 保持 null，BGFX 退回 particleLayer。
    {
      const wpPageQueues = wpFxDef.pageQueues || null;
      const wpBoundary = wpPageQueues ? computeWorkpageBgfxBoundary(wpPageQueues, 2999) : null;
      const wpBSlot = wpBoundary && spine?.skeleton ? spine.skeleton.findSlot(wpBoundary.slotName) : null;
      if (wpBoundary && spine?.addSlotObject && wpBSlot) {
        try {
          wpBgfxLayer = new Container();
          wpBgfxLayer.eventMode = 'none';
          wpBgfxLayer.label = 'wpBgfxSandwich';
          spine.addSlotObject(wpBSlot, wpBgfxLayer);   // API 自己設 includeInBuild=false（Spine.js:653）
          wpBgfxComp = new Container();
          wpBgfxComp.eventMode = 'none';
          wpBgfxComp.label = 'wpBgfxComp';
          wpBgfxLayer.addChild(wpBgfxComp);
          wpBgfxBoundaryName = wpBoundary.slotName;
          wpBgfxCompensate();   // 掛載當下立即套 M⁻¹（addSlotObject 內已跑過 updateSlotObject）
          window.__wpBgfxLayerRef = wpBgfxComp;
          log(`[wp-sandwich] ${lobbyKey}/${wpVariant}: BGFX 夾層插 slot[${wpBoundary.index}] ${wpBoundary.slotName}（頁 ${wpBoundary.page} pq=${wpBoundary.pageQueue} → RQ${wpBoundary.cutoffQueue}）`);
        } catch (e) {
          try { spine.removeSlotObject?.(wpBgfxLayer); } catch {}
          try { wpBgfxLayer?.destroy({ children: true }); } catch {}
          wpBgfxLayer = null; wpBgfxComp = null; wpBgfxBoundaryName = null;
          try { delete window.__wpBgfxLayerRef; } catch {}
          log('[wp-sandwich] 掛載失敗退回 particleLayer: ' + (e?.message || e));
        }
      } else {
        log(`[wp-sandwich] ${lobbyKey}/${wpVariant}: 無安全邊界（pageQueues=${!!wpPageQueues} boundary=${wpBoundary ? wpBoundary.slotName : null}）→ BGFX 退回 particleLayer`);
      }
    }
    // (a) 2026-12-27（主線 22:55 夜間目視＋bgfx_diag4 定案）：BGFX 的資料過濾＝
    // **尊重 GO 狀態窗**：psrEnabled≠false、有真實貼圖（非 ParticlesUnlit 容器 PS）、
    // 且該 GO 分支真的 active（goActive!==false 且 !ancInactive）。
    // 舊版不查 goActive/ancInactive，把停用的 FX_UIWorkAronaScene_01_Day_BGFX_1 子樹
    // （8 顆全 ancInactive=True，含日間 Floor Shadow／Floor 01）也放進場＝白天炸出
    // 2 層 5200×5200 白十字光＋左側 Floor Shadow 大矩形；夜間也多放 6 顆 ancInactive
    // 的舊副本（正確＝夜間 8 顆 BGFX／日間 4 顆，主線逐顆核對過）。
    // FxEnter／FxExit／表情群組是靠 actor 狀態窗動態切換的，**不**吃這條 ancInactive
    // 過濾（它們的 ancInactive 是 prefab 初始值，runtime 由 wpEnableFxEnter／Exit／
    // PlayEmoticon 開關——見 bgfxAllowed 只對 group==='BGFX' 呼叫）。
    const bgfxAllowed = (s) => {
      if (s.psrEnabled === false) return false;
      if (s.tex === 'ParticlesUnlit') return false;   // BGFX 分支根本身的空 PS
      if (s.goActive === false || s.ancInactive === true) return false;
      const parts = (s.goPath || '').slice(wpFxScene.length).split('/');
      return parts.length > 1;                       // 排除場景根下的 BGFX 分支根自己
    };
    for (const s0 of wpFxDef.systems) {
      const goPath = s0.goPath || '';
      if (wpFxScene && !goPath.startsWith(wpFxScene)) { wpFiltered++; continue; }
      const parts = goPath.slice(wpFxScene.length).split('/');
      let group = s0.group || 'BGFX';
      if (group === 'BGFX' && !bgfxAllowed(s0)) { wpFiltered++; continue; }
      if (group !== 'BGFX' && group !== 'FxEnter' && group !== 'FxExit' &&
          group !== 'FX_Blk_Arona_UIWork_Emotion') { wpFiltered++; continue; }
      let actor = s0.actor || null;
      let fxRoot = null;   // FxEnter／FxExit 的根 GO 名（goPath 裡 *ActorFxEnter／*ActorFxExit 那段）
      if (group === 'FX_Blk_Arona_UIWork_Emotion') {
        const ai = parts.indexOf('EmoticonParent');
        if (ai > 0) actor = parts[ai - 1];
      } else if (group === 'FxEnter' || group === 'FxExit') {
        // 根 GO 名＝goPath 裡 *FxEnter／*FxExit 那段（含夜間 BothWatchSkyFxExit——不是 *ActorFxExit）
        const hi = parts.findIndex((p) => /Fx(Enter|Exit)$/.test(p));
        if (hi >= 0) fxRoot = parts[hi];
        if (hi >= 0 && !actor) actor = parts[hi];
      }
      const wpBgfx = group === 'BGFX';
      let emoG = null;
      if (group === 'FX_Blk_Arona_UIWork_Emotion') {
        emoG = wpEmoRoot.find((x) => x.actor === actor);
        if (!emoG) { emoG = { actor, enabled: false }; wpEmoRoot.push(emoG); }
      }
      // FxExit：per-actor 根閘（wpExitGates：root GO 名 → gate）。wpEnableFxExit 只開目前 state 的 actor 那個。
      let exitGate = null;
      if (group === 'FxExit') {
        const key = fxRoot || '';
        exitGate = wpExitGates.get(key);
        if (!exitGate) { exitGate = { enabled: false, group: 'FxExit', root: fxRoot }; wpExitGates.set(key, exitGate); }
      }
      // particleGate 是「會不會被畫」的單一判準（init／普查／任何系統共用）。
      // 工作頁 GO 分支沿用 actWin 窗語意：[0,1e9) 代表分支代表窗（gate 放行），
      // 實際 ON/OFF 由 g.enabled（wpEnabled）在同一個 inWin 判定內過濾；BGFX 四顆常駐。
      const sys = Object.assign({}, s0, {
        wpGroup: group, wpBgfx, pKey: wpPKey,
        goActive: wpBgfx ? true : false,
        ancInactive: false,
        intro: false,
        actWin: wpBgfx ? null : WP_WIN_ON,   // gate 放行；sysRec 的 GO active 由 wpEnabled 決定
        // dumper 把材質名放進 sys.tex；引擎的 particleTex() 查的是貼圖名 →
        // 由 matSlots 的正規槽位取出真貼圖名（_Tex_Main／_Texture／_Tex_Mask）。
        tex: (s0.matSlots && ((s0.matSlots._Tex_Main || s0.matSlots._Texture || s0.matSlots._Tex_Mask)?.tex)) || s0.tex,
      });
      const gate = particleGate(sys, wpPKey);
      if (gate.reason) {
        log(`[particles] workpage gate 丟棄 ${group}/${s0.name} reason=${gate.reason} tex=${s0.tex}`);
        wpFiltered++;
        continue;
      }
      const container = new Container();
      container.eventMode = 'none';
      const sm = sys.renderer?.sortMode;
      if (sm === 2) container.sortableChildren = true;
      const w3 = sys.world3d;
      let bx0, by0, kz = 1;
      if (w3) {
        // P4（notes_native_p2 §4.4）：工作頁透視 kz＝wpZc/(wpZc + z_ui_local)（z 越大越遠→縮小）；
        // wpZc＝UI Root z 11.43 world ÷ S＝11.43×wpLc UI-local 單位（1/S＝wpLc＝801.5 @1920×1040；
        // 常數＝WP_UI_ROOT_Z，見 WP_PERSP_GRID 旁註解）。
        // 支點＝攝影機軸＝UI Root local (0,0)＝骨架 (0,962)（Arona_workpage_daytime GO local pos (0,−962)）。
        // z=0 → kz=1、by0=−w3[1] 逐位不變；只影響 z≠0 的 7 顆（日 1／夜 6）。
        const wpZc = WP_UI_ROOT_Z * wpLc;
        kz = wpZc / (wpZc + (w3[2] || 0));
        bx0 = w3[0] * kz;
        by0 = -(962 + (w3[1] - 962) * kz);
      } else {
        bx0 = sys.world[0];
        by0 = ySign * sys.world[1];
      }
      // 工作頁 BGFX 不在骨架 GO 底下（world 已是 UI px＝scene 根座標），不減 boneFollow.ref。
      container.position.set(bx0, by0);
      // 0b（2026-12-27 主線夜間目視＋bgfx_diag4；00:40 主線複核修正尺度）：renderer.
      // alignment=2（Local）的粒子在遊戲裡是「發射器本地 XY 平面」的 quad——本地 X/Y
      // 軸經 GO 鏈旋轉後投影成 dump 的 vAxes（**1 本地單位 = 幾 px**，含鏈上 700 倍尺度）。
      // 夜間 Floor Shadow 的 vAxes 兩軸都接近水平（[536,−38]／[449,78]）＝quad 貼在地面、
      // 幾乎側視，畫面上只該有約 400px 高的貼地漸層板；舊版把 W×H 畫成直立矩形再轉 90°
      // ＝2186×3643px 硬邊半透明矩形蓋住左側普拉娜。
      // 繪製端粒子的本地頂點**已乘過 fullNet**（size = startSize×fullNet×pxu×kz ≈ px 尺度）
      // → 容器矩陣必須是**無因次**投影：vAxes / (fullNet×kz)，否則雙重乘 ~700 倍＝幾十萬
      // 像素甩出畫面（00:40 主線複核抓到的數字問題）。套用條件＝「本地 XY 平面真的傾進
      // 3D」：兩軸非正交（|cross|/(|AXx|·|AXy|) < 0.85）或 z 軸有實長（|VA[2]| >
      // 0.1·scaleDiv）——夜間 8 顆裡只有 Floor Shadow 命中（|sin|=0.242、zLen=695），
      // 正交的 Floor 01 系列／Floor Shadow_1（2D Z 旋轉，|sin|=1.000、zLen=0）不套、
      // 維持直立 quad。粒子本體的 startRotation 在平面內旋轉（sp.rotation 逐幀照舊），
      // 容器矩陣再把本地 XY 映射到地面投影——順序即 Unity Local 語意。
      {
        const VA = Array.isArray(sys.vAxes) && sys.vAxes.length === 3 ? sys.vAxes : null;
        if (wpBgfx && VA && sys.renderer && sys.renderer.alignment === 2) {
          const AXX = [VA[0][0], VA[0][1]], AXY = [VA[1][0], VA[1][1]];
          const cross = AXX[0] * AXY[1] - AXX[1] * AXY[0];
          const lx = Math.hypot(AXX[0], AXX[1]), ly = Math.hypot(AXY[0], AXY[1]);
          const scaleDiv = (sys.fullNet ?? 1) * (sys.pxu ?? 1) * kz;
          const zLen = Math.hypot(VA[2][0], VA[2][1]);
          const tilted = (lx > 1e-6 && ly > 1e-6 && Math.abs(cross) / (lx * ly) < 0.85)
            || zLen > 0.1 * scaleDiv;
          if (tilted && scaleDiv > 1e-6) {
            // 旗標（不寫死系統名）：tilted 容器把 local +y 映到 −AXY ⇒ aUV.y=1−v_U（UV v 鏡射），
            // tick 的 DSFX 分支據此補償 uCD[1]（notes_fs_cull_color §1.7）。
            sys._wpTilted = true;
            // 機制 B（2026-12-29）：有 3×3 axes3d 時走「逐頂點 3D 透視網格」——container 保持單純平移
            // (bx0,by0)＋單位旋轉/縮放（container.position.set 在上方），不再用扭曲的 2D 仿射容器矩陣
            // （舊版無 keystone：Floor Shadow 比 Unity 投影大 ~1.5-1.8×、上移 ~130px，見 notes_night_prefab_audit §1.7）。
            // 旗標不寫死系統名：任何工作頁 BGFX tilted 且有 axes3d 的系統皆走（目前命中夜 Floor Shadow）。
            if (Array.isArray(s0.axes3d) && s0.axes3d.length === 3) {
              sys._wpPersp3d = true;
              sys._wpAxes3d = s0.axes3d;
              sys._wpZc = WP_UI_ROOT_Z * wpLc;
              sys._wpPivot = (sys.renderer && sys.renderer.pivot) || [0, 0, 0];
            } else {
              // 相容退路（舊資料無 axes3d）：維持 P1 的無因次 2D 仿射矩陣（det = cross/scaleDiv² > 0）。
              try {
                container.setFromMatrix(new Matrix(
                  AXX[0] / scaleDiv, -AXX[1] / scaleDiv,
                  -AXY[0] / scaleDiv, AXY[1] / scaleDiv, bx0, by0));
              } catch { /* 舊 Pixi 無 setFromMatrix → 維持直立 quad */ }
            }
          }
        }
      }
      const sortKey = particleSortKey({ renderOrder: sys.renderOrder,
        renderFudge: FUDGE_MODE === 'off' ? 0 : sys.renderFudge, zWorld: w3 ? (w3[2] || 0) : 0 });
      // P5：FxEnter/FxExit 非 POS（s0.tex !== 'ParticlesUnlit'；POS 的 sys.tex 會被 matSlots
      // 覆寫成 'Default-Particle'，故用原始 s0.tex 判）→ wpFrontLayer（立繪前）；
      // 機制 A：BGFX 進 wpBgfxComp 夾層（若已掛載；否則退回 particleLayer）；Emotion／POS 留 particleLayer。
      // zIndex：Touch_Tri 2（material m_PathID 7038234006417956607，RQ 4550）＝1 必在最前，
      // 其餘（RQ 3000）＝0；wpFrontLayer.sortableChildren=true。
      const wpFront = !!wpFrontLayer && (group === 'FxEnter' || group === 'FxExit') && s0.tex !== 'ParticlesUnlit';
      if (wpFront) {
        wpFrontLayer.addChild(container);
        container.zIndex = String(s0.material?.m_PathID) === '7038234006417956607' ? 1 : 0;
      } else if (wpBgfx && wpBgfxComp) {
        // 機制 A：BGFX（日 4／夜 8 顆）掛進夾層補償容器——畫在 Spine 頁 `..._2_2`（RQ2997）之後、
        // 頁 `..._2`（RQ2999：教室牆/窗框/置物櫃/桌椅）之前；Emotion／POS 仍留 particleLayer。
        wpBgfxComp.addChild(container);
        container.zIndex = sortKey.zIndex;
      } else {
        if (sortKey.behind && particleBehind) particleBehind.addChild(container);
        else particleLayer.addChild(container);
        container.zIndex = sortKey.zIndex;
      }
      const wpEnabled = wpBgfx ? !!wpBgfxG.enabled : false;
      const wpTex = gate.texName;
      const sysRec = { def: sys, texName: wpTex, pKey: wpPKey,
        // BGFX 常駐（無窗）；FxEnter／FxExit／表情帶代表窗 [0,1e9)，
        // GO active 由 wpEnabled 在同一個 inWin 判定內過濾。
        actWin: wpBgfx ? null : WP_WIN_ON, toggleWin: null,
        wasInWin: false, boneFollow: { bone: null, ref: null, cur: null, epoch: 0 },
        container, parts: [], emitT: 0,
        wpGroup: group,
        wpLocalScale: wpLc,   // P3：工作頁 1/S（UIRoot activeHeight/2）→ sysAxes 的 scalingMode=1 lc
        get wpEnabled() {
          if (group === 'BGFX') return !!wpBgfxG.enabled;
          if (group === 'FxEnter') return !!wpEnterG.enabled;
          if (group === 'FxExit') return !!(exitGate && exitGate.enabled);   // per-actor 根閘（2026-12-27）
          if (group === 'FX_Blk_Arona_UIWork_Emotion') return !!(emoG && emoG.enabled);
          return false;
        },
        wpBgfx, wpActor: actor,
        drawZMode: sm === 2 ? 'oldest' : null, worldSim: false, rng: sysRng(sys), kz,
        subs: null, trail: null, trailDraw: null, lastEmitPos: null, rodAcc: 0,
        sortForce: sortKey.force,
        alignDir: !!((sys.shape?.enabled !== false) && sys.dirMod && sys.dirMod.align),
        burstState: (sys.bursts || []).map((b) => ({ ...b, next: b.t, firedLoop: -1 })) };
      sysRec.axZOff = !sysAxes(sysRec).zSane;
      particleSystems.push(sysRec);
      wpAdded++;
    }
    log(`[particles] workpage(${wpVariant}): ${wpAdded} 系統（BGFX ${particleSystems.filter((s) => s.wpBgfx).length}, ` +
        `FxEnter ${particleSystems.filter((s) => s.wpGroup === 'FxEnter').length}, ` +
        `FxExit ${particleSystems.filter((s) => s.wpGroup === 'FxExit').length}, ` +
        `Emotion ${particleSystems.filter((s) => s.wpGroup === 'FX_Blk_Arona_UIWork_Emotion').length}）過濾 ${wpFiltered}`);
    reorderWorkpageLayers();   // P5：固定 [ particleLayer, wpStandee, wpFrontLayer ]
  }
  // 子發射器目標解析（SubModule，2026-10-27 第四輪）：同廳 path_id → sysRec。
  // 找不到（跨 prefab／無材質被濾）＝略過；自我引用不建（防遞迴）。
  {
    const byPath = new Map(particleSystems.map((r) => [String(r.def.path_id), r]));
    let nSub = 0;
    for (const r of particleSystems) {
      const subs = r.def.subEmitters;
      if (!Array.isArray(subs)) continue;
      const list = [];
      for (const se of subs) {
        const tg = byPath.get(String(se.target));
        if (tg && tg !== r) list.push({ type: se.type, prob: se.probability ?? 1, props: se.properties | 0, tgt: tg });
      }
      if (list.length) { r.subs = list; nSub += list.length; }
    }
    if (nSub) log(`[particles] 子發射器連結 ${nSub} 條（birth 為大宗；death/collision 未有事件，略）`);
  }
  if (!particleSystems.length) {
    // 三個空容器都要拆（舊版只拆前景層，particleBehind 會留在 spine.parent 下累積）
    particleLayer.destroy(); particleLayer = null;
    if (particleBehind) { particleBehind.destroy({ children: true }); particleBehind = null; }
    if (wpFrontLayer) { try { wpFrontLayer.destroy({ children: true }); } catch {} wpFrontLayer = null; }
    // 機制 A：空系統早退也要先摘 slot 掛點再拆夾層（否則 spine._slotsObject 留殘骸、下次 addSlotObject 衝突）
    if (wpBgfxLayer) {
      try { spine?.removeSlotObject?.(wpBgfxLayer); } catch {}
      try { wpBgfxLayer.destroy({ children: true }); } catch {}
      wpBgfxLayer = null;
    }
    wpBgfxComp = null; wpBgfxBoundaryName = null;
    log(`[particles] ${lobbyKey}: 全系統被濾`); return;
  }
  particleLayer.sortableChildren = true;   // 依 renderOrder 排序（同 sorting layer 內）
  if (particleBehind) particleBehind.sortableChildren = true;
  // prewarm 填充（見下方模組級 prewarmRefill）：init 只對 t=0 在窗內者填。
  // 工作頁 FxEnter／FxExit／表情是 OnEnable 一次性觸發，init 時不 prewarm（等門開重播）。
  for (const sys of particleSystems) {
    if (sys.wpGroup && (!sys.wpEnabled || !sys.wpBgfx)) continue;
    if (sys.actWin && !sys.actWin.some(([a, b]) => 0 >= a && 0 < b)) continue;
    if (sys.toggleWin && !toggleOpenNow(sys.toggleWin)) continue;
    prewarmRefill(sys);
  }
  log(`[particles] ${lobbyKey}: ${particleSystems.length} 系統（Star=${particleSystems.filter(p=>p.def.name.startsWith('Star')).length} boke=${particleSystems.filter(p=>p.def.name.startsWith('boke')).length} dust=${particleSystems.filter(p=>p.def.name.startsWith('dust')).length}）DSFX=${particleSystems.filter(p=>dsfxBindingFor(p.def, DSFX_MODE)).length} 排序強制=${particleSystems.filter(p=>p.sortForce).length} z 軸離群=${particleSystems.filter(p=>p.axZOff).length}（該些系統不套 startSpeed+Z；其餘已在 px 幀＝全部套用 orbital/radial/速度上限）`);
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
    // Mask／Distort 家族的 fragment 用 _Time.yy 做捲動（Unity 慣例 (t/20,t,2t,3t)），
    // 每幀寫一次共享 uniform，不逐粒子更新。
    updateDsfxTime(now / 1000);
    tickLobbyParticles(dt);
    tickLobbyWater(dt);
  };
  // 工單 24：資料鍵用已正規化的 pKey（hanako_home，LOBBY_PARTICLES 的鍵），
  // 貼圖目錄用原始 lobbyKey（Hanako_home，assets/particles/ 下是大小寫保留）。
  // 舊版 waterMesh 恆 null 沒差，現在兩者都要對才查得到、載得到。
  initLobbyWater(pKey, lobbyKey);
  // §A1：priority=LOW+1（render 前、spine internalUpdate(NORMAL) 後）——補償與粒子
  // 跟隨讀到的是本幀 update 後的骨骼值、render 用的也是同幀值（舊 LOW＝render 後
  // 才補償＝晚一幀，見 rulings/A1.md §1 順序表）。
  app.ticker.add(particleTickerFn, null, UPDATE_PRIORITY.LOW + 1);
}

// prewarm 填充（Unity looping+prewarm=True＝開場已播完一個迴圈）：近似＝穩態
// 人口 rate×平均壽命（上限 maxParticles），出生時間均勻撒在生命週期。bursts 補
// t=0 無限批殘留（native 公式 5＝夜班工單 2：prewarm 模擬一個 duration，cycles=0
// burst 每 repeat 發一次含 t=0 → 穩態殘留=最後 ceil(life/repeat) 批共存；boke
// 開場一波，舊版缺此）。模組級＝activation 窗開啟瞬間（tickLobbyParticles
// gating 轉入）也要重填；貼圖未載入時略過——steady state 數秒內自然到達。

// trace 用：把 prewarm 粒子的 preAge 寫進它的 spawn record（compare 需要知道
// 「prewarm 模擬了多少 age」才能用正確步長重播；R2：prewarm 步長=1/60）。
function markPrewarmAge(p) {
  const sr = window.__baTraceSpawns;
  if (!sr || !sr.length) return;
  for (let i = sr.length - 1; i >= 0 && i >= sr.length - 4; i--) {
    if (sr[i] && sr[i].id === p.id) { sr[i].preAge = p.age; break; }
  }
}
// prewarm 用：把粒子從 age=0 推進到 age（q/v 是 GO 空間真值，tick 會由 q 算螢幕座標）。
// 2026-12-16：改走完整運動模擬（force→radial→gravity→orbital→spd→clamp→drag→積分，
// 與 tick 14314-14510 同一條式子），不再只是 q += v·spd·kV·age 的線性外推——舊版
// 忽略 orbital/force/radial/clamp，載入或入窗瞬間（prewarmRefill）的粒子位置/速度
// 與 Unity 的「向前模擬一個 duration」（native 0x9535c0..，FORMULAS.md 公式 5）不符。
// 實測：CH0172 Oil_02/Oil_04、CH0252 Dust_F_1、CH0259 F_boke_1、CH0334 F_boke_*（prep/r2_trace_findings.md）。
// 步長＝1/60 固定（native prewarm 步長＝Time.fixedDeltaTime，非 simulationSpeed/60；R2）；上限 4096 步。
// spd 只乘在當步速度上、不寫回 p.v（F2 double-apply 修正維持：tick 每步各乘一次 spd）。
function prewarmAdvance(sys, p, age) {
  if (!p.v || !(age > 0)) return;
  const ax = sys._ax || (typeof sysAxes === 'function' ? sysAxes(sys) : null);
  const kV = (ax && ax.kV != null) ? ax.kV : (sys.kV ?? 1);
  // 2026-12-17 R2 native：prewarm 每步步長 = Time.fixedDeltaTime（不是 simulationSpeed/60；
  // simulationSpeed 在 native 是輸出時間的除數，不乘進 dt）。引擎以 1/60 固定步近似
  // fixedDeltaTime（R2 §6：若 fixedDeltaTime=1/60 則 1/60 才是對的）。
  const step = 1 / 60;
  const n = Math.max(1, Math.min(4096, Math.round(age / step)));
  const dt = age / n;
  const q = p.q, v = p.v;
  for (let i = 0; i < n; i++) {
    const tLocal = p.life > 0 ? ((i + 1) * dt) / p.life : 0;
    if (p.f) { v[0] += p.f[0] * dt; v[1] += p.f[1] * dt; v[2] += p.f[2] * dt; }
    const oc = p.orbC;
    const qx = q[0] - (oc ? oc[0] : 0);
    const qy = q[1] - (oc ? oc[1] : 0);
    const qz = q[2] - (oc ? oc[2] : 0);
    if (p.rad) {
      const L = Math.hypot(qx, qy, qz);
      if (L > 1e-6) { const kk = p.rad * dt / L; v[0] += qx * kk; v[1] += qy * kk; v[2] += qz * kk; }
    }
    if (p.gravCurve || p.gravWorld) {
      let gWorld = 0;
      if (p.gravCurve) gWorld = mmcAt(p.gravCurve, tLocal, () => p.gradU) * 9.81 * GRAV_MUL;
      else if (p.gravWorld) gWorld = p.gravWorld;
      if (gWorld) {
        const gL = p.gravRot ? worldToLocal(p.gravRot, [0, -gWorld, 0]) : [0, -gWorld, 0];
        v[0] += gL[0] * dt; v[1] += gL[1] * dt; v[2] += gL[2] * dt;
      }
    }
    let vx = v[0], vy = v[1], vz = v[2];
    if (p.orb) {
      vx += p.orb[1] * qz - p.orb[2] * qy;
      vy += p.orb[2] * qx - p.orb[0] * qz;
      vz += p.orb[0] * qy - p.orb[1] * qx;
    }
    const spd = p.spd ?? 1;
    if (p.clampSpec) {
      const cv = clampVelocityGO(vx, vy, vz, p.clampSpec, dt, _clampV3);
      vx = cv[0]; vy = cv[1]; vz = cv[2];
    }
    if (p.drag) {
      const dv = dragVelocityGO(vx, vy, vz, p.drag, dt,
        p.multDragBySize, p.sizeWorld, p.multDragByVel, _dragV3);
      vx = dv[0]; vy = dv[1]; vz = dv[2];
      const orbX = p.orb ? (p.orb[1] * qz - p.orb[2] * qy) : 0;
      const orbY = p.orb ? (p.orb[2] * qx - p.orb[0] * qz) : 0;
      const orbZ = p.orb ? (p.orb[0] * qy - p.orb[1] * qx) : 0;
      v[0] = vx - orbX;
      v[1] = vy - orbY;
      v[2] = vz - orbZ;
    }
    // R7/R8：spd 只在積分步乘一次（與 tick 同式）。
    const kk = kV * spd * dt;
    q[0] += vx * kk; q[1] += vy * kk; q[2] += vz * kk;
  }
}

function prewarmRefill(sys) {
  const d = sys.def;
  if (!d.prewarm || d.looping === false) return;   // 非循環系統 Unity 不做 prewarm
  let life = 1;
  const sl = d.startLifetime;
  if (sl?.mode === 'scalar' || sl?.mode === 'constant') life = sl.v ?? 1;
  else if (sl?.mode === 'two-constants') life = (sl.min + sl.max) / 2;
  const cap = d.maxParticles || 1000;
  const rate0 = emissionRateOf(d, sys.rng);
  if (rate0 > 0) {
    // Unity prewarm＝已播完一個 duration。duration < life 時，穩態粒子數是
    // rate×duration（發射在 duration 就停），不是 rate×life——舊版會過填
    // life/duration 倍（實測 811 顆 >1.5×、98 顆 >10×，最壞 400×）。
    const dur0 = d.duration || life;
    const n = Math.min(cap, Math.ceil(rate0 * Math.min(life, dur0)));
    for (let i = 0; i < n; i++) {
      const before = sys.parts.length;
      spawnParticle(sys);
      // 貼圖未就緒時 spawnParticle 不新增粒子（emitT 重排）——舊版會把「既有粒子」
      // 的 age 重抽 n 次（粒子在預熱期被反覆重置）（2026-10-26 audit）。
      if (sys.parts.length === before) break;
      const p = sys.parts[sys.parts.length - 1];
      p.age = sys.rng() * p.life;
      prewarmAdvance(sys, p, p.age);
      if (window.__baTraceOn) markPrewarmAge(p);
    }
  }
  // burst 殘粒：Unity prewarm＝已播完一個 duration，所以「在 (dur−life, dur) 內
  // 發射過」的每一批都會留下殘粒。舊版只處理 cycles=0 且 t=0 的批（1313 顆系統
  // 漏掉，其中 1022 顆 t>0 → 載入後前 t 秒整族空白）。
  {
    const durB = d.duration || life;
    for (let bi = 0; bi < (d.bursts || []).length; bi++) {
      const bs = d.bursts[bi];
      const rep = Math.max(bs.repeat || 0.01, 0.01);
      const cycles = bs.cycles | 0;                 // 0 = 無限
      const t0 = bs.t ?? 0;
      const nPer = Math.round(mmcAt(bs.count, 0, sys.rng));
      if (!(nPer > 0)) continue;
      const partsBefore = sys.parts.length;
      const kMin = Math.max(0, Math.ceil((durB - life - t0) / rep));
      const kMaxAll = Math.floor((durB - 1e-6 - t0) / rep);
      const kMax = cycles > 0 ? Math.min(cycles - 1, kMaxAll) : kMaxAll;
      for (let k = kMin; k <= kMax && sys.parts.length < cap; k++) {
        const age = durB - (t0 + k * rep);
        if (!(age > 0) || age >= life) continue;
        if (sys.rng() >= (bs.probability ?? 1)) continue;   // 同 tick：每批擲一次
        for (let i = 0; i < nPer && sys.parts.length < cap; i++) {
          const before = sys.parts.length;
          spawnParticle(sys);
          if (sys.parts.length === before) break;
          const p = sys.parts[sys.parts.length - 1];
          p.age = age;
          prewarmAdvance(sys, p, age);
          if (window.__baTraceOn) markPrewarmAge(p);
        }
      }
      // 首幀不要重發：無限批從下一週期續；有限批標記 loop 0 已發完。
      // burstState 與 d.bursts 同序（建 sysRec 時 map 出來）。
      const st = sys.burstState[bi];
      if (st) {
        // 貼圖還沒載入時 spawnParticle 不新增粒子（見上面 rate 段的 break）——
        // 這時**不能**推進排程，否則整族第一個週期的 burst 被吞掉（airi 櫻花：
        // prewarm 沒生半顆卻把 next 推到 2.05，載入後要等 2 個模擬秒才再發）。
        if (sys.parts.length === partsBefore) continue;
        if (cycles === 0) st.next = Math.max(rep, (kMax + 1) * rep);
        else { st.firedLoop = 0; st.firedCount = cycles; }
      }
    }
  }
}

// ── ClampVelocity / LimitVelocityOverLifetime 的 GO 空間速度夾限（2026-11-19 物理裁定）──
// 規則全部來自 libunity.so ARM64（SHA256 726855b90a70…）反彙編；證據檔：
//   ~/BA-Agent-Output39/data/prep/physics_dampen.json      （verdict PROVEN）
//   ~/BA-Agent-Output39/data/prep/physics_clampvelocity.json（verdict PROVEN）
// 模組在 ParticleSystem C++ 物件內基準 +0xc20；下列偏移皆相對模組基底。
//
// separateAxis（+0xb1，0x977c58 ldrb w8,[x22,#0xb1]；0x977c5c cbz 分支）：
//   =0 → 0x977ca8：0x977d18..0x977d30 算 vx²+vy²+vz² 再 fsqrt 得 |v|；0x977d44
//        fcmgt 把 |v| 與 magnitude 曲線上限（+0x7c，0x977d20 ld1r）比較，超速才
//        等比例縮三軸 → 球形（|v|）夾限、保持方向（不是單軸夾）。
//        上限值引擎取自 magnitude 曲線；但 dump_lobby_particles.py:806 只抽 x/y/z、
//        未抽 magnitude，故現有資料仍用 x 曲線的 lim 當 L（缺口見
//        physics_clampvelocity.json，不猜數值填入）。
//   ≠0 → 0x977c60：傳 x/y/z 三曲線（+0x10/+0x30/+0x50）逐軸夾，各軸用自己的 L。
//        native 只證派發到 helper（0x9784e8 等），helper 內部逐軸衰減未逐指令證明
//        → 此分支視為 PARTIAL；沿用下面已證的純量 f 逐軸套用，不引入未證比例常數。
//
// dampen（+0xb4，0x977b84 ldr s0,[x0,#0xb4]）：類比衰減而非硬夾。
//   0x977b9c fcmp s0,#0.0 / 0x977ba8 b.le → d<=0 跳到 0x9780bc 另一支（該支本裁定
//        未逐指令展開；全庫 1006 系統 dampen 皆 >0，此路徑僅未來保護，維持舊版硬夾）。
//   f = 1 - powf(1-d, 30*|dt|)：
//     0x977be0 fsub s8,s2,s0（s2=1.0 → 1-d）；0x977bec fmul v1,v0,#30.0（30*|dt|）；
//     0x977bf8 bl 0xc2e80（PLT→GOT 0x13c11a8→powf@LIBC）；0x977c50 fsub v0,v8(#1),pow。
//     常數 1.0@0x977ba0（bytes 08f6034f）、30.0@0x977be8（c1f7014f）capstone 現場解碼。
//     30*dt=1 @30fps → f=d（d=0.9→0.9）；dt=1/60 → d=0.9 時 f≈0.6838。
//   超速才 lerp：0x977d38 fsub(L-|v|)、0x977d3c fmul(f*(L-|v|))、0x977d48
//     fadd(|v|+…)、0x977d4c bsl（|v|>L 才選新值）→ new|v|=|v|+f*(L-|v|)。
//   dt 的符號名為 calling-convention 推斷（libunity.so stripped，無 deltaTime 具名符號，
//     見 physics_dampen.json gaps）；此處傳 sdt＝tick 模擬步長（已含 simulationSpeed）。
//   separateAxis=true 的逐軸衰減精確疊法同屬 PARTIAL（helper 派發已證、內部未逐指令證明）。
// 共用輸出向量（單執行緒逐幀重用，避免在粒子熱迴圈每幀配置陣列）。
const _clampV3 = [0, 0, 0];
// drag 專用輸出向量（與 clamp 分開，避免熱迴圈內共用暫存）
const _dragV3 = [0, 0, 0];
function clampVelocityGO(vx, vy, vz, spec, sdt, out = _clampV3) {
  out[0] = vx; out[1] = vy; out[2] = vz;
  // F2（n4_native_ledger.md §2-E）：d<=0 → native `fcmp s0,#0.0` / `b.le 0x9780bc`
  // 整段跳過鉗制（球形與 separateAxis 逐軸一併略過）。舊版 d<=0 用 f=1 硬夾到 L，
  // 行為相反。資料實測 0 系統 dampen<=0，此為休眠 edge case。
  if (!(spec.dampen > 0)) return out;
  // d>0 走已證的類比衰減公式。
  const d = (spec.dampen > 0) ? spec.dampen : 0;
  const f = d > 0 ? 1 - Math.pow(1 - d, 30 * Math.abs(sdt)) : 1;
  if (spec.separateAxis) {
    // 逐軸：各用自己的上限（x=spec.limit、y=spec.limitY、z=spec.limitZ）。PARTIAL。
    const lims = [spec.limit, spec.limitY, spec.limitZ];
    for (let a = 0; a < 3; a++) {
      const L = lims[a];
      if (!(L > 1e-9)) continue;
      const s = Math.abs(out[a]);
      if (s > L) out[a] = Math.sign(out[a]) * (s + f * (L - s));
    }
    return out;
  }
  // separateAxis=false：球形 |v| 夾限（0x977d18..0x977d30 + 0x977d44 fcmgt）。
  // 上限 L 取自 magnitude 曲線：libunity.so 0x977d20 ld1r v17,[x10=x22+0x7c]
  // （模組 +0x7c = magnitude.scalar；separateAxis=0 分支 0x977ca8）。不是 x 曲線。
  // spec.magnitude 由 extract_clamp_magnitude.py 補抽；不存在（舊資料/__fallback__）
  // 時退回 spec.limit。來源與理由見 physics_clampvelocity.json。
  const L = spec.magnitude ?? spec.limit;
  if (!(L > 1e-9)) return out;
  const s = Math.hypot(out[0], out[1], out[2]);
  if (s <= L) return out;                       // 未超速維持原速（0x977d4c bsl 選原值）
  const ns = s + f * (L - s);                   // new|v| = |v| + f*(L-|v|)
  const kk = ns / s;                            // 等比例縮三軸、保持方向
  out[0] *= kk; out[1] *= kk; out[2] *= kk;
  return out;
}

// ClampVelocity drag 乘子（libunity.so 0x9780bc..0x97822c，native PROVEN；
// 見 ~/BA-Agent-Output39/data/prep/drag_formula.json，verdict=PROVEN）。
// 显式 Euler、速率線性遞減、方向保持：
//   drag<=0 → 不變；S=multSize?π·(size/2)²:1；Q=multVel?|v|²:1；
//   A=drag·dt·S·Q；speedNew=max(|v|−A,0)；v*=speedNew/|v|。
// 三處舊式（已 REJECTED，保留字串供 gcl_gap_closure_test.mjs 的歷史斷言比對）：
//   k /= p.size * p.size  ÷size² 被 bsl 選 π(size/2)² 當乘子推翻（0x9781ec/0x9781f0）。
//   k /= p.speedNow       ÷|v| 被 bsl 選 |v|² 當乘子推翻（0x9781fc/0x978200）。
//   Math.exp(-k*sdt)      exp 被 fsub+fmax（線性遞減鉗 0）推翻（0x978218/0x978220）。
// 7 顆 drag!=0 系統兩 flag 皆 true → 用完整 A=drag·dt·π(size/2)²·|v|²。
function dragVelocityGO(vx, vy, vz, drag, dt, multSize, size, multVel, out = _dragV3) {
  out[0] = vx; out[1] = vy; out[2] = vz;
  if (!(drag > 0)) return out;                       // 0x9780c0 fcmp / 0x9780c4 b.eq
  const speed = Math.hypot(vx, vy, vz);              // |v|（0x978208 fsqrt of |v|²）
  if (!(speed > 1e-15)) return out;                  // 0x978214 fcmgt(|v|,eps)
  const S = multSize ? Math.PI * (size * 0.5) * (size * 0.5) : 1;  // π(size/2)² 面積乘子
  const Q = multVel ? speed * speed : 1;             // |v|² 二次阻力乘子
  const A = drag * dt * S * Q;                       // drag·dt·S·Q
  const newSpeed = Math.max(speed - A, 0);           // 0x978218 fsub + 0x978220 fmax(0)
  const scale = newSpeed / speed;                    // 方向保持（unit dir = v/|v|）
  out[0] *= scale; out[1] *= scale; out[2] *= scale;
  return out;
}

function tickLobbyParticles(dt) {
  if (!particleLayer || !spine) return;
  wpBgfxCompensate();   // 機制 A：本幀 spine.internalUpdate（NORMAL）已更新 slot bone → 先重套 M⁻¹（tick 在 LOW+1）
  // 骨骼跟隨：layer 變換＝M(t)M(ref)⁻¹——位置=骨骼世界座標「絕對值」（不是 delta：
  // delta 配合容器 rebase 會殘留 −ref 常數誤差，2026-10-25 修正）、旋轉/縮放=相對 ref
  // 的差/比。ref 任意時刻捕捉皆精確（組合中自消）；idle（骨骼靜止在 ref）＝恆等。
  // P2 保險：工作頁不套 All_Layer boneFollow（init 端已停用；防未來工作頁廳同時有
  // LOBBY_PARTICLES 條目時 particleSystems[0] 是別廳系統而把 (0,500) 套回）。
  const bf0 = !workpageFor(currentLobby) && particleSystems.length ? particleSystems[0].boneFollow : null;
  if (bf0 && bf0.bone) {
    const b = bf0.bone, ref = bf0.ref;
    particleLayer.position.set(b.worldX, b.worldY);
    particleLayer.rotation = Math.atan2(b.b, b.a) - ref.rot;
    particleLayer.scale.set(Math.hypot(b.a, b.b) / ref.sx, Math.hypot(b.c, b.d) / ref.sy);
  }
  refreshFollowMat(bf0);   // World simulationSpace：本幀層矩陣快取（見 followMatFromBone）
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
    // 每系統的 GO→螢幕投影參數（快取）＋GO 速度→GO 位置換算 kV（見 sysAxes）
    const ax = sysAxes(sys);
    const { sScale, kV } = ax;
    // activation 窗 gating（activation_windows.json＝timeline m_IsActive/control
    // track 真值）：t=intro flash 時鐘（skip/結束後=∞——recorded 曲線「clip 末保持
    // 最後值」語意，kayoko boke_ing [4,∞) 正是 idle 常開）。窗外清空；剛轉入窗內
    // → prewarm 重填（GO 開啟瞬間＝已播一個 loop 的穩態）。舊 intro 旗標（dump
    // 祖先 inactive 啟發式，2026-10-24 錄影聚類）保留為無窗條目的 fallback。
    {
      const ft = introFlashTime();
      const t = ft >= 0 ? ft : Infinity;
      // 窗的結束值用 1e9 當「開到最後」的哨兵；但 idle 時 t=Infinity，
      // `Infinity < 1e9` 為 false → 所有「開到 ∞」的窗被誤判為關閉
      // （實測 1010 顆受影響，其中 986 顆是 prefab 靜態 active＝本來就該顯示）。
      const inWin = (!sys.actWin
        || sys.actWin.some(([a, b]) => t >= a && (b >= 1e9 ? true : t < b)))
        && (!sys.toggleWin || toggleOpenNow(sys.toggleWin))
        // 工作頁 GO active（SPEC §3.2）：BGFX 常駐，其餘分支依 Actor.OnEnable／
        // CoPlayFxExit／PlayEmoticon 的 g.enabled 在同一個 inWin 路徑硬清／重播。
        && (!sys.wpGroup || sys.wpEnabled);
      if (!inWin) {
        // 窗外＝GO 被停用（timeline m_IsActive 或工作頁 GO 分支）→ Unity 立即不渲染，硬清。
        if (sys.parts.length) {
          for (const p of sys.parts) destroyParts(p);
          sys.parts.length = 0;
        }
        sys.wasInWin = false;
        continue;
      }
      // intro 專屬系統（無 actWin）在 intro 結束後：**停止發射、讓既有粒子自然死亡**。
      // Unity 的 intro 結束是「停發」而不是「GO 停用」，舊版硬清會讓粒子瞬間消失
      // （50 顆受影響）。這裡只設 noEmit，更新迴圈照常把粒子老化到死。
      sys.noEmit = !!(sys.intro && !sys.actWin && ft < 0);
      // 工作頁 FxEnter／FxExit／表情 OnEnable 一次性爆發：分支由 OFF→ON 時
      // 重置 clock／burst，讓 MeshTri 剪影與 Ring 從 t=0 重播；貼圖未就緒時
      // 保留 wasInWin=false，下幀再試（不空轉 clock／不吃 burst）。其他廳零影響。
      if (sys.wpGroup && !sys.wpBgfx) {
        // GO 分支 OFF→ON（wasInWin=false）：貼圖就緒才重播 t=0；貼圖未就緒
        // 則保留 wasInWin=false，下幀重試（不空轉 clock／不吃 burst）。
        if (!particleTex(sys.pKey, sys.texName, sys.def.matColor)) {
          sys.wasInWin = false;
          continue;
        }
        // 分支 OFF→ON（wasInWin=false）才重播 t=0（一次性 burst 的 actor OnEnable 語意）。
        // 2026-12-27：舊版條件是 `spent || !wasInWin`——spent＝burst 已發完，於是分支只要
        // 開著，每一幀都把 clock 歸 -1、firedCount 歸 0 再重播：StandActorFxEnter 的
        // MeshTri 剪影（dur 1s、life 0.5s）與 Ring (3)/(5) 變成每幀重發，整個待機都掛在
        // 畫面上（slot 盤點 [mesh]：左下組 MeshTri×3＋Ring (3)×5，bbox 904×904 白剪影）。
        // Unity 的 SetActive(true) 對已啟用的 GO 不會重播（粒子系統 looping=false 播完即停），
        // 所以只認 OFF→ON 邊緣；wpSetState 早於 initLobbyParticles 的進場次序也由
        // wasInWin=false（首次 tick）涵蓋，不需要 spent。
        if (!sys.wasInWin) {
          sys.clock = -1; sys.emitT = 0; sys.noEmit = false;
          if (sys.burstState) for (const bs of sys.burstState) { bs.next = bs.t; bs.firedLoop = -1; bs.firedCount = 0; bs.edgePending = false; }
        }
      }
      if (sys.actWin && !sys.wasInWin) prewarmRefill(sys);
      sys.wasInWin = true;
    }
    // 發射（Unity rateOverTime；prewarm=True 的系統在 init 已預填滿編）。
    // simulationSpeed：Unity 粒子模擬時鐘倍率——dust=0.3、Star_04=0.8、全庫分佈
    // 0.01~5.0（2229 顆 0.5×、463 顆 0.15×）＝明滅節奏的資料真值；舊版恆用 1.0×
    // ＝dust 快閃 3.3 倍（2026-10-25 用戶指認「dust 一直在各處閃爍，遊戲沒有」）。
    const sdt = dt * (d.simulationSpeed ?? 1);
    sys.lastSdt = sdt;   // trace 用：這一幀的模擬步長（對照器用它換算 tick 數）
    // trace 用：跨多 tick 的取樣間隔要真正逐步 sdt（只記 lastSdt 會把 0.01+0.005
    // 拆成 3×0.005 → clamp dampen 非線性 → 假分歧，CH0259 dust_1）。
    if (window.__baTraceOn) {
      const lg = sys.sdtLog || (sys.sdtLog = []);
      lg.push(sdt);
      if (lg.length > 64) lg.shift();
    }
    // looping=False＝一次性系統（audit #5）：播完 duration（模擬秒）停發；
    // 已生粒子繼續老化至消失（Unity 語意）。startDelay：延遲後才開始發射。
    // 工作頁重播 t=0：clock=-1 起，首幀 +sdt 仍 <0 ⇒ 用 clock=0 但保留
    // wpReplaying 旗標，讓 oneShotDone 放行首幀 burst（其他廳零影響）。
    const wpReplay = sys.wpGroup && !sys.wpBgfx && sys.clock < 0;
    sys.clock = (sys.clock || 0) + sdt;
    if (wpReplay) sys.clock = 0;
    const delayed = sys.clock < (d.startDelay || 0);
    const oneShotDone = delayed || sys.noEmit
      || (!wpReplay && d.looping === false && sys.clock > (d.duration ?? 5) + (d.startDelay || 0));
    sys.emitT -= sdt;
    const dur = d.duration ?? 5;
    const tNorm = dur > 1e-9
      ? Math.max(0, Math.min(1, ((sys.clock - (d.startDelay || 0)) % dur) / dur)) : 0;
    const rate = oneShotDone ? 0 : emissionRateOf(d, sys.rng, tNorm, sys);
    const cap = d.maxParticles || 1000;
    // ringBufferMode（2026-10-27 第四輪）：0=Disabled／1=PauseUntilReplaced＝滿載即
    // 停止發射（現行）；2=LoopUntilReplaced（23 顆）＝滿載時回收「最舊」粒子再補新。
    // 舊版一律停發→滿載系統整批同齡地一起死再一起生（週期性閃滅）。
    const spawnCapped = () => {
      if (sys.parts.length < cap) { spawnParticle(sys); return; }
      if (d.ringBufferMode === 2 && sys.parts.length) {
        destroyParts(sys.parts[0]);
        sys.parts.shift();
        spawnParticle(sys);
      }
    };
    while (sys.emitT <= 0) {
      sys.emitT += rate > 0 ? 1 / rate : Infinity;
      if (rate <= 0) break;
      spawnCapped();
    }
    // rateOverDistance（12 顆）：依發射器移動距離發射（顆/單位距離）。發射器在本站
    // 只隨骨架 idle 擺動（位移小）——以容器螢幕位移 ÷ 每單位 px（ax.pu）還原本地距離。
    if (d.rateOverDistance && !oneShotDone) {
      const cw = sys.container.getGlobalPosition();
      if (sys.lastEmitPos) {
        const moved = Math.hypot(cw.x - sys.lastEmitPos.x, cw.y - sys.lastEmitPos.y) / Math.max(1e-6, ax.pu);
        if (moved > 1e-9) sys.rodAcc += moved * mmcAt(d.rateOverDistance, 0, sys.rng);
        while (sys.rodAcc >= 1) { sys.rodAcc -= 1; spawnCapped(); }
      }
      sys.lastEmitPos = { x: cw.x, y: cw.y };
    }
    // Bursts（爆發發射——3626 系統 58%，2026-10-25 第二輪挖）：cycles=0 無限重複
    // （每 repeat 模擬秒一次；airi 櫻花/SUN_Flare 全靠此發射＝舊版一顆都不發）；
    // cycles>=1 每個 loop 週期在 t 時發（looping），一次性系統只發首輪。
    if (d.bursts && !oneShotDone && !sys.noEmit) {
      const cap = d.maxParticles || 1000;
      const dur = d.duration ?? 5;
      for (const bs of sys.burstState) {
        if (bs.cycles === 0) {
          let guard = 0;
          while (sys.clock >= bs.next && guard++ < 64) {
            // Unity 每次發射前擲 probability（<1 時只有該比例的批會發）
            if (sys.rng() < (bs.probability ?? 1)) {
              const n = Math.round(mmcAt(bs.count, burstTNorm(sys.clock, dur, d.looping), sys.rng));
              const before = sys.parts.length;
              for (let i = 0; i < n && sys.parts.length < cap; i++) spawnParticle(sys);
              // 貼圖還沒載入時 spawnParticle 不新增粒子——這一幀不要消耗這批，
              // 下一幀重試（否則 burst 被吃掉，之後要等下一個 repeat 才有）。
              if (n > 0 && sys.parts.length === before && before < cap) break;
            }
            bs.next += Math.max(bs.repeat || 0.01, 0.01);
          }
        } else {
          // burst 相位須與同系統的 rateOverTime（14251）對齊：Unity emission 時間軸
          // 自 startDelay 後起算，故首發在 startDelay + t，loop 錨點在 startDelay + k·dur。
          // 舊版用原始 sys.clock → 早發 min(startDelay, t) 秒（N10 ledger MISMATCH 20 列）。
          // delayed/oneShotDone（14245-14247）已保證到此 sys.clock >= startDelay ⇒ sysT >= 0。
          const sysT = Math.max(0, sys.clock - (d.startDelay || 0));
          const loopIdx = d.looping === false ? 0 : Math.floor(sysT / dur);
          const tt = sysT - loopIdx * dur;
          // 邊界 burst（t >= duration）：native 0x969d7c..0x969e08 的 wrapped 路徑
          // 把 end 放寬 1e-4（常數 0x38d1b717），令 t==duration 落入射出分支
          // （T1 ledger §4，PROVEN_FIRES_AT_BOUNDARY）。逐幀只看當下 tt 會永遠
          // 錯過它，所以在「跨 loop」那一刻補發一次（cycles>=1；本庫 80 顆皆 1）。
          let edgeFire = false;
          if (bs.firedLoop !== loopIdx) {
            const crossed = bs.firedLoop >= 0 && loopIdx > bs.firedLoop;
            // 貼圖未就緒時 spawnParticle 不新增粒子——邊界 burst 不能因此被吃掉，
            // 用 edgePending 記住，下一幀重試（與 rate/burst 的重試語意一致）。
            if (crossed && (bs.t || 0) >= dur - 1e-4 && (bs.cycles | 0) >= 1) bs.edgePending = true;
            bs.firedLoop = loopIdx;
            bs.firedCount = 0;
          }
          edgeFire = !!bs.edgePending;
          // cycles>=1：每個 loop 內在 t, t+repeat, … 共發 cycles 次
          // （舊版每 loop 只發一次，65 條 cycles 2–30 的 burst 少發 cycles-1 次）。
          const rep = Math.max(bs.repeat || 0.01, 0.01);
          const ttEff = edgeFire ? dur : tt;
          while ((bs.firedCount | 0) < bs.cycles && ttEff >= bs.t + (bs.firedCount | 0) * rep) {
            let spawned = true;
            if (sys.rng() < (bs.probability ?? 1)) {
              const n = Math.round(mmcAt(bs.count, burstTNorm(ttEff, dur, false), sys.rng));
              const before = sys.parts.length;
              for (let i = 0; i < n && sys.parts.length < cap; i++) spawnParticle(sys);
              // 同上：貼圖未就緒時不消耗這次發射（cycles=1 的系統否則永遠 0 顆，
              // ch0355 的 smoke 就是這樣整組空白）。
              if (n > 0 && sys.parts.length === before && before < cap) spawned = false;
            }
            if (!spawned) break;
            bs.firedCount = (bs.firedCount | 0) + 1;
            if (edgeFire) { bs.edgePending = false; break; }   // 邊界只補一次（cycles>1 的邊界語意未證）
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
      // 運動（2026-10-26 第二輪）：一律在 GO 空間積分再投影（goProj 是常數線性
      // 映射，與舊式螢幕空間逐幀累加等價），這樣 orbital（公轉）與 radial（徑向）
      // 才能正確表達。順序：力→徑向→速度上限/阻力→積分→公轉→投影。
      {
        const q = p.q, v = p.v;
        if (p.f) { v[0] += p.f[0] * sdt; v[1] += p.f[1] * sdt; v[2] += p.f[2] * sdt; }
        // 公轉/徑向共用同一個中心（orbitalOffset）；官方：offset 同時管 orbital 與 radial。
        const oc = p.orbC;
        const qx = q[0] - (oc ? oc[0] : 0);
        const qy = q[1] - (oc ? oc[1] : 0);
        const qz = q[2] - (oc ? oc[2] : 0);
        if (p.rad) {
          const L = Math.hypot(qx, qy, qz);
          if (L > 1e-6) { const kk = p.rad * sdt / L; v[0] += qx * kk; v[1] += qy * kk; v[2] += qz * kk; }
        }
        // mech_audit M7：重力是世界 -Y 加速度，先轉回 GO 空間再進 v，讓後面的
        // ClampVelocity／drag／speedModifier 真的管得到（舊版在管線後直接加螢幕 y）。
        {
          let gWorld = 0;
          if (p.gravCurve) gWorld = mmcAt(p.gravCurve, t, () => p.gradU) * 9.81 * GRAV_MUL;
          else if (p.gravWorld) gWorld = p.gravWorld;
          if (gWorld) {
            const gL = p.gravRot ? worldToLocal(p.gravRot, [0, -gWorld, 0]) : [0, -gWorld, 0];
            v[0] += gL[0] * sdt; v[1] += gL[1] * sdt; v[2] += gL[2] * sdt;
          }
        }
        // 合速度：線性速度 ＋ orbital 的角速度貢獻（ω×q，不寫回 p.v 以免累加）。
        // orbital 必須是「速度」而非「直接旋轉位置」——Unity 的 LimitVelocity 是對
        // 粒子速度取上限，若用位置旋轉繞過夾限，公轉速度會不受上限管（2026-10-26
        // 實測：dust_02 因此跑到 3.6 單位/秒，超過遊戲的 limit=1）。
        let vx = v[0], vy = v[1], vz = v[2];
        if (p.orb) {
          // 公轉繞「發射器原點 ＋ orbitalOffset」（Unity: "position of the center of orbit"）。
          vx += p.orb[1] * qz - p.orb[2] * qy;
          vy += p.orb[2] * qx - p.orb[0] * qz;
          vz += p.orb[0] * qy - p.orb[1] * qx;
        }
        // R7/R8（2026-12-17 PROVEN）：native 的 clamp（0x977b68）讀的是「未乘 spd」的 A+B
        // （全函式 0 個 +0x4c0 讀取）；speedModifier 在位置積分器 0x94fc14-0x94fc50 才乘：
        // pos += (A+B)×speedMod×dt（clamp → spd 一次）。舊版（F2，n4 §2-B）把 spd 乘在
        // clamp 之前 → 871 顆 spd≠1+clamp 的系統上限被當成 L 而非 L×spd。現改回 clamp 後。
        const spd = p.spd ?? 1;
        // ClampVelocity（LimitVelocityOverLifetime）：separateAxis=false → magnitude |v|
        // 球形夾限；dampen>0 → 類比 lerp 向 L 收斂（見 clampVelocityGO 註解、
        // physics_dampen.json / physics_clampvelocity.json）。上限 L 在 spawnParticle
        // 由 cvv.magnitude（extract_clamp_magnitude.py 補抽，引擎讀 +0x7c）求值存入
        // p.clampSpec.magnitude；__fallback__ 系統退回 spec.limit。
        if (p.clampSpec) {
          const cv = clampVelocityGO(vx, vy, vz, p.clampSpec, sdt, _clampV3);
          vx = cv[0]; vy = cv[1]; vz = cv[2];
        }
        // GCL fix M8（native PROVEN 重寫，drag_formula.json verdict=PROVEN）：
        // 舊式 exp(-k·sdt) + k/=size² + k/=speedNow 三處皆反了，已 REJECTED。
        // 改走 dragVelocityGO：显式 Euler 速率線性遞減 A=drag·dt·π(size/2)²·|v|²。
        // 保留舊式字串供 gcl_gap_closure_test.mjs 歷史斷言比對（非現行公式）：
        //   舊 k /= p.size * p.size  → 今 S=π(size/2)² 當乘子。
        //   舊 k /= p.speedNow       → 今 Q=|v|² 當乘子。
        if (p.drag) {
          const dv = dragVelocityGO(vx, vy, vz, p.drag, sdt,
            p.multDragBySize, p.sizeWorld, p.multDragByVel, _dragV3);
          vx = dv[0]; vy = dv[1]; vz = dv[2];
        }
        // drag 寫回（native 0x97822c/0x978244/0x978260 `str q→速度陣列`，下一步
        // 0x978174 再讀同一陣列；T1 ledger §3 PROVEN_WRITEBACK）。只對 drag>0 的
        // 7 顆做，避免動到 1,109 顆 clamp-only（clamp 的寫回未取證）。orbital 是當幀
        // 修飾，寫回前要拆掉；spd 不在 vx 裡（R8：只在積分步乘）→ 不用拆。
        if (p.drag) {
          const orbX = p.orb ? (p.orb[1] * qz - p.orb[2] * qy) : 0;
          const orbY = p.orb ? (p.orb[2] * qx - p.orb[0] * qz) : 0;
          const orbZ = p.orb ? (p.orb[0] * qy - p.orb[1] * qx) : 0;
          v[0] = vx - orbX;
          v[1] = vy - orbY;
          v[2] = vz - orbZ;
        }
        // ColorBySpeed（2 顆）用的當下速度，＋alignToDirection（39 顆）與
        // Stretched billboard（22 顆）的貼圖朝向（速度在螢幕平面的方向；正交下
        // 用投影方向即可，量綱無關）。stretch 需要逐幀速度方向（Unity 軸＝速度
        // 的世界向量），存在 p.velScr 供繪製段使用。
        p.speedNow = Math.hypot(vx, vy, vz);
        if (sys.alignDir || p.stretch) {
          const [svx, svy] = goProj(ax, vx, vy, vz, 1);
          if (Math.hypot(svx, svy) > 1e-9) {
            if (sys.alignDir) p.alignRot = Math.atan2(svx, -svy);
            if (p.stretch) p.velScr = [svx, svy];
          }
        }
        // R7/R8：spd 只在積分步乘一次（native 0x94fc40/44 fmul (A+B)×speedMod×dt）。
        const kk = kV * spd * sdt;
        q[0] += vx * kk; q[1] += vy * kk; q[2] += vz * kk;
        const [px2, py2] = goProj(ax, q[0], q[1], q[2], sScale);
        p.x = px2; p.y = py2;
      }
      // sizeOverLifetime：新資料是 MinMaxCurve schema（保留非 Curve 態——43 顆系統曾因
      // dump 只收 keys 而整段丟失）；舊資料是純 keys 陣列，兩者都吃。TwoCurves 態用
      // 「出生隨數」固定（舊版傳 sys.rng 會每幀重抽＝尺寸抖動）。
      const [sizeOL, sizeOLY] = sizeOverLifetimeAt(d, t, p);
      // UVModule 貼圖集幀（audit #1）：frameOverTime 曲線／常數（見 uvFrameIndex）。
      const uvN = d.uvTiles ? (d.uvTiles[0] * d.uvTiles[1]) : 0;
      if (uvN > 1) {
        const fi = uvFrameIndex(d, t, p, UVWRAP_OFF);
        if (fi !== p.frame) {
          p.frame = fi;
          if (p.dsfx) {
            // DSFX：frame 寫進 vertex 的 base UV，shader 自己從整張 sheet 取樣。
            for (const L of p.layers) L.sp.setFrame(fi);
          } else {
            const ft = frameTexture(sys, fi);
            // Mesh 層的貼圖綁在 shader resources（不支援逐幀換圖）——mesh 系統
            // 若帶 uvTiles 仍維持首幀，記錄在 ENGINE_GAP 的 uvFrame 缺口裡。
            if (ft) for (const L of p.layers) if (!L.ug) L.sp.texture = ft;
          }
        }
      }
      const rotOL = d.rotationOL ? rotOLAt(d.rotationOL, t, p.age, p.gradU) : 0;
      // GCL fix M9：RotationModule.separateAxes（86 顆）——x/y 兩軸各有 MinMaxCurve
      // 角速度（rad/秒）；由 rotOLAt 求值（×已活秒數）得 rotX/rotY（z＝既有 rotOL）。
      // billboard 2D 近似：x 軸傾斜壓扁高度、y 軸傾斜壓扁寬度（與 rot3D 的 |cos| 模型
      // 一致），z 仍主導畫面內旋轉 rotOut。
      // mech_audit M12：保留原始角度，尺寸段用 Rx·Ry 的精確投影（含交叉項）。
      let sepRotX = 0, sepRotY = 0;
      if (d.rotSeparateAxes) {
        sepRotX = rotOLAt(d.rotationOLx, t, p.age, p.gradU);
        sepRotY = rotOLAt(d.rotationOLy, t, p.age, p.gradU);
      }
      let aMul = colAlphaAt(d.colorOverLifetime, t, p.gradU);
      // P6（libunity.so ColorModule::Update 0x968890，0x968a28-0x968a3c：umlal/ushr/addhn
      // ＝u8 4 通道 round(a*b/255) 乘法）：colorOverLifetime 是「startColor × 梯度」逐通道**相乘**，
      // 不是取代。colRgbAt 回梯度色（無梯度回 [1,1,1]）；alpha 亦相乘（aMul，下方 a = baseAlpha*aMul）。
      // 兩條梯度皆 ≥2 rgb 鍵（both 資料 0 例外）；單側缺鍵回 [1,1,1]＝白＝恆等，安全。
      const colRgb = colRgbAt(d.colorOverLifetime, t, p.gradU, [1, 1, 1]);
      let rgb = [p.rgb[0] * colRgb[0], p.rgb[1] * colRgb[1], p.rgb[2] * colRgb[2]];
      // ColorBySpeedModule（ch0318 Dust_01_B／_B_1）：速度→顏色梯度（range=[lo,hi]
      // 速度區間）。速度取本地單位/秒（與 ClampVelocity 同一幀），梯度 max 側為真值。
      if (d.colorBySpeed) {
        const cb = d.colorBySpeed;
        const lo = cb.range?.[0] ?? 0, hi = cb.range?.[1] ?? 1;
        const u = Math.max(0, Math.min(1, ((p.speedNow || 0) - lo) / Math.max(1e-6, hi - lo)));
        const g = cb.gradient && (cb.gradient.max || cb.gradient.min);
        if (g) {
          const rgb2 = gradRgbAt(g, u, null);
          // mech_audit M18：Unity 是「各模組顏色逐通道相乘」，不是替換。
          if (rgb2) rgb = [rgb[0] * rgb2[0], rgb[1] * rgb2[1], rgb[2] * rgb2[2]];
          aMul *= gradAlphaAt(g, u);
        }
      }
      // SizeBySpeedModule（2026-11-21）：速度→尺寸乘數，正規化與 ColorBySpeed 同一
      // speedNow（本地單位/秒，Unity 語意＝速度夾進 range 後映射 0..1 再取曲線）。
      // 全庫唯一 enabled：ch0328_home/dust_F_2（range 0..1、curve 0→1）。
      let sizeSpdX = 1, sizeSpdY = 1;
      if (d.sizeBySpeed) {
        const sb = d.sizeBySpeed;
        const lo = sb.range?.[0] ?? 0, hi = sb.range?.[1] ?? 1;
        const u = Math.max(0, Math.min(1, ((p.speedNow || 0) - lo) / Math.max(1e-6, hi - lo)));
        if (sb.separateAxes) {
          sizeSpdX = mmcAt(sb.curve, u, () => 1);
          sizeSpdY = sb.y ? mmcAt(sb.y, u, () => 1) : sizeSpdX;
        } else {
          sizeSpdX = sizeSpdY = mmcAt(sb.curve, u, () => 1);
        }
      }
      const tint = rgbTint(rgb);
      const a = p.baseAlpha * aMul;
      const texW = p.layers[0].tex?.width || p.layers[0].sp.texture?.width || 128;
      const texH = p.layers[0].tex?.height || p.layers[0].sp.texture?.height || 128;
      // 尺寸：size3D + rotation3D 的精確投影（M12）。
      // 單軸：寬×|cos ry|、高×|cos rx|；雙軸：真投影半高 = H|cos rx| + W|sin ry·sin rx|
      // （舊版獨立 |cos| 相乘漏掉交叉項，airi ±45° 高度差 ~1.7×）。
      const W = p.baseSize * sizeOL * sizeSpdX;
      const H = (p.sizeY != null ? p.sizeY : p.baseSize) * sizeOLY * sizeSpdY;
      const rxT = (p.rotX0 || 0) + sepRotX;
      const ryT = (p.rotY0 || 0) + sepRotY;
      let bx = W, by = H;
      if (Math.abs(rxT) > 1e-6 || Math.abs(ryT) > 1e-6) {
        const cx = Math.max(0.05, Math.abs(Math.cos(rxT)));
        const cy = Math.max(0.05, Math.abs(Math.cos(ryT)));
        const sx = Math.abs(Math.sin(rxT)), sy = Math.abs(Math.sin(ryT));
        bx = W * cy;
        by = H * cx + W * sy * sx;
      }
      // P7（libunity.so size3D billboard builder 0xac1f3c，0xac29f8-0xac2aec）：maxParticleSize／
      // minParticleSize 是**等比例 keep-aspect** 夾限——m=max(W,H)（下限 1e-6）→ clamp(m, min, max)
      // → ratio=clamped/m → W'=W×ratio、H'=H×ratio（同一 ratio）。舊版逐軸夾限把 日 SUN_Flare_00
      // 的 7681.8×22.0 layer px（20.92×0.06 長寬比）夾成 7681.8×7681.8＝畫面 5200×5200 白十字。
      // 單軸／方形粒子（size3D=false → bx==by）結果與舊版等價；size3D=true 與 libunity 同理。
      if (ax.floorPx != null || ax.capPx != null) {
        const m = Math.max(bx, by, 1e-6);
        let cl = m;
        if (ax.floorPx != null) cl = Math.max(cl, ax.floorPx);
        if (ax.capPx != null) cl = Math.min(cl, ax.capPx);
        if (cl !== m) { const r = cl / m; bx *= r; by *= r; }
      }
      // trace（唯讀、預設關）：把最終繪製尺寸留在粒子上，供逐幀對照讀取。
      // DSFX/mesh 的 sp.width 不是 bx，故不能從顯示物件反推。
      if (window.__baTraceOn) { p.drawW = bx; p.drawH = by; }
      // Stretched billboard（renderMode=1，2026-10-28）：夜班 3 任務 1 公式
      //   len = size×LengthScale×sizeMul + speed×VelocityScale×sizeMul（本庫 velScale 全 0）
      //   寬 = size（未拉伸軸）；軸 = normalize(速度)；LengthScale<0 → 沿 −dir
      // 貼圖以 +X 為拉伸軸（長邊），rotation 取速度的螢幕角。
      let scaleX = bx / texW;
      let scaleY = (p.sizeY != null) ? by / texH : by / texW;
      let rotOut = (p.alignRot != null) ? p.alignRot : -(p.rot0 + rotOL + (p.anchorRoll || 0));
      if (p.stretch) {
        const st = p.stretch;
        const len = p.baseSize * sizeOL * (st.k ?? 1)
                  + (p.speedNow || 0) * (st.vk || 0) * (ax.sizeMul || 1) * sizeOL;
        const w = by;   // 拉伸軸的寬度也吃同一個夾限
        scaleX = Math.max(1e-4, Math.abs(len)) / texW;
        scaleY = Math.max(1e-4, w) / texH;
        const [vx0, vy0] = p.velScr || [1, 0];
        rotOut = Math.atan2(vy0, vx0) + (len < 0 ? Math.PI : 0);
      }
      // PSR flip（N4）：sprite 以負 scale 鏡射幾何（UV 鏡射等價）；mesh 走 shader uFlip。
      // flip 是「UV 鏡射」而非幾何位移，pivot 不受影響。
      if (!p.mesh && !p.dsfx && p.flip) { scaleX *= p.flip[0]; scaleY *= p.flip[1]; }
      // World simulationSpace（moveWithTransform=1；R1 PROVEN）：粒子在 skeleton 空間留在出生
      // 世界位置 W = T_τ + A_τ·(c + P)（出生時凍結在 p.wa..wd/wtx/wty）。draw 時用當前層
      // M_t 反解容器座標 r = A_t⁻¹(W−T_t) − c；視覺朝向/大小凍結在出生框（K=A_t⁻¹A_τ：
      // wRatio=√|det K|、wRotAdd=atan2(K.b,K.a)）。M_τ==M_t（idle 骨骼靜止）→ 逐位同 Local。
      let wx = p.x, wy = p.y, wRatio = 1, wRotAdd = 0;
      if (sys.worldSim) {
        const bf = sys.boneFollow;
        if (bf && bf.cur && p.we !== (bf.epoch | 0)) {
          const m = bf.cur, det = m.a * m.d - m.b * m.c;
          if (det > 1e-12 || det < -1e-12) {
            const ia = m.d / det, ib = -m.b / det, ic = -m.c / det, id = m.a / det;
            const cx = sys.container.position.x, cy = sys.container.position.y;
            const sx0 = p.wtx + p.wa * p.x + p.wc * p.y - m.tx;   // W − T_t
            const sy0 = p.wty + p.wb * p.x + p.wd * p.y - m.ty;
            wx = ia * sx0 + ic * sy0 - cx;                         // r = A_t⁻¹(W−T_t) − c
            wy = ib * sx0 + id * sy0 - cy;
            const ka = ia * p.wa + ic * p.wb, kb = ib * p.wa + id * p.wb;   // K = A_t⁻¹ A_τ
            const kc = ia * p.wc + ic * p.wd, kd = ib * p.wc + id * p.wd;
            wRatio = Math.sqrt(Math.abs(ka * kd - kb * kc));
            wRotAdd = Math.atan2(kb, ka);
          }
        }
      }
      // PSR pivot（N4）：offset = pivot⊙最終尺寸，隨粒子旋轉。98 顆非零；z 不投影。
      const piv = PIVOT_OFF ? null : particlePivotOffset(d, bx * wRatio, by * wRatio, rotOut + wRotAdd);
      // Mesh／DSFX 的 tint/alpha 走 shader（Mesh 沒有 Sprite 的 tint 屬性）；
      // scale 直接用 px（bx/by 已是 px），不像 Sprite 要除以貼圖寬。
      // Linear 色彩空間（libunity 0xf4458；筆記 notes_fix2_particles §2）：rgb 已由 spawnParticle
      // 做 sRGB→Linear；這裡給 shader 的 uTint 傳浮點線性值（不經 rgbTint 的 8-bit 量化：
      // 0.0047 量化成 1/255 會把 R 從 0.2436 拉到 0.2015）。Sprite 的 packed tint 仍走 rgbTint。
      const tr = Math.max(0, Math.min(1, rgb[0])), tg = Math.max(0, Math.min(1, rgb[1])), tb = Math.max(0, Math.min(1, rgb[2]));
      // 背面剔除（renderMode=0 + _Cull_Mode=2；notes_lane_order_final §2.4/§3.2-3.3）：
      // 正面法線 dot（相機 − 粒子中心）< 0 ⇒ 不畫（只對命中系統寫 sp.visible，其他系統不動）。
      const cullBack = particleCullBack(d);
      const culledBack = cullBack ? particleBackfaceCulled(sys, d, p, ax, rotOL, sepRotX, sepRotY) : false;
      for (const L of p.layers) {
        const sp = L.sp;
        if (cullBack) sp.visible = !culledBack;
        const perspL = !!(L.perspGeo && d._wpPersp3d);
        if (perspL) {
          // 機制 B：3D 透視已逐頂點烘進網格（container-local 座標）→ sprite 只做純平移 0／無旋轉／單位縮放
          // （不再套 2D rotOut 旋轉與 bx/by 縮放——旋轉與透視縮扁都在 updateWpPersp3dLayer 的頂點裡）。
          sp.position.set(0, 0);
          sp.rotation = 0;
          sp.scale.set(1, 1);
          updateWpPersp3dLayer(sys, L, p, rotOL, bx, by);
        } else {
          sp.position.set(wx + (piv ? piv[0] : 0), wy + (piv ? piv[1] : 0));
          sp.rotation = rotOut + wRotAdd;
        }
        // 系統內粒子順序（particle-sort.js）：只有 sortMode 1/2/4 的容器會進來。
        if (sys.drawZMode === 'oldest') sp.zIndex = drawZOldestFirst(p.age, p.life);
        else if (sys.drawZMode === 'depth') sp.zIndex = drawZByDepth(p.q[2]);
        if (p.dsfx) {
          // DSFX quad 幾何是 1×1 單位方形 → 直接以 px 縮放（不除貼圖寬）。
          // PSR flip 以負 scale 鏡射幾何（shader 沒有 uFlip）。
          const fx = p.flip ? p.flip[0] : 1;
          const fy = p.flip ? p.flip[1] : 1;
          if (!perspL) sp.scale.set(bx * fx * wRatio, by * fy * wRatio);
          const u = L.ug.uniforms;
          u.uAlpha = Math.max(0, Math.min(1, a * L.w));
          u.uTint = [tr, tg, tb];
          // custom data：t＝age/startLifetime，逐顆 Evaluate 後寫進 varying 用的 uniform。
          if (p.cdDef) {
            const t = Math.max(0, Math.min(1, p.age / p.life));
            cdVecInto(u.uCD, p.cdDef.cd1, t, p.cdRnd);
            cdVecInto(u.uCD2, p.cdDef.cd2, t, p.cdRnd);
            // tilted 容器 UV v 鏡射補償（notes_fs_cull_color §1.7）：dsfx 不翻 uCD[1]；
            // Floor Shadow ST=(1,2,0,0) ⇒ CD1.y −0.88 → −0.12（Pixi 取樣 1.88−2v_U＝Unity）。
            if (sys.wpBgfx && d._wpTilted && p.layers[0].dsfx) { const st = p.layers[0].dsfx.__dsfx.material._Texture_ST; u.uCD[1] = 1 - st[1] - 2 * st[3] - u.uCD[1]; }
            if (p.cdKind === 'distort1a' && p.cdSel) {
              distort1aVecs(u.uCD, u.uCD2, p.cdSel, p.cdTmp);
              u.uCD[0] = p.cdTmp.t3[0]; u.uCD[1] = p.cdTmp.t3[1];
              u.uCD3[0] = p.cdTmp.t5[0]; u.uCD3[1] = p.cdTmp.t5[1];
              u.uCD3[2] = p.cdTmp.t5[2]; u.uCD3[3] = p.cdTmp.t5[3];
            } else if (p.cdKind === 'doubleDistort1a' && p.cdSel) {
              doubleDistort1aVecs(u.uCD, u.uCD2, p.cdSel, p.cdTmp);
              u.uCD[0] = p.cdTmp.t3[0]; u.uCD[1] = p.cdTmp.t3[1];
              u.uCD3[0] = p.cdTmp.t5[0]; u.uCD3[1] = p.cdTmp.t5[1];
              u.uCD3[2] = p.cdTmp.t5[2]; u.uCD3[3] = p.cdTmp.t5[3];
              u.uCD4[0] = p.cdTmp.t6[0]; u.uCD4[1] = p.cdTmp.t6[1];
            }
            L.ug.update?.();
          }
        } else if (p.mesh) {
          sp.scale.set(bx * wRatio, by * wRatio);
          const u = L.ug.uniforms;
          u.uAlpha = Math.max(0, Math.min(1, a * L.w));
          u.uTint = [tr, tg, tb];
          u.uFlip = p.flip ? [p.flip[0] < 0 ? 1 : 0, p.flip[1] < 0 ? 1 : 0] : [0, 0];
        } else {
          sp.scale.set(scaleX * wRatio, scaleY * wRatio);
          sp.alpha = Math.max(0, Math.min(1, a * L.w));
          sp.tint = tint;
        }
      }
    }
    // 綠帶拖尾：每系統一次，在粒子位置/尺寸更新之後（見 tickTrailFor）。
    if (d.trail) tickTrailFor(sys, ax, sdt);
  }
}

// ---- World simulationSpace 的層矩陣快取（2026-12-17 R4 設計）------------------------
// 由 shared boneFollow 取當前 layer 矩陣（Pixi localTransform 欄位：R(θ)·S(sx,sy) 接 T；
// 無 bone＝identity）。M(t): u ↦ T_t + A_t·u（u 為 particleLayer 內座標）。
// （放在 tickLobbyParticles 之後：tests 的 slice 契約用 `\n\nfunction tickLobbyParticles(` 當
//  dragVelocityGO 的終點，函式宣告會 hoist，位置不影響呼叫。）
function followMatFromBone(bf) {
  if (!bf || !bf.bone || !bf.ref) return { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 };
  const b = bf.bone, ref = bf.ref;
  const rot = Math.atan2(b.b, b.a) - ref.rot;
  const sx = Math.hypot(b.a, b.b) / ref.sx, sy = Math.hypot(b.c, b.d) / ref.sy;
  const co = Math.cos(rot), si = Math.sin(rot);
  return { a: co * sx, b: si * sx, c: -si * sy, d: co * sy, tx: b.worldX, ty: b.worldY };
}
// 刷新快取；真的有變才換 cur 並 bump epoch（idle 骨骼靜止的廳 epoch 不變→World 粒子 draw 直接
// 走本地值，逐位等於 Local）。
function refreshFollowMat(bf) {
  if (!bf) return;
  const m = followMatFromBone(bf), p = bf.cur;
  const changed = !p
    || Math.abs(m.a - p.a) > 1e-7 || Math.abs(m.b - p.b) > 1e-7
    || Math.abs(m.c - p.c) > 1e-7 || Math.abs(m.d - p.d) > 1e-7
    || Math.abs(m.tx - p.tx) > 1e-5 || Math.abs(m.ty - p.ty) > 1e-5;
  if (changed) { bf.cur = m; bf.epoch = (bf.epoch | 0) + 1; }
}

// ---- GO 空間投影（每系統快取）------------------------------------------------
// 粒子的位置/速度存在 GO 空間（Unity 公尺、三軸），每幀經這裡投影成螢幕像素。
// 這不是重寫：goVec 是常數線性映射，「先積分再投影」≡「先投影再積分」（舊式
// 逐幀在螢幕空間累加），但 orbital（繞發射器公轉）與 radial（徑向擴散）只在
// GO 空間有定義——投影後無法表達，所以積分必須回到 GO 空間。
// 兩個尺度的關係：位置用 sScale、速度用 vScale（scalingMode 決定），兩者的比
// 就是 GO 位置對 GO 速度的換算 kV（見 spawnParticle）。
// ---- Unity Renderer 的尺寸夾限（maxParticleSize／minParticleSize）----
// 量綱定案 2.0（mech_audit M14，2026-11-21 CONFIRMED）：兩者是「螢幕空間分數」
// （fraction of viewport height），不是世界單位；mesh renderer 不吃。證據：
//   1) 2022.3 Scripting API 範例的 GUI 標籤「Minimum/Maximum Screen Space Size」
//      （滑桿 0..1）；manual Renderer module：「expressed as a fraction of viewport
//      size」。
//   2) native：0xac28d4 fmul v5,v5,v16 → 0xac2a80 fmin(size, maxPS×K)，K＝逐幀視口
//      換算係數（libunity.so sha256 726855b90a704e3a…）。
//   3) 歸謬：Unity 預設 maxPS=0.5＋startSize=1 世界單位——世界單位讀法＝每個預設
//      系統出生就被夾半（荒謬）；螢幕分數讀法（0.5＝半視口高）永不咬＝與常識一致。
//   4) 資料面：maxPS=50/99/100/10000 的系統在分數讀法下（>視口 50–10000 倍）同樣
//      永不咬——哨兵讀法等價；對 0.5 的 4,779 顆只有分數讀法對。
// 舊解讀（2026-10-29「世界單位×sizeMul」，誤把 akane dust 實機 7–48px 歸因於夾限
// ——實為軸尺度殘項）把 3,476/5,596 非 mesh 系統硬夾到 ~50px（其中 3,214 顆是
// Unity 預設 0.5）。boke/meteor（startSize 100–200 世界單位）的真巨粒子在分數
// 讀法下仍被夾到半視口＝Unity 的 fillrate 保護語意保留。
// 換算：layerPx × (layerScale×charScale×camScale) ＝ screenPx ⇒
//   cap_layerPx = maxPS × screenH / layerToScreenPx（見 sizeCapViewportPx）。
// 回傳 [floorPx, capPx]（layer px；null＝不夾；視窗退化時不夾，防 Infinity 進 floor）。
function particleSizeCap(d, vpPx) {
  if (d.renderMode === 4) return [null, null];
  if (!Number.isFinite(vpPx)) return [null, null];
  const r = d.renderer || {};
  const mx = Number(r.maxParticleSize), mn = Number(r.minParticleSize);
  return [mn > 0 ? mn * vpPx : null, mx > 0 ? mx * vpPx : null];
}
// 視口分數 1 單位 = 幾 layer px：screenH ÷ (layer→screen 換算)。charScale 隨視窗
// resize 變、骨隨層 particleLayer.scale 每幀變 → sysAxes 每 tick 對每系統重呼時刷新
// （見 sysAxes 快取路徑）。視窗退化（0 高／縮放 0）回 Infinity → particleSizeCap
// 回 [null,null]＝該幀不夾。
function sizeCapViewportPx() {
  const s = (charScale || 1) * cam.scale * (particleLayer ? particleLayer.scale.x : 1);
  const h = app.screen.height;
  return s > 1e-9 && h > 0 ? h / s : Infinity;
}
function sysAxes(sys) {
  if (sys._ax) {
    // M14：floorPx/capPx 量綱＝視口分數——隨視窗大小/charScale/骨隨層縮放變動，
    // 不能隨 _ax 快取。sysAxes 由 tickLobbyParticles 每幀對每系統呼叫，這裡刷新
    // （_ax 其餘欄位與視口無關，維持快取）。
    const [f, c] = particleSizeCap(sys.def, sizeCapViewportPx());
    sys._ax.floorPx = f;
    sys._ax.capPx = c;
    return sys._ax;
  }
  const d = sys.def;
  // P3：工作頁（sys.wpGroup）的 scalingMode=1 換算係數＝1/S（UIRoot 執行期 localScale 的倒數
  // ＝wpLocalScale＝activeHeight/2＝801.5 @1920×1040；level1 MB#168 UIRoot.UpdateScale 0x1C4DC24）。
  // 舊版用 PSLOCAL=400（277 廳 prefab 父層 S*=0.0025 的倒數）→ 工作頁小 2.004 倍；
  // 其他 277 廳 sysRec 無 wpGroup → 仍走 PSLOCAL（76 廳 550 顆 mode1 零變化）。
  const lc = d.scalingMode === 1 ? (sys.wpGroup ? (sys.wpLocalScale || 801.5) : PSLOCAL) : 1;
  const kz = sys.kz ?? 1;   // 透視：z 朝相機放大（world3d，見 initLobbyParticles）
  // mode0 尺寸＝startSize × fullNet × pxu（2026-10-27）：世界 lossy × S* → px，
  // S* = 0.25/A（A＝錨點→prefab 根 scale 積）且世界→px = ×400 ⇒ 乘數 = fullNet×100/A。
  // pxu=100/A_x 只在 A≠100 的 8 廳≠1（ch0180/0182/0204/0205/0232/chinatsu/momiji
  // =0.8696、hanae=1.6129）→ A=100 的廳＝舊行為零變化；舊資料無 pxu ⇒ ?? 1。
  // mode1(Local) 的 400 = 1/S*_norm 與 A 無關（size=startSize×self，世界單位）
  // → px = ×400×self，不動；mode2(Shape) 尺寸寫死 1（native kShape）不動。
  const sizeMul = (d.scalingMode === 1 ? (d.selfScale ?? 1) * lc
                  : d.scalingMode === 2 ? 1
                  : (d.fullNet ?? 1) * (d.pxu ?? 1)) * kz;
  const shapeMul = (d.scalingMode === 0 ? (d.fullNet ?? 1) * (d.pxu ?? 1)
                                       : (d.selfScale ?? 1) * lc) * kz;
  const velMul = sizeMul;
  // vAxes＝dump 端給的「node 本地 1 單位 = 幾 px」三軸（prefab 根空間 1 單位 = 1 px；
  // 2026-10-27 軸尺度模型定案，見 docs/particles-audit-2026-10-26.md §3.1）：
  // mode0(Hierarchy) 直接使用（已含鏈上旋轉與非均勻縮放；xy＝螢幕分量，深度分量在
  // dump 端被丟掉＝螢幕零投影）；mode1/2 只取方向（大小仍由 selfScale/PSLOCAL 決定）。
  const VA = Array.isArray(d.vAxes) && d.vAxes.length === 3 ? d.vAxes : null;
  let AXx = [1, 0], AXy = [0, 1], AXz = [0, 0];
  let vScale = velMul, sScale = shapeMul;
  if (VA) {
    if (d.scalingMode === 0) {
      AXx = [VA[0][0], VA[0][1]];
      AXy = [VA[1][0], VA[1][1]];
      AXz = [VA[2][0], VA[2][1]];
      vScale = sScale = kz;
    } else {
      const nrm = (a) => { const l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; };
      AXx = nrm(VA[0]); AXy = nrm(VA[1]); AXz = nrm(VA[2]);
    }
  }
  // z 軸離群安全閥（2026-10-27）：axLen＝投影前軸長（＝世界 lossy 分量的 px 值）。
  // 正常鏈三分量同量級（1／100／217…），但少數 prefab 單軸差 100 倍以上
  // （airi 櫻花瓣 z=1.9e6 vs x=1.9e4，該軸指向深度）——「startSpeed 沿本地 +Z」
  // 慣例在那些系統會得離譜速度（0.05 本地單位/秒 × 1.9e6 px/單位），且我們沒有
  // 它們的遊戲視覺證據 → 只對這條語意保留安全閥；orbital/radial/ClampVelocity 照套
  // （都在固定幀內）。旗標計數印在 init 日誌（probe 也會看）。
  const fn = d.fullNet ?? 0;
  const an = Array.isArray(d.axLen) && d.axLen.length === 3 ? d.axLen.map(Math.abs) : null;
  const zSane = !an || !(fn > 1e-9) || an[2] <= 4 * Math.max(an[0], an[1], fn);
  // pu＝本地 1 單位＝幾 px（一般化的「每單位 px」，供 rateOverDistance 等把螢幕距離
  // 換回本地單位用）：mode0 帶 vAxes 時＝三軸投影長的平均（vScale 在那裡是 kz，
  // 不含鏈尺度）；其餘＝vScale。
  // 只取螢幕平面兩軸（z 軸投影常為 0＝深度軸，算進去會把 pu 拉低三分之一）。
  const pu = (VA && d.scalingMode === 0)
    ? (Math.hypot(AXx[0], AXx[1]) + Math.hypot(AXy[0], AXy[1])) / 2
    : vScale;
  const [floorPx, capPx] = particleSizeCap(d, sizeCapViewportPx());
  sys._ax = { AXx, AXy, AXz, vScale, sScale, kV: vScale / (sScale || 1), sizeMul, shapeMul, velMul, zSane, pu, floorPx, capPx };
  return sys._ax;
}
// GO 三分量 → 螢幕位移（含 Unity y-up → pixi y-down 的翻轉——只在這裡翻一次）
function goProj(ax, gx, gy, gz, sc) {
  return [(gx * ax.AXx[0] + gy * ax.AXy[0] + gz * ax.AXz[0]) * sc,
          -(gx * ax.AXx[1] + gy * ax.AXy[1] + gz * ax.AXz[1]) * sc];
}
// PSR pivot（夜班 6 N4：指令級 `offset = pivot⊙size`，z 反號但正交 2D 不投影
// → z 分量 no-op）。Unity y-up → 螢幕 y-down：y 取負；偏移隨粒子旋轉。
// pivot=(0,0,0) 回 null（98 顆非零之外的 5,237 顆走零成本路徑）。
function particlePivotOffset(d, w, h, rot) {
  const pv = d.renderer && d.renderer.pivot;
  if (!pv || (!pv[0] && !pv[1])) return null;
  const lx = pv[0] * w, ly = -pv[1] * h;
  const c = Math.cos(rot || 0), s = Math.sin(rot || 0);
  return [lx * c - ly * s, lx * s + ly * c];
}
// PSR flip（夜班 6 N4）：逐軸「被鏡射的粒子比例」（值域 {0,0.5,1} 支持機率語意），
// 出生抽一次回 ±1；0=不鏡射、1=全鏡射。58 顆非零。
function particleFlipSigns(d, rng) {
  const f = d.renderer && d.renderer.flip;
  if (!f) return null;
  const sx = f[0] > 0 && rng() < f[0] ? -1 : 1;
  const sy = f[1] > 0 && rng() < f[1] ? -1 : 1;
  return (sx < 0 || sy < 0) ? [sx, sy] : null;
}
// ---- custom data 曲線取樣：見 renderer/custom-data.js（可單元測試）----
// ---- Linear 色彩空間轉換（libunity Mathf.GammaToLinearSpace 0xf4458；notes_fs_cull_color §2.1）----
// ≤0.04045 → v/12.92；<1 → ((v+0.055)/1.055)^2.4；≥1 → v^2.2（HDR 材質 _Color 走 pow 2.2）。
// 只作用在顏色屬性（Color）的 rgb；alpha 不轉。與 renderer/dsfx-shader.js 的同名函式同式（測試互比）。
function unityGammaToLinear(v) {
  if (v <= 0.04045) return v / 12.92;
  if (v < 1) return Math.pow((v + 0.055) / 1.055, 2.4);
  return Math.pow(v, 2.2);
}
// ---- 粒子背面剔除（renderMode=0；notes_lane_order_final.md §2.4/§3.2-3.3/§5；libunity 0xac1f3c/0xac3d7c）----
// Unity 粒子面版（renderMode=0）的正面＝粒子 local −Z 那一面：四角 block0..3＝左上、右上、
// 右下、左下（TL,TR,BR,BL；索引 0,1,2 與 0,2,3），代數叉積 (v1−v0)×(v2−v0) 指向 local −Z。
// 材質 _Cull_Mode=2（Cull Back）時：正面法線 n＝−normalize(axis3) 與「相機 − 粒子中心」
// 內積 < 0 ⇒ 整顆不畫。只對「資料明確 _Cull_Mode===2」且 renderMode=0 的系統生效（缺鍵不剔除）。
// 資料位置：matFloats._Cull_Mode 優先；2025-26 dump 多數材質把全表放 matParams.floats（matFloats
// 只是家族精選 4-float 子集）→ matFloats 缺鍵時再看 matParams.floats._Cull_Mode。
function particleCullMode(d) {
  if (!d) return null;
  if (d.matFloats && typeof d.matFloats._Cull_Mode === 'number') return d.matFloats._Cull_Mode;
  const pf = d.matParams && d.matParams.floats;
  if (pf && typeof pf._Cull_Mode === 'number') return pf._Cull_Mode;
  return null;
}
function particleCullBack(d) {
  return !!d && d.renderMode === 0 && particleCullMode(d) === 2;
}
// 節點三軸（world3d 框，3×3 欄向量）。優先用 dump 的 axes3d（工作頁 enrich 有 Z 分量）；
// 277 廳只有 vAxes（三軸螢幕 x,y 投影）＋ axLen（投影前軸長）→ 還原每柱 z 分量：
//   z_j = ±√(axLen_j² − x_j² − y_j²)；正交條件 z_k·z_i = −(x_k·x_i + y_k·y_i)；
//   整體符號由框手性決定：工作頁框（z 朝遠、同 Unity left-handed）det>0；
//   277 廳框（z 朝相機、kz=D/(D−z)）det<0（30 顆遊戲可見的 align=2+cull=2 面相機系統皆要求）。
// 資料不足以唯一決定（缺鍵、|v|>axLen、正交殘差大、退化）→ 回 null（不剔除）。
function particleAxes3(d, sys) {
  if (d && Array.isArray(d.axes3d) && d.axes3d.length === 3
      && d.axes3d.every((r) => Array.isArray(r) && r.length === 3)) {
    return d.axes3d.map((r) => [r[0], r[1], r[2]]);
  }
  const VA = d && d.vAxes, AL = d && d.axLen;
  if (!Array.isArray(VA) || VA.length !== 3 || !Array.isArray(AL) || AL.length !== 3) return null;
  if (!VA.every((v) => Array.isArray(v) && v.length >= 2 && Number.isFinite(v[0]) && Number.isFinite(v[1]))) return null;
  if (!AL.every((v) => Number.isFinite(v))) return null;
  const q = VA.map((v, i) => ({ x: v[0], y: v[1], s: Math.abs(AL[i]) }));
  const z2 = q.map((c) => c.s * c.s - c.x * c.x - c.y * c.y);
  if (z2.some((z, i) => z < -1e-3 * q[i].s * q[i].s)) return null;   // 投影比軸長還長 ⇒ 資料不一致
  const z = q.map((c, i) => Math.sqrt(Math.max(0, z2[i])));
  let k = 0;
  for (let i = 1; i < 3; i++) if (z[i] > z[k]) k = i;
  if (!(z[k] > 1e-6 * q[k].s)) return null;   // 三軸全落螢幕平面 ⇒ 無法決定整體 z 符號
  const out = q.map((c, i) => [c.x, c.y, z[i]]);
  for (let i = 0; i < 3; i++) {
    if (i === k) continue;
    const zi = -(q[k].x * q[i].x + q[k].y * q[i].y) / z[k];
    if (Math.abs(Math.abs(zi) - z[i]) > 1e-2 * Math.max(1, q[i].s)) return null;   // 非正交 ⇒ 不猜
    out[i][2] = zi;
  }
  const [a, b, c] = out;
  const cr = [b[1] * c[2] - b[2] * c[1], b[2] * c[0] - b[0] * c[2], b[0] * c[1] - b[1] * c[0]];
  const det = a[0] * cr[0] + a[1] * cr[1] + a[2] * cr[2];
  const wantDet = sys && sys.wpGroup ? 1 : -1;
  if (det * wantDet < 0) for (const col of out) col[2] = -col[2];
  return out;
}
// 相機位置（與 world3d 同框）：工作頁＝(0, 962, −wpZc)（wpZc=11.43×wpLc；notes_native_p2 §4.4）；
// 277 廳＝kz=8720/(8720−z) ⇒ 相機在 z=+8720（initLobbyParticles）。
function particleCamPos(sys) {
  if (sys && sys.wpGroup) return [0, 962, -(WP_UI_ROOT_Z * (sys.wpLocalScale || 801.5))];
  return [0, 0, 8720];
}
// 粒子中心（world3d 框）：emitter world3d + sScale·Σ q_i·axis_i（q＝GO 空間座標）。
function particleCenter3d(d, p, ax, A) {
  const w3 = d && Array.isArray(d.world3d) ? d.world3d : [0, 0, 0];
  const sc = ax ? ax.sScale : 1;
  const q = p && Array.isArray(p.q) ? p.q : [0, 0, 0];
  return [
    w3[0] + (q[0] * A[0][0] + q[1] * A[1][0] + q[2] * A[2][0]) * sc,
    w3[1] + (q[0] * A[0][1] + q[1] * A[1][1] + q[2] * A[2][1]) * sc,
    (w3[2] || 0) + (q[0] * A[0][2] + q[1] * A[1][2] + q[2] * A[2][2]) * sc,
  ];
}
// 背面剔除判定：true＝正面背向相機（dot < 0）→ 不畫。alignment=0（View）＝always camera-facing
// （Unity View billboard 朝相機建面）⇒ 永不剔除；缺鍵／軸資料無法重建 ⇒ 不剔除。
// rotation3D（d.rot3D=true）：renderMode=0 + alignment 0/1/2 走 libunity 0xac1f3c builder
// （notes_fs_edge_sim_rot §2.1–2.3：模擬端把 startRotationX/Y/Z 字面值寫進 psdata，builder 套
//  R_euler = Ry(−θy)·Rx(−θx)·Rz(−θz)，三軸皆 R(−θ)；舊註解引的 0xabb8ec 是 renderMode=4 網格
//  路徑、不經本函式）。故正面法線 n＝−normalize(R_node·R_euler·ẑ)；R_euler·ẑ＝Ry(−ey)·Rx(−ex)·Rz(−ez)·ẑ，
//  ex＝rotX0+sepRotX、ey＝rotY0+sepRotY、ez＝rot0+rotOL（rotationOverLifetime；Rz 不改變 ẑ）。
// 節點三軸 A[0..2] 去長度後為 R_node 三欄（非均勻縮放只縮欄長）。
// rotation3D=false（0xac6544 路徑，同為 Rz(−θ)）維持原式 n＝−normalize(axis3)（Rz 不改變 ẑ）。
// rotOL／sepRotX／sepRotY＝當幀 rotationOverLifetime 的 z／x／y 角（tick 已求值）。
function particleBackfaceCulled(sys, d, p, ax, rotOL = 0, sepRotX = 0, sepRotY = 0) {
  if (!particleCullBack(d)) return false;
  const al = d.renderer ? d.renderer.alignment : 0;
  if (al === 0) return false;
  const A = particleAxes3(d, sys);
  if (!A) return false;
  let n;
  if (d.rot3D === true) {
    const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return l > 1e-9 ? [v[0] / l, v[1] / l, v[2] / l] : null; };
    const a0 = unit(A[0]), a1 = unit(A[1]), a2 = unit(A[2]);
    if (!a0 || !a1 || !a2) return false;
    // libunity 0xac1f3c 套 R(−θ)：三軸角度取負（notes_fs_edge_sim_rot §2.2 emu：+90° → Rx/Ry/Rz(−90°)）。
    const ex = -((p && p.rotX0 || 0) + sepRotX);
    const ey = -((p && p.rotY0 || 0) + sepRotY);
    const ez = -((p && p.rot0 || 0) + rotOL);
    // R_euler＝Ry(ey)·Rx(ex)·Rz(ez) 作用在 local ẑ 上：依序 Rz(ez) → Rx(ex) → Ry(ey)。
    let vx = 0, vy = 0, vz = 1;
    { const c = Math.cos(ez), s = Math.sin(ez); const nx = vx * c - vy * s, ny = vx * s + vy * c; vx = nx; vy = ny; }
    { const c = Math.cos(ex), s = Math.sin(ex); const ny = vy * c - vz * s, nz = vy * s + vz * c; vy = ny; vz = nz; }
    { const c = Math.cos(ey), s = Math.sin(ey); const nx = vx * c + vz * s, nz = -vx * s + vz * c; vx = nx; vz = nz; }
    // R_node·(R_euler·ẑ)（節點三軸為 R_node 三欄）；正面＝local −Z ⇒ 取負。
    const nx = a0[0] * vx + a1[0] * vy + a2[0] * vz;
    const ny = a0[1] * vx + a1[1] * vy + a2[1] * vz;
    const nz = a0[2] * vx + a1[2] * vy + a2[2] * vz;
    const l = Math.hypot(nx, ny, nz);
    if (!(l > 1e-9)) return false;
    n = [-nx / l, -ny / l, -nz / l];
  } else {
    const c2 = A[2];
    const len = Math.hypot(c2[0], c2[1], c2[2]);
    if (!(len > 1e-9)) return false;
    n = [-c2[0] / len, -c2[1] / len, -c2[2] / len];   // 正面法線＝local −Z 經節點三軸
  }
  const c = particleCenter3d(d, p, ax, A);
  const cam = particleCamPos(sys);
  const dot = n[0] * (cam[0] - c[0]) + n[1] * (cam[1] - c[1]) + n[2] * (cam[2] - c[2]);
  return dot < 0;
}
function spawnParticle(sys, opts) {
  const d = sys.def;
  // DSFX 材質：以真正的 Additive_0 fragment 取代 Sprite 近似。
  // 2026-10-30 起資料驅動（matShader 是 DSFX/FX_SHADER_Additive_0 就綁，
  // _Color 取系統的 matColor、_Texture_ST 取材質 tiling）；沒有 matShader 的
  // 舊資料退回 path_id 白名單。A/B 旋鈕見 DSFX_MODE（dsfx=legacy／off）。
  let dsfx = dsfxBindingFor(d, DSFX_MODE);
  // CD 系統需要曲線資料；沒有資料就退回 Sprite（不能拿全 0 的 CD 去畫）。
  // F1 N3#1：CD_CURVES 缺鍵時退回系統自帶的 in-JSON `d.cd`（ch0144 BLK Dust 4 顆）；
  // 兩者皆無才清 null。needsCD 綁定全庫 248 顆，其中僅這 4 顆缺 CC 鍵，影響範圍封閉。
  if (dsfx && dsfx.needsCD && !CD_CURVES[String(d.path_id)] && !d.cd) dsfx = null;
  // 多貼圖家族（family.textures）只採樣 slot 貼圖，系統的 `tex`（常是材質名，
  // 例如 WAKAMOFire 的 FX_MAT_WakamoLobbyFirePtcl，根本沒有 PNG）不是必要條件——
  // 舊版一律先等主貼圖，等不到就永遠不生（airi 火焰／櫻花整組空白）。
  const multiTex = !!(dsfx && dsfx.family.textures && dsfx.family.textures.length);
  // DSFX 系統**不烘 matColor**：fragment 已經乘 _Color（dsfx-shader.js 的乘法鏈），
  // 貼圖再烘一次＝c²（0..1 變暗、>1 被 8-bit 夾成 1 再乘＝HDR 全失）。
  // 影響 137 顆／34 廳（非均勻 matColor 且非 1）；Hanako 13 顆全是均勻或 1，不受影響。
  // 來源：工單 10 T6（shader 原文乘法鏈 vs app.js 烘焙路徑逐項對照）。
  const tex = multiTex ? null : particleTex(sys.pKey, sys.texName, dsfx ? null : d.matColor);
  if (!multiTex && !tex) { sys.emitT = 0.25; return; }   // 貼圖載入中，稍後再發
  // 多貼圖家族（Mask／Distort）：逐 slot 載入；任一 slot 還沒好就延後發射，
  // 避免用白圖畫出錯誤形狀。matSlots 沒解析到的 slot 留空 → shader 取樣白色。
  let dsfxTex = null;
  if (dsfx && dsfx.family.textures) {
    dsfxTex = {};
    for (const slot of dsfx.family.textures) {
      const nm = dsfx.textures && dsfx.textures[slot];
      if (!nm) continue;
      const t = particleTex(sys.pKey, nm, null);
      if (!t) { sys.emitT = 0.25; return; }
      dsfxTex[slot] = t;
    }
  }
  // 尺寸/發射範圍縮放（scalingMode 三模式，native 語意＝libunity 0x94ceac 三路
  // 分支，夜班工單 2 公式 1）：0=Hierarchy（×|lossy|）→ size/shape/vel 全乘
  // fullNet（S* 自相消後=prefab 鏈積）；1=Local（×|自身 localScale|）→ 全乘
  // selfScale×PSLOCAL（1/S*，見 PSLOCAL_DEFAULT 註）——全量規則，不再限家族；
  // 2=Shape（尺寸寫死 1）→ 只縮放發射形狀（×selfScale）。airi 花瓣（mode2）曾誤乘
  // fullNet=217：尺寸放大 217 倍＋雲寬 ±677px。
  // 尺寸/發射範圍縮放（scalingMode 三模式，native 語意＝libunity 0x94ceac 三路
  // 分支，夜班工單 2 公式 1）：0=Hierarchy（×|lossy|）→ size/shape/vel 全乘
  // fullNet（S* 自相消後=prefab 鏈積）；1=Local（×|自身 localScale|）→ 全乘
  // selfScale×PSLOCAL（1/S*，見 PSLOCAL_DEFAULT 註）——全量規則，不再限家族；
  // 2=Shape（尺寸寫死 1）→ 只縮放發射形狀（×selfScale）。airi 花瓣（mode2）曾誤乘
  // fullNet=217：尺寸放大 217 倍＋雲寬 ±677px。axes 每系統快取（sysAxes）。
  const ax = sysAxes(sys);
  const { AXx, AXy, AXz, vScale, sScale, kV, sizeMul, shapeMul, velMul, zSane } = ax;
  // velOk＝可套用第二輪新增速度語意（軸尺度模型已定案；velmod=0 可整批關閉供 A/B）。
  const velOk = !VELMOD_OFF;
  sys.axZOff = !zSane;   // 供 probe/診斷（initLobbyParticles 日誌）讀
  const goVec = (gx, gy, gz, sc) => goProj(ax, gx, gy, gz, sc);
  // 發射位置：shape 各型取樣（audit #3——舊版只做 Box，Cone 1081/Circle 86/Edge 66
  // 等非 Box 系統全落原點）。GO 空間 3D 取樣（box 三軸；circle/cone 平面徑向）
  // 後經 goVec 投影——box 的 GO y 在空間鏈下常為深度（螢幕近零）、z 才是高度。
  // 2026-10-26 第二輪：shape.enabled（模組關閉＝遊戲全部從原點發射，1235 顆）、
  // 真實 radius/angle（dump 舊版讀不存在的鍵，全庫 bump 成 1.0/25°）、arc
  // （部分弧）、radiusThickness（殼發射——圓/錐實作，見下）、pos 含 z。
  const sh = d.shape || {};
  const st = sh.type ?? 5;
  const shapeOn = sh.enabled !== false;   // 模組關閉＝不形狀取樣（也不套 shape 局部偏移）
  const rng = sys.rng;
  // rng＝系統隨數（決定性：randomSeed；見 sysRng）。
  let gx0 = 0, gy0 = 0, gz0 = 0;
  if (!shapeOn) {
    // 無形狀模組：粒子都生在原點（Unity 語意）。__shapeOff 供診斷。
  } else if (st === 5 || st === 15 || st === 16 || st === 18) {
    // Unity 盒系四型：5=Box（體積）、15=BoxShell（表面殼，thickness>0 時往內凹一層）、
    // 16=BoxEdge（只從 12 條邊發射）、18=Rectangle（面，GO 平面內）。舊版全部當體積
    // 取樣＝BoxShell 的粒子浮在盒內（shape.thickness 有值但沒人讀）、BoxEdge 的粒子
    // 不落在線上。產品內 15/16 共 14 顆、18 共 17 顆。
    const hx = (sh.scale?.[0] || 0) / 2, hy = (sh.scale?.[1] || 0) / 2, hz = (sh.scale?.[2] || 0) / 2;
    if (st === 15) {
      // 殼：依面積權重選一面，面上均勻取點，再依 boxThickness 往內縮
      const th = sh.thickness || [0, 0, 0];
      const ax = [Math.max(1e-6, hy * hz), Math.max(1e-6, hx * hz), Math.max(1e-6, hx * hy)];
      const tot = ax[0] * 2 + ax[1] * 2 + ax[2] * 2;
      let pick = rng() * tot, axis = 0, sign = 1;
      for (let i = 0; i < 3; i++) {
        for (const sg of [1, -1]) {
          if (pick < ax[i]) { axis = i; sign = sg; pick = -1; break; }
          pick -= ax[i];
        }
        if (pick < 0) break;
      }
      const u = rng(), v = rng();
      const half = [hx, hy, hz];
      const inset = Math.max(0, th[axis] || 0) * rng();      // thickness>0＝殼層厚度（往內縮）
      const p = [0, 0, 0];
      const o1 = (axis + 1) % 3, o2 = (axis + 2) % 3;
      p[axis] = sign * Math.max(0, half[axis] - inset);
      p[o1] = (u * 2 - 1) * half[o1];
      p[o2] = (v * 2 - 1) * half[o2];
      gx0 = p[0]; gy0 = p[1]; gz0 = p[2];
    } else if (st === 16) {
      // 邊：12 條邊依長度權重，邊上均勻取點
      const e = [[hx, 0, 0], [0, hy, 0], [0, 0, hz]];
      const lens = [hx, hy, hz];
      const tot = 4 * (lens[0] + lens[1] + lens[2]);
      let pick = rng() * Math.max(1e-6, tot), dir = 0;
      for (let i = 0; i < 3; i++) {
        const w = 4 * lens[i];
        if (pick < w) { dir = i; break; }
        pick -= w;
      }
      const t = rng() * 2 - 1;
      const s1 = rng() < 0.5 ? 1 : -1, s2 = rng() < 0.5 ? 1 : -1;
      const o1 = (dir + 1) % 3, o2 = (dir + 2) % 3;
      const p = [0, 0, 0];
      p[dir] = t * e[dir][dir];
      p[o1] = s1 * e[o1][o1];
      p[o2] = s2 * e[o2][o2];
      gx0 = p[0]; gy0 = p[1]; gz0 = p[2];
    } else if (st === 18) {
      // Rectangle＝GO 平面內的矩形（Unity 的 scale.z 不參與）；資料常帶非零 z
      // （airi boke 的 z 半厚 × z 軸投影 ≈ ±17.9 px 的假位移）。
      gx0 = (rng() - 0.5) * (sh.scale?.[0] || 0);
      gy0 = (rng() - 0.5) * (sh.scale?.[1] || 0);
      gz0 = 0;
    } else {
      gx0 = (rng() - 0.5) * (sh.scale?.[0] || 0);
      gy0 = (rng() - 0.5) * (sh.scale?.[1] || 0);
      gz0 = (rng() - 0.5) * (sh.scale?.[2] || 0);
    }
  } else if (st === 0 || st === 2) {
    // Sphere(0)／Hemisphere(2)：**3D 體積取樣**。舊版與圓盤共用 2D 分支
    // （無 z、徑向律錯）→ 27 顆被壓平在一個平面上。
    // 半徑：radiusThickness=1 全實心、<1 為殼層（r³ 內插＝體積均勻）。
    const rr = sh.radius ?? 1;
    const th = Math.max(0, Math.min(1, d.radiusThickness ?? 1));
    const u = rng();
    const r = rr * Math.cbrt(th * th * th + u * (1 - th * th * th));
    let dz = rng() * 2 - 1;                 // 球面均勻：z 均勻、方位角均勻
    if (st === 2) dz = Math.abs(dz);        // 半球：取 +Z 半邊（與錐的 +Z 一致）
    const phi = rng() * Math.PI * 2;
    const sxy = Math.sqrt(Math.max(0, 1 - dz * dz));
    gx0 = sxy * Math.cos(phi) * r;
    gy0 = sxy * Math.sin(phi) * r;
    gz0 = dz * r;
  } else if (st === 10 || st === 11 || st === 4 || st === 8 || st === 9) {
    // 徑向系（圓/錐/球）：radius 為資料真值；thickness=1 全盤、<1 殼（等面積取樣，
    // Unity radiusThickness 語意）；arc<360 只覆蓋部分圓——以局部 +X 為中心展開
    // （Unity 形狀 gizmo 慣例；未證實，但 arc≠360 且非 Box 的系統極少）。
    const rr = sh.radius ?? 1;
    const th = d.radiusThickness ?? 1;
    const arc = (sh.arc ?? 360) * Math.PI / 180;
    // mech_audit round3 形狀取證：Unity 的 arc 從局部 +X 起算、朝 +Y 逆時針單向掃
    // [0, arc]（ArcHandle.cs:125/135-136/144 + ShapeModuleUI.cs:110 的 Rx90·Ry90），
    // 不是以 +X 置中。舊式 (rng()-0.5)*arc 整段偏 arc/2（16 顆 arc≠360 受影響）。
    const a2 = arc >= Math.PI * 2 - 1e-4 ? rng() * Math.PI * 2 : rng() * arc;
    const u = rng();
    let rad = st === 11 ? rr : rr * Math.sqrt(Math.max(0, th * th + u * (1 - th * th)));
    // 鍰長（shape.length，2026-10-27 第四輪）：產品內 1092 顆鍰系 length!=0。Unity
    // 語意＝頂點在發射器原點、底面在本地 +Z 的 length 處；體積取樣（截面半徑 ∝ t
    // ⇒ 體積 ∝ t²）→ t = rng()^(1/3)、徑向再乘 t。舊版一律拓在 z=0 的底面圓盤上
    // （沒有鍰形收斂，且底面半徑直接被當成起點半徑）。
    // Cone(4)＝底面圓盤（不套 length）；只有 ConeVolume(8)/ConeVolumeShell(9) 用 length。
    // 舊版把 4 也套 length → 288 顆沿軸散佈，其中 47 顆 >500px（ch0217 bubble 達 3977px）。
    const coneLen = (st === 8 || st === 9) ? (sh.length || 0) : 0;
    if (coneLen > 1e-6) {
      const tt = Math.cbrt(rng());
      rad *= tt;
      gz0 = coneLen * tt;
    }
    gx0 = Math.cos(a2) * rad; gy0 = Math.sin(a2) * rad;
  } else if (st === 12) {
    gx0 = (rng() * 2 - 1) * (sh.radius ?? sh.scale?.[0] ?? 1);
  }
  // R3 native（r3_shape_scale.md）：M1 = R(m_Rotation)·diag(m_Scale) 對非盒 shape 也一樣；
  // 盒系 5/15/16/18 已用 sh.scale 當全尺寸（＝單位盒×m_Scale），不可重複乘。
  if (shapeOn && st !== 5 && st !== 15 && st !== 16 && st !== 18) {
    gx0 *= sh.scale?.[0] ?? 1; gy0 *= sh.scale?.[1] ?? 1; gz0 *= sh.scale?.[2] ?? 1;
  }
  // randomPositionAmount（R2 native PROVEN，r2_randompos_native.md）：抖動 = rpa × 單位球面
  // 均勻向量（z=2u2−1、φ=2πu1、r=√(1−z²)），於 local shape 空間（旋轉之前）加入，受 m_Scale
  // 縮放（與 base 同一個 M1）；無 0.5 係數。
  if (shapeOn && d.dirMod && d.dirMod.randomPos > 0) {
    const rpa = d.dirMod.randomPos;
    const uz = rng() * 2 - 1;
    const phi = rng() * Math.PI * 2;
    const ur = Math.sqrt(Math.max(0, 1 - uz * uz));
    gx0 += ur * Math.cos(phi) * rpa * (sh.scale?.[0] ?? 1);
    gy0 += ur * Math.sin(phi) * rpa * (sh.scale?.[1] ?? 1);
    gz0 += uz * rpa * (sh.scale?.[2] ?? 1);
  }
  // shape 旋轉（Z→Y→X；GO 空間 XY 平面內 rz 34 系統）；native 的平移在 R·diag(scale) 之後
  // 才加、不經 m_Rotation（0xaf76e0–0xaf7728 組 T、0xb03c0c–0xb03c3c 最後加；r3_shape_scale.md）。
  if (shapeOn) {
    const rz = (sh.rotZ || 0) * Math.PI / 180;
    if (rz) { const c = Math.cos(rz), s2 = Math.sin(rz); const nx = gx0 * c - gy0 * s2, ny = gx0 * s2 + gy0 * c; gx0 = nx; gy0 = ny; }
    // GCL fix M10：ShapeModule.m_Rotation.x/y（非零 14/14 抽樣，如 ch0188 rotY=5、
    // ch0217 rotY=-70）。先繞 Y（x'=x·cos+z·sin, z'=-x·sin+z·cos），再繞 X
    // （y'=y·cos−z·sin, z''=y·sin+z·cos）；角度 deg→rad，rz 維持不變。
    const ry = (sh.rotY || 0) * Math.PI / 180;
    if (ry) { const c = Math.cos(ry), s2 = Math.sin(ry); const nx = gx0 * c + gz0 * s2, nz = -gx0 * s2 + gz0 * c; gx0 = nx; gz0 = nz; }
    const rx = (sh.rotX || 0) * Math.PI / 180;
    if (rx) { const c = Math.cos(rx), s2 = Math.sin(rx); const ny = gy0 * c - gz0 * s2, nz = gy0 * s2 + gz0 * c; gy0 = ny; gz0 = nz; }
    gx0 += sh.pos?.[0] || 0; gy0 += sh.pos?.[1] || 0; gz0 += sh.pos?.[2] || 0;
  }
  const [ox0, oy0] = goVec(gx0, gy0, gz0, sScale);
  let ox = ox0, oy = oy0;
  // 子發射器出生位置（birth 子發射器在父粒子當下位置生成，不套目標 shape）：
  // opts.origin＝父粒子記錄（q＝GO 位置、x/y＝螢幕快取）。
  if (opts && opts.origin) {
    const o = opts.origin;
    gx0 = o.q[0]; gy0 = o.q[1]; gz0 = o.q[2];
    ox = o.x; oy = o.y;
  }
  // 出生隨數取樣（2026-10-26 audit）：Unity 對「生命週期參數」的 Curve 態是
  // 出生時 Evaluate(random01)——舊版一律傳 t=0＝永遠取第一鍵（只有 curve 態受
  // 影響：startLifetime 2 顆、startSize 8 顆、startSpeed/startRotation 0 顆）。
  // scalar/two-constants 不吃 t，行為不變。
  const life = mmcAt(d.startLifetime, sys.rng(), sys.rng);
  let size = mmcAt(d.startSize, sys.rng(), sys.rng) * sizeMul;
  let rot0 = mmcAt(d.startRotation, sys.rng(), sys.rng);
  // size3D（174 顆）：startSizeY＝粒子面的垂直尺寸（billboard 的寬×高不再相等，
  // 舊版一律用 startSize 當長寬＝ayane_multi 的 480×560 被畫成 480×480）。
  const sizeY = (d.size3D && d.startSizeY) ? mmcAt(d.startSizeY, sys.rng(), sys.rng) * sizeMul : null;
  // rotation3D（203 顆）：startRotationX/Y＝粒子面繞 X/Y 軸的傾斜。mech_audit M12：
  // 存原始角度，tick 端用 Rx·Ry 的精確投影（單軸 |cos|、雙軸含交叉項）。
  let rotX0 = 0, rotY0 = 0;
  if (d.rot3D && !ROT3D_OFF) {
    rotX0 = mmcAt(d.startRotationX, sys.rng(), sys.rng);
    rotY0 = mmcAt(d.startRotationY, sys.rng(), sys.rng);
  }
  // tiltX/tiltY 只保留給 trail 寬度（主尺寸不再用獨立 |cos| 相乘）。
  const tiltX = Math.abs(rotY0) > 1e-6 ? Math.max(0.05, Math.abs(Math.cos(rotY0))) : 1;
  const tiltY = Math.abs(rotX0) > 1e-6 ? Math.max(0.05, Math.abs(Math.cos(rotX0))) : 1;
  // 子發射器繼承（properties 位元 2=size、4=rotation）：尺寸/旋轉以父粒子真值覆寫。
  if (opts && opts.size != null) size = opts.size;
  if (opts && opts.rot0 != null) rot0 = opts.rot0;
  // mech_audit M9：drag 的 π(size/2)² 用世界單位，不是 px；size 已乘 sizeMul。
  const sizeWorld = size / (sizeMul || 1);
  let pOrb = null, pRad = 0, pSpd = 1;
  // velocityOverLifetime（audit #2：2141 系統 x/y 非零；z 分量 2026-10-26 補抽）、
  // ForceModule（564 系統非零——hanako Star fx=−0.5、atsuko fx=500）、orbital/
  // radial（第二輪：3042/1049 顆 enabled 非零，引擎過去完全沒讀——hanako dust 的
  // 運動幾乎全靠它們）一律以 **GO 空間三分量**存進 p.v/p.f，每幀投影（見 tick）。
  // speedModifier（第二輪）：Unity 語意＝粒子「沿行進方向的速率乘數」——boke 家族
  // 全庫 =0＝粒子原地明滅（舊版沒讀、粒子照樣漂）。
  const gv = [0, 0, 0];
  if (d.velocityOL) {
    gv[0] = mmcAt(d.velocityOL.x, sys.rng(), sys.rng);
    gv[1] = mmcAt(d.velocityOL.y, sys.rng(), sys.rng);
    gv[2] = mmcAt(d.velocityOL.z, sys.rng(), sys.rng);
    // space=World（2112 顆）：分量在世界軸上——用 dump 的 wRot 轉回 node 本地
    // （舊版一律當本地軸＝鏈旋轉過的系統方向整體偏轉：實測 1935 顆 xy 非零者中
    // 1520 顆偏 >5°、1178 顆 >30°，中位 43°）。
    const wrotV = (!WSP_OFF && Array.isArray(d.velocityOL.wRot)) ? d.velocityOL.wRot : null;
    if (wrotV) {
      const lv = worldToLocal(wrotV, gv);
      gv[0] = lv[0]; gv[1] = lv[1]; gv[2] = lv[2];
    }
    // orbital/radial（同模組）：orbital＝繞發射器 GO 三軸的角速度（rad/秒，Unity
    // ——實作為速度貢獻 ω×q，見 tickLobbyParticles；寫成速度才能受 LimitVelocity 夾限）
    // 序列化角量慣例——startRotation 0..2π 實測；文獻未明載單位，故留 orbMul/
    // radMul 旋鈕供仲裁）。radial＝沿徑向（遠離發射器原點）的速度（單位/秒）。
    if (velOk && d.velocityOL.orbital) {
      let o = d.velocityOL.orbital.map((m) => mmcAt(m, sys.rng(), sys.rng));
      // orbital 軸同受 space 影響（世界空間＝繞世界軸公轉）：角速度向量只轉軸
      // （rad/s 不隨尺度換算；非均勻鏈下為近似）。
      const wrotO = (!WSP_OFF && Array.isArray(d.velocityOL.wRot)) ? d.velocityOL.wRot : null;
      if (wrotO && o.some((x) => Math.abs(x) > 1e-9)) o = worldToLocal(wrotO, o);
      if (o.some((x) => Math.abs(x) > 1e-9)) pOrb = o.map((x) => x * (Number.isFinite(ORB_MUL) ? ORB_MUL : 1));
    }
    if (velOk && d.velocityOL.radial) {
      const rd = mmcAt(d.velocityOL.radial, sys.rng(), sys.rng);
      if (Math.abs(rd) > 1e-9) pRad = rd * (Number.isFinite(RAD_MUL) ? RAD_MUL : 1);
    }
    if (!VELMOD_OFF && d.velocityOL.speedModifier) {
      const sm = mmcAt(d.velocityOL.speedModifier, sys.rng(), sys.rng);
      if (Math.abs(sm - 1) > 1e-9) pSpd = Math.max(0, sm);
    }
  }
  // mech_audit M7：重力是世界空間加速度（-Y），不是螢幕 y 的獨立累加；tick 端用
  // gravRot 轉回 GO 空間後加進 v，再受 ClampVelocity／drag／speedModifier 管。
  let gravWorld = 0;
  if (d.gravity) gravWorld = d.gravity * 9.81 * GRAV_MUL;
  const gravRot = (d.velocityOL && Array.isArray(d.velocityOL.wRot)) ? d.velocityOL.wRot : null;
  let gf = null;
  if (d.forceOL) {
    gf = [mmcAt(d.forceOL.x, sys.rng(), sys.rng),
          mmcAt(d.forceOL.y, sys.rng(), sys.rng),
          mmcAt(d.forceOL.z, sys.rng(), sys.rng)];
    const wrotF = (!WSP_OFF && Array.isArray(d.forceOL.wRot)) ? d.forceOL.wRot : null;
    if (wrotF) {
      const lf = worldToLocal(wrotF, gf);
      gf[0] = lf[0]; gf[1] = lf[1]; gf[2] = lf[2];
    }
    if (!gf.some((x) => Math.abs(x) > 1e-9)) gf = null;
  }
  // startSpeed 的方向（GO 空間）：Box/BoxShell/BoxEdge/Rectangle/Circle/CircleEdge/
  // Edge 的發射軸＝本地 +Z——「GO z 是深度軸、螢幕零投影」只在某些鏈成立（airi
  // particle 鏈正是如此），其餘鏈（hanako dust 的 66°、boke_L_2 的 23°）GO z 有
  // 螢幕投影：舊版直接不投影＋Z＝這些系統的 startSpeed 整段丟失（第二輪修）。
  // Cone 系＝半角展開（軸分量 spd）＋徑向分量；Sphere 徑向投影（未實作 +Z）。
  {
    const spd = mmcAt(d.startSpeed, sys.rng(), sys.rng);
    if (spd > 1e-9) {
      let dx = 0, dy = 0, dz = 0;
      if (st === 4 || st === 8 || st === 9) {
        const half = (sh.angle ?? 25) * Math.PI / 180;
        const phi = sys.rng() * Math.PI * 2;
        if (velOk) {
          // mech_audit round2：Cone 的 |v| 必須恆等 startSpeed（Unity 只彎方向）；
          // 舊 tan(half·rng) 讓 |v|=spd·√(1+tan²)（25° 1.10×、45° 1.41×）。
          // 方向在錐固體角內均勻：cosθ ~ U[cos half, 1]。
          const cosT = 1 - sys.rng() * (1 - Math.cos(half));
          const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
          dx = spd * sinT * Math.cos(phi);
          dy = spd * sinT * Math.sin(phi);
          dz = spd * cosT;
        } else {
          const m = spd * Math.tan(half * sys.rng());
          dx = Math.cos(phi) * m; dy = Math.sin(phi) * m;
        }
      } else if (st === 0 || st === 2) {
        const phi = sys.rng() * Math.PI * 2;
        const m = spd * Math.sqrt(sys.rng());
        dx = Math.cos(phi) * m; dy = Math.sin(phi) * m;
      } else if (velOk && zSane) {
        dz = spd;   // 其餘（含 Box 4832 顆）＝沿本地 +Z（z 軸離群者見 zSane）
      }
      // ShapeModule 方向修飾（2026-10-27 第四輪；raw 39/23/9 顆）：
      // randomDirectionAmount＝發射方向與均勻隨機方向的插值量；sphericalDirectionAmount
      // ＝朝球面均勻隨機方向插值。未帶 dirMod 的系統（絕大多數）走原路徑不變
      // （cone 的半角/速度關聯、sphere 的 sqrt(r) 分佈逐字保留＝已驗收行為不動）。
      const dm = shapeOn ? d.dirMod : null;
      if (dm && (dm.randomDir > 0 || dm.spherical > 0)) {
        const nrm = (v) => { const L = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / L, v[1] / L, v[2] / L]; };
        const rr = () => {
          const z = sys.rng() * 2 - 1, ph = sys.rng() * Math.PI * 2;
          const s = Math.sqrt(Math.max(0, 1 - z * z));
          return [s * Math.cos(ph), s * Math.sin(ph), z];
        };
        let d1 = nrm([dx, dy, dz]);
        if (dm.randomDir > 0) {
          const q = rr(), k = Math.min(1, dm.randomDir);
          d1 = nrm([d1[0] + (q[0] - d1[0]) * k, d1[1] + (q[1] - d1[1]) * k, d1[2] + (q[2] - d1[2]) * k]);
        }
        if (dm.spherical > 0) {
          const q = rr(), k = Math.min(1, dm.spherical);
          d1 = nrm([d1[0] + (q[0] - d1[0]) * k, d1[1] + (q[1] - d1[1]) * k, d1[2] + (q[2] - d1[2]) * k]);
        }
        dx = d1[0] * spd; dy = d1[1] * spd; dz = d1[2] * spd;
      }
      gv[0] += dx; gv[1] += dy; gv[2] += dz;
    }
  }
  // 速度上限（ClampVelocity＝LimitVelocityOverLifetime，1006 顆 enabled）：
  // limit（GO 單位/秒）是速度上限；separateAxis=false 走 magnitude |v| 球形夾限，
  // dampen>0 以 1-powf(1-d,30|dt|) 類比 lerp 向 L 收斂（見 clampVelocityGO 註解），
  // drag 為指數阻力。全部由 libunity.so 0x977b68 反彙編證實（physics_*.json）。
  // 重力曲線（2026-10-27 第四輪）：gravityModifier 有 93 顆是非線性態（curve/two-curves）
  // ——舊版只看常數值，曲線部分整段丟失。改存曲線，tick 逐幀以生命進度取值。
  let gravCurve = null;
  if (d.gravityCurve && d.gravityCurve.mode !== 'scalar' && d.gravityCurve.mode !== 'constant') {
    gravCurve = d.gravityCurve;
  }
  let pLimit = null, pDampen = 0, pDrag = 0, clampSpec = null;
  if (velOk && d.clampVelocity) {
    const cvv = d.clampVelocity;
    const lim = mmcAt(cvv.limit || { mode: 'scalar', v: 0 }, sys.rng(), sys.rng);
    if (lim > 1e-9) {
      pLimit = lim;
      pDampen = cvv.dampen || 0;
      const dg = cvv.drag ? mmcAt(cvv.drag, sys.rng(), sys.rng) : 0;
      if (dg > 1e-9) pDrag = dg;
      // separateAxis=false 時限幅用 magnitude 曲線（libunity.so 0x977d20
      // ld1r v17,[x10=x22+0x7c]，模組 +0x7c；分支 0x977ca8）。dump_lobby_particles.py
      // 只抽 x/y/z→limit/limitY/limitZ，magnitude 由 extract_clamp_magnitude.py 補抽進
      // cvv.magnitude；此處求值為 L，不存在或 __fallback__ 才退回 x 曲線的 lim。
      // =true 才需要 y/z 各自的 L。來源理由見 physics_clampvelocity.json。
      // 注意：two-constants magnitude 的 mmcAt 會耗一個 rng()（引擎評估 MinMaxCurve
      // 同樣抽隨數），故這些系統的後續 RNG 序列較舊版平移一格；__fallback__／無
      // magnitude 系統不抽、序列不變。此平移是正確取樣 magnitude 的必然結果。
      const sep = !!cvv.separateAxis;
      const mag = cvv.magnitude;               // MinMaxCurve schema（或 __fallback__ 標記）
      const magL = mag && mag.mode !== '__fallback__'
        ? mmcAt(mag, sys.rng(), sys.rng) : null;
      const limY = sep ? mmcAt(cvv.limitY || { mode: 'scalar', v: 0 }, sys.rng(), sys.rng) : lim;
      const limZ = sep ? mmcAt(cvv.limitZ || { mode: 'scalar', v: 0 }, sys.rng(), sys.rng) : lim;
      clampSpec = { limit: lim, limitY: limY, limitZ: limZ, separateAxis: sep, dampen: pDampen,
                    magnitude: magL, hasMagnitude: !!(mag && mag.mode !== '__fallback__') };
    }
  }
  // HDR _Color（audit #4）：均勻色（全庫慣例）改疊加繪製——舊版烘進 8-bit 貼圖
  // clip 在 1.0（dust ×4 變硬白點＋加法亮度剩 ×1）。k 拆 floor+frac 層，各層
  // alpha×權重，加法累加＝k×亮度且保留光暈衰減。非均勻色退回烘焙（罕見）。
  const mc = d.matColor;
  // DSFX：_Color（HDR）已在 fragment 內乘一次，不能再拆 floor/frac 圖層，
  // 否則會把 11.98 倍再乘 12 次。單一 mesh 交給 HDR 兩段式（float RT）保留 >1。
  const k = dsfx ? 1 : ((mc && mc[0] === mc[1] && mc[1] === mc[2] && mc[0] >= 0) ? mc[0] : 1);
  // _Color 全黑（加法下 rgb×0 = 完全不可見）：舊版 k=(uniform && mc[0]>0)?mc[0]:1 會把
  // 黑色當成 1＝畫成純白（2026-10-26 audit；現庫無黑 _Color 系統，屬未來保護）。
  if (k <= 0) return;
  const nFull = Math.max(1, Math.floor(k + 1e-6));
  const frac = Math.max(0, k - nFull);
  // UVModule 幀貼圖（audit #1）。Mesh 不逐幀換圖，出生時先選對固定幀（meshInitialUV）。
  const uvN = d.uvTiles ? (d.uvTiles[0] * d.uvTiles[1]) : 0;
  // mesh 幾何照算：DSFX 家族現在也支援 mesh 粒子（Mask／Distort／Step 多為 mesh），
  // 由 mkLayer 依 meshGeo 是否存在選擇 quad 或 mesh 幾何。
  const meshGeo = meshGeometryFor(sys);
  // DSFX billboard 也吃 UV module：初始幀先算好，避免第一幀閃 frame 0。
  const meshUV = (meshGeo || dsfx) ? meshInitialUV(d, sys) : null;
  const tex0 = dsfx ? tex : (uvN > 1 ? (frameTexture(sys, meshUV ? meshUV.fi : 0) || tex) : tex);
  const layers = [];
  const mkLayer = (t0) => (dsfx
    ? (meshGeo ? makeLayerDsfxMesh(t0) : makeLayerDsfx(t0))
    : meshGeo ? makeLayerMesh(t0) : { sp: makeLayerSprite(t0), tex: t0 });
  for (let i = 0; i < nFull; i++) layers.push(Object.assign({ w: 1 }, mkLayer(tex0)));
  if (frac > 0.02) layers.push(Object.assign({ w: frac }, mkLayer(tex0)));
  if (!layers.length) layers.push(Object.assign({ w: 1 }, mkLayer(tex0)));
  function makeLayerDsfx(t0) {
    if (d._wpPersp3d) return makeLayerDsfxPersp(t0);   // 機制 B：tilted 3D → 細分透視網格（旗標在 sys.def＝d，同 d._wpTilted 慣例）
    const m = createDsfxQuad({
      texture: t0,
      textures: dsfxTex || undefined,
      family: dsfx.family,
      material: dsfx.material,
      uvTiles: d.uvTiles,
      startColor: d.startColor?.rgba || [1, 1, 1, 1],
      frame: meshUV ? meshUV.fi : 0,
    });
    // §G21：wrap 真值套到「shader 實際取樣的 ImageSource 副本」（原 source 不生效）。
    applyDsfxWrap(m.shader && m.shader.resources,
      { ...(dsfx.textures || {}), _Texture: sys.texName });
    m.position.set(ox, oy);
    m.rotation = -rot0;
    sys.container.addChild(m);
    return { sp: m, tex: t0, ug: m.__dsfx.ug, dsfx: m };
  }
  // 機制 B（2026-12-29）：工作頁 tilted 3D 系統（夜 Floor Shadow 等：d._wpPersp3d＝sys.def._wpPersp3d）的細分透視網格層。
  // 幾何每顆粒子獨立（createSubdividedQuadGeometry：81 網格頂點＋256 交點槽位/128 三角形；不共用
  // _quadGeomCache 的 4 頂點方形）；網格頂點位置由 tickLobbyParticles 的 persp 分支
  // （updateWpPersp3dLayer）寫入，額外交點槽位由其 Sutherland–Hodgman 近平面裁切填（2027-01-01）。
  // 銷毀：destroyParts 看到 L.perspGeo 會自行 geo.destroy()（Mesh.destroy 不銷毀幾何）。
  function makeLayerDsfxPersp(t0) {
    const txP = Math.max(1, ((d.uvTiles && d.uvTiles[0]) || 1) | 0);
    const tyP = Math.max(1, ((d.uvTiles && d.uvTiles[1]) || 1) | 0);
    const geo = createSubdividedQuadGeometry(WP_PERSP_GRID, txP, tyP, WP_PERSP_GRID * WP_PERSP_GRID * 4);
    const m = createDsfxMesh({
      geometry: geo,
      textures: dsfxTex || { _Tex_Main: t0, _Texture: t0 },
      family: dsfx.family,
      material: dsfx.material,
      uvTiles: d.uvTiles,
      frame: meshUV ? meshUV.fi : 0,
      tint: (d.startColor?.rgba || [1, 1, 1, 1]).slice(0, 3),
      alpha: d.startColor?.rgba?.[3] ?? 1,
    });
    applyDsfxWrap(m.shader && m.shader.resources,
      { ...(dsfx.textures || {}), _Texture: sys.texName });
    m.position.set(ox, oy);
    m.rotation = -rot0;
    sys.container.addChild(m);
    return { sp: m, tex: t0, ug: m.__dsfx.ug, dsfx: m, perspGeo: geo, perspKey: null };
  }
  // DSFX mesh 粒子：同一 fragment，幾何改用 MESH_GEOM（Mask／Distort 大宗是 mesh）。
  function makeLayerDsfxMesh(t0) {
    const m = createDsfxMesh({
      geometry: meshGeo,
      textures: dsfxTex || { _Tex_Main: t0, _Texture: t0 },
      family: dsfx.family,
      material: dsfx.material,
      uvTiles: d.uvTiles || [1, 1],
      frame: meshUV ? meshUV.fi : 0,
      tint: (d.startColor?.rgba || [1, 1, 1, 1]).slice(0, 3),
      alpha: d.startColor?.rgba?.[3] ?? 1,
    });
    // §G21：wrap 真值（表內逐軸）；N6 uvWrap 降為「表外名字」的 fallback——且要打在
    // 取樣副本上（舊版打 t0.source＝straightAlphaSource 副本不吃原 style＝無效 no-op）。
    applyDsfxWrap(m.shader && m.shader.resources,
      dsfxTex ? { ...(dsfx.textures || {}) } : { _Texture: sys.texName });
    if (meshGeo.uvWrap) {
      const rs = m.shader && m.shader.resources;
      const names = dsfxTex ? (dsfx.textures || {})
        : { _Texture: sys.texName, _Tex_Main: sys.texName };
      for (const [k, nm] of Object.entries(names)) {
        if (texTruthEntry(nm)) continue;   // 表內＝遊戲真值優先（uvWrap 是 N6 舊意圖）
        const s2 = rs && rs[k];
        if (s2 && s2.style) {
          try { s2.style.addressModeU = 'repeat'; s2.style.addressModeV = 'repeat'; } catch {}
        }
      }
    }
    m.position.set(ox, oy);
    m.rotation = -rot0;
    sys.container.addChild(m);
    return { sp: m, tex: t0, ug: m.__dsfx.ug, dsfx: m };
  }
  function makeLayerMesh(t0) {
    const ug = new UniformGroup({
      uTint: { value: [1, 1, 1], type: 'vec3<f32>' },
      uAlpha: { value: 1, type: 'f32' },
      uFlip: { value: [0, 0], type: 'vec2<f32>' },
    });
    // N6：UV 越界的 mesh（sea1/2/3 等 8 個）用 repeat wrap；其餘 mesh UV 在 [0,1] 內，
    // repeat 與 clamp 等價。貼圖來源共用，對其他系統無影響（它們的 UV 不越界）。
    if (meshGeo.uvWrap) {
      try { t0.source.style.addressModeU = 'repeat'; t0.source.style.addressModeV = 'repeat'; } catch {}
    }
    const shader = new Shader({
      glProgram: GlProgram.from({ vertex: MESH_PARTICLE_VERT, fragment: MESH_PARTICLE_FRAG }),
      resources: { uTex: t0.source, uCol: ug },
    });
    const m = new Mesh({ geometry: meshGeo, shader });
    m.blendMode = 'add';
    m.position.set(ox, oy);
    sys.container.addChild(m);
    return { sp: m, tex: t0, ug };
  }
  function makeLayerSprite(t0) {
    const sp = new Sprite(t0);
    sp.anchor.set(0.5);
    sp.blendMode = 'add';
    // goVec 已含 Unity y-up → pixi y-down 的翻轉；舊版在此又翻一次＝每顆粒子第一幀
    // 位置與後續幀（sp.position.set(p.x,p.y)）相差 2·oy，y 偏移大的發射盒會出現
    // 單幀跳位（2026-10-26 audit）。
    sp.position.set(ox, oy);
    sp.rotation = -rot0;
    sys.container.addChild(sp);
    return sp;
  }
  // 粒子狀態：q＝GO 空間位置（Unity 公尺）、v＝GO 空間速度、f＝GO 空間加速度；
  // 每幀經 goProj 投影成螢幕像素（x/y 為快取，供 debug/probe）。重力殘項維持
  // 螢幕 y 累加（gvy/gy）。kV＝GO 速度→GO 位置的換算（位置用 sScale、速度用
  // vScale 投影，兩者比即 kV；見 sysAxes）。
  const p = { sp: layers[0].sp, layers, mesh: !!meshGeo, dsfx: !!dsfx, age: 0, life: Math.max(0.05, life), baseSize: size, sizeY, baseAlpha: 1, rgb: [1,1,1],
              tiltX, tiltY,
              // Stretched billboard 參數（renderMode=1；其餘為 null＝舊路徑）。
              stretch: (d.renderMode === 1 && !STRETCH_OFF && d.renderer)
                ? { k: d.renderer.lengthScale ?? 1, vk: d.renderer.velocityScale || 0 } : null,
              id: ++particleIdSeq,
              x: ox, y: oy, q: [gx0, gy0, gz0], v: gv, f: gf, kV,
              orb: pOrb, rad: pRad, spd: pSpd, limit: pLimit, dampen: pDampen, drag: pDrag,
              // GCL fix M8：drag 乘子旗標 + startSize（size 以出生尺寸計）。
              multDragBySize: !!(velOk && d.clampVelocity?.multDragBySize),
              multDragByVel: !!(velOk && d.clampVelocity?.multDragByVel),
              size, sizeWorld, rotX0, rotY0,
              clampSpec,
              // 公轉中心偏移（本地單位，與 q 同一空間；見 ORB_OFFSETS 註解）。
              orbC: (!ORB_OFF_ && pOrb) ? (ORB_OFFSETS[String(d.path_id)] || null) : null,
              gravWorld, gravRot, gravCurve, rot0,
              // 錨點 roll（工單 8 N2）：alignment=2 的 billboard 粒子在 Unity 空間
              // 多轉這個角（Pixi 空間由 rotOut 的負號統一處理）。
              anchorRoll: (ANCHOR_ROLL_OFF ? 0
                : ((ALIGN_ROLL[String(d.path_id)] || 0) * Math.PI) / 180
                  // alignMesh=1（opt-in A/B）：Mesh＋alignment=2(Local) 的發射器面內 roll
                  // ＝atan2(vAxes[0])（R6 2026-12-17；ALIGN_ROLL 已覆蓋者不重複加）。
                  + ((ALIGN_MESH_ON && d.renderMode === 4 && d.renderer && d.renderer.alignment === 2
                      && ALIGN_ROLL[String(d.path_id)] === undefined
                      && Array.isArray(d.vAxes) && Array.isArray(d.vAxes[0]))
                     ? Math.atan2(d.vAxes[0][1], d.vAxes[0][0]) : 0)),
              // custom data 曲線（每顆粒子固定一個 two-curves 隨機值）。
              // F1 N3#1：CC 缺鍵時用 in-JSON d.cd（與 gate 同步；見 spawnParticle 註解）。
              cdDef: (dsfx && dsfx.needsCD) ? (CD_CURVES[String(d.path_id)] || d.cd || null) : null,
              cdRnd: sys.rng(),
              // 1a 家族：varying 由 vertex 端用 CD 選擇器乘出來，這裡先把選擇器與
              // 暫存陣列掛在粒子上（見 custom-data.js 的 distort1aVecs）。
              cdKind: dsfx ? dsfx.family.cdKind : null,
              cdSel: (dsfx && dsfx.family.cdKind) ? {
                // 1a 家族的 vertex 端組裝（custom-data.js 的 pair()）：每組選擇器＋
                // 對應貼圖的 ST（tiling 項要乘 ST，2026-10-31 稽核修正）。
                dTil1: dsfx.material._CustomData_DistortTiling_CD1XYXY,
                dOff1: dsfx.material._CustomData_DistortOffset_CD1XYXY,
                dTil2: dsfx.material._CustomData_DistortTiling_CD2XYXY,
                dOff2: dsfx.material._CustomData_DistortOffset_CD2XYXY,
                mTil1: dsfx.material._CustomData_MainTiling_CD1XYXY,
                mOff1: dsfx.material._CustomData_MainOffset_CD1XYXY,
                mTil2: dsfx.material._CustomData_MainTiling_CD2XYXY,
                mOff2: dsfx.material._CustomData_MainOffset_CD2XYXY,
                kTil1: dsfx.material._CustomData_MaskTiling_CD1XYXY,
                kOff1: dsfx.material._CustomData_MaskOffset_CD1XYXY,
                kTil2: dsfx.material._CustomData_MaskTiling_CD2XYXY,
                kOff2: dsfx.material._CustomData_MaskOffset_CD2XYXY,
                // Double 專用（R/G 兩層）
                dTilR1: dsfx.material._CustomData_DistortTilingR_CD1XYXY,
                dOffR1: dsfx.material._CustomData_DistortOffsetR_CD1XYXY,
                dTilR2: dsfx.material._CustomData_DistortTilingR_CD2XYXY,
                dOffR2: dsfx.material._CustomData_DistortOffsetR_CD2XYXY,
                dTilG1: dsfx.material._CustomData_DistortTilingG_CD1XYXY,
                dOffG1: dsfx.material._CustomData_DistortOffsetG_CD1XYXY,
                dTilG2: dsfx.material._CustomData_DistortTilingG_CD2XYXY,
                dOffG2: dsfx.material._CustomData_DistortOffsetG_CD2XYXY,
                stD: dsfx.material._Tex_Distort_ST,
                stM: dsfx.material._Tex_Main_ST,
                stK: dsfx.material._Tex_Mask_ST,
                stRG: dsfx.material._Tex_DistortRG_ST,
              } : null,
              cdTmp: { t3: [0, 0], t5: [0, 0, 0, 0], t6: [0, 0] },
              // DSFX 的 UV frame 在建立 mesh 時已設好；Sprite 仍從 0 開始，
              // 第一幀由 update 依 uvFrameIndex 修正。
              frame: dsfx && meshUV ? meshUV.fi : 0,
              gradU: sys.rng(),
              uvR: (meshUV && meshUV.uvR != null) ? meshUV.uvR : sys.rng(),
              // GCL fix M11b：startFrame 出生偏移（mesh 用 meshUV 已求好的值，避免重抽）。
              uvStartFrame: startFrameAt(d, sys),
              // PSR flip：出生抽一次逐軸鏡射（見 particleFlipSigns）。
              flip: FLIP_OFF ? null : particleFlipSigns(d, sys.rng),
              // SingleRow 隨機列（rowMode=1；全庫目前 0 顆，保留語意）。
              uvRow: (meshUV && meshUV.uvRow != null) ? meshUV.uvRow
                : ((d.uvAnim?.type === 1 && (d.uvRowMode ?? 0) === 1) ? sys.rng() : null) };
              // TwoGradients/rotOL 插值與 UV two-constants 各自獨立隨數（Unity Evaluate 語意）
  if (d.startColor?.mode === 'two-constants') {
    const c = d.startColor, u = sys.rng();
    p.rgb = [0,1,2].map((j) => c.min[j] + (c.max[j] - c.min[j]) * u);
    p.baseAlpha = c.min[3] + (c.max[3] - c.min[3]) * u;
  } else if (d.startColor?.mode === 'constant') {
    p.rgb = d.startColor.rgba.slice(0, 3); p.baseAlpha = d.startColor.rgba[3];
  } else if (d.startColor?.mode === 'two-gradients' && d.startColor.min && d.startColor.max) {
    // mech_audit M1：Unity 對 TwoGradients 是每顆粒子 Lerp(min.Evaluate(u), max.Evaluate(u), rnd)，
    // 不是只取 max 側。u 與 rnd 各自獨立（與 colorOverLifetime 的 two-gradients 同語意）。
    const mn = d.startColor.min, mx = d.startColor.max;
    const r = sys.rng();
    const rgbMin = gradRgbAt(mn, p.gradU, [1, 1, 1]) || [1, 1, 1];
    const rgbMax = gradRgbAt(mx, p.gradU, [1, 1, 1]) || [1, 1, 1];
    p.rgb = [0, 1, 2].map((j) => rgbMin[j] + (rgbMax[j] - rgbMin[j]) * r);
    const aMin = gradAlphaAt(mn, p.gradU), aMax = gradAlphaAt(mx, p.gradU);
    p.baseAlpha = aMin + (aMax - aMin) * r;
  } else if (d.startColor?.mode === 'gradient') {
    // 單梯度態：Unity 在出生時以隨機 u 取梯度值（per-particle 固定）。
    const gset = d.startColor.max || d.startColor.min;
    if (gset) {
      const rgb2 = gradRgbAt(gset, p.gradU, [1, 1, 1]);
      if (rgb2) p.rgb = rgb2;
      p.baseAlpha = gradAlphaAt(gset, p.gradU);
    }
  }
  // randomizeRotationDirection（InitialModule，產品內 1 顆）：以數值為機率抽旋轉正負號。
  if (d.randomizeDirection) {
    const pr = Math.min(1, Math.abs(d.randomizeDirection));
    if (sys.rng() < pr) rot0 = -rot0;
  }
  // Linear 色彩空間（globalgamemanagers m_ActiveColorSpace=1；PSR m_ApplyActiveColorSpace=True —
  // notes_fs_hidden_cause §B.4、notes_fs_cull_color §2）：Unity 在 Linear 專案把粒子顏色
  // （startColor → vertex vColor）sRGB→Linear 後才送 shader（libunity Mathf.GammaToLinearSpace
  // 0xf4458：≤0.04045→/12.92、<1→((v+0.055)/1.055)^2.4、≥1→v^2.2）。只轉 rgb，alpha 不轉。
  p.rgb = [unityGammaToLinear(p.rgb[0]), unityGammaToLinear(p.rgb[1]), unityGammaToLinear(p.rgb[2])];
  const tint = rgbTint(p.rgb);
  for (const L of layers) { L.sp.tint = tint; L.sp.alpha = p.baseAlpha * L.w; }
  // World simulationSpace（moveWithTransform=1）：出生當下凍結發射器的世界框 M_τ（層矩陣
  // 快取 cur：T_τ、A_τ）。粒子 q/v 仍留在 GO 本地積分；draw 時用它換算回出生世界位置
  // W = T_τ + A_τ·(c + P)。同幀 M_τ==M_t ⇒ 逐位同 Local（idle 骨骼靜止的廳）。
  if (sys.worldSim) {
    const bf = sys.boneFollow;
    const m = (bf && bf.cur) || { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 };
    const cx = sys.container.position.x, cy = sys.container.position.y;
    p.wa = m.a; p.wb = m.b; p.wc = m.c; p.wd = m.d;
    p.wtx = m.tx + m.a * cx + m.c * cy;   // M_τ 對 container 原點 c 的映射（＝W at P=0）
    p.wty = m.ty + m.b * cx + m.d * cy;
    p.we = bf ? (bf.epoch | 0) : 0;
  }
  sys.parts.push(p);
  // trace（唯讀、預設關）：記下這顆粒子的完整出生參數，供參考模擬器以同一組
  // 參數重播運動、逐幀對照。關閉時只多一次布林判斷，不改變任何行為。
  if (window.__baTraceOn) {
    window.__baTraceSpawns.push({
      name: sys.def.name, path_id: String(sys.def.path_id), id: p.id,
      q: [p.q[0], p.q[1], p.q[2]], v: [p.v[0], p.v[1], p.v[2]],
      f: p.f ? p.f.slice() : null, orb: p.orb ? p.orb.slice() : null,
      orbC: p.orbC ? p.orbC.slice() : null, rad: p.rad, spd: p.spd,
      clampSpec: p.clampSpec ? { ...p.clampSpec } : null,
      drag: p.drag, multDragBySize: !!p.multDragBySize, multDragByVel: !!p.multDragByVel,
      sizeWorld: p.sizeWorld, size: p.baseSize, sizeY: p.sizeY,
      rot0: p.rot0, rotX0: p.rotX0, rotY0: p.rotY0,
      rgb: p.rgb ? p.rgb.slice() : null, baseAlpha: p.baseAlpha,
      gradU: p.gradU, life: p.life,
      uvR: p.uvR, uvStartFrame: p.uvStartFrame, uvRow: p.uvRow,
      flip: p.flip ? p.flip.slice() : null,
      gravWorld: p.gravWorld, gravCurve: p.gravCurve || null,
      gravRot: p.gravRot || null, gravMul: GRAV_MUL, kV: p.kV,
    });
  }
  // 子發射器（SubModule）：type 0（birth）＝父粒子出生時生成目標系統粒子。
  // 位置固定在父粒子（Unity 子發射器不套目標 shape）；death(2)/collision(1)/trigger(3)
  // 需要粒子死亡/碰撞事件——本站資料 35 顆中僅 birth 有實際目標（見 audit §4）。
  // emitProbability 抽樣、properties 位元 2(size)/4(rotation) 繼承父值，遞迴上限 3 層。
  if (sys.subs && !SUB_OFF && ((opts && opts.depth) || 0) < 3) {
    for (const se of sys.subs) {
      if (se.type !== 0) continue;
      if (se.prob < 1 && sys.rng() > se.prob) continue;
      spawnParticle(se.tgt, { origin: p, depth: ((opts && opts.depth) || 0) + 1,
                              size: (se.props & 2) ? size : null, rot0: (se.props & 4) ? rot0 : null });
    }
  }
}
// §A4 出生取樣匯出（純資料、零汙染）：對指定系統以「重置後的系統隨數」連生 n 顆，
// 匯出每顆的出生取樣值（q/v/life/size/rot0/rgb/alpha），再完全還原現場
// （新增粒子銷毀、rng 換回原參照、emitT 還原）——live 模擬狀態不變。
// 供與 scripts/particle_state_ref.py 的獨立重放逐值對照（同一 seed → 同一取樣
// 序列 → 同一初態）。name/pathId 二擇一：pathId 精確比對（同名 intro/idle 雙份
// 系統必須用 path_id 對齊），name 用 includes 比對（取第一個符合者）。
window.__baBirthSample = (name, n, pathId, seedOverride) => {
  const s = pathId != null
    ? particleSystems.find((x) => String(x.def.path_id) === String(pathId))
    : particleSystems.find((x) => (x.def.name || '').includes(name));
  if (!s) return { err: 'no such system' };
  const d = s.def;
  const before = s.parts.length;
  const oldEmitT = s.emitT, oldRng = s.rng;
  // NOTE-002 N1/N6：取樣必須從 **seed 起點** 重放，不得沿用線上已被 prewarm 汙染的 RNG
  // （prewarm 在 app.js:12764 對每顆粒子抽 age ⇒ 大 maxParticles 的系統狀態已推進
  // 數百抽，A4 會把它誤判成「抽用順序不同」）。這裡用 sysRng() 重新取一個同語意的
  // 起點——仍是生產路徑的同一支函式，不是另寫一套公式。
  // seedOverride 只給探針用：autoRandomSeed 系統的執行期 seed 資料面不可重建，
  // 指定一個定值才能做「同 seed → 同初態」的逐值對照（不改產品預設行為）。
  s.rng = seedOverride != null ? unityRng(seedOverride | 0) : sysRng(d);
  const seed = seedOverride != null ? (seedOverride | 0)
    : (d.autoRandomSeed !== false ? null : (d.randomSeed | 0));
  const parts = [];
  try {
    for (let i = 0; i < n; i++) {
      const nb = s.parts.length;
      spawnParticle(s);
      if (s.parts.length === nb) break;   // 貼圖未就緒等情境：停止（回報）
      const p = s.parts[s.parts.length - 1];
      parts.push({
        idx: parts.length,
        q: [p.q[0], p.q[1], p.q[2]],
        v: p.v ? [p.v[0], p.v[1], p.v[2]] : [0, 0, 0],
        life: p.life, size: p.baseSize, rot0: p.rot0,
        rgb: p.rgb ? [p.rgb[0], p.rgb[1], p.rgb[2]] : [1, 1, 1],
        alpha: p.baseAlpha,
      });
    }
  } finally {
    // 還原：銷毀取樣期間新增的粒子、換回原 emitT 與 rng（rng 被重置成 seed 起點過）
    for (let i = s.parts.length - 1; i >= before; i--) { destroyParts(s.parts[i]); s.parts.splice(i, 1); }
    s.emitT = oldEmitT; s.rng = oldRng;
  }
  return { name: d.name, path_id: d.path_id, seed, n: parts.length, parts };
};
function destroyParts(p) {
  for (const L of p.layers) {
    // DSFX mesh 要走 releaseDsfxMesh：順便清掉 Pixi uniformDirtyGroups 的條目
    // （key=group.uid，只增不刪；每顆一個 group → 高生成率廳會線性洩漏）。
    if (L.dsfx) releaseDsfxMesh(L.sp, app.renderer); else L.sp.destroy();
    // 機制 B：細分透視網格是 per-particle 自建幾何（不在 _quadGeomCache 共用快取）→ 自行釋放
    // （Mesh.destroy() 只把 geometry 參考設 null，不會 destroy 幾何）。
    if (L.perspGeo) { try { L.perspGeo.destroy(); } catch {} }
  }
  if (p.trailSp) for (const s of p.trailSp) s.destroy();   // 綠帶精靈池（見 tickTrailFor）
}

// ---- 綠帶拖尾（TrailModule，2026-10-27 第四輪）------------------------------
// 全庫 17 顆啟用（ch0172_home 的 Oil_0x 兩族）；參數完備（minVertexDistance 取樣
// 間距、widthOverTrail 沿尾寬度、colorOverTrail 沿尾顏色/透明度、lifetime 尾壽命、
// sizeAffectsWidth 寬度乘粒子尺寸）。實作＝「逐段貼圖精靈」近似綠帶：沿粒子的
// 螢幕路徑依 minVertexDistance（本地單位 → px）取樣，每段一個旋轉/拉伸的精靈，
// 逐段自己的顏色與透明度→沿尾漸淡；加法混合下順序無關。未實作（全庫皆非該值）：
// ribbonCount>1（=1）、textureMode 非 stretch（=0）、dieWithParticles=false 的殘尾。
function trailWidthAt(td, u, rng) {
  const w = td.widthOverTrail;
  if (!w) return 1;
  if (w.mode === 'scalar' || w.mode === 'constant') return w.v ?? 1;
  return mmcAt(w, u, rng);
}
function trailPaletteAt(td, u, p) {
  // u：路徑參數（1＝粒子端、0＝尾端）。Unity 的 colorOverTrail 梯度 t=0 在 trail 起點
  // （粒子端）、t=1 在尾尖——夜班 6 EB-1：17 條 Oil 的 alpha 梯度是 t0=1.0→t1=0.0，
  // 舊版直接取 u 會把整條漸層反轉（粒子端透明、尾尖最亮）。故 colorOverTrail 取 1−u；
  // colorOverLifetime 原本就是以 1−u 取粒子年齡，維持不動。
  const gT = td.colorOverTrail && (td.colorOverTrail.max || td.colorOverTrail.min);
  const gL = td.colorOverLifetime && (td.colorOverLifetime.max || td.colorOverLifetime.min);
  const v = 1 - u;
  let rgb = gT ? (gradRgbAt(gT, v, null) || [1, 1, 1]) : [1, 1, 1];
  let a = gT ? gradAlphaAt(gT, v) : 1;
  if (gL) a *= gradAlphaAt(gL, 1 - u);
  if (td.inheritParticleColor) {
    rgb = rgb.map((c, i) => c * ((p.rgb && p.rgb[i]) ?? 1));
    a *= p.baseAlpha;
  }
  return { rgb, a };
}
function tickTrailFor(sys, ax, sdt) {
  const td = sys.def.trail;
  if (!td || trailOffRuntime) return;
  const tex = particleTex(sys.pKey, sys.texName, sys.def.matColor);
  const pu = ax.pu || 1;
  const stepPx = Math.max(1, (td.minVertexDistance ?? 0.1) * pu);
  for (const p of sys.parts) {
    // 工單 9 T2：trail lifetime 曲線要逐粒子用各自的 age/life 取樣（native 是
    // per-particle Evaluate）。17 顆皆常數，此改動目前等效但移除休眠 bug。
    const lifeV = (td.lifetime?.mode === 'scalar' || td.lifetime?.mode === 'constant')
      ? (td.lifetime.v ?? 1) : mmcAt(td.lifetime, Math.min(1, p.age / p.life), sys.rng);
    // #7（工單 8 N5）：sizeAffectsLifetime 是「粒子 SIZE」乘 trail 壽命，不是粒子
    // 壽命秒數（舊版誤用 p.life；全庫 17 顆皆 false＝休眠，修好待未來系統）。
    // 工單 9 T2（native 0x99251c `fdiv s0,s0,C[i]`，C=1/startLifetime）：trail 的
    // lifetime 是「粒子生命倍數」——尾長 = lifetime × 該粒子的 startLifetime。
    const trailLife = Math.max(0.05, lifeV * p.life * (td.sizeAffectsLifetime ? p.baseSize : 1));
    const pts = (p.trailPts = p.trailPts || []);
    const last = pts[pts.length - 1];
    if (!last) {
      pts.push({ x: p.x, y: p.y, a: 0 });
    } else if (Math.hypot(p.x - last.x, p.y - last.y) >= stepPx) {
      pts.push({ x: p.x, y: p.y, a: 0 });   // 固定間距取樣（Unity minVertexDistance 語意）
    }
    for (const q of pts) q.a += sdt;
    while (pts.length && pts[0].a > trailLife) pts.shift();
    const path = pts.concat([{ x: p.x, y: p.y }]);   // 頭點＝粒子當下位置（會浮動）
    const pool = (p.trailSp = p.trailSp || []);
    let used = 0;
    for (let i = 1; i < path.length; i++) {
      const a0 = path[i - 1], a1 = path[i];
      const dx = a1.x - a0.x, dy = a1.y - a0.y;
      const len = Math.hypot(dx, dy);
      if (len < 0.05) continue;
      const u = i / Math.max(1, path.length - 1);
      // #8（工單 8 N5）：widthOverTrail 的參數化與 colorOverTrail 一致——t=0 在
      // 粒子端；舊版直接取 u（u=1 在粒子端）＝方向反。17 顆皆常數 0.5 故休眠。
      const wFactor = trailWidthAt(td, 1 - u, sys.rng);
      const width = Math.max(0.5, wFactor * (td.sizeAffectsWidth ? (p.baseSize * (p.tiltX ?? 1)) : pu));
      const pal = trailPaletteAt(td, u, p);
      let spr = pool[used];
      if (!spr) {
        spr = new Sprite(tex || Texture.WHITE);
        spr.anchor.set(0.5);
        spr.blendMode = 'add';
        sys.container.addChild(spr);
        pool[used] = spr;
      }
      used++;
      spr.visible = true;
      spr.position.set((a0.x + a1.x) / 2, (a0.y + a1.y) / 2);
      spr.rotation = Math.atan2(dy, dx);
      spr.width = len;
      spr.height = width;
      spr.alpha = Math.max(0, Math.min(1, pal.a));
      spr.tint = rgbTint(pal.rgb);
    }
    for (let i = used; i < pool.length; i++) pool[i].visible = false;
  }
}
// rotationOverLifetime（2026-10-26 audit 修正）：Unity 語意＝坡速度；序列化值是
// rad/秒（全庫樣本 π、π/3、10°、−15° 家族——不是「每生命週期」而是「每秒」）→
// 角度 = ∫v dt ≈ v(t)×已活秒數。舊版乘的是生命週期比例 t＝整體慢 life 倍（boke
// 6s→慢 6 倍、flower_F 7s→慢 7 倍）；且 state 1/2（curve/two-curves）直接回 0＝
// 12 顆系統的旋轉整段丟失。
function rotOLAt(mm, tNorm, age, u) {
  if (!mm) return 0;
  let v;
  if (mm.mode === 'scalar' || mm.mode === 'constant') v = mm.v ?? 0;
  else if (mm.mode === 'two-constants') v = mm.min + (mm.max - mm.min) * u;
  else {
    // mech_audit round2：rotationOL 是角速度（rad/s），總角＝∫v dt，不是 v(t)×age。
    // 常數/兩常數態 v 恆定，兩者相等；只有 curve 態（14 顆）會差。
    if (tNorm <= 1e-9) return 0;
    const n = 8;                       // Simpson；曲線為分段線性/Hermite，8 段足夠
    let sum = 0;
    for (let i = 0; i <= n; i++) {
      const s = tNorm * i / n;
      const w = (i === 0 || i === n) ? 1 : (i % 2 ? 4 : 2);
      sum += w * mmcAt(mm, s, () => u);
    }
    const integral = (tNorm / (3 * n)) * sum;   // ∫0^tNorm v(s) ds
    return integral * (age / tNorm);            // ×life（life = age/tNorm）
  }
  return v * age;
}

// ---- 大廳水層（waterMesh）— 工單 24：接既有 DSFX 家族 --------------------------
// 遊戲真值（water_meshes.json:meshes.hanako_home[0]，經 Assets 管線進 waterMesh）：
//   water GO / FX_water_wave_1，95 頂點，(x,z) 平面 y=0，go_world3d 四元數
//   rot_quat(0,−0.707107,−0.707107,0)＝繞 (0,−1,−1) 180° ⇒ R·v=(−v_x, v_z, v_y)。
//   shader DSFX/FX_SHADER_AlphaBlend_Add_Distort_0（dsfx-shader.js:236-330），
//   家族已註冊（:1137-1141）blendMode='normal'（premult-over）、usesTime:true。
//
// 工單 24 的封閉式裁決（T01–T03，見 ~/BA-Agent-Output24/data/）：
//   * T01：95 個頂點 vs_COLOR0 全部 =(1,1,1,1)（UnityPy 從原始 bundle 實讀），
//     不是舊註解說的「含負值」。⇒ createDsfxMesh 的 quad vertex 路徑
//     vs_COLOR0=vec4(uTint,uAlpha) 取 uTint=[1,1,1], uAlpha=1 即精確重現。
//   * T02：_Color.w=0 讓 finalColor.a=0，但 _Color.xyz 仍進 rgb 鏈、
//     rgb=0.198*main.a*main.rgb≠0；pass blend 是 premult-over
//     (ONE/ONE_MINUS_SRC_ALPHA)，src.a=0 ⇒ dst'=src.rgb+dst.rgb，rgb 仍可見。
//     ⇒ 不補任何乘數，_Color 原值（含 .w=0）照帶。
//   * T03：序列化 _SrcBlend=1/_DstBlend=0 沒被此 pass 用 name 綁定
//     （WO7 DSFX_FAMILIES.md:52），執行期真值＝家族的 premult-over。
//
// 所以本層不重寫 shader、不用 screen_map 截圖硬校、不用孤立 uTime：
//   * 幾何：go_world3d 四元數解析投影（免截圖，WATER_SCREENMAP.md §3-5）。
//   * 材質：createDsfxMesh({family, material, textures}) 走既有 DSFX 鏈。
//   * 時間：共享 _Time UniformGroup 由 updateDsfxTime(now/1000) 每幀推進
//     （app.js:12342），_Dis_Speed_X=−1.5 讓扭曲 UV 流動。
// screen_map 欄位保留但標 deprecated（WATER_SCREENMAP.md §2 obsolete）；
// 有 go_world3d 就走解析投影，缺 go_world3d 才安全跳過（不硬炸）。
let waterLayer = null, waterDsfxMesh = null;
// 工單 32 §A（T04/T05/T06）：每材質 queue 分層掛載的邊界狀態——slot 名／補償容器／模式
// 記在模組層（不吃 window.__wo31Boundary 全域；tickLobbyWater／destroyLobbyWater 取用）。
//   wo31Comp＝waterLayer 與 mesh 之間的 M⁻¹ 補償子容器：官方 addSlotObject 會把邊界 slot 的
//   bone 世界矩陣每幀覆寫進 waterLayer.localTransform（Spine.js:556-573），水幾何是
//   waterProjection() 輸出的絕對 spine-px，會被二次套用（WO31 B 圖無效的根因）⇒
//   在子容器上套 M⁻¹ 讓淨變換＝M·M⁻¹＝identity ⇒ 水仍以 spine-px 渲染（與 WO30 同座標），
//   只動「畫在第幾位」。
let wo31Comp = null;
let wo31BoundaryName = null;
let wo31Mode = null;            // 'slotObject'（queue 分層掛載）| 'plainChild'（安全降級＝WO30 行為）
let wo31MountP = null;          // 掛載 Promise（queue 表惰性載入用；teardown 清）
// 工單 32 §B（2026-11-08 修正）：水 GO 在遊戲裡是 All_Layer 子樹成員，intro 期要跟著
// 相機線推拉。§A 的 M⁻¹ 把邊界骨骼（01-halo/halo2）完全抵消 ⇒ 淨變換 identity
// ＝ 水被釘死在絕對座標（使用者目視「水層還是維持在原地不動」）。
// 這裡再墊一層 waterFollow 套 All_Layer 的 M(t)M(ref)⁻¹（與粒子引擎
// tickLobbyParticles:12547-12556 同一條公式）；容器 rebase 到 (靜態 − ref)，
// idle 期 All_Layer=ref ⇒ 淨變換恆等，與 §A 已目視驗收的畫面逐位一致。
let waterFollow = null;
let waterRebase = null;         // 把 mesh 的絕對頂點 rebase 到 −ref（照抄粒子引擎的 container）
let waterFollowRef = null;      // {x,y,sx,sy,rot}：All_Layer 的 setup pose 值（boneSetupRef，不依賴捕捉時機）
// WO33 §T0（2026-11-08）：All_Layer 的 ref 必須是 **setup pose** 且**不依賴捕捉時機**。
// 舊「同步捕捉」的保證只在 loadLobby→playStart→initLobbyParticles 同一 tick 內成立；
// 設定面板沒有 introBlock guard（toggleSettingsPanel:5592、btnCtlSettings:10131、
// setParticlesCk:10348-10354）⇒ intro 期間開啟實驗性粒子會重入 initLobbyParticles，
// 此時 runtime bone 已是 mid-intro 值 ⇒ ref≠setup ⇒ idle 期水層／粒子跟隨層永久偏移
//（與已修的冷啟 ref 競態同症，WO33 §T0 P9 判派工者修復不完整並修）。
// 正解＝一次性幽靈 Skeleton 取 setup world（引擎自己的矩陣，零手推符號）：
// Bone ctor 即 setToSetupPose（spine-core/Bone.js:14-22）、Skeleton.updateWorldTransform
// (Physics.none)（spine-core/Skeleton.js:330-342）；yDown flip 由 spine-pixi-v8/Spine.js:33
// 設 Skeleton.yDown=true，經 Skeleton.scaleY getter（spine-core/Skeleton.js:73-75）自動生效。
// 產值與「playStart tick 內同步捕捉」逐位一致（tests/wo33_p33_0_setup_ref.mjs 驗證）。
// 「層根骨骼」名（2026-12-17 R5）：粒子/水/extraMesh 的 boneFollow 以 All_Layer 為層根
// （Hanako 系骨架）。但 290 廳骨架中 61 廳沒有精確叫 All_Layer 的骨頭——其中 27 廳的
// 全部 ParticleSystem 在 prefab GO 樹都掛在唯一一個 *All_Layer* 骨骼 GO 下（01_All_Layer、
// 1_All_Layer、All_Layer1、All_Layer_Camera、All_layer…；掃描：prep/_r5_layerbones/）。
// 規則：精確 All_Layer 優先；否則骨架恰有唯一 /all_layer/i 骨骼就用它；0 或多個候選
// （如 All_Layer_Idle＋All_Layer_Intro）→ null（維持舊行為，不猜）。
// idle（骨骼＝setup）時 M(t)M(ref)⁻¹＝I ⇒ 不動任何靜止畫面；只影響 intro 跟隨。
function layerBoneName(skeleton) {
  try {
    if (!skeleton) return null;
    if (skeleton.findBone && skeleton.findBone('All_Layer')) return 'All_Layer';
    const bones = (skeleton.data && skeleton.data.bones) || [];
    let hit = null, n = 0;
    for (const b of bones) {
      if (b && /all_layer/i.test(b.name || '')) { n++; if (!hit) hit = b.name; }
    }
    return n === 1 ? hit : null;
  } catch { return null; }
}
function boneSetupRef(skeleton, boneName) {
  try {
    const ghost = new Skeleton(skeleton.data);
    ghost.updateWorldTransform(Physics.none);
    const b = ghost.findBone(boneName);
    if (!b || !isFinite(b.worldX) || !isFinite(b.worldY)) return null;
    return { x: b.worldX, y: b.worldY,
      sx: Math.hypot(b.a, b.b) || 1, sy: Math.hypot(b.c, b.d) || 1,
      rot: Math.atan2(b.b, b.a) };
  } catch (e) { return null; }
}
// 世代號：貼圖是非同步載入的，換大廳後舊的 Promise 仍會回來；只有同一世代
// 才准把 mesh 掛上去（否則 A 的水波會畫在 B 的水面上）。
let waterGen = 0;
// page→render queue 表（工單 32 §A T01 產物 assets/data/lobby_page_queues.json；惰性載入
// 同 loadPageFamily 模式）。值語意：render_queue＝材質 m_CustomRenderQueue；-1＝shader 預設
// 未量測 ⇒ runtime 視為 unknown（不參與比大小，不准拿 -1 當「< waterQ」的背景側）。
const PAGE_QUEUE_CACHE = {};
let PAGE_QUEUE_LOAD = null;
function loadPageQueues() {
  if (!PAGE_QUEUE_LOAD) {
    PAGE_QUEUE_LOAD = fetch(assetUrl('assets/data/lobby_page_queues.json'))
      .then((r) => r.json())
      .then((t) => { Object.assign(PAGE_QUEUE_CACHE, t._meta || {}, t.lobbies || {}); log('[wo32] 頁 queue 表載入：' + Object.keys(t.lobbies || {}).length + ' 廳'); return t; })
      .catch((e) => { log('[wo32] 頁 queue 表載入失敗（水層退回 plain child）: ' + (e?.message || e)); return null; });
  }
  return PAGE_QUEUE_LOAD;
}
// bgBlur=<px>：BG/scene 層持續高斯模糊（遊戲 DoF 失焦模擬實驗；0=關）
const BG_BLUR = Number(/(?:[&?#])bgBlur=([\d.]+)/.exec(location.search + location.hash)?.[1]) || 0;
// WATER_STR 已退場（工單 24 T14）：舊版是對截圖校準的亮度乘數
// （waterStr=3.0≈遊戲弧線亮度），違反「不准拿截圖像素反推乘數」。
// 水層亮度完全由遊戲 _Color.xyz=0.198 與 premult-over 決定（T02），不再有 URL 旋鈕。

// Unity (x,y,z,w) → 3×3 旋轉矩陣（與 WO23 closed_form.py:quat_to_matrix 同式）。
function waterQuatMatrix(q) {
  const [x, y, z, w] = q;
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
    [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
    [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
  ];
}

// go_world3d 解析投影（免截圖）：verts_xz 經四元數 R·(x,0,z)×scale+pos，
// 再走與粒子層相同的 kz 透視（app.js:12249-12257 D=8720）：
//   kz = 8720 / max(500, 8720 − avg(world.z))；px = world.x*kz；py = −world.y*kz。
// 回傳 { positions:Float32Array, uvs:Float32Array, indices:Uint32Array,
//        worldBBox, kz }；worldBBox 應與 WATER_SCREENMAP.md §5 期望
// [−26.0,10.4]×[−13.6,19.4] 差 <0.1（T04 已實算 0.0516）。
//
// 工單 25 T09（框架封閉式）：go_world3d 是 extract_water.py:world3d() 的
// 「anchor(SkeletonUtility root) 空間、不含 anchor 自身變換」值；粒子 world3d
// 是 full_chain3d 到 prefab 根的「1 單位 = 1 px」框架
// （verify_axis_frame.py:1-6、dump_lobby_particles.py:917-958）。
// anchor→prefab 根鏈實讀：Hanako_home.scale=100、pos[0,-962]、rot=identity
// ⇒ A=100、ev=100/A=[1,1,1]、ρ⁻¹=identity。由 dump 的
// w3 = ρ⁻¹((p_node−p_anch_full)×ev) 展開（p_node 含 A=100）得唯一變換
// 「×100、恆等轉框」。×1 是 WO24 把 36.3 世界單位當 36.3 spine px（25×27 螢幕盲點）；
// ×400 是 FORMULAS S*=0.0025 的 kLocal 尺寸乘數，不是 GO 位置換算。
// 詳見 WATER_FRAME_SPEC.md / data/t01_frame_transform.json（可重跑）。
// 修改點選在【消費端】：go_world3d 的「anchor 空間」欄位語意是 Assets 真值合約
// （extract_water.py:232-253 docstring、WO23 closed_form.py:324、WATER_SCREENMAP §5
// 都以此為準），改資料端會篡改該合約並讓其他消費者自己比自己；故只在此乘 A。
function waterProjection(def, args) {
  const g = def.go_world3d;
  const R = waterQuatMatrix(g.rot_quat);
  const sc = g.scale, pos = g.pos;
  const n = def.vertCount;
  // T01 裁決：anchor 空間 → spine px 框架的係數 A（Hanako=home.scale=100）。
  // 由 def 的 lobby_transforms 錨點帶出（原註解這樣寫但代碼沒做，2026-11-07 補上）；
  // 讀不到才退回 100（全庫多數廳；不猜 400）。
  // `home.scale`＝prefab 根 GO 的縮放＝「1 anchor 單位 ⇒ 幾個 spine px」，
  // 正是 ev=dump 的 w3 展開式裡的那個 A（見上方 T09 推導）。
  const tr = LOBBY_TRANSFORMS?.[args?.lobbyKey] || LOBBY_TRANSFORMS?.[args?.lobbyKey?.toLowerCase?.()];
  const homeScale = Number(tr?.home?.scale);
  // 工單33 §A5（註解如實）：實際係數來源＝LOBBY_TRANSFORMS[lobbyKey].home.scale（鍵混合
  // 大小寫，lobbyKey 傳入即命中；小寫 fallback 備援）。`def.frameScaleToSpinePx` 是休眠
  // hook——現行資料檔（lobby_particles.json）沒有任何廳帶此欄位（全為 undefined），
  // 寫在前的 `Number(def.frameScaleToSpinePx) ||` 恆走後項；保留是為資料端未來補欄時
  // 可逐廳覆寫，不是「讀不到才退回 100」的語意。
  const A = Number(def.frameScaleToSpinePx) || (homeScale > 0 ? homeScale : 100);
  const world = new Array(n);
  let sz = 0, minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
  for (let i = 0; i < n; i++) {
    const vx = def.verts_xz[i][0], vz = def.verts_xz[i][1];
    const rvx = R[0][0] * vx + R[0][1] * 0 + R[0][2] * vz;
    const rvy = R[1][0] * vx + R[1][1] * 0 + R[1][2] * vz;
    const rvz = R[2][0] * vx + R[2][1] * 0 + R[2][2] * vz;
    const wx = pos[0] + rvx * sc[0];
    const wy = pos[1] + rvy * sc[1];
    const wz = pos[2] + rvz * sc[2];
    world[i] = [wx, wy, wz];
    sz += wz;
    if (wx < minx) minx = wx; if (wx > maxx) maxx = wx;
    if (wy < miny) miny = wy; if (wy > maxy) maxy = wy;
  }
  const kz = 8720 / Math.max(500, 8720 - sz / n);
  const positions = new Float32Array(n * 2);
  const uvs = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    // ×A 把 anchor 空間世界單位轉到與粒子 world3d 相同的 spine px 框架
    // （T01 封閉式；不是目視調出來的乘數，是 transform 鏈缺的 home.scale）。
    positions[i * 2] = world[i][0] * A * kz;
    positions[i * 2 + 1] = -world[i][1] * A * kz;
    uvs[i * 2] = def.uv[i][0];
    uvs[i * 2 + 1] = def.uv[i][1];
  }
  return { positions, uvs, indices: new Uint32Array(def.indices), kz, frameScaleToSpinePx: A,
           worldBBox: { x: [minx, maxx], y: [miny, maxy] } };
}

// material → createDsfxMesh 的 material object（key = frag 的 uniform 名）。
// materialUniforms()（dsfx.js:168-190）會把 number→f32、len4→vec4、len3→vec3。
// _Time 不在此：由 family.usesTime 綁共享 timeGroup（dsfx.js:194）。
function waterMaterial(def) {
  const f = def.material.floats, c = def.material.colors, t = def.material.textures;
  const st = (slot) => { const s = t[slot]; return [s.scale[0], s.scale[1], s.offset[0], s.offset[1]]; };
  // 貼圖檔名由材質自己的紋理名推導（不重新抓／不重新校準）：
  //   FX_TEX_Waterwave_01 → waterwave_01.png、FX_TEX_Waterwave_02 → waterwave_02.png。
  return {
    _Color: c._Color,                       // [0.198113×3, 0.0]（.w=0 照 T02 裁決，不補乘數）
    _Tex_Main_ST: st('_Tex_Main'),          // [1,1, 0,0.3]
    _Tex_Distort_ST: st('_Tex_Distort'),    // [2,15, 0,0]
    _Tex_Mask_ST: st('_Tex_Mask'),          // [1,1, 0,0]（白圖）
    _Multiply: f._Multiply,
    _RGBRGBA: f._RGBRGBA,
    _Dis_Speed_X: f._Dis_Speed_X,
    _Dis_Speed_Y: f._Dis_Speed_Y,
    _Main_Speed_X: f._Main_Speed_X,
    _Main_Speed_Y: f._Main_Speed_Y,
    _Mask_Speed_X: f._Mask_Speed_X,
    _Mask_Speed_Y: f._Mask_Speed_Y,
    _Distortion_Power_X: f._Distortion_Power_X,
    _Distortion_Power_Y: f._Distortion_Power_Y,
    _Main_Distortion_Use: f._Main_Distortion_Use,
    _Mask_Distortion_Use: f._Mask_Distortion_Use,
    _Custom_Data_Distort_Power_Use: f._Custom_Data_Distort_Power_Use,
    _Custom_Data_MainMask_Offset_Use: f._Custom_Data_MainMask_Offset_Use,
    // frag 宣告但未在 body 消費的 float，帶 0 讓 uniform 齊全（不影響結果）
    _ZWrite_Mode: f._ZWrite_Mode ?? 0,
    _ZTest_Mode: f._ZTest_Mode ?? 0,
    _Cull_Mode: f._Cull_Mode ?? 0,
    _ZOffsetUnits: f._ZOffsetUnits ?? 0,
    _ZOffsetFactor: f._ZOffsetFactor ?? 0,
  };
}

// 由 material.textures[_slot].name 推出 assets/particles/<lobby>/ 下的檔名。
function waterTexFile(name) {
  if (!name) return null;
  // 去前置 FX_TEX_ / FXTex_ / FX_（大小寫不拘），其餘轉小寫
  return name.replace(/^FX_?TEX_/i, '').replace(/^FX_/i, '').toLowerCase();
}

// 工單 25 T10：把水層貼圖從 sRGB byte 解碼到線性域再上傳。
// 依據（T06 親手讀遊戲 bundle）：Texture2D typetree m_ColorSpace=1（sRGB）
// ⇒ Unity 線性專案由硬體 sRGB 解碼，shader 取樣到 G2L(byte)；
// 我們原本 Assets.load 直接把 raw sRGB byte 上傳到線性 HDR RT（app.js:9452,9915），
// 等於把 gamma 編碼值當線性值用。此處用既有的 GAMMA_TO_LINEAR（app.js:458，
// 與 bakeLinearFlat():11843 同式）在 CPU 解碼，沿用 canvas/ImageSource 路徑
// （straightAlphaSource 只認 ImageSource，dsfx.js:125-145）。
// ⚠️ 這不是「調亮乘數」：T07 已證實鏈上無任何增益，這是補回遊戲端硬體解碼
// 的取樣語意。T08 誠實邊界：此錯置讓暗部偏亮而非偏暗，故它不是「看不到」的
// 主因（主因是 T01/T09 的尺度）；本修正只讓色彩空間與遊戲同構，不拿它解釋主因。
// WATER_STR 維持退場、screen_map 維持 deprecated、沒有任何新乘數。
async function waterLinearTexture(url) {
  const base = await Assets.load(url);
  try {
    const img = base.source && base.source.resource;
    if (!img || !img.width) return base;   // 拿不到 image ⇒ 安全退回原文（不硬炸）
    const cv = document.createElement('canvas');
    cv.width = img.width; cv.height = img.height;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.drawImage(img, 0, 0);
    const id = cx.getImageData(0, 0, cv.width, cv.height);
    const d = id.data;
    // 8-bit sRGB → 線性 → 再編回 8-bit 存進 canvas。上傳時 Pixi 不做 sRGB 解碼
    // （ImageSource 是 raw byte），故 canvas 裡存「線性值編碼成 byte」即可讓
    // shader 在線性 RT 取樣到與遊戲 G2L(byte) 等值：linearByte = G2L(srgb/255)*255。
    // 反之若我們直接上傳原 sRGB byte，shader 會把 gamma 值當線性（錯置）。
    for (let i = 0; i < d.length; i += 4) {
      d[i] = Math.round(GAMMA_TO_LINEAR(d[i] / 255) * 255);
      d[i + 1] = Math.round(GAMMA_TO_LINEAR(d[i + 1] / 255) * 255);
      d[i + 2] = Math.round(GAMMA_TO_LINEAR(d[i + 2] / 255) * 255);
      // alpha 原樣（Unity sRGB 貼圖的 alpha 不解碼；T05 main.a=1）
    }
    cx.putImageData(id, 0, 0);
    const t = Texture.from(cv);
    t.source.label = 'lobbyWater-linear:' + url.split('/').pop();
    return t;
  } catch (e) {
    log('[particles] water 線性化失敗（退回原貼圖）: ' + (e && e.message));
    return base;
  }
}

// 工單 32 §A T02/T04：逐廳邊界規則（runtime 活體版；離線版＝Output32 t02_boundary.py，兩者同一條規則）。
//   S* ＝ drawOrder 中最後一個「pageQueue(slot) > 0 且 < waterQueue(lobby)」的 slot。
//   頁名取 slot.getAttachment()?.region?.page?.name（既有路徑 app.js:pageConformanceOverride 同款），
//   對 T01 產的 lobby_page_queues.json 查 queue；q≤0／缺頁＝unknown，不參與比較（不得當背景側）。
//   同時回報：②頁序連續性（S* 之後不得有已知 pq<waterQ 的 slot）與③DrawOrderTimeline 有無
//   （fallback 警告用——不重綁，邊界 slot 離開 drawOrder 時 updateSlotObject 自動隱藏水）。
//   不硬編 01-halo／index 66：Hanako 的邊界是「算出來的」，不是查表寫死的。
function computeWaterBoundary(dataKey, waterQueue) {
  const slots = spine?.skeleton?.drawOrder;
  const tbl = PAGE_QUEUE_CACHE[dataKey];
  if (!slots?.length || !tbl || !(waterQueue > 0)) return null;
  let boundary = -1, unknown = 0;
  const pageOf = (slot) => slot?.getAttachment?.()?.region?.page?.name || null;
  for (let i = 0; i < slots.length; i++) {
    const pq = (() => { const p = pageOf(slots[i]); const q = p ? tbl[p] : undefined; return (typeof q === 'number' && q > 0) ? q : null; })();
    if (pq === null) { unknown++; continue; }        // unknown：不參與（不當背景側、不當女角側）
    if (pq < waterQueue) boundary = i;               // 最後一個 <waterQ
  }
  // 連續性：S* 之後出現已知 pq<waterQ 的 slot＝三明治破口（fallback 警告路徑）
  let lateBg = 0;
  for (let i = boundary + 1; i < slots.length; i++) {
    const p = pageOf(slots[i]); const q = p ? tbl[p] : undefined;
    if (typeof q === 'number' && q > 0 && q < waterQueue) lateBg++;
  }
  let drawOrderTL = false;
  try {
    for (const an of spine.skeleton.data.animations) {
      for (const tl of an.timelines) { if (tl instanceof DrawOrderTimeline) { drawOrderTL = true; break; } }
      if (drawOrderTL) break;
    }
  } catch { /* 偵測失敗＝保持 false（誠實邊界在 REPORT，不擋掛載） */ }
  if (boundary < 0) return null;                     // 查不到邊界 ⇒ 呼叫端安全降級
  return {
    slotName: slots[boundary].data.name,
    index: boundary,
    nextName: boundary + 1 < slots.length ? slots[boundary + 1].data.name : null,
    contiguous: lateBg === 0,
    unknown, violAfter: lateBg, drawOrderTL,
  };
}

// 工單 32 §A T05：M⁻¹ 補償（雙保險：①掛載當下一次——WO31 宣稱已修實際沒修的洞；②每幀 tick）。
// M 的形式照 Spine.js:556-562（updateSlotObject 每幀把邊界 slot 的 bone 覆寫進 waterLayer.localTransform）：
//   a=bone.a, b=bone.c, c=−bone.b, d=−bone.d, tx=bone.worldX, ty=bone.worldY（y 翻轉，別照抄錯）。
// M⁻¹ 套在子容器 wo31Comp（補償不能寫在 waterLayer 自己——每幀被覆寫）⇒ 淨變換＝identity。
// 誠實邊界：updateSlotObjects（Spine update 流程）與本補償若跨幀不同步 ⇒ ≤1 幀延遲（idle 骨骼振幅 px 級）。
// alpha 正規化：updateSlotObject 同時設 waterLayer.alpha＝skeleton.color.a×slot.color.a（Spine.js:570）；
//   plain-child 模式的水 alpha 恆 1 ⇒ 在 comp 上反除回去（Hanako 邊界 slot color.a=1，今日為 no-op；
//   slot_rgba 動畫若動到邊界 slot 顏色也由每幀重算吸收）。
// ===== 機制 A（2026-12-29）：工作頁 Spine RQ 2997 / 2998 / 2999 三明治夾層 =====
// 遊戲真值（notes_night_prefab_audit §1.5）：Spine background 是兩個 submesh——頁 `..._2_2`（材質 RQ 2997：
// 星空/海/地板等 slots 0..31 夜、0..13 日）與頁 `..._2`（材質 RQ 2999：教室牆/窗框/置物櫃/桌椅）；
// BGFX 材質 RQ 2998（夜：Floor Shadow、SUN_Flare_00/01/02、Floor 01、Floor Shadow_1；及 RQ 2999 的
// Floor 01_2/01_3）夾在兩者之間，只從教室頁 alpha≈0 的窗格/破牆天空透出。
// Pixi 以 spine.addSlotObject(slot, container) 把容器插進 skeleton drawOrder（SpinePipe.js:121-142：
// 在該 slot 附件之後 collectRenderables），故取「drawOrder 中最後一個 PageQueue<cutoff 的 slot，
// 且全動畫 slotAlpha 永不≤0」當邊界（notes_spine_boundary_anim.md：夜 slot 31 BG_floor、日 slot 2
// Black_Waterlight_01；日 slot 13 在 Idle_12_Touch_M alpha 歸零會令 BGFX 整批隱形故退到 slot 2）。
// 找不到（無頁表／無 PQ<cutoff／無安全 slot）回 null → 呼叫端退回 particleLayer（不炸）。
function computeWorkpageBgfxBoundary(pageQueues, cutoffQueue = 2999) {
  const skel = spine?.skeleton;
  const slots = skel?.drawOrder;
  if (!slots?.length || !pageQueues || typeof pageQueues !== 'object') return null;
  const skin = skel.data?.defaultSkin;
  const pageOf = (slot) => {
    const p = slot?.getAttachment?.()?.region?.page?.name || null;
    if (p) return p;
    // 目前無附件（日 slots 3..13 setup attachmentName 為 None）→ 查 defaultSkin 同 slot 任一附件的頁
    const atts = skin?.attachments?.[slot?.data?.index];
    if (atts) {
      for (const k in atts) {
        const nm = atts[k]?.region?.page?.name;
        if (nm) return nm;
      }
    }
    return null;
  };
  // 會把 slot alpha 打到 ≤0 的 slot index（slot 顏色 timeline：RGBA(5 entries, alpha@4)／
  // Alpha(2 entries, alpha@1)／RGBA2(8 entries, alpha@4)；RGB(4)/RGB2(7) 無 alpha 通道）。
  const zeroAlpha = new Set();
  try {
    for (const an of skel.data?.animations || []) {
      for (const tl of an?.timelines || []) {
        const si = tl?.slotIndex;
        if (si === undefined) continue;
        const ent = (typeof tl.getFrameEntries === 'function') ? tl.getFrameEntries() : 0;
        const aOff = ent === 5 ? 4 : ent === 2 ? 1 : ent === 8 ? 4 : -1;
        if (aOff < 0) continue;
        const fr = tl.frames;
        if (!fr || !fr.length) continue;
        for (let i = 0; i + aOff < fr.length; i += ent) {
          if (!(fr[i + aOff] > 0)) { zeroAlpha.add(si); break; }
        }
      }
    }
  } catch { /* 偵測失敗＝不排除任何 slot（退到最後一個 pq<cutoff slot） */ }
  let cand = -1;
  for (let i = 0; i < slots.length; i++) {
    const p = pageOf(slots[i]);
    const q = p ? pageQueues[p] : undefined;
    if (typeof q === 'number' && q > 0 && q < cutoffQueue) cand = i;   // 最後一個 pq<cutoff
  }
  for (let i = cand; i >= 0; i--) {
    const s = slots[i];
    const p = pageOf(s);
    const q = p ? pageQueues[p] : undefined;
    if (!(typeof q === 'number' && q > 0 && q < cutoffQueue)) continue;
    if (zeroAlpha.has(s?.data?.index)) continue;
    if (!((s?.data?.color?.a ?? 1) > 0)) continue;
    return { slotName: s.data.name, index: i, page: p, pageQueue: q, cutoffQueue };
  }
  return null;
}

// 機制 A：M⁻¹ 補償（仿 wo31Compensate）——Spine.updateSlotObject 每幀把邊界 slot 的 bone 寫進
// wpBgfxLayer.localTransform（Spine.js:562-572：a=bone.a,b=bone.c,c=−bone.b,d=−bone.d,
// tx=bone.worldX,ty=bone.worldY）並把容器 alpha 設成 skeleton.color.a×slot.color.a；補償寫在子容器
// wpBgfxComp（不能寫在 wpBgfxLayer 自己——每幀被覆寫）⇒ 淨變換＝identity、淨 alpha＝1。
function wpBgfxCompensate() {
  if (!wpBgfxComp || !wpBgfxBoundaryName || !spine?.skeleton) return;
  const slot = spine.skeleton.findSlot(wpBgfxBoundaryName);
  const bone = slot?.bone;
  if (!bone) return;
  const m = new Matrix(bone.a, bone.c, -bone.b, -bone.d, bone.worldX, bone.worldY);
  if (!isFinite(m.a + m.b + m.c + m.d)) return;
  const det = m.a * m.d - m.b * m.c;
  if (!isFinite(det) || Math.abs(det) < 1e-8) return;
  m.invert();
  wpBgfxComp.setFromMatrix(m);
  const sA = (spine.skeleton.color?.a ?? 1) * (slot.color?.a ?? 1);
  wpBgfxComp.alpha = sA > 0 ? 1 / sA : 0;
}

// 機制 B（2026-12-29）：工作頁 tilted 3D 系統（夜 Floor Shadow 等：BGFX、alignment=2、vAxes 傾進 3D、
// 有 axes3d）的逐頂點 3D 透視投影。真值公式（notes_fs_edge_sim_rot §2.3、§3；libunity 0xac1f3c e2e emu）：
//   模擬端把 prefab startRotation 字面值寫進 psdata+0x220（FS = +1.570796251），builder 0xac1f3c 以
//   R_euler = Ry(−θy)·Rx(−θx)·Rz(−θz) 套用（三軸皆 R(−θ)）→ FS 四角 S+：(1578.35,543.63)/
//   (−553.67,979.69)/(−1654.13,789.88)/(483.57,468.66)，y 469..980（全在地平線以下、不碰海面帶
//   y 261..395）。舊版用 R(+θ) 得到 S−（y 249..466 海面帶）＝符號反了，正是夜間極淡暗藍斜邊的根因。
//   R_total = R_node · R_euler，theta = p.rot0 + rotOL + anchorRoll（z 旋轉取負）；
//   vertex(u,v) = world3d + rx·X_p + ry·Y_p，rx/ry = R_z(−theta)·(lx,ly)，lx=(u−0.5+piv.x)·W_ui、ly=(v−0.5+piv.y)·H_ui；
//   透視 kzi = wpZc / max(100, wpZc + Z)，容器座標 sx = X·kzi − bx0、sy = −(962 + (Y−962)·kzi) − by0。
// axes3d[i]＝R_node·e_i×fullNet×pxu（＝vAxes[i] 加 Z 分量）⇒ ux=axes3d[0]/sc3、uy=axes3d[1]/sc3 為單位軸；
// 故 X = w3[0] + rx·ux[0] + ry·uy[0]（不再乘 sc3——多乘一次會大 700 倍）。
// 幾何＝createSubdividedQuadGeometry(8, tx, ty, 256)（81 網格頂點＋256 交點槽位/128 三角形；只在
// Wu/Hu/theta 變動時重寫＋buffer.update()）。近平面裁切（2027-01-01）：Unity 相機 Camera#145
// near=9（notes_arona_near_plane.md §1）在 GPU clip space 以「視空間深度 wz ≥ 9」裁三角形；Player
// 側等價＝逐三角形以 Z 對 Zmin 做 Sutherland–Hodgman 多邊形裁切（wz＝11.43+Z/wpLc 對 Z 單調，
// 條件等價；w＝1/wz 沿邊線性 ⇒ 交點屬性線性內插後重投影與 GPU 完全一致）：
//   第一階段照原式算 81 網格頂點寫進 positions 槽位 0..80（槽位不變——既有探針讀四角），
//   (X,Y,Z) 留在 L.perspXYZ 暫存（容量 side²+256，不重配）；同時把 geo.uvs 讀進 L.perspUV
//   （交點 UV 內插的來源）。
//   第二階段逐三角形（索引序同 createSubdividedQuadGeometry：i00,i10,i11／i00,i11,i01）：
//   3 頂點全 ≥ Zmin → 原樣輸出；全 < Zmin → 不輸出；否則裁成 3 或 4 頂點多邊形（扇形三角化，
//   維持原繞向）。交點頂點 t=(Zmin−Z_A)/(Z_B−Z_A)，X/Y/Z 沿邊線性內插後用同一 kzi 投影式算
//   螢幕位置（絕不可線性內插兩端螢幕座標——透視非線性，面積會錯 ~0.23%）；UV＝兩端網格 UV
//   以同一 t 內插（直接讀 geo.uvs 對應槽位）；每個交點寫入未用過的額外槽位（≥ side²，不共用）。
//   索引尾端未用到處填 0（退化三角形）；全網格無頂點 < Zmin 時索引與 createSubdividedQuadGeometry
//   預設排法逐位相同。perspKey 快取鍵不變（裁切結果只依賴同樣的 Wu/Hu/theta）。
const WP_PERSP_GRID = 8;
// Unity 真值常數（2027-01-01 機制 B 近平面裁切；notes_arona_near_plane.md §1、notes_fs_edge_sort_cull.md:185,326）：
//   WP_UI_ROOT_Z＝UI Root 的 Transform#76 local z＝11.43（level1 _level1.bin）；Player 的 UI 單位→視空間
//   深度 wz = 11.43 + Z/wpLc ⇒ 視空間深度 w 沿三角形邊「線性」（透視正確屬性：clip space 交點內插
//   等價於沿邊線性內插 world X/Y/Z 後重投影）。WP_CAM_NEAR＝Camera#145 的 near clip plane＝9、
//   far＝100：Unity 相機近平面裁切 100% 發生在 GPU clip space（條件＝視空間深度 wz ≥ 9），
//   builder 0xac1f3c 與 vertex shader 都不做裁切。Zmin＝(WP_CAM_NEAR−WP_UI_ROOT_Z)·wpLc＝
//   (9−11.43)×801.5＝−1947.645 UI-px（@1920×1040）。裁切一律啟用（遊戲一律裁），不做開關。
const WP_UI_ROOT_Z = 11.43;
const WP_CAM_NEAR = 9;
function updateWpPersp3dLayer(sys, L, p, rotOL, bx, by) {
  const d = sys.def;
  const geo = L && L.perspGeo;
  const ax3 = d._wpAxes3d;   // 旗標／軸在 sys.def（d）——init wp 迴圈把 _wpPersp3d/_wpAxes3d/_wpZc/_wpPivot 寫在 def 物件（同 d._wpTilted 慣例）
  const w3 = d.world3d;
  if (!geo || !Array.isArray(ax3) || ax3.length !== 3 || !Array.isArray(w3)) return;
  const kzSys = sys.kz || 1;
  const Wu = bx / Math.max(1e-6, kzSys);
  const Hu = by / Math.max(1e-6, kzSys);
  const theta = (p.rot0 || 0) + (rotOL || 0) + (p.anchorRoll || 0);
  const piv = d._wpPivot || [0, 0, 0];
  const key = `${Wu},${Hu},${theta}`;
  if (L.perspKey === key) return;
  L.perspKey = key;
  const sc3 = (d.fullNet || 1) * (d.pxu || 1);
  const ux0 = ax3[0][0] / sc3, ux1 = ax3[0][1] / sc3, ux2 = ax3[0][2] / sc3;
  const uy0 = ax3[1][0] / sc3, uy1 = ax3[1][1] / sc3, uy2 = ax3[1][2] / sc3;
  const cT = Math.cos(theta), sT = Math.sin(theta);
  const w30 = w3[0], w31 = w3[1], w32 = w3[2] || 0;
  const wpZc = d._wpZc;
  const bx0 = sys.container.position.x, by0 = sys.container.position.y;
  const pos = geo.positions;
  const count = pos.length >> 1;
  const idx = geo.indices;
  // 幾何佈局偵測（createSubdividedQuadGeometry 兩種排法）：
  //   extraVerts=0 → count＝side²（舊 81 頂點網格：沒有交點槽位＝無法表達裁切結果，
  //     維持舊行為——只寫網格頂點、不動索引＝索引維持建立時的預設排法）；
  //   extraVerts>0 → count＝side²+N²·4、idx.length＝N²·12（槽位 side².. 是交點暫存），
  //     第二階段做近平面裁切。runtime 只由 makeLayerDsfxPersp 建立（恆帶 256 槽位）。
  const sq = Math.round(Math.sqrt(count));
  let side, N, gridCount, doClip;
  if (sq >= 2 && sq * sq === count) {
    side = sq; N = side - 1; gridCount = count; doClip = false;
  } else {
    const n2 = idx.length / 12;
    const nS = Number.isInteger(n2) ? Math.round(Math.sqrt(n2)) : -1;
    if (!(nS >= 2) || nS * nS !== n2) return;
    side = nS + 1;
    if (side * side + n2 * 4 !== count) return;
    N = nS; gridCount = side * side; doClip = true;
  }
  const maxVerts = count;   // 頂點容量＝positions 長度（網格 side²＋交點 N²·4）
  // per-layer 暫存（容量固定，不逐幀重配）：perspXYZ＝每頂點 (X,Y,Z)、perspUV＝每頂點 (u,v)。
  if (!(L.perspXYZ && L.perspXYZ.length >= maxVerts * 3)) L.perspXYZ = new Float64Array(maxVerts * 3);
  if (!(L.perspUV && L.perspUV.length >= maxVerts * 2)) L.perspUV = new Float64Array(maxVerts * 2);
  const XYZ = L.perspXYZ, UV = L.perspUV;
  const uvs = geo.uvs;
  // 第一階段：81 個網格頂點（槽位不變）
  for (let iv = 0; iv <= N; iv++) {
    const ly0 = (iv / N - 0.5 + (piv[1] || 0)) * Hu;
    for (let iu = 0; iu <= N; iu++) {
      const lx = (iu / N - 0.5 + (piv[0] || 0)) * Wu;
      // R_z(−theta)：rx = lx·cosθ + ly·sinθ、ry = −lx·sinθ + ly·cosθ（libunity 0xac1f3c R(−θ)）
      const rx = lx * cT + ly0 * sT;
      const ry = -lx * sT + ly0 * cT;
      const X = w30 + rx * ux0 + ry * uy0;
      const Y = w31 + rx * ux1 + ry * uy1;
      const Z = w32 + rx * ux2 + ry * uy2;
      const kzi = wpZc / Math.max(100, wpZc + Z);
      const i = (iv * side + iu) * 2;
      pos[i] = X * kzi - bx0;
      pos[i + 1] = -(962 + (Y - 962) * kzi) - by0;
      const vi = iv * side + iu;
      XYZ[vi * 3] = X; XYZ[vi * 3 + 1] = Y; XYZ[vi * 3 + 2] = Z;
      UV[vi * 2] = uvs[i]; UV[vi * 2 + 1] = uvs[i + 1];
    }
  }
  // 第二階段：逐三角形 Sutherland–Hodgman 對 Zmin 裁切（GPU clip space 等價；一律啟用）
  const Zmin = (WP_CAM_NEAR - WP_UI_ROOT_Z) * (wpZc / WP_UI_ROOT_Z);
  let k = 0, nextExtra = gridCount, extraTouched = false;
  if (!doClip) {   // 舊 81 頂點幾何（無交點槽位）：索引維持建立時預設排法，只 update 位置
    try { geo.getBuffer('aPosition').update(); } catch {}
    return;
  }
  for (let iv = 0; iv < N; iv++) {
    for (let iu = 0; iu < N; iu++) {
      const i00 = iv * side + iu, i10 = i00 + 1, i11 = i00 + side + 1, i01 = i00 + side;
      for (const [ia, ib, ic] of [[i00, i10, i11], [i00, i11, i01]]) {
        const Za = XYZ[ia * 3 + 2], Zb = XYZ[ib * 3 + 2], Zc = XYZ[ic * 3 + 2];
        const inA = Za >= Zmin, inB = Zb >= Zmin, inC = Zc >= Zmin;
        const nIn = (inA ? 1 : 0) + (inB ? 1 : 0) + (inC ? 1 : 0);
        if (nIn === 3) { idx[k++] = ia; idx[k++] = ib; idx[k++] = ic; continue; }
        if (nIn === 0) continue;   // 整三角形在近平面前 → 不畫
        // 跨 Zmin → 裁成 3 或 4 頂點多邊形（維持 ia→ib→ic 繞向）→ 扇形三角化
        const poly = [];
        const walk = (iA, iB, aIn, bIn) => {
          if (aIn) poly.push(iA);
          if (aIn !== bIn) {
            const A3 = iA * 3, B3 = iB * 3;
            const t = (Zmin - XYZ[A3 + 2]) / (XYZ[B3 + 2] - XYZ[A3 + 2]);
            const X = XYZ[A3] + t * (XYZ[B3] - XYZ[A3]);
            const Y = XYZ[A3 + 1] + t * (XYZ[B3 + 1] - XYZ[A3 + 1]);
            const Z = Zmin;
            const kzi = wpZc / Math.max(100, wpZc + Z);
            const v = nextExtra++;
            XYZ[v * 3] = X; XYZ[v * 3 + 1] = Y; XYZ[v * 3 + 2] = Z;
            pos[v * 2] = X * kzi - bx0;
            pos[v * 2 + 1] = -(962 + (Y - 962) * kzi) - by0;
            // UV＝兩端網格 UV 沿同一 t 內插（屬性沿邊線性；直接讀 UV 暫存＝geo.uvs 對應槽位）
            const A2 = iA * 2, B2 = iB * 2;
            UV[v * 2] = UV[A2] + t * (UV[B2] - UV[A2]);
            UV[v * 2 + 1] = UV[A2 + 1] + t * (UV[B2 + 1] - UV[A2 + 1]);
            uvs[v * 2] = UV[v * 2]; uvs[v * 2 + 1] = UV[v * 2 + 1];
            poly.push(v);
          }
        };
        walk(ia, ib, inA, inB); walk(ib, ic, inB, inC); walk(ic, ia, inC, inA);
        for (let q = 1; q < poly.length - 1; q++) { idx[k++] = poly[0]; idx[k++] = poly[q]; idx[k++] = poly[q + 1]; }
        if (nextExtra > gridCount) extraTouched = true;
      }
    }
  }
  // 尾端未用到處填 0（退化三角形：3 個索引都指槽位 0 → GPU 面積 0）
  for (; k < idx.length; k++) idx[k] = 0;
  try { geo.getBuffer('aPosition').update(); } catch {}
  try { if (extraTouched) geo.getBuffer('aUV').update(); } catch {}
  try { geo.indexBuffer.update(); } catch {}
}

function wo31Compensate() {
  if (!wo31Comp || !wo31BoundaryName || !spine?.skeleton) return;
  const slot = spine.skeleton.findSlot(wo31BoundaryName);
  const bone = slot?.bone;
  if (!bone) return;
  const m = new Matrix(bone.a, bone.c, -bone.b, -bone.d, bone.worldX, bone.worldY);
  if (!isFinite(m.a + m.b + m.c + m.d)) return;
  const det = m.a * m.d - m.b * m.c;
  if (!isFinite(det) || Math.abs(det) < 1e-8) return;   // |det|<1e-8 ⇒ 跳過（保留上次補償）
  m.invert();
  wo31Comp.setFromMatrix(m);
  const sA = (spine.skeleton.color?.a ?? 1) * (slot.color?.a ?? 1);
  wo31Comp.alpha = sA > 0 ? 1 / sA : 0;
}

// 工單 32 §B：水層跟隨 All_Layer（遊戲水 GO 是 All_Layer 子樹的靜態成員）。
// **兩層結構，與粒子引擎逐字同構**（tickLobbyParticles:12547-12556 的 layer +
// :12367 的 container）：
//   waterFollow（= 粒子的 layer）    position = b.world 絕對值；rot/scale 相對 ref
//   waterRebase（= 粒子的 container）position = −ref
// 世界位置 = b.world + R(t)·S(t)·(−ref + 頂點)
//          = b.world + R·S·(頂點 − ref)   ← 與粒子引擎完全相同
//
// ⚠️ 2026-11-08 第二版修正（使用者「水膜會動了，但位置怪怪的」）：
// 第一版把 (頂點 − ref) 吸收成單層 delta `position = b.world − ref`，那是錯的——
// Pixi 的 child 世界位置 = parent.position + R·S·child.local，所以正確要減的是
// **R·S·ref 而不是 ref**。誤差 = R·S·ref − ref：idle（R=I,S=I）時為 0（所以 idle 看起來對），
// intro 期 scale 2.39 / rot −16.6° / ref≈(0,962) ⇒ 偏移約 (657, 1240) spine px。
// 分成兩層後不需要手推矩陣，直接複用已驗證的粒子邏輯。
//
// idle 期 All_Layer 不 key（Idle_01 對 bone 1 有 0 條 timeline）⇒ b==ref ⇒
// 淨變換恆等，與 §A 已目視驗收的靜態畫面逐位一致。
function wo31FollowTick() {
  if (!waterFollow || !waterFollowRef || !spine?.skeleton) return;
  const wfLayer = layerBoneName(spine.skeleton);
  const b = wfLayer ? spine.skeleton.findBone(wfLayer) : null;
  if (!b) return;
  const ref = waterFollowRef;
  if (!isFinite(b.worldX) || !isFinite(b.worldY)) return;
  waterFollow.position.set(b.worldX, b.worldY);
  waterFollow.rotation = Math.atan2(b.b, b.a) - ref.rot;
  const sx = Math.hypot(b.a, b.b) / ref.sx;
  const sy = Math.hypot(b.c, b.d) / ref.sy;
  if (isFinite(sx) && isFinite(sy)) waterFollow.scale.set(sx, sy);
}

// 工單 32 §A T04：掛載策略——查 T01 queue 表（lobby_page_queues.json 的 _meta.water_queues）
// 拿 waterQueue（量：僅 hanako_home=2980 有 bundle 直讀值）；有值就用官方
// spine.addSlotObject(slot, waterLayer) 把水插進 drawOrder 中間（＝SpinePipe.js:135-140 在
// 邊界 slot 自己的附件之後、下一 slot 之前收集），並墊 M⁻¹ 補償子容器（T05）。
// 查不到邊界（表未載／無 waterQueue／無 pq<waterQ slot）⇒ 安全退回 spine.addChild（WO30
// 行為：水畫在全部 slot 之後）＋log 警告，不硬炸。
function mountWaterLayer(dataKey, lobbyKey, gen) {
  const doAttach = () => {
    if (!waterLayer || waterGen !== gen || !spine) return;   // teardown 競態防護（同貼圖鏈）
    // PAGE_QUEUE_CACHE 是攤平結構（Object.assign 把 _meta 內容＋lobbies 各鍵直接放進
    // 同一層）：water_queues 與 <lobbyKey>（頁表）在同一層。
    const waterQueue = PAGE_QUEUE_CACHE.water_queues?.[dataKey]?.queue;
    const b = waterQueue > 0 ? computeWaterBoundary(dataKey, waterQueue) : null;
    const slot = b ? spine.skeleton.findSlot(b.slotName) : null;
    if (b && slot) {
      spine.addSlotObject(slot, waterLayer);   // API 自己設 includeInBuild=false（Spine.js:653），不自行設
      wo31Comp = new Container();
      wo31Comp.eventMode = 'none';
      wo31Comp.label = 'lobbyWaterComp';
      waterLayer.addChild(wo31Comp);
      // §B：跟隨層。M⁻¹ 抵消邊界骨骼之後，補上 All_Layer 的 M(t)M(ref)⁻¹。
      // ref 已由 initLobbyWater **同步**捕捉（setup pose 保證，見 initLobbyWater
      // 內註解）；此處只在同步捕捉沒拿到（理論上不發生）時才 fallback 當下值。
      // 舊版在此處捕捉是競態源：doAttach 等 PAGE_QUEUE_LOAD fetch，首次冷啟時
      // intro 已推進 ⇒ ref 抓到 mid-intro 值 ⇒ idle 期水永久偏移（已修）。
      waterFollow = new Container();
      waterFollow.eventMode = 'none';
      waterFollow.label = 'lobbyWaterFollow';
      wo31Comp.addChild(waterFollow);
      waterRebase = new Container();
      waterRebase.eventMode = 'none';
      waterRebase.label = 'lobbyWaterRebase';
      waterFollow.addChild(waterRebase);
      if (!waterFollowRef) {
        // §T0：fallback 也走 setup 推導（doAttach 異步落點可能在 intro 期間，runtime 值不可信）。
        waterFollowRef = boneSetupRef(spine.skeleton, layerBoneName(spine.skeleton) || 'All_Layer');
      }
      // rebase：mesh 頂點是絕對 spine-px ⇒ 先減 ref，讓後續 R·S 繞「相機線原點」作用。
      if (waterFollowRef) waterRebase.position.set(-waterFollowRef.x, -waterFollowRef.y);
      // 若貼圖 Promise 比掛載先回來（mesh 已直接進 waterLayer），把既有子節點搬進 rebase
      //（addChild 對已在樹上的節點＝搬移，保留狀態）。
      while (waterLayer.children.length > 1) waterRebase.addChild(waterLayer.children[0]);
      while (wo31Comp.children.length > 1) waterRebase.addChild(wo31Comp.children[0]);
      while (waterFollow.children.length > 1) waterRebase.addChild(waterFollow.children[0]);
      wo31BoundaryName = b.slotName;
      wo31Mode = 'slotObject';
      wo31Compensate();   // T05 ①：掛載當下立即套一次 M⁻¹（addSlotObject 內已跑過 updateSlotObject ⇒ 必須在其後補償）
      wo31FollowTick();   // §B：掛載當下也立即套一次跟隨（避免首幀水層閃在靜態位置）
      log(`[wo32] ${lobbyKey}: 水層 queue 分層掛載 waterQueue=${waterQueue} 邊界 slot[${b.index}] ${b.slotName} → ${b.nextName ?? '(末尾)'}`
        + (b.contiguous ? '' : ` 注意：頁序不連續（S* 後已知 pq<waterQ ×${b.violAfter}，fallback 規則仍綁 S*）`)
        + (b.unknown ? ` 注意：unknown 頁 ×${b.unknown}（-1/缺表＝不參與比大小）` : '')
        + (b.drawOrderTL ? ' 注意：有 DrawOrderTimeline（不重綁；邊界 slot 離開 drawOrder 時 updateSlotObject 自動隱藏）' : ''));
    } else {
      wo31Mode = 'plainChild';
      waterFollowRef = null;   // plainChild 無跟隨；ref 不留殘值（下次 slotObject 掛載重捕捉）
      spine.addChild(waterLayer);   // 與粒子層同空間（繼承相機/縮放）＝WO30 現行行為
      log(`[wo32] ${lobbyKey}: 水層退回 plain child（${!(waterQueue > 0) ? '缺 waterQueue 表值（全 277 廳僅 hanako_home 有 bundle 直讀值）' : '邊界算不出來'}）——水畫在全部 slot 之後，列入 UNRESOLVED 帳`);
    }
  };
  if (!PAGE_QUEUE_LOAD) loadPageQueues();
  // 工單33 §A4：原寫法 .then(doAttach, doAttach) 的第二 callback（onRejected）是死碼——
  // loadPageQueues 內部已 catch 並返回 null（promise 永不 reject），如實化為單 callback。
  wo31MountP = PAGE_QUEUE_LOAD.then(doAttach);
}

function destroyLobbyWater() {
  waterGen++;
  // 工單 24 T14：走 releaseDsfxMesh 清掉 Pixi uniformDirtyGroups 條目
  //（dsfx.js:280-295 的 UniformGroup 洩漏），不要只 container.destroy。
  if (waterDsfxMesh) {
    try { releaseDsfxMesh(waterDsfxMesh, app.renderer); } catch (e) { try { waterDsfxMesh.destroy(); } catch {} }
    waterDsfxMesh = null;
  }
  // 工單 32 §A T06：先 removeSlotObject（清 _slotsObject 殘留＋還原 includeInBuild=true，
  // Spine.js:664-681）再 destroy；waterGen 競態防護維持。
  if (waterLayer && spine) {
    try { spine.removeSlotObject(waterLayer); } catch {}
  }
  wo31Comp = null; wo31BoundaryName = null; wo31Mode = null; wo31MountP = null;
  waterFollow = null; waterRebase = null; waterFollowRef = null;   // §B：跟隨/rebase 層與 ref 一併清
  if (waterLayer) { waterLayer.destroy({ children: true }); waterLayer = null; }
}

function initLobbyWater(dataKey, lobbyKey) {
  destroyLobbyWater();
  const gen = waterGen;
  // dataKey = LOBBY_PARTICLES 的正規化鍵（hanako_home）；lobbyKey = 貼圖目錄名（Hanako_home）
  const def = LOBBY_PARTICLES?.[dataKey]?.waterMesh;
  if (!def?.verts_xz?.length || !spine) { log(`[particles] water 跳過（def=${!!def} spine=${!!spine}）`); return; }
  // screen_map 已 deprecated（WATER_SCREENMAP.md §2：十七輪背景色變更後對截圖的
  // 單幀硬校準失效）。介面保留、guard 不硬炸：有 go_world3d 就走解析投影，
  // 缺 go_world3d 才安全跳過（不再要求 screen_map）。
  if (def.screen_map) log('[particles] water: screen_map 已 deprecated，改用 go_world3d 解析投影');
  if (!def.go_world3d) { log('[particles] water 跳過（缺 go_world3d，無解析投影）'); return; }
  const n = def.vertCount;
  const proj = waterProjection(def, { lobbyKey: lobbyKey });
  const b = proj.worldBBox;
  log(`[particles] water 解析投影 bbox x ${b.x[0].toFixed(2)}~${b.x[1].toFixed(2)} y ${b.y[0].toFixed(2)}~${b.y[1].toFixed(2)} kz ${proj.kz.toFixed(4)}（免截圖）`);
  const tex = def.material.textures;
  const fMain = waterTexFile(tex._Tex_Main && tex._Tex_Main.name);
  const fDistort = waterTexFile(tex._Tex_Distort && tex._Tex_Distort.name);
  if (!fMain || !fDistort) { log('[particles] water 跳過（材質缺 _Tex_Main/_Tex_Distort 名稱）'); return; }
  const base = `assets/particles/${lobbyKey}/`;
  waterLayer = new Container();
  waterLayer.eventMode = 'none';
  waterLayer.label = 'lobbyWater';
  // 工單 32 §A T04：掛載改為查表＋現算邊界（mountWaterLayer 內部做安全降級；
  // queue 表惰性載入——首次進廳表未回來前不掛，回來後才掛，mesh 競態由
  // doAttach 的「既有子節點搬進補償容器」吸收）。
  //
  // §B 修復（2026-11-08 第三版，使用者「目前的水層有嚴重的位置偏移」）：
  // waterFollowRef 必須是 All_Layer 的 **setup pose**，不能是「掛載當下」值。
  // 舊版在 doAttach（等 PAGE_QUEUE_LOAD fetch 回來）才捕捉——首次冷啟 fetch 期間
  // intro 已推進 N 幀，ref 抓到 mid-intro 值（scale 2.39／rot −16.6°）⇒ idle 期
  // 水整片縮小＋旋轉＋平移，永久偏移上千 spine px；切廳再回來（表已 memoized、
  // doAttach 落在同步 tick）又正常＝競態指紋。粒子引擎的 ref 是在 playStart 之後、
  // 任何 spine.update 之前同步捕捉（tickLobbyParticles 路徑），水層比照同相位：
  // 此處 setAnimation 已設但骨架尚未 update ⇒ bone 值＝setup pose（有保證，
  // setAnimationWithClipMix 只 setAnimation、不碰 spine.update）。
  if (spine?.skeleton && !waterFollowRef) {
    // §T0：ref 改由幽靈骨架推導（setup pose 保證與時機無關）。同步捕捉的「同 tick
    // 未 update」前提只覆蓋 loadLobby 路徑；設定面板 intro 期間重入不在此保證內。
    waterFollowRef = boneSetupRef(spine.skeleton, layerBoneName(spine.skeleton) || 'All_Layer');
    if (waterFollowRef) {
      log(`[wo32] ${lobbyKey}: waterFollowRef setup 推導 x=${waterFollowRef.x.toFixed(1)} y=${waterFollowRef.y.toFixed(1)}`);
    }
  }
  mountWaterLayer(dataKey, lobbyKey, gen);
  const geo = new MeshGeometry({ positions: proj.positions, uvs: proj.uvs, indices: proj.indices });
  // T10：改走 waterLinearTexture()（sRGB→線性解碼，遊戲 m_ColorSpace=1 的
  // 硬體解碼等價）；不再直接 Assets.load 原始 sRGB byte。見 T06/T08 封閉式。
  Promise.all([
    waterLinearTexture(assetUrl(base + fMain + '.png')),
    waterLinearTexture(assetUrl(base + fDistort + '.png')),
  ]).then(([texMain, texDistort]) => {
    if (gen !== waterGen || !waterLayer) return;   // 已換大廳／teardown 競態防護
    // 遊戲 DSFX 貼圖是 tiling 語意（_Tex_Distort_ST scale=[2,15]、_Tex_Main_ST
    // offset.y=0.3 取樣會越界），且 frag 的 distortUV += _Time.y*(-1.5) 會隨時間
    // 跑出 [0,1]。Unity 貼圖預設 Repeat wrap；Pixi 上傳預設 clamp-to-edge，
    // 不設 repeat 會讓扭曲取樣卡在邊緣常數 ⇒ 水面靜止。與 mesh 粒子（app.js
    // 13262-13264）同處理：把兩張貼圖設為 repeat（這兩張是 per-lobby 專用）。
    for (const t of [texMain, texDistort]) {
      try { t.source.style.addressModeU = 'repeat'; t.source.style.addressModeV = 'repeat'; } catch {}
    }
    const family = DSFX_FAMILIES['DSFX/FX_SHADER_AlphaBlend_Add_Distort_0'];
    // 接既有家族：createDsfxMesh 會自動設 blendMode=家族的 'normal'(premult-over)、
    // 綁 material uniforms、綁共享 _Time（usesTime:true）、三貼圖 slot。
    // _Tex_Mask 缺圖 ⇒ buildResources()（dsfx.js:198-200）自動綁白圖。
    const mesh = createDsfxMesh({
      geometry: geo,
      textures: { _Tex_Main: texMain, _Tex_Distort: texDistort },
      family,
      material: waterMaterial(def),
      uvTiles: [1, 1], frame: 0,
      tint: [1, 1, 1], alpha: 1,   // vs_COLOR0=(1,1,1,1)：T01 的 95 頂點全同值
    });
    // buildResources()（dsfx.js:131-145）為 DSFX 建「直通 alpha」的 ImageSource
    // 副本（straightAlphaSource），shader 實際取樣的是副本不是原 tex.source；
    // 上面對原 source 設 repeat 不會傳到副本。這裡直接對 shader 取樣的
    // ImageSource 設 repeat，讓 _Time 捲動真的改變扭曲取樣（否則 clamp 到邊緣
    // 常數 ⇒ 水面靜止）。
    const res = mesh.shader && mesh.shader.resources;
    for (const slot of ['_Tex_Main', '_Tex_Distort']) {
      try {
        const src = res && res[slot];
        if (src && src.style) { src.style.addressModeU = 'repeat'; src.style.addressModeV = 'repeat'; }
      } catch {}
    }
    waterDsfxMesh = mesh;
    // 工單 32 §A T04：mesh 進 M⁻¹ 補償容器；§B 再進 All_Layer 跟隨層與 rebase 層
    //（waterFollow → waterRebase）。plain child 降級、或掛載未完成（comp/follow 尚未建，
    // doAttach 會把既有子節點搬進 rebase）⇒ 直接掛 waterLayer。
    (waterRebase || waterFollow || wo31Comp || waterLayer).addChild(mesh);
    log(`[particles] ${lobbyKey}: 水層就緒（${n} 頂點／家族 ${family.key}／blend ${mesh.blendMode}／共享 _Time）`);
  }).catch((e) => { if (gen === waterGen) log('[particles] 水面貼圖載入失敗: ' + e.message); });
}

function tickLobbyWater(dtMs) {
  // 工單 24 T13：水層用 dsfx.js 共享 _Time UniformGroup，由 ticker 內的
  // updateDsfxTime(now/1000)（app.js:12342）每幀 ug.update() 推進 _Time.y，
  // _Dis_Speed_X=−1.5 讓扭曲 UV 流動。舊版寫 waterUniforms.uTime 是「沒人讀
  // 的屬性、shader 的 uTime 永遠 0」的孤立寫入，已刪除；本函式不另寫時間，
  // 避免動 ticker 接線（粒子層仍共用同一個 updateDsfxTime 呼叫）。
  // 工單 32 §A T05 ②：每幀套 M⁻¹——官方 updateSlotObject 每幀用邊界 slot 的 bone
  // 覆寫 waterLayer.localTransform（Spine.js:556-573），補償必須逐幀跟上；WO31 原型
  // 只差這步（skipUpdate=1 凍結 ticker 時也靠 T05 ①的一次性補償撐住）。
  if (wo31Mode === 'slotObject') {
    wo31Compensate();   // 抵消邊界 slot 骨骼（官方 updateSlotObject 每幀覆寫 waterLayer）
    wo31FollowTick();   // §B：再套 All_Layer 的 M(t)M(ref)⁻¹ 讓水跟著相機線推拉
  }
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
      spine.update(0); tickLobbyWater(0);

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
        spine.update(0); tickLobbyWater(0);
        grabFrame();
        const base2 = px;
        target.setAttachment(orig);
        spine.update(0); tickLobbyWater(0);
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
        spine.update(0); tickLobbyWater(0);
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
      spine.update(0); tickLobbyWater(0);
      grabFrame();
      const base = px;
      for (let i = 0; i < slots.length; i++) slots[i].setAttachment(orig[i]);
      spine.update(0); tickLobbyWater(0);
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


// ═══════════════════════════════════════════════════════════════════════════
// UI 音效（2026-12-18）：照遊戲真值對齊（SoundUIExcel 18 列；報告
//   ~/BA-Agent-Output39/data/prep/UI_SFX_DESIGN_REPORT.md）
// - 遊戲預設點擊音：BUTTON_CLICK → UI_Button_Touch（96.7% 元件；按下瞬間播）
// - 返回鍵：BACK_BUTTON_CLICK → UI_Button_Back
// - 沒有「開面板／確認／錯誤」點擊音；SkipButton 在遊戲是無聲（SoundUniqueId=""）
// - 音量：source.volume=1.0，mixer Fx UI 0 dB 疊在 Fx Bus -2 dB 下 → -2 dB ≈ 0.794
// 來源：Assets scripts/extract_ui_sfx.py（JP bundles audio-sfx_ui → manual/ui →
//   core pack → assets/ui/ui_*.ogg）。clickfx 是視覺，這一層是聽覺。
// 設定→視覺效果「UI 音效」可關（localStorage ba_uisound=0）。
// 用 var（非 const）避免模組初始化順序造成 TDZ。
// ═══════════════════════════════════════════════════════════════════════════
var UI_SFX_FILES = { click: 'ui_button_touch', back: 'ui_button_back', loading: 'ui_loading' };
var UI_SFX_GAIN = Math.pow(10, -2 / 20);   // 遊戲 DefaultMix：Fx UI 0 dB 疊 Fx Bus -2 dB
var UI_SFX_BACK_IDS = { setCloseX: 1, setClose: 1, sbClose: 1, infoClose: 1, expCancel: 1, expX: 1, rankClose: 1, rankCloseX: 1, rotateX: 1, rotateOk: 1, volCloseX: 1, skipNo: 1, appConfirmNo: 1, appConfirmX: 1, skipX: 1, statsPromptNo: 1 };
var UI_SFX_SILENT_IDS = { btnSkip: 1 };     // 遊戲 SkipButton：SoundUniqueId=""、PlaySound=0
var uiSfxBuf = new Map();
function uiSfxEnabled() { try { return localStorage.getItem('ba_uisound') !== '0'; } catch { return true; } }
function uiSfxBuffer(kind) {
  if (!uiSfxBuf.has(kind)) {
    uiSfxBuf.set(kind, (async () => {
      try {
        const r = await fetchRetry(assetUrl(`assets/ui/${UI_SFX_FILES[kind]}.ogg`));
        return await ensureAudio().decodeAudioData(await r.arrayBuffer());
      } catch { return null; }
    })());
  }
  return uiSfxBuf.get(kind);
}
// opt：{ vol, rate }——UIAudioPlay 事件音用（遊戲 source.volume=vol、source.pitch=rate；點擊音不傳＝1.0）。
function playUiSfx(kind, opt) {
  if (!UI_SFX_FILES || !UI_SFX_FILES[kind]) return;
  if (!uiSfxEnabled()) return;
  try { if (document.body.classList.contains('wallpaperMode')) return; } catch {}
  const ctx = ensureAudio();
  if (!ctx) return;
  uiSfxBuffer(kind).then((buf) => {
    if (!buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    if (opt && opt.rate) src.playbackRate.value = opt.rate;
    const g = ctx.createGain();
    g.gain.value = (opt && opt.vol != null ? opt.vol : 1) * UI_SFX_GAIN * volGain('sfx');   // UI 2.5l（P11）：音效滑桿
    src.connect(g).connect(ctx.destination);
    try { src.start(); } catch {}
  }).catch(() => {});
}
// 按下瞬間 → 音效（遊戲 MXButton.OnPress(true)，不是放開的 click；capture 先於各按鈕 handler）
document.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  const el = e.target && e.target.closest ? e.target.closest('button, .sb-item, .sb-pin, .ck, a') : null;
  if (!el || el.disabled) return;
  if (UI_SFX_SILENT_IDS[el.id]) return;
  playUiSfx(UI_SFX_BACK_IDS[el.id] ? 'back' : 'click');
}, true);
// 設定→視覺效果「UI 音效」勾選（預設開）
(function () {
  const ck = document.getElementById('setUiSoundCk');
  if (!ck) return;
  ck.checked = uiSfxEnabled();
  ck.addEventListener('change', () => {
    try { localStorage.setItem('ba_uisound', ck.checked ? '1' : '0'); } catch {}
    if (ck.checked) playUiSfx('click');
  });
})();

// ═══════════════════════════════════════════════════════════════════════════
// UI 2.5s（資料層）：按壓縮放＝遊戲 UIAni_Button_Scale（MXButton.Clip）
//   出處：prologdepengroup-assets-_mx-uis-_mxcommon-_mxprolog-2025-07-02_…_4051877747.bundle
//   clip：legacy、60fps、Once、0.1667s；Scale 1 → .955 @0.0833 → .95 @0.1667（每段切線 0／權重 1/3 ⇒ cubic-bezier(.33,0,.67,1)）。
//   觸發（il2cpp）：MXButton.PlayDownAnimation → Utility.Play(anim, clip.name, false)（按下由 1 縮到 .95）；
//                   PlayUpAnimation → Utility.ReverseNonTimeScale(anim, clip)（放開反向回到 1）。
//   哪些控件有接（2025-07-02 prefab 掃描）：選項視窗分頁/選項鈕（uipopup_option：Game/Graphic/Sound/Notice/Title、
//   Default/Short/Long/Instant/Fast/Slow…）、篩選排序（Filter/Sort/SwitchObject_Columns_*）、值日生彈窗 SearchBtn、
//   欄位背包按鈕…。大型「取消／確認」鈕與 ✕ 沒有接；底列／頂部鈕也沒有（P14 實測按壓不變）→ 只套對應的控件。
//   用 Web Animations API（不寫 CSS :active transform——P14 探針要求 :active 規則 transform 全 none）。
// ═══════════════════════════════════════════════════════════════════════════
var UI_BTN_SCALE_SEL = '#settingsPanel .set-tabs button, #settingsPanel .segs button, #exportPanel .exp-opts button, #sidePanel #spSearchBtn, #spFilterPop .sp-ftab';
var UI_BTN_SCALE_DOWN = [
  { transform: 'scale(1)', offset: 0 },
  { transform: 'scale(.955)', offset: 0.5 },
  { transform: 'scale(.95)', offset: 1 },
];
var UI_BTN_SCALE_UP = [
  { transform: 'scale(.95)', offset: 0 },
  { transform: 'scale(.955)', offset: 0.5 },
  { transform: 'scale(1)', offset: 1 },
];
var _uiBtnScaleAnims = new WeakMap();
function _uiBtnScalePlay(el, frames) {
  try {
    if (!el || typeof el.animate !== 'function') return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const prev = _uiBtnScaleAnims.get(el);
    if (prev) { try { prev.cancel(); } catch {} }
    const a = el.animate(frames, { duration: 166.7, easing: 'cubic-bezier(.33, 0, .67, 1)', fill: 'forwards' });
    _uiBtnScaleAnims.set(el, a);
    if (frames === UI_BTN_SCALE_UP) {
      a.onfinish = () => { try { a.cancel(); } catch {} if (_uiBtnScaleAnims.get(el) === a) _uiBtnScaleAnims.delete(el); };
    }
  } catch {}
}
document.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  const el = e.target && e.target.closest ? e.target.closest(UI_BTN_SCALE_SEL) : null;
  if (!el || el.disabled) return;
  _uiBtnScalePlay(el, UI_BTN_SCALE_DOWN);
}, true);
document.addEventListener('pointerup', (e) => {
  if (e.button !== 0) return;
  const el = e.target && e.target.closest ? e.target.closest(UI_BTN_SCALE_SEL) : null;
  if (!el) return;
  if (_uiBtnScaleAnims.get(el)) _uiBtnScalePlay(el, UI_BTN_SCALE_UP);
}, true);
document.addEventListener('pointercancel', (e) => {
  const el = e.target && e.target.closest ? e.target.closest(UI_BTN_SCALE_SEL) : null;
  if (el && _uiBtnScaleAnims.get(el)) _uiBtnScalePlay(el, UI_BTN_SCALE_UP);
}, true);

// ---- 說話口型輔助（2026-12-30：說話者角色核對；函式宣告會提升，放檔尾避免推高前面 gcl_row_probes 的行號漂移）────
function wpLipSpeakerCharId(speaker) {
  // arona_workpage.json 的台詞欄位 speaker（'Arona' | 'Plana'）→ CharacterId（states[].characterId：
  // 彩奈 9009000、普拉娜 9009005）。lipsync.json 的 voices[].characterId 是 DialogCategory 的角色
  // （夜間類別 79 全部 9009005），不代表實際說話者，所以說話者以台詞的 speaker 欄位為準；
  // wpLipStart 用它和 wpState.characterId（Stand 立繪畫的角色）核對。
  return speaker === 'Arona' ? 9009000 : speaker === 'Plana' ? 9009005 : null;
}
function wpLipProbe() {
  // 探針：目前口型狀態（只驅動站立立繪 wpStandee）＋場景骨架嘴形 slot 現值（非 Stand 迴歸：
  // 播放台詞時不得改動）＋目前狀態 go 名（取樣時區分 sample 屬於哪個狀態）。
  try {
    const sceneMouths = (() => {
      if (!spine || !spine.skeleton) return [];
      const out = [];
      for (const slot of spine.skeleton.slots) {
        const att = slot.getAttachment ? slot.getAttachment() : slot.attachment;
        const nm = att && att.name;
        if (nm && /(?:^|_)(?:mouse|mouth)_\d+$/i.test(nm)) out.push({ slot: slot.data.name, attachment: nm });
      }
      return out.sort((a, b) => String(a.slot).localeCompare(String(b.slot)));
    })();
    const stateGo = wpState ? (wpState.go || wpState.name || null) : null;
    const L = wpLip;
    if (!L) return { clip: null, slot: null, attachment: null, lastShape: null, skel: null, stateGo, sceneMouths };
    const att = L.slot && (L.slot.getAttachment ? L.slot.getAttachment() : L.slot.attachment);
    return { clip: L.clip, slot: L.slot ? L.slot.data.name : null,
             attachment: att ? att.name : null, lastShape: L.last == null ? null : L.last,
             skel: L.skel === wpStandee ? 'standee' : 'scene', stateGo, sceneMouths };
  } catch { return null; }
}

// ---- 導覽面板輔助（2026-12-30 U3：收合／切換時結束台詞並解除鎖定；同放檔尾避免行號漂移）────
function wpNavClearTimers() {
  for (const id of [wpNavTimer, wpNavHoldTimer]) {
    if (id != null) { try { clearTimeout(id); } catch {} wpFxTimers.delete(id); }
  }
  wpNavTimer = null;
  wpNavHoldTimer = null;
}
// 2026-12-30（複核：導覽面板操作鎖定）：收合或切換面板時一併結束導覽台詞並解除 wpDialogBusy
// （否則 holdTimer 要等 2200ms 才解鎖，期間 Stand BodyTouch＝wpStandBodyTouch 被 if (wpDialogBusy) 擋住）。
function wpNavEnd() {
  wpNavSayPanel = null;
  ++wpDialogSeq;   // 作廢已排程的 openNav／holdTimer 閉包
  wpNavClearTimers();
  wpDialogBusy = false;
  try { hideChat(); } catch {}
}


// ---- 工作頁台詞列（資訊面板 #infoPanel；2027-01-01）----
// 資料＝assets/data/arona_workpage.json：dialogs（日）／dialogsNight（夜）。
// 形狀：dialogs[cat] = { idle: [群組[行…]…], enter: [行…], exit: [行…] }（只有 idle 是群組陣列）。
// 排序（產品定案）：日→夜 → 類別照 JSON 鍵序（＝states 表順序）→ 每類別 enter→idle→exit → 同組照 JSON 序；
// 102 句全列（日夜都列 ⇒ 切換日夜不用重繪面板），no 連號 1..102。
// 每列：{ id, no, text, speaker, variant, cond, cat, folder, name, voices }
//   · id＝主要語音的「folder/name」（無語音句＝workpage/<variant>/<cat>/<cond>/<序>），供面板 data-vid 與試播查找；
//     同一 clip 重複出現（同句台詞掛在多個類別；102 句只有 83 個唯一主語音）第 2 次起加 @2、@3… ⇒ 每列 id 唯一
//   · speaker／variant／cond／cat 供面板三個小標籤；folder／name／voices 供試播走 wpPlayClip
//   · 主要語音＝實際台詞的 clip（多語音句排除 *_default_tts 提示音；沒有則取第一個）
function wpInfoLines(lobbyKey) {
  // 快取（掛在函式物件上，不新增模組變數）：面板逐列 refreshPreviewButtons／previewGroupFor 會重複查同一廳。
  // 語言（langMode／voiceLang）會影響 wpLineText 的文字，一併入 key。
  const c = wpInfoLines._cache;
  if (c && c.key === lobbyKey && c.data === WP_DATA && c.lang === langMode && c.voice === voiceLang) return c.lines;
  const out = [];
  if (!WP_DATA || !workpageFor(lobbyKey)) return out;
  const variants = [['day', 'dialogs'], ['night', 'dialogsNight']];
  const conds = ['enter', 'idle', 'exit'];
  let no = 0;
  const idSeen = new Map();   // 主語音 → 已出現次數
  for (const [variant, key] of variants) {
    const tbl = WP_DATA[key];
    if (!tbl) continue;
    for (const cat of Object.keys(tbl)) {
      const d = tbl[cat];
      if (!d) continue;
      for (const cond of conds) {
        const raw = Array.isArray(d[cond]) ? d[cond] : [];
        const rows = [];
        if (cond === 'idle') {
          for (const g of raw) { if (Array.isArray(g)) rows.push(...g); else if (g) rows.push(g); }
        } else {
          for (const ln of raw) if (ln) rows.push(ln);
        }
        rows.forEach((line, i) => {
          const voices = (Array.isArray(line.voices) ? line.voices : [])
            .filter(v => v && v.folder && v.name)
            .map(v => ({ folder: v.folder, name: v.name }));
          const main = voices.find(v => !/_default_tts$/.test(String(v.name))) || voices[0] || null;
          const base = main ? `${main.folder}/${main.name}` : `workpage/${variant}/${cat}/${cond}/${i}`;
          // 同一句台詞掛在多個類別 ⇒ 主語音相同。面板以 id 當 data-vid，talkLineEl／wpInfoLineFor 都以 id 查列：
          // id 不唯一時，第 2／3 個出現的列播放時 .playing 高亮會落在第一個同名列（號碼不同）。首次維持裸 clip 路徑。
          const seen = idSeen.get(base) || 0;
          idSeen.set(base, seen + 1);
          const id = seen ? `${base}@${seen + 1}` : base;
          out.push({
            id, no: ++no, text: wpLineText(line),
            speaker: line.speaker || '', variant, cond, cat: String(cat),
            folder: main ? main.folder : null, name: main ? main.name : null, voices,
          });
        });
      }
    }
  }
  wpInfoLines._cache = { key: lobbyKey, data: WP_DATA, lang: langMode, voice: voiceLang, lines: out };
  return out;
}
function wpInfoLineFor(lobbyKey, id) {
  if (!workpageFor(lobbyKey) || !id) return null;
  return wpInfoLines(lobbyKey).find(l => l.id === id) || null;
}
// 工作頁列試播：依該列 voices 逐段走 wpPlayClip（KR 缺檔退 JP 在 wpPlayClip 內）；無語音列直接結束。
// onAudio(audio)：每段開播時收到該段的 audio（wpPlayClip 在 Promise executor 內同步把新 audio 放進 wpAudios，
// 呼叫後立刻差集即得），呼叫端據以更新 preview.audio／進度條。
function previewPlayWpLine(p, ln, onAudio) {
  return (async () => {
    const vs = (Array.isArray(ln.voices) && ln.voices.length)
      ? ln.voices
      : (ln.folder && ln.name ? [{ folder: ln.folder, name: ln.name }] : []);
    for (const v of vs) {
      if (preview !== p) return;
      const before = new Set(wpAudios);
      const pr = wpPlayClip(v.folder, v.name, wpTok, ln.speaker);
      for (const a of wpAudios) if (!before.has(a)) onAudio?.(a);
      await pr;
    }
  })();
}
// 面板試播開始時結束進行中的工作頁對話：兩路 wpPlayClip 共用 wpAudios，不停掉會兩路重疊，而試播結束的
// stopPreview→wpStopAudio 又會把對話音掐成無聲（對話 coroutine 繼續跑氣泡）。作廢語意同 wpNavEnd
// （++wpDialogSeq 讓 wpPlayDialog 在下一個 live() 檢查退出），停音同 wpPlayDialog 開頭。
function wpCancelDialogForPreview() {
  if (!wpDialogBusy) return;
  ++wpDialogSeq;
  wpStopAudio();
  wpWakeAll();
  wpDialogBusy = false;
  try { hideChat(); } catch {}
}
// 面板小標籤文字：speaker 優先取既有資料（arona_workpage.json 的 speakers：jp/tw/en/kr；cn 退 tw），
// 取不到才用 ui_i18n 的 info.speakerArona／info.speakerPlana。
function infoSpeakerLabel(sp) {
  const rec = WP_DATA && WP_DATA.speakers && WP_DATA.speakers[sp];
  if (rec) {
    const l = (langMode === 'cn') ? 'tw' : langMode;
    const nm = rec[l] || rec.tw || rec.jp || rec.en || rec.kr;
    if (nm) return nm;
  }
  if (sp === 'Arona') return t('info.speakerArona');
  if (sp === 'Plana') return t('info.speakerPlana');
  return '';
}
// 工作頁列的三個小標籤：speaker／變體（日・夜）／狀態（進場・閒置・退場）。非工作頁列回 []。
function infoWorkpageTags(ln) {
  if (!ln || !ln.variant) return [];
  const sp = infoSpeakerLabel(ln.speaker);
  const va = (ln.variant === 'night') ? t('info.tagNight') : t('info.tagDay');
  const cd = (ln.cond === 'enter') ? t('info.tagEnter') : ((ln.cond === 'exit') ? t('info.tagExit') : t('info.tagIdle'));
  return [sp, va, cd].filter(Boolean);
}
