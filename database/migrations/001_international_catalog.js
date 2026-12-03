'use strict';

const MIGRATION_ID = '001_international_catalog';
const REQUIRED_TABLES = ['accounts', 'genres', 'movie_genres', 'movies', 'reviews', 'watchlist'];

const MOVIE_COLUMNS = {
  tmdb_id: 'BIGINT UNSIGNED NULL',
  poster_path: 'VARCHAR(255) NULL',
  backdrop_path: 'VARCHAR(255) NULL',
  original_language: 'VARCHAR(12) NULL',
  release_date: 'DATE NULL',
  tmdb_overview: 'TEXT NULL'
};

const TABLES = {
  countries: `CREATE TABLE countries (
    country_code CHAR(2) NOT NULL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    CONSTRAINT uq_countries_name UNIQUE (name)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  film_industries: `CREATE TABLE film_industries (
    id SMALLINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    slug VARCHAR(80) NOT NULL,
    CONSTRAINT uq_film_industries_name UNIQUE (name),
    CONSTRAINT uq_film_industries_slug UNIQUE (slug)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  movie_countries: `CREATE TABLE movie_countries (
    movie_id INT UNSIGNED NOT NULL,
    country_code CHAR(2) NOT NULL,
    is_primary TINYINT(1) NOT NULL DEFAULT 0,
    PRIMARY KEY (movie_id, country_code),
    INDEX idx_movie_countries_country (country_code, movie_id),
    CONSTRAINT fk_movie_countries_movie FOREIGN KEY (movie_id) REFERENCES movies(id) ON DELETE CASCADE,
    CONSTRAINT fk_movie_countries_country FOREIGN KEY (country_code) REFERENCES countries(country_code) ON DELETE RESTRICT
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  movie_industries: `CREATE TABLE movie_industries (
    movie_id INT UNSIGNED NOT NULL,
    industry_id SMALLINT UNSIGNED NOT NULL,
    is_primary TINYINT(1) NOT NULL DEFAULT 0,
    PRIMARY KEY (movie_id, industry_id),
    INDEX idx_movie_industries_industry (industry_id, movie_id),
    CONSTRAINT fk_movie_industries_movie FOREIGN KEY (movie_id) REFERENCES movies(id) ON DELETE CASCADE,
    CONSTRAINT fk_movie_industries_industry FOREIGN KEY (industry_id) REFERENCES film_industries(id) ON DELETE RESTRICT
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  movie_external_ratings: `CREATE TABLE movie_external_ratings (
    movie_id INT UNSIGNED NOT NULL,
    source VARCHAR(32) NOT NULL,
    rating DECIMAL(5,2) NOT NULL,
    vote_count INT UNSIGNED NULL,
    retrieved_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (movie_id, source),
    INDEX idx_external_ratings_source_rating (source, rating),
    CONSTRAINT fk_external_ratings_movie FOREIGN KEY (movie_id) REFERENCES movies(id) ON DELETE CASCADE,
    CONSTRAINT chk_external_ratings_rating CHECK (rating >= 0 AND rating <= 100)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
};

const INDEXES = {
  uq_movies_tmdb_id: 'CREATE UNIQUE INDEX uq_movies_tmdb_id ON movies (tmdb_id)',
  idx_movies_release_date: 'CREATE INDEX idx_movies_release_date ON movies (release_date)',
  idx_movies_original_language: 'CREATE INDEX idx_movies_original_language ON movies (original_language)'
};

const HISTORY_TABLE = `CREATE TABLE schema_migrations (
  migration_id VARCHAR(120) NOT NULL PRIMARY KEY,
  applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

function buildPlan(state) {
  const missingBase = REQUIRED_TABLES.filter((name) => !state.tables.has(name));
  if (missingBase.length) {
    throw new Error(`Cannot migrate: required existing table(s) missing: ${missingBase.join(', ')}`);
  }

  const operations = [];
  if (!state.tables.has('schema_migrations')) operations.push(HISTORY_TABLE);

  for (const [name, sql] of Object.entries(TABLES)) {
    if (!state.tables.has(name)) operations.push(sql);
  }
  for (const [name, definition] of Object.entries(MOVIE_COLUMNS)) {
    if (!state.movieColumns.has(name)) operations.push(`ALTER TABLE movies ADD COLUMN ${name} ${definition}`);
  }
  for (const [name, sql] of Object.entries(INDEXES)) {
    if (!state.movieIndexes.has(name)) operations.push(sql);
  }
  return operations;
}

async function inspectSchema(conn) {
  const [tableRows] = await conn.query(
    'SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()'
  );
  const tables = new Set(tableRows.map((row) => row.TABLE_NAME));
  const [columnRows] = await conn.query(
    'SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
    ['movies']
  );
  const [indexRows] = await conn.query(
    'SELECT INDEX_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
    ['movies']
  );

  if (tables.has('movies') && columnRows.some((row) => row.COLUMN_NAME === 'tmdb_id') &&
      !indexRows.some((row) => row.INDEX_NAME === 'uq_movies_tmdb_id')) {
    const [duplicates] = await conn.query(
      'SELECT tmdb_id FROM movies WHERE tmdb_id IS NOT NULL GROUP BY tmdb_id HAVING COUNT(*) > 1 LIMIT 1'
    );
    if (duplicates.length) throw new Error('Cannot migrate: duplicate non-NULL movies.tmdb_id values exist.');
  }

  return {
    tables,
    movieColumns: new Set(columnRows.map((row) => row.COLUMN_NAME)),
    movieIndexes: new Set(indexRows.map((row) => row.INDEX_NAME))
  };
}

async function isApplied(conn, tables) {
  if (!tables.has('schema_migrations')) return false;
  const [rows] = await conn.query('SELECT migration_id FROM schema_migrations WHERE migration_id = ?', [MIGRATION_ID]);
  return rows.length > 0;
}

async function runMigration(conn, { dryRun = true, onPlan = () => {} } = {}) {
  const state = await inspectSchema(conn);
  const applied = await isApplied(conn, state.tables);
  if (applied) {
    const complete = buildPlan(state);
    if (complete.length) throw new Error(`Migration ${MIGRATION_ID} is recorded as applied but its schema is incomplete.`);
    return { applied: true, operations: [] };
  }

  const operations = buildPlan(state);
  onPlan(operations);
  if (dryRun) return { applied: false, operations };

  for (const sql of operations) await conn.query(sql);
  await conn.query('INSERT INTO schema_migrations (migration_id) VALUES (?)', [MIGRATION_ID]);
  return { applied: false, operations };
}

module.exports = {
  MIGRATION_ID,
  REQUIRED_TABLES,
  MOVIE_COLUMNS,
  TABLES,
  INDEXES,
  buildPlan,
  inspectSchema,
  runMigration
};
