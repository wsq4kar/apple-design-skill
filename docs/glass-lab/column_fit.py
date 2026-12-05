#!/usr/bin/env python3
"""Rim column profiles at the native capture's scale (1.425 px/pt): native vs the lab twin.
  python3 docs/glass-lab/column_fit.py NATIVE_DARK NATIVE_LIGHT RUN_DIR
Prints each column and the RMS difference; the capture is not part of this repo."""
import sys
import numpy as np
from PIL import Image

K = 1.425
# (native x, native top y, n rows) | (our centre x pt, our top y pt)
COLS = {"capsule": ((200, 1136, 52), (84.5, 40)), "thumb": ((315, 846, 60), (182.5, 150))}


def col(img, x, y0, n):
    return np.asarray(img.convert("L")).astype(float)[y0:y0 + n, x]


def main():
    nd, nl, run = sys.argv[1:4]
    tot = []
    for theme, nat, ours in (("dark", nd, "native-v3"), ("light", nl, "native-light-v3")):
        N = Image.open(nat)
        O = Image.open(f"{run}/{ours}.png"); O = O.resize((int(O.width / 2 * K), int(O.height / 2 * K)), Image.LANCZOS)
        for name, ((nx, ny, n), (ox, oy)) in COLS.items():
            a = col(N, nx, ny, n)
            b = col(O, int(ox * K), int(oy * K) - (1136 - 1136 if name == "capsule" else 0) - 2, n + 4)
            # align on the silhouette: first row darker/brighter than the background by > 8
            def edge(c):
                bg = c[0]
                return next((i for i, v in enumerate(c) if abs(v - bg) > 8), 0)
            ea, eb = edge(a), edge(b)
            m = min(len(a) - ea, len(b) - eb)
            d = a[ea - 1:ea - 1 + m] - b[eb - 1:eb - 1 + m]
            rms = float(np.sqrt(np.mean(d ** 2))); tot.append(rms)
            print(f"{theme:5s} {name:7s} rms {rms:5.1f}\n  native {[int(v) for v in a[ea - 1:ea + 13]]}\n  ours   {[int(v) for v in b[eb - 1:eb + 13]]}")
    print(f"mean rms {np.mean(tot):.1f}")


if __name__ == "__main__":
    main()
