// package_files_test.mjs — 主行程 require 圖 ⊆ package.json「build.files」打包白名單（Node，無相依、無網路）
//   node tests/package_files_test.mjs
// 迴歸重點：build.files 是逐檔白名單。543b8d5（2026-10-22）新增 main-i18n.js、被
// main.js／wallpaper.js／tray.js require，白名單沒跟著加 → 之後每一個桌面包（Linux／Win／mac）
// 啟動即「Cannot find module './main-i18n'」閃退；Build & Release Desktop 沒有啟動測試，
// 會把這種包直接發佈。2026-12-20 要發 Release 前本機實打包才抓到（距事發兩個月）。
//
// 這支探針從白名單裡的 *.js 進入點出發，靜態走字面量相對 require；任何到得了的本機模組
//   ① 不被白名單命中（打包時被丟掉）
//   ② require 了但檔案不存在（本機就會炸）
//   ③ 沒進 git（本機有、CI checkout 沒有 → 只有 CI 的包會炸）
// 任一成立 → FAIL。靜態走不到的動態 require（require(變數)）列為 NOTE。
// 靈敏度自證：量尺（glob 比對）對照 electron-builder 實際使用的 minimatch；走圖器用記憶體假專案
// 驗「漏列／不存在／註解誤判／多層鏈／環狀引用」；最後對真實白名單做兩種破壞，探針必須剛好紅那一個。

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (m) => { pass++; console.log(`  OK ${m}`); };
const bad = (m) => { fail++; console.log(`  FAIL ${m}`); };
// 相對路徑一律正規化成 / ：Windows 的 path.relative 會給反斜線，白名單 pattern 是 /
const relp = (f) => path.relative(ROOT, f).split(path.sep).join('/');
const expect = (cond, good, msg) => (cond ? ok(good) : bad(msg));

// ---- build.files 的 glob → RegExp（白名單只會用到 * ** ?；'!' 開頭是排除）----
const PH = '\u0000';
const toRe = (p) => new RegExp('^' + p
  .replace(/[.+^${}()|[\]\\]/g, '\\$&')
  .replace(/\*\*/g, PH)
  .replace(/\*/g, '[^/]*')
  .replace(/\?/g, '.')
  .split(PH).join('.*') + '$');
const matches = (file, patterns) => {
  let hit = false;
  for (let p of patterns) {
    const neg = p.startsWith('!');
    if (neg) p = p.slice(1);
    if (toRe(p).test(file)) hit = !neg;   // 後寫的排除可以翻掉先寫的命中（electron-builder 語意）
  }
  return hit;
};

// ---- 掃出 require(...) 的引數字串：跳過註解、字串、正則字面量 ----
// （'https://…' 的 // 不能當註解切掉整行；/^https?:\/\// 的 \/\/ 也不能）
function literals(src) {
  const out = [];
  let i = 0, quote = null, last = '';   // last＝上一個非空白字元，用來分辨 / 是正則還是除號
  while (i < src.length) {
    const c = src[i], n = src[i + 1];
    if (quote) {
      if (c === '\\') { i += 2; continue; }
      if (c === quote) { const q = quote; quote = null; last = q; i++; continue; }
      i++; continue;
    }
    if (c === '"' || c === "'" || c === '`') { quote = c; i++; continue; }
    if (c === '/' && n === '/') { i = src.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && n === '*') { i = src.indexOf('*/', i + 2); if (i < 0) break; i += 2; last = '/'; continue; }
    if (c === '/' && (last === '' || '(,=:[!&|?{};'.includes(last))) {
      let j = i + 1, cls = false;
      for (; j < src.length; j++) {
        const d = src[j];
        if (d === '\\') { j++; continue; }
        if (d === '[') cls = true; else if (d === ']') cls = false;
        else if (d === '/' && !cls) break;
        else if (d === '\n') break;          // 正則不含換行 → 當成除號誤判，退回一般掃描
      }
      if (src[j] === '/') { i = j + 1; last = '/'; continue; }
    }
    if (c === 'r' && src.startsWith('require', i) && !/[\w$.]/.test(last)) {
      let j = i + 7;
      while (/\s/.test(src[j] || '')) j++;
      if (src[j] === '(') {
        let k = j + 1, depth = 1, q = null;
        for (; k < src.length && depth; k++) {
          const d = src[k];
          if (q) { if (d === '\\') { k++; continue; } if (d === q) q = null; continue; }
          if (d === '"' || d === "'" || d === '`') { q = d; continue; }
          if (d === '(') depth++; else if (d === ')') depth--;
        }
        out.push(src.slice(j + 1, k - 1).trim());
        i = k; last = ')'; continue;
      }
    }
    if (!/\s/.test(c)) last = c;
    i++;
  }
  return out;
}

