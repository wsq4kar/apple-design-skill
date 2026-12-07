# Color systems — semantic roles, light/dark, increased contrast

## Facts

- System colors (Red, Orange, Yellow, Green, Mint, Teal, Cyan, Blue, Indigo, Purple, Pink, Brown) and
  iOS system grays each have four values: light, dark, increased-contrast light, increased-contrast dark.
  Exact sRGB values: `tokens/apple-hig.json → color.system / color.systemGray_iOS` (extracted from the
  HIG swatches; e.g. Blue light #0088FF, dark #0091FF, IC light #1E6EF4, IC dark #5CB8FF — the 2025
  update changed several values from older iOS releases, don't use remembered hex codes).
- Semantic roles (UIKit/AppKit names): label, secondaryLabel, tertiaryLabel, quaternaryLabel,
  placeholderText, separator, opaqueSeparator, link; system/secondary/tertiary backgrounds; grouped
  backgrounds; fills. The HIG names roles but prints no RGB; `tokens/nexus.tokens.json` carries the
  UIKit runtime values (provenance `uikit-runtime`).
- macOS has its own roles (controlAccentColor, windowBackgroundColor, selectedContentBackgroundColor, …).
- visionOS has no Dark Mode; glass adapts to surroundings. Use vibrancy roles, avoid large opaque areas.
- Liquid Glass color (HIG Color): tint glass sparingly to indicate prominence; let content color show.

## Measured finding (this skill)

UIKit `secondaryLabel` (60,60,67 @ 60%) on white measures **3.44:1** — below WCAG AA 4.5:1 for 15–17 pt
text (`python3 scripts/contrast.py --tokens`). Apple relies on Increase Contrast for compliance.
Cross-platform components in this skill therefore use AA roles: `--nx-text-secondary` (light 78%) and
`--nx-text-tertiary`, `--nx-accent-text` (IC blue in light), `--nx-accent-fill` / `--nx-destructive-fill`
(IC variants, 4.5:1 with white text). Native Apple code keeps system colors.

## Rules

1. Code against **roles**, never raw hex in components. One accent color per product.
2. Status colors carry meaning (red destructive, green on/success, orange warning). Don't use them for
   decoration; never rely on color alone (pair with icon/text/shape).
3. Dark mode is not inverted light mode: backgrounds go to true black/near-black (#000 grouped,
   #1C1C1E elevated), elevation increases lightness, accent shifts slightly lighter.
4. Every pair is checked in both modes and with Increase Contrast (`prefers-contrast: more` → IC values).
5. Gradients: only physical (light inside a material, image overlays for legibility, data encoding).
   Decorative purple→blue gradients are slop.
6. Color on glass: text uses label roles; tints are low-alpha; never colored glows around glass.
7. Large brand color areas belong in content (artwork, hero media), not in chrome.

## Tooling

- `python3 scripts/contrast.py "#fff" "#0088FF"` (alpha-aware) and `--tokens`.
- `visual_audit.mjs` measures contrast against **rendered** pixels (required over glass/media).
- APCA (mentioned by the HIG alongside WCAG) — reference implementation `apca-w3` is under a limited
  W3 license; use it for evaluation only if its terms fit your project.

## Continuity of semantic roles

Compare the same role in adjacent screens and appearances. Apply native dynamic colors to the
intended role and the intended surface. A translucent separator depends on what is beneath it.
An opaque separator provides a stable boundary where the backdrop changes. Measure the rendered
boundary on the actual background at the intended scale. Inset list dividers to their related
content edge. If a boundary carries state or identifies a control, review it with the relevant
non-text contrast criteria. [Lab comparison](../examples/visual-precision/index.html#continuity)
