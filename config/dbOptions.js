/**
 * config/dbOptions.js
 * ------------------------------------------------------------------
 * ONE place that turns the DB_* environment variables into mysql2
 * connection options. Both the app (config/db.js) and the setup script
 * (database/setup.js) use it, so they always connect the same way.
 *
 * Variables used:  DB_HOST, DB_PORT, DB_USER, DB_PASSWORD   (DB_NAME is
 * added by the caller because the setup script has to connect before the
 * database exists).
 *
 * MySQL 8 authentication (caching_sha2_password)
 * ----------------------------------------------
 * MySQL 8 accounts use caching_sha2_password by default. On a connection
 * that is not encrypted, the server must hand the client its RSA public key
 * so the password can be sent safely. mysql2 only allows that when you opt
 * in with `allowPublicKeyRetrieval`, because on a real network a
 * man-in-the-middle could swap the key. We opt in ONLY when the database is
 * on this same computer (localhost / 127.x / ::1), where the traffic never
 * leaves the machine. For any other host the safe default stays on; use TLS
 * or a pinned `serverPublicKey` there.
 */
const fs = require('fs');
const path = require('path');

const LOOPBACK = /^(localhost|127(\.\d{1,3}){3}|::1|\[::1\])$/i;

function isLoopbackHost(host) {
  return LOOPBACK.test(String(host).trim());
}

/** mysql2 options shared by the pool and the setup script. */
function getConnectionOptions() {
  const host = process.env.DB_HOST || 'localhost';
  return {
    host,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    charset: 'utf8mb4',
    allowPublicKeyRetrieval: isLoopbackHost(host)
  };
}

/**
 * dotenv ends an UNQUOTED value at the first "#" (it treats it as a comment),
 * so DB_PASSWORD=abc#123 silently becomes "abc". Detect that without ever
 * printing the value.
 */
function passwordLooksTruncatedByDotenv() {
  try {
    const raw = fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8');
    const line = raw.split(/\r?\n/).find((l) => /^\s*DB_PASSWORD\s*=/.test(l));
    if (!line) return false;
    const value = line.replace(/^\s*DB_PASSWORD\s*=/, '').trim();
    const isQuoted = /^(['"`]).*\1$/.test(value);
    return !isQuoted && value.includes('#');
  } catch {
    return false; // no readable .env (e.g. variables come from the real environment)
  }
}

/** Turn a mysql2 error into a plain-English next step (never includes secrets). */
function explainDbError(err) {
  const host = process.env.DB_HOST || 'localhost';
  const port = Number(process.env.DB_PORT) || 3306;

  switch (err && err.code) {
    case 'ECONNREFUSED':
    case 'ETIMEDOUT':
    case 'ENOTFOUND':
    case 'EHOSTUNREACH':
      return `Cannot reach MySQL at ${host}:${port}. Is the MySQL80 service running? Check DB_HOST and DB_PORT in .env.`;

    case 'ER_ACCESS_DENIED_ERROR':
      if (!process.env.DB_USER || !process.env.DB_PASSWORD) {
        return 'DB_USER or DB_PASSWORD is empty. Set both in .env (no spaces around "=").';
      }
      if (passwordLooksTruncatedByDotenv()) {
        return 'Your DB_PASSWORD line in .env contains "#" but is not in quotes, so dotenv cut the password off at the "#". ' +
          'Wrap the whole value in quotes, e.g.  DB_PASSWORD="your-password"';
      }
      return 'MySQL rejected DB_USER / DB_PASSWORD. Use the same user and password that work in MySQL Workbench.';

    case 'ER_BAD_DB_ERROR':
      return `Database "${process.env.DB_NAME || 'movieshelf'}" does not exist. Create it and its tables with:  npm run db:setup`;

    case 'ER_NO_SUCH_TABLE':
      return 'The MovieShelf tables are missing. Create them and load the sample data with:  npm run db:setup';

    case 'PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED':
      return `MySQL at ${host} needs an encrypted connection (or its public key) for caching_sha2_password. ` +
        'For a database on another machine, connect over TLS instead of plain TCP.';

    default:
      return null;
  }
}

module.exports = { getConnectionOptions, explainDbError, isLoopbackHost };
