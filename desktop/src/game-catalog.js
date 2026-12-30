'use strict';

// Curated Discord-style detectable PC games catalog + non-game exclusion sets.
// Strictly detects games (no browsers, IDEs, chat clients, launchers, or desktop utilities).
// Steam games not listed here are ALSO auto-detected via steamapps/appmanifest_*.acf,
// and Epic / Xbox / GOG / EA / Ubisoft library folder games are auto-detected by install folder.

const NON_GAME_EXES = new Set([
  // Browsers
  'chrome.exe', 'msedge.exe', 'msedgewebview2.exe', 'firefox.exe', 'brave.exe',
  'opera.exe', 'operagx.exe', 'vivaldi.exe', 'arc.exe', 'zen.exe', 'waterfox.exe', 'iexplore.exe',
  // Chat, VoIP & Social
  'resenhacast.exe', 'electron.exe', 'discord.exe', 'discordptb.exe', 'discordcanary.exe',
  'slack.exe', 'teams.exe', 'ms-teams.exe', 'telegram.exe', 'whatsapp.exe', 'signal.exe',
  'skype.exe', 'ts3client_win64.exe', 'teamspeak.exe', 'mumble.exe', 'element.exe',
  // Game Launchers & Storefronts (pure launchers, NOT games)
  'steam.exe', 'steamservice.exe', 'steamwebhelper.exe', 'gameoverlayui.exe', 'gameoverlayui64.exe',
  'epicgameslauncher.exe', 'epicwebhelper.exe', 'eosoverlayrenderer-win64-shipping.exe', 'eosoverlayrenderer-win32-shipping.exe',
  'riotclientservices.exe', 'riotclientux.exe', 'riotclientuxrender.exe', 'riotclientcrashhandler.exe',
  'battle.net.exe', 'agent.exe', 'blizzarderror.exe',
  'eadesktop.exe', 'eabackgroundservice.exe', 'ealocalhostsvc.exe', 'eacefsubproc.exe', 'link2ea.exe', 'origin.exe',
  'upc.exe', 'ubisoftconnect.exe', 'ubisoftgamelauncher.exe', 'ubisoftgamelauncher64.exe', 'uplaywebcore.exe',
  'galaxyclient.exe', 'galaxyclienthelper.exe', 'gog galaxy.exe',
  'xboxpcapp.exe', 'xboxappservices.exe', 'gamingservices.exe', 'gamingservicesnet.exe', 'gamebar.exe', 'gamebarftserver.exe',
  'playnite.desktopapp.exe', 'playnite.fullscreenapp.exe', 'itch.exe',
  'curseforge.exe', 'overwolf.exe', 'overwolfbrowser.exe', 'overwolfhelper.exe', 'overwolfhelper64.exe',
  'modrinth app.exe', 'prismlauncher.exe', 'multimc.exe', 'tlauncher.exe', 'lunar client.exe', 'badlion client.exe',
  'blitz.exe', 'porofessor.exe', 'u.gg.exe', 'mobalytics.exe', 'op.gg.exe', 'wegame.exe',
  'hyp.exe', 'launcher.exe', 'gamelauncher.exe', 'patcher.exe', 'updater.exe',
  // Anti-cheat, Crash Handlers & Subprocesses
  'vgc.exe', 'vgtray.exe', 'easyanticheat.exe', 'easyanticheat_eos.exe', 'start_protected_game.exe',
  'beservice.exe', 'beservice_x64.exe', 'battleye.exe', 'punkbuster.exe', 'pbsvc.exe',
  'crashpad_handler.exe', 'crashpad_handler64.exe', 'unitycrashhandler64.exe', 'unitycrashhandler32.exe',
  'crashreportclient.exe', 'crashreportclienteditor.exe', 'crashsender1403.exe', 'bugsplathd64.exe', 'bugsplat.exe',
  'cefprocess.exe', 'zfgamebrowser.exe', 'subprocess.exe', 'cefsharp.browsersubprocess.exe',
  'unins000.exe', 'unins001.exe', 'setup.exe', 'install.exe', 'dxsetup.exe', 'vcredist_x64.exe', 'vc_redist.x64.exe',
  // Non-Game Steam Tools / Desktop Utilities (never show as "Playing")
  'wallpaper32.exe', 'wallpaper64.exe', 'ui32.exe', 'webwallpaper32.exe',
  'losslessscaling.exe', 'soundpad.exe', 'borderlessgaming.exe', 'translucenttb.exe', 'lively.exe',
  'sharex.exe', 'lightshot.exe', 'greenshot.exe', 'obs64.exe', 'obs32.exe', 'streamlabs obs.exe',
  'prism live studio.exe', 'nvidia share.exe', 'nvidia overlay.exe', 'nvcontainer.exe', 'amddvr.exe', 'radeonsoftware.exe',
  'msiafterburner.exe', 'rtss.exe', 'rtsshooksloader64.exe', 'hwinfo64.exe', 'cpuz.exe', 'gpuz.exe',
  'ds4windows.exe', 'rewasd.exe', 'joytokey.exe', 'antimicrox.exe', 'vjoy.exe',
  'autohotkey.exe', 'autohotkey64.exe', 'powertoys.exe', 'everything.exe', '7zfm.exe', 'winrar.exe',
  'spotify.exe', 'itunes.exe', 'applemusic.exe', 'vlc.exe', 'mpv.exe', 'mpc-hc64.exe', 'potplayermini64.exe',
  // Dev, Office & Creative Apps
  'code.exe', 'cursor.exe', 'antigravity.exe', 'windsurf.exe', 'devenv.exe', 'rider64.exe', 'idea64.exe', 'pycharm64.exe',
  'sublime_text.exe', 'notepad++.exe', 'notepad.exe', 'windowsterminal.exe', 'powershell.exe', 'pwsh.exe', 'cmd.exe',
  'git.exe', 'node.exe', 'python.exe', 'pythonw.exe', 'docker desktop.exe', 'wsl.exe',
  'blender.exe', 'unity.exe', 'unrealeditor.exe', 'godot.exe',
  'photoshop.exe', 'illustrator.exe', 'afterfx.exe', 'premiere pro.exe', 'resolve.exe', 'figma.exe', 'canva.exe',
  'flash studio.exe', 'bambu-studio.exe', 'orca-slicer.exe', 'cura.exe', 'prusaslicer.exe',
  'winword.exe', 'excel.exe', 'powerpnt.exe', 'onenote.exe', 'outlook.exe', 'acrobat.exe', 'notion.exe', 'obsidian.exe',
  'chatgpt.exe', 'claude.exe',
]);

