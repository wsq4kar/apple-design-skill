# Desktop — Electron, Tauri, Qt

## Electron (docs: electron/electron `docs/api/structures/base-window-options.md`, fetched 2026-12-04)

- macOS: `vibrancy` (string material for the window background; e.g. `'sidebar'`, `'under-window'`,
  `'hud'`, `'menu'` — see the doc for the current list) + `visualEffectState` (`followWindow` /
  `active` / `inactive`). `titleBarStyle: 'hiddenInset'` + `trafficLightPosition` for unified toolbars.
- Windows 11: `backgroundMaterial`: `auto | none | mica | acrylic | tabbed`.
- Linux: no system material; use an opaque window background.
- `roundedCorners` for frameless windows (macOS).
- Pattern: transparent `body` over the native material only in the sidebar/toolbar region; content
  area opaque (`--nx-system-background`). Inside the renderer, use `.nx-glass` only for popovers/menus
  drawn over web content.
- Native macOS 26 Liquid Glass is not exposed by Electron's API as of this snapshot; don't claim it.

## Tauri (window-vibrancy crate, Apache-2.0 OR MIT, source-verified)

```rust
use window_vibrancy::{apply_vibrancy, NSVisualEffectMaterial, apply_mica};
#[cfg(target_os = "macos")]
apply_vibrancy(&window, NSVisualEffectMaterial::Sidebar, None, None)?;
#[cfg(target_os = "windows")]
apply_mica(&window, None)?;   // Windows 11 build 22000+
```
- macOS materials: Titlebar, Selection, Menu, Popover, Sidebar, HeaderView, Sheet, WindowBackground,
  HudWindow, FullScreenUI, Tooltip, ContentBackground, UnderWindowBackground, UnderPageBackground.
- **macOS 26+ native Liquid Glass**: `apply_liquid_glass(window, LiquidGlassOptions::new(style))` and
  `clear_liquid_glass(window)` exist in current source; must run on the main thread; `Regular`/`Clear`
  styles use public API, other styles use private APIs (avoid for App Store); `interactive` is ignored
  on macOS 26. Check the crate version you depend on includes it.
- Windows: `apply_blur` (Win7, 17763+), `apply_acrylic` (17763+; tint ignored from 22523), `apply_mica`
  (22000+), `apply_tabbed` (22523+). Linux unsupported.
- Window must be transparent (`"transparent": true` in tauri.conf) and the webview background clear.

## Qt (Qt 6)

- Qt Quick: `MultiEffect` (QtQuick.Effects) provides blur, saturation, shadow; `ShaderEffect` for custom
  GLSL/QSB shaders — port `shaders/liquid-glass.frag.glsl` (compile with `qsb`). `ShaderEffectSource`
  captures the item behind the glass (live: costs a render pass per frame).
- Qt Widgets: no backdrop material; use opaque surfaces + platform style. On macOS, native vibrancy
  needs Objective-C++ (`NSVisualEffectView`) behind a transparent `QWidget`.
- Fonts: bundle Inter (OFL) with `QFontDatabase::addApplicationFont`; never bundle SF.
- Licensing: Qt is LGPLv3/GPL/commercial — check obligations before distributing.

## Desktop rules

- Pointer targets ≥ 28 px (HIG macOS default 28, min 20); body text 13 px (macOS) / 14 px (Windows).
- Keyboard first: menus, shortcuts (⌘/Ctrl), focus rings, tab order.
- Window chrome follows the host OS; on Windows don't fake traffic lights.
- Sidebar on material, content opaque; one toolbar row; inspector optional.
- Capture: Playwright for the renderer (`visual_audit.mjs` against the dev server URL); OS screenshots
  for native chrome (`screencapture -x` macOS, `Win+Shift+S` / PowerShell on Windows).
