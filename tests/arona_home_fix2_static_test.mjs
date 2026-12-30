// arona_home_fix2_static_test.mjs — 2026-12-30 U1/U2/U3 修正的純 Node 靜態探針（不開 Electron）。
//   node tests/arona_home_fix2_static_test.mjs
//
// 直接抽 renderer/app.js 的實作原文在 vm 內跑（與 probe_wplip_guard.mjs 同手法）：
//  U1 嘴形 attachment：wpLipAttachmentName(pattern, shape) 形狀變化時 slot attachment 必須
//     跟著換成 Mouse_01..06／Mouth_01..06，不是只停在初始值。
//  U2 非站立嘴形撤回（2026-12-30）：只在 Stand 狀態（wpStandee 可見）啓動嘴形；非 Stand 狀態
//     （PotActor／PlanaPotActor：場景骨架 spine 的 A_03_Mouth／G_00_Mouse／G_01_Mouse）播放台詞
//     不啓動嘴形、場景骨架嘴形附件維持 idle 不動（遊戲：SpineSceneActor.PlayDialog 0x3141d54
//     spineCharacter=null → TryPlayLipsync 0x357fe50→0x357ff28 回 false）；說話者與立繪角色核對
//     保留（speaker ≠ wpState.characterId 不驅動）；非 Stand 場景骨架嘴形程式已移除。
//  U3 導覽面板：同項 toggle 收合或切換面板時，導覽台詞立即結束、wpDialogBusy 立即解除、
//     兩個計時器都 clearTimeout 並從 wpFxTimers 移除；不會在 2200ms 後再動作。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(import.meta.dirname, '..');
const APP = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const LIPSYNC = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/arona_lipsync.json'), 'utf8'));
const NAV = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/arona_nav_lines.json'), 'utf8'));

let pass = 0, fail = 0;
const check = (cond, msg) => { if (cond) { pass++; console.log('  OK   ' + msg); } else { fail++; console.log('  FAIL ' + msg); } };

// ── 抽取 app.js 原文 ─────────────────────────────────────────────────────────
function sliceBetween(src, a, b) {
  const i = src.indexOf(a), j = src.indexOf(b, i);
  if (i < 0 || j < 0) throw new Error(`抽取失敗：${a} / ${b}`);
  return src.slice(i, j);
}
const LIP_SRC = sliceBetween(APP, 'let wpLip = null;   // { clip, items, skel',
  '// 泡泡框顯示一句（位置／貼圖／padding／字級／字色／對齊／mFlip 全由 prefab box 驅動）');
const isStandM = APP.match(/function wpIsStand\(state\) \{[\s\S]*?\n\}/);
if (!isStandM) throw new Error('找不到 wpIsStand');
const WP_IS_STAND_SRC = isStandM[0];
// 2026-12-30：非 Stand／說話者核對／探針輔助函式移到檔尾（避免推高 gcl_row_probes 行號漂移）
const LIP_HELPER_SRC = APP.slice(APP.indexOf('// ---- 說話口型輔助'), APP.indexOf('function wpLipProbe()'))
  + APP.slice(APP.indexOf('function wpLipProbe()'));
const NAV_SRC = sliceBetween(APP, 'function wpNavOpenKey() {', '// 進廳（playStart／memoryLobbySkip 呼叫）');
const NAV_HELPER_SRC = APP.slice(APP.indexOf('function wpNavClearTimers()'));

// ── mock 骨架 ────────────────────────────────────────────────────────────────
function makeSkeleton({ slots, skin, refScale = 100, idleReset = false }) {
  const data = {
    referenceScale: refScale,
    defaultSkin: { attachments: skin || {} },
    findAnimation: () => null,
  };
  const list = slots.map((s, i) => {
    const index = s.index != null ? s.index : i;
    const slot = {
      data: { name: s.name, index },
      bone: { worldX: s.worldX || 0, worldY: s.worldY || 0 },
      attachment: s.attachment ? { name: s.attachment } : null,
      _idleName: s.attachment || null,
      getAttachment() { return this.attachment; },
      setAttachment(a) { this.attachment = a; },
    };
    return slot;
  });
  const byName = new Map(list.map((s) => [s.data.name, s]));
  return {
    skeleton: {
      data,
      slots: list,
      getAttachmentByName(slotName, attName) {
        const sl = byName.get(slotName);
        if (!sl) return null;
        const atts = data.defaultSkin.attachments[sl.data.index] || {};
        return Object.prototype.hasOwnProperty.call(atts, attName) ? { name: attName } : null;
      },
    },
    updates: 0,
    update() {
      this.updates++;
      // 模擬 Spine 4.2 AttachmentTimeline.apply：每次 spine.update 都依目前時間把嘴形寫回 idle
      // 附件（scene 的 Idle_03/Idle_04 都有 slot_attachment timeline）——wpLipTick 若在設定後再
      // update(0)，會立刻被還原（2026-12-30 Electron 3d 失敗的根因）。
      if (idleReset) for (const sl of list) if (sl._idleName) sl.attachment = { name: sl._idleName };
    },
  };
}
const attObj = (names) => Object.fromEntries(names.map((n) => [n, { name: n }]));

