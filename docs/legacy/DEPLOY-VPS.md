# DEPLOY-VPS — TUDO NA VPS, PASSO A PASSO PARA BURRO

Stack completo numa VPS só: **app + SFU (LiveKit) + HTTPS válido automático**.
Sem playit, sem certificado autoassinado, sem NAS. Celular abre sem aviso e voa.

```
https://app.seudominio.com      → ResenhaCast (salas, chat, cargos)
wss://livekit.seudominio.com    → SFU (mídia, modelo Discord)
```

## 0. O que você precisa

- VPS Ubuntu 24.04 limpo (Hostinger KVM 2 / Hetzner CX22), **datacenter São Paulo**.
- Um domínio. No painel de DNS, crie **2 registros A** para o IP da VPS:

```
app.seudominio.com      →  IP-DA-VPS
livekit.seudominio.com  →  IP-DA-VPS
```

(Cloudflare como DNS? Deixe os dois com nuvem **cinza / DNS only**.)

## 1. Entrar e instalar Docker

```bash
ssh root@IP-DA-VPS
curl -fsSL https://get.docker.com | sh
```

## 2. Firewall

```bash
ufw allow 22/tcp && ufw allow 80/tcp && ufw allow 443/tcp
ufw allow 7881/tcp && ufw allow 50000:60000/udp
ufw --force enable
```

## 3. Copiar o projeto

**No seu PC** (PowerShell, na pasta onde está o projeto):

```powershell
scp -r .\resenhacast root@IP-DA-VPS:/opt/
```

## 4. Configurar (3 arquivos, 5 minutos)

De volta na VPS:

```bash
cd /opt/resenhacast

# a) gere um secret para o LiveKit e ANOTE o resultado:
openssl rand -hex 24

# b) edite o livekit.yaml e cole o secret no lugar do TROQUE-ESTE-SECRET:
nano vps/livekit.yaml

# c) edite o Caddyfile e troque seudominio.com pelos seus domínios (2 lugares):
nano vps/Caddyfile

# d) crie o .env do app:
cat > .env <<'EOF'
PORT=3000
LOG_LEVEL=info
LIVEKIT_URL=wss://livekit.SEUDOMINIO.com
LIVEKIT_API_KEY=RESENHAKEY
LIVEKIT_API_SECRET=COLE-AQUI-O-MESMO-SECRET-DO-LIVEKIT-YAML
EOF
nano .env   # ajuste o domínio e o secret
```

Regra de ouro: o **secret** do `vps/livekit.yaml` e o `LIVEKIT_API_SECRET` do
`.env` têm que ser **idênticos** (e a key é `RESENHAKEY` nos dois).

## 5. Subir tudo

```bash
cd /opt/resenhacast/vps
docker compose up -d --build
docker compose logs -f    # aguarde: Caddy emite os certificados (~30s)
```

(Ctrl+C sai dos logs sem parar nada.)

## 6. Testar

1. `https://app.seudominio.com` → tela do RESENHACAST, **sem aviso de certificado**.
2. `https://app.seudominio.com/health` → `{"ok":true,...}`.
3. Logs do app devem mostrar: `SFU (LiveKit): wss://livekit.seudominio.com`.
4. Dois dispositivos, uma sala, compartilhar tela em 1080p (⚙ → Qualidade).

## Dia a dia

```bash
cd /opt/resenhacast/vps
docker compose logs -f            # ver logs (app, livekit e caddy juntos)
docker compose logs -f resenhacast  # só o app
docker compose restart            # reiniciar
docker compose down               # parar
docker compose up -d --build      # atualizar após mudar código
```

Auto-start: tudo tem `restart: unless-stopped` — VPS reinicia, tudo volta sozinho.

Atualizar código: `scp -r` de novo do PC → `docker compose up -d --build`.

## Problemas comuns

- **Certificado não emite:** DNS ainda propagando (espere ~10 min) ou registro A errado — teste `ping app.seudominio.com` do seu PC e confira o IP.
- **Sala abre mas sem vídeo/áudio:** portas UDP 50000–60000 fechadas (refaça o passo 2) ou secret diferente entre `.env` e `livekit.yaml`.
- **"Servidor de mídia não configurado":** `.env` sem as 3 variáveis LIVEKIT_*.
- **Rede corporativa/hotel bloqueando:** sem TURN/TLS alguns firewalls muito restritivos falham; o fallback TCP 7881 cobre a maioria. Se algum amigo específico não conectar, me chama que adicionamos TURN.

## E a NAS?

Aposentada deste projeto (pode desligar o container e o playit):

```bash
# na NAS:
cd ~/resenhacast && docker compose down
```
