import SwiftUI
import AVFoundation
import AVKit
import LiveKit

enum SettingsPage: String, CaseIterable, Identifiable {
    case account = "Minha conta", profile = "Perfil", voice = "Voz e vídeo"
    case appearance = "Aparência", performance = "Desempenho", sounds = "Notificações e sons"
    var id: String { rawValue }
    var icon: String {
        switch self {
        case .account: return "person.crop.circle"
        case .profile: return "person.text.rectangle"
        case .voice: return "waveform"
        case .appearance: return "paintpalette"
        case .performance: return "speedometer"
        case .sounds: return "bell"
        }
    }
    var keywords: String {
        switch self {
        case .account: return "email usuário sessão sair"
        case .profile: return "avatar banner nome tag status bio pronome"
        case .voice: return "microfone ruído ganho eco tela câmera áudio transmissão"
        case .appearance: return "tema cor densidade fonte cantos mensagens"
        case .performance: return "memória bateria cache animações GIF prévias"
        case .sounds: return "toque volume vibração mensagens menções"
        }
    }
}

struct SettingsSheet: View {
    let page: SettingsPage
    @EnvironmentObject var store: AppStore
    @Environment(\.dismiss) var dismiss
    @State private var email = false
    @State private var logout = false
    @State private var notice = ""

    var body: some View {
        NavigationStack {
            Form {
                switch page {
                case .account: account
                case .profile:
                    if let user = store.user { ProfileForm(user: user) }
                case .voice: VoiceSettings(voice: store.voiceManager)
                case .appearance: AppearanceSettings()
                case .performance: performance
                case .sounds: sounds
                }
            }
            .scrollContentBackground(.hidden)
            .background(RCTheme.bgPrimary)
            .navigationTitle(page.rawValue).navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Fechar") { dismiss() } } }
        }.tint(RCTheme.cyan).preferredColorScheme(store.display.light ? .light : .dark)
    }

    @ViewBuilder private var account: some View {
        if let u = store.user {
            Section("Identidade") {
                LabeledContent("Nome", value: u.display_name)
                LabeledContent("Usuário", value: "@" + u.username).textSelection(.enabled)
                Button { email.toggle() } label: {
                    Label(email ? (u.email ?? "Não informado") : "Mostrar e-mail", systemImage: email ? "eye.slash" : "eye")
                }
                LabeledContent("Status", value: u.custom_status ?? "")
                Button("Copiar ID") { UIPasteboard.general.string = u.id; notice = "ID copiado" }
                if !notice.isEmpty { Text(notice).font(.caption) }
                NavigationLink("Editar perfil") { Form { ProfileForm(user: u) }.navigationTitle("Perfil") }
            }
            Section("Sessão") {
                Button("Sair da conta", role: .destructive) { logout = true }
                    .confirmationDialog("Encerrar a sessão neste iPhone?", isPresented: $logout) {
                        Button("Sair", role: .destructive) { dismiss(); Task { await store.logout() } }
                    }
            }
        }
    }

    @ViewBuilder private var performance: some View {
        Section("Modo de desempenho") {
            ForEach(IOSPerfPreset.allCases) { mode in
                Button {
                    store.perfPreset = mode
                } label: {
                    HStack {
                        VStack(alignment: .leading) {
                            Text(mode.title).font(.headline)
                            Text(mode.subtitle).font(.caption).foregroundColor(RCTheme.textSecondary)
                        }
                        Spacer()
                        if store.perfPreset == mode { Image(systemName: "checkmark.circle.fill") }
                    }
                }
            }
        }
        Section("Ajustes individuais") {
            Toggle("Animações e transições", isOn: $store.options.animate)
            Toggle("Efeitos, vidro e sombras", isOn: $store.options.effects)
            Toggle("Prévias automáticas de links", isOn: $store.options.previews)
            Toggle("Economizar mídia e GIFs", isOn: $store.options.economical)
            Stepper("Mensagens ativas • \(store.options.messageLimit)", value: $store.options.messageLimit, in: 60...300, step: 10)
            Stepper("Cache de imagens • \(store.options.cacheMB) MB", value: $store.options.cacheMB, in: 10...120, step: 5)
        }
        Section("Saúde e memória") {
            LabeledContent("Mensagens", value: "\(store.messages.count)")
            LabeledContent("Servidores em cache", value: "\(store.serverDetails.count)")
            LabeledContent("Cache HTTP em memória", value: "\(MediaCache.shared.estimatedMemoryMB()) MB")
            Button("Limpar cache") { notice = store.clearCaches() }
            if !notice.isEmpty { Text(notice).font(.caption) }
        }
    }

