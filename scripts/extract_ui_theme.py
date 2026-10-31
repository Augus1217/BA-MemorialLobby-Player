#!/usr/bin/env python3
"""從遊戲 bundle 重新量測 BA UI 主題 token（可重跑；新烘焙進來時用來偵測漂移）。

用法：
  python3 scripts/extract_ui_theme.py                     # 印出 token JSON
  python3 scripts/extract_ui_theme.py --out docs/ui_theme_tokens.json
  python3 scripts/extract_ui_theme.py --dump-png /tmp/ui  # 同時匯出量測用的貼圖

量測方法（與 index.html 主題層的註解一致）：
  · 取色：解成 RGBA，對 alpha>200 的像素做 4-bit 量化取眾數，回報佔比
  · 斜角：Image_AngleBtn_Deco 逐列量左右 alpha 邊界，取 dx/dy
  · 圓角：Img_Frame_Story 的 alpha 邊界，換算成「圓角/邊長」比例

來源 bundle：`uis-00_images-*textures*.bundle`（JP 客戶端烘焙；預設取最新日期）。
"""
import argparse
import collections
import glob
import json
import os
import sys

SRC = {
    "ink": ("Popup_Image_Bg", "dark"),
    "surface": ("Popup_Image_Bg", "light"),
    "surface_2": ("Image_AngleBtn_Deco", "light"),
    "pale": ("Common_Bg_Texture_Type01", "light"),
    "accent": ("Common_plus_Selectable_Btn_stroke", "accent"),
}
BUNDLE_PAT = "uis-00_images-*textures*.bundle"


def _load_unitypy():
    try:
        import UnityPy  # noqa: F401
        return UnityPy
    except ImportError:
        sys.exit("需要 UnityPy（pip install UnityPy）")


def find_textures(bundles, names):
    """在 uis-00_images-*textures* 內找指定名稱的 Texture2D，回傳 name → (image, bundle)。"""
    UnityPy = _load_unitypy()
    want = set(names)
    got = {}
    files = sorted(glob.glob(os.path.join(bundles, BUNDLE_PAT)))
    for p in files:
        if got.keys() >= want:
            break
        try:
            env = UnityPy.load(p)
        except Exception:
            continue
        for o in env.objects:
            if o.type.name != "Texture2D":
                continue
            try:
                t = o.read()
            except Exception:
                continue
            if t.m_Name in want and t.m_Name not in got:
                got[t.m_Name] = (t.image.convert("RGBA"), os.path.basename(p))
    return got


def top_colors(img, alpha_min=200, lum=None, k=3):
    px = img.getdata()
    sel = [(r, g, b) for r, g, b, a in px
           if a >= alpha_min and (lum is None or lum(r, g, b))]
    if not sel:
        return []
    q = [(r // 4 * 4, g // 4 * 4, b // 4 * 4) for r, g, b in sel]
    c = collections.Counter(q)
    tot = len(sel)
    return [{"hex": "#%02x%02x%02x" % rgb, "share": round(n / tot, 4)} for rgb, n in c.most_common(k)]


def measure_slant(img):
    """Image_AngleBtn_Deco：逐列取 alpha>32 的左右邊界，回傳 dx/dy（左右各一）。"""
    w, h = img.size
    a = img.getchannel("A").load()
    rows = []
    for y in range(h):
        xs = [x for x in range(w) if a[x, y] > 32]
        if xs:
            rows.append((y, xs[0], xs[-1]))
    if len(rows) < 4:
        return None
    y0, l0, r0 = rows[0]
    y1, l1, r1 = rows[-1]
    dy = y1 - y0
    if dy == 0:
        return None
    return {"left_dxdy": round((l1 - l0) / dy, 3), "right_dxdy": round((r1 - r0) / dy, 3)}


def measure_radius_ratio(img):
    """Img_Frame_Story：圓角 ≈ 第一列不透明像素的內縮量 / 邊長。"""
    w, h = img.size
    a = img.getchannel("A").load()
    ys = [y for y in range(h) if any(a[x, y] > 32 for x in range(w))]
    if not ys:
        return None
    y = ys[0]
    xs = [x for x in range(w) if a[x, y] > 32]
    inset = xs[0] if xs else 0
    return {"inset_px": inset, "height_px": h, "ratio": round(inset / h, 3)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--bundles", default=os.path.expanduser("~/JP_Bundles_Unzipped"))
    ap.add_argument("--out", default="")
    ap.add_argument("--dump-png", default="", help="把量測用的貼圖存到這個目錄")
    args = ap.parse_args()

    names = {n for n, _ in SRC.values()} | {"Common_Gradient", "Img_Frame_Story", "Common_Letterbox_01"}
    tex = find_textures(args.bundles, names)
    missing = names - tex.keys()
    if missing:
        print("缺少貼圖:", sorted(missing), file=sys.stderr)

    if args.dump_png:
        os.makedirs(args.dump_png, exist_ok=True)
        for n, (img, _b) in tex.items():
            img.save(os.path.join(args.dump_png, n + ".png"))

    def img(n):
        return tex[n][0] if n in tex else None

    out = {"generated_by": "scripts/extract_ui_theme.py", "bundles": {}, "tokens": {}, "shapes": {}}

    def lum_dark(r, g, b):
        return (r + g + b) / 3 < 110

    def lum_light(r, g, b):
        return (r + g + b) / 3 > 200

    for token, (texname, kind) in SRC.items():
        im = img(texname)
        if im is None:
            continue
        out["bundles"][token] = {"texture": texname, "bundle": tex[texname][1], "size": list(im.size)}
        if kind == "dark":
            out["tokens"][token] = top_colors(im, lum=lum_dark)
        elif kind == "light":
            out["tokens"][token] = top_colors(im, lum=lum_light)
        else:  # accent：取飽和藍（b 明顯大於 r）
            out["tokens"][token] = top_colors(im, lum=lambda r, g, b: b > r + 60)

    if img("Image_AngleBtn_Deco"):
        out["shapes"]["slant"] = measure_slant(img("Image_AngleBtn_Deco"))
    if img("Img_Frame_Story"):
        out["shapes"]["corner_radius"] = measure_radius_ratio(img("Img_Frame_Story"))

    s = json.dumps(out, ensure_ascii=False, indent=2)
    print(s)
    if args.out:
        os.makedirs(os.path.dirname(os.path.abspath(args.out)) or ".", exist_ok=True)
        with open(args.out, "w", encoding="utf-8") as f:
            f.write(s + "\n")
        print("wrote", args.out, file=sys.stderr)


if __name__ == "__main__":
    main()
