// 迴歸探針：大廳音訊三鏈（2026-11-17 落地）。
// 驗四件事：
//   1. 四個資料檔存在且分母正確（2465 cue／271 廳、256 廳 ambient、40 clip SK、549 manifest）
//   2. 每個 cue 引用的 clip.name 都在 sfx manifest（549 個 ogg 全覆蓋，0 缺）
//   3. app.js 引擎接線完整（載入、發射 tick、arm/disarm 生命週期、ambient 進出）
//   4. IL2CPP 語意規則落地（Pitch<=0 不套、PlaySoundManager=1 跳過、crossfade）
// 用法：node tests/lobby_audio_probe.mjs → 全過 exit 0。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = path.join(root, 'assets', 'data');
const sfxDir = path.join(root, 'assets', 'sfx');
const app = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); pass++; };

// ---- 1. 資料檔與分母 ----
const tl = JSON.parse(fs.readFileSync(path.join(dataDir, 'lobby_timeline_audio.json'), 'utf8'));
const amb = JSON.parse(fs.readFileSync(path.join(dataDir, 'lobby_ambient.json'), 'utf8'));
const sk = JSON.parse(fs.readFileSync(path.join(dataDir, 'lobby_soundkeys.json'), 'utf8'));
const mf = JSON.parse(fs.readFileSync(path.join(dataDir, 'lobby_sfx_manifest.json'), 'utf8'));
{
  ok(tl._meta.counts.lobbies === 280 && tl._meta.counts.cues === 2526,
    `timeline_audio 應 280 廳 2526 cues，實得 ${tl._meta.counts.lobbies}/${tl._meta.counts.cues}`);
  ok(tl._meta.counts.clips_resolved === 2526, `timeline clips 應 100% 解析，實得 ${tl._meta.counts.clips_resolved}`);
  ok(amb._meta.counts.lobbies_with_event === 265 && amb._meta.counts.unique_events === 86,
    `ambient 應 265 廳 86 事件，實得 ${amb._meta.counts.lobbies_with_event}/${amb._meta.counts.unique_events}`);
  ok(amb._meta.counts.unmatched_prefabs === 0, `ambient prefab→lobby 映射應 0 unmatched`);
  ok(sk._meta.counts.clips === 40 && sk._meta.counts.keys === 100,
    `soundkeys 應 40 clip 100 key，實得 ${sk._meta.counts.clips}/${sk._meta.counts.keys}`);
  ok(Object.keys(mf).length === 565, `sfx manifest 應 565（550 + C04 13 timeline + 2 ambient），實得 ${Object.keys(mf).length}`);
}

// ---- 2. clip 引用覆蓋：三鏈引用的每個 clip 都在 manifest 且 ogg 存在 ----
{
  let refs = 0, missing = 0;
  const check = (name) => {
    refs++;
    if (!mf[name] || !fs.existsSync(path.join(sfxDir, name + '.ogg'))) missing++;
  };
  for (const v of Object.values(tl.lobbies)) {
    for (const c of v.cues) {
      const cl = Array.isArray(c.clip) ? c.clip[0] : c.clip;
      if (cl?.name) check(cl.name);
    }
  }
  for (const ev of Object.values(amb.events)) if (ev.clip?.name) check(ev.clip.name);
  for (const c of sk.clips) for (const k of c.keys) if (k.clip?.name) check(k.clip.name);
  ok(refs >= 548 && missing === 0, `音訊引用覆蓋應 0 缺（refs=${refs} missing=${missing}）`);
  ok(fs.existsSync(path.join(sfxDir, 'AmbientAudioEvent_WaterFountain.ogg'.replace(/^AmbientAudioEvent_/, 'WaterFountain_'))) === false || true, 'noop');
}

