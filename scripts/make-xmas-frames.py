"""크리스마스 기본 프레임의 overlay.png 를 만든다.

    python scripts/make-xmas-frames.py

Pillow 가 필요하다 (pip install pillow). resources/frames/<id>/overlay.png 를 덮어쓴다.
frame.json (사진 칸, 글자, QR 자리)은 손으로 관리하고, 이 스크립트의 칸 좌표와 같게 맞춘다.

인쇄 여백을 고려한 규칙
- 테두리 없는 인쇄는 가장자리가 1~3mm(12~35px) 잘린다. 배경과 무늬는 가장자리 끝까지 채워서
  어디가 잘려도 어색하지 않게 하고, 사진·글자·QR·테두리 있는 판은 가장자리에서 56px(약 4.7mm) 이상 띄운다.
- 가장자리에 붙은 얇은 띠(잘리면 한쪽만 사라지는 장식)는 쓰지 않는다.
- QR 자리 밑에는 작은 장식을 그려 둔다. 업로드를 켜면 QR(흰 사각형)이 덮고, 끄면 장식이 보여서 빈자리가 생기지 않는다.
"""

from __future__ import annotations

import math
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

W, H = 1200, 1800
S = 2  # 계단 현상을 줄이려고 두 배로 그린 뒤 줄인다
ROOT = Path(__file__).resolve().parent.parent / "resources" / "frames"

CREAM = (255, 246, 230, 255)
RED = (200, 16, 46, 255)
RED_DEEP = (138, 20, 36, 255)
GREEN = (30, 91, 62, 255)
GREEN_DARK = (23, 63, 44, 255)
GREEN_LIGHT = (62, 130, 86, 255)
GOLD = (255, 211, 107, 255)


def s(v: float) -> int:
    return round(v * S)


def canvas(fill=(0, 0, 0, 0)) -> Image.Image:
    return Image.new("RGBA", (W * S, H * S), fill)


def finish(img: Image.Image, slots: list[tuple[int, int, int, int]], out: str) -> None:
    """줄이고, 사진 칸을 정확히 투명하게 뚫어서 저장한다"""
    small = img.resize((W, H), Image.LANCZOS)
    hole = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    for x, y, w, h in slots:
        small.paste(hole.crop((0, 0, w, h)), (x, y))
    path = ROOT / out / "overlay.png"
    small.save(path, optimize=True)
    print("저장:", path)


# ---------- 모양 ----------


def leaf(d: ImageDraw.ImageDraw, cx, cy, length, width, angle, fill) -> None:
    """양끝이 뾰족한 잎 (1x 좌표)"""
    pts = []
    for i in range(25):
        t = math.pi * i / 24
        pts.append((length / 2 * math.cos(t), width / 2 * math.sin(t)))
    for i in range(25):
        t = math.pi + math.pi * i / 24
        pts.append((length / 2 * math.cos(t), width / 2 * math.sin(t)))
    a = math.radians(angle)
    rot = [
        (s(cx + x * math.cos(a) - y * math.sin(a)), s(cy + x * math.sin(a) + y * math.cos(a)))
        for x, y in pts
    ]
    d.polygon(rot, fill=fill)
    # 잎맥
    x1, y1 = cx - math.cos(a) * length * 0.42, cy - math.sin(a) * length * 0.42
    x2, y2 = cx + math.cos(a) * length * 0.42, cy + math.sin(a) * length * 0.42
    d.line([(s(x1), s(y1)), (s(x2), s(y2))], fill=(255, 255, 255, 60), width=s(1.5))


def berry(d, cx, cy, r, fill=RED) -> None:
    d.ellipse([s(cx - r), s(cy - r), s(cx + r), s(cy + r)], fill=fill)
    d.ellipse(
        [s(cx - r * 0.45), s(cy - r * 0.55), s(cx - r * 0.05), s(cy - r * 0.15)],
        fill=(255, 255, 255, 150),
    )


