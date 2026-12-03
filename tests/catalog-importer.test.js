'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createTmdbClient } = require('../importer/tmdbClient');
const { runCatalogImport, validateManifest, TMDB_GENRE_SLUGS } = require('../importer/catalogImporter');
const { parseArgs } = require('../scripts/import-tmdb');

const manifest = (overrides = {}) => ({
  version: 1,
  movies: [{
    tmdb_id: 550,
    countries: [{ code: 'US', primary: true }],
    industries: [{ slug: 'hollywood', primary: true }],
    genres: [{ tmdb_id: 18, slug: 'drama' }, { tmdb_id: 53, slug: 'thriller' }],
    ...overrides
  }]
});

const movieDetails = (overrides = {}) => ({
  id: 550,
  title: 'Fight Club',
  release_date: '1999-10-15',
  runtime: 139,
  original_language: 'en',
  overview: 'An insomniac office worker meets a soap maker.',
  poster_path: null,
  backdrop_path: '/backdrop.jpg',
  vote_average: 8.4,
  vote_count: 28000,
  genres: [{ id: 18, name: 'Drama' }, { id: 53, name: 'Thriller' }],
  production_countries: [{ iso_3166_1: 'US', name: 'United States of America' }],
  credits: { crew: [{ job: 'Director', name: 'David Fincher' }] },
  ...overrides
});

function mockPool({ existingMovies = [], failOn = null } = {}) {
  const calls = [];
  const state = {
    countries: [],
    industries: [],
    genreLinks: [],
    writes: [],
    nextMovieId: 100
  };
  const conn = {
    async beginTransaction() { calls.push({ sql: 'BEGIN' }); },
    async commit() { calls.push({ sql: 'COMMIT' }); },
    async rollback() { calls.push({ sql: 'ROLLBACK' }); },
    release() { calls.push({ sql: 'RELEASE' }); },
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (failOn && sql.includes(failOn)) throw new Error('fixture write failure');
      if (sql.startsWith('SELECT id, slug FROM genres')) {
        const rows = [{ id: 6, slug: 'drama' }, { id: 12, slug: 'thriller' }].filter((row) => params.includes(row.slug));
        return [rows];
      }
      if (sql.startsWith('SELECT country_code, name FROM countries WHERE country_code IN')) {
        return [state.countries.filter((row) => params.includes(row.country_code))];
      }
      if (sql.startsWith('SELECT id, slug, name FROM film_industries')) {
        return [state.industries.filter((row) => params.includes(row.slug))];
      }
      if (sql.startsWith('SELECT id, tmdb_id, poster_url, poster_path, backdrop_path FROM movies WHERE')) {
        const tmdbPlaceholders = (sql.match(/tmdb_id IN \(([^)]+)\)/) || [null, ''])[1].split(',').filter(Boolean).length;
        const tmdbIds = params.slice(0, tmdbPlaceholders).map(String);
        const ids = params.slice(tmdbPlaceholders).map(Number);
        return [existingMovies.filter((row) => (row.tmdb_id !== null && row.tmdb_id !== undefined && tmdbIds.includes(String(row.tmdb_id))) || ids.includes(Number(row.id)))];
      }
      if (sql.startsWith('INSERT IGNORE INTO countries')) {
        if (!state.countries.some((row) => row.country_code === params[0])) state.countries.push({ country_code: params[0], name: params[1] });
        state.writes.push(sql);
        return [{ affectedRows: 1 }];
      }
      if (sql.startsWith('SELECT country_code, name FROM countries WHERE country_code =')) {
        return [state.countries.filter((row) => row.country_code === params[0])];
      }
      if (sql.startsWith('INSERT IGNORE INTO film_industries')) {
        if (!state.industries.some((row) => row.slug === params[1])) state.industries.push({ id: 1, name: params[0], slug: params[1] });
        state.writes.push(sql);
        return [{ affectedRows: 1 }];
      }
      if (sql.startsWith('SELECT id, name FROM film_industries WHERE slug =')) {
        return [state.industries.filter((row) => row.slug === params[0])];
      }
      if (sql.startsWith('INSERT INTO movies')) {
        state.writes.push(sql);
        return [{ insertId: state.nextMovieId++ }];
      }
      if (sql.startsWith('UPDATE movies SET')) {
        state.writes.push(sql);
        return [{ affectedRows: 1 }];
      }
      if (!sql.startsWith('SELECT')) state.writes.push(sql);
      return [{ affectedRows: 1 }];
    }
  };
  return { calls, state, pool: { async getConnection() { return conn; } } };
}