// ---- 走圖：io 抽象化（真實專案讀磁碟；假專案讀 Map）----
const realIo = {
  read: (f) => fs.readFileSync(f, 'utf8'),
  isFile: (f) => { try { return fs.statSync(f).isFile(); } catch { return false; } },
};
// 注意：「被誰 require」與「已掃描」必須是兩份集合——早期版本把被 require 的模組先登記進
// reached，出堆疊時又因「已登記」跳過不掃 → main→a→b→c 會斷在 a（假專案三層鏈就是守這個）。
function walk(entries, io = realIo) {
  const scanned = new Set(), requiredBy = new Map(), broken = [], dynamic = [];
  const resolveLocal = (from, spec) => {
    const base = path.resolve(path.dirname(from), spec);
    for (const c of [base, `${base}.js`, `${base}.json`, path.join(base, 'index.js')]) if (io.isFile(c)) return c;
    return null;
  };
  for (const stack = [...entries]; stack.length;) {
    const f = stack.pop();
    if (scanned.has(f)) continue;
    scanned.add(f);
    const by = relp(f);
    for (const arg of literals(io.read(f))) {
      const lit = arg.match(/^['"]([^'"]+)['"]$/);
      if (!lit) { dynamic.push(`${by}: require(${arg.slice(0, 50)})`); continue; }
      if (!lit[1].startsWith('.')) continue;   // 套件／node: 內建模組由 npm 與 Electron 管，不在這條規則內
      const target = resolveLocal(f, lit[1]);
      if (!target) { broken.push(`${by} → ./${lit[1].replace(/^\.\//, '')}`); continue; }
      if (!requiredBy.has(target)) requiredBy.set(target, []);
      requiredBy.get(target).push(by);
      stack.push(target);
    }
  }
  const reached = new Map([...scanned].map((f) => [f, requiredBy.get(f) || []]));
  return { reached, broken, dynamic };
}

// ---- 判定：{ missing, broken, untracked }（tracked＝git 追蹤集合；null＝不檢查）----
function judge({ reached, broken }, patterns, tracked) {
  const missing = [];
  for (const [f, by] of reached) {
    const rel = relp(f);
    if (!matches(rel, patterns)) missing.push(`${rel}（被 ${[...new Set(by)].join('、')} require）`);
  }
  const untracked = tracked ? [...reached.keys()].map((f) => relp(f)).filter((r) => !tracked.has(r)) : [];
  return { missing, broken, untracked };
}

// ================= 1. 量尺自證：matches() 對得上 minimatch =================
console.log('[1] 白名單比對器（matches）');
const sanity = [
  ['assets/ui/**', 'assets/ui/a.png', true], ['assets/ui/**', 'assets/ui/sub/a.webp', true], ['assets/ui/**', 'assets/ui', false],
  ['assets/clickfx/FX_TEX_*.png', 'assets/clickfx/FX_TEX_01.png', true], ['assets/clickfx/FX_TEX_*.png', 'assets/clickfx/other.png', false],
  ['assets/clickfx/FX_TEX_*.png', 'assets/sub/x/FX_TEX_01.png', false],
  ['build/trayTemplate*.png', 'build/trayTemplate@2x.png', true], ['dist/**', 'dist/assets/index-abc.js', true], ['dist/**', 'dist', false],
  ['main.js', 'main.js', true], ['main.js', 'main-i18n.js', false],
];
let minimatch = null;
try {   // 頂層 node_modules/minimatch 可能是 shim（{ minimatch }／{ default }），不是函式本身
  const mm = createRequire(import.meta.url)('minimatch');
  minimatch = typeof mm === 'function' ? mm : (mm?.minimatch || mm?.default || null);
} catch {}
for (const [p, f, want] of sanity) {
  const got = matches(f, [p]);
  expect(got === want, `${p}  ~  ${f} → ${got}`, `${p}  ~  ${f} → ${got}（預期 ${want}）`);
  if (minimatch) {
    const ref = minimatch(f, p, { dot: true });
    expect(ref === got, `與 minimatch 一致：${p} ~ ${f}`, `與 minimatch 不一致：${p} ~ ${f}（本探針 ${got}／minimatch ${ref}）`);
  }
}
if (!minimatch) console.log('  NOTE minimatch 不可解析（未 npm ci？）→ 跳過與 electron-builder 比對器的交叉比對');
expect(matches('node_modules/pixi.js/dist/a.js.map', ['node_modules/**', '!**/*.map']) === false, '排除樣式 !**/*.map 讓 .map 不命中', '排除樣式 !**/*.map 沒生效');
expect(matches('node_modules/pixi.js/dist/a.js', ['node_modules/**', '!**/*.map']) === true, '排除樣式不誤傷 .js', '排除樣式誤傷 .js');
expect(toRe('a.b.js').test('a.b.js') && !toRe('a.b.js').test('axb.js'), '跳脫正則特殊字元（. 等）', '沒跳脫特殊字元');

