import SwiftUI
import PhotosUI

struct ChatView: View {
    @EnvironmentObject var store: AppStore

    let channel: Channel?
    let dmThread: DmThread?
    let onBack: () -> Void
    var onOpenMembers: (() -> Void)? = nil

    @State private var draft = ""
    @State private var replyTo: Message?
    @State private var editingMessage: Message?
    @State private var editDraft = ""
    @State private var sending = false
    @State private var showExpressions = false
    @State private var showSearch = false
    @State private var searchQuery = ""
    @State private var pickedPhoto: PhotosPickerItem?
    @State private var pendingImageData: Data?
    @State private var pendingImageName: String = "imagem.jpg"
    @State private var lightboxURL: String?
    @State private var isNearBottom = true
    @State private var isPinnedToBottom = true
    @State private var showScrolledUpBar = false
    @State private var hasSettledInitialScroll = false
    @State private var lastLoadedConvoKey = ""
    @State private var lastSeenLastMsgId = 0

    private var convoKey: String {
        "\(dmThread?.id ?? "")|\(channel?.id ?? "")|\(store.historyGeneration)"
    }

    private var isActiveChat: Bool {
        if let dm = dmThread { return store.activeDmThreadId == dm.id }
        guard let channel else { return false }
        return store.activeDmThreadId.isEmpty && store.selectedChannel?.id == channel.id
    }

    private var visibleMessages: [Message] {
        let q = searchQuery.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !q.isEmpty else { return store.messages }
        return store.messages.filter {
            $0.content.lowercased().contains(q) || $0.display_name.lowercased().contains(q)
        }
    }

    private var firstUnreadId: Int? {
        let readId = store.activeLastReadId
        guard readId > 0 else { return nil }
        let myId = store.user?.id ?? ""
        return visibleMessages.first(where: { $0.id > readId && $0.user_id != myId })?.id
    }

    private var unreadBelowCount: Int {
        let readId = store.activeLastReadId
        guard readId > 0 else { return 0 }
        let myId = store.user?.id ?? ""
        return visibleMessages.filter { $0.id > readId && $0.user_id != myId }.count
    }

    private var unreadBarLabel: String {
        if unreadBelowCount > 9 { return "9+ mensagens não lidas" }
        if unreadBelowCount == 1 { return "1 mensagem não lida" }
        if unreadBelowCount > 1 { return "\(unreadBelowCount) mensagens não lidas" }
        return "Mensagens antigas"
    }

    private var typingNames: [String] {
        if let dm = dmThread { return store.activeTypingNames(forDmId: dm.id) }
        if let ch = channel { return store.activeTypingNames(forChannelId: ch.id) }
        return []
    }

    private var mentionSuggestions: [(label: String, handle: String)] {
        guard let lastWord = draft.split(separator: " ", omittingEmptySubsequences: false).last,
              lastWord.hasPrefix("@") else { return [] }
        let q = String(lastWord.dropFirst()).lowercased()
        var out: [(String, String)] = []
        if dmThread == nil {
            if "everyone".contains(q) || q.isEmpty { out.append(("@everyone · todos", "@everyone")) }
            if "here".contains(q) || q.isEmpty { out.append(("@here · online", "@here")) }
            for m in (store.currentDetail?.members ?? []) {
                if q.isEmpty || m.username.lowercased().contains(q) || m.display_name.lowercased().contains(q) {
                    out.append(("\(m.display_name) (@\(m.username))", "@\(m.username)"))
                }
            }
        }
        return Array(out.prefix(6))
    }

