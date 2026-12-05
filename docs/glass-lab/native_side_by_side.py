#!/usr/bin/env python3
"""Native iOS 27 capture next to the lab's native twin, same scale (1.425 px/pt like the capture).
  python3 docs/glass-lab/native_side_by_side.py NATIVE_CAPTURE.png|webp OUR_RENDER.png OUT.png
The capture is not shipped with this repo (sdegenaar/liquid_glass_widgets docs/assets/ios27_parity_*.webp)."""
import sys
from PIL import Image

NAT_PX = {"buttons": (58, 1118, 572, 1206), "sliders": (58, 812, 572, 1034), "tabs": (40, 1196, 590, 1312)}
OUR_PT = {"buttons": (8, 26, 386, 88), "sliders": (8, 108, 386, 264), "tabs": (2, 292, 391, 372)}
nat, ours, out = sys.argv[1:4]
N = Image.open(nat).convert("RGB"); O = Image.open(ours).convert("RGB"); k = 2.0  # our render: 2 px/pt
rows = []
for key in ("buttons", "sliders", "tabs"):
    a = N.crop(NAT_PX[key])
    x0, y0, x1, y1 = OUR_PT[key]
    b = O.crop((int(x0 * k), int(y0 * k), int(x1 * k), int(y1 * k)))
    b = b.resize((int(b.width * 1.425 / k), int(b.height * 1.425 / k)), Image.LANCZOS)
    h = max(a.height, b.height)
    row = Image.new("RGB", (a.width + b.width + 12, h), (255, 0, 255)); row.paste(a, (0, 0)); row.paste(b, (a.width + 12, 0))
    rows.append(row)
W = max(r.width for r in rows); H = sum(r.height for r in rows) + 12 * (len(rows) - 1)
im = Image.new("RGB", (W, H), (255, 0, 255)); y = 0
for r in rows: im.paste(r, (0, y)); y += r.height + 12
im.save(out)
