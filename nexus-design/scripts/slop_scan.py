#!/usr/bin/env python3
"""Static scan for AI-slop design patterns in source code (no browser needed).

Scans CSS / HTML / JSX / TSX / Vue / Svelte / Swift / Kotlin / Dart / C# / USS / QML files.
Every rule cites the reason in references/anti-slop.md. Findings are HEURISTIC: a hit means
"justify it or remove it", not automatic failure. Physically-motivated light inside an optical
material (glass rim, specular) is allowed: annotate the line with `nexus-allow: <rule-id> <reason>`.

  python3 scripts/slop_scan.py PATH [PATH...] [--json] [--fail-on major|critical]

Exit code: 0 clean (or below --fail-on), 3 when findings at/above --fail-on exist.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from collections import Counter

EXT = {".css", ".scss", ".less", ".html", ".htm", ".jsx", ".tsx", ".js", ".ts", ".vue", ".svelte", ".astro",
       ".swift", ".kt", ".kts", ".dart", ".cs", ".uss", ".uxml", ".qml", ".mdx"}
SKIP_DIRS = {"node_modules", ".git", "dist", "build", ".next", "vendor", "Library", "Pods", ".venv", "__pycache__"}

EMOJI = re.compile("[\U0001F300-\U0001FAFF\U00002600-\U000027BF\U0001F000-\U0001F2FF⭐⬆↔-↪]")
HEX = re.compile(r"#([0-9a-fA-F]{6})\b")


def hue_sat(hexstr: str):
    r, g, b = (int(hexstr[i:i + 2], 16) / 255 for i in (0, 2, 4))
    mx, mn = max(r, g, b), min(r, g, b)
    if mx == mn:
        return None, 0.0
    d = mx - mn
    s = d / mx
    if mx == r:
        h = (g - b) / d % 6
    elif mx == g:
        h = (b - r) / d + 2
    else:
        h = (r - g) / d + 4
    return h * 60, s


def is_purple_blue_neon(hexstr: str) -> bool:
    h, s = hue_sat(hexstr)
    return h is not None and 200 <= h <= 320 and s >= 0.55


RULES = [
    # id, severity, regex, message
    ("gradient-text", "major", re.compile(r"background-clip\s*:\s*text|bg-clip-text|-webkit-text-fill-color\s*:\s*transparent"),
     "Gradient text. Use a solid semantic label color."),
    ("glow-shadow", "major", re.compile(r"(box|text)-shadow\s*:[^;]*0(px)?\s+0(px)?\s+\d{2,}px[^;]*(rgba?\(\s*(1[0-9]{2}|[5-9]\d|2[0-5]\d)\s*,\s*\d+\s*,\s*2[0-5]\d|#[0-9a-fA-F]{3,8})"),
     "Centered colored glow. Shadows separate layers; they are neutral, offset downward, low opacity."),
    ("tailwind-glow", "major", re.compile(r"\bshadow-(purple|violet|indigo|fuchsia|blue|cyan|pink)-\d{3}"),
     "Colored Tailwind shadow (glow)."),
    ("neon-ring", "major", re.compile(r"\bring-(purple|violet|fuchsia|pink|cyan)-[45]\d\d|border-(purple|violet|fuchsia)-[45]\d\d"),
     "Neon colored ring/border."),
    ("ai-gradient", "major", re.compile(r"(linear|radial|conic)-gradient\([^)]*(purple|violet|indigo|fuchsia|#[78][0-9a-fA-F]{2}[0-9a-fA-F]{0,1}[fF][0-9a-fA-F])", re.I),
     "Decorative purple/indigo gradient. Gradients must be physical (inside a material) or carry data."),
    ("tailwind-gradient", "major", re.compile(r"\bfrom-(purple|violet|indigo|fuchsia|pink)-\d{3}\b.*\bto-(blue|cyan|indigo|purple|pink)-\d{3}"),
     "Decorative Tailwind gradient (from-purple to-blue)."),
    ("infinite-animation", "major", re.compile(r"animation[^;]*\binfinite\b|animate-(pulse|bounce|ping|spin)\b|repeatForever\(|RepeatMode\.Restart|infiniteRepeatable"),
     "Endless animation. Motion must answer an event; only progress indicators may loop."),
    ("blur-without-tint", "minor", re.compile(r"backdrop-filter\s*:\s*blur\(\s*([3-9]\d|\d{3})px"),
     "Very heavy backdrop blur (>=30px) reads as fog, not glass."),
    ("random-font", "major", re.compile(r"font-family\s*:\s*[^;]*\b(Poppins|Montserrat|Orbitron|Space Grotesk|Comic Sans|Lobster|Pacifico|Bebas Neue|Exo 2|Audiowide|Syne)\b", re.I),
     "Off-system display font. Use the platform system font (or Inter as licensed fallback)."),
    ("sf-font-file", "critical", re.compile(r"url\([^)]*SF-?(Pro|Compact|Mono)[^)]*\.(otf|ttf|woff2?)\)", re.I),
     "Bundled Apple SF font file. Apple's font license restricts SF to mockups of Apple-platform UI."),
    ("huge-heading", "minor", re.compile(r"font-size\s*:\s*(clamp\([^)]*,\s*)?([7-9]\d|\d{3})px|text-[7-9]xl\b"),
     "Very large type (>=70px). Needs a functional reason (marketing hero, numeric readout)."),
    ("glass-without-backdrop", "major", re.compile(r"\.([\w-]*glass[\w-]*)\s*\{(?![^}]*backdrop-filter)[^}]*background(-color)?\s*:\s*(#[0-9a-fA-F]{6}\b|rgb\()"),
     "Class named *glass* with an opaque fill and no backdrop: opaque panel posing as Liquid Glass."),
    ("unity-default-ui", "major", re.compile(r"UISprite|Knob\.psd|Background\.psd|InputFieldBackground|LegacyRuntime\.ttf|Arial\.ttf"),
     "Unity default UI sprites/fonts."),
    ("sparkle-copy", "minor", re.compile(r"[\"'>]\s*(✨|🚀|🔥|💡|⚡)\s*\w|New ✨|Powered by AI", re.I),
     "Emoji or hype decoration in copy."),
]


def scan_file(path: str):
    try:
        with open(path, encoding="utf-8", errors="replace") as fh:
            text = fh.read()
    except OSError:
        return [], {}
    findings = []
    lines = text.splitlines()
    for i, line in enumerate(lines, 1):
        allow = re.search(r"nexus-allow:\s*([\w-]+)", line)
        allowed = {allow.group(1)} if allow else set()
        for rid, sev, rx, msg in RULES:
            if rid in allowed:
                continue
            if rx.search(line):
                findings.append({"rule": rid, "severity": sev, "file": path, "line": i, "message": msg, "code": line.strip()[:160]})
        # emoji inside interactive markup / labels
        if "emoji-icon" not in allowed and EMOJI.search(line) and re.search(r"<(button|a|li|nav|label|Tab|Button|Text)\b|Button\(|Label\(|\.tabItem|title\s*[:=]", line):
            findings.append({"rule": "emoji-icon", "severity": "critical", "file": path, "line": i,
                             "message": "Emoji used as UI icon/label. Use SF Symbols (Apple) or a licensed icon set (scripts/icon_lookup.py).",
                             "code": line.strip()[:160]})
        # neon purple/blue hex in shadows or borders
        if "neon-color" not in allowed and re.search(r"(shadow|border|outline|glow)", line, re.I):
            for m in HEX.finditer(line):
                if is_purple_blue_neon(m.group(1)) and re.search(r"0(px)?\s+0(px)?\s+\d{2,}px|glow|neon", line, re.I):
                    findings.append({"rule": "neon-color", "severity": "major", "file": path, "line": i,
                                     "message": f"Saturated purple/blue #{m.group(1)} used for glow/border.", "code": line.strip()[:160]})
    # file-level: radius monotony (CSS-like)
    radii = re.findall(r"border-radius\s*:\s*([0-9.]+(?:px|rem))\s*;", text)
    stats = {"radii": Counter(radii)}
    if len(radii) >= 8:
        top, n = Counter(radii).most_common(1)[0]
        if n / len(radii) > 0.8:
            findings.append({"rule": "uniform-radius", "severity": "major", "file": path, "line": 0,
                             "message": f"{n}/{len(radii)} border-radius declarations are {top}. Radius must follow size and nesting (r_inner = r_outer - inset).",
                             "code": ""})
    return findings, stats


def walk(paths):
    for p in paths:
        if os.path.isfile(p):
            yield p
            continue
        for root, dirs, files in os.walk(p):
            dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
            for f in files:
                if os.path.splitext(f)[1].lower() in EXT:
                    yield os.path.join(root, f)


def main(argv=None):
    ap = argparse.ArgumentParser(description="Static AI-slop scan")
    ap.add_argument("paths", nargs="+")
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--fail-on", choices=["minor", "major", "critical"], default="critical")
    a = ap.parse_args(argv)
    allf = []
    for f in walk(a.paths):
        fs, _ = scan_file(f)
        allf.extend(fs)
    order = {"minor": 0, "major": 1, "critical": 2}
    if a.json:
        print(json.dumps(allf, indent=1, ensure_ascii=False))
    else:
        for f in sorted(allf, key=lambda x: (-order[x["severity"]], x["file"], x["line"])):
            print(f"{f['severity']:<8} {f['rule']:<22} {f['file']}:{f['line']}  {f['message']}")
            if f["code"]:
                print(f"         > {f['code']}")
        c = Counter(f["severity"] for f in allf)
        print(f"\n{len(allf)} findings: critical {c['critical']}, major {c['major']}, minor {c['minor']}")
    worst = max((order[f["severity"]] for f in allf), default=-1)
    return 3 if worst >= order[a.fail_on] else 0


if __name__ == "__main__":
    sys.exit(main())
