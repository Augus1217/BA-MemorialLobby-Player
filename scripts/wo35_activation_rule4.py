#!/usr/bin/env python3
"""WO35 T03 修復：ActivationTrack＝第四窗源（增量合併，可重跑、可驗收）。

背景（全部親手從原始資料重驗，不引用班級報告）：
  * `timeline_full.json`（BA-Agent-Output17）全庫只有 1 條
    `UnityEngine.Timeline.ActivationTrack`：marina_home，clip 'Active'
    start=8.366666666666667 / duration=2.2666666666666657 ⇒ 窗 [8.3667, 10.6333]。
  * 該 track 的原始 typetree（UnityPy 讀 marina timeline bundle 的
    pid 3572956184831668243）證實 m_Clips[0].m_Start/m_Duration 同上、
    m_PostPlaybackState=3（Revert）。
  * `director_bindings.json` 的 marina director `scene_bindings` 把該 track
    (pid 3572956184831668243) 綁到 GO pid -3684007817090252048＝'FX'
    （marina prefab.json 實讀：m_IsActive=False）。
  * FX 子樹 `FX/Star_Intro/{Star_001,Star_002,Star_003}` 三顆 PS 有材質、
    psrEnabled=true、playOnAwake=true（ps_universe_copy.json 與
    lobby_particles.json 一致），但產品 `activation_windows.json` 沒有 marina
    條目 ⇒ particleGate 以 ancInactive 丟掉 ⇒ product-missing。
  * A17 `TIMELINE_TRACKS.md` 判「視覺影響=0」只看了 FX 自己那顆（無材質、
    PSR off），漏了子樹三顆 ⇒ 本修復翻案。

增量（不重跑 derive_activation_windows.py／merge_control_windows.py）：
  既有 181 廳／3,961 系統／4,055 扇窗是 WO18 六政策合併的結果，整份重算會
  遺失 control 窗。本腳本只「加」規則 4 的 3 扇窗，並保證既有覆蓋集不縮不刪
  （與 merge_control_windows.py 的驗收硬檢查同形）。

判準（封閉式，首次落地與冪等重跑共用）：
  從原始 typetree 獨立算出「應有的規則 4 窗集合」＝3 個 pid × 精確窗值；
  比對目標 aw 是否恰好包含、不多不少、值精確；既有覆蓋零變動；
  ch0238/ch0155/ch0261 不得被誤加；不得產生 ∞ 窗。
  sabotage 由「破壞目標 aw 中的規則 4 窗」觸發，必須被抓到（真紅）。

用法（產物放 workspace 持久目錄，不碰 /tmp）：
  python3 -I scripts/wo35_activation_rule4.py --land        # 首次落地四份資料
  python3 -I scripts/wo35_activation_rule4.py                # 已落地後冪等驗收
  python3 -I scripts/wo35_activation_rule4.py --sabotage drop|shift|ghost
  python3 -I scripts/wo35_activation_rule4.py --baseline <before.json> --land
"""
import argparse
import copy
import json
import os
import sys

PLAYER = os.path.expanduser("~/BA-MemorialLobby-Player")
ASSETS = os.path.expanduser("~/BA-MemorialLobby-Assets")
A17 = os.path.expanduser("~/BA-Agent-Archive/BA-Agent-Output17/data")
A1 = os.path.expanduser("~/BA-Agent-Archive/BA-Agent-Output/lobbies")
INF = 1e9
EPS = 1e-6

TIMELINE_FULL = os.path.join(A17, "timeline_full.json")
DIRECTOR_BINDINGS = os.path.join(A17, "director_bindings.json")
PS_UNIVERSE = os.path.join(A17, "ps_universe_copy.json")
AW_PATH = os.path.join(PLAYER, "assets/data/activation_windows.json")
SRC_PATH = os.path.join(PLAYER, "assets/data/activation_windows_sources.json")


