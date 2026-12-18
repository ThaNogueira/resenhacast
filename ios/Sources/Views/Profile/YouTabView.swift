import SwiftUI
import PhotosUI

struct YouTabView: View {
    @EnvironmentObject var store: AppStore

    @State private var page: SettingsPage?
    @State private var search = ""

    var body: some View {
        ScrollView {
            VStack(spacing: 16) {
                if let u = store.user { profileCard(user: u) }
                HStack {
                    Image(systemName: "magnifyingglass")
                    TextField("Buscar nas configurações", text: $search)
                    if !search.isEmpty { Button { search = "" } label: { Image(systemName: "xmark.circle.fill") } }
                }
                .padding(12).modifier(PanelStyle()).padding(.horizontal, 14)
                VStack(spacing: 0) {
                    ForEach(SettingsPage.allCases.filter { search.isEmpty || ($0.rawValue + " " + $0.keywords).localizedStandardContains(search) }) { option in
                        Button { page = option } label: {
                            HStack(spacing: 12) {
                                Image(systemName: option.icon).foregroundColor(RCTheme.cyan).frame(width: 24)
                                Text(option.rawValue).font(.body.weight(.medium))
                                Spacer()
                                Image(systemName: "chevron.right").font(.caption).foregroundColor(RCTheme.textMuted)
                            }
                            .padding(.horizontal, 14).frame(minHeight: 52 * store.display.density).contentShape(Rectangle())
                        }.buttonStyle(.plain)
                        Divider().padding(.leading, 50)
                    }
                }.modifier(PanelStyle()).padding(.horizontal, 14)
                Text("ResenhaCast • iOS \(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "")")
                    .font(.caption).foregroundColor(RCTheme.textMuted)
            }.padding(.vertical, 12)
        }
        .background(RCTheme.bgPrimary)
        .sheet(item: $page) { option in
            SettingsSheet(page: option).environmentObject(store)
        }
    }

    private func profileCard(user: User) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            ZStack(alignment: .bottomLeading) {
                Group {
                    if let banner = user.banner, MediaCache.resolveURL(banner) != nil {
                        CachedAsyncImage(urlString: banner, maxPixelSize: 800, animated: !store.options.economical) {
                            bannerFallback(colorHex: user.profile_color)
                        }
                    } else {
                        ProfileBanner(value: user.banner ?? "", color: user.profile_color ?? "")
                    }
                }
                .frame(height: 112)
                .frame(maxWidth: .infinity)
                .clipped()

                AvatarView(avatar: user.avatar, name: user.display_name, size: 76, online: true, animateGif: !store.options.economical)
                    .overlay(RoundedRectangle(cornerRadius: store.display.avatarRadius(76)).stroke(RCTheme.bgSecondary, lineWidth: 5))
                    .offset(x: 16, y: 36)
            }
            .padding(.bottom, 42)

            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 8) {
                    Text(user.display_name)
                        .font(.title3.bold())
                        .foregroundColor(RCTheme.textPrimary)
                    ServerTagPill(tag: user.server_tag)
                    Spacer()
                    Button {
                        page = .profile
                    } label: {
                        Text("Editar perfil")
                            .font(.system(size: 12.5, weight: .bold))
                            .padding(.horizontal, 12)
                            .padding(.vertical, 6)
                            .background(RCTheme.bgElevated)
                            .foregroundColor(RCTheme.textPrimary)
                            .clipShape(Capsule())
                    }
                }

                Text("@\(user.username)")
                    .font(.subheadline)
                    .foregroundColor(RCTheme.textMuted)

                if let pronouns = user.pronouns, !pronouns.isEmpty { Text(pronouns).font(.caption) }
                if let tag = user.profile_tag, !tag.isEmpty { Text(tag).font(.caption.bold()).foregroundColor(RCTheme.cyan) }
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
        .modifier(PanelStyle())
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
