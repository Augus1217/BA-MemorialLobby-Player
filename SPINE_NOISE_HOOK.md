# SPINE_NOISE_HOOK.md — 工單 18 T8：pixi v8 + pixi-spine 4.2 下 per-page shader hook 可行性

> 結論：**可行**。路徑＝自訂 Batcher（帶自己的 Shader）＋在既有
> `BatchableSpineSlot.prototype.setData` patch 裡按頁分流 batcherName。
> 不需要 fork spine-pixi，也不需要放棄批次（batcher 邊界自動 break、draw order 不變）。

## 1. 為什麼不能「直接換 shader」

- `BatchableSpineSlot`（spine-pixi-v8/dist/BatchableSpineSlot.js）**沒有 shader 欄位**：
  只有 positions/indices/uvs/texture/blendMode/batcherName。渲染走 pixi 共享 batch
  管線，一個 batch 一個共享 shader。
- `SpinePipe.addRenderable`（SpinePipe.js L100-146）：逐 slot `setData` →
  `batcher.addToBatch(batchable, instructionSet)`；batcher＝`renderer.renderPipes.batch`。
- 因此 per-object/per-page 換 shader 在 batch 內做不到——**除非換 batcher**。

## 2. 可行路徑：自訂 Batcher（程式碼級證據）

`pixi.js/lib/rendering/batcher/shared/BatcherPipe.js`：

- L10：`static getBatcher(name, maxTextures) { return new this._availableBatchers[name]({maxTextures}); }`
  ——**batcher 註冊表是公開靜態欄位**，塞一個自訂類即可。
- L36-45（`addToBatch`）：
  ```js
  if (this._activeBatch.name !== batchableObject.batcherName) {
    this._activeBatch.break(instructionSet);          // batch 邊界＝draw order 保持
    let batch = this._activeBatches[batchableObject.batcherName];
    if (!batch) batch = this._activeBatches[...] = _BatcherPipe.getBatcher(name, maxTextures);
    ...
  }
  ```
  ——**batchable 帶 batcherName 就能路由到自訂 batcher**；不同 batcher 自動斷批，
  內部排序不受影響。
- `Batcher` 基類（Batcher.js L97）用 `this.vertexSize` 泛化管理 attribute buffer
  ——自訂 vertexSize 可行（DefaultBatcher=6，我們要 8）。
- `DefaultBatcher.packAttributes`（DefaultBatcher.js L29-53）：逐頂點打包
  [worldXY, uvXY, color(u32), texIdRound(u32)]——子類可覆寫加 2 個 float。

`spine-pixi-v8/dist/BatchableSpineSlot.js` L106（`setData` 尾）：
`this.batcherName = data.darkTint ? 'darkTint' : 'default'`——**Player 已 patch 此函式**
（renderer/app.js L560-565 `BatchableSpineSlot.prototype.setData`，C3 頁家族分流在同處），
在 `_origSetData.call(...)` 之後按頁改寫 `this.batcherName` 即可，零額外 hook 點。

## 3. 自訂 batcher 的形狀

```
SpineNoiseBatcher extends DefaultBatcher:
  vertexSize = 8           // +localXY（骨架空間位置，Portrait Noise/NoiseFlow 的
                           //  mask 域/斜切都在頂點位置域，不能從 world pos 反推
                           //  groupTransform 後的值）
  geometry = 自訂 BatchGeometry（stride 32B：aPosition f32x2@0, aUV f32x2@8,
             aColor unorm8x4@16, aTextureIdAndRound uint16x2@20, aLocalPos f32x2@24）
  packAttributes：照抄 DefaultBatcher L38-49 迴圈，尾端多寫 positions[i2], positions[i2+1]
  shader = SpineNoiseShader（DefaultShader 結構＋自訂 GLSL；uniform group：
           uNoiseTex sampler＋uParams vec4×4＋uTime）
```

- colorBit 的 PMA fold（colorBitGl：`vColor.rgb *= aColor.a`）**不要用**——遊戲
  MX shader 讀的是未 fold 的 vs_COLOR0（straight 打包，spine_render_spec §C.2）；
  自寫 vertex：`vColor = aColor` 直通。
