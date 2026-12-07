# Minimalism — the Apple subtraction rule

Apple screens look calm because almost everything that could be on them was removed. The content
and the one thing the user came to do stay; everything else is hidden, merged or deleted. A screen
is finished when removing any remaining element would break a task, not when nothing more can be
added.

This file is a rule, not a style. It applies before any styling (`anti-slop.md` covers decoration;
this covers *how much* is on the screen).

## The test for every element

Ask, in this order, and stop at the first yes:

1. **Delete it?** Does the user lose a task, a state, or information they need *now*? No → delete.
2. **Merge it?** Does another element already say or do the same thing (title + caption that repeat,
   icon + label + value that mean one thing, two buttons to the same place)? Yes → keep one.
3. **Defer it?** Is it needed only sometimes (advanced options, rare actions, secondary info)?
   Yes → move it behind a row, a menu (`…`), a disclosure, a sheet or a long-press.
4. **Quiet it?** It must stay visible but is not the point → secondary label colour, no icon, no
   fill, smaller weight — never a second accent.

## Budgets per screen (nexus preset)

These project presets apply per screen. Accessibility, completion of the task and platform conventions
take precedence. Record any excess with a written reason (`nexus-allow: minimalism <reason>` in code, or a note in the review).

| What | Budget | Notes |
|---|---|---|
| Prominent (filled / tinted) actions | **1** | Everything else plain, bordered-less or glass. A sheet has one confirm. |
| Accent colours | **1** | Used only for interactive elements and selection state. Status colours (red destructive, green on) are system semantics, not accents. |
| Type sizes visible at once | **≤ 4** | e.g. large title, body, subheadline/footnote, caption. Audit: `too-many-font-sizes-minimal`. |
| Font weights visible at once | **≤ 3** | regular + semibold + bold (title). Audit: `too-many-font-weights`. |
| Decorative elements | **0** | Illustrations, badges, dividers, background shapes, gradients without a function. |
| Icons | only where Apple puts them | Settings row badges, tab bars, toolbars, list leading glyphs. Never an icon beside every label or inside every button that already has a word. |
| Lines of secondary text per row | **≤ 1** | Only when it changes a decision (e.g. Wi‑Fi network name). Never restate the title. |
| Visible actions in a toolbar / nav bar | **≤ 3** | The rest goes into a `…` menu. |
| Glass surfaces | **≤ 6** per view | Already enforced (`glass-overuse`). visionOS / Quest: one window + its ornaments. |
| Motion | only for a state change the user caused | No idle, looping or attention-seeking animation. |

## What Apple removes that generated UIs keep

- Section headers on a list with one section; headers that repeat the screen title.
- Helper text under fields that repeats the placeholder; "Learn more" links on every row.
- Card-in-card, borders around grouped lists, shadows on content.
- Separate "Edit", "Settings" and "More" buttons — one `…` menu.
- Explanatory subtitles under a large title ("Manage your preferences here").
- Icons in buttons that already have a clear verb; chevrons on rows that do not navigate.
- Empty states with illustrations; Apple uses one SF Symbol, a title and one line.
- Counts, badges and dots that the user cannot act on.

## Copy is part of the minimum

- The shortest label that is still unambiguous: "Delete", not "Delete this item permanently".
- Buttons are verbs; rows are nouns; values are facts.
- One sentence per message. If it needs two, the screen needs a sheet, not more text.

## Procedure (workflow step 7b — subtraction pass)

Run it after implementing and before the first screenshot review:

1. List every visible element on the screen (the audit's DOM pass or a manual inventory).
2. Apply the four questions above to each; write down what was deleted, merged, deferred, quieted.
3. Check the budgets table; the audit reports `too-many-font-weights`, `too-many-font-sizes-minimal`
   and `multiple-prominent-actions`.
4. Screenshot before / after side by side. The after must have **fewer elements**, the same tasks,
   and read faster. Report the element count before → after in the final answer.

If an element survives only because "it looks empty without it", it goes: empty space is how Apple
separates things.
