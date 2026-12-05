# Geometry — continuous corners, squircles, concentric shapes

## Facts

- Apple shapes use **continuous curvature** corners: `RoundedRectangle(cornerRadius:style: .continuous)`
  (`RoundedCornerStyle.continuous`, iOS 13+), `CALayer.cornerCurve = .continuous`.
- iOS/macOS 26 introduce **concentricity**: `ConcentricRectangle` and `containerShape(_:)` make inner
  corners concentric with their container (and ultimately the device corners). App icons are masked to
  match the curvature of other rounded elements and the device bezel (HIG App icons).
- `glassEffect` default shape is a capsule; larger components use rounded rectangles.

## Concentric rule (geometry, not taste)

Two nested rounded rectangles look parallel when they share a corner center:

    r_inner = max(r_outer − inset, r_min)

with `inset` the distance between the edges. Inner radius larger than `r_outer − inset` produces the
"pillow inside a box" look; much smaller produces a pinched corner. `visual_audit.mjs` flags inner > outer.
Circles/capsules are exempt (they follow their own size).

## Radius by size (nexus preset)

| Element | Radius |
|---|---|
| Buttons, tab bars, search fields, segmented controls, chips | capsule (height/2) |
| Text fields (rect style), menu item highlight | 10 px |
| Menus, popovers | 14 px (items inside: 14 − 6 = 8 px) |
| Inset grouped lists (iOS 27, measured) | 26 px |
| Cards | 22 px |
| Sheets, floating panels | 30 px (top corners) |
| Settings badge icons | ≈23% of size (7 px at 30 px) |
| App icon | system mask — never draw your own mask |

Never use one radius for everything (`uniform-corner-radius` finding when >80% share one value).

## Continuous corners outside Apple platforms

- **CSS**: `border-radius` is circular. Options:
  1. Accept circular corners at small radii (≤ 12 px the difference is ~1 px).
  2. `corner-shape: squircle` (CSS Borders Level 4) — shipped in Chromium (verify `@supports (corner-shape: squircle)`); Safari/Firefox fall back to `border-radius`.
  3. SVG/`clip-path: path()` generated from a superellipse for large static shapes (cards, icons).
     Don't apply clip-path to elements with shadows or focus rings (they get clipped).
- **SwiftUI / UIKit**: always `.continuous` / `cornerCurve = .continuous`.
- **Compose**: `RoundedCornerShape` is circular; for continuous corners use a superellipse `Shape`
  (`GenericShape` path) only where size ≥ 24 dp. AndroidLiquidGlass exposes continuous capsule shapes
  (check its API; see `platforms/android.md`).
- **Unity/shaders**: SDF rounded box `sdRoundBox` (circular) or superellipse SDF
  `|x/a|^n + |y/b|^n = 1` with n ≈ 4–5 approximated by `pow` — keep the AA width in pixels.

Superellipse path (n = 5) for clip-paths:

    x(θ) = a · sgn(cos θ) · |cos θ|^(2/n),  y(θ) = b · sgn(sin θ) · |sin θ|^(2/n)

For rectangles with corners only (not full superellipses), use a "smooth corner" path that blends a
circular arc with tangent curves (Figma's corner smoothing ≈ 60% is a common reference; it is Figma's
model, not Apple's).

## Strokes, hairlines, alignment

- Separators: 0.5 px at 2× (1 device pixel), color `separator`. Inset to text start in lists.
- Align on the pixel grid; icon optical centers may shift 0.5–1 px.
- Glass edges: 1 device-pixel hairline highlight, never a 2 px colored border.
