---
name: nexus-design
description: Design and build Apple-grade interfaces (iOS 26/27, macOS, visionOS look and Liquid Glass) on any stack — SwiftUI/UIKit/AppKit, web (HTML/CSS/React/Vue/Svelte, WebGL2), Android Compose, Unity/URP, Meta Quest 3, Electron/Tauri/Qt, Telegram Mini Apps. Provides verified HIG tokens, a WebGL2 Liquid Glass shader, reference components, an icon map, anti-AI-slop rules and a screenshot-based visual audit with a 0-100 Visual Quality Score. Use when asked to make a UI look like Apple / iOS / macOS / visionOS, to add Liquid Glass or glassmorphism, to polish or review a UI for Apple-level quality, or to remove generic AI-looking design.
license: MIT. Bundled third-party assets keep their own licenses (THIRD_PARTY_NOTICES.md).
compatibility: Works with any agent that reads Agent Skills. Scripts need Python 3.10+ (stdlib only); visual audit and browser tests need Node.js 20+ and Playwright (npm install in this folder). Network is only needed to refresh Apple HIG data.
metadata:
  version: "0.2.0"
  updated: "2026-12-05"
  hig-snapshot: "2026-12-04"
---

# Nexus Design

Build interfaces that hold up next to Apple's own: correct type, real icons, measured spacing,
honest materials, purposeful motion, and accessibility that survives every system setting.
This skill is a workflow plus tools. It does not make taste decisions for you; it makes you
prove them with screenshots.

## Non‑negotiable rules

