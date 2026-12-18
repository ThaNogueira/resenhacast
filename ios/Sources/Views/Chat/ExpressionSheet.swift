import SwiftUI

struct ExpressionSheet: View {
    @EnvironmentObject var store: AppStore
    @Environment(\.dismiss) var dismiss

    let onSendText: (String) -> Void
    let onInsertEmoji: (String) -> Void

    @State private var tab: ExprTab = .gifs
    @State private var gifQuery = ""
    @State private var gifs: [GifItem] = []
    @State private var favorites: [GifItem] = []
    @State private var showFavoritesOnly = false
    @State private var loadingGifs = false

    enum ExprTab: String, CaseIterable {
        case gifs = "GIFs"
        case stickers = "Figurinhas"
        case emojis = "Emojis"
    }

    private let quickUnicode = ["😂", "❤️", "🔥", "👏", "👍", "💀", "🤣", "😮", "🎉", "😭", "🙏", "😎", "🚀", "👀", "💯", "✅"]

    var body: some View {
        NavigationStack {
            VStack(spacing: 10) {
                Picker("Tipo", selection: $tab) {
                    ForEach(ExprTab.allCases, id: \.self) { t in
                        Text(t.rawValue).tag(t)
                    }
                }
                .pickerStyle(.segmented)
                .padding(.horizontal)

                if tab == .gifs {
                    gifsTab
                } else if tab == .stickers {
                    stickersTab
                } else {
                    emojisTab
                }
            }
            .background(RCTheme.bgPrimary)
            .navigationTitle("Expressões")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Fechar") { dismiss() }
                }
            }
        }
        .task {
            await loadTrendingAndFavorites()
        }
    }

    private var gifsTab: some View {
        VStack(spacing: 10) {
            HStack(spacing: 8) {
                HStack {
                    Image(systemName: "magnifyingglass")
                        .foregroundColor(RCTheme.textMuted)
                    TextField("Buscar GIFs (Tenor, GIPHY, Resenha)…", text: $gifQuery)
                        .submitLabel(.search)
                        .onSubmit {
                            Task { await searchGifs() }
                        }
                }
                .padding(.horizontal, 12)
                .frame(height: 38)
                .background(RCTheme.bgSurface)
                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))

                Button {
                    showFavoritesOnly.toggle()
                } label: {
                    Image(systemName: showFavoritesOnly ? "star.fill" : "star")
                        .foregroundColor(showFavoritesOnly ? RCTheme.warn : RCTheme.textSecondary)
                        .frame(width: 38, height: 38)
                        .background(RCTheme.bgSurface)
                        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                }
            }
            .padding(.horizontal)

            let items = showFavoritesOnly ? favorites : gifs
            if loadingGifs && items.isEmpty {
                ProgressView("Buscando GIFs…")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if items.isEmpty {
                Text(showFavoritesOnly ? "Nenhum GIF favorito ainda." : "Nenhum GIF encontrado.")
                    .font(.subheadline)
                    .foregroundColor(RCTheme.textMuted)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                ScrollView {
                    LazyVGrid(columns: [GridItem(.flexible(), spacing: 8), GridItem(.flexible(), spacing: 8)], spacing: 8) {
                        ForEach(items) { item in
                            Button {
                                Haptics.impact(.light)
                                onSendText(item.url)
                                dismiss()
                            } label: {
                                CachedAsyncImage(
                                    urlString: item.preview_url.isEmpty ? item.url : item.preview_url,
                                    maxPixelSize: 320,
                                    animated: store.perfPreset.animateGifs
                                ) {
                                    Rectangle().fill(RCTheme.bgSurface)
                                }
                                .frame(height: 112)
                                .frame(maxWidth: .infinity)
                                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                            }
                        }
                    }
                    .padding(.horizontal)
                    .padding(.bottom, 20)
                }
            }
        }
    }

    private var stickersTab: some View {
        ScrollView {
            if store.expressions.stickers.isEmpty {
                VStack(spacing: 10) {
                    Image("MascotChat").resizable().scaledToFit().frame(width: 56, height: 56)
                    Text("Nenhuma figurinha nos seus servidores ainda.")
                        .font(.subheadline)
                        .foregroundColor(RCTheme.textMuted)
                }
                .padding(.top, 40)
            } else {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 84), spacing: 12)], spacing: 12) {
                    ForEach(store.expressions.stickers) { st in
                        Button {
                            Haptics.impact(.light)
                            onSendText("[sticker:\(st.id):\(st.name)]")
                            dismiss()
                        } label: {
                            VStack(spacing: 4) {
                                CachedAsyncImage(urlString: st.url, maxPixelSize: 220, animated: store.perfPreset.animateGifs, contentMode: .fit) {
                                    RoundedRectangle(cornerRadius: 8).fill(RCTheme.bgSurface)
                                }
                                .frame(width: 76, height: 76)
                                Text(st.name)
                                    .font(.caption2)
                                    .foregroundColor(RCTheme.textSecondary)
                                    .lineLimit(1)
                            }
                        }
                    }
                }
                .padding()
            }
        }
    }

    private var emojisTab: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text("Rápidos")
                    .font(.caption.bold())
                    .foregroundColor(RCTheme.textMuted)
                LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 8), spacing: 12) {
                    ForEach(quickUnicode, id: \.self) { emoji in
                        Button {
                            Haptics.impact(.light)
                            onInsertEmoji(emoji)
                            dismiss()
                        } label: {
                            Text(emoji).font(.system(size: 28))
                        }
                    }
                }

                if !store.expressions.emojis.isEmpty {
                    Text("Emojis dos Servidores")
                        .font(.caption.bold())
                        .foregroundColor(RCTheme.textMuted)
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 52), spacing: 10)], spacing: 10) {
                        ForEach(store.expressions.emojis) { em in
                            Button {
                                Haptics.impact(.light)
                                onInsertEmoji("<:\(em.name):\(em.id)>")
                                dismiss()
                            } label: {
                                CachedAsyncImage(urlString: em.url, maxPixelSize: 96, animated: store.perfPreset.animateGifs, contentMode: .fit) {
                                    Color.clear
                                }
                                .frame(width: 40, height: 40)
                            }
                        }
                    }
                }
            }
            .padding()
        }
    }

    private func loadTrendingAndFavorites() async {
        loadingGifs = true
        defer { loadingGifs = false }
        struct Res: Decodable { let items: [GifItem] }
        if let res: Res = try? await APIClient.shared.request("/gifs/trending") {
            gifs = res.items
        }
        if let favRes: Res = try? await APIClient.shared.request("/gifs/favorites") {
            favorites = favRes.items
        }
    }

    private func searchGifs() async {
        let q = gifQuery.trimmingCharacters(in: .whitespacesAndNewlines)
        if q.isEmpty {
            await loadTrendingAndFavorites()
            return
        }
        loadingGifs = true
        defer { loadingGifs = false }
        struct Res: Decodable { let items: [GifItem] }
        let encoded = q.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? q
        if let res: Res = try? await APIClient.shared.request("/gifs/search?q=\(encoded)") {
            gifs = res.items
        }
    }
}
