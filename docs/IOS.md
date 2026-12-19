# ResenhaCast no iPhone

O projeto nativo usa SwiftUI, iOS 16 ou superior, LiveKit Swift 2.19.0 e uma [extensão ReplayKit](https://github.com/livekit/client-sdk-swift/blob/2.19.0/Docs/ios-screen-sharing.md). A interface do navegador móvel e o instalador do Windows têm código próprio. Alterar só o cliente React não atualiza o IPA.

## Onde alterar

- `ios/Sources/App/ResenhaCastApp.swift` e `Services/AppStore.swift` inicializam o estado. A sessão usa o cliente autenticado e os cookies do próprio servidor. Há uma única instância de `VoiceManager` no store.
- Em `Views/Profile`, a aba Você abre `SettingsSheet`. Conta e perfil usam dados da API. Aparência, desempenho, som, captura e reprodução são preferências deste dispositivo. Ver `App/Preferences.swift`, `App/Theme.swift` e os observadores de propriedades no store. O teste de quatro segundos é voluntário, fora da chamada e fica em memória.
- `Views/Chat/MessageLinks.swift` separa links, menções e trechos de código. Os nomes vêm dos membros e cargos disponíveis. `@everyone` e `@here` só têm efeito coletivo nos canais. O destaque visual não concede permissão de notificação.
- `Views/Chat/LinkCard.swift` reutiliza as rotas de prévias de `server/src/community.ts`. Os leitores de vídeo usam AVPlayer para arquivos compatíveis e WKWebView para players externos. Não enviar cookies da API aos provedores. As prévias podem exigir toque em modo econômico. Provedores podem recusar a reprodução ou exigir login. O link original permanece acessível.
- `Services/VoiceManager.swift` controla a publicação, a captura e a detecção do primeiro quadro. A interface só indica transmissão ativa após esse quadro. Cancelamento, falha ou ausência de imagem por 35 segundos encerram a tentativa. A opção **Só ResenhaCast** compartilha o vídeo do próprio app, sem áudio de outros aplicativos.
- `Services/MicrophoneGate.swift` aplica o limiar manual. O áudio de apps que o ReplayKit disponibiliza passa pelo mixer do LiveKit. A extensão não cria uma faixa remota independente do microfone. Durante a transmissão entre apps, o limiar manual fica desativado. As opções de supressão são as nativas do SDK e do WebRTC. Avisos são locais durante o uso, sem serviço APNs novo.

## Compilar, assinar e instalar

O fluxo de publicação é o de [DEPLOY.md](../DEPLOY.md). O workflow [ios-ipa.yml](../.github/workflows/ios-ipa.yml) gera o projeto com XcodeGen a partir de `ios/project.yml` e inclui o app e `PlugIns/ResenhaBroadcastExtension.appex`. O push da branch com alterações em `ios/` testa a compilação. A tag `ios-v<versão>` no mesmo SHA publica o IPA sem assinatura em GitHub Releases.

Para instalar, assine o app e a extensão com perfis compatíveis. Preserve os dois identificadores e o App Group nos dois alvos. A configuração deste repositório usa os seguintes valores.

| Alvo | Identificador |
| --- | --- |
| Aplicativo | `online.resenhacast.ios` |
| Extensão | `online.resenhacast.ios.broadcast` |
| App Group | `group.online.resenhacast.ios` |

Se a assinatura trocar o identificador do app, o identificador da extensão precisa usar o novo valor seguido de `.broadcast` e o grupo precisa ser `group.` seguido do novo valor. Confira os entitlements efetivamente assinados e os perfis. Uma ferramenta que remove a extensão ou o grupo impede transmitir outros apps. Em **Você → Voz e vídeo → Diagnóstico** há uma verificação local do pacote e acesso ao grupo. Ela sozinha não comprova que a extensão foi assinada corretamente.

## Roteiro em dois dispositivos

Use contas sintéticas em ambiente de teste e um iPhone físico com o app assinado.

1. Alternar canal e DM com histórico comprido, mensagens lidas e não lidas. Testar menção própria, a outra pessoa, cargo, `@here` e `@everyone`, link seguido de pontuação, emoji e texto entre crases. Confirmar que e-mails e código não viram menções.
2. Abrir um Reel público, YouTube Shorts, FxTwitter com vídeo e convite. Conferir prévia, expansão de legenda, toque para reproduzir, pausa ao sair da tela, modo econômico e fallback em link indisponível.
3. Editar perfil, trocar avatar e tema, alterar densidade, fonte e volume. Conferir a persistência depois de reabrir. Testar os avisos com volume zero e com o som ativo.
4. Ouvir e cancelar o teste de microfone. Entrar em chamada, alternar supressão, limiar, câmera frontal e traseira e rota de áudio. No receptor, conferir o som e o primeiro quadro da câmera.
5. Iniciar e cancelar a transmissão do sistema. Repetir, aceitar, trocar de app e confirmar imagem no segundo dispositivo. Parar pela central do iOS e iniciar de novo. Repetir com **Só ResenhaCast**. Verificar privacidade com um app de teste sem conteúdo pessoal. Sem App Group, conferir a orientação e o modo interno.

Builds e testes de navegador não substituem este roteiro.
