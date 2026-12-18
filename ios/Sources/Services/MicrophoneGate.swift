import Foundation
import LiveKit

// LiveKit entrega blocos de 10 ms com amplitudes de Int16 armazenadas em Float.
// O callback opera em série na fila de áudio. O limite é fixo durante cada bloco.
final class MicrophoneGate: NSObject, AudioCustomProcessingDelegate, @unchecked Sendable {
    private let threshold: Float
    private let test: Bool
    private var hold = 0
    private var gain: Float = 0
    private var rate = 0
    private var samples = [Int16]()

    init(decibels: Double?, test: Bool = false) {
        threshold = decibels.map { Float(32768 * pow(10.0, $0 / 20)) } ?? 0
        self.test = test
        super.init()
        if test { samples.reserveCapacity(4 * 48000) }
    }

    func audioProcessingInitialize(sampleRate sampleRateHz: Int, channels: Int) {
        rate = sampleRateHz
        hold = 0
        gain = 0
        samples.removeAll(keepingCapacity: true)
    }

    func audioProcessingProcess(audioBuffer: LKAudioBuffer) {
        let count = audioBuffer.frames
        guard count > 0, audioBuffer.channels > 0 else { return }
        let mono = audioBuffer.rawBuffer(forChannel: 0)
        var energy: Float = 0
        for i in 0..<count { energy += mono[i] * mono[i] }
        if energy >= threshold * threshold * Float(count) { hold = 20 }
        let target: Float = hold > 0 ? 1 : 0
        if hold > 0 { hold -= 1 }
        let step = (target - gain) / Float(count)
        for channel in 0..<audioBuffer.channels {
            let data = audioBuffer.rawBuffer(forChannel: channel)
            for i in 0..<count { data[i] *= gain + Float(i + 1) * step }
        }
        gain = target
        if test && samples.count + count <= min(4 * rate, 192000) {
            for i in 0..<count { samples.append(Int16(min(32767, max(-32768, mono[i])))) }
        }
    }

    func audioProcessingRelease() {}

    // Chamado somente depois de parar a gravação e desanexar o processador.
    func recording() -> Data? {
        guard rate > 0, !samples.isEmpty else { return nil }
        var wav = PCMHeader.make(rate: rate, count: samples.count)
        samples.withUnsafeBytes { wav.append(contentsOf: $0) }
        return wav
    }
}
