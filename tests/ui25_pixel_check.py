#!/usr/bin/env python3
# UI 2.5 像素層回歸探針（2026-12-19）
# ui20_probe_main.js 的幾何斷言量的是 DOM 外框矩形；這支補的是「畫出來的像素」：
# 標題／✕ 的墨框、黃底線、面板底部陰影帶的顏色、幾何裝飾的方向與位置、斜切按鈕的中線寬度。
# 期望值全部來自遊戲實玩截圖的實測（GAME_UI_SPEC.md §4、§7.1，1920×1040），寫死在這裡當常數，
# 所以這支不需要任何遊戲素材即可重跑。
#
# 用法：python3 -I tests/ui25_pixel_check.py --picker <05_sidebar.png> --notify <07b_notify.png> --export <04_export.png> --info <06_info.png> --hud <01_hud.png> --hud-hidden <01b_hud_manual.png> --settings <02_settings_main.png> --rank <03b_rank.png> --nl <11_nowloading.png>
#       （只在 1920×1040 成立；其他尺寸印 SKIP、exit 0）
# exit：0 全過／1 有 FAIL／3 少 Pillow 或讀不到檔
# 只讀截圖像素，不寫檔、不上傳。
import sys

# 每一項：(名稱, 檢查種類, 範圍或座標, 期望值, 容許誤差)。墨框類期望值＝(x0 或中心x, 中心y 或 y0, 寬, 高)
PICKER = [   # 值日生彈窗；遊戲截圖 S01 021_popup_measure.png
    ('panel_top', 'col_top', 700, 80, 2),                 # 面板亮區上緣
    ('panel_bottom', 'col_bottom', 700, 945, 2),          # 本體下緣（之後是陰影帶）
    ('shadow_dark', 'max_chan', (700, 950), 90, None),    # 陰影帶必須是深色；曾經被白底蓋成淺灰
    ('title_ink', 'bbox', (780, 90, 1050, 160), (811, 125, 233, 44), 4),     # 標題墨框（不含 ? 鈕）
    ('help_btn', 'bbox', (1052, 92, 1122, 158), (1058, 125, 52, 51), 3),     # ? 鈕
    ('close_ink', 'bbox', (1405, 90, 1490, 160), (1428, 122, 39, 39), 3),    # ✕ 墨框；曾經只有 27px
    ('yellow_line', 'bbox_top', (700, 140, 1250, 175), (808, 158, 238, 6), 3),   # 黃底線
    ('count_label', 'bbox_x', (436, 175, 720, 245), (457, 207.5), 4),         # 「選擇中」左緣、中心 y
    ('funnel_block', 'span', (1000, 205, 1200), (1084, 1131), 4),            # 藍色漏斗塊在中線的左右緣
    ('cancel_mid', 'span', (560, 840, 960), (603, 935), 5),                  # 取消鈕在中線的左右緣（右界切在兩鈕之間，避開右下的淡藍裝飾）
    ('deco_tl', 'blue_min', (450, 110), 8, None),        # 左上幾何裝飾的藍色程度 b−r ≥ 8；曾經鏡像錯邊
    ('deco_tl_end', 'blue_max', (760, 110), 6, None),    # 標題帶右半要乾淨：b−r ≤ 6
    ('deco_br', 'blue_min', (1420, 880), 10, None),      # 右下幾何裝飾：b−r ≥ 10；曾經畫在左邊
    ('deco_br_plain', 'blue_max', (1000, 900), 6, None),  # 兩顆鈕下方的中間不該有裝飾：b−r ≤ 6（貼圖尾巴曾經拖到這）
    ('band_rgb', 'rgb', (1200, 95), (247, 250, 251), 3), # 標題帶底色 #f7fafb（規格的 #f3f7fa 是裝飾淡出段）
    ('footer_rgb', 'rgb', (470, 760), (247, 247, 246), 3),
]
NOTIFY = [   # 通知框；遊戲截圖 S07 032_024_exit_confirm_png.png。外框照置中做、比該截圖高 3.5px，y 值都放寬
    ('panel_top', 'col_top', 700, 181, 5),
    ('panel_h', 'col_h', 700, 666, 3),
    ('shadow_dark', 'col_min', (700, 845, 863), 70, None),   # 該段直向最暗像素的最亮通道 < 70
    ('title_ink', 'bbox', (880, 190, 1040, 256), (915, 223, 86, 42), 4),
    ('yellow_line', 'bbox_top', (860, 250, 1060, 274), (908, 257, 100, 7), (4, 5, 6, 3)),
    ('close_ink', 'bbox', (1295, 195, 1372, 262), (1310, 224, 38, 38), (3, 5, 2, 2)),
    ('body_ink', 'bbox_w', (700, 435, 1220, 528), (954, 187, 38), (4, 8, 4)),   # 本文「是否結束？」中心 x、寬、高
    ('cancel_btn', 'bbox_wh', (560, 660, 960, 820), (364, 104), (10, 5)),
    ('ok_btn', 'bbox_wh', (960, 660, 1340, 820), (361, 104), (10, 5)),
    ('deco_tl', 'blue_min', (560, 193), 8, None),
    ('band_rgb', 'rgb', (1200, 191), (240, 243, 244), 3),  # 通知框標題帶 #f0f3f4（y 已扣 3.5px 置中差）
    ('body_rgb', 'rgb', (700, 346), (240, 240, 239), 3),   # 本體 #f0f0ef；Player 原本墊純白
    ('body_rgb2', 'rgb', (1100, 346), (240, 240, 239), 3),
]


