#!/usr/bin/env python3
"""install_arona_lobby.py — 從本機遊戲 bundle 安裝「彩奈的大廳」（Arona workpage）spine。

預設來源（`~/JP_Bundles_Unzipped`，2026-03-24 最新版）：
  assets-_mx-spinebackground-arona_workpage_daytime_02-*-textassets-2026-03-24-*.bundle
      → TextAsset `arona_workpage_daytime_2.skel` / `.atlas`
  assets-_mx-spinebackground-arona_workpage_daytime_02-*-textures-2026-03-24-*.bundle
      → Texture2D `arona_workpage_daytime_2` / `arona_workpage_daytime_2_2`

選填參數（預設值與原本寫死的行為完全一致）：
  --tag  <bundle tag>   換 bundle 系列，例如 arona_workpage_nighttime_02
  --key  <index key>    換 assets/spine/<key> 目錄與 lobby_index 鍵（預設 Arona_home）
  --name <stem>         換輸出檔名主幹（skel/atlas/atlas 內頁名/png 同步改名）

夜間場景骨架安裝例：
  python3 scripts/install_arona_lobby.py --tag arona_workpage_nighttime_02 \
      --key Arona_home_night

產物：
  預設 assets/spine/Arona_home/{arona_workpage_daytime_2.skel,.atlas,.png,...}
  assets/data/lobby_index.json + assets/lobby_index.json 加入 --key 條目

注意：這是遊戲「任務」畫面背後的 Arona 場景骨架（spinebackground），
本身已含教室背景＋彩奈；不包含任務畫面的按鈕 UI。動畫有
Idle_background_00（背景，track 0）與 Idle_00/01/02/11/12（彩奈姿勢）。
重跑本腳本可重現；`--dry-run` 只檢查不寫入。
"""
import argparse
import json
import os
import re
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BUNDLES = Path(os.path.expanduser("~/JP_Bundles_Unzipped"))
SPINE_ROOT = ROOT / "assets" / "spine"
INDEX_PATHS = [ROOT / "assets" / "data" / "lobby_index.json", ROOT / "assets" / "lobby_index.json"]
KEY = "Arona_home"
BUNDLE_TAG = "arona_workpage_daytime_02"


def find_bundles(kind, tag=BUNDLE_TAG):
    pat = re.compile(rf"^assets-_mx-spinebackground-{re.escape(tag)}-.*-{kind}-.*\.bundle$")
    return sorted(p for p in BUNDLES.iterdir() if pat.match(p.name))


def text_bytes(obj):
    """TextAsset 原始 bytes（不經 m_Script 的 surrogate 轉換）。"""
    raw = obj.get_raw_data()
    off = 0
    nlen = struct.unpack_from("<i", raw, off)[0]; off += 4
    off += nlen
    off = (off + 3) & ~3
    slen = struct.unpack_from("<i", raw, off)[0]; off += 4
    return raw[off:off + slen]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--tag", default=BUNDLE_TAG,
                    help=f"bundle 系列 tag（預設 {BUNDLE_TAG}）")
    ap.add_argument("--key", default=KEY,
                    help=f"輸出目錄與 lobby_index 鍵（預設 {KEY}）")
    ap.add_argument("--name", default=None,
                    help="輸出檔名主幹（skel/atlas/png 同步改名；預設沿用 bundle 內原名）")
    args = ap.parse_args()

    import UnityPy  # 延後匯入：--help 不需要

    tb = find_bundles("textassets", args.tag)
    xb = find_bundles("textures", args.tag)
    if not tb or not xb:
        print(f"FAIL: 找不到 bundle（tag={args.tag} textassets={len(tb)} textures={len(xb)}）")
        return 1

    skel = atlas = None
    for b in tb:
        env = UnityPy.load(str(b))
        for obj in env.objects:
            if obj.type.name != "TextAsset":
                continue
            d = obj.read()
            nm = getattr(d, "m_Name", "") or ""
            if nm.endswith(".skel"):
                skel = (nm, text_bytes(obj))
            elif nm.endswith(".atlas"):
                atlas = (nm, text_bytes(obj))
    if not skel or not atlas:
        print("FAIL: textassets 缺 skel 或 atlas")
        return 1

    atlas_text = atlas[1].decode("utf-8", "replace")
    pages = [ln.strip() for ln in atlas_text.replace("\r\n", "\n").split("\n") if ln.strip().endswith(".png")]
    if not pages:
        print("FAIL: atlas 沒有圖集頁面")
        return 1

    tex = {}
    for b in xb:
        env = UnityPy.load(str(b))
        for obj in env.objects:
            if obj.type.name == "Texture2D":
                d = obj.read()
                tex[getattr(d, "m_Name", "")] = d
    missing = [p for p in pages if p[:-4] not in tex]
    if missing:
        print(f"FAIL: 圖集頁找不到 Texture2D: {missing}（有 {sorted(tex)}）")
        return 1

    # 選填 --name：把所有輸出檔名（含 atlas 內頁名）同步換成同名主幹
    skel_name, atlas_name = skel[0], atlas[0]
    if args.name:
        stem = args.name[:-5] if args.name.endswith(".skel") else args.name
        if "/" in stem or "\\" in stem:
            print(f"FAIL: --name 不可含路徑分隔符: {args.name}")
            return 1
        skel_name = f"{stem}.skel"
        atlas_name = f"{stem}.atlas"
        renamed = []
        for i, page in enumerate(pages):
            new_page = f"{stem}.png" if i == 0 else f"{stem}_{i + 1}.png"
            atlas_text = atlas_text.replace(page[:-4], new_page[:-4])
            atlas_text = atlas_text.replace(page, new_page)
            renamed.append(new_page)
        pages = renamed
        atlas = (atlas_name, atlas_text.encode("utf-8"))
        skel = (skel_name, skel[1])

    print(f"skel={skel_name} ({len(skel[1])}B) atlas={atlas_name} ({len(atlas[1])}B) pages={pages}")
    if args.dry_run:
        print("[dry-run] 未寫入")
        return 0

    out_dir = SPINE_ROOT / args.key
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / skel_name).write_bytes(skel[1])
    (out_dir / atlas_name).write_bytes(atlas[1])
    for page in pages:
        img = tex[page[:-4]].image
        img.save(out_dir / page)
        print(f"  png {page} <- Texture2D {page[:-4]} {img.size}")

    index = {}
    for p in INDEX_PATHS:
        if p.exists():
            index = json.loads(p.read_text(encoding="utf-8"))
            break
    index[args.key] = {"skel": f"./{skel_name}", "atlas": f"./{atlas_name}", "png": pages}
    for p in INDEX_PATHS:
        if p.exists():
            p.write_text(json.dumps(index, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
            print(f"[index] 更新 {p.relative_to(ROOT)}（{len(index)} 廳）")
    print("PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
