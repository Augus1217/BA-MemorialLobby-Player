---
name: pixel-perfect-render-debugging-method
description: 渲染像素級破案方法論——受控單元測試＋鐵譜＋實機圖像仲裁，3 小時破解 Muse Spark 時代一週搞不定的 BA
  光線渲染（用戶認證），適用於所有「數學對但畫面不對」類問題
metadata:
  node_type: memory
  type: feedback
  originSessionId: sess_b088c189-aec5-472f-a4fa-1d2c7b946107
---

**背景**：BA 紀念大廳光線渲染，前一個 session（Muse Spark 1.3）搞了一週越搞越壞（linear 翻轉/預乘/additive 補丁疊加，最後全 revert），本次以受控單元測試為主武器 3 小時破案、用戶目視核准設為預設（12ce810）。完整個案紀錄見 [[ba-memorial-lobby-brightness-quest]]，本文是可遷移的方法論。**Why**：用戶明確要求把這次的破案紀錄與理念存進記憶。**How to apply**：任何「管線/渲染/合成看起來不對」的問題，先建受控測量，不要在實際場景裡猜。

## 理念（六條，按決策順序）

1. **受控單元測試優先於場景比對**：把渲染鏈切成可獨立驗證的環節（上傳→blend→烘焙→RT→encode→真實骨架整合），每環用 readPixels 對比 CPU 黃金模型——不用截圖、不經視窗合成、完全確定性、可重跑。場景裡的區域均值被相位/相機跟隨污染，測不出機制。
2. **鐵譜優先，不從記憶重構 API 語義**：引擎/著色器的實際行為以 node_modules 原始碼＋dump 的遊戲 shader 為準。本案多個「想當然」都被原始碼推翻（colorBit 在 shader 端做 PMA 打包、spine loader 的 v 是 top-origin、darkTint 對無 darkColor 的槽=直通）。
3. **每個「已知事實」標注證據鏈**：×4.89 HDR 詮釋建立在「pmaVertexColors=false（spine-unity 預設值）」這個**假設**上——它是錯的那一環。遊戲是 il2cpp 自訂 renderer，預設值不適用。當一個詮釋「解釋了所有觀察」仍要問：它的輸入假設各自被驗證過嗎？
4. **錯誤信號可能是多 bug 疊加**：「×0.3 偏暗＋鋸齒」＝UV 空間錯位＋flare OMISA 暗矩形兩個獨立 bug 的合成了觀測——修好一個，另一個把症狀反轉成過亮。每個症狀要能被單一機制完整解釋才動手，且修完要重新歸零預期。
5. **兩個詮釋都「符合公式」時，用實機圖像仲裁**：straight 頂點色（HDR ×4.89）與 PMA 頂點色（×0.302）都符合 dumped shader 的文字，但實機截圖的 beam 是細微高光——圖像直接否決 HDR 分支。**數學對≠觀感對，用戶的眼睛是最高仲裁**；量化錨點（dome 200.3）只做家族比對，敏感區認相位噪聲。
6. **改變行為的每一行都要能指出它模擬的遊戲機制**：烘焙零魔法數字（rgb=lin×texA、fold 自然供給 ×attA）優於烤常數——資料驅動的實作在未見過的大廳/動畫上自動正確。

## 本案的實戰陷阱清單（測試設計時直接照抄防雷）

