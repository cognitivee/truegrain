#!/usr/bin/env python3
"""Generate RawPose's bundled pose studies and app icons.

Everything is drawn from scratch so the repository ships no third-party
imagery and anybody can regenerate the assets with `npm run assets`.
"""

from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
SAMPLES = ASSETS / "samples"

SAMPLE_SIZE = (1080, 1350)
SUPERSAMPLE = 3

INK = (10, 10, 11, 255)
ACCENT = (232, 255, 90, 255)

# Hand-drawn contours in a 216 × 270 study grid. Layers are painted back to front.
# A curved segment has two control points and one end point.
POSES = {
    "standing-contrapposto": (
        ("shadow", "M 118 137 C 136 133 143 151 140 171 C 138 189 130 204 124 215 L 111 244 C 112 249 106 252 100 250 L 83 249 C 79 246 85 242 95 241 L 106 210 C 110 194 114 178 113 164"),
        ("cloth", "M 87 133 C 96 127 115 130 122 143 C 133 161 120 177 117 192 L 119 234 L 123 247 C 129 249 143 249 141 254 C 131 257 118 255 111 254 C 108 252 110 243 107 236 L 99 201 C 96 192 102 168 99 160 C 91 158 84 149 87 133"),
        ("skin", "M 128 70 C 142 70 146 84 148 96 L 153 112 C 155 118 148 128 141 132 L 124 143 C 119 145 116 145 115 143 C 118 139 126 134 128 130 L 141 113 L 132 93"),
        ("skin", "M 91 72 C 82 76 79 89 77 104 L 71 133 C 70 140 67 146 69 152 C 72 155 73 146 75 145 C 76 151 79 152 79 148 L 80 136 L 91 107 L 99 82"),
        ("skin", "M 102 51 L 122 47 C 118 61 118 66 130 71 L 121 94 L 96 88 L 88 73 C 96 70 101 66 102 51"),
        ("mid", "M 91 72 L 99 69 C 103 81 116 84 124 67 L 132 70 C 131 81 130 89 134 101 C 129 112 126 118 132 137 C 116 144 103 129 87 139 C 89 131 94 121 93 111 C 91 101 86 93 91 72"),
        ("light", "M 96 112 C 107 117 122 112 128 106 C 125 117 124 124 127 132 C 114 134 102 126 94 131"),
        ("hair", "M 98 50 C 87 39 91 22 103 17 C 116 10 132 16 137 29 C 142 42 136 54 129 59 L 117 64"),
        ("skin", "M 103 30 C 113 32 122 30 130 26 C 131 34 132 38 136 41 L 133 44 C 133 51 128 58 122 60 C 113 61 104 54 101 48 C 96 49 95 40 100 39"),
        ("shadow", "M 124 38 L 131 37 L 131 39 L 124 40 M 126 49 L 132 48 L 130 51"),
        ("light", "M 109 173 C 109 185 104 197 106 209 L 112 235 L 111 210 C 112 196 116 184 116 175"),
    ),
    "walking-stride": (
        ("shadow", "M 106 130 C 117 134 124 144 116 163 L 97 198 C 90 210 77 217 68 234 L 61 243 C 63 249 56 254 52 249 L 46 239 C 44 236 50 231 55 226 L 76 194 L 89 147"),
        ("skin", "M 100 68 C 93 78 89 99 81 107 L 56 118 C 51 120 47 126 44 124 C 41 121 45 116 51 112 L 73 98 L 83 68"),
        ("cloth", "M 112 127 C 124 128 134 141 130 156 L 125 180 C 126 189 138 199 146 209 L 167 238 C 173 239 186 244 184 248 C 179 252 168 247 160 246 L 134 224 C 115 211 108 203 107 189 L 101 151"),
        ("mid", "M 98 60 C 109 58 127 66 133 80 C 137 95 122 112 129 136 C 120 145 99 134 88 140 L 81 130 C 90 112 86 99 86 86 C 84 74 89 65 98 60"),
        ("light", "M 87 91 C 96 97 110 98 121 94 L 118 107 C 106 110 99 106 89 104 M 88 128 C 98 120 112 124 125 128 L 126 134 C 115 130 101 130 89 135"),
        ("skin", "M 111 52 L 128 48 L 123 64 L 129 72 C 123 80 113 75 104 67 C 109 62 111 58 111 52"),
        ("skin", "M 126 77 C 135 73 139 83 145 98 L 159 107 C 165 105 171 107 173 111 C 173 116 163 113 159 116 C 156 118 150 117 147 114 L 131 106 C 126 100 122 92 120 86"),
        ("hair", "M 106 55 C 99 48 103 32 108 25 C 116 14 135 16 142 25 C 146 30 142 35 139 36 L 126 55"),
        ("skin", "M 111 42 C 109 39 113 34 118 37 C 119 32 125 31 136 29 L 140 38 L 145 44 L 140 46 C 140 55 135 60 128 59 C 121 57 117 54 115 47 C 112 48 110 45 111 42"),
        ("shadow", "M 133 38 L 139 39 L 138 41 L 133 40 M 135 49 L 140 49 L 137 51"),
    ),
    "arms-raised": (
        ("shadow", "M 83 136 C 93 125 111 128 118 144 C 112 164 101 178 93 194 L 82 238 C 87 244 90 249 86 251 C 77 252 70 244 69 239 L 73 190 L 80 159"),
        ("cloth", "M 106 138 C 115 131 132 134 139 149 C 144 165 135 184 135 194 L 151 239 C 162 242 172 246 171 250 C 166 254 151 250 145 249 C 141 248 142 243 139 237 L 121 203 C 116 190 121 173 115 165"),
        ("skin", "M 95 73 C 86 77 81 81 73 73 L 59 51 L 66 27 C 70 26 75 20 73 16 C 70 17 69 21 66 21 C 62 18 65 9 62 9 C 57 12 59 18 56 24 L 47 49 C 45 56 52 74 65 90 C 74 102 84 104 95 98"),
        ("skin", "M 129 76 C 137 82 143 79 151 66 L 161 44 C 157 41 149 37 149 32 C 151 30 156 36 159 35 C 165 34 170 29 172 33 C 174 38 171 44 169 48 L 161 75 C 156 91 146 105 132 103"),
        ("skin", "M 103 53 L 121 52 C 120 64 126 71 135 76 L 129 91 L 91 85 C 97 74 105 71 103 53"),
        ("mid", "M 91 75 L 99 71 C 101 80 108 84 114 85 C 121 84 125 77 125 72 L 135 77 C 131 89 132 97 138 106 C 129 116 127 125 139 144 C 123 148 114 145 108 140 C 99 136 90 143 80 143 C 88 129 93 121 91 108 C 85 102 88 87 91 75"),
        ("light", "M 93 112 C 104 118 123 112 132 109 C 123 121 128 132 133 140 C 119 141 106 132 88 138"),
        ("hair", "M 100 58 C 91 52 88 41 94 30 C 98 20 110 17 120 20 C 130 24 135 31 132 45 L 121 63"),
        ("skin", "M 102 38 C 112 37 117 33 122 28 C 125 34 126 39 130 43 L 126 46 C 126 54 122 61 116 62 C 108 60 103 56 101 49 C 97 50 96 44 99 42"),
        ("shadow", "M 119 40 L 126 39 L 125 42 L 119 42 M 119 52 L 125 50 L 123 54"),
    ),
    "half-body-portrait": (
        ("hair", "M 65 118 C 53 97 48 75 53 53 C 57 29 78 16 104 19 C 134 20 151 42 147 74 C 146 96 153 118 165 140 C 140 162 106 146 78 139"),
        ("skin", "M 82 96 L 119 101 C 116 118 120 126 138 134 L 125 173 L 68 166 L 62 137 C 78 130 86 117 82 96"),
        ("mid", "M 64 134 C 52 137 32 141 23 157 C 11 173 15 207 12 226 L 9 270 L 196 270 C 196 252 196 227 191 209 C 187 180 180 155 163 147 L 135 132 C 118 145 121 159 102 166 C 88 163 76 154 64 134"),
        ("shadow", "M 25 171 C 30 183 29 201 37 219 L 26 245 L 21 270 L 11 270 C 16 241 16 211 18 194 M 166 157 C 178 175 184 206 184 219 C 165 206 153 210 143 215 L 152 238 C 162 233 176 239 183 248 L 185 270 L 197 270 C 197 229 191 177 166 157"),
        ("cloth", "M 51 173 C 65 183 82 183 95 181 L 123 171 C 116 182 105 185 91 190 C 73 191 62 185 51 173 M 48 247 C 67 246 91 257 127 255 L 148 249 C 136 260 126 261 101 264 C 82 264 64 257 48 247"),
        ("skin", "M 67 57 C 82 58 106 46 119 40 C 125 52 128 67 130 71 C 135 78 140 78 138 84 L 132 87 C 132 101 128 114 118 119 C 101 122 83 111 76 98 C 63 103 62 85 67 82"),
        ("light", "M 110 78 C 113 73 120 74 125 77 L 123 81 C 119 83 114 82 110 78 M 104 108 C 110 109 119 109 125 104 C 121 113 114 115 104 108"),
        ("shadow", "M 108 69 C 117 64 124 65 128 67 L 127 70 C 120 67 115 70 108 71 M 114 77 L 120 77 L 120 81 L 115 81 M 114 100 C 119 97 125 98 130 96 L 128 100 C 123 103 118 103 114 100"),
        ("skin", "M 157 244 C 150 247 143 245 137 238 L 131 217 L 123 193 L 109 169 C 103 162 87 153 91 150 C 94 147 106 155 112 156 L 103 143 C 102 139 105 138 108 141 L 119 152 C 123 152 127 155 130 163 L 148 186 C 155 195 174 219 168 234 C 166 240 162 243 157 244"),
        ("light", "M 124 172 C 136 188 152 210 155 225 C 145 210 134 197 129 186"),
    ),
}