    var body: some View {
        VStack(spacing: 0) {
            chatHeader

            if showSearch {
                HStack(spacing: 8) {
                    Image(systemName: "magnifyingglass").foregroundColor(RCTheme.textMuted)
                    TextField("Buscar nesta conversa…", text: $searchQuery)
                    if !searchQuery.isEmpty {
                        Button { searchQuery = "" } label: {
                            Image(systemName: "xmark.circle.fill").foregroundColor(RCTheme.textMuted)
                        }
                    }
                }
                .padding(.horizontal, 12)
                .frame(height: 36)
                .background(RCTheme.bgSurface)
                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
                .background(RCTheme.bgSecondary)
            }

            // Message List (Always opens at newest read state / bottom)
            GeometryReader { scrollGeo in
                ZStack(alignment: .bottom) {
                    ScrollViewReader { proxy in
                        ScrollView {
                            LazyVStack(alignment: .leading, spacing: store.display.gap) {
                                if store.hasMoreMessages {
                                    Button {
                                        Task { await store.loadOlderMessages() }
                                    } label: {
                                        HStack {
                                            if store.loadingOlderMessages { ProgressView().scaleEffect(0.8) }
                                            Text(store.loadingOlderMessages ? "Carregando…" : "Carregar mensagens anteriores")
                                                .font(.system(size: 12.5, weight: .semibold))
                                        }
                                        .frame(maxWidth: .infinity)
                                        .padding(.vertical, 10)
                                        .foregroundColor(RCTheme.cyan)
                                    }
                                } else {
                                    welcomeHeader
                                }

                                if store.loadingMessages && visibleMessages.isEmpty {
                                    ProgressView("Carregando histórico…")
                                        .frame(maxWidth: .infinity)
                                        .padding(.vertical, 40)
                                }

                                ForEach(Array(visibleMessages.enumerated()), id: \.element.id) { index, msg in
                                    let prev = index > 0 ? visibleMessages[index - 1] : nil
                                    let isFirstUnread = firstUnreadId == msg.id
                                    let grouped = !isFirstUnread && isGrouped(msg, previous: prev)

                                    if isFirstUnread {
                                        HStack(spacing: 8) {
                                            Rectangle()
                                                .fill(Color(red: 0xF2 / 255.0, green: 0x3F / 255.0, blue: 0x43 / 255.0))
                                                .frame(height: 1)
                                            Text("NOVAS MENSAGENS")
                                                .font(.system(size: 10, weight: .heavy))
                                                .foregroundColor(Color(red: 0xF2 / 255.0, green: 0x3F / 255.0, blue: 0x43 / 255.0))
                                                .tracking(0.6)
                                            Rectangle()
                                                .fill(Color(red: 0xF2 / 255.0, green: 0x3F / 255.0, blue: 0x43 / 255.0))
                                                .frame(height: 1)
                                        }
                                        .padding(.horizontal, 14)
                                        .padding(.vertical, 6)
                                        .id("UNREAD_DIVIDER")
                                    }

                                    MessageBubbleRow(
                                        message: msg,
                                        grouped: grouped,
                                        isMine: msg.user_id == store.user?.id,
                                        animateGifs: !store.options.economical,
                                        onReply: {
                                            Haptics.impact(.medium)
                                            replyTo = msg
                                        },
                                        onReact: { emoji in
                                            Task { await store.toggleReaction(messageId: msg.id, emoji: emoji) }
                                        },
                                        onEdit: {
                                            editingMessage = msg
                                            editDraft = msg.content
                                        },
                                        onDelete: {
                                            Task { await store.deleteMessage(id: msg.id) }
                                        },
                                        onOpenMedia: { url in
                                            lightboxURL = url
                                        }
                                    )
                                    .id(msg.id)
                                }

                                Color.clear
                                    .frame(height: 1)
                                    .id("BOTTOM_ANCHOR")
                                    .background(
                                        GeometryReader { anchorGeo in
                                            Color.clear.preference(
                                                key: ChatBottomMaxYKey.self,
                                                value: anchorGeo.frame(in: .named("chatScroll")).maxY
                                            )
                                        }
                                    )
                            }
                            .padding(.bottom, 8)
                        }
                        .coordinateSpace(name: "chatScroll")
                        .scrollDismissesKeyboard(.interactively)
                        .onPreferenceChange(ChatBottomMaxYKey.self) { maxY in
                            guard isActiveChat, !store.loadingMessages, lastLoadedConvoKey == convoKey,
                                  hasSettledInitialScroll, scrollGeo.size.height > 0 else { return }
                            let dist = maxY - scrollGeo.size.height
                            if dist <= 56 {
                                isNearBottom = true
                                isPinnedToBottom = true
                                if showScrolledUpBar {
                                    withAnimation(.easeOut(duration: 0.16)) {
                                        showScrolledUpBar = false
                                    }
                                }
                                markCurrentConversationRead()
                            } else if dist > 100 {
                                isNearBottom = false
                                isPinnedToBottom = false
                                if !showScrolledUpBar {
                                    withAnimation(.easeOut(duration: 0.16)) {
                                        showScrolledUpBar = true
                                    }
                                }
                            }
                        }
                        .onAppear {
                            if lastLoadedConvoKey != convoKey {
                                resetScrollStateForConvoSwitch()
                            }
                            attemptInitialScroll(proxy: proxy)
                        }
                        .onChange(of: store.loadingMessages) { loading in
                            if !loading {
                                attemptInitialScroll(proxy: proxy)
                            }
                        }
                        .onChange(of: store.messages.last?.id) { newLastId in
                            guard let newLastId, isActiveChat, !store.loadingMessages,
                                  lastLoadedConvoKey == convoKey else { return }
                            if !hasSettledInitialScroll {
                                attemptInitialScroll(proxy: proxy)
                                lastSeenLastMsgId = newLastId
                                return
                            }
                            guard newLastId > lastSeenLastMsgId else {
                                lastSeenLastMsgId = newLastId
                                return
                            }
                            lastSeenLastMsgId = newLastId
                            let isMine = store.messages.last?.user_id == store.user?.id
                            if isPinnedToBottom || isNearBottom || isMine {
                                isPinnedToBottom = true
                                isNearBottom = true
                                showScrolledUpBar = false
                                scrollToBottom(proxy: proxy, animated: true)
                                let generation = store.historyGeneration
                                DispatchQueue.main.asyncAfter(deadline: .now() + 0.14) {
                                    if isActiveChat && generation == store.historyGeneration && isPinnedToBottom {
                                        scrollToBottom(proxy: proxy, animated: false)
                                    }
                                }
                                markCurrentConversationRead()
                            } else {
                                withAnimation(.easeOut(duration: 0.16)) {
                                    showScrolledUpBar = true
                                }
                            }
                        }
                        .onChange(of: convoKey) { _ in
                            StickerPlayback.audible?.silence()
                            resetScrollStateForConvoSwitch()
                            attemptInitialScroll(proxy: proxy)
                        }

                        if showScrolledUpBar || unreadBelowCount > 0 {
                            Button {
                                hasSettledInitialScroll = true
                                isPinnedToBottom = true
                                isNearBottom = true
                                withAnimation(.easeOut(duration: 0.15)) {
                                    showScrolledUpBar = false
                                }
                                scrollToBottom(proxy: proxy, animated: true)
                                let generation = store.historyGeneration
                                DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) {
                                    if isActiveChat && generation == store.historyGeneration && isPinnedToBottom {
                                        scrollToBottom(proxy: proxy, animated: false)
                                    }
                                }
                                markCurrentConversationRead()
                            } label: {
                                HStack(spacing: 10) {
                                    Text(unreadBarLabel)
                                        .font(.system(size: 12.5, weight: .bold))
                                        .lineLimit(1)
                                    Spacer()
                                    HStack(spacing: 4) {
                                        Text(unreadBelowCount > 0 ? "Ir para as mais recentes" : "Ir para o final")
                                            .font(.system(size: 12, weight: .semibold))
                                        Image(systemName: "arrow.down")
                                            .font(.system(size: 11.5, weight: .bold))
                                    }
                                    .opacity(0.95)
                                }
                                .padding(.horizontal, 14)
                                .padding(.vertical, 9)
                                .frame(maxWidth: .infinity)
                                .background(
                                    unreadBelowCount > 0
                                        ? Color(red: 0xE2 / 255.0, green: 0x57 / 255.0, blue: 0x5D / 255.0)
                                        : RCTheme.bgElevated
                                )
                                .foregroundColor(unreadBelowCount > 0 ? .white : RCTheme.textPrimary)
                                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                                .overlay(
                                    RoundedRectangle(cornerRadius: 8, style: .continuous)
                                        .stroke(
                                            unreadBelowCount > 0 ? Color.white.opacity(0.14) : RCTheme.hairline,
                                            lineWidth: 1
                                        )
                                )
                                .shadow(color: .black.opacity(0.32), radius: 8, y: 3)
                            }
                            .padding(.horizontal, 10)
                            .padding(.bottom, 6)
                            .transition(.move(edge: .bottom).combined(with: .opacity))
                        }
                    }
                }
            }

            if !typingNames.isEmpty {
                Text("\(typingNames.joined(separator: ", ")) digitando…")
                    .font(.system(size: 11.5, weight: .medium))
                    .foregroundColor(RCTheme.textMuted)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 14)
                    .padding(.bottom, 4)
            }