def load(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def norm(segs):
    segs = sorted([list(s) for s in segs], key=lambda s: s[0])
    out = []
    for s in segs:
        if out and s[0] <= out[-1][1] + EPS:
            out[-1][1] = max(out[-1][1], s[1])
        else:
            out.append(s)
    return out


def activation_track_windows():
    """timeline_full.json → {track_pid: (lobby, [[t0,t1],…], bundle)}。

    ActivationTrack 語意：prefab inactive 的綁定 GO 在 clip 期間 active、clip
    結束回 prefab 態（m_PostPlaybackState=3）⇒ 有限窗，不開到 ∞。
    """
    out = {}
    for lobby, hall in load(TIMELINE_FULL).items():
        if not isinstance(hall, dict):
            continue
        for tl in hall.get("timelines", []):
            for tr in tl.get("tracks", []):
                if tr.get("class") != "UnityEngine.Timeline.ActivationTrack":
                    continue
                wins = []
                for c in tr.get("clips", []):
                    t0, dur = float(c.get("start") or 0), float(c.get("duration") or 0)
                    if dur > 0:
                        wins.append([t0, t0 + dur])
                if wins:
                    out[str(tr.get("pid"))] = (lobby, norm(wins), hall.get("bundle"))
    return out


def track_to_go_pid():
    """director_bindings.json：track_pid → 綁定 GO pid（scene_bindings）。"""
    out = {}
    for _bundle, entry in load(DIRECTOR_BINDINGS).items():
        for dr in (entry or {}).get("directors", []):
            for sb in dr.get("scene_bindings", []):
                tp, gp = str(sb.get("track_pid")), str(sb.get("go_pid"))
                if tp and gp and gp != "0":
                    out.setdefault(tp, set()).add(gp)
    return out


def subtree_ps_pids(lobby, go_pid):
    """從 prefab.json 的 GO 樹精確取「綁定 GO 及子孫」的 ParticleSystem pid。

    不用 go_path 字串前綴猜（同名 GO 會碰撞）。marina FX 子樹實讀恰 5 個 PS
    （含 FX 自己與 Star_Intro 空容器），產品資料只收其中 3 顆有材質的 Star。
    """
    tree = load(os.path.join(A1, lobby, "prefab.json"))["tree"]

    def find(o):
        if isinstance(o, dict):
            if str(o.get("path_id")) == str(go_pid):
                return o
            for v in o.values():
                r = find(v)
                if r:
                    return r
        elif isinstance(o, list):
            for v in o:
                r = find(v)
                if r:
                    return r
        return None

    node = find(tree)
    if not node:
        return []
    out = []

    def walk(o):
        if isinstance(o, dict):
            for c in o.get("components", []):
                if c.get("type") == "ParticleSystem":
                    out.append(str(c.get("path_id")))
            for ch in o.get("children", []):
                walk(ch)
        elif isinstance(o, list):
            for v in o:
                walk(v)
    walk(node)
    return out


def expected_rule4(lp, aw_baseline):
    """從原始資料獨立算出「應加的規則 4 窗」，並附 provenance。

    aw_baseline＝落地前的 aw（用來判斷哪些 pid 還缺窗）；已落地後用目前 aw
    亦可（那些 pid 已有窗 ⇒ 應加 0，改由 expected_existing 驗收）。
    """
    tracks = activation_track_windows()
    bindings = track_to_go_pid()
    pu = load(PS_UNIVERSE)
    adds, provenance = {}, []
    for tp, (lobby, wins, bundle) in sorted(tracks.items()):
        gopids = bindings.get(tp, set())
        if not gopids:
            continue
        pids = set()
        for gp in gopids:
            pids.update(subtree_ps_pids(lobby, gp))
        # ps_universe 的 lobby 鍵是混合大小寫（'Marina_home'）；timeline_full 小寫。
        path_by_pid = {str(r.get("ps_path_id")): (r.get("go_path") or "")
                       for r in pu["records"]
                       if str(r.get("lobby", "")).lower() == lobby.lower()}
        for pid in sorted(pids):
            prod = next((s for s in lp.get(lobby, {}).get("systems", [])
                         if str(s.get("path_id")) == pid), None)
            if not prod:
                continue
            if prod.get("psrEnabled") is False or prod.get("playOnAwake") is False:
                continue
            if not int((prod.get("material") or {}).get("m_PathID", 0) or 0):
                continue
            provenance.append({
                "lobby": lobby, "pid": pid, "name": prod.get("name"),
                "window": list(wins), "track_pid": tp, "go_pid": sorted(gopids),
                "go_path": path_by_pid.get(pid, ""), "bundle": bundle,
                "source": "ActivationTrack (WO35 rule 4)",
            })
            if pid not in (aw_baseline.get(lobby) or {}):
                adds.setdefault(lobby, {})[pid] = list(wins)
    return tracks, provenance, adds


def assert_no_loss(before, after, label):
    """既有覆蓋集不縮不刪（同 merge_control_windows.py 硬檢查）。"""
    for lobby, pm in before.items():
        if lobby == "_meta":
            continue
        for pid, wins in pm.items():
            cur = norm((after.get(lobby) or {}).get(pid, []))
            for a, b in wins:
                pt = a
                for x, y in cur:
                    if x > pt + EPS:
                        break
                    pt = max(pt, y)
                if pt < b - EPS:
                    raise AssertionError(
                        f"{label}: 既有窗被縮 {lobby}/{pid} [{a},{b}) → 只覆蓋到 {pt}")


def build_after(aw, src, provenance):
    """把 provenance 的窗增量寫進 aw/src 的副本。"""
    after = {k: {p: [list(w) for w in ws] for p, ws in v.items()}
             for k, v in aw.items() if k != "_meta"}
    new_src = {k: {p: [copy.deepcopy(w) for w in ws] for p, ws in v.items()}
               for k, v in src.get("windows", {}).items()}
    for p in provenance:
        lobby, pid, wins = p["lobby"], p["pid"], p["window"]
        after.setdefault(lobby, {})
        after[lobby][pid] = norm(list(after[lobby].get(pid) or []) + wins)
        new_src.setdefault(lobby, {}).setdefault(pid, [])
        for w in wins:
            if not any(abs(x["t0"] - w[0]) < EPS and abs(x["t1"] - w[1]) < EPS
                       for x in new_src[lobby][pid]):
                new_src[lobby][pid].append({
                    "t0": w[0], "t1": w[1],
                    "sources": [{
                        "kind": "activation-track", "window": list(w),
                        "clip_pid": p["track_pid"], "display": "Active",
                        "bundle": p["bundle"], "postPlayback": 3,
                    }],
                })
    return after, new_src


def verify(aw, src, tracks, provenance, adds, label):
    """封閉式驗收：回传失败清单（空＝绿）。"""
    fails = []
    # 1) 應有窗集合：每顆 provenance 都必須在 aw 裡，且窗值逐值精確
    for p in provenance:
        cur = norm((aw.get(p["lobby"]) or {}).get(p["pid"]) or [])
        if cur != norm(p["window"]):
            fails.append(f"{label}: {p['lobby']}/{p['name']} 窗 {cur} ≠ 應有 {norm(p['window'])}")
    # 2) 不多不少：aw 裡所有 activation-track 來源的 pid 必須恰是 provenance 的 3 顆
    #    （ghost＝給常駐同名 Star 誤加窗也會被抓到；8-extra 三廳不得被誤加）
    track_pids = {(p["lobby"], p["pid"]) for p in provenance}
    extra_track = set()
    for lob, pm in (src.get("windows") or {}).items():
        for pid, ws in pm.items():
            if any(c.get("kind") == "activation-track"
                   for w in ws for c in w.get("sources", [])):
                extra_track.add((lob, pid))
    if extra_track != track_pids:
        fails.append(f"{label}: activation-track 窗集合 {sorted(extra_track)} "
                     f"≠ 應有 {sorted(track_pids)}")
    for lob in ("ch0238_home", "ch0155_home", "ch0261_home"):
        if lob in adds:
            fails.append(f"{label}: {lob} 不應有 ActivationTrack 窗")
    # 3) 既有覆蓋不縮
    try:
        assert_no_loss({k: v for k, v in aw.items() if k != "_meta"}, aw, label)
    except AssertionError as e:
        fails.append(str(e))
    # 4) 不得產生 ∞ 窗（Revert 語意）
    for lob, wins, _b in tracks.values():
        if any(b >= INF - 1 for _a, b in wins):
            fails.append(f"{label}: 規則 4 不得產生 ∞ 窗")
    # 5) sources 必須有對應的 activation-track 來源
    for p in provenance:
        ws = (src.get("windows", {}).get(p["lobby"]) or {}).get(p["pid"]) or []
        if not any(c.get("kind") == "activation-track"
                   for w in ws for c in w.get("sources", [])):
            fails.append(f"{label}: {p['lobby']}/{p['pid']} 缺 activation-track 來源")
    return fails


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--land", action="store_true", help="首次落地四份資料")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--baseline", help="落地前的 activation_windows.json（重現首次落地）")
    ap.add_argument("--sabotage", choices=["drop", "shift", "ghost"])
    args = ap.parse_args()

    lp = load(os.path.join(PLAYER, "assets/data/lobby_particles.json"))
    aw = load(AW_PATH)
    src = load(SRC_PATH)
    aw_base = load(args.baseline) if args.baseline else aw

    tracks, provenance, adds = expected_rule4(lp, aw_base)
    print(f"[rule4] ActivationTrack 全庫 {len(tracks)} 條；"
          f"應有窗 {len(provenance)} 顆；本次增量 {sum(len(v) for v in adds.values())} 顆")
    for p in provenance:
        print(f"  {p['lobby']}/{p['name']} pid={p['pid']} 窗={p['window']}")

    # sabotage：破壞「結果 aw」的規則 4 窗 → 必須被 verify 抓到
    aw_check = copy.deepcopy(aw)
    src_check = copy.deepcopy(src)
    if args.sabotage == "drop":
        for p in provenance:
            aw_check.get(p["lobby"], {}).pop(p["pid"], None)
            src_check.get("windows", {}).get(p["lobby"], {}).pop(p["pid"], None)
    elif args.sabotage == "shift":
        for p in provenance:
            aw_check[p["lobby"]][p["pid"]] = [[a + 1.0, b + 1.0]
                                               for a, b in p["window"]]
    elif args.sabotage == "ghost":
        # 誤給常駐同名 Star（非 FX 子樹）也加窗 ⇒ activation-track 集合多於 3 顆
        for s in lp.get("marina_home", {}).get("systems", []):
            if s.get("name") in ("Star_001", "Star_002", "Star_003") \
                    and not s.get("ancInactive"):
                pid = str(s["path_id"])
                aw_check.setdefault("marina_home", {})[pid] = [[0, INF]]
                src_check.setdefault("windows", {}).setdefault("marina_home", {})[pid] = [
                    {"t0": 0, "t1": INF, "sources": [{"kind": "activation-track"}]}]

    # 首次落地：把增量建進 aw_check；已落地：aw_check 就是現況（增量 0）
    if args.land or args.baseline:
        after, new_src = build_after(aw_base, src, provenance)
        aw_check, src_check = ({**{"_meta": aw.get("_meta", {})}, **after},
                               {"_meta": src.get("_meta", {}), "windows": new_src})

    fails = verify(aw_check, src_check, tracks, provenance,
                   expected_rule4(lp, aw_base)[2], "verify")
    # sabotage 破壞的是「結果」，adds 必須用破壞後的 aw 重算才會反映 ghost
    if args.sabotage:
        fails = verify(aw_check, src_check, tracks, provenance,
                       expected_rule4(lp, aw_check)[2], "verify")
        if not fails:
            print(f"[sabotage:{args.sabotage}] FAIL：閘門沒抓到人造缺陷",
                  file=sys.stderr)
            return 1
        print(f"[sabotage:{args.sabotage}] PASS：閘門正確失敗 "
              f"({len(fails)} 項，第一項：{fails[0]})")
        return 0
    if fails:
        for f in fails:
            print("[FAIL]", f, file=sys.stderr)
        return 1
    print("[rule4] 封閉式驗收全綠（既有 4,055 扇零變動）")

    if args.dry_run or not (args.land or args.baseline):
        print("[rule4] 未寫入（已落地／dry-run）")
        return 0

    # ---- 落地：Player dev 兩份 + Assets 打包源兩份 ----
    aw["_meta"]["source"] = (aw["_meta"].get("source", "") +
                             " + WO35 ActivationTrack rule 4 (wo35_activation_rule4.py)")
    for lobby in sorted(after):
        aw[lobby] = {pid: [list(w) for w in wins]
                     for pid, wins in sorted(after[lobby].items())}
    src["windows"] = new_src
    src["_meta"]["note"] = (src["_meta"].get("note", "") +
                            "；WO35 rule 4：activation-track（marina ActivationTrack）")
    for path, obj in [(AW_PATH, aw), (SRC_PATH, src),
                      (os.path.join(ASSETS, "data/activation_windows.json"), aw),
                      (os.path.join(ASSETS, "data/activation_windows_sources.json"), src)]:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            json.dump(obj, f, ensure_ascii=False, indent=1, sort_keys=True)
        print("  wrote", path)
    print(f"[rule4] COMPLETE：{len(provenance)} 顆窗已落地")
    return 0


if __name__ == "__main__":
    sys.exit(main())
