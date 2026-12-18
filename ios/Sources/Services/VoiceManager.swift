import Foundation
import SwiftUI
import AVFoundation
import ReplayKit
import LiveKit

@MainActor
final class VoiceManager: NSObject, ObservableObject, RoomDelegate, BroadcastManagerDelegate {
    @Published var room: Room?
    @Published var connectionState: ConnectionState = .disconnected
    @Published var micOn: Bool = false
    @Published var camOn: Bool = false
    @Published var screenOn: Bool = false
    @Published var deafened: Bool = false
    @Published var speakerphone: Bool = true
    @Published var isSpeaking: Bool = false
    @Published var speakingUsers: Set<String> = []
    @Published var videoVersion: Int = 0
    @Published var lastError: String? { didSet { offerAppCapture = false } }
    private(set) var offerAppCapture = false
    @Published var sharingPending = false
    @Published var appOnly = false
    private var shareAttempt = UUID()
    private var timeout: Task<Void, Never>?
    private var probe: FirstFrameProbe?
    private var screenTrack: LocalVideoTrack?
    private var audioPrefs = IOSVoicePrefs()
    private var options = LocalOptions()
    private var usingExtension = false
    @Published private(set) var micTestStatus = ""
    private var micTest: Task<Void, Never>?
    private var testPlayer: AVAudioPlayer?
    private var testRecording = false
    private var activeThreshold: Double?

    private func updateGate() {
        // A extensão pode misturar o áudio do app na mesma trilha. Nunca filtrar essa mistura.
        let threshold: Double? = (room == nil || usingExtension || options.automaticSensitivity) ? nil : options.sensitivityDb
        guard threshold != activeThreshold else { return }
        activeThreshold = threshold
        AudioManager.shared.capturePostProcessingDelegate = threshold.map { MicrophoneGate(decibels: $0) }
    }

    func stopMicrophoneTest() {
        micTest?.cancel()
        micTest = nil
        if testRecording {
            try? AudioManager.shared.stopLocalRecording()
            AudioManager.shared.capturePostProcessingDelegate = nil
            testRecording = false
        }
        testPlayer?.stop()
        testPlayer = nil
        micTestStatus = ""
    }

    func testMicrophone() {
        guard room == nil, micTest == nil else { return }
        micTestStatus = "Preparando microfone…"
        micTest = Task { [weak self] in
            guard let self else { return }
            let granted = await AVCaptureDevice.requestAccess(for: .audio)
            guard !Task.isCancelled, self.room == nil else { return }
            guard granted else {
                self.stopMicrophoneTest()
                self.lastError = "Permita o microfone nos Ajustes do iOS."
                return
            }
            self.lastError = nil
            let recorder = MicrophoneGate(decibels: self.options.automaticSensitivity ? nil : self.options.sensitivityDb, test: true)
            let config = self.microphoneOptions
            do {
                self.testRecording = true
                AudioManager.shared.capturePostProcessingDelegate = recorder
                AudioManager.shared.mixer.micVolume = Float(self.options.input)
                try AudioManager.shared.startLocalRecording(audioProcessingOptions: AudioProcessingOptions(
                    echoCancellation: config.echoCancellation, autoGainControl: config.autoGainControl,
                    noiseSuppression: config.noiseSuppression, highpassFilter: config.highpassFilter,
                    echoCancellationMode: config.echoCancellationMode, noiseSuppressionMode: config.noiseSuppressionMode))
                self.micTestStatus = "Fale agora • gravando por 4 segundos"
                try await Task.sleep(nanoseconds: 4_000_000_000)
                try AudioManager.shared.stopLocalRecording()
                AudioManager.shared.capturePostProcessingDelegate = nil
                self.testRecording = false
                guard let clip = recorder.recording() else { throw CocoaError(.fileReadCorruptFile) }
                let player = try AVAudioPlayer(data: clip)
                player.volume = Float(self.options.output)
                self.testPlayer = player
                self.micTestStatus = "Reproduzindo teste"
                player.play()
                try await Task.sleep(nanoseconds: 4_100_000_000)
                self.stopMicrophoneTest()
            } catch {
                guard !Task.isCancelled else { return }
                self.stopMicrophoneTest()
                self.lastError = "Não foi possível testar a entrada de áudio."
            }
        }
    }

