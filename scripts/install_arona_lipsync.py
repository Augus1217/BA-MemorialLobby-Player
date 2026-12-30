#!/usr/bin/env python3
"""install_arona_lipsync.py — 產生工作頁說話口型資料 assets/data/arona_lipsync.json
（Landing-SPEC §3「說話口型 lipsync」）。

來源（唯讀）：
  ~/c04_dl/decrypted/ExcelDB.sqlite.db（日服 DB；本表只需要 SpineLipsyncDBSchema、
    VoiceDBSchema、CharacterDialogDBSchema）
    · SpineLipsyncDBSchema（113 列）：VoiceId(uint, vtable+4) + AnimJson(string,
      vtable+6) + AnimJsonKr(string, vtable+8)。blob 實測 vtable vsize 全部＝8，
      即 AnimJsonKr 欄位在整張表都不存在（＝null），不論 JP/KR 語音都用 AnimJson。
    · VoiceDBSchema：Id → Path[]（vtable+10，slot3）例如 Audio/VOC_JP/JP_Arona/Arona_Work_In_1。
      語音檔名＝Path 最後一段小寫，與 arona_workpage.json 的 voices[].name 一致。
    · CharacterDialogDBSchema：工作頁 13 類別（日 12/18/19/20/51/54/78、夜 12/48/49/50/52/53/79）。
  嘴形機制（arona-invest/ux/game-nav-survey.md §6.1、dig/tables.md §2）：
    ChatDialog.TryPlayLipsync(0x32C8858) → LipsyncDataRepository.TryPlayLipsync
    (0x357FCF8) → SpineMouthInfo（dump.cs:1361127）以 SkeletonData＋MouthSlotName＋
    Dictionary<MouthShape,string> 解析嘴形 attachment；時間單位百分之一秒
    （0x3115D54 fmul 0.01）；MouthShape 1=A..6=F（dump.cs:1362559）。
  美術拼字坑（主線已核對 skel/atlas）：彩奈站姿立繪 assets/spine/Arona_home/
    arona_spr.{skel,atlas} 的嘴形 attachment 叫 **Mouse_01..Mouse_13**（拼成 Mouse）；
    普拉娜 np0035_spr.{skel,atlas} 叫 **Mouth_01..Mouth_12**。

產物：
  assets/data/arona_lipsync.json
    {
      "schema": 1,
      "unit": "centiseconds",        ← AnimJson begin/end 的時間單位（0.01s）
      "mouthShapeEnum": {...},       ← 1=A..6=F（dump.cs:1362559）
      "mouthAttachments": {          ← 兩個角色骨架的嘴形 attachment 對照（由 skel/atlas 實名）
        "arona":  {"spine": "assets/spine/Arona_home/arona_spr",  "pattern": "Mouse_XX", "slots": [...], "count": 13, "note": "..."},
        "plana":  {"spine": "assets/spine/Arona_home/np0035_spr", "pattern": "Mouth_XX", "slots": [...], "count": 12, "note": "..."}
      },
      "source": {...},
      "voices": {
        "<clip name 小寫>": {
          "voiceId": <uint>, "path": "Audio/VOC_JP/<folder>/<Clip>",
          "characterId": 9009000|9009005,
          "categories": [<DialogCategory>...],
          "items": [{"begin":0,"end":17,"shape":1}, ...]   ← AnimJson 原值（百分之一秒）
        }, ...
      }
    }
  只收錄工作頁 102 列 dialog 引用的 VoiceId 中有唇形資料者（預期 34 列／31 唯一
  VoiceId；沒有唇形資料的句子 runtime 不動嘴，與遊戲一致）。

重跑可重現；`--dry-run` 只列印不寫入。
"""
import argparse
import json
import os
import re
import sqlite3
import struct
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DB = Path(os.path.expanduser("~/c04_dl/decrypted/ExcelDB.sqlite.db"))
OUT_JSON = ROOT / "assets" / "data" / "arona_lipsync.json"
SPINE_HOME = ROOT / "assets" / "spine" / "Arona_home"

DAY_CATEGORIES = [12, 18, 19, 20, 51, 54, 78]
NIGHT_CATEGORIES = [48, 49, 50, 52, 53, 79]

