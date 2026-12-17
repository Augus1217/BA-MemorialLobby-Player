// sprite_anchor_test.mjs — 逐廳 balloon padding 接線回歸探針（純 node，不開 Electron／瀏覽器）
//
// 判定來源：/home/augus/BA-Agent-Output39/data/prep/sprite_anchor_verdict.json (verdict=PROVEN)
//   UISprite.left/right/top/bottomAnchor.absolute = 氣泡對其對位 Label 的四邊 padding
//   （target = Transform of Label；sprite.w=label.w+|L|+R、sprite.h=label.h+T+|B|）。
//   舊 v4 全 0 係抽取欄名讀錯（m 前綴），非位移碰撞；Player 舊常數只對 145/295 廳。
//
// 本探針驗四件事：
//   1. 嵌入式查表 BALLOON_PAD 的每一廳值 == 295 廳 UnityPy 重抽結果（若 all_anchors.json 可得）；
//      並對 ≥5 廳（各廳四值兩兩不同、且彼此不同）釘住 golden 期望值。
//   2. Player 真正的 balloonPadding(lobby, isThink) 對這些廳回傳該廳的值（不是舊常數）。
//   3. Player 真正的 drawExportBalloon 把該廳的值放進 padL/padR/padT/padB（由 fillText/bw/bh 反推）。
//   4. 資料缺該廳（未知 lobby）時 fallback 到現行常數 Talk(79,59,45,44)/Think(130,52,43,47)；
//      applyBalloonPadding 對 live DOM 寫出同樣的逐廳 CSS shorthand。
//
// 用法：node tests/sprite_anchor_test.mjs → 全過 exit 0。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const app = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); pass++; };
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const eqN = (a, b, msg, eps = 1e-6) => ok(near(a, b, eps), `${msg}: 實際 ${a}, 期望 ${b}`);

// ---- 從 app.js 抽出真正的查表 + 函式（exec，不重寫邏輯）----
const blockStart = app.indexOf('const BALLOON_PAD = {');
ok(blockStart >= 0, 'app.js 應含 BALLOON_PAD 逐廳查表');
const fnEndMark = '\nlet BODYTOUCH =';
const fnEnd = app.indexOf(fnEndMark, blockStart);
ok(fnEnd > blockStart, '應找到查表/函式區塊結尾');
const padBlock = app.slice(blockStart, fnEnd); // 含 BALLOON_PAD, balloonPadding, applyBalloonPadding

// 抽出 drawExportBalloon 本體
const dStart = app.indexOf('function drawExportBalloon(');
ok(dStart >= 0, 'app.js 應含 drawExportBalloon');
const dEnd = app.indexOf('// ---- 逐幀動畫匯出主流程', dStart);
ok(dEnd > dStart, '應找到 drawExportBalloon 結尾');
const balloonSrc = app.slice(dStart, dEnd);

// 每廳重建一次 new Function 作用域（currentLobby / chatDialog 以參數注入）。
function makeApi(lobby) {
  const chatDialogMock = { dataset: { dtype: 'Talk' }, style: {} };
  return new Function(
    'chatDialog', 'currentLobby',
    `${padBlock}\n${balloonSrc}\nreturn { BALLOON_PAD, balloonPadding, applyBalloonPadding, drawExportBalloon };`
  )(chatDialogMock, lobby);
}
const { BALLOON_PAD } = makeApi('LobbyAkari');

// ---- Golden：≥5 廳，每廳四個 padding 值兩兩不同、且各廳彼此不同 ----
// 值取自 295 廳 UnityPy 重抽（extract_all_anchors.py / all_anchors.json），
// 換算 pad=[|L|,R,T,|B|]。Talk=Lobby_balloon、Think=Lobby_balloon2。
const GOLDEN = [
  { hall: 'LobbyAkari',       Talk: [59, 79, 45, 44], Think: [52, 130, 43, 47] },
  { hall: 'LobbyAyane_multi', Talk: [59, 79, 54, 35], Think: [52, 130, 57, 33] },
  { hall: 'LobbyCH0172',      Talk: [79, 59, 54, 35], Think: [130, 52, 57, 33] },
  { hall: 'LobbyCH0346',      Talk: [79, 59, 60, 29], Think: [130, 52, 63, 27] },
  { hall: 'LobbyCH0356',      Talk: [59, 79, 60, 29], Think: [52, 130, 63, 27] },
  { hall: 'LobbyHibiki',      Talk: [59, 79, 45, 44], Think: [53, 129, 43, 47] },
];
ok(GOLDEN.length >= 5, `golden 廳數 ${GOLDEN.length} 應 ≥5`);
const LEGACY = { Talk: [79, 59, 45, 44], Think: [130, 52, 43, 47] };

