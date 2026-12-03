/**
 * controllers/authController.js
 * ------------------------------------------------------------------
 * Registration, login, logout and "who am I?".
 *
 * SESSION HANDLING
 * - On successful login/registration we call req.session.regenerate() to
 *   get a brand-new session id (prevents "session fixation" attacks), then
 *   store the user's id, username and display name in the session.
 * - The session cookie has NO maxAge/expires, so it is a browser-session
 *   cookie: it disappears when the browser is closed, which logs the user out.
 * - Logout destroys the server-side session and clears the cookie.
 */
const db = require('../config/db');
const { hashPassword, verifyPassword } = require('../utils/password');
const v = require('../utils/validators');

const SESSION_COOKIE_NAME = 'movieshelf.sid';

/** Starts a fresh session for the given account row. */
function startSession(req, account) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.user = {
        id: account.id,
        username: account.username,
        displayName: account.display_name
      };
      req.session.save((saveErr) => (saveErr ? reject(saveErr) : resolve()));
    });
  });
}

/** POST /api/auth/register */
async function register(req, res, next) {
  try {
    const displayName = v.clean(req.body.displayName);
    const username = v.clean(req.body.username);
    const email = v.clean(req.body.email).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const confirmPassword = typeof req.body.confirmPassword === 'string' ? req.body.confirmPassword : '';

    // ---- Server-side validation ----
    const errors = {};
    const nameErr = v.lengthError('Display name', displayName, 2, 60);
    if (nameErr) errors.displayName = nameErr;
    if (!v.isUsername(username)) errors.username = 'Username must be 3-30 letters, numbers or underscores.';
    if (!v.isEmail(email)) errors.email = 'Please enter a valid email address.';
    if (!v.isStrongPassword(password)) errors.password = 'Password must be at least 8 characters and include a letter and a number.';
    if (password !== confirmPassword) errors.confirmPassword = 'Passwords do not match.';
    if (Object.keys(errors).length) {
      return res.status(400).json({ error: 'Please fix the highlighted fields.', fields: errors });
    }

    // ---- Uniqueness check (the database also has UNIQUE constraints) ----
    const [existing] = await db.query(
      'SELECT username, email FROM accounts WHERE username = ? OR email = ?',
      [username, email]
    );
    if (existing.length) {
      const fields = {};
      if (existing.some((a) => a.username.toLowerCase() === username.toLowerCase())) fields.username = 'That username is already taken.';
      if (existing.some((a) => a.email.toLowerCase() === email)) fields.email = 'An account with that email already exists.';
      return res.status(409).json({ error: 'Account already exists.', fields });
    }

    // ---- Create the account with a hashed password ----
    const passwordHash = await hashPassword(password);
    const [result] = await db.query(
      'INSERT INTO accounts (username, email, display_name, password_hash) VALUES (?, ?, ?, ?)',
      [username, email, displayName, passwordHash]
    );

    await startSession(req, { id: result.insertId, username, display_name: displayName });
    return res.status(201).json({ message: 'Welcome to MovieShelf!', user: req.session.user });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'That username or email is already registered.' });
    }
    return next(err);
  }
}

/** POST /api/auth/login  (accepts username OR email) */
async function login(req, res, next) {
  try {
    const identifier = v.clean(req.body.identifier).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (!identifier || !password) {
      return res.status(400).json({ error: 'Please enter your username/email and password.' });
    }

    const [rows] = await db.query(
      'SELECT id, username, display_name, password_hash FROM accounts WHERE LOWER(username) = ? OR email = ? LIMIT 1',
      [identifier, identifier]
    );

    // Same message for "no such user" and "wrong password" so attackers
    // cannot discover which usernames exist.
    const account = rows[0];
    const valid = account ? await verifyPassword(password, account.password_hash) : false;
    if (!valid) {
      return res.status(401).json({ error: 'Invalid username/email or password.' });
    }

    await db.query('UPDATE accounts SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?', [account.id]);
    await startSession(req, account);
    return res.json({ message: `Welcome back, ${account.display_name}!`, user: req.session.user });
  } catch (err) {
    return next(err);
  }
}

/** POST /api/auth/logout  and  GET /logout (plain link fallback) */
function logout(req, res, next) {
  const wantsJson = req.method !== 'GET';
  const finish = () => {
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    if (wantsJson) return res.json({ message: 'You have been logged out.' });
    return res.redirect('/login?loggedOut=1');
  };
  if (!req.session) return finish();
  req.session.destroy((err) => {
    if (err) return next(err);
    return finish();
  });
}

/** GET /api/auth/me  -> tells the frontend who (if anyone) is logged in. */
function me(req, res) {
  if (req.session && req.session.user) {
    return res.json({ authenticated: true, user: req.session.user });
  }
  return res.json({ authenticated: false, user: null });
}

module.exports = { register, login, logout, me, SESSION_COOKIE_NAME };