    var canBroadcast: Bool {
        guard let bundle = Bundle.main.bundleIdentifier,
              let plugins = Bundle.main.builtInPlugInsURL,
              Bundle(url: plugins.appendingPathComponent("ResenhaBroadcastExtension.appex"))?.bundleIdentifier == bundle + ".broadcast"
        else { return false }
        return FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group." + bundle) != nil
    }

    private var cameraOptions: CameraCaptureOptions {
        CameraCaptureOptions(position: options.front ? .front : .back, dimensions: options.cameraHeight == 1080 ? .h1080_169 : .h720_169, fps: options.cameraFPS)
    }

    private var microphoneOptions: AudioCaptureOptions {
        let useSoftware = options.software || audioPrefs.echoCancellation != audioPrefs.noiseSuppression
        return AudioCaptureOptions(echoCancellation: audioPrefs.echoCancellation, autoGainControl: options.autoGain,
            noiseSuppression: audioPrefs.noiseSuppression, highpassFilter: options.highpass,
            echoCancellationMode: useSoftware ? .software : .automatic,
            noiseSuppressionMode: useSoftware ? .software : .automatic)
    }

    func applyPreferences(_ prefs: IOSVoicePrefs, _ settings: LocalOptions) {
        let previous = options
        let oldAudio = audioPrefs
        options = settings
        audioPrefs = prefs
        guard let room else { return }
        updateGate()
        let mixer = AudioManager.shared.mixer
        mixer.micVolume = Float(settings.input)
        mixer.outputVolume = Float(settings.output)
        mixer.appVolume = prefs.screenShareAppAudio ? Float(settings.appVolume) : 0
        let audioChanged = oldAudio.noiseSuppression != prefs.noiseSuppression || oldAudio.echoCancellation != prefs.echoCancellation ||
            previous.autoGain != settings.autoGain || previous.software != settings.software || previous.highpass != settings.highpass
        for pub in room.localParticipant.trackPublications.values {
            if audioChanged, pub.source == .microphone, let track = pub.track as? LocalAudioTrack {
                let config = microphoneOptions
                do {
                    _ = try track.setAudioProcessingOptions(AudioProcessingOptions(
                        echoCancellation: config.echoCancellation, autoGainControl: config.autoGainControl,
                        noiseSuppression: config.noiseSuppression, highpassFilter: config.highpassFilter,
                        echoCancellationMode: config.echoCancellationMode, noiseSuppressionMode: config.noiseSuppressionMode))
                } catch { lastError = "Não foi possível ajustar o microfone. Reconecte a chamada." }
            }
            if pub.source == .camera, let track = pub.track as? LocalVideoTrack, let camera = track.capturer as? CameraCapturer,
               previous.front != settings.front || previous.cameraHeight != settings.cameraHeight || previous.cameraFPS != settings.cameraFPS {
                Task { do { _ = try await camera.set(options: cameraOptions) } catch { lastError = "Modo de câmera indisponível." } }
            }
        }
    }

    var onStatePublish: ((_ mic: Bool, _ cam: Bool, _ screen: Bool, _ deafened: Bool, _ speaking: Bool) -> Void)?

    private var soundPlayer: AVAudioPlayer?
    private var lastSpeakingPublished: Bool = false

    override init() {
        super.init()
        BroadcastManager.shared.delegate = self
        BroadcastManager.shared.shouldPublishTrack = false
    }

    func connect(lkUrl: String, token: String, prefs: IOSVoicePrefs) async throws {
        stopMicrophoneTest()
        await disconnect()

        AudioManager.shared.isSpeakerOutputPreferred = prefs.speakerphoneByDefault
        speakerphone = prefs.speakerphoneByDefault
        deafened = false

        applyPreferences(prefs, RCTheme.options)
        let config = RoomOptions(
            defaultCameraCaptureOptions: cameraOptions,
            defaultScreenShareCaptureOptions: ScreenShareCaptureOptions(
                appAudio: prefs.screenShareAppAudio,
                useBroadcastExtension: true
            ),
            defaultAudioCaptureOptions: microphoneOptions,
            adaptiveStream: true,
            dynacast: true
        )
        let newRoom = Room(delegate: self, roomOptions: config)
        self.room = newRoom
        applyPreferences(prefs, RCTheme.options)
        self.connectionState = .connecting

        try await newRoom.connect(url: lkUrl, token: token)
        self.connectionState = newRoom.connectionState

        if !prefs.muteOnJoin {
            do {
                try await newRoom.localParticipant.setMicrophone(enabled: true)
                micOn = true
            } catch {
                micOn = false
                lastError = "Não foi possível ativar o microfone."
            }
        } else {
            micOn = false
        }

        screenOn = false
        camOn = hasLocalCamera(in: newRoom)
        if options.calls && audioPrefs.uiSoundsEnabled { options.tone(.join) }
        publishCurrentState()
    }

