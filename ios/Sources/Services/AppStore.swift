import Foundation
import SwiftUI

@MainActor
final class AppStore: ObservableObject {
    // Auth & Session
    @Published var loadingSession = true
    @Published var user: User?
    @Published var realtimeConnected = false
    @Published var bannerNotice: String?
    @Published var bannerError: String?

    // Navigation (Discord Mobile layout)
    @Published var activeTab: MainTab = .servers
    @Published var showingChatInServersTab = false
    @Published var selectedServerId: String = ""
    @Published var selectedChannel: Channel?
    @Published var activeDmThreadId: String = ""

    // Community Data
    @Published var servers: [Community] = []
    @Published var serverDetails: [String: ServerDetail] = [:]
    @Published var voices: [Voice] = []
    @Published var friendsState: FriendsState = .empty
    @Published var dmThreads: [DmThread] = []
    @Published var expressions: ExpressionsState = .empty

    // Active Chat
    @Published var messages: [Message] = []
    @Published var hasMoreMessages = false
    @Published var loadingMessages = false
    @Published var loadingOlderMessages = false
    @Published private(set) var historyGeneration = UUID()
    @Published var typingUsersByChannel: [String: [String: (name: String, until: Date)]] = [:]
    @Published var typingUsersByDm: [String: [String: (name: String, until: Date)]] = [:]

    // Unreads & Notifications
    @Published var unreadChannels: [String: Int] = [:]
    @Published var unreadDms: [String: Int] = [:]
    @Published var activeLastReadId: Int = 0
    @Published var notifications: [MentionNotification] = []

    // Active Call
    @Published var activeCall: ActiveCallSession?
    @Published var callSheetExpanded = false
    @Published var callReactionEmoji: String?
    @Published var soundboardBanner: String?

    // Performance & Voice Preferences
    @Published var display = RCTheme.display {
        didSet {
            RCTheme.display = display
            UserDefaults.standard.set(try? JSONEncoder().encode(display), forKey: "rc_display")
        }
    }
    @Published var options = RCTheme.options {
        didSet {
            RCTheme.options = options
            UserDefaults.standard.set(try? JSONEncoder().encode(options), forKey: "rc_options")
            if options.cacheMB != oldValue.cacheMB { MediaCache.shared.applyLimit(options.cacheMB * 1024 * 1024) }
            if options.messageLimit != oldValue.messageLimit { trimActiveMessages() }
            voiceManager.applyPreferences(voicePrefs, options)
        }
    }
    @Published var perfPreset: IOSPerfPreset {
        didSet {
            UserDefaults.standard.set(perfPreset.rawValue, forKey: "rc_ios_perf_preset")
            options.messageLimit = perfPreset.messageLimit
            options.cacheMB = perfPreset.maxImageCacheBytes / 1048576
            options.previews = perfPreset.autoEmbeds
            options.economical = !perfPreset.animateGifs
            options.animate = perfPreset != .ultraLight
            options.effects = perfPreset.glassEffects
            trimActiveMessages()
        }
    }
    @Published var voicePrefs = IOSVoicePrefs() {
        didSet {
            voiceManager.applyPreferences(voicePrefs, options)
            if let encoded = try? JSONEncoder().encode(voicePrefs) {
                UserDefaults.standard.set(encoded, forKey: "rc_ios_voice_prefs")
            }
        }
    }

    let voiceManager = VoiceManager()
    private let socket = RealtimeSocket()
    private var lastPrefetchAt: [String: Date] = [:]
    private var typingPruneTimer: Timer?
    private var lastTypingSent: Date = .distantPast
    private var callJoinGeneration: Int = 0

    init() {
        let savedPerf = UserDefaults.standard.string(forKey: "rc_ios_perf_preset")
        let initialPerf = IOSPerfPreset(rawValue: savedPerf ?? "") ?? .balanced
        self.perfPreset = initialPerf
        if UserDefaults.standard.data(forKey: "rc_options") == nil {
            var initial = LocalOptions()
            initial.messageLimit = initialPerf.messageLimit
            initial.cacheMB = initialPerf.maxImageCacheBytes / 1048576
            initial.previews = initialPerf.autoEmbeds
            initial.economical = !initialPerf.animateGifs
            initial.effects = initialPerf.glassEffects
            self.options = initial
            RCTheme.options = initial
        }
        MediaCache.shared.applyLimit(RCTheme.options.cacheMB * 1048576)

        if let rawVoice = UserDefaults.standard.data(forKey: "rc_ios_voice_prefs"),
           let decoded = try? JSONDecoder().decode(IOSVoicePrefs.self, from: rawVoice) {
            self.voicePrefs = decoded
        } else {
            self.voicePrefs = IOSVoicePrefs()
        }

        socket.onConnectionStateChange = { [weak self] connected in
            self?.realtimeConnected = connected
        }
        socket.onEvent = { [weak self] event in
            self?.handleSocketEvent(event)
        }
        voiceManager.onStatePublish = { [weak self] mic, cam, screen, deafened, speaking in
            self?.publishVoiceState(mic: mic, cam: cam, screen: screen, deafened: deafened, speaking: speaking)
        }

        startTypingPruneTimer()
        Task {
            await bootstrapSession()
        }
    }

