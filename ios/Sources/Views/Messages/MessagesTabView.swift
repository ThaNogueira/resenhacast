import SwiftUI

struct MessagesTabView: View {
    @EnvironmentObject var store: AppStore

    @State private var search = ""
    @State private var showFriendsSheet = false
    @State private var friendUsername = ""

    var body: some View {
        Group {
            if let dm = store.currentDmThread {
                ChatView(
                    channel: nil,
                    dmThread: dm,
                    onBack: {
                        withAnimation(.easeOut(duration: 0.18)) {
                            store.activeDmThreadId = ""
                        }
                    }
                )
            } else {
                messagesHome
            }
        }
        .sheet(isPresented: $showFriendsSheet) {
            friendsSheet
        }
    }

    private var messagesHome: some View {
        VStack(spacing: 0) {
            HStack {
                Text("Mensagens")
                    .font(.title2.bold())
                    .foregroundColor(RCTheme.textPrimary)
                Spacer()
                Button {
                    showFriendsSheet = true
                } label: {
                    HStack(spacing: 6) {
                        Image(systemName: "person.badge.plus")
                        Text("Amigos")
                            .font(.system(size: 13, weight: .bold))
                    }
                    .padding(.horizontal, 12)
                    .padding(.vertical, 7)
                    .background(RCTheme.bgSurface)
                    .foregroundColor(RCTheme.cyan)
                    .clipShape(Capsule())
                }
            }
            .padding(.horizontal, 16)
            .padding(.top, 12)
            .padding(.bottom, 8)

            // Search bar
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass").foregroundColor(RCTheme.textMuted)
                TextField("Buscar conversas", text: $search)
            }
            .padding(.horizontal, 12)
            .frame(height: 38)
            .background(RCTheme.bgSurface)
            .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            .padding(.horizontal, 16)
            .padding(.bottom, 10)

            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    // Online friends strip (Discord Mobile Active Now row)
                    let onlineFriends = store.friendsState.friends.filter { $0.online }
                    if !onlineFriends.isEmpty {
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 14) {
                                ForEach(onlineFriends) { friend in
                                    Button {
                                        Task { await store.openOrCreateDm(userId: friend.id) }
                                    } label: {
                                        VStack(spacing: 5) {
                                            AvatarView(avatar: friend.avatar, name: friend.display_name, size: 52, online: true, animateGif: false)
                                            Text(friend.display_name)
                                                .font(.system(size: 11.5, weight: .medium))
                                                .foregroundColor(RCTheme.textSecondary)
                                                .lineLimit(1)
                                                .frame(width: 60)
                                        }
                                    }
                                }
                            }
                            .padding(.horizontal, 16)
                        }
                    }

                    // DM List
                    let filtered = store.dmThreads.filter {
                        search.trimmingCharacters(in: .whitespaces).isEmpty ||
                        $0.peer.display_name.localizedCaseInsensitiveContains(search) ||
                        $0.peer.username.localizedCaseInsensitiveContains(search)
                    }

                    if filtered.isEmpty {
                        VStack(spacing: 12) {
                            Image("MascotOnline").resizable().scaledToFit().frame(width: 64, height: 64)
                            Text("Nenhuma conversa aberta")
                                .font(.headline)
                            Text("Adicione amigos ou toque em um amigo online para conversar no privado.")
                                .font(.subheadline)
                                .foregroundColor(RCTheme.textMuted)
                                .multilineTextAlignment(.center)
                                .padding(.horizontal, 24)
                            Button("Adicionar amigos") { showFriendsSheet = true }
                                .buttonStyle(.borderedProminent)
                                .tint(RCTheme.cyan)
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.top, 40)
                    } else {
                        LazyVStack(spacing: 2) {
                            ForEach(filtered) { thread in
                                let unread = store.unreadDms[thread.id] ?? 0
                                Button {
                                    Haptics.impact(.light)
                                    Task { await store.openDmThread(thread) }
                                } label: {
                                    HStack(spacing: 12) {
                                        AvatarView(
                                            avatar: thread.peer.avatar,
                                            name: thread.peer.display_name,
                                            size: 46,
                                            online: thread.peer.online ?? false,
                                            animateGif: !store.options.economical
                                        )
                                        VStack(alignment: .leading, spacing: 3) {
                                            Text(thread.peer.display_name)
                                                .font(.system(size: 15.5, weight: unread > 0 ? .bold : .semibold))
                                                .foregroundColor(RCTheme.textPrimary)
                                            Text(thread.last_message?.content.isEmpty == false ? thread.last_message!.content : (thread.last_message?.attachment_name ?? "@\(thread.peer.username)"))
                                                .font(.system(size: 13))
                                                .foregroundColor(unread > 0 ? RCTheme.textPrimary : RCTheme.textMuted)
                                                .lineLimit(1)
                                        }
                                        Spacer()
                                        if unread > 0 {
                                            Text("\(unread)")
                                                .font(.system(size: 11, weight: .heavy))
                                                .padding(.horizontal, 7)
                                                .padding(.vertical, 3)
                                                .background(RCTheme.danger)
                                                .foregroundColor(RCTheme.textPrimary)
                                                .clipShape(Capsule())
                                        }
                                    }
                                    .padding(.horizontal, 16)
                                    .padding(.vertical, 10)
                                }
                            }
                        }
                    }
                }
            }
            .refreshable {
                await store.refreshDms()
                await store.refreshFriends()
            }
        }
        .background(RCTheme.bgPrimary)
    }

    private var friendsSheet: some View {
        NavigationStack {
            List {
                Section("Adicionar amigo por @usuário") {
                    HStack {
                        TextField("nome_usuario", text: $friendUsername)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                        Button("Enviar") {
                            let target = friendUsername.trimmingCharacters(in: .whitespacesAndNewlines)
                            guard !target.isEmpty else { return }
                            friendUsername = ""
                            Task { await store.sendFriendRequest(username: target) }
                        }
                        .disabled(friendUsername.trimmingCharacters(in: .whitespaces).isEmpty)
                    }
                }

                if !store.friendsState.incoming.isEmpty {
                    Section("Pedidos recebidos (\(store.friendsState.incoming.count))") {
                        ForEach(store.friendsState.incoming) { req in
                            HStack {
                                AvatarView(avatar: req.avatar, name: req.display_name, size: 34, online: req.online, animateGif: false)
                                VStack(alignment: .leading) {
                                    Text(req.display_name).bold()
                                    Text("@\(req.username)").font(.caption).foregroundColor(RCTheme.textMuted)
                                }
                                Spacer()
                                Button("Aceitar") {
                                    Task { await store.acceptFriend(userId: req.id) }
                                }
                                .buttonStyle(.borderedProminent)
                                .tint(RCTheme.online)
                            }
                        }
                    }
                }

                Section("Amigos (\(store.friendsState.friends.count))") {
                    ForEach(store.friendsState.friends) { f in
                        HStack {
                            AvatarView(avatar: f.avatar, name: f.display_name, size: 36, online: f.online, animateGif: false)
                            VStack(alignment: .leading) {
                                Text(f.display_name).bold()
                                Text(f.custom_status?.isEmpty == false ? f.custom_status! : "@\(f.username)")
                                    .font(.caption)
                                    .foregroundColor(RCTheme.textMuted)
                            }
                            Spacer()
                            Button {
                                showFriendsSheet = false
                                Task { await store.openOrCreateDm(userId: f.id) }
                            } label: {
                                Image(systemName: "bubble.left.fill").foregroundColor(RCTheme.cyan)
                            }
                        }
                    }
                }
            }
            .navigationTitle("Amigos")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Fechar") { showFriendsSheet = false }
                }
            }
        }
    }
}