EXPORT = [   # 匯出面板（UI 2.5c）；期望值＝遊戲「選項」視窗 S07 024/025 的實測換算（1920×1040，1 單位＝0.64865px）
    ('band_rgb', 'rgb', (1200, 60), (240, 243, 244), 3),      # 標題帶 #f0f3f4（選項視窗實測）
    ('body_rgb', 'rgb', (960, 845), (240, 240, 239), 3),      # 本體 #f0f0ef
    ('card_rgb', 'rgb', (1500, 220), (255, 255, 255), 3),     # 白卡
    ('gap_rgb', 'rgb', (900, 272), (238, 238, 237), 4),       # 卡間 #eeeeed（實測 237,237,236）
    ('shadow_dark', 'max_chan', (960, 985), 90, None),        # 底部陰影帶
    ('title_ink', 'bbox', (820, 50, 1100, 125), (874, 85.5, 174, 43), 6),   # 標題墨框（4 字；遊戲 2 字 88×42、墨心距頂 64.8u＝42px ⇒ 85.5）
    ('yellow_line', 'bbox_top', (800, 110, 1120, 145), (867, 120, 186, 6), (6, 4, 8, 3)),
    ('close_ink', 'bbox', (1540, 50, 1630, 120), (1566, 82.5, 39, 39), 4),  # ✕（遊戲 (1568,180,39,39)）
    ('deco_br', 'blue_min', (1600, 900), 10, None),           # 右下幾何裝飾
    ('deco_plain', 'blue_max', (500, 845), 6, None),          # 兩鈕之間不該有裝飾
    ('fps_thumb_dy', 'slider_dy', (860, 515, 940, 575), 0, 1.5),    # FPS 藍點中心 vs 軌道中心 y 差（2026-12-20 修：原本 −4.5px 偏上）
    ('fps_thumb_wh', 'blue_wh', (860, 515, 940, 575), (26, 26), 4), # 藍點 40u（radio_on 60u 的 41/60；原本 18px）
    ('fps_cap_h', 'cap_h', (1350, 510, 1415, 580), 35, 3),          # 右端蓋 54u＝35px（原本 49u＝31px）
]


