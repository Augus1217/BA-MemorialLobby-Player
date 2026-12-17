// 粒子排序鍵（透明佇列）：renderOrder（＝Unity m_SortingOrder）＋ sortingFudge。
//
// 證據鏈（皆在 ~/BA-Agent-Output4/5/6，勿重推）：
// - renderOrder 對映 ParticleSystemRenderer.m_SortingOrder：order>0 在角色前、
//   order<0 在後、order=0 同層由 z 決定（2026-10-26 audit；dump 實測）。
// - sortingFudge 不是浮點深度：夜班 4（native/FUDGE.md §2–§6）＋夜班 5
//   （native/FUDGE_N3.md）共排除 10 條 CPU 路徑——`depth + k×fudge` 不存在；
//   fudge raw bits 進 0x32cb24 hash 後只當 draw-call 批次鍵（0x754524→0x7545a0
//   `blr x9`）。il2cpp 全 dump 只有屬性宣告、0 個遊戲碼呼叫者。
//
// ⚠ 機制釐清（2026-11-21，sortkey_formula.json verdict=PROVEN、fix_spec.caveat）：
//   本檔的 |fudge|≥1000 強制前/後**不是 native sort key**，而是實測視覺補償啟發式。
//   native 比較器 0x7aafc8..0x7ab130 完整順序＝entry[+0x2c] → entry[+0x10](s16)
//   → node[+0xba](u16,pass) → entry[+8/+0xc] → node[+0x100](word)
//   → node[+0xb8](u16,queue) → [特殊 node[+0xe4]] → entry[+0x20](float 深度,最後)。
//   node[+0x108]（fudge raw bits）在比較器中完全不出現；它唯一的 CPU reader
//   0x754524 只產生 draw-call 批次鍵，從未進 fcmp/fadd。故四群 fudge
//   (0/-10/-800/-50000) 在 native 排序鍵中完全等價，fudge 的大小/正負不決定前後。
//   Player 把 -50000 推到最前是 ch0302_home 的 A/B 視覺結果修正（19 顆煙火
//   renderOrder=0、fudge=-50000 要壓在 11 顆 boke renderOrder=6 之前），
//   native 真正把它們排前面的欄位（queue/sortingLayer/pass/material/深度）
//   尚未進入 Player 的 lobby_particles.json（目前只有 renderOrder + zWorld）。
//   裁定：保留 force hack 以免回退該 A/B 修正，但**不得稱其為 native 等價**；
//   待資料管線補 renderQueue/sortingLayerID 後改以那些欄位排序，再移除本 hack。
//   以下舊「可實作裁定」註解已由上段取代，保留僅供歷史對照：
//   （舊）|fudge| ≥ 1000 當「強制前/後」布林旗標（負→前、正→後）；<1000 忽略。
//   不引入未證實的比例常數（k 不存在），所以不用 fudge 數值做插值排序。
//
// 實測到的真實疊錯（本規則修正的對象）：ch0302_home 11 顆 boke renderOrder=6
// （zIndex 6）壓在 19 顆煙火（renderOrder=0、fudge=−50000）之上；fudge 規則
// 把煙火抬到 zIndex 1000 後才符合「煙火在角色與 boke 之前」。
export const FUDGE_FORCE_THRESHOLD = 1000;
// 強制前/後在 zIndex 上的位移量：必須大於 renderOrder 的實際值域（dump 實測 −2…6），
// 才能保證「強制最前」真的在最前。此常數只服務視覺補償啟發式（見檔頭機制釐清），
// 不是 native 排序鍵的一部分——native node+0x108(fudge) 不進排序比較器。
export const FUDGE_ZINDEX_OFFSET = 1000;

// → { behind, zIndex, force }
//   behind  true＝放 particleBehind（角色之後）、false＝particleLayer
//   zIndex  同層內排序（Pixi sortableChildren）
//   force   −1 強制前／+1 強制後／0 未觸發
export function particleSortKey({ renderOrder, renderFudge, zWorld = 0 } = {}) {
  const ord = Number.isFinite(renderOrder) ? Number(renderOrder) : 0;
  const fudge = Number.isFinite(renderFudge) ? Number(renderFudge) : 0;
  // ⚠ 以下是 ch0302_home A/B 的視覺補償啟發式，非 native sort key（見檔頭）。
  // native 比較器完全不讀 fudge；此門檻只是把 -50000 標記粒子推到最前以還原參考畫面。
  const force = Math.abs(fudge) >= FUDGE_FORCE_THRESHOLD ? Math.sign(fudge) : 0;
  if (force > 0) return { behind: true, zIndex: ord - FUDGE_ZINDEX_OFFSET, force };
  if (force < 0) return { behind: false, zIndex: ord + FUDGE_ZINDEX_OFFSET, force };
  // 無 fudge 介入：原規則（order<0 在後；order=0 且 z<−0.05m 視為在後）。
  return { behind: ord < 0 || (ord === 0 && zWorld < -0.05), zIndex: ord, force: 0 };
}

// 系統內粒子繪製順序（ParticleSystemSortMode，Unity 2021.3 官方列舉：
// 0=None／1=Distance／2=OldestInFront／3=YoungestInFront／4=Depth）。
//
// 引擎的系統內順序＝container.addChild 的插入順序＝最新在最前，等於 YoungestInFront，
// 所以只有 sortMode=2（OldestInFront）需要反過來：越老的粒子 zIndex 越大（越前）。
// 全庫只有 23 顆是 2（其中 18 顆 alpha 混合才有可見差；其餘 additive 可交換）。
// 1/4 需要相機深度軸的符號，未取證 → 不動；0 是 Unity 的「不排序」，不改。
//
// 回傳 Pixi zIndex：越大越晚畫＝越前面。
export function drawZOldestFirst(age, life) {
  return -(Math.max(0.05, Number(life) || 0) - (Number(age) || 0));
}

// sortMode=1（Distance）／4（Depth）：依離相機的距離排序。本專案的粒子深度軸就是
// GO 空間 z：引擎的透視項 kz=D/(D−z)（native FORMULAS.md 公式 1）在 z 越大時 kz
// 越大＝越靠近相機。正交近似下 Distance 與 Depth 同義（Unity 文件：正交相機時
// Distance 等於按深度排序）。所以 zIndex 直接用 z：z 越大＝越前。
// 註：真正透視相機的 Distance 需要相機位置做歐氏距離，本專案沒有那個量；
// 這裡是有界的近似，僅 2 顆 alpha 系統可見（其餘 17 顆 additive 可交換）。
export function drawZByDepth(qz) {
  const z = Number(qz);
  return Number.isFinite(z) ? z : 0;
}
