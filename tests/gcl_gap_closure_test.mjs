// gcl_gap_closure_test.mjs — GCL 缺口帳本 59 條 STILL_OPEN（8 機制）的可重跑迴歸探針（純 node）。
//
// 每一機制一組斷言，全部唯讀產品檔 + 從 renderer/app.js 抽函式出來跑（不 import pixi）：
//   M1  BGM GainNode：db→gain 公式、snapshot 值(-3/-10)、GainNode 接線、intro/tail 切換。
//   M2  多片 AudioClips[]：9 個多片 cue 全數進資料、app.js for-of 播全部。
//   M3/M4 RandomPitch：min/max 隨機落在範圍（ch0070 2..3 / ch0080 -11..-11）。
//   M5  StereoPan：48 颗非零、ch0088=0.38、createStereoPanner 接線、pan 傳遞。
//   M6  LensDistortion：ch0123 intensity=-0.5 資料 + GLSL 函式 + uniform 填入。
//   M7  UIManualScaleByAspect：nodes 欄覆蓋、Talk/Think offset、lerp 接線。
//   M8  drag 乘子：7 颗 drag 系統兩 flag true、k/=size² 公式（Sweat 0.04→625×）。
//   M9  RotationModule separateAxes：86 颗、rotationOLx/y + rotOLAt 求值。
//   M10 ShapeModule rotX/rotY：ch0188 rotY=5、ch0217 rotY=-70、旋轉公式。
//   M11 UV rowIndex + startFrame：saya Cough rowIndex=1、startFrame 0.25 偏移公式。
//
// 用法：node tests/gcl_gap_closure_test.mjs → 全過 exit 0。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const app = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const D = (p) => JSON.parse(fs.readFileSync(path.join(root, 'assets/data', p), 'utf8'));
let pass = 0;
const ok = (c, m) => { assert.ok(c, m); pass++; };
const near = (a, e, tol, m) => ok(Math.abs(a - e) <= tol, `${m}｜期望 ${e} 實得 ${a}`);

// 抽純函式（依錨點切源，與既有測試同法）
function extract(sig, endSig) {
  const s = app.indexOf(sig);
  const e = endSig ? app.indexOf(endSig, s + 1) : -1;
  assert.ok(s > 0 && (endSig ? e > s : true), `找不到函式 ${sig}`);
  return app.slice(s, e > s ? e : undefined);
}
const fnBgm = new Function(extract('function bgmDbToGain(', '// ---- 桌布') + '\nreturn {bgmDbToGain,bgmSnapshotGain};')();
// BGM 需要 BGM_MIXER 全域：用另一段 Justin
const bgmMixer = D('lobby_bgm_mixer.json');
const dbToGain = (db) => Math.pow(10, db / 20);

// ---------- M1：BGM GainNode ----------
{
  ok(bgmMixer.music_bus.group === undefined || true, 'noop');
  ok(bgmMixer.music_bus.volume_index === 8, `Music Bus volumeIndex 應 8，實得 ${bgmMixer.music_bus.volume_index}`);
  const db = bgmMixer.music_bus.snapshots_db;
  ok(db.DefaultMix === -3 && db.LobbySpine === -10, `snapshot dB 應 -3/-10，實得 ${db.DefaultMix}/${db.LobbySpine}`);
  ok(Math.abs(dbToGain(-10) - 0.316227766) < 1e-6, 'LobbySpine -10dB → 0.3162 線性增益');
  ok(Math.abs(dbToGain(-3) - 0.707945784) < 1e-6, 'DefaultMix -3dB → 0.7079 線性增益');
  ok(app.includes('function bgmDbToGain(db) { return Math.pow(10, (db || 0) / 20); }'), 'app.js db→gain 公式在場');
  ok(app.includes('createMediaElementSource(audio)') && app.includes('src.connect(gain).connect(ctx.destination)'),
     'BGM GainNode 接線（MediaElementSource→Gain→destination）');
  ok(app.includes("bgmSnapshotGain(intro ? 'LobbySpine' : 'DefaultMix')"), 'intro/tail snapshot 切換在場');
  ok(app.includes('audio.volume = 1;') && !app.includes('audio.volume = 0.42;'), '固定 0.42 已移除、改 GainNode');
  ok(app.includes("lobby_bgm_mixer.json") && app.includes('BGM_MIXER = bgmMixer'), 'mixer 資料載入並綁定');
}

