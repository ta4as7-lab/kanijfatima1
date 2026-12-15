#!/usr/bin/env python3
"""Write Android adaptive icon background color resource."""

from __future__ import annotations

import re
import sys
from pathlib import Path

DEFAULT_BACKGROUND_COLOR = "#E2136E"
HEX_COLOR_RE = re.compile(r"^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$")


def read_background_color(repo_root: Path) -> str:
    color_file = repo_root / "assets" / "icon-background-color.txt"
    if not color_file.exists():
        return DEFAULT_BACKGROUND_COLOR

    raw_value = color_file.read_text(encoding="utf-8").strip()
    if not raw_value:
        return DEFAULT_BACKGROUND_COLOR

    if not raw_value.startswith("#"):
        raw_value = f"#{raw_value}"

    if not HEX_COLOR_RE.match(raw_value):
        raise ValueError(
            f"Invalid hex color '{raw_value}' in {color_file}. "
            "Expected #RRGGBB or #AARRGGBB (for example #E2136E)."
        )

    return raw_value.upper()


def set_icon_background(repo_root: Path | None = None) -> Path:
    root = repo_root if repo_root is not None else Path(__file__).resolve().parent.parent
    color = read_background_color(root)

    values_dir = root / "android" / "app" / "src" / "main" / "res" / "values"
    values_dir.mkdir(parents=True, exist_ok=True)

    output_path = values_dir / "ic_launcher_background.xml"
    xml_content = (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        "<resources>\n"
        f'  <color name="ic_launcher_background">{color}</color>\n'
        "</resources>\n"
    )
    output_path.write_text(xml_content, encoding="utf-8")
    print(f"Wrote {output_path.relative_to(root)} ({color})")
    return output_path


def main() -> int:
    try:
        set_icon_background()
    except ValueError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
