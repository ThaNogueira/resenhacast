# COMO COLOCAR O RESENHACAST NA MINHA NAS — PASSO A PASSO PARA BURRO

Guia para **Linux com CasaOS**. Nenhum conhecimento prévio assumido.
Tempo estimado: 15 minutos. Tudo é copiar e colar.

---

## 0. O que você precisa

- A NAS ligada, com CasaOS instalado e na mesma rede que seu PC.
- O usuário e a senha do Linux da NAS (os mesmos que você usou quando instalou o CasaOS).
- A pasta `resenhacast/` (este projeto) no seu PC.

---

## 1. Descobrir o IP da NAS

É o mesmo endereço que você usa para abrir o CasaOS no navegador.
Olhe a barra de endereços quando o CasaOS está aberto: `http://192.168.1.100` → o IP é `192.168.1.100`.

Se não souber, no seu PC Windows abra o **PowerShell** e rode:

```powershell
ping casaos.local
```

Ou entre no painel do seu roteador (geralmente `http://192.168.1.1` ou `http://192.168.0.1`) e procure a lista de dispositivos conectados.

**Anote esse IP.** Nos comandos abaixo, troque `IP-DA-NAS` por ele.

---

## 2. Conectar na NAS por SSH

No seu PC Windows, abra o **PowerShell** e rode (troque `usuario` pelo seu usuário do CasaOS/Linux):

```powershell
ssh usuario@IP-DA-NAS
```

Na primeira vez ele pergunta `Are you sure you want to continue connecting?` → digite `yes` e Enter. Depois digite sua senha (ela não aparece enquanto você digita — é normal).

Se aparecer `usuario@nomedanas:~$`, você está dentro. Todos os comandos a partir daqui são **dentro do SSH**, exceto quando eu avisar.

---

## 3. Verificar Docker e Docker Compose

O CasaOS já instala o Docker. Confirme:

```bash
docker --version
docker compose version
```

- Se os dois responderem com uma versão → pule para o passo 4.
- Se `docker` não existir (raríssimo com CasaOS):

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
```

Depois saia (`exit`) e conecte por SSH de novo.

- Se só o `docker compose` falhar:

```bash
sudo mkdir -p /usr/local/lib/docker/cli-plugins
sudo curl -SL https://github.com/docker/compose/releases/latest/download/docker-compose-linux-x86_64 -o /usr/local/lib/docker/cli-plugins/docker-compose
sudo chmod +x /usr/local/lib/docker/cli-plugins/docker-compose
docker compose version
```

> Sua NAS é ARM (Raspberry Pi etc.)? Troque `x86_64` por `aarch64` no comando acima. Para saber: `uname -m`.

---

## 4. Copiar o projeto para a NAS

**No seu PC** (PowerShell, **fora** do SSH), na pasta onde está o projeto:

```powershell
scp -r .\resenhacast usuario@IP-DA-NAS:~/
```

Digite a senha. Isso cria a pasta `/home/usuario/resenhacast` na NAS.

(Alternativa sem terminal: compacte a pasta em .zip, envie pelo app **Files** do CasaOS e descompacte — mas o `scp` é mais rápido.)

---

## 5. Configurar o `.env`

De volta **no SSH da NAS**:

```bash
cd ~/resenhacast
cp .env.example .env
```

Pronto. Para o uso básico **não precisa editar nada** — os padrões funcionam (porta 3000, STUN público). Se um dia quiser editar: `nano .env` (salvar: Ctrl+O, Enter; sair: Ctrl+X).

---

## 6. Iniciar

```bash
cd ~/resenhacast
docker compose up -d --build
```

A primeira vez demora alguns minutos (baixa a imagem do Node e compila o projeto). Quando voltar para o prompt sem erro, está no ar.

---

## 7. Verificar se está funcionando

Ainda no SSH:

```bash
docker compose ps
```

Deve mostrar `resenhacast` com estado `Up` (e depois de ~30s, `healthy`).

```bash
curl http://localhost:3000/health
```

Deve responder: `{"ok":true,"rooms":0,"peers":0,...}`

Agora, **no navegador do seu PC**:

```
http://IP-DA-NAS:3000
```

Deve aparecer a tela do RESENHACAST. 🎉

> ⚠️ **Antes de testar o compartilhamento de tela, leia o passo 12.** Ele funciona, mas navegadores exigem HTTPS para capturar tela — tem um truque de 1 minuto para rede local.

---

## 8. Ver os logs

```bash
cd ~/resenhacast
docker compose logs -f
```

Você verá coisas como:

```
19:02:11 INFO  ResenhaCast no ar → http://0.0.0.0:3000
19:02:45 INFO  [K7X9P2] sala criada
19:03:10 INFO  [K7X9P2] viewer entrou (1 assistindo)
19:03:15 INFO  [K7X9P2] transmissão INICIADA
```

Sair dos logs: `Ctrl+C` (não para o servidor, só sai da tela de logs).
Quer mais detalhe (cada SDP/ICE)? Mude `LOG_LEVEL=debug` no `.env` e reinicie (passo 9).

---

## 9. Reiniciar

```bash
cd ~/resenhacast
docker compose restart
```

## 10. Parar

```bash
cd ~/resenhacast
docker compose down
```

## 11. Atualizar quando o código mudar

No PC, copie de novo (passo 4) ou só os arquivos alterados. Depois, no SSH:

```bash
cd ~/resenhacast
docker compose up -d --build
```

O `--build` recompila e troca o container sem você precisar parar nada antes.

---

## 12. HTTPS para o compartilhamento de tela (IMPORTANTE)

Navegadores só liberam a captura de tela (`getDisplayMedia`) em **contexto seguro**: `https://` ou `localhost`. Como você acessa `http://IP-DA-NAS:3000`, o botão de compartilhar seria bloqueado **na máquina de quem transmite** (assistir funciona normal).