// Substring tokens in executable names that mark helper/crash/redist binaries inside game folders
const HELPER_EXE_PATTERNS = [
  /crash/i,
  /anti[-_]?cheat/i,
  /battleye/i,
  /^beservice/i,
  /^eac[_-]/i,
  /unins\d+/i,
  /redist/i,
  /dxsetup/i,
  /cefprocess/i,
  /browsersubprocess/i,
  /webhelper/i,
  /zfgamebrowser/i,
  /benchmark/i,
  /config(?:uration)?\.exe$/i,
  /updater\.exe$/i,
  /patcher\.exe$/i,
  /reporter\.exe$/i,
];

// Non-game Steam AppIDs (Wallpaper Engine, Soundpad, Lossless Scaling, OBS, Blender, VR runtimes, etc.)
const NON_GAME_STEAM_APP_IDS = new Set([
  '431960',  // Wallpaper Engine
  '629520',  // Soundpad
  '993090',  // Lossless Scaling
  '388080',  // Borderless Gaming
  '1905180', // OBS Studio
  '365670',  // Blender
  '228980',  // Steamworks Common Redistributables
  '250820',  // SteamVR
  '996580',  // Crosshair X
  '1366800', // Crosshair V2
  '1472720', // Controller Companion / DSX
  '1812620', // DSX
  '1283970', // YoloMouse
]);