INFO = [   # 角色資訊面板（UI 2.5d）；期望值＝遊戲「學生介紹」彈窗 S05 053 實測（1920×1040，1 單位＝0.64865px）
    ('band_rgb', 'rgb', (1200, 80), (247, 250, 251), 3),      # 標題帶 #f7fafb（學生介紹實測）
    ('body_rgb', 'rgb', (1500, 560), (247, 247, 246), 3),     # 本體 #f7f7f6
    ('card_rgb', 'rgb', (1300, 300), (248, 252, 255), 3),     # 右白卡 #f8fcff（學生介紹右卡實測）
    ('band_blue', 'rgb', (600, 400), (45, 76, 114), 5),       # 基本情報藍帶 #2d4c72
    ('line_rgb', 'rgb', (700, 820), (255, 255, 255), 3),      # 台詞列白底
    ('line_bar', 'rgb', (318, 830), (92, 210, 255), 10),      # 台詞列左藍條 #5cd3ff
    ('title_ink', 'bbox', (820, 60, 1120, 125), (873, 92.5, 174, 43), 6),
    ('yellow_line', 'bbox_top', (800, 115, 1120, 145), (864, 127, 191, 6), (6, 4, 8, 3)),
    ('close_ink', 'bbox', (1575, 70, 1632, 116), (1588, 92.5, 39, 39), 4),   # 留在標題帶白底內（避開 1634 外側／右上圓角外露出的 HUD 膠囊與第二列）
    ('deco_br', 'blue_min', (1620, 700), 10, None),
    ('deco_plain', 'blue_max', (1620, 300), 6, None),
]


P15_HUD = [   # HUD ⤡ 鈕（UI 2.5e）；期望值＝遊戲 S03 042_A11_check 實測 (1796,114,94,58) #e6e8e7
    ('hide_btn', 'bbox_top', (1780, 95, 1920, 185), (1796, 114, 94, 58), 6),   # 左界 1780 避開左側同色斜切鈕（1/2 或專注，右緣 ≤1771）、下界 185 避開底下雜訊
    ('hide_rgb', 'rgb', (1815, 120), (230, 232, 231), 4),
]
P15_RESTORE = [   # 還原小鈕；遊戲 S03 012_A8_restore4 實測 (1790,26,100,56) #f3f4f4
    ('restore_btn', 'bbox_top', (1760, 5, 1920, 110), (1790, 26, 100, 56), 6),
    ('restore_rgb', 'rgb', (1810, 40), (243, 244, 244), 4),
]


SETTINGS = [   # 設定面板（UI 2.5g）；期望值＝遊戲「選項」視窗 S07 006/024/025 實測（1920×1040）
    ('band_rgb', 'rgb', (1200, 200), (240, 243, 244), 3),      # 標題帶 #f0f3f4
    ('tabs_rgb', 'rgb', (400, 800), (198, 233, 255), 4),       # 左分頁欄 #c6e9ff
    ('tab_on_rgb', 'rgb', (400, 300), (255, 255, 255), 3),     # 選中分頁白底
    ('pane_rgb', 'rgb', (596, 500), (238, 238, 237), 3),       # 內容 #eeeeed
    ('card_rgb', 'rgb', (1200, 420), (255, 255, 255), 3),      # 白卡
    ('title_ink', 'bbox', (860, 170, 1060, 245), (917, 203.5, 87, 43), 5),
    ('yellow_line', 'bbox_top', (860, 230, 1060, 265), (912, 238, 97, 6), (6, 4, 8, 3)),
    ('close_ink', 'bbox', (1540, 165, 1630, 240), (1567, 199.5, 38, 39), 4),
    ('deco_br', 'blue_min', (1625, 600), 10, None),
    ('deco_plain', 'blue_max', (1625, 400), 6, None),
]


RANK = [   # 排行榜彈窗（UI 2.5h）；期望值＝遊戲「顯示設定」視窗 S02 021 實測（1920×1040）
    ('band_rgb', 'rgb', (1200, 100), (240, 243, 244), 3),
    ('body_rgb', 'rgb', (300, 500), (238, 238, 237), 3),
    ('title_ink', 'bbox', (800, 70, 1120, 150), (872, 107.5, 176, 43), 6),
    ('yellow_line', 'bbox_top', (800, 130, 1120, 170), (865, 142, 190, 6), (6, 4, 8, 3)),
    ('deco_plain', 'blue_max', (1800, 500), 6, None),
]