TONES = {
    "hair": (77, 71, 64),
    "shadow": (109, 102, 92),
    "cloth": (148, 139, 125),
    "mid": (186, 176, 158),
    "skin": (223, 212, 191),
    "light": (240, 230, 209),
}


def draw_pose(layers: tuple[tuple[str, str], ...]) -> Image.Image:
    factor = 5 * SUPERSAMPLE
    image = Image.new("RGBA", tuple(size * SUPERSAMPLE for size in SAMPLE_SIZE))
    draw = ImageDraw.Draw(image)
    for tone, contour in layers:
        points: list[tuple[float, float]] = []
        tokens = iter(contour.split())
        for command in tokens:
            if command == "M" and points:
                draw.polygon(points, fill=TONES[tone])
                points = []
            if command in ("M", "L"):
                points.append((float(next(tokens)) * factor, float(next(tokens)) * factor))
            elif command == "C":
                start = points[-1]
                first, second, end = [
                    (float(next(tokens)) * factor, float(next(tokens)) * factor)
                    for _ in range(3)
                ]
                for step in range(1, 21):
                    t = step / 20
                    u = 1 - t
                    points.append(tuple(
                        u**3 * a + 3 * u**2 * t * b + 3 * u * t**2 * c + t**3 * d
                        for a, b, c, d in zip(start, first, second, end)
                    ))
        draw.polygon(points, fill=TONES[tone])
    # Preserve transparent negative space and keep tonal facets continuous at the joins.
    image = image.resize(SAMPLE_SIZE, Image.Resampling.LANCZOS)
    image.putalpha(image.getchannel("A").point(lambda alpha: alpha * 236 // 255))
    return image


def ghost_layer(size: int) -> Image.Image:
    """A lime ghost mark with two punched-out eyes, rendered on transparency."""
    factor = 4
    canvas = Image.new("RGBA", (size * factor, size * factor), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)

    def rect(values: tuple[float, float, float, float]) -> list[float]:
        return [value * factor for value in values]

    draw.ellipse(rect((262, 180, 762, 700)), fill=ACCENT)
    draw.rectangle(rect((262, 440, 762, 760)), fill=ACCENT)
    for center_x in (345, 512, 679):
        radius = 83
        draw.ellipse(
            rect((center_x - radius, 760 - radius, center_x + radius, 760 + radius)),
            fill=ACCENT,
        )
    for eye_x in (430, 594):
        radius = 44
        draw.ellipse(rect((eye_x - radius, 430, eye_x + radius, 518)), fill=(0, 0, 0, 0))

    return canvas.resize((size, size), Image.LANCZOS)


def write_app_icon() -> None:
    size = 1024
    icon = Image.new("RGBA", (size, size), INK)
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, size, size], radius=220, fill=255)
    icon.putalpha(mask)
    icon.alpha_composite(ghost_layer(int(size * 0.78)), (int(size * 0.11), int(size * 0.11)))
    icon.save(ASSETS / "icon.png")

    adaptive = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    adaptive.alpha_composite(ghost_layer(int(size * 0.56)), (int(size * 0.22), int(size * 0.22)))
    adaptive.save(ASSETS / "adaptive-icon.png")

    splash = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
    splash.alpha_composite(ghost_layer(320), (96, 96))
    splash.save(ASSETS / "splash-icon.png")


def write_grain() -> None:
    """Seamless 256px noise tile for the 3% film-grain overlay."""
    noise = Image.effect_noise((256, 256), 46).convert("L")
    grain = Image.merge("RGBA", (noise, noise, noise, Image.new("L", (256, 256), 255)))
    grain.save(ASSETS / "grain.png", optimize=True)


def write_samples() -> None:
    SAMPLES.mkdir(parents=True, exist_ok=True)
    for slug, layers in POSES.items():
        draw_pose(layers).save(SAMPLES / f"{slug}.png", optimize=True)


def main() -> None:
    ASSETS.mkdir(parents=True, exist_ok=True)
    if "--samples-only" not in sys.argv:
        write_app_icon()
        write_grain()
    write_samples()
    print(f"Wrote assets to {ASSETS}")


if __name__ == "__main__":
    main()
