// arona_info_lines_test.mjs — 資訊面板（#infoPanel）工作頁（Arona_home）台詞列＋試播路由的純 Node 迴歸探針。
//   node tests/arona_info_lines_test.mjs
//
// 對象（全部以 new Function 擷取 renderer/app.js 原文，不重寫等價模擬）：
//   · lobbyLinesFor → wpInfoLines：Arona_home 列出 assets/data/arona_workpage.json 的 102 句
//     （日 64＋夜 38；類別照 JSON 鍵序；每類別 enter→idle→exit；idle 群組逐組攤平照 JSON 序）。
//     WP_DATA 讀真實資料檔；workpageFor 以 stub 餵入（只認 Arona_home）。
//   · 一般廳零差：Hanako_home 合成 fixture（SCHEDULE／VOICE_INDEX／subtitlePick），
//     比對「改前 lobbyLinesFor（git show HEAD:renderer/app.js 擷取）」與「改後」輸出逐位相同。
//   · 試播路由：工作頁列 → previewFireLine → previewPlayWpLine → wpPlayClip（folder/name/speaker 取自該列）；
//     一般廳列 → playVoice。原始碼守衛＋stub 攔截呼叫都驗。
//   · 標籤 i18n：新 key 五語齊全非空；標籤程式碼無寫死字面（CJK／i18n 值）。
//   · 突變：拿掉工作頁 fallback／排序改 reverse／試播改回 playVoice → 對應守衛必須紅。
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const APP = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const HTML = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const WP = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/arona_workpage.json'), 'utf8'));
const I18N = JSON.parse(fs.readFileSync(path.join(root, 'assets/ui/ui_i18n.json'), 'utf8'));

let pass = 0, fail = 0;
const check = (cond, msg) => { if (cond) { pass++; console.log('  OK   ' + msg); } else { fail++; console.log('  FAIL ' + msg); } };

