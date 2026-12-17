// balloon_padding_test.mjs — 逐廳氣泡 padding 接線回歸探針（純 node，不開 Electron／瀏覽器）
//
// 資料來源（本輪任务的既有產出，ask 提供）：
//   assets/data/lobby_balloon_padding.json — extract_balloon_padding.py 從 295 個
//   ui-uilobbyelement bundle 的 UnityPy typetree 逐廳抽出（2026-11-21 C04 九廳 additive
//   補入後為 304 廳：295 既有 + 9 C04；既有 key 逐鍵不變，見 c04_data_coverage_test.mjs）。talk=Lobby_balloon,
//   think=Lobby_balloon2 (均 used_by_player=true); uitalk=Common_Balloon_Type2
//   (used_by_player=false)。L/R/T/B 存正數 padding=|absolute|，原始帶號值在 raw。
//
// 本探針驗（對應硬規則 3）：
//   1. app.js 的 balloonPadding() 以載入的 JSON 為權威：≥8 廳（含左右對調、
//      T/B 換組）查表結果 == 資料值。
//   2. 資料缺該廳時 fallback 到 79/59/45/44（talk）/ 130/52/43/47（think）。
//   3. app.js 不再有舊硬寫『Talk 固定 (isThink?130:79)*bs』——grep 式確認
//      查表呼叫 balloonPadding(currentLobby, isThink) 存在、舊硬寫行消失。
//   4. 舊硬寫會錯的廳數 >= 100（用資料自己算，證明修的是真差異）。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const appPath = path.join(root, 'renderer', 'app.js');
const dataPath = path.join(root, 'assets', 'data', 'lobby_balloon_padding.json');
const app = fs.readFileSync(appPath, 'utf8');
const data = JSON.parse(fs.readFileSync(dataPath, 'utf8'));

