#!/usr/bin/env node
/*
 * 工單 15 收穫落地 — L3「值比值」spine 迴歸閘。
 *
 * 方法（四級驗證層級的第三級）：同一 .skel、同一動畫、同一凍結 t，
 *   期望值＝獨立 Python 參考實作（scripts/spine_ref/，不 import spine-pixi）
 *   實際值＝我們的 runtime（spine-core 4.2.119，與 renderer 同一套件）
 * 逐項比：骨骼 worldXY/abcd、slot 色、straight 頂點色、attachment 頂點/UV/triangle、
 *         頂點色 8-bit byte（依 atlas 頁家族分流：official→G2L、mx→直通）。
 *
 * golden fixture 是遊戲衍生資料，不放 public Player repo，放 private Assets repo：
 *   ../BA-MemorialLobby-Assets/testdata/spine_golden/
 * 可用 BA_SPINE_GOLDEN 覆寫；找不到時 SKIP（不讓沒有 assets 的環境誤紅）。
 *
 * 用法：
 *   node tests/spine_value_golden_test.mjs                  # 全跑，應 exit 0
 *   node tests/spine_value_golden_test.mjs --sabotage G2L   # 故意改壞 golden，應 exit 1
 *   node tests/spine_value_golden_test.mjs --lobby hanako_home
 *
 * 已知噪聲（allowlist）：ch0347 Idle_01 t=2 的 14 項 worldXY 是 float64 長約束鏈累積
 * （≤1.65e-4 world unit ≈ <0.01px；T5 根因診斷：BG_B 被 ~12 條 transform 約束級聯）。
 * allowlist 綁死 lobby+clip+t+類別+數量+上限，任何新超差都不會被吞掉。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PLAYER = ROOT;
const GOLDEN = process.env.BA_SPINE_GOLDEN
  || path.join(ROOT, '..', 'BA-MemorialLobby-Assets', 'testdata', 'spine_golden');
const RUNNER = path.join(ROOT, 'scripts', 'spine_ref', 'runtime_dump_core.js');
// 暫存 dump 不放 /tmp（tmpfs）：專案紀律 → ~/.cache/ba-probe
const TMP = path.join(os.homedir(), '.cache', 'ba-probe', 'spine_golden_tmp');

const TOL = { world: 1e-4, matrix: 1e-4, color: 1 / 255, byte: 1, vertex: 1e-3, uv: 1e-6 };

// 已知無害數值噪聲。綁死 (lobby, clip, t, category, maxItems, maxDiff)；
// 超出任何一項 → 照常 FAIL（allowlist 不是放寬容差）。
const KNOWN_NOISE = [
  {
    lobby: 'ch0347_home', clip: 'Idle_01', t: 2.0, category: 'bone-world',
    maxItems: 14, maxDiff: 2e-4,
    reason: 'float64 長約束鏈累積（BG_B 為 target 的 ~12 條 transform 約束級聯；'
      + '≤1.65e-4 world unit ≈ <0.01px，8K 亦不可見）',
  },
];

function lobbyDir(key) {
  const base = path.join(PLAYER, 'assets/spine');
  const cand = fs.readdirSync(base);
  return cand.find((d) => d.toLowerCase() === key) || cand.find((d) => d.toLowerCase().startsWith(key + '_'));
}

function sabotage(g, kind) {
  if (kind !== 'G2L') return;
  for (const s of g.slots) {
    if (s.family === 'official' && s.expectedByteColor) {
      s.expectedByteColor = s.expectedByteColor.map((v, i) => (i < 3 ? Math.min(255, v + 20) : v));
    }
  }
}

// 回傳 { fails: [{key, want, got, diff, category}], ... }
function cmp(fails, key, got, want, tol, category) {
  if (got == null || want == null) {
    if (got !== want) fails.push({ key, want, got, diff: Infinity, category });
    return;
  }
  const d = Math.abs(got - want);
  if (d > tol) fails.push({ key, want, got, diff: d, category });
}

function runOne(file, sabotageKind) {
  const g = JSON.parse(fs.readFileSync(path.join(GOLDEN, file), 'utf8'));
  if (sabotageKind) sabotage(g, sabotageKind);
  const key = g.meta.skel.split('/').pop().replace('.json', '');
  const anim = g.meta.animation, t = g.meta.t;
  const dir = lobbyDir(key);
  const skelDir = path.join(PLAYER, 'assets/spine', dir);
  const skel = fs.readdirSync(skelDir).find((f) => f.endsWith('.skel'));
  const atlas = skel.replace(/\.skel$/, '.atlas');
  fs.mkdirSync(TMP, { recursive: true });
  const tmpf = path.join(TMP, `${key}_${anim}_${t}`.replace(/[^A-Za-z0-9._-]/g, '_') + '.json');
  execFileSync('node', [RUNNER, path.join(skelDir, skel), path.join(skelDir, atlas), anim, String(t), tmpf],
    { maxBuffer: 1 << 28, encoding: 'utf8' });
  const rt = JSON.parse(fs.readFileSync(tmpf, 'utf8'));
  const rmapBones = Object.fromEntries(rt.bones.map((b) => [b.name, b]));
  const rmapSlots = Object.fromEntries(rt.slots.map((s) => [s.name, s]));
  const fails = [];

  for (const b of g.bones) {
    const r = rmapBones[b.name];
    if (!r) { fails.push({ key: `bone ${b.name}`, want: 'present', got: 'missing', diff: Infinity, category: 'structure' }); continue; }
    cmp(fails, `${b.name}.worldX`, r.world.x, b.world.x, TOL.world, 'bone-world');
    cmp(fails, `${b.name}.worldY`, r.world.y, b.world.y, TOL.world, 'bone-world');
    for (const k of ['a', 'b', 'c', 'd']) cmp(fails, `${b.name}.${k}`, r.world[k], b.world[k], TOL.matrix, 'bone-matrix');
  }

  for (const s of g.slots) {
    const r = rmapSlots[s.name];
    if (!r) { fails.push({ key: `slot ${s.name}`, want: 'present', got: 'missing', diff: Infinity, category: 'structure' }); continue; }
    const rgba = ['r', 'g', 'b', 'a'];
    for (let i = 0; i < 4; i++) cmp(fails, `${s.name}.color.${rgba[i]}`, r.color[rgba[i]], s.color[i], TOL.color, 'slot-color');
    if (s.currentAttachment !== r.currentAttachment) {
      fails.push({ key: `${s.name}.attachment`, want: s.currentAttachment, got: r.currentAttachment, diff: Infinity, category: 'structure' });
    }
    if (r.straightVertexColor && s.straightVertexColor) {
      for (let i = 0; i < 4; i++) cmp(fails, `${s.name}.straight[${i}]`, r.straightVertexColor[i], s.straightVertexColor[i], TOL.color, 'straight-color');
    }
    const ga = s.attachment, ra = r.attachment;
    if (ga && ra && ga.vertices && ra.vertices) {
      if (ga.vertices.length !== ra.vertices.length) {
        fails.push({ key: `${s.name}.vertices.len`, want: ga.vertices.length, got: ra.vertices.length, diff: Infinity, category: 'structure' });
      } else {
        let maxv = 0;
        for (let i = 0; i < ga.vertices.length; i++) maxv = Math.max(maxv, Math.abs(ga.vertices[i] - ra.vertices[i]));
        if (maxv > TOL.vertex) fails.push({ key: `${s.name}.vertices`, want: '≤' + TOL.vertex, got: maxv, diff: maxv, category: 'vertex' });
      }
      if (ga.uvs && ra.uvs) {
        if (ga.uvs.length !== ra.uvs.length) {
          fails.push({ key: `${s.name}.uvs.len`, want: ga.uvs.length, got: ra.uvs.length, diff: Infinity, category: 'structure' });
        } else {
          let maxu = 0;
          for (let i = 0; i < ga.uvs.length; i++) maxu = Math.max(maxu, Math.abs(ga.uvs[i] - ra.uvs[i]));
          if (maxu > TOL.uv) fails.push({ key: `${s.name}.uvs`, want: '≤' + TOL.uv, got: maxu, diff: maxu, category: 'uv' });
        }
      }
    }
    if (s.expectedByteColor && s.family) {
      const st = r.straightVertexColor || s.straightVertexColor;
      if (st) {
        const got = byteOf(st, s.family);
        for (let i = 0; i < 4; i++) cmp(fails, `${s.name}.byte[${i}]`, got[i], s.expectedByteColor[i], TOL.byte, 'vertex-byte');
      }
    }
  }

  // 已知噪聲分類：只吞「精確符合 allowlist」的項，其餘照常 FAIL。
  const noise = [], real = [];
  const used = new Map();
  for (const f of fails) {
    const hit = KNOWN_NOISE.find((n) =>
      n.lobby === key && n.clip === anim && Math.abs(n.t - t) < 1e-9
      && n.category === f.category && f.diff <= n.maxDiff);
    if (!hit) { real.push(f); continue; }
    const n = (used.get(hit) || 0) + 1;
    used.set(hit, n);
    if (n > hit.maxItems) real.push(f); else noise.push(f);
  }
  return { file, key, anim, t, ok: real.length === 0, fails: real, noise };
}

function byteOf(straight, fam) {
  const [r, g, b, a] = straight;
  const gl = (x) => x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  const R = fam === 'mx' ? Math.round(Math.max(r, 0) * 255) : Math.round(gl(Math.max(r, 0)) * 255);
  const G = fam === 'mx' ? Math.round(Math.max(g, 0) * 255) : Math.round(gl(Math.max(g, 0)) * 255);
  const B = fam === 'mx' ? Math.round(Math.max(b, 0) * 255) : Math.round(gl(Math.max(b, 0)) * 255);
  const A = Math.round(a * 255);
  return [R, G, B, A].map((v) => Math.min(255, Math.max(0, v)));
}

function main() {
  const args = process.argv.slice(2);
  const sabotageKind = args.includes('--sabotage') ? args[args.indexOf('--sabotage') + 1] : null;
  const only = args.includes('--lobby') ? args[args.indexOf('--lobby') + 1] : null;

  if (!fs.existsSync(GOLDEN)) {
    console.log(`SKIP spine_value_golden_test：找不到 golden（${GOLDEN}）`);
    console.log('  → golden 是遊戲衍生資料，放 private Assets repo 的 testdata/spine_golden/。');
    process.exit(0);
  }
  if (!fs.existsSync(path.join(PLAYER, 'assets/spine'))) {
    console.log('SKIP spine_value_golden_test：本機無 assets/spine（串流資產未下載）');
    process.exit(0);
  }

  let files = fs.readdirSync(GOLDEN).filter((f) => f.endsWith('.json'));
  if (only) files = files.filter((f) => f.startsWith(only + '_'));
  if (!files.length) { console.log(`SKIP：golden 目錄無符合的檔（${only || '*'}）`); process.exit(0); }

  let pass = 0, fail = 0, noiseTotal = 0;
  for (const f of files) {
    let res;
    try { res = runOne(f, sabotageKind); }
    catch (e) { res = { file: f, ok: false, fails: [{ key: 'RUNNER', want: 'ok', got: e.message.slice(0, 200), diff: Infinity, category: 'structure' }], noise: [] }; }
    if (res.ok) {
      pass++;
      const n = res.noise.length ? `  [已知噪聲 ${res.noise.length}：${KNOWN_NOISE.find((x) => x.lobby === res.key)?.reason || ''}]` : '';
      console.log(`PASS ${f}${n}`);
      noiseTotal += res.noise.length;
    } else {
      fail++;
      console.log(`FAIL ${f}  (不符 ${res.fails.length} 項，列前 5)`);
      for (const x of res.fails.slice(0, 5)) {
        const d = x.diff === Infinity ? '' : ` 差 ${x.diff.toExponential(3)}`;
        console.log(`   · ${x.key}: 期望 ${x.want} runtime ${x.got}${d}`);
      }
    }
  }
  console.log(`\n==== ${pass} PASS / ${fail} FAIL  (${files.length} golden${noiseTotal ? `，已知噪聲 ${noiseTotal} 項` : ''})${sabotageKind ? '  [SABOTAGE=' + sabotageKind + ']' : ''} ====`);
  process.exit(fail ? 1 : 0);
}

main();
