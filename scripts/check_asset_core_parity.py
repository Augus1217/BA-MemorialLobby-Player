#!/usr/bin/env python3
"""check_asset_core_parity.py — 資產出貨鏈鏡像一致性檢查（lint 的一環）。

A. renderer/asset-core.js 與 main.js 共用函式逐字比對（正規化空白）。
B.（2026-11 工單 19 擴充）core 目錄的四面鏡像＋CI 抽取行一致性：
     Assets build_assets.py CORE_DIRS ↔ main.js packPaths('core')
     ↔ renderer/ba-web.js CORE_DIRS ↔ package.json build.files
     ↔ .github/workflows/build_desktop.yml 的 tar 抽取行
   契約＝本檔的 ASAR_PLAN（逐目錄宣告 asar pattern / CI 必抽）。
   任一鏡像與契約漂移即 exit 1——spine_noise 靜默缺圖事故（正式版 404、
   initSpineNoise 只 console.warn）的回歸閘門。

用法：python3 scripts/check_asset_core_parity.py [--quiet] [--debug]
環境變數 BA_ASSETS_ROOT：Assets repo 根目錄（預設 ~/BA-MemorialLobby-Assets；
找不到該檔時跳過 R1 的 Assets 側，僅比 Player 內部鏡像，CI 適用）。
"""
import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FUNCS = ["voiceLangKeep", "audioPackFor", "selectPacks", "lobbyCoreName", "bgmForLobbyDir"]

# 出貨契約（2026-11-04 實態；改任何一鏡像都要同步改這裡，lint 會抓不一致）：
#   asar: package.json build.files 該目錄的 pattern（None＝刻意不打進 asar）
#   ci_fetch: CI 每個 download step 的 tar 抽取行都要帶這個目錄
ASAR_PLAN = {
    "students":    {"asar": None, "ci_fetch": False},
    "ui":          {"asar": "assets/ui/**", "ci_fetch": True},
    "loading":     {"asar": "assets/loading/**", "ci_fetch": True},
    "fonts":       {"asar": None, "ci_fetch": False},
    "voice_title": {"asar": None, "ci_fetch": False},
    "clickfx":     {"asar": "assets/clickfx/FX_TEX_*.png", "ci_fetch": True},
    # particles：27MB 共用貼圖，但**首屏不需要**（任何大廳都要先有 lobby 包才有
    # spine 可畫），而 core 包必載、執行期一定在 userData/assets ⇒ asar 內那份是
    # 重複的 27MB。2026-11-04 審計裁定不進 asar：原本 build.files 有、CI 從不抽，
    # 同一份契約在打包機與 CI 上是兩種事實（打包版多 27MB、CI 版沒有）。要改回
    # asar 請連 CI 的 tar 抽取行一起改（R4 會抓）。
    "particles":   {"asar": None, "ci_fetch": False},
    "spine_noise": {"asar": "assets/spine_noise/**", "ci_fetch": True},
    # sfx：大廳 SFX（lobby_sfx_manifest 565 顆 .ogg，約 12MB）。首屏不需要、core 包
    # 必載 ⇒ 與 particles 同理不進 asar（2026-12-21：以前 extract_lobby_sfx.py 只寫
    # Player 本地 assets/sfx，從沒進任何 pack；改由 Assets manual/sfx → core）。
    "sfx":         {"asar": None, "ci_fetch": False},
}


def _mask(src: str) -> str:
    """等長遮罩：字串字面量與註解內容換成空白，其餘原樣。

    掃描結構（括號/大括號）必須用遮罩，否則參數解構或字串裡的括號會讓
    配對跑掉——舊版直接 index('{') 會把 selectPacks 的參數解構
    `{ voice, audioFmt, packages }` 誤判成函式本體，比對等於沒比。
    """
    out = list(src)
    i, n = 0, len(src)
    while i < n:
        ch = src[i]
        if ch == "/" and i + 1 < n and src[i + 1] == "/":
            j = src.find("\n", i)
            j = n if j < 0 else j
            for k in range(i, j):
                if out[k] != "\n":
                    out[k] = " "
            i = j
        elif ch == "/" and i + 1 < n and src[i + 1] == "*":
            j = src.find("*/", i + 2)
            j = n if j < 0 else j + 2
            for k in range(i, j):
                if out[k] != "\n":
                    out[k] = " "
            i = j
        elif ch in "\"'`":
            j = i + 1
            while j < n and src[j] != ch:
                j += 2 if src[j] == "\\" else 1
            j = min(j, n - 1)
            for k in range(i, j + 1):
                if out[k] != "\n":
                    out[k] = " "
            i = j + 1
        else:
            i += 1
    return "".join(out)


