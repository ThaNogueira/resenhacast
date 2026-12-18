import SwiftUI
import UIKit
import ImageIO

// MARK: - ResenhaCast Official Visual Palette & Discord Mobile Surfaces

enum RCTheme {
    static var display: DisplayPrefs = UserDefaults.standard.preference("rc_display", DisplayPrefs())
    static var options: LocalOptions = UserDefaults.standard.preference("rc_options", LocalOptions())
    static var bgPrimary: Color { Color(hex: display.colors[1]) }
    static var bgRail: Color { Color(hex: display.colors[2]) }
    static var bgSecondary: Color { Color(hex: display.colors[3]) }
    static var bgSurface: Color { Color(hex: display.colors[4]) }
    static var bgElevated: Color { Color(hex: display.colors[5]) }
    static var hairline: Color { textPrimary.opacity(display.border) }
    static var cyan: Color { Color(hex: display.accent.isEmpty ? display.colors[6] : display.accent) }
    static let online = Color(hex: "39D89B")         // Official online green
    static let danger = Color(hex: "ED4245")
    static let warn = Color(hex: "F0B232")
    static var textPrimary: Color { display.light ? Color(hex: "141923") : .white }
    static var textSecondary: Color { Color(hex: display.light ? "384151" : "B5BAC1") }
    static var textMuted: Color { Color(hex: display.light ? "536177" : "9399A4") }
}

extension Color {
    init(hex: String) {
        let cleaned = hex.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
        var int: UInt64 = 0
        Scanner(string: cleaned).scanHexInt64(&int)
        let r, g, b, a: UInt64
        switch cleaned.count {
        case 6:
            (r, g, b, a) = ((int >> 16) & 0xFF, (int >> 8) & 0xFF, int & 0xFF, 255)
        case 8:
            (r, g, b, a) = ((int >> 24) & 0xFF, (int >> 16) & 0xFF, (int >> 8) & 0xFF, int & 0xFF)
        default:
            (r, g, b, a) = (57, 185, 235, 255)
        }
        self.init(
            .sRGB,
            red: Double(r) / 255,
            green: Double(g) / 255,
            blue: Double(b) / 255,
            opacity: Double(a) / 255
        )
    }
}

// MARK: - Memory + Disk Media Cache (Zero-Bloat Downsampling)

final class MediaCache {
    static let shared = MediaCache()

    private let imageCache = NSCache<NSString, UIImage>()
    private let dataCache = NSCache<NSString, NSData>()
    private var maxCostBytes: Int = 45 * 1024 * 1024

    private init() {
        imageCache.totalCostLimit = maxCostBytes
        imageCache.countLimit = 220
        dataCache.totalCostLimit = 30 * 1024 * 1024
        dataCache.countLimit = 90
    }

    func applyLimit(_ bytes: Int) {
        maxCostBytes = bytes
        imageCache.totalCostLimit = bytes
        dataCache.totalCostLimit = max(12 * 1024 * 1024, bytes / 2)
    }

    func clearAll() {
        imageCache.removeAllObjects()
        dataCache.removeAllObjects()
        URLCache.shared.removeAllCachedResponses()
        APIClient.shared.session.configuration.urlCache?.removeAllCachedResponses()
    }

    func estimatedMemoryMB() -> Int {
        (APIClient.shared.session.configuration.urlCache?.currentMemoryUsage ?? 0) / (1024 * 1024)
    }

    func fetchImage(url: URL, maxPixelSize: CGFloat = 512) async -> UIImage? {
        let key = "\(url.absoluteString)#\(Int(maxPixelSize))" as NSString
        if let cached = imageCache.object(forKey: key) {
            return cached
        }
        guard let data = await fetchRawData(url: url) else { return nil }
        let decoded = await Task.detached(priority: .utility) { () -> UIImage? in
            Self.downsample(data: data, maxPixelSize: maxPixelSize)
        }.value
        if let decoded {
            let cost = Int(decoded.size.width * decoded.size.height * 4)
            imageCache.setObject(decoded, forKey: key, cost: cost)
        }
        return decoded
    }

    func fetchRawData(url: URL) async -> Data? {
        let key = url.absoluteString as NSString
        if let cached = dataCache.object(forKey: key) {
            return cached as Data
        }
        if url.scheme == "data" {
            return Self.decodeDataURL(url.absoluteString)
        }
        var request = URLRequest(url: url, cachePolicy: .returnCacheDataElseLoad, timeoutInterval: 20)
        request.setValue(AppConstants.baseURLString, forHTTPHeaderField: "Origin")
        do {
            let (data, response) = try await APIClient.shared.session.data(for: request)
            if let http = response as? HTTPURLResponse, !(200...299).contains(http.statusCode) {
                return nil
            }
            if data.count <= 8 * 1024 * 1024 {
                dataCache.setObject(data as NSData, forKey: key, cost: data.count)
            }
            return data
        } catch {
            return nil
        }
    }

