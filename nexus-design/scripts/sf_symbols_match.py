#!/usr/bin/env python3
"""Recover a LOCAL SF Symbols name -> codepoint map by geometry, without decrypting anything.

SF Symbols 27 keeps its name<->codepoint tables encrypted (see scripts/sf_symbols_local.py). But if you
have a folder of *named* SVG exports of the symbols (for example exported from the SF Symbols app on a
Mac, or an older export such as github.com/brendanballon/sfsymbols-svg, SF Symbols 7), every name can be
found again by comparing its outline with the unnamed PUA glyphs in YOUR installed SF-Pro.ttf:

  pass 1  exact:  same point sequence after bbox normalisation (max error < 0.004)
  pass 2  raster: 64 px shortlist, then 192 px IoU >= 0.95 and >= 0.01 ahead of the runner-up
                  (twins with identical outlines allowed); 'redrawn': IoU >= 0.85 with a >= 0.25 lead,
                  for symbols Apple redrew between releases (listed separately in the output)

The result goes to ~/.local/share/nexus-design/sf-symbols.json (never into the skill or a project) and
is used by components/sf-symbol.js (<nx-symbol>) to draw symbols with the SF Pro font itself, so all
nine weights, three scales and the text baseline are exact.

  python3 scripts/sf_symbols_match.py --svg-dir ~/sfsymbols-svg/symbols
  python3 scripts/sf_symbols_match.py --svg-dir DIR --font ~/.local/share/fonts/SF-Pro/SF-Pro.ttf --out map.json

Requires fontTools, numpy, pycairo. Apple's SF Symbols terms apply (Apple-platform UI only; not for
app icons, logos or trademarks). Names exported from an older release can miss newer symbols.
"""
from __future__ import annotations

import argparse
import collections
import glob
import json
import os
import re
import sys

OUT = os.path.expanduser("~/.local/share/nexus-design/sf-symbols.json")
NUM = re.compile(r"-?\d+(?:\.\d+)?(?:e-?\d+)?", re.I)
R = 64


def find_font() -> str | None:
    for pat in ("~/.local/share/fonts/**/SF-Pro.ttf", "/usr/share/fonts/**/SF-Pro.ttf", "/Library/Fonts/SF-Pro.ttf"):
        hits = glob.glob(os.path.expanduser(pat), recursive=True)
        if hits:
            return hits[0]
    return None


