#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
工單 15 · T15／T3 共用 — 獨立 .atlas 解析器（Python，不依賴 runtime）。

逐行對照 TS TextureAtlas 構造函數（TextureAtlas.js:33-186）：
  Reader.readLine 語意（CRLF／LF／END）；readEntry 以 ':' 切、',' 分欄。
  page 欄位 size/format/filter/repeat/pma；region 欄位 xy/size/bounds/orig/offset/offsets/rotate/index/split。
  rotate: 'true'→90；'false'→0；否則 parseInt。
  UV：u=x/pw, v=y/ph；rotate==90 → u2=(x+h)/pw, v2=(y+w)/ph；否則 u2=(x+w)/pw, v2=(y+h)/ph。
  originalWidth/Height 缺＝size；offset 缺＝(0,0)。

用法：
    python3 atlas_parser.py <in.atlas> [out.json]
"""
import json
import sys

EOF = '\x00'


class AtlasReader:
    def __init__(self, text: str):
        self.text = text.replace('\r\n', '\n').replace('\r', '\n')
        self.pos = 0

    def read_line(self):
        if self.pos >= len(self.text):
            return None
        nl = self.text.find('\n', self.pos)
        if nl < 0:
            line = self.text[self.pos:] + EOF
            self.pos = len(self.text)
        else:
            line = self.text[self.pos:nl] + '\n'
            self.pos = nl + 1
        return line

    @staticmethod
    def read_entry(entry, line):
        """填充 entry[0..3]（key + 至多 3 值），回傳值個數（0=非欄位行）。"""
        if line is None or line == EOF:
            return 0
        colon = line.find(':')
        if colon < 0:
            entry[0] = None
            return 0
        key = line[:colon].strip()
        rest = line[colon + 1:]
        # split on ',' 至多 4 段
        parts = [p.strip() for p in rest.split(',')]
        entry[0] = key
        for i in range(4):
            entry[i + 1] = parts[i] if i < len(parts) else None
        return len(parts)


def parse_atlas(path: str):
    r = AtlasReader(open(path, encoding='utf-8-sig').read())
    entry = [None, None, None, None, None]
    page_fields = {'size', 'format', 'filter', 'repeat', 'pma'}
    region_fields = {'xy', 'size', 'bounds', 'offset', 'orig', 'offsets', 'rotate', 'index', 'split'}

    line = r.read_line()
    while line and not line.strip():
        line = r.read_line()
    # header entries（忽略）
    while True:
        if not line or not line.strip():
            break
        if r.read_entry(entry, line) == 0:
            break
        line = r.read_line()

    pages = []
    regions = []
    page = None
    while True:
        if line is None:
            break
        if not line.strip():
            page = None
            line = r.read_line()
            continue
        if page is None:
            name = line.strip()
            # page 行若含 ':' 表示是 header 殘留／region 名不可能含 ':'
            page = {'name': name, 'size': (0, 0), 'format': None, 'filter': ('linear', 'linear'),
                    'repeat': 'none', 'pma': False}
            pages.append(page)
            while True:
                line = r.read_line()
                cnt = r.read_entry(entry, line)
                if cnt == 0:
                    break
                k = entry[0]
                if k == 'size':
                    page['size'] = (int(entry[1]), int(entry[2]))
                elif k == 'format':
                    page['format'] = entry[1]
                elif k == 'filter':
                    page['filter'] = (entry[1], entry[2] if entry[2] else entry[1])
                elif k == 'repeat':
                    page['repeat'] = entry[1]
                elif k == 'pma':
                    page['pma'] = (entry[1] == 'true')
        else:
            region = {'name': line.rstrip('\n'), 'page': page['name']}
            deg = 0
            while True:
                line = r.read_line()
                cnt = r.read_entry(entry, line)
                if cnt == 0:
                    break
                k = entry[0]
                if k == 'xy':
                    region['x'] = int(entry[1]); region['y'] = int(entry[2])
                elif k == 'size':
                    region['width'] = int(entry[1]); region['height'] = int(entry[2])
                elif k == 'bounds':
                    region['x'] = int(entry[1]); region['y'] = int(entry[2])
                    region['width'] = int(entry[3]); region['height'] = int(entry[4])
                elif k == 'offset':
                    region['offsetX'] = int(entry[1]); region['offsetY'] = int(entry[2])
                elif k == 'orig':
                    region['originalWidth'] = int(entry[1]); region['originalHeight'] = int(entry[2])
                elif k == 'offsets':
                    region['offsetX'] = int(entry[1]); region['offsetY'] = int(entry[2])
                    region['originalWidth'] = int(entry[3]); region['originalHeight'] = int(entry[4])
                elif k == 'rotate':
                    v = entry[1]
                    deg = 90 if v == 'true' else (0 if v == 'false' else int(v))
                elif k == 'index':
                    region['index'] = int(entry[1])
                elif k == 'split':
                    region['split'] = [int(entry[i]) for i in (1, 2, 3, 4) if entry[i]]
            region['degrees'] = deg
            region.setdefault('x', 0); region.setdefault('y', 0)
            region.setdefault('width', 0); region.setdefault('height', 0)
            region.setdefault('offsetX', 0); region.setdefault('offsetY', 0)
            region.setdefault('index', -1)
            if not region.get('originalWidth') and not region.get('originalHeight'):
                region['originalWidth'] = region['width']
                region['originalHeight'] = region['height']
            pw, ph = page['size']
            x, y, w, h = region['x'], region['y'], region['width'], region['height']
            region['u'] = x / pw
            region['v'] = y / ph
            if deg == 90:
                region['u2'] = (x + h) / pw
                region['v2'] = (y + w) / ph
            else:
                region['u2'] = (x + w) / pw
                region['v2'] = (y + h) / ph
            region['page_size'] = list(page['size'])
            region['page_format'] = page['format']
            region['page_filter'] = list(page['filter'])
            region['page_repeat'] = page['repeat']
            region['page_pma'] = page['pma']
            regions.append(region)
    return {'file': path, 'pages': pages, 'regions': regions}


if __name__ == '__main__':
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(2)
    out = parse_atlas(sys.argv[1])
    if len(sys.argv) > 2:
        with open(sys.argv[2], 'w', encoding='utf-8') as f:
            json.dump(out, f, ensure_ascii=False)
        print(f'written {sys.argv[2]} pages={len(out["pages"])} regions={len(out["regions"])}')
    else:
        print(f'pages={len(out["pages"])} regions={len(out["regions"])}')
        for r in out['regions'][:5]:
            print(' ', r['name'], r['page'], (r['x'], r['y']), (r['width'], r['height']), 'rot', r['degrees'])
