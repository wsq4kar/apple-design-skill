#!/usr/bin/env python3
"""Preview the skill's examples on YOUR phone over the local network, with YOUR installed SF Pro and SF Symbols.

A phone has no SF Pro (Android) or only the system font (iOS), so the examples fall back to other fonts
and licensed icon sets and stop looking like the screenshots taken on the design machine. This dev server:

  * serves the skill folder (examples at /examples/...)
  * serves your locally installed SF Pro files from /__local/fonts/ and an @font-face sheet /__local/sf.css,
    injected into every HTML page it serves (only by this server; nothing is added to the files)
  * draws SF Symbols as SVG on demand from your installed SF-Pro.ttf: /__local/symbol/<name>.svg?w=<weight>
    using the local name map (scripts/sf_symbols_match.py). Pages pick them up via window.NEXUS_LOCAL.

Apple's fonts and symbols never leave your machine except to your own devices on your own network; this is
for personal mock-up preview under Apple's terms, not for publishing. Do not run it on an untrusted network.

  python3 scripts/serve_lan.py                 # http://<lan-ip>:8080/examples/settings/index.html
  python3 scripts/serve_lan.py --port 9000 --fonts ~/.local/share/fonts/SF-Pro
"""
from __future__ import annotations

import argparse
import functools
import http.server
import json
import os
import re
import socket
import sys
import threading
import urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAP = os.path.expanduser("~/.local/share/nexus-design/sf-symbols.json")

FACES = [  # family, file prefix, css weights
    ("SF Pro Text", "SF-Pro-Text-", None),
    ("SF Pro Display", "SF-Pro-Display-", None),
    ("SF Pro Rounded", "SF-Pro-Rounded-", None),
]
WEIGHTS = {"Ultralight": 100, "Thin": 200, "Light": 300, "Regular": 400, "Medium": 500, "Semibold": 600, "Bold": 700, "Heavy": 800, "Black": 900}
# names in older exports / other sets -> SF Symbols 27 names present in the map
ALIASES = {"mic.fill": "microphone.fill", "mic": "microphone", "mic.slash.fill": "microphone.slash.fill"}


def lan_ips() -> list[str]:
    """Private IPv4 addresses of this machine, home-network ranges first (VPN/tunnel ranges last)."""
    ips = set()
    try:
        import subprocess
        out = subprocess.run(["ip", "-4", "-o", "addr", "show", "scope", "global"], capture_output=True, text=True).stdout
        ips.update(re.findall(r"inet (\d+\.\d+\.\d+\.\d+)/", out))
    except OSError:
        pass
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))   # no packet is sent; picks the outgoing interface
        ips.add(s.getsockname()[0])
    except OSError:
        pass
    finally:
        s.close()
    rank = lambda ip: (0 if ip.startswith("192.168.") else 1 if ip.startswith("10.") else 2, ip)
    return sorted((ip for ip in ips if not ip.startswith("127.")), key=rank) or ["127.0.0.1"]


