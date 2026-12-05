#!/usr/bin/env python3
"""Extract factual design values from Apple's public Human Interface Guidelines.

Apple serves each HIG page as DocC JSON at
  https://developer.apple.com/tutorials/data/design/human-interface-guidelines/<page>.json
This script reads those pages (from the network, or from a cache directory) and
writes tokens/apple-hig.json containing ONLY values that appear verbatim in the
HIG tables: Dynamic Type sizes, macOS text styles, tracking tables, system color
RGB values (from swatch alt text), minimum control sizes, contrast minimums and
platform default/minimum text sizes. Every group records its source URL.

Usage:
  python3 scripts/extract_hig_tokens.py                 # fetch live, write tokens/apple-hig.json
  python3 scripts/extract_hig_tokens.py --cache DIR     # read DIR/hig-<page>.json, fetch missing
  python3 scripts/extract_hig_tokens.py --out PATH

Standard library only. Values are facts published by Apple; the HIG text itself
is not copied. Re-run after Apple updates the HIG and diff the output.
"""
from __future__ import annotations

import argparse
import datetime as _dt
import json
import os
import re
import sys
import urllib.request

BASE = "https://developer.apple.com/tutorials/data/design/human-interface-guidelines/"
HUMAN = "https://developer.apple.com/design/human-interface-guidelines/"
PAGES = ["typography", "color", "accessibility"]


def load(page: str, cache: str | None) -> dict:
    if cache:
        path = os.path.join(cache, f"hig-{page}.json")
        if os.path.exists(path):
            with open(path, encoding="utf-8") as fh:
                return json.load(fh)
    req = urllib.request.Request(BASE + page + ".json", headers={"User-Agent": "nexus-design-token-extractor"})
    with urllib.request.urlopen(req, timeout=30) as resp:  # noqa: S310 (fixed Apple host)
        data = json.load(resp)
    if cache:
        os.makedirs(cache, exist_ok=True)
        with open(os.path.join(cache, f"hig-{page}.json"), "w", encoding="utf-8") as fh:
            json.dump(data, fh)
    return data


def inline_text(items) -> str:
    out = []
    for x in items or []:
        t = x.get("type")
        if t == "text":
            out.append(x["text"])
        elif t in ("emphasis", "strong", "newTerm"):
            out.append(inline_text(x.get("inlineContent")))
        elif t == "codeVoice":
            out.append(x["code"])
        elif t == "reference":
            out.append(x.get("identifier", "").rsplit("/", 1)[-1])
        elif t == "image":
            out.append("IMG:" + x.get("identifier", ""))
    return "".join(out).strip()


def cell_text(cell) -> str:
    return " ".join(inline_text(b.get("inlineContent")) for b in cell if b.get("type") == "paragraph").strip()


def walk(blocks, ctx, out):
    """Yield (heading_path, table_rows) for every table, tracking enclosing headings."""
    for b in blocks:
        t = b.get("type")
        if t == "heading":
            level = b.get("level", 2)
            if b["text"].lower().endswith("tracking values"):
                level = 3.5  # sticky: family headings (level 4) nest under it
            ctx[:] = [h for h in ctx if h[0] < level] + [(level, b["text"])]
        elif t == "table":
            rows = [[cell_text(c) for c in row] for row in b["rows"]]
            out.append(([h[1] for h in ctx], rows))
        elif t == "tabNavigator":
            for tab in b["tabs"]:
                walk(tab["content"], list(ctx) + [(9, "TAB:" + tab["title"])], out)
        elif t == "row":
            for col in b["columns"]:
                walk(col["content"], ctx, out)


def tables(doc) -> list:
    out: list = []
    for sec in doc.get("primaryContentSections", []):
        walk(sec.get("content", []), [], out)
    return out


def num(s: str):
    s = s.replace("−", "-").replace("+", "").strip()
    try:
        return int(s) if re.fullmatch(r"-?\d+", s) else float(s)
    except ValueError:
        return s


def rows_to_dicts(rows):
    head = rows[0]
    return [dict(zip(head, r)) for r in rows[1:]]