function makeLipCtx({ wpState, wpStandee, spine }) {
  const log = [];
  const ctx = {
    WP_LIPSYNC: LIPSYNC,
    wpState, wpStandee, spine,
    wpTok: 1,
    wpNote: (tag, extra) => log.push({ tag, ...(extra || {}) }),
    console,
  };
  vm.createContext(ctx);
  vm.runInContext(WP_IS_STAND_SRC + '\n' + LIP_SRC + '\n' + LIP_HELPER_SRC + '\nthis.__lip = { start: wpLipStart, tick: wpLipTick, stop: wpLipStop, name: wpLipAttachmentName, speakerCharId: wpLipSpeakerCharId, probe: wpLipProbe, get: () => wpLip, set: (v) => { wpLip = v; } };', ctx);
  return { ctx, api: ctx.__lip, log };
}

// ── U1：Stand 立繪 shape 變化 → attachment 真的換 ─────────────────────────────
{
  const standee = makeSkeleton({
    slots: [{ name: 'Mouse_01', attachment: 'Mouse_01', worldX: 0 }],
    skin: { 0: attObj(['Mouse_01', 'Mouse_02', 'Mouse_03', 'Mouse_04', 'Mouse_05', 'Mouse_06']) },
  });
  standee.visible = true;
  const standState = { name: 'Stand', go: 'StandActor', category: 12, isIdle: false, characterId: 9009000, pos: [-3.77, 12.12] };
  const { api } = makeLipCtx({ wpState: standState, wpStandee: standee, spine: null });
  const clip = 'arona_work_in_1';
  const audio = { currentTime: 0 };
  api.start({ __wpLipClip: clip, __wpLipSpeaker: 'Arona' }, audio, 1);
  const L = api.get();
  check(!!L && L.slot.data.name === 'Mouse_01' && L.pattern === 'Mouse_' && api.probe().skel === 'standee',
    'U1 wpLipStart 綁定 Stand 立繪嘴形 slot Mouse_01（pattern=Mouse_）');
  // 逐 items 取中點時間 tick；期望 attachment = wpLipAttachmentName('Mouse_', shape)
  const seen = new Map();
  let allMatch = true;
  for (const it of LIPSYNC.voices[clip].items) {
    audio.currentTime = (it.begin + it.end) / 200;
    api.tick();
    const cur = standee.skeleton.slots[0].getAttachment();
    const exp = api.name('Mouse_', it.shape);
    if (!cur || cur.name !== exp) allMatch = false;
    seen.set(it.shape, cur && cur.name);
  }
  check(allMatch && seen.size >= 3 && [...seen.entries()].every(([s, a]) => a === api.name('Mouse_', s)),
    `U1 Stand 嘴形隨 shape 切換（${seen.size} 種形狀；ex: 1→${seen.get(1)}、5→${seen.get(5)}、4→${seen.get(4)}）`);
  check(seen.get(5) === 'Mouse_05' && seen.get(4) === 'Mouse_04' && seen.get(1) === 'Mouse_01',
    'U1 shape→attachment 對應：1→Mouse_01、4→Mouse_04、5→Mouse_05（非停在初始 Mouse_01）');
  check(api.name('Mouse_', 3) === 'Mouse_03', 'U1 wpLipAttachmentName(pattern, shape)＝pattern＋兩位數 shape');
  // 句子結束還原
  audio.currentTime = 99;
  api.tick();
  check(standee.skeleton.slots[0].getAttachment().name === 'Mouse_01' && api.get() && api.get().last == null,
    'U1 語音超出 items 範圍 → 還原待機嘴形 Mouse_01');
  api.stop(1);
  check(api.get() === null && standee.skeleton.slots[0].getAttachment().name === 'Mouse_01',
    'U1 wpLipStop → wpLip 清空、attachment 還原 Mouse_01');
}

