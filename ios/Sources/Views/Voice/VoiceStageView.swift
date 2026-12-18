import SwiftUI
import LiveKit

struct VoiceStageView: View {
    @EnvironmentObject var store: AppStore
    @ObservedObject var voice: VoiceManager
    @Environment(\.dismiss) var dismiss

    @State private var showSoundpadSheet = false
    @State private var showChatSheet = false
    @State private var fullscreenScreen: FullscreenTrackItem?

    var body: some View {
        ZStack {
            RCTheme.bgPrimary.ignoresSafeArea()

            VStack(spacing: 0) {
                stageHeader

                if let sb = store.soundboardBanner {
                    Text(sb)
                        .font(.system(size: 12.5, weight: .bold))
                        .padding(.horizontal, 14)
                        .padding(.vertical, 6)
                        .background(RCTheme.cyan.opacity(0.2))
                        .foregroundColor(RCTheme.cyan)
                        .clipShape(Capsule())
                        .padding(.top, 6)
                }

                ScrollView {
                    VStack(spacing: 12) {
                        // Pinned Screen Shares
                        let screens = voice.activeScreenSharers
                        if !screens.isEmpty {
                            ForEach(screens, id: \.userId) { item in
                                screenShareCard(userId: item.userId, name: item.name, track: item.track)
                            }
                        }

                        // Participant Grid
                        let peers = store.callPeers
                        if peers.isEmpty {
                            VStack(spacing: 12) {
                                Image("MascotVoice").resizable().scaledToFit().frame(width: 70, height: 70)
                                Text("Conectando à sala de voz…")
                                    .font(.headline)
                                    .foregroundColor(RCTheme.textSecondary)
                            }
                            .padding(.top, 60)
                        } else {
                            LazyVGrid(
                                columns: [
                                    GridItem(.flexible(), spacing: 10),
                                    GridItem(.flexible(), spacing: 10),
                                ],
                                spacing: 10
                            ) {
                                ForEach(peers) { peer in
                                    participantCard(peer: peer)
                                }
                            }
                        }
                    }
                    .padding(12)
                }

                if let reaction = store.callReactionEmoji {
                    Text(reaction)
                        .font(.system(size: 56))
                        .transition(.scale.combined(with: .opacity))
                        .padding(.bottom, 8)
                }

                bottomControlsDock
            }
        }
        .sheet(isPresented: $showSoundpadSheet) {
            soundpadSheet
        }
        .sheet(isPresented: $showChatSheet) {
            if let ch = store.selectedChannel ?? store.currentDetail?.channels.first(where: { !$0.isVoice }) {
                ChatView(channel: ch, dmThread: nil, onBack: { showChatSheet = false })
                    .environmentObject(store)
            } else {
                Text("Nenhum canal de texto encontrado.")
                    .padding()
            }
        }
        .fullScreenCover(item: $fullscreenScreen) { item in
            ZStack(alignment: .topTrailing) {
                Color.black.ignoresSafeArea()
                SwiftUIVideoView(item.track, layoutMode: .fit, mirrorMode: .off)
                    .ignoresSafeArea()
                Button {
                    fullscreenScreen = nil
                } label: {
                    Image(systemName: "xmark.circle.fill")
                        .font(.system(size: 32))
                        .foregroundColor(.white.opacity(0.85))
                        .padding(20)
                }
            }
        }
    }

    private var stageHeader: some View {
        HStack(spacing: 10) {
            Button {
                store.callSheetExpanded = false
                dismiss()
            } label: {
                Image(systemName: "chevron.down")
                    .font(.system(size: 18, weight: .bold))
                    .foregroundColor(.white)
                    .frame(width: 36, height: 36)
                    .background(RCTheme.bgSurface)
                    .clipShape(Circle())
            }

            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 6) {
                    Text(store.activeCall?.channelName ?? "Sala de Voz")
                        .font(.system(size: 16, weight: .bold))
                        .foregroundColor(.white)
                    if let call = store.activeCall {
                        CallDurationText(startedAt: call.startedAt)
                            .font(.system(size: 12, weight: .bold, design: .monospaced))
                            .foregroundColor(RCTheme.online)
                    }
                }
                Text("\(store.activeCall?.serverName ?? "") · \(store.callPeers.count) na sala")
                    .font(.system(size: 11.5))
                    .foregroundColor(RCTheme.textMuted)
            }

