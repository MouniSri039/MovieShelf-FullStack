/**
 * utils/password.js
 * ------------------------------------------------------------------
 * Password hashing with PBKDF2 (built into Node's "crypto" module).
 *
 * We never store the plain password. Instead we store:
 *     pbkdf2_sha512$<iterations>$<salt hex>$<hash hex>
 *
 * - salt:        16 random bytes, different for every user, so two users with
 *                the same password still get different hashes.
 * - iterations:  210,000 rounds of SHA-512 (OWASP recommendation) makes
 *                brute-force guessing slow.
 * - verification uses crypto.timingSafeEqual so the comparison time does not
 *   leak how many characters matched.
 */
const crypto = require('crypto');
const { promisify } = require('util');

const pbkdf2 = promisify(crypto.pbkdf2);

const ALGORITHM = 'sha512';
const ITERATIONS = 210000;
const KEY_LENGTH = 64; // bytes
const SALT_LENGTH = 16; // bytes

async function hashPassword(plainPassword) {
  const salt = crypto.randomBytes(SALT_LENGTH).toString('hex');
  const derived = await pbkdf2(plainPassword, salt, ITERATIONS, KEY_LENGTH, ALGORITHM);
  return `pbkdf2_${ALGORITHM}$${ITERATIONS}$${salt}$${derived.toString('hex')}`;
}

async function verifyPassword(plainPassword, storedHash) {
  if (typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 4) return false;

  const [scheme, iterationsText, salt, expectedHex] = parts;
  const algorithm = scheme.replace('pbkdf2_', '');
  const iterations = parseInt(iterationsText, 10);
  const expected = Buffer.from(expectedHex, 'hex');

  const derived = await pbkdf2(plainPassword, salt, iterations, expected.length, algorithm);
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
}

module.exports = { hashPassword, verifyPassword };