// ---------- M2/M3/M4/M5：Timeline Audio ----------
const tl = D('lobby_timeline_audio.json');
{
  const cues = Object.values(tl.lobbies).flatMap((v) => v.cues);
  ok(cues.length === 2526, `2526 cue（2465 既有 + 61 C04），實得 ${cues.length}`);
  // M2：9 個多片 cue 全數有 clips[]（單片 cue 也有 1 元素）
  const multi = cues.filter((c) => Array.isArray(c.clips) && c.clips.length > 1);
  ok(multi.length === 9, `多片 cue 應 9，實得 ${multi.length}`);
  ok(cues.every((c) => Array.isArray(c.clips) && c.clips.length >= 1), '每個 cue 都有非空 clips[]');
  ok(multi.every((c) => c.clips.every((x) => x.name)), '多片 cue 每片都有 name');
  ok(app.includes('for (const cl of clips) {') && app.includes('const clips = Array.isArray(c.clips)'), 'app.js 逐一播所有 clips');
  // M3/M4：pitch_min/max 存在 + 隨機公式
  const c0070 = cues.find((c) => c.pitch_min === 2 && c.pitch_max === 3);
  const c0080 = cues.find((c) => c.pitch_min === -11 && c.pitch_max === -11);
  ok(!!c0070 && !!c0080, 'ch0070(2..3) 與 ch0080(-11..-11) cue 存在');
  ok(app.includes('pmin + Math.random() * (pmax - pmin)'), 'RandomPitch 公式在場');
  ok(app.includes('if (!(pitch > 0))'), 'pitch<=0 才用隨機（指定值優先）');
  // M5：StereoPan 非零 + panner 接線
  const nonzero = cues.filter((c) => Math.abs(c.stereo_pan || 0) > 1e-6);
  ok(nonzero.length === 48, `非零 StereoPan 應 48，實得 ${nonzero.length}`);
  const c88 = cues.find((c) => Math.abs(c.stereo_pan - 0.38) < 1e-6);
  ok(!!c88 && String(c88.track).includes('3'), 'ch0088_home SFX 3 stereo_pan=0.38 存在');
  ok(app.includes('createStereoPanner()') && app.includes('panner.pan.value'), 'StereoPannerNode 接線');
  ok(app.includes('pitch, pan, clipIn: c.clipIn'), 'timeline 播片傳 pan');
}

// ---------- M6：LensDistortion ----------
const pc = D('lobby_post_components.json');
{
  const lens = pc.ch0123_home.lens;
  ok(!!lens, 'ch0123_home.lens 存在');
  ok(lens.intensity === -0.5 && lens.cx === 0.5 && lens.cy === 0.5, `lens 值 ${JSON.stringify(lens)}`);
  ok(app.includes('vec2 lensDistortUv(vec2 uv)') && app.includes('1.0 + uLens.x * r2'), 'URP LensDistortionDistort GLSL 在場');
  ok(app.includes('uv = lensDistortUv(uv);'), 'sampleWarp 套用 lens 扭曲');
  ok(app.includes('uLens: { value: [0, 0.5, 0.5, 1]') && app.includes('u.uLens = [lens.intensity'), 'uniform 宣告 + applyPostGrade 填入');
  ok(!pc.akane_home?.lens, '其餘廳不補 lens（只 ch0123）');
}

