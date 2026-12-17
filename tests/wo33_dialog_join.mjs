// WO33 §T：dialogTypeFor 修復的資料級驗證（node，免 Electron）。
// 用真實 csv+dialog 表+語音排程重演「名稱→id 轉鍵」，統計 Think/UITalk 行的命中數：
//   修前（直擊 only）＝0/98；修後（轉鍵）＝98/98；sabotage（拔 fallback）回到 0/98。
// 可重跑：node tests/wo33_dialog_join.mjs [sabotage]
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const SAB = process.argv[2] === 'sabotage';

const csv = fs.readFileSync(path.join(root, 'assets/data/lobby_bgm_mapping.csv'), 'utf8').trim().split('\n');
const CHAR_ID_BY_NAME = new Map();
for (const line of csv.slice(1)) {
  const c = line.split(',');
  if (c.length < 5) continue;
  CHAR_ID_BY_NAME.set(c[1].trim().toLowerCase(), c[2].trim());
}
const DIALOG_TYPES = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_dialog_types.json'), 'utf8'));
const sched = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_voice_schedule.json'), 'utf8')).lobbies || {};

function dialogTypeFor(voiceId) {
  let v = DIALOG_TYPES[voiceId] ?? DIALOG_TYPES[voiceId.toLowerCase()];
  if (v === undefined && !SAB) {
    const m = /^(.+?)_MemorialLobby_/i.exec(voiceId);
    const id = m && CHAR_ID_BY_NAME.get(m[1].toLowerCase());
    if (id) {
      const k2 = id + voiceId.slice(m[1].length);
      v = DIALOG_TYPES[k2] ?? DIALOG_TYPES[k2.toLowerCase()];
    }
  }
  return v ?? 'Talk';
}

// 展開全部語音排程 voiceId（與 app.js buildVoiceTimeline 同口徑：strip 路徑前綴）
// 判準（WO33 §T 修正）：**可達行**（voice 排程裡有的 voiceId）對 dialog 表 100% 命中——
// 表內 30 行 Think/UITalk 的語音事件不在排程（multi 廳等，X6-voice30 枝）＝運行時查不到
// ⇒ 無產品影響，不計入判準。
let nThink = 0, nUITalk = 0, nTalk = 0, nTotal = 0, nMiss = 0;
const missRows = [];
for (const [lob, rec] of Object.entries(sched)) {
  for (const [an, v] of Object.entries(rec.animations || {})) {
    for (const e of (v.voice || [])) {
      if (!e?.name) continue;
      const raw = e.name.replace(/^[A-Za-z]+\//, '');
      const t = dialogTypeFor(raw);
      nTotal++;
      if (t === 'Think') nThink++;
      else if (t === 'UITalk') nUITalk++;
      else {
        nTalk++;
        // 可達行若在表中登記為 Think/UITalk 卻被判 Talk＝miss
        const m = /^(.+?)_MemorialLobby_/i.exec(raw);
        const id = m && CHAR_ID_BY_NAME.get(m[1].toLowerCase());
        const k2 = id ? id + raw.slice(m[1].length) : null;
        const want = k2 ? (DIALOG_TYPES[k2] ?? DIALOG_TYPES[k2.toLowerCase()]) : undefined;
        if (want === 'Think' || want === 'UITalk') { nMiss++; missRows.push(raw); }
      }
    }
  }
}
const reachableThinkUI = Object.entries(DIALOG_TYPES).filter(([k, v]) => (v === 'Think' || v === 'UITalk'))
  .filter(([k]) => {
    const m = /^(\d+)_(.*)$/.exec(k);
    if (!m) return false;
    // 由 id→名 反查（csv 再掃一次）
    let nm = null;
    for (const line of csv.slice(1)) {
      const c = line.split(',');
      if (c.length >= 5 && c[2].trim() === m[1]) { nm = c[1].trim(); break; }
    }
    if (!nm) return false;
    for (const suf of ['', '_default']) {
      const cand = `${nm}${suf}_${m[2]}`;
      for (const rec of Object.values(sched)) {
        for (const v of Object.values(rec.animations || {})) {
          for (const e of (v.voice || [])) {
            if (e?.name && (e.name === cand || e.name.toLowerCase() === cand.toLowerCase())) return true;
          }
        }
      }
    }
    return false;
  });
console.log(`voice rows=${nTotal} Think=${nThink} UITalk=${nUITalk} Talk=${nTalk} 可達Think/UITalk行=${reachableThinkUI.length} miss=${nMiss}`);
if (missRows.length) console.log('miss 樣本:', missRows.slice(0, 4));
const ok = nMiss === 0 && reachableThinkUI.length > 0;
console.log(`${ok ? 'PASS' : 'FAIL'}: ${SAB ? 'sabotage' : 'join'} 可達 Think/UITalk 全數正確命中`);
process.exit(ok ? 0 : 1);