// ── U2：非 Stand 狀態不啓動嘴形（撤回為非 Stand 加上的場景骨架嘴形；保留說話者核對）─────
{
  // 註冊時序不變：wpLipTick 仍由 ticker（LOW+1）驅動（Stand 立繪用）。
  const tickerOk = APP.includes('app.ticker.add(() => { wpLipTick(); }, null, UPDATE_PRIORITY.LOW + 1);');
  const mainTickerHasLip = /tickLobbySoundKeys\(\);\s*wpLipTick\(\);/.test(APP);
  check(tickerOk && !mainTickerHasLip,
    'U2 wpLipTick 註冊在 Spine autoUpdate（NORMAL）之後、render（LOW）之前的 UPDATE_PRIORITY.LOW + 1，不在主 ticker callback 內');
  // 為非 Stand 加上的場景骨架嘴形程式已移除；說話者映射 wpLipSpeakerCharId 保留給 Stand 核對。
  check(!/function wpLipFindSceneSlot\b/.test(APP) && !/function wpLipSceneShapeMap\b/.test(APP)
    && !/shapeMap/.test(LIP_SRC) && !/sceneMouths\s*=\s*wpLip/.test(LIP_SRC)
    && /function wpLipSpeakerCharId\b/.test(APP),
    'U2 非 Stand 場景骨架嘴形程式（wpLipFindSceneSlot／wpLipSceneShapeMap／shapeMap）已從 app.js 移除，wpLipSpeakerCharId 保留');
  check(/if \(!wpIsStand\(wpState\)\) return;/.test(LIP_SRC) && /if \(speakerCharId !== wpState\.characterId\) return;/.test(LIP_SRC),
    'U2 wpLipStart 先要求 wpIsStand(wpState)（只在站立立繪啓動），並保留 speakerCharId === wpState.characterId 核對');
}

{
  // 日間 PotActor（類別 78，Idle_03）：場景骨架 A_03_Mouth 維持 A_03_Mouth_01。
  // wpStandee 故意設為 visible（站立立繪存在）：攔下嘴形的必須是「非 Stand」守衛本身。
  const dayScene = makeSkeleton({
    slots: [
      { index: 0, name: 'A_02_Emotion_01_Mouse', attachment: null, worldX: -500 },
      { index: 1, name: 'A_03_Mouth', attachment: 'A_03_Mouth_01', worldX: -1027.6 },
    ],
    skin: {
      0: attObj(['A_02_Emotion_01_Mouse', 'A_02_Emotion_02_Mouse_01', 'A_02_Emotion_02_Mouse_02']),
      1: attObj(['A_03_Mouth_01', 'A_03_Mouth_02', 'A_03_Mouse_03', 'A_03_Mouth_04', 'A_03_Mouth_05']),
    },
    idleReset: true,
  });
  const standee = makeSkeleton({
    slots: [{ name: 'Mouse_01', attachment: 'Mouse_01', worldX: 0 }],
    skin: { 0: attObj(['Mouse_01', 'Mouse_02', 'Mouse_03', 'Mouse_04', 'Mouse_05', 'Mouse_06']) },
  });
  standee.visible = true;
  const dayPot = { name: 'Sit', go: 'PotActor', category: 78, isIdle: true, characterId: 9009000,
    pos: [-10.57, 11.3], idleTracks: [{ track: 1, anim: 'Idle_03', loop: true }] };
  const { api } = makeLipCtx({ wpState: dayPot, wpStandee: standee, spine: dayScene });
  const audio = { currentTime: 0 };
  const clip = 'arona_work_watering_in_1';
  api.start({ __wpLipClip: clip, __wpLipSpeaker: 'Arona' }, audio, 1);
  check(api.get() === null && api.probe().clip === null && api.probe().skel === null,
    'U2 日間非 Stand（PotActor/78）播放有唇形資料的台詞：不啓動嘴形（wpLip=null；即使 wpStandee 仍 visible）');
  let dayChanged = 0;
  for (const it of LIPSYNC.voices[clip].items) {
    audio.currentTime = (it.begin + it.end) / 200;
    api.tick();
    const cur = dayScene.skeleton.slots[1].getAttachment();
    if (!cur || cur.name !== 'A_03_Mouth_01') dayChanged++;
  }
  check(dayChanged === 0,
    `U2 日間非 Stand 台詞期間場景骨架 A_03_Mouth 維持 A_03_Mouth_01（${LIPSYNC.voices[clip].items.length} 個時間點全未改動）`);
  check(api.probe().stateGo === 'PotActor'
    && JSON.stringify(api.probe().sceneMouths) === JSON.stringify([{ slot: 'A_03_Mouth', attachment: 'A_03_Mouth_01' }]),
    'U2 wpLipProbe 回報 stateGo=PotActor 與場景骨架嘴形現值 sceneMouths=[A_03_Mouth=A_03_Mouth_01]');
  api.stop(1);
  check(dayScene.skeleton.slots[1].getAttachment().name === 'A_03_Mouth_01'
        && standee.skeleton.slots[0].getAttachment().name === 'Mouse_01',
    'U2 wpLipStop：場景骨架與立繪嘴形都維持待機附件');
}

