# Apple native — SwiftUI, UIKit, AppKit, RealityKit, Metal

Rule: use system components and materials. They adopt Liquid Glass, Dynamic Type, accessibility
settings and future refinements (iOS 27 changed glass appearance without API changes) automatically.

## Liquid Glass (iOS/iPadOS/macOS/tvOS 26+)

```swift
// Custom control on glass (default: .regular in a Capsule)
Label("Directions", systemImage: "car")
    .padding(.horizontal, 16).frame(height: 44)
    .glassEffect(.regular.interactive(), in: .capsule)

// Group shapes: performance + blending + morphing
@Namespace private var ns
GlassEffectContainer(spacing: 20) {
    HStack(spacing: 20) {
        Button("Edit", systemImage: "pencil") { }.glassEffect().glassEffectID("edit", in: ns)
        if expanded {
            Button("Erase", systemImage: "eraser") { }.glassEffect().glassEffectID("erase", in: ns)
        }
    }
}
// toggle with: withAnimation(.snappy) { expanded.toggle() }

// Buttons
Button("Save") { }.buttonStyle(.glassProminent)
Button("Cancel") { }.buttonStyle(.glass)

// Tint for prominence, clear over media (+35% dim when media is bright)
.glassEffect(.regular.tint(.accentColor))
.glassEffect(.clear)
```
Notes: apply `glassEffect` **after** modifiers that change appearance (Apple docs). Limit simultaneous
effects. Use `ToolbarSpacer` to split toolbar glass groups, `scrollEdgeEffectStyle` for bars over
scroll views, `backgroundExtensionEffect()` for hero media under sidebars, `tabBarMinimizeBehavior(.onScrollDown)`.

Fallback for iOS < 26: `#available(iOS 26, *)` → else `.background(.regularMaterial, in: .capsule)`.
Never ship a shader that imitates glass on iOS 26+.

## UIKit / AppKit

```swift
// UIKit
let glass = UIGlassEffect()            // configure per Apple docs (tint, interactive)
let view = UIVisualEffectView(effect: glass)
let container = UIVisualEffectView(effect: UIGlassContainerEffect())
var cfg = UIButton.Configuration.glass()            // .prominentGlass()
view.layer.cornerCurve = .continuous

// AppKit (macOS 26)
let g = NSGlassEffectView(); g.contentView = myContent
let c = NSGlassEffectContainerView()
button.bezelStyle = .glass
// macOS 27: g.effectIsInteractive = true
```
Check property names in the docs for your SDK; the registry in `references/apple-hig.md` lists what was
verified to exist.

## Typography, symbols, color

- `Font.body`, `.headline`, `.largeTitle` (Dynamic Type automatic); custom fonts via
  `Font.custom(_:size:relativeTo:)`. Never hard-code sizes for text styles.
- `Image(systemName:)` + `.symbolRenderingMode(.hierarchical)`, `.symbolEffect(.bounce, value:)`,
  `.contentTransition(.symbolEffect(.replace))`. `.imageScale(.small/.medium/.large)` for emphasis.
- Colors: `Color.primary/.secondary`, `Color(uiColor: .secondaryLabel)`, `.tint`, `Color.accentColor`.
- Shapes: `RoundedRectangle(cornerRadius: r, style: .continuous)`, `ConcentricRectangle()`,
  `.containerShape(.rect(cornerRadius: 30))`.

## Motion

`withAnimation(.spring(duration: 0.35, bounce: 0.12))`, `.animation(.smooth, value:)`, `PhaseAnimator`,
`KeyframeAnimator`, `matchedGeometryEffect`, `navigationTransition(.zoom(sourceID:in:))`. Check
`@Environment(\.accessibilityReduceMotion)` and swap to `.opacity` transitions.

## Accessibility environment

`\.accessibilityReduceTransparency`, `\.accessibilityReduceMotion`, `\.colorSchemeContrast`,
`\.accessibilityShowButtonShapes`, `\.dynamicTypeSize`. Test with Xcode Environment Overrides and
Accessibility Inspector (it uses the WCAG table from the HIG).

## Metal / custom effects

For effects beyond materials (e.g. distortion on images, not on controls): SwiftUI
`.layerEffect(ShaderLibrary.myShader(...), maxSampleOffset:)` / `.distortionEffect`. The GLSL in
`shaders/liquid-glass.frag.glsl` ports to Metal Shading Language almost 1:1 (vec→float2/3/4,
`texture` → `layer.sample`). Use only for content effects, never to fake system glass.

## RealityKit / visionOS

`glassBackgroundEffect()` for custom windows/ornaments, `ornament(attachmentAnchor:)`,
`hoverEffect()`, `RealityView { content, attachments in }` with `ViewAttachmentComponent`. See
`references/visionos.md`.

## Reference components

`components/swiftui/NexusGlassToolbar.swift` (status: **untested** in this Linux environment; uses
only APIs from the verified registry).

## Capture

`xcrun simctl io booted screenshot out.png`; toggle appearance `xcrun simctl ui booted appearance dark`;
increase contrast `xcrun simctl ui booted increase_contrast enabled` (Xcode 15+; verify flag on your
Xcode); Dynamic Type `xcrun simctl ui booted content_size extra-extra-extra-large`.
