"""Render the homepage illustrations from the source images listed in assets/world/credits.html."""

import argparse
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageOps
from scipy.ndimage import map_coordinates


INK = (9, 17, 24)
FIELD = (15, 28, 30)
MINT = (203, 233, 213)
GOLD = (230, 174, 113)


def save(image, directory, name, quality=82):
    image.save(directory / f"{name}.webp", quality=quality, method=6)


def globe(texture, size, longitude, latitude, radius_ratio, daylight):
    y, x = np.mgrid[:size, :size].astype("float32")
    radius = size * radius_ratio
    x = (x - size / 2) / radius
    y = (size / 2 - y) / radius
    radial = np.hypot(x, y)
    z = np.sqrt(np.maximum(0, 1 - radial**2))
    lat = np.radians(latitude)
    lon = np.radians(longitude)
    sy = y * np.cos(lat) + z * np.sin(lat)
    sz = z * np.cos(lat) - y * np.sin(lat)
    lat_grid = np.arcsin(np.clip(sy, -1, 1))
    lon_grid = (np.arctan2(x, sz) + lon + np.pi) % (2 * np.pi)
    coordinates = [(0.5 - lat_grid / np.pi) * (texture.shape[0] - 1),
                   lon_grid / (2 * np.pi) * (texture.shape[1] - 1)]
    base = np.stack([map_coordinates(texture[:, :, c], coordinates, order=1)
                     for c in range(3)], axis=-1) / 255
    ocean = np.clip((base[:, :, 2] - base[:, :, 0] - .10) * 7, 0, 1)
    base = np.clip(base * [1.03, 1.15, 1.25] + ocean[..., None] * [.01, .075, .14], 0, 1)
    sun = np.clip(-x * .42 + y * .49 + z * .76, 0, 1)
    lighting = daylight + (1 - daylight) * sun**.72
    atmosphere = ((1 - z)**2.7 * (.25 + .75 * sun))[..., None] * [.22, .58, .74]
    surface = np.clip(base * lighting[..., None] + atmosphere + (1 - lighting[..., None]) * [.01, .025, .037], 0, 1)
    rim = np.exp(-((radial - 1.0) * 142)**2) * np.clip(.70 - x * .34 + y * .22, .25, 1)
    halo = np.exp(-np.maximum(0, radial - 1) * 87) * np.clip(.42 - x * .20 + y * .15, .08, .7)
    alpha = np.clip((1 - radial) * radius + .5, 0, 1)
    rgb = np.where((radial <= 1)[..., None], surface, np.array([.27, .65, .77]))
    rgb = np.clip(rgb + (rim * alpha)[..., None] * [.15, .29, .34], 0, 1)
    return Image.fromarray((np.dstack((rgb, np.maximum(alpha, halo * .72))) * 255).astype("uint8"))


def fit_photo(path, tones, size=(860, 670), centering=(.5, .5)):
    image = ImageOps.fit(Image.open(path).convert("RGB"), size, method=Image.Resampling.LANCZOS, centering=centering)
    intensity = ImageOps.autocontrast(ImageOps.grayscale(image), cutoff=1)
    toned = ImageOps.colorize(intensity, tones[0], tones[1], mid=tones[2])
    return Image.blend(toned, image, .42)


def chair():
    # Floor, seat, rail, back slats and four legs share one world-space model.
    return [
        (-.95, -.72, .98, .11, 1.93, 1.78, 0),
        (-.91, -.77, .79, .17, 1.85, .11, 1),
        (-.91, .87, .79, .17, 1.85, .11, 1),
        (-.89, -.67, .76, .19, .11, 1.55, 1),
        (.73, -.67, .76, .19, .11, 1.55, 1),
        (-.87, -.73, -.70, 2.80, .14, .14, 2),
        (.75, -.73, -.70, 2.80, .14, .14, 2),
        (-.86, .76, -.70, 1.70, .15, .15, 2),
        (.74, .76, -.70, 1.70, .15, .15, 2),
        (-.81, -.75, 1.90, .25, 1.68, .15, 0),
        (-.79, -.74, 1.25, .13, 1.62, .10, 1),
        (-.41, -.73, 1.36, .55, .13, .10, 2),
        (-.08, -.73, 1.36, .55, .13, .10, 2),
        (.25, -.73, 1.36, .55, .13, .10, 2),
    ]