    @ViewBuilder private var sounds: some View {
        Section("Durante o uso do aplicativo") {
            Toggle("Sons da interface", isOn: $store.voicePrefs.uiSoundsEnabled)
            LevelControl(title: "Volume dos avisos", value: $store.options.soundVolume)
            Toggle("Microfone, fones, câmera e tela", isOn: $store.options.controls)
            Toggle("Reações da chamada", isOn: $store.options.reactions)
            Toggle("Vibração", isOn: $store.options.haptics)
            Toggle("Mensagens de canais", isOn: $store.options.messages)
            Toggle("Mensagens diretas", isOn: $store.options.direct)
            Toggle("Menções", isOn: $store.options.mentions)
            Toggle("Entradas e saídas da chamada", isOn: $store.options.calls)
            Picker("Toques", selection: $store.options.soundSet) {
                Text("Clássicos").tag(0)
                Text("Curtos").tag(1)
            }
        }
        Section("Testar toques") {
            ForEach(SoundCue.allCases, id: \.rawValue) { cue in
                Button { store.options.tone(cue) } label: {
                    Label(cue.rawValue, systemImage: "play.circle")
                }
            }
        }
        Section("Efeitos da chamada") { LevelControl(title: "Soundpad", value: $store.voicePrefs.soundboardVolume) }
    }
}

struct LevelControl: View {
    let title: String
    @Binding var value: Double
    var body: some View {
        VStack {
            LabeledContent(title, value: "\(Int(value * 100))%")
            Slider(value: $value, in: 0...1, step: 0.01)
        }
    }
}

struct AudioRoutes: UIViewRepresentable {
    func makeUIView(context: Context) -> AVRoutePickerView { AVRoutePickerView() }
    func updateUIView(_ view: AVRoutePickerView, context: Context) { view.tintColor = UIColor(RCTheme.cyan) }
}