// ================= 2. 掃描器：註解／字串／正則不得誤判，也不得遮住真實 require =================
console.log('[2] require 掃描器（literals）');
{
  const src = [
    "const a = require('./a');",
    "// const z = require('./commented');",
    '/* require(\'./block\') */ const u = \'https://x.test/y\'; const re = /^https?:\\/\\//i.test(u); const d = require(dyn);',
    'const r2 = /require\\(\'\\.\\/rx\'\\)/;',
    "const s = \"require('./instring')\";",
    'const t = `x ${require ? 1 : 0}`;',
    "const e = x.require('./method'); const prequire = require('./preq');",
    "require( './spaced' );",
    "const n = require('node:path'); const pkg = require('electron');",
  ].join('\n');
  const got = literals(src);
  const want = ["'./a'", 'dyn', "'./preq'", "'./spaced'", "'node:path'", "'electron'"];
  expect(JSON.stringify(got) === JSON.stringify(want), `掃出 ${JSON.stringify(got)}`, `掃描結果 ${JSON.stringify(got)}（預期 ${JSON.stringify(want)}）`);
}

// ================= 3. 走圖器：記憶體假專案（三層鏈 main→a→b→c） =================
console.log('[3] 走圖器（walk）');
{
  const R = path.join(ROOT, '__fixture__');
  const F = (n) => path.join(R, n);
  const fsMap = new Map([
    [F('main.js'), "const a = require('./a');\n// require('./commented')\nconst d = require(dyn);\n"],
    [F('a.js'), "const b = require('./b');\nconst nope = require('./nope');\nconst p = require('path');\n"],
    [F('b.js'), "const c = require('./c');\nmodule.exports = 1;\n"],
    [F('c.js'), 'module.exports = 2;\n'],
    [F('commented.js'), 'module.exports = 1;\n'],
  ]);
  const io = { read: (f) => { if (!fsMap.has(f)) throw new Error('fixture 沒有 ' + f); return fsMap.get(f); }, isFile: (f) => fsMap.has(f) };
  const g = walk([F('main.js')], io);
  const rels = [...g.reached.keys()].map((f) => path.relative(R, f)).sort();
  expect(JSON.stringify(rels) === JSON.stringify(['a.js', 'b.js', 'c.js', 'main.js']), `三層鏈全部走到：${rels.join('→')}`, `走圖結果錯（多層鏈斷掉？）：${JSON.stringify(rels)}`);
  expect(g.broken.length === 1 && g.broken[0].includes('a.js → ./nope'), 'require 不存在的檔 → broken', `broken 判定錯：${JSON.stringify(g.broken)}`);
  expect(g.dynamic.length === 1 && g.dynamic[0].includes('require(dyn)'), '動態 require 被列出（NOTE）', `動態 require 沒被列出：${JSON.stringify(g.dynamic)}`);
  const j = judge(g, ['__fixture__/main.js', '__fixture__/a.js'], null);
  expect(j.missing.length === 2 && j.missing.every((m) => /^__fixture__\/[bc]\.js/.test(m)), '漏列的 b.js／c.js → missing', `missing 判定錯：${JSON.stringify(j.missing)}`);
  expect(j.broken.length === 1, 'broken 傳到判定層', '判定層沒收到 broken');
  expect(judge(g, ['__fixture__/**'], null).missing.length === 0, '白名單齊全 → missing=0', '白名單齊全卻仍 missing');
  const ju = judge(g, ['__fixture__/**'], new Set(['__fixture__/main.js']));
  expect(ju.untracked.length === 3, '沒進 git 的 3 個檔 → untracked', `untracked 判定錯：${JSON.stringify(ju.untracked)}`);
  // 環狀引用不得無限循環、不得重複計數（b 反過來 require a；原本的 b→c 保留）
  fsMap.set(F('b.js'), "const c = require('./c');\nconst back = require('./a');\nmodule.exports = 1;\n");
  const cyc = walk([F('main.js')], io);
  expect(cyc.reached.size === 4 && cyc.reached.get(F('a.js')).length === 2, '環狀引用（a↔b）正常收斂、不重複無限走', `環狀引用走圖錯：size=${cyc.reached.size}`);
}

