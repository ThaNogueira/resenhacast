import SwiftUI
import AuthenticationServices

struct AuthView: View {
    @EnvironmentObject var store: AppStore

    @State private var mode: AuthMode = .login
    @State private var identifier = ""
    @State private var username = ""
    @State private var email = ""
    @State private var displayName = ""
    @State private var password = ""
    @State private var busy = false
    @State private var errorMessage: String?
    @State private var googleAvailable = true
    @State private var awaitingGoogle = false

    enum AuthMode: String, CaseIterable {
        case login = "Entrar"
        case register = "Criar conta"
    }

    var body: some View {
        ZStack {
            RCTheme.bgPrimary.ignoresSafeArea()

            ScrollView {
                VStack(spacing: 22) {
                    Spacer(minLength: 20)

                    Image("VerticalLogo")
                        .resizable()
                        .scaledToFit()
                        .frame(height: 120)
                        .padding(.bottom, 4)

                    Picker("Modo", selection: $mode) {
                        ForEach(AuthMode.allCases, id: \.self) { m in
                            Text(m.rawValue).tag(m)
                        }
                    }
                    .pickerStyle(.segmented)
                    .padding(.horizontal, 4)

                    VStack(spacing: 12) {
                        if mode == .login {
                            AuthField(title: "Usuário ou E-mail", text: $identifier, keyboard: .emailAddress, isSecure: false)
                        } else {
                            AuthField(title: "Nome de exibição", text: $displayName, keyboard: .default, isSecure: false)
                            AuthField(title: "Usuário (3-24 letras/números)", text: $username, keyboard: .asciiCapable, isSecure: false)
                            AuthField(title: "E-mail", text: $email, keyboard: .emailAddress, isSecure: false)
                        }
                        AuthField(title: "Senha", text: $password, keyboard: .default, isSecure: true)
                    }

                    if let errorMessage {
                        Text(errorMessage)
                            .font(.system(size: 13, weight: .medium))
                            .foregroundColor(RCTheme.danger)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(.horizontal, 4)
                    }

                    Button {
                        Task { await submit() }
                    } label: {
                        HStack {
                            if busy { ProgressView().tint(.black) }
                            Text(mode == .login ? "Entrar na Resenha" : "Criar minha conta")
                                .font(.system(size: 16, weight: .bold))
                        }
                        .frame(maxWidth: .infinity)
                        .frame(height: 50)
                        .background(RCTheme.cyan)
                        .foregroundColor(.black)
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }
                    .disabled(busy)

                    if googleAvailable {
                        HStack {
                            Rectangle().fill(RCTheme.hairline).frame(height: 1)
                            Text("ou")
                                .font(.caption)
                                .foregroundColor(RCTheme.textMuted)
                            Rectangle().fill(RCTheme.hairline).frame(height: 1)
                        }

                        Button {
                            Task { await loginWithGoogle() }
                        } label: {
                            HStack(spacing: 10) {
                                Image(systemName: "globe")
                                    .font(.system(size: 16, weight: .semibold))
                                Text(awaitingGoogle ? "Aguardando Google…" : "Continuar com Google")
                                    .font(.system(size: 15, weight: .semibold))
                            }
                            .frame(maxWidth: .infinity)
                            .frame(height: 48)
                            .background(RCTheme.bgSurface)
                            .foregroundColor(RCTheme.textPrimary)
                            .overlay(
                                RoundedRectangle(cornerRadius: 12, style: .continuous)
                                    .stroke(RCTheme.hairline, lineWidth: 1)
                            )
                            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                        }
                        .disabled(busy || awaitingGoogle)
                    }

                    Text("Conectado em app.resenhacast.online")
                        .font(.caption2)
                        .foregroundColor(RCTheme.textMuted)
                        .padding(.top, 6)
                }
                .padding(.horizontal, 22)
                .padding(.bottom, 32)
            }
        }
        .task {
            struct ProvidersRes: Decodable { let google: Bool }
            if let res: ProvidersRes = try? await APIClient.shared.request("/auth/providers") {
                googleAvailable = res.google
            }
        }
    }

    private func submit() async {
        errorMessage = nil
        busy = true
        defer { busy = false }
        do {
            if mode == .login {
                try await store.login(identifier: identifier.trimmingCharacters(in: .whitespaces), password: password)
            } else {
                try await store.register(
                    username: username.trimmingCharacters(in: .whitespaces),
                    email: email.trimmingCharacters(in: .whitespaces),
                    displayName: displayName.trimmingCharacters(in: .whitespaces),
                    password: password
                )
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func loginWithGoogle() async {
        errorMessage = nil
        awaitingGoogle = true
        defer { awaitingGoogle = false }
        do {
            let flow = try await store.startGoogleOAuth()
            await MainActor.run {
                UIApplication.shared.open(flow.authUrl)
            }
            for _ in 0..<75 {
                try? await Task.sleep(nanoseconds: 1_500_000_000)
                if Task.isCancelled { return }
                let ready = (try? await store.completeGoogleOAuth(id: flow.id, secret: flow.secret)) ?? false
                if ready { return }
            }
            errorMessage = "Tempo esgotado no login com Google. Tente novamente."
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

private struct AuthField: View {
    let title: String
    @Binding var text: String
    var keyboard: UIKeyboardType
    var isSecure: Bool

    var body: some View {
        Group {
            if isSecure {
                SecureField(title, text: $text)
            } else {
                TextField(title, text: $text)
                    .keyboardType(keyboard)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
            }
        }
        .padding(.horizontal, 14)
        .frame(height: 48)
        .background(RCTheme.bgSurface)
        .foregroundColor(RCTheme.textPrimary)
        .overlay(
            RoundedRectangle(cornerRadius: 11, style: .continuous)
                .stroke(RCTheme.hairline, lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 11, style: .continuous))
    }
}
