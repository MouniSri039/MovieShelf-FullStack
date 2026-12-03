/**
 * utils/validators.js
 * ------------------------------------------------------------------
 * Small, readable helpers for SERVER-SIDE validation.
 * The browser also validates forms, but the server never trusts the browser:
 * anyone can send a hand-made HTTP request, so every API re-checks its input.
 */

const WATCH_STATUSES = ['plan_to_watch', 'watching', 'watched'];

/** Trim a value and return it as a string ('' if missing). */
function clean(value) {
  if (value === undefined || value === null) return '';
  return String(value).trim();
}

/** Parse a positive integer id from a URL param or body field; returns null if invalid. */
function parseId(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function isEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value) && value.length <= 120;
}

function isUsername(value) {
  return /^[A-Za-z0-9_]{3,30}$/.test(value);
}

/** At least 8 characters with at least one letter and one number. */
function isStrongPassword(value) {
  return typeof value === 'string' && value.length >= 8 && value.length <= 128 &&
    /[A-Za-z]/.test(value) && /[0-9]/.test(value);
}

/** Check a string's length; returns an error message or null. */
function lengthError(label, value, min, max) {
  if (value.length < min) return `${label} must be at least ${min} characters.`;
  if (value.length > max) return `${label} must be at most ${max} characters.`;
  return null;
}

/** Validate a YYYY-MM-DD date that is not in the future. */
function isValidPastDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + 'T00:00:00Z');
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) return false;
  return value <= todayString();
}

/** Today's date as YYYY-MM-DD (server local time). */
function todayString() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

module.exports = {
  WATCH_STATUSES,
  clean,
  parseId,
  isEmail,
  isUsername,
  isStrongPassword,
  lengthError,
  isValidPastDate,
  todayString
};
