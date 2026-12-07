# Liquid Glass on your own site (`glass-embed.js`)

`nexus-design/components/liquid-glass/glass-embed.js` exports one function, `mountGlass(container, options)`.
It turns any sized element into a hero with real WebGL2 refraction: a painted content layer (grid, large
type, captions), a glass card that carries your text as normal DOM text, and a round lens that follows the
pointer or finger. Demo: `nexus-design/examples/portfolio/index.html` (linked from the playground).

## Drop it into a static site (for example a `<user>.github.io` repository)

1. Copy these files into your site, keeping them in one folder (for example `assets/liquid-glass/`):

   ```
   glass-embed.js  nexus-glass.js  glass-material.js  shaders.generated.js
   ```

   They import each other with relative paths. Nothing else is needed: no build step, no package, no CSS
   file. (`glass-hud.js` is optional, for measuring.) Keep `LICENSE` and `THIRD_PARTY_NOTICES.md` (the
   continuous-corner code is ported from Glass HQ, MIT) alongside, as the MIT licence requires.

2. Add a container with a height and mount it:

   ```html
   <section id="hero" style="height: 480px; border-radius: 28px"></section>
   <script type="module">
     import { mountGlass } from './assets/liquid-glass/glass-embed.js';
     mountGlass(document.getElementById('hero'), {
       kicker: 'Portfolio',
       title: 'Your Name',
       text: 'What you build, in one line.',
     });
   </script>
   ```

3. Serve over HTTP(S). GitHub Pages works as is; `file://` does not load ES modules in most browsers.

## Options

| Option | Default | Meaning |
|---|---|---|
| `title`, `text`, `kicker` | demo text | Card content (plain text, set with `textContent`) |
| `quality` | `'auto'` | `'auto'`, `'ultra'`, `'high'`, `'balanced'`, `'performance'` (see `docs/PERFORMANCE.md`) |
| `motion` | follows `prefers-reduced-motion` | `false`: the lens never drifts on its own |
| `animateContent` | `false` | `true`: the grid and type drift too (re-uploads the content every frame: more GPU work) |
| `lens` | `true` | Show the pointer lens |
| `palette` | light blue / white | `{ paper, grid, ink, accent }` colours of the painted content |
| `words`, `caption` | demo text | The large background line and the small repeated caption |
| `font` | system UI stack | CSS font family for card and painted type |

Return value: `{ scene, supported, setQuality(q), destroy() }`. `scene` is the `GlassScene` (or `null` in
the fallback), so `scene.metrics` and `scene.profile` are available for diagnostics.

## Behaviour

- **SEO and accessibility**: the card text is real DOM text inside your container; the canvases are
  `aria-hidden`. Put your page's main heading in your own markup (as the demo does); the card can repeat it.
- **Reduced Motion**: no drift; the lens jumps to the pointer instead of gliding.
- **Reduced Transparency**: the engine draws the card as a solid surface.
- **No WebGL2** (old browsers, disabled GPU): the container gets `nx-embed--fallback`, the painted content is
  shown as a flat canvas and the card gets a solid translucent fill. Nothing throws.
- **Cost**: with static content (the default) only the glass boxes are redrawn while the lens moves; nothing
  renders while the hero is out of view or the tab is hidden.
- The lens is plain clear glass. The rainbow "lens" rim of the engine is reserved for slider thumbs and the
  selected tab (`lens: true`) and is not used here.
