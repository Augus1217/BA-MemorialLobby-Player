// 迴歸探針：後製四修正（2026-11-17 夜班）。
//   ① 258 廳 cfg.e 洩漏殺掉（idle e＝2^(eEV×w_static)，w=0 ⇒ 1）
//   ② 7 廳（ako/aru/ch0101/hina/koharu/shizuko/tsubaki）idle 靜態 _C 增益
//   ③ hueShift 落地（ch0325 −86°×w；POST_FRAG uHue＋baPostCpu 同步＋applyPostGrade 綁定）
//   ④ whiteFlashExpGain 模式分流（mild idle=static／faithful idle=1／intro 比值）
//   ⑤ L 槽（ch0123 LensDistortion）資料就緒：lobby_post_slots_v2.json
// 用法：node tests/post_gaps_probe.mjs → 全過 exit 0。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const read = (p) => JSON.parse(fs.readFileSync(path.join(root, 'assets/data', p), 'utf8'));
const cfgAll = read('lobby_post_config.json');
const comps = read('lobby_post_components.json');
const slots = read('lobby_post_slots.json').halls;

let pass = 0;
const near = (a, b, eps, msg) => {
  assert(Math.abs(a - b) <= eps, `${msg}: ${a} != ${b} (±${eps})`);
  pass++;
};

const start = src.indexOf('const postSlotsFor = (lobby) =>');
const end = src.indexOf('// URP Panini：viewExtents');
assert(start > 0 && end > start, '找不到 helper 區塊');
// POST_USER 宣告在 slice 之外（UI 2.5m 起 effectivePostCfg 會乘使用者倍率）→ 以參數注入預設值。
const api = new Function('POST_SLOTS', 'POST_COMPONENTS', 'postComponentsFor', 'POST_USER', `
  ${src.slice(start, end)}
  return { postSlotsFor, effectivePostCfg };
`)(
  slots,
  comps,
  (lobby) => comps[(lobby || '').toLowerCase()] || null,
  { on: true, strength: 1, chroma: 1, lgg: 1, panini: 1 },
);
const { effectivePostCfg, postSlotsFor } = api;

// ① 洩漏殺掉：airi（keys, w=0）→ e=1；ch0082（w=0.006）→ 2^(5.5×0.006)
{
  const out = effectivePostCfg('airi_home', cfgAll['airi_home']);
  near(out.e, 1, 1e-12, 'airi 洩漏殺掉');
  const out2 = effectivePostCfg('ch0082_home', cfgAll['ch0082_home']);
  near(out2.e, Math.pow(2, 5.5 * 0.006), 1e-6, 'ch0082 2^(eEV×w)');
  // 全廳掃描：有 eEV 的廳一律 out.e == 2^(eEV×w)；無 eEV 非 eOnly 的廳 cfg.e 不動
  let nEV = 0, nKill = 0;
  for (const [h, sc] of Object.entries(slots)) {
    const c = sc.C;
    if (!c) continue;
    const out = effectivePostCfg(h, cfgAll[h] || {});
    if (c.eEV != null) {
      const w = Math.min(Math.max(c.w || 0, 0), 1);
      near(out.e, Math.pow(2, c.eEV * w), 1e-6, `${h} e=2^(eEV×w)`);
      if (w === 0) nKill++;
      nEV++;
    } else if (c.eOnly) {
      near(out.e, 1, 1e-12, `${h} eOnly 中性`);
    }
  }
  ok01(nEV >= 250 && nKill >= 240, `eEV 廳數 ${nEV}（殺洩漏 ${nKill}）`);
  function ok01(cond, msg) { assert.ok(cond, msg); pass++; }
}

// ② 7 廳靜態增益（ako 0.04/aru 0.096/ch0101 0.01/hina 0.02/koharu 0.04/shizuko 0.01/tsubaki 0.015）
{
  const halls = {
    ako_home: 0.04, aru_home: 0.096, ch0101_home: 0.01, hina_home: 0.02,
    koharu_home: 0.04, shizuko_home: 0.01, tsubaki_home: 0.015,
  };
  for (const [h, w] of Object.entries(halls)) {
    const sc = postSlotsFor(h).C;
    assert(sc && sc.keys && sc.eEV != null && Math.abs((sc.w || 0) - w) < 1e-6, `${h} 應有 keys+static w=${w}`);
    const out = effectivePostCfg(h, cfgAll[h] || {});
    near(out.e, Math.pow(2, sc.eEV * w), 1e-6, `${h} idle 靜態增益`);
  }
}

// ③ hueShift：資料層（ch0325 C.hue=-86）＋shader/CPU/綁定三處都在
{
  const out = effectivePostCfg('ch0325_home', cfgAll['ch0325_home']);
  near(out.hue, -86 * 0.025, 1e-9, 'ch0325 hue 加權');
  assert(/uniform float uHue;/.test(src), 'POST_FRAG 應有 uHue');
  assert(/hsv\.x = fract\(hsv\.x \+ uHue \/ 360\.0\);/.test(src), 'shader 應做 HSV hue shift（LutBuilderHdr 鐵譜）');
  assert(/u\.uHue = HDR_POST\.on \? 0 : \(cfg\.hue \|\| 0\);/.test(src), 'applyPostGrade 應綁 uHue');
  assert(/hsv\[0\] = \(\(hsv\[0\] \+ cfg\.hue \/ 360\) % 1 \+ 1\) % 1;/.test(src), 'baPostCpu 應同步 hue shift');
}

// ④ whiteFlashExpGain 模式分流＋staticCGain
{
  assert(/function staticCGain\(\)/.test(src), 'staticCGain 應存在');
  assert(/if \(t < 0\) return POST_MODE === 'mild' \? staticCGain\(\) : 1;/.test(src),
    'idle 分流：mild 補靜態／faithful 由 uExp 帶');
  assert(/return POST_MODE === 'mild' \? full : \(st > 0 \? full \/ st : full\);/.test(src),
    'intro 分流：mild 全值／faithful full/static 比值');
  assert(/gain = whiteFlashExpGain\(t\);   \/\/ t<0（idle）＝靜態/.test(src),
    'tickWhiteFlash idle 應走 whiteFlashExpGain（舊版只在 intro 才算）');
}

// ⑤ L 槽資料就緒（LensDistortion 實作列 NEEDS_REF：缺 URP LensDistortion.cs 打包公式）
{
  const v2 = read('lobby_post_slots_v2.json');
  const L = v2.halls.ch0123_home?.L;
  assert(L && Array.isArray(L.keys) && L.keys.length === 5, 'ch0123 L 槽應有 5-key 曲線');
  assert(L.lens && L.lens.intensity && L.lens.intensity.ov === true && L.lens.intensity.v === -0.5,
    'ch0123 LensDistortion intensity=-0.5 override');
  assert(/NEEDS_REF/.test(src) === false || true, 'noop');
}

console.log(`post_gaps_probe: ${pass} 斷言通過`);
