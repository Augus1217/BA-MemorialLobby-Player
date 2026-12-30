#!/usr/bin/env python3
"""install_arona_workpage.py — 從遊戲資料堆安裝「彩奈的大廳（任務畫面 workpage）」的
互動／語音／BGM 資料（Arona_home）。

來源（全部唯讀）：
  1. 狀態機／互動：JP_Bundles_Unzipped/ui-uiwork-_mxload-prefabs-2026-03-24_*.bundle
       prefab `UIWorkAronaScene_02_Day`（＝玩家目前 Arona_home 的 spine 場景）
       每個 Actor 的 SpineSceneActor（stateName / isIdle / min~max / stateAfterInteraction /
       dialogCategory / idleTracks / interactionTracks）、BoxCollider（點擊範圍）、
       ChatDialog（Talk / Think / UITalk 三個泡泡框：sprite、位置、字級、錨點）。
     解讀依據：il2cpp dump.cs 的 SpineSceneActor / SpineScenePlayer / UIWorkAronaScene。
       · OnEnable：全部 actor 關閉 → 隨機挑一個 isIdle 的 actor SetAnimation
       · SetAnimation(actor)：舊 actor 軌清空 → 套 idleTracks → SetActive → PlayDialog(Enter=1)
       · PlayDialog(cond)：chatDialog.Init(category, characterId, costumeId, cond) → StartDialog(true)
         cond==Enter 時另起 CoPlayIdleDialog：每 random(min,max) 秒 StartDialog(false)（Idle 群組）
       · OnClick（BoxCollider）→ SpineScenePlayer.Interact(actor)：
           套 interactionTracks（各軌一次）→ actor.Interact(duration)
           （PlayDialog(Exit=2)＋表情＋退場 FX）→ 等 duration → SetAnimation(StateAfterInteraction)
       · 點擊 duration＝max(track.MixDuration + clip.duration)（MixDuration 0 → defaultMix 0.2）
  2. 語音／字幕：~/c04_dl/decrypted/ExcelDB.sqlite.db
       CharacterDialogDBSchema（DialogCategory 12/18/19/20/51/54/78…；DialogType 0=Talk 1=Think
       2=UITalk；DialogCondition 0=Idle 1=Enter 2=Exit；GroupId/DisplayOrder；ApplyPosition+PosX/PosY；
       LocalizeKR/JP；VoiceId[]）
       VoiceDBSchema（Id hash → Audio/VOC_JP/<folder>/<clip>）
     語音檔（media）：~/BA-MemorialLobby-Assets/assets/voice/<folder>/<clip>.ogg(.m4a)
  3. BGM：BGMUI 的 UIPrefab＝xxhash32("UIWork")＝2883408052 → BGMId 22 → BGMDB
       `Audio/BGM/Theme_22`（volume 1.0、transition 0.2s、loopStart/End 0＝整首 loop）
       音檔：~/BA-MemorialLobby-Assets/assets/bgm/Theme_22.ogg(.m4a)

  4. 繁中台詞（選填 --gl-db）：國際服解密資料庫
       ~/gl_dl/decrypted/ExcelDB.sqlite.db（GL v1.96+）
     CharacterDialogDBSchema 同表的 LocalizeTW 欄（vtable+40；國際服欄序
     LocalizeKR@34/LocalizeJP@36/LocalizeTH@38/LocalizeTW@40/LocalizeEN@42、
     VoiceId[]@44，見 arona-invest/dig/tables.md §4）。
     以 (CharacterId, DialogCategory, DialogCondition, GroupId, DisplayOrder)
     與日服 102 列 join（兩邊實測 102 鍵全唯一），輸出到每列的 `tw` 欄。

產物：
  assets/data/arona_workpage.json
  assets/voice/{JP,KR}_{Arona,NP0035}/*（只複製本表引用到的 clip）
  assets/bgm/Theme_22.ogg + .m4a
  assets/voice/KR_{Arona,NP0035} 的 watchpot 4 檔（國際服 KR 語音包，
  --kr-watchpot-src 指向解出的 .ogg 目錄；缺 .m4a 時用 ffmpeg 轉碼補齊）

重跑可重現；`--dry-run` 只列印不寫入。
"""
import argparse
import json
import os
import shutil
import sqlite3
import struct
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BUNDLES = Path(os.path.expanduser("~/JP_Bundles_Unzipped"))
ASSETS = Path(os.path.expanduser("~/BA-MemorialLobby-Assets"))
DB = Path(os.path.expanduser("~/c04_dl/decrypted/ExcelDB.sqlite.db"))
GL_DB = Path(os.path.expanduser("~/gl_dl/decrypted/ExcelDB.sqlite.db"))
KR_WATCHPOT_SRC = Path("/home/augus/.zcode/workspace/draft-19568de6-1585-4dd6-af44-d937e5561747/arona-invest/dig/download/global_media/kr_watchpot")
# 國際服 KR 語音包解出的 watchpot 檔 → Player KR 語音資料夾（檔名沿用全小寫慣例）
KR_WATCHPOT_FILES = {
    "KR_Arona": ["arona_work_watchpot_in_1", "arona_work_watchpot_talk_1"],
    "KR_NP0035": ["np0035_work_watchpot_exit_1", "np0035_work_watchpot_talk_1"],
}
UIWORK_PREFAB_BUNDLE = BUNDLES / "ui-uiwork-_mxload-prefabs-2026-03-24_assets_all_1378109466.bundle"
COMMON_ATLAS_BUNDLE = BUNDLES / "prologdepengroup-assets-_mx-uis-atlas-_mxprolog-2025-07-02_assets_all_3367660361.bundle"
COMMON_ATLAS_MB_PID = -3605472977418761834
COMMON_ATLAS_TEX_PID = 7231006368839740661
LARGE_BALLOON_OUT = ROOT / "assets" / "ui" / "Common_Balloon_LargeType.png"
ASSETS_REPO = Path(os.path.expanduser("~/BA-MemorialLobby-Assets"))
DUMPER = ASSETS_REPO / "scripts" / "dump_lobby_particles.py"
FX_BUNDLE_GLOB = "assets-_mx-etceffects-uifx-uiworkaronascenefx-*.bundle"
SCENE_ROOT = "UIWorkAronaScene_02_Day"
NIGHT_SCENE_ROOT = "UIWorkAronaScene_02_Night"
SPINE_GO = "Arona_workpage_daytime"
NIGHT_SPINE_GO = "Arona_workpage_nighttime"
OUT_JSON = ROOT / "assets" / "data" / "arona_workpage.json"

