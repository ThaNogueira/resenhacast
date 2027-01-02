import { createRemoteAsyncBridge } from './discordRemoteBridge.js';
import { startDiscordBot } from './discordBot.js';

const internalUrl = (process.env.RESENHACAST_INTERNAL_URL || 'http://resenhacast:3000').trim();
const bridgeSecret = (process.env.DISCORD_BRIDGE_SECRET || '').trim();
const botToken = (process.env.DISCORD_BOT_TOKEN || '').trim();

if (!botToken) {
  console.error('[ResenhaX] DISCORD_BOT_TOKEN ausente. Encerrando processo do bot.');
  process.exit(1);
}
if (!bridgeSecret) {
  console.error('[ResenhaX] DISCORD_BRIDGE_SECRET ausente. Defina o segredo compartilhado entre ResenhaCast e ResenhaX.');
  process.exit(1);
}

console.log(`[ResenhaX] Iniciando bot standalone → ponte interna em ${internalUrl}`);
const bridge = createRemoteAsyncBridge(internalUrl, bridgeSecret);
const handle = startDiscordBot(bridge);

async function shutdown(sig: string) {
  console.log(`[ResenhaX] Recebido ${sig}, encerrando bot…`);
  try {
    await handle?.stop();
  } finally {
    process.exit(0);
  }
}

process.on('SIGINT', () => { void shutdown('SIGINT'); });
process.on('SIGTERM', () => { void shutdown('SIGTERM'); });
