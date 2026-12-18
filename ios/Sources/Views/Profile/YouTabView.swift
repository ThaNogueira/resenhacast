import SwiftUI
import PhotosUI

struct YouTabView: View {
    @EnvironmentObject var store: AppStore

    @State private var showEditProfile = false
    @State private var displayName = ""
    @State private var bio = ""
    @State private var customStatus = ""
    @State private var pronouns = ""
    @State private var pickedAvatar: PhotosPickerItem?
    @State private var pickedBanner: PhotosPickerItem?
    @State private var cacheNotice: String?

    var body: some View {
        ScrollView {
            VStack(spacing: 16) {
                if let u = store.user {
                    profileCard(user: u)
                }

                // Performance Presets Section (Baixo / Padrão / Alto)
                VStack(alignment: .leading, spacing: 10) {
                    HStack {
                        Image(systemName: "bolt.fill").foregroundColor(RCTheme.cyan)
                        Text("Desempenho & Bateria")
                            .font(.system(size: 15, weight: .bold))
                            .foregroundColor(.white)
                        Spacer()
                        Text("\(MediaCache.shared.estimatedMemoryMB()) MB cache")
                            .font(.caption2)
                            .foregroundColor(RCTheme.textMuted)
                    }

                    ForEach(IOSPerfPreset.allCases) { preset in
                        let selected = store.perfPreset == preset
                        Button {
                            Haptics.impact(.light)
                            store.perfPreset = preset
                        } label: {
                            VStack(alignment: .leading, spacing: 4) {
                                HStack {
                                    Text(preset.title)
                                        .font(.system(size: 14, weight: .bold))
                                        .foregroundColor(.white)
                                    Spacer()
                                    Text(preset.badge)
                                        .font(.system(size: 10.5, weight: .bold))
                                        .padding(.horizontal, 8)
                                        .padding(.vertical, 3)
                                        .background(selected ? RCTheme.cyan.opacity(0.2) : RCTheme.bgElevated)
                                        .foregroundColor(selected ? RCTheme.cyan : RCTheme.textSecondary)
                                        .clipShape(Capsule())
                                }
                                Text(preset.subtitle)
                                    .font(.system(size: 12))
                                    .foregroundColor(RCTheme.textSecondary)
                                    .multilineTextAlignment(.leading)
                            }
                            .padding(12)
                            .background(selected ? RCTheme.cyan.opacity(0.10) : RCTheme.bgSurface)
                            .overlay(
                                RoundedRectangle(cornerRadius: 12, style: .continuous)
                                    .stroke(selected ? RCTheme.cyan : RCTheme.hairline, lineWidth: selected ? 1.5 : 1)
                            )
                            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                        }
                    }

                    Button {
                        cacheNotice = store.clearCaches()
                        Haptics.success()
                    } label: {
                        HStack {
                            Image(systemName: "trash")
                            Text("Limpar cache de imagens e memória")
                                .font(.system(size: 13.5, weight: .semibold))
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 10)
                        .background(RCTheme.bgElevated)
                        .foregroundColor(.white)
                        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                    }

                    if let cacheNotice {
                        Text(cacheNotice)
                            .font(.caption)
                            .foregroundColor(RCTheme.online)
                    }
                }
                .padding(14)
                .background(RCTheme.bgSecondary)
                .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                .padding(.horizontal, 14)

                // Voice & Screen Share Settings
                VStack(alignment: .leading, spacing: 12) {
                    HStack {
                        Image(systemName: "waveform").foregroundColor(RCTheme.online)
                        Text("Voz, Áudio & Tela")
                            .font(.system(size: 15, weight: .bold))
                            .foregroundColor(.white)
                    }

                    Toggle("Entrar com viva-voz ativo por padrão", isOn: $store.voicePrefs.speakerphoneByDefault)
                        .tint(RCTheme.cyan)
                    Toggle("Entrar com microfone mutado", isOn: $store.voicePrefs.muteOnJoin)
                        .tint(RCTheme.cyan)
                    Toggle("Capturar áudio do sistema na tela (ReplayKit)", isOn: $store.voicePrefs.screenShareAppAudio)
                        .tint(RCTheme.cyan)

                    VStack(alignment: .leading, spacing: 4) {
                        HStack {
                            Text("Volume do Soundpad")
                                .font(.subheadline)
                            Spacer()
                            Text("\(Int(store.voicePrefs.soundboardVolume * 100))%")
                                .font(.caption.bold())
                                .foregroundColor(RCTheme.cyan)
                        }
                        Slider(value: $store.voicePrefs.soundboardVolume, in: 0...1)
                            .tint(RCTheme.cyan)
                    }
                }
                .padding(14)
                .background(RCTheme.bgSecondary)
                .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                .padding(.horizontal, 14)

                // Server Tag Chooser
                let taggedServers = store.servers.filter { !($0.tag_text ?? "").isEmpty }
                if !taggedServers.isEmpty {
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Tag de Servidor no Nome")
                            .font(.system(size: 15, weight: .bold))
                            .foregroundColor(.white)
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 8) {
                                Button {
                                    Task { await store.selectServerTag(serverId: nil) }
                                } label: {
                                    Text("Nenhuma")
                                        .font(.caption.bold())
                                        .padding(.horizontal, 12)
                                        .padding(.vertical, 7)
                                        .background(store.user?.server_tag_id == nil ? RCTheme.cyan : RCTheme.bgSurface)
                                        .foregroundColor(store.user?.server_tag_id == nil ? .black : .white)
                                        .clipShape(Capsule())
                                }

                                ForEach(taggedServers) { srv in
                                    let active = store.user?.server_tag_id == srv.id
                                    Button {
                                        Task { await store.selectServerTag(serverId: srv.id) }
                                    } label: {
                                        HStack(spacing: 4) {
                                            if let ic = srv.tag_icon, !ic.isEmpty { Text(ic) }
                                            Text(srv.tag_text ?? srv.name)
                                        }
                                        .font(.caption.bold())
                                        .padding(.horizontal, 12)
                                        .padding(.vertical, 7)
                                        .background(active ? RCTheme.cyan : RCTheme.bgSurface)
                                        .foregroundColor(active ? .black : .white)
                                        .clipShape(Capsule())
                                    }
                                }
                            }
                        }
                    }
                    .padding(14)
                    .background(RCTheme.bgSecondary)
                    .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .padding(.horizontal, 14)
                }

