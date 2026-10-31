---
name: ba-dug-not-guessed
description: 使用者的硬性偏好——所有數值與公式都必須是「親手從遊戲資料挖出來的」，不接受估計值／憑感覺的常數；推論出來的必須標成推論並繼續挖
metadata:
  node_type: memory
  type: feedback
  originSessionId: sess_06df2086-6ace-4efd-8be0-489266a598c6
---

2026-10-31 使用者原話：「我希望不要有數值、公式是量的，而是你親手挖的，這樣準確度最高。」

**Why**：這個專案（BA 紀念大廳播放器）唯一的存在價值是「畫面與遊戲一致」。使用者自己只有
三個廳（見 [[ba-user-lobbies-scope]]），其餘 274 廳他**無法用遊戲畫面驗證**，所以對那些廳
而言，「數值是不是挖來的」就是他唯一能拿到的品質保證。一個憑感覺調的常數，等於把誤差
永久鎖進他看不到的地方。

**How to apply**：
1. 每個常數／公式都要能回答「出處是哪個 bundle 的哪個欄位／哪段 shader／哪個 RVA」。
   做不到就明說「這是推論」，不要包裝成事實。
2. 挖的順序：typetree（prefab／材質）→ shader blob（fragment **和 vertex**）→ native 反組譯。
   注意 **vertex GLSL 就在同一個 shader blob 裡**（`Assets/spike/dsfx_shaders.json`），
   不需要反組譯就能拿到 varying 組裝公式——這一輪 1a 家族就是這樣解的。
3. 已知「挖不到」的項目要單獨標記並說明原因（例：`sortingFudge` 的排序權重，native 已排除
   12 條路徑，只能算「超遊戲近似」；`trail` 的 lifetime 單位，17 條全是 scalar 1.0，資料
   不可區分）。
4. 不要把「我算過／我覺得合理」當成挖到。使用者會追問出處。

## 相關

[[ba-user-lobbies-scope]]、[[unity-material-particle-serialization-traps]]、
[[ba-serialization-vs-runtime-adjudication]]
