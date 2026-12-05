# Licensing analysis

## Apple materials

| Material | Terms (as read) | What the skill does |
|---|---|---|
| SF Pro / SF Compact / SF Mono / New York fonts | Apple Font License §2: use **solely to create mock-ups of user interfaces for software on Apple's operating systems**; no mock-ups for non-Apple OS; **no embedding** in software or products; no website content/other work product | Not bundled. Web uses `-apple-system` (OS-provided on Apple devices) and Inter (OFL) elsewhere. `slop_scan` flags bundled SF files |
| SF Symbols | SF Symbols terms (HIG): no use in app icons, logos or trademarked use; licensed for Apple-platform apps | Not bundled. Licensed alternatives (Lucide, Material Symbols, Phosphor, Tabler) mapped in `tokens/icon-map.json` |
| Apple Color Emoji | part of Apple OS; no public redistribution license found | Not bundled; alternatives with licenses in `references/emoji.md` |
| HIG text and images | Apple copyright | Not copied. Only **facts** (numbers, names) extracted into `tokens/apple-hig.json` with source URLs; prose is our own |
| Apple Design Resources (Figma/Sketch kits) | Apple's license for the kits | Not downloaded or redistributed; users obtain them from Apple |

## Repositories

| Repo | License | Reuse in this skill |
|---|---|---|
| liquid-glass-lab | MIT | Ideas/formulas only; courtesy notice in THIRD_PARTY_NOTICES.md |
| Axiom, apple-design-skills | MIT | Read for comparison; no text copied |
| agentskills (skills-ref) | Apache-2.0; docs CC BY 4.0 | Spec followed; validator logic re-implemented (no code copied) |
| UnityRefractionURP | MIT | Not copied |
| AndroidLiquidGlass, haze | Apache-2.0 | Recommended dependencies; not vendored |
| liquid-glass-react, shuding/liquid-glass | MIT | Recommended/analysed; not vendored |
| window-vibrancy | Apache-2.0 OR MIT | Recommended dependency |
| tma.js | MIT | Recommended dependency |
| apple-skills, LiquidGlassUI | **none** (all rights reserved) | Read-only reference; nothing copied |

## Bundled assets

Inter 5.3.0 woff2 subsets (OFL-1.1, license file next to fonts); Lucide 1.87.0 subset (ISC + MIT for
Feather-derived icons, license file next to icons). Both allow redistribution with the notices.

## Your project

When you add a dependency suggested by the skill, record its license; check copyleft (OpenMoji CC-BY-SA,
Qt LGPL/GPL, axe-core MPL-2.0 for dev only) and attribution duties (Twemoji graphics CC-BY 4.0).
