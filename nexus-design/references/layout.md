# Layout — hierarchy, grids, spacing, sizes

## Facts (HIG Layout, Accessibility)

- Visual hierarchy: the most important information is the most prominent; group related items;
  give essential content enough space; use alignment to communicate structure.
- Adaptability: respond to size classes (compact/regular), Dynamic Type, orientation, multitasking
  windows; respect **safe areas** and layout margins; controls stay in reach on large phones.
- Control sizes and padding: 44×44 pt default (iOS), 28 minimum; ~12 pt padding around bezeled
  controls, ~24 pt around unbezeled.
- tvOS grids (two to nine columns) are tabulated in the HIG; visionOS: button centers ≥60 pt apart.

## Spacing system (nexus preset)

4-pt base grid: 2, 4, 8, 12, 16, 20, 24, 32, 44, 64 (`--nx-space-1…10`). Common uses:
- Screen side margin: 16 (compact) / 20 (regular phone) / 24–32 (tablet, desktop content columns).
- Between related elements in a group: 8; between groups: 24–32; section header to list: 8.
- List row: min-height 44, vertical padding 10–12, text start inset 16 (or 60 with a 30 px badge icon).
- Floating controls: 12–16 from screen edges and from each other; ≥8 between separate glass shapes,
  or merge them into one shape (container) when they're one group.

`visual_audit.mjs` reports the share of paddings/margins/gaps on the 2-px grid (<85% = review).

## Composition patterns

| Pattern | Use |
|---|---|
| Large title + scrolling content + floating glass toolbar/tab bar | iOS app root screens |
| Full-bleed content (map/photo/video) + floating glass controls in corners + bottom search/sheet | media, maps |
| Sidebar (glass, regular) + content + inspector | iPad/macOS productivity |
| Inset grouped list | settings, forms |
| Sheet with detents (medium/large) | secondary tasks without leaving context |

Rules:
1. One primary action per screen region; it gets the prominent style; others are secondary/plain.
2. Content leads, chrome recedes. Controls float over content; do not frame content in boxes in boxes.
3. Max reading width ~ 680 px for text-heavy columns on large screens.
4. Avoid decorative containers: a card must group things that belong together or be tappable as a unit.
5. Respect safe areas (`env(safe-area-inset-*)`, `viewport-fit=cover`; Telegram `--tg-safe-area-inset-*`).
6. Responsive: verify at 390×844, 820×1180, 1440×900 at least; no horizontal scroll (audit: critical).
7. Empty, loading and error states are layouts too — screenshot them.

## Sizing quick table

| Item | Size |
|---|---|
| Touch target | ≥ 44×44 (iOS), ≥ 48×48 dp (Android Material guidance), ≥ 28×28 pointer UI |
| Nav/toolbar height | 44 + safe area (iOS bars); floating glass bars 48–56 |
| Tab bar (floating capsule) | 54–64 tall incl. 4 px padding |
| Search field | 36–44 tall (capsule) |
| Switch | ≈ 51–52 × 31–32 (row remains ≥ 44 tall and tappable) |
| Slider thumb | 28 |
