#!/usr/bin/env python3
"""Render the painted winter scene used on featured.html (body.season-winter).

    python3 tools/winter-scene/render.py                 # write the site images
    python3 tools/winter-scene/render.py --preview DIR   # also keep full-size PNGs

Writes assets/images/seasonal/winter-scene-{day,night}.webp (2160 px wide)
and the @2x versions (4320 px). The painting itself lives in paint.js.
Needs Python Playwright (Chromium) and cwebp on the PATH.
"""
import argparse
import base64
import pathlib
import subprocess
import tempfile

from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUT = ROOT / "assets" / "images" / "seasonal"
VARIANTS = ("day", "night")


def webp(src, dest, width=None):
    cmd = ["cwebp", "-quiet", "-q", "80", "-m", "6", "-sharp_yuv", "-alpha_q", "90"]
    if width:
        cmd += ["-resize", str(width), "0"]
    subprocess.run(cmd + [str(src), "-o", str(dest)], check=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--preview", help="folder for full-size PNG copies")
    ap.add_argument("--only", choices=VARIANTS)
    args = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    errors = []
    with sync_playwright() as p, tempfile.TemporaryDirectory() as tmp:
        try:
            browser = p.chromium.launch()
        except Exception:
            # Playwright's own Chromium may not match this Playwright version;
            # the installed Google Chrome paints the canvas just the same.
            browser = p.chromium.launch(channel="chrome")
        page = browser.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.set_content("<!doctype html><body></body>")
        page.add_script_tag(path=str(HERE / "paint.js"))
        for v in (args.only,) if args.only else VARIANTS:
            data = page.evaluate(
                """(palette) => {
                    const c = document.createElement('canvas');
                    WinterScene.paint(c, { palette, scale: 2 });
                    return c.toDataURL('image/png').split(',')[1];
                }""",
                v,
            )
            if errors:
                raise SystemExit("paint.js failed: " + "; ".join(errors))
            png = pathlib.Path(tmp) / f"{v}.png"
            png.write_bytes(base64.b64decode(data))
            if args.preview:
                (pathlib.Path(args.preview) / f"winter-scene-{v}@2x.png").write_bytes(png.read_bytes())
            webp(png, OUT / f"winter-scene-{v}@2x.webp")
            webp(png, OUT / f"winter-scene-{v}.webp", width=2160)
            for f in (f"winter-scene-{v}.webp", f"winter-scene-{v}@2x.webp"):
                print(f, (OUT / f).stat().st_size // 1024, "KB")
        browser.close()


if __name__ == "__main__":
    main()
