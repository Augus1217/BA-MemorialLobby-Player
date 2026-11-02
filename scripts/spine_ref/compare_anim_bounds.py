#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""T1 對帳儀器：對每個本地廳，Python 獨立解析器 vs runtime（spine-core via node），
逐動畫比 (start, end, timeline_count)。這比「結構欄位相同」更嚴：
end 位址逐動畫一致 ⇒ 每一個 section 的讀取長度都對，不存在互相抵銷的漂移。

一次一廳（16 GiB 紀律），輸出 TSV 到 stdout。"""
import json
import os
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault('BA15_SILENT', '1')
import skel_parser as P  # noqa: E402

# 本檔位於 <repo>/scripts/spine_ref/ → repo 根往上兩層
PLAYER = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
LOBBIES_DIR = os.path.join(PLAYER, 'assets/spine')

JS_SNIPPET = r'''
const fs = require('fs');
const spine = require('%(core)s');
const orig = spine.SkeletonBinary.prototype.readAnimation;
const rows = [];
spine.SkeletonBinary.prototype.readAnimation = function(input, name, sd) {
  const at = input.index;
  const a = orig.call(this, input, name, sd);
  rows.push([name, at, input.index, a.timelines.length]);
  return a;
};
const { TextureAtlas, AtlasAttachmentLoader, SkeletonBinary } = spine;
const atlas = new TextureAtlas(fs.readFileSync('%(atlas)s', 'utf8'));
const bin = new SkeletonBinary(new AtlasAttachmentLoader(atlas));
try { bin.readSkeletonData(fs.readFileSync('%(skel)s')); } catch (e) { console.error('RT_ERR ' + e.message); }
console.log(JSON.stringify(rows));
'''


def py_bounds(skel_path):
    rows = []
    orig = P.parse_animation

    def wrapped(inp, skel, name, scale, sink=False):
        at = inp.idx
        r = orig(inp, skel, name, scale, sink=True)
        rows.append([name, at, inp.idx, r['timeline_count']])
        return {'name': name, 'duration': r['duration'], 'timeline_count': r['timeline_count'],
                'counts': r['counts'], 'timelines': []}
    P.parse_animation = wrapped
    try:
        P.parse_skel(skel_path, store_timelines=False)
    finally:
        P.parse_animation = orig
    return rows


def main():
    core = os.path.join(PLAYER, 'node_modules/@esotericsoftware/spine-core/dist')
    out = {}
    lobbies = sorted(d for d in os.listdir(LOBBIES_DIR) if os.path.isdir(os.path.join(LOBBIES_DIR, d)))
    only = sys.argv[1:] 
    for lob in lobbies:
        if only and lob not in only:
            continue
        skels = [f for f in os.listdir(os.path.join(LOBBIES_DIR, lob)) if f.endswith('.skel')]
        for sf in skels:
            skel_path = os.path.join(LOBBIES_DIR, lob, sf)
            atlas_name = sf[:-5] + '.atlas'
            atlas_path = os.path.join(LOBBIES_DIR, lob, atlas_name)
            if not os.path.exists(atlas_path):
                out[f'{lob}/{sf}'] = {'error': 'no atlas'}
                continue
            try:
                py = py_bounds(skel_path)
            except Exception as e:
                out[f'{lob}/{sf}'] = {'error': f'PY {type(e).__name__}: {e}'}
                continue
            js_src = JS_SNIPPET % {'core': core, 'atlas': atlas_path, 'skel': skel_path}
            try:
                proc = subprocess.run(['node', '-e', js_src], capture_output=True, text=True, timeout=180)
                rt = json.loads(proc.stdout.strip()) if proc.stdout.strip() else []
                if proc.returncode != 0 or not rt:
                    out[f'{lob}/{sf}'] = {'error': f'RT rc={proc.returncode} {proc.stderr[-200:]}'}
                    continue
            except Exception as e:
                out[f'{lob}/{sf}'] = {'error': f'RT run {type(e).__name__}: {e}'}
                continue
            py_map = {r[0]: r for r in py}
            mismatches = []
            for name, at, end, cnt in rt:
                if name not in py_map:
                    mismatches.append([name, 'missing in py'])
                    continue
                _, pat, pend, pcnt = py_map[name]
                if (pat, pend, pcnt) != (at, end, cnt):
                    mismatches.append([name, f'py=({pat},{pend},{pcnt}) rt=({at},{end},{cnt})'])
            py_names = set(r[0] for r in py)
            rt_names = set(r[0] for r in rt)
            extra = py_names - rt_names
            if extra:
                mismatches.append(['EXTRA_IN_PY', sorted(extra)[:5]])
            out[f'{lob}/{sf}'] = {
                'anims': len(rt), 'mismatch': len(mismatches),
                'first': mismatches[:3],
                'ok': not mismatches,
            }
            m = 'OK ' if not mismatches else 'MISMATCH '
            print(f'{m}{lob}/{sf}: {len(rt)} anims, {len(mismatches)} mismatch', flush=True)
            if mismatches:
                for x in mismatches[:5]:
                    print(f'    {x}', flush=True)
    # 產物不放 repo、不放 /tmp（tmpfs）：預設寫 ~/.cache/ba-probe/（可用 BA15_OUT 覆寫）
    out_path = os.environ.get('BA15_OUT', os.path.expanduser('~/.cache/ba-probe/spine_anim_bounds.json'))
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, 'w') as f:
        json.dump(out, f, indent=1)
    n_ok = sum(1 for v in out.values() if v.get('ok'))
    n_bad = sum(1 for v in out.values() if v.get('mismatch'))
    n_err = sum(1 for v in out.values() if v.get('error'))
    print(f'TOTAL: ok={n_ok} mismatch={n_bad} error={n_err}  (→ {out_path})')


if __name__ == '__main__':
    main()
