import SwiftUI

struct ServersTabView: View {
    @EnvironmentObject var store: AppStore

    @State private var collapsedCategories: Set<String> = []
    @State private var showCreateServer = false
    @State private var showJoinInvite = false
    @State private var showCreateChannel = false
    @State private var showMembersSheet = false
    @State private var newServerName = ""
    @State private var inviteInput = ""
    @State private var newChannelName = ""
    @State private var newChannelType = "text"
    @State private var inviteCopiedBanner: String?

    var body: some View {
        Group {
            if store.showingChatInServersTab, let channel = store.selectedChannel {
                ChatView(
                    channel: channel,
                    dmThread: nil,
                    onBack: {
                        withAnimation(.easeOut(duration: 0.18)) {
                            store.showingChatInServersTab = false
                        }
                    },
                    onOpenMembers: {
                        showMembersSheet = true
                    }
                )
                .gesture(
                    DragGesture(minimumDistance: 24)
                        .onEnded { val in
                            if val.startLocation.x < 40 && val.translation.width > 80 {
                                withAnimation(.easeOut(duration: 0.18)) {
                                    store.showingChatInServersTab = false
                                }
                            }
                        }
                )
            } else {
                browserLayout
            }
        }
        .sheet(isPresented: $showCreateServer) {
            NavigationStack {
                Form {
                    Section("Nome do servidor") {
                        TextField("Ex.: Resenha dos Cria", text: $newServerName)
                    }
                }
                .navigationTitle("Novo Servidor")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Cancelar") { showCreateServer = false }
                    }
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Criar") {
                            let name = newServerName.trimmingCharacters(in: .whitespacesAndNewlines)
                            guard !name.isEmpty else { return }
                            showCreateServer = false
                            newServerName = ""
                            Task { await store.createServer(name: name) }
                        }
                    }
                }
            }
            .presentationDetents([.medium])
        }
        .sheet(isPresented: $showJoinInvite) {
            NavigationStack {
                Form {
                    Section("Link ou código de convite") {
                        TextField("https://app.resenhacast.online/invite/...", text: $inviteInput)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                    }
                }
                .navigationTitle("Entrar com convite")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Cancelar") { showJoinInvite = false }
                    }
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Entrar") {
                            let code = inviteInput
                            showJoinInvite = false
                            inviteInput = ""
                            Task { await store.acceptInvite(codeOrURL: code) }
                        }
                    }
                }
            }
            .presentationDetents([.medium])
        }
        .sheet(isPresented: $showCreateChannel) {
            NavigationStack {
                Form {
                    Section("Canal") {
                        TextField("nome-do-canal", text: $newChannelName)
                            .textInputAutocapitalization(.never)
                        Picker("Tipo", selection: $newChannelType) {
                            Text("# Texto").tag("text")
                            Text("🔊 Voz").tag("voice")
                        }
                        .pickerStyle(.segmented)
                    }
                }
                .navigationTitle("Criar Canal")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Cancelar") { showCreateChannel = false }
                    }
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Criar") {
                            let name = newChannelName.trimmingCharacters(in: .whitespacesAndNewlines)
                            guard !name.isEmpty, !store.selectedServerId.isEmpty else { return }
                            let sid = store.selectedServerId
                            let type = newChannelType
                            showCreateChannel = false
                            newChannelName = ""
                            Task { await store.createChannel(serverId: sid, name: name, type: type) }
                        }
                    }
                }
            }
            .presentationDetents([.medium])
        }
        .sheet(isPresented: $showMembersSheet) {
            if let detail = store.currentDetail {
                MembersSheetView(detail: detail)
                    .environmentObject(store)
            }
        }
    }

    // Discord Mobile Classic-Hybrid Server Rail + Channel Drawer
    private var browserLayout: some View {
        HStack(spacing: 0) {
            // Left Vertical Squircle Server Rail
            ScrollView(.vertical, showsIndicators: false) {
                VStack(spacing: 10) {
                    ForEach(store.servers) { srv in
                        let selected = srv.id == store.selectedServerId
                        Button {
                            Haptics.impact(.light)
                            Task { await store.selectServer(srv.id) }
                        } label: {
                            HStack(spacing: 4) {
                                Capsule()
                                    .fill(.white)
                                    .frame(width: 4, height: selected ? 30 : 0)
                                    .opacity(selected ? 1 : 0)

                                ServerIconSquare(
                                    icon: srv.icon,
                                    name: srv.name,
                                    selected: selected,
                                    animateGif: !store.options.economical
                                )
                            }
                        }
                    }

                    Divider().background(RCTheme.hairline).padding(.horizontal, 14)

                    Button {
                        showCreateServer = true
                    } label: {
                        Image(systemName: "plus")
                            .font(.system(size: 20, weight: .semibold))
                            .foregroundColor(RCTheme.online)
                            .frame(width: 48, height: 48)
                            .background(RCTheme.bgSurface)
                            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                    }

                    Button {
                        showJoinInvite = true
                    } label: {
                        Image(systemName: "link")
                            .font(.system(size: 18, weight: .semibold))
                            .foregroundColor(RCTheme.cyan)
                            .frame(width: 48, height: 48)
                            .background(RCTheme.bgSurface)
                            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                    }
                }
                .padding(.vertical, 12)
                .padding(.trailing, 4)
            }
            .frame(width: store.display.rail)
            .background(RCTheme.bgRail)

            // Right Channel Drawer Card (rounded top-left corner like Discord Mobile)
            VStack(spacing: 0) {
                if let detail = store.currentDetail {
                    serverHeader(detail: detail)

                    ScrollView {
                        LazyVStack(alignment: .leading, spacing: 6) {
                            // Uncategorized channels
                            let uncat = detail.channels.filter { ($0.category_id ?? "").isEmpty }
                            ForEach(uncat) { ch in
                                channelRow(ch, detail: detail)
                            }

                            // Categorized channels
                            ForEach(detail.categories) { cat in
                                let catChannels = detail.channels.filter { $0.category_id == cat.id }
                                let collapsed = collapsedCategories.contains(cat.id)
                                Button {
                                    withAnimation(.easeInOut(duration: 0.15)) {
                                        if collapsed { collapsedCategories.remove(cat.id) }
                                        else { collapsedCategories.insert(cat.id) }
                                    }
                                } label: {
                                    HStack(spacing: 4) {
                                        Image(systemName: collapsed ? "chevron.right" : "chevron.down")
                                            .font(.system(size: 10, weight: .bold))
                                        Text(cat.name.uppercased())
                                            .font(.system(size: 11.5, weight: .bold))
                                            .tracking(0.6)
                                        Spacer()
                                    }
                                    .foregroundColor(RCTheme.textMuted)
                                    .padding(.horizontal, 12)
                                    .padding(.top, 14)
                                    .padding(.bottom, 4)
                                }

                                if !collapsed {
                                    ForEach(catChannels) { ch in
                                        channelRow(ch, detail: detail)
                                    }
                                }
                            }
                        }
                        .padding(.vertical, 8)
                    }
                } else if store.servers.isEmpty {
                    VStack(spacing: 14) {
                        Image("MascotLogo")
                            .resizable()
                            .scaledToFit()
                            .frame(width: 72, height: 72)
                        Text("Nenhum servidor ainda")
                            .font(.headline)
                        Text("Crie sua própria comunidade ou entre com um link de convite.")
                            .font(.subheadline)
                            .foregroundColor(RCTheme.textSecondary)
                            .multilineTextAlignment(.center)
                            .padding(.horizontal, 24)
                        HStack(spacing: 10) {
                            Button("Criar servidor") { showCreateServer = true }
                                .buttonStyle(.borderedProminent)
                                .tint(RCTheme.cyan)
                            Button("Tenho convite") { showJoinInvite = true }
                                .buttonStyle(.bordered)
                        }
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else {
                    ProgressView("Carregando canais…")
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                }
            }
            .background(RCTheme.bgSecondary)
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            .padding(.top, 4)
            .padding(.trailing, 4)
        }
        .background(RCTheme.bgRail)
    }

    private func serverHeader(detail: ServerDetail) -> some View {
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text(detail.server.name)
                    .font(.system(size: 17, weight: .bold))
                    .foregroundColor(RCTheme.textPrimary)
                    .lineLimit(1)
                Text("\(detail.members.filter { $0.online }.count) online · \(detail.members.count) membros")
                    .font(.system(size: 11.5))
                    .foregroundColor(RCTheme.textMuted)
            }
            Spacer()
            Button {
                Task {
                    if let url = await store.createInvite(serverId: detail.server.id) {
                        UIPasteboard.general.string = url
                        Haptics.success()
                        store.showNotice("Convite copiado!")
                    }
                }
            } label: {
                Image(systemName: "person.badge.plus")
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundColor(RCTheme.textSecondary)
                    .frame(width: 34, height: 34)
                    .background(RCTheme.bgSurface)
                    .clipShape(Circle())
            }
            if detail.server.owner_id == store.user?.id || (((detail.server.my_permissions ?? 0) & 4) != 0) || (((detail.server.my_permissions ?? 0) & 128) != 0) {
                Button {
                    showCreateChannel = true
                } label: {
                    Image(systemName: "plus")
                        .font(.system(size: 16, weight: .bold))
                        .foregroundColor(RCTheme.textSecondary)
                        .frame(width: 34, height: 34)
                        .background(RCTheme.bgSurface)
                        .clipShape(Circle())
                }
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 12)
        .overlay(alignment: .bottom) {
            Rectangle().fill(RCTheme.hairline).frame(height: 0.7)
        }
    }

    private func channelRow(_ ch: Channel, detail: ServerDetail) -> some View {
        let unread = store.unreadChannels[ch.id] ?? 0
        let activeVoice = store.activeCall?.channelId == ch.id
        let channelVoices = store.voices.filter { $0.channelId == ch.id }

        return VStack(alignment: .leading, spacing: 4) {
            Button {
                Haptics.impact(.light)
                Task {
                    if ch.isVoice {
                        if activeVoice {
                            store.callSheetExpanded = true
                        } else {
                            await store.joinVoice(channel: ch)
                        }
                    } else {
                        await store.openTextChannel(ch)
                    }
                }
            } label: {
                HStack(spacing: 9) {
                    Image(systemName: ch.isVoice ? "speaker.wave.2.fill" : "number")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundColor(activeVoice ? RCTheme.online : (unread > 0 ? RCTheme.textPrimary : RCTheme.textMuted))
                        .frame(width: 20)

                    Text(ch.name)
                        .font(.system(size: 15.5, weight: (unread > 0 || activeVoice) ? .bold : .medium))
                        .foregroundColor((unread > 0 || activeVoice) ? .white : RCTheme.textSecondary)
                        .lineLimit(1)

                    Spacer()

                    if unread > 0 {
                        Text("\(unread)")
                            .font(.system(size: 11, weight: .heavy))
                            .foregroundColor(RCTheme.textPrimary)
                            .padding(.horizontal, 7)
                            .padding(.vertical, 2)
                            .background(RCTheme.danger)
                            .clipShape(Capsule())
                    } else if activeVoice {
                        Text("Conectado")
                            .font(.system(size: 10.5, weight: .bold))
                            .foregroundColor(RCTheme.online)
                    }
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 9)
                .background(
                    RoundedRectangle(cornerRadius: 10, style: .continuous)
                        .fill(activeVoice ? RCTheme.online.opacity(0.12) : (store.selectedChannel?.id == ch.id ? RCTheme.bgElevated.opacity(0.6) : .clear))
                )
                .padding(.horizontal, 6)
            }

            if ch.isVoice && !channelVoices.isEmpty {
                VStack(alignment: .leading, spacing: 5) {
                    ForEach(channelVoices) { v in
                        HStack(spacing: 8) {
                            AvatarView(avatar: v.avatar, name: v.name, size: 22, speaking: v.speaking, animateGif: false)
                            Text(v.name)
                                .font(.system(size: 13))
                                .foregroundColor(v.speaking ? .white : RCTheme.textSecondary)
                                .lineLimit(1)
                            Spacer()
                            if v.screen {
                                Text("AO VIVO")
                                    .font(.system(size: 9.5, weight: .heavy))
                                    .padding(.horizontal, 6)
                                    .padding(.vertical, 2)
                                    .background(RCTheme.danger)
                                    .foregroundColor(RCTheme.textPrimary)
                                    .clipShape(Capsule())
                            }
                            if !v.mic {
                                Image(systemName: "mic.slash.fill")
                                    .font(.system(size: 11))
                                    .foregroundColor(RCTheme.danger)
                            }
                        }
                        .padding(.leading, 36)
                        .padding(.trailing, 14)
                    }
                }
                .padding(.bottom, 4)
            }
        }
    }
}