struct VoiceSettings: View {
    @EnvironmentObject var store: AppStore
    @ObservedObject var voice: VoiceManager
    @State private var inputs: [AVAudioSessionPortDescription] = []
    @State private var port = ""
    @State private var error = ""
    private func preset(_ isolation: Bool) {
        store.voicePrefs.noiseSuppression = isolation
        store.voicePrefs.echoCancellation = isolation
        store.options.autoGain = isolation
        store.options.highpass = isolation
    }
    var body: some View {
        Group {
            Section("Dispositivos") {
                Toggle("Entrar com microfone mudo", isOn: $store.voicePrefs.muteOnJoin)
                Toggle("Viva-voz ao entrar", isOn: $store.voicePrefs.speakerphoneByDefault)
                HStack { Text("Saída de áudio"); Spacer(); AudioRoutes().frame(width: 38, height: 38) }
                if !inputs.isEmpty {
                    Picker("Microfone", selection: $port) {
                        Text("Padrão do iOS").tag("")
                        ForEach(inputs, id: \.uid) { Text($0.portName).tag($0.uid) }
                    }.onChange(of: port) { id in
                        do { try AVAudioSession.sharedInstance().setPreferredInput(inputs.first { $0.uid == id }) }
                        catch { self.error = "Entrada indisponível." }
                    }
                }
                LevelControl(title: "Entrada", value: $store.options.input)
                LevelControl(title: "Saída da chamada", value: $store.options.output)
            }
            Section("Perfil de entrada") {
                Button("Isolamento de voz") { preset(true) }
                Button("Estúdio") { preset(false) }
                Toggle("Sensibilidade automática", isOn: $store.options.automaticSensitivity)
                if !store.options.automaticSensitivity {
                    LabeledContent("Limiar de voz", value: "\(Int(store.options.sensitivityDb)) dB")
                    Slider(value: $store.options.sensitivityDb, in: -80 ... -5, step: 1)
                    Text("Sons abaixo do limiar são silenciados. O filtro manual pausa na transmissão da tela inteira.").font(.caption)
                }
                Toggle("Supressão de ruído", isOn: $store.voicePrefs.noiseSuppression)
                Picker("Processamento", selection: $store.options.software) {
                    Text("Automático").tag(false)
                    Text("WebRTC").tag(true)
                }
                Toggle("Cancelamento de eco", isOn: $store.voicePrefs.echoCancellation)
                Toggle("Ganho automático", isOn: $store.options.autoGain)
                Toggle("Filtro de graves", isOn: $store.options.highpass)
            }
            Section("Câmera") {
                Toggle("Usar frontal primeiro", isOn: $store.options.front)
                Toggle("Espelhar minha câmera", isOn: $store.options.mirror)
                quality($store.options.cameraHeight, $store.options.cameraFPS)
            }
            Section("Transmissão de tela") {
                Toggle("Compartilhar só o ResenhaCast", isOn: $store.options.inApp)
                quality($store.options.shareHeight, $store.options.shareFPS)
                Toggle("Áudio de apps via ReplayKit", isOn: $store.voicePrefs.screenShareAppAudio)
                    .disabled(store.options.inApp)
                LevelControl(title: "Áudio dos apps", value: $store.options.appVolume)
                Text("A captura interna envia apenas o vídeo do ResenhaCast. A tela inteira requer a extensão e o grupo compartilhado na assinatura. Reinicie a transmissão para mudar a captura.").font(.caption)
            }
            Section("Diagnóstico") {
                LabeledContent("Microfone", value: voice.micOn ? "Ativo" : "Desligado")
                LabeledContent("Extensão e grupo", value: voice.canBroadcast ? "Disponíveis" : "Indisponíveis")
                if voice.room == nil {
                    if voice.micTestStatus.isEmpty {
                        Button("Gravar e ouvir teste de 4 segundos") { voice.testMicrophone() }
                        Text("O teste fica apenas na memória do iPhone e é descartado ao terminar.").font(.caption)
                    } else {
                        Text(voice.micTestStatus)
                        Button("Cancelar teste") { voice.stopMicrophoneTest() }
                    }
                }
                if voice.micOn {
                    TimelineView(.periodic(from: .now, by: 0.2)) { _ in
                        ProgressView(value: Double(voice.room?.localParticipant.audioLevel ?? 0)).accessibilityLabel("Nível do microfone")
                    }
                }
                if !error.isEmpty { Text(error) }
                if let issue = voice.lastError { Text(issue) }
                Button("Abrir Ajustes do iOS") {
                    if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
                }
            }
        }
        .onDisappear { voice.stopMicrophoneTest() }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.didEnterBackgroundNotification)) { _ in
            voice.stopMicrophoneTest()
        }
        .onAppear {
            inputs = AVAudioSession.sharedInstance().availableInputs ?? []
            port = AVAudioSession.sharedInstance().preferredInput?.uid ?? ""
        }
    }

    @ViewBuilder private func quality(_ height: Binding<Int>, _ fps: Binding<Int>) -> some View {
        Picker("Resolução", selection: height) {
            Text("720p").tag(720)
            Text("1080p").tag(1080)
        }
        Picker("Quadros por segundo", selection: fps) {
            Text("30 fps").tag(30)
            Text("60 fps").tag(60)
        }
    }
}
