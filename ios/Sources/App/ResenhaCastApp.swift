import SwiftUI

@main
struct ResenhaCastApp: App {
    @StateObject private var store = AppStore()

    var body: some Scene {
        WindowGroup {
            Group {
                if store.loadingSession {
                    ZStack {
                        RCTheme.bgPrimary.ignoresSafeArea()
                        VStack(spacing: 16) {
                            Image("MascotLogo")
                                .resizable()
                                .scaledToFit()
                                .frame(width: 84, height: 84)
                            ProgressView()
                                .tint(RCTheme.cyan)
                            Text("Abrindo sua resenha…")
                                .font(.system(size: 14, weight: .semibold, design: .rounded))
                                .foregroundColor(RCTheme.textSecondary)
                        }
                    }
                } else if store.user == nil {
                    AuthView()
                        .environmentObject(store)
                } else {
                    RootShellView()
                        .environmentObject(store)
                }
            }
            .preferredColorScheme(store.display.light ? .light : .dark)
            .environment(\.defaultMinListRowHeight, 44 * store.display.density)
            .transaction { transaction in
                if !store.options.animate || store.display.motion == "Reduzido" { transaction.disablesAnimations = true; transaction.animation = nil }
                else if store.display.motion == "Rápido" { transaction.animation = transaction.animation?.speed(1.7) }
            }
            .tint(RCTheme.cyan)
            .onOpenURL { url in
                let path = url.path
                if path.contains("/invite/") || url.host == "invite" {
                    Task {
                        await store.acceptInvite(codeOrURL: url.absoluteString)
                    }
                }
            }
        }
    }
}