class Symbols:
    """SF Symbols outlines from the installed SF-Pro.ttf, instanced per weight on first use."""

    def __init__(self, font_path: str, map_path: str):
        self.font_path = font_path
        self.map = {}
        if os.path.exists(map_path):
            self.map = json.load(open(map_path)).get("symbols", {})
        self.fonts = {}
        self.cache = {}
        self.lock = threading.Lock()

    def _font(self, weight: int):
        from fontTools.ttLib import TTFont
        from fontTools.varLib import instancer
        if weight not in self.fonts:
            f = TTFont(self.font_path)
            if "fvar" in f:
                f = instancer.instantiateVariableFont(f, {"wght": weight, "wdth": 100, "opsz": None}, inplace=True)
            self.fonts[weight] = f
        return self.fonts[weight]

    def svg(self, name: str, weight: int, scale: str) -> bytes | None:
        name = ALIASES.get(name, name)
        cp = self.map.get(name)
        if not cp:
            return None
        key = (name, weight, scale)
        with self.lock:
            if key in self.cache:
                return self.cache[key]
            from fontTools.pens.svgPathPen import SVGPathPen
            from fontTools.pens.boundsPen import BoundsPen
            f = self._font(weight)
            gs = f.getGlyphSet()
            glyph = f.getBestCmap().get(int(cp[2:], 16))
            if glyph is None:
                return None
            if scale in ("small", "large"):
                alt = glyph.rsplit(".", 1)[0] + "." + scale
                glyph = alt if alt in gs else glyph
            bp = BoundsPen(gs); gs[glyph].draw(bp)
            if not bp.bounds:
                return None
            x0, y0, x1, y1 = bp.bounds
            pen = SVGPathPen(gs); gs[glyph].draw(pen)
            # square box centred on the glyph; side fixed at 1.2 cap heights so symbols keep their
            # relative optical size (a tall symbol is not shrunk to the box of a small one)
            cap = getattr(f["OS/2"], "sCapHeight", 1443) or 1443
            side = max(1.2 * cap, x1 - x0, y1 - y0) * 1.04
            cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
            vb = f"{cx - side / 2:.1f} {-(cy + side / 2):.1f} {side:.1f} {side:.1f}"
            out = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" data-sf="{name}" data-weight="{weight}">'
                   f'<path transform="scale(1 -1)" fill="currentColor" d="{pen.getCommands()}"/></svg>').encode()
            self.cache[key] = out
            return out