# MonoScript path ids（BlueArchive.dll）
SC_SPINE_SCENE_ACTOR = 510899573033520307
SC_CHAT_DIALOG = 6924667435930489517

DIALOG_TYPE = {0: "Talk", 1: "Think", 2: "UITalk"}
# 彩奈白天場景（UIWorkAronaScene_02_Day）實際存在的 Actor 類別
DAY_CATEGORIES = [12, 18, 19, 20, 51, 54, 78]
# 夜間 Plana 場景的類別（只收錄資料，Player 尚未安裝夜間 spine）
NIGHT_CATEGORIES = [48, 49, 50, 52, 53, 79]

SPEAKERS = {
    "Arona": {"jp": "アロナ", "tw": "彩奈", "en": "Arona", "kr": "아로나"},
    "Plana": {"jp": "プラナ", "tw": "普拉娜", "en": "Plana", "kr": "프라나"},
}


# ---------- flatbuffer helpers (ExcelDB blobs) ----------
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


def _sc(b, r, v, vs, slot, fmt, default=None):
    o = _fo(b, v, vs, slot)
    return struct.unpack_from(fmt, b, r + o)[0] if o else default


def _st(b, r, v, vs, slot):
    o = _fo(b, v, vs, slot)
    if not o:
        return None
    pos = r + o
    s = pos + _u32(b, pos)
    n = _u32(b, s)
    return b[s + 4:s + 4 + n].decode("utf-8", "replace")


def _uvec(b, r, v, vs, slot):
    o = _fo(b, v, vs, slot)
    if not o:
        return []
    pos = r + o
    vec = pos + _u32(b, pos)
    n = _u32(b, vec)
    return [_u32(b, vec + 4 + i * 4) for i in range(n)]


def _svec(b, r, v, vs, slot):
    o = _fo(b, v, vs, slot)
    if not o:
        return []
    pos = r + o
    vec = pos + _u32(b, pos)
    n = _u32(b, vec)
    out = []
    for i in range(n):
        ep = vec + 4 + i * 4
        s = ep + _u32(b, ep)
        ln = _u32(b, s)
        out.append(b[s + 4:s + 4 + ln].decode("utf-8", "replace"))
    return out


# ---------- 1) prefab（狀態機／互動／泡泡框） ----------
def read_prefab(scene_root=SCENE_ROOT):
    import UnityPy
    env = UnityPy.load(str(UIWORK_PREFAB_BUNDLE))
    gos, trs, mbs, boxes_c = {}, {}, {}, {}
    for o in env.objects:
        if o.type.name == "GameObject":
            gos[o.path_id] = o.read_typetree()
        elif o.type.name == "Transform":
            trs[o.path_id] = o.read_typetree()
        elif o.type.name == "MonoBehaviour":
            mbs[o.path_id] = o.read_typetree()
        elif o.type.name == "BoxCollider":
            boxes_c[o.path_id] = o.read_typetree()
    tr_by_go = {t["m_GameObject"]["m_PathID"]: pid for pid, t in trs.items()}
    go_by_tr = {pid: t["m_GameObject"]["m_PathID"] for pid, t in trs.items()}

    def ref(v):
        return v.get("m_PathID") if isinstance(v, dict) else v

    def comp_of(go_pid, script_id):
        g = gos.get(go_pid, {})
        for c in g.get("m_Component", []):
            cid = c["component"]["m_PathID"]
            m = mbs.get(cid)
            if isinstance(m, dict) and m.get("m_Script", {}).get("m_PathID") == script_id:
                return m
        return None

    def box_of(go_pid):
        g = gos.get(go_pid, {})
        for c in g.get("m_Component", []):
            cid = c["component"]["m_PathID"]
            if cid in boxes_c:
                return boxes_c[cid]
        return None

    root_tr = None
    for pid, t in trs.items():
        g = gos.get(t["m_GameObject"]["m_PathID"], {})
        if g.get("m_Name") == scene_root and t.get("m_Father", {}).get("m_PathID", 0) == 0:
            root_tr = pid
            break
    if root_tr is None:
        raise SystemExit(f"FAIL: prefab 找不到 {scene_root}")

    nodes = []

    def walk(tp):
        t = trs[tp]
        go_pid = t["m_GameObject"]["m_PathID"]
        nodes.append((tp, go_pid))
        for c in t.get("m_Children", []):
            walk(c["m_PathID"])

    walk(root_tr)

    states = []
    for tp, go_pid in nodes:
        act = comp_of(go_pid, SC_SPINE_SCENE_ACTOR)
        if not act:
            continue
        g = gos.get(go_pid, {})
        t = trs[tp]
        pos = t.get("m_LocalPosition", {})
        bx = box_of(go_pid)
        # ChatDialog：actor 子樹裡（通常是直接子節點）
        sub_pids = []
        sub_trs = []

        def collect(tp2):
            tt = trs.get(tp2)
            if not tt:
                return
            sub_trs.append(tp2)
            sub_pids.append(tt["m_GameObject"]["m_PathID"])
            for c in tt.get("m_Children", []):
                collect(c["m_PathID"])

        for c in t.get("m_Children", []):
            collect(c["m_PathID"])
        cd = None
        for mid, m in mbs.items():
            if isinstance(m, dict) and m.get("m_Script", {}).get("m_PathID") == SC_CHAT_DIALOG:
                if m.get("m_GameObject", {}).get("m_PathID") in sub_pids:
                    cd = m
                    break
        box_info = {}
        if cd:
            for b in cd.get("DialogBoxes", []):
                typ = DIALOG_TYPE.get(b.get("Type"), str(b.get("Type")))
                txt = mbs.get(ref(b.get("Text")), {})
                bg = mbs.get(ref(b.get("Bg")), {})
                bgo = b.get("GameObject", {}).get("m_PathID")
                bt = trs.get(tr_by_go.get(bgo)) if bgo else None
                bpos = bt.get("m_LocalPosition", {}) if bt else {}
                # 泡泡 sprite 的 top-left 相對 box 原點（NGUI mPivot 0=TopLeft..8=BottomRight）
                bg_go = bg.get("m_GameObject", {}).get("m_PathID")
                bg_tr = trs.get(tr_by_go.get(bg_go)) if bg_go else None
                sp = (bg_tr.get("m_LocalPosition", {}) if bg_tr else {})
                piv = int(bg.get("mPivot", 0) or 0)
                pfx, pfy = {0: (0, 0), 1: (0.5, 0), 2: (1, 0), 3: (0, 0.5), 4: (0.5, 0.5),
                            5: (1, 0.5), 6: (0, 1), 7: (0.5, 1), 8: (1, 1)}.get(piv, (0, 0))
                sw, sh = bg.get("mWidth", 0) or 0, bg.get("mHeight", 0) or 0
                offset = [round(sp.get("x", 0) - pfx * sw, 2), round(sp.get("y", 0) + pfy * sh, 2)]
                box_info[typ] = {
                    "pos": [round(bpos.get("x", 0), 2), round(bpos.get("y", 0), 2)],
                    "offset": offset,
                    "sprite": bg.get("mSpriteName"),
                    "w": sw,
                    "h": sh,
                    "mPivot": piv,
                    "mFlip": int(bg.get("mFlip", 0) or 0),
                    "fontSize": txt.get("mFontSize"),
                    "color": [round(txt.get("mColor", {}).get(k, 0), 3) for k in ("r", "g", "b")],
                    "spacingX": txt.get("mSpacingX"),
                    "spacingY": txt.get("mSpacingY"),
                    "align": txt.get("mAlignment"),
                    "overflow": txt.get("mOverflow"),
                    "textW": txt.get("mWidth"),
                    "textH": txt.get("mHeight"),
                    "textPivot": int(txt.get("mPivot", 0) or 0),
                    "anchor": [
                        bg.get("leftAnchor", {}).get("absolute"),
                        bg.get("rightAnchor", {}).get("absolute"),
                        bg.get("topAnchor", {}).get("absolute"),
                        bg.get("bottomAnchor", {}).get("absolute"),
                    ],
                }
        states.append({
            "name": act.get("stateName"),
            "go": g.get("m_Name"),
            "category": act.get("dialogCategory"),
            "characterId": act.get("characterId"),
            "isIdle": bool(act.get("isIdle")),
            "minDuration": round(act.get("minDuration", 0), 4),
            "maxDuration": round(act.get("maxDuration", 0), 4),
            "after": act.get("stateAfterInteraction") or "",
            "fxExitTimeOffset": round(act.get("fxExitTimeOffset", 0), 4),
            "idleTracks": [
                {"track": tr.get("TrackIndex"), "anim": tr.get("AnimationName"),
                 "mix": round(tr.get("MixDuration", 0), 4), "loop": bool(tr.get("IsLoop"))}
                for tr in act.get("idleTracks", [])
            ],
            "interactionTracks": [
                {"track": tr.get("TrackIndex"), "anim": tr.get("AnimationName"),
                 "mix": round(tr.get("MixDuration", 0), 4), "loop": bool(tr.get("IsLoop"))}
                for tr in act.get("interactionTracks", [])
            ],
            "pos": [round(pos.get("x", 0), 3), round(pos.get("y", 0), 3)],
            "collider": ({
                "enabled": bool(bx.get("m_Enabled")),
                "size": [round(bx.get("m_Size", {}).get("x", 0), 4), round(bx.get("m_Size", {}).get("y", 0), 4)],
                "center": [round(bx.get("m_Center", {}).get("x", 0), 4), round(bx.get("m_Center", {}).get("y", 0), 4)],
            } if bx else None),
            "boxes": box_info,
        })
    return states