def project(x, depth, up, cx, cy, scale):
    return (cx + (x * .84 - depth * .54) * scale,
            cy + (x * .25 + depth * .39 - up * .88) * scale)


def corners(block):
    x, depth, up, height, width, length, _ = block
    return np.array([(x + i * width, depth + j * length, up + k * height)
                     for k in (0, 1) for j in (0, 1) for i in (0, 1)])


def chair_cloud():
    width, height = 960, 820
    rng = np.random.default_rng(513)
    image = Image.new("RGBA", (width, height))
    haze = Image.new("RGBA", image.size)
    halo = ImageDraw.Draw(haze)
    stroke = ImageDraw.Draw(image)
    shades = [(245, 192, 133), (195, 135, 92), (221, 164, 109)]
    for _ in range(2600):
        x, depth = rng.uniform(-2.25, 2.25, 2)
        spread = (1 - min(1, np.hypot(x, depth) / 2.6))**1.6
        if rng.random() > spread:
            continue
        px, py = project(x, depth, -.72 + rng.normal(0, .03), 488, 535, 174)
        stroke.point((px, py), (165, 210, 184, int(30 + 104 * spread)))
    for block in chair():
        vertices = corners(block)
        color = shades[block[-1]]
        for a, b, c in ((0, 1, 4), (2, 3, 6), (1, 3, 5), (0, 2, 4), (4, 5, 6)):
            first, second = vertices[b] - vertices[a], vertices[c] - vertices[a]
            samples = int(np.linalg.norm(first) * np.linalg.norm(second) * 980 + 30)
            for u, v in rng.random((samples, 2)):
                position = vertices[a] + u * first + v * second + rng.normal(0, .016, 3)
                px, py = project(*position, 488, 535, 174)
                lum = .5 + .5 * rng.random()
                if rng.random() < .14:
                    halo.ellipse((px - 4, py - 4, px + 4, py + 4), (*color, 85))
                radius = .44 + rng.random()**2 * 1.39
                stroke.ellipse((px - radius, py - radius, px + radius, py + radius), (*color, int(lum * 218)))
    return Image.alpha_composite(haze.filter(ImageFilter.GaussianBlur(6)), image)


def plate():
    image = Image.new("RGB", (860, 630), FIELD)
    ink = ImageDraw.Draw(image)
    for step in range(0, 861, 23):
        ink.line((step, 0, step, 630), fill=(24, 43, 42))
    for step in range(0, 631, 23):
        ink.line((0, step, 860, step), fill=(24, 43, 42))
    return image, ink


def arrow(ink, start, end, color, width=3, head=12):
    delta = np.array(end) - start
    length = np.linalg.norm(delta)
    direction = delta / length
    back = np.array(end) - direction * head
    side = np.array([-direction[1], direction[0]]) * head * .42
    ink.line((start, end), fill=color, width=width)
    ink.polygon([end, tuple(back + side), tuple(back - side)], fill=color)


def wood_grain():
    image, ink = plate()
    rng = np.random.default_rng(730)
    ink.polygon([(118, 160), (731, 160), (748, 185), (748, 434), (140, 434), (118, 411)], fill=(99, 62, 42), outline=GOLD, width=2)
    for i in range(71):
        y = 177 + i * 3.2
        curve = rng.uniform(2, 10)
        line = [(x, y + np.sin(x * .014 + i * .04) * 3 + curve * np.exp(-((x - 558) / 65)**2))
                for x in range(129, 733, 4)]
        rgb = (int(133 + rng.random() * 79), int(87 + rng.random() * 48), int(53 + rng.random() * 38))
        ink.line(line, fill=rgb, width=1 + (i % 4 == 0))
    for radius in (7, 11, 17, 23, 29):
        ink.ellipse((558 - radius * 2.1, 315 - radius * .38, 558 + radius * 2.1, 315 + radius * .38), outline=(135, 83, 48), width=2)
    arrow(ink, (155, 124), (704, 124), MINT)
    arrow(ink, (780, 403), (780, 184), MINT)
    return image


