# Typography — SF Pro, SF Compact, SF Mono, New York, and licensed fallbacks

## Facts (Apple)

- System fonts: **SF Pro** (iOS/iPadOS/macOS/tvOS/visionOS; nine weights, variable optical sizes, four
  widths, rounded variant), **SF Compact** (watchOS, narrow columns, rounded variant), **SF Mono** (six
  weights), **New York** (serif companion, six weights, variable optical sizes). Source: developer.apple.com/fonts.
- System fonts support **dynamic optical sizes** (Text ↔ Display merged into one continuous design);
  in a running app the system also applies **tracking per point size** automatically.
- Text styles and Dynamic Type sizes, leading and emphasized weights: `tokens/apple-hig.json`
  → `typography.dynamicType` (iOS xSmall…xxxLarge, AX1…AX5, watchOS) and `typography.textStyles`
  (macOS, tvOS). iOS default (Large): Large Title 34/41, Title 1 28/34, Title 2 22/28, Title 3 20/25,
  Headline 17/22 semibold, Body 17/22, Callout 16/21, Subhead 15/20, Footnote 13/18, Caption 1 12/16,
  Caption 2 11/13. macOS: Body 13/16, Headline 13/16 bold, Large Title 26/32.
- Tracking tables (1/1000 em) per size for SF Pro, SF Pro Rounded, New York, SF Compact (+Rounded):
  `typography.tracking`. Example SF Pro: 17 pt −26 (−0.43 pt), 13 pt −6, 11 pt +6, 34 pt +12.
- Emphasis uses weight (semibold/bold), not size jumps or color.

## License (read before using SF anywhere)

Apple's font license (developer.apple.com/fonts, section 2): you may use the Apple Font **solely to create
mock-ups of user interfaces for software running on Apple's operating systems**; you may **not** use it
for mock-ups of software on non-Apple platforms, may **not embed** it in software or products, and may not
use it for website content or other work product. Consequences:
- Never bundle SF/New York font files in a web app, Electron/Tauri app, Android app, Unity game or Quest app.
- On the web, `-apple-system` / `BlinkMacSystemFont` let Apple devices render SF from the OS (no file
  shipped). Other devices must fall back to a licensed font.

## Fallback stack (nexus preset)

```
-apple-system, BlinkMacSystemFont, "Inter Variable", Inter, "Segoe UI Variable Text", "Segoe UI", Roboto, system-ui, sans-serif
```
- **Inter** (OFL-1.1, rsms/inter) is the closest licensed neo-grotesk with an `opsz` axis; bundled in
  `assets/fonts/inter/` (latin + cyrillic, opsz+wght variable). `font-optical-sizing: auto` enables opsz.
- `system-ui` is late on purpose: on Linux it maps to an arbitrary desktop font.
- Rounded: `ui-rounded` (Apple only) then Inter. Mono: `ui-monospace, "SF Mono", SFMono-Regular,
  "JetBrains Mono", Menlo, Consolas, monospace` (JetBrains Mono is OFL). Serif: `ui-serif, "New York",
  "Iowan Old Style", Charter, Georgia, serif`.
- Android: Roboto / Roboto Flex (system), or Inter bundled. Unity/Quest: Inter via TextMeshPro SDF
  (generate atlas with padding ≥ 5% for crisp edges in VR).
- Geist (OFL-1.1) is acceptable for developer-tool aesthetics; don't mix with Inter.

## Tracking

- With SF on Apple platforms: do nothing — the system applies tracking.
- With SF via `-apple-system` on the web: Safari applies optical sizes but **not** HIG tracking; use
  `--nx-type-*-tracking` tokens (derived from the HIG SF Pro table).
- With any fallback: **do not apply the SF table** (it crushes Inter). `nexus.css` applies SF tracking only
  under `@supports (font: -apple-system-body)` and a gentle preset elsewhere.
- With Inter: Inter's own recommendation is size-dependent
  negative tracking at display sizes. Verify on screenshots: headlines should not look loose.

## Rules

1. One family (plus its mono). Two weights for most screens (regular + semibold), bold for large titles.
2. Use text styles, not arbitrary sizes. Web: `--nx-type-<style>-size/leading/weight/tracking`.
3. Body text 17 px on touch, 13 px on macOS-like desktop UI; never below 11 px (HIG minimum).
4. Line length 45–75 characters for reading text; UI labels single line with truncation.
5. Numbers in tables/timers: `font-variant-numeric: tabular-nums`.
6. Support large text: layouts must reflow at 200% (web) / AX sizes (iOS). Screenshot it.
7. No all-caps paragraphs; small caps labels only with positive tracking and sparingly.
8. Hierarchy = size + weight + color role (label / secondary / tertiary), not boxes and badges.
9. Don't put 3D/depth on text (visionOS HIG); don't use thin weights below 20 px.

## Optical size, kerning and line rhythm

Choose semantic text roles under native Dynamic Type and let the system resolve sized fonts.
For a variable web font with an optical-size axis, check the intended font actually loads and
test `font-optical-sizing: auto` in the same role at body and display sizes. Kerning adjusts
particular pairs. Tracking changes overall spacing. Inspect pairs such as AV, To, punctuation
and localized strings before adjusting tracking across a whole role. Keep native kerning enabled
unless an observed issue justifies a font-specific exception. Review line breaks and baseline
intervals at the target width and largest text setting. A tight single-line title treatment can
overlap accents or look crowded when the title wraps. [Reference F1](apple-reference-form.md) ·
[Lab comparison](../examples/visual-precision/index.html#type)

## Detect problems

- `visual_audit.mjs` reports resolved font families (which family actually rendered), sizes and weights
  in use, and min size. Apply the review thresholds in [Minimalism](minimalism.md).
- `slop_scan.py` flags bundled SF files and off-system display fonts.