NL = [   # Now Loading 換頁黑場（UI 2.5n／P13）；期望值＝遊戲 S06 011_013_back_to_lobby.png 像素重測（1920×1040，2026-12-19／2026-12-20）
    ('card_edges', 'card_edges', (200, 120, 1700, 950), (374, 219, 1172, 596), 6),   # 亮框外緣（y=560 列／x=1269 欄 min>150 掃描）
    ('card_border', 'rgb', (375, 556), (180, 234, 250), 14),                          # 亮框（2026-12-20 重測同一張 S06 截圖 (375,556)=(180,234,250)；舊常數 (175,215,231) 連遊戲原圖本身都差 19）
    ('card_top_rgb', 'rgb', (1465, 235), (191, 229, 244), 8),                         # 卡頂 #bfe5f4
    ('card_mid_rgb', 'rgb', (1465, 517), (217, 230, 241), 8),                         # 卡中 #d9e6f1
    ('card_bot_rgb', 'rgb', (1465, 773), (236, 234, 239), 8),                         # 卡底 #eceaef（不是純白）
    ('tip_label', 'bbox_top', (300, 120, 560, 212), (341, 165, 157, 47), 8),          # Tip! 在卡上緣上方（卡 y0=219）
    ('tip_fill', 'nl_tip_fill', (300, 120, 560, 212), (251, 252, 237), 14),           # 奶白 #fbfced
    ('tip_stroke', 'nl_tip_stroke', (300, 120, 560, 212), (60, 169, 246), 28),        # 天藍描邊 #3ca9f6
    ('now_white', 'nl_white_bbox', (1340, 870, 1760, 1010), (1390, 936, 352, 44), 10),  # 白填色框
    ('now_stroke', 'nl_stroke_rgb', (1340, 870, 1760, 1010), (6, 83, 155), 22),        # 描邊 #06539b
    ('icon_ink', 'ink_min', (1756, 870, 1870, 1010), 300, None),                       # 右側圖示（遊戲白兔 66×89；Player 用 spinner）
]


