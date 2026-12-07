#!/usr/bin/env python3
"""WCAG 2.x contrast checker with alpha compositing, and HIG thresholds.

  python3 scripts/contrast.py "#FFFFFF" "#0088FF"
  python3 scripts/contrast.py "rgba(60,60,67,0.6)" "#FFFFFF" --size 15
  python3 scripts/contrast.py --tokens          # check text roles in tokens/nexus.css pairs

Thresholds (Apple HIG > Accessibility, which uses WCAG AA): text needs 4.5:1. Large text
(18 pt or 14 pt bold) needs 3:1. Foreground alpha is composited over the background first.
APCA is not implemented here (its reference code is under a restrictive license); see
references/accessibility.md.
"""
from __future__ import annotations

import argparse
import re
import sys


def parse(c: str):
    c = c.strip()
    m = re.fullmatch(r"#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})", c)
    if m:
        h = m.group(1)
        if len(h) == 3:
            h = "".join(ch * 2 for ch in h)
        r, g, b = (int(h[i:i + 2], 16) for i in (0, 2, 4))
        a = int(h[6:8], 16) / 255 if len(h) == 8 else 1.0
        return r, g, b, a
    m = re.fullmatch(r"rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)", c)
    if m:
        a = m.group(4)
        alpha = 1.0 if a is None else (float(a[:-1]) / 100 if a.endswith("%") else float(a))
        return float(m.group(1)), float(m.group(2)), float(m.group(3)), alpha
    raise ValueError(f"unsupported color: {c}")


def composite(fg, bg):
    a = fg[3]
    return tuple(fg[i] * a + bg[i] * (1 - a) for i in range(3))


def rel_lum(rgb):
    def ch(v):
        v /= 255
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    r, g, b = (ch(v) for v in rgb[:3])
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def ratio(fg: str, bg: str) -> float:
    b = parse(bg)
    if b[3] < 1:
        b = composite(b, (255, 255, 255, 1)) + (1.0,)
    f = composite(parse(fg), b)
    l1, l2 = sorted((rel_lum(f), rel_lum(b)), reverse=True)
    return (l1 + 0.05) / (l2 + 0.05)


def required(size_pt: float, bold: bool) -> float:
    return 3.0 if size_pt >= 18 or (bold and size_pt >= 14) else 4.5


TOKEN_PAIRS = [  # (label, fg var, bg var, size pt, bold)
    ("label on systemBackground", "label", "system-background", 17, False),
    ("textSecondary on systemBackground", "text-secondary", "system-background", 15, False),
    ("textSecondary on groupedBackground", "text-secondary", "system-grouped-background", 13, False),
    ("textSecondary on secondaryGroupedBackground", "text-secondary", "secondary-system-grouped-background", 15, False),
    ("UIKit secondaryLabel on systemBackground (reference)", "secondary-label", "system-background", 15, False),
    ("accentText on systemBackground", "accent-text", "system-background", 17, False),
    ("white on accentFill", "#FFFFFF", "accent-fill", 17, False),
    ("white on destructiveFill", "#FFFFFF", "destructive-fill", 17, False),
]


def token_check(css_path: str) -> int:
    css = open(css_path, encoding="utf-8").read()
    def block(selector):
        i = css.index(selector)
        j = css.index("}", i)
        return dict(re.findall(r"--nx-([\w-]+):\s*([^;]+);", css[i:j]))
    light = block(':root, :root[data-theme="light"]')
    dark = block(':root[data-theme="dark"]')
    worst = 0
    for mode, vars_ in (("light", light), ("dark", dark)):
        for label, fg, bg, size, bold in TOKEN_PAIRS:
            f = fg if fg.startswith("#") else vars_[fg]
            b = vars_[bg]
            r = ratio(f, b)
            need = required(size, bold)
            ok = "ok  " if r >= need else "FAIL"
            if r < need and "reference" not in label:
                worst = 1
            print(f"{ok} {mode:<5} {r:5.2f}:1 (needs {need}) {label}")
    return worst


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("fg", nargs="?")
    ap.add_argument("bg", nargs="?")
    ap.add_argument("--size", type=float, default=17, help="text size in points (1 pt = 4/3 CSS px)")
    ap.add_argument("--bold", action="store_true")
    ap.add_argument("--tokens", nargs="?", const="tokens/nexus.css")
    a = ap.parse_args(argv)
    if a.tokens:
        return token_check(a.tokens)
    if not (a.fg and a.bg):
        ap.error("fg and bg required")
    r = ratio(a.fg, a.bg)
    need = required(a.size, a.bold)
    print(f"{r:.2f}:1 — {'PASS' if r >= need else 'FAIL'} (needs {need}:1 at {a.size:g}pt{' bold' if a.bold else ''})")
    return 0 if r >= need else 1


if __name__ == "__main__":
    sys.exit(main())
