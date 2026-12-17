// ngui_layout_test.mjs — NGUI 版面判定表接線回歸探針（純 node，不開 Electron／瀏覽器）
//
// 來源判定表（唯讀，別 repo）：
//   /home/augus/BA-Agent-Output39/data/prep/ngui_layout_verdict.json  (verdict=PARTIAL)
//   /home/augus/BA-Agent-Output39/data/prep/ngui_panel_verdict.json   (verdict=PROVEN)
// 兩表「已證 MISMATCH = 0」，故本探針不期望任何 Player 常數被改；它釘住的是：
//   (1) 兩表 MISMATCH 欄位數 = 0（沒有需要接的改正）；
//   (2) 每個 EQUIVALENT 欄位的 Player 取值 == stored × 已證尺度映射 bs=vw/3000；
//   (3) BLOCKED 欄位在 Player 源碼留有「語意未證…維持現狀」註記、且常數未被逐廳化；
//   (4) balloon 區沒有「硬寫 740／52／padding 但沒乘 bs」的無來源常數。
//
// 尺度映射（判定表 scale_mapping）：bs = vw/3000。真對話 label stored fs=52 / ow=740 /
// align=1(Left) / overflow=2(ResizeFreely) / sprite type 六欄=1(Sliced)。
// 注意：資料檔為每日抽取快照，sprite 全庫 type 分布可能漂移（含占位的 type=0）；
// 本探針只針對「真對話 balloon 的 sprite」（對話 label 同 prefab）與判定表列出的欄位。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const KIT = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_ui_kit_v4.json'), 'utf8'));
const LAYOUT = JSON.parse(fs.readFileSync('/home/augus/BA-Agent-Output39/data/prep/ngui_layout_verdict.json', 'utf8'));
const PANEL = JSON.parse(fs.readFileSync('/home/augus/BA-Agent-Output39/data/prep/ngui_panel_verdict.json', 'utf8'));

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); pass++; };
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const eqN = (a, b, msg, eps = 1e-6) => ok(near(a, b, eps), `${msg}: 實際 ${a}, 期望 ${b}`);

// 從原始碼抓取函式本體（用 Player 真正的函式，不複製公式）
function grab(startMark, endMark) {
  const start = src.indexOf(startMark);
  assert.ok(start > 0, `找不到 ${startMark}`);
  const end = src.indexOf(endMark, start);
  assert.ok(end > start, `找不到 ${endMark}`);
  return src.slice(start, end);
}

// ---------------------------------------------------------------------------
// 1. 判定表契約：MISMATCH = 0（所以沒有要接的改正）；欄位分布如實覆蓋
// ---------------------------------------------------------------------------
{
  const all = [...LAYOUT.fields, ...PANEL.fields];
  const mismatch = all.filter(f => f.verdict === 'MISMATCH');
  ok(mismatch.length === 0, `兩表 MISMATCH 應為 0，實際 ${mismatch.length}: ${mismatch.map(f => f.field)}`);
  const tally = all.reduce((m, f) => (m[f.verdict] = (m[f.verdict] || 0) + 1, m), {});
  ok(tally.EQUIVALENT === 13 && tally.NOT_RENDERED === 19 && tally.BLOCKED === 5,
    `欄位分布應為 EQUIVALENT 13 / NOT_RENDERED 19 / BLOCKED 5，實際 ${JSON.stringify(tally)}`);
  ok(LAYOUT.verdict === 'PARTIAL' && PANEL.verdict === 'PROVEN', '判定表 verdict 讀取正確');
}

// ---------------------------------------------------------------------------
// 2. 資料：找真對話 label（fs=52 / ow=740 / ovf=2 / align=1 / pivot=2），至少兩廳
// ---------------------------------------------------------------------------
const dialogHalls = [];
for (const [hall, e] of Object.entries(KIT)) {
  if (hall === '_meta') continue;
  const labs = (e.labels || []).filter(l =>
    l.fontSize === 52 && l.overflowWidth === 740 && l.overflow === 2 &&
    l.alignment === 1 && (l.text || '').length > 3);
  if (labs.length) dialogHalls.push({ hall, labs, w: labs[0].w, h: labs[0].h });
}
ok(dialogHalls.length >= 2, `需至少 2 個真對話廳，實際 ${dialogHalls.length}`);
const hallA = dialogHalls.find(d => d.hall === 'LobbyHibiki') || dialogHalls[0];
const hallB = dialogHalls.find(d => d.hall !== hallA.hall);
ok(!!hallB, '需第二個不同廳');
ok(hallA.w !== hallB.w, `兩廳 stored w 應不同（值要不同）：${hallA.hall}=${hallA.w} vs ${hallB.hall}=${hallB.w}`);
const storedFs = 52, storedOw = 740, storedAlign = 1;   // 判定表：「真對話 label stored 值」
const VW = 1920, bs = VW / 3000;

