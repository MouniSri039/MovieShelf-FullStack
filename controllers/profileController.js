/**
 * controllers/profileController.js
 * ------------------------------------------------------------------
 * Read and update the logged-in user's own profile, and change password.
 * The account id ALWAYS comes from the session, never from the request,
 * so a user can never edit someone else's profile.
 */
const db = require('../config/db');
const v = require('../utils/validators');
const { hashPassword, verifyPassword } = require('../utils/password');

/** GET /api/profile */
async function getProfile(req, res, next) {
  try {
    const accountId = req.session.user.id;
    const [rows] = await db.query(
      `SELECT a.id, a.username, a.email, a.display_name, a.bio, a.favorite_genre_id,
              a.created_at, a.last_login_at, g.name AS favorite_genre
         FROM accounts a LEFT JOIN genres g ON g.id = a.favorite_genre_id
        WHERE a.id = ?`,
      [accountId]
    );
    if (!rows.length) return res.status(404).json({ error: 'Account not found.' });
    const a = rows[0];

    const [[counts]] = await db.query(
      `SELECT (SELECT COUNT(*) FROM watchlist WHERE account_id = ?) AS watchlist_count,
              (SELECT COUNT(*) FROM reviews WHERE account_id = ?) AS review_count`,
      [accountId, accountId]
    );

    res.json({
      profile: {
        id: a.id,
        username: a.username,
        email: a.email,
        displayName: a.display_name,
        bio: a.bio || '',
        favoriteGenreId: a.favorite_genre_id,
        favoriteGenre: a.favorite_genre,
        memberSince: a.created_at,
        lastLoginAt: a.last_login_at,
        watchlistCount: Number(counts.watchlist_count),
        reviewCount: Number(counts.review_count)
      }
    });
  } catch (err) {
    next(err);
  }
}

/** PUT /api/profile  { displayName, email, bio, favoriteGenreId } */
async function updateProfile(req, res, next) {
  try {
    const accountId = req.session.user.id;
    const displayName = v.clean(req.body.displayName);
    const email = v.clean(req.body.email).toLowerCase();
    const bio = v.clean(req.body.bio);
    const rawGenre = req.body.favoriteGenreId;
    const favoriteGenreId = rawGenre === '' || rawGenre === null || rawGenre === undefined ? null : v.parseId(rawGenre);

    const errors = {};
    const nameErr = v.lengthError('Display name', displayName, 2, 60);
    if (nameErr) errors.displayName = nameErr;
    if (!v.isEmail(email)) errors.email = 'Please enter a valid email address.';
    if (bio.length > 500) errors.bio = 'Bio must be at most 500 characters.';
    if (rawGenre !== '' && rawGenre !== null && rawGenre !== undefined && !favoriteGenreId) errors.favoriteGenreId = 'Invalid genre.';
    if (Object.keys(errors).length) return res.status(400).json({ error: 'Please fix the highlighted fields.', fields: errors });

    if (favoriteGenreId) {
      const [g] = await db.query('SELECT id FROM genres WHERE id = ?', [favoriteGenreId]);
      if (!g.length) return res.status(400).json({ error: 'Invalid genre.', fields: { favoriteGenreId: 'Invalid genre.' } });
    }

    const [taken] = await db.query('SELECT id FROM accounts WHERE email = ? AND id <> ?', [email, accountId]);
    if (taken.length) return res.status(409).json({ error: 'That email is used by another account.', fields: { email: 'Already in use.' } });

    await db.query(
      `UPDATE accounts SET display_name = ?, email = ?, bio = ?, favorite_genre_id = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?`,
      [displayName, email, bio || null, favoriteGenreId, accountId]
    );

    // Keep the name shown in the navigation bar in sync.
    req.session.user.displayName = displayName;
    res.json({ message: 'Profile updated.', user: req.session.user });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'That email is used by another account.' });
    next(err);
  }
}

/** PUT /api/profile/password  { currentPassword, newPassword, confirmPassword } */
async function changePassword(req, res, next) {
  try {
    const accountId = req.session.user.id;
    const { currentPassword = '', newPassword = '', confirmPassword = '' } = req.body;

    if (!v.isStrongPassword(newPassword)) {
      return res.status(400).json({ error: 'New password must be at least 8 characters and include a letter and a number.', fields: { newPassword: 'Too weak.' } });
    }
    if (newPassword !== confirmPassword) {
      return res.status(400).json({ error: 'New passwords do not match.', fields: { confirmPassword: 'Does not match.' } });
    }

    const [rows] = await db.query('SELECT password_hash FROM accounts WHERE id = ?', [accountId]);
    const ok = rows.length && (await verifyPassword(String(currentPassword), rows[0].password_hash));
    if (!ok) return res.status(400).json({ error: 'Current password is incorrect.', fields: { currentPassword: 'Incorrect.' } });

    const hash = await hashPassword(newPassword);
    await db.query('UPDATE accounts SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [hash, accountId]);
    res.json({ message: 'Password changed.' });
  } catch (err) {
    next(err);
  }
}

module.exports = { getProfile, updateProfile, changePassword };
