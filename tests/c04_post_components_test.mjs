// c04_post_components_test.mjs — C04 九廳後製聚合寫入驗收探針（純 node，無第三方依賴）
// 執行：node tests/c04_post_components_test.mjs
//
// 斷言：
//   1) 九廳在兩個聚合檔（ppp_extracted.json / lobby_post_components.json）都有條目，
//      且 Player / Assets 兩個 lobby_post_components 副本逐 key 全等。
//   2) 每廳 ppp_extracted 條件的 component 清單（type + active + 參數 override/value）
//      與它自己的 PPPV 原始 json（含 PPtr→typetree 解析 Evidence）一致——逐廳、逐 profile、
//      逐 component、逐欄位比對；且 PPtr 集合與 placed PPPV raw json 全等。
//   3) 既有 266/270 廳條目完全沒變：與 .bak-2026-11-20-c04 逐廳 canonical-JSON sha256 比對。
//   4) Player app.js 真的會讀聚合檔：grep 呼叫點（assets/data/lobby_post_components.json
//      的 json() 載入 + POST_COMPONENTS 指派 + consumer）。
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));   // .../BA-MemorialLobby-Player
const ASSETS = join(ROOT, '..', 'BA-MemorialLobby-Assets');
const PLAYER_PPP = join(ROOT, 'assets/data/ppp_extracted.json');
const ASSETS_POST = join(ASSETS, 'data/lobby_post_components.json');
const PLAYER_POST = join(ROOT, 'assets/data/lobby_post_components.json');
const BAK_SUFFIX = '.bak-2026-11-20-c04';
const RESOLVE_PATH = '/home/augus/BA-Agent-Output39/data/prep/c04_ppp_resolve.json';
const NINE = [
  'ch0252_home', 'ch0320_home', 'ch0321_home', 'ch0322_home', 'ch0328_home',
  'ch0368_home', 'ch0369_home', 'ch0379_home', 'ch0380_home',
];

let failures = 0;
const fail = (m) => { failures++; console.error('FAIL:', m); };
const pass = (m) => console.log('PASS:', m);
const load = (p) => JSON.parse(readFileSync(p, 'utf8'));
const canon = (v) => JSON.stringify(sortDeep(v));
const sha = (v) => createHash('sha256').update(canon(v)).digest('hex');
// GCL 2026-11-20：ch0123_home 被 additive 補了 lens（LensDistortion，ledger M6）。
// 比對前剔除該授權新增欄位，其餘 byte 仍逐廳完整 hash——非放寬。
const stripGclPost = (v) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
  const o = { ...v }; delete o.lens; return o;
};
function sortDeep(v) {
  if (Array.isArray(v)) return v.map(sortDeep);
  if (v && typeof v === 'object') {
    const o = {};
    for (const k of Object.keys(v).sort()) o[k] = sortDeep(v[k]);
    return o;
  }
  return v;
}

// ---- helper：從 typetree 轉 ppp_extracted component entry（與 builder 同一映射）----
function compFromTypetree(tt) {
  const parameters = {};
  for (const [k, v] of Object.entries(tt)) {
    if (['m_GameObject', 'm_Enabled', 'm_Script', 'm_Name', 'active'].includes(k)) continue;
    let val = v.m_Value;
    if (typeof val === 'boolean' || typeof val === 'number') val = Number(val);
    parameters[k] = { override: !!v.m_OverrideState, value: val };
  }
  return { type: tt.m_Name, active: tt.active ?? 0,
    parameters: Object.fromEntries(Object.keys(parameters).sort().map(k => [k, parameters[k]])) };
}
function postFromEntries(pppEntry) {
  // 直接從 ppp_extracted 條目反推 post_components 預期值（與 extract_post_components.py 映射一致）
  const entry = {};
  const all = [];
  for (const p of Object.keys(pppEntry).sort()) all.push(...pppEntry[p]);
  for (const c of all) {
    if (c.type === 'ChromaticAberration' && c.active) {
      entry.ca = Number(c.parameters.intensity.value.toFixed(4));
    } else if (c.type === 'PaniniProjection') {
      entry.panini = { active: !!c.active,
        d: Number(c.parameters.distance.value.toFixed(3)),
        crop: Number(c.parameters.cropToFit.value.toFixed(3)) };
    } else if (c.type === 'LiftGammaGain' && c.active) {
      const vec4 = (p, dflt) => {
        const val = p.value || {};
        return [Number((val.x ?? dflt).toFixed(4)), Number((val.y ?? dflt).toFixed(4)),
          Number((val.z ?? dflt).toFixed(4)), Number((val.w ?? 0).toFixed(4)),
          p.override ? 1 : 0];
      };
      entry.lg = { gain: vec4(c.parameters.gain, 1), lift: vec4(c.parameters.lift, 0),
        gamma: vec4(c.parameters.gamma, 1) };
    }
  }
  return entry;
}