    func disconnect() async {
        if sharingPending || screenOn || screenTrack != nil { await stopSharing() }
        if let room {
            if options.calls && audioPrefs.uiSoundsEnabled { options.tone(.leave) }
            await room.disconnect()
        }
        self.room = nil
        updateGate()
        self.connectionState = .disconnected
        self.micOn = false
        self.camOn = false
        self.screenOn = false
        self.deafened = false
        self.isSpeaking = false
        self.speakingUsers = []
        self.videoVersion &+= 1
    }

    private func controlCue(_ cue: SoundCue) {
        if options.controls && audioPrefs.uiSoundsEnabled { options.tone(cue) }
    }

    func toggleMic() async {
        guard let room else { return }
        if deafened {
            await toggleDeafen()
        }
        let target = !micOn
        do {
            try await room.localParticipant.setMicrophone(enabled: target, captureOptions: microphoneOptions)
            micOn = target
            controlCue(target ? .unmute : .mute)
            Haptics.impact(.light)
            publishCurrentState()
        } catch {
            lastError = "Falha ao alternar microfone."
        }
    }

    func toggleDeafen() async {
        guard let room else { return }
        let next = !deafened
        deafened = next
        controlCue(next ? .deafen : .undeafen)
        if next && micOn {
            try? await room.localParticipant.setMicrophone(enabled: false)
            micOn = false
        }
        applyRemoteAudioMute(deafened: next, in: room)
        Haptics.impact(.medium)
        publishCurrentState()
    }

    func toggleSpeakerphone() {
        speakerphone.toggle()
        AudioManager.shared.isSpeakerOutputPreferred = speakerphone
        Haptics.impact(.light)
    }

    func toggleCamera() async {
        guard let room else { return }
        let target = !camOn
        do {
            try await room.localParticipant.setCamera(enabled: target, captureOptions: cameraOptions)
            camOn = target
            controlCue(target ? .camOn : .camOff)
            videoVersion &+= 1
            Haptics.impact(.light)
            publishCurrentState()
        } catch {
            lastError = "Permita acesso à câmera nos Ajustes do iOS."
        }
    }

    func flipCamera() async {
        guard let room else { return }
        for pub in room.localParticipant.trackPublications.values {
            if pub.source == .camera,
               let track = pub.track as? LocalVideoTrack,
               let capturer = track.capturer as? CameraCapturer {
                _ = try? await capturer.switchCameraPosition()
                Haptics.impact(.light)
                return
            }
        }
    }

    func setScreenShare(enabled: Bool, onlyApp: Bool = false) async {
        if !enabled { await stopSharing(); return }
        guard let room, room.connectionState == .connected, !sharingPending, !screenOn else { return }
        lastError = nil
        appOnly = onlyApp || options.inApp
        if !appOnly && !canBroadcast {
            lastError = "A extensão ou o App Group não está disponível nesta assinatura. Use Só ResenhaCast ou reinstale com os dois alvos no mesmo grupo."
            offerAppCapture = true
            return
        }
        usingExtension = !appOnly
        updateGate()
        let attempt = UUID()
        shareAttempt = attempt
        sharingPending = true
        timeout = Task { [weak self] in
            try? await Task.sleep(nanoseconds: 35_000_000_000)
            guard !Task.isCancelled, let self, self.shareAttempt == attempt, self.sharingPending else { return }
            self.lastError = "Nenhum quadro de tela recebido. Confirme a transmissão no iOS ou use Só ResenhaCast."
            self.offerAppCapture = !self.appOnly
            await self.stopSharing()
        }
        if usingExtension && !BroadcastManager.shared.isBroadcasting {
            BroadcastManager.shared.requestActivation()
        } else {
            await publishScreen(attempt)
        }
    }