    // MARK: - Computed Helpers

    var currentDetail: ServerDetail? {
        serverDetails[selectedServerId]
    }

    var currentDmThread: DmThread? {
        dmThreads.first { $0.id == activeDmThreadId }
    }

    var unreadNotificationsCount: Int {
        notifications.filter { !$0.isRead }.count + friendsState.incoming.count
    }

    var totalUnreadDmsCount: Int {
        unreadDms.values.reduce(0, +)
    }

    var callPeers: [Voice] {
        guard let call = activeCall else { return [] }
        return voices
            .filter { $0.channelId == call.channelId }
            .sorted { a, b in
                if a.screen != b.screen { return a.screen && !b.screen }
                return a.name.localizedCaseInsensitiveCompare(b.name) == .orderedAscending
            }
    }

    func activeTypingNames(forChannelId channelId: String) -> [String] {
        let now = Date()
        return (typingUsersByChannel[channelId] ?? [:]).values
            .filter { $0.until > now }
            .map { $0.name }
    }

    func activeTypingNames(forDmId dmId: String) -> [String] {
        let now = Date()
        return (typingUsersByDm[dmId] ?? [:]).values
            .filter { $0.until > now }
            .map { $0.name }
    }

    // MARK: - Session & Auth

    func bootstrapSession() async {
        loadingSession = true
        defer { loadingSession = false }
        struct MeResponse: Decodable { let user: User }
        do {
            let res: MeResponse = try await APIClient.shared.request("/auth/me")
            self.user = res.user
            await afterAuthenticated()
        } catch {
            self.user = nil
        }
    }

    func login(identifier: String, password: String) async throws {
        struct Body: Encodable { let identifier: String; let password: String }
        struct Res: Decodable { let user: User }
        let res: Res = try await APIClient.shared.request("/auth/login", method: "POST", body: Body(identifier: identifier, password: password))
        self.user = res.user
        Haptics.success()
        await afterAuthenticated()
    }

    func register(username: String, email: String, displayName: String, password: String) async throws {
        struct Body: Encodable { let username: String; let email: String; let display_name: String; let password: String }
        struct Res: Decodable { let user: User }
        let res: Res = try await APIClient.shared.request("/auth/register", method: "POST", body: Body(username: username, email: email, display_name: displayName, password: password))
        self.user = res.user
        Haptics.success()
        await afterAuthenticated()
    }

    func startGoogleOAuth() async throws -> (id: String, secret: String, authUrl: URL) {
        struct Res: Decodable { let id: String; let secret: String; let authUrl: String }
        let res: Res = try await APIClient.shared.request("/auth/google/desktop-init", method: "POST", body: EmptyEncodable())
        guard let url = URL(string: res.authUrl) else {
            throw APIError(status: 400, message: "URL do Google inválida.")
        }
        return (res.id, res.secret, url)
    }

    func completeGoogleOAuth(id: String, secret: String) async throws -> Bool {
        struct Body: Encodable { let id: String; let secret: String }
        struct Res: Decodable { let status: String; let user: User? }
        let res: Res = try await APIClient.shared.request("/auth/google/desktop-exchange", method: "POST", body: Body(id: id, secret: secret))
        if res.status == "ready", let u = res.user {
            self.user = u
            Haptics.success()
            await afterAuthenticated()
            return true
        }
        return false
    }

    func logout() async {
        try? await APIClient.shared.requestEmpty("/auth/logout", method: "POST", body: EmptyEncodable())
        await leaveVoice()
        socket.disconnect()
        user = nil
        servers = []
        serverDetails = [:]
        voices = []
        dmThreads = []
        friendsState = .empty
        historyGeneration = UUID()
        loadingMessages = false
        loadingOlderMessages = false
        messages = []
        notifications = []
        unreadChannels = [:]
        unreadDms = [:]
        activeLastReadId = 0
        selectedServerId = ""
        selectedChannel = nil
        activeDmThreadId = ""
        showingChatInServersTab = false
    }

    private func afterAuthenticated() async {
        socket.connect()
        await loadAllInitialData()
    }

    func loadAllInitialData() async {
        async let sTask: () = refreshServers()
        async let fTask: () = refreshFriends()
        async let dTask: () = refreshDms()
        async let eTask: () = refreshExpressions()
        _ = await (sTask, fTask, dTask, eTask)

        if selectedServerId.isEmpty, let first = servers.first {
            await selectServer(first.id, autoOpenFirstChannel: false)
        }
        // Lightweight prefetch of top 5 servers to populate voice counts
        for srv in servers.prefix(5) where srv.id != selectedServerId {
            Task { await loadServerDetail(srv.id, force: false) }
        }
    }

