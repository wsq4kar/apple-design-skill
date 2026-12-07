#!/usr/bin/env python3
"""Visual Quality Score (0-100) calculator. Criteria: references/visual-review.md.

Input: a JSON scorecard written by the reviewer AFTER looking at real screenshots:
{
  "target": "examples/maps-glass",
  "platform": "web",                                            # use "native" for native UI
  "evidence": ["nexus-audit/mobile-light-default.png", "..."],   # required, each file must be a valid PNG
  "audit_report": "nexus-audit/report.json",                     # required for web UIs, from visual_audit.mjs
  "categories": {
    "typography":    {"score": 13, "notes": "..."},              # score within 0..max
    "iconography":   {"score": 9},
    "composition":   {"score": 13},
    "geometry":      {"score": 9},
    "materials":     {"score": 17},                              # or {"na": true, "reason": "..."}
    "motion":        {"na": true, "reason": "static screenshots only"},
    "accessibility": {"score": 9},
    "anti_slop":     {"score": 10}
  },
  "critical_defects": ["..."]                                     # reviewer-found blockers
}

Rules enforced here:
  * Evidence must include valid PNG screenshots.
  * Web requires an audit report. For each reported viewport the audit must cover light and dark
    in Default, Reduce Transparency and Increase Contrast, with a separate screenshot for each run.
  * N/A categories are excluded and the total is normalised to 100.
  * Any critical defect (reviewer list or audit report 'critical') -> status FAIL regardless of score.
  * Pass threshold: 90.
"""
from __future__ import annotations

import argparse
import json
import os
import struct
import sys
import zlib
from itertools import product

MAX = {"typography": 15, "iconography": 10, "composition": 15, "geometry": 10,
       "materials": 20, "motion": 10, "accessibility": 10, "anti_slop": 10}
THRESHOLD = 90.0
SCHEMES = ("light", "dark")
STATES = ("default", "reduced-transparency", "increased-contrast")


