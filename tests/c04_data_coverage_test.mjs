// c04_data_coverage_test.mjs — C04 九廳四檔資料覆蓋／既有不變回歸探針（純 node，無第三方依賴）
// 執行：cd ~/BA-MemorialLobby-Player && node tests/c04_data_coverage_test.mjs
//
// 鎖住四件事（對應 WorkWire 的四條斷言）：
//   1. 四檔在 Assets 與 Player 都 9/9 覆蓋；ambient 空 list 廳須在
//      BA-Agent-Output39/data/prep/c04_data_no_ambient.json 有 evidence。
//   2. 既有廳逐鍵與 .bak-2026-11-21-c04 相同（Assets 與 Player 雙邊都比）。
//   3. 結構：padding talk/think L/R/T/B ∈ [0,600]；aspect nodes 含 Talk/Think
//      且 narrowAdd/wideAdd 為長度 3 向量；audio cue clip.name + start>=0 +
//      duration>0；ambient event 字串 + resolved 布林。
//   4. Player 與 Assets 四檔逐鍵（deep，鍵序無關）相等。
//
// 備註：13 個 C04 audio cue 的 AudioClip 原本在外部 CAB、本機無 bundle 收錄；
//   2026-11-21 已從 catalog 下載對應的 audio bundle（spinelobbies-common-audio
//   2026-07-31/08-05/08-28/09-08/09-30/10-06/10-12）解析出真名，因此本探針
//   現在要求每一顆 C04 clip 都有 name（不再允許 resolved=false 例外）。

import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))); // .../BA-MemorialLobby-Player
const AD = join(ROOT, '..', 'BA-MemorialLobby-Assets', 'data');
const PD = join(ROOT, 'assets', 'data');
const PREP = '/home/augus/BA-Agent-Output39/data/prep';
const SUFFIX = '.bak-2026-11-21-c04';

const HALLS = [
  'ch0252_home', 'ch0320_home', 'ch0321_home', 'ch0322_home',
  'ch0328_home', 'ch0368_home', 'ch0369_home', 'ch0379_home', 'ch0380_home',
];
const C04 = new Set(HALLS);

// label, filename, sub-key (audio 的廳在 lobbies 底下)
const FILES = [
  ['padding', 'lobby_balloon_padding.json', null],
  ['aspect', 'lobby_aspect_scale.json', null],
  ['audio', 'lobby_timeline_audio.json', 'lobbies'],
  ['ambient', 'lobby_ambient.json', 'lobbies'],
];

let pass = 0;
let failures = 0;
const ok = (cond, msg) => {
  if (cond) { pass++; console.log('PASS: ' + msg); }
  else { failures++; console.error('FAIL: ' + msg); }
};

const readJSON = (p) => JSON.parse(readFileSync(p, 'utf8'));
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

// 鍵序無關的 deep 相等字串（避免序列化順序造成假陽性）
function stable(o) {
  if (Array.isArray(o)) return '[' + o.map(stable).join(',') + ']';
  if (o && typeof o === 'object') {
    return '{' + Object.keys(o).sort().map((k) => JSON.stringify(k) + ':' + stable(o[k])).join(',') + '}';
  }
  return JSON.stringify(o);
}

// 載入兩邊的 {doc, halls}
function loadSide(dir) {
  const out = {};
  for (const [label, fname, sub] of FILES) {
    const doc = readJSON(join(dir, fname));
    out[label] = { doc, halls: sub ? (doc[sub] || {}) : doc };
  }
  return out;
}
const SIDES = { Assets: loadSide(AD), Player: loadSide(PD) };

// ---------------------------------------------------------------- 1) 覆蓋
for (const srcName of ['Assets', 'Player']) {
  for (const [label, fname, sub] of FILES) {
    const halls = SIDES[srcName][label].halls;
    const present = HALLS.filter((h) => has(halls, h));
    ok(present.length === 9,
      `${label} (${fname}) @${srcName}: 9/9 C04 覆蓋（實得 ${present.length}/9${present.length < 9 ? ' 缺 ' + HALLS.filter((h) => !has(halls, h)) : ''}）`);
  }
}

// ambient 空 list 必須有 no-ambient 證據（Assets 與 Player 雙邊）
const noAmbPath = join(PREP, 'c04_data_no_ambient.json');
ok(existsSync(noAmbPath), `ambient 證據檔存在：${noAmbPath}`);
const noAmb = existsSync(noAmbPath) ? readJSON(noAmbPath) : {};
for (const srcName of ['Assets', 'Player']) {
  const amb = SIDES[srcName].ambient.halls;
  const empty = HALLS.filter((h) => Array.isArray(amb[h]) && amb[h].length === 0);
  const noEvidence = empty.filter((h) => !(noAmb[h] && typeof noAmb[h].evidence === 'string' && noAmb[h].evidence.length > 0));
  ok(noEvidence.length === 0,
    `ambient @${srcName}: ${empty.length} 個空 list 廳 [${empty.join(', ')}] 全部在 c04_data_no_ambient.json 有 evidence${noEvidence.length ? '（缺 ' + noEvidence.join(', ') + '）' : ''}`);
}