    private func publishScreen(_ attempt: UUID) async {
        guard let room, shareAttempt == attempt, sharingPending, screenTrack == nil else { return }
        let config = ScreenShareCaptureOptions(dimensions: options.shareHeight == 1080 ? .h1080_169 : .h720_169,
            fps: options.shareFPS, appAudio: usingExtension && audioPrefs.screenShareAppAudio,
            useBroadcastExtension: usingExtension, useScreenCaptureKit: false)
        let track: LocalVideoTrack
        if usingExtension {
            track = await LocalVideoTrack.createBroadcastScreenCapturerTrack(options: config)
        } else {
            track = await LocalVideoTrack.createInAppScreenShareTrack(options: config)
        }
        guard shareAttempt == attempt, self.room === room, screenTrack == nil else { return }
        screenTrack = track
        let listener = FirstFrameProbe()
        probe = listener
        track.add(videoRenderer: listener)
        do {
            let pub = try await room.localParticipant.publish(videoTrack: track)
            guard shareAttempt == attempt, self.room === room else {
                try? await room.localParticipant.unpublish(publication: pub)
                return
            }
            while !listener.received && shareAttempt == attempt && !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 100_000_000)
            }
            guard shareAttempt == attempt, !Task.isCancelled else { return }
            track.remove(videoRenderer: listener)
            probe = nil
            timeout?.cancel()
            sharingPending = false
            screenOn = true
            controlCue(.screenStart)
            videoVersion &+= 1
            publishCurrentState()
        } catch {
            guard shareAttempt == attempt else { return }
            lastError = "Não foi possível iniciar a captura. Confira a permissão de gravação e tente de novo."
            offerAppCapture = !appOnly
            await stopSharing()
        }
    }

    private func stopSharing() async {
        if screenOn { controlCue(.screenStop) }
        shareAttempt = UUID()
        timeout?.cancel()
        if usingExtension && BroadcastManager.shared.isBroadcasting { BroadcastManager.shared.requestStop() }
        usingExtension = false
        updateGate()
        if let probe { screenTrack?.remove(videoRenderer: probe) }
        probe = nil
        let old = screenTrack
        screenTrack = nil
        sharingPending = false
        screenOn = false
        videoVersion &+= 1
        publishCurrentState()
        if let room, let old, let pub = room.localParticipant.trackPublications.values.first(where: { $0.track === old }) as? LocalTrackPublication {
            try? await room.localParticipant.unpublish(publication: pub)
        }
    }

    func setPeerMuted(_ userId: String, muted: Bool) {
        guard let room else { return }
        for participant in room.remoteParticipants.values where participant.identity?.stringValue == userId {
            for pub in participant.trackPublications.values {
                if let remotePub = pub as? RemoteTrackPublication, pub.kind == .audio {
                    Task {
                        try? await remotePub.set(subscribed: !muted && !deafened)
                    }
                }
            }
        }
    }

    func playSoundboard(urlString: String, volume: Double) {
        guard !deafened, let url = MediaCache.resolveURL(urlString) else { return }
        Task {
            guard let data = await MediaCache.shared.fetchRawData(url: url) else { return }
            await MainActor.run {
                do {
                    let player = try AVAudioPlayer(data: data)
                    player.volume = Float(min(1.0, max(0, volume)))
                    player.prepareToPlay()
                    player.play()
                    self.soundPlayer = player
                } catch {
                    // Ignore unsupported stream sound errors cleanly
                }
            }
        }
    }

    func videoTrack(forUserId userId: String, source: Track.Source) -> VideoTrack? {
        guard let room else { return nil }
        if room.localParticipant.identity?.stringValue == userId {
            for pub in room.localParticipant.trackPublications.values {
                if pub.source == source, !pub.isMuted, let video = pub.track as? VideoTrack {
                    return video
                }
            }
            return nil
        }
        for participant in room.remoteParticipants.values where participant.identity?.stringValue == userId {
            for pub in participant.trackPublications.values {
                if pub.source == source, pub.isSubscribed, !pub.isMuted, let video = pub.track as? VideoTrack {
                    return video
                }
            }
        }
        return nil
    }

    var activeScreenSharers: [(userId: String, name: String, track: VideoTrack)] {
        guard let room else { return [] }
        var items: [(String, String, VideoTrack)] = []
        if let localId = room.localParticipant.identity?.stringValue,
           let track = videoTrack(forUserId: localId, source: .screenShareVideo) {
            items.append((localId, room.localParticipant.name ?? "Você", track))
        }
        for participant in room.remoteParticipants.values {
            if let uid = participant.identity?.stringValue,
               let track = videoTrack(forUserId: uid, source: .screenShareVideo) {
                items.append((uid, participant.name ?? "Participante", track))
            }
        }
        return items
    }

    private func applyRemoteAudioMute(deafened: Bool, in room: Room) {
        for participant in room.remoteParticipants.values {
            for pub in participant.trackPublications.values {
                if let remotePub = pub as? RemoteTrackPublication, pub.kind == .audio, pub.source != .screenShareAudio {
                    Task {
                        try? await remotePub.set(subscribed: !deafened)
                    }
                }
            }
        }
    }

    private func hasLocalCamera(in room: Room) -> Bool {
        room.localParticipant.trackPublications.values.contains { $0.source == .camera && !$0.isMuted }
    }

    private func publishCurrentState() {
        onStatePublish?(micOn, camOn, screenOn, deafened, isSpeaking)
    }

    // MARK: - BroadcastManagerDelegate (ReplayKit Extension Sync)

    nonisolated func broadcastManager(didChangeState isBroadcasting: Bool) {
        Task { @MainActor in
            guard self.usingExtension else {
                if isBroadcasting { BroadcastManager.shared.requestStop() }
                return
            }
            if isBroadcasting { await self.publishScreen(self.shareAttempt) }
            else { await self.stopSharing() }
        }
    }

    // MARK: - RoomDelegate

    nonisolated func room(_ room: Room, didUpdateConnectionState connectionState: ConnectionState, from oldValue: ConnectionState) {
        Task { @MainActor in
            self.connectionState = connectionState
        }
    }

    nonisolated func room(_ room: Room, didUpdateSpeakingParticipants participants: [Participant]) {
        let ids = Set(participants.compactMap { $0.identity?.stringValue })
        let localSpeaking = participants.contains { $0 is LocalParticipant }
        Task { @MainActor in
            self.speakingUsers = ids
            if localSpeaking != self.lastSpeakingPublished {
                self.lastSpeakingPublished = localSpeaking
                self.isSpeaking = localSpeaking
                self.publishCurrentState()
            }
        }
    }

    nonisolated func room(_ room: Room, participant: RemoteParticipant, didSubscribeTrack publication: RemoteTrackPublication) {
        Task { @MainActor in
            if publication.kind == .audio && publication.source != .screenShareAudio && self.deafened {
                try? await publication.set(subscribed: false)
            }
            self.videoVersion &+= 1
        }
    }

    nonisolated func room(_ room: Room, participant: RemoteParticipant, didUnsubscribeTrack publication: RemoteTrackPublication) {
        Task { @MainActor in
            self.videoVersion &+= 1
        }
    }

    nonisolated func room(_ room: Room, participant: Participant, didUpdateIsMuted isMuted: Bool, forPublication publication: TrackPublication) {
        Task { @MainActor in
            self.videoVersion &+= 1
        }
    }

    nonisolated func room(_ room: Room, participant: LocalParticipant, didPublishTrack publication: LocalTrackPublication) {
        Task { @MainActor in
            guard self.room === room else { return }
            if publication.source == .camera { self.camOn = true }
            self.videoVersion &+= 1
            self.publishCurrentState()
        }
    }

    nonisolated func room(_ room: Room, participant: LocalParticipant, didUnpublishTrack publication: LocalTrackPublication) {
        Task { @MainActor in
            guard self.room === room else { return }
            if publication.source == .screenShareVideo, let track = self.screenTrack, publication.track === track { await self.stopSharing() }
            if publication.source == .camera { self.camOn = false }
            self.videoVersion &+= 1
            self.publishCurrentState()
        }
    }
}

// Broadcast capture predicts dimensions before the extension sends any frames.
private final class FirstFrameProbe: NSObject, VideoRenderer, @unchecked Sendable {
    private let lock = NSLock()
    private var ready = false
    var received: Bool { lock.lock(); defer { lock.unlock() }; return ready }
    @MainActor var isAdaptiveStreamEnabled: Bool { false }
    @MainActor var adaptiveStreamSize: CGSize { .zero }
    func render(frame: LiveKit.VideoFrame) {
        lock.lock()
        ready = true
        lock.unlock()
    }
}