// ---------------------------------------------------------------------------
// 3. 用真正的 drawExportBalloon 函式（注入 mock 依賴）讀出 Player 計算值
// ---------------------------------------------------------------------------
const balloonSrc = grab('function drawExportBalloon(', '\n// ---- 逐幀動畫匯出主流程');
// 2026-11-20：drawExportBalloon 現在會呼叫 balloonPadding（逐廳 padding，見 app.js:436），
// 原本只注入 drawExportBalloon 會 ReferenceError。這裡把 BALLOON_PAD 內嵌表 +
// BALLOON_PADDING_DATA + balloonPadding 整段抽出來一起注入（app.js:430-433 的註解就是為此）。
const padSrc = grab('const BALLOON_PAD = {', '\nfunction applyBalloonPadding(');

function makeBalloon(currentLobby, anchors) {
  const padFn = new Function(`${padSrc}\nreturn balloonPadding;`)();
  return new Function(
    'balloonImg', 'balloonImg2', 'CHAT_ANCHORS', 'currentLobby', 'spine',
    'balloonFont', 'wrapCanvasText', 'drawNineSlice', 'balloonPadding',
    `${balloonSrc}\nreturn { drawExportBalloon };`
  )(
    { /* balloonImg */ }, { /* balloonImg2 */ }, anchors, currentLobby,
    { toGlobal: () => ({ x: VW / 2, y: 1080 }) },
    () => 'sans-serif',
    (ctx, text, maxW) => { capture.maxW = maxW; return ['LINE0']; },
    (c2, img, x, y, bw, bh, b, brd, flip) => {
      Object.assign(capture, { x, y, bw, bh, b, brd, flip });
    },
    padFn
  );
}

const capture = {};
function runBalloon(hall, dtype, tx) {
  Object.keys(capture).forEach(k => delete capture[k]);
  const anchors = {
    [hall]: { tx, ty: 0, skY: 962 },   // skY 正 → skUp=-962 → y=g.y-(skUp+ty)*bs
  };
  const { drawExportBalloon } = makeBalloon(hall, anchors);
  const c2 = {
    letterSpacing: '0px', font: '', fillStyle: '', textBaseline: '', textAlign: '',
    save() {}, restore() {},
    measureText() { return { width: 0 }; },   // maxLineW=0 → bw = padL+padR
    fillText(t, x, y) { capture.fillTextX = x; capture.fillTextY = y; },
  };
  drawExportBalloon(c2, VW, 1080, { text: '測試文本', dtype, lang: 'ja' });
  return { c2, ...capture };
}

// --- 3a. EQUIVALENT: mFontSize / mOverflowWidth（stored × bs 映射）---
for (const d of [hallA, hallB]) {
  const r = runBalloon(d.hall, 'Talk', 120);
  const fontPx = Number(/(\d+(?:\.\d+)?)px/.exec(r.c2.font)[1]);
  eqN(fontPx, storedFs * bs, `${d.hall}: fontSize = stored 52 × bs`);
  eqN(r.maxW, storedOw * bs, `${d.hall}: maxW = stored 740 × bs`);
  ok(r.c2.textAlign === 'left' && r.c2.textBaseline === 'top',
    `${d.hall}: 對齊=left + top-left pin（stored align=1=Left）`);
}

// --- 3b. 兩廳讀到不同 tx → 定位差不同（證明逐廳值真的被消費）---
{
  const a = runBalloon(hallA.hall, 'Talk', 120);
  const b = runBalloon(hallB.hall, 'Talk', 260);
  ok(!near(a.x, b.x, 1e-9), `兩廳 tx 不同 → 框 x 不同：${a.x} vs ${b.x}`);
}