    static func resolveURL(_ raw: String) -> URL? {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        if trimmed.hasPrefix("data:image/") {
            return URL(string: trimmed)
        }
        if trimmed.hasPrefix("/") {
            return URL(string: AppConstants.baseURLString + trimmed)
        }
        if trimmed.hasPrefix("http://") || trimmed.hasPrefix("https://") {
            return URL(string: trimmed)
        }
        return nil
    }

    private static func decodeDataURL(_ raw: String) -> Data? {
        guard let comma = raw.firstIndex(of: ",") else { return nil }
        let meta = raw[..<comma]
        guard meta.contains(";base64") else { return nil }
        let payload = String(raw[raw.index(after: comma)...])
        return Data(base64Encoded: payload)
    }

    private static func downsample(data: Data, maxPixelSize: CGFloat) -> UIImage? {
        let sourceOptions = [kCGImageSourceShouldCache: false] as CFDictionary
        guard let source = CGImageSourceCreateWithData(data as CFData, sourceOptions) else {
            return UIImage(data: data)
        }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: max(64, maxPixelSize),
        ]
        guard let cgImage = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else {
            return UIImage(data: data)
        }
        return UIImage(cgImage: cgImage)
    }
}

// MARK: - Animated GIF / Cached Image Views

struct CachedAsyncImage<Placeholder: View>: View {
    let urlString: String
    var maxPixelSize: CGFloat = 512
    var animated: Bool = true
    var contentMode: ContentMode = .fill
    @ViewBuilder var placeholder: () -> Placeholder

    @State private var image: UIImage?
    @State private var gifData: Data?

    var body: some View {
        Group {
            if animated, let gifData, Self.looksAnimated(urlString: urlString, data: gifData) {
                AnimatedGIFView(data: gifData, contentMode: contentMode == .fill ? .scaleAspectFill : .scaleAspectFit)
            } else if let image {
                Image(uiImage: image)
                    .resizable()
                    .aspectRatio(contentMode: contentMode)
            } else {
                placeholder()
            }
        }
        .task(id: "\(urlString)#\(animated)") {
            guard let url = MediaCache.resolveURL(urlString) else {
                image = nil
                gifData = nil
                return
            }
            if animated && Self.mightBeGif(urlString) {
                if let raw = await MediaCache.shared.fetchRawData(url: url), Self.looksAnimated(urlString: urlString, data: raw) {
                    gifData = raw
                    return
                }
            }
            gifData = nil
            image = await MediaCache.shared.fetchImage(url: url, maxPixelSize: maxPixelSize)
        }
    }

    private static func mightBeGif(_ raw: String) -> Bool {
        let lower = raw.lowercased()
        return lower.contains(".gif")
            || lower.contains("/api/gifs/")
            || lower.contains("/api/emojis/")
            || lower.contains("/api/stickers/")
            || lower.contains("/api/user-media/")
            || lower.contains("tenor.com")
            || lower.contains("giphy.com")
            || lower.contains("klipy.com")
    }

    private static func looksAnimated(urlString: String, data: Data) -> Bool {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil) else { return false }
        return CGImageSourceGetCount(source) > 1
    }
}

struct AnimatedGIFView: UIViewRepresentable {
    let data: Data
    var contentMode: UIView.ContentMode = .scaleAspectFill

    func makeUIView(context: Context) -> UIImageView {
        let view = UIImageView()
        view.contentMode = contentMode
        view.clipsToBounds = true
        view.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        view.setContentCompressionResistancePriority(.defaultLow, for: .vertical)
        return view
    }

    func updateUIView(_ uiView: UIImageView, context: Context) {
        uiView.contentMode = contentMode
        if context.coordinator.lastCount != data.count {
            context.coordinator.lastCount = data.count
            uiView.image = Self.decodeAnimatedImage(data: data)
        }
    }

    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    final class Coordinator {
        var lastCount: Int = -1
    }