{
  // 夜間 PlanaPotActor（類別 79，Idle_04）coexist 兩個嘴形 slot：G_00_Mouse（彩奈）、
  // G_01_Mouse（普拉娜）——不論 speaker 是 Arona 還是 Plana 都不啓動嘴形、附件維持 _01。
  const nightScene = makeSkeleton({
    slots: [
      { index: 0, name: 'G_00_Mouse', attachment: 'G_00_Mouse_01', worldX: -756.5 },
      { index: 1, name: 'G_01_Mouse', attachment: 'G_01_Mouse_01', worldX: -951.4 },
    ],
    skin: {
      0: attObj(['G_00_Mouse_01', 'G_00_Mouse_02']),
      1: attObj(['G_01_Mouse_01', 'G_01_Mouse_02']),
    },
    idleReset: true,
  });
  const nightPot = { name: 'PlanaSit', go: 'PlanaPotActor', category: 79, isIdle: true, characterId: 9009005,
    pos: [-9.2, 11.92], idleTracks: [{ track: 1, anim: 'Idle_04', loop: true }] };
  const { api } = makeLipCtx({ wpState: nightPot, wpStandee: null, spine: nightScene });
  const audio = { currentTime: 0 };
  for (const [clip, spk] of [['arona_work_watchpot_in_1', 'Arona'], ['np0035_work_watchpot_talk_1', 'Plana']]) {
    api.start({ __wpLipClip: clip, __wpLipSpeaker: spk }, audio, 1);
    let changed = 0;
    for (const it of LIPSYNC.voices[clip].items) {
      audio.currentTime = (it.begin + it.end) / 200;
      api.tick();
      if (nightScene.skeleton.slots[0].getAttachment().name !== 'G_00_Mouse_01'
          || nightScene.skeleton.slots[1].getAttachment().name !== 'G_01_Mouse_01') changed++;
    }
    check(api.get() === null && changed === 0,
      `U2 夜間非 Stand（PlanaPotActor/79，speaker=${spk}）：不啓動嘴形，G_00_Mouse／G_01_Mouse 維持 _01 不被改動`);
  }
  check(JSON.stringify(api.probe().sceneMouths) === JSON.stringify([
    { slot: 'G_00_Mouse', attachment: 'G_00_Mouse_01' },
    { slot: 'G_01_Mouse', attachment: 'G_01_Mouse_01' }]),
    'U2 wpLipProbe 回報夜間場景骨架兩個嘴形 slot 現值（皆 _01）');
  api.stop(1);
}

