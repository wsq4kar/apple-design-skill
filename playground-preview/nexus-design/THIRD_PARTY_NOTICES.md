# Third-party notices

## Bundled

| Component | Version | License | Files | Source |
|---|---|---|---|---|
| Inter (variable, opsz+wght, latin & cyrillic subsets via @fontsource-variable/inter) | 5.3.0 | SIL OFL 1.1 | `assets/fonts/inter/*.woff2`, `assets/fonts/inter/OFL.txt` | https://github.com/rsms/inter |
| Lucide icons (43-icon subset of lucide-static) | 1.87.0 | ISC; Feather-derived icons MIT | `assets/icons/lucide/*.svg`, `assets/icons/lucide/LICENSE` | https://github.com/lucide-icons/lucide |
| Phosphor Icons, fill weight (subset of @phosphor-icons/core) | 2.1.1 | MIT | `assets/icons/phosphor-fill/*.svg`, `LICENSE` | https://github.com/phosphor-icons/core |

## Ported code

| Source | License | Ported into |
|---|---|---|
| Glass HQ — `packages/liquid-glass/src/render/shaders/glass.frag.glsl` (continuous-corner `transition()` / `shapeDistance()`, rim-pull, face tone and lighting formulas), github.com/Glass-HQ/liquid-glass @ 3c60beb | MIT, Copyright (c) 2026 Glass HQ | `shaders/liquid-glass.frag.glsl`, `shaders/unity/LiquidGlassCore.hlsl`, `components/liquid-glass/glass-optics.js` (modified: monotonic cap, finite-slope lens, units) |

MIT notice (Glass HQ): Permission is hereby granted, free of charge, to any person obtaining a copy of this
software and associated documentation files (the "Software"), to deal in the Software without restriction,
including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or
sell copies of the Software, subject to the condition that the above copyright notice and this permission
notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED
"AS IS", WITHOUT WARRANTY OF ANY KIND.

## Adapted ideas (no code copied)

| Source | License | What informed this skill |
|---|---|---|
| TheTechBot/liquid-glass-lab (HEAD 8be7f74, 2026-11-18) | MIT, (c) 2026 TheTechBot | Overall WebGL2 glass approach: rounded-box SDF, central-difference normals, Snell refraction, Schlick Fresnel, opposite RGB offsets. `shaders/liquid-glass.frag.glsl` is an independent implementation; MIT notice reproduced here as courtesy. |
| Inigo Quilez — SDF and smooth-min formulas | public articles (formulas) | polynomial `smin` |
| AndrewPrifer/liquid-dom (MIT) | MIT | luminance-gated rim reflection idea (18 px lookup) |
| Framework7 Icons subset | MIT, (c) 2016 Vladimir Kharlampidi | `assets/icons/f7/*.svg` (bundled, licence file included) |
| SwiftUI `Spring` documentation (Apple) | Apple documentation | duration/bounce → stiffness/damping mapping, verified against Apple's example values |

## Development dependency (not bundled)

Playwright 1.65.2 (Apache-2.0) — installed by `npm install` for the audit and tests.

## Not included on purpose

Apple SF fonts, SF Symbols artwork, Apple Color Emoji, Apple wallpapers/screenshots/design-kit files,
code from repositories without a license (hiunlink/LiquidGlassUI, al1h3n/apple-skills).
