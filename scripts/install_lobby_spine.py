#!/usr/bin/env python3
"""install_lobby_spine.py — 從本機遊戲 bundle 安裝指定大廳的 spine 素材。

用途：把 `~/JP_Bundles_Unzipped` 裡 `assets-_mx-spinelobbies-<lobby>-*` 的
skel／atlas／圖集頁面解到 `assets/spine/<Lobby>/`，並補 `lobby_index.json` 條目。
為什麼需要：`scripts/copy_assets.py` 的上游（`~/BA_Extracted_Full`）目前是空的，
但實機驗收（例如 sortingFudge 的 ch0302 煙火排序）只需要個別廳。

用法：
    python3 scripts/install_lobby_spine.py CH0302_home CH0113_home
    python3 scripts/install_lobby_spine.py ch0302_home --dry-run

行為：
  * skel／atlas 以 TextAsset 原 bytes 寫出（不轉檔）。
  * 圖集頁面從 atlas 文字解析（以 `.png` 結尾的行），逐頁找同名 Texture2D：
    先找 `<stem>`，找不到再試 spine 常見的 `_2`/`2` 命名差異；任何一頁找不到
    就整體失敗（不靜默留半套）。
  * lobby_index.json 兩個副本（assets/data 與 assets/）都會更新；注意
    copy_assets.py 之後若重跑會覆寫此檔——那時它應已包含同一廳。

限制：不處理 scene／bg 骨架（`assets/scene/`），那條走 copy_assets.py。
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


def find_bundles(lobby_lower, kind):
    pat = re.compile(rf"^assets-_mx-spinelobbies-{re.escape(lobby_lower)}-.*-{kind}-.*\.bundle$")
    return sorted(p for p in BUNDLES.iterdir() if pat.match(p.name))


def text_bytes(obj):
    """TextAsset 原始 bytes。

    UnityPy 1.25 的 `m_Script` 對二進位 skel 會回 str（含 surrogate），
    直接 encode 可能失真；改從 raw object 解（m_Name 對齊字串 → m_Script
    length-prefixed byte array），保證與 bundle 內 bytes 一致。
    """
    raw = obj.get_raw_data()
    off = 0
    nlen = struct.unpack_from("<i", raw, off)[0]; off += 4
    off += nlen
    off = (off + 3) & ~3
    slen = struct.unpack_from("<i", raw, off)[0]; off += 4
    return raw[off:off + slen]


def norm_key(lobby, index):
    """CH0302_home / ch0302_home → lobby_index 的鍵（CH#### 大寫、其餘原樣）。"""
    if lobby in index:
        return lobby
    m = re.match(r"(?i)^ch(\d{4})(_home)$", lobby)
    if m:
        return f"CH{m.group(1)}{m.group(2)}"
    return lobby


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("lobbies", nargs="+", help="例如 CH0302_home")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    import UnityPy  # 延後匯入：--help 不需要

    index = {}
    for p in INDEX_PATHS:
        if p.exists():
            index = json.loads(p.read_text(encoding="utf-8"))
            break

    failures = []
    for lobby in args.lobbies:
        key = norm_key(lobby, index)
        low = key.lower()
        out_dir = SPINE_ROOT / key
        print(f"\n== {key} -> {out_dir}")

        tb = find_bundles(low, "textassets")
        xb = find_bundles(low, "textures")
        if not tb:
            failures.append(f"{key}: 找不到 textassets bundle")
            continue
        if not xb:
            failures.append(f"{key}: 找不到 textures bundle")
            continue

        # 1) skel / atlas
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
            failures.append(f"{key}: textassets 缺 skel 或 atlas（{tb}）")
            continue

        atlas_text = atlas[1].decode("utf-8", "replace")
        pages = [ln.strip() for ln in atlas_text.replace("\r\n", "\n").split("\n") if ln.strip().endswith(".png")]
        if not pages:
            failures.append(f"{key}: atlas 沒有圖集頁面")
            continue

        # 2) 圖集頁面
        tex = {}
        for b in xb:
            env = UnityPy.load(str(b))
            for obj in env.objects:
                if obj.type.name == "Texture2D":
                    d = obj.read()
                    tex[getattr(d, "m_Name", "")] = d
        out_pngs = []
        for page in pages:
            stem = page[:-4]
            cand = [stem, re.sub(r"(\d+)$", r"_\1", stem), stem.replace("_", "")]
            hit = next((c for c in cand if c in tex), None)
            if not hit:
                failures.append(f"{key}: 圖集頁 {page} 找不到 Texture2D（候選 {cand}）")
                continue
            out_pngs.append(page)

        if args.dry_run:
            print(f"   skel={skel[0]} ({len(skel[1])}B) atlas={atlas[0]} ({len(atlas[1])}B) pages={out_pngs}")
            continue

        out_dir.mkdir(parents=True, exist_ok=True)
        (out_dir / skel[0]).write_bytes(skel[1])
        (out_dir / atlas[0]).write_bytes(atlas[1])
        for page in out_pngs:
            stem = page[:-4]
            cand = [stem, re.sub(r"(\d+)$", r"_\1", stem), stem.replace("_", "")]
            hit = next(c for c in cand if c in tex)
            img = tex[hit].image
            img.save(out_dir / page)
            print(f"   png {page} <- Texture2D {hit} {img.size}")

        index[key] = {"skel": f"./{skel[0]}", "atlas": f"./{atlas[0]}", "png": out_pngs}
        print(f"   skel {skel[0]} {len(skel[1])}B / atlas {atlas[0]} {len(atlas[1])}B / {len(out_pngs)} 頁")

    if args.dry_run:
        print("\n[dry-run] 未寫入")
    else:
        for p in INDEX_PATHS:
            if p.exists():
                p.write_text(json.dumps(index, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
                print(f"[index] 更新 {p.relative_to(ROOT)}（{len(index)} 廳）")

    if failures:
        print("\nFAIL:")
        for f in failures:
            print("  -", f)
        return 1
    print("\nPASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