                // Logout
                Button {
                    Task { await store.logout() }
                } label: {
                    Text("Sair da conta")
                        .font(.system(size: 15, weight: .bold))
                        .frame(maxWidth: .infinity)
                        .frame(height: 46)
                        .background(RCTheme.danger.opacity(0.16))
                        .foregroundColor(RCTheme.danger)
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                }
                .padding(.horizontal, 14)
                .padding(.bottom, 28)
            }
            .padding(.top, 8)
        }
        .background(RCTheme.bgPrimary)
        .sheet(isPresented: $showEditProfile) {
            NavigationStack {
                Form {
                    Section("Identidade") {
                        TextField("Nome de exibição", text: $displayName)
                        TextField("Status personalizado", text: $customStatus)
                        TextField("Pronomes", text: $pronouns)
                    }
                    Section("Sobre mim") {
                        TextField("Bio", text: $bio, axis: .vertical)
                    }
                    Section("Fotos (suporta GIF)") {
                        PhotosPicker(selection: $pickedAvatar, matching: .images) {
                            Label("Trocar foto de perfil", systemImage: "person.crop.circle")
                        }
                        PhotosPicker(selection: $pickedBanner, matching: .images) {
                            Label("Trocar banner", systemImage: "photo")
                        }
                    }
                }
                .navigationTitle("Editar Perfil")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Cancelar") { showEditProfile = false }
                    }
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Salvar") {
                            showEditProfile = false
                            Task {
                                await store.updateProfile(
                                    displayName: displayName,
                                    bio: bio,
                                    customStatus: customStatus,
                                    pronouns: pronouns
                                )
                            }
                        }
                    }
                }
            }
        }
        .onChange(of: pickedAvatar) { item in
            guard let item else { return }
            Task {
                if let data = try? await item.loadTransferable(type: Data.self) {
                    await store.uploadProfileMedia(kind: "avatar", data: data)
                }
                pickedAvatar = nil
            }
        }
        .onChange(of: pickedBanner) { item in
            guard let item else { return }
            Task {
                if let data = try? await item.loadTransferable(type: Data.self) {
                    await store.uploadProfileMedia(kind: "banner", data: data)
                }
                pickedBanner = nil
            }
        }
    }

    private func profileCard(user: User) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            ZStack(alignment: .bottomLeading) {
                Group {
                    if let banner = user.banner, MediaCache.resolveURL(banner) != nil {
                        CachedAsyncImage(urlString: banner, maxPixelSize: 800, animated: store.perfPreset.animateGifs) {
                            bannerFallback(colorHex: user.profile_color)
                        }
                    } else {
                        bannerFallback(colorHex: user.profile_color)
                    }
                }
                .frame(height: 112)
                .frame(maxWidth: .infinity)
                .clipped()

                AvatarView(avatar: user.avatar, name: user.display_name, size: 76, online: true, animateGif: store.perfPreset.animateGifs)
                    .overlay(Circle().stroke(RCTheme.bgSecondary, lineWidth: 5))
                    .offset(x: 16, y: 36)
            }
            .padding(.bottom, 42)

            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 8) {
                    Text(user.display_name)
                        .font(.title3.bold())
                        .foregroundColor(.white)
                    ServerTagPill(tag: user.server_tag)
                    Spacer()
                    Button {
                        displayName = user.display_name
                        bio = user.bio ?? ""
                        customStatus = user.custom_status ?? ""
                        pronouns = user.pronouns ?? ""
                        showEditProfile = true
                    } label: {
                        Text("Editar perfil")
                            .font(.system(size: 12.5, weight: .bold))
                            .padding(.horizontal, 12)
                            .padding(.vertical, 6)
                            .background(RCTheme.bgElevated)
                            .foregroundColor(.white)
                            .clipShape(Capsule())
                    }
                }

                Text("@\(user.username)")
                    .font(.subheadline)
                    .foregroundColor(RCTheme.textMuted)

                if let st = user.custom_status, !st.isEmpty {
                    Text(st)
                        .font(.subheadline)
                        .foregroundColor(RCTheme.cyan)
                        .padding(.top, 2)
                }

                if let bio = user.bio, !bio.isEmpty {
                    Text(bio)
                        .font(.subheadline)
                        .foregroundColor(RCTheme.textSecondary)
                        .padding(.top, 4)
                }
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 16)
        }
        .background(RCTheme.bgSecondary)
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        .padding(.horizontal, 14)
    }

    private func bannerFallback(colorHex: String?) -> some View {
        LinearGradient(
            colors: [Color(hex: colorHex ?? "39B9EB").opacity(0.65), RCTheme.bgSurface],
            startPoint: .topLeading,
            endPoint: .bottomTrailing
        )
    }
}