def joint():
    image, ink = plate()
    ink.polygon([(146, 307), (213, 260), (516, 260), (449, 307)], fill=(144, 97, 61), outline=GOLD, width=2)
    ink.polygon([(146, 307), (449, 307), (449, 405), (146, 405)], fill=(104, 68, 47), outline=GOLD, width=2)
    ink.polygon([(449, 307), (516, 260), (516, 357), (449, 405)], fill=(114, 77, 52), outline=GOLD, width=2)
    ink.polygon([(455, 332), (561, 332), (603, 303), (497, 303)], fill=(201, 148, 97), outline=GOLD, width=2)
    ink.polygon([(455, 332), (561, 332), (561, 372), (455, 372)], fill=(150, 102, 65), outline=GOLD, width=2)
    ink.polygon([(561, 332), (603, 303), (603, 343), (561, 372)], fill=(179, 123, 77), outline=GOLD, width=2)
    ink.polygon([(639, 134), (690, 100), (773, 123), (724, 158)], fill=(144, 97, 61), outline=GOLD, width=2)
    ink.polygon([(639, 134), (724, 158), (724, 523), (639, 501)], fill=(113, 76, 49), outline=GOLD, width=2)
    ink.polygon([(724, 158), (773, 123), (773, 488), (724, 523)], fill=(84, 56, 40), outline=GOLD, width=2)
    ink.polygon([(651, 317), (708, 332), (708, 373), (651, 358)], fill=(38, 25, 21), outline=GOLD, width=2)
    arrow(ink, (500, 457), (688, 457), MINT)
    return image


def structure():
    image, ink = plate()
    faces = []
    for block in chair():
        vertices = corners(block)
        for a, b, c, d in ((0, 1, 5, 4), (2, 3, 7, 6), (1, 3, 7, 5), (0, 2, 6, 4), (4, 5, 7, 6)):
            face = vertices[[a, b, c, d]]
            position = float(np.mean(face @ [.42, .63, .22]))
            faces.append((position, face))
    for _, face in sorted(faces, key=lambda entry: entry[0]):
        ink.polygon([project(*v, 430, 367, 143) for v in face], fill=(32, 60, 56), outline=(143, 182, 161), width=2)
    for x in (-.55, .0, .55):
        px, py = project(x, .30, 1.08, 430, 367, 143)
        arrow(ink, (px, py - 96), (px, py - 10), GOLD, 3, 15)
    for x, depth in ((-.79, -.65), (.81, -.65), (-.79, .83), (.81, .83)):
        px, py = project(x, depth, -.70, 430, 367, 143)
        arrow(ink, (px, py + 44), (px, py + 4), MINT, 2)
    return image


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("inputs", type=Path, help="Folder with earth-blue.png, city.jpg, forest1.jpg, eames.jpg")
    parser.add_argument("--output", type=Path, default=Path("assets/world"))
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    texture = np.array(Image.open(args.inputs / "earth-blue.png").convert("RGB"))
    for name, size, lon, lat, radius, daylight in [
        ("earth", 1140, 47, 17, .453, .57),
        ("earth-small", 570, 47, 17, .453, .57),
        ("eurasia", 960, 98, 35, .675, .65),
    ]:
        image = globe(texture, size, lon, lat, radius, daylight)
        if name == "eurasia":
            delta = np.radians(121.47 - lon)
            city_lat, center_lat = np.radians([31.23, lat])
            x = size * (.5 + radius * np.cos(city_lat) * np.sin(delta))
            y = size * (.5 - radius * (np.cos(center_lat) * np.sin(city_lat)
                                       - np.sin(center_lat) * np.cos(city_lat) * np.cos(delta)))
            ink = ImageDraw.Draw(image)
            ink.ellipse((x - 14, y - 14, x + 14, y + 14), outline=(*GOLD, 255), width=2)
            ink.ellipse((x - 5, y - 5, x + 5, y + 5), fill=(*GOLD, 255))
        save(image, args.output, name)
    save(fit_photo(args.inputs / "city.jpg", ("#0d232d", "#e2ece4", "#506e76"), centering=(.57, .65)),
         args.output, "shanghai")
    save(fit_photo(args.inputs / "forest1.jpg", ("#132823", "#e3e6bc", "#627d5b"), size=(860, 573)),
         args.output, "forest")
    save(chair_cloud(), args.output, "chair", 84)
    save(wood_grain(), args.output, "grain", 84)
    save(joint(), args.output, "joint", 84)
    save(structure(), args.output, "structure", 82)
    save(fit_photo(args.inputs / "eames.jpg", ("#142624", "#e3e6d3", "#8d7e60"), size=(860,630)),
         args.output, "design")


if __name__ == "__main__":
    main()
