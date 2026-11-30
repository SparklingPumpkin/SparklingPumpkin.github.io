"""Rebuild the nine original celestial surfaces (Python 3 + Pillow)."""
from math import cos, exp, hypot, pi, sin, sqrt
from pathlib import Path
from random import Random

from PIL import Image, ImageFilter

OUT = Path(__file__).resolve().parents[1] / "assets" / "celestial"
SIZE = 384
PALETTES = [
    ("msr", (19, 83, 106), (116, 255, 235), 0.30),
    ("surface", (50, 37, 102), (166, 185, 255), 0.58),
    ("simulation", (88, 52, 33), (255, 201, 140), 0.85),
    ("zjut", (23, 58, 93), (134, 241, 252), 0.59),
    ("shu", (43, 53, 134), (169, 197, 255), 0.30),
    ("51world", (72, 35, 101), (229, 172, 246), 0.84),
    ("music", (63, 26, 85), (255, 168, 229), 0.67),
    ("painting", (99, 40, 51), (255, 193, 157), 0.28),
    ("photography", (35, 56, 114), (162, 200, 255), 0.86),
]


def channel(value):
    return round(max(0, min(255, value)))


def surface(index, name, shadow, bright, stripes):
    rng = Random(400 + index * 19)
    samples = []
    for scale in (5, 11, 24, 53, 113, 237):
        tile = Image.new("L", (scale, scale))
        tile.putdata([rng.randrange(256) for _ in range(scale ** 2)])
        samples.append(tile.resize((SIZE, SIZE), Image.Resampling.BICUBIC).tobytes())
    pixels = []
    for j in range(SIZE):
        y = (j + .5 - SIZE / 2) / (SIZE / 2 - 2)
        for i in range(SIZE):
            x = (i + .5 - SIZE / 2) / (SIZE / 2 - 2)
            r = hypot(x, y)
            if r > 1.004:
                pixels.append((0, 0, 0, 0))
                continue
            z = sqrt(max(0, 1 - r * r))
            a, b, c, d, e, f = (s[j * SIZE + i] / 255 for s in samples)
            latitude = (y * .91 + x * .32) * (1 + .26 * (1 - z))
            band = .5 + .5 * sin(36 * latitude + 6 * a + 3 * b + 1.5 * c)
            band *= .65 + .35 * sin(14 * latitude + 3 * a + 4 * b)
            continent = max(0, min(1, (a * .36 + b * .27 + c * .19 + d * .12 + e * .06 - .26) * 2.6))
            detail = continent * (1 - stripes) + band * stripes
            cloud = max(0, (a * .2 + b * .35 + c * .3 + d * .15 - .48) * 2.7) ** 2
            light = max(0, -.62 * x - .56 * y + .44 * z) ** 1.1
            rim = exp(-z * 19) * (.13 + .63 * max(0, -.75 * x - .66 * y))
            terminator = exp(-abs(-.62 * x - .56 * y + .44 * z) * 15) * .046
            texture = light * (.17 + .53 * detail + .22 * cloud + .025 * (e + f))
            rgb = [channel(6 + s * (light * .38 + .043) + h * (texture + rim + terminator))
                   for s, h in zip(shadow, bright)]
            pixels.append((*rgb, channel((1.004 - r) * SIZE * 110)))
    art = Image.new("RGBA", (SIZE, SIZE))
    art.putdata(pixels)
    art.save(OUT / f"{name}.webp", quality=89, method=6)


def galaxy():
    rng = Random(731)
    size = 440
    wide = Image.new("RGBA", (size, size))
    points = Image.new("RGBA", (size, size))
    for i in range(9000):
        r = rng.random() ** 1.4 * .48 + .018
        theta = 2 * pi * (i % 3) / 3 + 9.5 * r + rng.gauss(0, .28 + r * .42)
        x, y = cos(theta) * r, sin(theta) * r * .51
        x, y = x * .91 + y * .414, y * .91 - x * .414
        cx, cy = round(size * (.5 + x)), round(size * (.5 + y))
        alpha = channel((1 - r) * (15 + 125 * rng.random() ** 3))
        wide.putpixel((cx, cy), (196, 220, 245, min(246, wide.getpixel((cx, cy))[3] + alpha)))
        if rng.random() < .66:
            points.putpixel((cx, cy), (210, 235, 250, alpha))
    haze = wide.filter(ImageFilter.GaussianBlur(3.2))
    Image.alpha_composite(haze, points).save(OUT / "whorl.webp", quality=86, method=6)


OUT.mkdir(exist_ok=True)
for body, palette in enumerate(PALETTES):
    surface(body, *palette)
galaxy()