Duas soluções — escolha uma:

### Opção A — Certificado local (recomendada: funciona para todo mundo na rede)

No SSH da NAS:

```bash
cd ~/resenhacast
mkdir -p certs
openssl req -x509 -newkey rsa:2048 -nodes -days 3650 \
  -keyout certs/key.pem -out certs/cert.pem -subj "/CN=resenhacast"
sed -i 's|^#SSL_CERT_FILE=|SSL_CERT_FILE=|; s|^#SSL_KEY_FILE=|SSL_KEY_FILE=|' .env
docker compose up -d --build
```

Agora acesse com **https**: `https://IP-DA-NAS:3000`.
O navegador vai reclamar "conexão não é particular" (o certificado é seu, não de uma autoridade) → clique **Avançado → Continuar mesmo assim**. Só precisa aceitar uma vez por dispositivo. Depois disso, captura de tela e microfone funcionam.

### Opção B — Flag do Chrome (só na máquina que transmite)

1. No Chrome/Edge de quem vai transmitir, abra: `chrome://flags/#unsafely-treat-insecure-origin-as-secure`
2. No campo, digite: `http://IP-DA-NAS:3000`
3. Mude para **Enabled** e clique **Relaunch**.

Quem só assiste não precisa de nada.

> Para acessar de fora de casa com HTTPS de verdade (sem aviso do navegador), veja `ACESSO-EXTERNO.md`.

---

## 13. Iniciar automaticamente quando a NAS ligar

Já está quase pronto: o `docker-compose.yml` usa `restart: unless-stopped`, então o Docker religa o ResenhaCast sozinho. Só garanta que o **Docker** inicia com o sistema (no CasaOS já vem assim, mas custa nada confirmar):

```bash
sudo systemctl enable docker
```

Teste final: reinicie a NAS (`sudo reboot`), espere uns 2 minutos e abra `http://IP-DA-NAS:3000`. Deve estar no ar sem você tocar em nada.

> A partir daqui você **nunca mais precisa de SSH** para o dia a dia. NAS liga → Docker sobe → ResenhaCast no ar.

---

## 14. (Opcional) Ícone no painel do CasaOS

No CasaOS: **+** → **Add external link** → nome `ResenhaCast`, URL `http://IP-DA-NAS:3000`. Vira um atalho bonito no dashboard.

---

## Deu problema?

Abra o `TROUBLESHOOTING.md` — tem o diagnóstico de cada sintoma com os comandos prontos.