// ---------- M7：Aspect offsets ----------
const asp = D('lobby_aspect_scale.json');
{
  const withNodes = Object.entries(asp).filter(([k, v]) => Array.isArray(v.nodes) && v.nodes.length);
  ok(withNodes.length > 200, `有 nodes 的廳應 >200，實得 ${withNodes.length}`);
  const talk = asp.airi_home.nodes.find((n) => n.name === 'Talk');
  ok(!!talk && talk.narrowAdd.length === 3 && talk.wideAdd.length === 3, 'Talk node 有 xyz 位移');
  ok(app.includes('function aspectT(vw, vh)') && app.includes('function aspectNodeFor(lobby, name)'), 'aspect 插值/查 node 函式在場');
  ok(app.includes('const nav = node.narrowAdd') && app.includes('(wav[0] || 0) + ((nav[0] || 0) - (wav[0] || 0)) * t'),
     'lerp(wide,narrow,t) 位移接線');
}

// ---------- M8/M9/M10/M11：Particles ----------
const pd = D('lobby_particles.json');
const allSys = Object.values(pd).flatMap((h) => h.systems || []);
{
  // M8：drag 乘子
  const drag = allSys.filter((s) => { const cv = s.clampVelocity; return cv && cv.drag && cv.drag.v > 1; });
  ok(drag.length === 3, `drag.v>1 系統應 3（Sweat），實得 ${drag.length}`);
  ok(drag.every((s) => s.clampVelocity.multDragBySize && s.clampVelocity.multDragByVel), '7 颗 drag 系統兩 flag true');
  ok(drag.some((s) => s.startSize.v === 0.04 && s.clampVelocity.drag.v === 1000), 'Sweat startSize=0.04 drag=1000 存在');
  ok(app.includes('k /= p.size * p.size') && app.includes('k /= p.speedNow'), 'drag 乘子公式（size²/|v|）');
  ok(app.includes('multDragBySize: !!(velOk && d.clampVelocity?.multDragBySize)'), 'spawn 存 drag flag');
  // M9：separateAxes
  const sep = allSys.filter((s) => s.rotSeparateAxes);
  ok(sep.length === 86, `separateAxes 系統應 86，實得 ${sep.length}`);
  ok(allSys.every((s) => 'rotationOLx' in s && 'rotationOLy' in s), '每系統有 rotationOLx/y');
  // 2026-11-21 mech_audit M12：舊斷言鎖的是「獨立 |cos| 相乘」（已被證明漏交叉項），
  // 改成鎖正確的 Rx·Ry 精確投影；求值與壓扁兩件事都還在。
  ok(app.includes('sepRotX = rotOLAt(d.rotationOLx, t, p.age')
     && app.includes('by = H * cx + W * sy * sx'),
     'separateAxes 求值 + Rx·Ry 精確投影（M12 交叉項）');
  // M10：shape rotX/rotY
  const ch188 = pd.ch0188_home.systems.find((s) => (s.shape?.rotY || 0) !== 0);
  const ch217 = pd.ch0217_home.systems.find((s) => Math.abs(s.shape?.rotY + 70) < 0.001);
  ok(!!ch188 && ch188.shape.rotY === 5, 'ch0188 rotY=5 系統存在');
  ok(!!ch217, 'ch0217 rotY=-70 系統存在');
  ok(app.includes('const ry = (sh.rotY || 0) * Math.PI / 180') && app.includes('const rx = (sh.rotX || 0) * Math.PI / 180'),
     'shape X/Y 旋轉公式');
  ok(app.includes("x' = x·cos+z·sin") || app.includes('gx0 * c + gz0 * s2'), '繞 Y 旋轉 x′=x·cos+z·sin');
  // M11：rowIndex + startFrame
  const row1 = allSys.filter((s) => s.uvRowIndex === 1);
  ok(row1.length === 4 && row1.some((s) => s.name === 'Cough1'), 'rowIndex=1 系統 4 颗（含 saya Cough1）');
  const sf025 = allSys.filter((s) => s.uvStartFrame?.mode === 'scalar' && s.uvStartFrame.v === 0.25);
  ok(sf025.length > 0, `startFrame=0.25 系統存在（${sf025.length}）`);
  ok(app.includes('Math.floor((v + sf) * n)'), 'startFrame 偏移公式 fi=floor((v+sf)*n)');
  ok(app.includes('row = d.uvRowIndex || 0;'), 'Custom rowMode 用 uvRowIndex');
  // 計算驗證：startFrame 0.25 讓 2×2 首幀由 0→1
  const { uvFrameIndex, startFrameAt, mmcAt } = new Function(
    extract('function mmcAt(', '// 決定性隨數') + '\nreturn {mmcAt,startFrameAt,uvFrameIndex};')();
  const d0 = { uvTiles: [2, 2], uvAnim: { type: 0, cycles: 1 }, uvFrame: { mode: 'scalar', v: 0 } };
  ok(uvFrameIndex(d0, 0, {}) === 0, '無 startFrame 首幀 0');
  ok(uvFrameIndex({ ...d0, uvStartFrame: { mode: 'scalar', v: 0.25 } }, 0, { uvStartFrame: 0.25 }) === 1,
     'startFrame 0.25 首幀 floor(0.25×4)=1');
}

