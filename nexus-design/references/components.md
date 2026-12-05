# System components — anatomy and rules

Web reference implementations live in `components/nexus-components.css` (+ `.js`); SwiftUI in
`components/swiftui/`, Compose in `components/compose/`. On Apple platforms always use the system
control; the notes below are for matching it elsewhere and for reviewing.

## iOS 27 grouped screens (measured from Apple's iPhone User Guide screenshots; tokens `ios27`)
- Study the current screenshots before building; remembered iOS 15–18 layouts read as dated.
- Cards radius 26, rows 52 (74 with subtitle), side margin 16, separators inset on both sides.
- Switch 64×28 with a 39×24 pill thumb. Badges 29, filled white glyphs, soft top light.
- Section headers 17 semibold secondary, not small grey caps. Back button is a 44 glass circle.
- Root Settings has no tab bar; search is a floating glass capsule at the bottom.
- Appearance: Light/Dark previews with radio checks, Automatic switch, Liquid Glass clear↔tinted slider.

## Buttons
- Styles: prominent (filled accent, one per region), glass/bordered (secondary), plain (tertiary, text
  in accent), destructive (red role). Capsule by default; icon-only = circle 44.
- Label: verb, title case on Apple (“Save”, “Add Photo”). Icon + text only when the icon adds meaning.
- States: normal, pressed (scale 0.96 + highlight), disabled (40% opacity, no hover), focus ring.

## Toggles (switches)
- Use for on/off of a setting that takes effect immediately. The whole row is tappable.
- Green when on (system green), white thumb with soft shadow; during touch the thumb stretches and,
  on iOS 26+, takes a transient Liquid Glass appearance (HIG Materials exception).
- Never a switch for actions (“Delete”) or for choices of >2 options (use segmented/menu).

Active state (HIG Materials: toggles and sliders "take on a Liquid Glass appearance … when a person
activates it"): web `enhanceLiveGlass()` in `components/liquid-glass/live-controls.js` turns the
pressed thumb into a clear glass lens larger than the track that follows the finger and springs back;
at rest the thumb stays plain white. Lens size is a nexus preset, not an Apple measurement.

## Segmented controls
- 2–5 mutually exclusive options of a view mode. Equal widths, short labels, a sliding thumb with spring.
- Not for navigation between unrelated screens (use tabs).

## Sliders
- Continuous values; show min/max glyphs (small A / large A) when meaning is spatial. Track 4–6 px,
  thumb 28. Value labels only if precision matters.

## Navigation: tab bars, toolbars, sidebars
- iOS 26 tab bar: floating glass capsule; minimizes on scroll (`tabBarMinimizeBehavior`); may include a
  separate search tab. 3–5 tabs. Selected tab: tinted icon + subtle pill.
- Toolbars float on glass; group related actions in one glass shape; separate groups with
  `ToolbarSpacer`; secondary actions go into an overflow menu (iOS 27 `ToolbarOverflowMenu`).
- Sidebars (iPad/macOS): glass, regular variant, content extends under them
  (`backgroundExtensionEffect()` for hero media).

## Search
- iOS 26: search field at the bottom on iPhone (reachability), in the toolbar on iPad/macOS.
  Capsule, magnifying-glass icon, placeholder names the scope (“Search Maps”), dictation button.
- Show recents/suggestions immediately on focus; results update as you type.

## Sheets
- Bottom sheets with detents (medium/large); grabber 36×5; glass background on iOS 26 when not full
  height; corners concentric with the device. Dismiss by swipe down; destructive dismissals confirm.

## Menus and context menus
- Popover menu with rounded rect (≈14), items 36–44 tall, icon leading (HIG 2026: menu item icons
  guidance updated — keep icons consistent: all items or none in a group), destructive items red, separators
  between groups. Morph from the triggering glass button where possible.

## Alerts and dialogs
- Title (headline), one-sentence message, 1–2 buttons (3 max stacked). Destructive action red, default
  action bold/prominent, Cancel always available. Glass regular variant (text-heavy).
- Don't use alerts for information that could be inline.

Web: present with a scale spring from 0.82 (`--nx-spring-expressive`, slight overshoot) and a
scrim fade; dismiss with a 160 ms scale to 0.94 and fade. Panel = Regular Liquid Glass over the page
(`dom-glass.js`, Chromium refracts; other engines get the solid fallback). Buttons use `pressMorph()`:
they grow under the finger, stretch with the drag and light gathers under it. The exact iOS 26 curve
is not published: these values are nexus presets.

## Lists / settings
- Inset grouped: radius 22-ish, rows ≥44, separators inset to text, chevron for navigation, value in
  secondary color on the trailing side, switches trailing. Section headers in footnote secondary; footers
  explain consequences.
- Settings badge icons: system-color rounded squares with white glyphs.

## Notifications
- Banner: app icon, title (semibold), body (2–4 lines), relative time trailing; glass (or material)
  rounded rect concentric with screen; swipe up to dismiss; grouped stacks.

## Control Center–style tiles
- Grid of glass modules: 1×1 circles/rounded squares for toggles (icon only, tinted when on), 2×1/2×2
  modules for sliders (brightness/volume as tall rounded sliders whose fill is the value). Long-press
  expands. Accent color only for on states.

## Dock / launcher (desktop)
- Single glass shelf, icons 48–64 px, magnification optional (respect Reduce Motion), running indicator
  dot below, separators between app groups. Icons must be real app icons; never emoji.

## Windows (macOS 26/27)
- Unified toolbar on glass, traffic lights top-left, sidebar inset with rounded corners concentric with
  the window; content extends under the sidebar and toolbar; title in toolbar.

## Checklist per component
Size ≥ hit target · states (hover/pressed/focus/disabled/loading) · light/dark/IC/RT screenshots ·
keyboard and screen reader labels · motion respects Reduce Motion.
