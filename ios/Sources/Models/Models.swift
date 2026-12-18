import Foundation

enum AppConstants {
    static let baseURLString = "https://app.resenhacast.online"
    static let baseURL = URL(string: baseURLString)!
    static let apiBaseURL = URL(string: "\(baseURLString)/api")!
    static let wsURL = URL(string: "wss://app.resenhacast.online/ws")!
    static let appGroupPrefix = "group."
}

// MARK: - Performance & Settings

enum IOSPerfPreset: String, CaseIterable, Codable, Identifiable {
    case ultraLight
    case balanced
    case high

    var id: String { rawValue }

    var title: String {
        switch self {
        case .ultraLight: return "Baixo (Ultra Leve)"
        case .balanced: return "Padrão (Otimizado)"
        case .high: return "Alto (Visual Máximo)"
        }
    }

    var badge: String {
        switch self {
        case .ultraLight: return "Máxima bateria"
        case .balanced: return "Recomendado"
        case .high: return "Tudo ativo"
        }
    }

    var subtitle: String {
        switch self {
        case .ultraLight: return "Sem animações de GIF no feed, 60 msgs ativas, cache compacto e menos blur."
        case .balanced: return "Equilíbrio nativo 60/120fps, 120 msgs por canal e GIFs otimizados."
        case .high: return "Blur nativo completo, GIFs fluidos, prévias automáticas e até 220 msgs."
        }
    }

    var messageLimit: Int {
        switch self {
        case .ultraLight: return 60
        case .balanced: return 120
        case .high: return 220
        }
    }

    var animateGifs: Bool {
        self != .ultraLight
    }

    var autoEmbeds: Bool {
        self != .ultraLight
    }

    var glassEffects: Bool {
        self != .ultraLight
    }

    var maxImageCacheBytes: Int {
        switch self {
        case .ultraLight: return 18 * 1024 * 1024
        case .balanced: return 45 * 1024 * 1024
        case .high: return 90 * 1024 * 1024
        }
    }
}

struct IOSVoicePrefs: Codable, Equatable {
    var speakerphoneByDefault: Bool = true
    var muteOnJoin: Bool = false
    var screenShareAppAudio: Bool = true
    var noiseSuppression: Bool = true
    var echoCancellation: Bool = true
    var soundboardVolume: Double = 0.85
    var uiSoundsEnabled: Bool = true
}

// MARK: - Domain Models

struct ServerTag: Codable, Equatable, Hashable {
    let server_id: String
    let server_name: String
    let text: String
    let icon: String
    let color: String
}

struct User: Codable, Identifiable, Equatable {
    let id: String
    var username: String
    var display_name: String
    var avatar: String
    var email: String?
    var bio: String?
    var custom_status: String?
    var banner: String?
    var pronouns: String?
    var profile_color: String?
    var profile_tag: String?
    var created_at: Double?
    var server_tag_id: String?
    var server_tag: ServerTag?
    var online: Bool?
}

struct ServerRole: Codable, Identifiable, Equatable {
    let id: String
    let server_id: String
    var name: String
    var color: String
    var position: Int
    var hoist: Bool
    var permissions: Int
    var created_at: Double?
    var member_count: Int?
}

struct Community: Codable, Identifiable, Equatable {
    let id: String
    var name: String
    var icon: String
    var owner_id: String
    var role: String?
    var banner: String?
    var description: String?
    var traits: [String]?
    var rules: [String]?
    var tag_text: String?
    var tag_icon: String?
    var tag_color: String?
    var allow_member_expressions: Bool?
    var my_permissions: Int?
    var can_manage_expressions: Bool?
}

struct Category: Codable, Identifiable, Equatable {
    let id: String
    let server_id: String
    var name: String
}

struct Channel: Codable, Identifiable, Equatable {
    let id: String
    let server_id: String
    var category_id: String?
    var name: String
    var type: String // "text" | "voice"

    var isVoice: Bool { type == "voice" }
}

struct Member: Codable, Identifiable, Equatable {
    let id: String
    var username: String
    var display_name: String
    var avatar: String
    var bio: String?
    var custom_status: String?
    var banner: String?
    var pronouns: String?
    var profile_color: String?
    var profile_tag: String?
    var server_tag: ServerTag?
    var role: String
    var online: Bool
    var joined_at: Double?
    var role_ids: [String]?
}

struct Voice: Codable, Identifiable, Equatable {
    var id: String { "\(channelId):\(userId)" }
    let userId: String
    let channelId: String
    let serverId: String
    var name: String
    var avatar: String
    var mic: Bool
    var cam: Bool
    var screen: Bool
    var deafened: Bool
    var speaking: Bool
    var joinedAt: Double?
}

struct RadioState: Codable, Equatable {
    let channelId: String
    let serverId: String
    let stationName: String
    let streamUrl: String
    let favicon: String
    let startedBy: String
    let startedByName: String
    let updatedAt: Double
}