// 每廳四值兩兩不同
for (const g of GOLDEN) {
  for (const dt of ['Talk', 'Think']) {
    ok(new Set(g[dt]).size === 4, `${g.hall} ${dt} 四個 padding 值應兩兩不同：${g[dt]}`);
  }
}

// ---- 0. 查表完整性 + 可選的資料交叉驗證 ----
{
  const halls = Object.keys(BALLOON_PAD);
  ok(halls.length === 295, `BALLOON_PAD 應 295 廳，實得 ${halls.length}`);
  for (const h of halls) {
    const row = BALLOON_PAD[h];
    ok(Array.isArray(row.Talk) && row.Talk.length === 4 &&
       Array.isArray(row.Think) && row.Think.length === 4, `${h} 應有 Talk/Think 各 4 值`);
    // 安全閘（硬規則 5）：padding 不得為負（alpha 為 0、其餘為非負整數）
    for (const dt of ['Talk', 'Think']) {
      for (const v of row[dt]) ok(Number.isInteger(v) && v >= 0, `${h} ${dt} padding 應非負整數，實得 ${v}`);
    }
  }
  // 若 295 廳重抽原始檔可得，逐廳交叉驗證（證明表是資料匯入、不是手填）
  const oraclePath = '/home/augus/.zcode/workspace/draft-19568de6-1585-4dd6-af44-d937e5561747/all_anchors.json';
  if (fs.existsSync(oraclePath)) {
    const oracle = JSON.parse(fs.readFileSync(oraclePath, 'utf8'));
    const find = (recs, sprite) => (recs || []).find(r => r.sprite === sprite);
    let checked = 0;
    for (const [hall, recs] of Object.entries(oracle)) {
      const row = BALLOON_PAD[hall];
      ok(!!row, `重抽資料廳 ${hall} 應在 BALLOON_PAD`);
      if (!row) continue;
      const pairs = [['Talk', 'Lobby_balloon'], ['Think', 'Lobby_balloon2']];
      for (const [dt, sprite] of pairs) {
        const r = find(recs, sprite);
        ok(!!r, `${hall} 應有 ${sprite}`);
        if (!r) continue;
        const exp = [Math.abs(r.L), r.R, r.T, Math.abs(r.B)];
        ok(JSON.stringify(row[dt]) === JSON.stringify(exp),
          `${hall} ${dt} 查表值 ${row[dt]} 應等於重抽 [|L|,R,T,|B|]=${exp}`);
        checked++;
      }
    }
    ok(checked >= 590, `應交叉驗證 ≥590 組，實得 ${checked}`);
  } else {
    ok(true, 'all_anchors.json 不存在 → 略過全表交叉驗證，改靠 golden 釘住');
  }
}

// ---- 1. balloonPadding 對 golden 廳回傳該廳值 ----
for (const g of GOLDEN) {
  const a = makeApi(g.hall);
  ok(JSON.stringify(balloonPaddingOf(a, g.hall, false)) === JSON.stringify(g.Talk),
    `${g.hall} Talk balloonPadding 應 ${g.Talk}`);
  ok(JSON.stringify(balloonPaddingOf(a, g.hall, true)) === JSON.stringify(g.Think),
    `${g.hall} Think balloonPadding 應 ${g.Think}`);
}
function balloonPaddingOf(a, hall, isThink) {
  return a.balloonPadding(hall, isThink);
}