def extract_typography(doc):
    res = {"source": HUMAN + "typography", "dynamicType": {}, "textStyles": {}, "tracking": {}, "platformTextSize": {}}
    for path, rows in tables(doc):
        hp = " / ".join(path)
        head = rows[0] if rows else []
        if head[:3] == ["Platform", "Default size", "Minimum size"]:
            for r in rows[1:]:
                res["platformTextSize"][r[0]] = {"default_pt": num(r[1].split()[0]), "minimum_pt": num(r[2].split()[0])}
        elif head and head[0] in ("Style", "Text style") and "Size (points)" in head:
            styles = {}
            for d in rows_to_dicts(rows):
                styles[d[head[0]]] = {
                    "weight": d.get("Weight"),
                    "size_pt": num(d["Size (points)"]),
                    "leading_pt": num(d.get("Leading (points)") or d.get("Line height (points)") or ""),
                    "emphasized_weight": d.get("Emphasized weight"),
                }
            platform_heading = next((p for p in reversed(path) if p.startswith(("iOS", "macOS", "tvOS", "watchOS"))), path[-1])
            size_heading = path[-1]
            if platform_heading == size_heading:
                res["textStyles"][platform_heading] = styles
            else:
                res["dynamicType"].setdefault(platform_heading, {})[size_heading] = styles
        elif head[:2] == ["Size (points)", "Tracking (1/1000 em)"]:
            family = next((p[4:] for p in reversed(path) if p.startswith("TAB:")), None) or path[-1]
            platform = next((p for p in path if p.lower().endswith("tracking values") and p != "Tracking values"), hp)
            if family == platform:  # macOS / tvOS tables have no family tab: they use SF Pro
                family = "SF Pro"
            res["tracking"].setdefault(platform, {})[family] = [
                {"size_pt": num(r[0]), "tracking_em_1000": num(r[1]), "tracking_pt": num(r[2])} for r in rows[1:]
            ]
    return res


RGB = re.compile(r"R-(\d+),\s*G-(\d+),\s*B-(\d+)")


def extract_color(doc):
    refs = doc.get("references", {})
    res = {"source": HUMAN + "color", "note": "RGB values read from the alt text of Apple's swatch images (sRGB, 0-255).", "system": {}, "systemGray_iOS": {}}
    for path, rows in tables(doc):
        head = rows[0]
        if len(head) == 6 and head[2] == "Default (light)":
            key = "system" if head[1] == "SwiftUI API" else "systemGray_iOS"
            for r in rows[1:]:
                entry = {"api": r[1]}
                for col, label in zip(r[2:], ["light", "dark", "increasedContrastLight", "increasedContrastDark"]):
                    ident = col.replace("IMG:", "").strip()
                    alt = refs.get(ident, {}).get("alt", "") or ""
                    m = RGB.search(alt)
                    if m:
                        rgb = tuple(int(v) for v in m.groups())
                        entry[label] = "#%02X%02X%02X" % rgb
                res[key][r[0]] = entry
    return res


def extract_accessibility(doc):
    res = {"source": HUMAN + "accessibility", "contrastMinimums": [], "controlSize": {}}
    for path, rows in tables(doc):
        head = rows[0]
        if head[:3] == ["Text size", "Text weight", "Minimum contrast ratio"]:
            res["contrastMinimums"] = [{"text_size": r[0], "weight": r[1], "ratio": r[2]} for r in rows[1:]]
        elif head[:3] == ["Platform", "Default control size", "Minimum control size"]:
            for r in rows[1:]:
                res["controlSize"][r[0]] = {"default": r[1], "minimum": r[2]}
    return res


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    here = os.path.dirname(os.path.abspath(__file__))
    ap.add_argument("--cache", help="directory with cached hig-<page>.json files")
    ap.add_argument("--out", default=os.path.join(here, "..", "tokens", "apple-hig.json"))
    args = ap.parse_args(argv)
    docs = {p: load(p, args.cache) for p in PAGES}
    out = {
        "$schema_note": "Facts extracted from Apple HIG DocC JSON by scripts/extract_hig_tokens.py. Do not hand-edit; re-run the script.",
        "extracted": _dt.date.today().isoformat(),
        "typography": extract_typography(docs["typography"]),
        "color": extract_color(docs["color"]),
        "accessibility": extract_accessibility(docs["accessibility"]),
    }
    # sanity checks: fail loudly instead of writing a half-empty file
    problems = []
    if "Large (default)" not in out["typography"]["dynamicType"].get("iOS, iPadOS Dynamic Type sizes", {}):
        problems.append("iOS Large (default) Dynamic Type table not found")
    if len(out["color"]["system"]) < 10:
        problems.append("system color table incomplete")
    for group in ("system", "systemGray_iOS"):
        for cname, entry in out["color"][group].items():
            missing = [k for k in ("light", "dark", "increasedContrastLight", "increasedContrastDark") if k not in entry]
            if missing:
                problems.append(f"color {group}.{cname}: swatch values missing {missing}")
    if not out["accessibility"]["controlSize"]:
        problems.append("control size table not found")
    if problems:
        print("extract_hig_tokens: HIG structure changed:\n  " + "\n  ".join(problems), file=sys.stderr)
        return 2
    with open(args.out, "w", encoding="utf-8") as fh:
        json.dump(out, fh, indent=2, ensure_ascii=False)
        fh.write("\n")
    print(f"wrote {os.path.relpath(args.out)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