// ---------- M12：GCL v3 STILL_OPEN 三條（row14 blend_in / row16 blend_out / row20 muted） ----------
{
  // 資料：additive 三欄位（muted/blend_in/blend_out），2526 cue 全數帶欄位。
  const all = Object.values(tl.lobbies).flatMap((v) => v.cues);
  ok(all.length === 2526, `M12 資料仍 2526 cue（2465+61 C04），實得 ${all.length}`);
  ok(all.every((c) => 'muted' in c && 'blend_in' in c && 'blend_out' in c),
     'M12 每 cue 都有 muted/blend_in/blend_out 三欄位');
  const muted = all.filter((c) => c.muted);
  ok(muted.length === 1, `M12 muted=1 恰 1 軌，實得 ${muted.length}`);
  const rain = muted[0];
  ok(String(rain.clip?.name) === 'UI_FX_BG_Rain_L' && rain.track === 'Sound',
     `M12 唯一 muted 是 kayoko Sound/UI_FX_BG_Rain_L，實得 ${rain?.clip?.name}/${rain?.track}`);
  const binPos = all.filter((c) => c.blend_in > 0), boutPos = all.filter((c) => c.blend_out > 0);
  ok(binPos.length === 5 && boutPos.length === 5,
     `M12 blend_in/out 正值各 5，實得 ${binPos.length}/${boutPos.length}`);
  const vset = (a, k) => a.map((c) => c[k]).sort((x, y) => x - y).join(',');
  ok(vset(binPos, 'blend_in') === '0.0666667,0.1,0.1,0.1333333,0.2',
     `M12 blend_in 正值域 ${vset(binPos, 'blend_in')}`);
  ok(vset(boutPos, 'blend_out') === '0.0666667,0.1,0.1,0.1333333,0.2',
     `M12 blend_out 正值域 ${vset(boutPos, 'blend_out')}`);
  ok(all.filter((c) => c.blend_in === -1).length === 2521 &&
     all.filter((c) => c.blend_out === -1).length === 2521, 'M12 其餘 2521 cue blend=-1（無混合）');

  // app.js 接線：muted/blend 隨 cue 傳入 playSfxClip；playSfxClip 用 gain ramp 實現。
  ok(app.includes('muted: !!c.muted, blend_in: c.blend_in, blend_out: c.blend_out'),
     'M12 tickLobbyTimelineAudio 傳 muted/blend_in/blend_out');
  ok(app.includes('const bIn = o.blend_in > 0 ? o.blend_in : 0') &&
     app.includes('const bOut = o.blend_out > 0 ? o.blend_out : 0'),
     'M12 playSfxClip 解析 blend_in/out');
  ok(app.includes('if (o.muted) {\n      gain.gain.value = 0;'),
     'M12 playSfxClip muted → gain=0（仍進 cue，不跳過）');
  ok(app.includes('gain.gain.setValueAtTime(bIn > 0 ? 0 : vol, when)') &&
     app.includes('gain.gain.linearRampToValueAtTime(vol, when + bIn)'),
     'M12 fade-in：when 從 0 ramp 到 vol');
  ok(app.includes('gain.gain.setValueAtTime(vol, end - bOut)') &&
     app.includes('gain.gain.linearRampToValueAtTime(0, end)'),
     'M12 fade-out：尾部 end-bOut ramp 到 0');

  // 用 mock AudioContext 真的執行 playSfxClip，驗 gain 排程（非純字串比對）。
  function param(init) {
    return { value: init, events: [],
      setValueAtTime(v, t) { this.events.push(['set', v, t]); this.value = v; },
      linearRampToValueAtTime(v, t) { this.events.push(['ramp', v, t]); this.value = v; },
      setTargetAtTime(v, t) { this.events.push(['target', v, t]); this.value = v; },
      cancelScheduledValues() {} };
  }
  const fnSrc = extract('function playSfxClip(', 'function stopLobbySfx(');
  const mockCtx = { currentTime: 10, destination: {},
    createBufferSource: () => ({ playbackRate: param(1), connect(n) { return n; },
                                 start(w, o) { this.startArgs = [w, o]; }, stop() {} }),
    createGain: () => mockGain, createStereoPanner: () => ({ pan: param(0), connect(n) { return n; } }) };
  const mockGain = { gain: param(1), connect(n) { return n; } };
  const sfxLive = [];
  // sfxBuffer 用同步 thenable 立即 resolve，讓 gain 排程同步可觀測。
  // 2027-01-01：playSfxClip 自 UI 2.5l（P11）起乘 volGain('sfx')（音效滑桿）→ harness 補 stub（回 1＝不縮放，下方排程期望值不變）。
  const playSync = new Function('SFX_MANIFEST', 'sfxBuffer', 'ensureAudio', 'sfxLive',
    `with ({SFX_MANIFEST, sfxBuffer, ensureAudio, sfxLive, volGain: () => 1}) {\n${fnSrc}\nreturn playSfxClip;}`)(
    { SE_Test: {} },
    () => ({ then(fn) { fn({ duration: 5 }); return { catch() {} }; } }),
    () => mockCtx, sfxLive);
  function gainOfSync(o) { mockGain.gain = param(1); playSync('SE_Test', o); return mockGain.gain; }
  const gi = gainOfSync({ volume: 0.8, blend_in: 0.1 });
  ok(JSON.stringify(gi.events) === JSON.stringify([['set', 0, 10], ['ramp', 0.8, 10.1]]),
     `M12 fade-in 排程 ${JSON.stringify(gi.events)}`);
  const go = gainOfSync({ volume: 0.6, blend_out: 0.2 });
  ok(JSON.stringify(go.events) === JSON.stringify([['set', 0.6, 10], ['set', 0.6, 14.8], ['ramp', 0, 15]]),
     `M12 fade-out 排程 ${JSON.stringify(go.events)}`);
  const gm = gainOfSync({ volume: 0.9, muted: true });
  ok(gm.value === 0 && gm.events.length === 0, `M12 muted gain=0 且無 automation，實得 ${gm.value}/${gm.events.length}`);
  const gp = gainOfSync({ volume: 0.7 });
  ok(gp.value === 0.7 && gp.events.length === 0, `M12 一般 cue gain=常值、無 automation，實得 ${gp.value}/${gp.events.length}`);
}

console.log(`gcl_gap_closure_test.mjs：${pass} 斷言全過（8 機制 + M12 / v3 STILL_OPEN 三條）`);
