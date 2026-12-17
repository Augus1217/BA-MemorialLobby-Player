// 音訊語意終審回歸探針（2026-11-20）。
// 依 verdict（/home/augus/BA-Agent-Output39/data/prep/audio_semantics_verdict.json，verdict=PARTIAL）
// 斷言已證的兩件事，全部純 node、唯讀既有檔案（不下載、不改產品檔、不執行任何補救指令）：
//
//   A. CH0334 事件→clip 規則＝il2cpp 事件表查表（XXHash32→VoiceSpineExcel→LoadVoiceAsync→
//      SoundManager.PlayVoice），不是 {name}_{index} 字串規則；skel EventData.audioPath 不是
//      解析來源（dump.cs 無 SpineAudioManager/PlayEventAudio；JP media 無 ch0334_memoriallobby_2.ogg）。
//      舊廳（CH0113 對照組）Path≡id 恆等；CH0334 的 _2/_2_1A 最終 Path 需 VoiceSpine Excel
//      表（本機無 rows，不可判定）。Player 現行 validVoices 過濾＝_2/_2_1A 靜默、_2_1/_2_2
//      正常播，與「不虛接不存在檔案」一致——探針斷言此行為保持不變。
//   B. SoundManager 對 5 個 play_sound_manager=1 cue 的四項差異全 NO_MATTERS（Player 資料檔
//      逐項重驗：2526 cue sync_end 全 0、無任何 cue 帶 mixer snapshot、5 cue GroupId 0..4 各異
//      不互搶、psm cue 與普通 cue 走同一條 playSfxClip 直達 destination）。
//
// 證據來源（唯讀）：
//   /home/augus/Downloads/il2cpp_d/dump.cs                      il2cpp dump（verdict 引用的行號錨點）
//   /home/augus/BA-MemorialLobby-Assets/assets/voice/JP_CH*     JP media 真值（.ogg）
//   assets/spine/CH0334_home/CH0334_home.skel 等                spine 二進制（byte-scan 事件字串）
//   assets/data/voice_index.json / lobby_timeline_audio.json    Player 產品資料
//   /home/augus/BA-Agent-Output39/data/prep/audio_semantics_verdict.json
//
// 範圍說明：UNRESOLVED 四條終局（1 CONFIRMED／3 EXCLUDED，unresolved_final.json）與 C04
// dependency 的補救指令（c04_dependency_verdict.json next_commands A–D）依任務規則「不執行、
// 僅記錄」，不在本音訊探針斷言範圍；本探針只證音訊語意。
//
// 用法：node tests/audio_semantics_test.mjs → 全過 exit 0。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const DUMP_CS = '/home/augus/Downloads/il2cpp_d/dump.cs';
const MEDIA = '/home/augus/BA-MemorialLobby-Assets/assets/voice';
const VERDICT = '/home/augus/BA-Agent-Output39/data/prep/audio_semantics_verdict.json';

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); pass++; };
const uniq = (a) => [...new Set(a)];

// ---------- A. dump.cs：事件表查表鏈的類別錨點 ----------
ok(fs.existsSync(DUMP_CS), `dump.cs 應存在：${DUMP_CS}`);
const dump = fs.readFileSync(DUMP_CS, 'utf8');
const has = (needle, msg) => ok(dump.includes(needle), msg);
// AudioService 入口（verdict evidence 1：dump.cs:744460/744463）
has('public static void PlaySpineVoice(string voiceId)',
    'dump.cs 應含 AudioService.PlaySpineVoice（語音 id 入口）');
has('public static void CreateTimelineVoicePlayInfo(string voiceId',
    'dump.cs 應含 AudioService.CreateTimelineVoicePlayInfo');
// AudioData.TryGetSpineVoice（dump.cs:608345）
has('public bool TryGetSpineVoice(uint idHash, out VoiceSpineExcel excel)',
    'dump.cs 應含 AudioData.TryGetSpineVoice(uint idHash,...)');
// VoiceSpineExcelRepository（dump.cs:733087 區）
has('public class VoiceSpineExcelRepository : BaseExcelRepository<VoiceSpineExcelRepository, VoiceSpineDBSchema, VoiceSpineExcel>',
    'dump.cs 應含 VoiceSpineExcelRepository 定義');
has('public Nullable<VoiceSpineExcel> SelectFirst_Id(uint id',
    'dump.cs 應含 VoiceSpineExcelRepository.SelectFirst_Id(uint id)');