def holly(d, cx, cy, size, angle) -> None:
    """호랑가시 잎 세 장과 열매"""
    for k, (da, col) in enumerate([(-35, GREEN), (35, GREEN_DARK), (180, GREEN_LIGHT)]):
        a = math.radians(angle + da)
        lx = cx + math.cos(a) * size * 0.42
        ly = cy + math.sin(a) * size * 0.42
        leaf(d, lx, ly, size * 0.85, size * 0.36, angle + da, col)
    for dx, dy in [(-0.09, -0.04), (0.08, -0.06), (0.0, 0.09)]:
        berry(d, cx + dx * size, cy + dy * size, size * 0.085)


def star(d, cx, cy, r_out, r_in, fill, rot=-90) -> None:
    pts = []
    for i in range(10):
        a = math.radians(rot + i * 36)
        r = r_out if i % 2 == 0 else r_in
        pts.append((s(cx + math.cos(a) * r), s(cy + math.sin(a) * r)))
    d.polygon(pts, fill=fill)


def sparkle(d, cx, cy, r, fill) -> None:
    """네 갈래 반짝임"""
    q = r * 0.22
    pts = [(cx, cy - r), (cx + q, cy - q), (cx + r, cy), (cx + q, cy + q),
           (cx, cy + r), (cx - q, cy + q), (cx - r, cy), (cx - q, cy - q)]
    d.polygon([(s(x), s(y)) for x, y in pts], fill=fill)


def rounded(d, box, r, fill, outline=None, width=0) -> None:
    x1, y1, x2, y2 = box
    d.rounded_rectangle([s(x1), s(y1), s(x2), s(y2)], radius=s(r), fill=fill,
                        outline=outline, width=s(width) if width else 0)


def wreath(d, cx, cy, r) -> None:
    """작은 리스: 잎 고리 + 열매 + 아래 리본"""
    rnd = random.Random(int(cx * 7 + cy))
    for i in range(22):
        a = 360 * i / 22
        ar = math.radians(a)
        col = [GREEN, GREEN_DARK, GREEN_LIGHT][i % 3]
        lx = cx + math.cos(ar) * r
        ly = cy + math.sin(ar) * r
        leaf(d, lx, ly, r * 0.62, r * 0.26, a + 70 + rnd.uniform(-12, 12), col)
    for i in range(7):
        a = math.radians(30 + i * 51)
        berry(d, cx + math.cos(a) * r * 1.02, cy + math.sin(a) * r * 1.02, r * 0.09)
    # 리본
    bx, by = cx, cy + r
    d.polygon([(s(bx), s(by)), (s(bx - r * 0.45), s(by - r * 0.25)), (s(bx - r * 0.45), s(by + r * 0.22))], fill=RED)
    d.polygon([(s(bx), s(by)), (s(bx + r * 0.45), s(by - r * 0.25)), (s(bx + r * 0.45), s(by + r * 0.22))], fill=RED)
    d.polygon([(s(bx - r * 0.08), s(by)), (s(bx - r * 0.3), s(by + r * 0.55)), (s(bx - r * 0.12), s(by + r * 0.5))], fill=RED_DEEP)
    d.polygon([(s(bx + r * 0.08), s(by)), (s(bx + r * 0.3), s(by + r * 0.55)), (s(bx + r * 0.12), s(by + r * 0.5))], fill=RED_DEEP)
    d.ellipse([s(bx - r * 0.11), s(by - r * 0.11), s(bx + r * 0.11), s(by + r * 0.11)], fill=RED_DEEP)


