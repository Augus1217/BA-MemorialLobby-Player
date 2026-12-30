#!/usr/bin/env python3
"""install_arona_standee.py — 從遊戲資料堆安裝「任務」畫面 Stand 狀態的站立立繪（arona_spr／np0035_spr）。

背景（2026-12-26 從 prefab 坐實）：
  UIWorkAronaScene_02_Day / _Night 的 StandActor 身上掛著 SpineChatDialogContainer
  （MonoScript pathid 1922084744794276345）——白天的 AssetReference 指向
  CharacterSpine_arona_npc.prefab（arona_spr）、夜間指向 CharacterSpine_NP0035_npc.prefab
  （NP0035_spr）。Stand 狀態的場景骨架 track 1/2 是 Dummy（無 AttachmentTimeline，角色
  不出現），真正顯示的是這隻另載的 PortraitSpineCharacter。
  SpinePosition = StandActor/SpineParent（local pos (-3.14,-14.28)、scale 1.3000319；
  StandActor local pos (-3.77,12.12)；父 Arona_workpage_daytime (0,-962) scale 100）。

來源（唯讀）：
  白天彩奈：prologdepengroup-assets-_mx-spinecharacters-arona_spr-_mxprolog-2025-07-02_*.bundle
      → TextAsset arona_spr.skel / arona_spr.atlas；Texture2D arona_spr
  夜間普拉娜：assets-_mx-spinecharacters-np0035_spr-*-textassets-*.bundle
      → TextAsset NP0035_spr.skel / NP0035_spr.atlas
      assets-_mx-spinecharacters-np0035_spr-*-textures-*.bundle → Texture2D NP0035_spr

產物：
  assets/spine/Arona_home/arona_spr.{skel,atlas,png}
  assets/spine/Arona_home/np0035_spr.{skel,atlas,png}
  assets/data/arona_workpage.json 追加 "standee" 欄位（位置／縮放／idle／眨眼 clip）

重跑可重現；--dry-run 只列印不寫入。
"""
import argparse
import json
import re
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BUNDLES = Path("/home/augus/JP_Bundles_Unzipped")
OUT_DIR = ROOT / "assets" / "spine" / "Arona_home"
WP_JSON = ROOT / "assets" / "data" / "arona_workpage.json"

# prefab 推得的擺位（UI px，相對工作頁骨架根）：SpineParent world = (-691,-1178)；
# 骨架根在 (0,-962) → 相對 (-691,-216)。縮放 = 100(workpage) × 1.3000319(SpineParent) × 0.01(data) / (100×0.01) = 1.3000319。
STANDEE_POS = [-691.0, -216.0]
STANDEE_SCALE = 1.3000319

# 由 CharacterSpine_arona_npc.prefab（..._1807205033.bundle）與
# CharacterSpine_NP0035_npc.prefab（..._4173361120.bundle）實測之互動區與 SpineClip 設定。
# 座標系為立繪骨架單位（Unity × 100；y-down 同 lobby_bodytouch.json / lobby_ikzones.json 慣例）。
DAY_META = {
    "idle": "Idle_01",
    "blink": {"anim": "Eye_Close_01", "track": 2, "minDelay": 2.5, "maxDelay": 4.5, "addMin": 0, "addMax": 1},
    "bodyTouch": {"cx": 0.0, "cy": -183.0, "w": 600.0, "h": 2000.0, "depth": -90},
    "ik": {
        "eye": {
            "cx": 0.0, "cy": -740.0, "w": 10000.0, "h": 8000.0, "depth": -100,
            "trigDelay": 0.1, "dragSpd": 0.16, "relSpd": 0.07, "dragBone": "Touch_Eye",
            "drag": {"ox": 14.3859, "oy": -5.528, "x0": -3.7082, "y0": -54.0101, "x1": 41.219, "y1": 53.8782, "offx": 0.0, "offy": 0.0},
            "clip": "Look_01_M", "sync": ["Look_01_A"], "end": "LookEnd_01_M", "endSync": ["LookEnd_01_A"],
        },
        "hairpat": {
            "cx": 47.0, "cy": -1061.0, "w": 400.0, "h": 200.0, "depth": -89,
            "trigDelay": 0.1, "dragSpd": 0.21, "relSpd": 0.15, "dragBone": "Touch_Point",
            "drag": {"ox": 98.3294, "oy": -5.528, "x0": 89.9382, "y0": -27.1739, "x1": 104.7724, "y1": 26.135, "offx": 0.0, "offy": 0.0},
            "clip": "Pat_01_M", "sync": ["Pat_01_A"], "end": "PatEnd_01_M", "endSync": ["PatEnd_01_A"],
        },
    },
}
NIGHT_META = {
    "idle": "Idle_01",
    "blink": {"anim": "Eye_Close_01", "track": 2, "minDelay": 2.5, "maxDelay": 4.5, "addMin": 0, "addMax": 1},
    "bodyTouch": {"cx": 0.0, "cy": -160.0, "w": 500.0, "h": 2000.0, "depth": -90},
    "ik": {
        "eye": {
            "cx": 0.0, "cy": -600.0, "w": 10000.0, "h": 8000.0, "depth": -100,
            "trigDelay": 0.1, "dragSpd": 0.16, "relSpd": 0.07, "dragBone": "Touch_Eye",
            "drag": {"ox": 21.2455, "oy": -10.3076, "x0": -6.9349, "y0": -51.6629, "x1": 52.1613, "y1": 31.7605, "offx": 0.0, "offy": 0.0},
            "clip": "Look_01_M", "sync": [], "end": "LookEnd_01_M", "endSync": ["LookEnd_01_A"],
        },
        "hairpat": {
            "cx": 0.0, "cy": -1056.0, "w": 400.0, "h": 200.0, "depth": -89,
            "trigDelay": 0.1, "dragSpd": 0.21, "relSpd": 0.15, "dragBone": "Touch_Point",
            "drag": {"ox": 126.4352, "oy": -10.3075, "x0": 123.8596, "y0": -25.8145, "x1": 129.6781, "y1": 23.3984, "offx": 0.0, "offy": 0.0},
            "clip": "Pat_01_M", "sync": ["Pat_01_A"], "end": "PatEnd_01_M", "endSync": ["PatEnd_01_A"],
        },
    },
}


