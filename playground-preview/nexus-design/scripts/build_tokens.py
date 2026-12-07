#!/usr/bin/env python3
"""Build tokens/nexus.css (CSS custom properties) from tokens/apple-hig.json + tokens/nexus.tokens.json.

Output supports: light/dark via prefers-color-scheme AND [data-theme="light|dark"],
increased contrast via prefers-contrast: more (Apple "Increased contrast" swatches),
prefers-reduced-transparency, prefers-reduced-motion. Standard library only.

  python3 scripts/build_tokens.py            # writes tokens/nexus.css
  python3 scripts/build_tokens.py --check    # exit 1 if tokens/nexus.css is stale
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, ".."))
sys.path.insert(0, HERE)
from nexus_spring import css_linear, spring_params  # noqa: E402


def kebab(s: str) -> str:
    s = re.sub(r"[()]", "", s).replace(" ", "-")
    s = re.sub(r"(?<!^)(?=[A-Z])", "-", s).lower()
    return re.sub(r"-+", "-", s)


TRACK_SF: list = []


def fallback_tracking(size_pt: float) -> float:
    """Tracking for the non-SF fallback (nexus preset): SF's table is tuned to SF and crushes other fonts."""
    return -0.019 if size_pt >= 28 else -0.014 if size_pt >= 20 else -0.011 if size_pt >= 15 else 0.0


def tracking_for(size_pt: float, table: list) -> float:
    """HIG tracking in em for a point size (nearest row at or below)."""
    best = None
    for row in table:
        if row["size_pt"] <= size_pt:
            best = row
    best = best or table[0]
    return best["tracking_em_1000"] / 1000.0