            Spacer()

            if voice.camOn {
                Button {
                    Task { await voice.flipCamera() }
                } label: {
                    Image(systemName: "camera.rotate.fill")
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundColor(.white)
                        .frame(width: 36, height: 36)
                        .background(RCTheme.bgSurface)
                        .clipShape(Circle())
                }
            }

            Button {
                voice.toggleSpeakerphone()
            } label: {
                HStack(spacing: 5) {
                    Image(systemName: voice.speakerphone ? "speaker.wave.2.fill" : "ear.fill")
                    Text(voice.speakerphone ? "Viva-voz" : "Auricular")
                        .font(.system(size: 11.5, weight: .bold))
                }
                .padding(.horizontal, 10)
                .frame(height: 34)
                .background(voice.speakerphone ? RCTheme.cyan.opacity(0.18) : RCTheme.bgSurface)
                .foregroundColor(voice.speakerphone ? RCTheme.cyan : .white)
                .clipShape(Capsule())
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .background(RCTheme.bgSecondary)
    }

    private func screenShareCard(userId: String, name: String, track: VideoTrack) -> some View {
        ZStack(alignment: .topLeading) {
            SwiftUIVideoView(track, layoutMode: .fit, mirrorMode: .off)
                .frame(height: 220)
                .frame(maxWidth: .infinity)
                .background(Color.black)
                .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                .onTapGesture {
                    fullscreenScreen = FullscreenTrackItem(id: userId, track: track)
                }

            HStack(spacing: 6) {
                Text("AO VIVO")
                    .font(.system(size: 10, weight: .heavy))
                    .padding(.horizontal, 7)
                    .padding(.vertical, 3)
                    .background(RCTheme.danger)
                    .foregroundColor(.white)
                    .clipShape(Capsule())
                Text("Tela de \(name)")
                    .font(.system(size: 12, weight: .bold))
                    .foregroundColor(.white)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 3)
                    .background(Color.black.opacity(0.65))
                    .clipShape(Capsule())
                Spacer()
                Image(systemName: "arrow.up.left.and.arrow.down.right")
                    .font(.system(size: 12, weight: .bold))
                    .foregroundColor(.white)
                    .padding(7)
                    .background(Color.black.opacity(0.6))
                    .clipShape(Circle())
            }
            .padding(10)
        }
        .overlay(
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .stroke(RCTheme.cyan.opacity(0.5), lineWidth: 1.5)
        )
    }

    private func participantCard(peer: Voice) -> some View {
        let speaking = voice.speakingUsers.contains(peer.userId) || peer.speaking
        let camTrack = voice.videoTrack(forUserId: peer.userId, source: .camera)

        return ZStack(alignment: .bottomLeading) {
            Group {
                if let camTrack {
                    SwiftUIVideoView(camTrack, layoutMode: .fill, mirrorMode: store.options.mirror ? .auto : .off)
                        .frame(height: 170)
                        .frame(maxWidth: .infinity)
                } else {
                    ZStack {
                        RCTheme.bgSurface
                        AvatarView(
                            avatar: peer.avatar,
                            name: peer.name,
                            size: 62,
                            speaking: speaking,
                            animateGif: !store.options.economical
                        )
                    }
                    .frame(height: 170)
                }
            }
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .stroke(speaking ? RCTheme.online : RCTheme.hairline, lineWidth: speaking ? 2.5 : 1)
            )

            HStack(spacing: 5) {
                Text(peer.name)
                    .font(.system(size: 12, weight: .bold))
                    .foregroundColor(.white)
                    .lineLimit(1)
                if !peer.mic {
                    Image(systemName: "mic.slash.fill")
                        .font(.system(size: 10.5))
                        .foregroundColor(RCTheme.danger)
                }
                if peer.deafened {
                    Image(systemName: "speaker.slash.fill")
                        .font(.system(size: 10.5))
                        .foregroundColor(RCTheme.danger)
                }
            }
            .padding(.horizontal, 8)
            .padding(.vertical, 4)
            .background(Color.black.opacity(0.65))
            .clipShape(Capsule())
            .padding(8)
        }
    }

    private var bottomControlsDock: some View {
        VStack(spacing: 10) {
            if voice.sharingPending {
                HStack {
                    ProgressView()
                    Text("Aguardando vídeo do iPhone…").font(.footnote)
                    Button("Cancelar") { Task { await voice.setScreenShare(enabled: false) } }
                }
            }
            if let error = voice.lastError {
                VStack(spacing: 6) {
                    Text(error).font(.footnote).foregroundColor(RCTheme.textPrimary)
                    HStack {
                        if voice.offerAppCapture && !voice.screenOn && !voice.sharingPending {
                            Button("Só ResenhaCast") { Task { await voice.setScreenShare(enabled: true, onlyApp: true) } }
                        }
                        Button("Fechar") { voice.lastError = nil }
                    }.font(.footnote.bold())
                }.padding(.horizontal)
            }
            if voice.screenOn {
                HStack(spacing: 8) {
                    Circle().fill(RCTheme.danger).frame(width: 8, height: 8)
                    Text(voice.appOnly ? "Transmitindo só o ResenhaCast" : "Transmitindo a tela do iPhone")
                        .font(.system(size: 12.5, weight: .bold))
                        .foregroundColor(.white)
                    Spacer()
                    Button("Parar") {
                        Task { await voice.setScreenShare(enabled: false) }
                    }
                    .font(.system(size: 12, weight: .bold))
                    .padding(.horizontal, 10)
                    .padding(.vertical, 5)
                    .background(RCTheme.danger)
                    .foregroundColor(.white)
                    .clipShape(Capsule())
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 8)
                .background(RCTheme.bgSurface)
                .clipShape(RoundedRectangle(cornerRadius: 12))
                .padding(.horizontal, 14)
            }

            HStack(spacing: 12) {
                // Mic
                callControlBtn(
                    icon: voice.micOn ? "mic.fill" : "mic.slash.fill",
                    active: !voice.micOn,
                    activeColor: .black,
                    bg: voice.micOn ? RCTheme.bgElevated : .white
                ) {
                    Task { await voice.toggleMic() }
                }

                // Camera
                callControlBtn(
                    icon: voice.camOn ? "video.fill" : "video.slash.fill",
                    active: voice.camOn,
                    activeColor: .black,
                    bg: voice.camOn ? RCTheme.cyan : RCTheme.bgElevated
                ) {
                    Task { await voice.toggleCamera() }
                }

                // Native ReplayKit / ScreenCaptureKit Screen Share
                screenShareControlButton

                // Soundpad & Reactions
                callControlBtn(
                    icon: "speaker.wave.3.fill",
                    active: false,
                    activeColor: .white,
                    bg: RCTheme.bgElevated
                ) {
                    showSoundpadSheet = true
                }

                // Call Chat
                callControlBtn(
                    icon: "bubble.left.fill",
                    active: false,
                    activeColor: .white,
                    bg: RCTheme.bgElevated
                ) {
                    showChatSheet = true
                }

                // Hangup
                Button {
                    Task {
                        await store.leaveVoice()
                        dismiss()
                    }
                } label: {
                    Image(systemName: "phone.down.fill")
                        .font(.system(size: 20, weight: .bold))
                        .foregroundColor(.white)
                        .frame(width: 52, height: 52)
                        .background(RCTheme.danger)
                        .clipShape(Circle())
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .background(
                Capsule()
                    .fill(RCTheme.bgSecondary)
                    .overlay(Capsule().stroke(RCTheme.hairline, lineWidth: 1))
            )
            .padding(.horizontal, 12)
            .padding(.bottom, 10)
        }
    }

    @ViewBuilder
    private var screenShareControlButton: some View {
        callControlBtn(
            icon: voice.sharingPending ? "xmark" : voice.screenOn ? "stop.fill" : "rectangle.on.rectangle.angled",
            active: voice.screenOn || voice.sharingPending,
            activeColor: .black,
            bg: voice.screenOn || voice.sharingPending ? RCTheme.cyan : RCTheme.bgElevated
        ) {
            Task { await voice.setScreenShare(enabled: !voice.screenOn && !voice.sharingPending) }
        }
        .accessibilityLabel(voice.screenOn || voice.sharingPending ? "Parar transmissão" : "Compartilhar tela")
    }

    private func callControlBtn(icon: String, active: Bool, activeColor: Color, bg: Color, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon)
                .font(.system(size: 19, weight: .semibold))
                .foregroundColor(active ? activeColor : RCTheme.textPrimary)
                .frame(width: 50, height: 50)
                .background(bg)
                .clipShape(Circle())
        }
    }

    private var soundpadSheet: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    Text("Reações rápidas")
                        .font(.caption.bold())
                        .foregroundColor(RCTheme.textMuted)
                    HStack(spacing: 12) {
                        ForEach(["❤️", "😂", "🔥", "👏", "👍", "💀"], id: \.self) { emoji in
                            Button {
                                store.sendCallReaction(emoji: emoji)
                                showSoundpadSheet = false
                            } label: {
                                Text(emoji)
                                    .font(.system(size: 28))
                                    .frame(width: 46, height: 46)
                                    .background(RCTheme.bgSurface)
                                    .clipShape(Circle())
                            }
                        }
                    }

                    Text("Soundpad")
                        .font(.caption.bold())
                        .foregroundColor(RCTheme.textMuted)

                    let builtins: [(id: String, emoji: String, name: String)] = [
                        ("builtin:airhorn", "📣", "Buzina"),
                        ("builtin:drum", "🥁", "Ba Dum Tss"),
                        ("builtin:fanfare", "🎺", "Vitória"),
                        ("builtin:cricket", "🦗", "Grilos"),
                        ("builtin:wow", "✨", "Uau!"),
                        ("builtin:quack", "🦆", "Quack"),
                    ]
                    LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
                        ForEach(builtins, id: \.id) { b in
                            Button {
                                store.sendSoundboard(soundId: b.id)
                            } label: {
                                HStack {
                                    Text(b.emoji)
                                    Text(b.name).font(.system(size: 13.5, weight: .semibold)).foregroundColor(.white)
                                    Spacer()
                                }
                                .padding(12)
                                .background(RCTheme.bgSurface)
                                .clipShape(RoundedRectangle(cornerRadius: 12))
                            }
                        }

                        ForEach(store.expressions.sounds) { snd in
                            Button {
                                store.sendSoundboard(soundId: snd.id)
                            } label: {
                                HStack {
                                    Text(snd.emoji.isEmpty ? "🔊" : snd.emoji)
                                    Text(snd.name).font(.system(size: 13.5, weight: .semibold)).foregroundColor(.white).lineLimit(1)
                                    Spacer()
                                }
                                .padding(12)
                                .background(RCTheme.bgSurface)
                                .clipShape(RoundedRectangle(cornerRadius: 12))
                            }
                        }
                    }
                }
                .padding()
            }
            .background(RCTheme.bgPrimary)
            .navigationTitle("Efeitos & Reações")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Fechar") { showSoundpadSheet = false }
                }
            }
        }
        .presentationDetents([.medium, .large])
    }
}

private struct FullscreenTrackItem: Identifiable {
    let id: String
    let track: VideoTrack
}
