// 工單 18 T10：spine noise 的 L3 值比值——獨立參考實作（Python，
// tests/fixtures/spine_noise_l3_ref.jsonl，由 Assets/scripts/spine_noise_ref.py
// 產生）vs runtime（renderer/spine_noise.js 的 uniform 結構＋同公式 JS 求值）。
//
// 凍結 t ∈ {0, 2.5, 5, 10}、探針點 sel=(0.5,0.5)、vertA=1、mask=1（頁內部）。
// 容差 1e-6（工單 §3 T10）。JS 端自行解碼 noise PNG（zlib＋unfilter，非依賴 PIL）
// ——兩端在 PNG 像素空間對齊（引擎 GLSL 以 vec2(u,1−v) 取樣＝PNG row (1−v)·h）。
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
// ref 值：repo 內 fixture（20 筆，8.7KB；由 Assets/scripts/spine_noise_ref.py 產生，
// 可重跑腳本覆寫）。舊路徑 ~/BA-Agent-Output18/data/… 是產出時的交付目錄，不依賴它。
const REF = process.env.SPINE_NOISE_REF
  || path.join(root, 'tests/fixtures/spine_noise_l3_ref.jsonl');

let pass = 0;
const ok = (c, m) => { assert(c, m); pass++; };

// ── 極簡 PNG 解碼（8-bit RGB/RGBA、non-interlaced）───────────────────────────
function decodePng(file) {
  const buf = fs.readFileSync(file);
  assert(buf.readUInt32BE(0) === 0x89504e47, `${file} 不是 PNG`);
  let off = 8;
  let w = 0, h = 0, bitDepth = 0, colorType = 0;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9];
      assert(bitDepth === 8, `${file}: bitDepth ${bitDepth} 不支援`);
      assert(colorType === 2 || colorType === 6, `${file}: colorType ${colorType} 不支援`);
      assert(data[12] === 0, `${file}: interlace 不支援`);
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    off += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bpp = colorType === 6 ? 4 : 3;
  const stride = w * bpp;
  const out = new Uint8Array(w * h * bpp);
  let prev = new Uint8Array(stride);
  for (let y = 0; y < h; y++) {
    const base = y * (stride + 1);
    const filter = raw[base];
    const line = raw.subarray(base + 1, base + 1 + stride);
    const cur = new Uint8Array(stride);
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      let v = line[i];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
      }
      cur[i] = v & 0xff;
    }
    out.set(cur, y * stride);
    prev = cur;
  }
  return { w, h, bpp, data: out };
}

// ── runtime 側計算（renderer/spine_noise.js 的純函式）────────────────────────
const mod = await import(pathToFileURL(path.join(root, 'renderer/spine_noise.js')));
function pathToFileURL(p) { return 'file://' + p.replace(/\\/g, '/'); }

const table = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/spine_noise.json'), 'utf8'));
const NOISE_DIR = path.join(root, 'assets/spine_noise');
const noiseCache = {};
function noisePixels(name) {
  if (!noiseCache[name]) {
    const { w, h, bpp, data } = decodePng(path.join(NOISE_DIR, name));
    // 只留 R channel（ref/GLSL 都只取 .x）
    const r = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) r[i] = data[i * bpp];
    noiseCache[name] = { w, h, data: r };
  }
  return noiseCache[name];
}

// ── 對照 ─────────────────────────────────────────────────────────────────────
const rows = fs.readFileSync(REF, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
ok(rows.length === 20, `ref 應 20 行（5 材質×4 t），got ${rows.length}`);

const l3 = [];
const EPS = 1e-6;
let maxDiff = 0;
for (const r of rows) {
  const cfg = table[r.lobby]?.[r.material];
  ok(!!cfg, `${r.lobby}/${r.material} 應在 spine_noise.json`);
  if (r.kind === 'noflow') {
    // runtime uniform 值（spine_noise.js SpineNoiseShader 的 uniform 裝填來源＝同一 cfg.params）
    const uni = {
      uTime: r.t,
      uTilingSpeed: [cfg.params._NoiseTexTillingX, cfg.params._NoiseTexTillingY,
        cfg.params._PixelNoiseSpeedX, cfg.params._PixelNoiseSpeedY],
      uPowerCenter: [cfg.params._PixelNoisePower, cfg.params._CenterX, cfg.params._CenterY],
      uRotateSkew: [cfg.params._Rotate, cfg.params._SkewedX, cfg.params._SkewedY],
      uSlope: [cfg.params._SlopeForward, cfg.params._SlopeSide],
    };
    // uniform 逐項 1e-6（ref_uniforms vs runtime 裝填值）
    for (const k of ['_NoiseTexTillingX', '_NoiseTexTillingY', '_PixelNoiseSpeedX',
      '_PixelNoiseSpeedY', '_PixelNoisePower']) {
      const d = Math.abs((r.ref_uniforms[k] ?? NaN) - (cfg.params[k] ?? NaN));
      ok(d <= EPS, `${r.material} t=${r.t} uniform ${k} diff=${d}`);
      maxDiff = Math.max(maxDiff, d);
    }
    // offset：JS 端以 runtime 結構求值（computeNoflowOffset）vs ref（Python）
    const off = mod.computeNoflowOffset(cfg.params, noisePixels(cfg.noise_tex), r.t, r.sel);
    const d = Math.abs(off - r.ref_offset);
    ok(d <= EPS, `${r.material} t=${r.t} offset ref=${r.ref_offset} rt=${off} diff=${d}`);
    maxDiff = Math.max(maxDiff, d);
    l3.push({ kind: 'noflow', lobby: r.lobby, material: r.material, t: r.t,
      ref_offset: r.ref_offset, runtime_offset: off, diff: d,
      ref_noise_sample: r.ref_noise_sample, uniforms: uni });
  } else {
    const st = mod.computePortraitState(cfg.params, r.t, r.screenY);
    ok(st.discard === r.discard, `${r.material} t=${r.t} discard ref=${r.discard} rt=${st.discard}`);
    const dv = Math.abs(st.scan_v - r.scan_v);
    ok(dv <= EPS, `${r.material} t=${r.t} scan_v ref=${r.scan_v} rt=${st.scan_v} diff=${dv}`);
    ok(Math.abs(st.glitch_shift - r.glitch_shift) <= EPS, `${r.material} t=${r.t} glitch_shift`);
    maxDiff = Math.max(maxDiff, dv);
    l3.push({ kind: 'portrait', lobby: r.lobby, material: r.material, t: r.t,
      screenY: r.screenY, ref_scan_v: r.scan_v, runtime_scan_v: st.scan_v, diff: dv,
      discard: st.discard, glitch_shift: st.glitch_shift });
  }
}

// 產物：tests/.out/spine_noise_l3.json（每筆 lobby/material/t/ref/runtime/diff——
// 工單 §3 T10）。預設寫 repo 內 gitignored 目錄，不污染交付目錄。
const out = process.env.SPINE_NOISE_L3_OUT
  || path.join(root, 'tests', '.out', 'spine_noise_l3.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({
  _meta: {
    gate: 'tests/spine_noise_l3_test.mjs（工單18 T10）',
    ref: 'Assets/scripts/spine_noise_ref.py（不 import 引擎）',
    tolerance: EPS,
    maxDiff,
    probe: 'sel=(0.5,0.5) mask=1 vertA=1；portrait screenY=0.5',
  },
  rows: l3,
}, null, 1));

console.log(`spine_noise_l3_test: ${pass} assertions PASS（maxDiff=${maxDiff.toExponential(2)}）`);