MOUTH_SHAPE_ENUM = {0: "Invalid", 1: "A", 2: "B", 3: "C", 4: "D", 5: "E", 6: "F", 7: "G", 8: "H", 9: "X"}

# 彩奈拼字 Mouse（arona_spr）、普拉娜 Mouth（np0035_spr）；slot 名由 atlas/skel 讀出。
MOUTH_ATTACHMENT_PATTERNS = {
    "arona": {"spine": "assets/spine/Arona_home/arona_spr", "pattern": "Mouse_"},
    "plana": {"spine": "assets/spine/Arona_home/np0035_spr", "pattern": "Mouth_"},
}


# ---------- flatbuffer helpers（與 install_arona_workpage.py 同一套） ----------
def _u16(b, o): return struct.unpack_from("<H", b, o)[0]
def _i32(b, o): return struct.unpack_from("<i", b, o)[0]
def _u32(b, o): return struct.unpack_from("<I", b, o)[0]


def _vinfo(b):
    r = _u32(b, 0)
    v = r - _i32(b, r)
    return r, v, _u16(b, v), _u16(b, v + 2)


def _fo(b, v, vs, slot):
    p = v + 4 + 2 * slot
    if p + 2 > v + vs:
        return 0
    return _u16(b, p)


def _st(b, r, v, vs, slot):
    o = _fo(b, v, vs, slot)
    if not o:
        return None
    pos = r + o
    s = pos + _u32(b, pos)
    if s + 4 > len(b):
        return None
    n = _u32(b, s)
    if n > 100000 or s + 4 + n > len(b):
        return None
    try:
        return b[s + 4:s + 4 + n].decode("utf-8")
    except Exception:
        return None


def _svec(b, r, v, vs, slot):
    o = _fo(b, v, vs, slot)
    if not o:
        return []
    pos = r + o
    vec = pos + _u32(b, pos)
    if vec + 4 > len(b):
        return []
    n = _u32(b, vec)
    out = []
    for i in range(n):
        ep = vec + 4 + i * 4
        s = ep + _u32(b, ep)
        ln = _u32(b, s)
        out.append(b[s + 4:s + 4 + ln].decode("utf-8", "replace"))
    return out


