# Visual review and the Visual Quality Score (VQS)

No score without screenshots. Compile success is not design quality.

## 1. Capture (evidence)

Capture the minimum matrix for each key screen. For each tested viewport, capture both light and dark
with each of Default, Reduce Transparency and Increase Contrast.

| Axis | Values |
|---|---|
| Viewport / device | smallest supported phone (390×844), tablet or medium window, desktop (1440×900) — as applicable |
| Appearance | light, dark |
| Accessibility | default, Reduce Transparency, Increase Contrast; largest text size once; Reduce Motion for animated flows |
| States | default, pressed/hover/focus of primary controls, empty, loading, error, open menu/sheet/alert |

Web: `node scripts/visual_audit.mjs <page> --out nexus-audit --viewports mobile,desktop,320x640 --states default,reduced-transparency,increased-contrast`
(`--query menu=1` for overlay states your page exposes via URL flags, `--zoom 2` for 200% zoom).
The audit also reports overlapping tap targets in the same layer and text that overflows its box.

Capture large text and keyboard focus as additional states. Capture Reduce Motion for animated flows.
Use the applicable interaction and content states in the table for each key screen.

Text drawn into `<canvas>`/WebGL (maps, charts, game UI) is invisible to the DOM-based contrast check.
Test its palette directly (label vs halo/background with `scripts/contrast.py`, as
`tests/test_scripts.py::MapPaletteTests` does) and have the reviewer inspect it on the screenshots.

Behaviour that screenshots cannot prove (focus order, Escape, inert background, label activation,
focus return, reflow) must be exercised with real input events and saved as evidence — see
`tests/test_interaction.mjs` for the pattern (Playwright keyboard/mouse + assertions + screenshots). iOS: simulator
`xcrun simctl io booted screenshot`; Accessibility via Settings or Xcode Environment Overrides.
Android: `adb exec-out screencap -p`. Unity: Game view capture / `ScreenCapture.CaptureScreenshot`.
Quest: `adb exec-out screencap -p` on device, or Meta Quest Developer Hub capture.

## Apple Reference Review

For new or restructured screens, bring the brief, the chosen composition, reference IDs and
representative captures. Use the same task, comparable content and the closest supported form
factor and state. Captures can come from an official page or the matching system on a known build.
Code and API evidence support behavior and intent. Label visual conclusions as unverified when
the reference is available only as code, text or a screenshot of a different state.

Compare only the relevant aspects. Record the observed gap and effect on the task for composition,
proportions, type, optical geometry, density and behavior that the chosen references demonstrate.
Check key screens side by side for continuity and compare the opaque version on the same task.
Name the product choices that should survive the comparison. When a material gap harms reading,
interaction or continuity, revise the cause and rerun the same checks. Keep the before and after evidence.

Keep a short record with the reference and state, result and evidence, revision and recheck, or a
specific evidence limit. This review is required for the in-scope completion gate. Apply existing
severity and VQS rules to confirmed defects. Unavailable references stay unverified and carry no
claim of parity. The numeric calculator grades the scorecard and the existing evidence matrix.
[Apple Reference System](apple-reference-system.md) · [Design Intelligence](design-intelligence.md)

For a precision dispute, capture the same content before and after at the same width, DPR and
appearance. Record the local relationship that changed and a visible consequence. Use the
[Visual Precision Lab](../examples/visual-precision/index.html) for comparison patterns and the
topic guide for its measurement. Optical balance still requires visual judgment.

## 2. Independent review

If an independent reviewer with image input is available (e.g. Codex via MCP), send: the screenshots,
this file, `anti-slop.md`, and the audit `report.md`. Prompt template:

> You are an independent visual QA reviewer. Score these screenshots with the VQS rubric below. For each
> category give a score, the measurable criteria you checked, and concrete defects with the screenshot
> name and location. List critical defects separately. Do not score anything you cannot see.

Never write the reviewer's answer yourself. If no image-capable reviewer is available, say so in the
report and review with the same rubric.

## 3. Rubric (100 points)

Each category: start from max, subtract per defect; a category with a critical defect scores ≤ 50% of
max. Unscorable categories (e.g. motion with only static evidence and no animation in scope) are `na`
with a reason; `scripts/vqs.py` normalizes the rest to 100.

