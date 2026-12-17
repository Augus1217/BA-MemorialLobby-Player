// LGG w 通道＋override gating 回歸探針（2026-11-19 欄位×值域帳本 SEMANTIC_DIFF 翻案；不啟 electron）。
//
// 遊戲真值（docs/urp_2021_3_ref/ColorUtils.cs PrepareLiftGammaGain）：
//   gain : G2L(xyz)×0.8 → lum → xyz = v − lum + (w+1)
//   gamma: G2L(xyz)×0.8 → lum → xyz = 1/max(v − lum + (w+1), 1e-3)
//   lift : G2L(xyz)×0.15 → lumLift → xyz = v − lumLift + w
// lobby_post_components.json 自 2026-11-19 起存 [x,y,z,w,override]（xyz 前綴與舊表逐值相同）。
// URP 語意：override=0 的參數不參與堆疊（用預設值）——帳本翻案兩個既有錯誤：
//   ①12 廳 gain ov=0 卻被套用（azusa/ch0080/ch0141/ch0238/ch0280/haruka…）
//   ②50 廳 lift ov=1 卻被丟掉（resolveLGG 舊版 lift 恆 [0,0,0]）
// cfg.g/gm/l 廳不受任何影響（單一來源優先）。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const start = src.indexOf('const postSlotsFor = (lobby) =>');
const end = src.indexOf('// URP Panini：viewExtents');
assert(start > 0 && end > start, '找不到 helper 區塊');

const read = (p) => JSON.parse(fs.readFileSync(path.join(root, 'assets/data', p), 'utf8'));
const comps = read('lobby_post_components.json');
const cfgAll = read('lobby_post_config.json');

const api = new Function('POST_SLOTS', 'POST_COMPONENTS', 'postComponentsFor', `
  ${src.slice(start, end)}
  return { prepareLGG, resolveLGG };
`)(
  read('lobby_post_slots.json').halls,
  comps,
  (lobby) => comps[(lobby || '').toLowerCase()] || null,
);
const { prepareLGG, resolveLGG } = api;

let pass = 0;
const near = (a, b, eps, msg) => {
  assert(Math.abs(a - b) <= eps, `${msg}: ${a} != ${b} (±${eps})`);
  pass++;
};
const G2L = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

// 舊公式（w 視為 0、無 override gating）——parity 基準
const oldLGG = (raw, kind) => {
  const LUM = (v) => v[0] * 0.2126729 + v[1] * 0.7151522 + v[2] * 0.072175;
  const t = [raw[0], raw[1], raw[2]].map((v) => G2L(v) * 0.8);
  const lum = LUM(t);
  return kind === 'gamma'
    ? t.map((v) => 1 / Math.max(v - lum + 1, 1e-3))
    : t.map((v) => v - lum + 1);
};

// 1. gain w 公式真值（akari_home gain w=0.0397 override=1）
{
  const raw = comps['akari_home'].lg.gain;
  assert(raw.length === 5 && raw[3] !== 0 && raw[4] === 1, `akari gain 應 [x,y,z,w,ov=1]: ${raw}`);
  const got = prepareLGG(raw, 'gain');
  const exp = oldLGG(raw, 'gain').map((v, i) => v + raw[3]); // gain 線性項：w 只平移
  got.forEach((v, i) => near(v, exp[i], 1e-9, `akari gain[${i}] w 貢獻`));
}

// 2. gamma w 公式（動態找 ov=1 且 w≠0）
{
  const hallG = Object.keys(comps).find((h) => {
    const g = comps[h]?.lg?.gamma;
    return g && g.length === 5 && g[3] !== 0 && g[4] === 1;
  });
  if (hallG) {
    const raw = comps[hallG].lg.gamma;
    const got = prepareLGG(raw, 'gamma');
    const t = [raw[0], raw[1], raw[2]].map((v) => G2L(v) * 0.8);
    const lum = t[0] * 0.2126729 + t[1] * 0.7151522 + t[2] * 0.072175;
    const exp = t.map((v) => 1 / Math.max(v - lum + 1 + raw[3], 1e-3));
    got.forEach((v, i) => near(v, exp[i], 1e-12, `${hallG} gamma[${i}] 手推`));
    pass += 1;
  }
}