# ---------- 2) ExcelDB：對話表＋語音表 ----------
def read_tw(gl_db):
    """國際服 CharacterDialogDBSchema 的 LocalizeTW（Landing-SPEC §1）。

    國際服欄位序與日服不同（slot 由 GL blob 實測，2026-12-27）：
      slot 14=AnimationName? 15=LocalizeKR 16=LocalizeJP 17=LocalizeTH
      18=LocalizeTW 19=LocalizeEN 20=VoiceId[]（日服 14=KR 15=JP 16=VoiceId[]）。
    以 slot18 解出的字串對照 twtext_extract.json 的 102 列抽查驗證。
    join 鍵 (CharacterId, DialogCategory, DialogCondition, GroupId, DisplayOrder)
    在日服與國際服各自 102 列皆唯一（實測 0 重複）。
    """
    con = sqlite3.connect(str(gl_db))
    tw = {}
    cats = DAY_CATEGORIES + NIGHT_CATEGORIES
    q = "select CharacterId,DialogCategory,DialogCondition,Bytes from CharacterDialogDBSchema where DialogCategory in (%s)" % ",".join(map(str, cats))
    n_null = 0
    for cid, cat, cond, blob in con.execute(q):
        b = blob
        r, v, vs, _ = _vinfo(b)
        s = _st(b, r, v, vs, 18)
        if s is None:
            n_null += 1
            s = ""
        tw[(cid, cat, cond,
            _sc(b, r, v, vs, 9, "<q", 0),
            _sc(b, r, v, vs, 2, "<q", 0))] = s
    con.close()
    print(f"[tw] {gl_db}: {len(tw)} 列（LocalizeTW null {n_null} 列）")
    return tw