def main():
    try:
        from PIL import Image
    except ImportError:
        print('[ui25px] SKIP：沒有 Pillow（pip install Pillow）')
        return 3
    args = sys.argv[1:]

    def opt(name):
        i = args.index(name) if name in args else -1
        return args[i + 1] if i >= 0 and i + 1 < len(args) else None
    jobs = [(opt('--picker'), PICKER, 'picker'), (opt('--notify'), NOTIFY, 'notify'), (opt('--export'), EXPORT, 'export'), (opt('--info'), INFO, 'info'),
            (opt('--hud'), P15_HUD, 'hud'), (opt('--hud-hidden'), P15_RESTORE, 'hud-hidden'), (opt('--settings'), SETTINGS, 'settings'),
            (opt('--rank'), RANK, 'rank'), (opt('--nl'), NL, 'nl')]
    jobs = [j for j in jobs if j[0]]
    if not jobs:
        print('[ui25px] SKIP：沒有給截圖')
        return 3
    fails = 0; ran = 0
    for png, spec, tag in jobs:
        try:
            im = Image.open(png).convert('RGB')
        except Exception as e:  # noqa: BLE001
            print('[ui25px] SKIP：讀不到 %s（%s）' % (png, e))
            return 3
        if im.size != (1920, 1040):
            print('[ui25px] %s SKIP：%s 不是 1920×1040（期望值是遊戲在這個解析度的實測）' % (tag, im.size))
            continue
        px = im.load()

        def ink(q):        # 深藍墨（標題、✕、? 鈕）
            return max(q) < 110 and q[2] > q[0]
        def yellow(q):
            return q[0] > 225 and q[1] > 215 and q[2] < 150
        def label(q):      # 「選擇中」#456589 與數字的深藍
            return (50 <= q[0] <= 95 and 80 <= q[1] <= 125 and 115 <= q[2] <= 165) or (q[0] < 40 and q[1] < 70 and q[2] < 110)
        def blue(q):       # 漏斗塊 #0080ff
            return q[2] > 200 and q[0] < 120
        def cancel(q):     # 淡藍鈕
            return 190 <= q[0] <= 226 and 218 <= q[1] <= 242 and 228 <= q[2] <= 250 and q[2] - q[0] >= 12
        def okbtn(q):      # 藍鈕
            return q[0] < 160 and q[1] > 190 and q[2] > 235
        def body(q):       # 本文深灰 #3c4450
            return max(q) < 130 and abs(q[0] - q[2]) < 40

        def bbox(box, pred):
            xs = []; ys = []
            for y in range(box[1], box[3]):
                for x in range(box[0], box[2]):
                    if pred(px[x, y]): xs.append(x); ys.append(y)
            if not xs: return None
            return (min(xs), min(ys), max(xs) - min(xs) + 1, max(ys) - min(ys) + 1)   # x0、y0、寬、高

        def bright_col(x):
            return [y for y in range(30, 1030) if min(px[x, y]) > 200]

        for name, kind, box, want, tol in spec:
            got = None
            if kind == 'col_top':
                ys = bright_col(box); got = ys[0] if ys else None
            elif kind == 'col_bottom':
                ys = bright_col(box); got = ys[-1] if ys else None
            elif kind == 'col_h':
                ys = bright_col(box); got = (ys[-1] - ys[0] + 1) if ys else None
            elif kind == 'max_chan':
                got = max(px[box[0], box[1]])
            elif kind == 'col_min':
                got = min(max(px[box[0], y]) for y in range(box[1], box[2]))
            elif kind in ('blue_min', 'blue_max'):
                got = px[box[0], box[1]][2] - px[box[0], box[1]][0]
            elif kind == 'rgb':
                got = px[box[0], box[1]]
            elif kind == 'card_edges':        # 亮卡外框：中線列／欄掃 min 通道 >150 的最外側
                xs_ = [x for x in range(box[0], box[2]) if min(px[x, 560]) > 150]
                ys_ = [y for y in range(box[1], box[3]) if min(px[1269, y]) > 150]
                got = (xs_[0], ys_[0], xs_[-1] - xs_[0] + 1, ys_[-1] - ys_[0] + 1) if xs_ and ys_ else None
            elif kind == 'nl_white_bbox':
                got = bbox(box, lambda q: min(q) > 225)
            elif kind in ('nl_stroke_rgb', 'nl_tip_fill', 'nl_tip_stroke'):
                if kind == 'nl_tip_fill': pred = lambda q: min(q) > 225
                elif kind == 'nl_stroke_rgb': pred = lambda q: q[2] - q[0] > 80 and max(q) < 200
                else: pred = lambda q: q[2] - q[0] > 80 and min(q) < 215 and max(q) > 200
                cnt = {}
                for yy in range(box[1], box[3]):
                    for xx in range(box[0], box[2]):
                        q = px[xx, yy]
                        if pred(q): cnt[q] = cnt.get(q, 0) + 1
                got = max(cnt, key=cnt.get) if cnt else None
            elif kind == 'ink_min':
                got = sum(1 for yy in range(box[1], box[3]) for xx in range(box[0], box[2]) if max(px[xx, yy]) > 24)
            elif kind == 'slider_dy':      # 滑桿 thumb 中心 y − 軌道中心 y（負＝偏上；軌道取 thumb 左側 box[0]-80..-20 的灰列）
                bxs = []; bys = []
                for yy in range(box[1], box[3]):
                    for xx in range(box[0], box[2]):
                        q = px[xx, yy]
                        if q[2] - q[0] > 50 and q[2] > 180: bxs.append(xx); bys.append(yy)
                ty = [yy for yy in range(box[1], box[3])
                      if sum(1 for xx in range(box[0] - 80, box[0] - 20)
                             if abs(px[xx, yy][0] - 204) <= 12 and abs(px[xx, yy][1] - 211) <= 12 and abs(px[xx, yy][2] - 214) <= 12) >= 20]
                got = round((min(bys) + max(bys)) / 2 - (min(ty) + max(ty)) / 2, 1) if bxs and ty else None
            elif kind == 'blue_wh':        # 藍色（thumb）bbox 寬高
                bxs = []; bys = []
                for yy in range(box[1], box[3]):
                    for xx in range(box[0], box[2]):
                        q = px[xx, yy]
                        if q[2] - q[0] > 50 and q[2] > 180: bxs.append(xx); bys.append(yy)
                got = (max(bxs) - min(bxs) + 1, max(bys) - min(bys) + 1) if bxs else None
            elif kind == 'cap_h':          # 端蓋直徑：區域內最長灰色垂直行程
                got = 0
                for xx in range(box[0], box[2]):
                    ys_ = [yy for yy in range(box[1], box[3])
                           if abs(px[xx, yy][0] - 205) <= 14 and abs(px[xx, yy][1] - 212) <= 14 and abs(px[xx, yy][2] - 216) <= 14]
                    if ys_: got = max(got, max(ys_) - min(ys_) + 1)
            elif kind == 'span':
                pred = blue if name == 'funnel_block' else cancel
                xs = [x for x in range(box[0], box[2]) if pred(px[x, box[1]])]
                got = (min(xs), max(xs)) if xs else None
            else:
                pred = {'title_ink': ink, 'close_ink': ink, 'help_btn': ink, 'yellow_line': yellow, 'count_label': label,
                        'body_ink': body, 'cancel_btn': cancel, 'ok_btn': okbtn,
                        'tip_label': lambda q: max(q) > 24,
                        'hide_btn': lambda q: abs(q[0] - 230) <= 6 and abs(q[1] - 232) <= 6 and abs(q[2] - 231) <= 6,
                        'restore_btn': lambda q: abs(q[0] - 243) <= 4 and abs(q[1] - 244) <= 4 and abs(q[2] - 244) <= 4}[name]
                b = bbox(box, pred)
                if b:
                    x0, y0, w, h = b
                    if kind == 'bbox': got = (x0, y0 + h / 2, w, h)            # x0、中心 y、寬、高
                    elif kind == 'bbox_top': got = (x0, y0, w, h)             # x0、y0、寬、高
                    elif kind == 'bbox_x': got = (x0, y0 + h / 2)
                    elif kind == 'bbox_w': got = (x0 + w / 2, w, h)           # 中心 x、寬、高
                    elif kind == 'bbox_wh': got = (w, h)
            ran += 1
            if got is None:
                ok = False; detail = '期望 %s  Player 量不到' % (want,)
            elif tol is None:                                                 # 單界限：藍色程度／最亮通道／墨量
                ok = (got >= want) if kind in ('blue_min', 'ink_min') else (got < want if kind != 'blue_max' else got <= want)
                detail = '%s %d  Player %d' % ('≥' if kind in ('blue_min', 'ink_min') else ('≤' if kind == 'blue_max' else '<'), want, got)
            elif not isinstance(want, tuple):                                 # 單一數值
                ok = abs(got - want) <= tol; detail = '遊戲 %s  Player %s' % (want, got)
            else:
                tols = tol if isinstance(tol, tuple) else (tol,) * len(want)
                ok = len(got) == len(want) and all(abs(g - w) <= t for g, w, t in zip(got, want, tols))
                detail = '遊戲 %s  Player %s' % (want, tuple(round(g, 1) for g in got))
            if not ok: fails += 1
            print('[ui25px] %s %-13s %s  → %s' % (tag, name, detail, 'PASS' if ok else 'FAIL'))
    print('[ui25px] 像素層：%d 項，FAIL %d' % (ran, fails))
    return 1 if fails else 0


if __name__ == '__main__':
    sys.exit(main())