// XXHashService.CalculateHash＝XXHash32（dump.cs:477285）
has('public static class XXHashService', 'dump.cs 應含 XXHashService');
has('public static uint CalculateHash(string name)',
    'dump.cs 應含 XXHashService.CalculateHash(string)=XXHash32');
// MediaService.LoadVoiceAsync（dump.cs:372204，AudioType 14=OGG）
has('public static void LoadVoiceAsync(string file, Action<AudioClip> onComplete, AudioType audioType = 14)',
    'dump.cs 應含 MediaService.LoadVoiceAsync(..., AudioType 14=OGG)');
// VoiceSpineExcel flatbuffer 欄位：Id/Nation[]/Path[]/SoundVolume[]（verdict evidence 2）
has('Offset<VoiceSpineExcel> EndVoiceSpineExcel', 'dump.cs 應含 VoiceSpineExcel flatbuffer builder');
has('AddNation(FlatBufferBuilder builder, VectorOffset NationOffset)',
    'VoiceSpineExcel 應含 Nation[] 欄位');
has('AddPath(FlatBufferBuilder builder, VectorOffset PathOffset)',
    'VoiceSpineExcel 應含 Path[] 欄位');
has('AddSoundVolume(FlatBufferBuilder builder, VectorOffset SoundVolumeOffset)',
    'VoiceSpineExcel 應含 SoundVolume[] 欄位');
// spine-unity 內建事件音訊播放器未隨遊戲出貨（verdict evidence 5：grep=0）
ok(!/SpineAudioManager|PlayEventAudio/.test(dump),
    'dump.cs 全文不得出現 SpineAudioManager/PlayEventAudio（遊戲不播 skel audioPath）');

// ---------- A. skel byte-scan：事件字串與 EventData.audioPath ----------
// Spine 二進制字串為 length-prefixed UTF-8；latin1 視圖 + 子字串掃描足以列舉 id 字串
// （verdict 對 CH0334 事件表 8 條的獨立解析與此法一致；此處只斷言字串層事實，不重剖時間軸）。
const scanSkel = (skelPath, charId) => {
  ok(fs.existsSync(skelPath), `skel 應存在：${skelPath}`);
  const text = fs.readFileSync(skelPath).toString('latin1');
  const re = new RegExp(charId + '_MemorialLobby[a-zA-Z0-9_]*', 'g');
  const ids = uniq(text.match(re) || []).sort();
  const audioPathIds = ids.filter((s) => text.includes(s + '.ogg'));
  return { ids, audioPathIds };
};
{
  const { ids, audioPathIds } = scanSkel(
      path.join(root, 'assets/spine/CH0334_home/CH0334_home.skel'), 'CH0334');
  for (const suffix of ['_2', '_2_1', '_2_1A', '_2_2']) {
    ok(ids.includes('CH0334_MemorialLobby' + suffix),
        `CH0334 skel 應含事件/frame 字串 CH0334_MemorialLobby${suffix}`);
  }
  ok(ids.length === 10,
      `CH0334 skel distinct id 應 10（8 事件表＋_2_1A/_2_2 兩個 frame 覆寫），實得 ${ids.length}`);
  ok(audioPathIds.length === 8 && audioPathIds.includes('CH0334_MemorialLobby_2'),
      `CH0334 skel EventData audioPath 應 8 條且含 _2（skel 自帶 CH0334_MemorialLobby_2.ogg 欄位），
       實得 ${audioPathIds.length}`);
  ok(!audioPathIds.includes('CH0334_MemorialLobby_2_1A') &&
     !audioPathIds.includes('CH0334_MemorialLobby_2_2'),
     '_2_1A/_2_2 僅作 frame String 覆寫出現，不在 EventData audioPath 集');
}
{
  const { ids } = scanSkel(
      path.join(root, 'assets/spine/CH0113_home/CH0113_home.skel'), 'CH0113');
  ok(ids.length === 9, `CH0113（對照組）skel 事件應 9 條，實得 ${ids.length}`);
  ok(uniq(ids.map((s) => s.toLowerCase())).length === 9, 'CH0113 skel 事件 id 不得重複');
  // Path≡id 恆等：skel 9 事件 ≡ media 9 檔（下方 A 段媒體斷言逐一對上）
}