    func refreshServers() async {
        struct Res: Decodable { let servers: [Community] }
        if let res: Res = try? await APIClient.shared.request("/servers") {
            self.servers = res.servers
        }
    }

    func refreshFriends() async {
        if let state: FriendsState = try? await APIClient.shared.request("/friends") {
            self.friendsState = state
        }
    }

    func refreshDms() async {
        struct Res: Decodable { let threads: [DmThread] }
        if let res: Res = try? await APIClient.shared.request("/dms") {
            self.dmThreads = res.threads
        }
    }

    func refreshExpressions() async {
        if let res: ExpressionsState = try? await APIClient.shared.request("/expressions") {
            self.expressions = res
        }
    }

    // MARK: - Servers & Channels

    func selectServer(_ id: String, autoOpenFirstChannel: Bool = false) async {
        selectedServerId = id
        activeDmThreadId = ""
        await loadServerDetail(id, force: false)
        if autoOpenFirstChannel, let firstText = serverDetails[id]?.channels.first(where: { !$0.isVoice }) {
            await openTextChannel(firstText)
        }
    }

    func loadServerDetail(_ id: String, force: Bool) async {
        guard !id.isEmpty else { return }
        if !force, let last = lastPrefetchAt[id], Date().timeIntervalSince(last) < 40, serverDetails[id] != nil {
            return
        }
        lastPrefetchAt[id] = Date()
        do {
            let detail: ServerDetail = try await APIClient.shared.request("/servers/\(id)")
            serverDetails[id] = detail
            voices = voices.filter { $0.serverId != id } + detail.voices
            if let ch = selectedChannel, ch.server_id == id,
               let updated = detail.channels.first(where: { $0.id == ch.id }) {
                selectedChannel = updated
            }
        } catch {
            // Keep existing cached detail if network blips
        }
    }

    func openTextChannel(_ channel: Channel) async {
        guard !channel.isVoice else {
            await joinVoice(channel: channel)
            return
        }
        selectedServerId = channel.server_id
        selectedChannel = channel
        activeDmThreadId = ""
        unreadChannels[channel.id] = nil
        activeLastReadId = getStoredReadId(isDm: false, id: channel.id)
        activeTab = .servers
        showingChatInServersTab = true
        await loadHistory(isDm: false, id: channel.id)
    }

    func openDmThread(_ thread: DmThread) async {
        activeDmThreadId = thread.id
        selectedChannel = nil
        unreadDms[thread.id] = nil
        activeLastReadId = getStoredReadId(isDm: true, id: thread.id)
        await loadHistory(isDm: true, id: thread.id)
    }

    func openOrCreateDm(userId: String) async {
        struct Body: Encodable { let userId: String }
        struct Res: Decodable { let thread: DmThread }
        do {
            let res: Res = try await APIClient.shared.request("/dms", method: "POST", body: Body(userId: userId))
            await refreshDms()
            activeTab = .messages
            await openDmThread(res.thread)
        } catch {
            showError(error.localizedDescription)
        }
    }

    func createServer(name: String) async {
        struct Body: Encodable { let name: String }
        struct Res: Decodable { let server: Community }
        do {
            let res: Res = try await APIClient.shared.request("/servers", method: "POST", body: Body(name: name))
            await refreshServers()
            await selectServer(res.server.id)
            Haptics.success()
        } catch {
            showError(error.localizedDescription)
        }
    }

    func createChannel(serverId: String, name: String, type: String, categoryId: String? = nil) async {
        struct Body: Encodable { let name: String; let type: String; let category_id: String? }
        do {
            try await APIClient.shared.requestEmpty("/servers/\(serverId)/channels", method: "POST", body: Body(name: name, type: type, category_id: categoryId))
            await loadServerDetail(serverId, force: true)
            Haptics.success()
        } catch {
            showError(error.localizedDescription)
        }
    }

    func createInvite(serverId: String) async -> String? {
        struct Res: Decodable { let code: String }
        do {
            let res: Res = try await APIClient.shared.request("/servers/\(serverId)/invites", method: "POST", body: EmptyEncodable())
            return "\(AppConstants.baseURLString)/invite/\(res.code)"
        } catch {
            showError(error.localizedDescription)
            return nil
        }
    }

    func acceptInvite(codeOrURL: String) async {
        let clean = codeOrURL
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .split(separator: "/")
            .last
            .map(String.init) ?? ""
        guard !clean.isEmpty else { return }
        struct Res: Decodable { let serverId: String }
        do {
            let res: Res = try await APIClient.shared.request("/invites/\(clean.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? clean)/accept", method: "POST", body: EmptyEncodable())
            await refreshServers()
            await selectServer(res.serverId)
            Haptics.success()
            showNotice("Você entrou no servidor!")
        } catch {
            showError(error.localizedDescription)
        }
    }

    // MARK: - Read State Persistence

