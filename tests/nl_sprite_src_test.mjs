// nl_sprite_src_test.mjs — Now Loading sprite 位址改寫（assetUrl／nlSpriteSrc）的回歸測試（Node，不啟 electron）
//   node tests/nl_sprite_src_test.mjs
// 迴歸重點（2026-12-20，發 Release 前本機實打包抓到）：index.html 的 <img src="assets/ui/loading_*.png">
// 在 dev 是相對路徑，但 vite build 會把小圖 inline 成 data: URL、其餘轉成 ./dist/assets/<hash>。
// 舊寫法把 src 一律丟進 assetUrl() → 打包版（file:）得到 app://data:image/png…／app://./dist/…，
// 16 張全 404，右下角一排破圖圖示。dev（src 是相對路徑）與網頁版（assetUrl 是恆等）都看不到。
//
// A. 直接從 renderer/app.js 切出「真正的」assetUrl／nlSpriteSrc 來測（不另寫一份實作）。
// B. 突變測試：把防護在記憶體裡拿掉（兩處分別、以及兩處同時＝事故原狀），探針必須變紅；
//    突變字樣沒命中（程式碼改寫）也要紅，避免突變體悄悄變成「什麼都沒測」。
// C. 建置產物檢查：若已有 index.prod.html（vite build 產物），對 #nlNow 每個 <img> 套用真正的
//    nlSpriteSrc（IS_ELECTRON_PROD=true），結果不得是 app://data:／app://./，非 data: 的結果必須指向存在的檔案。
//    這一段關掉「dev 測過＝打包版沒事」的缺口：量的是建置後的 HTML，不是源碼。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (m) => { pass++; console.log(`  OK ${m}`); };
const bad = (m) => { fail++; console.log(`  FAIL ${m}`); };
const expect = (cond, good, msg) => (cond ? ok(good) : bad(msg));

const src = fs.readFileSync(path.join(ROOT, 'renderer/app.js'), 'utf8');
// 切出單一 function（大括號配對，不看縮排）
function extract(name) {
  const i = src.indexOf(`function ${name}(`);
  if (i < 0) throw new Error(`app.js 找不到 function ${name}(`);
  const j = src.indexOf('{', i);
  let depth = 0, k = j;
  for (; k < src.length; k++) {
    if (src[k] === '{') depth++;
    else if (src[k] === '}') { depth--; if (!depth) break; }
  }
  return src.slice(i, k + 1);
}
const FN_ASSET = extract('assetUrl');
const FN_NL = extract('nlSpriteSrc');
const compile = (fnAsset, fnNl, prod) => new Function('IS_ELECTRON_PROD', `${fnAsset}\n${fnNl}\nreturn { assetUrl, nlSpriteSrc };`)(prod);

const DEV = 'assets/ui/loading_n1.png';                       // index.html 源碼寫法（dev／網頁版）
const DATA = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADsAAABQCAYAAACnFg0qAAAHxUlEQVR4nO2cTYwcRxXHf1XdPTPrL9bE';   // vite build inline
const HASHED = './dist/assets/loading_arona-BL7ka7t2.png';    // vite build 沒 inline 的那張
const OTHERS = ['blob:https://example.test/8c1f', 'https://example.test/a.png', 'app://assets/ui/loading_arona.png', '/assets/ui/loading_n1.png', '#frag'];
const CORRUPT = /^app:\/\/(?:data:|\.\/)/i;                   // 事故字樣