def build(hig: dict, nx: dict) -> str:
    L, D, LC, DC = [], [], [], []  # light, dark, light-contrast, dark-contrast declarations
    common = []

    # --- system colors (Apple HIG facts)
    for name, v in hig["color"]["system"].items():
        var = f"--nx-{kebab(name)}"
        L.append(f"{var}: {v['light']};"); D.append(f"{var}: {v['dark']};")
        LC.append(f"{var}: {v['increasedContrastLight']};"); DC.append(f"{var}: {v['increasedContrastDark']};")
    for name, v in hig["color"]["systemGray_iOS"].items():
        var = "--nx-" + kebab(name.replace("Gray", "gray").replace("(", "").replace(")", "")).replace("gray-", "gray")
        L.append(f"{var}: {v['light']};"); D.append(f"{var}: {v['dark']};")
        LC.append(f"{var}: {v['increasedContrastLight']};"); DC.append(f"{var}: {v['increasedContrastDark']};")

    # --- semantic colors
    for name, v in nx["color"].items():
        if name.startswith("$"):
            continue
        var = f"--nx-{kebab(name)}"
        L.append(f"{var}: {v['light']};"); D.append(f"{var}: {v['dark']};")
    common.append("--nx-accent: var(--nx-blue);")
    TRACK_SF.clear()
    for name, v in nx.get("textAA", {}).items():
        if name.startswith("$"):
            continue
        var = f"--nx-{kebab(name)}"
        def resolve(val, mode):
            if val.startswith("color.system."):
                _, _, cname, variant = val.split(".")
                return hig["color"]["system"][cname][variant]
            return val
        L.append(f"{var}: {resolve(v['light'], 'light')};"); D.append(f"{var}: {resolve(v['dark'], 'dark')};")

    # --- fonts
    for name, v in nx["font"].items():
        if name.startswith("$"):
            continue
        fam = ", ".join(f'"{f}"' if " " in f else f for f in v["$value"])
        common.append(f"--nx-font-{name}: {fam};")

    # --- type scale (iOS Large default) with HIG tracking
    cat = nx["type"]["iosSizeCategory"]["$value"]
    styles = hig["typography"]["dynamicType"]["iOS, iPadOS Dynamic Type sizes"][cat]
    track = hig["typography"]["tracking"]["iOS, iPadOS, visionOS tracking values"]["SF Pro"]
    wmap = {"Regular": 400, "Medium": 500, "Semibold": 600, "Bold": 700, "Heavy": 800}
    for sname, s in styles.items():
        k = kebab(sname.replace(" ", ""))
        common.append(f"--nx-type-{k}-size: {s['size_pt']}px;")
        common.append(f"--nx-type-{k}-leading: {s['leading_pt']}px;")
        common.append(f"--nx-type-{k}-weight: {wmap[s['weight']]};")
        common.append(f"--nx-type-{k}-weight-emph: {wmap[s['emphasized_weight']]};")
        common.append(f"--nx-type-{k}-tracking: {fallback_tracking(s['size_pt']):.3f}em;")
        TRACK_SF.append(f"--nx-type-{k}-tracking: {tracking_for(s['size_pt'], track):.3f}em;")
    mac = hig["typography"]["textStyles"]["macOS built-in text styles"]
    for sname, s in mac.items():
        k = kebab(sname.replace(" ", ""))
        common.append(f"--nx-mac-{k}-size: {s['size_pt']}px; --nx-mac-{k}-leading: {s['leading_pt']}px; --nx-mac-{k}-weight: {wmap[s['weight']]};")

    # --- spacing, size, radius
    for g in ("space", "size", "radius", "ios27"):
        for name, v in nx[g].items():
            if not name.startswith("$"):
                common.append(f"--nx-{g}-{kebab(name)}: {v['$value']};")

    # --- motion
    for name, v in nx["motion"]["spring"].items():
        easing, ms = css_linear(v["duration"], v["bounce"])
        p = spring_params(v["duration"], v["bounce"])
        common.append(f"/* spring {name}: duration {v['duration']} bounce {v['bounce']} -> stiffness {p['stiffness']:.1f}, damping {p['damping']:.1f} */")
        common.append(f"--nx-spring-{name}: {easing};")
        common.append(f"--nx-spring-{name}-ms: {ms}ms;")
    common.append(f"--nx-motion-reduced-ms: {nx['motion']['reduced']['$value']};")

    # --- materials
    m = nx["material"]
    for var in ("regular", "clear"):
        mv = m[var]
        common.append(f"--nx-glass-{var}-blur: {mv['blurPx']}px; --nx-glass-{var}-saturate: {mv['saturate']}; --nx-glass-{var}-refraction: {mv['refractionPx']}px;")
        L.append(f"--nx-glass-{var}-tint: {mv['tintLight']}; --nx-glass-{var}-rim: {mv['rimLight']};")
        D.append(f"--nx-glass-{var}-tint: {mv['tintDark']}; --nx-glass-{var}-rim: {mv['rimDark']};")
    common.append(f"--nx-glass-clear-dim: {m['clear']['clearDim']};")
    L.append(f"--nx-glass-solid: {m['reducedTransparency']['tintLight']};")
    D.append(f"--nx-glass-solid: {m['reducedTransparency']['tintDark']};")
    L.append(f"--nx-shadow-glass: {nx['shadow']['glass']['$value']}; --nx-shadow-menu: {nx['shadow']['menu']['$value']};")
    D.append(f"--nx-shadow-glass: {nx['shadow']['glassDark']['$value']}; --nx-shadow-menu: {nx['shadow']['glassDark']['$value']};")

    def block(sel, decls, indent="  "):
        return sel + " {\n" + "\n".join(indent + d for d in decls) + "\n}\n"

    out = [
        "/* GENERATED by scripts/build_tokens.py from tokens/apple-hig.json + tokens/nexus.tokens.json. Do not edit by hand. */\n",
        "/* Apple system color values: Apple HIG (Color > Specifications). Semantic label/fill values: UIKit dynamic colors, see tokens/nexus.tokens.json provenance. */\n",
        block(":root", common + ["color-scheme: light dark;"]),
        "/* HIG SF Pro tracking applies only where SF actually renders: Apple devices (-apple-system) or a\n   locally installed SF Pro detected by components/sf-detect.js (html[data-sf]). */\n@supports (font: -apple-system-body) {\n" + block("  :root", TRACK_SF, "    ") + "}\n",
        block(':root[data-sf="true"]', TRACK_SF),
        block(':root, :root[data-theme="light"]', L),
        "@media (prefers-color-scheme: dark) {\n" + block('  :root:not([data-theme="light"])', D, "    ") + "}\n",
        block(':root[data-theme="dark"]', D),
        "@media (prefers-contrast: more) {\n" + block('  :root:not([data-theme="dark"])', LC, "    ") + "}\n",
        "@media (prefers-contrast: more) and (prefers-color-scheme: dark) {\n" + block('  :root:not([data-theme="light"])', DC, "    ") + "}\n",
        "@media (prefers-contrast: more) {\n" + block('  :root[data-theme="dark"]', DC, "    ") + "}\n",
        "@media (prefers-reduced-motion: reduce) {\n  :root { --nx-reduce-motion: 1; }\n}\n",
        "@media (prefers-reduced-transparency: reduce) {\n  :root { --nx-reduce-transparency: 1; }\n}\n",
    ]
    return "".join(out)


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args(argv)
    with open(os.path.join(ROOT, "tokens", "apple-hig.json"), encoding="utf-8") as fh:
        hig = json.load(fh)
    with open(os.path.join(ROOT, "tokens", "nexus.tokens.json"), encoding="utf-8") as fh:
        nx = json.load(fh)
    css = build(hig, nx)
    path = os.path.join(ROOT, "tokens", "nexus.css")
    if args.check:
        cur = open(path, encoding="utf-8").read() if os.path.exists(path) else ""
        if cur != css:
            print("tokens/nexus.css is stale; run scripts/build_tokens.py", file=sys.stderr)
            return 1
        print("tokens/nexus.css up to date")
        return 0
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(css)
    print(f"wrote tokens/nexus.css ({len(css.splitlines())} lines)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