1. **Evidence over code.** Never call a UI done from source code or a successful build. Run it,
   capture and review the evidence required by [Visual review](references/visual-review.md#1-capture-evidence).
   Use `scripts/visual_audit.mjs` to capture web UIs.
2. **No invented Apple facts.** Every Apple value must come from `tokens/apple-hig.json`
   (extracted from the HIG), the API registry in `references/apple-hig.md`, or an Apple URL you
   opened. Engineering choices are labelled *nexus preset*. If you cannot verify something, say so.
3. **Native first.** On Apple platforms use the system: `glassEffect`, `GlassEffectContainer`,
   `.buttonStyle(.glass)`, `UIGlassEffect`, `NSGlassEffectView`, SF Pro via the system font,
   SF Symbols via `Image(systemName:)`. Re-implementing Liquid Glass on an Apple platform is a defect.
4. **Glass is for the control layer only.** Navigation and controls float on glass above content.
   Content itself (cards, lists, backgrounds) never becomes glass (HIG Materials).
5. **No AI slop.** Load `references/anti-slop.md` before styling anything; run
   `python3 scripts/slop_scan.py <src>` before review. Each visual element needs a function.
6. **Licensing.** Never ship SF fonts, SF Symbols artwork, Apple Emoji or Apple wallpapers/icons
   outside Apple platforms. Use the licensed alternatives listed in `references/typography.md`,
   `references/sf-symbols.md`, `references/emoji.md`.
7. **Accessibility and task completion come first.** Apply platform conventions next, then
   the project presets. Test the accessibility states in the Visual review matrix.
8. **Minimalism: subtract until it breaks.** Every element must survive delete → merge → defer →
   quiet. Follow the [Minimalism budgets](references/minimalism.md#budgets-per-screen-nexus-preset).

## Workflow (do these in order; do not skip steps)

1. **Identify platform and purpose.** Platform(s), framework, form factor, the screen's job,
   the primary action. Write it down in one sentence.
2. **Load only what you need** (progressive disclosure, see the router below). Typical load:
   this file + 2–4 references + 1 platform guide.
3. **Choose a composition.** For new screens or structural changes, use [Design Intelligence](references/design-intelligence.md).
   Select relevant Apple references and compare layouts before styling. For local fixes, open only
   the reference that answers the affected design question.
4. **Find existing quality implementations** before writing your own: `platforms/<x>.md` lists
   vetted libraries per stack. Prefer them over a home-grown clone.
5. **Check compatibility and licenses** (OS versions, browser support, license of every
   dependency/asset). Record them.
6. **Choose tokens and components.** Web: `tokens/nexus.css` + `components/nexus-components.css`.
   Others: map the same tokens (`tokens/nexus.tokens.json`, `tokens/apple-hig.json`). Icons:
   `python3 scripts/icon_lookup.py <meaning> --platform <p>`.
7. **Implement.** Follow the platform guide. Keep glass surfaces ≤ 6 per view.
   **7b. Subtraction pass.** Run the procedure in `references/minimalism.md` before the first
   screenshot review; record element count before → after.
8. **Run the app and capture real screenshots.** Web: `node scripts/visual_audit.mjs <page>`.
   Native/Unity/Quest: simulator/device/editor captures for each state in the matrix
   (`references/visual-review.md`).
9. **Review against the decision and selected references** using [Apple Reference Review](references/visual-review.md#apple-reference-review).
   **Independent review.** If a second agent with image input is available (e.g. Codex via MCP),
   send it the screenshots + `references/visual-review.md` and ask for a scored review. Never
   fabricate its answer; if unavailable, state that and do the review yourself with the rubric.
10. **Fix** everything critical/major found by the audit, the slop scan and the reviewers.
11. **Repeat** steps 8–10 until the gate passes.
12. **Done only when:** no critical defects, Visual Quality Score ≥ 90 computed by
    `python3 scripts/vqs.py scorecard.json` with the required Visual review evidence, slop scan clean or
    each remaining hit justified with `nexus-allow`, and minimalism budgets met (or each excess
    justified). Complete the Apple Reference Review for new or restructured screens.

## Router — what to load

| Task | Load |
|---|---|
| Any Apple-style UI | `references/apple-hig.md`, `references/anti-slop.md`, `references/minimalism.md` |
| New screens, composition changes or product-wide visual language | [Design Intelligence](references/design-intelligence.md) |
| Apple examples for a design decision | [Apple Reference System index](references/apple-reference-system.md) |
| Liquid Glass / glassmorphism / translucency | `references/liquid-glass.md` (+ `shaders/` for custom renderers) |
| Fonts, text sizes, tracking | `references/typography.md` (+ `tokens/apple-hig.json`) |
| Icons | `references/sf-symbols.md`, `tokens/icon-map.json` |
| Emoji in product | `references/emoji.md` |
| Colors, dark mode | `references/colors.md` |
| Corner radii, squircles, concentric shapes | `references/geometry.md` |
| Grids, spacing, hierarchy, sizes | `references/layout.md` |
| Springs, transitions, gestures | `references/motion.md` |
| Specific controls (menus, toggles, tab bars, sheets, Control Center…) | `references/components.md` |
| Contrast, Reduce Motion/Transparency | `references/accessibility.md` |
| visionOS / spatial / Quest | `references/visionos.md` + `platforms/quest.md` |
| Review, scoring, screenshots | `references/visual-review.md` |
| Platform implementation | `platforms/web.md` · `platforms/swift.md` · `platforms/android.md` · `platforms/unity.md` · `platforms/quest.md` · `platforms/desktop.md` · `platforms/telegram.md` |
| Why a rule exists / sources | `research/FINDINGS.md`, `research/SOURCES.md`, `research/LIMITATIONS.md` |

## Tools

| Command | Purpose |
|---|---|
| `python3 scripts/extract_hig_tokens.py` | Refresh `tokens/apple-hig.json` from Apple's HIG (type sizes, tracking, system colors, control sizes, contrast minimums) |
| `python3 scripts/build_tokens.py` | Generate `tokens/nexus.css` (light/dark/increased contrast, springs as CSS `linear()`) |
| `python3 scripts/nexus_spring.py <duration> <bounce>` | SwiftUI-equivalent spring → stiffness/damping and CSS easing |
| `python3 scripts/icon_lookup.py <meaning> [--platform web]` | Icon choice per platform (SF Symbols / Lucide / Material Symbols) |
| `python3 scripts/contrast.py <fg> <bg> [--size N --bold]` | WCAG contrast with alpha compositing; `--tokens` checks the token pairs |
| `python3 scripts/slop_scan.py <paths>` | Static AI-slop detector |
| `node scripts/visual_audit.mjs <page> --out nexus-audit` | Screenshots across states + pixel contrast, hit targets, radii, spacing, glass count |
| `python3 scripts/vqs.py scorecard.json` | Visual Quality Score with evidence and critical-defect gate |
| `node tests/test_interaction.mjs --evidence DIR` | Pattern for interaction evidence (keyboard, focus, inert, reflow) — copy for your app |
| `python3 scripts/validate_skill.py` | Validate this skill (frontmatter, links, generated files) |

Reference implementations: `components/liquid-glass/` (WebGL2 glass, experimental),
`components/nexus-components.css` (web controls), `components/swiftui/`, `components/compose/`,
`shaders/` (GLSL, HLSL/URP, AGSL), `examples/maps-glass/`, `examples/settings/`, `examples/glass-bench/`.
Screenshot evidence is generated, not shipped: run `visual_audit.mjs` on an example to produce it.
Status labels are honest: *verified* = rendered and screenshotted here; *compiled* = compiled
only; *untested* = not compiled or run in this environment.

## Output contract for the final answer

Report: platform, files changed, which references were followed, screenshots taken (paths),
audit summary, VQS table with evidence, remaining risks. Never claim a state was checked if
no screenshot of it exists.