            if !mentionSuggestions.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(mentionSuggestions, id: \.handle) { item in
                            Button {
                                applyMention(item.handle)
                            } label: {
                                Text(item.label)
                                    .font(.system(size: 12.5, weight: .semibold))
                                    .padding(.horizontal, 10)
                                    .padding(.vertical, 6)
                                    .background(RCTheme.bgElevated)
                                    .foregroundColor(RCTheme.cyan)
                                    .clipShape(Capsule())
                            }
                        }
                    }
                    .padding(.horizontal, 12)
                    .padding(.vertical, 6)
                }
                .background(RCTheme.bgSecondary)
            }

            composerBar
        }
        .background(RCTheme.bgPrimary)
        .sheet(isPresented: $showExpressions) {
            ExpressionSheet(
                onSendText: { content in
                    Task { await store.sendMessage(text: content, replyToId: replyTo?.id); replyTo = nil }
                },
                onInsertEmoji: { token in
                    draft += (draft.isEmpty || draft.hasSuffix(" ") ? "" : " ") + token + " "
                }
            )
            .environmentObject(store)
            .presentationDetents([.medium, .large])
        }
        .sheet(item: Binding(
            get: { editingMessage },
            set: { editingMessage = $0 }
        )) { msg in
            NavigationStack {
                Form {
                    Section("Editar mensagem") {
                        TextField("Conteúdo", text: $editDraft, axis: .vertical)
                    }
                }
                .navigationTitle("Editar")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Cancelar") { editingMessage = nil }
                    }
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Salvar") {
                            let text = editDraft
                            let id = msg.id
                            editingMessage = nil
                            Task { await store.editMessage(id: id, newContent: text) }
                        }
                    }
                }
            }
            .presentationDetents([.medium])
        }
        .fullScreenCover(item: Binding(
            get: { lightboxURL.map { LightboxTarget(url: $0) } },
            set: { lightboxURL = $0?.url }
        )) { target in
            MediaLightboxView(urlString: target.url)
        }
        .onChange(of: pickedPhoto) { item in
            guard let item else { return }
            Task {
                if let data = try? await item.loadTransferable(type: Data.self) {
                    let isGif = data.prefix(4).elementsEqual([0x47, 0x49, 0x46, 0x38])
                    pendingImageName = isGif ? "midia.gif" : "imagem.jpg"
                    pendingImageData = data
                }
                pickedPhoto = nil
            }
        }
    }

    private var chatHeader: some View {
        HStack(spacing: 10) {
            Button(action: onBack) {
                Image(systemName: "chevron.left")
                    .font(.system(size: 18, weight: .bold))
                    .foregroundColor(RCTheme.textPrimary)
                    .frame(width: 34, height: 34)
            }

            if let dm = dmThread {
                AvatarView(avatar: dm.peer.avatar, name: dm.peer.display_name, size: 30, online: dm.peer.online ?? false, animateGif: false)
                VStack(alignment: .leading, spacing: 1) {
                    Text(dm.peer.display_name)
                        .font(.system(size: 16, weight: .bold))
                        .foregroundColor(RCTheme.textPrimary)
                    Text(dm.peer.custom_status?.isEmpty == false ? dm.peer.custom_status! : "@\(dm.peer.username)")
                        .font(.system(size: 11))
                        .foregroundColor(RCTheme.textMuted)
                }
            } else if let ch = channel {
                Image(systemName: "number")
                    .font(.system(size: 17, weight: .bold))
                    .foregroundColor(RCTheme.textMuted)
                VStack(alignment: .leading, spacing: 1) {
                    Text(ch.name)
                        .font(.system(size: 16, weight: .bold))
                        .foregroundColor(RCTheme.textPrimary)
                    if let srvName = store.currentDetail?.server.name {
                        Text(srvName)
                            .font(.system(size: 11))
                            .foregroundColor(RCTheme.textMuted)
                    }
                }
            }

            Spacer()

            Button {
                withAnimation(.easeInOut(duration: 0.15)) {
                    showSearch.toggle()
                    if !showSearch { searchQuery = "" }
                }
            } label: {
                Image(systemName: "magnifyingglass")
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundColor(showSearch ? RCTheme.cyan : RCTheme.textSecondary)
                    .frame(width: 34, height: 34)
            }

            if let onOpenMembers {
                Button(action: onOpenMembers) {
                    Image(systemName: "person.2.fill")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundColor(RCTheme.textSecondary)
                        .frame(width: 34, height: 34)
                }
            }
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 8)
        .background(RCTheme.bgSecondary)
        .overlay(alignment: .bottom) {
            Rectangle().fill(RCTheme.hairline).frame(height: 0.7)
        }
    }

    private var welcomeHeader: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let dm = dmThread {
                AvatarView(avatar: dm.peer.avatar, name: dm.peer.display_name, size: 64, online: dm.peer.online ?? false, animateGif: !store.options.economical)
                Text(dm.peer.display_name)
                    .font(.title2.bold())
                Text("Início da sua conversa com @\(dm.peer.username).")
                    .font(.subheadline)
                    .foregroundColor(RCTheme.textSecondary)
            } else if let ch = channel {
                Image("MascotChat")
                    .resizable()
                    .scaledToFit()
                    .frame(width: 52, height: 52)
                Text("Bem-vindo(a) a #\(ch.name)!")
                    .font(.title3.bold())
                Text("Este é o começo do canal #\(ch.name).")
                    .font(.subheadline)
                    .foregroundColor(RCTheme.textSecondary)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
    }

    private var composerBar: some View {
        VStack(spacing: 6) {
            if let replyTo {
                HStack {
                    Text("Respondendo a ")
                        .foregroundColor(RCTheme.textMuted)
                    + Text(replyTo.display_name)
                        .bold()
                        .foregroundColor(RCTheme.cyan)
                    Spacer()
                    Button { self.replyTo = nil } label: {
                        Image(systemName: "xmark.circle.fill")
                            .foregroundColor(RCTheme.textMuted)
                    }
                }
                .font(.caption)
                .padding(.horizontal, 14)
                .padding(.top, 6)
            }

            if let data = pendingImageData, let uiImg = UIImage(data: data) {
                HStack(spacing: 10) {
                    Image(uiImage: uiImg)
                        .resizable()
                        .scaledToFill()
                        .frame(width: 54, height: 54)
                        .clipShape(RoundedRectangle(cornerRadius: 8))
                    Text(pendingImageName)
                        .font(.caption.bold())
                        .foregroundColor(RCTheme.textSecondary)
                    Spacer()
                    Button { pendingImageData = nil } label: {
                        Image(systemName: "trash.fill")
                            .foregroundColor(RCTheme.danger)
                    }
                }
                .padding(.horizontal, 14)
                .padding(.top, 6)
            }

            HStack(alignment: .bottom, spacing: 8) {
                PhotosPicker(selection: $pickedPhoto, matching: .any(of: [.images, .videos])) {
                    Image(systemName: "plus.circle.fill")
                        .font(.system(size: 26))
                        .foregroundColor(RCTheme.textSecondary)
                }
                .padding(.bottom, 5)

                HStack(alignment: .bottom, spacing: 6) {
                    TextField(
                        dmThread != nil ? "Conversar em @\(dmThread!.peer.display_name)" : "Conversar em #\(channel?.name ?? "chat")",
                        text: $draft,
                        axis: .vertical
                    )
                    .lineLimit(1...5)
                    .font(.system(size: 15))
                    .foregroundColor(RCTheme.textPrimary)
                    .onChange(of: draft) { newVal in
                        if !newVal.isEmpty { store.sendTypingSignal() }
                    }

                    Button {
                        showExpressions = true
                    } label: {
                        Image(systemName: "face.smiling.fill")
                            .font(.system(size: 21))
                            .foregroundColor(RCTheme.textSecondary)
                    }
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
                .background(RCTheme.bgSurface)
                .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))

                let canSend = !draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || pendingImageData != nil
                if canSend {
                    Button {
                        Task { await submitComposer() }
                    } label: {
                        Image(systemName: "arrow.up.circle.fill")
                            .font(.system(size: 32))
                            .foregroundColor(RCTheme.cyan)
                    }
                    .disabled(sending)
                }
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 8)
        }
        .background(RCTheme.bgSecondary)
        .overlay(alignment: .top) {
            Rectangle().fill(RCTheme.hairline).frame(height: 0.7)
        }
    }

    private func submitComposer() async {
        guard !sending else { return }
        sending = true
        defer { sending = false }
        let caption = draft
        let replyId = replyTo?.id
        if let data = pendingImageData {
            pendingImageData = nil
            draft = ""
            replyTo = nil
            await store.sendAttachment(data: data, fileName: pendingImageName, caption: caption, replyToId: replyId)
        } else {
            draft = ""
            replyTo = nil
            await store.sendMessage(text: caption, replyToId: replyId)
        }
    }

    private func applyMention(_ handle: String) {
        var parts = draft.split(separator: " ", omittingEmptySubsequences: false).map(String.init)
        if !parts.isEmpty {
            parts[parts.count - 1] = handle
            draft = parts.joined(separator: " ") + " "
        }
    }

    private func isGrouped(_ msg: Message, previous: Message?) -> Bool {
        guard let previous, msg.reply_to == nil else { return false }
        return previous.user_id == msg.user_id && (msg.created_at - previous.created_at) < 5 * 60 * 1000
    }

    private func resetScrollStateForConvoSwitch() {
        lastLoadedConvoKey = convoKey
        hasSettledInitialScroll = false
        isNearBottom = true
        isPinnedToBottom = true
        showScrolledUpBar = false
        lastSeenLastMsgId = 0
    }

    private func markCurrentConversationRead() {
        guard isActiveChat, !store.loadingMessages, lastLoadedConvoKey == convoKey,
              let latestId = store.messages.last?.id, latestId > 0 else { return }
        if let dm = dmThread {
            store.markConversationRead(isDm: true, id: dm.id, maxId: latestId)
        } else if let ch = channel {
            store.markConversationRead(isDm: false, id: ch.id, maxId: latestId)
        }
    }

    private func attemptInitialScroll(proxy: ScrollViewProxy) {
        guard isActiveChat, lastLoadedConvoKey == convoKey,
              !hasSettledInitialScroll, !store.loadingMessages else { return }
        let generation = store.historyGeneration

        lastSeenLastMsgId = store.messages.last?.id ?? 0

        guard !store.messages.isEmpty else {
            hasSettledInitialScroll = true
            return
        }

        if firstUnreadId != nil, unreadBelowCount > 4 {
            isPinnedToBottom = false
            isNearBottom = false
            showScrolledUpBar = true
            DispatchQueue.main.async {
                guard isActiveChat, generation == store.historyGeneration, !isPinnedToBottom else { return }
                proxy.scrollTo("UNREAD_DIVIDER", anchor: .top)
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.14) {
                    guard isActiveChat, generation == store.historyGeneration, !isPinnedToBottom else { return }
                    proxy.scrollTo("UNREAD_DIVIDER", anchor: .top)
                    hasSettledInitialScroll = true
                }
            }
        } else {
            isPinnedToBottom = true
            isNearBottom = true
            showScrolledUpBar = false
            DispatchQueue.main.async {
                guard isActiveChat, generation == store.historyGeneration else { return }
                proxy.scrollTo("BOTTOM_ANCHOR", anchor: .bottom)
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.14) {
                    guard isActiveChat, generation == store.historyGeneration else { return }
                    if isPinnedToBottom {
                        proxy.scrollTo("BOTTOM_ANCHOR", anchor: .bottom)
                    }
                    hasSettledInitialScroll = true
                    markCurrentConversationRead()
                }
            }
        }
    }

    private func scrollToBottom(proxy: ScrollViewProxy, animated: Bool) {
        if animated {
            withAnimation(.easeOut(duration: 0.2)) {
                proxy.scrollTo("BOTTOM_ANCHOR", anchor: .bottom)
            }
        } else {
            proxy.scrollTo("BOTTOM_ANCHOR", anchor: .bottom)
        }
    }
}