// ---------- A. JP media 真值 ----------
const mediaIds = (folder) => uniq(fs.readdirSync(path.join(MEDIA, folder))
    .filter((f) => f.toLowerCase().includes('memoriallobby') && f.endsWith('.ogg'))
    .map((f) => f.replace(/\.ogg$/, '').toLowerCase()));
{
  const m334 = mediaIds('JP_CH0334');
  const expected = ['ch0334_memoriallobby_1_1', 'ch0334_memoriallobby_1_2',
    'ch0334_memoriallobby_2_1', 'ch0334_memoriallobby_2_2',
    'ch0334_memoriallobby_3_1', 'ch0334_memoriallobby_3_2',
    'ch0334_memoriallobby_4', 'ch0334_memoriallobby_5'];
  ok(m334.length === 8, `JP_CH0334 memoriallobby .ogg 應恰 8 檔，實得 ${m334.length}`);
  ok(uniq(m334).join('|') === expected.join('|'),
      `JP_CH0334 memoriallobby 集合應＝8 個 _2_1/_2_2 型後綴檔，實得 ${m334.join(',')}`);
  ok(!m334.includes('ch0334_memoriallobby_2'),
      'JP media 不得有 ch0334_memoriallobby_2.ogg（證明遊戲不走 skel audioPath）');
  ok(!m334.includes('ch0334_memoriallobby_2_1a'),
      'JP media 不得有 ch0334_memoriallobby_2_1a.ogg（_2_1A 由 VoiceSpine 表決定最終 Path）');
  const m113 = mediaIds('JP_CH0113');
  ok(m113.length === 9 && m113.includes('ch0113_memoriallobby_2'),
      `JP_CH0113 memoriallobby .ogg 應 9 檔且含 ch0113_memoriallobby_2.ogg（對照組 Path≡id），實得 ${m113.length}`);
}

// ---------- A. Player 資料與接線（行為保持不變） ----------
const app = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const voiceIdx = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/voice_index.json'), 'utf8'));
{
  // voice_index.json 與媒體同構（app.js:2339 註解＝「characterId -> 該角色語音檔名清單」）
  const v334 = voiceIdx['CH0334'];
  ok(Array.isArray(v334) && v334.length === 8, `voice_index.CH0334 應 8 檔，實得 ${v334?.length}`);
  ok(!v334.includes('ch0334_memoriallobby_2.ogg'),
      'voice_index.CH0334 不得含不存在的 ch0334_memoriallobby_2.ogg');
  ok(v334.includes('ch0334_memoriallobby_2_1.ogg') && v334.includes('ch0334_memoriallobby_2_2.ogg'),
      'voice_index.CH0334 應含 _2_1/_2_2');
  const v113 = voiceIdx['CH0113'];
  ok(v113.length === 9 && v113.includes('ch0113_memoriallobby_2.ogg'),
      'voice_index.CH0113 應 9 檔（含 _2）');
  // app.js:9134 的 validVoices 語意原樣重放：skel 會發的 10 個 id 過濾後＝恰播 8、靜默 2
  const valid = new Set(v334.map((f) => f.toLowerCase().replace(/\.ogg$/, '')));
  const skelIds = ['CH0334_MemorialLobby_1_1', 'CH0334_MemorialLobby_1_2', 'CH0334_MemorialLobby_2',
    'CH0334_MemorialLobby_2_1', 'CH0334_MemorialLobby_2_1A', 'CH0334_MemorialLobby_2_2',
    'CH0334_MemorialLobby_3_1', 'CH0334_MemorialLobby_3_2', 'CH0334_MemorialLobby_4',
    'CH0334_MemorialLobby_5'];
  const played = skelIds.map((s) => s.toLowerCase()).filter((s) => valid.has(s));
  const skipped = skelIds.map((s) => s.toLowerCase()).filter((s) => !valid.has(s));
  ok(played.length === 8 && skipped.join('|') === 'ch0334_memoriallobby_2|ch0334_memoriallobby_2_1a',
      `validVoices 應讓 _2/_2_1A 靜默、其餘 8 播（verdict gaps[0] 維持不變），實得 skip=${skipped.join(',')}`);
  // 播出去的每個 id 都有實際媒體檔（不虛接）
  for (const id of played) {
    ok(fs.existsSync(path.join(MEDIA, 'JP_CH0334', id + '.ogg')),
        `Player 會播的 ${id} 必須有實際 .ogg`);
  }
  // 接線與註解（本任務寫入的終審註解要真的在場）
  ok(app.includes('if (validVoices && !validVoices.has(voiceId.toLowerCase())) return;'),
      'app.js 應保留 validVoices 過濾（onAnimationEvent）');
  ok(app.includes('事件表查表') && app.includes('VoiceSpineExcel') &&
     app.includes('切勿虛接不存在的 ch0334_memoriallobby_2.ogg'),
      'app.js 應含 CH0334 事件表規則終審註解（rule 3）');
}

