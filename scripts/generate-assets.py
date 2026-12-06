#!/usr/bin/env python3
"""Generate RawPose's app icons and grain texture."""

from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"

INK = (10, 10, 11, 255)
ACCENT = (232, 255, 90, 255)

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


def main() -> None:
    if "--samples-only" in sys.argv:
        print("Pose studies are maintained separately. No assets were written.")
        return
    ASSETS.mkdir(parents=True, exist_ok=True)
    write_app_icon()
    write_grain()
    print(f"Wrote assets to {ASSETS}")


if __name__ == "__main__":
    main()
