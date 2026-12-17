#!/usr/bin/env python3
"""T07 — 在場集合逐項對照（T04 應在場 vs 探針實際）＋sabotage 真紅驗證。

用法：
  python3 tests/wo35_presence_probe.py <probe_json> [--sabotage]
probe_json = wo35_presence_probe_main.js 的輸出。
比對規則：
  expected(t, pid)：由 T04 列（go 鏈/intro/actWin/toggle/psr/poa）以 exact t 重算。
  actual(t, pid)：探針 __baPresenceAt(t) 是否含該 pid。
  match / extra（實際有、應該沒有＝gate 缺陷候選）／
  missing-real（應該有且 inWin 也應該 true，但實際沒有）／
  missing-lag（應該有、實際沒有，但 ref 顯示 live=0 因發射延遲未到——計時器工件）。
sabotage 模式：sabotaged 系統在 t=1e9 必須變成 extra（紅）；否則＝假閘門，exit 1。
"""
import json, sys, os, collections

INF = 1e9

def akey(actWin):
    return json.dumps([[round(float(x), 3) for x in w] for w in (actWin or [])])

def covered(wins, t):
    for a, b in (wins or []):
        if t >= a and (b >= 1e9 or t < b):
            return True
    return False

def expected_present(row, t, intro_end):
    if row.get("psrEnabled") is False:
        return False, "psr-off"
    wins = row.get("actWin")
    if wins:
        return covered(wins, t), "actWin"
    if row.get("toggleWin"):
        return True, "toggle-conditional"
    gated = (row.get("goActive") is False) or (row.get("ancInactive") is True)
    if gated:
        if row.get("intro") and t <= intro_end:
            return True, "intro-fallback"
        return False, "inactive-no-window"
    if row.get("playOnAwake") is False:
        return False, "playOnAwake-false"
    return True, "chain-active"

def main():
    probe_path = sys.argv[1]
    sab_mode = "--sabotage" in sys.argv
    pres = json.load(open(os.path.expanduser(
        "~/BA-Agent-Output35/data/presence_by_time_277.json")))
    probe = json.load(open(probe_path))
    res = {"lobbies": {}, "sabotage": probe.get("sabotage")}
    total = collections.Counter()
    exit_code = 0
    for run in probe["results"]:
        if "err" in run:
            res["lobbies"][run.get("urlKey", "?")] = {"error": run["err"]}
            exit_code = 1
            continue
        lobby = run["dataKey"]
        hall = pres["halls"].get(lobby)
        if not hall:
            res["lobbies"][lobby] = {"error": "T04 無此廳"}
            exit_code = 1
            continue
        rows = {s["pid"]: s for s in hall["systems"]}
        # ref 以 (name, actWin) 為鍵——同名系統（Hanako 雙 Star_01）靠 actWin 區分；
        # 同名同窗者取 max(live)（lag 判定只看有沒有生過，不需要精確身分）。
        ref = {}
        for ph in run.get("phases", [run]):
            for r in (ph.get("ref") or []):
                k = (r["name"], akey(r.get("actWin")))
                ref[k] = max(ref.get(k, 0), r.get("live") or 0)
        ie = run["phases"][0]["intro_end"] if run.get("phases") else run["intro_end"]
        lr = {"intro_end": ie, "samples": {}}
        # 跨階段聯集：actual(t,pid) = 任一 phase 的取樣含該 pid
        per_t = {}
        for ph in run.get("phases", [run]):
            for tk, arr in ph["samples"].items():
                per_t.setdefault(tk, []).append(arr)
        for tk, arrs in per_t.items():
            t = float(tk)
            actual = set()
            errs = []
            for arr in arrs:
                if isinstance(arr, dict):
                    errs.append(arr.get("err"))
                else:
                    actual |= {str(r["pid"]) for r in arr}
            if errs and not actual:
                lr["samples"][tk] = {"error": errs[0]}
                exit_code = 1
                continue
            cats = collections.Counter()
            rows_out = []
            for pid, row in rows.items():
                exp, why = expected_present(row, t, ie)
                act = pid in actual
                if exp and act:
                    cat = "match"
                elif act and not exp:
                    cat = "extra"
                elif exp and not act:
                    live0 = ref.get((row["name"], akey(row.get("actWin"))))
                    cat = "missing-lag" if live0 == 0 else "missing-real"
                else:
                    cat = "match-absent"
                cats[cat] += 1
                if cat in ("extra", "missing-real", "missing-lag"):
                    rows_out.append({"pid": pid, "name": row["name"], "cat": cat,
                                     "expected": exp, "why": why,
                                     "live": ref.get((row["name"], akey(row.get("actWin"))))})
            lr["samples"][tk] = {"counts": dict(cats), "rows": rows_out}
            total.update(cats)
        res["lobbies"][lobby] = lr
    # sabotage 驗證
    sab_ok = None
    if sab_mode:
        sab = probe.get("sabotage") or {}
        if sab.get("err"):
            sab_ok = False
            res["sabotage_verdict"] = f"sabotage 執行失敗：{sab['err']}"
        else:
            name = sab.get("name")
            before = sab.get("atIdle_before") or []
            after = sab.get("atIdle") or []
            mode = sab.get("mode", "extend")
            d_before, d_after = before.count(name), after.count(name)
            if mode == "extend":
                # 改成 [0,1e9] ⇒ t=1e9 該系統應「多出一份」（同名 FX 副本不算）
                sab_ok = d_after == d_before + 1
            else:
                # 改成 [0,0]（無窗常駐系統）⇒ t=1e9 應「少一份」
                sab_ok = d_after == d_before - 1
            res["sabotage_verdict"] = (
                f"sabotage mode={mode} name={name} before={d_before} after={d_after} "
                f"actWin→{sab.get('actWin')}（{'真紅 ✓' if sab_ok else '沒紅＝假閘門 ✗'}）")
        if not sab_ok:
            exit_code = 1
    res["totals"] = dict(total)
    out_path = os.path.expanduser("~/BA-Agent-Output35/data/t07_presence_check.json")
    json.dump(res, open(out_path, "w"), ensure_ascii=False, indent=1)
    print(json.dumps(res["totals"], ensure_ascii=False))
    if sab_mode:
        print(res["sabotage_verdict"])
    for L, lr in res["lobbies"].items():
        if isinstance(lr, dict) and "samples" in lr:
            for tk, sm in lr["samples"].items():
                if "counts" in sm and (sm["counts"].get("extra") or sm["counts"].get("missing-real")):
                    print(f"{L} t={tk}: extra={sm['counts'].get('extra',0)} "
                          f"missing-real={sm['counts'].get('missing-real',0)} "
                          f"missing-lag={sm['counts'].get('missing-lag',0)}")
    print("→", out_path, "exit", exit_code)
    sys.exit(exit_code)

if __name__ == "__main__":
    main()
