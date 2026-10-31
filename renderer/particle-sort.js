// 粒子排序鍵（透明佇列）：renderOrder（＝Unity m_SortingOrder）＋ sortingFudge。
//
// 證據鏈（皆在 ~/BA-Agent-Output4/5/6，勿重推）：
// - renderOrder 對映 ParticleSystemRenderer.m_SortingOrder：order>0 在角色前、
//   order<0 在後、order=0 同層由 z 決定（2026-10-26 audit；dump 實測）。
// - **sortingFudge 不是浮點深度**：夜班 4（native/FUDGE.md §2–§6）＋夜班 5
//   （native/FUDGE_N3.md）共排除 10 條 CPU 路徑——`depth + k×fudge` 不存在；
//   fudge raw bits 進 0x32cb24 hash 後只當 draw-call 批次鍵（0x754524→0x7545a0
//   `blr x9`）。il2cpp 全 dump 只有屬性宣告、0 個遊戲碼呼叫者。
// - 可實作裁定（FUDGE.md §7）：`|fudge| ≥ 1000` 當「強制前/後」布林旗標
//   （負→前、正→後）；`|fudge| < 1000` 忽略。依據＝全庫 fudge 分佈：
//   −50000 煙火（ch0113 13／ch0302 8）必須在角色前、−30000 glow 在前、
//   +550/+560 starline 在後；而 487 顆 fudge=1.0 與 4,549 顆 0 在資料上不可區分。
//   不引入未證實的比例常數（k 不存在），所以不用 fudge 數值做插值排序。
//
// 實測到的真實疊錯（本規則修正的對象）：ch0302_home 11 顆 boke renderOrder=6
// （zIndex 6）壓在 19 顆煙火（renderOrder=0、fudge=−50000）之上；fudge 規則
// 把煙火抬到 zIndex 1000 後才符合「煙火在角色與 boke 之前」。
export const FUDGE_FORCE_THRESHOLD = 1000;
// 強制前/後在 zIndex 上的位移量：必須大於 renderOrder 的實際值域（dump 實測 −2…6），
// 才能保證「強制最前」真的在最前。
export const FUDGE_ZINDEX_OFFSET = 1000;

// → { behind, zIndex, force }
//   behind  true＝放 particleBehind（角色之後）、false＝particleLayer
//   zIndex  同層內排序（Pixi sortableChildren）
//   force   −1 強制前／+1 強制後／0 未觸發
export function particleSortKey({ renderOrder, renderFudge, zWorld = 0 } = {}) {
  const ord = Number.isFinite(renderOrder) ? Number(renderOrder) : 0;
  const fudge = Number.isFinite(renderFudge) ? Number(renderFudge) : 0;
  const force = Math.abs(fudge) >= FUDGE_FORCE_THRESHOLD ? Math.sign(fudge) : 0;
  if (force > 0) return { behind: true, zIndex: ord - FUDGE_ZINDEX_OFFSET, force };
  if (force < 0) return { behind: false, zIndex: ord + FUDGE_ZINDEX_OFFSET, force };
  // 無 fudge 介入：原規則（order<0 在後；order=0 且 z<−0.05m 視為在後）。
  return { behind: ord < 0 || (ord === 0 && zWorld < -0.05), zIndex: ord, force: 0 };
}
