import SwiftUI
import AVKit
import WebKit

private struct Metadata: Decodable {
    struct Author: Decodable { let name: String; let handle: String }
    struct Media: Decodable { let type: String?; let url: String?; let width: Double?; let height: Double?; let thumbnailUrl: String? }
    let title: String?
    let text: String?
    let stats: [String: Int]?
    let media: Media?
    let width: Double?
    let height: Double?
    let thumbnailUrl: String?
    let author: Author?
    let channel: String?
    enum CodingKeys: String, CodingKey { case title, text, stats, media, width, height, thumbnailUrl, author }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        title = try? c.decode(String.self, forKey: .title)
        text = try? c.decode(String.self, forKey: .text)
        stats = try? c.decode([String:Int].self, forKey: .stats)
        media = try? c.decode(Media.self, forKey: .media)
        width = try? c.decode(Double.self, forKey: .width)
        height = try? c.decode(Double.self, forKey: .height)
        thumbnailUrl = try? c.decode(String.self, forKey: .thumbnailUrl)
        author = try? c.decode(Author.self, forKey: .author)
        channel = try? c.decode(String.self, forKey: .author)
    }
}
private struct Invite: Decodable {
    let name: String
    let member_count: Int
    let icon: String
    let is_member: Bool
    let server_id: String
}

struct LinkCard: View {
    let link: ChatLink
    @EnvironmentObject var store: AppStore
    @State private var info: Metadata?
    @State private var invite: Invite?
    @State private var requested = false
    @State private var expanded = false
    @State private var playing = false
    @State private var failed = false
    @State private var loaded = false
    private var title: String {
        ["youtube":"YouTube","instagram":"Instagram","fxtwitter":"X • FxTwitter","invite":"ResenhaCast",
         "facebook":"Facebook","tiktok":"TikTok","spotify":"Spotify"][link.provider] ?? link.url.host ?? "Mídia"
    }
    private var ratio: CGFloat {
        let w = info?.media?.width ?? info?.width ?? 0
        let h = info?.media?.height ?? info?.height ?? 0
        if w > 0 && h > 0 { return CGFloat(max(0.45, min(w / h, 2.5))) }
        return link.tall ? 9.0 / 16.0 : 16.0 / 9.0
    }
    private var native: URL? {
        if link.provider == "media" { return link.url }
        guard info?.media != nil, link.provider == "instagram" || info?.media?.type == "video" else { return nil }
        return URL(string: "/api/embeds/\(link.provider)/\(link.key)/media", relativeTo: AppConstants.baseURL)?.absoluteURL
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text(title).font(.caption.bold()).foregroundColor(RCTheme.textSecondary)
                Spacer()
                Link("Abrir original ↗", destination: link.url).font(.caption)
            }
            if !requested && (!store.options.previews || store.options.economical) {
                Button("Carregar prévia") { requested = true }
            } else {
                details
                if failed { Text("Prévia indisponível").font(.caption).foregroundColor(RCTheme.textMuted) }
            }
        }
        .padding(12).frame(maxWidth: link.tall ? 295 : 430, alignment: .leading)
        .background(RCTheme.bgSurface)
        .overlay(alignment: .leading) { Rectangle().fill(RCTheme.cyan).frame(width: 3) }
        .clipShape(RoundedRectangle(cornerRadius: store.display.radius))
        .task(id: requested || (store.options.previews && !store.options.economical)) {
            guard (requested || (store.options.previews && !store.options.economical)), !loaded else { return }
            do {
                if link.provider == "invite" {
                    struct Response: Decodable { let invite: Invite }
                    let res: Response = try await APIClient.shared.request("/invites/\(link.key)")
                    invite = res.invite
                } else if ["youtube","instagram","fxtwitter","facebook"].contains(link.provider) {
                    struct Response: Decodable { let embed: Metadata }
                    let res: Response = try await APIClient.shared.request("/embeds/\(link.provider)/\(link.key)")
                    info = res.embed
                }
                loaded = true
            } catch {
                guard !Task.isCancelled else { return }
                loaded = true
                failed = link.player == nil
            }
        }
    }

    @ViewBuilder private var details: some View {
        if let invite {
            HStack {
                AvatarView(avatar: invite.icon, name: invite.name, size: 42)
                VStack(alignment: .leading) {
                    Text(invite.name).bold()
                    Text("\(invite.member_count) membros").font(.caption)
                }
            }
            Button(invite.is_member ? "Abrir servidor" : "Aceitar convite") {
                Task {
                    if !invite.is_member { await store.acceptInvite(codeOrURL: link.key) }
                    if store.servers.contains(where: { $0.id == invite.server_id }) {
                        store.activeTab = .servers
                        await store.selectServer(invite.server_id, autoOpenFirstChannel: true)
                    }
                }
            }.buttonStyle(RCAction(p: store.display))
        } else if !loaded && !failed {
            ProgressView().frame(maxWidth: .infinity)
        } else {
            if let who = info?.author { Text("\(who.name)  @\(who.handle)").font(.subheadline.bold()) }
            if let name = info?.channel { Text(name).font(.caption.bold()) }
            if let caption = info?.text ?? info?.title, !caption.isEmpty {
                Text(caption).font(.subheadline).lineLimit(expanded ? nil : 2)
                if caption.count > 64 || caption.contains("\n") {
                    Button(expanded ? "Ver menos" : "Ver mais") { expanded.toggle() }.font(.caption.bold())
                }
            }
            if let stats = info?.stats {
                Text("♥ \(stats["likes"] ?? 0)   💬 \(stats["comments"] ?? stats["replies"] ?? 0)").font(.caption)
            }
            if link.provider == "image" || info?.media?.type == "image" {
                CachedAsyncImage(urlString: info?.media?.url ?? link.url.absoluteString, maxPixelSize: 900, contentMode: .fit) { Image(systemName: "photo") }
                    .frame(maxHeight: 380)
            } else if native != nil || link.player != nil {
                media
            }
        }
    }
    private var media: some View {
        Color.black.aspectRatio(link.provider == "spotify" ? 1.85 : ratio, contentMode: .fit)
            .overlay {
                if playing {
                    if let url = native { InlineVideo(url: url) }
                    else if let src = link.player { ProviderPlayer(source: src) }
                } else {
                    Button { playing = true } label: {
                        ZStack {
                            Color.black
                            if let image = info?.thumbnailUrl ?? info?.media?.thumbnailUrl, !image.isEmpty {
                                CachedAsyncImage(urlString: image, maxPixelSize: 700, contentMode: .fit) { Color.black }
                            } else {
                                LinearGradient(colors: [RCTheme.cyan.opacity(0.32), .black], startPoint: .topLeading, endPoint: .bottomTrailing)
                            }
                            Image(systemName: "play.fill").font(.title3).foregroundColor(.white)
                                .padding(16).background(.black.opacity(0.65)).clipShape(Circle())
                        }
                    }.buttonStyle(.plain).accessibilityLabel("Reproduzir \(title)")
                }
            }
            .clipShape(RoundedRectangle(cornerRadius: 8))
            .onDisappear { playing = false }
    }
}

