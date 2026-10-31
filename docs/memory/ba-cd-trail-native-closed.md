---
name: ba-cd-trail-native-closed
description: 工單 9（2026-10-31）把粒子層最後兩個「推論值」升級成 native 證實——CD 的 t＝age/startLifetime（每顆）、trail lifetime＝粒子生命倍數；**並抓到實作 bug：MinMaxCurve::Evaluate 輸出要再乘 m_Scalar（112 條曲線通道振幅全錯）**
metadata:
  node_type: memory
  type: project
  originSessionId: sess_06df2086-6ace-4efd-8be0-489266a598c6
---

夜班 9（`~/BA-Agent-Output9/`，T1/T2 全結案、無 UNRESOLVED）的結論與白天修正。
文件 `Player/docs/dsfx-shader-loader.md`；反組譯工具是自建的 `scripts/psr9.py`
（psr5.py 的 imm12 原值比較掃不到 >0xFFF 位移的讀者）。

## T1：custom data 的時間輸入（native 閉合）

**`t ＝ age / startLifetime`（0..1），每顆粒子各自 Evaluate。**

```
0x94fa04  B[i] += dt × 100 × C[i]        C = 1/startLifetime
0x9838cc  CDM 讀 t = B[i] × 0.01         (fmax ≥ 0)
0x960dd8  MinMaxCurve::Evaluate
```

兩條獨立恆等式同鎖此解（剩餘壽命 `(1/C)(1−B×0.01)`、排序鍵 `(100−B)/C`）——
只有 C=1/lifetime、B×0.01=normalizedAge 一組解。**工單 8 的「實機探針 A/B」免除。**

### 我漏掉的 bug（已修）

**`MinMaxCurve::Evaluate` 的輸出要再乘 `m_Scalar`**（`0x960e08` `fmul s0,s0,[x20,#0xc]`）。
Curve／TwoCurves 模式都一樣；26,000 通道中 **25,823 條 scalar≠1**（112 條有鍵通道
＝「正規化鍵 × 振幅」型）。原本 `cdChannelAt` 只回曲線值 → 振幅全錯。
修法：`mode 0 → scalar`、`mode 1/2 → 曲線值 × scalar`（`renderer/custom-data.js`）。
驗算例：ch0302 Fireworks_1 (1) age=0.2s／life=0.45 → CD1.x＝**0.269888**
（＝0.276623 × scalar 0.975652），不是 0.2766。

### 另外兩個語意更正

- **mode0/mode1 不是 Scalar/Curve**，是**槽 0/1 的啟用開關**（0=Disabled／1=Vector／
  2=Color）。Scalar/Curve 是每條曲線自己的 `minMaxState`（0=Constant 不看時間、
  1/2=Curve/TwoCurves 共用同一 t、3=TwoConstants）。
- `0x1447a48`（工單 9 原本的下一址）是 **.bss 執行期 icall 註冊表**，update 端不經過
  ——已關閉，不是路徑。

## T2：trail lifetime 的單位（native 閉合）

**「粒子生命倍數」讀法勝出**：`trailLife = Lifetime.Evaluate(t=age/startLifetime, rnd)
× [sizeAffectsLifetime ? size : 1] × startLifetime[i]`，關鍵指令 `fdiv s0,s0,C[i]`
（`0x99251c`，C=1/startLifetime）＝乘粒子壽命。17 條 trail 的 scalar=1.0＋
sizeAffectsLifetime=false ⇒ **尾長＝該粒子自己的 startLifetime（0.7–1.x s 逐粒子浮動）**，
「秒 vs 倍數」的 ±20% 爭議消失。

引擎修正（1 行）：`trailLife = lifeV × p.life × (sizeAffectsLifetime ? p.baseSize : 1)`。
順帶 native 級確認 sizeAffectsLifetime 乘的是**粒子 size**（`0x9924fc`→`0x992504`）。

## 驗證

- `custom_data_test` **35 assertions**（新增 scalar 乘法與實資料端點×scalar）、
  `test:unit` 全綠、`vite build` exit 0。
- Hanako_home 回歸（使用者基準廳）：`DSFX=13`、console 0 錯、PASS。

## 現況：粒子層已無「猜」的常數

唯一剩下的非機制近似是 **fudge 判別式**（`|fudge|≥1000` 強制前/後）——native 累計
12 條路徑排除、挖不到，且使用者三廳用不到，只能標成「超遊戲近似」。
詳見 [[ba-particle-sorting]]、[[ba-user-lobbies-scope]]。

## 相關

- [[ba-night8-landing]]、[[ba-dsfx-multitex-mesh]]、[[ba-dug-not-guessed]]
