'use strict';

const MIGRATION_ID = '002_genre_taxonomy';
const REQUIRED_TABLES = ['genres'];

const LEGACY_GENRES = Object.freeze([
  { id: 1, name: 'Action', slug: 'action' },
  { id: 2, name: 'Adventure', slug: 'adventure' },
  { id: 3, name: 'Animation', slug: 'animation' },
  { id: 4, name: 'Comedy', slug: 'comedy' },
  { id: 5, name: 'Crime', slug: 'crime' },
  { id: 6, name: 'Drama', slug: 'drama' },
  { id: 7, name: 'Fantasy', slug: 'fantasy' },
  { id: 8, name: 'Horror', slug: 'horror' },
  { id: 9, name: 'Mystery', slug: 'mystery' },
  { id: 10, name: 'Romance', slug: 'romance' },
  { id: 11, name: 'Sci-Fi', slug: 'sci-fi' },
  { id: 12, name: 'Thriller', slug: 'thriller' }
]);

const NEW_GENRES = Object.freeze([
  { name: 'History', slug: 'history' },
  { name: 'Western', slug: 'western' },
  { name: 'Documentary', slug: 'documentary' },
  { name: 'Music', slug: 'music' },
  { name: 'Family', slug: 'family' },
  { name: 'War', slug: 'war' },
  { name: 'TV Movie', slug: 'tv-movie' }
]);

function quote(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function buildPlan(state) {
  const missingTables = REQUIRED_TABLES.filter((table) => !state.tables.has(table));
  if (missingTables.length) throw new Error(`Cannot migrate: required table(s) missing: ${missingTables.join(', ')}.`);

  const genres = state.genres || [];
  for (const expected of LEGACY_GENRES) {
    const stored = genres.find((genre) => Number(genre.id) === expected.id);
    if (!stored || stored.name !== expected.name || stored.slug !== expected.slug) {
      throw new Error(`Cannot migrate: existing genre ID ${expected.id} must remain ${expected.name} (${expected.slug}).`);
    }
  }

  const operations = [];
  for (const expected of NEW_GENRES) {
    const byName = genres.find((genre) => genre.name === expected.name);
    const bySlug = genres.find((genre) => genre.slug === expected.slug);
    if (byName || bySlug) {
      if (!byName || !bySlug || Number(byName.id) !== Number(bySlug.id)) {
        throw new Error(`Cannot migrate: genre name or slug conflicts with ${expected.name} (${expected.slug}).`);
      }
      continue;
    }
    operations.push(
      `INSERT IGNORE INTO genres (name, slug) VALUES (${quote(expected.name)}, ${quote(expected.slug)})`
    );
  }
  return operations;
}

async function inspectSchema(conn) {
  const [tableRows] = await conn.query(
    'SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()'
  );
  const tables = new Set(tableRows.map((row) => row.TABLE_NAME));
  let genres = [];
  if (tables.has('genres')) {
    const [genreRows] = await conn.query('SELECT id, name, slug FROM genres ORDER BY id');
    genres = genreRows;
  }
  return { tables, genres };
}

async function runMigration(conn, { dryRun = true, onPlan = () => {} } = {}) {
  const state = await inspectSchema(conn);
  const applied = state.tables.has('schema_migrations')
    ? (await conn.query('SELECT migration_id FROM schema_migrations WHERE migration_id = ?', [MIGRATION_ID]))[0].length > 0
    : false;

  if (applied) {
    const incomplete = buildPlan(state);
    if (incomplete.length) throw new Error(`Migration ${MIGRATION_ID} is recorded as applied but its genres are incomplete.`);
    return { applied: true, operations: [] };
  }

  const operations = buildPlan(state);
  onPlan(operations);
  if (dryRun) return { applied: false, operations };
  if (!state.tables.has('schema_migrations')) {
    throw new Error(`Cannot apply ${MIGRATION_ID}: apply 001_international_catalog first.`);
  }

  for (const sql of operations) await conn.query(sql);
  await conn.query('INSERT INTO schema_migrations (migration_id) VALUES (?)', [MIGRATION_ID]);
  return { applied: false, operations };
}

module.exports = { MIGRATION_ID, REQUIRED_TABLES, LEGACY_GENRES, NEW_GENRES, buildPlan, inspectSchema, runMigration };