// ================= 4. 真實專案 =================
console.log('[4] 真實專案：package.json build.files');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const files = pkg.build?.files;
if (!Array.isArray(files) || !files.length) { bad('package.json 沒有 build.files'); process.exit(1); }

// 進入點＝白名單裡 root 層的精確 *.js 檔（日後加新進入點，寫進白名單就會被走到）
const entries = files.filter((p) => !p.startsWith('!') && /^[\w.-]+\.js$/.test(p)).map((p) => path.join(ROOT, p));
const mainAbs = path.join(ROOT, pkg.main || 'main.js');
expect(entries.includes(mainAbs), `package.json main（${pkg.main}）本身在白名單裡`, `package.json main（${pkg.main}）不在白名單 → asar 裡沒有進入點`);
for (const e of entries) expect(fs.existsSync(e), `進入點存在：${relp(e)}`, `白名單列了不存在的進入點：${relp(e)}`);

const tracked = new Set(execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }).split('\n').filter(Boolean));
const graph = walk(entries);
const verdict = judge(graph, files, tracked);
for (const f of [...graph.reached.keys()].sort()) console.log(`  - ${relp(f)}  ← ${[...new Set(graph.reached.get(f))].join('、') || '(進入點)'}`);
expect(verdict.missing.length === 0, `到得了的 ${graph.reached.size} 個主行程模組全部被 build.files 命中`, verdict.missing.map((m) => `沒被打包：${m}`).join('；'));
expect(verdict.broken.length === 0, '沒有 require 不存在的本機模組', verdict.broken.map((m) => `require 不存在的模組：${m}`).join('；'));
expect(verdict.untracked.length === 0, '全部有進 git（CI checkout 拿得到）', verdict.untracked.map((m) => `沒進 git，CI 的包會缺：${m}`).join('；'));
if (graph.dynamic.length) console.log(`  NOTE 動態 require ${graph.dynamic.length} 處（靜態走圖看不到，人工確認）：\n    ${graph.dynamic.join('\n    ')}`);
else ok('沒有動態 require（靜態走圖涵蓋全部）');

// ================= 5. 破壞測試：同一張真實的圖，只動白名單，探針必須剛好紅那一個 =================
console.log('[5] 破壞測試（sabotage）');
{
  const deps = [...graph.reached.entries()].filter(([, by]) => by.length > 0).map(([f, by]) => ({ rel: relp(f), by: [...new Set(by)] }));
  const incident = deps.find((d) => d.rel === 'main-i18n.js');
  if (incident) {
    // 事故原樣重現：白名單就是少了這一行（543b8d5 → 2026-12-20 的實際狀態）
    const s = judge(graph, files.filter((p) => p !== 'main-i18n.js'), tracked);
    expect(s.missing.length === 1 && s.missing[0].startsWith('main-i18n.js'), `拿掉白名單那行「main-i18n.js」→ 剛好只紅它（事故重現：${s.missing[0]}）`, `拿掉「main-i18n.js」→ 探針報 ${JSON.stringify(s.missing)}，不夠準`);
  }
  const victim = incident || deps[0];
  if (victim) {
    const v = judge(graph, [...files, '!' + victim.rel], tracked);
    expect(v.missing.length === 1 && v.missing[0].startsWith(victim.rel), `加一條排除「!${victim.rel}」→ 剛好只紅它`, `排除「${victim.rel}」→ 探針報 ${JSON.stringify(v.missing)}，不夠準`);
    expect(judge(graph, files, tracked).missing.length === 0, '白名單不動 → 全綠（證明紅是白名單造成，不是圖）', '白名單完整卻仍紅');
  } else {
    bad('真實專案沒有任何「被別的模組 require」的白名單模組，無法做破壞測試（請人工確認探針仍有效）');
  }
}

console.log(`package_files_test: ${pass} pass / ${fail} fail`);
process.exit(fail ? 1 : 0);
