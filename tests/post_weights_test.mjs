// 後製權重／LGG 單一來源的回歸測試（不啟 electron）。
// 直接從 renderer/app.js 抽出純函式計算，避免測試與實作各寫一份。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const start = src.indexOf('const postSlotsFor = (lobby) =>');
const end = src.indexOf('// URP Panini：viewExtents');
assert(start > 0 && end > start, '找不到 helper 區塊');

const read = (p) => JSON.parse(fs.readFileSync(path.join(root, 'assets/data', p), 'utf8'));
const cfgAll = read('lobby_post_config.json');
const comps = read('lobby_post_components.json');
const slots = read('lobby_post_slots.json').halls;

// POST_USER 宣告在 slice 之外（UI 2.5m 起 effectivePostCfg 會乘使用者倍率）——以參數注入預設值，
// 讓純函式測試維持無 DOM／無 localStorage 即可執行。
const api = new Function('POST_SLOTS', 'POST_COMPONENTS', 'postComponentsFor', 'POST_USER', `
  ${src.slice(start, end)}
  return { postSlotsFor, weightAtKeys, prepareLGG, resolveLGG, effectivePostCfg };
`)(
  slots,
  comps,
  (lobby) => comps[(lobby || '').toLowerCase()] || null,
  { on: true, strength: 1, chroma: 1, lgg: 1, panini: 1 },
);
const { effectivePostCfg, prepareLGG, weightAtKeys, postSlotsFor } = api;

let pass = 0;
const near = (a, b, eps, msg) => {
  assert(Math.abs(a - b) <= eps, `${msg}: ${a} != ${b} (±${eps})`);
  pass++;
};

// 1. _C 靜態權重 0.5：saturation 10（URP 100 制）→ 1.05（4c PLAYER_GAP §0.4）
{
  const out = effectivePostCfg('ch0347_home', cfgAll['ch0347_home']);
  near(out.s, 1.05, 1e-9, 'ch0347 saturation');
}

// 2. base weight 0.888＋_C（w=0.006, 5.5EV）：URP idle 真值＝2^(eEV×w_C)。
//    （2026-11-17 修：cfg.e=45.2548≡2^5.5 是「_C 全值洩漏」——poststack 全查
//     0/277 廳 base 帶 postExposure ⇒ 舊模型「base EV 乘 baseW 再往 _C lerp」
//     是把洩漏值當 base 的雙重計算，已否證。）
{
  const out = effectivePostCfg('ch0082_home', cfgAll['ch0082_home']);
  near(out.e, Math.pow(2, 5.5 * 0.006), 1e-6, 'ch0082 exposure＝2^(5.5×0.006)');
  assert(out.e < 1.1, 'ch0082 應近中性（洩漏殺掉）');
  pass++;
  const g0 = cfgAll['ch0082_home'].g[0];
  near(out.g[0], 1 + (g0 - 1) * 0.888, 1e-9, 'ch0082 gain');
}

// 3. base weight 0.368＋_C（w=0.025, 3EV）：曝光＝2^(3×0.025)；hueShift −86° 隨 w 縮放
{
  const out = effectivePostCfg('ch0325_home', cfgAll['ch0325_home']);
  near(out.e, Math.pow(2, 3 * 0.025), 1e-6, 'ch0325 exposure＝2^(3×0.025)');
  near(out.hue, -86 * 0.025, 1e-9, 'ch0325 hueShift 加權');
}

// 4. LGG 單一來源：cfg 有值時不得再乘 components（hina 曾是 0.919→0.764）
{
  const cfg = cfgAll['hina_home'];
  const pc = comps['hina_home'];
  assert(pc?.lg, 'hina 應有 components lg');
  const out = effectivePostCfg('hina_home', cfg);
  for (let i = 0; i < 3; i++) near(out.g[i], cfg.g[i], 1e-12, `hina gain[${i}]`);
  assert(out.g[0] > 0.9, 'hina gain 不應被雙套壓到 0.764');
  pass++;
}

// 4b. gamma 同理（ch0080：cfg.gm 已含 _C 的 gamma，不得再乘一次）
{
  const cfg = cfgAll['ch0080_home'];
  const out = effectivePostCfg('ch0080_home', cfg);
  for (let i = 0; i < 3; i++) near(out.gm[i], cfg.gm[i], 1e-12, `ch0080 gamma[${i}]`);
}

// 5. 只有 components 有值的廳：PrepareLiftGammaGain 換算＋override gating。
//    2026-11-19 帳本翻案：azusa gain m_OverrideState=0（遊戲用預設 [1,1,1]），
//    舊斷言把「越權套用 m_Value」固化成期望值——修正後 azusa gain 恆等。
{
  const hall = 'azusa_home';
  assert(!cfgAll[hall]?.g, 'azusa 不應有 legacy g');
  assert(comps[hall].lg.gain[4] === 0, 'azusa gain override 應為 0（帳本 12 廳之一）');
  const out = effectivePostCfg(hall, cfgAll[hall] || {});
  for (let i = 0; i < 3; i++) near(out.g[i], 1, 1e-12, `azusa gain[${i}] gating`);
}

// 6. _C 曝光曲線：hoshino 峰值 0.3 × 6EV → 3.48×（4c PLAYER_GAP §0.2）
{
  const keys = postSlotsFor('hoshino_home').C.keys;
  near(weightAtKeys(keys, 0), 0.3, 1e-9, 'hoshino w(0)');
  near(weightAtKeys(keys, 0.25), 0.15, 1e-9, 'hoshino w(0.25)');
  near(weightAtKeys(keys, 0.5), 0.0, 1e-9, 'hoshino w(0.5)');
  near(Math.pow(2, 6.0 * 0.3), 3.4822, 1e-3, 'hoshino peak e');
  // cfg.e 的 64（＝_C 全值）必須讓位給曲線，否則靜態 64 再乘曲線＝雙重曝光
  const out = effectivePostCfg('hoshino_home', cfgAll['hoshino_home']);
  near(out.e, 1, 1e-12, 'hoshino 靜態曝光讓位');
}

// 7. _C 是動畫軌的廳（airi）：idle 曝光＝2^(eEV×w_static)=2^(5.5×0)=1（洩漏殺掉）；
//    intro 曲線由 whiteFlashExpGain 接手（uIntroExp）。s/ch/gain 單一來源不變。
{
  const cfg = cfgAll['airi_home'];
  const out = effectivePostCfg('airi_home', cfg);
  assert(postSlotsFor('airi_home').C.keys, 'airi C 應是動畫軌');
  near(out.e, 1, 1e-12, 'airi idle e＝1（45.25 洩漏殺掉）');
  near(out.s ?? 1, cfg.s ?? 1, 1e-12, 'airi s');
  near(out.ch, cfg.ch, 1e-12, 'airi ch');
  near(out.g[0], cfg.g[0], 1e-12, 'airi gain（單一來源）');
}

// 7b. 完全不在 slots 表的廳：只做 LGG 單一來源，其餘原值
{
  const hall = 'ch0135_home';
  const cfg = cfgAll[hall];
  assert(!postSlotsFor(hall), `${hall} 不應在 slots 表`);
  const out = effectivePostCfg(hall, cfg);
  near(out.e, cfg.e, 1e-12, 'ch0135 e');
  near(out.ch, cfg.ch, 1e-12, 'ch0135 ch');
}

// 8. chise：PPV_D 掛 null → noD（不該套 dof 曲線）
{
  assert(postSlotsFor('chise_home')?.noD === true, 'chise 應標 noD');
  pass++;
}

console.log(`post weights test: ${pass} assertions PASS`);
