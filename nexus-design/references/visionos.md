# Spatial interfaces — visionOS (and lessons for Quest)

## Facts (HIG: Designing for visionOS, Spatial layout, Materials, Motion, Buttons)

- Comfort first: content within the field of view, positioned relative to the head, but **not
  head-locked** (anchoring to the head makes people feel stuck). The system does not expose a person's
  field of view. Digital Crown recenters content.
- Windows use a system **glass** material (unmodifiable); no separate Dark Mode — glass adapts to the
  luminance behind it. Prefer translucency to opaque areas in windows.
- Custom component materials: `thin` for interactive elements (buttons, selection), `regular` to
  separate sections (sidebar), `thick` for dark elements over regular backgrounds.
- Vibrancy roles: label (standard text), secondaryLabel (descriptions), tertiaryLabel (inactive only).
- Points are **angular** — dynamic scale keeps windows legible as they move away.
- Interaction: look + pinch (indirect) preferred over direct touch; the system draws a hover effect on
  gazed elements; buttons can't have custom hover effects; leave space so hover doesn't overlap
  (button centers ≥60 pt apart; add 4 pt padding around ≥60 pt buttons).
- Button sizes: mini 28, small 32, regular 44, large 52, extra large 64 pt; control default 60×60.
- Depth: use it to communicate hierarchy (sheets push windows back); avoid depth on text; don't
  overuse windows; ornaments attach controls to window edges.
- Motion: avoid peripheral motion, sustained ~0.2 Hz oscillation, world rotation; fade to relocate.
- Typography: default 17 pt, min 12 pt; prefer 2D text.

## APIs

SwiftUI `WindowGroup` / `.windowStyle(.volumetric)`, `ImmersiveSpace`, `glassBackgroundEffect`,
`ornament(…)`, `hoverEffect`, RealityKit `ViewAttachmentComponent` for SwiftUI in 3D,
`RealityView`. WWDC25: "Meet SwiftUI spatial layout", "Design hover interactions for visionOS";
WWDC26: "Build next-generation experiences with visionOS 27".

## Transferable rules for Quest 3 / OpenXR (details in platforms/quest.md)

1. Angular sizing: specify UI in degrees/arc-minutes or meters at a distance, not pixels.
2. World-locked panels at 1–2 m, slightly below eye level, curved for wide panels.
3. Translucent, softly lit panels; never fully opaque walls that hide passthrough.
4. No depth on text; strong contrast; large targets with generous spacing; hover/ray feedback.
5. Keep motion in the center of view, short, and never move the user's frame of reference.