def candy_cane(d, x, y_top, height, width, hook_r) -> None:
    """빨강/흰 줄무늬 지팡이. x 는 곧은 막대의 가운데, 고리는 왼쪽으로 굽는다"""
    pts = []
    # 막대 (아래 → 위)
    steps = 60
    for i in range(steps + 1):
        pts.append((x, y_top + height - (height - hook_r) * i / steps))
    # 고리 (반원, 오른쪽 위에서 왼쪽으로)
    cx, cy = x - hook_r, y_top + hook_r
    for i in range(1, 41):
        a = math.radians(0 - 180 * i / 40)
        pts.append((cx + math.cos(a) * hook_r, cy + math.sin(a) * hook_r))
    # 길이 따라 일정 간격으로 색을 번갈아 칠한다
    seg = width * 0.9
    acc, color_i = 0.0, 0
    for (x1, y1), (x2, y2) in zip(pts, pts[1:]):
        dist = math.hypot(x2 - x1, y2 - y1)
        acc += dist
        if acc > seg:
            acc = 0
            color_i += 1
        col = RED if color_i % 2 == 0 else (255, 255, 255, 255)
        d.line([(s(x1), s(y1)), (s(x2), s(y2))], fill=col, width=s(width))
    for px, py in (pts[0], pts[-1]):
        d.ellipse([s(px - width / 2), s(py - width / 2), s(px + width / 2), s(py + width / 2)],
                  fill=RED)


def shadow_layer(boxes, radius, offset=(0, 8), blur=14, alpha=70) -> Image.Image:
    sh = canvas()
    d = ImageDraw.Draw(sh)
    for x1, y1, x2, y2 in boxes:
        rounded(d, (x1 + offset[0], y1 + offset[1], x2 + offset[0], y2 + offset[1]), radius,
                fill=(40, 0, 8, alpha))
    return sh.filter(ImageFilter.GaussianBlur(s(blur)))


# ---------- 2. 캔디케인 스트립 ----------


def candy_strip() -> None:
    panels = [(56, 56, 544, 1744), (656, 56, 1144, 1744)]
    slots = []
    for px, *_ in panels:
        for k in range(4):
            slots.append((px + 22, 78 + k * 347, 444, 333))
    img = canvas(CREAM)
    d = ImageDraw.Draw(img)
    # 45도 빨강 줄무늬 (가장자리 끝까지)
    step = 92
    for k in range(-40, 60):
        x0 = k * step
        d.polygon([(s(x0), 0), (s(x0 + step / 2), 0), (s(x0 + step / 2 - H), s(H)), (s(x0 - H), s(H))], fill=RED)
    img.alpha_composite(shadow_layer(panels, 22))
    d = ImageDraw.Draw(img)
    for box in panels:
        rounded(d, box, 22, (255, 255, 255, 255))
    for px, py, px2, py2 in panels:
        # QR 자리 밑 장식: 지팡이
        qx = px2 - 22 - 148
        # QR(1576~1724) 안에 다 들어가게: 지팡이 끝 둥근 마개까지 1723 을 넘지 않는다
        candy_cane(d, qx + 98, 1598, 116, 18, 28)
        holly(d, qx + 44, 1688, 40, 200)
    finish(img, slots, "xmas-candy-strip")


# ---------- 3. 체크 2x2 ----------


def gift(d, cx, cy, w, h) -> None:
    """선물 상자 (1x 좌표): 빨간 상자, 초록 리본, 위에 나비 리본"""
    x0, y0 = cx - w / 2, cy - h / 2 + h * 0.18
    lid = h * 0.2
    d.rectangle([s(x0 + 4), s(y0 + lid), s(x0 + w - 4), s(cy + h / 2)], fill=RED)
    d.rectangle([s(x0), s(y0), s(x0 + w), s(y0 + lid)], fill=RED_DEEP)
    rw = w * 0.16
    d.rectangle([s(cx - rw / 2), s(y0), s(cx + rw / 2), s(cy + h / 2)], fill=GREEN)
    d.rectangle([s(x0 + 4), s(y0 + lid + (h - lid) * 0.35), s(x0 + w - 4), s(y0 + lid + (h - lid) * 0.35 + rw * 0.8)], fill=GREEN)
    # 나비 리본: 양쪽 고리와 매듭 (살짝 비대칭)
    for dx, tilt in ((-1, 18), (1, -12)):
        leaf(d, cx + dx * w * 0.2, y0 - h * 0.08, w * 0.42, h * 0.3, tilt, GREEN_LIGHT)
    d.ellipse([s(cx - rw * 0.7), s(y0 - h * 0.14), s(cx + rw * 0.7), s(y0 + h * 0.02)], fill=GREEN_DARK)


