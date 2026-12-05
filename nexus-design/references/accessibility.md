# Accessibility — contrast, motion, transparency, size, input

## Facts (HIG Accessibility)

- Contrast minimums used by Accessibility Inspector (WCAG AA): ≤17 pt text 4.5:1, 18 pt+ 3:1, bold 3:1.
  If defaults don't meet them, at least provide them when Increase Contrast is on; check light and dark.
  HIG mentions WCAG and APCA as measurement standards.
- Control sizes: see `tokens/apple-hig.json → accessibility.controlSize`.
- System settings your UI must honor: Dynamic Type / larger text, Bold Text, Increase Contrast,
  Reduce Transparency, Reduce Motion, Button Shapes, Differentiate Without Color, Smart Invert,
  VoiceOver, Full Keyboard Access, Voice Control.

## Mapping settings to code

| Setting | SwiftUI | UIKit/AppKit | Web | Android | Unity |
|---|---|---|---|---|---|
| Reduce Motion | `@Environment(\.accessibilityReduceMotion)` | `UIAccessibility.isReduceMotionEnabled` | `prefers-reduced-motion: reduce` | `Settings.Global.ANIMATOR_DURATION_SCALE == 0` | own setting |
| Reduce Transparency | `\.accessibilityReduceTransparency` | `UIAccessibility.isReduceTransparencyEnabled` / `NSWorkspace.accessibilityDisplayShouldReduceTransparency` | `prefers-reduced-transparency: reduce` (Chromium; not all browsers) + in-app toggle | — (provide toggle) | own setting |
| Increase Contrast | `\.colorSchemeContrast == .increased` | `UIAccessibility.isDarkerSystemColorsEnabled` | `prefers-contrast: more` | High contrast text | own setting |
| Text size | Dynamic Type (text styles) | `UIFontMetrics` | rem/em + 200% zoom reflow | sp units | TMP scale |
| Button Shapes | `\.accessibilityShowButtonShapes` | `UIAccessibility.buttonShapesEnabled` | — | — | — |
| Forced colors | — | — | `forced-colors: active` | — | — |

## Rules

1. Measure contrast on **rendered pixels** for anything over glass, images, video or gradients
   (`visual_audit.mjs`). Token math alone is not enough.
2. Glass under Reduce Transparency becomes an opaque surface with the same shape (not invisible, not
   plain white rectangle with no edge).
3. Increase Contrast: stronger borders on glass and controls, IC system colors, secondary text darker.
4. Reduce Motion: cross-fade instead of slide/zoom/parallax; no autoplaying motion.
5. Hit targets ≥44 (touch) with ≥8 spacing; pointer-only UIs ≥28.
6. Every icon-only button has an accessible name; decorative images are hidden from AT.
7. Keyboard: logical order, visible focus ring (2 px accent, offset 2), Escape closes menus/sheets,
   arrow keys move within segmented/radio/menus, focus returns to the trigger.
8. Don't encode state with color only (on/off switch also changes thumb position; errors have text).
9. Text scales to AX sizes / 200% without truncating essential content; horizontal layouts stack.
10. Spatial (visionOS/Quest): text has no depth; targets ≥60 pt (visionOS); comfortable distance;
    avoid peripheral motion.

## Screenshot matrix (minimum)

light, dark × default, Reduce Transparency, Increase Contrast; plus largest text size and Reduce Motion
capture of the key interaction. `visual_audit.mjs --states default,reduced-transparency,increased-contrast,reduced-motion,forced-colors`.