// ── 擷取 app.js 原文函式 ─────────────────────────────────────────────────────
function extractFn(src, name) {
  const m = src.match(new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`));
  return m ? m[0] : null;
}
const need = (src, name) => {
  const s = extractFn(src, name);
  assert.ok(s, `抽取失敗：function ${name}`);
  return s;
};

const STUB_WORKPAGE = (k) => (k === 'Arona_home' ? { bgAnim: 'Idle_background_00', cameraY: 962 } : null);

// lobbyLinesFor 評估器：SCHEDULE／VOICE_INDEX／subtitlePick／WP_DATA／workpageFor／langMode／voiceLang 全由外部餵入。
function buildLobbyLines(src, opts = {}) {
  const {
    schedule = null, voiceIndex = {}, subtitlePick = () => null, wpData = WP,
    workpageFor = STUB_WORKPAGE, langMode = 'tw', voiceLang = 'jp',
  } = opts;
  const body = [
    extractFn(src, 'wpLineLang'),
    extractFn(src, 'wpLineText'),
    extractFn(src, 'wpInfoLines'),
    extractFn(src, 'lobbyLinesFor'),
  ].filter(Boolean).join('\n');
  const fn = new Function('SCHEDULE', 'VOICE_INDEX', 'subtitlePick', 'WP_DATA', 'workpageFor', 'langMode', 'voiceLang',
    `${body}\nreturn lobbyLinesFor;`);
  return (lobbyKey) => fn(schedule, voiceIndex, subtitlePick, wpData, workpageFor, langMode, voiceLang)(lobbyKey);
}

// ── 由 JSON 獨立重算期望序列（不呼叫受測程式）─────────────────────────────────
const VARIANTS = [['day', 'dialogs'], ['night', 'dialogsNight']];
const CONDS = ['enter', 'idle', 'exit'];
function expectedRows(wp) {
  const out = [];
  for (const [variant, key] of VARIANTS) {
    const tbl = wp[key];
    for (const cat of Object.keys(tbl)) {
      for (const cond of CONDS) {
        const raw = (tbl[cat] && tbl[cat][cond]) || [];
        const lines = cond === 'idle' ? raw.flat() : raw;
        for (const ln of lines) out.push({ variant, cat, cond, ln });
      }
    }
  }
  return out;
}
const twText = (ln) => String(ln.tw || ln.jp || ln.kr || '').replace(/\[USERNAME\]\s*/g, '');

// ── 1. Arona_home：102 列、分佈、文字、id、no ────────────────────────────────
const rows = buildLobbyLines(APP)('Arona_home');
const cnt = (arr, fn) => arr.reduce((m, x) => { const k = fn(x); m[k] = (m[k] || 0) + 1; return m; }, {});
const byVariant = cnt(rows, (r) => r.variant);
const byCondDay = cnt(rows.filter((r) => r.variant === 'day'), (r) => r.cond);
const byCondNight = cnt(rows.filter((r) => r.variant === 'night'), (r) => r.cond);
const bySpeaker = cnt(rows, (r) => r.speaker);

check(rows.length === 102, `Arona_home → 102 列（實得 ${rows.length}）`);
check(byVariant.day === 64 && byVariant.night === 38, `日 64／夜 38（實得 日 ${byVariant.day}／夜 ${byVariant.night}）`);
check(byCondDay.enter === 18 && byCondDay.idle === 31 && byCondDay.exit === 15,
  `日：enter 18／idle 31／exit 15（實得 ${byCondDay.enter}／${byCondDay.idle}／${byCondDay.exit}）`);
check(byCondNight.enter === 16 && byCondNight.idle === 16 && byCondNight.exit === 6,
  `夜：enter 16／idle 16／exit 6（實得 ${byCondNight.enter}／${byCondNight.idle}／${byCondNight.exit}）`);
check(bySpeaker.Arona === 65 && bySpeaker.Plana === 37,
  `speaker Arona 65／Plana 37（實得 ${bySpeaker.Arona}／${bySpeaker.Plana}）`);

const exp = expectedRows(WP);
check(rows.every((r, i) => typeof r.text === 'string' && r.text.trim().length > 0 && r.text === twText(exp[i].ln)),
  '每列 text 非空且＝該句 tw（[USERNAME] 已去除；wpLineText 同源）');
check(rows.every((r, i) => r.speaker === exp[i].ln.speaker && r.variant === exp[i].variant
  && r.cond === exp[i].cond && r.cat === String(exp[i].cat)),
  '每列 speaker／variant／cond／cat 與 JSON 資料逐位一致');

// id：主要語音＝實際台詞 clip（多語音句排除 *_default_tts 提示音）；無語音句用 workpage/<variant>/<cat>/<cond>/<序>；
// 同一 clip 重複出現的第 2 次起加 @n（每列唯一，見下方 uniqIds）
const playable = rows.filter((r) => r.voices.length > 0);
const voiceless = rows.filter((r) => r.voices.length === 0);
const bareId = (r) => r.id.replace(/@\d+$/, '');
check(playable.every((r) => bareId(r) === `${r.folder}/${r.name}` && /^JP_(Arona|NP0035)\/[a-z0-9_]+(@\d+)?$/.test(r.id)
  && r.folder === r.voices.find((v) => !/_default_tts$/.test(v.name))?.folder
  && r.name === r.voices.find((v) => !/_default_tts$/.test(v.name))?.name),
  `有語音列 id＝folder/name（主要語音＝非 default_tts 的台詞 clip；重複出現者加 @n）共 ${playable.length} 列`);
check(voiceless.length === 1 && voiceless[0].variant === 'day' && voiceless[0].cat === '20'
  && voiceless[0].cond === 'idle' && voiceless[0].text === '……'
  && voiceless[0].id === 'workpage/day/20/idle/1' && voiceless[0].folder === null && voiceless[0].name === null,
  `無語音列 1 句（日/20/idle「……」）id＝workpage/day/20/idle/1、folder/name＝null（實得 ${voiceless[0] && voiceless[0].id}）`);

const uniqIds = new Set(rows.map((r) => r.id));
const uniqBase = new Set(rows.map(bareId));
const suffixed = rows.filter((r) => /@\d+$/.test(r.id));
const allClips = new Set(rows.flatMap((r) => r.voices.map((v) => `${v.folder}/${v.name}`)));
const clipByFolder = cnt([...allClips], (c) => c.split('/')[0]);
// 規格寫「84 個唯一 id」；資料實測：102 列的主語音只有 83 個相異（77 個單語音相異 clip＋5 個多語音列各一主 clip
// ＋1 個無語音列）；同一句台詞掛在多個類別（11 個 clip 各被 2–3 列共用 ⇒ 19 個重複列）。84 是「全部 voices 的相異 clip 數」（46+38）。
check(uniqBase.size === 83 && suffixed.length === 19,
  `主語音相異數 83、重複出現而加 @n 的列 19（實得 ${uniqBase.size}／${suffixed.length}）`);
check(uniqIds.size === 102, `列 id 全相異 102（面板 data-vid 一列一鍵；實得 ${uniqIds.size}）`);
check(suffixed.every((r) => { const first = rows.find((x) => x.id === bareId(r)); return first && first.no < r.no
  && JSON.stringify(first.voices) === JSON.stringify(r.voices) && first.speaker === r.speaker; }),
  '@n 列的 voices／speaker 與首次出現的那列完全相同（同 clip 同說話者 ⇒ 試播音源不受加尾影響）');
check(suffixed.every((r) => r.id.endsWith('@' + rows.filter((x) => bareId(x) === bareId(r) && x.no <= r.no).length)),
  '@n 的 n＝該 clip 第 n 次出現（2、3…，照列序）');
// 面板以 id 當 data-vid，talkLineEl／wpInfoLineFor 都以 id 查列 ⇒ id 不唯一時，第 2／3 個出現的列播放時
// .playing 高亮會落在第一個同名列（號碼不同）。id 唯一後逐列自查必須命中自己。
{
  const lookup = new Function('wpInfoLines', 'workpageFor', `${need(APP, 'wpInfoLineFor')}\nreturn wpInfoLineFor;`)(
    () => rows, STUB_WORKPAGE);
  check(rows.every((r) => lookup('Arona_home', r.id) === r),
    'wpInfoLineFor(Arona_home, id)：102 列逐列以自己的 id 查找都命中該列本身（舊版 19 列會命中第一個同名列）');
  check(lookup('Hanako_home', rows[0].id) === null && lookup('Arona_home', '') === null && lookup('Arona_home', 'nope') === null,
    'wpInfoLineFor：非工作頁／空 id／未知 id 回 null');
  const mut = APP.replace('const id = seen ? `${base}@${seen + 1}` : base;', 'const id = base;');
  check(mut !== APP && new Set(buildLobbyLines(mut)('Arona_home').map((r) => r.id)).size === 83,
    '突變：拿掉 @n（id 回到裸 clip 路徑）→ 唯一 id 掉到 83 → 「全相異 102」守衛會紅');
}
check(allClips.size === 84 && clipByFolder.JP_Arona === 46 && clipByFolder.JP_NP0035 === 38,
  `所有列參照的相異 clip 84（JP_Arona 46／JP_NP0035 38；實得 ${allClips.size}＝${clipByFolder.JP_Arona}／${clipByFolder.JP_NP0035}）`);
check(rows.every((r) => r.voices.every((v) => v.folder && v.name) && r.id && r.id.length > 0),
  '每列 id 非空、voices 每項都有 folder/name');
check(rows.every((r, i) => r.no === i + 1) && rows[0].no === 1 && rows[101].no === 102,
  'no＝1..102 連號（與列序一致）');

// ── 2. 排序：日→夜 → 類別 JSON 鍵序 → enter→idle→exit → 組內 JSON 序 ──────────
function guardOrder(list) {
  if (list.length !== exp.length) return false;
  const seq = list.map((r) => `${r.variant}|${r.cat}|${r.cond}`).join(',');
  const want = exp.map((e) => `${e.variant}|${e.cat}|${e.cond}`).join(',');
  if (seq !== want) return false;
  // 日列全在夜列前
  const lastDay = list.map((r) => r.variant).lastIndexOf('day');
  const firstNight = list.map((r) => r.variant).indexOf('night');
  if (!(lastDay >= 0 && firstNight > lastDay)) return false;
  // 每變體類別順序＝JSON 鍵序
  for (const [variant, key] of VARIANTS) {
    const cats = [];
    for (const r of list) if (r.variant === variant && cats[cats.length - 1] !== r.cat) cats.push(r.cat);
    if (cats.join(',') !== Object.keys(WP[key]).join(',')) return false;
  }
  // 類別內 enter→idle→exit（空的狀態略過，如日 12 無 exit）；idle 群組內照 JSON 序
  for (const [variant, key] of VARIANTS) {
    for (const cat of Object.keys(WP[key])) {
      const sub = list.filter((r) => r.variant === variant && r.cat === cat);
      const conds = sub.map((r) => r.cond).filter((c, i, a) => i === 0 || a[i - 1] !== c);
      const wantConds = CONDS.filter((c) => (((WP[key][cat] || {})[c]) || []).length > 0);
      if (conds.join(',') !== wantConds.join(',')) return false;
      const idleRows = sub.filter((r) => r.cond === 'idle');
      const wantIdle = ((WP[key][cat] && WP[key][cat].idle) || []).flat().map(twText);
      if (idleRows.map((r) => r.text).join('\u0001') !== wantIdle.join('\u0001')) return false;
    }
  }
  return true;
}
check(guardOrder(rows), '排序：日列全在夜列前；類別＝JSON 鍵序；類別內 enter→idle→exit；idle 群組照 JSON 序');
check(rows[0].variant === 'day' && rows[0].cat === '12' && rows[0].cond === 'enter' && rows[0].text.startsWith('老師！'),
  `首列＝日/12/enter「${rows[0].text.split('\n')[0]}」`);
check(rows[32].variant === 'day' && rows[32].cat === '20' && rows[32].cond === 'idle' && rows[32].text === '……',
  '第 33 列＝日/20/idle 的「……」（無語音列）');
check(rows[63].variant === 'day' && rows[63].cat === '78' && rows[63].cond === 'exit',
  `第 64 列＝日/78/exit「${rows[63].text}」（日間最後一列）`);
check(rows[64].variant === 'night' && rows[64].cat === '12' && rows[64].cond === 'enter' && rows[64].text === '確認連線。',
  `第 65 列＝夜/12/enter「${rows[64].text}」（夜間第一列）`);

// ── 3. 一般廳零差：Hanako_home 合成 fixture，改前（git HEAD）vs 改後逐位相同 ──────
const BASELINE_LOBBY_LINES = `function lobbyLinesFor(lobbyKey) {
  const sch = SCHEDULE?.lobbies?.[lobbyKey] ?? SCHEDULE?.[lobbyKey];
  // voice_index 的 key 是 characterId（如 CH0184）；voiceFolder（JP_CH0184）僅用於 URL
  const files = (sch?.characterId && VOICE_INDEX?.[sch.characterId])
             || (sch?.voiceFolder && VOICE_INDEX?.[sch.voiceFolder.replace(/^(JP|KR)_/, '')])
             || null;
  if (!Array.isArray(files)) return [];
  const keyOf = (id) => {
    const m = id.match(/_memoriallobby_(\\d+)(?:_(\\d+))?$/);
    if (!m) return [1e9, 0];
    return [parseInt(m[1], 10), parseInt(m[2] || '0', 10)];
  };
  const out = [];
  for (const f of files) {
    const id = String(f).replace(/\\.ogg$/i, '');
    const sub = subtitlePick(id);
    if (!sub?.text) continue;                     // SFX（含序幕音效 0_N）/ 空殼條目不列
    out.push({ id, no: keyOf(id), text: sub.text });
  }
  out.sort((a, b) => a.no[0] - b.no[0] || a.no[1] - b.no[1]);
  return out;
}`;
let headLobby = null;
try {
  const headSrc = execFileSync('git', ['show', 'HEAD:renderer/app.js'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  headLobby = extractFn(headSrc, 'lobbyLinesFor');
} catch {}
const beforeLobbySrc = (headLobby && !/workpageFor|wpInfoLines/.test(headLobby)) ? headLobby : BASELINE_LOBBY_LINES;
check(beforeLobbySrc !== null && !/workpageFor|wpInfoLines/.test(beforeLobbySrc),
  headLobby && beforeLobbySrc === headLobby ? '改前 lobbyLinesFor 來源＝git show HEAD:renderer/app.js'
    : '改前 lobbyLinesFor 來源＝內嵌基線（HEAD 已含本次改動或無 git）');

const FX_SUB = {
  hanako_memoriallobby_1_1: { tw: '一之一', jp: 'いちいち' },
  hanako_memoriallobby_1_2: { tw: '一之二', jp: 'いちに' },
  hanako_memoriallobby_2_1: { tw: '二之一', jp: 'にいち' },
  hanako_memoriallobby_3_1: { tw: '三之一', jp: 'さんいち' },
  hanako_memoriallobby_3_2: { jp: 'さんに' },      // 無 tw → 退回 jp
  hanako_memoriallobby_4_1: { tw: '' },            // 空殼 → 不列
  other_memoriallobby_1_1: { tw: '其他一之一' },
};
const fxSubtitlePick = (id) => {
  const k = String(id).toLowerCase();
  if (/_memoriallobby_0_\d+$/.test(k)) return null;   // 序幕音效（同 app 的 subtitlePick）
  const s = FX_SUB[k];
  if (!s) return null;
  const text = s.tw || s.jp || null;
  return text ? { text, lang: s.tw ? 'tw' : 'jp' } : null;
};
const FX = {
  schedule: { lobbies: {
    Hanako_home: { characterId: 'Hanako', voiceFolder: 'JP_Hanako', animations: {} },
    Other_home: { voiceFolder: 'JP_Other', animations: {} },
  } },
  voiceIndex: {
    Hanako: ['hanako_memoriallobby_1_2.ogg', 'hanako_memoriallobby_1_1.ogg', 'hanako_memoriallobby_0_1.ogg',
      'hanako_memoriallobby_3_2.ogg', 'hanako_memoriallobby_2_1.ogg', 'hanako_memoriallobby_3_1.ogg',
      'hanako_memoriallobby_4_1.ogg', 'hanako_memoriallobby_9_1.ogg'],
    Other: ['other_memoriallobby_1_1.ogg'],
  },
  subtitlePick: fxSubtitlePick,
};
const beforeFn = buildLobbyLines(beforeLobbySrc, FX);
const afterFn = buildLobbyLines(APP, FX);
for (const key of ['Hanako_home', 'Other_home', 'NoSuch_home']) {
  const b = beforeFn(key), a = afterFn(key);
  check(JSON.stringify(b) === JSON.stringify(a),
    `一般廳零差 ${key}：改前＝改後（${a.length} 列）${key === 'Hanako_home' ? '：' + a.map((x) => x.id).join('／') : ''}`);
}
const hanako = afterFn('Hanako_home');
check(hanako.length === 5 && hanako[0].id === 'hanako_memoriallobby_1_1'
  && hanako.map((x) => x.text).join('|') === '一之一|一之二|二之一|三之一|さんに'
  && hanako.every((x) => Array.isArray(x.no) && Object.keys(x).join(',') === 'id,no,text'),
  'Hanako fixture 真的走過一般廳路徑：5 列（排序／SFX 跳過／空殼跳過／缺字幕跳過／jp 退回），列形狀仍為 {id,no,text}');

// ── 4. 試播路由：工作頁列 → wpPlayClip（folder/name/speaker 取自該列）；一般廳列 → playVoice ──
const fireSrc = need(APP, 'previewFireLine');
const wpLineSrc = need(APP, 'previewPlayWpLine');
check(/previewPlayWpLine\(p, wpLn[,)]/.test(fireSrc) && /playVoice\(vid\)/.test(fireSrc)
  && /wpInfoLineFor\(currentLobby, vid\)/.test(fireSrc),
  '源碼守衛：previewFireLine 有工作頁分支（previewPlayWpLine）＋一般廳分支（playVoice(vid)）');
check(/wpPlayClip\(v\.folder, v\.name, wpTok, ln\.speaker\)/.test(wpLineSrc) && !/playVoice\(/.test(wpLineSrc),
  '源碼守衛：previewPlayWpLine 走 wpPlayClip(folder, name, wpTok, speaker)，不經 playVoice');
const groupSrc = need(APP, 'previewGroupFor');
check(/wpInfoLineFor\(currentLobby, voiceId\)/.test(groupSrc) && /key: 'wp:' \+ voiceId, clip: null/.test(groupSrc),
  '源碼守衛：previewGroupFor 對工作頁列回 { key: wp:<id>, clip: null }（不進 previewClipFor）');
const stopSrc = need(APP, 'stopPreview');
check(/if \(p\.wpLine\) \{ try \{ wpStopAudio\(\); \} catch \{\} \}/.test(stopSrc),
  '源碼守衛：stopPreview 對工作頁試播呼叫 wpStopAudio（中斷 wpPlayClip 的 audio／promise）');
const playSrc = need(APP, 'playPreviewLine');
check(/const wpLine = !!wpInfoLineFor\(currentLobby, voiceId\);/.test(playSrc)
  && /if \(wpLine\) wpCancelDialogForPreview\(\);/.test(playSrc) && /timers: \[\],\s*\n\s*wpLine \};/.test(playSrc),
  '源碼守衛：playPreviewLine 的 preview 物件帶 wpLine 旗標，工作頁列先 wpCancelDialogForPreview()');

function runPreviewFire(src, { lobby, row }) {
  const log = [];
  const make = new Function('__log', '__lookup', '__lobby', `
    const currentLobby = __lobby;
    const wpAudios = new Set();
    const wpTok = 5;
    let lastVoiceAudio = null;
    let preview = null;
    function markPreviewLineEl(vid) { __log.push({ fn: 'markPreviewLineEl', vid }); }
    function wpInfoLineFor(lobbyKey, vid) { return __lookup(lobbyKey, vid); }
    function wpPlayClip(folder, name, tok, speaker) {
      __log.push({ fn: 'wpPlayClip', folder, name, tok, speaker });
      wpAudios.add({ folder, name, addEventListener() {} });
      return Promise.resolve();
    }
    function playVoice(vid) {
      __log.push({ fn: 'playVoice', vid });
      lastVoiceAudio = { vid, addEventListener() {} };
      return Promise.resolve();
    }
    ${need(src, 'previewFireLine')}
    ${need(src, 'previewPlayWpLine')}
    return { fire: previewFireLine, setPreview: (p) => { preview = p; } };
  `);
  const api = make(log, (lobbyKey, vid) => (row && row.id === vid ? row : null), lobby);
  const p = { lineEl: null, audio: null, barEl: null };
  api.setPreview(p);
  const vid = row ? row.id : 'hanako_memoriallobby_1_1';
  const done = api.fire(p, vid);
  return { log, done, p, vid };
}

async function routingChecks(src) {
  // 工作頁多語音列（日/12/enter 第 1 句：default_tts＋work_in_1）→ 逐段 wpPlayClip，folder/name/speaker 取自該列
  const multiRow = rows[0];
  const r1 = runPreviewFire(src, { lobby: 'Arona_home', row: multiRow });
  await r1.done;
  const wpCalls = r1.log.filter((e) => e.fn === 'wpPlayClip');
  const pvCalls = r1.log.filter((e) => e.fn === 'playVoice');
  const okMulti = wpCalls.length === multiRow.voices.length && multiRow.voices.length === 2
    && wpCalls.every((c, i) => c.folder === multiRow.voices[i].folder && c.name === multiRow.voices[i].name
      && c.tok === 5 && c.speaker === multiRow.speaker)
    && pvCalls.length === 0;
  const dMulti = `wpPlayClip ×${wpCalls.length}（${wpCalls.map((c) => `${c.folder}/${c.name}@${c.speaker}`).join(' → ')}）；playVoice ${pvCalls.length} 次`;

  // 工作頁單語音列
  const singleRow = rows[1];
  const r2 = runPreviewFire(src, { lobby: 'Arona_home', row: singleRow });
  await r2.done;
  const wpCalls2 = r2.log.filter((e) => e.fn === 'wpPlayClip');
  const pvCalls2 = r2.log.filter((e) => e.fn === 'playVoice');
  const okSingle = wpCalls2.length === 1 && wpCalls2[0].folder === singleRow.folder && wpCalls2[0].name === singleRow.name
    && wpCalls2[0].speaker === singleRow.speaker && pvCalls2.length === 0;
  const dSingle = `wpPlayClip(${wpCalls2[0] && wpCalls2[0].folder}/${wpCalls2[0] && wpCalls2[0].name}, tok=${wpCalls2[0] && wpCalls2[0].tok}, ${wpCalls2[0] && wpCalls2[0].speaker})；playVoice ${pvCalls2.length} 次`;

  // 工作頁無語音列：不呼叫任何播放器、promise 直接完成
  const r3 = runPreviewFire(src, { lobby: 'Arona_home', row: voiceless[0] });
  await r3.done;
  const okVoid = r3.log.filter((e) => e.fn === 'wpPlayClip' || e.fn === 'playVoice').length === 0;

  // 一般廳列：仍走 playVoice
  const r4 = runPreviewFire(src, { lobby: 'Hanako_home', row: null });
  await r4.done;
  const wpCalls4 = r4.log.filter((e) => e.fn === 'wpPlayClip');
  const pvCalls4 = r4.log.filter((e) => e.fn === 'playVoice');
  const okGeneral = pvCalls4.length === 1 && pvCalls4[0].vid === r4.vid && wpCalls4.length === 0;
  const dGeneral = `playVoice(${pvCalls4[0] && pvCalls4[0].vid})；wpPlayClip ${wpCalls4.length} 次`;

  return { okMulti, okSingle, okVoid, okGeneral, dMulti, dSingle, dGeneral };
}

{
  const r = await routingChecks(APP);
  check(r.okMulti, `工作頁多語音列 → ${r.dMulti}（folder/name/speaker 取自該列）`);
  check(r.okSingle, `工作頁單語音列 → ${r.dSingle}`);
  check(r.okVoid, '工作頁無語音列 → 不呼叫 wpPlayClip／playVoice，直接結束');
  check(r.okGeneral, `一般廳列 → ${r.dGeneral}`);
}

// previewGroupFor 行為：工作頁列自成組（clip null）；一般廳列維持原 clip 分組
{
  const pgSrc = need(APP, 'previewGroupFor');
  const mk = (lobby, lookup, clipFn, lines) => new Function('wpInfoLineFor', 'previewClipFor', 'lobbyLinesFor', 'currentLobby',
    `${pgSrc}\nreturn previewGroupFor;`)(lookup, clipFn, () => lines, lobby);
  const wpRow = rows[1];
  const g1 = mk('Arona_home', (l, id) => (id === wpRow.id ? wpRow : null), () => { throw new Error('previewClipFor 不該被呼叫'); }, rows)('JP_Arona/arona_work_in_2');
  check(g1.key === 'wp:' + wpRow.id && g1.clip === null && g1.lines.length === 1 && g1.lines[0] === wpRow.id,
    `previewGroupFor 工作頁列 → key=${g1.key}、clip=null、lines=[id]`);
  const genLines = [{ id: 'hanako_memoriallobby_1_1' }, { id: 'hanako_memoriallobby_1_2' }, { id: 'hanako_memoriallobby_2_1' }];
  const g2 = mk('Hanako_home', () => null,
    (id) => (id.startsWith('hanako_memoriallobby_1_') ? 'Talk_01_M' : 'Talk_02_M'), genLines)('hanako_memoriallobby_1_1');
  check(g2.key === 'clip:Talk_01_M' && g2.clip === 'Talk_01_M'
    && g2.lines.join(',') === 'hanako_memoriallobby_1_1,hanako_memoriallobby_1_2',
    'previewGroupFor 一般廳列 → 原 clip 分組（同組 2 句）');
}

// ── 5. 標籤 i18n 與無寫死字串 ────────────────────────────────────────────────
const NEW_KEYS = ['info.tagDay', 'info.tagNight', 'info.tagEnter', 'info.tagIdle', 'info.tagExit',
  'info.speakerArona', 'info.speakerPlana'];
const LANGS = ['zh-TW', 'zh-CN', 'ja', 'en', 'ko'];
let i18nOk = true;
for (const l of LANGS) {
  if (!I18N[l]) { i18nOk = false; check(false, `ui_i18n 缺語言 ${l}`); continue; }
  for (const k of NEW_KEYS) {
    const v = I18N[l][k];
    if (typeof v !== 'string' || !v.trim()) { i18nOk = false; check(false, `ui_i18n ${l} 缺 ${k} 或為空`); }
  }
}
check(i18nOk, `新 key ${NEW_KEYS.length} 個在五語（${LANGS.join('/')}）皆存在且非空`);
check(NEW_KEYS.every((k) => APP.includes(`t('${k}')`)), '新 key 全部以 t(\'...\') 靜態引用（check_i18n 懸空閘可命中）');

function stripComments(s) {
  return s.replace(/\/\*[\s\S]*?\*\//g, '').split('\n')
    .map((l) => l.replace(/(^|[^:'"`])\/\/.*$/, '$1')).join('\n');
}
const CJK = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/;
const tagSrc = need(APP, 'infoSpeakerLabel') + '\n' + need(APP, 'infoWorkpageTags');
const tagCode = stripComments(tagSrc);
check(!CJK.test(tagCode), '標籤程式碼（infoSpeakerLabel／infoWorkpageTags）無寫死 CJK 字面');
const lits = new Set([...tagCode.matchAll(/'([^']*)'/g)].map((m) => m[1]));
const tagVals = LANGS.flatMap((l) => ['info.tagDay', 'info.tagNight', 'info.tagEnter', 'info.tagIdle', 'info.tagExit']
  .map((k) => I18N[l][k]));
const speakerVals = LANGS.flatMap((l) => ['info.speakerArona', 'info.speakerPlana'].map((k) => I18N[l][k]));
const hitTag = [...lits].filter((s) => tagVals.includes(s));
const hitSpk = [...lits].filter((s) => speakerVals.includes(s) && CJK.test(s));
check(hitTag.length === 0 && hitSpk.length === 0,
  `標籤程式碼無任何 i18n 標籤字面（變體／狀態五語值與 CJK 說話者名）；字面僅：${[...lits].join(' ')}`);
check(/WP_DATA\.speakers/.test(tagCode) && /t\('info\.speakerArona'\)/.test(tagCode) && /t\('info\.speakerPlana'\)/.test(tagCode),
  'speaker 標籤優先取 WP_DATA.speakers（既有資料），取不到才走 t(info.speakerArona／info.speakerPlana)');

// 標籤渲染行為（stub t）：資料優先、語言切換、fallback、非工作頁列回 []
{
  const mk = (wpData, langMode, t) => new Function('WP_DATA', 'langMode', 't',
    `${need(APP, 'infoSpeakerLabel')}\n${need(APP, 'infoWorkpageTags')}\nreturn { infoSpeakerLabel, infoWorkpageTags };`)(wpData, langMode, t);
  const tKey = (k) => 'T:' + k;
  const tw = mk(WP, 'tw', tKey), jp = mk(WP, 'jp', tKey), cn = mk(WP, 'cn', tKey), en = mk(WP, 'en', tKey);
  check(tw.infoSpeakerLabel('Arona') === '彩奈' && tw.infoSpeakerLabel('Plana') === '普拉娜'
    && jp.infoSpeakerLabel('Arona') === 'アロナ' && cn.infoSpeakerLabel('Arona') === '彩奈'
    && en.infoSpeakerLabel('Plana') === 'Plana',
    'speaker 標籤在地化：tw 彩奈／普拉娜、jp アロナ、cn 退 tw、en Plana（取 WP_DATA.speakers）');
  check(JSON.stringify(tw.infoWorkpageTags({ variant: 'day', cond: 'enter', speaker: 'Arona' }))
      === JSON.stringify(['彩奈', 'T:info.tagDay', 'T:info.tagEnter'])
    && JSON.stringify(tw.infoWorkpageTags({ variant: 'night', cond: 'idle', speaker: 'Plana' }))
      === JSON.stringify(['普拉娜', 'T:info.tagNight', 'T:info.tagIdle'])
    && JSON.stringify(tw.infoWorkpageTags({ variant: 'day', cond: 'exit', speaker: 'Arona' }))
      === JSON.stringify(['彩奈', 'T:info.tagDay', 'T:info.tagExit']),
    '三個小標籤＝[speaker, 變體(日/夜), 狀態(進場/閒置/退場)]，變體／狀態文字走 t()');
  const noSpk = mk({ speakers: {} }, 'tw', tKey);
  check(noSpk.infoSpeakerLabel('Arona') === 'T:info.speakerArona' && noSpk.infoSpeakerLabel('Plana') === 'T:info.speakerPlana',
    'WP_DATA.speakers 缺資料 → 才用 i18n 鍵 fallback');
  check(JSON.stringify(tw.infoWorkpageTags({ id: 'hanako_memoriallobby_1_1', no: [1, 1], text: 'x' })) === '[]',
    '非工作頁列（無 variant）→ 不產生標籤');
}

// renderInfoPanel 接線（靜態）：標籤由 infoWorkpageTags 產生、class＝info-tags／info-tag；index.html 有對應 CSS
{
  const i0 = APP.indexOf('const tags = infoWorkpageTags(run.ln);');
  const i1 = APP.indexOf('div.appendChild(tg);', i0);
  const snip = i0 > 0 && i1 > i0 ? APP.slice(i0, i1) : '';
  check(snip.includes("'info-tags'") && snip.includes("'info-tag'") && snip.includes('b.textContent = s;')
    && !CJK.test(stripComments(snip)),
    'renderInfoPanel 逐列渲染 .info-tags／.info-tag 標籤（textContent 來自 infoWorkpageTags，無寫死文字）');
  const rpSrc = need(APP, 'renderInfoPanel');
  check(/const lines = lobbyLinesFor\(name\);/.test(rpSrc) && /ln\.variant \? \('wp:' \+ ln\.id\)/.test(rpSrc)
    && /cur = \{ ids: \[ln\.id\], text: ln\.text, gkey, ln \}/.test(rpSrc),
    'renderInfoPanel：工作頁列每列自成組（不合併）並把 ln 傳給標籤');
  check(HTML.includes('.info-lines .line .info-tags') && HTML.includes('.info-lines .line .info-tag')
    && HTML.includes('#infoPanel .info-lines .line .info-tag'),
    'index.html 有 .info-tags／.info-tag 最小 CSS（含淺色主題 #infoPanel 覆寫）');
  check(!HTML.includes('class="info-tag'), 'index.html 沒有寫死 .info-tag 元素（標籤一律由 JS 依 i18n／資料產生）');
}

// ── 6. 突變：守衛必須紅 ──────────────────────────────────────────────────────
function guardCounts(list) {
  return list.length === 102
    && list.filter((r) => r.variant === 'day').length === 64
    && list.filter((r) => r.variant === 'night').length === 38;
}
check(guardCounts(rows), '守衛基線：102 列（日 64／夜 38）');
{
  const needle = '  if (workpageFor(lobbyKey)) return wpInfoLines(lobbyKey);';
  assert.ok(APP.includes(needle), '突變字樣沒命中：lobbyLinesFor 工作頁 fallback');
  const mut = APP.replace(needle, '');
  const mRows = buildLobbyLines(mut)('Arona_home');
  check(!guardCounts(mRows), `突變：拿掉 lobbyLinesFor 的工作頁 fallback → 102 列守衛紅（實得 ${mRows.length} 列）`);
}
{
  const wpSrc = need(APP, 'wpInfoLines');
  assert.ok(wpSrc.includes('  return out;\n}'), '突變字樣沒命中：wpInfoLines 尾端 return out;');
  const mutWp = wpSrc.replace('  return out;\n}', '  return out.reverse();\n}');
  const mut = APP.replace(wpSrc, mutWp);
  const mRows = buildLobbyLines(mut)('Arona_home');
  check(mRows.length === 102 && !guardOrder(mRows), '突變：wpInfoLines 排序改 reverse → 排序守衛紅（列數仍 102）');
}
{
  const fire = need(APP, 'previewFireLine');
  const needleFire = 'done = previewPlayWpLine(p, wpLn, (a) => { if (preview === p) bindBar(a); });';
  assert.ok(fire.includes(needleFire), '突變字樣沒命中：previewFireLine 工作頁分支');
  const mutFire = fire.replace(needleFire, 'done = playVoice(vid);');
  const mut = APP.replace(fire, mutFire);
  const m = await routingChecks(mut);
  check(!(m.okMulti && m.okSingle && m.okVoid && m.okGeneral),
    `突變：工作頁列試播改回 playVoice(vid) → 路由守衛紅（多語音列：${m.dMulti}）`);
}

// ── 7. 複核發現的三個缺口（2027-01-01 主線審查）：多語音列進度條／KR→JP fallback 沒被釘住／試播與對話重疊 ──
const extractAsyncFn = (src, name) => {
  const m = src.match(new RegExp(`async function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`));
  return m ? m[0] : null;
};

// 7a. 多語音列：每段 audio 都綁到 preview.audio／進度條（舊版 p.audio 只抓到第 1 段，第 2 段進度條不動）
function buildFire(src, handlers, lookup, lobby = 'Arona_home') {
  return new Function('__handlers', '__lookup', '__lobby', `
    const currentLobby = __lobby;
    const document = { getElementById: () => null };
    const wpAudios = new Set();
    const wpTok = 5;
    let lastVoiceAudio = null;
    let preview = null;
    function markPreviewLineEl(vid) {}
    function wpInfoLineFor(lobbyKey, vid) { return __lookup(lobbyKey, vid); }
    function wpPlayClip(folder, name, tok, speaker) {
      const a = { folder, name, duration: 4, currentTime: 0,
        addEventListener(t, f) { if (t === 'timeupdate') __handlers.set(this, f); } };
      wpAudios.add(a);
      return new Promise((res) => { a.__end = res; });
    }
    function playVoice(vid) {
      lastVoiceAudio = { vid, duration: 10, currentTime: 0, addEventListener(t, f) { if (t === 'timeupdate') __handlers.set(this, f); } };
      return Promise.resolve();
    }
    ${need(src, 'previewFireLine')}
    ${need(src, 'previewPlayWpLine')}
    return { fire: previewFireLine, setPreview: (p) => { preview = p; }, audios: wpAudios, lastVoice: () => lastVoiceAudio };
  `)(handlers, lookup, lobby);
}
{
  const multi = rows.find((r) => r.voices.length === 2);
  const handlers = new Map();
  const api = buildFire(APP, handlers, (l, id) => (id === multi.id ? multi : null));
  const barEl = { style: {} };
  const p = { lineEl: { querySelector: () => barEl }, audio: 'unset', barEl: null };
  api.setPreview(p);
  const done = api.fire(p, multi.id);
  const [seg1] = api.audios;
  check(api.audios.size === 1 && p.audio === seg1 && handlers.has(seg1),
    `多語音列第 1 段：preview.audio＝第 1 段（${seg1.folder}/${seg1.name}）、timeupdate 已綁`);
  seg1.currentTime = 4; handlers.get(seg1)();
  seg1.__end();
  await new Promise((r) => setTimeout(r, 0));
  const seg2 = [...api.audios].find((a) => a !== seg1);
  check(!!seg2 && p.audio === seg2 && handlers.has(seg2) && barEl.style.width === '100%',
    `多語音列第 2 段：preview.audio 換成第 2 段並重綁 timeupdate（${seg2 ? `${seg2.folder}/${seg2.name}` : '無'}）`);
  seg2.currentTime = 1; handlers.get(seg2)();
  check(barEl.style.width === '25%', `第 2 段 timeupdate → 進度條 25%（實得 ${barEl.style.width}；舊版停在第 1 段的 100%）`);
  seg1.currentTime = 3; handlers.get(seg1)();
  check(barEl.style.width === '25%', '第 1 段的殘留 timeupdate 不回寫（p.audio !== audio 守衛）');
  seg2.__end();
  await done;
  check(true, '多語音列兩段都播完 → done resolve');
  // 一般廳列：仍綁 playVoice 的 lastVoiceAudio（行為不變）
  const h2 = new Map();
  const g = buildFire(APP, h2, () => null, 'Hanako_home');
  const p2 = { lineEl: null, audio: 'unset', barEl: null };
  g.setPreview(p2);
  const d2 = g.fire(p2, 'hanako_memoriallobby_1_1');
  check(p2.audio === g.lastVoice() && h2.has(p2.audio), '一般廳列：preview.audio＝playVoice 的 lastVoiceAudio、timeupdate 已綁（行為不變）');
  await d2;
  // 突變：拿掉 onAudio 通知（回到只綁第 1 段）→ 第 2 段守衛紅
  const needle = 'for (const a of wpAudios) if (!before.has(a)) onAudio?.(a);';
  assert.ok(APP.includes(needle), '突變字樣沒命中：previewPlayWpLine 的 onAudio 通知');
  const m = buildFire(APP.replace(needle, ''), new Map(), (l, id) => (id === multi.id ? multi : null));
  const p3 = { lineEl: { querySelector: () => ({ style: {} }) }, audio: 'unset', barEl: null };
  m.setPreview(p3);
  const d3 = m.fire(p3, multi.id);
  const [s1] = m.audios;
  s1.__end();
  await new Promise((r) => setTimeout(r, 0));
  check(m.audios.size === 2 && p3.audio !== [...m.audios][1],
    '突變（拿掉 onAudio）：第 2 段開播後 preview.audio 不是第 2 段 → 上面的「第 2 段」守衛會紅');
  for (const a of m.audios) a.__end();
  await d3;
}

// 7b. wpPlayClip 的 KR→JP fallback（KR 缺 4 個 arona_work_watering_* 檔；舊探針刪掉 fallback 仍全綠）
{
  const clipSrc = need(APP, 'wpPlayClip');
  const mkClip = (voiceLang, src = clipSrc) => {
    const made = [];
    const wpAudios = new Set(), wpClipFins = new Set();
    const api = new Function('voiceLang', 'wpTok', 'wpAudios', 'wpClipFins', 'graphAudio', 'assetUrl', 'audioExt', 'volGain', 'WP_LIPSYNC', 'made',
      `const armAudioFallback = () => {}; const wpLipStop = () => {}; const wpNote = () => {}; const wpLipStart = () => {};\n${src}\nreturn wpPlayClip;`)(
      voiceLang, 7, wpAudios, wpClipFins,
      (u) => { const a = { src: u, dataset: {}, currentTime: 0, paused: true, plays: 0,
        addEventListener() {}, play() { this.plays++; this.paused = false; return Promise.resolve(); }, pause() {} };
        made.push(a); return a; },
      (pth) => pth, 'ogg', () => 1, null, made);
    return { api, made, wpAudios };
  };
  const kr = mkClip('kr');
  let resolved = false;
  const pr = kr.api('JP_Arona', 'arona_work_watering_in_1', 7, 'Arona').then(() => { resolved = true; });
  const a = kr.made[0];
  check(a.src === 'assets/voice/KR_Arona/arona_work_watering_in_1.ogg' && a.plays === 1 && kr.wpAudios.has(a),
    `voiceLang=kr：首播 ${a.src}`);
  a.onerror();
  check(a.src === 'assets/voice/JP_Arona/arona_work_watering_in_1.ogg' && a.plays === 2 && a.dataset.jpFallback === '1'
    && !resolved && kr.wpAudios.has(a),
    `KR 缺檔（onerror）→ 同一 audio 退回 ${a.src} 再播、promise 仍待命`);
  a.onerror();
  await pr;
  check(resolved && !kr.wpAudios.has(a), 'JP 也失敗（onerror 再來）→ fin：promise 完成、移出 wpAudios');
  const kr2 = mkClip('kr');
  const pr2 = kr2.api('JP_Arona', 'arona_work_in_2', 7, 'Arona');
  kr2.made[0].onended();
  await pr2;
  check(kr2.made[0].src === 'assets/voice/KR_Arona/arona_work_in_2.ogg' && kr2.made[0].plays === 1, 'KR 有檔：直接播完，不 fallback');
  const jp = mkClip('jp');
  const pr3 = jp.api('JP_Arona', 'arona_work_watering_in_1', 7, 'Arona');
  jp.made[0].onended();
  await pr3;
  check(jp.made[0].src === 'assets/voice/JP_Arona/arona_work_watering_in_1.ogg', 'voiceLang=jp：直接 JP_');
  const mutClip = clipSrc.replace("if (voiceLang === 'kr' && !audio.dataset.jpFallback) {", 'if (false) {');
  check(mutClip !== clipSrc && (() => {
    const mm = mkClip('kr', mutClip);
    let fin = false;
    const q = mm.api('JP_Arona', 'arona_work_watering_in_1', 7, 'Arona').then(() => { fin = true; });
    mm.made[0].onerror();
    const okFallback = mm.made[0].plays === 2 && mm.made[0].dataset.jpFallback === '1';
    q.then(() => {});
    return !okFallback;
  })(), '突變：拿掉 KR→JP fallback 分支 → 「退回 JP 再播」守衛會紅');
}

// 7c. 試播與工作頁對話不重疊：試播開始先結束進行中的對話（作廢 coroutine）；試播中 wpPlayDialog 不插播
function buildDialogSim(src, { dialogSrc, cancelSrc } = {}) {
  const d = dialogSrc || extractAsyncFn(src, 'wpPlayDialog');
  const c = cancelSrc || need(src, 'wpCancelDialogForPreview');
  return new Function(`
    let wpTok = 1, wpDialogSeq = 0, wpDialogBusy = false, wpState = null, preview = null;
    const log = [];
    const wpClipFins = new Set(), wpWaiters = new Set();
    const wpPickLines = () => [{ jp: 'a', voices: [{ folder: 'JP_Arona', name: 'x' }, { folder: 'JP_Arona', name: 'y' }] },
      { jp: 'b', voices: [{ folder: 'JP_Arona', name: 'z' }] }];
    const wpNote = () => {};
    const wpShowBubble = (l) => log.push('bubble:' + l.jp);
    const wpStopAudio = () => { log.push('stopAudio'); for (const f of [...wpClipFins]) f(); };
    const wpWakeAll = () => { for (const f of [...wpWaiters]) f(); };
    const hideChat = () => log.push('hideChat');
    const wpPlayClip = (folder, name, tok, speaker) => { log.push('clip:' + name); return new Promise((res) => wpClipFins.add(res)); };
    const wpSleep = (ms, tok) => new Promise((res) => { if (tok !== wpTok) return res(); wpWaiters.add(res); });
    ${extractAsyncFn(src, 'wpRunLine')}
    ${d}
    ${c}
    return { wpPlayDialog, wpCancelDialogForPreview, log,
      get: () => ({ wpDialogBusy, wpDialogSeq }), setPreview: (v) => { preview = v; } };
  `)();
}
{
  const sim = buildDialogSim(APP);
  sim.wpCancelDialogForPreview();
  check(sim.log.length === 0 && sim.get().wpDialogBusy === false && sim.get().wpDialogSeq === 0,
    '沒有對話在播：wpCancelDialogForPreview 不動任何狀態');
  const d = sim.wpPlayDialog(1, 1);     // 對話開播：第 1 句的第 1 段懸置中（開頭的 stopAudio＝新對話打斷舊對話）
  const s0 = sim.get();
  check(s0.wpDialogBusy === true && s0.wpDialogSeq === 1 && sim.log.join(',') === 'stopAudio,bubble:a,clip:x',
    `對話播放中：${sim.log.join(',')}（busy=${s0.wpDialogBusy}）`);
  sim.wpCancelDialogForPreview();
  await d;
  await new Promise((r) => setTimeout(r, 0));
  const s1 = sim.get();
  check(sim.log.join(',') === 'stopAudio,bubble:a,clip:x,stopAudio,hideChat' && s1.wpDialogBusy === false && s1.wpDialogSeq === 2,
    `試播開始 → 結束對話：++wpDialogSeq、停音、關氣泡；coroutine 就此退出（不播第 2 段／第 2 句）→ ${sim.log.join(',')}`);
  sim.setPreview({});                    // 試播中：任何來源（idle 計時／觸碰／狀態 Enter）都不插播
  const d2 = sim.wpPlayDialog(1, 1);
  await d2;
  await new Promise((r) => setTimeout(r, 0));
  check(sim.log.length === 5 && sim.get().wpDialogBusy === false, '試播中：wpPlayDialog 直接返回（不 wpStopAudio 掐掉試播音、不重疊）');
  // 突變一：拿掉 wpPlayDialog 的 preview 守衛 → 試播中會插播（上一條守衛紅）
  const dialogSrc = extractAsyncFn(APP, 'wpPlayDialog');
  const guard = 'if (tok !== wpTok || preview) return;';
  check(dialogSrc.includes(guard) && (() => {
    const m1 = buildDialogSim(APP, { dialogSrc: dialogSrc.replace(guard, 'if (tok !== wpTok) return;') });
    m1.setPreview({});
    m1.wpPlayDialog(1, 1);
    return m1.log.includes('clip:x');
  })(), '突變（拿掉 wpPlayDialog 的 preview 守衛）→ 試播中仍插播 → 上一條守衛會紅');
  // 突變二：拿掉 ++wpDialogSeq → 停音後 coroutine 續播第 2 段（不 await：突變下對話永不結束）
  const cancelSrc = need(APP, 'wpCancelDialogForPreview');
  const m2 = buildDialogSim(APP, { cancelSrc: cancelSrc.replace('  ++wpDialogSeq;\n', '') });
  check(cancelSrc.includes('  ++wpDialogSeq;\n') && (() => {
    m2.wpPlayDialog(1, 1);
    m2.wpCancelDialogForPreview();
    return true;
  })() && await new Promise((r) => setTimeout(() => r(m2.log.includes('clip:y')), 0)),
    `突變（拿掉 ++wpDialogSeq）→ 停音後對話 coroutine 續播第 2 段（${m2.log.join(',')}）→ 守衛會紅`);
}

// 7d. renderInfoPanel DOM：102 列都有播放鈕、按鈕指向自己的列（複核 F1：id 撞號時 seenGroups 去重 → 19 列無鈕）
{
  class El {
    constructor(tag) { this.tagName = tag; this.children = []; this.className = ''; this.dataset = {}; this.style = {}; this.attrs = {}; this._text = ''; this.listeners = {}; }
    appendChild(c) { this.children.push(c); return c; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    addEventListener(ev, fn) { (this.listeners[ev] ||= []).push(fn); }
    set textContent(v) { this._text = String(v); this.children = []; }
    get textContent() { return this.children.length ? this.children.map((c) => c.textContent).join('') : this._text; }
    set innerHTML(v) {} get innerHTML() { return ''; }
    all() { const out = []; const walk = (e) => { for (const c of e.children) { if (c instanceof El) { out.push(c); walk(c); } } }; walk(this); return out; }
    has(c) { return this.className.split(/\s+/).includes(c); }
  }
  const t = (k) => 'T:' + k;
  const tags = new Function('WP_DATA', 'langMode', 't', `${need(APP, 'infoSpeakerLabel')}\n${need(APP, 'infoWorkpageTags')}\nreturn { infoWorkpageTags };`)(WP, 'tw', t);
  const renderInto = (lines) => {
    const infoLines = new El('div');
    const clicks = [];
    new Function('infoPanel', 'currentLobby', 'infoScrollLobby', 'studentForLobby', 'studentDisplay', 'lobbyDisplayLabel',
      'infoName', 'lobbyIconFile', 'assetUrl', 'infoIcon', 'profileForLobby', 'infoProfileLang', 'formatProfileStatus', 'langMode', 'infoStatus',
      'infoMeta', 't', 'infoIntro', 'infoLines', 'lobbyLinesFor', 'previewGroupFor', 'preview', 'infoWorkpageTags', 'SVG_PLAY', 'playPreviewLine',
      'markPreviewLine', 'markTalkLine', 'refreshPreviewButtons', 'infoBody', 'document',
      `${need(APP, 'renderInfoPanel')}\nrenderInfoPanel();`)(
      {}, 'Arona_home', null, () => null, () => '彩奈', () => 'x', new El('div'), () => null, (s) => s, new El('img'),
      () => null, () => null, () => '', 'tw', new El('div'), new El('div'), t, new El('div'), infoLines, () => lines,
      (id) => ({ key: 'k:' + id }), null, tags.infoWorkpageTags, '<svg/>', (id, el) => clicks.push({ id, el }),
      () => {}, () => {}, () => {}, new El('div'), { createElement: (tg) => new El(tg), createTextNode: (s) => ({ textContent: String(s) }) });
    return { infoLines, clicks };
  };
  const { infoLines, clicks } = renderInto(rows);
  const lineEls = infoLines.all().filter((e) => e.has('line'));
  const playEls = infoLines.all().filter((e) => e.has('play'));
  const tagEls = infoLines.all().filter((e) => e.has('info-tag'));
  check(lineEls.length === 102 && playEls.length === 102 && tagEls.length === 306,
    `renderInfoPanel(Arona_home)：.line ${lineEls.length}／.play ${playEls.length}／.info-tag ${tagEls.length}（每列都有播放鈕＋3 標籤）`);
  check(lineEls.every((e, i) => e.dataset.vid === rows[i].id) && new Set(lineEls.map((e) => e.dataset.vid)).size === 102,
    '每列 data-vid＝該列 id、102 個 data-vid 全相異');
  check(lineEls.every((e) => e.children.filter((c) => c.has('play')).length === 1), '102 列各自內含恰一顆 .play（id 撞號時只有 83 列有鈕）');
  const dupIdx = rows.findIndex((r) => /@2$/.test(r.id));
  const dupEl = lineEls[dupIdx];
  dupEl.children.find((c) => c.has('play')).listeners.click[0]({ stopPropagation() {} });
  check(clicks.length === 1 && clicks[0].id === rows[dupIdx].id && clicks[0].el === dupEl,
    `按「${rows[dupIdx].id}」那列的鈕 → playPreviewLine(該列 id, 該列元素)`);
  // 突變：id 回到裸 clip 路徑（拿掉 @n）→ 撞號列被 seenGroups 當成同組 → 播放鈕掉到 83
  const mut = renderInto(rows.map((r) => ({ ...r, id: bareId(r) })));
  check(mut.infoLines.all().filter((e) => e.has('play')).length === 83,
    '突變（id 拿掉 @n）→ 播放鈕 83 顆、19 列無鈕 → 上面的「每列都有播放鈕」守衛會紅');
}

console.log(`arona_info_lines_test: ${pass} pass / ${fail} fail`);
process.exit(fail ? 1 : 0);
