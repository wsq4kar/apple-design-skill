#!/usr/bin/env python3
"""Pick the right icon for a meaning, per platform.

  python3 scripts/icon_lookup.py share              # search meaning / SF name / lucide / material
  python3 scripts/icon_lookup.py --platform web settings
  python3 scripts/icon_lookup.py --verify-lucide DIR  # check lucide names exist (DIR = lucide-static/icons)
  python3 scripts/icon_lookup.py --verify-material FILE  # check names against a Material Symbols .codepoints file

Rules (references/sf-symbols.md):
  * Apple platforms: use the SF Symbol via the system API (Image(systemName:), UIImage(systemName:),
    NSImage(systemSymbolName:)). Never ship SF Symbols artwork outside Apple platforms.
  * Web / Electron / Tauri / Qt / Telegram: Lucide (ISC) by default; Material Symbols Rounded (Apache-2.0) for Android.
  * Never use emoji as UI icons.
SF Symbol names in the map were written from Apple's public naming and are NOT machine-verified
(the SF Symbols app is macOS-only); confirm in the SF Symbols app before shipping.
"""
from __future__ import annotations

import argparse
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
MAP = os.path.join(HERE, "..", "tokens", "icon-map.json")
PLATFORM_SET = {"apple": "sf", "ios": "sf", "macos": "sf", "visionos": "sf", "web": "lucide", "electron": "lucide",
                "tauri": "lucide", "qt": "lucide", "telegram": "lucide", "unity": "lucide", "quest": "lucide",
                "android": "material"}


def load():
    with open(MAP, encoding="utf-8") as fh:
        return json.load(fh)


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("query", nargs="?")
    ap.add_argument("--platform", choices=sorted(PLATFORM_SET))
    ap.add_argument("--verify-lucide")
    ap.add_argument("--verify-material")
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args(argv)
    data = load()
    icons = data["icons"]
    if a.verify_lucide or a.verify_material:
        bad = []
        if a.verify_lucide:
            names = {f[:-4] for f in os.listdir(a.verify_lucide) if f.endswith(".svg")}
            bad += [("lucide", i["lucide"]) for i in icons if i["lucide"] not in names]
        if a.verify_material:
            with open(a.verify_material, encoding="utf-8") as fh:
                names = {ln.split()[0] for ln in fh if ln.strip()}
            bad += [("material", i["material"]) for i in icons if i["material"] not in names]
        for kind, name in bad:
            print(f"missing {kind}: {name}")
        print(f"{len(icons)} entries checked, {len(bad)} missing")
        return 1 if bad else 0
    if not a.query:
        ap.error("query required")
    q = a.query.lower()
    hits = [i for i in icons if q in i["meaning"].lower() or q in i["sf"] or q in i["lucide"] or q in i["material"]]
    if not hits:
        print(f"no mapping for '{a.query}'. Search the set directly: https://lucide.dev/icons/?search={a.query} "
              f"or https://fonts.google.com/icons?icon.query={a.query}; do NOT draw a custom SVG or use an emoji.")
        return 1
    if a.json:
        print(json.dumps(hits, indent=1))
        return 0
    for i in hits:
        if a.platform:
            key = PLATFORM_SET[a.platform]
            print(f"{i['meaning']:<28} {key}: {i[key]}")
        else:
            print(f"{i['meaning']:<28} sf: {i['sf']:<34} lucide: {i['lucide']:<22} material: {i['material']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
