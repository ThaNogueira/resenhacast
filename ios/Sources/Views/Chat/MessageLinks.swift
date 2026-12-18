import SwiftUI

struct MessageText {
    var value = AttributedString()
    var mentioned = false
    var links: [URL] = []
    private static let pattern = try! NSRegularExpression(
        pattern: #"\x60{3}[\s\S]*?\x60{3}|\x60[^\x60\n]*\x60|https?://[^\s<>"']+|<@&[a-f0-9-]{36}>|(?<![\p{L}\p{N}_@])@[a-z0-9_]{2,32}(?![\p{L}\p{N}_])"#,
        options: [.caseInsensitive])

    init(_ raw: String, me: User?, detail: ServerDetail?, isDM: Bool) {
        let text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        let input = text as NSString
        var cursor = 0
        for match in Self.pattern.matches(in: text, range: NSRange(location: 0, length: input.length)) {
            let range = match.range
            let token = input.substring(with: range)
            value += AttributedString(input.substring(with: NSRange(location: cursor, length: range.location - cursor)))
            cursor = NSMaxRange(range)
            var part = AttributedString(token)
            if token.lowercased().hasPrefix("http") {
                var clean = token
                while let last = clean.last, ".,!?;:)]}".contains(last) {
                    if last == ")" && clean.filter({ $0 == "(" }).count >= clean.filter({ $0 == ")" }).count { break }
                    clean.removeLast()
                }
                if let url = URL(string: clean), url.host != nil, url.user == nil, url.password == nil {
                    part = AttributedString(clean)
                    part.link = url
                    part.foregroundColor = RCTheme.display.light ? Color(hex: "0061A8") : Color(hex: "44B9FF")
                    part.underlineStyle = .single
                    if links.count < 3 && !links.contains(url) { links.append(url) }
                    part += AttributedString(String(token.dropFirst(clean.count)))
                }
            } else if token.hasPrefix("@") || token.hasPrefix("<@&") {
                let roleID = token.hasPrefix("<@&") ? String(token.dropFirst(3).dropLast()).lowercased() : nil
                let handle = String(token.dropFirst()).lowercased()
                let role = isDM ? nil : detail?.roles?.first { roleID != nil ? $0.id.lowercased() == roleID : $0.name.lowercased() == handle }
                let member = detail?.members.first { $0.username.lowercased() == handle }
                let group = !isDM && ["everyone","here"].contains(handle)
                let hasRole = role.map { r in detail?.members.first { $0.id == me?.id }?.role_ids?.contains(r.id) == true } ?? false
                let mine = group || hasRole || handle == me?.username.lowercased()
                mentioned = mentioned || mine
                let name = member?.display_name ?? role?.name ?? (roleID == nil ? String(token.dropFirst()) : "cargo")
                let color = role.map { Color(hex: $0.color) } ?? (mine ? RCTheme.cyan : RCTheme.display.light ? Color(hex: "4941BD") : Color(hex: "B9B5FF"))
                part = AttributedString(" @\(name) ")
                part.foregroundColor = color
                part.backgroundColor = color.opacity(mine ? 0.24 : 0.16)
                part.font = .system(size: RCTheme.display.fontSize, weight: .semibold)
            } else {
                part.font = .system(size: RCTheme.display.fontSize, design: .monospaced)
                part.backgroundColor = RCTheme.bgElevated
            }
            value += part
        }
        value += AttributedString(input.substring(from: cursor))
    }
}

struct ChatLink: Identifiable {
    let url: URL
    let provider: String
    let key: String
    var player: String?
    var tall = false
    var id: String { url.absoluteString }

    init?(_ url: URL) {
        guard url.scheme?.lowercased() == "https", let raw = url.host?.lowercased(), url.user == nil, url.password == nil else { return nil }
        let host = raw.hasPrefix("www.") ? String(raw.dropFirst(4)) : raw
        let path = url.pathComponents.filter { $0 != "/" }
        func after(_ markers: [String]) -> String? {
            guard let index = path.firstIndex(where: markers.contains), index + 1 < path.count else { return nil }
            return path[index + 1]
        }
        func valid(_ s: String, _ pattern: String) -> Bool {
            s.range(of: pattern, options: .regularExpression) != nil
        }
        let v = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "v" }?.value
        self.url = url
        switch host {
        case "youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be", "youtube-nocookie.com":
            guard let video = host == "youtu.be" ? path.first : (v ?? after(["shorts","live","embed"])),
                  valid(video, "^[A-Za-z0-9_-]{11}$") else { return nil }
            provider = "youtube"; key = video; tall = path.first == "shorts"
            player = "https://www.youtube-nocookie.com/embed/\(video)?playsinline=1&rel=0&autoplay=1"
        case "instagram.com", "oginstagram.com":
            guard let item = after(["p","tv","reel","reels"]), valid(item, "^[A-Za-z0-9_-]{5,40}$") else { return nil }
            provider = "instagram"; key = item; tall = true
            player = "https://www.instagram.com/p/\(item)/embed/"
        case "x.com","twitter.com","mobile.twitter.com","fxtwitter.com","fixupx.com","vxtwitter.com":
            guard let item = after(["status","statuses"]), valid(item, "^[0-9]{2,20}$") else { return nil }
            provider = "fxtwitter"; key = item
        case "tiktok.com","m.tiktok.com":
            guard let item = after(["video"]), valid(item, "^[0-9]{15,25}$") else { return nil }
            provider = "tiktok"; key = item; tall = true
            player = "https://www.tiktok.com/player/v1/\(item)?controls=1&description=0"
        case "facebook.com","m.facebook.com":
            guard let item = v ?? after(["reel","videos"]), valid(item, "^[0-9]{5,30}$") else { return nil }
            provider = "facebook"; key = item; tall = path.contains("reel")
            player = "https://www.facebook.com/plugins/video.php?href=https%3A%2F%2Fwww.facebook.com%2Fwatch%2F%3Fv%3D\(item)&show_text=false"
        case "open.spotify.com":
            let kinds = ["track","album","playlist","episode","show","artist"]
            guard let kind = path.first(where: kinds.contains), let item = after(kinds), valid(item, "^[a-zA-Z0-9]{22}$") else { return nil }
            provider = "spotify"; key = item
            player = "https://open.spotify.com/embed/\(kind)/\(item)"
        case "app.resenhacast.online","resenhacast.online":
            guard let code = after(["invite"]), valid(code, "^[A-Za-z0-9_-]{8,80}$") else { return nil }
            provider = "invite"; key = code
        default:
            switch url.pathExtension.lowercased() {
            case "png","jpg","jpeg","webp","avif","gif": provider = "image"
            case "mp4","mov","m4v","webm","mp3","m4a","wav": provider = "media"
            default: return nil
            }
            key = url.absoluteString
        }
    }
}
