# AGENTS.md — how agents use and maintain nexus-design

This file is for any coding agent (Codex, Claude Code, others) working **with** or **on** this skill.

## Using the skill in a project

1. Read `SKILL.md` first; follow its 12-step workflow. Load references through the router only.
2. Facts about Apple come from `tokens/apple-hig.json`, `references/apple-hig.md` (verified API registry)
   or Apple URLs you opened. Label everything else as a preset.
3. Apply the completion gate in [SKILL.md](SKILL.md#workflow-do-these-in-order-do-not-skip-steps).
   Use the [Visual review matrix](references/visual-review.md#1-capture-evidence) for required evidence
   and the [Minimalism budgets](references/minimalism.md#budgets-per-screen-nexus-preset) for presets.

## Two-agent protocol (Claude ↔ Codex)

When both agents are available (e.g. Claude Code with Codex over MCP):

| Role | Claude (lead) | Codex (independent) |
|---|---|---|
| Research | architecture, synthesis, Apple docs | parallel source reading, repo code analysis |
| Build | main implementation | shaders, component review, alternative implementation |
| Review | runs app, captures screenshots | **independent** technical + visual review of the same screenshots |
| Gate | computes VQS from both reviews | flags criticals it can see |

Rules: never fabricate the other agent's output; quote it or summarize it with attribution. If the
other agent has no network or no image input, it must say so, and the lead does that part itself.
Disagreements are resolved by evidence (screenshot, measurement, doc URL), not by authority.
Review prompt template: `references/visual-review.md` §2.

## Maintaining the skill

- Generated files: `tokens/apple-hig.json` (`extract_hig_tokens.py`), `tokens/nexus.css`
  (`build_tokens.py`), `components/liquid-glass/shaders.generated.js` (`embed_shaders.py`).
  Never edit them by hand; `validate_skill.py` fails when they are stale.
- Run `npm test` (Python unit tests + headless Chromium tests) before committing.
- Keep `SKILL.md` < 500 lines; put detail in `references/` (one level deep).
- When adding third-party code or assets: record source URL, commit, license in
  `research/LICENSES.md` and `THIRD_PARTY_NOTICES.md`; never add unlicensed code.
- When Apple changes the HIG: re-run extraction, diff `tokens/apple-hig.json`, update
  `references/apple-hig.md` "What changed" with dated sources.