    private func readMapStorageKey() -> String? {
        guard let uid = user?.id, !uid.isEmpty else { return nil }
        return "rc_ios_read_map_\(uid)"
    }

    private func readTargetKey(isDm: Bool, id: String) -> String {
        "\(isDm ? "dm" : "ch"):\(id)"
    }

    private func loadReadMap() -> [String: Int] {
        guard let key = readMapStorageKey(),
              let dict = UserDefaults.standard.dictionary(forKey: key) as? [String: Int] else { return [:] }
        return dict
    }

    private func saveReadMap(_ map: [String: Int]) {
        guard let key = readMapStorageKey() else { return }
        UserDefaults.standard.set(map, forKey: key)
    }

    func getStoredReadId(isDm: Bool, id: String) -> Int {
        loadReadMap()[readTargetKey(isDm: isDm, id: id)] ?? 0
    }

    func markConversationRead(isDm: Bool, id: String, maxId: Int) {
        guard !id.isEmpty, maxId > 0 else { return }
        var map = loadReadMap()
        let key = readTargetKey(isDm: isDm, id: id)
        let current = map[key] ?? 0
        if maxId > current {
            map[key] = maxId
            saveReadMap(map)
        }
        let isCurrent = isDm ? (activeDmThreadId == id) : (activeDmThreadId.isEmpty && selectedChannel?.id == id)
        if isCurrent, maxId > activeLastReadId {
            activeLastReadId = maxId
        }
        if isDm {
            unreadDms[id] = nil
        } else {
            unreadChannels[id] = nil
        }
    }

    // MARK: - Messages & Attachments

    private func isActiveChat(isDm: Bool, id: String) -> Bool {
        isDm ? activeDmThreadId == id : (activeDmThreadId.isEmpty && selectedChannel?.id == id)
    }

    private func loadHistory(isDm: Bool, id: String) async {
        let generation = UUID()
        historyGeneration = generation
        loadingMessages = true
        loadingOlderMessages = false
        messages = []
        hasMoreMessages = false
        defer { if historyGeneration == generation { loadingMessages = false } }
        struct Res: Decodable { let messages: [Message]; let hasMore: Bool }
        let endpoint = isDm ? "/dms/\(id)/messages" : "/channels/\(id)/messages"
        do {
            let res: Res = try await APIClient.shared.request(endpoint)
            guard generation == historyGeneration, isActiveChat(isDm: isDm, id: id) else { return }
            // Keep live arrivals received while this page was in flight.
            let merged = Dictionary(grouping: messages + res.messages, by: { $0.id })
            messages = merged.values.compactMap { $0.first }.sorted { $0.id < $1.id }
            activeLastReadId = getStoredReadId(isDm: isDm, id: id)
            hasMoreMessages = res.hasMore
            trimActiveMessages()
        } catch {
            if generation == historyGeneration { showError(error.localizedDescription) }
        }
    }

    func loadOlderMessages() async {
        guard hasMoreMessages, !loadingOlderMessages, let oldestId = messages.first?.id else { return }
        let generation = historyGeneration
        loadingOlderMessages = true
        defer { if generation == historyGeneration { loadingOlderMessages = false } }
        struct Res: Decodable { let messages: [Message]; let hasMore: Bool }
        let isDm = !activeDmThreadId.isEmpty
        let targetId = isDm ? activeDmThreadId : (selectedChannel?.id ?? "")
        guard !targetId.isEmpty else { return }
        let endpoint = isDm ? "/dms/\(targetId)/messages?before=\(oldestId)" : "/channels/\(targetId)/messages?before=\(oldestId)"
        do {
            let res: Res = try await APIClient.shared.request(endpoint)
            guard generation == historyGeneration, isActiveChat(isDm: isDm, id: targetId) else { return }
            let merged = Dictionary(grouping: res.messages + messages, by: { $0.id }).compactMap { $0.value.first }.sorted { $0.id < $1.id }
            messages = merged
            hasMoreMessages = res.hasMore
        } catch {
            showError(error.localizedDescription)
        }
    }

    func sendMessage(text: String, replyToId: Int? = nil) async {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        let isDm = !activeDmThreadId.isEmpty
        let targetId = isDm ? activeDmThreadId : (selectedChannel?.id ?? "")
        guard !targetId.isEmpty else { return }

        struct Body: Encodable { let content: String; let reply_to_id: Int? }
        struct Res: Decodable { let message: Message }
        let endpoint = isDm ? "/dms/\(targetId)/messages" : "/channels/\(targetId)/messages"
        do {
            let res: Res = try await APIClient.shared.request(endpoint, method: "POST", body: Body(content: trimmed, reply_to_id: replyToId))
            if isActiveChat(isDm: isDm, id: targetId) { appendOrReplaceMessage(res.message) }
            markConversationRead(isDm: isDm, id: targetId, maxId: res.message.id)
        } catch {
            showError(error.localizedDescription)
        }
    }

