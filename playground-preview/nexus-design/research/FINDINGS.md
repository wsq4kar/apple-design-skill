# Findings

Key conclusions from the research, each with its evidence. Use these to justify rules.

## Liquid Glass

1. **It is a layer, not a style.** HIG Materials: Liquid Glass is the functional layer for controls and
   navigation; don't use it in the content layer; use sparingly; regular vs clear variants; 35% dim
   behind clear glass over bright content. → `references/liquid-glass.md` §1, audit `glass-overuse`.
2. **The API surface is small and stable.** 26.0: `glassEffect(_:in:)`, `Glass` (`regular`, `clear`,
   `identity`, `tint`, `interactive`), `GlassEffectContainer`, `glassEffectID`, `glassEffectUnion`,
   `glassEffectTransition`, `.glass`/`.glassProminent` button styles, `UIGlassEffect`,
   `UIGlassContainerEffect`, `UIButton.Configuration.glass()`, `NSGlassEffectView`,
   `NSGlassEffectContainerView`, `NSButton.BezelStyle.glass`. 2026 adds only
   `NSGlassEffectView.effectIsInteractive` (macOS 27). Visual changes in iOS 27 flow through the system.
3. **Community skills contain unverifiable API.** `glassEffect(_:in:isEnabled:)` (apple-design-skills)
   is not in Apple's docs; `topBarPinnedTrailing` appears in Apple's June 2026 notes but its symbol page
   404'd at research time. → only the verified registry is recommended.
4. **Web refraction needs a known source.** WebGL cannot read DOM pixels; SVG filters inside
   `backdrop-filter` work only in Chromium (liquid-glass-lab validation; liquid-glass-react source
   disables displacement for Firefox/Safari). → three-tier web strategy in `platforms/web.md`.
5. **Optics that read as "Apple-like"** in our screenshot iterations: convex squircle rim profile
   (flat top, fast edge), inward refraction at the rim, frosting via mips, saturation 1.5–1.8, a thin
   Fresnel/specular rim from one key light, dispersion ≤ 0.03. Higher dispersion or glow immediately
   reads as fake. (Our observation, not Apple data.)
6. **Unity's opaque texture is the wrong source for UI-over-UI glass** (UnityRefractionURP README;
   LiquidGlassUI builds its own per-layer capture). → `platforms/unity.md`.
7. **Quest apps cannot blur passthrough** (apps can't access camera images; Meta passthrough doc) →
   glass on Quest is a translucent tinted panel, text on compositor layers for sharpness.

## Typography and color

8. Apple's font license forbids embedding SF and using it for non-Apple-platform mockups (Apple Font
   License §2) → Inter (OFL, opsz axis) fallback; `-apple-system` only resolves on Apple devices.
9. The HIG tracking table is size-dependent and positive above ~24 pt for SF Pro (e.g. +12/1000 em at
   34 pt) — generic "tighten headlines" advice is wrong for SF. → generated tracking tokens.
10. **UIKit secondaryLabel on white is 3.44:1** (measured with `scripts/contrast.py` and confirmed in
    rendered screenshots by `visual_audit.mjs`) — below WCAG AA for body-size text. Apple relies on
    Increase Contrast. → AA text roles for cross-platform components.
11. The 2025 system color update changed values (e.g. Blue light #0088FF, IC light #1E6EF4); remembered
    pre-2025 hex values (#007AFF) are outdated for iOS 26-style UIs. White text on #0088FF is 3.5:1 → use
    the IC variant (#1E6EF4, 4.57:1) as the fill behind white text.

## Motion

12. SwiftUI's spring parameters map exactly: stiffness = (2π/duration)², damping = 4π(1−bounce)/duration
    (reproduces Apple's documented example 157.9 / 17.6). Apple does not publish numeric bounce values for
    `.snappy`/`.bouncy` → our presets are named differently and labelled as presets.

## Process

13. Automated measurement catches real defects that code review misses: in this build the audit found
    low-contrast tab labels on glass, footnote text failing AA, undersized tab label text (10 px), and
    a fake-glass false positive in Reduce Transparency mode that led to fixing the audit itself.
14. Independent review matters: Codex's technical review found a context-loss freeze, event-listener
    leaks, an inverted light direction on the rim, CSS specificity that broke the no-WebGL fallback, and a
    spring settle-time bug — none visible in the first screenshots. → mandatory step 9 of the workflow.
15. **Automated audits have blind spots that an independent visual reviewer covers.** The DOM-based
    contrast check cannot see canvas text; Codex sampled the PNG and found a 2.93:1 map label (fixed to
    5.43:1, now guarded by a palette unit test). Conversely, the audit caught issues the reviewer did not
    raise (chips overflowing at 320 px, missing separators). Both are required; neither is sufficient.
16. Five review rounds were needed to move Maps from 81.1 to 92.2. Most early deductions were
    "unverified" items (focus, keyboard, zoom, forced colors, empty state) — producing interaction
    evidence raised scores as much as visual fixes did.
