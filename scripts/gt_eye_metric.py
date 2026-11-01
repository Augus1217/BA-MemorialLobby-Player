#!/usr/bin/env python3
"""gt_eye_metric.py — 用「眼睛是剛體」量角色在畫面中的尺度（px）。

為什麼用眼睛：眼距在 idle 動畫裡幾乎不變（頭部小幅擺動不改變兩眼相對位置），
所以它是整個畫面裡最穩定的尺度參考。方法＝取綠色遮罩（BA 角色眼睛是飽和綠）
→ 取最大的兩個連通塊 → 質心距離與中點。

用法：
  python3 scripts/gt_eye_metric.py game.png [ours.png ...] [--roi=x0,y0,x1,y1]
  背景有綠葉/綠樹時一定要給 ROI（框住臉），否則會抓到背景連通塊。
判讀：兩張的眼距比 = 尺度比。遊戲是基準。
"""
import sys

import numpy as np
from PIL import Image


def eye_metric(path, min_area=40, roi=None):
    im = Image.open(path).convert('RGB')
    a = np.asarray(im, dtype=np.int16)
    ox = oy = 0
    if roi:
        ox, oy, x1, y1 = roi
        a = a[oy:y1, ox:x1]
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    # 飽和綠：G 明顯高於 R/B（BA 眼睛 #7EC800 一類）
    mask = (g > 90) & (g - r > 40) & (g - b > 40)
    if mask.sum() < min_area * 2:
        return None
    # 連通塊（4-連通，BFS；畫面尺度小，直接 numpy 標記即可）
    lab = np.zeros(mask.shape, dtype=np.int32)
    cur = 0
    ys, xs = np.nonzero(mask)
    from collections import deque
    for y0, x0 in zip(ys, xs):
        if lab[y0, x0]:
            continue
        cur += 1
        q = deque([(y0, x0)])
        lab[y0, x0] = cur
        while q:
            y, x = q.popleft()
            for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                ny, nx = y + dy, x + dx
                if 0 <= ny < mask.shape[0] and 0 <= nx < mask.shape[1] \
                        and mask[ny, nx] and not lab[ny, nx]:
                    lab[ny, nx] = cur
                    q.append((ny, nx))
    blobs = []
    for i in range(1, cur + 1):
        yy, xx = np.nonzero(lab == i)
        if len(yy) < min_area:
            continue
        blobs.append((len(yy), float(xx.mean()), float(yy.mean())))
    if len(blobs) < 2:
        return None
    blobs.sort(reverse=True)
    (_, x1, y1), (_, x2, y2) = blobs[0], blobs[1]
    d = ((x1 - x2) ** 2 + (y1 - y2) ** 2) ** 0.5
    return {'dist': d, 'mid': (ox + (x1 + x2) / 2, oy + (y1 + y2) / 2),
            'areas': (blobs[0][0], blobs[1][0]), 'n_blobs': len(blobs)}


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        return 1
    args = [a for a in sys.argv[1:] if not a.startswith('--roi')]
    roi = None
    for a in sys.argv[1:]:
        if a.startswith('--roi='):
            roi = tuple(int(v) for v in a[6:].split(','))
    base = None
    for p in args:
        m = eye_metric(p, roi=roi)
        if not m:
            print(f'{p}: 找不到兩顆綠眼（遮罩門檻或角色不在畫面）')
            continue
        if base is None:
            base = m['dist']
            print(f'{p}: 眼距 {m["dist"]:.1f}px 中點 ({m["mid"][0]:.1f},{m["mid"][1]:.1f}) '
                  f'面積 {m["areas"]}  [基準]')
        else:
            print(f'{p}: 眼距 {m["dist"]:.1f}px 中點 ({m["mid"][0]:.1f},{m["mid"][1]:.1f}) '
                  f'面積 {m["areas"]}  → 相對基準 ×{m["dist"] / base:.4f}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