### Typography — 15
- (3) One family (+mono); resolved font is the intended one on every screenshot (audit `fonts`).
- (3) Text styles from tokens and the [Minimalism budgets](minimalism.md#budgets-per-screen-nexus-preset), with justified exceptions. Minimum 11 CSS px in the web audit.
- (3) Clear hierarchy: title/headline/body/secondary distinguishable by size+weight+role, not boxes.
- (3) Tracking/leading correct (no loose display text, no cramped body); numerals tabular where aligned.
- (3) Survives large text / 200% without clipping essential text.

### Iconography — 10
- (3) One licensed set (or SF Symbols on Apple), no emoji, no hand-drawn primitives.
- (3) Consistent size/stroke matched to adjacent text weight; optical alignment.
- (2) Correct semantics (icon_lookup meaning), accessible names for icon-only buttons.
- (2) Selected/filled variants used only for state.

### Composition — 15
- (4) One clear primary action/region; reading order obvious in a 3-second glance.
- (4) Content-first: chrome floats, no boxes-in-boxes, no decorative containers.
- (3) Alignment to a consistent left edge/columns; balanced density.
- (2) Responsive: no overflow (audit), layouts adapt at each viewport.
- (2) Empty/loading/error states designed.

### Geometry & spacing — 10
- (3) Spacing on the 4/2-px grid (audit ≥ 85%), consistent rhythm between groups.
- (3) Radii by size; concentric nesting (audit compares matching inset corners); capsules for controls.
- (2) Hit targets ≥ 44 (touch) / ≥ 28 (pointer) (audit).
- (2) Hairlines 1 device px; pixel-aligned edges.

### Materials & Liquid Glass — 20
- (5) Glass only on the control layer; ≤ 6 surfaces; content layer uses solids/standard materials.
- (5) The material is real: backdrop visible and transformed (blur/refraction), not an opaque fake.
- (4) Legibility on glass measured ≥ 4.5:1 (audit pixel contrast), regular vs clear chosen correctly,
  dim layer for clear over bright media.
- (3) Edges: subtle rim/specular consistent with one light direction; no glow, no rainbow fringes.
- (3) Reduce Transparency and Increase Contrast variants correct (screenshots).

### Motion — 10
- (3) Every animation has a trigger and purpose; no ambient loops.
- (3) Springs: correct presets, interruptible, no overshoot on layout changes.
- (2) Spatial continuity (morphs from source, sheets from edge).
- (2) Reduce Motion variant verified.

### Accessibility — 10
- (4) Contrast passes in all captured states (audit p10 ≥ requirement).
- (2) Focus visible and logical; keyboard closes menus/sheets.
- (2) Accessible names/roles; state not by color alone.
- (2) Text scaling and forced colors don't break layout.

### Absence of AI slop — 10
- Start at 10; −3 per major `slop_scan`/audit finding not justified; any critical slop (emoji icons,
  invented Apple rules, bundled SF fonts) → ≤ 5 and a critical defect.

## 4. Critical defects (block release regardless of score)

Text contrast below 3:1 on primary content; hit targets < 28 px; horizontal overflow; console errors
in the main flow; emoji as icons; broken Reduce Transparency (unreadable or invisible controls);
bundled Apple fonts/symbols outside Apple platforms; fake claims (states "checked" without screenshots).

## 5. Scorecard and gate

Write `scorecard.json` (format in `scripts/vqs.py` docstring) and run:

    python3 scripts/vqs.py scorecard.json

Declare `"platform": "web"` or `"platform": "native"` and list valid PNG screenshots as evidence.
Web scorecards require `audit_report` from the current visual audit tool. Each viewport in the report
requires all six appearance × state combinations above, each with a separate valid PNG. The CLI
checks file integrity and this baseline matrix. The reviewer must verify provenance and applicable
large-text, focus, motion and task states before assigning scores.

Glass label contrast is checked on rendered pixels, every frame including tone transitions, by
`node tests/test_contrast.mjs`. The WebGL engine picks the label colour from the final pixels and
sets `data-glass-contrast="low"` when neither black nor white reaches 4.5:1. On moving content the
choice can lag by about 100 ms. The DOM engine cannot read backdrop pixels, so it has no such check.

PASS requires ≥ 90 and zero critical defects. Attach the table and evidence list to your final answer.