// ---- 2. drawExportBalloon 真的消費該廳的值（注入 drawNineSlice 抓 bw/bh/x/y）----
const VW = 1920, bs = VW / 3000;
function makeBalloon(lobby) {
  const chatDialog = { dataset: { dtype: 'Talk' }, style: {} };
  return new Function(
    'balloonImg', 'balloonImg2', 'CHAT_ANCHORS', 'currentLobby', 'spine',
    'balloonFont', 'wrapCanvasText', 'drawNineSlice', 'clamp', 'chatDialog',
    `${padBlock}\n${balloonSrc}\nreturn { drawExportBalloon, balloonPadding, applyBalloonPadding };`
  )(
    {}, {}, { [lobby]: { tx: 0, ty: 0, skY: -962 } }, lobby,
    { toGlobal: () => ({ x: VW / 2, y: 1080 }) },
    () => 'sans-serif',
    (ctx, text, maxW) => ['LINE0'],
    (c2x, img, x, y, bw, bh, b, brd, flip) => { Object.assign(cap, { x, y, bw, bh, brd, flip }); },
    (v, lo, hi) => Math.min(hi, Math.max(lo, v)),
    chatDialog
  );
}
let cap = {};
for (const g of GOLDEN.slice(0, 5)) {
  for (const [dtype, exp] of [['Talk', g.Talk], ['Think', g.Think]]) {
    cap = {};
    const a = makeBalloon(g.hall);
    const c2 = {
      letterSpacing: '0px', font: '', fillStyle: '', textBaseline: '', textAlign: '',
      save() {}, restore() {}, measureText() { return { width: 0 }; },
      fillText(t, x, y) { cap.fillTextX = x; cap.fillTextY = y; },
    };
    a.drawExportBalloon(c2, VW, 1080, { text: '測試文本', dtype, lang: 'ja' });
    const pL = cap.fillTextX - cap.x;       // x + padL
    const pT = cap.fillTextY - cap.y;       // y + padT
    const pR = cap.bw - pL;                 // bw = ceil(0) + padL + padR
    const textH = 48 * bs;                  // 單行緊貼
    const pB = cap.bh - Math.ceil(textH) - pT;
    eqN(pL / bs, exp[0], `${g.hall} ${dtype} 匯出 padL`);
    eqN(pR / bs, exp[1], `${g.hall} ${dtype} 匯出 padR`);
    eqN(pT / bs, exp[2], `${g.hall} ${dtype} 匯出 padT`);
    eqN(pB / bs, exp[3], `${g.hall} ${dtype} 匯出 padB`);
  }
}

// ---- 3. 未知廳 fallback 現行常數 ----
for (const [dtype, exp] of [['Talk', LEGACY.Talk], ['Think', LEGACY.Think]]) {
  const a = makeApi('__NO_SUCH_HALL__');
  ok(JSON.stringify(a.balloonPadding('__NO_SUCH_HALL__', dtype === 'Think')) === JSON.stringify(exp),
    `未知廳 ${dtype} 應 fallback ${exp}`);
  const a2 = makeBalloon('__NO_SUCH_HALL__');
  cap = {};
  const c2 = {
    letterSpacing: '0px', font: '', fillStyle: '', textBaseline: '', textAlign: '',
    save() {}, restore() {}, measureText() { return { width: 0 }; },
    fillText(t, x, y) { cap.fillTextX = x; cap.fillTextY = y; },
  };
  a2.drawExportBalloon(c2, VW, 1080, { text: '測試文本', dtype, lang: 'ja' });
  const pL = cap.fillTextX - cap.x, pT = cap.fillTextY - cap.y;
  const pR = cap.bw - pL, pB = cap.bh - Math.ceil(48 * bs) - pT;
  eqN(pL / bs, exp[0], `未知廳 ${dtype} 匯出 padL fallback`);
  eqN(pR / bs, exp[1], `未知廳 ${dtype} 匯出 padR fallback`);
  eqN(pT / bs, exp[2], `未知廳 ${dtype} 匯出 padT fallback`);
  eqN(pB / bs, exp[3], `未知廳 ${dtype} 匯出 padB fallback`);
}

// ---- 4. applyBalloonPadding 對 live DOM 寫出逐廳 CSS（safety：含 var(--bs)，無裸 px）----
for (const g of GOLDEN.slice(0, 5)) {
  for (const [dtype, exp] of [['Talk', g.Talk], ['Think', g.Think]]) {
    const chatDialog = { dataset: { dtype }, style: {} };
    const a = new Function(
      'chatDialog', 'currentLobby',
      `${padBlock}\nreturn { applyBalloonPadding, balloonPadding };`
    )(chatDialog, g.hall);
    a.applyBalloonPadding();
    const css = chatDialog.style.padding;
    // shorthand = top right bottom left = exp[2] exp[1] exp[3] exp[0]
    const m = [...css.matchAll(/calc\((\d+) \* var\(--bs\)\)/g)].map(x => Number(x[1]));
    ok(m.length === 4, `${g.hall} ${dtype} CSS 應 4 個 calc 項：${css}`);
    ok(JSON.stringify(m) === JSON.stringify([exp[2], exp[1], exp[3], exp[0]]),
      `${g.hall} ${dtype} CSS shorthand 應 [T,R,B,L]=${[exp[2],exp[1],exp[3],exp[0]]}，實得 ${m}`);
    ok(!/\d+px/.test(css), `${g.hall} ${dtype} CSS 不得有裸 px：${css}`);
  }
}

console.log(`sprite_anchor_test: ${pass} 斷言通過`);
