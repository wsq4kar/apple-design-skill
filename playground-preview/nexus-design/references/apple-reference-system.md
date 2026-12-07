# Apple Reference System

Start with the design question and open the relevant table only. Pick one close observed
interface where available and supplement with a second reference only for a different question.
For each choice keep the ID, source, OS or build, relevant state, decision you can observe,
condition for transfer, and a limitation. Check referenced versions before relying on them.

| Question | Open |
|---|---|
| Composition, hierarchy, proportions, spacing, navigation, adaptive layouts, visual language | [Composition and adaptation](apple-reference-composition.md) |
| Typography, optical alignment, geometry, semantic colors and iconography | [Type, form and semantics](apple-reference-form.md) |
| Materials, motion, active states and native behavior | [Interaction and materials](apple-reference-interaction.md) |

Use these evidence labels. **Guidance** means a sourced Apple recommendation. **API** means
documented capability and availability. **Observed UI** means an actual capture or walkthrough.
**Observed code** means source inspected. Treat claims about the rendered result as hypotheses
until verified visually. Each transfer to the project is a **design hypothesis**, to be checked
with its own users, content and viewport. Preserve version and context with any observation.
Measurements from captures remain estimates. Apple samples and awarded third-party products do not
establish system defaults.

## Source availability

Checked 2026-12-07. The environment returned proxy HTTP 403 for Apple Developer, Support and
product pages checked below. Prior evidence is labelled and can be used within its limits.
Official Apple GitHub sample source was available. For visual or version gaps, use an official
capture, a supplied recording with build and state, or an available device. Record the gap
and use the nearest evidenced principle while it remains open. [Earlier source log](../research/SOURCES.md)

| Source family | Status and scope |
|---|---|
| [Apple HIG](https://developer.apple.com/design/human-interface-guidelines/) | Live blocked. Prior HIG token extraction dated 2026-12-04 and local references available. |
| [Apple Design Resources](https://developer.apple.com/design/resources/) | Live blocked. Kits were not inspected here. When available, use a matching OS kit for asset geometry and test it separately from runtime behavior. |
| [Apple Developer Documentation](https://developer.apple.com/documentation/) | Live blocked for checked symbols. Use the dated local registry for SwiftUI, UIKit and AppKit availability and mark runtime visuals pending. |
| [WWDC Design videos](https://developer.apple.com/videos/design/) | Direct access to [Meet Liquid Glass](https://developer.apple.com/videos/play/wwdc2025/219/) and [Get to know the new design system](https://developer.apple.com/videos/play/wwdc2025/356/) blocked. Use an associated official sample where evidenced. Treat the presenter’s explanation or video timing as unavailable until the session is viewed. |
| [Apple Design Awards](https://developer.apple.com/design/awards/) | Live blocked. No awards entry is analyzed here. An accessible entry can supply a precedent for individual expression on Apple platforms, with third-party authorship recorded. |
| System interfaces | [iOS guide](https://support.apple.com/guide/iphone/welcome/ios) is represented by earlier iOS 27 capture notes for two views only. Live guide access blocked. [iPadOS](https://support.apple.com/guide/ipad/welcome/ipados), [macOS](https://support.apple.com/guide/mac-help/welcome/mac), and [visionOS](https://support.apple.com/guide/apple-vision-pro/welcome/visionos) lack current system captures in this environment. Apple samples show layout decisions within their stated targets. |
| Official product sites | [iOS](https://www.apple.com/ios/) and [Apple Vision Pro](https://www.apple.com/apple-vision-pro/) blocked. Product pages, when accessible, can supply pacing and product storytelling references. Treat marketing and app navigation as distinct contexts. |
| Native components | SwiftUI sample code inspected on GitHub. UIKit and AppKit entries use the earlier verified API registry. Current native renders remain unverified. |
