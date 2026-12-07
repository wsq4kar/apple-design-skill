# Apple Emoji — style, rendering, licensing, alternatives

## What it is

Apple Color Emoji is a system font (sbix bitmap color font) shipped with Apple operating systems.
On Apple devices, any Unicode emoji in text renders with it automatically.

## Licensing

- Apple's emoji artwork is Apple's copyrighted material distributed as part of its OS. There is no
  public license that permits extracting the images or the font and shipping them in your product,
  website, game or marketing (no such grant exists on developer.apple.com). Treat as **not redistributable**.
- Showing emoji that the user's OS renders is fine (it's their system font).

## Rules for product UI

1. Emoji are **content**, not **interface**. Never use emoji as icons, bullets, status indicators,
   button labels or section headers. `slop_scan.py` flags this as critical.
2. Where users type emoji (chat, reactions), let the platform render them. Don't force one style.
3. If you need consistent emoji across platforms (e.g. a reaction picker in a web app, or a Unity/Quest
   game where no OS font exists), use a licensed set:

| Set | License (verified 2026-12-04) | Notes |
|---|---|---|
| Noto Emoji / Noto Color Emoji (googlefonts/noto-emoji) | Font: OFL-1.1; tools/images: Apache-2.0 | Most complete, color font + PNG/SVG |
| Twemoji (jdecked/twemoji, maintained fork) | Code MIT; graphics CC-BY 4.0 (attribution required) | Flat style |
| Fluent Emoji (microsoft/fluentui-emoji) | MIT | 3D/flat/high-contrast styles |
| OpenMoji (hfg-gmuend/openmoji) | CC-BY-SA 4.0 (share-alike) | Line style; share-alike affects your assets |

4. Do not imitate Apple's emoji style closely enough to be confused with it.
5. In Unity/TextMeshPro: build a sprite asset from Noto/Fluent PNGs; map Unicode codepoints to sprite
   indices; keep the attribution file in the build.

## Rendering notes

- Web: `font-family: ..., "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji";` at the end of the
  stack only for user content areas. Variation selector U+FE0F forces emoji presentation.
- Emoji line height is taller than text in many fonts: set `line-height` on the container, not per glyph.