struct AttachmentPlayer: View {
    let url: URL
    @State private var playing = false
    var body: some View {
        Group {
            if playing { InlineVideo(url: url) }
            else {
                Button { playing = true } label: {
                    Label("Assistir ao vídeo", systemImage: "play.circle.fill")
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                }
            }
        }.frame(height: 210).background(Color.black).cornerRadius(10)
            .onDisappear { playing = false }
    }
}

struct InlineVideo: View {
    let url: URL
    @State private var player: AVPlayer?
    @State private var error = false
    var body: some View {
        Group {
            if error { Link("Abrir mídia ↗", destination: url) }
            else if let player { VideoPlayer(player: player) }
            else { ProgressView() }
        }
        .task(id: url) {
            let cookies = url.host == AppConstants.baseURL.host ? HTTPCookieStorage.shared.cookies(for: url) ?? [] : []
            let asset = AVURLAsset(url: url, options: [AVURLAssetHTTPCookiesKey: cookies])
            let current = AVPlayer(playerItem: AVPlayerItem(asset: asset))
            player = current
            current.play()
            for _ in 0..<60 {
                try? await Task.sleep(nanoseconds: 250_000_000)
                if Task.isCancelled || current.currentItem?.status == .readyToPlay { return }
                if current.currentItem?.status == .failed { break }
            }
            current.pause()
            error = true
        }
        .onDisappear { player?.pause(); player = nil }
    }
}

// Only fixed provider URLs constructed from validated identifiers reach this view.
private struct ProviderPlayer: UIViewRepresentable {
    let source: String
    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.websiteDataStore = .nonPersistent()
        let view = WKWebView(frame: .zero, configuration: config)
        view.scrollView.isScrollEnabled = false
        let html = """
        <meta name="viewport" content="width=device-width,initial-scale=1">
        <style>body,iframe{margin:0;width:100%;height:100%;background:black;border:none}</style>
        <iframe src="\(source)" referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen></iframe>
        """
        view.loadHTMLString(html, baseURL: AppConstants.baseURL)
        return view
    }
    func updateUIView(_ view: WKWebView, context: Context) {}
    static func dismantleUIView(_ view: WKWebView, coordinator: ()) { view.stopLoading(); view.loadHTMLString("", baseURL: nil) }
}
