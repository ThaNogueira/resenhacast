import SwiftUI

struct NotificationsTabView: View {
    @EnvironmentObject var store: AppStore

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text("Notificações")
                    .font(.title2.bold())
                    .foregroundColor(RCTheme.textPrimary)
                Spacer()
                if !store.notifications.isEmpty {
                    Button("Marcar lidas") {
                        for i in store.notifications.indices {
                            store.notifications[i].isRead = true
                        }
                    }
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundColor(RCTheme.cyan)
                }
            }
            .padding(.horizontal, 16)
            .padding(.top, 12)
            .padding(.bottom, 10)

            ScrollView {
                LazyVStack(alignment: .leading, spacing: 10) {
                    if !store.friendsState.incoming.isEmpty {
                        Text("PEDIDOS DE AMIZADE")
                            .font(.system(size: 11.5, weight: .bold))
                            .foregroundColor(RCTheme.textMuted)
                            .padding(.horizontal, 16)

                        ForEach(store.friendsState.incoming) { req in
                            HStack(spacing: 12) {
                                AvatarView(avatar: req.avatar, name: req.display_name, size: 42, online: req.online, animateGif: false)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(req.display_name)
                                        .font(.system(size: 15, weight: .bold))
                                        .foregroundColor(RCTheme.textPrimary)
                                    Text("@\(req.username) quer ser seu amigo")
                                        .font(.system(size: 12.5))
                                        .foregroundColor(RCTheme.textSecondary)
                                }
                                Spacer()
                                Button("Aceitar") {
                                    Task { await store.acceptFriend(userId: req.id) }
                                }
                                .buttonStyle(.borderedProminent)
                                .tint(RCTheme.online)

                                Button {
                                    Task { await store.removeFriend(userId: req.id) }
                                } label: {
                                    Image(systemName: "xmark")
                                        .foregroundColor(RCTheme.textMuted)
                                        .frame(width: 30, height: 30)
                                        .background(RCTheme.bgSurface)
                                        .clipShape(Circle())
                                }
                            }
                            .padding(12)
                            .background(RCTheme.bgSurface)
                            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                            .padding(.horizontal, 14)
                        }
                    }

                    if !store.notifications.isEmpty {
                        Text("MENÇÕES RECENTES")
                            .font(.system(size: 11.5, weight: .bold))
                            .foregroundColor(RCTheme.textMuted)
                            .padding(.horizontal, 16)
                            .padding(.top, 4)

                        ForEach(store.notifications) { item in
                            Button {
                                jumpToMention(item)
                            } label: {
                                HStack(alignment: .top, spacing: 12) {
                                    AvatarView(avatar: item.authorAvatar, name: item.authorName, size: 40, animateGif: false)
                                    VStack(alignment: .leading, spacing: 3) {
                                        HStack {
                                            Text("\(item.authorName) marcou você")
                                                .font(.system(size: 14, weight: .bold))
                                                .foregroundColor(RCTheme.textPrimary)
                                            Spacer()
                                            if !item.isRead {
                                                Circle().fill(RCTheme.cyan).frame(width: 8, height: 8)
                                            }
                                        }
                                        Text("\(item.serverName) · #\(item.channelName)")
                                            .font(.system(size: 11.5, weight: .semibold))
                                            .foregroundColor(RCTheme.cyan)
                                        if !item.preview.isEmpty {
                                            Text(item.preview)
                                                .font(.system(size: 13))
                                                .foregroundColor(RCTheme.textSecondary)
                                                .lineLimit(2)
                                        }
                                    }
                                }
                                .padding(12)
                                .background(item.isRead ? RCTheme.bgSecondary : RCTheme.bgSurface)
                                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                                .padding(.horizontal, 14)
                            }
                        }
                    }

                    if store.friendsState.incoming.isEmpty && store.notifications.isEmpty {
                        VStack(spacing: 12) {
                            Image("MascotNotification")
                                .resizable()
                                .scaledToFit()
                                .frame(width: 68, height: 68)
                            Text("Tudo tranquilo por aqui")
                                .font(.headline)
                            Text("Quando marcarem você ou enviarem pedidos de amizade, aparece tudo aqui.")
                                .font(.subheadline)
                                .foregroundColor(RCTheme.textMuted)
                                .multilineTextAlignment(.center)
                                .padding(.horizontal, 28)
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.top, 60)
                    }
                }
                .padding(.bottom, 24)
            }
        }
        .background(RCTheme.bgPrimary)
    }

    private func jumpToMention(_ item: MentionNotification) {
        if let idx = store.notifications.firstIndex(where: { $0.id == item.id }) {
            store.notifications[idx].isRead = true
        }
        Task {
            await store.loadServerDetail(item.serverId, force: false)
            if let ch = store.serverDetails[item.serverId]?.channels.first(where: { $0.id == item.channelId }) {
                await store.openTextChannel(ch)
            }
        }
    }
}
