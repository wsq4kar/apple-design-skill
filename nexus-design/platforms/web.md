# Web — HTML/CSS/JS, WebGL2, WebGPU, React, Vue, Svelte

## Stack choices (verified 2026-12-04)

| Need | Use | License |
|---|---|---|
| Tokens | `tokens/nexus.css` (generated) | MIT |
| Controls | `components/nexus-components.css` + `.js` (native elements, ARIA) | MIT |
| Glass over arbitrary DOM | `.nx-glass` (backdrop-filter blur + saturate + tint + rim) | MIT |
| Glass with real refraction over media/map/canvas | `components/liquid-glass/nexus-glass.js` (WebGL2, experimental) | MIT |
| React glass prototype | `liquid-glass-react` 1.1.1 (rdev; SVG displacement; Safari/Firefox show blur only) | MIT |
| Reference optics | TheTechBot/liquid-glass-lab (WebGL2 + SVG paths, validation harness) | MIT |
| Icons | `lucide-static` / `lucide-react` 1.87.0 | ISC (+MIT Feather) |
| Font fallback | Inter Variable (`@fontsource-variable/inter` 5.3.0, opsz axis) | OFL-1.1 |
| Springs in JS | `motion` 14.x (`spring`, `animate`), `@react-spring/web` 10.x | MIT |
| Visual audit | Playwright 1.65 (`scripts/visual_audit.mjs`), optional `@axe-core/playwright` | Apache-2.0 / MPL-2.0 |
| Color math | `culori` 4.x | MIT |

## Glass on the web: three tiers

1. **CSS material** (all modern browsers). Blur + saturation + low-alpha tint + 0.5 px inner rim +
   1 px top highlight + neutral shadow. It cannot refract. Use for menus, toolbars, tab bars over DOM.
   `-webkit-backdrop-filter` is still needed for older Safari. Never stack backdrop-filters (cost
   multiplies; nested glass is also a design error).
2. **SVG displacement in backdrop-filter** (`backdrop-filter: url(#lens) blur(…)`): only Chromium
   applies SVG filters in `backdrop-filter`; Safari/Firefox ignore the `url()` part → keep a CSS-only
   fallback (feature-test by rendering, not by UA where possible). Displacement maps must be generated
   per element size (RG channels = normal × falloff, 128 = neutral).
3. **WebGL2 scene** (`GlassScene`): draws your content source (canvas/image/video) and up to 8 glass
   shapes in one pass with real refraction, frosting, dispersion, Fresnel and press springs. DOM
   elements sit on top for crisp text. Constraint: the content must be a drawable source you control
   (WebGL cannot read DOM pixels; cross-origin media needs CORS).

```html
<canvas id="glass"></canvas>  <!-- position: fixed; inset: 0 -->
<script type="module">
  import { GlassScene } from './components/liquid-glass/nexus-glass.js';
  const scene = new GlassScene(document.getElementById('glass'), { source: myCanvas });
  scene.add(document.querySelector('.toolbar'), { interactive: true });
  // when myCanvas changes: scene.invalidate();
</script>
```
Options: `merge` (px, smooth union = container spacing), `bezel`, `thickness`, `ior`, `frostRegular`,
`frostClear`, `dispersion`, `saturation`, `specular`, `rim`, `shadow`. Handles DPR, context loss,
`prefers-reduced-transparency` (solid), dark mode, reduced motion (no press spring).
`quality: 'auto' | 'ultra' | 'high' | 'balanced' | 'performance'` (default `auto`: the full model, stepping
down only on measured long frames; `scene.setQuality()` at runtime). Measure on the target device with the
Glass Lab HUD (`?hud=1`); see `docs/PERFORMANCE.md` in the repository. For a self-contained hero on a static
site use `components/liquid-glass/glass-embed.js` (`mountGlass(container, options)`).

WebGPU: available in Chromium and Safari 26 (verify target browsers); port the GLSL to WGSL only if you
already render with WebGPU — WebGL2 has wider reach today.

## Framework integration

- **React**: wrap `GlassScene` in a component; create in `useEffect`, call `scene.destroy()` on cleanup;
  `scene.add(ref.current)` per glass child; call `scene.requestFrame()` after layout-affecting state
  changes. Don't re-create the scene on every render. SSR: guard `window`/`navigator` (liquid-glass-react
  reads `navigator.userAgent` during render).
- **Vue**: `onMounted`/`onBeforeUnmount`; template refs for hosts.
- **Svelte**: an action `use:glass={scene}` that calls `add`/`remove`.
- Tailwind: map tokens in `theme.extend` to the CSS variables; ban `shadow-purple-*`, `from-purple-*`
  (slop_scan catches them).

## Checklist

- `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">` + safe-area
  insets. `color-scheme: light dark`.
- Native controls first (`button`, `input type=checkbox role=switch`, `input type=range`, radio groups).
- Focus-visible rings; Escape closes overlays; focus returns to trigger.
- `prefers-reduced-motion`, `prefers-contrast: more`, `prefers-reduced-transparency`, `forced-colors`.
- Fonts preloaded (`<link rel="preload" as="font" type="font/woff2" crossorigin>`) and verified rendered
  (audit `fonts` shows the resolved family).
- Run `slop_scan.py` and `visual_audit.mjs`; fix criticals; score with VQS.

## Performance

- Glass budget ≤ 6; WebGL scene renders on demand only (no rAF loop at rest).
- `backdrop-filter` cost ∝ area × blur radius: keep blurred areas small; avoid blurring full-screen layers.
- Use `will-change: transform` only during animations.
- Test on a mid-range Android device in Chrome: the WebGL path does up to ~6 SDF evaluations × shapes per
  rim pixel plus 24 texture reads; with 8 shapes and DPR 3 this may drop frames — reduce shapes or DPR cap.