// 3. lift 公式真值（動態找 ov=1、非預設、無 cfg.l 的廳）
{
  const hallL = Object.keys(comps).find((h) => {
    const l = comps[h]?.lg?.lift;
    return l && l.length === 5 && l[4] === 1 && l.slice(0, 4).some((x) => x !== 0)
      && !(cfgAll[h] || {}).l;
  });
  assert(hallL, '應存在 lift ov=1 且無 cfg.l 的廳');
  const raw = comps[hallL].lg.lift;
  const got = prepareLGG(raw, 'lift');
  const t = [raw[0], raw[1], raw[2]].map((v) => G2L(v) * 0.15);
  const lum = t[0] * 0.2126729 + t[1] * 0.7151522 + t[2] * 0.072175;
  const exp = t.map((v) => v - lum + raw[3]);
  got.forEach((v, i) => near(v, exp[i], 1e-12, `${hallL} lift[${i}] ColorUtils 手推`));
  assert(got.some((v) => Math.abs(v) > 1e-9), `${hallL} lift 應非恆零`);
  // resolveLGG 實際取用
  const out = resolveLGG(cfgAll[hallL], comps[hallL]);
  got.forEach((v, i) => near(out.lift[i], v, 1e-12, `${hallL} resolveLGG.lift`));
  pass += 2;
}

// 4. cfg.l 交叉驗證：同時有 cfg.l 與 lg.lift(ov=1) 的廳，公式必須重現 cfg.l
{
  let both = 0;
  for (const [h, v] of Object.entries(comps)) {
    const lg = v?.lg;
    const cl = (cfgAll[h] || {}).l;
    if (!lg?.lift || !cl || lg.lift[4] !== 1) continue;
    both++;
    const got = prepareLGG(lg.lift, 'lift');
    got.forEach((x, i) => near(x, cl[i], 1e-3, `${h} lift 公式 vs cfg.l`));
  }
  assert(both >= 10, `cfg.l∧lg.lift 樣本應 ≥10：${both}`);
  console.log(`   cfg.l 交叉驗證：${both} 廳全數吻合`);
}

// 5. gain gating：ov=0 且無 cfg.g 的廳 → gain 恆 [1,1,1]（修正 12 廳越權）
{
  const gated = Object.keys(comps).filter((h) => {
    const lg = comps[h]?.lg;
    return lg && lg.gain?.[4] === 0 && !(cfgAll[h] || {}).g;
  });
  assert(gated.length >= 10, `gain gated 廳應 ≥10：${gated.length}`);
  const nonIdentity = gated.filter((h) => {
    const g = comps[h].lg.gain;
    return g.slice(0, 3).some((x) => Math.abs(x - 1) > 1e-9) || Math.abs(g[3]) > 1e-9;
  });
  assert(nonIdentity.length >= 10, `其中非恆等 gain 應 ≥10（帳本 12 廳含 xyz 恆等但 w≠0）: ${nonIdentity.length}`);
  for (const h of nonIdentity) {
    const out = resolveLGG(cfgAll[h], comps[h]);
    out.gain.forEach((x) => near(x, 1, 1e-12, `${h} gain 應被 override gating 擋下`));
  }
  console.log(`   gain gating：${gated.length} 廳 ov=0（${nonIdentity.length} 廳非恆值被擋下）`);
}

// 6. 全表 parity：ov=1 且 w=0 的 gain/gamma → 新舊公式逐值相等
{
  let w0 = 0, wz = 0;
  for (const [h, v] of Object.entries(comps)) {
    const lg = v.lg;
    if (!lg) continue;
    for (const [key, kind] of [['gain', 'gain'], ['gamma', 'gamma']]) {
      const raw = lg[key];
      if (!raw || raw.length < 5 || raw[4] !== 1) continue;
      if (raw[3] === 0) {
        w0++;
        const got = prepareLGG(raw, kind);
        const exp = oldLGG(raw, kind);
        got.forEach((x, i) => near(x, exp[i], 1e-12, `${h}.${kind} w=0 parity`));
      } else {
        wz++;
        const got = prepareLGG(raw, kind);
        const exp = oldLGG(raw, kind);
        assert(kind !== 'gain' || got.every((x, i) => Math.abs(x - exp[i] - raw[3]) < 1e-9),
          `${h}.${kind} w 差值應恰為 ${raw[3]}`);
      }
    }
  }
  console.log(`   parity 檢：ov=1∧w=0 ${w0} 欄逐值相等；w≠0 ${wz} 欄差值=w 貢獻`);
}

// 7. resolveLGG 單一來源：有 cfg.g/gm/l 的廳完全不動
{
  const withG = Object.keys(cfgAll).filter((h) => cfgAll[h]?.g && comps[h]?.lg);
  for (const h of withG.slice(0, 40)) {
    const out = resolveLGG(cfgAll[h], comps[h]);
    cfgAll[h].g.forEach((x, i) => near(out.gain[i], x, 1e-12, `${h} gain 仍取 cfg.g`));
    if (cfgAll[h].gm) cfgAll[h].gm.forEach((x, i) => near(out.gam[i], x, 1e-12, `${h} gam 仍取 cfg.gm`));
    if (cfgAll[h].l) cfgAll[h].l.forEach((x, i) => near(out.lift[i], x, 1e-12, `${h} lift 仍取 cfg.l`));
  }
  assert(withG.length > 100, `cfg.g∧lg 樣本應 >100：${withG.length}`);
}

console.log(`post_lgg_w_probe: ${pass} PASS`);
