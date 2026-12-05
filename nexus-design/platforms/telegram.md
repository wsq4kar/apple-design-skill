# Telegram Mini Apps

Source: core.telegram.org/bots/webapps (fetched 2026-12-04) and Telegram-Mini-Apps/tma.js source (MIT).

## Integration options

1. Official script `https://telegram.org/js/telegram-web-app.js` → `window.Telegram.WebApp`.
2. `@tma.js/sdk` (MIT; packages: bridge, init-data, sdk, sdk-react, sdk-vue, sdk-svelte, sdk-solid).
   The older `@telegram-apps/sdk` 3.x is still on npm (last published 2025-12-05).

## Theme

- `WebApp.themeParams` fields (`bg_color`, `text_color`, `hint_color`, `link_color`, `button_color`,
  `button_text_color`, `secondary_bg_color`, `header_bg_color`, `bottom_bar_bg_color`, `accent_text_color`,
  `section_bg_color`, `section_header_text_color`, `section_separator_color`, `subtitle_text_color`,
  `destructive_text_color`) exposed as CSS variables `--tg-theme-<name-with-dashes>` (e.g. `--tg-theme-bg-color`).
  `colorScheme` light/dark is also `--tg-color-scheme`.
- Map Telegram roles onto nexus tokens so the Mini App matches the user's Telegram theme:

```css
:root {
  --nx-system-background: var(--tg-theme-bg-color, #fff);
  --nx-secondary-system-grouped-background: var(--tg-theme-section-bg-color, var(--tg-theme-bg-color));
  --nx-system-grouped-background: var(--tg-theme-secondary-bg-color, #F2F2F7);
  --nx-label: var(--tg-theme-text-color, #000);
  --nx-text-secondary: var(--tg-theme-hint-color, rgba(60,60,67,.78));
  --nx-accent: var(--tg-theme-button-color, #1E6EF4);
  --nx-accent-text: var(--tg-theme-link-color, #1E6EF4);
  --nx-separator: var(--tg-theme-section-separator-color, rgba(60,60,67,.29));
}
```
Check contrast of the resulting pairs at runtime (themes are user-defined): if `hint_color` on
`section_bg_color` < 4.5:1 for body text, fall back to `text_color` at 70%.

## Viewport and safe areas (Bot API 8.0+)

- Official script: `WebApp.safeAreaInset` and `WebApp.contentSafeAreaInset` (objects with
  top/bottom/left/right) and CSS variables `--tg-safe-area-inset-*`, `--tg-content-safe-area-inset-*`;
  viewport: `--tg-viewport-height`, `--tg-viewport-stable-height`; `requestFullscreen()`/`exitFullscreen()`;
  `disableVerticalSwipes()` (Bot API 7.7) for drag-heavy UIs.
- tma.js: `viewport.mount()` then `viewport.bindCssVars()` — **different variable names**:
  `--tg-viewport-safe-area-inset-*` and `--tg-viewport-content-safe-area-inset-*`. Pick one source and
  use its names consistently.
- Layout: pad content by `max(safe, contentSafe)` top and bottom; in fullscreen the Telegram header
  overlays content (content safe area).

## Controls

- Prefer Telegram's native **MainButton/SecondaryButton** (bottom bar) for the primary action; style
  in-app controls with nexus components.
- Haptics: `HapticFeedback.impactOccurred('light'|'medium'|'heavy'|'rigid'|'soft')`,
  `notificationOccurred('error'|'success'|'warning')`, `selectionChanged()` (Bot API 6.1+). Use on
  discrete events only.
- BackButton for navigation instead of an in-page back arrow.

## Glass in Telegram

Mini Apps run in WKWebView (iOS/macOS), Android WebView (Chromium) and desktop/web clients. CSS
`backdrop-filter` works broadly; SVG-in-backdrop refraction only in Chromium WebViews. Use `.nx-glass`
for floating bars; the WebGL scene only over your own canvas/media. Test in the iOS and Android clients —
desktop Telegram (Qt) renders differently.

## Capture

Run the app locally, open it in Playwright with `?tgWebAppData` mocked (tma.js offers `mockTelegramEnv`)
for `visual_audit.mjs`, then confirm on real clients with device screenshots.