    func sendAttachment(data: Data, fileName: String, caption: String = "", replyToId: Int? = nil) async {
        let isDm = !activeDmThreadId.isEmpty
        let targetId = isDm ? activeDmThreadId : (selectedChannel?.id ?? "")
        guard !targetId.isEmpty else { return }

        var comps = URLComponents()
        var items = [
            URLQueryItem(name: "name", value: fileName),
            URLQueryItem(name: "caption", value: caption),
        ]
        if let replyToId {
            items.append(URLQueryItem(name: "reply_to_id", value: String(replyToId)))
        }
        comps.queryItems = items
        let query = comps.percentEncodedQuery ?? ""
        let path = isDm ? "/dms/\(targetId)/attachments?\(query)" : "/channels/\(targetId)/attachments?\(query)"
        struct Res: Decodable { let message: Message }
        do {
            let res: Res = try await APIClient.shared.uploadBinary(path, data: data)
            if isActiveChat(isDm: isDm, id: targetId) { appendOrReplaceMessage(res.message) }
            markConversationRead(isDm: isDm, id: targetId, maxId: res.message.id)
            Haptics.success()
        } catch {
            showError(error.localizedDescription)
        }
    }

    func editMessage(id: Int, newContent: String) async {
        let trimmed = newContent.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        let endpoint = activeDmThreadId.isEmpty ? "/messages/\(id)" : "/dm/messages/\(id)"
        struct Body: Encodable { let content: String }
        do {
            try await APIClient.shared.requestEmpty(endpoint, method: "PATCH", body: Body(content: trimmed))
            if let idx = messages.firstIndex(where: { $0.id == id }) {
                messages[idx].content = trimmed
                messages[idx].edited_at = Date().timeIntervalSince1970 * 1000
            }
        } catch {
            showError(error.localizedDescription)
        }
    }

    func deleteMessage(id: Int) async {
        let endpoint = activeDmThreadId.isEmpty ? "/messages/\(id)" : "/dm/messages/\(id)"
        do {
            try await APIClient.shared.requestEmpty(endpoint, method: "DELETE")
            messages.removeAll { $0.id == id }
        } catch {
            showError(error.localizedDescription)
        }
    }

    func toggleReaction(messageId: Int, emoji: String) async {
        let endpoint = activeDmThreadId.isEmpty ? "/messages/\(messageId)/reactions" : "/dm/messages/\(messageId)/reactions"
        struct Body: Encodable { let emoji: String }
        do {
            try await APIClient.shared.requestEmpty(endpoint, method: "POST", body: Body(emoji: emoji))
            Haptics.impact(.light)
        } catch {
            showError(error.localizedDescription)
        }
    }

    func sendTypingSignal() {
        let now = Date()
        guard now.timeIntervalSince(lastTypingSent) > 2.4 else { return }
        lastTypingSent = now
        if !activeDmThreadId.isEmpty {
            socket.send(["type": "typing:start", "dmThreadId": activeDmThreadId])
        } else if let ch = selectedChannel {
            socket.send(["type": "typing:start", "channelId": ch.id])
        }
    }

    // MARK: - Friends & Profile

    func sendFriendRequest(username: String) async {
        struct Body: Encodable { let username: String }
        do {
            try await APIClient.shared.requestEmpty("/friends/request", method: "POST", body: Body(username: username))
            await refreshFriends()
            Haptics.success()
            showNotice("Pedido de amizade enviado!")
        } catch {
            showError(error.localizedDescription)
        }
    }

    func acceptFriend(userId: String) async {
        do {
            try await APIClient.shared.requestEmpty("/friends/\(userId)/accept", method: "POST", body: EmptyEncodable())
            await refreshFriends()
            Haptics.success()
        } catch {
            showError(error.localizedDescription)
        }
    }

    func removeFriend(userId: String) async {
        do {
            try await APIClient.shared.requestEmpty("/friends/\(userId)", method: "DELETE")
            await refreshFriends()
        } catch {
            showError(error.localizedDescription)
        }
    }

    func setBlocked(userId: String, blocked: Bool) async {
        do {
            try await APIClient.shared.requestEmpty("/users/\(userId)/block", method: blocked ? "POST" : "DELETE", body: blocked ? EmptyEncodable() : nil)
            await refreshFriends()
            await refreshDms()
        } catch {
            showError(error.localizedDescription)
        }
    }

    func saveProfile(_ profile: ProfileChanges) async throws {
        struct Res: Decodable { let user: User }
        let res: Res = try await APIClient.shared.request("/auth/me", method: "PATCH", body: profile)
        user = res.user
        Haptics.success()
        showNotice("Perfil atualizado!")
    }

    func selectServerTag(serverId: String?) async {
        struct Body: Encodable { let server_id: String? }
        struct Res: Decodable { let user: User }
        do {
            let res: Res = try await APIClient.shared.request("/auth/me/server-tag", method: "PUT", body: Body(server_id: serverId))
            self.user = res.user
            Haptics.success()
        } catch {
            showError(error.localizedDescription)
        }
    }