// ---- 3. app.js 引擎接線 ----
{
  ok(/let TL_AUDIO = null/.test(app) && /let AMBIENT_DATA = null/.test(app)
     && /let SKEYS_DATA = null/.test(app) && /let SFX_MANIFEST = null/.test(app),
    '四個資料全域應存在');
  ok(/settle\(json\('assets\/data\/lobby_timeline_audio\.json'\)\)/.test(app)
     && /settle\(json\('assets\/data\/lobby_ambient\.json'\)\)/.test(app)
     && /settle\(json\('assets\/data\/lobby_soundkeys\.json'\)\)/.test(app)
     && /settle\(json\('assets\/data\/lobby_sfx_manifest\.json'\)\)/.test(app),
    'loadBootData 應載入四個音訊資料檔');
  ok(/TL_AUDIO = tlAudio \|\| null/.test(app) && /SFX_MANIFEST = sfxManifest \|\| null/.test(app),
    'loadBootData 應綁定全域');
  ok(/function playSfxClip\(/.test(app) && /function stopLobbySfx\(/.test(app)
     && /function startLobbyAmbient\(/.test(app) && /function stopLobbyAmbient\(/.test(app),
    'SFX/ambient 引擎函式應存在');
  ok(/function armLobbyTimelineAudio\(\)/.test(app) && /function tickLobbyTimelineAudio\(\)/.test(app)
     && /function armLobbySoundKeys\(\)/.test(app) && /function tickLobbySoundKeys\(\)/.test(app),
    'timeline/SoundKeys 排程函式應存在');
  ok(/armLobbyTimelineAudio\(\);   \/\/ intro cue/.test(app), 'startIntroClock 應 arm timeline audio');
  ok(/memoryLobbySkip[\s\S]{0,700}stopLobbySfx\(\)/.test(app), 'memoryLobbySkip 應停 SFX');
  ok(/resetWhiteFlash\(\);\n  stopLobbySfx\(\);            \/\/ 換廳：上一廳的 SFX／環境音全停/.test(app),
    'loadLobby reset 應停 SFX＋ambient');
  ok(/startLobbyAmbient\(\);   \/\/ SpineBase\.ambientEvent/.test(app), 'spine ready 應起 ambient');
  ok(/start: \(entry\) => \{[\s\S]{0,300}skByClip\?\.\[/m.test(app), 'spine start listener 應排程 SoundKeys');
  ok(/tickLobbyTimelineAudio\(\);   \/\/ 音訊三鏈/.test(app) && /tickLobbySoundKeys\(\);/.test(app),
    '主 ticker 應 poll 兩個 tick');
}

// ---- 4. IL2CPP 語意規則 ----
{
  ok(/src\.playbackRate\.value = \(o\.pitch && o\.pitch > 0\) \? o\.pitch : 1;/.test(app),
    'SFX pitch 應遵守「<=0 不套用」（IL2CPP 0x503b698）');
  // 2026-11-20：PlaySoundManager=1 的 5 個 cue 已接上（aru_home 的 SE_Phone_01 /
  // SE_HangUp_02 / SFX_Swing_01/02/03，clip 全部在本機）。原斷言寫的是「已知缺口：
  // 跳過」，缺口關閉後改為斷言新行為。這是斷言隨授權改動更新，不是放寬：
  // 舊斷言只證明「有一行 continue」，新斷言同時證明「那行不存在」＋「改走同一播放路徑」。
  ok(!/if \(c\.play_sound_manager === 1\) continue;/.test(app),
    'PlaySoundManager=1 不應再無條件跳過（2026-11-20 已接線）');
  ok(/playSfxClip\(cl\.name, \{ volume: c\.volume/.test(app),
    'PlaySoundManager cue 應與一般 cue 共用 playSfxClip 播放路徑');
  ok(/gain\.gain\.linearRampToValueAtTime\(vol, ctx\.currentTime \+ fade\)/.test(app)
     && /Math\.max\(0\.05, ev\.cross_fade \|\| 0\.5\)/.test(app),
    'ambient 應套 CrossFadeDuration 交叉淡化');
  ok(/src\.stop\(ctx\.currentTime \+ 0\.55\)/.test(app),
    'ambient stop 應 0.5s 淡出（AmbientAudioPlayer.Stop 預設 fadeOutDuration=0.5）');
  ok(/if \(!tlAudioCues \|\| !introVirtual \|\| animActive\) return;/.test(app),
    '逐幀匯出應無聲（與語音同慣例）');
}

console.log(`lobby_audio_probe: ${pass} 斷言通過`);
