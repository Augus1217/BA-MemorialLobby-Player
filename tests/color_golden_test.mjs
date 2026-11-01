// color_golden_test.mjs — 工單 12 T12：色彩回歸基準（防「大規模漂移」，不做微調門檻）。
//
// 用法：
//   node color_golden_test.mjs <screenshot.png>          # 正常驗證（exit 0=PASS / 1=FAIL）
//   node color_golden_test.mjs <screenshot.png> --demo-fail   # 對「故意弄壞」的參照跑（self-test）
//
// 輸入：1920×1046 的 hanako_home 截圖（harness 產生：HUD=0、intro 收斂後；
//       例：xvfb-run -a npx electron ~/BA-Agent-Output12/scripts/ab_capture_main.js 後取 ab0_current.png）
//
// 斷言：
//   1) 七個平塗色塊 RGB 落在 golden ±12（§1.1 game 真值；平塗區對相位/粒子不敏感）
//   2) 樹叢區 (1700,60)-(1900,260) luma 80–127 像素比例 < 40%
//      門檻依據：遊戲 30 幀相位序列 dark ∈ [0.3, 26.4]%（boke 漂移）、我們歷史最大 33.4%
//      → 40% 只會被「整體變暗」類回歸觸發，不會被相位誤傷。
//   3) （參考指標，不設門檻）80–95 bin：遊戲恆 0.0%，我們 1.7–5.9%（殘差未解，
//      見 Output12 data/t1_ca_urp_compare.md §4）——印出數值供追蹤。
//
// 更新基準：改了「有意的視覺」→ 用新遊戲真值重算 PATCH golden（必須同廳同解析度
// 遊戲幀量測），在 git commit message 註明理由；dark 門檻只准放寬不准收緊（防漂移初衷）。
import fs from 'node:fs';
import { inflateSync } from 'node:zlib';

const PATCHES = {
  '臉頰':   { xy: [614, 370],  golden: [252.8, 230.3, 219.1] },
  '白裙':   { xy: [1730, 956], golden: [245.9, 241.1, 236.2] },
  '粉髮':   { xy: [546, 124],  golden: [251.1, 203.4, 206.3] },
  '深藍領': { xy: [572, 464],  golden: [247.4, 185.8, 182.3] },
  '白建築': { xy: [1080, 86],  golden: [217.8, 223.3, 236.5] },
  '天空':   { xy: [1540, 466], golden: [193.3, 211.3, 234.7] },
  '樹葉暗部': { xy: [1688, 334], golden: [186.7, 210.2, 213.1] },
};
const PATCH_HALF = 10;      // 20×20 均值
const TOL = 12;             // 防漂移寬容（工單指定）
const TREE = { x0: 1700, y0: 60, x1: 1900, y1: 260 };
const DARK_MAX = 40.0;      // 80–127 比例上限（%）

function decodePNG(path) {
  const buf = fs.readFileSync(path);
  let pos = 8, w = 0, h = 0, bitDepth = 0, colorType = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); bitDepth = data[8]; colorType = data[9]; }
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(`不支援的 PNG（bitDepth=${bitDepth} colorType=${colorType}，僅 8-bit RGB/RGBA）`);
  }
  const raw = inflateSync(Buffer.concat(idat));
  const bpp = colorType === 6 ? 4 : 3;
  const stride = w * bpp;
  const out = Buffer.alloc(w * h * 3);
  let prev = Buffer.alloc(stride);
  let p = 0;
  for (let y = 0; y < h; y++) {
    const ft = raw[p++];
    const line = Buffer.from(raw.subarray(p, p + stride)); p += stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? line[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      if (ft === 1) line[i] = (line[i] + a) & 0xff;
      else if (ft === 2) line[i] = (line[i] + b) & 0xff;
      else if (ft === 3) line[i] = (line[i] + ((a + b) >> 1)) & 0xff;
      else if (ft === 4) {
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
        const pr = (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
        line[i] = (line[i] + pr) & 0xff;
      }
    }
    prev = Buffer.from(line);
    for (let x = 0; x < w; x++) {
      out[(y * w + x) * 3] = line[x * bpp];
      out[(y * w + x) * 3 + 1] = line[x * bpp + 1];
      out[(y * w + x) * 3 + 2] = line[x * bpp + 2];
    }
  }
  return { w, h, data: out };
}

function patchMean(im, cx, cy) {
  let r = 0, g = 0, b = 0, n = 0;
  for (let y = cy - PATCH_HALF; y < cy + PATCH_HALF; y++)
    for (let x = cx - PATCH_HALF; x < cx + PATCH_HALF; x++) {
      const o = (y * im.w + x) * 3;
      r += im.data[o]; g += im.data[o + 1]; b += im.data[o + 2]; n++;
    }
  return [r / n, g / n, b / n];
}

function treeDarkRatio(im) {
  let dark = 0, dark95 = 0, n = 0;
  for (let y = TREE.y0; y < TREE.y1; y++)
    for (let x = TREE.x0; x < TREE.x1; x++) {
      const o = (y * im.w + x) * 3;
      const L = 0.299 * im.data[o] + 0.587 * im.data[o + 1] + 0.114 * im.data[o + 2];
      if (L >= 80 && L <= 127) dark++;
      if (L >= 80 && L <= 95) dark95++;
      n++;
    }
  return { dark: (dark / n) * 100, dark95: (dark95 / n) * 100 };
}

function run(path, demoFail) {
  const im = decodePNG(path);
  if (im.w !== 1920 || im.h !== 1046) {
    console.log(`FAIL: 尺寸 ${im.w}×${im.h} ≠ 1920×1046（本基準綁 hanako_home 座標）`);
    return 1;
  }
  let failures = 0;
  console.log(`== 平塗色塊（golden ±${TOL}）==`);
  for (const [name, p] of Object.entries(PATCHES)) {
    let m = patchMean(im, p.xy[0], p.xy[1]);
    if (demoFail) m = m.map((v) => v * 0.5);   // 自我測試：亮度折半的「故意弄壞」參照
    const d = m.map((v, i) => v - p.golden[i]);
    const bad = d.some((x) => Math.abs(x) > TOL);
    if (bad) failures++;
    console.log(`  ${name} ${m.map((v) => v.toFixed(1)).join(',')}  Δ(${d.map((v) => v.toFixed(1)).join(',')})  ${bad ? 'FAIL' : 'ok'}`);
  }
  let { dark, dark95 } = treeDarkRatio(im);
  if (demoFail) { dark = dark * 1.0 + 55; dark95 = dark95 * 1.0 + 55; }  // 折半後暗端爆量（模擬）
  const darkBad = dark >= DARK_MAX;
  if (darkBad) failures++;
  console.log(`== 樹叢區 80–127 比例：${dark.toFixed(2)}%（門檻 <${DARK_MAX}%）${darkBad ? 'FAIL' : 'ok'}   [參考] 80–95：${dark95.toFixed(2)}%（遊戲恆 0.0%，殘差追蹤中）==`);
  if (failures === 0) { console.log('PASS'); return 0; }
  console.log(`FAIL（${failures} 項）`);
  return 1;
}

const path = process.argv[2];
const demoFail = process.argv.includes('--demo-fail');
if (!path) { console.log('用法: node color_golden_test.mjs <screenshot.png> [--demo-fail]'); process.exit(2); }
process.exit(run(path, demoFail));
