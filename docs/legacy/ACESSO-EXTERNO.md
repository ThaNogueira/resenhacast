# ACESSO FORA DE CASA + HTTPS

Como deixar o ResenhaCast acessível pela internet, **sem presumir que você tem IP público** e sem abrir portas perigosas à toa.

---

## Antes de tudo: entenda as duas coisas separadas

1. **O site + signaling** (porta 3000): precisa chegar até a NAS. É isso que as opções abaixo resolvem.
2. **A mídia (vídeo/áudio)**: vai **direto entre os computadores** por WebRTC, em portas UDP aleatórias, negociadas via STUN. Ela **não passa** pela NAS nem pelo túnel. Ou seja: expor a porta 3000 é leve — o tráfego pesado é P2P.

E o lembrete de sempre: **captura de tela no navegador exige HTTPS**. Todas as opções recomendadas abaixo já entregam HTTPS válido de graça.

---

## Você tem IP público? (provavelmente não)

Operadoras brasileiras normalmente colocam clientes atrás de **CGNAT**: várias casas compartilham o mesmo IP público, e você **não consegue** receber conexões de fora — port forwarding simplesmente não funciona. Teste: compare o IP em https://meuip.com.br com o "IP WAN" no painel do roteador. Diferentes = CGNAT.

Por isso as duas recomendações abaixo **funcionam mesmo com CGNAT** e **sem abrir nenhuma porta**.

---

## ✅ Opção 1 (recomendada p/ começar): Tailscale

VPN privada ponto a ponto. Você e seus amigos instalam um app, e todo mundo se enxerga como se estivesse na mesma rede. De graça (até 100 dispositivos, 3 usuários; amigos entram como "shared machines" ou convidados).

**Prós:** 5 minutos, zero portas abertas, HTTPS válido automático, funciona com CGNAT, seguro por padrão (só quem você convidar acessa).
**Contra:** cada viewer precisa instalar o Tailscale e ser convidado. Para "resenha com os amigos de sempre", perfeito. Para links públicos, use a Opção 2.

### Passo a passo

1. Crie conta em https://login.tailscale.com (pode usar Google/GitHub).
2. **Na NAS (SSH):**

```bash
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up
```

Ele mostra um link — abra no navegador e autorize a NAS na sua conta.

3. Ative HTTPS + exponha o ResenhaCast dentro da sua rede Tailscale:

```bash
sudo tailscale serve --bg 3000
```

Ele imprime a URL final, algo como:

```
https://nomedanas.seu-tailnet.ts.net
```

