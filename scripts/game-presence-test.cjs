'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { NON_GAME_EXES, GAMES_BY_EXE } = require('../desktop/src/game-catalog');
const { createGameDetector } = require('../desktop/src/game-detector');

async function run() {
  // 1. Verify catalog exclusions & top games
  for (const nonGame of ['chrome.exe', 'msedge.exe', 'discord.exe', 'steam.exe', 'wallpaper64.exe', 'soundpad.exe', 'obs64.exe', 'code.exe']) {
    assert.ok(NON_GAME_EXES.has(nonGame), `Expected ${nonGame} to be excluded from game detection`);
    assert.equal(GAMES_BY_EXE.has(nonGame), false, `${nonGame} must never be in GAMES_BY_EXE`);
  }
  assert.equal(GAMES_BY_EXE.get('cod.exe')[0].name, 'Call of Duty®');
  assert.equal(GAMES_BY_EXE.get('fortniteclient-win64-shipping.exe')[0].name, 'Fortnite');
  assert.equal(GAMES_BY_EXE.get('valorant-win64-shipping.exe')[0].name, 'VALORANT');
  assert.equal(GAMES_BY_EXE.get('cs2.exe')[0].name, 'Counter-Strike 2');
  assert.equal(GAMES_BY_EXE.get('league of legends.exe')[0].id, GAMES_BY_EXE.get('leagueclientux.exe')[0].id);

  // 2. Test Steam appmanifest_*.acf auto-discovery + custom game overrides
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-gamedetect-'));
  try {
    const steamapps = path.join(tmpDir, 'SteamLibrary', 'steamapps');
    const gameDir = path.join(steamapps, 'common', 'Super Resenha Survivors');
    fs.mkdirSync(gameDir, { recursive: true });
    fs.writeFileSync(
      path.join(steamapps, 'appmanifest_777888.acf'),
      '"AppState"\n{\n\t"appid"\t\t"777888"\n\t"name"\t\t"Super Resenha Survivors™"\n\t"installdir"\t\t"Super Resenha Survivors"\n}\n',
      'utf8',
    );
    // Also verify non-game Steam AppID 431960 (Wallpaper Engine) is ignored even inside steamapps!
    const wpDir = path.join(steamapps, 'common', 'wallpaper_engine');
    fs.mkdirSync(wpDir, { recursive: true });
    fs.writeFileSync(
      path.join(steamapps, 'appmanifest_431960.acf'),
      '"AppState"\n{\n\t"appid"\t\t"431960"\n\t"name"\t\t"Wallpaper Engine"\n\t"installdir"\t\t"wallpaper_engine"\n}\n',
      'utf8',
    );

    let snapshot = [];
    let scans = 0;
    const changes = [];
    const detector = createGameDetector({
      app: null,
      nativeImage: null,
      userDataDir: tmpDir,
      snapshot: () => { scans++; return snapshot; },
      onChange: activity => changes.push(activity),
    });

    const proc = (exe, folder = '', title = 'private window title') =>
      ({ exe, windowed: true, title, path: path.join(folder, exe) });
    snapshot = [proc('chrome.exe'), proc('tool.exe', wpDir), proc('javaw.exe')];
    assert.equal((await detector.scanNow()).current, null);
    snapshot.push(proc('survivors.exe', path.join(steamapps, 'common', 'Super Resenha Survivors')));
    const steam = await detector.scanNow();
    assert.equal(steam.current.steamAppId, '777888');
    assert.equal(steam.current.name, 'Super Resenha Survivors™');
    assert(!JSON.stringify(steam).includes('private window title'));
    assert(!JSON.stringify(steam).includes('SteamLibrary'));
    await detector.scanNow();
    assert.equal(changes.length, 1);
    snapshot = [proc('leagueclientux.exe')];
    const lobby = (await detector.scanNow()).current;
    assert.equal(lobby.details, 'No cliente');
    await new Promise(resolve => setTimeout(resolve, 10));
    snapshot.push(proc('league of legends.exe'), proc('javaw.exe', '', 'Minecraft 1.21'));
    const match = (await detector.scanNow()).current;
    assert.equal(match.details, 'Em partida');
    assert.equal(match.startedAt, lobby.startedAt);
    assert.equal(match.extraCount, 1);
    snapshot[2].foreground = true;
    assert.equal((await detector.scanNow()).current.name, 'Minecraft');
    snapshot = [proc('myindiegame.exe')];
    // Test custom game registration persistence
    let state = await detector.addCustomGame('myindiegame.exe', 'Meu Jogo Indie');
    assert.equal(state.current.name, 'Meu Jogo Indie');
    assert.equal(state.customGames.length, 1);
    assert.equal(state.customGames[0].exe, 'myindiegame.exe');
    assert.equal(state.customGames[0].name, 'Meu Jogo Indie');

    state = await detector.toggleGameDisabled('custom:myindiegame.exe', true);
    assert.equal(state.customGames[0].disabled, true);
    assert.equal(state.current, null);

    state = await detector.removeCustomGame('myindiegame.exe');
    assert.equal(state.customGames.length, 0);

    snapshot = [proc('cs2.exe')];
    await detector.scanNow();
    const before = scans;
    state = await detector.setEnabled(false);
    assert.equal(changes.at(-1), null);
    await detector.scanNow();
    assert.equal(scans, before);
    assert.equal(createGameDetector({ userDataDir: tmpDir }).getState().enabled, false);
    assert.equal(state.enabled, false);
    state = await detector.setEnabled(true);
    assert.equal(state.enabled, true);
    assert.equal(state.current.name, 'Counter-Strike 2');

    console.log('GAME_PRESENCE_UNIT_TESTS_PASSED');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