    // MARK: - Voice & LiveKit

    func joinVoice(channel: Channel) async {
        callJoinGeneration &+= 1
        socket.send(["type": "voice:join", "channelId": channel.id])
    }

    func leaveVoice() async {
        callJoinGeneration &+= 1
        socket.send(["type": "voice:leave"])
        await voiceManager.disconnect()
        activeCall = nil
        callSheetExpanded = false
    }

    func sendSoundboard(soundId: String) {
        socket.send(["type": "soundboard:play", "soundId": soundId])
    }

    func sendCallReaction(emoji: String) {
        socket.send(["type": "reaction", "emoji": emoji])
    }

    private func publishVoiceState(mic: Bool, cam: Bool, screen: Bool, deafened: Bool, speaking: Bool) {
        guard activeCall != nil else { return }
        socket.send([
            "type": "voice:update",
            "mic": mic,
            "cam": cam,
            "screen": screen,
            "deafened": deafened,
            "speaking": speaking,
        ])
    }

    // MARK: - Cache Maintenance

    func clearCaches() -> String {
        let keepServer = selectedServerId
        let callServer = activeCall?.serverId
        let beforeServers = serverDetails.count
        serverDetails = serverDetails.filter { $0.key == keepServer || $0.key == callServer }
        lastPrefetchAt = [:]
        trimActiveMessages()
        MediaCache.shared.clearAll()
        let dropped = max(0, beforeServers - serverDetails.count)
        return "Cache limpo (\(dropped) servidores liberados e cache de imagens zerado)."
    }

    private func trimActiveMessages() {
        let limit = options.messageLimit
        if messages.count > limit {
            messages = Array(messages.suffix(limit))
            hasMoreMessages = true
        }
    }

    private func appendOrReplaceMessage(_ message: Message) {
        var next = messages.filter { $0.id != message.id }
        next.append(message)
        next.sort { $0.id < $1.id }
        let limit = options.messageLimit
        if next.count > limit + 15 {
            next = Array(next.suffix(limit))
            hasMoreMessages = true
        }
        messages = next
    }

    // MARK: - WebSocket Event Dispatcher

