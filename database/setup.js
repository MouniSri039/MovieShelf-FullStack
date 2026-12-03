/**
 * database/setup.js   (run with:  npm run db:setup)
 * ------------------------------------------------------------------
 * One-command database setup:
 *   1. Creates the database and tables from schema.sql  (drops MovieShelf tables first!)
 *   2. Loads genres and movies from seed.sql
 *   3. If DEMO_PASSWORD is set in .env, creates two demo users
 *      ("alice" and "bob") with sample watchlists and reviews so the
 *      dashboard and the "another user's records" test have data.
 *
 * Only the MovieShelf database (DB_NAME) is touched.
 */
require('dotenv').config();

const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const { hashPassword } = require('../utils/password');
const { getConnectionOptions, explainDbError } = require('../config/dbOptions');

const DB_NAME = process.env.DB_NAME || 'movieshelf';

function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  const pad = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Sample data for the demo users: [movieId, status, watchedDaysAgo]
const DEMO = {
  alice: {
    displayName: 'Alice Moreno',
    email: 'alice@example.com',
    bio: 'Sci-fi devotee and late-night double-feature enthusiast.',
    favoriteGenreId: 11,
    watchlist: [
      [1, 'watched', 300], [9, 'watched', 240], [14, 'watched', 200], [19, 'watched', 150],
      [16, 'watched', 95], [4, 'watched', 60], [23, 'watched', 20], [13, 'watched', 6],
      [6, 'watching', null], [12, 'plan_to_watch', null], [3, 'plan_to_watch', null], [20, 'plan_to_watch', null]
    ],
    reviews: [
      [1, 5, 'A puzzle box that rewards every rewatch', 'Layered, propulsive and surprisingly emotional. The final shot still sparks arguments in my friend group years later.'],
      [9, 5, 'Big ideas with a big heart', 'The science is ambitious, but what stays with me is the father-daughter story at its center. The score is unforgettable.'],
      [4, 4, 'Sharp, funny and then devastating', 'The tonal shifts are handled perfectly. It starts as a clever caper and becomes a sobering look at class.'],
      [23, 4, 'Dense but gripping', 'Three hours that mostly fly by. The courtroom-style hearings were more tense than I expected.']
    ]
  },
  bob: {
    displayName: 'Bob Okafor',
    email: 'bob@example.com',
    bio: 'Crime dramas, animation and anything with a great soundtrack.',
    favoriteGenreId: 5,
    watchlist: [
      [15, 'watched', 280], [11, 'watched', 180], [5, 'watched', 120], [18, 'watched', 75],
      [17, 'watched', 30], [10, 'watching', null], [2, 'plan_to_watch', null], [24, 'plan_to_watch', null]
    ],
    reviews: [
      [15, 5, 'The gold standard of crime sagas', 'Every scene feels essential. The slow transformation of the youngest son is masterfully paced.'],
      [5, 5, 'A superhero film that plays like a crime epic', 'Gripping from the opening heist to the final choice. The villain performance is legendary.'],
      [18, 4, 'Beautiful and moving', 'Gorgeous colors and music, and a finale that had the whole room in tears.']
    ]
  }
};

async function createDemoUsers(conn, password) {
  for (const [username, data] of Object.entries(DEMO)) {
    const hash = await hashPassword(password);
    const [res] = await conn.query(
      'INSERT INTO accounts (username, email, display_name, password_hash, bio, favorite_genre_id) VALUES (?, ?, ?, ?, ?, ?)',
      [username, data.email, data.displayName, hash, data.bio, data.favoriteGenreId]
    );
    const accountId = res.insertId;
    for (const [movieId, status, ago] of data.watchlist) {
      const when = ago === null ? daysAgo(2) : daysAgo(ago);
      await conn.query(
        'INSERT INTO watchlist (account_id, movie_id, status, watched_on, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        [accountId, movieId, status, status === 'watched' ? when : null, `${when} 20:00:00`, `${when} 20:00:00`]
      );
    }
    for (const [movieId, rating, headline, body] of data.reviews) {
      const watched = data.watchlist.find((w) => w[0] === movieId);
      const when = `${daysAgo(watched && watched[2] !== null ? Math.max(watched[2] - 1, 0) : 1)} 22:30:00`;
      await conn.query(
        'INSERT INTO reviews (account_id, movie_id, rating, headline, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [accountId, movieId, rating, headline, body, when, when]
      );
    }
    console.log(`  - demo user "${username}" created`);
  }
}

async function main() {
  if (!/^[A-Za-z0-9_]+$/.test(DB_NAME)) throw new Error('DB_NAME may only contain letters, numbers and underscores.');

  // Same connection settings as the app (config/dbOptions.js). No database is
  // selected here because schema.sql creates it; multipleStatements lets us run
  // the whole .sql files in one call.
  const conn = await mysql.createConnection({
    ...getConnectionOptions(),
    multipleStatements: true
  });

  try {
    console.log(`Setting up database "${DB_NAME}"...`);
    let schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    schema = schema
      .replace(/CREATE DATABASE IF NOT EXISTS movieshelf/g, `CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\``)
      .replace(/USE movieshelf;/g, `USE \`${DB_NAME}\`;`);
    await conn.query(schema);
    console.log('  - tables created');

    await conn.query(fs.readFileSync(path.join(__dirname, 'seed.sql'), 'utf8'));
    console.log('  - genres and movies loaded');

    if (process.env.DEMO_PASSWORD) {
      await createDemoUsers(conn, process.env.DEMO_PASSWORD);
    } else {
      console.log('  - DEMO_PASSWORD not set: skipping demo users');
    }
    console.log('Done! Start the site with:  npm start');
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('Database setup failed:', err.message);
  const hint = explainDbError(err);
  if (hint) console.error('Hint:', hint);
  process.exit(1);
});