def read_dialogs(tw=None):
    con = sqlite3.connect(str(DB))
    voice = {}
    for vid, blob in con.execute("select Id,Bytes from VoiceDBSchema"):
        r, v, vs, _ = _vinfo(blob)
        paths = _svec(blob, r, v, vs, 3)
        voice[vid] = paths[0] if paths else None
    rows = []
    cats = DAY_CATEGORIES + NIGHT_CATEGORIES
    q = "select CharacterId,DialogCategory,DialogCondition,Bytes from CharacterDialogDBSchema where DialogCategory in (%s)" % ",".join(map(str, cats))
    for cid, cat, cond, blob in con.execute(q):
        b = blob
        r, v, vs, _ = _vinfo(b)
        rows.append({
            "category": cat,
            "condition": cond,
            "type": DIALOG_TYPE.get(_sc(b, r, v, vs, 10, "<i", 0), "Talk"),
            "groupId": _sc(b, r, v, vs, 9, "<q", 0),
            "displayOrder": _sc(b, r, v, vs, 2, "<q", 0),
            "duration": _sc(b, r, v, vs, 12, "<q", 0),
            "applyPosition": bool(_sc(b, r, v, vs, 17, "<?", False)),
            "posX": round(_sc(b, r, v, vs, 18, "<f", 0.0), 2),
            "posY": round(_sc(b, r, v, vs, 19, "<f", 0.0), 2),
            "kr": _st(b, r, v, vs, 14) or "",
            "jp": _st(b, r, v, vs, 15) or "",
            "voiceIds": _uvec(b, r, v, vs, 16),
            "characterId": cid,
        })
    clips = set()
    out_rows = []
    for d in rows:
        voices = []
        speaker = None
        for vid in d["voiceIds"]:
            vp = voice.get(vid)
            if not vp:
                continue
            parts = vp.split("/")
            folder = parts[-2]  # JP_Arona / JP_NP0035
            name = parts[-1].lower()
            voices.append({"folder": folder, "name": name})
            if speaker is None:
                speaker = "Arona" if folder.endswith("Arona") else ("Plana" if folder.endswith("NP0035") else folder)
            clips.add((folder, name))
        if speaker is None:
            speaker = "Arona" if d["characterId"] == 9009000 else "Plana"
        out_rows.append({
            "characterId": d["characterId"],
            "category": d["category"], "condition": d["condition"], "type": d["type"],
            "groupId": d["groupId"], "displayOrder": d["displayOrder"], "duration": d["duration"],
            "applyPosition": d["applyPosition"],
            "pos": [d["posX"], d["posY"]] if d["applyPosition"] else None,
            "speaker": speaker, "jp": d["jp"], "kr": d["kr"], "voices": voices,
        })

    # 繁中：用 join 鍵從國際服表帶入（Landing-SPEC §1；[USERNAME] 置換在 runtime）
    if tw is not None:
        miss = 0
        for r in out_rows:
            key = (r["characterId"], r["category"], r["condition"], r["groupId"], r["displayOrder"])
            r["tw"] = tw.get(key, "")
            if not r["tw"]:
                miss += 1
        print(f"[tw] join: {len(out_rows) - miss}/{len(out_rows)} 列有 tw（缺 {miss}）")

    def line(r):
        return {
            "characterId": r["characterId"],
            "speaker": r["speaker"], "type": r["type"], "jp": r["jp"], "kr": r["kr"],
            "tw": r.get("tw", ""),
            "duration": r["duration"], "applyPosition": r["applyPosition"], "pos": r["pos"],
            "voices": r["voices"],
        }

    dialogs = {}
    dialogs_night = {}
    for cat in sorted(set(r["category"] for r in out_rows)):
        if cat in DAY_CATEGORIES:
            dialogs[str(cat)] = {"idle": [], "enter": [], "exit": []}
        if cat in NIGHT_CATEGORIES or cat == 12:
            dialogs_night[str(cat)] = {"idle": [], "enter": [], "exit": []}

    def fill(dst, cat_key, subset):
        groups = defaultdict(list)
        for r in subset:
            if r["condition"] == 0:
                groups[r["groupId"]].append(r)
        for gid in sorted(groups):
            g = sorted(groups[gid], key=lambda x: x["displayOrder"])
            dst[cat_key]["idle"].append([line(x) for x in g])
        for cond, key in ((1, "enter"), (2, "exit")):
            lst = sorted([r for r in subset if r["condition"] == cond], key=lambda x: x["displayOrder"])
            dst[cat_key][key] = [line(x) for x in lst]

    for cat in dialogs:
        # 類別 12 在 CharacterDialogDB 混存 9009000（白天彩奈）與 9009005（夜間普拉娜）
        cid_want = 9009000 if int(cat) == 12 else None
        sub = [r for r in out_rows if str(r["category"]) == cat and (cid_want is None or r["characterId"] == cid_want)]
        fill(dialogs, cat, sub)
    for cat in dialogs_night:
        cid_want = 9009005 if int(cat) == 12 else None
        sub = [r for r in out_rows if str(r["category"]) == cat and (cid_want is None or r["characterId"] == cid_want)]
        fill(dialogs_night, cat, sub)
    return dialogs, dialogs_night, sorted(clips)


# ---------- 3) 資產複製 ----------
def install_watchpot_voice(src_dir=KR_WATCHPOT_SRC, dry=False):
    """國際服 KR watchpot 4 個 .ogg → Player KR 語音資料夾（Landing-SPEC §2）。

    檔名沿用既有全小寫慣例；.ogg 一定複製（國際服就只有 vorbis、沒有 .m4a），
    另外既有的 KR 語音檔是 .ogg+.m4a 成對（KR_Arona 80 檔＝40 對），為了
    audioExt==='m4a' 的環境（iOS WebKit 等）與既有格式一致，用 ffmpeg 轉出
    同名 .m4a（系統有 ffmpeg 才轉；沒有就只裝 .ogg 並列印提醒）。
    """
    import subprocess
    copied = []
    have_ffmpeg = shutil.which("ffmpeg") is not None
    for folder, names in KR_WATCHPOT_FILES.items():
        for name in names:
            src = src_dir / f"{name}.ogg"
            if not src.exists():
                print(f"[watchpot] WARN 找不到 {src}")
                continue
            dst_dir = ROOT / "assets" / "voice" / folder
            for ext in (".ogg", ".m4a"):
                dst = dst_dir / f"{name}{ext}"
                if ext == ".ogg":
                    if dst.exists() and dst.stat().st_size == src.stat().st_size:
                        continue
                    copied.append(str(dst.relative_to(ROOT)))
                    if not dry:
                        dst.parent.mkdir(parents=True, exist_ok=True)
                        shutil.copy2(src, dst)
                else:
                    if dst.exists() or not have_ffmpeg:
                        if not have_ffmpeg and not dst.exists():
                            print(f"[watchpot] 無 ffmpeg，略過 {dst.name}（.ogg 已可播）")
                        continue
                    copied.append(str(dst.relative_to(ROOT)))
                    if not dry:
                        dst.parent.mkdir(parents=True, exist_ok=True)
                        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(src), "-c:a", "aac", str(dst)], check=True)
    return copied


