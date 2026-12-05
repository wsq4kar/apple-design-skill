# Anti‑AI‑slop — detection and removal

"Slop" = visual decisions with no function, typical of generated UIs. Every element must answer
*what does this do for the user?* If the answer is "it looks modern", remove it.

Detection: `python3 scripts/slop_scan.py <src>` (static) and `node scripts/visual_audit.mjs <page>`
(rendered DOM). Allowed exceptions are annotated in code: `/* nexus-allow: <rule-id> <reason> */`.

## Banned patterns → what to do instead

| # | Pattern | Rule id(s) | Severity | Replace with |
|---|---|---|---|---|
| 1 | Decorative gradients (purple→blue, mesh blobs, gradient backgrounds on cards) | `ai-gradient`, `tailwind-gradient` | major | Solid semantic backgrounds; real content (photo, map, data) supplies color |
| 2 | Purple/blue glows, colored `box-shadow 0 0 40px` | `glow-shadow`, `tailwind-glow`, `neon-color`, audit `colored-glow` | major | Neutral, offset-down, low-opacity shadow only to separate layers |
| 3 | Neon outlines/rings | `neon-ring` | major | 0.5–1 px separator-colored hairline or none |
| 4 | Emoji instead of icons | `emoji-icon`, audit `emoji-as-icon` | **critical** | SF Symbols (Apple) / Lucide / Material Symbols (`icon_lookup.py`) |
| 5 | Random fonts/weights (Poppins, Space Grotesk, 5 weights) | `random-font`, audit `too-many-font-families` | major | System font stack, 2–3 weights, text styles |
| 6 | Hand-drawn primitive SVG icons when a library exists | review | major | Library icon on its grid |
| 7 | Huge headlines with no function | `huge-heading` | minor→major | Text styles; Large Title 34 for screen titles; display sizes only for marketing heroes or key numbers |
| 8 | Cards/badges/containers everywhere | review, VQS composition | major | Lists, whitespace, alignment; containers only for real groups or tap targets |
| 9 | Same radius on everything | `uniform-radius`, audit `uniform-corner-radius` | major | Radius by size + concentric nesting (`geometry.md`) |
| 10 | Opaque panels called glass | `glass-without-backdrop`, audit `opaque-fake-glass` | major | Real material (backdrop) or honest solid surface |
| 11 | Default Unity UI (Arial, rounded grey sprites, default buttons) | `unity-default-ui` | major | TextMeshPro + Inter, custom SDF panels, token colors |
| 12 | Meaningless animation (pulse, float, shimmer, bounce loops, parallax for nothing) | `infinite-animation`, audit `infinite-animation` | major | Event-driven springs; loops only for progress |
| 13 | Visual noise (grain overlays, dot grids, random blobs, too many colors) | review | major | Remove; one accent |
| 14 | Invented "Apple rules" ("Apple uses 8 px grid", "SF Pro must be 600") | review | **critical** for docs/specs | Cite tokens/apple-hig.json or an Apple URL, or label as preset |
| 15 | Gradient text | `gradient-text`, audit `gradient-text` | major | Solid label color |
| 16 | Glass everywhere (content cards, list rows) | audit `glass-overuse` (>6) | major | Glass only on the control layer |
| 17 | "New ✨", "Powered by AI 🚀" copy decoration | `sparkle-copy` | minor | Plain, specific copy |
| 18 | Bundled SF fonts in non-Apple products | `sf-font-file` | **critical** | Inter (OFL) fallback; `-apple-system` resolves to SF only on Apple OS |
| 19 | One pastel tint on every icon tile (all mint / all lavender) | review | major | iOS Settings: system-colour rounded squares with white glyphs, colour by meaning; or plain glyphs in the tint colour without tiles |
| 20 | Initials avatar as the default profile image | review | minor | A real photo placeholder (`person.crop.circle.fill`) or the user's photo; initials only when there is no photo by design |
| 21 | The dashboard template stack: hero ring + bar chart + list, equal weight | review | major | One primary number with the largest type; charts only for data the user acts on; vary the rhythm |
| 22 | Paywall without a visible close / "Not now" | review | **critical** (App Review) | Close button top-trailing or a plain "Not now" link; restore purchases visible |
| 23 | Paywall template cues: sparkles, savings badge, generic illustration | `sparkle-copy`, review | major | Show the product working (before/after of the real feature); state the price per period plainly |
| 24 | Duplicate affordances (an icon and a value that say the same thing, e.g. two clocks) | review | minor | One affordance per meaning |

Rows 19-24 come from the blind A/B review in `docs/skill-eval/RESULTS.md` (repository root), where these were the tells
left in screens built with this skill.

## Allowed (not slop)

- Light **inside an optical material**: Fresnel rim, specular highlight, internal dispersion, refraction
  of the backdrop, saturation boost — when physically motivated and subtle.
- Gradients that encode data (heatmaps), legibility scrims over photos, real-world skies in content.
- Brand color in content/artwork, not in chrome.
- Animated SF Symbol effects tied to a state change.

How much is on the screen is governed by `minimalism.md` (subtraction rule and per-screen budgets);
this file governs what each remaining element looks like.

## Removal procedure

1. Run both detectors; list findings.
2. For each element ask: function? (navigation, grouping, state, feedback, hierarchy). No function → delete.
3. Replace decoration with structure: spacing, alignment, type hierarchy, real content.
4. Re-screenshot; compare before/after side by side; the after must be calmer and clearer.
5. Record remaining exceptions with `nexus-allow` and a reason.

## Copy

Specific verbs, sentence/title case per platform, no exclamation marks in system messages, no
marketing superlatives in UI, numbers with units, error messages that say what to do next.
