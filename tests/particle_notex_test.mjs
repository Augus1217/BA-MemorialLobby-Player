// 「材質沒有貼圖」的兩類情況（2026-11-01，工單 12 T9.3 追出來的）。
//
// 背景：particleGate 對 13 顆系統回報 no-texture 並整顆丟掉。追下去發現是兩類：
//   1) **真的無貼圖但該畫**：ch0176 的 FX_MAT_Camera_Flash_3500 —— _MainTex path=0、
//      _Color=(2.008,2.008,2.008,1)、shader=DSFX/Additive_0、blend One/Zero ＝HDR 白閃。
//      Unity 語意：缺貼圖＝取樣**預設白貼圖**，不是不畫。→ 現在給 '__white'。
//   2) **假材質**：其餘 11 顆共用 MXDefaultMaterial（URP 預設材質，texs 全空）——佔位用，
//      丟掉是正確的。
//
// 這支測試釘住：(a) '__white' 走 Texture.WHITE 而不是去載檔；(b) 只有認得出
// DSFX 家族的才放行；(c) A/B 閘 notex=off 還在。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');

let pass = 0;
const ok = (cond, msg) => { assert(cond, msg); pass++; };

function grab(name, endMark) {
  const start = src.indexOf(name);
  assert(start > 0, `找不到 ${name}`);
  const end = src.indexOf(endMark, start);
  assert(end > start, `找不到 ${name} 的結尾`);
  return src.slice(start, end);
}

// ---- 1. particleTex 對 '__white' 短路（不可走快取／載檔） ----
{
  const fn = grab('function particleTex(', '\n}    // UVModule');
  ok(/texName === '__white'\) return Texture\.WHITE/.test(fn),
     "particleTex 必須對 '__white' 直接回 Texture.WHITE（Unity 預設白貼圖）");
  ok(fn.indexOf("'__white'") < fn.indexOf('particleTexCache['),
     "'__white' 的短路要在快取查詢之前（否則會去載 assets/particles/__white.png）");
}

// ---- 2. gate：無貼圖但有認得的 DSFX 家族 → '__white'，否則維持丟棄 ----
{
  const g = grab('function particleGate(', '\nfunction initLobbyParticles');
  ok(/texName: '__white'/.test(g), "gate 要能回 '__white'");
  ok(/binding \|\| dsfxBindingFor\(sys, mode\)/.test(g),
     '放行條件必須要求「認得出 DSFX 家族」（MXDefaultMaterial 這類認不出來的要繼續丟）');
  ok(/reason: 'no-texture'/.test(g), "認不出家族時仍要回 'no-texture'（11 顆假材質靠這條丟）");
}

// ---- 3. A/B 閘 ----
{
  ok(/const NOTEX_OFF = \/\(\?:\[\&\?#\]\)notex=off\//.test(src), 'notex=off A/B 閘要存在');
  const g = grab('function particleGate(', '\nfunction initLobbyParticles');
  ok(/!NOTEX_OFF/.test(g), 'gate 要受 NOTEX_OFF 控制');
}

// ---- 4. resize 後 Panini 參數要重算（工單 12 T5 的小 bug） ----
{
  const rs = grab("window.addEventListener('resize'", '\n  });');
  ok(/applyPostGrade\(currentLobby\)/.test(rs),
     'resize handler 必須補呼叫 applyPostGrade（uPanini.xy 由 aspect 算，不快取會落後一拍）');
}

// ---- 5. 端到端：用真的 gate 跑那兩顆已知系統 ----
{
  const gateSrc = grab('function particleGate(', '\nfunction initLobbyParticles');
  const noop = () => null;
  const mk = new Function('ACTIVATION_WINDOWS', 'TOGGLE_WINDOWS', 'DSFX_MODE', 'PARTICLE_TEX_BY_MAT',
    'NOTEX_OFF', 'dsfxBindingFor', 'String',
    `${gateSrc}\nreturn particleGate;`);
  // 認得出家族 → '__white'
  const g1 = mk({}, {}, 'auto', null, false, () => ({ family: { key: 'Additive_0' }, textures: {} }), String);
  const r1 = g1({ material: { m_PathID: '-7960737328810251015' }, path_id: '1', goActive: true }, 'ch0176_home');
  ok(r1.reason === null && r1.texName === '__white', `相機閃光應放行為 __white，實際 ${JSON.stringify(r1)}`);
  // 認不出家族（MXDefaultMaterial）→ 維持丟棄
  const g2 = mk({}, {}, 'auto', null, false, () => null, String);
  const r2 = g2({ material: { m_PathID: '4881113074885030273' }, path_id: '2', goActive: true }, 'ch0069_home');
  ok(r2.reason === 'no-texture', `MXDefaultMaterial 應繼續丟棄，實際 ${JSON.stringify(r2)}`);
  // 閘關閉 → 連閃光也丟
  const g3 = mk({}, {}, 'auto', null, true, () => ({ family: { key: 'Additive_0' }, textures: {} }), String);
  const r3 = g3({ material: { m_PathID: '-7960737328810251015' }, path_id: '3', goActive: true }, 'ch0176_home');
  ok(r3.reason === 'no-texture', '?notex=off 時應回到舊行為');
}

console.log(`particle no-texture fallback: ${pass} assertions passed`);