// Curated detectable games:
// - id: canonical stable game identifier (preserves startedAt across lobby -> match executable transitions!)
// - name: clean display title shown on profile & member list
// - exes: lowercase executable basenames
// - pathIncludes: optional lowercase substring required in full normalized path (with '/' separators) for ambiguous exe names
// - details: optional default state (e.g. LoL lobby vs match)
// - priority: higher wins when multiple executables of the same or different games run (default 100)
// - steamAppId: optional Steam AppID for Steam store link & local librarycache icon lookup
// - builtinIcon: optional built-in crisp icon renderer ('minecraft') when exe icon is generic
const DETECTABLE_GAMES = [
  // Riot Games
  { id: 'league-of-legends', name: 'League of Legends', exes: ['league of legends.exe'], details: 'Em partida', priority: 110 },
  { id: 'league-of-legends', name: 'League of Legends', exes: ['leagueclientux.exe', 'leagueclient.exe'], details: 'No cliente', priority: 75 },
  { id: 'valorant', name: 'VALORANT', exes: ['valorant-win64-shipping.exe', 'valorant.exe'], priority: 110 },
  { id: '2xko', name: '2XKO', exes: ['2xko-win64-shipping.exe', 'lion-win64-shipping.exe'], priority: 105 },
  { id: 'legends-of-runeterra', name: 'Legends of Runeterra', exes: ['lor.exe'], pathIncludes: 'riot', priority: 100 },

  // Valve
  { id: 'cs2', name: 'Counter-Strike 2', exes: ['cs2.exe'], steamAppId: '730', priority: 110 },
  { id: 'csgo', name: 'Counter-Strike: Global Offensive', exes: ['csgo.exe'], steamAppId: '730', priority: 105 },
  { id: 'dota2', name: 'Dota 2', exes: ['dota2.exe'], steamAppId: '570', priority: 110 },
  { id: 'deadlock', name: 'Deadlock', exes: ['project8.exe', 'deadlock.exe'], steamAppId: '1422450', priority: 110 },
  { id: 'tf2', name: 'Team Fortress 2', exes: ['tf_win64.exe'], steamAppId: '440', priority: 105 },
  { id: 'tf2-legacy', name: 'Team Fortress 2', exes: ['hl2.exe'], pathIncludes: 'team fortress 2', steamAppId: '440', priority: 105 },
  { id: 'l4d2', name: 'Left 4 Dead 2', exes: ['left4dead2.exe'], steamAppId: '550', priority: 105 },
  { id: 'portal2', name: 'Portal 2', exes: ['portal2.exe'], steamAppId: '620', priority: 100 },
  { id: 'gmod', name: "Garry's Mod", exes: ['gmod.exe'], steamAppId: '4000', priority: 105 },
  { id: 'half-life-alyx', name: 'Half-Life: Alyx', exes: ['hlvr.exe'], steamAppId: '546560', priority: 105 },

  // Activision / Blizzard
  { id: 'call-of-duty', name: 'Call of Duty®', exes: ['cod.exe', 'cod24-cod.exe', 'cod23-cod.exe', 'cod22-cod.exe'], steamAppId: '1938090', priority: 110 },
  { id: 'cod-mw3', name: 'Call of Duty®: Modern Warfare® III', exes: ['mw3.exe', 'iw9.exe'], priority: 108 },
  { id: 'cod-warzone', name: 'Call of Duty®: Warzone™', exes: ['modernwarfare.exe'], priority: 108 },
  { id: 'cod-bo6', name: 'Call of Duty®: Black Ops 6', exes: ['blackops6.exe'], steamAppId: '2933620', priority: 110 },
  { id: 'cod-bo3', name: 'Call of Duty®: Black Ops III', exes: ['blackops3.exe'], steamAppId: '311210', priority: 105 },
  { id: 'overwatch-2', name: 'Overwatch 2', exes: ['overwatch.exe'], steamAppId: '2357570', priority: 110 },
  { id: 'diablo-iv', name: 'Diablo IV', exes: ['diablo iv.exe'], steamAppId: '2344520', priority: 110 },
  { id: 'world-of-warcraft', name: 'World of Warcraft', exes: ['wow.exe', 'wowclassic.exe', 'wowt.exe'], priority: 110 },
  { id: 'hearthstone', name: 'Hearthstone', exes: ['hearthstone.exe'], priority: 105 },
  { id: 'starcraft-ii', name: 'StarCraft II', exes: ['sc2_x64.exe', 'sc2.exe'], priority: 105 },
  { id: 'heroes-of-the-storm', name: 'Heroes of the Storm', exes: ['heroesofthestorm_x64.exe'], priority: 105 },

  // Epic / Battle Royale / Competitive Shooters
  { id: 'fortnite', name: 'Fortnite', exes: ['fortniteclient-win64-shipping.exe'], priority: 110 },
  { id: 'rocket-league', name: 'Rocket League', exes: ['rocketleague.exe'], steamAppId: '252950', priority: 108 },
  { id: 'fall-guys', name: 'Fall Guys', exes: ['fallguys_client_game.exe'], priority: 105 },
  { id: 'apex-legends', name: 'Apex Legends', exes: ['r5apex.exe', 'r5apex_dx12.exe'], steamAppId: '1172470', priority: 110 },
  { id: 'pubg', name: 'PUBG: BATTLEGROUNDS', exes: ['tslgame.exe'], steamAppId: '578080', priority: 110 },
  { id: 'rainbow-six-siege', name: "Tom Clancy's Rainbow Six Siege", exes: ['rainbowsix.exe', 'rainbowsix_vulkan.exe', 'rainbowsix_dx11.exe'], steamAppId: '359550', priority: 110 },
  { id: 'marvel-rivals', name: 'Marvel Rivals', exes: ['marvel-win64-shipping.exe', 'marvelrivals-win64-shipping.exe'], steamAppId: '2767030', priority: 110 },
  { id: 'the-finals', name: 'THE FINALS', exes: ['discovery.exe'], pathIncludes: 'the finals', steamAppId: '2073850', priority: 108 },
  { id: 'escape-from-tarkov', name: 'Escape from Tarkov', exes: ['escapefromtarkov.exe'], priority: 110 },
  { id: 'arena-breakout', name: 'Arena Breakout: Infinite', exes: ['uagame.exe'], pathIncludes: 'arena breakout', priority: 105 },
  { id: 'delta-force', name: 'Delta Force', exes: ['deltaforceclient-win64-shipping.exe'], steamAppId: '2507950', priority: 108 },
  { id: 'strinova', name: 'Strinova', exes: ['strinova-win64-shipping.exe'], steamAppId: '1282270', priority: 105 },
  { id: 'fragpunk', name: 'FragPunk', exes: ['fragpunk.exe', 'badguitar-win64-shipping.exe'], steamAppId: '2943650', priority: 105 },
  { id: 'halo-infinite', name: 'Halo Infinite', exes: ['haloinfinite.exe'], steamAppId: '1240440', priority: 108 },
  { id: 'destiny-2', name: 'Destiny 2', exes: ['destiny2.exe'], steamAppId: '1085660', priority: 108 },
  { id: 'warframe', name: 'Warframe', exes: ['warframe.x64.exe'], steamAppId: '230410', priority: 108 },
  { id: 'helldivers-2', name: 'HELLDIVERS™ 2', exes: ['helldivers2.exe'], steamAppId: '553850', priority: 110 },
  { id: 'hunt-showdown', name: 'Hunt: Showdown 1896', exes: ['huntgame.exe'], steamAppId: '594650', priority: 108 },
  { id: 'dayz', name: 'DayZ', exes: ['dayz_x64.exe'], steamAppId: '221100', priority: 108 },
  { id: 'rust', name: 'Rust', exes: ['rustclient.exe'], steamAppId: '252490', priority: 110 },

  // Minecraft & Sandbox / Platforms
  { id: 'minecraft', name: 'Minecraft', exes: ['minecraft.windows.exe'], builtinIcon: 'minecraft', priority: 110 },
  { id: 'minecraft-dungeons', name: 'Minecraft Dungeons', exes: ['dungeons-win64-shipping.exe', 'dungeons.exe'], pathIncludes: 'dungeons', priority: 105 },
  { id: 'roblox', name: 'Roblox', exes: ['robloxplayerbeta.exe', 'windows10universal.exe'], priority: 108 },
  { id: 'terraria', name: 'Terraria', exes: ['terraria.exe'], steamAppId: '105600', priority: 108 },
  { id: 'tmodloader', name: 'tModLoader', exes: ['dotnet.exe'], pathIncludes: 'tmodloader', steamAppId: '1281930', priority: 105 },
  { id: 'stardew-valley', name: 'Stardew Valley', exes: ['stardew valley.exe', 'stardewmoddingapi.exe'], steamAppId: '413150', priority: 108 },
  { id: 'core-keeper', name: 'Core Keeper', exes: ['corekeeper.exe'], steamAppId: '1621690', priority: 105 },
  { id: 'palworld', name: 'Palworld', exes: ['palworld-win64-shipping.exe'], steamAppId: '1623730', priority: 108 },
  { id: 'valheim', name: 'Valheim', exes: ['valheim.exe'], steamAppId: '892970', priority: 108 },
  { id: 'enshrouded', name: 'Enshrouded', exes: ['enshrouded.exe'], steamAppId: '1203620', priority: 105 },
  { id: 'vrising', name: 'V Rising', exes: ['vrising.exe'], steamAppId: '1604030', priority: 105 },
  { id: 'ark-sa', name: 'ARK: Survival Ascended', exes: ['arkascended.exe'], steamAppId: '2399830', priority: 108 },
  { id: 'ark-se', name: 'ARK: Survival Evolved', exes: ['shootergame.exe'], pathIncludes: 'ark', steamAppId: '346110', priority: 105 },
  { id: 'project-zomboid', name: 'Project Zomboid', exes: ['projectzomboid64.exe', 'projectzomboid32.exe'], steamAppId: '108600', priority: 108 },
  { id: '7-days-to-die', name: '7 Days to Die', exes: ['7daystodie.exe'], steamAppId: '251570', priority: 105 },
  { id: 'sons-of-the-forest', name: 'Sons Of The Forest', exes: ['sonsoftheforest.exe'], steamAppId: '1326470', priority: 105 },
  { id: 'the-forest', name: 'The Forest', exes: ['theforest.exe'], steamAppId: '242760', priority: 105 },
  { id: 'subnautica', name: 'Subnautica', exes: ['subnautica.exe'], steamAppId: '264710', priority: 105 },
  { id: 'satisfactory', name: 'Satisfactory', exes: ['factorygame-win64-shipping.exe', 'factorygamesteam-win64-shipping.exe'], steamAppId: '526870', priority: 108 },
  { id: 'factorio', name: 'Factorio', exes: ['factorio.exe'], steamAppId: '427520', priority: 108 },
  { id: 'no-mans-sky', name: "No Man's Sky", exes: ['nms.exe'], steamAppId: '275850', priority: 105 },
  { id: 'dont-starve-together', name: "Don't Starve Together", exes: ['dontstarve_steam_x64.exe', 'dontstarve_steam.exe'], steamAppId: '322330', priority: 105 },

  // HoYoverse / Kuro / Anime RPGs
  { id: 'genshin-impact', name: 'Genshin Impact', exes: ['genshinimpact.exe', 'yuanshen.exe'], priority: 110 },
  { id: 'honkai-star-rail', name: 'Honkai: Star Rail', exes: ['starrail.exe'], priority: 110 },
  { id: 'zenless-zone-zero', name: 'Zenless Zone Zero', exes: ['zenlesszonezero.exe'], priority: 110 },
  { id: 'honkai-impact-3rd', name: 'Honkai Impact 3rd', exes: ['bh3.exe'], priority: 105 },
  { id: 'wuthering-waves', name: 'Wuthering Waves', exes: ['client-win64-shipping.exe'], pathIncludes: 'wuthering waves', priority: 110 },
  { id: 'nikke', name: 'GODDESS OF VICTORY: NIKKE', exes: ['nikke.exe'], priority: 105 },
  { id: 'solo-leveling', name: 'Solo Leveling: ARISE', exes: ['sololevelingarise.exe'], priority: 105 },

  // FromSoftware & Souls-like / Action RPGs
  { id: 'elden-ring', name: 'ELDEN RING™', exes: ['eldenring.exe'], steamAppId: '1245620', priority: 110 },
  { id: 'elden-ring-nightreign', name: 'ELDEN RING NIGHTREIGN', exes: ['nightreign.exe'], steamAppId: '2622380', priority: 110 },
  { id: 'dark-souls-3', name: 'DARK SOULS™ III', exes: ['darksoulsiii.exe'], steamAppId: '374320', priority: 108 },
  { id: 'dark-souls-remastered', name: 'DARK SOULS™: REMASTERED', exes: ['darksoulsremastered.exe'], steamAppId: '570940', priority: 108 },
  { id: 'dark-souls-2', name: 'DARK SOULS™ II: Scholar of the First Sin', exes: ['darksoulsii.exe'], steamAppId: '335300', priority: 105 },
  { id: 'sekiro', name: 'Sekiro™: Shadows Die Twice', exes: ['sekiro.exe'], steamAppId: '814380', priority: 108 },
  { id: 'armored-core-6', name: 'ARMORED CORE™ VI FIRES OF RUBICON™', exes: ['armoredcore6.exe'], steamAppId: '1888160', priority: 108 },
  { id: 'lies-of-p', name: 'Lies of P', exes: ['lop-win64-shipping.exe'], steamAppId: '1627720', priority: 105 },
  { id: 'black-myth-wukong', name: 'Black Myth: Wukong', exes: ['b1-win64-shipping.exe'], steamAppId: '2358720', priority: 110 },
  { id: 'baldurs-gate-3', name: "Baldur's Gate 3", exes: ['bg3.exe', 'bg3_dx11.exe'], steamAppId: '1086940', priority: 110 },
  { id: 'cyberpunk-2077', name: 'Cyberpunk 2077', exes: ['cyberpunk2077.exe'], steamAppId: '1091500', priority: 110 },
  { id: 'witcher-3', name: 'The Witcher 3: Wild Hunt', exes: ['witcher3.exe'], steamAppId: '292030', priority: 108 },
  { id: 'skyrim-se', name: 'The Elder Scrolls V: Skyrim Special Edition', exes: ['skyrimse.exe', 'skse64_loader.exe'], steamAppId: '489830', priority: 105 },
  { id: 'fallout-4', name: 'Fallout 4', exes: ['fallout4.exe'], steamAppId: '377160', priority: 105 },
  { id: 'starfield', name: 'Starfield', exes: ['starfield.exe'], steamAppId: '1716740', priority: 105 },
  { id: 'kingdom-come-2', name: 'Kingdom Come: Deliverance II', exes: ['kingdomcome.exe'], pathIncludes: 'deliverance ii', steamAppId: '1771300', priority: 108 },
  { id: 'hogwarts-legacy', name: 'Hogwarts Legacy', exes: ['hogwartslegacy.exe'], steamAppId: '990080', priority: 108 },
  { id: 'monster-hunter-wilds', name: 'Monster Hunter Wilds', exes: ['monsterhunterwilds.exe'], steamAppId: '2246340', priority: 110 },
  { id: 'monster-hunter-world', name: 'Monster Hunter: World', exes: ['monsterhunterworld.exe'], steamAppId: '582010', priority: 108 },
  { id: 'monster-hunter-rise', name: 'Monster Hunter Rise', exes: ['monsterhunterrise.exe'], steamAppId: '1446780', priority: 108 },
  { id: 'dragons-dogma-2', name: "Dragon's Dogma 2", exes: ['dd2.exe'], steamAppId: '2054970', priority: 105 },
  { id: 'path-of-exile-2', name: 'Path of Exile 2', exes: ['pathofexile2.exe', 'pathofexile2_x64.exe', 'pathofexilesteam.exe'], pathIncludes: 'path of exile 2', steamAppId: '2694490', priority: 112 },
  { id: 'path-of-exile', name: 'Path of Exile', exes: ['pathofexile.exe', 'pathofexile_x64.exe', 'pathofexilesteam.exe'], steamAppId: '238960', priority: 108 },
  { id: 'last-epoch', name: 'Last Epoch', exes: ['last epoch.exe'], steamAppId: '899770', priority: 105 },

  // Rockstar & Open World / Sony PC
  { id: 'gta-v', name: 'Grand Theft Auto V', exes: ['gta5.exe', 'gta5_enhanced.exe'], steamAppId: '271590', priority: 110 },
  { id: 'fivem', name: 'FiveM (GTA RP)', exes: ['fivem.exe', 'fivem_b3095_gtaprocess.exe', 'fivem_b2944_gtaprocess.exe', 'fivem_b2802_gtaprocess.exe', 'fivem_gtaprocess.exe'], priority: 112 },
  { id: 'rdr2', name: 'Red Dead Redemption 2', exes: ['rdr2.exe'], steamAppId: '1174180', priority: 110 },
  { id: 'god-of-war', name: 'God of War', exes: ['gow.exe'], steamAppId: '1593500', priority: 108 },
  { id: 'god-of-war-ragnarok', name: 'God of War Ragnarök', exes: ['gowr.exe'], steamAppId: '2322010', priority: 108 },
  { id: 'ghost-of-tsushima', name: "Ghost of Tsushima DIRECTOR'S CUT", exes: ['ghostoftsushima.exe'], steamAppId: '2215430', priority: 108 },
  { id: 'spider-man', name: 'Marvel’s Spider-Man Remastered', exes: ['spider-man.exe'], steamAppId: '1817070', priority: 108 },
  { id: 'spider-man-2', name: 'Marvel’s Spider-Man 2', exes: ['spider-man2.exe'], steamAppId: '2651280', priority: 108 },
  { id: 'tlou-part-1', name: 'The Last of Us™ Part I', exes: ['tlou-i.exe', 'tlou-i-l.exe'], steamAppId: '1888930', priority: 108 },
  { id: 'horizon-forbidden-west', name: 'Horizon Forbidden West™', exes: ['horizonforbiddenwest.exe'], steamAppId: '2420110', priority: 105 },
  { id: 'stellar-blade', name: 'Stellar Blade™', exes: ['sb-win64-shipping.exe'], priority: 105 },
  { id: 'death-stranding', name: 'DEATH STRANDING', exes: ['ds.exe'], pathIncludes: 'death stranding', steamAppId: '1850570', priority: 105 },

  // Horror / Co-op Friendslop / Party Hits
  { id: 'dead-by-daylight', name: 'Dead by Daylight', exes: ['deadbydaylight-win64-shipping.exe', 'deadbydaylight-egs-shipping.exe'], steamAppId: '381210', priority: 110 },
  { id: 'phasmophobia', name: 'Phasmophobia', exes: ['phasmophobia.exe'], steamAppId: '739630', priority: 108 },
  { id: 'lethal-company', name: 'Lethal Company', exes: ['lethal company.exe'], steamAppId: '1966720', priority: 108 },
  { id: 'repo', name: 'R.E.P.O.', exes: ['repo.exe'], steamAppId: '3241660', priority: 108 },
  { id: 'content-warning', name: 'Content Warning', exes: ['content warning.exe'], steamAppId: '2881650', priority: 108 },
  { id: 'lockdown-protocol', name: 'LOCKDOWN Protocol', exes: ['lockdownprotocol-win64-shipping.exe'], steamAppId: '2780980', priority: 105 },
  { id: 'chained-together', name: 'Chained Together', exes: ['chainedtogether-win64-shipping.exe'], steamAppId: '2567870', priority: 105 },
  { id: 'among-us', name: 'Among Us', exes: ['among us.exe'], steamAppId: '945360', priority: 108 },
  { id: 'goose-goose-duck', name: 'Goose Goose Duck', exes: ['goose goose duck.exe'], steamAppId: '1568590', priority: 105 },
  { id: 'party-animals', name: 'Party Animals', exes: ['partyanimals.exe'], steamAppId: '1260320', priority: 105 },
  { id: 'it-takes-two', name: 'It Takes Two', exes: ['ittakestwo.exe'], steamAppId: '1426210', priority: 108 },
  { id: 'split-fiction', name: 'Split Fiction', exes: ['splitfiction.exe'], steamAppId: '2001120', priority: 108 },
  { id: 'a-way-out', name: 'A Way Out', exes: ['awayout.exe'], steamAppId: '1222700', priority: 105 },
  { id: 'overcooked-2', name: 'Overcooked! 2', exes: ['overcooked2.exe'], steamAppId: '728880', priority: 105 },
  { id: 'pummel-party', name: 'Pummel Party', exes: ['pummelparty.exe'], steamAppId: '880940', priority: 105 },
  { id: 'buckshot-roulette', name: 'Buckshot Roulette', exes: ['buckshot roulette.exe'], steamAppId: '2835570', priority: 105 },
  { id: 'liars-bar', name: "Liar's Bar", exes: ["liar's bar.exe", 'liarsbar.exe'], steamAppId: '3097560', priority: 105 },
  { id: 'webbed-webfishing', name: 'WEBFISHING', exes: ['webfishing.exe'], steamAppId: '3146520', priority: 105 },
  { id: 'vrchat', name: 'VRChat', exes: ['vrchat.exe'], steamAppId: '438100', priority: 108 },
  { id: 're4-remake', name: 'Resident Evil 4', exes: ['re4.exe'], steamAppId: '2050650', priority: 108 },
  { id: 're2-remake', name: 'Resident Evil 2', exes: ['re2.exe'], steamAppId: '883710', priority: 108 },
  { id: 're-village', name: 'Resident Evil Village', exes: ['re8.exe'], steamAppId: '1196590', priority: 108 },
  { id: 'silent-hill-2', name: 'SILENT HILL 2', exes: ['sh2-win64-shipping.exe'], steamAppId: '2124490', priority: 108 },
  { id: 'outlast-trials', name: 'The Outlast Trials', exes: ['totclient-win64-shipping.exe'], steamAppId: '1304930', priority: 105 },

  // Sports, Racing & Simulators
  { id: 'ea-fc-25', name: 'EA SPORTS FC™ 25', exes: ['fc25.exe'], steamAppId: '2669320', priority: 110 },
  { id: 'ea-fc-24', name: 'EA SPORTS FC™ 24', exes: ['fc24.exe'], steamAppId: '2195250', priority: 108 },
  { id: 'fifa-23', name: 'EA SPORTS™ FIFA 23', exes: ['fifa23.exe'], steamAppId: '1811260', priority: 108 },
  { id: 'efootball', name: 'eFootball™', exes: ['efootball.exe'], steamAppId: '1665460', priority: 108 },
  { id: 'rematch', name: 'REMATCH', exes: ['runtimeclient-win64-shipping.exe', 'rematch.exe'], pathIncludes: 'rematch', steamAppId: '2138720', priority: 108 },
  { id: 'nba-2k25', name: 'NBA 2K25', exes: ['nba2k25.exe'], steamAppId: '2878980', priority: 108 },
  { id: 'forza-horizon-5', name: 'Forza Horizon 5', exes: ['forzahorizon5.exe'], steamAppId: '1551360', priority: 108 },
  { id: 'forza-horizon-4', name: 'Forza Horizon 4', exes: ['forzahorizon4.exe'], steamAppId: '1293830', priority: 105 },
  { id: 'assetto-corsa', name: 'Assetto Corsa', exes: ['acs.exe'], steamAppId: '244210', priority: 108 },
  { id: 'acc', name: 'Assetto Corsa Competizione', exes: ['ac2-win64-shipping.exe'], steamAppId: '805550', priority: 108 },
  { id: 'ets2', name: 'Euro Truck Simulator 2', exes: ['eurotrucks2.exe'], steamAppId: '227300', priority: 108 },
  { id: 'ats', name: 'American Truck Simulator', exes: ['amtrucks.exe'], steamAppId: '270880', priority: 108 },
  { id: 'beamng', name: 'BeamNG.drive', exes: ['beamng.drive.x64.exe'], steamAppId: '284160', priority: 108 },
  { id: 'f1-24', name: 'F1® 24', exes: ['f1_24.exe'], steamAppId: '2488620', priority: 108 },
  { id: 'msfs-2024', name: 'Microsoft Flight Simulator 2024', exes: ['flightsimulator2024.exe'], steamAppId: '2537590', priority: 108 },
  { id: 'msfs-2020', name: 'Microsoft Flight Simulator', exes: ['flightsimulator.exe'], steamAppId: '1250410', priority: 108 },
  { id: 'the-sims-4', name: 'The Sims™ 4', exes: ['ts4_x64.exe', 'ts4_dx9_x64.exe'], steamAppId: '1222670', priority: 108 },
  { id: 'inzoi', name: 'inZOI', exes: ['inzoi-win64-shipping.exe', 'inzoi.exe'], steamAppId: '2456740', priority: 108 },

  // Indie & Roguelike Masterpieces / Rhythm
  { id: 'balatro', name: 'Balatro', exes: ['balatro.exe'], steamAppId: '2379780', priority: 108 },
  { id: 'hollow-knight', name: 'Hollow Knight', exes: ['hollow_knight.exe'], steamAppId: '367520', priority: 108 },
  { id: 'silksong', name: 'Hollow Knight: Silksong', exes: ['hollow knight silksong.exe', 'silksong.exe'], steamAppId: '1030300', priority: 110 },
  { id: 'hades-2', name: 'Hades II', exes: ['hades2.exe'], steamAppId: '1145350', priority: 108 },
  { id: 'hades', name: 'Hades', exes: ['hades.exe'], steamAppId: '1145360', priority: 108 },
  { id: 'celeste', name: 'Celeste', exes: ['celeste.exe'], steamAppId: '504230', priority: 108 },
  { id: 'cuphead', name: 'Cuphead', exes: ['cuphead.exe'], steamAppId: '268910', priority: 108 },
  { id: 'dead-cells', name: 'Dead Cells', exes: ['deadcells.exe'], steamAppId: '588650', priority: 105 },
  { id: 'binding-of-isaac', name: 'The Binding of Isaac: Rebirth', exes: ['isaac-ng.exe'], steamAppId: '250900', priority: 108 },
  { id: 'risk-of-rain-2', name: 'Risk of Rain 2', exes: ['risk of rain 2.exe'], steamAppId: '632360', priority: 108 },
  { id: 'slay-the-spire', name: 'Slay the Spire', exes: ['slaythespire.exe'], steamAppId: '646570', priority: 105 },
  { id: 'vampire-survivors', name: 'Vampire Survivors', exes: ['vampiresurvivors.exe'], steamAppId: '1794680', priority: 105 },
  { id: 'brotato', name: 'Brotato', exes: ['brotato.exe'], steamAppId: '1942280', priority: 105 },
  { id: 'ultrakill', name: 'ULTRAKILL', exes: ['ultrakill.exe'], steamAppId: '1229490', priority: 108 },
  { id: 'undertale', name: 'UNDERTALE', exes: ['undertale.exe'], steamAppId: '391540', priority: 105 },
  { id: 'deltarune', name: 'DELTARUNE', exes: ['deltarune.exe'], steamAppId: '1671210', priority: 105 },
  { id: 'omori', name: 'OMORI', exes: ['omori.exe'], steamAppId: '1150690', priority: 105 },
  { id: 'outer-wilds', name: 'Outer Wilds', exes: ['outerwilds.exe'], steamAppId: '753640', priority: 108 },
  { id: 'disco-elysium', name: 'Disco Elysium', exes: ['disco.exe'], steamAppId: '632470', priority: 105 },
  { id: 'cult-of-the-lamb', name: 'Cult of the Lamb', exes: ['cult of the lamb.exe'], steamAppId: '1313140', priority: 105 },
  { id: 'dave-the-diver', name: 'DAVE THE DIVER', exes: ['davethediver.exe'], steamAppId: '1868140', priority: 105 },
  { id: 'subnautica-bz', name: 'Subnautica: Below Zero', exes: ['subnauticabelowzero.exe'], steamAppId: '848450', priority: 105 },
  { id: 'geometry-dash', name: 'Geometry Dash', exes: ['geometrydash.exe'], steamAppId: '322170', priority: 108 },
  { id: 'osu', name: 'osu!', exes: ['osu!.exe'], priority: 110 },
  { id: 'muse-dash', name: 'Muse Dash', exes: ['musedash.exe'], steamAppId: '774171', priority: 105 },

  // Fighting Games
  { id: 'brawlhalla', name: 'Brawlhalla', exes: ['brawlhalla.exe', 'brawlhallagame.exe'], steamAppId: '291550', priority: 108 },
  { id: 'street-fighter-6', name: 'Street Fighter™ 6', exes: ['streetfighter6.exe'], steamAppId: '1364780', priority: 108 },
  { id: 'tekken-8', name: 'TEKKEN 8', exes: ['polaristekken8-win64-shipping.exe', 'polaris-win64-shipping.exe'], pathIncludes: 'tekken 8', steamAppId: '1778820', priority: 108 },
  { id: 'guilty-gear-strive', name: 'GUILTY GEAR -STRIVE-', exes: ['ggst-win64-shipping.exe'], steamAppId: '1384160', priority: 108 },
  { id: 'mortal-kombat-1', name: 'Mortal Kombat 1', exes: ['mk12.exe'], steamAppId: '1971870', priority: 108 },
  { id: 'sparking-zero', name: 'DRAGON BALL: Sparking! ZERO', exes: ['sparkingzero-win64-shipping.exe'], steamAppId: '1790600', priority: 108 },
  { id: 'multiversus', name: 'MultiVersus', exes: ['multiversus-win64-shipping.exe'], steamAppId: '1818750', priority: 105 },

  // MMOs, Strategy & JRPGs
  { id: 'ffxiv', name: 'FINAL FANTASY XIV Online', exes: ['ffxiv_dx11.exe'], steamAppId: '39210', priority: 110 },
  { id: 'black-desert', name: 'Black Desert', exes: ['blackdesert64.exe'], steamAppId: '582660', priority: 108 },
  { id: 'throne-and-liberty', name: 'THRONE AND LIBERTY', exes: ['tl.exe'], pathIncludes: 'throne', steamAppId: '2429640', priority: 108 },
  { id: 'lost-ark', name: 'Lost Ark', exes: ['lostark.exe'], steamAppId: '1599340', priority: 108 },
  { id: 'albion-online', name: 'Albion Online', exes: ['albion-online.exe'], steamAppId: '761890', priority: 108 },
  { id: 'osrs', name: 'Old School RuneScape', exes: ['runelite.exe', 'osclient.exe'], steamAppId: '1343370', priority: 108 },
  { id: 'runescape', name: 'RuneScape', exes: ['rs2client.exe'], steamAppId: '1343400', priority: 105 },
  { id: 'tibia', name: 'Tibia', exes: ['client.exe'], pathIncludes: 'tibia', priority: 108 },
  { id: 'guild-wars-2', name: 'Guild Wars 2', exes: ['gw2-64.exe'], steamAppId: '1284210', priority: 108 },
  { id: 'eso', name: 'The Elder Scrolls Online', exes: ['eso64.exe'], steamAppId: '306130', priority: 108 },
  { id: 'war-thunder', name: 'War Thunder', exes: ['aces.exe'], pathIncludes: 'war thunder', steamAppId: '236390', priority: 108 },
  { id: 'world-of-tanks', name: 'World of Tanks', exes: ['worldoftanks.exe'], steamAppId: '1407200', priority: 105 },
  { id: 'rimworld', name: 'RimWorld', exes: ['rimworldwin64.exe'], steamAppId: '294100', priority: 108 },
  { id: 'civ-6', name: "Sid Meier's Civilization VI", exes: ['civilizationvi.exe', 'civilizationvi_dx12.exe'], steamAppId: '289070', priority: 108 },
  { id: 'civ-7', name: "Sid Meier's Civilization VII", exes: ['civilizationvii.exe', 'civilizationvii_dx12.exe'], steamAppId: '1295660', priority: 108 },
  { id: 'hoi4', name: 'Hearts of Iron IV', exes: ['hoi4.exe'], steamAppId: '394360', priority: 108 },
  { id: 'eu4', name: 'Europa Universalis IV', exes: ['eu4.exe'], steamAppId: '236850', priority: 105 },
  { id: 'stellaris', name: 'Stellaris', exes: ['stellaris.exe'], steamAppId: '281990', priority: 105 },
  { id: 'ck3', name: 'Crusader Kings III', exes: ['ck3.exe'], steamAppId: '1158310', priority: 105 },
  { id: 'aoe2-de', name: 'Age of Empires II: Definitive Edition', exes: ['aoe2de_s.exe'], steamAppId: '813780', priority: 108 },
  { id: 'aoe4', name: 'Age of Empires IV', exes: ['reliccardinal.exe'], steamAppId: '1466860', priority: 108 },
  { id: 'total-war-warhammer-3', name: 'Total War: WARHAMMER III', exes: ['warhammer3.exe'], steamAppId: '1142710', priority: 105 },
  { id: 'persona-5-royal', name: 'Persona 5 Royal', exes: ['p5r.exe'], steamAppId: '1687950', priority: 108 },
  { id: 'persona-3-reload', name: 'Persona 3 Reload', exes: ['p3r.exe'], steamAppId: '2161700', priority: 108 },
  { id: 'metaphor-refantazio', name: 'Metaphor: ReFantazio', exes: ['metaphor.exe'], steamAppId: '2679460', priority: 108 },
  { id: 'battlefield-2042', name: 'Battlefield™ 2042', exes: ['bf2042.exe'], steamAppId: '1517290', priority: 108 },
  { id: 'battlefield-v', name: 'Battlefield™ V', exes: ['bfv.exe'], steamAppId: '1238810', priority: 108 },
  { id: 'battlefield-1', name: 'Battlefield™ 1', exes: ['bf1.exe'], steamAppId: '1238840', priority: 108 },
  { id: 'battlefield-4', name: 'Battlefield 4™', exes: ['bf4.exe'], steamAppId: '1238860', priority: 105 },
];

// Fast O(1) index by executable basename
const GAMES_BY_EXE = new Map();
for (const entry of DETECTABLE_GAMES) {
  for (const exe of entry.exes) {
    const k = exe.toLowerCase();
    let list = GAMES_BY_EXE.get(k);
    if (!list) {
      list = [];
      GAMES_BY_EXE.set(k, list);
    }
    list.push(entry);
  }
}

module.exports = {
  NON_GAME_EXES,
  HELPER_EXE_PATTERNS,
  NON_GAME_STEAM_APP_IDS,
  DETECTABLE_GAMES,
  GAMES_BY_EXE,
};
