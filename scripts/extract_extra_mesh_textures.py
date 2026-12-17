#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""抽出 extraMesh 缺的 3 張貼圖（maki Cloud_B1/B2、utaha WindowFX）。

出處：`lobby_extra_mesh.json` 的 `materials[].name` 已給貼圖資產名
（`FX_TEX_Maki_Cloud_Dust_03` / `_04` / `FX_TEX_UtahaBG`），但 `texture_available=false`
＝資產抽取時沒抽到。本檔只做「找到 + 存 PNG」這一件事。

有界：只掃 `*effect*textures*` 與 `*spinelobbies*textures*` 類 bundle，
一次一包 + gc，禁 /tmp。

用法：python3 -I scripts/extract_extra_mesh_textures.py
產物：assets/particles/common/<name>.png（與既有 extraMesh 貼圖同目錄）
"""
import gc
import io
import json
import os
import site
import sys

try:
    import UnityPy  # noqa: F401
except ImportError:
    _us = site.getusersitepackages()
    if _us and _us not in sys.path:
        sys.path.insert(0, _us)
        import UnityPy  # noqa: F401

PLAYER = os.path.expanduser('~/BA-MemorialLobby-Player')
EM = os.path.join(PLAYER, 'assets/data/lobby_extra_mesh.json')
DEST = os.path.join(PLAYER, 'assets/particles/common')
ROOT = os.path.expanduser('~/JP_Bundles_Unzipped')
CACHE = os.path.expanduser('~/.cache/ba-probe/wo32c')


def wanted():
    d = json.load(open(EM, encoding='utf-8'))
    out = {}
    for lobby, v in (d.get('lobbies') or {}).items():
        for r in (v.get('meshes') or []):
            for m in (r.get('materials') or []):
                if m.get('texture_available') or not m.get('name'):
                    continue
                out.setdefault(m['name'], []).append((lobby, r.get('go'), m.get('formula')))
    return out


def tex_bundles():
    """texture 類 bundle 清單（effect / spinelobbies / shaders 的 textures）。"""
    cp = os.path.join(CACHE, 'texture_bundles.txt')
    if os.path.isfile(cp):
        return [l.strip() for l in open(cp) if l.strip()]
    os.makedirs(CACHE, exist_ok=True)
    out = []
    for dirpath, _d, names in os.walk(ROOT):
        for n in names:
            ln = n.lower()
            if 'textures' not in ln:
                continue
            if ('effect' in ln) or ('spinelobbies' in ln) or ('particle' in ln) or ('fx' in ln):
                out.append(os.path.join(dirpath, n))
    open(cp, 'w').write('\n'.join(out))
    return out


def main():
    want = wanted()
    if not want:
        print('沒有缺的貼圖')
        return 0
    print(f'缺 {len(want)} 張：{sorted(want)}')
    bundles = tex_bundles()
    print(f'texture bundle {len(bundles)} 個（快取 {CACHE}）')
    got = {}
    for i, bp in enumerate(bundles):
        left = set(want) - set(got)
        if not left:
            break
        try:
            env = UnityPy.load(bp)
        except Exception as e:
            print(f'  skip {os.path.basename(bp)[:50]}: {e}')
            continue
        for o in env.objects:
            if o.type.name != 'Texture2D':
                continue
            try:
                d = o.read()
            except Exception:
                continue
            nm = d.m_Name
            if nm not in left:
                continue
            try:
                img = d.image
                os.makedirs(DEST, exist_ok=True)
                fp = os.path.join(DEST, nm + '.png')
                img.save(fp)
                got[nm] = dict(bundle=os.path.basename(bp), w=img.width, h=img.height, file=fp)
                print(f'  [{i+1}/{len(bundles)}] {nm} {img.width}×{img.height} -> {fp}')
            except Exception as e:
                print(f'  {nm}: 存檔失敗 {e}')
        del env
        gc.collect()

    res = {
        '_meta': {
            'what': 'extraMesh 缺的貼圖（WO32c 修①配套）',
            'n_want': len(want), 'n_got': len(got),
            'dest': DEST,
        },
        'want': {k: v for k, v in want.items()},
        'got': got,
        'MISSING': sorted(set(want) - set(got)),
    }
    out = os.path.join(PLAYER, 'docs', 'wo32_extra_mesh_textures.json')
    json.dump(res, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(f'\n抽到 {len(got)}/{len(want)}，缺 {res["MISSING"]}')
    print('out=', out)
    return 0


if __name__ == '__main__':
    sys.exit(main())
