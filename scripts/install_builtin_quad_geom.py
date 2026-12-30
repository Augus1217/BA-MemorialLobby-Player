#!/usr/bin/env python3
"""install_builtin_quad_geom.py — 把 Unity 內建 Quad（mesh #10210）的逐值幾何
併入 assets/data/mesh_geom.json（Landing-SPEC §5「內建 Quad quad」）。

來源（唯讀）：
  arona-invest/dig/quad_mesh.json（主線從 unity default resources 逐值挖出的：
  4 頂點 ±0.5、uv [0,0][1,0][0,1][1,1]、indices [0,3,1,3,0,2]、bounds ±0.5 err 0）。

背景：arona_workpage.json 的 fx（DSFX mesh 粒子）引用 meshes[].path='10210'
（Unity 內建資源 path_id 10210），app.js 的 meshGeometryFor（≈app.js:15091）在
MESH_GEOM 找不到鍵時回 null（無 fallback）→ 該顆退回 sprite 或不畫。
引擎既有 mesh_geom.json 64 鍵全部來自 BA-MemorialLobby-Assets/scripts/
extract_mesh_geom.py（從 mesh_aabb.json 定位的 bundle 抽取）；#10210 是 unity
default resources（APK 內建），不在任何 bundle 裡，所以該管線永遠抽不到 ——
以本腳本把 dig 逐值資料合併進來，既有 64 筆完全不動。

可重跑：冪等合併（同鍵內容相同就跳過）；--check 只驗證不寫入。
"""
import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = Path("/home/augus/.zcode/workspace/draft-19568de6-1585-4dd6-af44-d937e5561747/arona-invest/dig/quad_mesh.json")
OUT = ROOT / "assets" / "data" / "mesh_geom.json"


def load_out():
    if not OUT.exists():
        raise SystemExit(f"FAIL: 找不到 {OUT}（先跑 BA-MemorialLobby-Assets/scripts/extract_mesh_geom.py 產生基底）")
    return json.loads(OUT.read_text(encoding="utf-8"))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true", help="只驗證鍵存在且逐值相同，不寫入")
    args = ap.parse_args()

    if not SRC.exists():
        raise SystemExit(f"FAIL: 找不到來源 {SRC}")
    quad = json.loads(SRC.read_text(encoding="utf-8"))
    if "10210" not in quad:
        raise SystemExit("FAIL: quad_mesh.json 沒有 '10210' 鍵")
    entry = quad["10210"]

    # 逐值驗證（Landing-SPEC §5：4 頂點 ±0.5、uv [0,0][1,0][0,1][1,1]、indices [0,3,1,3,0,2]）
    assert entry["positions"] == [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]], entry["positions"]
    assert entry["uvs"] == [[0.0, 0.0], [1.0, 0.0], [0.0, 1.0], [1.0, 1.0]], entry["uvs"]
    assert entry["indices"] == [0, 3, 1, 3, 0, 2], entry["indices"]
    assert entry["name"] == "Quad", entry["name"]

    out = load_out()
    n_before = len(out)
    existing = out.get("10210")
    if existing == entry:
        print(f"[quad] '10210' 已存在且逐值相同（總鍵數 {n_before}）— 無需寫入")
        return 0
    if existing is not None and args.check:
        raise SystemExit("FAIL: '10210' 已存在但內容不同")
    if args.check:
        raise SystemExit(f"FAIL: mesh_geom.json 缺 '10210'（目前 {n_before} 鍵）")

    out["10210"] = entry
    OUT.write_text(json.dumps(out, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"[quad] 併入 '10210'（內建 Quad）：{n_before} → {len(out)} 鍵 → {OUT.relative_to(ROOT)}")
    print("PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