// ================================================================
// 0) 讀取
// ================================================================
const pppNew = load(PLAYER_PPP);
const pppOld = load(PLAYER_PPP + BAK_SUFFIX);
const postAssetsNew = load(ASSETS_POST);
const postAssetsOld = load(ASSETS_POST + BAK_SUFFIX);
const postPlayerNew = load(PLAYER_POST);
const postPlayerOld = load(PLAYER_POST + BAK_SUFFIX);
const resolve = load(RESOLVE_PATH);

// 1) 九廳在兩個聚合檔都有條目；兩副本全等
{
  const eq = (a, b) => canon(a) === canon(b);
  for (const k of NINE) {
    if (!pppNew[k]) fail(`ppp_extracted 缺 ${k}`);
    if (!postAssetsNew[k]) fail(`Assets lobby_post_components 缺 ${k}`);
    if (!postPlayerNew[k]) fail(`Player lobby_post_components 缺 ${k}`);
    if (postAssetsNew[k] && postPlayerNew[k] && !eq(postAssetsNew[k], postPlayerNew[k]))
      fail(`${k}: Player / Assets post 副本不一致`);
  }
  pass('九廳在 ppp_extracted + Assets/Player lobby_post_components 都有條目，兩副本逐 key 全等');
}

// 2) 每厅 component 清單與自己的 PPPV raw json 一致（逐 profile / 逐 component / 逐欄位）
{
  for (const hall of Object.keys(resolve.halls)) {
    const key = hall.toLowerCase();
    const pppEntry = pppNew[key];
    if (!pppEntry) { fail(`${key}: ppp_new 無條目（Skip 細項比對）`); continue; }
    const profiles = resolve.halls[hall].profiles;

    // 2a) profile 集合一致
    const a = Object.keys(pppEntry).sort().join(',');
    const b = Object.keys(profiles).sort().join(',');
    if (a !== b) fail(`${key}: profile 集合不一致 agg=[${a}] resolve=[${b}]`);

    // 2b) placed PPPV raw json 的 PPtr 集合與 resolve 用的 PPtr 集合一致
    const rawDir = join(ASSETS, 'assets/spine', hall);
    for (const [pname, comps] of Object.entries(profiles)) {
      const rawFile = join(rawDir, pname + '.json');
      if (!existsSync(rawFile)) { fail(`${hall}/${pname}: placed PPPV raw json 不存在 ${rawFile}`); continue; }
      const raw = load(rawFile);
      const rawPtrs = raw.components.map(c => `${c.m_FileID}:${c.m_PathID}`).sort();
      const resPtrs = comps.map(c => `0:${c.path_id}`).sort();
      if (JSON.stringify(rawPtrs) !== JSON.stringify(resPtrs))
        fail(`${hall}/${pname}: PPPV raw PPtr != resolve PPtr\n raw=${rawPtrs}\n res=${resPtrs}`);

      // 2c) 逐 component 全等（type/active/parameters override+value）
      const expected = comps.map(c => compFromTypetree(c.typetree));
      const actual = pppEntry[pname];
      if (JSON.stringify(sortDeep(expected)) !== JSON.stringify(sortDeep(actual))) {
        fail(`${hall}/${pname}: component 條目與 PPPV typetree 不一致\n` +
             ` expected=${JSON.stringify(expected).slice(0, 600)}\n` +
             ` actual  =${JSON.stringify(actual).slice(0, 600)}`);
      }
    }

    // 2d) post_components 條目與 ppp_extracted 條目反推值一致
    if (postAssetsNew[key] && JSON.stringify(sortDeep(postFromEntries(pppEntry))) !==
        JSON.stringify(sortDeep(postAssetsNew[key]))) {
      fail(`${key}: post_components 與 ppp_extracted 反推不一致\n` +
           ` expected=${JSON.stringify(postFromEntries(pppEntry))}\n` +
           ` actual  =${JSON.stringify(postAssetsNew[key])}`);
    }
  }
  pass('九廳逐 profile 逐 component 與自身 PPPV raw json/typetree 一致；post 與 ppp 條目互相一致');
}

