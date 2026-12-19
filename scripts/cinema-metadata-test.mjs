// Test the real lookup code with local fixtures, without contacting TMDB.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'rc-cinema-'));
process.env.DATABASE_PATH = join(dir, 'test.sqlite');
process.env.TMDB_READ_TOKEN = 'test-only';
const { db } = await import('../server/dist/database.js');
const { metadata } = await import('../server/dist/cinemaMedia.js');
const fetchBefore = globalThis.fetch;
const calls = [];
try {
  globalThis.fetch = async (url, options) => {
    assert.equal(url.origin, 'https://api.themoviedb.org');
    assert.equal(url.searchParams.get('language'), 'pt-BR');
    assert.equal(options.headers.Authorization, 'Bearer test-only');
    assert.equal(options.redirect, 'error');
    calls.push(url.pathname);
    if (url.pathname === '/3/search/multi') {
      const query = url.searchParams.get('query');
      assert.ok(['Teste', 'Sem resultado'].includes(query));
      return Response.json({
        results:
          query === 'Teste'
            ? [
                { id: 3, media_type: 'person' },
                { id: 4, media_type: 'movie', release_date: '2000-01-01' },
                { id: 5, media_type: 'movie', release_date: '2026-03-05' },
                { id: 6, media_type: 'tv', first_air_date: '2021-05-03' },
              ]
            : [],
      });
    }
    return Response.json({
      title: 'Teste',
      overview: 'Sinopse',
      vote_average: 7.89,
      credits: { cast: [{ name: 'Atriz' }] },
      poster_path: url.pathname.includes('/tv/') ? '/poster.jpg' : 'https://example.test/remote.jpg',
    });
  };
  const film = await metadata('Teste.2026.1080p');
  assert.equal(calls.at(-1), '/3/movie/5');
  assert.equal(film.poster, null);
  assert.equal(film.rating, '7.9');
  assert.deepEqual(film.cast, ['Atriz']);
  const series = await metadata('Teste_S01E02_4K');
  assert.equal(calls.at(-1), '/3/tv/6');
  assert.equal(series.poster, 'https://image.tmdb.org/t/p/w500/poster.jpg');
  assert.equal(await metadata('Sem resultado'), null);
  console.log('PASS: TMDB fixtures, series, year, cast, rating, poster host, empty results');
} finally {
  globalThis.fetch = fetchBefore;
  db.close();
  rmSync(dir, { recursive: true, force: true });
}