// --- 3c. EQUIVALENT: UISprite.type 六欄（type/center/left/right/top/bottom=1 → 9-slice）---
{
  const talk = runBalloon(hallA.hall, 'Talk', 0);
  const think = runBalloon(hallA.hall, 'Think', 0);
  // drawNineSlice 的 brd = NGUI atlas 邊框（Talk L80/R50/T84/B60；Think L130/R50/T85/B55）
  ok(JSON.stringify(talk.brd) === JSON.stringify([84, 50, 60, 80]), 'Talk 9-slice 邊框 84/50/60/80');
  ok(JSON.stringify(think.brd) === JSON.stringify([85, 50, 55, 130]), 'Think 9-slice 邊框 85/50/55/130');
  ok(src.includes('3 × 3') || /9.slice|Sliced/.test(src), 'Player 源碼標註 9-slice = NGUI Sliced');
  // 真對話 prefab 的 balloon sprite type 六欄皆 1（stored）
  const sp = (KIT[hallA.hall].sprites || []).find(s => s.type === 1 && s.centerType === 1);
  ok(!!sp, `${hallA.hall} 對話 sprite type/centerType stored=1`);
  for (const k of ['leftType', 'rightType', 'topType', 'bottomType']) {
    ok(sp[k] === 1, `stored ${k}=1=Sliced（無單位，映射到 9-slice 對應邊）`);
  }
}

// --- 3d. 四 padding：2026-11-20 起改為逐廳（lobby_balloon_padding.json 為權威）---
// 原斷言寫的是「BLOCKED、維持硬寫 79/59/45/44」，那是缺口斷言。缺口已在批次 8 關閉
// （extract_balloon_padding.py 295 廳，anchor absolute = padding，幾何驗證 845/885），
// 因此改為斷言「Player 取到的是該廳的 stored 值」——嚴格度不降：值仍逐一比對，
// 只是來源從寫死常數換成該廳的資料。
function paddingOf(r) {
  const padL = r.fillTextX - r.x;            // fillText x = x + padL（maxLineW=0, flip=0）
  const padT = r.fillTextY - r.y;            // fillText y = y + textTop, textTop=padT
  const padR = r.bw - padL;                  // bw = ceil(0) + padL + padR
  const lineH = 68 * bs;                     // 源碼常數
  const textH = 48 * bs;                     // 單行：textH = 48*bs（首行緊貼）
  const padB = r.bh - Math.ceil(textH) - padT; // bh = max(minH, ceil(textH)+padT+padB)
  return { padL, padR, padT, padB };
}
const PAD_DATA = JSON.parse(
  fs.readFileSync(path.join(root, 'assets/data/lobby_balloon_padding.json'), 'utf8'),
);
function expectedPad(hall, dtype) {
  const f = (PAD_DATA[hall] || {})[dtype.toLowerCase()];
  if (f && Number.isFinite(f.L) && Number.isFinite(f.R) &&
      Number.isFinite(f.T) && Number.isFinite(f.B)) return [f.L, f.R, f.T, f.B];
  return dtype === 'Think' ? [130, 52, 43, 47] : [79, 59, 45, 44];
}
for (const dtype of ['Talk', 'Think']) {
  const exp = expectedPad(hallA.hall, dtype);
  const p = paddingOf(runBalloon(hallA.hall, dtype, 0));
  ['padL', 'padR', 'padT', 'padB'].forEach((k, i) =>
    eqN(p[k], exp[i] * bs, `${dtype} ${k} = 該廳 stored 現值 ${exp[i]} × bs（逐廳）`));
}

