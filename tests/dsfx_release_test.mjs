// releaseDsfxMesh：確認 Pixi 的 uniformDirtyGroups 條目會被清掉（洩漏回歸測試）。
// 背景：GlUniformGroupSystem 以 group.uid 為 key 寫入一個只增不刪的物件；
// 每顆粒子一個 UniformGroup → 高生成率廳 ~95B/spawn（實測 1.3GB/小時）。
import assert from 'node:assert/strict';
import { releaseDsfxMesh } from '../renderer/dsfx.js';

let pass = 0;
const ok = (c, m) => { assert.ok(c, m); pass++; };

// 假的 renderer：只要 _getProgramData 回傳帶 uniformDirtyGroups 的物件
const programData = { uniformDirtyGroups: {} };
const renderer = { shader: { _getProgramData: () => programData } };
const glProgram = { _key: 'prog' };

function mkMesh(uid) {
  return {
    __dsfx: { ug: { uid } },
    shader: { glProgram },
    _destroyed: false,
    destroy() { this._destroyed = true; },
  };
}

// 1) 條目存在 → 被刪除、mesh 被銷毀
const m1 = mkMesh(101);
programData.uniformDirtyGroups[101] = 7;
releaseDsfxMesh(m1, renderer);
ok(!(101 in programData.uniformDirtyGroups), 'dirtyGroups 條目已刪除');
ok(m1._destroyed === true, 'mesh 仍會被 destroy');

// 2) 沒有條目也不報錯（重複釋放）
releaseDsfxMesh(mkMesh(102), renderer);
pass++;

// 3) 沒有 renderer（例如關閉中）→ 仍能 destroy，不拋錯
const m3 = mkMesh(103);
releaseDsfxMesh(m3, null);
ok(m3._destroyed === true, '無 renderer 時仍可 destroy');
pass++;

// 4) 非 DSFX mesh（沒有 __dsfx）→ 純 destroy
const m4 = { _destroyed: false, destroy() { this._destroyed = true; } };
releaseDsfxMesh(m4, renderer);
ok(m4._destroyed === true, '一般 mesh 走純 destroy');
pass++;

console.log(`dsfx release: ${pass} assertions passed`);