struct ReplyPreview: Codable, Equatable {
    let id: Int
    let user_id: String
    let display_name: String
    let username: String
    let content: String
}

struct MessageReaction: Codable, Equatable, Hashable {
    let emoji: String
    let count: Int
    let users: [String]
}

struct Message: Codable, Identifiable, Equatable {
    let id: Int
    var channel_id: String?
    var thread_id: String?
    let user_id: String
    var username: String
    var display_name: String
    var avatar: String
    var profile_tag: String?
    var server_tag: ServerTag?
    var content: String
    let created_at: Double
    var edited_at: Double?
    var attachment_id: String?
    var attachment_name: String?
    var attachment_mime: String?
    var attachment_size: Int?
    var reply_to: ReplyPreview?
    var reactions: [MessageReaction]?
}

struct ServerDetail: Codable {
    let server: Community
    let categories: [Category]
    let channels: [Channel]
    let members: [Member]
    let voices: [Voice]
    let roles: [ServerRole]?
}

struct ServerEmoji: Codable, Identifiable, Equatable {
    let id: String
    let server_id: String
    let server_name: String
    let server_icon: String
    let name: String
    let mime: String
    let animated: Bool
    let url: String
}

struct ServerSticker: Codable, Identifiable, Equatable {
    let id: String
    let server_id: String
    let server_name: String
    let server_icon: String
    let name: String
    let tags: String
    let mime: String
    let animated: Bool
    let url: String
}

struct ServerSound: Codable, Identifiable, Equatable {
    let id: String
    let server_id: String
    let server_name: String
    let server_icon: String
    let name: String
    let emoji: String
    let volume: Double
    let mime: String
    let size: Int
    let url: String
}

struct ExpressionsState: Codable {
    var emojis: [ServerEmoji]
    var stickers: [ServerSticker]
    var sounds: [ServerSound]

    static let empty = ExpressionsState(emojis: [], stickers: [], sounds: [])
}

struct GifItem: Codable, Identifiable, Equatable {
    var id: String { key }
    let key: String
    let title: String
    let url: String
    let preview_url: String
    let source: String
    var width: Int?
    var height: Int?
}

struct FriendEntry: Codable, Identifiable, Equatable {
    let id: String
    var username: String
    var display_name: String
    var avatar: String
    var bio: String?
    var custom_status: String?
    var banner: String?
    var pronouns: String?
    var profile_color: String?
    var profile_tag: String?
    var server_tag: ServerTag?
    var online: Bool
    var friends_since: Double?
    var created_at: Double?
}

struct BlockedEntry: Codable, Identifiable, Equatable {
    let id: String
    var username: String
    var display_name: String
    var avatar: String
    var created_at: Double?
}

struct FriendsState: Codable {
    var friends: [FriendEntry]
    var incoming: [FriendEntry]
    var outgoing: [FriendEntry]
    var blocked: [BlockedEntry]

    static let empty = FriendsState(friends: [], incoming: [], outgoing: [], blocked: [])
}

struct RelationshipInfo: Codable, Equatable {
    let status: String
    let friends_since: Double?
}

struct DmLastMessage: Codable, Equatable {
    let id: Int
    let user_id: String
    let content: String
    let attachment_name: String?
    let created_at: Double
}

struct DmThread: Codable, Identifiable, Equatable {
    let id: String
    var last_message_at: Double
    var peer: User
    var relationship: RelationshipInfo
    var last_message: DmLastMessage?
}

struct MutualFriendSummary: Codable, Identifiable, Equatable {
    let id: String
    let username: String
    let display_name: String
    let avatar: String
    let custom_status: String?
    let profile_tag: String?
    let online: Bool
}

struct MutualServerSummary: Codable, Identifiable, Equatable {
    let id: String
    let name: String
    let icon: String
    let role: String
}

struct UserProfileData: Codable {
    let user: User
    let relationship: RelationshipInfo
    let mutual_friends: [MutualFriendSummary]
    let mutual_servers: [MutualServerSummary]
    let owned_server_count: Int
    let note: String
}

struct InvitePreview: Codable {
    let name: String
    let icon: String
    let member_count: Int?
    let already_member: Bool?
}

struct MentionNotification: Identifiable, Equatable {
    let id: String
    let messageId: Int
    let serverId: String
    let serverName: String
    let channelId: String
    let channelName: String
    let authorName: String
    let authorAvatar: String
    let preview: String
    let createdAt: Date
    var isRead: Bool
}

struct ActiveCallSession: Equatable {
    let channelId: String
    let serverId: String
    let channelName: String
    let serverName: String
    let startedAt: Date
}

enum MainTab: String, CaseIterable {
    case servers
    case messages
    case notifications
    case you
}
