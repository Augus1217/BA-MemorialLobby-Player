// wp_scale_ab_test.mjs — 工作頁縮放＝遊戲真值（vh/activeHeight；預設開，?wpScale=off 回舊公式）迴歸探針（2027-01-01）
// 依據：notes_arona_workpage_aspect_verdict.md（遊戲工作頁沒有 UIManualScaleByAspect：
// prefab 210 MB typetree 全掃 0 命中、libil2cpp 全 .text 窮舉——工作頁類別無 AddComponent、
// 不讀 screenSize／ScreenService；level1 UIRoot 元件＝UIManager／UIPanel／UIRoot／CameraFovScaler）
// ⇒ 遊戲工作頁 charScale 真值＝NGUI 的 vh/activeHeight（UIRoot.get_activeHeight 0x1C4D4DC：
// aspect<2960/1440 取 round(2960/aspect)，否則 manualHeight=1440；桌面 IndicatorBarRatio=0）；
// 超寬帶（aspect>2960/1440）UIBackgroundExtender（0x3B6BA18）再乘 min(2.1667, aspect)/(2960/1440)。
// 2027-01-01 使用者裁示「請自己判斷」後轉預設：工作頁的對話泡／熱區／立繪全以骨架單位乘 charScale
// 定位（positionWorkpageChat、wpColliderRect、spine 子節點），隨 charScale 等比、無需重校。
// 一般廳不受影響（仍走 vw/3000 × aspectScaleFor；visible_width_test 的 0.6781 @1920×1046 不變）。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const src = fs.readFileSync(path.join(ROOT, 'renderer/app.js'), 'utf8');

let pass = 0;
function ok(cond, msg) { assert.ok(cond, msg); pass++; }
const near = (a, b, eps) => Math.abs(a - b) <= eps;

const grab = (name) => {
  const m = src.match(new RegExp(`(const ${name} = [^\\n]*\\n|function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\})`));
  assert.ok(m, `找不到 ${name}`);
  return m[0];
};
// 以模組同值常數＋工作頁判定 stub 建立 wpActiveHeight／wpKprojScale（旗標可切）
const WP_STUB = (k) => (k === 'Arona_home' ? {} : null);
const build = (flagOn) => new Function(
  'WP_SCALE_GAME', 'WP_STD_ASPECT', 'ASPECT_WIDE', 'workpageFor',
  `${grab('wpActiveHeight')}\n${grab('wpKprojScale')}\nreturn { wpActiveHeight, wpKprojScale };`,
)(flagOn, 2960 / 1440, 2.1666667, WP_STUB);