def valid_png(path: str) -> bool:
    """Check PNG chunk integrity and the decompressed scanlines without external dependencies."""
    if not os.path.isfile(path):
        return False
    try:
        with open(path, "rb") as file:
            if file.read(8) != b"\x89PNG\r\n\x1a\n":
                return False
            decoder = zlib.decompressobj()
            rows = []
            remaining = 0
            palette = False
            image_data = False
            image_data_ended = False
            while header := file.read(8):
                size, kind = struct.unpack(">I4s", header)
                if size > 64 * 1024 * 1024:
                    return False
                data = file.read(size)
                crc, = struct.unpack(">I", file.read(4))
                if len(data) != size or zlib.crc32(kind + data) != crc:
                    return False
                if not rows:
                    if kind != b"IHDR":
                        return False
                    w, h, depth, color, compression, filtering, interlace = struct.unpack(">IIBBBBB", data)
                    channels, depths = {0: (1, (1, 2, 4, 8, 16)), 2: (3, (8, 16)),
                                        3: (1, (1, 2, 4, 8)), 4: (2, (8, 16)), 6: (4, (8, 16))}[color]
                    if not w or not h or depth not in depths or compression or filtering or interlace not in (0, 1):
                        return False
                    passes = ((0, 0, 1, 1),) if not interlace else (
                        (0, 0, 8, 8), (4, 0, 8, 8), (0, 4, 4, 8), (2, 0, 4, 4),
                        (0, 2, 2, 4), (1, 0, 2, 2), (0, 1, 1, 2))
                    for x, y, dx, dy in passes:
                        if x < w and y < h:
                            stride = 1 + (((w - x + dx - 1) // dx) * channels * depth + 7) // 8
                            rows.append((stride, (h - y + dy - 1) // dy))
                    remaining = sum(stride * count for stride, count in rows)
                    if remaining > 256 * 1024 * 1024:
                        return False
                    pixels = bytearray()
                elif kind == b"PLTE":
                    if palette or image_data or color in (0, 4) or not size or size % 3 or size > 768:
                        return False
                    if color == 3 and size // 3 > 2 ** depth:
                        return False
                    palette = True
                elif kind == b"IDAT":
                    if image_data_ended or (color == 3 and not palette):
                        return False
                    image_data = True
                    decoded = decoder.decompress(data, remaining + 1)
                    pixels.extend(decoded)
                    remaining -= len(decoded)
                    if remaining < 0 or decoder.unused_data:
                        return False
                elif kind == b"IEND":
                    if size or remaining or not decoder.eof or file.read(1):
                        return False
                    offset = 0
                    for stride, count in rows:
                        end = offset + stride * count
                        if any(value > 4 for value in pixels[offset:end:stride]):
                            return False
                        offset = end
                    return True
                else:
                    if kind[0] & 32 == 0:  # unknown critical chunk, including a repeated IHDR
                        return False
                    image_data_ended = image_data
    except (OSError, KeyError, struct.error, zlib.error):
        pass
    return False


def viewport(value):
    if (not isinstance(value, list) or len(value) != 2 or
            any(type(n) is not int or n <= 0 for n in value)):
        raise ValueError("invalid viewport")
    return tuple(value)


def load_audit(path: str) -> list:
    """Validate all required combinations and collect critical findings."""
    try:
        with open(path, encoding="utf-8") as fh:
            audit = json.load(fh)
        runs, found = audit["runs"], audit["critical"]
        viewports = {viewport(entry) for entry in audit["viewports"]}
        if not isinstance(runs, list) or not isinstance(found, list) or not viewports:
            raise ValueError("missing runs, findings or viewports")
        critical = [f"audit:{c.get('run')}:{c.get('kind')}" for c in found]
        covered, screenshots = set(), set()
        for run in runs:
            name = run["name"]
            size = viewport(run["viewport"])
            if size not in viewports:
                raise ValueError(f"{name}: undeclared viewport")
            shot = os.path.realpath(os.path.join(os.path.dirname(path), run["screenshot"]))
            if shot in screenshots or not valid_png(shot):
                critical.append(f"audit:{name}:missing, invalid or reused PNG screenshot")
                continue
            screenshots.add(shot)
            covered.add((size, run["scheme"], run["state"]))
        for (w, h), scheme, state in sorted(set(product(viewports, SCHEMES, STATES)) - covered):
            critical.append(f"audit:evidence-matrix:no {w}x{h} {scheme} {state} run")
        return critical
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as err:
        raise SystemExit(f"vqs: invalid visual audit report {path} ({err})") from None


def compute(card: dict, base_dir: str = ".") -> dict:
    platform = card.get("platform")
    if platform not in ("web", "native"):
        raise SystemExit("vqs: declare platform as web or native")
    rep = card.get("audit_report")
    if platform == "web" and not rep:
        raise SystemExit("vqs: web requires audit_report from visual_audit.mjs")
    evidence = card.get("evidence")
    if not isinstance(evidence, list) or not evidence:
        raise SystemExit("vqs: provide PNG screenshot evidence")
    for shot in evidence:
        if not isinstance(shot, str) or not valid_png(os.path.join(base_dir, shot)):
            raise SystemExit(f"vqs: missing or invalid PNG screenshot: {shot}")
    cats = card.get("categories", {})
    unknown = set(cats) - set(MAX)
    if unknown:
        raise SystemExit(f"vqs: unknown categories {sorted(unknown)}")
    missing = set(MAX) - set(cats)
    if missing:
        raise SystemExit(f"vqs: every category needs a score or an explicit na with reason; missing {sorted(missing)}")
    got = 0.0
    possible = 0
    rows = []
    for name, mx in MAX.items():
        c = cats[name]
        if c.get("na"):
            if not c.get("reason"):
                raise SystemExit(f"vqs: category {name} marked na without a reason")
            rows.append((name, None, mx, c.get("reason")))
            continue
        s = float(c["score"])
        if not 0 <= s <= mx:
            raise SystemExit(f"vqs: {name} score {s} outside 0..{mx}")
        got += s
        possible += mx
        rows.append((name, s, mx, c.get("notes", "")))
    if possible == 0:
        raise SystemExit("vqs: all categories are na")
    total = round(got / possible * 100, 1)
    critical = list(card.get("critical_defects") or [])
    if rep:
        critical += load_audit(os.path.join(base_dir, rep))
    status = "PASS" if total >= THRESHOLD and not critical else "FAIL"
    return {"total": total, "status": status, "threshold": THRESHOLD, "critical": critical, "rows": rows,
            "evidence": evidence, "excluded": [r[0] for r in rows if r[1] is None]}


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("scorecard")
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args(argv)
    with open(a.scorecard, encoding="utf-8") as fh:
        card = json.load(fh)
    res = compute(card, os.path.dirname(os.path.abspath(a.scorecard)))
    if a.json:
        print(json.dumps(res, indent=1))
    else:
        print(f"Visual Quality Score: {res['total']}/100  ->  {res['status']} (threshold {res['threshold']})")
        for name, s, mx, note in res["rows"]:
            shown = "n/a" if s is None else f"{s:g}/{mx}"
            print(f"  {name:<14} {shown:<8} {note}")
        if res["critical"]:
            print("  critical defects (block release):")
            for c in res["critical"]:
                print(f"    - {c}")
        print(f"  evidence: {len(res['evidence'])} file(s)")
    return 0 if res["status"] == "PASS" else 5


if __name__ == "__main__":
    sys.exit(main())