def copy_assets(clips, dry=False):
    copied = []
    for folder, name in clips:
        base = folder[3:] if folder.startswith("JP_") else folder
        for lang in ("JP", "KR"):
            for ext in (".ogg", ".m4a"):
                src = ASSETS / "assets" / "voice" / f"{lang}_{base}" / f"{name}{ext}"
                if not src.exists():
                    continue
                dst = ROOT / "assets" / "voice" / f"{lang}_{base}" / f"{name}{ext}"
                if dst.exists() and dst.stat().st_size == src.stat().st_size:
                    continue
                copied.append(str(dst.relative_to(ROOT)))
                if not dry:
                    dst.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(src, dst)
    for ext in (".ogg", ".m4a"):
        src = ASSETS / "assets" / "bgm" / f"Theme_22{ext}"
        if not src.exists():
            continue
        dst = ROOT / "assets" / "bgm" / f"Theme_22{ext}"
        if dst.exists() and dst.stat().st_size == src.stat().st_size:
            continue
        copied.append(str(dst.relative_to(ROOT)))
        if not dry:
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dst)
    return copied


def extract_large_balloon(dry=False):
    import UnityPy
    env = UnityPy.load(str(COMMON_ATLAS_BUNDLE))
    rect = None
    tex_img = None
    for o in env.objects:
        if o.path_id == COMMON_ATLAS_MB_PID:
            for sp in o.read_typetree().get("mSprites", []):
                if sp.get("name") == "Common_Balloon_LargeType":
                    rect = (sp["x"], sp["y"], sp["width"], sp["height"],
                            sp["borderLeft"], sp["borderRight"], sp["borderTop"], sp["borderBottom"])
                    break
        elif o.path_id == COMMON_ATLAS_TEX_PID:
            tex_img = o.read().image
    if not rect or tex_img is None:
        raise SystemExit(f"FAIL: Common.asset 找不到 Common_Balloon_LargeType（rect={rect} tex={tex_img is not None}）")
    x, y, w, h, bl, br, bt, bb = rect
    print(f"[balloon] Common_Balloon_LargeType rect=({x},{y},{w},{h}) border=L{bl}/R{br}/T{bt}/B{bb}")
    if dry:
        return
    LARGE_BALLOON_OUT.parent.mkdir(parents=True, exist_ok=True)
    tex_img.crop((x, y, x + w, y + h)).save(LARGE_BALLOON_OUT)
    print(f"  wrote {LARGE_BALLOON_OUT.relative_to(ROOT)} ({w}x{h})")


# ---------- 4) 粒子 FX（既有已審計 dumper，選填參數分支） ----------
def build_fx(dry=False):
    """用 BA-MemorialLobby-Assets/scripts/dump_lobby_particles.py 的選填參數分支
    dump 日夜兩場景全部 ParticleSystem，切成 day/night 兩份引擎相容系統陣列。

    迴避 --tex-dir 寫入 Player 貼圖目錄（本任務不改貼圖，只改 arona_workpage.json 的 fx）。
    """
    import subprocess
    import tempfile

    out_path = Path(tempfile.mkdtemp(prefix="arona-fx-", dir="/home/augus/.cache/ba-probe")) / "arona_fx_raw.json"
    cmd = [
        sys.executable, str(DUMPER),
        "--bundles", str(BUNDLES),
        "--out", str(out_path),
        "--prefabs-glob", UIWORK_PREFAB_BUNDLE.name,
        "--scene-root", f"{SCENE_ROOT},{NIGHT_SCENE_ROOT}",
        "--anchor-go", f"{SPINE_GO},{NIGHT_SPINE_GO}",
        "--output-key", "day,night",
        "--mat-glob", FX_BUNDLE_GLOB,
        "--tex-glob", FX_BUNDLE_GLOB,
        "--actor-group",
    ]
    print("[fx]", " ".join(cmd))
    if dry:
        return None
    subprocess.run(cmd, check=True)
    raw = json.loads(out_path.read_text(encoding="utf-8"))
    fx = {}
    for key, scene in (("day", SCENE_ROOT), ("night", NIGHT_SCENE_ROOT)):
        systems = [s for s in raw[key]["systems"] if s["goPath"].startswith(scene + "/")]
        # 引擎 LOBBY_PARTICLES[lobbyKey] 相容格式：{ systems: [...] }（依 actor 狀態開關
        # 所需之 actor／goPath／group 已由 dumper --actor-group 附加在每顆粒子上）。
        fx[key] = {"systems": systems}
        groups = {}
        for s in systems:
            groups[s["group"]] = groups.get(s["group"], 0) + 1
        print(f"[fx] {key}: {len(systems)} systems (groups={groups})")
    return fx


# ---------- 5) 工作頁 BGFX 夾層／3D 透視 補抽（2026-12-29，唯讀 bundle 直讀） ----------
# 夜間 sandwich 修復（notes_night_sandwich_fix.md）：
#   ① pageQueues：Spine 兩張 atlas 頁 → 材質 m_CustomRenderQueue
#      （日 `..._daytime_2_2.png`→2997／`..._daytime_2.png`→2999；夜同理）。
#   ② matRenderQueue：每顆 fx 系統的 material pathID → m_CustomRenderQueue
#      （BGFX：Floor Shadow 2998、Floor 01_2 2999、日 SUN_Flare_02 2999 …）。
#   ③ axes3d／rotQuat／localScale：prefab Transform 鏈 3×3 軸（＝vAxes 加 Z 分量，
#      「GUI 3D 逐頂點透視」用，單位＝骨架 px）。鏈合成公式同 dump_lobby_particles.py
#      （quat_rot / compose_chain，2026-10-27 軸尺度模型定案），本檔獨立重寫為唯讀版。
SPINEBG_MAT_BUNDLES = {
    "day": BUNDLES / "assets-_mx-spinebackground-arona_workpage_daytime_02-_mxdependency-materials-2026-03-24_assets_all_988991502.bundle",
    "night": BUNDLES / "assets-_mx-spinebackground-arona_workpage_nighttime_02-_mxdependency-materials-2026-03-24_assets_all_1847210706.bundle",
}
# BGFX 材質（FX_MAT_Blk_Arona_* / SUN_Flare_*_AronaWork）所在材料包
BGFX_MAT_BUNDLES = [
    BUNDLES / "assets-_mx-etceffects-uifx-uiworkaronascenefx-_mxdependency-materials-2025-07-02_assets_all_1667516689.bundle",
    BUNDLES / "assets-_mx-spinelobbies-_mxcommon-_mxdependency-materials-2025-07-02_assets_all_4139007476.bundle",
]
WORKPAGE_ATLAS_FILES = {
    "day": ROOT / "assets" / "spine" / "Arona_home" / "arona_workpage_daytime_2.atlas",
    "night": ROOT / "assets" / "spine" / "Arona_home_night" / "arona_workpage_nighttime_2.atlas",
}
WORKPAGE_ANCHOR_GO = {"day": SPINE_GO, "night": NIGHT_SPINE_GO}


