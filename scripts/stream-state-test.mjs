import assert from 'node:assert/strict';
import { StreamRegistry, parseStreamKey, parseThumbDataUrl } from '../server/dist/streamState.js';
import { validateMagnetUri, MagnetManager } from '../server/dist/cinemaMagnet.js';
import { toWebVtt, matchSubtitleToVideo } from '../server/dist/cinemaSubtitles.js';

// parseStreamKey
assert.deepEqual(parseStreamKey('screen:user-1'), { kind: 'screen', targetId: 'user-1', key: 'screen:user-1' });
assert.deepEqual(parseStreamKey('cinema:chan_2'), { kind: 'cinema', targetId: 'chan_2', key: 'cinema:chan_2' });
assert.equal(parseStreamKey('invalid:1'), null);
assert.equal(parseStreamKey('screen:bad key with spaces'), null);

// StreamRegistry viewers & deduplication
const reg = new StreamRegistry();
assert.equal(reg.addViewer('c1', 'screen:u1', { userId: 'u2', name: 'Ana', avatar: '' }), true);
assert.equal(reg.addViewer('c1', 'screen:u1', { userId: 'u2', name: 'Ana', avatar: '' }), false); // no duplicate
assert.equal(reg.getViewers('c1', 'screen:u1').length, 1);
assert.equal(reg.addViewer('c1', 'screen:u1', { userId: 'u3', name: 'Beto', avatar: '' }), true);
assert.equal(reg.getViewers('c1', 'screen:u1').length, 2);

// Remove user from all streams
assert.deepEqual(reg.removeUserFromAll('c1', 'u2'), ['screen:u1']);
assert.equal(reg.getViewers('c1', 'screen:u1').length, 1);
assert.equal(reg.removeViewer('c1', 'screen:u1', 'u2'), false);
assert.equal(reg.removeViewer('c1', 'screen:u1', 'u3'), true);
assert.equal(reg.getViewers('c1', 'screen:u1').length, 0);

// Profile update propagates to viewer list
reg.addViewer('c1', 'cinema:c1', { userId: 'u2', name: 'Ana', avatar: '' });
reg.updateViewerProfile('u2', 'Ana Silva', '/api/avatar');
assert.equal(reg.getViewers('c1', 'cinema:c1')[0].name, 'Ana Silva');

// Thumb validation & cleanup on stream end
const tinyJpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
const parsed = parseThumbDataUrl(tinyJpeg);
assert.ok(parsed);
assert.equal(parsed.mime, 'image/jpeg');
assert.equal(parseThumbDataUrl('data:image/svg+xml;base64,PHN2Zz4='), null);
reg.setThumb('c1', 'cinema:c1', { ...parsed, updatedAt: 12345, ownerId: 'u1', channelId: 'c1', serverId: 's1' });
assert.equal(reg.getThumb('c1', 'cinema:c1')?.updatedAt, 12345);
assert.deepEqual(reg.clearStream('c1', 'cinema:c1'), { hadViewers: true, hadThumb: true });
assert.equal(reg.getThumb('c1', 'cinema:c1'), null);
assert.equal(reg.getViewers('c1', 'cinema:c1').length, 0);

// Magnet URI validation
const validHex = 'magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567&dn=Big+Buck+Bunny&tr=udp%3A%2F%2Ftracker.example%3A6969';
const m1 = validateMagnetUri(validHex);
assert.ok(m1);
assert.equal(m1.infoHash, '0123456789abcdef0123456789abcdef01234567');
assert.equal(m1.displayName, 'Big Buck Bunny');
assert.ok(m1.trackers.length >= 1 && m1.trackers.includes('udp://tracker.example:6969'));
assert.equal(validateMagnetUri('https://example.com/file.mp4'), null);
assert.equal(validateMagnetUri('magnet:?xt=urn:btih:short'), null);

// SRT / ASS subtitle conversion to WebVTT
const vttFromSrt = toWebVtt('1\r\n00:01:02,345 --> 00:01:05,678\r\nOlá, galera!\r\n');
assert.ok(vttFromSrt.startsWith('WEBVTT'));
assert.ok(vttFromSrt.includes('00:01:02.345 --> 00:01:05.678'));
assert.ok(vttFromSrt.includes('Olá, galera!'));
const vttFromAss = toWebVtt('[Events]\nDialogue: 0,0:02:10.50,0:02:12.00,Default,,0,0,0,,{\\an8}Teste ASS\\NLinha 2\n');
assert.ok(vttFromAss.includes('00:02:10.500 --> 00:02:12.000'));
assert.ok(vttFromAss.includes('Teste ASS\nLinha 2'));

// Subtitle episode matching
assert.equal(matchSubtitleToVideo('Season 6/Show - S06E09.mkv', 'Subs/Show - S06E09.pt-BR.srt', 24), true);
assert.equal(matchSubtitleToVideo('Season 6/Show - S06E09.mkv', 'Subs/Show - S06E08.pt-BR.srt', 24), false);
assert.equal(matchSubtitleToVideo('Season 6/Show - S06E09.mkv', 'Subs/Show - S01E09.pt-BR.srt', 24), false);

// MagnetManager loads webtorrent when installed and initializes metadata state cleanly
const updates = [];
const manager = new MagnetManager((ch, snap) => updates.push({ ch, snap }), '/tmp/rc-magnet-test');
const snap = await manager.start('c1', 'u1', validHex);
assert.equal(snap.engineAvailable, true);
assert.equal(snap.status, 'metadata');
assert.equal(snap.infoHash, '0123456789abcdef0123456789abcdef01234567');
manager.stop('c1');
assert.equal(manager.getSnapshot('c1'), null);
manager.destroy();

console.log('PASS: stream state, viewer deduplication, thumbnail validation/cleanup and live webtorrent magnet manager');
