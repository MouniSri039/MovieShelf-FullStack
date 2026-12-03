'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const migration = require('../database/migrations/001_international_catalog');
const genreMigration = require('../database/migrations/002_genre_taxonomy');
const { parseArgs, verifyBackup, assertSameCounts } = require('../database/migrate');

const BASE_TABLES = ['accounts', 'genres', 'movie_genres', 'movies', 'reviews', 'watchlist'];

function fakeConnection({ extraTables = [], movieColumns = [], movieIndexes = [] } = {}) {
  const writes = [];
  return {
    writes,
    async query(sql) {
      if (sql.startsWith('SELECT TABLE_NAME FROM information_schema.TABLES')) {
        return [[...BASE_TABLES, ...extraTables].map((TABLE_NAME) => ({ TABLE_NAME }))];
      }
      if (sql.startsWith('SELECT COLUMN_NAME FROM information_schema.COLUMNS')) {
        return [movieColumns.map((COLUMN_NAME) => ({ COLUMN_NAME }))];
      }
      if (sql.startsWith('SELECT INDEX_NAME FROM information_schema.STATISTICS')) {
        return [movieIndexes.map((INDEX_NAME) => ({ INDEX_NAME }))];
      }
      if (sql.startsWith('SELECT migration_id FROM schema_migrations')) return [[]];
      if (sql.startsWith('SELECT tmdb_id FROM movies')) return [[]];
      writes.push(sql);
      return [{ affectedRows: 1 }];
    }
  };
}

function fakeGenreConnection({ genres = genreMigration.LEGACY_GENRES, applied = false } = {}) {
  const state = { genres: genres.map((genre) => ({ ...genre })), ledger: applied ? [genreMigration.MIGRATION_ID] : [] };
  const writes = [];
  return {
    state,
    writes,
    async query(sql) {
      if (sql.startsWith('SELECT TABLE_NAME FROM information_schema.TABLES')) {
        return [[{ TABLE_NAME: 'genres' }, { TABLE_NAME: 'schema_migrations' }]];
      }
      if (sql.startsWith('SELECT id, name, slug FROM genres')) return [[...state.genres]];
      if (sql.startsWith('SELECT migration_id FROM schema_migrations')) {
        return [[...state.ledger].map((migration_id) => ({ migration_id }))];
      }
      writes.push(sql);
      const insert = sql.match(/INSERT IGNORE INTO genres \(name, slug\) VALUES \('([^']+)', '([^']+)'\)/);
      if (insert && !state.genres.some((genre) => genre.slug === insert[2])) {
        state.genres.push({ id: Math.max(0, ...state.genres.map((genre) => genre.id)) + 1, name: insert[1], slug: insert[2] });
      }
      if (sql.startsWith('INSERT INTO schema_migrations')) state.ledger.push(genreMigration.MIGRATION_ID);
      return [{ affectedRows: 1 }];
    }
  };
}

test('migration plan is additive and leaves the setup workflow untouched', () => {
  const plan = migration.buildPlan({
    tables: new Set(BASE_TABLES),
    movieColumns: new Set(),
    movieIndexes: new Set()
  });
  assert.ok(plan.length > 0);
  assert.ok(plan.every((sql) => /^(CREATE TABLE|ALTER TABLE|CREATE UNIQUE INDEX|CREATE INDEX)/.test(sql.trim())));
  assert.ok(plan.every((sql) => !/^(DROP|TRUNCATE|DELETE|UPDATE|INSERT)\b/i.test(sql.trim())));
  assert.ok(plan.some((sql) => sql.includes('CREATE TABLE movie_countries')));
  assert.ok(plan.some((sql) => sql.includes('CREATE TABLE movie_industries')));
  assert.ok(plan.some((sql) => sql.includes('CREATE TABLE movie_external_ratings')));
  assert.ok(plan.some((sql) => sql.includes('ADD COLUMN tmdb_id BIGINT UNSIGNED NULL')));
});

test('migration plan can resume after partial additive DDL', () => {
  const plan = migration.buildPlan({
    tables: new Set([...BASE_TABLES, 'schema_migrations', 'countries', 'film_industries', 'movie_countries']),
    movieColumns: new Set(['tmdb_id', 'poster_path']),
    movieIndexes: new Set(['uq_movies_tmdb_id'])
  });
  assert.ok(!plan.some((sql) => sql.includes('CREATE TABLE countries')));
  assert.ok(!plan.some((sql) => sql.includes('ADD COLUMN tmdb_id')));
  assert.ok(!plan.some((sql) => sql.includes('CREATE UNIQUE INDEX uq_movies_tmdb_id')));
  assert.ok(plan.some((sql) => sql.includes('ADD COLUMN backdrop_path')));
});