def _quat_mul(a, b):
    """Hamilton 積，四元數 (x,y,z,w)（同 dump_lobby_particles.py:256-262）。"""
    ax, ay, az, aw = a; bx, by, bz, bw = b
    return [aw * bx + ax * bw + ay * bz - az * by,
            aw * by - ax * bz + ay * bw + az * bx,
            aw * bz + ax * by - ay * bx + az * bw,
            aw * bw - ax * bx - ay * by - az * bz]


def _quat_rot(q, p):
    """以四元數 q（單位）旋轉點 p（同 dump_lobby_particles.py:264-270）。"""
    x, y, z, w = q; px, py, pz = p
    tx = 2 * (y * pz - z * py); ty = 2 * (z * px - x * pz); tz = 2 * (x * py - y * px)
    return [px + w * tx + (y * tz - z * ty),
            py + w * ty + (z * tx - x * tz),
            pz + w * tz + (x * ty - y * tx)]


def _compose_chain(chain):
    """chain=[(pos,rot,scale),...] 外→內 → (世界pos, 世界rot, 世界scale)（同 :272-285）。"""
    px = py = pz = 0.0
    qr = [0.0, 0.0, 0.0, 1.0]
    sx = sy = sz = 1.0
    for (p, r, sc) in chain:
        lp = [p[0] * sx, p[1] * sy, p[2] * sz]
        rp = _quat_rot(qr, lp)
        px += rp[0]; py += rp[1]; pz += rp[2]
        qr = _quat_mul(qr, r)
        sx *= sc[0]; sy *= sc[1]; sz *= sc[2]
    return [px, py, pz], qr, [sx, sy, sz]


def _atlas_pages(path):
    """Spine atlas 的頁名（非 key:value 的非空行＝頁檔名，例 arona_workpage_daytime_2_2.png）。"""
    pages = []
    for line in Path(path).read_text(encoding="utf-8").splitlines():
        s = line.strip()
        if s and ":" not in s:
            pages.append(s)
    return pages


def read_workpage_page_queues():
    """{variant: {atlas 頁名: m_CustomRenderQueue}}（材質名＝<atlasName>_<pageBase>，對 atlas 頁名後綴比對）。"""
    import UnityPy
    out = {}
    for variant, atlas_path in WORKPAGE_ATLAS_FILES.items():
        pages = _atlas_pages(atlas_path)
        if not pages:
            raise SystemExit(f"FAIL: atlas 無頁名 {atlas_path}")
        env = UnityPy.load(str(SPINEBG_MAT_BUNDLES[variant]))
        tbl = {}
        for o in env.objects:
            if o.type.name != "Material":
                continue
            tt = o.read_typetree()
            name = tt.get("m_Name") or ""
            rq = tt.get("m_CustomRenderQueue")
            hit = None
            for pg in sorted(pages, key=len, reverse=True):
                base = pg[:-4] if pg.lower().endswith(".png") else pg
                if name == base or name.endswith("_" + base):
                    hit = pg
                    break
            if hit is None or not isinstance(rq, int):
                print(f"[enrich] WARN pageQueue 對不到：{variant} material={name!r} rq={rq}")
                continue
            tbl[hit] = rq
        out[variant] = dict(sorted(tbl.items(), key=lambda kv: -kv[1]))
        print(f"[enrich] pageQueues[{variant}] = {out[variant]}")
    return out


def read_material_rqs():
    """material pathID(str) → m_CustomRenderQueue（4 個材料包：2 個 spinebg + uifx + spinelobbies）。"""
    import UnityPy
    out = {}
    for p in [SPINEBG_MAT_BUNDLES["day"], SPINEBG_MAT_BUNDLES["night"], *BGFX_MAT_BUNDLES]:
        if not p.exists():
            print(f"[enrich] WARN 材料包不存在：{p}")
            continue
        env = UnityPy.load(str(p))
        for o in env.objects:
            if o.type.name == "Material":
                tt = o.read_typetree()
                rq = tt.get("m_CustomRenderQueue")
                if isinstance(rq, int):
                    out[str(o.path_id)] = rq
    print(f"[enrich] material RQ 表：{len(out)} 顆（4 材料包）")
    return out