// ---------- B. SoundManager 四項 NO_MATTERS（Player 資料檔逐項重驗） ----------
const tl = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_timeline_audio.json'), 'utf8'));
{
  const cues = [];
  for (const [lobby, v] of Object.entries(tl.lobbies)) {
    for (const c of v.cues) cues.push({ lobby, ...c });
  }
  ok(cues.length === 2526, `資料應 2526 cue（2465 既有 + 61 C04），實得 ${cues.length}`);
  // (4) SyncEndTimeByClipLength：全庫 {0:2526} → 一次都沒啟用
  const dist = {};
  for (const c of cues) dist[c.sync_end] = (dist[c.sync_end] || 0) + 1;
  ok(dist['0'] === 2526, `sync_end 分佈應 {0:2526}，實得 ${JSON.stringify(dist)}`);
  // (2) ducking：無任何 cue 帶 mixer snapshot 欄位 → cue 級 duck 無觸發資料
  const snapKeys = uniq(cues.flatMap((c) => Object.keys(c)))
      .filter((k) => /snapshot|mixer/i.test(k));
  ok(snapKeys.length === 0, `cue 欄位不得含 snapshot/mixer 類鍵（全 null），實得 ${snapKeys}`);
  // (3) voice limit：5 個 psm=1 cue 全在 aru_home、GroupId 0..4 各異 → 不互搶
  const psm = cues.filter((c) => c.play_sound_manager === 1);
  ok(psm.length === 5 && uniq(psm.map((c) => c.lobby)).join(',') === 'aru_home',
      `psm=1 應恰 5 且全在 aru_home，實得 ${psm.length}/${uniq(psm.map((c) => c.lobby))}`);
  ok(JSON.stringify(psm.map((c) => c.group_id).sort((a, b) => a - b)) === '[0,1,2,3,4]',
      `psm cue GroupId 應各異 0..4，實得 ${psm.map((c) => c.group_id)}`);
  // 接線：psm cue 與普通 cue 走同一條 playSfxClip 直達 destination（無 bus 節點）
  ok(app.includes('src.connect(gain).connect(ctx.destination)'),
      'app.js playSfxClip 應直達 destination（5 cue 與 2521 cue 同路）');
  const SIG = 'function tickLobbyTimelineAudio() {';
  const s = app.indexOf(SIG);
  ok(s >= 0, 'app.js 應含 tickLobbyTimelineAudio');
  const fnSrc = app.slice(s, app.indexOf('function armLobbySoundKeys', s));
  ok(!/play_sound_manager\s*===/.test(fnSrc),
      'tickLobbyTimelineAudio 不得再依 play_sound_manager 分流（5 cue 同路）');
  ok(fnSrc.includes('audio_semantics_verdict.json') &&
     fnSrc.includes('NO_MATTERS'),
      'tickLobbyTimelineAudio 應含四項 NO_MATTERS 終審註解');
  ok(!app.includes('blockers_verdict.json'),
      'app.js 不得再引用已終審的 blockers_verdict.json（音訊區兩處已更新為終審結論）');
}

// ---------- verdict 檔本身：結論與 impl_rule ----------
{
  ok(fs.existsSync(VERDICT), `verdict 檔應存在：${VERDICT}`);
  const v = JSON.parse(fs.readFileSync(VERDICT, 'utf8'));
  ok(v.verdict === 'PARTIAL', `audio_semantics verdict 應 PARTIAL，實得 ${v.verdict}`);
  ok(v.ch0334_rule.includes('事件表查表') && v.ch0334_rule.includes('XXHashService.CalculateHash'),
      'verdict.ch0334_rule 應記「事件表查表」規則與 XXHash32 鏈');
  ok(Array.isArray(v.soundmanager) && v.soundmanager.length === 4,
      `verdict.soundmanager 應 4 項，實得 ${v.soundmanager?.length}`);
  for (const item of v.soundmanager) {
    ok(item.verdict === 'NO_MATTERS' && item.impl_rule === null,
        `SoundManager「${item.item}」應 NO_MATTERS 且 impl_rule=null（規則 2：不實作）`);
  }
  ok(String(v.gaps?.[0] || '').includes('維持不變是安全解'),
      'verdict gaps[0] 應明示 Player 現行行為維持不變是安全解');
}