    private static func decodeAnimatedImage(data: Data) -> UIImage? {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil) else {
            return UIImage(data: data)
        }
        let count = CGImageSourceGetCount(source)
        if count <= 1 {
            return UIImage(data: data)
        }
        // Cap frame count & resolution so animated GIF feeds stay smooth & light on iPhone RAM
        let maxFrames = min(count, 48)
        let strideStep = max(1, count / maxFrames)
        var frames: [UIImage] = []
        var duration: Double = 0
        let thumbOpts: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 440,
        ]
        for i in stride(from: 0, to: count, by: strideStep) {
            if let cg = CGImageSourceCreateThumbnailAtIndex(source, i, thumbOpts as CFDictionary) {
                frames.append(UIImage(cgImage: cg))
                let delay = frameDelay(source: source, index: i)
                duration += delay * Double(strideStep)
            }
        }
        guard !frames.isEmpty else { return UIImage(data: data) }
        return UIImage.animatedImage(with: frames, duration: max(0.25, duration))
    }

    private static func frameDelay(source: CGImageSource, index: Int) -> Double {
        guard let props = CGImageSourceCopyPropertiesAtIndex(source, index, nil) as? [CFString: Any],
              let gifProps = props[kCGImagePropertyGIFDictionary] as? [CFString: Any] else {
            return 0.08
        }
        let unclamped = gifProps[kCGImagePropertyGIFUnclampedDelayTime] as? Double
        let clamped = gifProps[kCGImagePropertyGIFDelayTime] as? Double
        let val = unclamped ?? clamped ?? 0.08
        return val < 0.02 ? 0.08 : val
    }
}

// MARK: - Reusable Avatar & Presence Badge

struct AvatarView: View {
    let avatar: String
    let name: String
    var size: CGFloat = 40
    var online: Bool? = nil
    var speaking: Bool = false
    var animateGif: Bool = true

    var body: some View {
        ZStack(alignment: .bottomTrailing) {
            Group {
                if MediaCache.resolveURL(avatar) != nil {
                    CachedAsyncImage(urlString: avatar, maxPixelSize: size * 3, animated: animateGif) {
                        initialsFallback
                    }
                } else {
                    initialsFallback
                }
            }
            .frame(width: size, height: size)
            .clipShape(RoundedRectangle(cornerRadius: RCTheme.display.avatarRadius(size)))
            .overlay(
                RoundedRectangle(cornerRadius: RCTheme.display.avatarRadius(size))
                    .stroke(speaking ? RCTheme.online : Color.white.opacity(0.08), lineWidth: speaking ? 2.5 : 1)
            )
            .shadow(color: speaking ? RCTheme.online.opacity(0.55) : .clear, radius: speaking ? 6 : 0)

            if let online {
                Circle()
                    .fill(online ? RCTheme.online : RCTheme.textMuted)
                    .frame(width: max(10, size * 0.28), height: max(10, size * 0.28))
                    .overlay(
                        Circle().stroke(RCTheme.bgSecondary, lineWidth: 2.2)
                    )
                    .offset(x: 1, y: 1)
            }
        }
    }

    private var initialsFallback: some View {
        let letters = name
            .split(separator: " ")
            .prefix(2)
            .compactMap { $0.first }
            .map { String($0).uppercased() }
            .joined()
        return ZStack {
            LinearGradient(
                colors: [Color(hex: "2B689B"), Color(hex: "1C3752")],
                startPoint: .topLeading,
                endPoint: .bottomTrailing
            )
            Text(letters.isEmpty ? "?" : letters)
                .font(.system(size: size * 0.38, weight: .bold, design: .rounded))
                .foregroundColor(.white)
        }
    }
}

struct ServerTagPill: View {
    let tag: ServerTag?

    var body: some View {
        if let tag, !tag.text.isEmpty {
            HStack(spacing: 3) {
                if !tag.icon.isEmpty {
                    Text(tag.icon)
                        .font(.system(size: 10))
                }
                Text(tag.text)
                    .font(.system(size: 10, weight: .bold))
            }
            .padding(.horizontal, 5)
            .padding(.vertical, 2)
            .foregroundColor(Color(hex: tag.color.isEmpty ? "39B9EB" : tag.color))
            .background(Color(hex: tag.color.isEmpty ? "39B9EB" : tag.color).opacity(0.16))
            .clipShape(RoundedRectangle(cornerRadius: 4, style: .continuous))
        }
    }
}

// MARK: - Haptics Helper

enum Haptics {
    static func impact(_ style: UIImpactFeedbackGenerator.FeedbackStyle = .light) {
        guard RCTheme.options.haptics else { return }
        let generator = UIImpactFeedbackGenerator(style: style)
        generator.impactOccurred()
    }

    static func success() {
        guard RCTheme.options.haptics else { return }
        UINotificationFeedbackGenerator().notificationOccurred(.success)
    }

    static func warning() {
        guard RCTheme.options.haptics else { return }
        UINotificationFeedbackGenerator().notificationOccurred(.warning)
    }
}
