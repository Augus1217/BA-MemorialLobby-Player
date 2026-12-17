// 回歸探針：PlaySoundManager 5 cue 接線（任務 B）。
// 驗三件事：
//   1. aru_home 的 5 個 PSM=1 cue 全部會被播放（不再是 continue 跳過），且順序/參數正確。
//   2. 既有 2,460 個 PSM=0 cue 的選取結果不變（對預先記錄的 GOLDEN_DIGEST 比對）。
//   3. app.js 原始碼不再有 `play_sound_manager === 1` 的無條件跳過。
//
// 做法：直接從 app.js 抽出 tickLobbyTimelineAudio 函式本體，用 new Function Execution，
// 以固定輸入（lobby_timeline_audio.json 的 2465 cue）驅動，記錄每一次 playSfxClip 呼叫。
// 用法：node tests/play_sound_manager_test.mjs → 全過 exit 0。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';
import crypto from 'node:crypto';

const root = path.resolve(import.meta.dirname, '..');
const app = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const tl = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_timeline_audio.json'), 'utf8'));

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); pass++; };

// ---- 抽出 tickLobbyTimelineAudio 本體（以大括號配對，註解內無大括號）----
const SIG = 'function tickLobbyTimelineAudio() {';
const s = app.indexOf(SIG);
ok(s >= 0, 'app.js 應含 tickLobbyTimelineAudio');
let depth = 0, end = -1;
for (let i = s + SIG.length - 1; i < app.length; i++) {
  if (app[i] === '{') depth++;
  else if (app[i] === '}') { depth--; if (depth === 0) { end = i + 1; break; } }
}
ok(end > s, '應能配對 tickLobbyTimelineAudio 的大括號');
const fnSrc = app.slice(s, end);
// 真的用引擎函式Execution，不是重寫一份邏輯
const dispatch = new Function('state', 'playSfxClip', `with (state) {\n${fnSrc}\n return tickLobbyTimelineAudio();\n}`);

// 以固定 virtual time (=1e9) 讓所有 cue 一次發完；delay 計算變成 0（start - t < 0）。
function runDispatch(cues) {
  const calls = [];
  const state = {
    tlAudioCues: cues.slice().sort((a, b) => a.start - b.start),
    tlAudioFired: 0,
    introVirtual: 1,
    animActive: false,
    introVirtualTime: 1e9,
  };
  dispatch(state, (name, o) => calls.push({ name, o }));
  return calls;
}

// 全部 2465 cue（固定輸入，順序由檔決定）
const allCues = [];
for (const lv of Object.values(tl.lobbies)) for (const c of lv.cues) allCues.push(c);
ok(allCues.length === 2465, `資料應 2465 cue，實得 ${allCues.length}`);
const psmCues = allCues.filter((c) => c.play_sound_manager === 1);
const normalCues = allCues.filter((c) => c.play_sound_manager !== 1);
ok(psmCues.length === 5 && normalCues.length === 2460,
  `PSM 應 5／一般 2460，實得 ${psmCues.length}/${normalCues.length}`);

// ---- 1. 5 個 PSM cue 全部被播放 ----
{
  const calls = runDispatch(psmCues);
  ok(calls.length === 5, `5 個 PSM cue 應全部播放（5 次 playSfxClip），實得 ${calls.length} 次`);
  // 固定預期（依 lobby_timeline_audio.json aru_home，start 升冪）：名稱、volume、pitch
  const expected = [
    { name: 'SE_Phone_01',  volume: 0.5299999713897705,    pitch: 1.0 },
    { name: 'SE_HangUp_02', volume: 0.23000000417232513,   pitch: 2.0 },
    { name: 'SFX_Swing_01', volume: 0.12999999523162842,   pitch: 2.0 },
    { name: 'SFX_Swing_03', volume: 0.019999999552965164,  pitch: 2.0 },
    { name: 'SFX_Swing_02', volume: 0.009999999776482582,  pitch: 3.0 },
  ];
  expected.forEach((e, i) => {
    const got = calls[i];
    ok(got && got.name === e.name, `PSM cue#${i} 應播 ${e.name}，實得 ${got && got.name}`);
    ok(got && Math.abs(got.o.volume - e.volume) < 1e-9, `PSM cue#${i} volume 應 ${e.volume}`);
    ok(got && got.o.pitch === e.pitch, `PSM cue#${i} pitch 應 ${e.pitch}`);
    ok(got && got.o.delay === 0, `PSM cue#${i} delay 應 0（virtual time 趕過 start）`);
  });
}

// ---- 2. 既有 2460 cue 選取結果不變（固定輸入比對 golden digest）----
{
  // GOLDEN_DIGEST：改動前從同一函式、同一固定輸入算得（只含 PSM=0 的非跳過 cue）。
  // 任何對既有 cue 分派路徑的改變都會讓 digest 漂移。
  const GOLDEN_DIGEST = '0463e253e533e0e3d0b8617fe8027a8c061d34d04dd10f55d5338fc5e1fd257d';
  const calls = runDispatch(allCues);
  // 呼叫序列 = 全部 cue 的 sorted 順序中去掉被 continue 者；改動後 5 個 PSM 也進來。
  const sorted = allCues.slice().sort((a, b) => a.start - b.start);
  ok(sorted.length === calls.length, `全部 2465 cue 應各產生一次播放，實得 ${calls.length}`);
  // 只取非 PSM 的呼叫（依 sorted 順序對位，PSM cue 也各佔一次呼叫）
  const rows = [];
  sorted.forEach((c, i) => {
    if (c.play_sound_manager === 1) return;
    const call = calls[i];
    const cl = Array.isArray(c.clip) ? c.clip[0] : c.clip;
    ok(call && call.name === cl.name, `非 PSM cue 對位失敗 @${i}: ${cl.name}`);
    rows.push([call.name, call.o.volume, call.o.pitch, call.o.clipIn, call.o.delay].join('|'));
  });
  rows.sort();
  const digest = crypto.createHash('sha256').update(rows.join('\n')).digest('hex');
  ok(rows.length === 2460, `非 PSM 播放列應 2460，實得 ${rows.length}`);
  ok(digest === GOLDEN_DIGEST,
    `既有 2460 cue 選取結果應不變；golden=${GOLDEN_DIGEST} got=${digest}`);
}

// ---- 3. 原始碼不再有無条件 skip ----
{
  const skipRe = /play_sound_manager\s*===\s*1\s*\)\s*continue/;
  ok(!skipRe.test(app), 'app.js 不應再有 `play_sound_manager === 1` 的無條件 continue 跳過');
  ok(/playSfxClip\(cl\.name, \{ volume: c\.volume/.test(app),
    'PSM cue 應與一般 cue 共用 playSfxClip 播放路徑');
}

console.log(`play_sound_manager_test: ${pass} 斷言通過`);