- 主貼圖取樣沿用 texture-batch-bit 介面（`vTextureId`→`uTextures[]`），fragment 內
  自行實作 offset 後取樣。
- blend state：Batcher 基類依 element.blendMode 設定（繼承即可，見 §5）。

## 4. 頁→材質參數的取得點

- 頁名：`pageConformanceOverride` 已抽 `slot?.attachment?.region?.page?.name`
  （app.js L496-498）——同處可查 `SPINE_NOISE_TABLE[lobby][pageName]`。
- 材質參數：`assets/data/spine_noise.json`（T6，typetree 真值）。
- noise 貼圖：`assets/spine_noise/*.png`（T6 已抽取 5 張）。

## 5. 已驗證/需實測的風險點

| 點 | 狀態 |
|---|---|
| batcher 註冊表塞自訂類 | L4（BatcherPipe.js L10 靜態欄位；無 freeze） |
| batcherName 分流斷批 | L4（addToBatch L36-45） |
| vertexSize=8 + 自訂 Geometry | L4（Batcher.js L97 泛化；BatchGeometry 為 DefaultBatcher 專用，需自訂同構類） |
| `checkAndUpdateTexture`/`updateElement` 被 spine pipe 呼叫 | L4（SpinePipe.js L55/131 呼叫 DefaultBatcher 方法；子類繼承） |
| WebGPU/Canvas fallback | 實作面：`renderer.type !== WebGL` 時不分流（維持 default batcher＝現狀靜態外觀）；Electron 實跑為 WebGL |
| verify:spine golden byte-identical | 分流只發生在 4 廳的 noise 頁；golden 廳（hanako/kayoko/yuuka/ch0347/ch0259）不含 noise 頁 ⇒ golden 路徑零改動 |
| 全螢幕 filter 禁令 | 不適用——per-page batcher，角色本體頁不進 noise batcher |

## 6. 實作落點（T9 的檔案/函式/行）

1. **新檔** `renderer/spine_noise.js`：table 載入、SpineNoiseShader（GLSL 逐行照
   SPINE_NOISE_SPEC.md §1.2/§2.2）、SpineNoiseBatcher、註冊、uniform 更新
   （`tickSpineNoise(tSeconds)`）、`spineNoiseOffsetAt()`（T10 探針用）。
2. **app.js**：
   - L560-565 既有 `setData` patch 內：`_origSetData` 之後，若頁在 noise 表
     ⇒ `this.batcherName = 'baSpineNoise:<lobby>:<page>'`（每頁一個 batcher 名＝
     每頁一份 uniform，頁間自動斷批）。
   - spine 載入處（`loadPageFamily()` 已在 lobby 切換路徑）：並行載入 noise 表＋
     5 張 noise 貼圖（`Assets.fromUrl`）。
   - ticker（`particleTickerFn` 同層）：`tickSpineNoise(now/1000)`。
   - 逃生閘：`spineNoise=0` URL 參數 → 不分流（回現狀）＋ renderer 非 WebGL → 不分流。
3. **資料**：`assets/data/spine_noise.json`（npm run copy-assets 同步）。

## 7. 為什麼不用其他路徑（反證）

- **container-attachment + 自畫 Mesh**（`spine.addSlotObject`）：可插畫序，但要自管
  幾何重建/混合/bone 變換，且 cacheData 幾何是骨架空間、slot container 是骨骼局部
  空間（Spine.js L553-573 的矩陣是 bone world transform，y 翻轉），空間不一致要逐幀
  反變換——比自訂 batcher 更侵入且更容易錯。
- **頁貼圖 canvas 預扭曲**：offset 公式含逐頂點量（vertA、mask 域位置），頁空間
  常數近似**在數學上不等價**，屬於禁令中的近似法。
- **換 spine-pixi fork**：維護成本高、verify:spine 基線全部要重驗，違反「不改寫像素
  校準渲染程式碼」的 spirit（能不碰 renderable 路徑就不碰）。