// ---------------------------------------------------------------------------
// 4. EQUIVALENT: mWidth / mHeight / mOverflow — ResizeFreely → Player 自動量文字
//    （stored w/h 是編輯器狀態，判定表明言不該套用；等價性 = Player 不寫死 stored 值。）
// ---------------------------------------------------------------------------
{
  ok(/wrapCanvasText\(/.test(src) && /measureText\(/.test(src), 'Player 用 wrapCanvasText + measureText 自動量寬');
  ok(/bh\s*=\s*Math\.max\(/.test(src), 'Player 高度由行數 auto-grow（bh=max(...)）');
  for (const w of new Set([hallA.w, hallB.w])) {
    ok(!src.includes(`${w} * bs`) && !src.includes(`${w}*bs`),
      `Player 不得寫死 stored w=${w}（ResizeFreely -editor state）`);
  }
  const dialogOverflow = 2;   // 判定表：overflow 2=ResizeFreely（dump.cs:11329-11334）
  ok(dialogHalls.every(d => d.labs.every(l => l.overflow === dialogOverflow)), '真對話 label overflow=2=ResizeFreely');
}

// ---------------------------------------------------------------------------
// 5. EQUIVALENT: UIPanel.mDepth — Player 固定 z-index 保序（bg<balloon）
// ---------------------------------------------------------------------------
{
  const z = sel => {
    const i = html.indexOf(sel);
    assert.ok(i >= 0, `找不到選擇器 ${sel}`);
    const m = /z-index:\s*(\d+)/.exec(html.slice(i));   // 往下找到第一個 z-index（#chatBubble 的 base64 很長）
    assert.ok(m, `${sel} 之後找不到 z-index`);
    return Number(m[1]);
  };
  const zChat = z('#chatDialog {');
  const zBubble = z('#chatBubble {');
  const zText = z('#chatText {');
  ok(zChat === 9 && zBubble === 0 && zText === 1,
    `圖層順序 chatDialog(9) > chatText(1) > chatBubble(0)，對應 stored depth dialog4 > bg1`);
  ok(zBubble < zText && zText < zChat, 'z-index 單調保序（對話框在最上）');
}

// ---------------------------------------------------------------------------
// 6. 2026-11-20：BLOCKED 五欄已全部收斂，改斷言「新狀態」
//    - UISprite 四 anchor：已證＝padding，且已逐廳化（查表）
//    - UILabel.mPivot：已證等價（pivot 只定 rect 原點，排字方向由 mAlignment 決定）
// ---------------------------------------------------------------------------
{
  ok(/mPivot[\s\S]{0,600}已證等價/.test(src),
    'app.js 記錄 UILabel.mPivot 已證等價（pivot_geom_verdict.json）');
  ok(/UISprite[\s\S]{0,200}已證＝氣泡 padding|已證＝氣泡 padding/.test(html),
    'index.html 記錄 UISprite 四 anchor 已證＝padding 且逐廳化');
  // padding 已逐廳化：必須有查表呼叫（不是單一常數對）
  ok(/balloonPadding\s*\(\s*currentLobby/.test(src), 'padding 已逐廳化為查表（balloonPadding）');
  ok(PAD_DATA && Object.keys(PAD_DATA).filter((k) => !k.startsWith('_')).length >= 295,
    `lobby_balloon_padding.json 應含 ≥295 廳（實際 ${Object.keys(PAD_DATA).filter((k) => !k.startsWith('_')).length}）`);
}

// ---------------------------------------------------------------------------
// 7. grep 式：balloon 區沒有「硬寫 740/52/padding 但沒乘 bs」的無來源常數
// ---------------------------------------------------------------------------
{
  const region = src.slice(src.indexOf('function drawExportBalloon('),
                           src.indexOf('// ---- 逐幀動畫匯出主流程'));
  const htmlBalloon = html.slice(html.indexOf('#chatDialog {'), html.indexOf('#chatText:empty'));
  // 任何 740/52/79/130/45/43/44/47 的數字後必須接 * bs / * var(--bs)（在同一行）
  // 任何 740/52/padding 數字必須在同一行乘 bs / var(--bs) 或標明尺度來源；
  // drawNineSlice 的邊框陣列（[85,50,55,130]/[84,50,60,80]）是 atlas meta 的 9-slice 邊框，
  // 這些整數由 drawNineSlice 內部乘 bs，非 balloon 的字級/padding 常數，故跳過該行。
  const sourced = /(\b(?:740|52|79|130|45|43|44|47)\b)\s*\*\s*(?:bs|var\(--bs\))/;
  // 只檢查「有效的程式/CSS 宣告」，剝掉註解（註解裡的 +45、740 等是解釋文字，不是常數）。
  const stripComments = t => t
    .replace(/\/\*[\s\S]*?\*\//g, '')   // 區塊註解
    .replace(/\/\/[^\n]*/g, '')         // 單行註解
    .replace(/\/\*[^\n]*/g, '');         // 未閉合的註解起始（同列後半）
  for (const [label, rawText] of [['app.js drawExportBalloon', region], ['index.html balloon', htmlBalloon]]) {
    for (const line of stripComments(rawText).split('\n')) {
      if (/drawNineSlice\(/.test(line)) continue;   // atlas 邊框陣列，非 balloon 尺度常數
      for (const n of ['740', '52', '79', '130', '45', '43', '44', '47']) {
        if (new RegExp(`\\b${n}\\b`).test(line)) {
          ok(sourced.test(line) || /var\(--bs\)/.test(line) || /\*\s*bs/.test(line) || /\/ 3000/.test(line) || /stored|padding|語意|border|仍是|乘/.test(line),
            `${label}: 數字 ${n} 出現在有尺度來源的行 → ${line.trim().slice(0, 110)}`);
        }
      }
    }
  }
  // 明確禁止裸 px 覆寫
  ok(!/font-size:\s*\d+px/.test(htmlBalloon), 'CSS 不得有裸 font-size: Npx');
  ok(!/max-width:\s*\d+px/.test(htmlBalloon), 'CSS 不得有裸 max-width: Npx');
}

console.log(`ngui_layout_test: PASS (${pass} assertions) — EQUIVALENT ×bs 映射、逐廳 padding 查表、mPivot 等價均已釘住。`);
