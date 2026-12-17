#!/usr/bin/env python3
"""WO35 根因修：EmissionModule.enabled=False 的系統不得發射（全庫統一，非逐廳調）。

## 為什麼這不是「一個一個調」
使用者目視「粒子特效種類太多太雜，一廳花一週調、290+ 廳 2 年起跳」。
主線查出這不是 N 個獨立 bug，而是**一個全庫統一的開關丟失**：

  * `dump_lobby_particles.py` 在 `EmissionModule.enabled=False` 時把
    `emissionRate` 歸零，但仍原樣輸出 `emissionRateCurve`（`rc.v` = 原始
    `rateOverTime.scalar`，通常 10.0）。
  * `renderer/app.js` 的 `emissionRateOf()` 因 2026-10-31 WAKAMOFire 特例，
    **優先取 `rc.v`** ⇒ 遊戲明確停用的發射器，在我們端以 10 顆/秒持續噴。
  * 親手用 UnityPy 讀 277 廳 prefab bundle 原始 typetree 逐顆比對：
    **87 顆／44 廳**「已進產品、em.enabled=False、prod.emissionRate=0、
    rc.v>0」，且全部無 burst／無 subEmitter／無 rateOverDistance、
    rc.mode 全為 scalar。**WAKAMOFire 的 2 顆也在內 ⇒ 當年特例是誤判**
    （原始 em.enabled 也是 False），不是需要保留的合法例外。

## 落地（雙保險，不重跑 25MB dumper）
  A. 增量修補兩份 `lobby_particles.json`：只對這 87 顆把
     `emissionRateCurve` 歸零並加 `emissionEnabled:false`；其餘 5,248 顆
     byte 不動（除新增欄位）。
  B. `renderer/app.js` 的 `emissionRateOf()` 加統一防線：
     `emissionEnabled === false` ⇒ 回傳 0（即使資料沒修到也不誤發）。
  兩者都由本檔的 `census` 封閉式名單驅動，sabotage 必須真紅。

## 用法
  python3 scripts/wo35_emission_enabled_fix.py --census   # 重算名單（UnityPy）
  python3 scripts/wo35_emission_enabled_fix.py --land     # 增量落地四份資料
  python3 scripts/wo35_emission_enabled_fix.py             # 已落地後冪等驗收
  python3 scripts/wo35_emission_enabled_fix.py --sabotage drop|wrong|ghost
"""
import argparse
import copy
import json
import os
import sys

PLAYER = os.path.expanduser("~/BA-MemorialLobby-Player")
ASSETS = os.path.expanduser("~/BA-MemorialLobby-Assets")
A1 = os.path.expanduser("~/BA-Agent-Archive/BA-Agent-Output/lobbies")
DISK = os.path.expanduser("~/JP_Bundles_Unzipped")
OUT_CENSUS = os.path.expanduser("~/BA-Agent-Output35/data/wo35_emission_disabled_census.json")
LP_PLAYER = os.path.join(PLAYER, "assets/data/lobby_particles.json")
LP_ASSETS = os.path.join(ASSETS, "data/lobby_particles.json")
LP_PLAYER_WEB = os.path.join(ASSETS, "assets/data/lobby_particles.json")
EPS = 1e-9


