# Cartinha e ResenX

## Conta de consulta

O administrador usa uma conta dedicada com acesso comum ao Cartinha. O servidor descarta perfis marcados como privados ou ocultos. Não use uma conta privilegiada. O vínculo pessoal é opcional para consultar álbuns.

No Windows, rode `npm --prefix server run build` e depois `node scripts/cartinha-admin.mjs`. Abra [o assistente local](http://localhost:49329/). Ele atende em 127.0.0.1, aceita a senha e o segundo fator e consulta o Cartinha pelo HTTPS. Só substitui o registro após obter a sessão e validar o acesso à API. Encerra após o sucesso ou em 30 minutos.

O arquivo `%LOCALAPPDATA%\ResenhaCast-Admin\cartinha.dpapi` contém o login, a senha e a sessão sob DPAPI para o usuário do Windows. O segundo fator não é gravado. Outros processos desse mesmo usuário também podem usar DPAPI. Defina `CARTINHA_READER_FILE` no backend com o caminho absoluto desse arquivo. Nunca copie esse arquivo para o Git, o cliente ou os artefatos de release.

Na VPS, a conta precisa ser provisionada separadamente. O arquivo Windows não é portátil. O backend Linux espera um arquivo JSON secreto com os campos `login`, `password` e `cookie` (opcional), montado fora do diretório público e da imagem, sem acesso de grupo ou outros usuários, legível pelo processo do servidor. A variável acima aponta somente para o caminho dentro do contêiner. A montagem deve persistir nos deploys. Não imprimir o conteúdo nem passá-lo por argumentos de processo. Não enviar credenciais por chat.

O servidor tenta renovar a sessão sob demanda e compartilha uma tentativa entre consultas simultâneas. Quando a senha é rejeitada ou o Cartinha pede 2FA, a interface mostra “Cartinha em manutenção”. Refaça a configuração no ambiente correspondente. Falhas transitórias têm espera entre tentativas. O servidor pode retomar a consulta após a substituição do arquivo. O segundo fator pode voltar a ser exigido pelo Cartinha após um reinício.

## Perfis e chat

- `/cartinha @apelido` consulta o nome no Cartinha. Sem argumento, usa o vínculo visível de quem digitou. `/perfil` continua buscando no ResenhaCast.
- Para associar um perfil, o usuário informa o @, copia o código, abre o site do Cartinha, salva o código na bio e confirma no ResenhaCast em até 10 minutos. Depois pode remover o código. O desafio fica na memória e é validado por conta local, apelido e ID externo. O @ pode ser alterado com uma nova confirmação.
- O vínculo público aparece no perfil de quem o confirmou. Ocultar esse vínculo não impede consultas independentes ao álbum público por @. Uma troca de dono do @ invalida cartões antigos.
- A migração 15 mantém até 250 vitrines no SQLite. O histórico e as miniaturas do chat usam somente a cópia local, inclusive após reinício. Após 24 h a prévia exige interação. Mudanças de privacidade podem demorar até esse limite para aparecer em leituras passivas. Imagens em disco têm orçamento de 120 MiB.
- Comando, clique em carta, abertura da vitrine ou do perfil consultam após 20 min. O botão circular pode antecipar a consulta respeitando 60 s por @. Consultas simultâneas ao mesmo @ são agrupadas. Limites globais de 18 consultas/min e três em paralelo. A verificação da bio tem limite próprio. Não há tarefa periódica.
- Na VPS o segredo fica em /opt/resenhacast-secrets/cartinha.json (root 0600), montado somente para leitura em /run/resenhacast.
- Validação local com `node scripts/smoke-test.mjs` simula o provedor, sem conta real. Valide os campos do serviço real com a conta dedicada antes de publicar.
