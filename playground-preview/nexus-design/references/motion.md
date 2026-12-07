# Motion — springs, transitions, gestures, morphing

## Facts (HIG Motion, SwiftUI docs)

- Add motion purposefully; avoid it on frequent interactions; keep feedback brief and precise;
  let people cancel motion; never make motion the only carrier of information; make it optional.
- Liquid Glass motion responds to direct touch with more emphasis than to trackpad.
- visionOS: avoid motion in the periphery, sustained oscillation (~0.2 Hz is especially bad), rotating
  the world; prefer fades to relocate objects.
- SwiftUI `Spring(duration:bounce:)` defaults `duration 0.5, bounce 0`. `bounce` 0 = critically damped,
  →1 undamped, negative = overdamped. `.smooth`, `.snappy`, `.bouncy` presets take
  `(duration: 0.5, extraBounce: 0)` defaults; Apple documents them qualitatively ("no bounce",
  "small amount", "higher amount"), not numerically.
- Verified mapping (Apple's example: 0.5/0.3 → stiffness 157.9, damping 17.6, mass 1):
  `stiffness = (2π/duration)²`, `damping = 4π(1−bounce)/duration`.

## Presets (nexus, defined like SwiftUI springs)

| Name | duration | bounce | Use | CSS |
|---|---|---|---|---|
| settle | 0.50 | 0 | layout/position changes | `--nx-spring-settle`, `-ms` |
| responsive | 0.35 | 0.12 | press/release, toggles, selection | `--nx-spring-responsive` |
| expressive | 0.55 | 0.28 | glass morphs, sheet detents | `--nx-spring-expressive` |
| micro | 0.22 | 0 | hover/highlight/opacity | `--nx-spring-micro` |

`scripts/build_tokens.py` turns each into a CSS `linear()` easing + exact settle duration
(`python3 scripts/nexus_spring.py 0.35 0.12`). Use as
`transition: transform var(--nx-spring-responsive-ms) var(--nx-spring-responsive)`.

## Platform equivalents

| Platform | API |
|---|---|
| SwiftUI | `.animation(.spring(duration: 0.35, bounce: 0.12), value:)`, `withAnimation(.snappy)` |
| UIKit | `UIView.animate(springDuration:bounce:initialSpringVelocity:delay:options:animations:)` (iOS 17) |
| Web | CSS `linear()` tokens; JS: `motion` (MIT) `spring` with `visualDuration`/`bounce`, or `@react-spring/web` (MIT) |
| Compose | `spring(dampingRatio = 1 − bounce, stiffness = (2π/duration)²)` (mass 1) |
| Unity | critically/under-damped spring integrator (see `components/liquid-glass/nexus-glass.js` substep logic) or DOTween `Ease.OutBack` only as last resort |

## Principles

1. **Interruptible**: gestures can grab an animating element; springs keep velocity (CSS transitions
   don't — use JS springs for draggable things).
2. **Gesture-driven**: during a drag, the element follows the finger 1:1; on release, a spring with the
   release velocity takes it to the nearest rest state (sheet detents, swipe actions).
3. **Spatial continuity**: things come from where they're triggered (glass morph from the button into
   the menu; `glassEffectID` / matched geometry).
4. **Short**: 150–500 ms for UI feedback. Long animations only for onboarding/storytelling.
5. **Reduce Motion**: replace movement/scale/parallax with cross-fades (`--nx-motion-reduced-ms`
   180 ms); disable press "squash" and glass wobble; keep state changes instant and clear.
6. **No ambient loops**: pulsing badges, floating blobs, shimmering borders are slop. Loops only for
   progress/activity, and they stop when done.
7. **Haptics** pair with discrete events on iOS/Telegram (selection change, success, warning), never
   continuous.

## Glass morphing on the web

`components/liquid-glass` merges shapes with a smooth-min radius (`merge`), so two buttons that move
closer than ~`merge` px blend into one blob — the web analogue of `GlassEffectContainer(spacing:)`.
Animate the DOM elements (transform/size); the scene tracks their rects every frame while a
transition runs (see `examples/maps-glass/index.html`, `transitionrun` handler).

## Verify

Record a short screen capture (or frame sequence) of each interaction; check: no jank (>16 ms frames),
no overshoot on layout changes, press feedback < 100 ms, reduced-motion variant captured.