- **顏色響應必須用常數貼圖量**：`sp.update(0)` 每次呼叫都微動 physics 骨骼，跨 grab 的逐像素比值在梯度區出現 0.5-0.9 假訊號（平坦區 1.00）——差點誤判成新機制；比值空間分布圖（梯度大/平坦 0）是識別位移抖動的指紋。
- **`slot.color.a=0` 藏槽會被動畫 RGBA 軌贖身**（Lens_flare alpha 脈衝 0.66↔1.0）；完全隔離要 `slot.setAttachment(null)`。
- **共享 attachment 只能處理一次**：66 個 light_effect 槽共用附件，逐槽 UV 重映射＝二次映射→UV 爆界→全屏實白。用 Set 去重。
- **pixi v8 plain Sprite 忽略 tint Color 的 alpha**（a=0 照畫），但 view alpha（sprite.alpha）正常摺疊；spine 槽走 BatchableSpineSlot 直打包＋colorBit shader 端摺疊，兩者語義不同。
- **探針要落在 texel 中心**：bilinear 邊界混色會偽造 12%/4.3% 的系統誤差；不確定就寫 bilinear 感知的黃金模型。
- **gl.readPixels 原點在左下**，要翻轉後再比對。
- **實機錄影先驗證解碼**：錄影檔可能 limited-range（Y 16-235）卻標 full-range（yuvj420p/pc）——naive 解碼黑位+19/白位封頂 234，全部量測數字被污染；驗證法＝看最暗 5% 像素是否 ≈[19,21,33]、最亮 5% 是否 ≈[234]；修正＝手動 (Y−16)×255/219＋BT.709 矩陣轉換。
- **異步 bake 跑在播放中＝逐槽換貼圖的開場閃爍**：先好再播（await 在 addChild/開播前）＋頁面解碼快取（每槽重解碼 2048² 全頁是最大浪費源）。
- 烘焙貼圖換 `region.texture` 後，**attachment UV 是 page 空間**——尺寸不同的烘焙圖必須重映射 UV（v 軸方向用 region.v/v2 對 region.y 的距離自動判定）。
- **pixi v8.19 GL 後端：同 draw 綁兩個「不同」RT source＋UniformGroup 共存 → 第二取樣器確定性回黑**（單取樣、同源雙取樣、無 UniformGroup 的雙取樣皆正常；綁定 handle/內容/過濾器全正確仍黑）——繞過＝blend 'add' 疊加或拆 pass；診斷時先區分「取樣回零」與「綁定失敗」。
- **pixi Application 的自動 ticker 每幀把 app.stage 重渲到 canvas**——測試手動 `renderer.render()` 後的任何等待期都會被蓋掉（readPixels 讀到線性原值而非 encode 輸出）；受控渲染測試必須 `app.ticker.stop()`。
- **`contour.destroy({children:true})` 會連坐釋放 shader resources 引用的共享 RT source**（GL 資源靜默失效、後續測試全圖污染）——測試與生產都用「棄引用」不 destroy。（即 app 端 Container.destroy：`cont.destroy({children:true})`）
- **「實機」參照必須先驗證來源**：截圖要看標題列/視窗 chrome（用戶抓包：我把自家 Electron 播放器的輸出當成實機 ground truth，整輪裁定作廢）；影像素材要抽幀驗證內容（錄影可能整段是載入畫面）；有獨立第二源交叉一致才可信。
- **多 lobby 批次跑 capture 時，擷取檔名固定會被下一輪覆蓋/殘留**——上一輪的舊幀會被當成本輪結果（Hanako 無 t24 錨點，殘留的 CH0230 t24 被誤當 Hanako 幀）；必須逐 lobby 隔離檔名或先清空。
- **同姿勢零混淆的終極儀器＝CPU 黃金光柵化器**：從 runtime dump 全槽 mesh（頂點/UV/triangles/顏色/blend，套容器 transform）＋官方語義軟體渲染，與 GPU 輸出逐像素比對——把「柵格化/混合/紋理語義」與 runtime/相位/框架混淆完全隔離（spine 案：trap＝忘套容器 transform＝碎片圖、mesh 用 triangles 索引非順序三元組）。

## 為什麼一週搞不定、3 小時可以

Muse Spark 時代的失敗模式：在實際場景裡改→看→再改（補丁疊加、每個補丁引入新變數、無法歸零）；量測用被污染的區域均值（#fx 暈影、相位、相機跟隨）；驗收混用「公式正確」與「看起來正確」。本次的順序：**先建確定性測量（T0-T12 環節測試）→ 每個環節拿到 PASS/FAIL → 只修 FAIL 的環節 → 用實機圖像仲裁詮釋分支 → 最後才上場景驗證錨點**。工作量最大的一次返工（T6 的 0.88 謎比值）也在兩輪測試內閉合，因為每次迭代都有確定性讀數可以反推。