    private func handleSocketEvent(_ event: [String: Any]) {
        guard let type = event["type"] as? String else { return }

        switch type {
        case "ready":
            Task { await loadAllInitialData() }

        case "message:new", "message:update":
            guard let msgObj = event["message"],
                  let data = try? JSONSerialization.data(withJSONObject: msgObj),
                  let message = try? JSONDecoder().decode(Message.self, from: data) else { return }

            if type == "message:new", let chId = message.channel_id, message.user_id != user?.id {
                let viewing = activeTab == .servers && showingChatInServersTab && activeDmThreadId.isEmpty && selectedChannel?.id == chId
                if !viewing {
                    unreadChannels[chId, default: 0] += 1
                }
                let mentioned = isUserMentioned(event: event, message: message)
                if voicePrefs.uiSoundsEnabled && !voiceManager.deafened && (mentioned ? options.mentions : options.messages) {
                    options.tone(mentioned ? .mention : .message)
                }
                if mentioned {
                    let chName = (event["channelName"] as? String) ?? chId
                    let srvName = (event["serverName"] as? String) ?? ""
                    let srvId = serverDetails.values.first { $0.channels.contains { $0.id == chId } }?.server.id ?? selectedServerId
                    let item = MentionNotification(
                        id: "\(message.id)-\(chId)",
                        messageId: message.id,
                        serverId: srvId,
                        serverName: srvName,
                        channelId: chId,
                        channelName: chName,
                        authorName: message.display_name,
                        authorAvatar: message.avatar,
                        preview: String(message.content.prefix(120)),
                        createdAt: Date(),
                        isRead: viewing
                    )
                    notifications.insert(item, at: 0)
                    if notifications.count > 60 {
                        notifications = Array(notifications.prefix(60))
                    }
                    if !viewing { Haptics.warning() }
                }
            }

            if activeDmThreadId.isEmpty && message.channel_id == selectedChannel?.id {
                appendOrReplaceMessage(message)
                if let chId = message.channel_id {
                    typingUsersByChannel[chId]?[message.user_id] = nil
                }
            }

        case "message:delete":
            if activeDmThreadId.isEmpty, let id = event["id"] as? Int {
                messages.removeAll { $0.id == id }
            }

        case "message:react":
            if activeDmThreadId.isEmpty,
               let msgId = event["messageId"] as? Int,
               let reactObj = event["reactions"],
               let data = try? JSONSerialization.data(withJSONObject: reactObj),
               let reactions = try? JSONDecoder().decode([MessageReaction].self, from: data),
               let idx = messages.firstIndex(where: { $0.id == msgId }) {
                messages[idx].reactions = reactions
            }

        case "typing":
            guard let chId = event["channelId"] as? String,
                  let uid = event["userId"] as? String,
                  uid != user?.id else { return }
            let name = (event["displayName"] as? String) ?? "Alguém"
            var map = typingUsersByChannel[chId] ?? [:]
            map[uid] = (name: name, until: Date().addingTimeInterval(3.8))
            typingUsersByChannel[chId] = map

        case "dm:new", "dm:update":
            guard let threadId = event["threadId"] as? String,
                  let msgObj = event["message"],
                  let data = try? JSONSerialization.data(withJSONObject: msgObj),
                  let message = try? JSONDecoder().decode(Message.self, from: data) else { return }

            let viewing = activeTab == .messages && activeDmThreadId == threadId
            if type == "dm:new", message.user_id != user?.id, !viewing {
                if options.direct && voicePrefs.uiSoundsEnabled && !voiceManager.deafened { options.tone(.dm) }
                unreadDms[threadId, default: 0] += 1
                Haptics.impact(.light)
            }
            if activeDmThreadId == threadId {
                appendOrReplaceMessage(message)
                typingUsersByDm[threadId]?[message.user_id] = nil
            }
            Task { await refreshDms() }

        case "dm:delete":
            if !activeDmThreadId.isEmpty, let id = event["id"] as? Int {
                messages.removeAll { $0.id == id }
            }

        case "dm:react":
            if !activeDmThreadId.isEmpty,
               let msgId = event["messageId"] as? Int,
               let reactObj = event["reactions"],
               let data = try? JSONSerialization.data(withJSONObject: reactObj),
               let reactions = try? JSONDecoder().decode([MessageReaction].self, from: data),
               let idx = messages.firstIndex(where: { $0.id == msgId }) {
                messages[idx].reactions = reactions
            }

        case "dm:typing":
            guard let threadId = event["threadId"] as? String,
                  let uid = event["userId"] as? String,
                  uid != user?.id else { return }
            let name = (event["displayName"] as? String) ?? "Alguém"
            var map = typingUsersByDm[threadId] ?? [:]
            map[uid] = (name: name, until: Date().addingTimeInterval(3.8))
            typingUsersByDm[threadId] = map

        case "voice:joined":
            guard let channelId = event["channelId"] as? String,
                  let serverId = event["serverId"] as? String,
                  let channelName = event["channelName"] as? String,
                  let lkUrl = event["lkUrl"] as? String,
                  let lkToken = event["lkToken"] as? String else { return }
            let serverName = servers.first { $0.id == serverId }?.name ?? "Servidor"
            activeCall = ActiveCallSession(
                channelId: channelId,
                serverId: serverId,
                channelName: channelName,
                serverName: serverName,
                startedAt: Date()
            )
            callSheetExpanded = true
            let gen = callJoinGeneration
            Task {
                do {
                    try await voiceManager.connect(lkUrl: lkUrl, token: lkToken, prefs: voicePrefs)
                    if gen != callJoinGeneration {
                        await voiceManager.disconnect()
                    }
                } catch {
                    if gen == callJoinGeneration {
                        showError("Erro ao conectar áudio: \(error.localizedDescription)")
                        await leaveVoice()
                    }
                }
            }

        case "voice:ended":
            Task {
                await voiceManager.disconnect()
                activeCall = nil
                callSheetExpanded = false
                if let reason = event["reason"] as? String, !reason.isEmpty {
                    showNotice(reason)
                }
            }

        case "voice:join", "voice:update":
            guard let vObj = event["voice"],
                  let data = try? JSONSerialization.data(withJSONObject: vObj),
                  let voice = try? JSONDecoder().decode(Voice.self, from: data) else { return }
            if type == "voice:join", voice.channelId == activeCall?.channelId, options.calls, voicePrefs.uiSoundsEnabled, !voiceManager.deafened { options.tone(.peerJoin) }
            voices = voices.filter { $0.userId != voice.userId } + [voice]

        case "voice:leave":
            if let uid = event["userId"] as? String, let chId = event["channelId"] as? String {
                if chId == activeCall?.channelId, options.calls, voicePrefs.uiSoundsEnabled, !voiceManager.deafened { options.tone(.peerLeave) }
                voices.removeAll { $0.userId == uid && $0.channelId == chId }
            }

        case "voice:snapshot":
            if let arrObj = event["voices"],
               let data = try? JSONSerialization.data(withJSONObject: arrObj),
               let list = try? JSONDecoder().decode([Voice].self, from: data) {
                let ids = Set(list.map { $0.userId })
                voices = voices.filter { !ids.contains($0.userId) } + list
            }

        case "soundboard:play":
            if let chId = event["channelId"] as? String, chId == activeCall?.channelId {
                let url = (event["url"] as? String) ?? ""
                let vol = (event["volume"] as? Double) ?? 1.0
                if !url.isEmpty {
                    voiceManager.playSoundboard(urlString: url, volume: vol * voicePrefs.soundboardVolume)
                }
                let emoji = (event["emoji"] as? String) ?? "🔊"
                let who = (event["displayName"] as? String) ?? ""
                let sname = (event["soundName"] as? String) ?? "Som"
                soundboardBanner = "\(emoji) \(who) tocou \(sname)"
                Task {
                    try? await Task.sleep(nanoseconds: 2_500_000_000)
                    if soundboardBanner?.contains(sname) == true { soundboardBanner = nil }
                }
            }

        case "reaction":
            if let chId = event["channelId"] as? String, chId == activeCall?.channelId,
               let emoji = event["emoji"] as? String {
                callReactionEmoji = emoji
                if options.reactions && voicePrefs.uiSoundsEnabled && !voiceManager.deafened { options.tone(.reaction) }
                Task {
                    try? await Task.sleep(nanoseconds: 1_800_000_000)
                    if callReactionEmoji == emoji { callReactionEmoji = nil }
                }
            }

        case "friend:update":
            Task {
                await refreshFriends()
                await refreshDms()
            }

        case "expressions:update":
            Task { await refreshExpressions() }

        case "server:update", "category:create", "category:update", "category:delete",
             "channel:create", "channel:update", "channel:delete", "member:join", "member:leave", "member:update":
            if let sid = event["serverId"] as? String {
                Task { await loadServerDetail(sid, force: true) }
            }
            Task { await refreshServers() }

        case "presence:update":
            if let uid = event["userId"] as? String, let online = event["online"] as? Bool {
                for sid in serverDetails.keys {
                    if let idx = serverDetails[sid]?.members.firstIndex(where: { $0.id == uid }) {
                        let m = serverDetails[sid]!.members[idx]
                        let updated = Member(
                            id: m.id, username: m.username, display_name: m.display_name, avatar: m.avatar,
                            bio: m.bio, custom_status: m.custom_status, banner: m.banner, pronouns: m.pronouns,
                            profile_color: m.profile_color, profile_tag: m.profile_tag, server_tag: m.server_tag,
                            role: m.role, online: online, joined_at: m.joined_at, role_ids: m.role_ids
                        )
                        var detail = serverDetails[sid]!
                        var members = detail.members
                        members[idx] = updated
                        serverDetails[sid] = ServerDetail(server: detail.server, categories: detail.categories, channels: detail.channels, members: members, voices: detail.voices, roles: detail.roles)
                    }
                }
                if let idx = friendsState.friends.firstIndex(where: { $0.id == uid }) {
                    friendsState.friends[idx].online = online
                }
                if let idx = dmThreads.firstIndex(where: { $0.peer.id == uid }) {
                    dmThreads[idx].peer.online = online
                }
            }

        case "error":
            if let msg = event["message"] as? String {
                showError(msg)
            }

        default:
            break
        }
    }

