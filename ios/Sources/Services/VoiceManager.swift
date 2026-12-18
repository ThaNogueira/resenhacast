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
    @Published var lastError: String?

    var onStatePublish: ((_ mic: Bool, _ cam: Bool, _ screen: Bool, _ deafened: Bool, _ speaking: Bool) -> Void)?

    private var soundPlayer: AVAudioPlayer?
    private var lastSpeakingPublished: Bool = false

    override init() {
        super.init()
        BroadcastManager.shared.delegate = self
        screenOn = BroadcastManager.shared.isBroadcasting
    }

    func connect(lkUrl: String, token: String, prefs: IOSVoicePrefs) async throws {
        await disconnect()

        AudioManager.shared.isSpeakerOutputPreferred = prefs.speakerphoneByDefault
        speakerphone = prefs.speakerphoneByDefault
        deafened = false

        let options = RoomOptions(
            defaultCameraCaptureOptions: CameraCaptureOptions(position: .front),
            defaultScreenShareCaptureOptions: ScreenShareCaptureOptions(
                appAudio: prefs.screenShareAppAudio,
                useBroadcastExtension: true
            ),
            adaptiveStream: true,
            dynacast: true
        )
        let newRoom = Room(delegate: self, roomOptions: options)
        self.room = newRoom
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

        screenOn = BroadcastManager.shared.isBroadcasting || hasLocalScreenShare(in: newRoom)
        camOn = hasLocalCamera(in: newRoom)
        publishCurrentState()
    }

    func disconnect() async {
        if let room {
            await room.disconnect()
        }
        self.room = nil
        self.connectionState = .disconnected
        self.micOn = false
        self.camOn = false
        self.screenOn = false
        self.deafened = false
        self.isSpeaking = false
        self.speakingUsers = []
        self.videoVersion &+= 1
    }

    func toggleMic() async {
        guard let room else { return }
        if deafened {
            await toggleDeafen()
        }
        let target = !micOn
        do {
            try await room.localParticipant.setMicrophone(enabled: target)
            micOn = target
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
            try await room.localParticipant.setCamera(enabled: target)
            camOn = target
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

    func setScreenShare(enabled: Bool) async {
        guard let room else { return }
        do {
            try await room.localParticipant.setScreenShare(enabled: enabled)
            screenOn = enabled || BroadcastManager.shared.isBroadcasting || hasLocalScreenShare(in: room)
            videoVersion &+= 1
            publishCurrentState()
        } catch {
            // If user canceled system picker, keep current state quietly
            screenOn = BroadcastManager.shared.isBroadcasting || hasLocalScreenShare(in: room)
            publishCurrentState()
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
                    player.volume = Float(min(1.0, max(0.05, volume)))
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
                if let remotePub = pub as? RemoteTrackPublication, pub.kind == .audio {
                    Task {
                        try? await remotePub.set(subscribed: !deafened)
                    }
                }
            }
        }
    }

    private func hasLocalScreenShare(in room: Room) -> Bool {
        room.localParticipant.trackPublications.values.contains { $0.source == .screenShareVideo && !$0.isMuted }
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
            self.screenOn = isBroadcasting
            self.videoVersion &+= 1
            self.publishCurrentState()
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
            if publication.kind == .audio && self.deafened {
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
            if publication.source == .screenShareVideo { self.screenOn = true }
            if publication.source == .camera { self.camOn = true }
            self.videoVersion &+= 1
            self.publishCurrentState()
        }
    }

    nonisolated func room(_ room: Room, participant: LocalParticipant, didUnpublishTrack publication: LocalTrackPublication) {
        Task { @MainActor in
            if publication.source == .screenShareVideo { self.screenOn = false }
            if publication.source == .camera { self.camOn = false }
            self.videoVersion &+= 1
            self.publishCurrentState()
        }
    }
}

// MARK: - Native ReplayKit Broadcast Picker Wrapper (Triggers iOS Screen Broadcast Extension)

struct ReplayKitBroadcastPicker: UIViewRepresentable {
    var size: CGFloat = 48

    func makeUIView(context: Context) -> RPSystemBroadcastPickerView {
        let picker = RPSystemBroadcastPickerView(frame: CGRect(x: 0, y: 0, width: size, height: size))
        let bundleId = Bundle.main.bundleIdentifier ?? "online.resenhacast.ios"
        picker.preferredExtension = "\(bundleId).broadcast"
        picker.showsMicrophoneButton = false
        for subview in picker.subviews {
            if let button = subview as? UIButton {
                button.setImage(nil, for: .normal)
                button.setImage(nil, for: .selected)
                button.backgroundColor = .clear
            }
        }
        return picker
    }

    func updateUIView(_ uiView: RPSystemBroadcastPickerView, context: Context) {
        let bundleId = Bundle.main.bundleIdentifier ?? "online.resenhacast.ios"
        uiView.preferredExtension = "\(bundleId).broadcast"
    }
}
