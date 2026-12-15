#!/usr/bin/env python3
"""Generate Android launcher icons and optional splash screens from assets/."""

from __future__ import annotations

import shutil
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

# Ensure sibling module import works regardless of working directory
SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from set_icon_background import set_icon_background  # noqa: E402

DENSITY_SIZES: dict[str, tuple[int, int]] = {
    "mdpi": (48, 108),
    "hdpi": (72, 162),
    "xhdpi": (96, 216),
    "xxhdpi": (144, 324),
    "xxxhdpi": (192, 432),
}

ADAPTIVE_ICON_XML = (
    '<?xml version="1.0" encoding="utf-8"?>\n'
    '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
    '  <background android:drawable="@color/ic_launcher_background" />\n'
    '  <foreground android:drawable="@mipmap/ic_launcher_foreground" />\n'
    '</adaptive-icon>\n'
)

ADAPTIVE_ICON_WITH_MONOCHROME_XML = (
    '<?xml version="1.0" encoding="utf-8"?>\n'
    '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
    '  <background android:drawable="@color/ic_launcher_background" />\n'
    '  <foreground android:drawable="@mipmap/ic_launcher_foreground" />\n'
    '  <monochrome android:drawable="@mipmap/ic_launcher_monochrome" />\n'
    '</adaptive-icon>\n'
)


def _lanczos_filter() -> int:
    resampling = getattr(Image, "Resampling", None)
    if resampling is not None:
        return resampling.LANCZOS
    return Image.LANCZOS


def _circular_crop(image: Image.Image, size: int) -> Image.Image:
    resized = image.resize((size, size), _lanczos_filter()).convert("RGBA")
    supersample = 4
    mask_large = Image.new("L", (size * supersample, size * supersample), 0)
    draw = ImageDraw.Draw(mask_large)
    draw.ellipse((0, 0, size * supersample - 1, size * supersample - 1), fill=255)
    circle_mask = mask_large.resize((size, size), _lanczos_filter())

    existing_alpha = resized.getchannel("A")
    combined_alpha = ImageChops.darker(existing_alpha, circle_mask)
    result = resized.copy()
    result.putalpha(combined_alpha)
    return result


def generate_icons(repo_root: Path | None = None) -> None:
    root = repo_root if repo_root is not None else SCRIPT_DIR.parent
    assets_dir = root / "assets"
    icon_only_path = assets_dir / "icon-only.png"
    icon_foreground_path = assets_dir / "icon-foreground.png"
    icon_monochrome_path = assets_dir / "icon-monochrome.png"
    splash_src_path = assets_dir / "splash.png"

    missing = [p for p in (icon_only_path, icon_foreground_path) if not p.is_file()]
    if missing:
        missing_list = ", ".join(str(p.relative_to(root)) for p in missing)
        raise FileNotFoundError(
            f"Missing required icon source file(s): {missing_list}. "
            "Upload both assets/icon-only.png (1024x1024) and "
            "assets/icon-foreground.png (1024x1024) before running this script."
        )

    res_dir = root / "android" / "app" / "src" / "main" / "res"
    res_dir.mkdir(parents=True, exist_ok=True)

    has_monochrome = icon_monochrome_path.is_file()
    icon_monochrome: Image.Image | None = None
    if has_monochrome:
        with Image.open(icon_monochrome_path) as raw_mono:
            icon_monochrome = raw_mono.convert("RGBA")

    with Image.open(icon_only_path) as raw_only, Image.open(icon_foreground_path) as raw_fg:
        icon_only = raw_only.convert("RGBA")
        icon_foreground = raw_fg.convert("RGBA")

        for density, (launcher_size, foreground_size) in DENSITY_SIZES.items():
            mipmap_dir = res_dir / f"mipmap-{density}"
            mipmap_dir.mkdir(parents=True, exist_ok=True)

            launcher_out = mipmap_dir / "ic_launcher.png"
            icon_only.resize((launcher_size, launcher_size), _lanczos_filter()).save(
                launcher_out, format="PNG"
            )
            print(f"Wrote {launcher_out.relative_to(root)} ({launcher_size}x{launcher_size})")

            round_out = mipmap_dir / "ic_launcher_round.png"
            _circular_crop(icon_only, launcher_size).save(round_out, format="PNG")
            print(f"Wrote {round_out.relative_to(root)} ({launcher_size}x{launcher_size})")

            fg_out = mipmap_dir / "ic_launcher_foreground.png"
            icon_foreground.resize((foreground_size, foreground_size), _lanczos_filter()).save(
                fg_out, format="PNG"
            )
            print(f"Wrote {fg_out.relative_to(root)} ({foreground_size}x{foreground_size})")

            if icon_monochrome is not None:
                mono_out = mipmap_dir / "ic_launcher_monochrome.png"
                icon_monochrome.resize((foreground_size, foreground_size), _lanczos_filter()).save(
                    mono_out, format="PNG"
                )
                print(f"Wrote {mono_out.relative_to(root)} ({foreground_size}x{foreground_size})")

    set_icon_background(root)

    adaptive_xml = ADAPTIVE_ICON_WITH_MONOCHROME_XML if has_monochrome else ADAPTIVE_ICON_XML
    anydpi_dir = res_dir / "mipmap-anydpi-v26"
    anydpi_dir.mkdir(parents=True, exist_ok=True)
    for xml_name in ("ic_launcher.xml", "ic_launcher_round.xml"):
        xml_path = anydpi_dir / xml_name
        xml_path.write_text(adaptive_xml, encoding="utf-8")
        print(f"Wrote {xml_path.relative_to(root)}")

    if splash_src_path.is_file():
        drawable_dir = res_dir / "drawable"
        drawable_dir.mkdir(parents=True, exist_ok=True)
        main_splash = drawable_dir / "splash.png"
        shutil.copy2(splash_src_path, main_splash)
        print(f"Wrote {main_splash.relative_to(root)}")

        for folder in sorted(res_dir.iterdir()):
            if not folder.is_dir():
                continue
            if folder.name.startswith(("drawable-port-", "drawable-land-")):
                target_splash = folder / "splash.png"
                if target_splash.is_file():
                    shutil.copy2(splash_src_path, target_splash)
                    print(f"Wrote {target_splash.relative_to(root)}")


def main() -> int:
    try:
        generate_icons()
    except (FileNotFoundError, ValueError, OSError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