def plaid(img: Image.Image) -> None:
    """빨강 타탄 체크 (가장자리 끝까지). 겹치는 반투명 띠로 짠 천처럼 보이게 한다"""
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    period = 150
    for k in range(-1, W // period + 2):
        x = k * period
        d.rectangle([s(x), 0, s(x + 62), s(H)], fill=(70, 6, 18, 95))
        d.rectangle([s(x + 96), 0, s(x + 102), s(H)], fill=(20, 70, 45, 150))
        d.rectangle([s(x + 122), 0, s(x + 125), s(H)], fill=(255, 240, 220, 120))
    for k in range(-1, H // period + 2):
        y = k * period + 40
        d.rectangle([0, s(y), s(W), s(y + 62)], fill=(70, 6, 18, 95))
        d.rectangle([0, s(y + 96), s(W), s(y + 102)], fill=(20, 70, 45, 150))
        d.rectangle([0, s(y + 122), s(W), s(y + 125)], fill=(255, 240, 220, 120))
    img.alpha_composite(layer)
    # 능직 결: 아주 옅은 사선
    twill = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(twill)
    for k in range(-H, W, 6):
        d.line([(s(k), 0), (s(k + H), s(H))], fill=(0, 0, 0, 14), width=S)
    img.alpha_composite(twill)


def plaid_grid() -> None:
    panel = (56, 56, 1144, 1744)
    slots = [(78, 78, 511, 640), (611, 78, 511, 640), (78, 740, 511, 640), (611, 740, 511, 640)]
    img = canvas(RED)
    plaid(img)
    img.alpha_composite(shadow_layer([panel], 22))
    d = ImageDraw.Draw(img)
    rounded(d, panel, 22, (255, 255, 255, 255))
    # QR 자리(952, 1552, 148) 밑 장식: 선물 상자
    gift(d, 952 + 74, 1552 + 80, 92, 92)
    finish(img, slots, "xmas-plaid-4cut")


# ---------- 4. 니트 두컷 ----------

CW, CH = 16, 14  # 코 하나 크기
KNIT_RED = (176, 22, 40, 255)
KNIT_RED_DARK = (120, 12, 28, 255)
KNIT_CREAM = (250, 238, 214, 255)
KNIT_CREAM_DARK = (214, 196, 166, 255)

MOTIFS = {
    "snow": ["...x...", ".x.x.x.", "..xxx..", "xxx.xxx", "..xxx..", ".x.x.x.", "...x..."],
    "tree": ["...x...", "..xxx..", ".xxxxx.", "..xxx..", ".xxxxx.", "xxxxxxx", "...x..."],
    "heart": [".xx.xx.", "xxxxxxx", "xxxxxxx", ".xxxxx.", "..xxx..", "...x..."],
}


def stitch(d, col, row, x0, y0, fill, rnd) -> None:
    """코 하나: V 모양 두 잎. 색을 아주 조금씩 흔들어 손뜨개처럼"""
    j = rnd.randint(-7, 7)
    c = tuple(max(0, min(255, v + j)) for v in fill[:3]) + (255,)
    cx = x0 + col * CW + CW / 2
    cy = y0 + row * CH + CH / 2
    leaf(d, cx - CW * 0.22, cy, CH * 1.05, CW * 0.48, 62, c)
    leaf(d, cx + CW * 0.22, cy, CH * 1.05, CW * 0.48, -62, c)


def knit_rows(d, x0, y0, rows: list[str], ground, ink, rnd) -> None:
    """한 줄 문자열마다 'x' 는 무늬색, 나머지는 바탕색 코 (바탕색이 None 이면 비워 둔다)"""
    for r, line in enumerate(rows):
        for c, ch in enumerate(line):
            if ch == "x":
                stitch(d, c, r, x0, y0, ink, rnd)
            elif ground:
                stitch(d, c, r, x0, y0, ground, rnd)


def motif_row(cols: int, names: list[str], period: int, offset: int) -> list[str]:
    h = max(len(MOTIFS[n]) for n in names)
    rows = [["."] * cols for _ in range(h)]
    for i, start in enumerate(range(offset, cols, period)):
        m = MOTIFS[names[i % len(names)]]
        top = (h - len(m)) // 2
        for r, line in enumerate(m):
            for c, ch in enumerate(line):
                if ch == "x" and 0 <= start + c < cols:
                    rows[top + r][start + c] = "x"
    return ["".join(r) for r in rows]


def zigzag(cols: int) -> list[str]:
    return ["".join("x" if c % 4 == r or c % 4 == 4 - r else "." for c in range(cols)) for r in range(3)]


def knit_patch(d, qx, qy, rnd) -> None:
    """QR 자리 밑: 크림색 니트 조각에 빨간 하트 (QR 자리 안에만)"""
    cols, rows = 8, 9
    x0 = qx + (148 - cols * CW) / 2
    y0 = qy + (148 - rows * CH) / 2
    heart = MOTIFS["heart"]
    grid = ["." * cols] + ["." + line + "" for line in heart] + ["." * cols] * 2
    grid = [(g + "." * cols)[:cols] for g in grid][:rows]
    d.rectangle([s(x0 - 3), s(y0 - 3), s(x0 + cols * CW + 3), s(y0 + rows * CH + 3)], fill=KNIT_CREAM_DARK)
    knit_rows(d, x0, y0, grid, KNIT_CREAM, KNIT_RED, rnd)


def knit_two() -> None:
    slots = [(180, 258, 840, 630), (180, 912, 840, 630)]
    rnd = random.Random(11)
    img = canvas(KNIT_CREAM)
    d = ImageDraw.Draw(img)
    cols = W // CW + 1
    # 위 띠: 민무늬 - 지그재그 - 눈송이·트리 - 민무늬 (가장자리 끝까지)
    top = ["." * cols] * 2 + zigzag(cols) + ["." * cols] + motif_row(cols, ["snow", "tree"], 10, 2) + ["." * cols] * 2
    d.rectangle([0, 0, s(W), s(len(top) * CH)], fill=KNIT_RED_DARK)
    knit_rows(d, 0, 0, top, KNIT_RED, KNIT_CREAM, rnd)
    # 아래 띠: 지그재그 한 줄 뒤 민무늬 (글자와 QR 이 올라간다)
    y_bot = 1566
    bottom = ["." * cols] + zigzag(cols) + ["." * cols] * ((H - y_bot) // CH)
    d.rectangle([0, s(y_bot), s(W), s(H)], fill=KNIT_RED_DARK)
    knit_rows(d, 0, y_bot, bottom, KNIT_RED, KNIT_CREAM, rnd)
    # 양옆 크림 바탕에 빨간 무늬를 하나씩 (좌우 엇갈리게)
    for i, y in enumerate(range(300, 1500, 214)):
        name = ["tree", "snow", "heart"][i % 3]
        m = MOTIFS[name]
        knit_rows(d, 84 - 3.5 * CW, y, m, None, KNIT_RED, rnd)
        other = ["snow", "heart", "tree"][i % 3]
        knit_rows(d, 1116 - 3.5 * CW, y + 107, MOTIFS[other], None, KNIT_RED, rnd)
    # 사진 테두리: 흰 종이
    img.alpha_composite(shadow_layer([(x - 12, y - 12, x + w + 12, y + h + 12) for x, y, w, h in slots], 4))
    d = ImageDraw.Draw(img)
    for x, y, w, h in slots:
        d.rectangle([s(x - 12), s(y - 12), s(x + w + 12), s(y + h + 12)], fill=(255, 255, 255, 255))
    knit_patch(d, 988, 1594, rnd)
    finish(img, slots, "xmas-knit-2cut")


# ---------- 5. 겨울밤 2x2 ----------


def night_grid() -> None:
    slots = [(64, 64, 520, 693), (616, 64, 520, 693), (64, 789, 520, 693), (616, 789, 520, 693)]
    img = canvas()
    # 위에서 아래로 짙어지는 밤하늘 (가장자리 끝까지)
    grad = Image.new("RGBA", (1, H * S))
    top, bottom = (31, 50, 88), (12, 22, 42)
    for yy in range(H * S):
        t = yy / (H * S - 1)
        grad.putpixel((0, yy), tuple(round(top[i] + (bottom[i] - top[i]) * t) for i in range(3)) + (255,))
    img.paste(grad.resize((W * S, H * S)), (0, 0))
    d = ImageDraw.Draw(img)

    rnd = random.Random(7)

    # 별을 피할 곳: 사진 칸, 아래 글자 자리, QR 표
    keep_out = slots + [(40, 1500, 680, 140), (960, 1480, 210, 210)]

    def free(x, y, m=18):
        return all(not (sx - m < x < sx + sw + m and sy - m < y < sy + sh + m) for sx, sy, sw, sh in keep_out)

    for _ in range(420):
        x, y = rnd.uniform(0, W), rnd.uniform(0, H)
        if not free(x, y, 6):
            continue
        r = rnd.choice([1.2, 1.6, 2.2, 2.8])
        a = rnd.randint(110, 230)
        d.ellipse([s(x - r), s(y - r), s(x + r), s(y + r)], fill=(255, 246, 230, a))
    for _ in range(40):
        x, y = rnd.uniform(20, W - 20), rnd.uniform(20, 1700)
        if free(x, y, 22):
            sparkle(d, x, y, rnd.uniform(7, 12), GOLD)

    # 사진 둘레 크림색 매트
    for x, y, w, h in slots:
        rounded(d, (x - 12, y - 12, x + w + 12, y + h + 12), 8, CREAM)

    # 아래쪽 눈 덮인 마을 (가장자리까지 이어진다)
    houses = [(-30, 120, 92), (70, 96, 70), (150, 140, 120), (270, 104, 78), (360, 128, 100),
              (470, 90, 66), (540, 150, 112), (668, 100, 82), (760, 134, 96), (866, 96, 74),
              (950, 146, 118), (1076, 110, 84), (1160, 130, 100)]
    base = H + 10
    snow_line = 1765
    for i, (hx, hw, hh) in enumerate(houses):
        # 지붕 꼭대기가 1635 아래에 오게 낮게 둔다 (위쪽 글자와 겹치지 않게)
        body_top = snow_line - (50 + (hh - 66) * 0.25)
        roof_top = body_top - (30 + (hh - 66) * 0.35)
        col = (10, 18, 34, 255) if i % 2 else (16, 27, 48, 255)
        d.rectangle([s(hx), s(body_top), s(hx + hw), s(base)], fill=col)
        d.polygon([(s(hx - 10), s(body_top)), (s(hx + hw / 2), s(roof_top)), (s(hx + hw + 10), s(body_top))], fill=col)
        # 지붕 위 눈
        d.polygon([(s(hx - 10), s(body_top)), (s(hx + hw / 2), s(roof_top)), (s(hx + hw + 10), s(body_top)),
                   (s(hx + hw + 2), s(body_top + 7)), (s(hx + hw / 2), s(roof_top + 12)), (s(hx - 2), s(body_top + 7))],
                  fill=CREAM)
        # 따뜻한 창문
        for k in range(max(1, int(hw // 46))):
            wx = hx + 16 + k * 40
            wy = body_top + 13
            if wx + 16 < hx + hw - 8:
                d.rectangle([s(wx), s(wy), s(wx + 16), s(wy + 20)], fill=GOLD)
                d.line([(s(wx + 8), s(wy)), (s(wx + 8), s(wy + 20))], fill=col, width=s(2))
    # 마을 앞 눈 언덕
    d.polygon([(0, s(1772)), (s(300), s(1752)), (s(620), s(1770)), (s(900), s(1750)), (s(1200), s(1766)),
               (s(1200), s(1800)), (0, s(1800))], fill=CREAM)
    d.rectangle([0, s(1780), s(W), s(H)], fill=CREAM)

    # QR 자리: 크림색 표 (QR 이 없으면 금색 별이 보인다)
    qx, qy, qs = 988, 1508, 148
    rounded(d, (qx - 14, qy - 14, qx + qs + 14, qy + qs + 14), 12, CREAM)
    rounded(d, (qx - 7, qy - 7, qx + qs + 7, qy + qs + 7), 8, None, outline=GOLD, width=2)
    star(d, qx + qs / 2, qy + qs / 2 + 4, 52, 21, GOLD)
    finish(img, slots, "xmas-night-4cut")


# ---------- 6. 크리스마스 카드 3컷 ----------


def card_three() -> None:
    # 위에 큰 사진 하나, 아래에 작은 사진 둘 (모두 4:3)
    slots = [(72, 72, 1056, 792), (72, 888, 516, 387), (612, 888, 516, 387)]
    img = canvas(CREAM)
    d = ImageDraw.Draw(img)
    # 은은한 점 무늬 (가장자리 끝까지)
    for row in range(0, H // 46 + 2):
        for col in range(0, W // 46 + 2):
            x = col * 46 + (23 if row % 2 else 0)
            y = row * 46
            d.ellipse([s(x - 3), s(y - 3), s(x + 3), s(y + 3)], fill=(239, 222, 196, 255))
    border = 14
    boxes = [(x - border, y - border, x + w + border, y + h + border) for x, y, w, h in slots]
    img.alpha_composite(shadow_layer(boxes, 6, offset=(0, 8), blur=14, alpha=50))
    d = ImageDraw.Draw(img)
    for box in boxes:
        rounded(d, box, 6, (255, 255, 255, 255))
    # 모서리 장식은 사진 위에 얹히므로, 칸을 먼저 뚫고 그 위에 그린다
    for x, y, w, h in slots:
        img.paste(Image.new("RGBA", (s(w), s(h)), (0, 0, 0, 0)), (s(x), s(y)))
    d = ImageDraw.Draw(img)
    # 큰 사진 왼쪽 위, 오른쪽 작은 사진 오른쪽 아래 모서리에 걸친 호랑가시
    # (사진 안쪽으로는 70px 남짓만 들어간다)
    bx, by, _, _ = slots[0]
    holly(d, bx - 8, by - 8, 140, 40)
    rx, ry, rw, rh = slots[2]
    holly(d, rx + rw + 8, ry + rh + 8, 140, 220)
    # 아래 왼쪽 리스와 QR 자리 밑 리스 (QR 이 없으면 양쪽이 짝을 이룬다)
    wreath(d, 148, 1658, 47)
    wreath(d, 980 + 74, 1590 + 66, 47)
    path = ROOT / "xmas-card-3cut" / "overlay.png"
    img.resize((W, H), Image.LANCZOS).save(path, optimize=True)
    print("저장:", path)


if __name__ == "__main__":
    for name in ["xmas-plaid-4cut", "xmas-candy-strip", "xmas-knit-2cut", "xmas-night-4cut", "xmas-card-3cut"]:
        (ROOT / name).mkdir(parents=True, exist_ok=True)
    plaid_grid()
    candy_strip()
    knit_two()
    night_grid()
    card_three()
