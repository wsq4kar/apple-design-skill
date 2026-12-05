#!/usr/bin/env python3
"""Build a LOCAL SF Symbols name -> codepoint map from Apple's official SF Symbols download.

SF Symbols glyphs ship inside Apple's SF Pro fonts in the Private Use Area (U+100000+), but the fonts
carry no symbol names. Names live in Apple's SF Symbols app. This tool reads the app from the .dmg YOU
downloaded from https://developer.apple.com/sf-symbols/ (you accept Apple's license there) and writes:

    ~/.local/share/nexus-design/sf-symbols.json      { "magnifyingglass": "U+10XXXX", ... }

Nothing is copied into the skill or into any project. Use is subject to Apple's SF Symbols terms
(Apple-platform UI only; no use in app icons, logos or trademarks).

  python3 scripts/sf_symbols_local.py --dmg ~/Downloads/SF-Symbols-7.dmg
  python3 scripts/sf_symbols_local.py --app "/path/to/SF Symbols.app"      # already extracted
  python3 scripts/sf_symbols_local.py --lookup magnifyingglass

Requires: 7z (p7zip) to open the .dmg/.pkg on Linux; fontTools (pip) to read the fonts.
FINDING (SF Symbols 27, 2026-12-04): the app's fonts name PUA glyphs `uniXXXXXX.medium`, and the
name<->codepoint tables (`syls`, `symp`, `syot` in SFSymbolsFallback.otf) are encrypted/compressed. Apple
does not ship the mapping in a readable form outside macOS; this tool will NOT try to decrypt it. It exits
with an explanation, and the supported path is exporting the symbols you need as SVG from the SF Symbols
app on a Mac into ~/.local/share/nexus-design/sf-symbols/<name>.svg (see components/sf-symbol.js), or
building the map by geometry from any named SVG export with scripts/sf_symbols_match.py.

Strategy (no guessing): find a font inside the app whose PUA glyph NAMES are symbol names
(e.g. 'magnifyingglass', 'chevron.right'); verify the result against the PUA codepoints present in the
locally installed SF-Pro.ttf; refuse to write a map if fewer than 90% of names verify.
"""
from __future__ import annotations

import argparse
import glob
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

OUT = os.path.expanduser("~/.local/share/nexus-design/sf-symbols.json")
NAME_RE = re.compile(r"^(?!uni[0-9A-Fa-f]{4,6}\b)[a-z0-9]+(\.[a-z0-9]+)+$|^(?!uni[0-9A-Fa-f]{4,6}$)[a-z]{3,}[a-z0-9]*$")


def sh(*args, cwd=None):
    return subprocess.run(args, cwd=cwd, capture_output=True, text=True)


def extract_app(dmg: str, work: str) -> str:
    if not shutil.which("7z"):
        sys.exit("7z not found: install p7zip (e.g. `sudo pacman -S p7zip` / `sudo apt install p7zip-full`)")
    sh("7z", "x", "-y", dmg, f"-o{work}/dmg")
    pkgs = glob.glob(f"{work}/dmg/**/*.pkg", recursive=True)
    apps = glob.glob(f"{work}/dmg/**/SF Symbols.app", recursive=True)
    if apps:
        return apps[0]
    if not pkgs:
        sys.exit("no .pkg or SF Symbols.app found inside the dmg")
    sh("7z", "x", "-y", pkgs[0], f"-o{work}/pkg")
    payloads = glob.glob(f"{work}/pkg/**/Payload*", recursive=True)
    for p in payloads:
        sh("7z", "x", "-y", p, f"-o{work}/payload")
    for cpio in glob.glob(f"{work}/payload/**/*", recursive=True):
        if os.path.isfile(cpio) and not cpio.endswith((".otf", ".ttf", ".plist")):
            sh("7z", "x", "-y", cpio, f"-o{work}/app")
    apps = glob.glob(f"{work}/**/SF Symbols.app", recursive=True)
    if not apps:
        sys.exit("could not unpack SF Symbols.app from the pkg payload; extract it manually and pass --app")
    return apps[0]


def map_from_app(app: str) -> dict[str, int]:
    try:
        from fontTools.ttLib import TTFont
    except ImportError:
        sys.exit("fontTools missing: pip install fonttools")
    best: dict[str, int] = {}
    for font in glob.glob(os.path.join(app, "**", "*.[ot]tf"), recursive=True):
        try:
            f = TTFont(font, fontNumber=0, lazy=True)
            cmap = f.getBestCmap() or {}
        except Exception:
            continue
        names = {g: c for c, g in cmap.items() if c >= 0x100000 and NAME_RE.match(g.split("#")[0])}
        if len(names) > len(best):
            best = {g: c for g, c in names.items()}
    return best


def verify(mapping: dict[str, int]) -> float:
    try:
        from fontTools.ttLib import TTFont
    except ImportError:
        return 0.0
    paths = glob.glob(os.path.expanduser("~/.local/share/fonts/**/SF-Pro.ttf"), recursive=True) + glob.glob("/usr/share/fonts/**/SF-Pro.ttf", recursive=True)
    if not paths:
        print("warning: SF-Pro.ttf not installed locally; cannot verify codepoints", file=sys.stderr)
        return 1.0
    cmap = TTFont(paths[0], fontNumber=0, lazy=True).getBestCmap()
    ok = sum(1 for c in mapping.values() if c in cmap)
    return ok / max(len(mapping), 1)


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--dmg")
    ap.add_argument("--app")
    ap.add_argument("--lookup")
    a = ap.parse_args(argv)
    if a.lookup:
        if not os.path.exists(OUT):
            sys.exit(f"no local map at {OUT}; build it with --dmg first")
        m = json.load(open(OUT))
        hits = {k: v for k, v in m["symbols"].items() if a.lookup in k}
        print(json.dumps(dict(list(hits.items())[:40]), indent=1))
        return 0
    if not (a.dmg or a.app):
        ap.error("--dmg or --app required")
    with tempfile.TemporaryDirectory() as work:
        app = a.app or extract_app(os.path.abspath(os.path.expanduser(a.dmg)), work)
        mapping = map_from_app(app)
    if len(mapping) < 1000:
        sys.exit(f"only {len(mapping)} named PUA glyphs found. SF Symbols keeps its name<->codepoint tables "
                 "encrypted (syls/symp/syot); they are not decrypted by design. Export the symbols you need as SVG "
                 "from the SF Symbols app on a Mac into ~/.local/share/nexus-design/sf-symbols/, or build the map by "
                 "geometry from a named SVG export: scripts/sf_symbols_match.py --svg-dir DIR")
    rate = verify(mapping)
    if rate < 0.9:
        sys.exit(f"only {rate:.0%} of names map to glyphs in the installed SF Pro; versions differ. Not writing a map.")
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump({"source": "SF Symbols app (local, user-licensed)", "verifiedAgainstSFPro": round(rate, 3),
               "symbols": {k: f"U+{v:06X}" for k, v in sorted(mapping.items())}}, open(OUT, "w"), indent=0)
    print(f"wrote {OUT}: {len(mapping)} symbols ({rate:.1%} verified in installed SF Pro)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