// ------------------------------------------- 2) 既有廳逐鍵 vs 備份（雙邊）
for (const [label, fname, sub] of FILES) {
  const bakPath = join(AD, fname + SUFFIX);
  ok(existsSync(bakPath), `${label}: Assets 備份存在 ${fname}${SUFFIX}`);
  const bakDoc = existsSync(bakPath) ? readJSON(bakPath) : {};
  const bh = sub ? (bakDoc[sub] || {}) : bakDoc;
  const keys = Object.keys(bh).filter((k) => !C04.has(k));
  const changed = [];
  for (const k of keys) {
    for (const srcName of ['Assets', 'Player']) {
      const ch = SIDES[srcName][label].halls;
      if (!has(ch, k) || stable(ch[k]) !== stable(bh[k])) changed.push(`${srcName}:${k}`);
    }
  }
  ok(keys.length > 0 && changed.length === 0,
    `${label}: 既有 ${keys.length} 鍵/廳在 Assets 與 Player 皆逐鍵與備份相同${changed.length ? '（變動 ' + changed.slice(0, 5).join(', ') + '）' : ''}`);
}

// ----------------------------------------------------------- 3) 結構驗（雙邊）
function structureProblems(label, halls) {
  const bad = [];
  if (label === 'padding') {
    for (const h of HALLS) {
      const v = halls[h];
      for (const kind of ['talk', 'think']) {
        const d = v && v[kind];
        if (!d || typeof d !== 'object' || Array.isArray(d)) { bad.push(`${h}.${kind} 缺`); continue; }
        for (const side of ['L', 'R', 'T', 'B']) {
          const x = d[side];
          if (!isNum(x) || x < 0 || x > 600) bad.push(`${h}.${kind}.${side}=${JSON.stringify(x)}`);
        }
      }
    }
  } else if (label === 'aspect') {
    for (const h of HALLS) {
      const v = halls[h] || {};
      if (!isNum(v.narrow) || !isNum(v.wide)) bad.push(`${h}: narrow/wide 非數值`);
      const nodes = Array.isArray(v.nodes) ? v.nodes : [];
      const names = new Set(nodes.filter((n) => n && typeof n === 'object').map((n) => n.name));
      for (const need of ['Talk', 'Think']) if (!names.has(need)) bad.push(`${h}: nodes 缺 ${need}`);
      for (const n of nodes) {
        if (!n || typeof n !== 'object' || Array.isArray(n)) { bad.push(`${h}: node 非 dict`); continue; }
        for (const key of ['narrowAdd', 'wideAdd']) {
          const a = n[key];
          if (!(Array.isArray(a) && a.length === 3 && a.every(isNum)))
            bad.push(`${h}.${n.name}.${key}=${JSON.stringify(a)}`);
        }
      }
    }
  } else if (label === 'audio') {
    for (const h of HALLS) {
      const cues = (halls[h] || {}).cues;
      if (!Array.isArray(cues)) { bad.push(`${h}: cues 非 list`); continue; }
      for (const c of cues) {
        if (!c || typeof c !== 'object') { bad.push(`${h}: cue 非 dict`); continue; }
        // 2026-11-21：13 條外部 CAB 的 clip 已從 catalog 下載的 audio bundle 解析出真名，
        // 不再允許 resolved=false 例外；每一顆 clip（含 clips[] 陣列）都必須有 name。
        const list = Array.isArray(c.clip) ? c.clip : (Array.isArray(c.clips) ? c.clips : [c.clip]);
        for (const cl of list) {
          if (!cl || typeof cl !== 'object') { bad.push(`${h}: clip 非 dict`); continue; }
          if (!cl.name) bad.push(`${h}: clip 缺 name（pid ${cl.pid}）`);
        }
        if (!isNum(c.start) || c.start < 0) bad.push(`${h}: start=${JSON.stringify(c.start)}`);
        if (!isNum(c.duration) || c.duration <= 0) bad.push(`${h}: duration=${JSON.stringify(c.duration)}`);
        if (c.loop !== 0 && c.loop !== 1) bad.push(`${h}: loop=${JSON.stringify(c.loop)}`);
      }
    }
  } else if (label === 'ambient') {
    for (const h of HALLS) {
      const v = halls[h];
      if (!Array.isArray(v)) { bad.push(`${h}: 非 list`); continue; }
      for (const e of v) {
        if (!e || typeof e !== 'object' || typeof e.event !== 'string') bad.push(`${h}: 條目缺 event 字串`);
        else if (typeof e.resolved !== 'boolean') bad.push(`${h}: resolved 非布林`);
      }
    }
  }
  return bad;
}
for (const [label, fname, sub] of FILES) {
  const bad = [];
  for (const srcName of ['Assets', 'Player']) {
    for (const p of structureProblems(label, SIDES[srcName][label].halls)) bad.push(`${srcName}:${p}`);
  }
  ok(bad.length === 0,
    `${label}: 九廳結構通過（Assets+Player 雙邊）${bad.length ? ' → ' + bad.slice(0, 6).join('; ') : ''}`);
}

// ------------------------------------------- 4) Player 與 Assets 逐鍵相等
for (const [label, fname, sub] of FILES) {
  ok(stable(SIDES.Player[label].doc) === stable(SIDES.Assets[label].doc),
    `${label} (${fname}): Player 與 Assets 逐鍵相等（deep stable，鍵序無關）`);
}

console.log(`TOTAL: ${pass} PASS / ${failures} FAIL`);
if (failures) process.exit(1);