def _normalize(body: str) -> str:
    """壓掉字串字面量之外的所有空白，字串內容逐字保留。"""
    out, i, n = [], 0, len(body)
    while i < n:
        ch = body[i]
        if ch in "\"'`":
            j = i + 1
            while j < n and body[j] != ch:
                j += 2 if body[j] == "\\" else 1
            out.append(body[i:j + 1])
            i = j + 1
        elif ch.isspace():
            i += 1
        else:
            out.append(ch)
            i += 1
    return "".join(out)


def extract(path: Path, name: str) -> str:
    src = path.read_text(encoding="utf-8")
    mask = _mask(src)
    m = re.search(r"function\s+" + re.escape(name) + r"\s*\(", mask)
    if not m:
        raise SystemExit(f"::error::{path.name} 找不到 function {name}")
    # ① 先跳過參數列：從 '(' 配對到對應的 ')'
    i = m.end() - 1
    depth = 0
    j = i
    while j < len(mask):
        c = mask[j]
        if c == "(":
            depth += 1
        elif c == ")":
            depth -= 1
            if depth == 0:
                break
        j += 1
    else:
        raise SystemExit(f"::error::{path.name}:{name} 參數列括號不平衡")
    # ② 參數列之後的第一個 '{' 才是函式本體
    start = mask.find("{", j)
    if start < 0:
        raise SystemExit(f"::error::{path.name}:{name} 找不到函式本體")
    depth = 0
    for k in range(start, len(mask)):
        if mask[k] == "{":
            depth += 1
        elif mask[k] == "}":
            depth -= 1
            if depth == 0:
                return _normalize(src[start:k + 1])
    raise SystemExit(f"::error::{path.name}:{name} 大括號不平衡")


# ---------------------------------------------------------------------------
# B. core 目錄四面鏡像（工單 19 T14）
# ---------------------------------------------------------------------------

def _quoted(src: str, start: int, open_ch: str, close_ch: str) -> str:
    """從 start 處的 open_ch 配對到對應 close_ch，回傳原文（含两端）。"""
    depth = 0
    for k in range(start, len(src)):
        if src[k] == open_ch:
            depth += 1
        elif src[k] == close_ch:
            depth -= 1
            if depth == 0:
                return src[start:k + 1]
    raise SystemExit("::error::鏡像解析：括號不平衡")


def _strings(text: str) -> list:
    return re.findall(r"['\"]([^'\"]*)['\"]", text)


def core_dirs_assets() -> set:
    """Assets build_assets.py 的 CORE_DIRS tuple（找不到檔案回 None）。"""
    root = Path(os.environ.get("BA_ASSETS_ROOT",
                               str(Path.home() / "BA-MemorialLobby-Assets")))
    p = root / "scripts" / "build_assets.py"
    if not p.is_file():
        return None
    src = p.read_text(encoding="utf-8")
    m = re.search(r"^CORE_DIRS\s*=\s*\(", src, re.M)
    if not m:
        raise SystemExit(f"::error::{p} 找不到 CORE_DIRS 宣告")
    return set(_strings(_quoted(src, m.end() - 1, "(", ")")))


def core_dirs_main() -> set:
    """main.js packPaths('core') 的目錄陣列。"""
    src = (ROOT / "main.js").read_text(encoding="utf-8")
    m = re.search(r"key\s*===\s*'core'[^;]*?\[", src)
    if not m:
        raise SystemExit("::error::main.js 找不到 packPaths('core') 陣列")
    return set(_strings(_quoted(src, src.index("[", m.end() - 1), "[", "]")))


def core_dirs_baweb() -> set:
    """renderer/ba-web.js 的 CORE_DIRS（'dir/' 形式，去尾斜號）。"""
    src = (ROOT / "renderer" / "ba-web.js").read_text(encoding="utf-8")
    m = re.search(r"const CORE_DIRS\s*=\s*\[", src)
    if not m:
        raise SystemExit("::error::ba-web.js 找不到 CORE_DIRS")
    got = _strings(_quoted(src, m.end() - 1, "[", "]"))
    return {s.rstrip("/") for s in got}


def build_files_patterns() -> dict:
    """package.json build.files 中 'assets/<dir>/...' pattern，回 {dir: [pattern…]}。"""
    cfg = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
    out = {}
    for f in cfg.get("build", {}).get("files", []):
        m = re.match(r"^assets/([^/]+)/", f)
        if m:
            out.setdefault(m.group(1), []).append(f)
    return out


def ci_extract_dirs() -> list:
    """build_desktop.yml 每個 download step 的 tar 抽取目錄集合。

    回 [(step序號, {dir…}), …]；檔案不存在回 None。
    """
    p = ROOT / ".github" / "workflows" / "build_desktop.yml"
    if not p.is_file():
        return None
    lines = p.read_text(encoding="utf-8").splitlines()
    steps, cur = [], None
    for l in lines:
        if "Download game assets from Worker" in l:
            cur = set()
            steps.append(cur)
        elif cur is not None and re.match(r"^\s*- name:", l):
            cur = None  # 進入下一個 step
        elif cur is not None and re.search(r"tar xzf \S+ -C \.", l):
            cur |= {tok.split("/", 1)[1] for tok in l.split()
                    if tok.startswith("assets/")}
    return [(i + 1, s) for i, s in enumerate(steps)]


