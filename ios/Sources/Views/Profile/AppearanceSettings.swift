import SwiftUI

struct AppearanceSettings: View {
    @EnvironmentObject var store: AppStore
    private var p: DisplayPrefs { store.display }
    @State private var section = "Tema"
    private let groups = ["Tema","Painéis","Chat","Efeitos"]
    var body: some View {
        Group {
            Section {
                preview
                Picker("Categoria", selection: $section) {
                    ForEach(groups, id: \.self) { Text($0).tag($0) }
                }.pickerStyle(.segmented)
            }.listRowBackground(Color.clear)
            if section == "Tema" { themes }
            if section == "Painéis" { panels }
            if section == "Chat" { chat }
            if section == "Efeitos" { effects }
            Section {
                Button("Restaurar aparência", role: .destructive) { store.display = DisplayPrefs() }
            }
        }
    }
    private var preview: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("PRÉVIA AO VIVO").font(.caption2.bold()).foregroundColor(RCTheme.cyan)
                Spacer()
                Text("# geral").font(.caption.bold())
            }
            HStack(alignment: .top) {
                AvatarView(avatar: store.user?.avatar ?? "", name: store.user?.display_name ?? "R", size: 34, online: true)
                VStack(alignment: .leading, spacing: p.gap + 2) {
                    Text(store.user?.display_name ?? "Você").font(.caption.bold()).foregroundColor(RCTheme.cyan)
                    Text("Bora pra resenha?").font(p.bodyFont)
                }
                Spacer()
            }.padding(p.cards ? 10 : 0).background(p.cards ? RCTheme.bgSurface : .clear).cornerRadius(p.radius)
            Button("Prévia do botão") { Haptics.impact() }.buttonStyle(RCAction(p: p))
        }.padding(14 * p.density).modifier(PanelStyle())
    }
    @ViewBuilder private var themes: some View {
        Section("Temas") {
            ForEach(DisplayPrefs.palettes, id: \.self) { colors in
                Button {
                    store.display.theme = colors[0]
                    store.display.accent = ""
                } label: {
                    HStack {
                        HStack(spacing: 0) {
                            ForEach(1...4, id: \.self) { i in Color(hex: colors[i]).frame(width: 10, height: 30) }
                            Color(hex: colors[6]).frame(width: 10, height: 30)
                        }.cornerRadius(6)
                        Text(colors[0]).foregroundColor(RCTheme.textPrimary)
                        Spacer()
                        if p.theme == colors[0] { Image(systemName: "checkmark.circle.fill") }
                    }
                }
            }
        }
        Section("Destaque") {
            ColorPicker("Cor personalizada", selection: Binding(get: { RCTheme.cyan }, set: { store.display.accent = $0.rgbString }), supportsOpacity: false)
            HStack {
                ForEach(["39B9EB","6366F1","A855F7","22C55E","14B8A6","F43F5E","F59E0B","EAB308"], id: \.self) { hex in
                    Button { store.display.accent = "#" + hex } label: { Circle().fill(Color(hex: hex)).aspectRatio(1, contentMode: .fit) }
                        .buttonStyle(.plain).accessibilityLabel(hex)
                }
            }
            Button("Usar cor do tema") { store.display.accent = "" }
        }
    }
    private var panels: some View {
        Section("Painéis e controles") {
            choice("Avatares", $store.display.avatar, ["Circular","Arredondado","Quadrado"])
            Stepper("Cantos • \(Int(p.radius)) pt", value: $store.display.radius, in: 0...22)
            Picker("Densidade", selection: $store.display.density) {
                Text("Compacta").tag(0.86)
                Text("Normal").tag(1.0)
                Text("Confortável").tag(1.12)
                Text("Espaçosa").tag(1.24)
            }
            Toggle("Menu flutuante", isOn: $store.display.floating)
            Stepper("Barra lateral • \(Int(p.rail)) pt", value: $store.display.rail, in: 56...92, step: 2)
            choice("Botões", $store.display.buttons, ["Sólido","Contorno","Vidro","Brilhante"])
            Toggle("Relevo 3D", isOn: $store.display.depth)
        }
    }
    private var chat: some View {
        Section("Mensagens e tipografia") {
            Toggle("Mensagens em cartões", isOn: $store.display.cards)
            Stepper("Espaço • \(Int(p.gap)) pt", value: $store.display.gap, in: 0...12)
            choice("Fonte", $store.display.font, ["Sistema","Futura","Mono"])
            Stepper("Texto • \(Int(p.fontSize)) pt", value: $store.display.fontSize, in: 12...20)
        }
    }
    private var effects: some View {
        Section("Efeitos e movimento") {
            choice("Vidro", $store.display.blur, ["Desligado","Normal","Forte"])
            Stepper("Opacidade • \(Int(p.opacity * 100))%", value: $store.display.opacity, in: 0.72...1, step: 0.01)
            Stepper("Sombras • \(Int(p.shadow)) pt", value: $store.display.shadow, in: 0...12)
            Stepper("Brilho • \(Int(p.glow * 100))%", value: $store.display.glow, in: 0...1.5, step: 0.1)
            Stepper("Bordas • \(Int(p.border * 100))%", value: $store.display.border, in: 0...0.5, step: 0.02)
            choice("Movimento", $store.display.motion, ["Normal","Rápido","Reduzido"])
            if !store.options.effects || !store.options.animate { Text("Desempenho limita os efeitos ou animações.").font(.caption) }
        }
    }
    private func choice(_ title: String, _ value: Binding<String>, _ choices: [String]) -> some View {
        Picker(title, selection: value) {
            ForEach(choices, id: \.self) { Text($0).tag($0) }
        }
    }
}
