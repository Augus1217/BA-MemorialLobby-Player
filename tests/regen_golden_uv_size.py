#!/usr/bin/env python3
"""regen_golden_uv_size.py — 重算 golden_uv_size.json 的 w/h 期望值（M11 紅局後）。

背景 / 來源（附手算依據）：
  * 2026-11-21 M11「遊戲真值斜率重 dump」：JP_Bundles_Unzipped 的 prefab typetree
    補回了 Unity AnimationCurve 的 inSlope/outSlope（證據見
    ~/BA-Agent-Output39/data/prep/slope_redump/read_slopes.out、patch.out）。
  * 引擎 mmcAt 現在對帶斜率的鍵走三次 Hermite（renderer/app.js:12884-12918，
    引用 native AnimationCurve::Evaluate@0x80cf2c），不再是線性內插。
  * 原 golden（BA-Agent-Output6/scripts/golden_uv_size.py，線性版 curve_at）是
    用斜率重 dump 前的舊資料算的：156/156 向量全數吻合舊線性資料；補斜率後
    24 個向量的 w/h 改變。这是「Hermite 修正後應變」，不是回歸。

做法：讀現有 golden（保留 26 系統選樣、所有 frame 與 t），只依目前
assets/data/lobby_particles.json 用 Hermite 重新計算每個向量的 w/h。
frame 不重算（156/156 仍吻合，已由 golden_uv_vectors_test.mjs 驗證）。

重跑：python3 tests/regen_golden_uv_size.py
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DUMP = os.path.join(ROOT, "assets", "data", "lobby_particles.json")
GOLDEN = os.path.join(ROOT, "assets", "data", "golden_uv_size.json")


def curve_at(keys, t, s):
    """chained Hermite with in/outSlope, mirroring mmcAt.curveAt (app.js:12888)."""
    k = keys or []
    if not k:
        return s
    if t <= k[0]["t"]:
        return k[0]["v"] * s
    for i in range(1, len(k)):
        if t <= k[i]["t"]:
            a, b = k[i - 1], k[i]
            dt = max(1e-6, b["t"] - a["t"])
            u = (t - a["t"]) / dt
            # Number(undefined)=NaN -> isFinite false -> 線性回退（與引擎一致）
            def finite_slope(key, name):
                v = key.get(name)
                return isinstance(v, (int, float)) and not isinstance(v, bool)
            as_ = a.get("outSlope"), b.get("inSlope")
            if finite_slope(a, "outSlope") and finite_slope(b, "inSlope"):
                u2 = u * u
                u3 = u2 * u
                h00 = 2 * u3 - 3 * u2 + 1
                h10 = u3 - 2 * u2 + u
                h01 = -2 * u3 + 3 * u2
                h11 = u3 - u2
                return (h00 * a["v"] + h10 * dt * as_[0]
                        + h01 * b["v"] + h11 * dt * as_[1]) * s
            return (a["v"] + (b["v"] - a["v"]) * u) * s
    return k[-1]["v"] * s


def mmc_at(mm, t, u):
    if not mm:
        return 1.0
    m = mm.get("mode")
    if m in ("scalar", "constant"):
        return mm.get("v", 1.0)
    if m == "two-constants":
        lo, hi = mm.get("min", 0.0), mm.get("max", 0.0)
        return lo + (hi - lo) * u
    if m == "curve":
        return curve_at(mm.get("keys", []), t, mm.get("mul", 1.0))
    if m == "two-curves":
        mn = curve_at(mm.get("min", []), t, 1.0)
        mx = curve_at(mm.get("max", []), t, 1.0)
        return (mn + (mx - mn) * u) * mm.get("mul", 1.0)
    return 1.0


def size_pair(d, t, u):
    sox = d.get("sizeOverLifetime")
    if isinstance(sox, list):
        x = mmc_at({"mode": "curve", "keys": sox}, t, u)
    else:
        x = mmc_at(sox, t, u) if sox else 1.0
    y = mmc_at(d["sizeOverLifetimeY"], t, u) if d.get("sizeOverLifetimeY") else x
    return x, y


def size_mul_of(s):
    mode = s.get("scalingMode")
    if mode == 1:
        return (s.get("selfScale") or 1) * 400.0
    if mode == 2:
        return 1.0
    return (s.get("fullNet") or 1) * (s.get("pxu") or 1)


def main():
    data = json.load(open(DUMP, encoding="utf-8"))
    golden = json.load(open(GOLDEN, encoding="utf-8"))
    M = golden["_meta"]
    changed = 0
    for g in golden["systems"]:
        syss = [s for s in data[g["lob"]].get("systems", []) if s.get("name") == g["sys"]]
        assert syss, (g["lob"], g["sys"], "找不到系統")
        # golden_uv_vectors_test.mjs 用 .find() 取第一個同名系統；這裡一致類比。
        sys = syss[0]
        mul = size_mul_of(sys)
        assert abs(mul - g["sizeMul"]) < 1e-3, (g["sys"], "sizeMul 改變，需人工覆核")
        base_x = mmc_at(sys.get("startSize"), 0.0, M["startSizeU"]) * mul
        base_y = (mmc_at(sys.get("startSizeY"), 0.0, M["startSizeU"]) * mul
                  if sys.get("size3D") else base_x)
        for v in g["vectors"]:
            sx, sy = size_pair(sys, v["t"], M["gradU"])
            w, h = round(base_x * sx, 4), round(base_y * sy, 4)
            if w != v["w"] or h != v["h"]:
                changed += 1
            v["w"], v["h"] = w, h
    golden["_meta"]["formula_M11"] = (
        "w/h 由 in/outSlope 的三次 Hermite 求值（M11 斜率重 dump 後）；"
        "來源 native AnimationCurve::Evaluate@0x80cf2c / renderer/app.js mmcAt:12884，"
        "重 dump 證據 ~/BA-Agent-Output39/data/prep/slope_redump/；"
        "重算工具 tests/regen_golden_uv_size.py。frame 不變（156/156）。"
    )
    json.dump(golden, open(GOLDEN, "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    print(f"updated {changed} vectors' w/h in {GOLDEN}")


if __name__ == "__main__":
    main()