// ---------- C. PlayableTrack blend-in/out 與整軌 muted（GCL v3 row14/16/20）----------
// 來源：gap_closure_ledger_v3.json（333 條 ndist>1 INERT 逐值處置）翻出的 3 條真缺口。
// 資料：dump_lobby_timeline_audio.py:105-119 抽 m_BlendInDuration/m_BlendOutDuration/m_Muted；
// Player：app.js:2456-2466 gain ramp、2458 muted gain=0、2570-2573 傳入 playSfxClip。
{
  const AUDIO = path.join(root, 'assets/data/lobby_timeline_audio.json');
  const DUMP_PY = '/home/augus/BA-MemorialLobby-Assets/scripts/dump_lobby_timeline_audio.py';
  const data = JSON.parse(fs.readFileSync(AUDIO, 'utf8'));
  const app = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
  const dumpSrc = fs.readFileSync(DUMP_PY, 'utf8');

  const all = [];
  for (const [lobby, v] of Object.entries(data.lobbies || {})) {
    for (const c of v.cues || []) all.push({ lobby, c });
  }
  ok(all.length === 2526, `timeline cue 應 2526（2465 既有 + 61 C04），實得 ${all.length}`);
  ok(all.every(({ c }) => 'blend_in' in c && 'blend_out' in c && 'muted' in c),
     '每一顆 cue 都應有 blend_in / blend_out / muted 三個鍵');

  // 非預設 blend：全庫恰好 9 顆，分佈 aru×3 / kirino×2 / mutsuki_newyear×2 / utaha×2。
  const nonDefault = all.filter(({ c }) => (c.blend_in > 0) || (c.blend_out > 0));
  ok(nonDefault.length === 9, `非預設 blend 應 9 顆，實得 ${nonDefault.length}`);
  const byHall = {};
  for (const { lobby } of nonDefault) byHall[lobby] = (byHall[lobby] || 0) + 1;
  assert.deepStrictEqual(byHall,
    { aru_home: 3, kirino_home: 2, mutsuki_newyear_home: 2, utaha_home: 2 });
  pass++;
  const vals = uniq(nonDefault.flatMap(({ c }) => [c.blend_in, c.blend_out])
    .filter((x) => x > 0)).sort((a, b) => a - b);
  assert.deepStrictEqual(vals, [0.0666667, 0.1, 0.1333333, 0.2]);
  pass++;

  // 整軌 muted：全庫恰好 1 顆，kayoko_home 'Sound' / UI_FX_BG_Rain_L。
  const muted = all.filter(({ c }) => c.muted);
  ok(muted.length === 1, `muted cue 應 1 顆，實得 ${muted.length}`);
  ok(muted[0]?.lobby === 'kayoko_home', `muted cue 應在 kayoko_home，實得 ${muted[0]?.lobby}`);
  ok(muted[0]?.c?.track === 'Sound', `muted cue track 應 Sound，實得 ${muted[0]?.c?.track}`);
  ok(muted[0]?.c?.clip?.name === 'UI_FX_BG_Rain_L',
     `muted cue clip 應 UI_FX_BG_Rain_L，實得 ${muted[0]?.c?.clip?.name}`);
  ok(muted[0]?.c?.clip?.resolved === true, 'muted cue 的 clip 應已解析（不是缺檔）');

  // 抽取端：dump 腳本必須讀三個欄位。
  ok(dumpSrc.includes('m_BlendInDuration') && dumpSrc.includes('m_BlendOutDuration') &&
     dumpSrc.includes('m_Muted'),
     'dump_lobby_timeline_audio.py 應抽 m_BlendInDuration / m_BlendOutDuration / m_Muted');

  // Player 端：三條實作標記必須存在。
  ok(app.includes('const bIn = o.blend_in') && app.includes('const bOut = o.blend_out'),
     'app.js 應以 o.blend_in / o.blend_out 算 ramp 長度');
  ok(app.includes('if (o.muted)') && app.includes('gain.gain.value = 0'),
     'app.js 應對 muted cue 設 gain=0');
  ok(app.includes('muted: !!c.muted') && app.includes('blend_in: c.blend_in') &&
     app.includes('blend_out: c.blend_out'),
     'tickLobbyTimelineAudio 應把 muted / blend_in / blend_out 傳進 playSfxClip');
}

console.log(`audio_semantics_test.mjs：${pass} 斷言全過`);
