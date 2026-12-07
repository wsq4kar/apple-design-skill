# SF Symbols and icon selection

## Facts (HIG SF Symbols)

- Four rendering modes: **monochrome**, **hierarchical** (one color, layer opacities), **palette**
  (explicit colors per layer), **multicolor** (intrinsic meaning colors, e.g. red for data loss).
  Using system colors keeps symbols adaptive to vibrancy, Dark Mode and accessibility.
- **Nine weights** (ultralight…black) matching SF font weights; **three scales** (small, medium default,
  large) relative to the SF cap height. Match the symbol weight to adjacent text weight; change emphasis
  with scale, not with a different weight.
- **Design variants**: outline (most common, resembles text), fill (for selection/emphasis states),
  slash, enclosed (circle/square).
- **Animations** (SF Symbols 5+; Draw On/Off in SF Symbols 7): appear, disappear, bounce, scale, pulse,
  variable color (cumulative/iterative), replace (down-up / up-up / off-up; Magic Replace default),
  wiggle, breathe, rotate, draw on/off. Apply judiciously; each animation must communicate something.
- Symbols cannot be used in app icons, logos or trademarked uses (SF Symbols terms). Symbol availability
  depends on OS version.

## Using real SF Symbols outside Xcode (mock-ups on your own machine)

Facts verified on 2026-12-04 with the official SF Symbols 27 download and SF Pro:
- SF Pro (`SF-Pro.ttf`) holds 8,640 symbols in the Private Use Area (U+100000+), each as `.small`,
  `.medium`, `.large` glyphs; names are only `uniXXXXXX.*`. SF Symbols 27 removed the plain
  `symbol_names.txt` / `symbol_chars.txt` of older releases; the mapping now sits in encrypted tables
  (`syls`, `symp`, `syot`). `Assets.car` holds only the app's own 36 images (app icon layers, colours).
  Nothing is decrypted by this skill.
- **Name map by geometry** (`scripts/sf_symbols_match.py`): give it any folder of *named* SVG exports
  (your own exports from the SF Symbols app, or an older export such as github.com/brendanballon/sfsymbols-svg,
  SF Symbols 7, which has no licence and is therefore never vendored here). Each outline is matched to an
  unnamed glyph of YOUR installed SF Pro: exact point match, then 192 px IoU with a uniqueness margin,
  then "redrawn" (Apple changed the art; listed separately). Result on 2026-12-04: 6,180 / 6,404 names
  (5,368 exact, 771 raster, 41 redrawn, 224 left unmatched rather than guessed). Output:
  `~/.local/share/nexus-design/sf-symbols.json`, never inside a project.
- `<nx-symbol name="…" weight="…" scale="…">` (`components/sf-symbol.js`) then draws the symbol with the
  SF Pro font: all nine weights exact, on the text baseline, `currentColor`. Scales: small 0.792 /
  large 1.277 of medium (measured over 8,640 glyphs; font-size multiple = approximation of Apple's
  per-scale drawings).
- **Templates**: SVG templates exported from the SF Symbols app (`svgDir`) are parsed as templates:
  weight masters interpolated when point-compatible (all-or-nothing), layers composited with the
  template's own `clear-behind`, opacity and multicolor fills, baseline and advance from its guides.
- Without either source the element falls back to Framework7 Icons (MIT, iOS-like) or Lucide. Never emoji.

## Licensing outside Apple platforms

SF Symbols are licensed for use in apps on Apple platforms. Do not export SF Symbol SVGs into a web app,
Android app, Electron/Tauri app, Unity/Quest app, or marketing site. Use a licensed set with a similar
construction instead.

## Choosing an icon (system)

1. Name the **meaning** (share, settings, location…), not the picture.
2. Look it up: `python3 scripts/icon_lookup.py share --platform web` → `tokens/icon-map.json`
   (86 meanings; Lucide and Material names verified against the real sets).
3. Platform set:
   - Apple native → SF Symbols via `Image(systemName:)` / `UIImage(systemName:)` / `NSImage(systemSymbolName:accessibilityDescription:)`.
     Verify the name in the SF Symbols app (macOS) for your deployment target.
   - Apple-look mock-ups on the web → **Framework7 Icons** (MIT, drawn after iOS glyphs; subset in `assets/icons/f7/`), filled
     variants inside settings badges.
   - Web, Electron, Tauri, Qt, Telegram, Unity, Quest → **Lucide** (ISC; icons derived from Feather are MIT,
     both notices are in `assets/icons/lucide/LICENSE`). 24-unit grid, round caps/joins.
   - Android → **Material Symbols Rounded** (Apache-2.0), weight 400, `opsz` matched to size.
   - Alternatives: Phosphor (MIT, six weights — good when you need weight matching), Tabler (MIT).
     Pick **one** set per product.
4. No match? Search the chosen set's site. Do not draw a custom SVG unless it is a brand/product glyph
   that does not exist; then design it on the set's grid, stroke and corner rules.
5. Never use emoji as icons (see `emoji.md`).

Filled glyphs (settings badges): **Phosphor fill** (MIT, subset in `assets/icons/phosphor-fill/`);
outline sets look wrong inside colored badges.

## Making Lucide sit like SF Symbols

| SF context | Text size | Lucide size | Stroke |
|---|---|---|---|
| Body-adjacent (list rows, buttons) | 17 px | 20–22 px | 1.75–1.85 |
| Toolbar / nav bar | 17 px | 22–24 px | 1.75 |
| Tab bar | 10–11 px label | 24–26 px | 1.75 |
| Small (footnote, caption) | 12–13 px | 15–16 px | 2 |

- Align icons to the text's cap height optically (`vertical-align: -0.22em` for inline).
- Color = current text color role (label / secondary / accent). Fill variants only for selected states.
- Badge icons (Settings-style): white glyph on a system-color rounded square (radius ≈ 23% of size),
  one hue per semantic group, never gradients.

## Animating icons on the web

Only state changes: replace (cross-fade + scale 0.8→1 over a `responsive` spring), bounce once on
success. No looping icon animations except progress/activity. Respect `prefers-reduced-motion`.