test('migration refuses to run when a legacy table is missing', () => {
  assert.throws(() => migration.buildPlan({
    tables: new Set(BASE_TABLES.filter((name) => name !== 'watchlist')),
    movieColumns: new Set(),
    movieIndexes: new Set()
  }), /watchlist/);
});

test('genre taxonomy migration adds exactly seven genres and preserves the original twelve IDs', async () => {
  const conn = fakeGenreConnection();
  const before = conn.state.genres.map((genre) => ({ ...genre }));
  const planned = await genreMigration.runMigration(conn, { dryRun: true });
  assert.equal(planned.operations.length, 7);
  assert.deepEqual(conn.writes, []);

  const applied = await genreMigration.runMigration(conn, { dryRun: false });
  assert.equal(applied.operations.length, 7);
  assert.deepEqual(conn.state.genres.slice(0, 12), before);
  assert.equal(conn.state.genres.length, 19);
  assert.deepEqual(genreMigration.NEW_GENRES.map(({ name, slug }) => ({ name, slug })), [
    { name: 'History', slug: 'history' }, { name: 'Western', slug: 'western' },
    { name: 'Documentary', slug: 'documentary' }, { name: 'Music', slug: 'music' },
    { name: 'Family', slug: 'family' }, { name: 'War', slug: 'war' }, { name: 'TV Movie', slug: 'tv-movie' }
  ]);
});

test('genre taxonomy migration is safe to rerun and detects incomplete applied state', async () => {
  const conn = fakeGenreConnection();
  await genreMigration.runMigration(conn, { dryRun: false });
  const writeCount = conn.writes.length;
  const rerun = await genreMigration.runMigration(conn, { dryRun: false });
  assert.equal(rerun.applied, true);
  assert.deepEqual(rerun.operations, []);
  assert.equal(conn.writes.length, writeCount);

  conn.state.genres = conn.state.genres.filter((genre) => genre.slug !== 'history');
  await assert.rejects(genreMigration.runMigration(conn, { dryRun: false }), /recorded as applied but its genres are incomplete/);
});

test('dry-run migration test performs reads only and returns a reviewable plan', async () => {
  const conn = fakeConnection();
  let planned;
  const result = await migration.runMigration(conn, {
    dryRun: true,
    onPlan(operations) { planned = operations; }
  });
  assert.equal(result.applied, false);
  assert.equal(result.operations, planned);
  assert.ok(planned.length > 0);
  assert.deepEqual(conn.writes, []);
});

test('apply options require an explicit target database and restore-verified backup step', () => {
  assert.deepEqual(parseArgs(['--dry-run']), { mode: 'dry-run' });
  assert.deepEqual(parseArgs([
    '--apply', '--target-db=movieshelf', '--backup-file', 'backup.sql',
    '--backup-sha256', 'a'.repeat(64), '--restore-verified'
  ]), {
    mode: 'apply', targetDb: 'movieshelf', backupFile: 'backup.sql',
    backupSha256: 'a'.repeat(64), restoreVerified: true
  });
  assert.throws(() => parseArgs(['--force']), /Unknown migration option/);
});

test('backup gate verifies a nonempty file hash and requires restore attestation', () => {
  const file = path.join(os.tmpdir(), `movieshelf-migration-${process.pid}-${crypto.randomBytes(5).toString('hex')}.bak`);
  const contents = Buffer.from('verified backup fixture');
  fs.writeFileSync(file, contents);
  try {
    const backupSha256 = crypto.createHash('sha256').update(contents).digest('hex');
    assert.doesNotThrow(() => verifyBackup({ backupFile: file, backupSha256, restoreVerified: true }));
    assert.throws(() => verifyBackup({ backupFile: file, backupSha256: '0'.repeat(64), restoreVerified: true }), /does not match/);
    assert.throws(() => verifyBackup({ backupFile: file, backupSha256 }), /restore-verified/);
  } finally {
    fs.unlinkSync(file);
  }
});

test('preservation check catches any changed legacy table row count', () => {
  const same = Object.fromEntries(BASE_TABLES.map((table) => [table, 4]));
  assert.doesNotThrow(() => assertSameCounts(same, { ...same }));
  assert.throws(() => assertSameCounts(same, { ...same, movies: 5 }), /movies row count changed/);
  assert.doesNotThrow(() => assertSameCounts(same, { ...same, genres: 11 }, { genres: 7 }));
  assert.throws(() => assertSameCounts(same, { ...same, genres: 10 }, { genres: 7 }), /genres row count changed/);
});