def find_bundles(pattern):
    pat = re.compile(pattern)
    return sorted(p for p in BUNDLES.iterdir() if pat.match(p.name))


def text_bytes(obj):
    raw = obj.get_raw_data()
    off = 0
    nlen = struct.unpack_from("<i", raw, off)[0]; off += 4
    off += nlen
    off = (off + 3) & ~3
    slen = struct.unpack_from("<i", raw, off)[0]; off += 4
    return raw[off:off + slen]


def extract_one(bundles_ta, bundles_tex, name_stem, out_stem, dry):
    """抽一隻：textassets → skel/atlas；textures → png。回傳 (skel名, atlas名, [頁名])。"""
    import UnityPy
    skel = atlas = None
    for b in bundles_ta:
        env = UnityPy.load(str(b))
        for o in env.objects:
            if o.type.name != "TextAsset":
                continue
            nm = o.read_typetree().get("m_Name", "") or ""
            if nm.lower().endswith(".skel") and nm.lower().startswith(name_stem.lower()):
                skel = (nm, text_bytes(o))
            elif nm.lower().endswith(".atlas") and nm.lower().startswith(name_stem.lower()):
                atlas = (nm, text_bytes(o))
    if not skel or not atlas:
        raise SystemExit(f"FAIL: {name_stem} 找不到 skel/atlas（skel={skel and skel[0]} atlas={atlas and atlas[0]}）")
    pages = [l.strip() for l in atlas[1].decode("utf-8", "replace").replace("\r\n", "\n").split("\n")
             if l.strip().endswith(".png")]
    tex = {}
    for b in bundles_tex:
        env = UnityPy.load(str(b))
        for o in env.objects:
            if o.type.name == "Texture2D":
                d = o.read()
                tex[getattr(d, "m_Name", "")] = d
    missing = [p for p in pages if p[:-4] not in tex]
    if missing:
        raise SystemExit(f"FAIL: {name_stem} 頁貼圖缺 {missing}（有 {sorted(tex)}）")
    print(f"  {out_stem}: skel={skel[0]}({len(skel[1])}B) atlas={atlas[0]}({len(atlas[1])}B) pages={pages}")
    if dry:
        return
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    (OUT_DIR / f"{out_stem}.skel").write_bytes(skel[1])
    (OUT_DIR / f"{out_stem}.atlas").write_bytes(atlas[1])
    for p in pages:
        img = tex[p[:-4]].image
        img.save(OUT_DIR / p)
        print(f"    png {p} <- {p[:-4]} {img.size}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    dry = args.dry_run

    ta = find_bundles(r"^prologdepengroup-assets-_mx-spinecharacters-arona_spr-.*\.bundle$")
    if not ta:
        raise SystemExit("FAIL: 找不到 arona_spr bundle")
    print("arona_spr bundles:", [p.name for p in ta])
    extract_one(ta, ta, "arona_spr", "arona_spr", dry)

    nta = find_bundles(r"^assets-_mx-spinecharacters-np0035_spr-.*-textassets-.*\.bundle$")
    ntex = find_bundles(r"^assets-_mx-spinecharacters-np0035_spr-.*-textures-.*\.bundle$")
    if nta and ntex:
        extract_one(nta, ntex, "NP0035_spr", "np0035_spr", dry)
    else:
        print("WARN: 找不到 np0035_spr bundles，略過夜間立繪")

    if dry:
        print("[dry-run] 未寫入")
        return 0

    wp = json.loads(WP_JSON.read_text(encoding="utf-8"))
    wp["standee"] = {
        "day": {
            "skel": "arona_spr.skel", "atlas": "arona_spr.atlas", "png": ["arona_spr.png"],
            "pos": STANDEE_POS, "scale": STANDEE_SCALE,
            **DAY_META,
        },
        "night": {
            "skel": "np0035_spr.skel", "atlas": "np0035_spr.atlas", "png": ["NP0035_spr.png"],
            "pos": STANDEE_POS, "scale": STANDEE_SCALE,
            **NIGHT_META,
        },
        "source": "UIWorkAronaScene_02_Day/_Night prefab StandActor/SpineChatDialogContainer"
                  " (SpinePosition=SpineParent local -3.14,-14.28 scale 1.3000319; StandActor -3.77,12.12; root 0,-962 scale 100)"
                  " + CharacterSpine_arona_npc/_NP0035_npc prefabs",
    }
    WP_JSON.write_text(json.dumps(wp, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"[json] {WP_JSON.relative_to(ROOT)} standee 欄位已寫入")
    print("PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
