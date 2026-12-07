# Apple HIG — verified map, API registry, what changed

Load this for any Apple-style work. It tells you where the facts are and which APIs exist.
Snapshot verified 2026-12-04 against developer.apple.com (DocC JSON endpoints).

## How to read Apple sources without guessing

- Every HIG page has a machine-readable twin:
  `https://developer.apple.com/tutorials/data/design/human-interface-guidelines/<page>.json`
  (human page: `https://developer.apple.com/design/human-interface-guidelines/<page>`).
- Every API page likewise: `https://developer.apple.com/tutorials/data/documentation/<framework>/<symbol>.json`
  — the `metadata.platforms[].introducedAt` field gives availability.
- `scripts/extract_hig_tokens.py` turns the HIG tables into `tokens/apple-hig.json`. Use that file
  for numbers (type sizes, leading, tracking, system colors incl. Increased Contrast, control sizes,
  contrast minimums). Never type HIG numbers from memory.

## Pages you will use most

| Topic | HIG page (append to `/design/human-interface-guidelines/`) |
|---|---|
| Materials, Liquid Glass | `materials` |
| Color, system colors, Liquid Glass color | `color` |
| Typography, Dynamic Type tables, tracking | `typography` |
| Layout, size classes, safe areas | `layout` |
| Motion | `motion` |
| Accessibility (contrast table, control sizes) | `accessibility` |
| SF Symbols (rendering modes, weights, animations) | `sf-symbols` |
| Buttons, toggles, menus, sheets, tab bars, toolbars, search fields | `buttons`, `toggles`, `menus`, `sheets`, `tab-bars`, `toolbars`, `search-fields` |
| App icons (layered, Icon Composer) | `app-icons` |
| visionOS | `designing-for-visionos`, `spatial-layout`, `immersive-experiences`, `ornaments` |

## Facts used by this skill (all from the HIG, see `tokens/apple-hig.json`)

- Default / minimum text size: iOS·iPadOS 17/11 pt, macOS 13/10, tvOS 29/23, visionOS 17/12, watchOS 16/12.
- Default / minimum control size: iOS·iPadOS 44×44 / 28×28 pt, macOS 28×28 / 20×20, tvOS 66×66 / 56×56,
  visionOS 60×60 / 28×28, watchOS 44×44 / 28×28. Padding ≈12 pt around bezeled controls, ≈24 pt around unbezeled.