struct ServerIconSquare: View {
    let icon: String
    let name: String
    let selected: Bool
    var animateGif: Bool = true

    var body: some View {
        Group {
            if MediaCache.resolveURL(icon) != nil {
                CachedAsyncImage(urlString: icon, maxPixelSize: 128, animated: animateGif) {
                    initialsView
                }
            } else {
                initialsView
            }
        }
        .frame(width: 48, height: 48)
        .clipShape(RoundedRectangle(cornerRadius: selected ? 15 : 24, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: selected ? 15 : 24, style: .continuous)
                .stroke(selected ? RCTheme.cyan.opacity(0.6) : .clear, lineWidth: 1.5)
        )
        .animation(.spring(response: 0.25, dampingFraction: 0.8), value: selected)
    }

    private var initialsView: some View {
        let letters = name.split(separator: " ").prefix(2).compactMap { $0.first }.map { String($0).uppercased() }.joined()
        return ZStack {
            (selected ? RCTheme.cyan : RCTheme.bgSurface)
            Text(letters.isEmpty ? "R" : letters)
                .font(.system(size: 16, weight: .bold, design: .rounded))
                .foregroundColor(selected ? .black : .white)
        }
    }
}

struct MembersSheetView: View {
    @EnvironmentObject var store: AppStore
    @Environment(\.dismiss) var dismiss
    let detail: ServerDetail

