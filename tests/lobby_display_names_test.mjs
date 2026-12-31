// 廳名（lobby_display_names.json）的回歸測試（工單 11 T3 落地）。
//
// 背景：側欄 185 個 CH#### 廳裡有 171 個能從 students_data.csv 拿到角色名，
// 其餘（活動/限定廳）以前只顯示 `CH0344_home` 這種代號。T3 從遊戲表格
// （MemoryLobbyDBSchema.LocalizeEtcId → ExcelDB LocalizeEtcExcel.Key）解出
// 官方名稱，這支測試釘住三件事：
//   1. 資料契約（177 筆＝176 官方＋Arona_home 手動；jp 全滿、tw 170）
//   2. 每個鍵都能對到 lobby_index 的廳（鍵形不一致＝靜默不生效）
//   3. app.js 的解析順序（學生檔 > 官方廳名 > 代號）與短名剝除沒被改壞
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const NAMES = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_display_names.json'), 'utf8'));
const INDEX = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_index.json'), 'utf8'));

let pass = 0;
const ok = (cond, msg) => { assert(cond, msg); pass++; };

// ---- 1. 資料契約 ----
{
  const n = Object.keys(NAMES).length;
  ok(n === 177, `應有 177 廳，實際 ${n}`);
  const jp = Object.values(NAMES).filter(v => v.jp).length;
  ok(jp === 177, `jp 應全滿（177），實際 ${jp}`);
  const tw = Object.values(NAMES).filter(v => v.tw).length;
  ok(tw === 170, `tw 應為 170（169 官方＋Arona_home），實際 ${tw}`);
  // 每筆都要有出處，否則無法回溯
  const noSrc = Object.entries(NAMES).filter(([, v]) => !v.src?.jp).map(([k]) => k);
  ok(noSrc.length === 0, `缺出處：${noSrc.slice(0, 3).join(',')}`);
}

// ---- 2. 鍵要對得上 lobby_index（大小寫不敏感） ----
{
  const idx = new Set(Object.keys(INDEX).map(k => k.toLowerCase()));
  const orphan = Object.keys(NAMES).filter(k => !idx.has(k.toLowerCase()));
  ok(orphan.length === 0, `有 ${orphan.length} 個廳名對不到 lobby_index：${orphan.slice(0, 3).join(',')}`);
}

// ---- 3. 解析邏輯（從 app.js 抽出真實函式跑，不是複製一份） ----
function grab(name, endMark) {
  const start = src.indexOf(name);
  assert(start > 0, `找不到 ${name}`);
  const end = src.indexOf(endMark, start);
  assert(end > start, `找不到 ${name} 的結尾`);
  return src.slice(start, end);
}
{
  // 從模組層的 let 宣告一起抓（函式用到 _lobbyNamesLower 這張快取索引）
  const fnSrc = grab('let _lobbyNamesLower = null', '\nfunction renderStudentName(');
  // 依賴兩個外部狀態：LOBBY_NAMES 與 langMode
  const make = new Function('LOBBY_NAMES', 'langMode', '_UNSET', `${fnSrc}\nreturn lobbyDisplayName;`);
  const f = make(NAMES, 'tw', Symbol('unset'));

  ok(f('CH0060_home') === '弦生(泳裝)的紀念大廳', '全名＝官方 LocalizeEtc 字串');
  ok(f('CH0060_home', true) === '弦生(泳裝)', '短名剝掉「的紀念大廳」');
  ok(f('ch0060_home') === '弦生(泳裝)的紀念大廳', '大小寫不敏感');
  ok(f('CH9999_home') === null, '查無此廳回 null（呼叫端退回代號）');
  ok(f('') === null && f(null) === null, '空鍵安全');

  // tw 缺 → 退回 jp（不能變成 null 讓側欄掉回代號）
  ok(f('CH0344_home') === 'マコト（水着）のメモリアルロビー', 'tw 缺席時退回 jp');
  ok(f('CH0344_home', true) === 'マコト（水着）', 'jp 短名剝掉「のメモリアルロビー」');

  // 語系切換：jp 模式要拿到日文全名
  const fjp = make(NAMES, 'jp', Symbol('unset'));
  ok(fjp('CH0060_home') === 'ツルギ（水着）のメモリアルロビー', 'jp 模式取 jp 欄');
  // cn 沒有官方表 → 退回 tw
  const fcn = make(NAMES, 'cn', Symbol('unset'));
  ok(fcn('CH0060_home') === '弦生(泳裝)的紀念大廳', 'cn 退回 tw');
}

// ---- 4. 呼叫端：三處都要有官方廳名這層（漏一處＝那個清單還是顯示代號） ----
{
  // 2026-12-25 起三處改走 lobbyDisplayLabel()（內部第一層就是 lobbyDisplayName(key, true)）；
  // 只認 lobbyDisplayLabel／lobbyDisplayName 兩者之一（皆代表已接官方廳名）。
  const sites = [
    ['charNameEl.textContent = label ||', 'HUD 標題'],
    ['const disp = lobbyDisplayLabel(', '設定→管理空間清單'],
    ['g.display = lobbyDisplayLabel(', '側欄群組名'],
  ];
  for (const [marker, label] of sites) {
    const i = src.indexOf(marker);
    ok(i > 0, `找不到 ${label} 的賦值`);
    const line = src.slice(i, src.indexOf('\n', i));
    ok(line.includes('lobbyDisplayLabel') || line.includes('lobbyDisplayName'), `${label} 沒接上官方廳名（會退回代號）`);
  }
}

console.log(`lobby display names: ${pass} assertions passed`);
