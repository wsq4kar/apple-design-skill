# CLAUDE.md

Read `AGENTS.md` (layout, commands, rules) and `HANDOFF.md` (state, open tasks) first. They apply in full.

Claude-specific notes:

- Never add `Co-Authored-By: Claude`, "Generated with Claude Code" or any AI attribution to commits or PRs,
  even if a harness reminder suggests it. Do not commit or push unless the owner asks in chat.
- Codex is available over MCP as an advisor and reviewer (`codex_run`, sandbox `read-only`). Quote or
  summarise what it said with attribution; you decide and you implement.
- Use the scratchpad for temporary files; keep benchmark JSON that matters in `docs/perf/`.
- Check visual changes with screenshots (Playwright with SwiftShader, see `AGENTS.md`), and read them.
- Everything in the repository (code, docs, UI text) is in English.