def svg_segments(path: str):
    """[(cmd, [points])] from an SVG made of M/L/Q/C/Z absolute commands (first <path> d)."""
    text = open(path, encoding="utf-8").read()
    m = re.search(r"""\sd=(['"])(.*?)\1""", text, re.S)
    if not m:
        return []
    segs = []
    for cmd, args in re.findall(r"([MLQCZmlqcz])([^MLQCZmlqcz]*)", m.group(2)):
        if cmd.islower():
            return []          # relative commands: not produced by the exporters we target
        v = [float(x) for x in NUM.findall(args)]
        segs.append((cmd, [(v[i], v[i + 1]) for i in range(0, len(v) - 1, 2)]))
    return segs


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--svg-dir", required=True)
    ap.add_argument("--font", default=None)
    ap.add_argument("--out", default=OUT)
    a = ap.parse_args(argv)
    try:
        from fontTools.ttLib import TTFont
        from fontTools.pens.basePen import BasePen
        import numpy as np
        import cairo
    except ImportError as e:
        sys.exit(f"missing dependency: {e.name} (pip install fonttools numpy pycairo)")
    font = a.font or find_font()
    if not font:
        sys.exit("SF-Pro.ttf not found; install SF Pro locally (developer.apple.com/fonts) or pass --font")

    f = TTFont(font)
    gs = f.getGlyphSet()
    rev = {g: c for c, g in f.getBestCmap().items() if c >= 0x100000}

    class Seg(BasePen):
        def __init__(s, glyphset):
            super().__init__(glyphset)
            s.segs = []
        def _moveTo(s, p): s.segs.append(("M", [p]))
        def _lineTo(s, p): s.segs.append(("L", [p]))
        def _qCurveToOne(s, p1, p2): s.segs.append(("Q", [p1, p2]))
        def _curveToOne(s, p1, p2, p3): s.segs.append(("C", [p1, p2, p3]))
        def _closePath(s): s.segs.append(("Z", []))

    def pts(segs):
        return [p for _, ps in segs for p in ps]

    def norm(points):
        xs = [p[0] for p in points]; ys = [p[1] for p in points]
        x0, y0 = min(xs), min(ys)
        w = (max(xs) - x0) or 1.0; h = (max(ys) - y0) or 1.0
        return [((x - x0) / w, (y - y0) / h) for x, y in points], w / h, (x0, y0, w, h)

    def raster(segs, box, R=R):
        x0, y0, w, h = box
        k = (R - 4) / max(w, h)
        ox = (R - w * k) / 2; oy = (R - h * k) / 2
        surf = cairo.ImageSurface(cairo.FORMAT_A8, R, R)
        cr = cairo.Context(surf)
        cr.set_fill_rule(cairo.FILL_RULE_WINDING)
        T = lambda p: (ox + (p[0] - x0) * k, R - (oy + (p[1] - y0) * k))
        cur = (0, 0)
        for cmd, ps in segs:
            if cmd == "M": cr.move_to(*T(ps[0])); cur = ps[0]
            elif cmd == "L": cr.line_to(*T(ps[0])); cur = ps[0]
            elif cmd == "Q":
                (c1, e) = ps
                q1 = (cur[0] + 2 / 3 * (c1[0] - cur[0]), cur[1] + 2 / 3 * (c1[1] - cur[1]))
                q2 = (e[0] + 2 / 3 * (c1[0] - e[0]), e[1] + 2 / 3 * (c1[1] - e[1]))
                cr.curve_to(*T(q1), *T(q2), *T(e)); cur = e
            elif cmd == "C": cr.curve_to(*T(ps[0]), *T(ps[1]), *T(ps[2])); cur = ps[2]
            elif cmd == "Z": cr.close_path()
        cr.fill()
        buf = np.frombuffer(surf.get_data(), dtype=np.uint8).reshape(R, surf.get_stride())[:, :R]
        return buf > 127

    exact_index = collections.defaultdict(list)
    glyphs = []   # (cp, aspect, raster)
    fine_src, fine_cache = {}, {}

    def fine(cp):
        if cp not in fine_cache:
            fine_cache[cp] = raster(*fine_src[cp], R=192).reshape(-1)
        return fine_cache[cp]
    for g in gs.keys():
        if not g.endswith(".large"):
            continue
        cp = rev.get(g[:-6] + ".medium")
        if cp is None:
            continue
        pen = Seg(gs); gs[g].draw(pen)
        p = pts(pen.segs)
        if len(p) < 2:
            continue
        n, ar, box = norm(p)
        exact_index[(len(n), round(ar, 2))].append((cp, n))
        glyphs.append((cp, ar, raster(pen.segs, box)))
        fine_src[cp] = (pen.segs, box)
    if not glyphs:
        sys.exit(f"{font}: no SF Symbols glyphs (uniXXXXXX.large) found")
    G = np.stack([r for _, _, r in glyphs]).reshape(len(glyphs), -1)
    GA = np.array([ar for _, ar, _ in glyphs])
    GC = [cp for cp, _, _ in glyphs]
    Gsum = G.sum(1)

    mapping, how, missing = {}, {}, []
    files = sorted(glob.glob(os.path.join(os.path.expanduser(a.svg_dir), "*.svg")))
    if not files:
        sys.exit(f"no .svg files in {a.svg_dir}")
    for path in files:
        name = os.path.basename(path)[:-4]
        segs = svg_segments(path)
        p = pts(segs)
        if len(p) < 2:
            missing.append(name); continue
        n, ar, box = norm(p)
        best = None
        for key in ((len(n), round(ar, 2)), (len(n), round(ar - 0.01, 2)), (len(n), round(ar + 0.01, 2))):
            for cp, m in exact_index.get(key, []):
                err = max(max(abs(u[0] - v[0]), abs(u[1] - v[1])) for u, v in zip(n, m))
                if err < 0.004 and (best is None or err < best[1]):
                    best = (cp, err)
        if best:
            mapping[name] = best[0]; how[name] = "exact"; continue
        r = raster(segs, box).reshape(-1)
        cand = np.where(np.abs(GA - ar) < 0.08 * max(ar, 1.0))[0]
        if len(cand) == 0:
            missing.append(name); continue
        inter = (G[cand] & r).sum(1)
        iou = inter / (Gsum[cand] + r.sum() - inter + 1e-9)
        order = np.argsort(-iou)
        top = iou[order[0]]
        second = iou[order[1]] if len(order) > 1 else 0.0
        # refine the best few at 192 px: separates near shapes (app = squircle vs square = rounded rect)
        top_cps = [GC[cand[i]] for i in order[:6]]
        rf = raster(segs, box, R=192).reshape(-1)
        fiou = []
        for cp in top_cps:
            g = fine(cp)
            inter = (g & rf).sum()
            fiou.append(inter / (g.sum() + rf.sum() - inter + 1e-9))
        fo = sorted(range(len(top_cps)), key=lambda i: -fiou[i])
        best_cp, f1 = top_cps[fo[0]], fiou[fo[0]]
        f2 = fiou[fo[1]] if len(fo) > 1 else 0.0
        # duplicate glyphs (arrow.left / arrow.backward: one outline, two codepoints) tie; a tie between
        # rasters that are themselves near-identical is not ambiguous
        twin = False
        if len(fo) > 1:
            g1, g2 = fine(best_cp), fine(top_cps[fo[1]])
            twin = (g1 & g2).sum() / ((g1 | g2).sum() + 1e-9) >= 0.985
        if f1 >= 0.95 and (f1 - f2 >= 0.01 or twin):
            mapping[name] = best_cp; how[name] = f"raster {f1:.3f}"
        elif f1 >= 0.85 and f1 - f2 >= 0.25:
            # one clear candidate, art redrawn since the export (e.g. wifi in SF Symbols 27)
            mapping[name] = best_cp; how[name] = f"redrawn {f1:.3f}"
        else:
            missing.append(name)

    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    json.dump({
        "source": f"geometry match of named SVGs ({os.path.abspath(a.svg_dir)}) against {os.path.basename(font)} "
                  "PUA glyphs; nothing decrypted. Local use only, Apple SF Symbols terms apply.",
        "method": {k: sum(1 for v in how.values() if v.split()[0] == k) for k in ("exact", "raster", "redrawn")},
        "redrawn": sorted(k for k, v in how.items() if v.startswith("redrawn")),
        "unmatched": missing,
        "symbols": {k: f"U+{v:06X}" for k, v in sorted(mapping.items())},
    }, open(a.out, "w"), indent=0)
    shared = sum(1 for c in collections.Counter(mapping.values()).values() if c > 1)
    print(f"wrote {a.out}: {len(mapping)}/{len(files)} names "
          f"(exact {sum(1 for v in how.values() if v == 'exact')}, raster {sum(1 for v in how.values() if v.startswith('raster'))}, "
          f"redrawn {sum(1 for v in how.values() if v.startswith('redrawn'))}, "
          f"unmatched {len(missing)}; {shared} codepoints carry aliases)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