    var body: some View {
        NavigationStack {
            List {
                let online = detail.members.filter { $0.online }
                let offline = detail.members.filter { !$0.online }

                if !online.isEmpty {
                    Section("Online — \(online.count)") {
                        ForEach(online) { m in memberRow(m) }
                    }
                }
                if !offline.isEmpty {
                    Section("Offline — \(offline.count)") {
                        ForEach(offline) { m in memberRow(m) }
                    }
                }
            }
            .listStyle(.insetGrouped)
            .scrollContentBackground(.hidden)
            .background(RCTheme.bgPrimary)
            .navigationTitle("Membros (\(detail.members.count))")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Fechar") { dismiss() }
                }
            }
        }
    }

    private func memberRow(_ m: Member) -> some View {
        HStack(spacing: 12) {
            AvatarView(avatar: m.avatar, name: m.display_name, size: 36, online: m.online, animateGif: false)
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 6) {
                    Text(m.display_name)
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundColor(RCTheme.textPrimary)
                    ServerTagPill(tag: m.server_tag)
                    if m.role == "owner" {
                        Text("♛").foregroundColor(RCTheme.warn)
                    }
                }
                Text(m.custom_status?.isEmpty == false ? m.custom_status! : "@\(m.username)")
                    .font(.system(size: 12))
                    .foregroundColor(RCTheme.textMuted)
            }
            Spacer()
            if m.id != store.user?.id {
                Button {
                    dismiss()
                    Task { await store.openOrCreateDm(userId: m.id) }
                } label: {
                    Image(systemName: "bubble.left.fill")
                        .foregroundColor(RCTheme.cyan)
                }
            }
        }
        .listRowBackground(RCTheme.bgSecondary)
    }
}
