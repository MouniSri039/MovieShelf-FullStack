/**
 * config/db.js
 * ------------------------------------------------------------------
 * Creates ONE shared MySQL connection pool for the whole application.
 *
 * - Credentials come from environment variables (.env), never from code.
 * - Host/port/user/password/charset and the MySQL 8 (caching_sha2_password)
 *   handling live in config/dbOptions.js, shared with database/setup.js.
 * - A pool re-uses connections instead of opening a new one per request.
 * - dateStrings: true  -> DATE/DATETIME columns come back as plain strings
 *   (e.g. "2026-11-05"), which avoids time-zone shifting surprises.
 *
 * Every query in this project uses "?" placeholders, so user input is
 * sent separately from the SQL text (parameterized queries = no SQL injection).
 */
const mysql = require('mysql2/promise');
const { getConnectionOptions } = require('./dbOptions');

const pool = mysql.createPool({
  ...getConnectionOptions(),
  database: process.env.DB_NAME || 'movieshelf',
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true
});

/**
 * Quick check used at start-up so the developer gets a clear message
 * if MySQL is not running or the credentials are wrong.
 */
async function testConnection() {
  const [rows] = await pool.query('SELECT 1 AS ok');
  return rows[0].ok === 1;
}

module.exports = pool;
module.exports.testConnection = testConnection;