Pronto: HTTPS válido, captura de tela liberada, sem aviso de certificado, sem tocar no roteador.
(Se pedir para ativar HTTPS/MagicDNS, ative no painel: https://login.tailscale.com/admin/dns)

4. No PC/celular seu e dos amigos: instalar o app Tailscale (https://tailscale.com/download), logar (amigos: convide-os em **Admin → Users → Invite**, ou compartilhe só a máquina em **Machines → Share**). Depois é abrir a URL e usar.

O `tailscale serve` sobrevive a reboot (`--bg` registra como serviço). Auto start completo: NAS liga → Docker sobe o ResenhaCast → Tailscale expõe.

---

## ✅ Opção 2: Cloudflare Tunnel (URL pública para qualquer pessoa)

Um container faz uma conexão de **saída** da NAS para a Cloudflare, e a Cloudflare publica `https://resenhacast.seudominio.com` para o mundo. Nenhuma porta aberta no roteador, funciona com CGNAT, HTTPS válido.

**Pré-requisito:** um domínio seu na Cloudflare (dá para registrar um `.com` por ~US$10/ano, ou transferir um que você já tem — o plano Cloudflare é gratuito).

### Passo a passo

1. Conta em https://dash.cloudflare.com → adicione seu domínio (plano Free).
2. No painel: **Zero Trust → Networks → Tunnels → Create a tunnel** → tipo *Cloudflared* → dê o nome `resenhacast`.
3. Na tela do túnel, escolha **Docker** e copie o token (string gigante que começa com `eyJ...`).
4. Na NAS, adicione ao final do `docker-compose.yml` (dentro de `services:`):

```yaml
  cloudflared:
    image: cloudflare/cloudflared:latest
    container_name: resenhacast-tunnel
    restart: unless-stopped
    command: tunnel run
    environment:
      - TUNNEL_TOKEN=${TUNNEL_TOKEN}
```

E no `.env`:

```
TUNNEL_TOKEN=cole-o-token-aqui
```

5. De volta ao painel do túnel, aba **Public Hostnames → Add**:
   - Subdomain: `resenhacast` · Domain: `seudominio.com`
   - Service: `HTTP` · URL: `resenhacast:3000`
6. Na NAS:

```bash
cd ~/resenhacast
docker compose up -d
```

Pronto: `https://resenhacast.seudominio.com` no ar para qualquer pessoa, com HTTPS válido. O WebSocket (`/ws`) funciona através do túnel sem configuração extra.

> Atenção: a URL fica pública. A "senha" é o código da sala (887 milhões de combinações, sala morre quando o host sai). Para o MVP está ok; se quiser, adicione depois uma senha por sala.

---

## As outras alternativas (e por que não recomendo agora)

| Alternativa | O que é | Por que não |
|---|---|---|
| **Port forwarding** | Abrir a porta 3000 do roteador para a NAS | Não funciona com CGNAT; expõe sua NAS ao escaneamento constante da internet; HTTPS vira problema seu. Só considere se tiver IP público fixo e souber o que faz. |
| **IPv6** | Acessar a NAS pelo endereço IPv6 público | Metade das redes (a do seu amigo, o 4G) ainda não tem IPv6 decente; firewall do roteador precisa de regra manual; sem HTTPS fácil. |
| **Reverse proxy próprio (nginx/caddy + Let's Encrypt)** | Proxy na NAS com certificado válido | Precisa de IP público + portas 80/443 abertas + domínio apontando pra casa — de novo, CGNAT mata. O Cloudflare Tunnel entrega o mesmo resultado sem nada disso. |

O projeto **já está pronto para reverse proxy**: o servidor fala HTTP/WS simples na porta 3000 e o cliente usa URLs relativas (`wss://` automático em páginas HTTPS). Qualquer proxy na frente funciona sem mudar código.

---

## E o TURN? (quando o P2P falha na internet)

Com STUN, ~85–90% das conexões P2P funcionam. Falham quando **os dois lados** estão em NAT restritivo/CGNAT. Sintoma: viewer entra na sala, status fica `connecting` e cai para `failed` (e o console mostra "conexão P2P falhou").

Solução: TURN — um relay que repassa a mídia criptografada. A arquitetura já está preparada:

1. Descomente o serviço `coturn` no `docker-compose.yml`.
2. Preencha no `.env`: `TURN_URL=turn:SEU-IP-OU-DOMINIO:3478`, `TURN_USER`, `TURN_PASS`.
3. `docker compose up -d`.

**Porém:** TURN precisa ser alcançável da internet (porta 3478 UDP/TCP + faixa 49160–49200 UDP abertas) — se você está em CGNAT, rode o coturn numa VPS barata (US$3–5/mês) em vez da NAS, com o mesmo compose. Com Tailscale (Opção 1) você raramente precisa de TURN: a própria Tailscale já fura NAT/CGNAT para o tráfego entre os peers.

---

## Recomendação final

1. **Hoje:** rede local com certificado local (`DEPLOY-NAS.md`, passo 12A).
2. **Para a resenha com amigos:** **Tailscale** — 5 min, de graça, seguro.
3. **Se quiser link público bonito:** **Cloudflare Tunnel** + domínio próprio.
4. **Se conexões falharem entre redes:** adicionar TURN (de preferência numa VPS).
