// Nexus Design — SwiftUI reference: floating glass controls over full-bleed content (Maps-style).
// Uses only APIs verified in references/apple-hig.md (iOS 26+). Falls back to Material on older OS.
// Status: UNTESTED (authored on Linux without Xcode). Compile in Xcode 26+, screenshot every state
// (light/dark, Reduce Transparency, Increase Contrast, AX text size) before shipping.

import SwiftUI

struct NexusMapScreen: View {
    @State private var query = ""
    @State private var expanded = false
    @FocusState private var searchFocused: Bool
    @Namespace private var glassNS
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        ZStack(alignment: .bottom) {
            MapPlaceholder()                       // your content layer (MapKit Map, photo, video)
                .ignoresSafeArea()

            VStack(spacing: 0) {
                HStack {
                    Spacer()
                    mapControls
                }
                .padding(.horizontal, 16)
                Spacer()
                searchBar
                    .padding(.horizontal, 12)
                    .padding(.bottom, 8)
            }
        }
        .animation(reduceMotion ? .easeInOut(duration: 0.18) : .spring(duration: 0.55, bounce: 0.28), value: expanded)
        .onChange(of: searchFocused) { _, focused in expanded = focused }
    }

    // One glass shape for one group of controls (HIG: group related controls).
    @ViewBuilder private var mapControls: some View {
        let stack = VStack(spacing: 0) {
            Button { } label: { Image(systemName: "location").frame(width: 48, height: 48) }
                .accessibilityLabel("Show my location")
            Divider().frame(width: 24)
            Button { } label: { Image(systemName: "square.3.layers.3d").frame(width: 48, height: 48) }
                .accessibilityLabel("Map layers")
        }
        .font(.system(size: 19, weight: .regular))
        .foregroundStyle(.primary)

        if #available(iOS 26.0, macOS 26.0, *) {
            stack.glassEffect(.regular.interactive(), in: .rect(cornerRadius: 24, style: .continuous))
        } else {
            stack.background(.regularMaterial, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
        }
    }

    @ViewBuilder private var searchBar: some View {
        let content = VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 10) {
                Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
                TextField("Search Maps", text: $query)
                    .focused($searchFocused)
                    .submitLabel(.search)
                Button { } label: { Image(systemName: "mic") }
                    .foregroundStyle(.secondary)
                    .accessibilityLabel("Dictate")
            }
            .font(.body)
            .frame(minHeight: 52)
            .padding(.horizontal, 16)

            if expanded {
                RecentsList()
                    .padding(.horizontal, 8)
                    .padding(.bottom, 8)
                    .transition(.opacity)
            }
        }

        if #available(iOS 26.0, macOS 26.0, *) {
            GlassEffectContainer(spacing: 12) {
                HStack(alignment: .bottom, spacing: 10) {
                    content
                        .glassEffect(.regular, in: .rect(cornerRadius: expanded ? 30 : 26, style: .continuous))
                        .glassEffectID("search", in: glassNS)
                    if !expanded {
                        Button { } label: { Image(systemName: "person").font(.title3).frame(width: 52, height: 52) }
                            .glassEffect(.regular.interactive(), in: .circle)
                            .glassEffectID("account", in: glassNS)
                            .accessibilityLabel("Account")
                    }
                }
            }
        } else {
            content.background(.regularMaterial, in: RoundedRectangle(cornerRadius: 26, style: .continuous))
        }
    }
}

private struct RecentsList: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("Recents").font(.footnote.weight(.semibold)).foregroundStyle(.secondary).padding(.horizontal, 12)
            ForEach(["Blue Door Café", "Harbor Kitchen", "Ferry Terminal"], id: \.self) { name in
                HStack(spacing: 12) {
                    Image(systemName: "mappin.circle.fill").font(.title2).symbolRenderingMode(.multicolor)
                    Text(name).font(.body)
                    Spacer()
                }
                .frame(minHeight: 56)
                .padding(.horizontal, 12)
                .contentShape(Rectangle())
            }
        }
    }
}

private struct MapPlaceholder: View {
    var body: some View { Color(.secondarySystemBackground) } // replace with Map()
}

#Preview { NexusMapScreen() }
