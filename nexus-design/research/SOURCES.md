# Sources (accessed 2026-12-04)

Status: **read** = content fetched and used; **verified** = specific facts/APIs checked; **unavailable** = could not be read.

## Apple (primary)

| Source | Status | Method |
|---|---|---|
| HIG pages: materials, color, typography, layout, motion, accessibility, sf-symbols, buttons, toggles, menus, app-icons, designing-for-visionos, spatial-layout | read | DocC JSON `developer.apple.com/tutorials/data/design/human-interface-guidelines/<page>.json` (raw cache not redistributed) |
| HIG "What's new" page | unavailable | JSON endpoint returned non-JSON; change logs read per page instead |
| Apple API docs — 60+ symbols (Liquid Glass, materials, springs, symbols, accessibility, visionOS) | verified | DocC JSON per symbol; availability from `metadata.platforms`; list in `references/apple-hig.md` |
| SwiftUI/UIKit/AppKit update notes (June/Sept 2026) | read | `/documentation/updates/<framework>.json` |
| visionOS update notes | unavailable | endpoint returned no content |
| Adopting Liquid Glass; Applying Liquid Glass to custom views | read | DocC JSON |
| developer.apple.com/fonts (font list + license text §2) | read | HTML |
| WWDC25 / WWDC26 session lists | verified | HTML of `/videos/wwdc2025/`, `/videos/wwdc2026/` (titles + URLs). Session videos themselves were **not watched** |
| developer.apple.com/design/resources | not read in depth | Figma/Sketch kits require download; not redistributed |
| developer.apple.com/sf-symbols | not read in depth | SF Symbols app is macOS-only; symbol names in `tokens/icon-map.json` are not machine-verified |
| iPhone User Guide screenshots labelled iOS 27 (pages iph079e1fe9d search, iphd6804774e Appearance) | viewed, measured | Viewed in the built-in browser; geometry measured into tokens `ios27`; images not redistributed |
| Other Apple screenshots / recordings | not used | No Apple device in the environment |

## Third-party documentation

| Source | Status |
|---|---|
| agentskills.io/specification | verified (frontmatter fields, constraints) |
| code.claude.com/docs/en/skills | verified (install paths, discovery, reload) |
| learn.chatgpt.com/docs/build-skills (redirect from developers.openai.com/codex/skills) | verified (`$HOME/.agents/skills`, `$skill-name`, `/skills`) |
| core.telegram.org/bots/webapps | verified (themeParams fields, safe-area fields/CSS vars, haptics, Bot API versions) |
| electron/electron docs/api/structures/base-window-options.md | verified (vibrancy values, visualEffectState, backgroundMaterial) |
| Meta Horizon docs: unity-ovroverlay, os-compositor-layers, os-fixed-foveated-rendering, unity-asw, unity-passthrough | read (facts in `platforms/quest.md`) |
| Meta native compositor layers page | unavailable (HTTP 404) |
| Unity manual: single-pass instancing (Unity 6.6 docs) | read |
| Unity XR Composition Layers docs (@2.6) | unavailable (stub page without content) |
| MacRumors, 2026-06-10 "How Liquid Glass is changing in iOS 27" | search result only (press, not Apple) — used as "reported" |
| google/material-design-icons MaterialSymbolsRounded codepoints | verified (used to validate icon names) |

## Research collaborators

Codex CLI (codex-cli 0.170.0) via MCP — see `CODEX-COLLABORATION.md`. Codex had **no network access**
in its sandbox (it reported DNS failures); its research was local-source analysis of the clones.
