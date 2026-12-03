/**
 * utils/ownership.js
 * ------------------------------------------------------------------
 * AUTHORIZATION helper: makes sure a record belongs to the logged-in user
 * before we let them update or delete it.
 *
 * Returns one of:
 *   'ok'         -> the record exists and belongs to this account
 *   'not_found'  -> no record with that id            (HTTP 404)
 *   'forbidden'  -> it exists but belongs to someone else (HTTP 403)
 *
 * As a second layer of protection, the UPDATE/DELETE queries themselves also
 * include "AND account_id = ?" so they can never touch another user's row.
 */
const db = require('../config/db');

// Only these table names may be used (table names cannot be "?" parameters,
// so we whitelist them to keep the query safe).
const OWNED_TABLES = ['reviews', 'watchlist'];

async function checkOwnership(table, recordId, accountId) {
  if (!OWNED_TABLES.includes(table)) {
    throw new Error(`checkOwnership: table "${table}" is not allowed`);
  }
  const [rows] = await db.query(`SELECT account_id FROM ${table} WHERE id = ?`, [recordId]);
  if (rows.length === 0) return 'not_found';
  if (Number(rows[0].account_id) !== Number(accountId)) return 'forbidden';
  return 'ok';
}

/** Sends the matching HTTP error for a failed ownership check. Returns true if a response was sent. */
function rejectIfNotOwner(res, result, label) {
  if (result === 'not_found') {
    res.status(404).json({ error: `${label} not found.` });
    return true;
  }
  if (result === 'forbidden') {
    res.status(403).json({ error: `You can only change your own ${label.toLowerCase()}s.` });
    return true;
  }
  return false;
}

module.exports = { checkOwnership, rejectIfNotOwner };