function fakeTmdb(details = movieDetails()) {
  const calls = [];
  return {
    calls,
    async getMovie(id) { calls.push(id); return { ...details, id }; }
  };
}

test('TMDB client retries 429 using Retry-After and retries transient 5xx responses', async () => {
  const sleeps = [];
  const requests = [];
  const replies = [
    { ok: false, status: 429, headers: { get: () => '2' } },
    { ok: false, status: 503, headers: { get: () => null } },
    { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ id: 550 }) }
  ];
  const client = createTmdbClient({
    token: 'test-token',
    fetchImpl: async (url, options) => { requests.push({ url, options }); return replies.shift(); },
    sleep: async (ms) => sleeps.push(ms),
    baseDelayMs: 100
  });
  assert.deepEqual(await client.getMovie(550), { id: 550 });
  assert.deepEqual(sleeps, [2000, 200]);
  assert.equal(requests.length, 3);
  assert.match(requests[0].url, /\/movie\/550\?append_to_response=credits$/);
  assert.equal(requests[0].options.headers.Authorization, 'Bearer test-token');
});

test('manifest validation rejects unsupported industries and duplicate movie IDs', () => {
  const invalid = manifest({ industries: [{ slug: 'unknown-cinema', primary: true }] });
  invalid.movies.push({ ...invalid.movies[0] });
  const result = validateManifest(invalid);
  assert.ok(result.errors.some((error) => error.code === 'unknown_industry'));
  assert.ok(result.errors.some((error) => error.code === 'duplicate_manifest_tmdb_id'));
});

test('genre crosswalk accepts all seven taxonomy additions with exact TMDB IDs and slugs', () => {
  const additions = [
    { tmdb_id: 36, slug: 'history' },
    { tmdb_id: 37, slug: 'western' },
    { tmdb_id: 99, slug: 'documentary' },
    { tmdb_id: 10402, slug: 'music' },
    { tmdb_id: 10751, slug: 'family' },
    { tmdb_id: 10752, slug: 'war' },
    { tmdb_id: 10770, slug: 'tv-movie' }
  ];
  const result = validateManifest(manifest({ genres: additions }));
  assert.deepEqual(result.errors, []);
  for (const genre of additions) assert.equal(TMDB_GENRE_SLUGS[genre.tmdb_id], genre.slug);
});

test('genre crosswalk rejects semantically incorrect and unsupported TMDB mappings', () => {
  const incorrect = validateManifest(manifest({ genres: [{ tmdb_id: 36, slug: 'drama' }] }));
  assert.ok(incorrect.errors.some((error) => error.code === 'tmdb_genre_slug_mismatch'));

  const unsupported = validateManifest(manifest({ genres: [{ tmdb_id: 9999, slug: 'drama' }] }));
  assert.ok(unsupported.errors.some((error) => error.code === 'unsupported_tmdb_genre'));
});

test('reviewed 200-film manifest uses only exact TMDB genre crosswalk mappings', () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'catalog-200.json'), 'utf8'));
  const result = validateManifest(catalog);
  assert.equal(catalog.movies.length, 200);
  assert.deepEqual(result.errors, []);
});

test('importer defaults to dry-run and requires an explicit manifest', () => {
  assert.deepEqual(parseArgs(['--manifest', 'catalog.json']), { mode: 'dry-run', manifest: 'catalog.json', help: false });
  assert.deepEqual(parseArgs(['--manifest=catalog.json', '--apply']), { mode: 'apply', manifest: 'catalog.json', help: false });
  assert.throws(() => parseArgs(['--apply', '--dry-run']), /Choose either/);
});

