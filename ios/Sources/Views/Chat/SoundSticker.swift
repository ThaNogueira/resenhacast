import SwiftUI
import AVFoundation

@MainActor
final class StickerPlayback: ObservableObject {
    static weak var audible: StickerPlayback?
    @Published var playingSound = false
    let player = AVPlayer()
    private var remaining = 0

    func open(_ path: String, preview: Bool) {
        guard let url = URL(string: path, relativeTo: AppConstants.baseURL)?.absoluteURL,
              url.host == AppConstants.baseURL.host else { return }
        let cookies = HTTPCookieStorage.shared.cookies(for: url) ?? []
        let asset = AVURLAsset(url: url, options: [AVURLAssetHTTPCookiesKey: cookies])
        player.isMuted = true
        player.actionAtItemEnd = .pause
        player.replaceCurrentItem(with: AVPlayerItem(asset: asset))
        if preview { player.seek(to: CMTime(seconds: 0.01, preferredTimescale: 600)) }
        else { player.play() }
    }

    func silence() {
        player.isMuted = true
        playingSound = false
        remaining = 0
        if Self.audible === self { Self.audible = nil }
    }

    func toggle() {
        if playingSound { silence(); return }
        Self.audible?.silence()
        Self.audible = self
        remaining = 3
        player.seek(to: .zero)
        player.isMuted = false
        playingSound = true
        player.play()
    }

    func ended() {
        if playingSound {
            remaining -= 1
            if remaining == 0 { silence() }
        }
        player.seek(to: .zero)
        player.play()
    }
}

private final class StickerLayerView: UIView {
    override class var layerClass: AnyClass { AVPlayerLayer.self }
}

private struct StickerSurface: UIViewRepresentable {
    let player: AVPlayer
    func makeUIView(context: Context) -> StickerLayerView {
        let view = StickerLayerView()
        (view.layer as? AVPlayerLayer)?.player = player
        return view
    }
    func updateUIView(_ view: StickerLayerView, context: Context) {}
}

struct SoundSticker: View {
    let path: String
    var preview = false
    @StateObject private var audio = StickerPlayback()
    @Environment(\.scenePhase) private var phase

    var body: some View {
        StickerSurface(player: audio.player)
            .allowsHitTesting(false)
            .overlay(alignment: .topLeading) {
                if preview {
                    Image(systemName: "speaker.wave.2.fill").font(.caption2)
                        .padding(5).background(.black.opacity(0.6), in: Circle()).foregroundColor(.white)
                } else {
                    Button { audio.toggle() } label: {
                        Image(systemName: audio.playingSound ? "speaker.wave.2.fill" : "speaker.slash.fill")
                            .font(.caption).foregroundColor(.white).frame(width: 30, height: 30)
                            .background(.black.opacity(0.58), in: Circle())
                            .frame(width: 44, height: 44).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(audio.playingSound ? "Silenciar figurinha" : "Ativar som da figurinha")
                }
            }
            .onAppear { audio.open(path, preview: preview) }
            .onReceive(NotificationCenter.default.publisher(for: .AVPlayerItemDidPlayToEndTime)) { note in
                if !preview, let item = note.object as? AVPlayerItem, item === audio.player.currentItem { audio.ended() }
            }
            .onChange(of: phase) { state in
                if state != .active { audio.silence(); audio.player.pause() }
                else if !preview { audio.player.play() }
            }
            .onDisappear {
                audio.silence()
                audio.player.pause()
                audio.player.replaceCurrentItem(with: nil)
            }
    }
}