def check_core_mirrors(quiet: bool, debug: bool) -> int:
    bad = 0
    errs = []

    def err(msg):
        nonlocal bad
        bad += 1
        errs.append(msg)

    m_dirs = core_dirs_main()
    b_dirs = core_dirs_baweb()
    a_dirs = core_dirs_assets()

    # R1：Assets ↔ main.js ↔ ba-web.js 精確相等（Assets 缺席時降為兩方）
    if a_dirs is not None and a_dirs != m_dirs:
        err(f"R1 鏡像漂移：Assets CORE_DIRS {sorted(a_dirs)} ≠ "
            f"main.js packPaths('core') {sorted(m_dirs)}"
            f"（缺 {sorted(a_dirs - m_dirs)}／多 {sorted(m_dirs - a_dirs)}）")
    if m_dirs != b_dirs:
        err(f"R1 鏡像漂移：main.js {sorted(m_dirs)} ≠ ba-web.js {sorted(b_dirs)}"
            f"（缺 {sorted(m_dirs - b_dirs)}／多 {sorted(b_dirs - m_dirs)}）")

    # R2：契約表與 core 集合互為等集（新目錄未宣告 asar/CI 決策 → 紅）
    plan = set(ASAR_PLAN)
    if plan != m_dirs:
        err(f"R2 契約漂移：ASAR_PLAN {sorted(plan)} ≠ core 鏡像 {sorted(m_dirs)}"
            f"（未宣告 {sorted(m_dirs - plan)}／不存在於 core {sorted(plan - m_dirs)}）")

    # R3：asar pattern 雙向對 build.files
    files = build_files_patterns()
    for d, spec in sorted(ASAR_PLAN.items()):
        want = spec["asar"]
        have = files.get(d, [])
        if want is None:
            if have:
                err(f"R3 漂移：build.files 有 {sorted(have)}，但契約宣告 {d} 不入 asar"
                    "（要入 asar 請同步更新 ASAR_PLAN）")
        elif want not in have:
            err(f"R3 漂移：{d} 宣告 asar pattern '{want}'，但 package.json "
                f"build.files 沒有它（現有：{sorted(have) or '無'}）"
                "→ 打包版 app://assets/ 會靜默 404")
    for d in files:
        if d not in plan:
            err(f"R3 反向漂移：build.files 出現 assets/{d}/ 但 {d} 不在 core 契約內")

    # R4：ci_fetch=True 的目錄要出現在每個 download step 的 tar 抽取行
    steps = ci_extract_dirs()
    if steps is None:
        if not quiet:
            print("[parity] CI yml 不存在，跳過 R4")
    else:
        need = {d for d, s in ASAR_PLAN.items() if s["ci_fetch"]}
        for i, s in steps:
            miss = need - s
            if miss:
                err(f"R4 漂移：build_desktop.yml download step #{i} 的 tar 抽取行"
                    f"少了 {sorted(miss)}（契約 ci_fetch）")

    if debug:
        print(f"[parity] core 鏡像：assets={a_dirs and sorted(a_dirs)} "
              f"main={sorted(m_dirs)} ba-web={sorted(b_dirs)}")
        print(f"[parity] build.files dirs={sorted(files)} ci steps="
              f"{[(i, sorted(s)) for i, s in (steps or [])]}")
    for e in errs:
        print("::error::" + e)
    if not bad and not quiet:
        side = "四面鏡像（Assets/main/ba-web/build.files）＋CI 抽取行" if a_dirs else \
               "三面鏡像（main/ba-web/build.files，Assets 缺席）＋CI 抽取行"
        print(f"[parity] core 出貨一致性：OK（{side}，{len(m_dirs)} 目錄）")
    return bad


def main() -> int:
    quiet = "--quiet" in sys.argv
    debug = "--debug" in sys.argv
    core = ROOT / "renderer" / "asset-core.js"
    main = ROOT / "main.js"
    bad = 0
    for name in FUNCS:
        a, b = extract(core, name), extract(main, name)
        if debug:
            print(f"[parity] {name}: core {len(a)} 字元 / main {len(b)} 字元")
        if a != b:
            print(f"::error::parity 破裂：{name} 在 asset-core.js 與 main.js 不一致（改一邊必須改另一邊）")
            bad += 1
        elif not quiet:
            print(f"[parity] {name}: OK")
    bad += check_core_mirrors(quiet, debug)
    if not bad and not quiet:
        print("[parity] asset-core.js ↔ main.js 一致")
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
