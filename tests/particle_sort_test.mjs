// 粒子排序鍵測試（純函式，不需要 WebGL/DOM）。
// 規則來源：~/BA-Agent-Output4/native/FUDGE.md §7（|fudge|≥1000＝強制前/後旗標）
//           ~/BA-Agent-Output5/native/FUDGE_N3.md（k×fudge 浮點深度已排除 10 條路徑）
import assert from 'node:assert/strict';
import { particleSortKey, FUDGE_FORCE_THRESHOLD, FUDGE_ZINDEX_OFFSET } from '../renderer/particle-sort.js';

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); pass++; };
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); pass++; };

// 舊規則（fudge 未介入）：order<0 在後；order=0 且 z<−0.05m 在後。
eq(particleSortKey(), { behind: false, zIndex: 0, force: 0 }, '無資料→預設前景 zIndex 0');
eq(particleSortKey({ renderOrder: -2 }), { behind: true, zIndex: -2, force: 0 }, 'order<0 在角色後');
eq(particleSortKey({ renderOrder: 0, zWorld: -0.9 }), { behind: true, zIndex: 0, force: 0 }, 'order=0 且 z<−0.05 在後');
eq(particleSortKey({ renderOrder: 1, zWorld: -0.9 }), { behind: false, zIndex: 1, force: 0 }, 'order>0 優先於 z 規則');
eq(particleSortKey({ renderOrder: 6, zWorld: 0 }), { behind: false, zIndex: 6, force: 0 }, 'order=6 前景');

// 強制前（負 fudge）：ch0113/ch0302 的 −50000 煙火與 −30000 glow。
eq(particleSortKey({ renderOrder: 0, renderFudge: -50000 }), { behind: false, zIndex: 1000, force: -1 }, '−50000 煙火強制最前');
eq(particleSortKey({ renderOrder: 0, renderFudge: -30000 }), { behind: false, zIndex: 1000, force: -1 }, '−30000 glow 強制最前');
eq(particleSortKey({ renderOrder: -2, renderFudge: -50000 }), { behind: false, zIndex: 998, force: -1 }, '強制前蓋過 order<0');

// 強制後（正 fudge ≥1000）：dump 無此樣本，但規則對稱（正→後）。
eq(particleSortKey({ renderOrder: 3, renderFudge: 50000 }), { behind: true, zIndex: -997, force: 1 }, '正值強制後');

// 門檻以下忽略：487 顆 fudge=1.0 與 4,549 顆 0 在資料上不可區分（FUDGE.md §7）。
eq(particleSortKey({ renderOrder: 1, renderFudge: 1 }), { behind: false, zIndex: 1, force: 0 }, 'fudge=1.0 忽略');
eq(particleSortKey({ renderOrder: 1, renderFudge: -800 }), { behind: false, zIndex: 1, force: 0 }, '−800（mesh 大廳）門檻下忽略');
eq(particleSortKey({ renderOrder: 1, renderFudge: 550 }), { behind: false, zIndex: 1, force: 0 }, '+550 starline 門檻下忽略');
eq(particleSortKey({ renderOrder: 1, renderFudge: -50 }), { behind: false, zIndex: 1, force: 0 }, '±50 忽略');
eq(particleSortKey({ renderOrder: 1, renderFudge: FUDGE_FORCE_THRESHOLD - 0.1 }).force, 0, '門檻邊界內側');
eq(particleSortKey({ renderOrder: 1, renderFudge: FUDGE_FORCE_THRESHOLD }).force, 1, '門檻邊界本體觸發');
eq(particleSortKey({ renderOrder: 1, renderFudge: -FUDGE_FORCE_THRESHOLD }).force, -1, '負門檻本體觸發');

// 非數值（舊資料／null）→ 當 0，不得拋錯。
eq(particleSortKey({ renderOrder: null, renderFudge: undefined }), { behind: false, zIndex: 0, force: 0 }, 'null/undefined 安全');
eq(particleSortKey({ renderOrder: NaN, renderFudge: 'abc' }), { behind: false, zIndex: 0, force: 0 }, 'NaN/字串安全');

// A/B 逃生閘 fudge=off：呼叫端把 renderFudge 傳 0 → 必須完全等於舊規則。
eq(particleSortKey({ renderOrder: 0, renderFudge: 0, zWorld: 0 }), { behind: false, zIndex: 0, force: 0 }, 'fudge=off 等價舊規則');

// 實機 bug 迴歸（ch0302_home）：11 顆 boke renderOrder=6、19 顆煙火 order=0 fudge=−50000。
// 修正前煙火 zIndex 0 < boke 6（被蓋住）；修正後煙火 1000 > 6。
const fireworks = particleSortKey({ renderOrder: 0, renderFudge: -50000 });
const boke = particleSortKey({ renderOrder: 6, renderFudge: 0 });
ok(fireworks.zIndex > boke.zIndex, 'ch0302 煙火必須畫在 boke 之上');
ok(FUDGE_ZINDEX_OFFSET > 6, 'zIndex 位移量大於 renderOrder 值域（−2…6）');

console.log(`particle sort: ${pass} assertions passed`);