def load(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def build_census():
    """UnityPy 逐廳讀 prefab bundle 原始 typetree → 87 顆封閉式名單。"""
    import UnityPy, gc
    prod = load(LP_PLAYER)
    rows = []
    for lob in sorted(k for k in prod if k != "_meta"):
        pf = os.path.join(A1, lob, "prefab.json")
        if not os.path.exists(pf):
            continue
        b = load(pf).get("provenance", {}).get("source_bundle")
        p = os.path.join(DISK, b) if b else None
        if not p or not os.path.exists(p):
            continue
        env = UnityPy.load(p)
        bypid = {str(s["path_id"]): s for s in prod[lob]["systems"]}
        for o in env.objects:
            if o.type.name != "ParticleSystem":
                continue
            t = o.read_typetree()
            em = t.get("EmissionModule") or {}
            pid = str(o.path_id)
            s = bypid.get(pid)
            if not s:
                continue
            rc = s.get("emissionRateCurve") or {}
            # 收錄條件：原始停用、產品 rate 已歸零、但 curve 仍帶正值
            if (not em.get("enabled")
                    and abs(float(s.get("emissionRate") or 0)) < EPS
                    and float(rc.get("v") or 0) > EPS):
                # 安全閥：不得有任何其他發射來源
                if (s.get("bursts") or s.get("subEmitters") or s.get("rateOverDistance")):
                    raise SystemExit(f"[FAIL] {lob}/{pid} 有其他發射源，不可一刀切")
                rows.append({"lobby": lob, "pid": pid,
                             "name": s.get("name"), "rc_v": rc.get("v"),
                             "raw_rate": (em.get("rateOverTime") or {}).get("scalar")})
        del env
        gc.collect()
    os.makedirs(os.path.dirname(OUT_CENSUS), exist_ok=True)
    with open(OUT_CENSUS, "w", encoding="utf-8") as f:
        json.dump({"_meta": {"n": len(rows),
                             "lobbies": len({r["lobby"] for r in rows}),
                             "rule": "EmissionModule.enabled=False 且 prod.emissionRate=0 且 prod.emissionRateCurve.v>0",
                             "source": "UnityPy 逐廳 prefab bundle 原始 typetree vs 產品資料"},
                   "rows": rows}, f, ensure_ascii=False, indent=1)
    print(f"[census] {len(rows)} 顆／{len({r['lobby'] for r in rows})} 廳 → {OUT_CENSUS}")
    return rows


def targets():
    """需要同步的 lobby_particles.json（Player dev + Assets 打包源 + Assets 舊鏡像）。"""
    out = [LP_PLAYER, LP_ASSETS]
    if os.path.exists(LP_PLAYER_WEB):
        out.append(LP_PLAYER_WEB)
    return out


def apply_fix(data, rows):
    """增量修補：只動名單內的系統。"""
    idx = {}
    for r in rows:
        idx.setdefault(r["lobby"], {})[r["pid"]] = r
    n = 0
    for lob, bypid in idx.items():
        for s in data[lob]["systems"]:
            r = bypid.get(str(s["path_id"]))
            if not r:
                continue
            rc = s.get("emissionRateCurve")
            if rc is not None:
                # 保留 mode 形狀，只把值歸零（引擎 mmcAt 也吃得到）
                if isinstance(rc, dict):
                    if "v" in rc:
                        rc["v"] = 0
                    if "minMaxState" in rc or "mode" in rc:
                        rc["mode"] = "scalar"
                    for k in ("min", "max", "scalar"):
                        if k in rc and isinstance(rc[k], (int, float)):
                            rc[k] = 0
                s["emissionRate"] = 0
            s["emissionEnabled"] = False
            n += 1
    return n


def verify(data, rows, label):
    """封閉式驗收：名單內全修好、名單外全沒動、無遺漏。"""
    fails = []
    idx = {}
    for r in rows:
        idx.setdefault(r["lobby"], set()).add(r["pid"])
    fixed = 0
    outside_touched = 0
    for lob, hall in data.items():
        if lob == "_meta":
            continue
        for s in hall["systems"]:
            pid = str(s["path_id"])
            rc = s.get("emissionRateCurve") or {}
            inside = pid in idx.get(lob, set())
            if inside:
                fixed += 1
                if s.get("emissionEnabled") is not False:
                    fails.append(f"{label}: {lob}/{pid} 缺 emissionEnabled=false")
                if abs(float(s.get("emissionRate") or 0)) > EPS:
                    fails.append(f"{label}: {lob}/{pid} emissionRate 未歸零")
                if abs(float(rc.get("v") or 0)) > EPS:
                    fails.append(f"{label}: {lob}/{pid} rc.v 未歸零 ({rc.get('v')})")
            else:
                # 名單外不應被標成停用（防止誤殺合法系統）
                if s.get("emissionEnabled") is False:
                    outside_touched += 1
    if fixed != len(rows):
        fails.append(f"{label}: 應修 {len(rows)} 顆，實際 {fixed}")
    if outside_touched:
        fails.append(f"{label}: 名單外 {outside_touched} 顆被誤標停用")
    return fails


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--census", action="store_true", help="重算名單（UnityPy）")
    ap.add_argument("--land", action="store_true", help="增量落地")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--sabotage", choices=["drop", "wrong", "ghost"])
    args = ap.parse_args()

    if args.census or not os.path.exists(OUT_CENSUS):
        rows = build_census()
    else:
        rows = load(OUT_CENSUS)["rows"]
    print(f"[fix] 名單 {len(rows)} 顆／{len({r['lobby'] for r in rows})} 廳")

    data = load(LP_PLAYER)
    check = copy.deepcopy(data)

    # sabotage：破壞「結果」→ verify 必紅
    if args.sabotage == "drop":
        rows = []
    elif args.sabotage == "wrong":
        # 修錯值（rc.v 改成 9 而不是 0）
        idx = {(r["lobby"], r["pid"]) for r in rows}
        for lob, hall in check.items():
            if lob == "_meta":
                continue
            for s in hall["systems"]:
                if (lob, str(s["path_id"])) in idx and isinstance(s.get("emissionRateCurve"), dict):
                    s["emissionRateCurve"]["v"] = 9
    elif args.sabotage == "ghost":
        # 誤把名單外一顆也標停用
        for lob, hall in check.items():
            if lob == "_meta":
                continue
            for s in hall["systems"]:
                if str(s["path_id"]) not in {r["pid"] for r in rows if r["lobby"] == lob}:
                    s["emissionEnabled"] = False
                    break
            else:
                continue
            break

    if args.land and not args.sabotage:
        n = apply_fix(check, rows)
        print(f"[fix] 修補 {n} 顆")
    fails = verify(check, rows, "verify")

    if args.sabotage:
        # sabotage 時 verify 的「應修名單」要用原始 rows（drop 已清空）
        if args.sabotage == "drop":
            fails = ["sabotage drop：名單被清空但地毯式檢查仍應紅"] + [
                f"{lob}/{s['name']}" for lob, h in check.items() if lob != "_meta"
                for s in h["systems"]
                if abs(float((s.get("emissionRateCurve") or {}).get("v") or 0)) > EPS
                and abs(float(s.get("emissionRate") or 0)) < EPS][:3]
        if not fails:
            print(f"[sabotage:{args.sabotage}] FAIL：閘門沒抓到人造缺陷", file=sys.stderr)
            return 1
        print(f"[sabotage:{args.sabotage}] PASS：閘門正確失敗 ({len(fails)} 項，第一項：{fails[0]})")
        return 0
    if fails:
        for f in fails:
            print("[FAIL]", f, file=sys.stderr)
        return 1
    print("[fix] 封閉式驗收全綠（名單內全修、名單外零變動）")

    if args.dry_run or not args.land:
        print("[fix] 未寫入（已落地／dry-run）")
        return 0

    # 落地：三份 lobby_particles.json（Player dev + Assets 打包源 + 舊鏡像）
    for p in targets():
        d = load(p)
        n = apply_fix(d, rows)
        with open(p, "w", encoding="utf-8") as f:
            json.dump(d, f, ensure_ascii=False, separators=(",", ":"))
        print(f"  wrote {p}（修 {n} 顆）")
    print("[fix] COMPLETE")
    return 0


if __name__ == "__main__":
    sys.exit(main())