test('dry-run returns import plan and designed poster fallback without database writes', async () => {
  const fixture = mockPool();
  const tmdb = fakeTmdb();
  const report = await runCatalogImport({ manifest: manifest(), tmdbClient: tmdb, pool: fixture.pool, dryRun: true, requestDelayMs: 0 });
  assert.equal(report.mode, 'dry-run');
  assert.equal(report.requested, 1);
  assert.equal(report.ready, 1);
  assert.equal(report.inserts, 1);
  assert.equal(report.updates, 0);
  assert.equal(report.errors.length, 0);
  assert.ok(report.warnings.some((warning) => warning.code === 'missing_poster'));
  assert.equal(report.movies[0].poster.fallback, 'generated MovieShelf poster art');
  assert.equal(tmdb.calls.length, 1);
  assert.equal(fixture.calls.some((call) => call.sql === 'BEGIN'), false);
  assert.deepEqual(fixture.state.writes, []);
});

test('same-title legacy rows are not merged; only TMDB ID or explicit movie ID matches', async () => {
  const sameTitle = { id: 7, tmdb_id: null, title: 'Fight Club' };
  const noFuzzyMatch = mockPool({ existingMovies: [sameTitle] });
  const reportInsert = await runCatalogImport({ manifest: manifest(), tmdbClient: fakeTmdb(), pool: noFuzzyMatch.pool, dryRun: true, requestDelayMs: 0 });
  assert.equal(reportInsert.movies[0].action, 'insert');
  assert.equal(reportInsert.movies[0].movieId, null);

  const explicit = mockPool({ existingMovies: [sameTitle] });
  const reportUpdate = await runCatalogImport({ manifest: manifest({ existing_movie_id: 7 }), tmdbClient: fakeTmdb(), pool: explicit.pool, dryRun: true, requestDelayMs: 0 });
  assert.equal(reportUpdate.movies[0].action, 'update');
  assert.equal(reportUpdate.movies[0].movieId, 7);
});

test('country mappings are checked against TMDB production countries before import', async () => {
  const fixture = mockPool();
  const report = await runCatalogImport({
    manifest: manifest(),
    tmdbClient: fakeTmdb(movieDetails({ production_countries: [{ iso_3166_1: 'CA', name: 'Canada' }] })),
    pool: fixture.pool,
    dryRun: true,
    requestDelayMs: 0
  });
  assert.ok(report.errors.some((error) => error.code === 'country_mapping_unverified'));
  assert.ok(report.errors.some((error) => error.code === 'country_mapping_missing'));
  assert.equal(report.ready, 0);
  assert.deepEqual(fixture.state.writes, []);
});

test('apply writes the catalog in one transaction and preserves existing genre links', async () => {
  const fixture = mockPool();
  const report = await runCatalogImport({ manifest: manifest(), tmdbClient: fakeTmdb(), pool: fixture.pool, dryRun: false, requestDelayMs: 0 });
  assert.equal(report.committed, true);
  assert.equal(report.movies[0].movieId, 100);
  assert.equal(fixture.calls[0].sql, 'BEGIN');
  assert.equal(fixture.calls.at(-2).sql, 'COMMIT');
  assert.ok(fixture.state.writes.some((sql) => sql.startsWith('INSERT INTO movies')));
  assert.ok(fixture.state.writes.some((sql) => sql.startsWith('INSERT IGNORE INTO movie_genres')));
  assert.ok(fixture.state.writes.some((sql) => sql.startsWith('INSERT INTO movie_external_ratings')));
  assert.equal(fixture.calls.some((call) => /^\s*DELETE\b/i.test(call.sql)), false);
  assert.equal(fixture.calls.some((call) => /^\s*UPDATE movie_genres\b/i.test(call.sql)), false);
});

test('apply rolls back the entire import transaction on a write failure', async () => {
  const fixture = mockPool({ failOn: 'INSERT INTO movie_external_ratings' });
  await assert.rejects(
    runCatalogImport({ manifest: manifest(), tmdbClient: fakeTmdb(), pool: fixture.pool, dryRun: false, requestDelayMs: 0 }),
    /fixture write failure/
  );
  assert.ok(fixture.calls.some((call) => call.sql === 'ROLLBACK'));
  assert.equal(fixture.calls.some((call) => call.sql === 'COMMIT'), false);
});
