import SwiftUI

struct RootShellView: View {
    @EnvironmentObject var store: AppStore
    @ObservedObject private var voice: VoiceManager

    init() {
        // Placeholder replaced at runtime via EnvironmentObject helper below
        _voice = ObservedObject(wrappedValue: VoiceManager())
    }

    var body: some View {
        RootShellContent(voice: store.voiceManager)
    }
}

private struct RootShellContent: View {
    @EnvironmentObject var store: AppStore
    @ObservedObject var voice: VoiceManager

    private var hideBottomDock: Bool {
        (store.activeTab == .servers && store.showingChatInServersTab) ||
        (store.activeTab == .messages && !store.activeDmThreadId.isEmpty)
    }

    var body: some View {
        ZStack(alignment: .top) {
            RCTheme.bgPrimary.ignoresSafeArea()

            VStack(spacing: 0) {
                if !store.realtimeConnected {
                    HStack(spacing: 6) {
                        ProgressView().scaleEffect(0.75).tint(.white)
                        Text("Conectando à resenha…")
                            .font(.system(size: 12, weight: .semibold))
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 5)
                    .background(RCTheme.bgElevated)
                    .foregroundColor(RCTheme.textSecondary)
                }

                // Active Tab Screen
                Group {
                    switch store.activeTab {
                    case .servers:
                        ServersTabView()
                    case .messages:
                        MessagesTabView()
                    case .notifications:
                        NotificationsTabView()
                    case .you:
                        YouTabView()
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)

                // Persistent Floating Voice Bar (when connected and minimized)
                if let call = store.activeCall, !store.callSheetExpanded {
                    FloatingVoiceDock(call: call, voice: voice)
                        .padding(.horizontal, 10)
                        .padding(.bottom, hideBottomDock ? 6 : 4)
                        .transition(.move(edge: .bottom).combined(with: .opacity))
                }

                // Discord Mobile Bottom Tab Dock
                if !hideBottomDock {
                    DiscordBottomTabBar()
                }
            }

            // Toast Notifications
            VStack(spacing: 8) {
                if let err = store.bannerError {
                    ToastBanner(text: err, isError: true) { store.bannerError = nil }
                }
                if let notice = store.bannerNotice {
                    ToastBanner(text: notice, isError: false) { store.bannerNotice = nil }
                }
            }
            .padding(.top, 8)
            .padding(.horizontal, 14)
        }
        .fullScreenCover(isPresented: $store.callSheetExpanded) {
            VoiceStageView(voice: voice)
                .environmentObject(store)
        }
    }
}

private struct DiscordBottomTabBar: View {
    @EnvironmentObject var store: AppStore

    var body: some View {
        HStack(spacing: 0) {
            TabButton(
                title: "Servidores",
                icon: "square.grid.2x2.fill",
                active: store.activeTab == .servers,
                badge: store.unreadChannels.values.reduce(0, +)
            ) {
                Haptics.impact(.light)
                store.activeTab = .servers
            }

            TabButton(
                title: "Mensagens",
                icon: "bubble.left.and.bubble.right.fill",
                active: store.activeTab == .messages,
                badge: store.totalUnreadDmsCount
            ) {
                Haptics.impact(.light)
                store.activeTab = .messages
            }

            TabButton(
                title: "Notificações",
                icon: "bell.fill",
                active: store.activeTab == .notifications,
                badge: store.unreadNotificationsCount
            ) {
                Haptics.impact(.light)
                store.activeTab = .notifications
            }

            Button {
                Haptics.impact(.light)
                store.activeTab = .you
            } label: {
                VStack(spacing: 4) {
                    if let u = store.user {
                        AvatarView(
                            avatar: u.avatar,
                            name: u.display_name,
                            size: 24,
                            online: true,
                            animateGif: store.perfPreset.animateGifs
                        )
                        .overlay(
                            Circle()
                                .stroke(store.activeTab == .you ? RCTheme.cyan : .clear, lineWidth: 2)
                        )
                    } else {
                        Image(systemName: "person.crop.circle.fill")
                            .font(.system(size: 21))
                    }
                    Text("Você")
                        .font(.system(size: 10.5, weight: store.activeTab == .you ? .bold : .medium))
                }
                .foregroundColor(store.activeTab == .you ? .white : RCTheme.textMuted)
                .frame(maxWidth: .infinity)
                .padding(.top, 8)
                .padding(.bottom, 6)
            }
        }
        .background(
            RCTheme.bgSecondary
                .overlay(alignment: .top) {
                    Rectangle().fill(RCTheme.hairline).frame(height: 0.7)
                }
                .ignoresSafeArea(edges: .bottom)
        )
    }
}

private struct TabButton: View {
    let title: String
    let icon: String
    let active: Bool
    let badge: Int
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(spacing: 4) {
                ZStack(alignment: .topTrailing) {
                    Image(systemName: icon)
                        .font(.system(size: 20, weight: .semibold))
                        .frame(height: 24)
                    if badge > 0 {
                        Text(badge > 99 ? "99+" : "\(badge)")
                            .font(.system(size: 9.5, weight: .heavy))
                            .foregroundColor(.white)
                            .padding(.horizontal, 5)
                            .padding(.vertical, 1.5)
                            .background(RCTheme.danger)
                            .clipShape(Capsule())
                            .offset(x: 11, y: -4)
                    }
                }
                Text(title)
                    .font(.system(size: 10.5, weight: active ? .bold : .medium))
            }
            .foregroundColor(active ? RCTheme.cyan : RCTheme.textMuted)
            .frame(maxWidth: .infinity)
            .padding(.top, 8)
            .padding(.bottom, 6)
        }
    }
}