def make_handler(fonts_dir: str, symbols: Symbols):
    font_files = sorted(os.listdir(fonts_dir)) if os.path.isdir(fonts_dir) else []

    def sf_css() -> str:
        rules = []
        for family, prefix, _ in FACES:
            for fn in font_files:
                m = re.fullmatch(re.escape(prefix) + r"(\w+?)(Italic)?\.otf", fn)
                if not m or m.group(1) not in WEIGHTS:
                    continue
                style = "italic" if m.group(2) else "normal"
                rules.append(f'@font-face{{font-family:"{family}";src:url("/__local/fonts/{fn}") format("opentype");'
                             f'font-weight:{WEIGHTS[m.group(1)]};font-style:{style};font-display:swap}}')
        return "\n".join(rules) + "\n"

    # diagnostics: the page reports which glass path the device actually took (printed by the server)
    diag = r'''<script>window.NEXUS_LOCAL={symbolSvg:"/__local/symbol/",sfFonts:true};
(function(){var errs=[];addEventListener("error",function(e){errs.push(String(e.message||e))});
addEventListener("unhandledrejection",function(e){errs.push("rej: "+String(e.reason))});
function report(){try{var c=document.createElement("canvas"),gl=c.getContext("webgl2"),r="none",hp=null,mx=null;
if(gl){var x=gl.getExtension("WEBGL_debug_renderer_info");r=x?gl.getParameter(x.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);
var f=gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER,gl.HIGH_FLOAT);hp=f&&f.precision;mx=gl.getParameter(gl.MAX_TEXTURE_SIZE)}
var q=function(s){return document.querySelectorAll(s).length};
var d={page:location.pathname,ua:navigator.userAgent,dpr:devicePixelRatio,vw:innerWidth,vh:innerHeight,webgl2:!!gl,renderer:r,highpBits:hp,maxTex:mx,
cssBackdropUrl:CSS.supports("backdrop-filter","url(#a)"),cssBackdrop:CSS.supports("backdrop-filter","blur(2px)"),
brands:(navigator.userAgentData&&navigator.userAgentData.brands||[]).map(function(b){return b.brand}).join(","),
noWebglGlass:document.documentElement.classList.contains("nx-no-webgl-glass"),domGlass:q(".nx-dom-glass"),domFallback:q(".nx-dom-glass--fallback"),
glassHosts:q(".nx-glass-host"),reduceTransparency:matchMedia("(prefers-reduced-transparency: reduce)").matches,
dark:matchMedia("(prefers-color-scheme: dark)").matches,fontText:getComputedStyle(document.body).fontFamily.slice(0,60),
sfLoaded:document.fonts&&document.fonts.check('17px "SF Pro Text"'),errors:errs.slice(0,10)};
navigator.sendBeacon("/__local/diag",JSON.stringify(d))}catch(e){navigator.sendBeacon("/__local/diag",JSON.stringify({fatal:String(e)}))}}
addEventListener("load",function(){setTimeout(report,2500)})})();</script>'''
    inject = '<link rel="stylesheet" href="/__local/sf.css">' + diag

    class Handler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **kw):
            super().__init__(*a, directory=ROOT, **kw)

        def log_message(self, fmt, *args):
            if " 404 " in (fmt % args) or "code 404" in (fmt % args):
                super().log_message(fmt, *args)

        def _send(self, body: bytes, ctype: str, cache: str = "no-cache"):
            self.send_response(200)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", cache)
            self.end_headers()
            self.wfile.write(body)

        def do_POST(self):
            if urllib.parse.urlsplit(self.path).path != "/__local/diag":
                return self.send_error(404)
            n = min(int(self.headers.get("Content-Length", "0") or 0), 65536)
            body = self.rfile.read(n).decode("utf-8", "replace")
            line = f"DIAG {self.client_address[0]} {body}"
            print(line, flush=True)
            with open(os.path.join(os.path.dirname(MAP), "lan-diag.log"), "a") as fh:
                fh.write(line + "\n")
            self.send_response(204); self.end_headers()

        def do_GET(self):
            u = urllib.parse.urlsplit(self.path)
            path = urllib.parse.unquote(u.path)
            if path == "/__local/sf.css":
                return self._send(sf_css().encode(), "text/css")
            if path.startswith("/__local/fonts/"):
                fn = os.path.basename(path)
                if fn in font_files and fn.endswith((".otf", ".ttf")):
                    data = open(os.path.join(fonts_dir, fn), "rb").read()
                    return self._send(data, "font/otf" if fn.endswith(".otf") else "font/ttf", "max-age=86400")
                return self.send_error(404)
            if path.startswith("/__local/symbol/") and path.endswith(".svg"):
                q = urllib.parse.parse_qs(u.query)
                try:
                    w = max(100, min(900, int(q.get("w", ["400"])[0])))
                except ValueError:
                    w = 400
                body = symbols.svg(os.path.basename(path)[:-4], w, q.get("scale", ["medium"])[0])
                return self._send(body, "image/svg+xml", "max-age=3600") if body else self.send_error(404)
            if path.endswith((".html", "/")):
                f = os.path.join(ROOT, path.lstrip("/"))
                if os.path.isdir(f):
                    f = os.path.join(f, "index.html")
                if os.path.isfile(f) and os.path.realpath(f).startswith(ROOT):
                    html = open(f, encoding="utf-8").read()
                    html = html.replace("</head>", inject + "</head>", 1) if "</head>" in html else inject + html
                    return self._send(html.encode(), "text/html; charset=utf-8")
            return super().do_GET()

        def end_headers(self):
            if not self.path.startswith("/__local/"):
                self.send_header("Cache-Control", "no-cache")
            super().end_headers()

    return Handler


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--port", type=int, default=8080)
    ap.add_argument("--bind", default="0.0.0.0")
    ap.add_argument("--fonts", default=os.path.expanduser("~/.local/share/fonts/SF-Pro"))
    a = ap.parse_args(argv)
    font = os.path.join(a.fonts, "SF-Pro.ttf")
    if not os.path.isdir(a.fonts):
        print(f"warning: {a.fonts} not found; pages will use fallback fonts", file=sys.stderr)
    symbols = Symbols(font, MAP)
    if not symbols.map:
        print(f"note: no SF Symbols name map at {MAP} (scripts/sf_symbols_match.py); icons use licensed fallbacks", file=sys.stderr)
    srv = http.server.ThreadingHTTPServer((a.bind, a.port), make_handler(a.fonts, symbols))
    ips = lan_ips()
    print(f"serving {ROOT}")
    for page in ("examples/settings/index.html", "examples/maps-glass/index.html", "examples/glass-bench/index.html"):
        print(f"  http://{ips[0]}:{a.port}/{page}")
    if len(ips) > 1:
        print("  other addresses: " + ", ".join(ips[1:]))
    sys.stdout.flush()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
