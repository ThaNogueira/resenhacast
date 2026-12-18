import SwiftUI
import AVFoundation

struct DisplayPrefs: Codable, Equatable {
    var theme = "Slate"
    var accent = ""
    var radius = 14.0
    var avatar = "Circular"
    var shadow = 4.0
    var depth = false
    var buttons = "Sólido"
    var glow = 0.5
    var density = 1.0
    var floating = false
    var rail = 68.0
    var cards = false
    var gap = 2.0
    var fontSize = 15.0
    var font = "Sistema"
    var blur = "Normal"
    var opacity = 0.96
    var border = 0.12
    var motion = "Normal"
    var light: Bool { theme == "Claro" }
    static let palettes = [
        ["Slate","121215","0D0D10","17181D","1E2027","262932","39B9EB"],
        ["Toxic 2000","090D0A","0C120D","111A13","18251D","243529","39FF14"],
        ["Luminous Violet","0B0914","120E20","18132B","231B3E","312858","A855F7"],
        ["Claro","EAEFF6","F7F9FC","FFFFFF","F0F4FA","DFE7F2","0369A1"],
        ["Alto contraste","000000","050507","0B0C10","141720","202635","7DD3FC"]
    ]
    var colors: [String] { Self.palettes.first { $0[0] == theme } ?? Self.palettes[0] }
    var bodyFont: Font {
        if font == "Futura" { return .custom("Futura-Medium", size: fontSize, relativeTo: .body) }
        return .system(size: fontSize, design: font == "Mono" ? .monospaced : .default)
    }
    func avatarRadius(_ size: CGFloat) -> CGFloat { avatar == "Circular" ? size / 2 : avatar == "Quadrado" ? 0 : size * 0.26 }
}

struct LocalOptions: Codable, Equatable {
    var previews = true
    var animate = true
    var effects = true
    var economical = false
    var messageLimit = 120
    var cacheMB = 45
    var messages = true
    var direct = true
    var mentions = true
    var calls = true
    var haptics = true
    var soundSet = 0
    var soundVolume = 0.65
    var controls = true
    var reactions = true
    var automaticSensitivity = true
    var sensitivityDb = -48.0
    var autoGain = true
    var software = false
    var highpass = false
    var input = 1.0
    var output = 1.0
    var appVolume = 1.0
    var front = true
    var mirror = true
    var cameraHeight = 720
    var cameraFPS = 30
    var shareHeight = 1080
    var shareFPS = 30
    var inApp = false
    @MainActor func tone(_ cue: SoundCue) {
        InterfacePlayer.shared.play(cue, short: soundSet == 1, volume: soundVolume)
    }
}

extension UserDefaults {
    func preference<T: Codable>(_ key: String, _ fallback: T) -> T {
        guard let data = data(forKey: key) else { return fallback }
        return (try? JSONDecoder().decode(T.self, from: data)) ?? fallback
    }
}

extension Color {
    var rgbString: String {
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
        guard UIColor(self).getRed(&r, green: &g, blue: &b, alpha: &a) else { return "#39B9EB" }
        return String(format: "#%02X%02X%02X", Int(r * 255), Int(g * 255), Int(b * 255))
    }
}

struct PanelStyle: ViewModifier {
    @EnvironmentObject var store: AppStore
    func body(content: Content) -> some View {
        let p = store.display
        let shape = RoundedRectangle(cornerRadius: p.radius, style: .continuous)
        let glass = store.options.effects && p.blur != "Desligado"
        return content
            .background {
                if glass {
                    shape.fill(p.blur == "Forte" ? Material.thick : Material.ultraThin)
                }
                shape.fill(RCTheme.bgSecondary.opacity(p.opacity))
            }
            .overlay(shape.stroke(RCTheme.hairline))
            .shadow(color: .black.opacity(store.options.effects ? 0.22 : 0), radius: p.shadow, y: 2)
    }
}

struct RCAction: ButtonStyle {
    let p: DisplayPrefs
    func makeBody(configuration: Configuration) -> some View {
        let shape = RoundedRectangle(cornerRadius: p.radius, style: .continuous)
        let clear = p.buttons == "Contorno" || p.buttons == "Vidro"
        return configuration.label.font(.subheadline.bold()).frame(maxWidth: .infinity).padding(.vertical, 12)
            .foregroundColor(clear ? RCTheme.cyan : Color(hex: "101419"))
            .background(shape.fill(RCTheme.cyan.opacity(clear ? (p.buttons == "Vidro" ? 0.17 : 0) : 1)))
            .overlay(shape.stroke(RCTheme.cyan))
            .overlay {
                if p.buttons == "Brilhante" {
                    shape.fill(LinearGradient(colors: [.white.opacity(0.34), .clear], startPoint: .top, endPoint: .bottom))
                }
            }
            .shadow(color: RCTheme.cyan.opacity(0.35 * p.glow), radius: 8 * p.glow)
            .shadow(color: .black.opacity(p.depth ? 0.35 : 0), radius: 1, y: 3)
            .opacity(configuration.isPressed ? 0.72 : 1)
    }
}