- For WCAG AA contrast, use the [text contrast thresholds](accessibility.md#facts-hig-accessibility).
- Materials: Liquid Glass forms the functional layer for controls/navigation above content; don't use it in
  the content layer (exception: transient states of sliders/toggles while touched); use it sparingly;
  regular variant for text-heavy components (alerts, sidebars, popovers); clear variant only over visually
  rich media, with a dark dimming layer of 35% opacity behind it when content is bright.
- visionOS: windows use a system glass material; no separate Dark Mode; button centers ≥60 pt apart;
  points are angular, not pixels.

## API registry (verified to exist; availability from Apple docs)

| API | Availability | Use |
|---|---|---|
| `View.glassEffect(_:in:)` | iOS/iPadOS/macOS/tvOS 26.0 | Liquid Glass on a custom view (default: `.regular` in a `Capsule`) |
| `Glass` (`.regular`, `.clear`, `.identity`, `.tint(_:)`, `.interactive(_:)`) | 26.0 | Glass configuration |
| `GlassEffectContainer` | 26.0 | Group glass shapes: performance + blending/morphing |
| `View.glassEffectID(_:in:)`, `View.glassEffectUnion(id:namespace:)`, `View.glassEffectTransition(_:)`, `GlassEffectTransition` | 26.0 | Morphing and unions |
| `PrimitiveButtonStyle.glass`, `.glassProminent` | 26.0 | Glass buttons |
| `ToolbarSpacer`, `scrollEdgeEffectStyle(_:for:)`, `scrollEdgeEffectHidden(_:for:)`, `backgroundExtensionEffect()`, `tabBarMinimizeBehavior(_:)` | 26.0 | Bars and edges |
| `ConcentricRectangle`, `View.containerShape(_:)` | 26.0 | Concentric corners |
| `RoundedRectangle(cornerRadius:style: .continuous)` / `RoundedCornerStyle.continuous` | iOS 13 | Continuous (squircle-like) corners |
| `UIGlassEffect`, `UIGlassContainerEffect` | iOS/iPadOS/tvOS 26.0 | UIKit glass via `UIVisualEffectView` |
| `UIButton.Configuration.glass()`, `.prominentGlass()` | 26.0 | UIKit glass buttons |
| `NSGlassEffectView`, `NSGlassEffectContainerView`, `NSButton.BezelStyle.glass` | macOS 26.0 | AppKit glass |
| `NSGlassEffectView.effectIsInteractive` | macOS 27.0 | Interactive AppKit glass |
| `glassBackgroundEffect(displayMode:)` | visionOS 1.0 | visionOS window glass (different API family) |
| `Material` (`.ultraThin`…`.ultraThick`) | iOS 15 / macOS 12 | Standard materials for the content layer |
| `Spring`, `Animation.smooth/.snappy/.bouncy(duration:extraBounce:)` | iOS 17 / iOS 13 | Springs (defaults `duration 0.5`) |
| `symbolEffect(_:options:isActive:)`, `BounceSymbolEffect`, `WiggleSymbolEffect` (iOS 18) | iOS 17+ | SF Symbol animations |
| `accessibilityReduceTransparency`, `accessibilityReduceMotion`, `colorSchemeContrast`, `accessibilityShowButtonShapes` | iOS 13–14 | Accessibility environment |
| `ornament(visibility:attachmentAnchor:contentAlignment:ornament:)`, `hoverEffect(_:isEnabled:)`, `ViewAttachmentComponent` | visionOS 1.0 | Spatial UI |

Not found in Apple docs on 2026-12-04 (do not use without re-checking): `UIGlassEffect.Style` as a doc page,
`UIView.cornerConfiguration` page, `ToolbarPlacement.topBarPinnedTrailing` page (it is *mentioned* in
the SwiftUI June 2026 update notes but its symbol page returned 404), `glassEffect(_:in:isEnabled:)`
(an overload some community skills show; the documented signature has two parameters).

## What changed in 2026 (WWDC26, iOS/macOS 27)

From Apple's framework update notes (`/documentation/updates/swiftui`, `/uikit`, `/appkit`):
SwiftUI added `ArrangementView` (adaptive primary/secondary layouts), reserved regions and hinge APIs
(iPhone Duo), vertical-axis toolbars (`toolbarVerticalEdge`, `toolbarVerticalBehavior`), toolbar
overflow (`ToolbarOverflowMenu`, `visibilityPriority`), `toolbarMinimizationBehavior(_:for:)`,
a `.prominent` tab role, `reorderable()`, container `swipeActions`, and a unified `ContentBuilder`.
AppKit added `NSRefreshController`, gesture recognizers for Sidecar touch, and
`NSGlassEffectView.effectIsInteractive`.

Liquid Glass *appearance* changes in iOS 27 (more uniform refraction, improved contrast, a user setting
ranging from clear to tinted) are reported by the press (MacRumors, 2026-06-10). Apple's API notes list
no new glass API for iOS; system components adopt the changes automatically. Treat exact visuals as
"verify on device". HIG change logs: `app-icons` (2026-06-08 Liquid Glass refinements; 2026-10-28 icon
format options), `menus` (2026-06-08 menu item icons), `layout` (2026-09-09).

## Primary sources

- HIG: https://developer.apple.com/design/human-interface-guidelines/
- Design resources (Figma/Sketch kits, Icon Composer): https://developer.apple.com/design/resources/
- Fonts: https://developer.apple.com/fonts/ · SF Symbols: https://developer.apple.com/sf-symbols/
- Adopting Liquid Glass: https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass
- Applying Liquid Glass to custom views: https://developer.apple.com/documentation/swiftui/applying-liquid-glass-to-custom-views
- Videos (URLs verified 2026-12-04; base https://developer.apple.com):
  - WWDC25: Meet Liquid Glass `/videos/play/wwdc2025/219/` · Get to know the new design system `/356/` ·
    Build a SwiftUI app with the new design `/323/` · Build a UIKit app with the new design `/284/` ·
    Build an AppKit app with the new design `/310/` · What's new in SF Symbols 7 `/337/` ·
    Say hello to the new look of app icons `/220/` · Create icons with Icon Composer `/361/` ·
    Elevate the design of your iPad app `/208/` · Design hover interactions for visionOS `/303/` ·
    Meet SwiftUI spatial layout `/273/` · Principles of inclusive app design `/316/`
    (paths are under `/videos/play/wwdc2025/`)
  - WWDC26: Principles of great design `/videos/play/wwdc2026/250/` · Design intuitive search experiences `/292/` ·
    Compose advanced graphics effects with SwiftUI `/322/` · Modernize your UIKit app `/278/` ·
    Modernize your AppKit app `/289/` · Build next-generation experiences with visionOS 27 `/287/`
