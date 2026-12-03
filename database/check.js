/**
 * database/check.js   (run with:  npm run db:check)
 * ------------------------------------------------------------------
 * Read-only health check. Connects with the SAME pool the app uses
 * (config/db.js) and reports:
 *   - that the login works (MySQL 8 caching_sha2_password included),
 *   - which database / account you are connected as,
 *   - that every MovieShelf table exists, with its row count.
 * It changes nothing and never prints the password.
 */
require('dotenv').config();

const db = require('../config/db');
const { explainDbError } = require('../config/dbOptions');

const TABLES = ['genres', 'movies', 'movie_genres', 'accounts', 'watchlist', 'reviews'];

async function main() {
  const [[info]] = await db.query('SELECT VERSION() AS version, CURRENT_USER() AS account, DATABASE() AS db');
  console.log(`Connected: MySQL ${info.version} as ${info.account}, database "${info.db}"`);

  let missing = 0;
  for (const table of TABLES) {
    try {
      const [[row]] = await db.query(`SELECT COUNT(*) AS n FROM \`${table}\``);
      console.log(`  ${table.padEnd(13)} ${row.n} rows`);
    } catch (err) {
      if (err.code !== 'ER_NO_SUCH_TABLE') throw err;
      console.log(`  ${table.padEnd(13)} MISSING`);
      missing += 1;
    }
  }

  if (missing > 0) {
    console.error(`\n${missing} table(s) missing. Run:  npm run db:setup`);
    process.exitCode = 1;
  } else {
    console.log('\nDatabase looks good.');
  }
}

main()
  .catch((err) => {
    console.error('Database check failed:', err.message);
    const hint = explainDbError(err);
    if (hint) console.error('Hint:', hint);
    process.exitCode = 1;
  })
  .finally(() => db.end());