private struct MessageBubbleRow: View {
    @EnvironmentObject var store: AppStore
    let message: Message
    let grouped: Bool
    let isMine: Bool
    let animateGifs: Bool
    let onReply: () -> Void
    let onReact: (String) -> Void
    let onEdit: () -> Void
    let onDelete: () -> Void
    let onOpenMedia: (String) -> Void

    @State private var swipeOffset: CGFloat = 0

    var body: some View {
        let formatted = MessageText(message.content, me: store.user, detail: message.thread_id == nil ? store.currentDetail : nil, isDM: message.thread_id != nil)
        let highlighted = formatted.mentioned && !isMine
        VStack(alignment: .leading, spacing: 4) {
            if let reply = message.reply_to {
                HStack(spacing: 5) {
                    Image(systemName: "arrowshape.turn.up.left.fill")
                        .font(.system(size: 10))
                    Text("@\(reply.display_name)")
                        .font(.system(size: 11.5, weight: .bold))
                        .foregroundColor(RCTheme.cyan)
                    Text(reply.content)
                        .font(.system(size: 11.5))
                        .foregroundColor(RCTheme.textMuted)
                        .lineLimit(1)
                }
                .padding(.leading, 54)
            }

            HStack(alignment: .top, spacing: 10) {
                if grouped {
                    Spacer().frame(width: 38)
                } else {
                    AvatarView(avatar: message.avatar, name: message.display_name, size: 38, animateGif: animateGifs)
                }

                VStack(alignment: .leading, spacing: 4) {
                    if !grouped {
                        HStack(spacing: 6) {
                            Text(message.display_name)
                                .font(.system(size: 14.5, weight: .bold))
                                .foregroundColor(RCTheme.textPrimary)
                            ServerTagPill(tag: message.server_tag)
                            Text(formatTime(message.created_at))
                                .font(.system(size: 11))
                                .foregroundColor(RCTheme.textMuted)
                            if message.edited_at != nil {
                                Text("(editada)")
                                    .font(.system(size: 10.5))
                                    .foregroundColor(RCTheme.textMuted)
                            }
                        }
                    }

                    messageContentView(formatted)

                    if let attId = message.attachment_id, let mime = message.attachment_mime {
                        let path = message.thread_id != nil ? "/api/dm/attachments/\(attId)" : "/api/attachments/\(attId)"
                        if mime.hasPrefix("image/") {
                            Button {
                                onOpenMedia(path)
                            } label: {
                                CachedAsyncImage(urlString: path, maxPixelSize: 640, animated: animateGifs, contentMode: .fit) {
                                    RoundedRectangle(cornerRadius: 10).fill(RCTheme.bgSurface).frame(width: 220, height: 150)
                                }
                                .frame(maxWidth: 250, maxHeight: 280)
                                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                            }
                        } else if mime.hasPrefix("video/"), let url = MediaCache.resolveURL(path) {
                            AttachmentPlayer(url: url)
                        } else {
                            HStack(spacing: 8) {
                                Image(systemName: "doc.fill").foregroundColor(RCTheme.cyan)
                                Text(message.attachment_name ?? "Arquivo")
                                    .font(.system(size: 13, weight: .medium))
                                    .foregroundColor(RCTheme.textPrimary)
                                    .lineLimit(1)
                            }
                            .padding(10)
                            .background(RCTheme.bgSurface)
                            .clipShape(RoundedRectangle(cornerRadius: 10))
                        }
                    }

                    if let reactions = message.reactions, !reactions.isEmpty {
                        HStack(spacing: 6) {
                            ForEach(reactions, id: \.emoji) { r in
                                Button {
                                    onReact(r.emoji)
                                } label: {
                                    HStack(spacing: 4) {
                                        Text(r.emoji.hasPrefix("ce:") ? "✨" : r.emoji)
                                        Text("\(r.count)")
                                            .font(.system(size: 11.5, weight: .bold))
                                    }
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 3)
                                    .background(RCTheme.bgElevated)
                                    .foregroundColor(RCTheme.textPrimary)
                                    .clipShape(Capsule())
                                }
                            }
                        }
                        .padding(.top, 2)
                    }
                }
                Spacer(minLength: 0)
            }
        }
        .padding(.horizontal, 12)
        .padding(.top, (grouped ? 2 : 10) * store.display.density)
        .padding(.bottom, store.display.cards ? 8 : 2)
        .background(highlighted ? RCTheme.cyan.opacity(0.13) : store.display.cards ? RCTheme.bgSurface : Color.clear)
        .overlay(alignment: .leading) { if highlighted { Rectangle().fill(RCTheme.cyan).frame(width: 3) } }
        .clipShape(RoundedRectangle(cornerRadius: store.display.cards ? store.display.radius : 0))
        .padding(.horizontal, store.display.cards ? 8 : 0)
        .offset(x: swipeOffset)
        .gesture(
            DragGesture(minimumDistance: 20)
                .onChanged { val in
                    if val.translation.width < 0 && abs(val.translation.width) > abs(val.translation.height) {
                        swipeOffset = max(-54, val.translation.width * 0.6)
                    }
                }
                .onEnded { _ in
                    if swipeOffset <= -36 {
                        onReply()
                    }
                    withAnimation(.spring(response: 0.25, dampingFraction: 0.8)) {
                        swipeOffset = 0
                    }
                }
        )
        .contextMenu {
            Button("Responder", systemImage: "arrowshape.turn.up.left") { onReply() }
            Button("❤️ Reagir") { onReact("❤️") }
            Button("😂 Reagir") { onReact("😂") }
            Button("🔥 Reagir") { onReact("🔥") }
            Button("Copiar texto", systemImage: "doc.on.doc") {
                UIPasteboard.general.string = message.content
            }
            if isMine {
                Button("Editar", systemImage: "pencil") { onEdit() }
                Button("Apagar", systemImage: "trash", role: .destructive) { onDelete() }
            }
        }
    }

    @ViewBuilder
    private func messageContentView(_ formatted: MessageText) -> some View {
        let trimmed = message.content.trimmingCharacters(in: .whitespacesAndNewlines)
        if let stickerId = parseStickerId(trimmed) {
            if trimmed.hasPrefix("[sticker-sound:") || store.expressions.stickers.contains(where: { $0.id == stickerId && $0.mime == "video/mp4" }) {
                SoundSticker(path: "/api/stickers/\(stickerId)")
                    .frame(width: 140, height: 140).id(stickerId)
            } else {
            CachedAsyncImage(urlString: "/api/stickers/\(stickerId)", maxPixelSize: 280, animated: animateGifs, contentMode: .fit) {
                RoundedRectangle(cornerRadius: 10).fill(RCTheme.bgSurface).frame(width: 130, height: 130)
            }
            .frame(width: 140, height: 140)
            }
        } else if isGifURL(trimmed) {
            Button {
                onOpenMedia(trimmed)
            } label: {
                CachedAsyncImage(urlString: trimmed, maxPixelSize: 520, animated: animateGifs, contentMode: .fit) {
                    RoundedRectangle(cornerRadius: 10).fill(RCTheme.bgSurface).frame(width: 220, height: 150)
                }
                .frame(maxWidth: 250, maxHeight: 260)
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            }
        } else if !trimmed.isEmpty {
            Text(formatted.value)
                .font(store.display.bodyFont)
                .foregroundColor(RCTheme.textPrimary)
                .tint(store.display.light ? Color(hex: "0061A8") : Color(hex: "44B9FF"))
                .textSelection(.enabled)
            ForEach(formatted.links.compactMap { ChatLink($0) }) { item in
                LinkCard(link: item)
            }
        }
    }

    private func parseStickerId(_ s: String) -> String? {
        let prefix = s.hasPrefix("[sticker-sound:") ? "[sticker-sound:" : "[sticker:"
        guard s.hasPrefix(prefix), s.hasSuffix("]") else { return nil }
        let inner = s.dropFirst(prefix.count).dropLast(1)
        let parts = inner.split(separator: ":", maxSplits: 1)
        guard let first = parts.first, UUID(uuidString: String(first)) != nil else { return nil }
        return String(first)
    }

    private func isGifURL(_ s: String) -> Bool {
        let lower = s.lowercased()
        guard lower.hasPrefix("http://") || lower.hasPrefix("https://") || lower.hasPrefix("/api/gifs/file/") else { return false }
        return lower.hasSuffix(".gif") || lower.contains("tenor.com") || lower.contains("giphy.com") || lower.contains("klipy.com") || lower.contains("/api/gifs/file/")
    }

    private static let timeFormatter: DateFormatter = {
        let f = DateFormatter()
        f.dateFormat = "HH:mm"
        return f
    }()

    private func formatTime(_ ms: Double) -> String {
        Self.timeFormatter.string(from: Date(timeIntervalSince1970: ms / 1000))
    }
}

private struct LightboxTarget: Identifiable {
    let id = UUID()
    let url: String
}

private struct MediaLightboxView: View {
    @Environment(\.dismiss) var dismiss
    let urlString: String

    var body: some View {
        ZStack(alignment: .topTrailing) {
            Color.black.ignoresSafeArea()
            CachedAsyncImage(urlString: urlString, maxPixelSize: 1600, animated: true, contentMode: .fit) {
                ProgressView().tint(.white)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .padding()

            Button {
                dismiss()
            } label: {
                Image(systemName: "xmark.circle.fill")
                    .font(.system(size: 30))
                    .foregroundColor(.white.opacity(0.85))
                    .padding(20)
            }
        }
    }
}

private struct ChatBottomMaxYKey: PreferenceKey {
    static var defaultValue: CGFloat = .infinity
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) {
        value = nextValue()
    }
}
