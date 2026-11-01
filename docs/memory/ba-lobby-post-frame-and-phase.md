---
name: ba-lobby-post-frame-and-phase
description: pixi v8 filter frame 被裁到畫布（post 空間效果 uv=螢幕相對）＋大廳亮度比較必須相位匹配（boke
  漂移使樹叢 dark 比在 0.3–26.4% 擺動）
metadata:
  node_type: memory
  type: project
  originSessionId: sess_da7afecf-8ce6-4139-a3ff-60d9824a9560
---

BA Memorial Lobby 兩個 2026-11-01 夜班的定案事實（詳細交付＝`~/BA-Agent-Output12/REPORT.md`）：

1. **pixi v8 的 filter frame = 畫布，不是內容邊界**。`postWrap` 的 bounds 會大於畫布（2537×1934 @ −222,−349），但實測 `gUOutputFrame = [0,0,1920,1046]`——filter 的 uv 經 `uv = tcoord/k` 還原後就是**螢幕相對 [0,1]**。曾據此主張「CA/Panini uv 空間 bug」又以實測撤回：panini 亞像素位移實測（0.05–0.20px）≈螢幕相對預測，排除 wrap 相對（1.35–1.60px）。任何「filter 空間效果座標系」疑慮先查 `ba_debug.post.postInfo().gUOutputFrame`，別用 postWrapBounds 推導。**Why**：postWrapBounds 是內容 bounds，pixi 另行裁 frame；**How to apply**：對照 URP 全屏 pass 時直接用螢幕座標，別補償。
2. **大廳逐幀比較必須相位匹配**：boke 粒子漂移使樹叢區「80–127 luma 比例」在遊戲端 0.3–26.4%、我們端 16.6–30.4% 間擺動（~10–20s 週期）。單幀 game vs ours 對比會做出 ±45 luma 的假差（2026-11-01 白天工單的 §1.1/§1.2 即因此作廢）。**How to apply**：用時間序列找雙側同狀態（8+ 拍×2s），或量「各相位的分布」而非單點。相關：[[ba-memorial-lobby-brightness-quest]]（光暈脈衝廳相位匹配）、[[pixel-perfect-render-debugging-method]]。
3. hanako 貼圖鏈全 parity（無 mip、非 PMA、ETC2 解碼逐值相同）；80–95 陰影殘差（遊戲恆 0%、我們 1.7–5.9%）仍 UNRESOLVED——勿再走 mipmap/sRGB-filtering/CA-uv 方向（都已否證，見 BA-Agent-Output12/data/t1_ca_urp_compare.md §4）。**工單宣稱的「URP CA=intensity×0.2×螢幕對角」是錯的**：實際 ChromaAmount=intensity×0.05、無 aspect 項（URP 2021.3 PostProcessPass.cs L1260）。
4. T12 色彩 golden test 在 `~/BA-Agent-Output12/tests/color_golden_test.mjs`（自含 PNG 解碼、±12/40% 防漂移門檻、--demo-fail 自我測試）；CA×3 的真截圖會 FAIL（樹葉暗部 B −12.3）。
5. **完整性普查（工單 12 T10/T6/T8）**：全 277 廳唯一「整個沒畫」＝hanako 的 water mesh（GO active＋MeshRenderer enabled；prefab mesh path_id 8823254062037417249；bundle 定位 UNRESOLVED——build_cache 的 cab2bundle 映射不可信）；另 22 廳有活躍 extra mesh（Quad/LensDirt/multi 場景 mesh，未渲染、是否可見待實機）。全庫 Volume 無 Bloom/Tonemapping，15 條會改像素的 override 全在 _C（intro）profile，idle 僅 postExposure（=2^5.5=cfg.e 來源）。zTest 379 顆 near-plane 中 ~200 顆預期誤差 >10%（proxy 上限）⇒ 建議逐粒子深度。