// 判定清單：回傳 { fails, total }。真實實作與突變體都用同一份，紅才能歸因於防護。
// prodMode＝這份 api 是以哪種模式編譯的（期望值隨模式而異；一份 api 只測一種模式）。
function verify(api, prodMode) {
  const fails = [];
  let total = 0;
  const eq = (got, want, label) => { total++; if (got !== want) fails.push(`${label}：得到 ${String(got).slice(0, 64)}，預期 ${String(want).slice(0, 64)}`); };
  const tag = prodMode ? '打包版' : 'dev／網頁版';
  const pre = prodMode ? 'app://' : '';
  eq(api.nlSpriteSrc(DEV), pre + DEV, `${tag}／nlSpriteSrc（源碼相對路徑）`);
  eq(api.nlSpriteSrc(DATA), DATA, `${tag}／nlSpriteSrc（vite inline 的 data:）不可加前綴`);
  eq(api.nlSpriteSrc(HASHED), HASHED, `${tag}／nlSpriteSrc（vite 雜湊過的 ./dist/…）不可加前綴`);
  for (const o of OTHERS) eq(api.nlSpriteSrc(o), o, `${tag}／nlSpriteSrc（${o.slice(0, 22)}）不可加前綴`);
  eq(api.assetUrl(DEV), pre + DEV, `${tag}／assetUrl（相對路徑）`);
  eq(api.assetUrl(DATA), DATA, `${tag}／assetUrl（data:）不可加前綴`);
  eq(api.assetUrl('blob:https://example.test/8c1f'), 'blob:https://example.test/8c1f', `${tag}／assetUrl（blob:）不可加前綴`);
  eq(api.assetUrl('app://assets/ui/x.png'), 'app://assets/ui/x.png', `${tag}／assetUrl（app://）不可重複加前綴`);
  return { fails, total };
}

// ================= A. 真實實作 =================
console.log('[A] 真實實作（從 renderer/app.js 切出 assetUrl／nlSpriteSrc）');
let prod, dev;
try { prod = compile(FN_ASSET, FN_NL, true); dev = compile(FN_ASSET, FN_NL, false); } catch (e) { bad(`實作無法編譯：${e.message}`); process.exit(1); }
{
  const rProd = verify(prod, true), rDev = verify(dev, false);
  rProd.fails.length === 0 ? ok(`打包版：${rProd.total} 個斷言全對（只有源碼相對路徑加 app://，其餘原樣）`) : rProd.fails.forEach((m) => bad(m));
  rDev.fails.length === 0 ? ok(`dev／網頁版：${rDev.total} 個斷言全對（全部原樣）`) : rDev.fails.forEach((m) => bad(m));
  ok(`實際字樣：nlSpriteSrc('data:image/png…') → ${prod.nlSpriteSrc(DATA).slice(0, 30)}…`);
  ok(`實際字樣：nlSpriteSrc('./dist/assets/loading_arona-….png') → ${prod.nlSpriteSrc(HASHED)}`);
}

// ================= B. 突變測試 =================
console.log('[B] 突變測試（把防護在記憶體裡拿掉，探針必須變紅）');
const NL_GUARD = 'return /^(?:[a-z][a-z0-9+.-]*:|\\.?\\/|#)/i.test(rel) ? rel : assetUrl(rel);';
const NL_OLD = 'return assetUrl(rel);';                                             // 543b8d5…到 5524184 的舊寫法
const ASSET_GUARD = 'if (!IS_ELECTRON_PROD || /^(?:[a-z][a-z0-9+.-]*:)/i.test(String(p))) return p;';
const ASSET_OLD = 'if (!IS_ELECTRON_PROD) return p;';                               // 只有 IS_ELECTRON_PROD 判斷
const mutate = (fnSrc, needle, repl) => {
  if (!fnSrc.includes(needle)) return { hit: false };
  return { hit: true, out: fnSrc.replace(needle, repl) };
};
const mutations = [
  ['nlSpriteSrc 退回舊寫法（一律 assetUrl）', () => ({ a: FN_ASSET, n: mutate(FN_NL, NL_GUARD, NL_OLD) })],
  ['assetUrl 拿掉中央防護', () => ({ a: mutate(FN_ASSET, ASSET_GUARD, ASSET_OLD), n: FN_NL })],
  ['兩處同時拿掉＝2026-12-20 事故原狀', () => ({ a: mutate(FN_ASSET, ASSET_GUARD, ASSET_OLD), n: mutate(FN_NL, NL_GUARD, NL_OLD) })],
];
for (const [label, build] of mutations) {
  const { a, n } = build();
  const hit = [a, n].every((x) => typeof x === 'string' || x.hit === true);
  expect(hit, `突變有命中程式碼：${label}`, `突變字樣沒命中（程式碼已改寫，這條突變失效——請更新突變樣本）：${label}`);
  if (!hit) continue;
  let mut;
  try { mut = compile(typeof a === 'string' ? a : a.out, typeof n === 'string' ? n : n.out, true); } catch (e) { bad(`突變體無法編譯：${label}：${e.message}`); continue; }
  const r = verify(mut, true);
  // 事故字樣要看四條路：nlSpriteSrc 的兩種建置產物位址，以及 assetUrl 被直接呼叫（中央防護存在的理由）
  const probes = [['nlSpriteSrc(data:)', mut.nlSpriteSrc(DATA)], ['nlSpriteSrc(./dist)', mut.nlSpriteSrc(HASHED)], ['assetUrl(data:)', mut.assetUrl(DATA)], ['assetUrl(blob:)', mut.assetUrl('blob:https://example.test/8c1f')]];
  const corrupt = probes.filter(([, v]) => CORRUPT.test(v) || /^app:\/\/blob:/i.test(v));
  expect(r.fails.length > 0 && corrupt.length > 0, `${label} → 探針紅 ${r.fails.length}／${r.total} 項，並產生 ${corrupt.length}／4 個事故字樣（${corrupt.map(([k]) => k).join('、')}）`, `${label} → 探針沒抓到（紅 ${r.fails.length} 項／事故字樣 ${corrupt.length}）——探針不夠靈敏`);
}
{ // 突變命中判定本身要可靠：拿不存在的字樣去 mutate → hit=false
  const m = mutate(FN_NL, '這個字樣不存在_ZZ', 'x');
  expect(m.hit === false, '突變字樣漂移時 hit=false → 上一段會記 FAIL', '突變命中判定失效');
}

