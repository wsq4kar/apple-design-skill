# Nexus Design — Apple Visual Engineering Skill

An [Agent Skill](https://agentskills.io/specification) for designing and building Apple-grade
interfaces (iOS 26/27, macOS, visionOS, Liquid Glass) on any stack, with tools that force visual
evidence: real screenshots, pixel-measured contrast, an AI-slop scanner and a 0–100 Visual Quality Score.

Works with Claude Code, OpenAI Codex CLI and other agents that read `SKILL.md`.

## What's inside

| Path | Contents |
|---|---|
| `SKILL.md` | Activation, non-negotiable rules, 12-step workflow, router to the rest |
| `references/` | HIG map + verified API registry, Liquid Glass, typography, SF Symbols, emoji, colors, geometry, layout, motion, components, accessibility, visionOS, anti-slop, visual review/VQS |
| `platforms/` | web (HTML/CSS/JS, WebGL2/WebGPU, React/Vue/Svelte), swift (SwiftUI/UIKit/AppKit/RealityKit/Metal), android (Compose), unity (URP/HLSL/Shader Graph), quest (Quest 3/OpenXR), desktop (Electron/Tauri/Qt), telegram (Mini Apps) |
| `tokens/` | `apple-hig.json` (extracted from Apple's HIG), `nexus.tokens.json` (DTCG, provenance-labelled), `nexus.css` (generated), `icon-map.json` |
| `shaders/` | WebGL2 Liquid Glass (GLSL ES 3.00), Unity URP (HLSL core + `.shader`), Android AGSL |
| `components/` | Web components (CSS/JS), WebGL2 `GlassScene` runtime, SwiftUI and Compose references |
| `examples/` | `maps-glass/` (WebGL refraction over a procedural map), `settings/` (component gallery) |
| `scripts/` | token extraction/build, spring converter, icon lookup, contrast, slop scan, visual audit, VQS, skill validator |
| `tests/` | Python unit tests + headless-Chromium browser tests (shader compile/render, example audits) |
| `research/` | Sources, repositories studied, licenses, findings, limitations, Claude↔Codex collaboration log |
| `assets/` | Inter Variable (OFL-1.1) and a subset of Lucide icons (ISC/MIT) with license files |

Status labels used across the skill: **verified** (rendered + screenshotted here), **compiled**
(compiled only), **untested** (authored without the toolchain). Nothing here is labelled production-ready.

## Install (Linux)

Requirements for the tools: Python ≥ 3.10 (stdlib only), Node.js 20+. Playwright is needed only for
`visual_audit.mjs` and browser tests.

### Claude Code (global, all projects)

Claude Code loads personal skills from `~/.claude/skills/<skill-name>/SKILL.md`
(docs: https://code.claude.com/docs/en/skills). New skills are picked up without restart
(`/reload-skills` if it doesn't appear).

```bash
mkdir -p ~/.claude/skills
```
```bash
cp -r nexus-design ~/.claude/skills/nexus-design
```
or keep one copy and symlink it:
```bash
ln -s "$(pwd)/nexus-design" ~/.claude/skills/nexus-design
```
Use: describe the task ("make this settings screen look like iOS 26") or type `/nexus-design`.
Project-only install: `.claude/skills/nexus-design/` inside the repo.

### OpenAI Codex CLI (global)

Codex loads user skills from `$HOME/.agents/skills` (docs: https://learn.chatgpt.com/docs/build-skills,
redirected from developers.openai.com/codex/skills; checked with codex-cli 0.170.0). Project skills:
`.agents/skills/` in the repo.

```bash
mkdir -p ~/.agents/skills
```
```bash
ln -s "$(pwd)/nexus-design" ~/.agents/skills/nexus-design
```
Use: `/skills` to list, `$nexus-design` to invoke, or let Codex match it from the description.
Restart Codex if the skill does not show up.

### Tool dependencies (once per copy)

```bash
cd ~/.claude/skills/nexus-design && npm install && npx playwright install chromium
```

## Quick start

```bash
python3 scripts/validate_skill.py                      # structure, frontmatter, links, generated files
python3 scripts/icon_lookup.py share --platform web     # -> lucide: share
python3 scripts/contrast.py "rgba(60,60,67,0.6)" "#FFFFFF" --size 15
python3 scripts/slop_scan.py path/to/your/src
node scripts/visual_audit.mjs examples/maps-glass/index.html --out nexus-audit
python3 scripts/vqs.py path/to/scorecard.json
npm test                                                # python + browser tests
```

Refresh Apple data after a HIG update:
```bash
python3 scripts/extract_hig_tokens.py && python3 scripts/build_tokens.py
```

## Licensing

Original content: MIT (`LICENSE`). Third-party code, fonts and icons keep their licenses — see
`research/LICENSES.md` and `THIRD_PARTY_NOTICES.md`. The skill ships **no Apple fonts, SF Symbols,
emoji artwork, wallpapers or screenshots**; it explains how to use them where Apple permits (on Apple
platforms, via the system).
