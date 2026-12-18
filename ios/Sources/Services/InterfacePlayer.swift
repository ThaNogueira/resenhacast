import AVFoundation

enum PCMHeader {
    static func make(rate: Int, count: Int) -> Data {
        var data = Data(capacity: 44 + count * 2)
        func append(_ value: Int, bytes: Int = 2) {
            for i in 0..<bytes { data.append(UInt8(truncatingIfNeeded: value >> (i * 8))) }
        }
        // PCM mono, 16 bits little-endian. Só o volume deste player muda.
        data.append(contentsOf: "RIFF".utf8)
        append(36 + count * 2, bytes: 4)
        data.append(contentsOf: "WAVEfmt ".utf8)
        append(16, bytes: 4)
        append(1)
        append(1)
        append(rate, bytes: 4)
        append(rate * 2, bytes: 4)
        append(2)
        append(16)
        data.append(contentsOf: "data".utf8)
        append(count * 2, bytes: 4)
        return data
    }
}

enum SoundCue: String, CaseIterable {
    case message = "Canal", dm = "Mensagem direta", mention = "Menção", reaction = "Reação"
    case join = "Entrar", leave = "Sair", peerJoin = "Participante entrou", peerLeave = "Participante saiu"
    case mute = "Silenciar", unmute = "Ativar microfone", deafen = "Ensurdecer", undeafen = "Voltar a ouvir"
    case camOn = "Ligar câmera", camOff = "Desligar câmera", screenStart = "Iniciar transmissão", screenStop = "Parar transmissão"

    // Frequências dos avisos em client/src/sounds.ts.
    var notes: [Double] {
        switch self {
        case .join: return [523.25, 659.25, 783.99, 1174.66]
        case .leave: return [783.99, 587.33, 523.25]
        case .peerJoin: return [659.25, 987.77]
        case .peerLeave: return [739.99, 493.88]
        case .mute: return [480]
        case .unmute: return [440]
        case .deafen: return [523.25, 329.63]
        case .undeafen: return [392.00, 587.33, 783.99]
        case .camOn: return [587.33, 880.00]
        case .camOff: return [659.25]
        case .screenStart: return [587.33, 880.00, 1174.66]
        case .screenStop: return [880.00, 587.33]
        case .message: return [783.99]
        case .dm: return [587.33, 880.00, 1174.66]
        case .mention: return [880.00, 1318.51]
        case .reaction: return [880.00, 1318.51]
        }
    }
}

@MainActor
final class InterfacePlayer {
    static let shared = InterfacePlayer()
    private var player: AVAudioPlayer?
    private var clips: [String: Data] = [:]

    func play(_ cue: SoundCue, short: Bool, volume: Double) {
        guard volume > 0 else { return }
        let key = cue.rawValue + (short ? "-short" : "")
        if clips[key] == nil { clips[key] = synthesize(cue.notes, short: short) }
        guard let clip = clips[key] else { return }
        player = try? AVAudioPlayer(data: clip)
        player?.volume = Float(volume)
        player?.play()
    }

    private func synthesize(_ notes: [Double], short: Bool) -> Data {
        let rate = 22050
        let delay = short ? 0.035 : 0.06
        let duration = short ? 0.1 : 0.25
        let count = Int((duration + Double(notes.count - 1) * delay) * Double(rate))
        var data = PCMHeader.make(rate: rate, count: count)
        for i in 0..<count {
            var sample = 0.0
            for (j, note) in notes.enumerated() {
                let t = Double(i) / Double(rate) - Double(j) * delay
                guard t > 0 && t < duration else { continue }
                let envelope = min(t / 0.005, 1) * pow(1 - t / duration, 2)
                sample += sin(2 * Double.pi * note * t) * envelope
            }
            let value = Int(sample * 6200)
            data.append(UInt8(truncatingIfNeeded: value))
            data.append(UInt8(truncatingIfNeeded: value >> 8))
        }
        return data
    }
}