// ================= C. 建置產物檢查（vite build 之後才有） =================
console.log('[C] 建置產物：index.prod.html 的 #nlNow <img>');
const htmlPath = path.join(ROOT, 'index.prod.html');
if (!fs.existsSync(htmlPath)) {
  console.log('  SKIP 沒有 index.prod.html（尚未 vite build）——Build & Release Desktop 會在建置後跑這一段');
} else {
  const html = fs.readFileSync(htmlPath, 'utf8');
  const i = html.indexOf('id="nlNow"');
  expect(i > 0, 'index.prod.html 找得到 #nlNow', 'index.prod.html 沒有 #nlNow');
  const seg = i > 0 ? html.slice(i, i + 80000) : '';
  const srcs = [...seg.matchAll(/<img\b[^>]*\bsrc="([^"]*)"/g)].map((m) => m[1]).slice(0, 16);
  expect(srcs.length === 16, `#nlNow 有 16 個 <img>（實得 ${srcs.length}）`, `#nlNow <img> 數量錯：${srcs.length}`);
  let corrupted = 0, data = 0, files = 0;
  for (const s of srcs) {
    const out = prod.nlSpriteSrc(s);
    if (CORRUPT.test(out)) { corrupted++; bad(`改寫後是壞位址：${out.slice(0, 50)}`); continue; }
    if (/^data:/i.test(out)) { data++; continue; }
    files++;
    const rel = out.replace(/^app:\/\/assets\//, 'assets/');
    expect(fs.existsSync(path.join(ROOT, rel)), `非 data: 的位址指向存在的檔案：${rel}`, `改寫後指向不存在的檔案：${rel}`);
  }
  expect(corrupted === 0 && srcs.length === 16, `16 張全部是可用位址：data: inline ${data} 張／檔案 ${files} 張，沒有 app://data:／app://./`, `仍有 ${corrupted} 張是壞位址`);
  // 同一份建置產物用「事故原狀」跑 → 必須全壞（證明這一段抓得到今天的事故，而不是因為 vite 恰好沒 inline）
  const incident = compile(mutate(FN_ASSET, ASSET_GUARD, ASSET_OLD).out || FN_ASSET, mutate(FN_NL, NL_GUARD, NL_OLD).out || FN_NL, true);
  const oldBad = srcs.filter((s) => CORRUPT.test(incident.nlSpriteSrc(s))).length;
  console.log(`  INFO 同一份 index.prod.html 套用事故前的寫法 → ${oldBad}／16 張變成 app://data:／app://./（今天的實測是 16／16）`);
}

console.log(`nl_sprite_src_test: ${pass} pass / ${fail} fail`);
process.exit(fail ? 1 : 0);
