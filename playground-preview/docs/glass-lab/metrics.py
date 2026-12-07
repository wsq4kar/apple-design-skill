#!/usr/bin/env python3
"""Metrics for the glass lab renders (docs/glass-lab/compare.mjs) and BEFORE | AFTER composites.

  python3 docs/glass-lab/metrics.py RUN_DIR [--compose OUT_DIR]

Reference numbers (luma 0-255) were sampled from a native iOS 27 capture (SwiftUI column of
sdegenaar/liquid_glass_widgets docs/assets/ios27_parity_dark.webp): Regular glass capsule over a #1C1C1E
card: card 28, interior 58, top-edge peak 99, bottom-edge peak 85, outside the flank 19; tab bar top-edge
peak varies along its length with a coefficient of variation of ~0.15.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

APPLE = {"card": 28, "interior": 58, "top": 99, "bottom": 85, "flank_out": 19, "tab_cv": 0.15}
# Column profiles through the element centre (luma), sampled on the same native capture (dark) and its
# light twin (ios27_parity_light.webp). outer_* = just outside the silhouette, top/bottom = brightest of the
# 3 pt inside the rim, body = median at 20-30 % of the height (above the slider track).
REF = {
    "native": {
        "search": {"outer_top": 26, "top": 99, "body": 58, "bottom": 84, "outer_bottom": 25},
        "pill": {"outer_top": 21, "top": 75, "body": 46, "bottom": 76, "outer_bottom": 17},
    },
    "native-light": {
        "search": {"outer_top": 238, "top": 254, "body": 254, "bottom": 254, "outer_bottom": 240},
        "pill": {"outer_top": 231, "top": 251, "body": 238, "bottom": 254, "outer_bottom": 220},
    },
}


def column_profile(Y, rect, dpr):
    x, y, w, h = [v * dpr for v in rect]
    cx = int(x + w * 0.5); t, b = int(round(y)), int(round(y + h)); r3 = 3 * dpr
    body = float(np.median(Y[int(y + h * 0.2):int(y + h * 0.3), int(x + w * 0.4):int(x + w * 0.6)]))
    return {"outer_top": float(Y[t - r3:t - 1, cx].min()), "top": float(Y[t + 1:t + r3, cx].max()), "body": body,
            "bottom": float(Y[b - r3:b - 1, cx].max()), "outer_bottom": float(Y[b + 1:b + r3, cx].min())}


def luma(img):
    a = np.asarray(img.convert("RGB"), dtype=np.float32)
    return 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]


def native_profile(Y, rect, dpr):
    x, y, w, h = [v * dpr for v in rect]
    cx = int(x + w * 0.5)
    col = Y[int(y) - 4 * dpr:int(y + h) + 4 * dpr, cx]
    top = Y[int(y):int(y) + 3 * dpr, cx].max()
    bottom = Y[int(y + h) - 3 * dpr:int(y + h), cx].max()
    interior = float(np.median(Y[int(y + h * 0.4):int(y + h * 0.6), int(x + w * 0.35):int(x + w * 0.45)]))
    card = float(np.median(Y[int(y + h * 0.45):int(y + h * 0.55), int(x) - 10 * dpr:int(x) - 6 * dpr]))
    flank_out = float(Y[int(y + h * 0.5), int(x) - dpr:int(x) + 1].min())
    return {"card": card, "interior": interior, "top": float(top), "bottom": float(bottom), "flank_out": flank_out}


def tab_cv(Y, rect, dpr):
    x, y, w, h = [v * dpr for v in rect]
    peaks = [Y[int(y):int(y) + 3 * dpr, int(xx)].max() for xx in np.linspace(x + h * 0.6, x + w - h * 0.6, 24)]
    peaks = np.array(peaks)
    return float(peaks.std() / max(peaks.mean(), 1e-3)), float(peaks.min()), float(peaks.max())


def rim_vs_middle(Y, rect, dpr, band_css=14):
    """Local contrast (max - min over 6 CSS px) along the middle row: rim band vs middle."""
    x, y, w, h = [v * dpr for v in rect]
    row = Y[int(y + h * 0.5), int(x):int(x + w)]
    win = 6 * dpr
    lc = np.array([row[i:i + win].max() - row[i:i + win].min() for i in range(0, len(row) - win)])
    band = band_css * dpr
    rim = np.concatenate([lc[1 * dpr:band], lc[-band:-1 * dpr]])
    mid = lc[int(len(lc) * 0.35):int(len(lc) * 0.65)]
    return float(rim.mean()), float(mid.mean())


def compose(a, b, out, title):
    A, B = Image.open(a).convert("RGB"), Image.open(b).convert("RGB")
    s = 1000 / A.width if A.width > 1000 else 1
    A = A.resize((int(A.width * s), int(A.height * s)), Image.LANCZOS)
    B = B.resize((int(B.width * s), int(B.height * s)), Image.LANCZOS)
    pad, head = 16, 34
    im = Image.new("RGB", (A.width * 2 + pad * 3, A.height + head + pad), (242, 242, 247))
    d = ImageDraw.Draw(im)
    try:
        f = ImageFont.truetype("DejaVuSans.ttf", 16)
    except OSError:
        f = ImageFont.load_default()
    d.text((pad, 9), f"BEFORE  (optics v2)  {title}", fill=(60, 60, 67), font=f)
    d.text((A.width + pad * 2, 9), "AFTER  (optics v3)", fill=(60, 60, 67), font=f)
    im.paste(A, (pad, head)); im.paste(B, (A.width + pad * 2, head))
    im.save(out, optimize=True)


def main():
    run = Path(sys.argv[1])
    meta = json.loads((run / "meta.json").read_text())
    report = {}
    for eng in ("v2", "v3"):
        r = {}
        k = f"native-{eng}"
        if k in meta:
            Y = luma(Image.open(run / f"{k}.png")); dpr = meta[k]["dpr"]
            prof = native_profile(Y, meta[k]["rects"]["search"], dpr)
            r["native"] = {kk: round(v, 1) for kk, v in prof.items()}
            r["native_err"] = round(float(np.mean([abs(prof[kk] - APPLE[kk]) for kk in ("interior", "top", "bottom", "flank_out")])), 1)
            cv, lo, hi = tab_cv(Y, meta[k]["rects"]["tabs"], dpr)
            r["tab_top_cv"] = round(cv, 3); r["tab_top_range"] = [round(lo), round(hi)]
        for scene in ("lines", "text"):
            k = f"{scene}-{eng}"
            if k in meta:
                Y = luma(Image.open(run / f"{k}.png")); dpr = meta[k]["dpr"]
                for el in ("search", "panel"):
                    rim, mid = rim_vs_middle(Y, meta[k]["rects"][el], dpr)
                    r[f"{scene}_{el}_rim_vs_mid"] = [round(rim, 1), round(mid, 1)]
        errs = []
        for scene, els in REF.items():
            k = f"{scene}-{eng}"
            if k not in meta:
                continue
            Y = luma(Image.open(run / f"{k}.png")); dpr = meta[k]["dpr"]
            for el, ref in els.items():
                prof = column_profile(Y, meta[k]["rects"][el], dpr)
                r[f"{scene}:{el}"] = {kk: round(v) for kk, v in prof.items()}
                errs += [abs(prof[kk] - ref[kk]) for kk in ref]
        if errs:
            r["profile_err"] = round(float(np.mean(errs)), 1)
        report[eng] = r
    report["apple_reference"] = {"capsule": APPLE, "profiles": REF}
    print(json.dumps(report, indent=1))
    if "--compose" in sys.argv:
        out = Path(sys.argv[sys.argv.index("--compose") + 1]); out.mkdir(parents=True, exist_ok=True)
        for k in sorted({k.rsplit("-", 1)[0] for k in meta}):
            if (run / f"{k}-v2.png").exists() and (run / f"{k}-v3.png").exists():
                compose(run / f"{k}-v2.png", run / f"{k}-v3.png", out / f"compare-{k}.png", k)
        (out / "metrics.json").write_text(json.dumps(report, indent=1))


if __name__ == "__main__":
    main()