{
  // Stand：說話者與立繪角色核對保留——wpState.characterId=9009000（日 彩奈）而台詞 speaker=Plana → 不驅動。
  const standee = makeSkeleton({
    slots: [{ name: 'Mouse_01', attachment: 'Mouse_01', worldX: 0 }],
    skin: { 0: attObj(['Mouse_01', 'Mouse_02', 'Mouse_03', 'Mouse_04', 'Mouse_05', 'Mouse_06']) },
  });
  standee.visible = true;
  const standState = { name: 'Stand', go: 'StandActor', category: 12, isIdle: false, characterId: 9009000, pos: [-3.77, 12.12] };
  const { api } = makeLipCtx({ wpState: standState, wpStandee: standee, spine: null });
  const audio = { currentTime: 0 };
  api.start({ __wpLipClip: 'np0035_work_in_1_1', __wpLipSpeaker: 'Plana' }, audio, 1);
  check(api.get() === null && standee.skeleton.slots[0].getAttachment().name === 'Mouse_01',
    'U2 Stand：說話者（Plana）≠ 立繪角色（wpState.characterId=9009000 彩奈）→ 不啓動嘴形');
  standee.visible = false;
  api.start({ __wpLipClip: 'arona_work_in_1', __wpLipSpeaker: 'Arona' }, audio, 1);
  check(api.get() === null && standee.skeleton.slots[0].getAttachment().name === 'Mouse_01',
    'U2 Stand：wpStandee 不可見 → 不啓動嘴形');
  standee.visible = true;
  api.start({ __wpLipClip: 'arona_work_in_1', __wpLipSpeaker: 'Arona' }, audio, 1);
  check(!!api.get() && api.get().slot.data.name === 'Mouse_01' && api.probe().skel === 'standee',
    'U2 Stand：說話者＝立繪角色（Arona=9009000）且 wpStandee 可見 → 照常啓動嘴形（U1 行為不變）');
  api.stop(1);
}