    private func isUserMentioned(event: [String: Any], message: Message) -> Bool {
        guard let me = user else { return false }
        if let mentions = event["mentions"] as? [String: Any] {
            if (mentions["everyone"] as? Bool) == true || (mentions["here"] as? Bool) == true { return true }
            if let userIds = mentions["userIds"] as? [String], userIds.contains(me.id) { return true }
            if let roleIds = mentions["roleIds"] as? [String] {
                let myRoles = currentDetail?.members.first { $0.id == me.id }?.role_ids ?? []
                if !Set(roleIds).intersection(Set(myRoles)).isEmpty { return true }
            }
        }
        let lower = message.content.lowercased()
        return lower.contains("@everyone") || lower.contains("@here") || lower.contains("@\(me.username.lowercased())")
    }

    private func startTypingPruneTimer() {
        typingPruneTimer?.invalidate()
        typingPruneTimer = Timer.scheduledTimer(withTimeInterval: 1.5, repeats: true) { [weak self] _ in
            Task { @MainActor in
                guard let self else { return }
                let now = Date()
                if !self.typingUsersByChannel.isEmpty {
                    var next: [String: [String: (name: String, until: Date)]] = [:]
                    for (ch, users) in self.typingUsersByChannel {
                        let kept = users.filter { $0.value.until > now }
                        if !kept.isEmpty { next[ch] = kept }
                    }
                    self.typingUsersByChannel = next
                }
                if !self.typingUsersByDm.isEmpty {
                    var next: [String: [String: (name: String, until: Date)]] = [:]
                    for (dm, users) in self.typingUsersByDm {
                        let kept = users.filter { $0.value.until > now }
                        if !kept.isEmpty { next[dm] = kept }
                    }
                    self.typingUsersByDm = next
                }
            }
        }
    }

    func showNotice(_ text: String) {
        bannerNotice = text
        Task {
            try? await Task.sleep(nanoseconds: 4_000_000_000)
            if bannerNotice == text { bannerNotice = nil }
        }
    }

    func showError(_ text: String) {
        bannerError = text
        Task {
            try? await Task.sleep(nanoseconds: 5_000_000_000)
            if bannerError == text { bannerError = nil }
        }
    }
}

private struct EmptyEncodable: Encodable {}