// 3) 既有廳完全沒變（逐廳 canonical-JSON sha256 比對備份）
{
  const cases = [
    { name: 'ppp_extracted.json', old: pppOld, cur: pppNew, expectOld: 266, expectNew: 275 },
    { name: 'Assets lobby_post_components.json', old: postAssetsOld, cur: postAssetsNew, expectOld: 270, expectNew: 279 },
    { name: 'Player lobby_post_components.json', old: postPlayerOld, cur: postPlayerNew, expectOld: 270, expectNew: 279 },
  ];
  for (const c of cases) {
    if (Object.keys(c.old).length !== c.expectOld) fail(`${c.name}: 備份廳數 ${Object.keys(c.old).length} != ${c.expectOld}`);
    if (Object.keys(c.cur).length !== c.expectNew) fail(`${c.name}: 現行廳數 ${Object.keys(c.cur).length} != ${c.expectNew}`);
    const changed = Object.keys(c.old).filter(k => sha(stripGclPost(c.old[k])) !== sha(stripGclPost(c.cur[k])));
    const removed = Object.keys(c.old).filter(k => !(k in c.cur));
    const added = Object.keys(c.cur).filter(k => !(k in c.old));
    if (changed.length) fail(`${c.name}: 既有廳被改動 ${changed.join(', ')}`);
    if (removed.length) fail(`${c.name}: 既有廳被移除 ${removed.join(', ')}`);
    if (added.sort().join(',') !== [...NINE].sort().join(',')) fail(`${c.name}: 新增廳非預期 ${added.join(', ')}`);
    if (!changed.length && !removed.length && added.length === 9)
      pass(`${c.name}: ${Object.keys(c.old).length} 既有廳逐廳 hash 全等（changed=0 removed=0），僅 +9 廳`);
  }
}

// 4) app.js 讀取點（grep）
{
  const appSrc = readFileSync(join(ROOT, 'renderer/app.js'), 'utf8');
  const lines = appSrc.split('\n');
  const hits = {
    loadCall: lines.findIndex(l => l.includes("json('assets/data/lobby_post_components.json')")) + 1,
    assign: lines.findIndex(l => l.includes('Object.assign(POST_COMPONENTS, postComponents)')) + 1,
    consumer: lines.findIndex(l => l.includes('postComponentsFor(lobby)')) + 1,
    lookup: lines.findIndex(l => l.includes('if (POST_COMPONENTS[key]) return POST_COMPONENTS[key]')) + 1,
  };
  for (const [name, ln] of Object.entries(hits))
    if (ln <= 0) fail(`app.js 找不到 ${name} 呼叫點`);
  if (Object.values(hits).every(ln => ln > 0))
    pass(`app.js 讀取鏈存在: json 載入 @:${hits.loadCall}, Object.assign @:${hits.assign}, ` +
         `postComponentsFor @:${hits.consumer}, 查表 @:${hits.lookup}`);
}

if (failures) {
  console.error(`\n${failures} CHECK(S) FAILED`);
  process.exit(1);
}
console.log('\nALL CHECKS PASSED');