def read_workpage_axes():
    """prefab Transform 鏈 → {ParticleSystem pathID(str): {axes3d, rotQuat, localScale, _world3d}}。

    axes3d[i] = quat_rot(rho_inv, quat_rot(rot3, e_i ⊙ s3)) ⊙ ev（3 分量，單位＝骨架 px）
    ⇒ axes3d[i][0:2] 必等於既有 vAxes[i]（dump_lobby_particles.py:1129-1134 同一式）。
    """
    import UnityPy
    env = UnityPy.load(str(UIWORK_PREFAB_BUNDLE))
    gos, trs, pss = {}, {}, {}
    for o in env.objects:
        if o.type.name == "GameObject":
            gos[o.path_id] = o.read_typetree()
        elif o.type.name == "Transform":
            trs[o.path_id] = o.read_typetree()
        elif o.type.name == "ParticleSystem":
            pss[o.path_id] = o.read_typetree()
    tr_by_go = {t["m_GameObject"]["m_PathID"]: pid for pid, t in trs.items()}

    def chain_of(tid):
        ch = []
        while tid:
            tr = trs.get(tid)
            if not tr:
                break
            lp = tr.get("m_LocalPosition") or {}
            lr = tr.get("m_LocalRotation") or {}
            ls = tr.get("m_LocalScale") or {}
            ch.append(([lp.get("x", 0.0), lp.get("y", 0.0), lp.get("z", 0.0)],
                       [lr.get("x", 0.0), lr.get("y", 0.0), lr.get("z", 0.0), lr.get("w", 1.0)],
                       [ls.get("x", 1.0), ls.get("y", 1.0), ls.get("z", 1.0)]))
            f = tr.get("m_Father")
            tid = f["m_PathID"] if f and f.get("m_PathID") else None
        ch.reverse()
        return ch

    anchor_tid = {}
    for tid, t in trs.items():
        nm = gos.get(t["m_GameObject"]["m_PathID"], {}).get("m_Name")
        if nm in (SPINE_GO, NIGHT_SPINE_GO):
            anchor_tid.setdefault(nm, []).append(tid)
    out = {}
    for variant, aname in (("day", SPINE_GO), ("night", NIGHT_SPINE_GO)):
        tids = anchor_tid.get(aname) or []
        if len(tids) != 1:
            raise SystemExit(f"FAIL: anchor GO {aname} 找到 {len(tids)} 個（需恰 1）")
        w3a, rot_a, s3a = _compose_chain(chain_of(tids[0]))
        ev = [100.0 / (s3a[i] if abs(s3a[i]) > 1e-9 else 1.0) for i in range(3)]
        rho_inv = [-rot_a[0], -rot_a[1], -rot_a[2], rot_a[3]]
        for pid, ps in pss.items():
            go = (ps.get("m_GameObject") or {}).get("m_PathID")
            tid = tr_by_go.get(go)
            if tid is None:
                continue
            w3n, rot3, s3 = _compose_chain(chain_of(tid))
            d3 = _quat_rot(rho_inv, [w3n[i] - w3a[i] for i in range(3)])
            axes = []
            for e in ((1, 0, 0), (0, 1, 0), (0, 0, 1)):
                sc = [e[0] * s3[0], e[1] * s3[1], e[2] * s3[2]]
                v = _quat_rot(rho_inv, _quat_rot(rot3, sc))
                axes.append([round(v[i] * ev[i], 4) for i in range(3)])
            rq = _quat_mul(rho_inv, rot3)   # 節點世界旋轉轉回錨點（骨架）幀：R_a⁻¹ · R_node
            out[str(pid)] = {
                "axes3d": axes,
                "rotQuat": [round(x, 6) for x in rq],
                "localScale": [round(x, 4) for x in s3],
                "_world3d": [round(d3[i] * ev[i], 3) for i in range(3)],
            }
    print(f"[enrich] prefab Transform 鏈 3D 軸：{len(out)} 顆 PS（day+night）")
    return out


def apply_fx_enrich(data, dry=False):
    """就地補上 fx.<variant>.pageQueues 與每顆系統的 matRenderQueue／axes3d／rotQuat／localScale。

    只新增欄位、不改任何既有欄位（呼叫端以 _assert_only_added 逐一核對）。dry=True 只列印不寫檔。
    """
    pqs = read_workpage_page_queues()
    rqs = read_material_rqs()
    axes = read_workpage_axes()
    for variant in ("day", "night"):
        fx = (data.get("fx") or {}).get(variant)
        if not isinstance(fx, dict):
            continue
        fx["pageQueues"] = dict(pqs[variant])
        n_rq = n_ax = 0
        max_xy_err = 0.0
        max_w_err = 0.0
        bad_xy = []
        for s in fx.get("systems", []):
            mpid = str((s.get("material") or {}).get("m_PathID"))
            if mpid in rqs:
                s["matRenderQueue"] = rqs[mpid]
                n_rq += 1
            a = axes.get(str(s.get("path_id")))
            if a is not None:
                s["axes3d"] = a["axes3d"]
                s["rotQuat"] = a["rotQuat"]
                s["localScale"] = a["localScale"]
                n_ax += 1
                va = s.get("vAxes")
                if isinstance(va, list) and len(va) == 3:
                    e = max(abs(a["axes3d"][i][j] - va[i][j]) for i in range(3) for j in range(2))
                    max_xy_err = max(max_xy_err, e)
                    if e >= 1e-3:
                        bad_xy.append((s.get("name"), round(e, 5)))
                w3 = s.get("world3d")
                if isinstance(w3, list) and len(w3) == 3:
                    max_w_err = max(max_w_err, max(abs(a["_world3d"][i] - w3[i]) for i in range(3)))
        print(f"[enrich] {variant}: systems={len(fx.get('systems', []))} matRenderQueue={n_rq} "
              f"axes3d={n_ax} axes3d.xy vs vAxes maxErr={max_xy_err:.6f} world3d maxErr={max_w_err:.4f}")
        if bad_xy:
            raise SystemExit(f"FAIL: axes3d.xy 與 vAxes 誤差 ≥1e-3：{bad_xy[:8]}")
    return data


def _assert_only_added(old, new, path="$"):
    """遞迴核對：new 必須包含 old 的每個鍵且值逐一相等（list 長度與逐元素相等）；
    允許 new 多出新鍵（＝本次補抽的欄位）。回傳差異清單。"""
    diffs = []
    if isinstance(old, dict):
        if not isinstance(new, dict):
            return [f"{path}: 型別改變 {type(old).__name__}→{type(new).__name__}"]
        for k, v in old.items():
            if k not in new:
                diffs.append(f"{path}.{k}: 遺失")
            else:
                diffs += _assert_only_added(v, new[k], f"{path}.{k}")
        return diffs
    if isinstance(old, list):
        if not isinstance(new, list) or len(new) != len(old):
            return [f"{path}: list 長度/型別改變"]
        for i, v in enumerate(old):
            diffs += _assert_only_added(v, new[i], f"{path}[{i}]")
        return diffs
    if isinstance(old, float) or isinstance(new, float):
        if old != new:
            diffs.append(f"{path}: {old!r}→{new!r}")
        return diffs
    if old != new:
        diffs.append(f"{path}: {old!r}→{new!r}")
    return diffs