// ── U3：導覽收合／切換 → 立即結束台詞、解除 wpDialogBusy、清計時器 ─────────────
{
  let now = 0, nextId = 1;
  const timers = new Map();
  const setTimeoutFake = (fn, ms) => { const id = nextId++; timers.set(id, { at: now + ms, fn }); return id; };
  const clearTimeoutFake = (id) => { timers.delete(id); };
  const advance = (ms) => {
    now += ms;
    for (;;) {
      const due = [...timers.entries()].filter(([, t]) => t.at <= now).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      timers.delete(due[0]);
      due[1].fn();
    }
  };
  const mkClassList = (el) => ({
    _s: new Set(),
    contains(c) { return this._s.has(c); },
    add(c) { this._s.add(c); if (el) el._open = true; },
    remove(c) { this._s.delete(c); if (el) el._open = false; },
    toggle(c, on) { if (on) this.add(c); else this.remove(c); },
  });
  const els = {};
  const mkEl = (id) => { const e = { id, dataset: {}, style: {}, classList: null, textContent: '' }; e.classList = mkClassList(e); els[id] = e; return e; };
  const sidePanel = mkEl('sidePanel'), rankPanel = mkEl('rankPanel'), exportPanel = mkEl('exportPanel'), settingsPanel = mkEl('settingsPanel');
  const chatDialog = mkEl('chatDialog'), chatText = mkEl('chatText'), chatName = mkEl('chatName'), chatBubble = mkEl('chatBubble');
  const calls = [];
  const fxTimers = new Set();
  const notes = [];
  let hidden = 0, shown = 0;
  const ctx = {
    setTimeout: setTimeoutFake, clearTimeout: clearTimeoutFake,
    sidePanel, rankPanel, exportPanel, chatDialog, chatText, chatName, chatBubble,
    document: { getElementById: (id) => els[id] || null },
    WP_NAV_LINES: NAV.lines, uiLang: 'tw',
    exporting: false, animActive: false,
    wpActive: () => true,
    wpState: { name: 'Stand', go: 'StandActor', category: 12, isIdle: false, characterId: 9009000, boxes: null },
    wpIsStand: () => true,
    wpSetState: () => {}, wpFindState: () => null,
    wpStopAudio: () => {}, wpWakeAll: () => {},
    wpNote: (tag, extra) => notes.push({ tag, ...(extra || {}) }),
    wpSpeakerName: () => '彩奈',
    wpNguiAlign: () => 'left',
    showChat: (n, t) => { shown++; chatDialog.classList.add('show'); chatText.textContent = t; },
    hideChat: () => { hidden++; chatDialog.classList.remove('show'); },
    wpFxTimers: fxTimers,
    wpTok: 1, wpDialogSeq: 0, wpDialogBusy: false,
    wpNavSayPanel: null, wpNavTimer: null, wpNavHoldTimer: null,
    toggleSidebar: (on) => { calls.push(['side', on]); sidePanel.classList.toggle('open', on); },
    toggleRankPanel: (on) => { calls.push(['rank', on]); rankPanel.classList.toggle('open', on); },
    closeExportPanel: () => { calls.push(['export', false]); exportPanel.classList.remove('open'); },
    openExportPanel: () => { calls.push(['export', true]); exportPanel.classList.add('open'); },
    toggleSettingsPanel: (on) => { calls.push(['settings', on]); settingsPanel.classList.toggle('open', on); },
    switchSettingsTab: () => {},
    console,
  };
  vm.createContext(ctx);
  vm.runInContext(NAV_SRC + '\n' + NAV_HELPER_SRC + '\nthis.__nav = { say: wpNavSay, end: wpNavEnd, clear: wpNavClearTimers };', ctx);
  const api = ctx.__nav;
  const state = () => ({
    busy: ctx.wpDialogBusy, bubble: chatDialog.classList.contains('show'),
    side: sidePanel.classList.contains('open'), rank: rankPanel.classList.contains('open'),
    timers: timers.size, fxTimers: fxTimers.size,
  });

  // 1) 同項 toggle 收合：350ms 面板開 → 立刻再點同項 → 立即解鎖＋清計時器
  api.say('duty');
  let st = state();
  check(st.busy === true && st.bubble === true && st.timers === 2 && st.fxTimers === 2,
    'U3 wpNavSay(duty)：顯示導覽泡泡、wpDialogBusy=true、2 個計時器登錄 wpFxTimers');
  advance(350);
  st = state();
  check(st.side === true && st.busy === true && st.timers === 1 && st.fxTimers === 1,
    'U3 350ms 後 #sidePanel 開啟；泡泡仍在（wpDialogBusy 尚 true、剩 holdTimer）');
  api.say('duty');   // 同項 toggle → 收合
  st = state();
  check(st.side === false && st.busy === false && st.bubble === false && st.timers === 0 && st.fxTimers === 0,
    'U3 立刻收合：wpDialogBusy 立即 false、泡泡收、計時器 0、wpFxTimers 0（不用等 2200ms）');
  const hiddenAfterClose = hidden;
  advance(4000);
  st = state();
  check(st.busy === false && st.bubble === false && st.side === false && st.timers === 0 && hidden === hiddenAfterClose,
    'U3 收合後 4s：孤兒計時器沒有再觸發、泡泡沒重開、面板沒重開');

  // 2) 切換面板（350ms 前）：舊 navTimer 清除、只開新面板
  api.say('duty');
  advance(100);
  api.say('rank');
  st = state();
  check(st.timers === 2 && st.fxTimers === 2, 'U3 100ms 時切換（duty→rank）：舊計時器清除、只留新導覽的 2 個計時器');
  advance(250);   // t=350：原 duty 排程時間已過（rank 的排程在 t=100+350=450，尚未到）
  st = state();
  check(st.rank === false && st.side === false && st.busy === true && st.timers === 2,
    'U3 切換後 t=350：舊 duty 排程（t=350）已被清掉、沒有被打開；rank 仍在等自己的 350ms');
  advance(100);   // t=450
  st = state();
  check(st.rank === true && st.side === false && st.busy === true,
    'U3 切換後 350ms（t=450）：只開 #rankPanel、新導覽台詞仍顯示');
  advance(1750);  // t=2200（自 rank 起算 t=100 → 2100ms < 2200ms）→ 尚未到 hold
  st = state();
  check(st.busy === true, 'U3 切換後新導覽台詞未到 2200ms 前仍鎖定（wpDialogBusy=true）');
  advance(200);   // 超過 2200ms
  st = state();
  check(st.busy === false && st.bubble === false && st.timers === 0 && st.fxTimers === 0,
    'U3 新導覽台詞 2200ms 到時自動收泡泡＋解鎖＋清計時器');

  // 3) 面板開著時切換（duty→rank）：先結束 duty 台詞、再開 rank
  api.say('duty');
  advance(350);
  check(state().side === true && state().busy === true, 'U3 前置：duty 面板已開、台詞進行中');
  api.say('rank');
  st = state();
  check(st.side === false && st.rank === false && st.busy === true && st.timers === 2 && st.fxTimers === 2,
    'U3 面板開著時切換 duty→rank：舊面板立即關、新面板在 350ms 排程、新台詞鎖定中');
  advance(350);
  check(state().rank === true, 'U3 切換後 350ms：#rankPanel 開啟');
  advance(2200);
  check(state().busy === false && state().timers === 0 && state().fxTimers === 0, 'U3 切換台詞結束後解鎖並清乾淨');
}

console.log(`arona_home_fix2_static_test: ${pass} pass / ${fail} fail`);
process.exit(fail ? 1 : 0);