# ---------- 嘴形 attachment 實名（讀 atlas；沒有 atlas 時退回 skel bytes 掃描） ----------
def read_mouth_attachments(pattern, atlas_path):
    """從 atlas 文字抓出符合 pattern 的 attachment 名（排序去重）。
    Spine atlas 的行就是 attachment 名；嘴形是 sequence attachment（Mouse_01..）。
    skel 是二進位不做文字掃描；atlas 一定存在（兩支立繪都附 atlas）。"""
    names = set()
    with open(atlas_path, "r", encoding="utf-8", errors="replace") as f:
        for line in f:
            t = line.strip()
            if t.startswith(pattern):
                names.add(t)
    return sorted(names)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--db", default=str(DB))
    args = ap.parse_args()

    con = sqlite3.connect(args.db)

    # 1) 唇形表：VoiceId → AnimJson（AnimJsonKr 全表不存在＝null）
    lipsync = {}
    kr_rows = 0
    for vid, blob in con.execute("select VoiceId,Bytes from SpineLipsyncDBSchema"):
        b = blob
        r, v, vs, _ = _vinfo(b)
        anim = _st(b, r, v, vs, 1)      # vtable+6 AnimJson
        anim_kr = _st(b, r, v, vs, 2)   # vtable+8 AnimJsonKr（vsize=8 時恆 None）
        if anim_kr:
            kr_rows += 1
        if not anim:
            continue
        try:
            items = json.loads(anim).get("Items", [])
        except Exception:
            continue
        lipsync[vid] = items

    # 2) 語音路徑：VoiceDBSchema Id → Path[]
    voice_path = {}
    for vid, blob in con.execute("select Id,Bytes from VoiceDBSchema"):
        b = blob
        r, v, vs, _ = _vinfo(b)
        paths = _svec(b, r, v, vs, 3)
        if paths:
            voice_path[vid] = paths[0]

    # 3) 工作頁 dialog 引用的 VoiceId（102 列；日間/夜間類別）
    cats = DAY_CATEGORIES + NIGHT_CATEGORIES
    q = ("select CharacterId,DialogCategory,DialogCondition,Bytes from CharacterDialogDBSchema "
         "where DialogCategory in (%s)" % ",".join(map(str, cats)))
    refs = defaultdict(lambda: {"characterId": None, "categories": set()})
    n_ref_rows = 0
    for cid, cat, cond, blob in con.execute(q):
        b = blob
        r, v, vs, _ = _vinfo(b)
        o = _fo(b, v, vs, 16)
        if not o:
            continue
        pos = r + o
        vec = pos + _u32(b, pos)
        if vec + 4 > len(b):
            continue
        n = _u32(b, vec)
        for i in range(n):
            vid = _u32(b, vec + 4 + i * 4)
            if vid in lipsync:
                e = refs[vid]
                e["characterId"] = cid
                e["categories"].add(cat)
                n_ref_rows += 1
    con.close()

    # 4) 組輸出（以語音檔名小寫為鍵，與 arona_workpage.json voices[].name 一致）
    voices = {}
    for vid in sorted(refs):
        path = voice_path.get(vid)
        if not path:
            print(f"[lipsync] WARN VoiceId {vid} 無 VoiceDBSchema 路徑，略過")
            continue
        clip = path.split("/")[-1].lower()
        e = refs[vid]
        voices[clip] = {
            "voiceId": vid,
            "path": path,
            "characterId": e["characterId"],
            "categories": sorted(e["categories"]),
            "items": lipsync[vid],
        }

    # 5) 嘴形 attachment 實名（atlas）
    attachments = {}
    for key, info in MOUTH_ATTACHMENT_PATTERNS.items():
        atlas = SPINE_HOME / (info["spine"].split("/")[-1] + ".atlas")
        names = read_mouth_attachments(info["pattern"], atlas) if atlas.exists() else []
        attachments[key] = {
            "spine": info["spine"],
            "pattern": info["pattern"],
            "attachments": names,
            "count": len(names),
            "atlas": str(atlas.relative_to(ROOT)) if atlas.exists() else "",
            "note": ("彩奈的嘴形 attachment 拼字是 Mouse（美術拼字坑）；普拉娜是 Mouth。"
                     if key == "arona" else "普拉娜嘴形 attachment 拼字是 Mouth_01..Mouth_12。"),
        }

    data = {
        "schema": 1,
        "unit": "centiseconds",
        "unitNote": "AnimJson begin/end 單位＝百分之一秒（0x3115D54 fmul 0.01；game-nav-survey.md §6.1）",
        "mouthShapeEnum": MOUTH_SHAPE_ENUM,
        "mouthShapeNote": "shape 1–6 對應 MouthShape A–F（dump.cs:1362559）；工作頁資料只出現 1–6",
        "animJsonKr": "SpineLipsyncDBSchema 113 列全部 vtable vsize=8（AnimJsonKr 欄位不存在＝null）→ 不論 JP/KR 語音都用 AnimJson",
        "mouthAttachments": attachments,
        "source": {
            "db": str(args.db),
            "tables": ["SpineLipsyncDBSchema (113)", "VoiceDBSchema (Path[] vtable+10)", "CharacterDialogDBSchema (工作頁 13 類別)"],
            "script": "scripts/install_arona_lipsync.py",
            "mechanism": "ChatDialog.TryPlayLipsync 0x32C8858 → LipsyncDataRepository.TryPlayLipsync 0x357FCF8 → SpineMouthInfo (dump.cs:1361127)",
        },
        "voices": voices,
    }

    print(f"[lipsync] SpineLipsyncDBSchema 全表 {len(lipsync)} 列有 AnimJson（AnimJsonKr 非空 {kr_rows} 列）")
    print(f"[lipsync] 工作頁命中：{n_ref_rows} 筆 dialog 列 / {len(voices)} 個唯一 VoiceId（輸出 voices 鍵數）")
    for key, a in attachments.items():
        print(f"[lipsync] {key}: {a['count']} 個嘴形 attachment {a['attachments'][:3]}..{a['attachments'][-1:] if a['attachments'] else ''}")

    if args.dry_run:
        print("[dry-run] 未寫入")
        return 0

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"[json] {OUT_JSON.relative_to(ROOT)} ({OUT_JSON.stat().st_size}B)")
    print("PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