private struct FloatingVoiceDock: View {
    @EnvironmentObject var store: AppStore
    let call: ActiveCallSession
    @ObservedObject var voice: VoiceManager

    var body: some View {
        HStack(spacing: 10) {
            Button {
                store.callSheetExpanded = true
            } label: {
                HStack(spacing: 10) {
                    ZStack {
                        Circle()
                            .fill(RCTheme.online.opacity(0.18))
                            .frame(width: 34, height: 34)
                        Image(systemName: "waveform")
                            .font(.system(size: 15, weight: .bold))
                            .foregroundColor(RCTheme.online)
                    }
                    VStack(alignment: .leading, spacing: 2) {
                        HStack(spacing: 6) {
                            Text(voice.screenOn ? "Transmitindo tela" : "Voz conectada")
                                .font(.system(size: 12.5, weight: .bold))
                                .foregroundColor(voice.screenOn ? RCTheme.cyan : RCTheme.online)
                            CallDurationText(startedAt: call.startedAt)
                                .font(.system(size: 11, weight: .bold, design: .monospaced))
                                .foregroundColor(RCTheme.textSecondary)
                        }
                        Text("\(call.serverName) · \(call.channelName)")
                            .font(.system(size: 11.5))
                            .foregroundColor(RCTheme.textMuted)
                            .lineLimit(1)
                    }
                    Spacer(minLength: 0)
                }
            }

            Button {
                Task { await voice.toggleMic() }
            } label: {
                Image(systemName: voice.micOn ? "mic.fill" : "mic.slash.fill")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundColor(voice.micOn ? .white : RCTheme.danger)
                    .frame(width: 34, height: 34)
                    .background(RCTheme.bgElevated)
                    .clipShape(Circle())
            }

            Button {
                voice.toggleSpeakerphone()
            } label: {
                Image(systemName: voice.speakerphone ? "speaker.wave.2.fill" : "ear.fill")
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundColor(voice.speakerphone ? RCTheme.cyan : .white)
                    .frame(width: 34, height: 34)
                    .background(RCTheme.bgElevated)
                    .clipShape(Circle())
            }

            Button {
                Task { await store.leaveVoice() }
            } label: {
                Image(systemName: "phone.down.fill")
                    .font(.system(size: 14, weight: .bold))
                    .foregroundColor(.white)
                    .frame(width: 34, height: 34)
                    .background(RCTheme.danger)
                    .clipShape(Circle())
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .fill(RCTheme.bgSurface)
                .overlay(
                    RoundedRectangle(cornerRadius: 16, style: .continuous)
                        .stroke(RCTheme.online.opacity(0.32), lineWidth: 1)
                )
        )
        .shadow(color: .black.opacity(0.45), radius: 10, y: 4)
    }
}

struct CallDurationText: View {
    let startedAt: Date

    var body: some View {
        TimelineView(.periodic(from: startedAt, by: 1.0)) { context in
            let elapsed = max(0, Int(context.date.timeIntervalSince(startedAt)))
            let mins = elapsed / 60
            let secs = elapsed % 60
            Text(String(format: "%d:%02d", mins, secs))
        }
    }
}

private struct ToastBanner: View {
    let text: String
    let isError: Bool
    let onDismiss: () -> Void

    var body: some View {
        HStack(spacing: 10) {
            Image("MascotNotification")
                .resizable()
                .scaledToFit()
                .frame(width: 22, height: 22)
            Text(text)
                .font(.system(size: 13, weight: .semibold))
                .foregroundColor(.white)
                .lineLimit(3)
            Spacer()
            Button(action: onDismiss) {
                Image(systemName: "xmark")
                    .font(.system(size: 12, weight: .bold))
                    .foregroundColor(RCTheme.textSecondary)
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .background(
            RoundedRectangle(cornerRadius: 12, style: .continuous)
                .fill(isError ? RCTheme.danger.opacity(0.95) : RCTheme.bgElevated)
                .overlay(
                    RoundedRectangle(cornerRadius: 12, style: .continuous)
                        .stroke(RCTheme.hairline, lineWidth: 1)
                )
        )
        .shadow(color: .black.opacity(0.35), radius: 10, y: 4)
    }
}
