import SwiftUI
import PhotosUI

struct ProfileChanges: Encodable {
    var display_name: String
    var bio: String
    var custom_status: String
    var pronouns: String
    var profile_color: String
    var profile_tag: String
    var avatar: String?
    var banner: String?
}

struct ProfileBanner: View {
    let value: String
    let color: String
    static let presets = [
        ["aurora","Aurora Ice","0B1D33","0EA5E9","22D38A"], ["crimson","Brasa","2B0909","B91C1C","F97316"],
        ["violet","Nebula","160C2E","7C3AED","EC4899"], ["toxic","Toxic 2K","061308","15803D","39FF14"],
        ["sunset","Crepúsculo","1E1B4B","BE185D","F59E0B"], ["obsidian","Obsidiana","0F172A","334155","64748B"]
    ]
    var body: some View {
        if let item = Self.presets.first(where: { "preset:" + $0[0] == value }) {
            LinearGradient(colors: item.dropFirst(2).map { Color(hex: $0) }, startPoint: .topLeading, endPoint: .bottomTrailing)
        } else if MediaCache.resolveURL(value) != nil {
            CachedAsyncImage(urlString: value, maxPixelSize: 800, animated: !RCTheme.options.economical) { RCTheme.bgSurface }
        } else {
            LinearGradient(colors: [Color(hex: color), RCTheme.bgSurface], startPoint: .topLeading, endPoint: .bottomTrailing)
        }
    }
}

struct ProfileForm: View {
    @EnvironmentObject var store: AppStore
    @Environment(\.dismiss) var dismiss
    @State private var draft: ProfileChanges
    @State private var pickedAvatar: PhotosPickerItem?
    @State private var pickedBanner: PhotosPickerItem?
    @State private var busy = false
    @State private var error = ""
    init(user: User) {
        _draft = State(initialValue: ProfileChanges(display_name: user.display_name, bio: user.bio ?? "",
            custom_status: user.custom_status ?? "", pronouns: user.pronouns ?? "",
            profile_color: user.profile_color ?? "", profile_tag: user.profile_tag ?? ""))
    }
    var body: some View {
        Group {
            Section {
                ProfileBanner(value: draft.banner ?? store.user?.banner ?? "", color: draft.profile_color)
                    .frame(height: 108).clipped().cornerRadius(store.display.radius)
                HStack {
                    AvatarView(avatar: draft.avatar ?? store.user?.avatar ?? "", name: draft.display_name, size: 54)
                    VStack(alignment: .leading) {
                        Text(draft.display_name).bold()
                        Text(draft.custom_status).font(.caption)
                    }
                    ServerTagPill(tag: store.user?.server_tag)
                }
            }
            Section("Identidade") {
                TextField("Nome de exibição", text: $draft.display_name)
                TextField("Pronomes", text: $draft.pronouns)
                TextField("Status personalizado", text: $draft.custom_status)
                TextField("Tag pessoal", text: $draft.profile_tag)
                TextField("Sobre mim", text: $draft.bio, axis: .vertical).lineLimit(2...6)
                ColorPicker("Cor de perfil", selection: Binding(get: { Color(hex: draft.profile_color) }, set: { draft.profile_color = $0.rgbString }), supportsOpacity: false)
                Button("Usar cor padrão") { draft.profile_color = "" }
            }
            media
            if store.servers.contains(where: { !($0.tag_text ?? "").isEmpty }) {
                Section("Tag do servidor • alteração imediata") {
                    Picker("Mostrar no nome", selection: Binding(get: { store.user?.server_tag_id ?? "" }, set: { value in
                        Task { await store.selectServerTag(serverId: value.isEmpty ? nil : value) }
                    })) {
                        Text("Nenhuma").tag("")
                        ForEach(store.servers.filter { !($0.tag_text ?? "").isEmpty }) { server in
                            Text("\(server.tag_text ?? "") • \(server.name)").tag(server.id)
                        }
                    }
                }
            }
            Section {
                if !error.isEmpty { Text(error).foregroundColor(RCTheme.danger) }
                Button(busy ? "Aguarde…" : "Salvar perfil") {
                    busy = true
                    Task {
                        defer { busy = false }
                        do { try await store.saveProfile(draft); dismiss() }
                        catch { self.error = error.localizedDescription }
                    }
                }.buttonStyle(RCAction(p: store.display))
            }
        }.disabled(busy)
        .onChange(of: pickedAvatar) { upload($0, avatar: true) }
        .onChange(of: pickedBanner) { upload($0, avatar: false) }
    }
    private var media: some View {
        Section("Imagens e GIFs") {
            PhotosPicker("Trocar avatar", selection: $pickedAvatar, matching: .images)
            PhotosPicker("Trocar banner", selection: $pickedBanner, matching: .images)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack {
                    ForEach(ProfileBanner.presets, id: \.self) { item in
                        Button { draft.banner = "preset:" + item[0] } label: {
                            ProfileBanner(value: "preset:" + item[0], color: "")
                                .frame(width: 98, height: 58).cornerRadius(10)
                                .overlay(Text(item[1]).font(.caption.bold()).foregroundColor(.white).shadow(radius: 3))
                        }.buttonStyle(.plain)
                    }
                }
            }
            Button("Remover avatar", role: .destructive) { draft.avatar = "" }
            Button("Remover banner", role: .destructive) { draft.banner = "" }
        }
    }
    private func upload(_ item: PhotosPickerItem?, avatar: Bool) {
        guard let item else { return }
        busy = true
        error = ""
        Task {
            defer { busy = false; pickedAvatar = nil; pickedBanner = nil }
            do {
                guard var bytes = try await item.loadTransferable(type: Data.self) else { throw URLError(.cannotDecodeContentData) }
                if !bytes.starts(with: [71,73,70]), let image = UIImage(data: bytes) {
                    let ratio = min(1, (avatar ? 600 : 1600) / max(image.size.width, image.size.height))
                    let size = CGSize(width: image.size.width * ratio, height: image.size.height * ratio)
                    let format = UIGraphicsImageRendererFormat()
                    format.scale = 1
                    bytes = UIGraphicsImageRenderer(size: size, format: format).jpegData(withCompressionQuality: 0.88) { _ in
                        image.draw(in: CGRect(origin: .zero, size: size))
                    }
                }
                guard bytes.count <= 5 * 1024 * 1024 else { error = "Use uma imagem de até 5 MB."; return }
                struct Upload: Decodable { let url: String }
                let kind = avatar ? "avatar" : "banner"
                let result: Upload = try await APIClient.shared.uploadBinary("/auth/me/media?kind=\(kind)", data: bytes)
                if avatar { draft.avatar = result.url } else { draft.banner = result.url }
            } catch { self.error = error.localizedDescription }
        }
    }
}
