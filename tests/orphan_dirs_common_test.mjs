// 孤兒目錄清理 × particles/common 回歸探針（2026-12-21）。
//
// 背景：core pack 自 2026-12-21 起帶 assets/particles/common（365 張共用粒子貼圖），
// 但 main.js 的 orphanDirs() 原本把 assets/particles 底下「沒有被某 pack 精確宣告」的
// 子目錄都當孤兒；core 的 packPaths 只宣告 assets/particles 本體、不宣告 common →
// 使用者一按「清理孤兒」就會把 particles/common 整個刪掉（粒子又全部 404）。
//
// 這支用 main.js 的真函式（slice 出來跑，不是複製一份）釘住：
//   1. particles/common 不得出現在 orphanDirs()
//   2. particles/<lobby> 沒被安裝 → 仍是孤兒（原本的清理功能不能被閹掉）
//   3. 已安裝 lobby 的 spine/particles 目錄不被當孤兒
//   4. 突變：拿掉 common 的守衛 → common 必須出現在孤兒清單（測試會紅）
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
let pass = 0;
const ok = (cond, msg) => { assert(cond, msg); pass++; };

function grab(startMark, endMark) {
  const a = src.indexOf(startMark);
  assert(a > 0, '找不到 ' + startMark);
  const b = src.indexOf(endMark, a);
  assert(b > a, '找不到 ' + startMark + ' 的結尾');
  return src.slice(a, b);
}
const srcPackPaths = grab('function packPaths(key) {', '\n// 這個 pack 的關鍵路徑是否還在');
const srcPackClaims = grab('function packClaims(installed) {', '\n\nipcMain.handle(\'assets-verify\'');
const srcOrphan = grab('function orphanDirs(installed) {', '\n\nipcMain.handle(\'assets-clean-orphans\'');

const tmp = fs.mkdtempSync(path.join(os.homedir(), '.cache', 'ba-orphan-test-'));
const A = path.join(tmp, 'assets');
for (const rel of [
  'particles/common/FX_TEX_a.png',
  'particles/Hanako_home/boke_a.png',
  'particles/Stale_home/x.png',
  'spine/Hanako_home/Hanako_home.skel',
  'spine/Stale_home/Stale_home.skel',
  'scene/Hanako_home/s.png',
  'voice/JP_Hanako/v.ogg',
  'voice/JP_Stale/v.ogg',
  'sfx/UI_Button_Touch.ogg',
]) fs.mkdirSync(path.dirname(path.join(A, rel)), { recursive: true }) && fs.writeFileSync(path.join(A, rel), 'x');

function makeOrphan(code) {
  return new Function('fs', 'path', 'getAssetsDir', `${srcPackPaths}\n${srcPackClaims}\n${code}\nreturn orphanDirs;`)(
    fs, path, () => A);
}
const installed = { core: { version: 't' }, 'lobby/Hanako_home': { version: 't' }, 'voice/JP_Hanako': { version: 't' } };

try {
  const orphan = makeOrphan(srcOrphan);
  const out = orphan(installed).map((p) => path.relative(A, p).replace(/\\/g, '/')).sort();
  ok(!out.includes('particles/common'), `particles/common 不得是孤兒（實際：${out.join(',')}）`);
  ok(out.includes('particles/Stale_home'), 'particles/<未安裝 lobby> 仍要是孤兒（清理功能不能被閹掉）');
  ok(out.includes('spine/Stale_home'), 'spine/<未安裝 lobby> 仍是孤兒');
  ok(out.includes('voice/JP_Stale'), 'voice/<未安裝> 仍是孤兒');
  ok(!out.includes('particles/Hanako_home'), '已安裝 lobby 的 particles 目錄不是孤兒');
  ok(!out.includes('spine/Hanako_home'), '已安裝 lobby 的 spine 目錄不是孤兒');
  ok(!out.includes('scene/Hanako_home'), '已安裝 lobby 的 scene 目錄不是孤兒');
  ok(out.length === 3, `孤兒應恰好 3 個（實際 ${out.length}：${out.join(',')}）`);

  // 突變：拿掉 common 守衛 → common 必須變孤兒（本測試會紅）
  const mutated = srcOrphan.replace(/if \(group === 'particles' && ent\.name === 'common'\) continue;/, '');
  ok(mutated !== srcOrphan, '突變字樣必須命中（common 守衛那行）');
  const outM = makeOrphan(mutated)(installed).map((p) => path.relative(A, p).replace(/\\/g, '/'));
  ok(outM.includes('particles/common'), '突變體：沒有守衛時 particles/common 會變孤兒 → 測試會抓到');
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
}

console.log(`orphan_dirs_common_test: ${pass} pass / 0 fail`);
