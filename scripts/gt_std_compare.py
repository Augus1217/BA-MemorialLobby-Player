#!/usr/bin/env python3
"""gt_std_compare.py — 用「時間變異圖」分離並比較特殊效果層（我們 vs 遊戲錄影）。

為什麼：粒子是整個大廳裡唯一「只會變亮、且在靜止背景上閃爍」的東西。對一段
固定鏡位的 idle 錄影逐像素算時間統計，就能把特效層從靜態場景裡分離出來：

  up  = p95 - p50   （只在某些時刻變亮的幅度 → 加算粒子）
  dn  = p50 - p05   （變暗的幅度 → 角色邊緣位移、壓縮雜訊）
  flash = up - dn   （粒子高、邊緣低）

用法：
  # 1) 遊戲端：任意抽幀（建議 2fps、≥20 秒）
  ffmpeg -i game.webm -vf "fps=2,scale=960:-1" -y gseq/g%03d.png
  # 2) 我們自己：同一解析度、intro 收斂後
  OUT=~/.cache/ba-probe/gt/oseq LOBBY=Hanako_home W=1920 H=1046 N=60 WAIT_S=70 GAP_MS=500 \
    xvfb-run -a npx electron tests/lobby_gt_capture_main.js
  # 3) 比較
  python3 scripts/gt_std_compare.py --game ~/.cache/ba-probe/gt/gseq \
      --ours ~/.cache/ba-probe/gt/oseq --out ~/.cache/ba-probe/gt

輸出：每個區域的 mean（平均亮度，＝特效的平均貢獻）、p99（最強動態）、
>12%（有明顯動態的面積比例）、以及 lag-1..10 的時間相關衰減（動得越快掉得越快）。

判讀原則：
  * mean 幾乎相同 → 特效層的平均亮度是對的；
  * std/p99 或相關衰減差很多 → 動態量（速度／壽命／數量）不對；
  * 兩者同時成立＝「整體亮度對、但閃得太多或太少」。
"""
import argparse
import glob
import os

import numpy as np
from PIL import Image

REGIONS = {
    '左上天空': (0, 340, 0, 300),
    '右上boke': (700, 960, 0, 260),
    '左下結構': (0, 260, 340, 523),
    '中央角色': (380, 760, 150, 500),
}


def load(files, w=960):
    out = []
    for f in files:
        im = Image.open(f).convert('L')
        out.append(np.asarray(im.resize((w, round(im.height * w / im.width)), Image.BILINEAR),
                              dtype=np.float32))
    return out


def stats(stack):
    s = np.stack(stack)
    p50 = np.percentile(s, 50, axis=0)
    p95 = np.percentile(s, 95, axis=0)
    p05 = np.percentile(s, 5, axis=0)
    return s.mean(axis=0), p95 - p50, p50 - p05, np.sqrt(np.maximum((s * s).mean(axis=0) - s.mean(axis=0) ** 2, 0))


def decorr(fr, box, lags=(1, 2, 4, 10)):
    x0, x1, y0, y1 = box
    A = [f[y0:y1, x0:x1] for f in fr]
    out = []
    for L in lags:
        cs = []
        for i in range(len(A) - L):
            a = A[i] - A[i].mean(); b = A[i + L] - A[i + L].mean()
            d = np.sqrt((a * a).sum() * (b * b).sum())
            if d > 0:
                cs.append(float((a * b).sum() / d))
        out.append((L, round(float(np.mean(cs)), 3)))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--game', required=True, help='遊戲抽幀目錄（g*.png）')
    ap.add_argument('--ours', required=True, help='我們截圖目錄（ours_*.png）')
    ap.add_argument('--out', default=None)
    ap.add_argument('--max', type=int, default=60)
    args = ap.parse_args()

    gf = sorted(glob.glob(os.path.join(args.game, '*.png')))[:args.max]
    of = sorted(glob.glob(os.path.join(args.ours, 'ours_*.png')))[:args.max]
    print(f'game {len(gf)} 幀 / ours {len(of)} 幀')
    G, O = load(gf), load(of)
    gm, gup, gdn, gs = stats(G)
    om, oup, odn, os_ = stats(O)

    print(f"\n{'區域':10} {'mean 亮度':>17} {'std p99':>15} {'動態面積>12%':>15}")
    for k, (x0, x1, y0, y1) in REGIONS.items():
        def f(m, s, st):
            a = m[y0:y1, x0:x1]; b = s[y0:y1, x0:x1]; c = st[y0:y1, x0:x1]
            return a.mean(), np.percentile(b, 99), (c > 12).mean() * 100
        g1, g2, g3 = f(gm, gs, gs); o1, o2, o3 = f(om, os_, os_)
        print(f'{k:10} {g1:8.1f} → {o1:6.1f}  {g2:6.1f} → {o2:6.1f}  {g3:6.2f}% → {o3:6.2f}%')

    print('\n時間相關衰減（掉得越快＝動得越快／閃得越快）')
    for k, box in REGIONS.items():
        print(f'  {k:10} game {decorr(G, box)}')
        print(f'  {"":10} ours {decorr(O, box)}')

    if args.out:
        os.makedirs(args.out, exist_ok=True)

        def vis(a):
            return np.clip(a * 8, 0, 255).astype(np.uint8)
        h = min(gs.shape[0], os_.shape[0])
        canvas = Image.new('L', (960, h * 2 + 20), 0)
        canvas.paste(Image.fromarray(vis(gs)[:h]), (0, 0))
        canvas.paste(Image.fromarray(vis(os_)[:h]), (0, h + 20))
        p = os.path.join(args.out, 'std_compare.png')
        canvas.save(p)
        print(f'\n→ {p}（上＝game、下＝ours；亮度放大的時間變異圖）')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