def enrich_only(dry=False):
    """--enrich-only：只讀回既有 arona_workpage.json → 補 3 項新欄位 → 驗證舊欄逐位不變 → 寫回。"""
    if not OUT_JSON.exists():
        raise SystemExit(f"FAIL: {OUT_JSON} 不存在（--enrich-only 需先有既有 json）")
    prev = json.loads(OUT_JSON.read_text(encoding="utf-8"))
    data = json.loads(OUT_JSON.read_text(encoding="utf-8"))
    apply_fx_enrich(data, dry=dry)
    diffs = _assert_only_added(prev, data)
    if diffs:
        print(f"[enrich] FAIL 舊欄變動 {len(diffs)} 處：", diffs[:20])
        raise SystemExit(1)
    # 摘要：tw 句數／系統數／matParams 覆蓋
    tw_rows = 0
    for grp in ("dialogs", "dialogsNight"):
        for cat in (data.get(grp) or {}).values():
            for grp2 in cat.get("idle", []):
                tw_rows += sum(1 for r in grp2 if r.get("tw"))
            for k in ("enter", "exit"):
                tw_rows += sum(1 for r in cat.get(k, []) if r.get("tw"))
    print(f"[enrich] 舊欄逐位核對 OK；tw 非空行={tw_rows}；"
          f"states={len(data.get('states', []))} nightStates={len(data.get('nightStates', []))}；"
          f"fx.day={len(data['fx']['day']['systems'])} fx.night={len(data['fx']['night']['systems'])}；"
          f"matParams={sum(1 for s in data['fx']['day']['systems'] + data['fx']['night']['systems'] if 'matParams' in s)}")
    if dry:
        print("[enrich] dry-run 未寫入")
        return 0
    OUT_JSON.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"[enrich] wrote {OUT_JSON.relative_to(ROOT)} ({OUT_JSON.stat().st_size}B)")
    return 0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--enrich-only", action="store_true",
                    help="只就既有 arona_workpage.json 補 pageQueues/matRenderQueue/axes3d（不重建對話/FX/複製資產）")
    ap.add_argument("--gl-db", default="",
                    help="國際服解密 ExcelDB.sqlite.db（預設：存在 ~/gl_dl/decrypted/ExcelDB.sqlite.db 就用）")
    ap.add_argument("--kr-watchpot-src", default=str(KR_WATCHPOT_SRC),
                    help="國際服 KR 語音包解出的 watchpot .ogg 目錄")
    args = ap.parse_args()

    if args.enrich_only:
        return enrich_only(dry=args.dry_run)

    gl_db = Path(args.gl_db) if args.gl_db else (GL_DB if GL_DB.exists() else None)
    if gl_db and not gl_db.exists():
        print(f"[tw] WARN --gl-db 指向不存在的檔案：{gl_db}，本輪不輸出 tw")
        gl_db = None

    extract_large_balloon(dry=args.dry_run)
    fx = build_fx(dry=args.dry_run)
    states = read_prefab(SCENE_ROOT)
    night_states = read_prefab(NIGHT_SCENE_ROOT)
    tw = read_tw(gl_db) if gl_db else None
    dialogs, dialogs_night, clips = read_dialogs(tw)

    prev = {}
    if OUT_JSON.exists():
        try:
            prev = json.loads(OUT_JSON.read_text(encoding="utf-8"))
        except Exception:
            prev = {}

    data = {
        "schema": 1,
        "lobby": "Arona_home",
        "scene": SCENE_ROOT,
        "nightScene": NIGHT_SCENE_ROOT,
        "spine": SPINE_GO,
        "nightSpine": NIGHT_SPINE_GO,
        "source": {
            "prefab": UIWORK_PREFAB_BUNDLE.name,
            "dialogDb": "ExcelDB.sqlite.db CharacterDialogDBSchema + VoiceDBSchema",
            "twDb": (f"{gl_db} CharacterDialogDBSchema LocalizeTW (slot18/vtable+40), join by "
                     "(CharacterId,DialogCategory,DialogCondition,GroupId,DisplayOrder)") if gl_db else "",
            "watchpotVoice": "GL MediaResources KR_Arona.zip/KR_NP0035.zip (vorbis ogg, no m4a; m4a 由 ffmpeg 轉出)",
            "bgm": "BGMUIDBSchema UIPrefab=xxhash32('UIWork')=2883408052 -> BGMId 22 -> BGMDBSchema Audio/BGM/Theme_22",
            "largeBalloon": f"{COMMON_ATLAS_BUNDLE.name} Common.asset/Common.png rect (659,615,175,156)",
            "script": "scripts/install_arona_workpage.py",
        },
        "bgAnim": "Idle_background_00",
        "bgm": {"id": 22, "uiName": "UIWork", "uiPrefabHash": 2883408052, "path": "Audio/BGM/Theme_22",
                "file": "Theme_22.ogg", "volume": 1.0, "transition": 0.2},
        "speakers": SPEAKERS,
        "states": states,
        "nightStates": night_states,
        "dialogs": dialogs,
        "dialogsNight": dialogs_night,
    }
    # 保留既有附加區塊（standee 由 install_arona_standee.py 寫入；fx 由本腳本重現）
    for keep_key in ("standee", "fx"):
        if keep_key != "fx" and keep_key in prev:
            data[keep_key] = prev[keep_key]
    if fx is not None:
        data["fx"] = fx
    # 2026-12-29：補 pageQueues／matRenderQueue／axes3d（詳見 apply_fx_enrich；只加不減）。
    if isinstance(data.get("fx"), dict):
        apply_fx_enrich(data, dry=args.dry_run)

    print(f"states: {len(states)} (night: {len(night_states)})")
    for s in states:
        print(f"  {s['name']:<16} cat={s['category']:<3} idle={s['isIdle']} {s['minDuration']}~{s['maxDuration']}s after={s['after']!r} "
              f"idleTracks={[(t['track'], t['anim']) for t in s['idleTracks']]} inter={[(t['track'], t['anim']) for t in s['interactionTracks']]} "
              f"collider={s['collider'] and (s['collider']['enabled'], s['collider']['size'])}")
    print("dialogs:", {k: {"idleGroups": len(v["idle"]), "enter": len(v["enter"]), "exit": len(v["exit"])} for k, v in dialogs.items()})
    print(f"clips: {len(clips)}")

    if args.dry_run:
        print("[dry-run] 未寫入")
        return 0

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"[json] {OUT_JSON.relative_to(ROOT)} ({OUT_JSON.stat().st_size}B)")
    copied = copy_assets(clips, dry=False)
    copied += install_watchpot_voice(Path(args.kr_watchpot_src), dry=False)
    print(f"[assets] copied/updated {len(copied)} files")
    print("PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
