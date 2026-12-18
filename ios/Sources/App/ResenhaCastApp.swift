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
            .preferredColorScheme(.dark)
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
