// media_cors_test.mjs — 接進 WebAudio 圖的媒體元素必須經過 graphAudio()（打包版 crossOrigin）的回歸測試
//   node tests/media_cors_test.mjs
// 迴歸重點（2026-12-20，發 Release 前本機實打包抓到）：打包版頁面是 file://、媒體是 app://（跨來源），
// 媒體元素一旦 createMediaElementSource 接進 WebAudio（BGM 的 GainNode、語音的音量與脣形分析器），
// 跨來源資源會被瀏覽器輸出成靜音（主控台「MediaElementAudioSource outputs zeroes due to CORS access
// restrictions」）。實測：同一個 BGM，沒設 crossOrigin 時 Analyser rms 0；設 anonymous 後 rms 0.034。
// dev／網頁版是同源，所以只在打包版設。
//
// A. 從 renderer/app.js 切出「真正的」graphAudio：注入假 Audio → 打包版設 crossOrigin='anonymous'、dev 不設。
// B. 靜態規則：app.js 裡任何函式本體含 createMediaElementSource( 的，不得同時出現 new Audio(
//    （在裡面 new 出來的元素一定是直接接進圖的）；setBgm／playVoice 必須用 graphAudio(。
// C. 突變測試：拿掉 crossOrigin 那行 → 紅；把 setBgm 改回 new Audio( → 紅；突變沒命中也要紅。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (m) => { pass++; console.log(`  OK ${m}`); };
const bad = (m) => { fail++; console.log(`  FAIL ${m}`); };
const expect = (cond, good, msg) => (cond ? ok(good) : bad(msg));

const src = fs.readFileSync(path.join(ROOT, 'renderer/app.js'), 'utf8');
// 大括號配對切出單一函式
function fnBody(source, name) {
  const i = source.indexOf(`function ${name}(`);
  if (i < 0) return null;
  const j = source.indexOf('{', i);
  let depth = 0, k = j;
  for (; k < source.length; k++) {
    if (source[k] === '{') depth++;
    else if (source[k] === '}') { depth--; if (!depth) break; }
  }
  return source.slice(i, k + 1);
}
class FakeAudio { constructor(s) { this.src = s; this.crossOrigin = null; } }
const compile = (fnSrc, prod) => new Function('IS_ELECTRON_PROD', 'Audio', `${fnSrc}\nreturn graphAudio;`)(prod, FakeAudio);

// ================= A. graphAudio =================
console.log('[A] graphAudio（從 renderer/app.js 切出）');
const FN = fnBody(src, 'graphAudio');
if (!FN) { bad('app.js 找不到 function graphAudio('); process.exit(1); }
{
  const prod = compile(FN, true), dev = compile(FN, false);
  const a = prod('app://assets/bgm/Theme_09.ogg');
  expect(a.src === 'app://assets/bgm/Theme_09.ogg' && a.crossOrigin === 'anonymous', `打包版：crossOrigin=${a.crossOrigin}、src 原樣`, `打包版：crossOrigin=${a.crossOrigin}（應為 anonymous）`);
  const d = dev('assets/bgm/Theme_09.ogg');
  expect(d.src === 'assets/bgm/Theme_09.ogg' && !d.crossOrigin, `dev／網頁版：crossOrigin=${JSON.stringify(d.crossOrigin)}（不設，行為與修正前相同）`, `dev／網頁版：crossOrigin=${JSON.stringify(d.crossOrigin)}（不應設）`);
}

// ================= B. 靜態規則 =================
console.log('[B] 接進 WebAudio 圖的元素都經過 graphAudio');
{
  // 列出所有頂層 function（名稱＋本體）
  const fns = [];
  const re = /\bfunction\s+(\w+)\s*\([^)]*\)\s*\{/g;
  let m;
  while ((m = re.exec(src))) {
    const j = m.index + m[0].length - 1;
    let depth = 0, k = j;
    for (; k < src.length; k++) {
      if (src[k] === '{') depth++;
      else if (src[k] === '}') { depth--; if (!depth) break; }
    }
    fns.push({ name: m[1], body: src.slice(m.index, k + 1) });
    re.lastIndex = m.index + m[0].length;   // 巢狀函式讓外層先收；內層由外層本體涵蓋
  }
  const routed = fns.filter((f) => f.body.includes('createMediaElementSource('));
  expect(routed.length >= 1, `找到 ${routed.length} 個會 createMediaElementSource 的函式：${routed.map((f) => f.name).join('、')}`, '沒有任何 createMediaElementSource（程式結構已變，這支探針的前提失效）');
  const offenders = routed.filter((f) => /new Audio\(/.test(f.body));
  expect(offenders.length === 0, '含 createMediaElementSource 的函式本體裡沒有任何 new Audio(', `這些函式自己 new Audio( 再接進圖（打包版會靜音）：${offenders.map((f) => f.name).join('、')}`);
  for (const name of ['setBgm', 'playVoice']) {
    const body = fnBody(src, name);
    expect(!!body && /\bgraphAudio\(/.test(body) && !/new Audio\(/.test(body), `${name} 用 graphAudio() 建立元素`, `${name} 沒有用 graphAudio()（或又出現 new Audio(）`);
  }
  // 突變：把 setBgm 改回 new Audio( → 上面的規則必須紅
  const mutSrc = src.replace('const audio = graphAudio(bgmUrl);', 'const audio = new Audio(bgmUrl);');
  const hit = mutSrc !== src;
  expect(hit, '突變有命中程式碼：setBgm 改回 new Audio(', '突變字樣沒命中（setBgm 已改寫，請更新突變樣本）');
  if (hit) {
    const mb = fnBody(mutSrc, 'setBgm');
    const caught = !(/\bgraphAudio\(/.test(mb) && !/new Audio\(/.test(mb));
    expect(caught, 'setBgm 改回 new Audio( → 靜態規則紅', 'setBgm 改回 new Audio( → 探針沒抓到');
  }
}

// ================= C. 突變：拿掉 crossOrigin =================
console.log('[C] 突變測試（拿掉 crossOrigin 那行）');
{
  const needle = "if (IS_ELECTRON_PROD) a.crossOrigin = 'anonymous';";
  const hit = FN.includes(needle);
  expect(hit, '突變有命中程式碼：拿掉 crossOrigin', '突變字樣沒命中（graphAudio 已改寫，請更新突變樣本）');
  if (hit) {
    const mut = compile(FN.replace(needle, ';'), true)('app://assets/x.ogg');
    expect(mut.crossOrigin !== 'anonymous', `拿掉 crossOrigin → 探針紅（crossOrigin=${JSON.stringify(mut.crossOrigin)}）`, '拿掉 crossOrigin → 探針沒抓到');
  }
}

console.log(`media_cors_test: ${pass} pass / ${fail} fail`);
process.exit(fail ? 1 : 0);