// ── 1. 源碼守衛：旗標 regex（預設開）、常數、fitScene 接線 ──
ok(/const WP_SCALE_GAME = !\/\(\?:\[&\?#\]\)wpScale=off\/\.test\(location\.search \+ location\.hash\);/.test(src),
  '預設開：只有 ?wpScale=off 會關（比照 ASPECT_SCALE_OFF 的關閉寫法）');
ok(!/wpScale=game/.test(src), '舊的開啟旗標 ?wpScale=game 已移除（預設即真值）');
ok(/const WP_STD_ASPECT = 2960 \/ 1440;/.test(src), 'WP_STD_ASPECT＝2960/1440（ScreenService.StandardAspectRatio）');
ok(/const wpK = wpKprojScale\(currentLobby, vw, vh\);\s*\n\s*if \(wpK\) charScale = wpK;\s*\n\s*const aspScale = wpK \? 0 : aspectScaleFor\(currentLobby, vw, vh\);\s*\n\s*if \(aspScale\) charScale \*= aspScale;/.test(src),
  'fitScene：wpK 有值才覆寫 charScale，且工作頁真值下不乘 aspectScaleFor');
ok((src.match(/charScale = vw \/ VISIBLE_W_SPINE;/g) || []).length === 1,
  '一般廳公式 charScale = vw / VISIBLE_W_SPINE 仍是唯一入口（visible_width_test 相容）');

// ── 2. 預設＋工作頁：vh/activeHeight 真值 ──
{
  const on = build(true);
  ok(near(on.wpKprojScale('Arona_home', 1920, 1040), 0.648784, 1e-6),
    `1920×1040 → ${on.wpKprojScale('Arona_home', 1920, 1040).toFixed(6)}（1040/1603＝0.648784；裁決員定案值）`);
  ok(near(on.wpKprojScale('Arona_home', 1920, 1080), 0.648649, 1e-6),
    `1920×1080 → ${on.wpKprojScale('Arona_home', 1920, 1080).toFixed(6)}（1080/1665＝0.648649）`);
  ok(near(on.wpKprojScale('Arona_home', 2560, 1080), 0.790540, 1e-6),
    `2560×1080 → ${on.wpKprojScale('Arona_home', 2560, 1080).toFixed(6)}（1080/1440×2.1667/2.0556＝0.790540；超寬帶 UIBackgroundExtender）`);
  ok(near(on.wpKprojScale('Arona_home', 3840, 1080), 0.790540, 1e-6),
    `3840×1080 → ${on.wpKprojScale('Arona_home', 3840, 1080).toFixed(6)}（factor 上限 min(2.1667, aspect) 封頂）`);
  ok(near(on.wpKprojScale('Arona_home', 1280, 1024), 1024 / 2368, 1e-6),
    `1280×1024 → ${on.wpKprojScale('Arona_home', 1280, 1024).toFixed(6)}（1024/round(2960/1.25)＝1024/2368）`);
  ok(near(0.676923 / on.wpKprojScale('Arona_home', 1920, 1040), 1.04337, 1e-4),
    `舊公式 0.676923 ÷ 真值 ＝ ${(0.676923 / on.wpKprojScale('Arona_home', 1920, 1040)).toFixed(5)}（期望 1.04337＝舊版大 4.34%）`);
  // 真值不能外溢到一般廳
  ok(on.wpKprojScale('Hanako_home', 1920, 1040) === 0, '一般廳 Hanako_home 回 0（維持 aspect 層）');
  ok(on.wpKprojScale('Yuuka_home', 2560, 1080) === 0, '一般廳 Yuuka_home @2560×1080 回 0');
}

// ── 3. ?wpScale=off：任何廳、任何尺寸都回 0（＝fitScene 走舊公式）──
{
  const off = build(false);
  for (const [vw, vh] of [[1920, 1040], [1920, 1080], [2560, 1080], [1280, 1024]]) {
    ok(off.wpKprojScale('Arona_home', vw, vh) === 0, `?wpScale=off：Arona_home @${vw}×${vh} 回 0（走舊公式）`);
  }
  ok(off.wpKprojScale('Hanako_home', 1920, 1040) === 0, '?wpScale=off：一般廳回 0');
}

// ── 4. wpActiveHeight＝UIRoot.get_activeHeight（與 initLobbyParticles 的 wpActiveH 同式）──
{
  const ref = (vw, vh) => { const asp = vw / vh; return Math.round(asp < (2960 / 1440) ? 2960 / asp : 1440); };
  const { wpActiveHeight } = build(true);
  ok(wpActiveHeight(1920, 1040) === 1603 && wpActiveHeight(1920, 1080) === 1665
    && wpActiveHeight(2560, 1080) === 1440 && wpActiveHeight(1280, 1024) === 2368,
    `activeHeight 定案：1603／1665／1440／2368（實際 ${wpActiveHeight(1920, 1040)}／${wpActiveHeight(1920, 1080)}／${wpActiveHeight(2560, 1080)}／${wpActiveHeight(1280, 1024)}）`);
  let allSame = true;
  for (let w = 640; w <= 3840; w += 137) for (let h = 480; h <= 2160; h += 211) {
    if (wpActiveHeight(w, h) !== ref(w, h)) allSame = false;
  }
  ok(allSame, '掃 24×9 組尺寸：wpActiveHeight 與 initLobbyParticles 的 wpActiveH 式逐值相同');
  ok(/const wpActiveH = Math\.round\(asp < \(2960 \/ 1440\) \? 2960 \/ asp : 1440\);/.test(src),
    'initLobbyParticles 的 wpActiveH 式仍在（兩處同式的另一半）');
  ok(wpActiveHeight(1920, 0) === 1603, 'vh=0 防呆 → 1603（1920×1040 預設）');
}

// ── 5. fitScene 端到端：用真 aspectScaleFor ＋ 真 fitScene 接線跑兩種廳 ──
{
  // aspect 常數＋aspectScaleFor（同 visible_width_test 的擷取法；ASPECT_SCALE_OFF 固定 false）
  const constSrc = src.slice(src.indexOf('const ASPECT_SCALE_OFF ='), src.indexOf('\nlet sceneXTarget'))
    .replace(/^const ASPECT_SCALE_OFF = .*$/m, 'const ASPECT_SCALE_OFF = false;')
    .replace(/^const _UNSET = .*$/m, '');
  assert.ok(/function aspectScaleFor\(/.test(constSrc), '擷取不到 aspectScaleFor');
  const wiring = /const wpK = wpKprojScale\(currentLobby, vw, vh\);\s*\n\s*if \(wpK\) charScale = wpK;\s*\n\s*const aspScale = wpK \? 0 : aspectScaleFor\(currentLobby, vw, vh\);\s*\n\s*if \(aspScale\) charScale \*= aspScale;/.exec(src);
  assert.ok(wiring, '擷取不到 fitScene 接線');
  const runFit = new Function('_UNSET', 'WP_SCALE_GAME', 'VISIBLE_W_SPINE', 'workpageFor', 'currentLobby', 'vw', 'vh',
    `${constSrc}\n${/const WP_STD_ASPECT = [^;]+;/.exec(src)[0]}\n${grab('wpActiveHeight')}\n${grab('wpKprojScale')}\n` +
    'let charScale = vw / VISIBLE_W_SPINE;   // fitScene 的前一行（一般廳入口）\n' + wiring[0] + '\nreturn charScale;');
  const fit = (flagOn, lobby, vw, vh) => runFit(Symbol('u'), flagOn, 3000, WP_STUB, lobby, vw, vh);
  ok(near(fit(true, 'Arona_home', 1920, 1040), 0.648784, 1e-6),
    `fitScene 預設：Arona_home @1920×1040 charScale＝${fit(true, 'Arona_home', 1920, 1040).toFixed(6)}（遊戲真值，不乘 aspect）`);
  ok(near(fit(true, 'Hanako_home', 1920, 1040), 0.676923, 1e-6),
    `fitScene 預設：Hanako_home @1920×1040 charScale＝${fit(true, 'Hanako_home', 1920, 1040).toFixed(6)}（一般廳＝舊值不變）`);
  ok(near(fit(false, 'Arona_home', 1920, 1040), 0.676923, 1e-6),
    `fitScene ?wpScale=off：Arona_home @1920×1040 charScale＝${fit(false, 'Arona_home', 1920, 1040).toFixed(6)}（回舊公式）`);
  ok(near(fit(false, 'Hanako_home', 1920, 1046), 0.6781, 0.0005),
    `fitScene ?wpScale=off：Hanako_home @1920×1046 ＝ ${fit(false, 'Hanako_home', 1920, 1046).toFixed(4)}（visible_width_test 的 0.6781 不變）`);
}

// ── 6. 突變：拿掉工作頁判定 → 一般廳被外溢（探針 2 的外溢守衛會紅）──
{
  const mut = grab('wpKprojScale').replace(
    'if (!WP_SCALE_GAME || !workpageFor(lobbyKey)) return 0;',
    'if (!WP_SCALE_GAME) return 0;');
  ok(mut !== grab('wpKprojScale'), '突變替換必須命中（工作頁判定）');
  const f = new Function('WP_SCALE_GAME', 'WP_STD_ASPECT', 'ASPECT_WIDE', 'workpageFor',
    `${grab('wpActiveHeight')}\n${mut}\nreturn wpKprojScale;`)(true, 2960 / 1440, 2.1666667, () => null);
  ok(f('Hanako_home', 1920, 1040) !== 0, '突變（無工作頁判定）→ 一般廳回非 0 → 外溢守衛會紅');
}
// ── 7. 突變：拿掉 round → 1040/1603.33 偏離定案值 → 真值守衛會紅 ──
{
  const mut = grab('wpActiveHeight').replace(
    'return Math.round(asp < WP_STD_ASPECT ? 2960 / asp : 1440);',
    'return asp < WP_STD_ASPECT ? 2960 / asp : 1440;');
  ok(mut !== grab('wpActiveHeight'), '突變替換必須命中（round）');
  const noRound = 1040 / (2960 / (1920 / 1040));
  ok(Math.abs(noRound - 0.648784) > 1e-6,
    `突變（無 round）→ 1920×1040 得 ${noRound.toFixed(6)}，偏離 0.648784 → 真值守衛會紅`);
}
// ── 8. 突變：fitScene 接線改回「一律乘 aspectScaleFor」→ 工作頁被多乘 1.0577（端到端守衛會紅）──
{
  const wired = src.includes('const aspScale = wpK ? 0 : aspectScaleFor(currentLobby, vw, vh);');
  ok(wired, 'fitScene 接線仍是 wpK ? 0 : aspectScaleFor（否則工作頁多乘 1.0577 → 端到端守衛會紅）');
}

console.log(`wp_scale_ab_test: ${pass} pass / 0 fail`);