let pass = 0;
function ok(cond, msg) {
  if (!cond) { console.error('FAIL:', msg); throw new Error(msg); }
  pass++;
}
const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}: 實際 ${JSON.stringify(a)}, 期望 ${JSON.stringify(b)}`);

// ---- 從 app.js 抽出真正的查表 + balloonPadding 函式（exec，不重寫邏輯）----
const blockStart = app.indexOf('const BALLOON_PAD = {');
ok(blockStart >= 0, 'app.js 應含 BALLOON_PAD 內嵌表（pre-boot fallback）');
const fnEndMark = '\nlet BODYTOUCH =';
const fnEnd = app.indexOf(fnEndMark, blockStart);
ok(fnEnd > blockStart, '應找到查表/函式區塊結尾');
const padBlock = app.slice(blockStart, fnEnd); // 含 BALLOON_PAD, BALLOON_PADDING_DATA, balloonPadding, applyBalloonPadding

ok(/let BALLOON_PADDING_DATA = null;/.test(padBlock), '區塊應宣告 BALLOON_PADDING_DATA 執行期權威來源');
ok(/BALLOON_PADDING_DATA\[lobby\]\[field\]/.test(padBlock), 'balloonPadding 應查 BALLOON_PADDING_DATA 的 hall/field');

// 用真實 JSON 注入 BALLOON_PADDING_DATA，取回 balloonPadding
const chatDialogStub = { dataset: { dtype: 'Talk' }, style: {} };
function makeApi(paddingData) {
  return new Function('__DATA__', 'chatDialog', 'currentLobby',
    `${padBlock}\nBALLOON_PADDING_DATA = __DATA__;\nreturn { balloonPadding, BALLOON_PAD };`
  )(paddingData, chatDialogStub, 'LobbyAkari');
}
const api = makeApi(data);
const padOf = (hall, isThink) => api.balloonPadding(hall, isThink);
const asArr = (f) => [f.L, f.R, f.T, f.B];

// ---- 1. ≥8 廳查表 == 資料值；含左右對調與 T/B 換組 ----
const GOLDEN = [
  'LobbyAkari',       // talk 左右對調 L59/R79
  'LobbyPina',        // talk 左右對調
  'LobbyCH0158',      // talk T/B 換組 54/35
  'LobbyHibiki',      // think L53/R129（非 130/52）
  'LobbyCH0346',      // talk T/B 60/29
  'LobbyCH0356',      // talk 左右對調 + T/B 60/29
  'LobbyCH0172',      // talk 79/59 + T/B 54/35
  'LobbyAyane_multi', // talk 59/79 + T/B 54/35
  'LobbyAkane',       // talk 79/59 常數組
  'LobbyCH0228',      // uitalk verified:false 廳，但 talk/think 仍 verified
];
ok(GOLDEN.length >= 8, `golden 廳數 ${GOLDEN.length} 應 >= 8`);
for (const hall of GOLDEN) {
  ok(!!data[hall], `資料應含 ${hall}`);
  for (const [field, isThink] of [['talk', false], ['think', true]]) {
    const exp = asArr(data[hall][field]);
    eq(padOf(hall, isThink), exp, `${hall} ${field} 查表值 == 資料`);
  }
}
// 明確釘住「左右對調」與「T/B 換組」兩類差異確實被查到（非全庫同一組）
eq(padOf('LobbyAkari', false), [59, 79, 45, 44], 'LobbyAkari talk 左右對調 L59/R79');
eq(padOf('LobbyCH0158', false), [59, 79, 54, 35], 'LobbyCH0158 talk T/B 換組 54/35');
eq(padOf('LobbyHibiki', true), [53, 129, 43, 47], 'LobbyHibiki think L53/R129');

// ---- 全庫逐廳核對（304 廳 x talk/think = 608 筆）：查表值 == 資料值 ----
let fullChecked = 0;
const halls = Object.keys(data).filter((k) => k !== '_meta');
for (const hall of halls) {
  for (const [field, isThink] of [['talk', false], ['think', true]]) {
    eq(padOf(hall, isThink), asArr(data[hall][field]), `${hall} ${field} 全庫查表`);
    fullChecked++;
  }
}
ok(halls.length === 304, `資料廳數應 304（295 既有 + 9 C04），實得 ${halls.length}`);
ok(fullChecked === 608, `全庫核對筆數應 608，實得 ${fullChecked}`);

// ---- 2. 缺廳 fallback（JSON 已載入但 hall 不存在）----
eq(padOf('__NO_SUCH_HALL__', false), [79, 59, 45, 44], '缺失 talk 廳 fallback 79/59/45/44');
eq(padOf('__NO_SUCH_HALL__', true), [130, 52, 43, 47], '缺失 think 廳 fallback 130/52/43/47');
// 欄位缺失（該廳資料存在但 talk/think 欄被移除）也應 fallback
const partial = { LobbyPartial: { think: data.LobbyHibiki.think, uitalk: data.LobbyHibiki.uitalk } };
const apiPartial = makeApi(partial);
eq(apiPartial.balloonPadding('LobbyPartial', false), [79, 59, 45, 44], '缺 talk 欄 fallback 79/59/45/44');
eq(apiPartial.balloonPadding('LobbyPartial', true), asArr(data.LobbyHibiki.think), '有 think 欄照查');

// ---- 3. grep 式：查表呼叫存在、舊硬寫消失 ----
ok(/balloonPadding\(currentLobby, isThink\)/.test(app),
  'app.js drawExportBalloon/applyBalloonPadding 應呼叫 balloonPadding(currentLobby, isThink)');
ok(!/\(isThink\s*\?\s*130\s*:\s*79\)\s*\*\s*bs/.test(app),
  'app.js 不應再有舊硬寫 Talk 固定 (isThink?130:79)*bs');
ok(!/\(isThink\s*\?\s*52\s*:\s*59\)\s*\*\s*bs/.test(app),
  'app.js 不應再有舊硬寫 padR (isThink?52:59)*bs');
ok(/await json\('assets\/data\/lobby_balloon_padding\.json'\)/.test(app),
  'app.js loadBootData 應載入 lobby_balloon_padding.json');

// ---- 4. 舊硬寫會錯的廳數 >= 100（用資料自己算）----
const OLD_TALK = [79, 59, 45, 44], OLD_THINK = [130, 52, 43, 47];
let wrongTalk = 0, wrongThink = 0;
for (const hall of halls) {
  if (JSON.stringify(asArr(data[hall].talk)) !== JSON.stringify(OLD_TALK)) wrongTalk++;
  if (JSON.stringify(asArr(data[hall].think)) !== JSON.stringify(OLD_THINK)) wrongThink++;
}
ok(wrongTalk >= 100, `舊 Talk 常數會錯的廳數應 >= 100，實得 ${wrongTalk}`);
ok(wrongThink >= 100, `舊 Think 常數會錯的廳數應 >= 100，實得 ${wrongThink}`);

// ---- 附加：無負 padding（接線不致版面跑掉，對應硬規則 6）----
for (const hall of halls) {
  for (const field of ['talk', 'think', 'uitalk']) {
    const f = data[hall][field];
    if (!f) continue;
    for (const side of ['L', 'R', 'T', 'B']) {
      ok(Number.isFinite(f[side]) && f[side] >= 0, `${hall} ${field}.${side} 應非負，實得 ${f[side]}`);
    }
  }
}

console.log(`balloon_padding_test: ${pass} 斷言通過 (halls=${halls.length}, fullChecked=${fullChecked}, wrongTalk=${wrongTalk}, wrongThink=${wrongThink})`);
