/**
 * controllers/reviewController.js
 * ------------------------------------------------------------------
 * CRUD for the logged-in user's movie reviews.
 * Routes are protected by requireAuth; update/delete also verify ownership.
 *
 *   CREATE  POST   /api/reviews          write a review
 *   READ    GET    /api/reviews          list my reviews
 *   READ    GET    /api/reviews/:id      one of my reviews (for editing)
 *   UPDATE  PUT    /api/reviews/:id      edit my review
 *   DELETE  DELETE /api/reviews/:id      delete my review
 */
const db = require('../config/db');
const v = require('../utils/validators');
const { checkOwnership, rejectIfNotOwner } = require('../utils/ownership');

const REVIEW_SELECT = `
  SELECT r.id, r.movie_id, r.rating, r.headline, r.body, r.contains_spoilers,
         r.created_at, r.updated_at,
         m.title, m.release_year, COALESCE(m.poster_path, m.poster_url) AS poster_url,
         m.color_primary, m.color_secondary
    FROM reviews r JOIN movies m ON m.id = r.movie_id`;

function formatReview(row) {
  return {
    id: row.id,
    rating: row.rating,
    headline: row.headline,
    body: row.body,
    containsSpoilers: Boolean(Number(row.contains_spoilers)),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    movie: {
      id: row.movie_id,
      title: row.title,
      releaseYear: row.release_year,
      posterUrl: row.poster_url,
      colorPrimary: row.color_primary,
      colorSecondary: row.color_secondary
    }
  };
}

/** Validates review fields; returns { data } or { errors }. */
function validateReview(body) {
  const rating = Number(body.rating);
  const headline = v.clean(body.headline);
  const text = v.clean(body.body);
  const containsSpoilers = body.containsSpoilers === true || body.containsSpoilers === 'true' || body.containsSpoilers === 1;

  const errors = {};
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) errors.rating = 'Rating must be a whole number from 1 to 5.';
  const hErr = v.lengthError('Headline', headline, 3, 120);
  if (hErr) errors.headline = hErr;
  const bErr = v.lengthError('Review', text, 10, 3000);
  if (bErr) errors.body = bErr;

  if (Object.keys(errors).length) return { errors };
  return { data: { rating, headline, body: text, containsSpoilers: containsSpoilers ? 1 : 0 } };
}

/** READ: GET /api/reviews */
async function listMyReviews(req, res, next) {
  try {
    const [rows] = await db.query(
      `${REVIEW_SELECT} WHERE r.account_id = ? ORDER BY r.updated_at DESC, r.id DESC`,
      [req.session.user.id]
    );
    res.json({ reviews: rows.map(formatReview) });
  } catch (err) {
    next(err);
  }
}

/** READ: GET /api/reviews/:id  (only your own) */
async function getMyReview(req, res, next) {
  try {
    const id = v.parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid review id.' });
    const ownership = await checkOwnership('reviews', id, req.session.user.id);
    if (rejectIfNotOwner(res, ownership, 'Review')) return;
    const [rows] = await db.query(`${REVIEW_SELECT} WHERE r.id = ?`, [id]);
    res.json({ review: formatReview(rows[0]) });
  } catch (err) {
    next(err);
  }
}

/** CREATE: POST /api/reviews  { movieId, rating, headline, body, containsSpoilers } */
async function createReview(req, res, next) {
  try {
    const accountId = req.session.user.id;
    const movieId = v.parseId(req.body.movieId);
    if (!movieId) return res.status(400).json({ error: 'Please choose a movie to review.', fields: { movieId: 'Required.' } });

    const { data, errors } = validateReview(req.body);
    if (errors) return res.status(400).json({ error: 'Please fix the highlighted fields.', fields: errors });

    const [movie] = await db.query('SELECT id, title FROM movies WHERE id = ?', [movieId]);
    if (!movie.length) return res.status(404).json({ error: 'Movie not found.' });

    // One review per user per movie (also enforced by a UNIQUE key in the database).
    const [dupe] = await db.query('SELECT id FROM reviews WHERE account_id = ? AND movie_id = ?', [accountId, movieId]);
    if (dupe.length) {
      return res.status(409).json({ error: `You already reviewed "${movie[0].title}". Edit your existing review instead.`, id: dupe[0].id });
    }

    const [result] = await db.query(
      `INSERT INTO reviews (account_id, movie_id, rating, headline, body, contains_spoilers)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [accountId, movieId, data.rating, data.headline, data.body, data.containsSpoilers]
    );
    const [rows] = await db.query(`${REVIEW_SELECT} WHERE r.id = ?`, [result.insertId]);
    res.status(201).json({ message: `Review for "${movie[0].title}" published.`, review: formatReview(rows[0]) });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'You already reviewed this movie.' });
    next(err);
  }
}

/** UPDATE: PUT /api/reviews/:id */
async function updateReview(req, res, next) {
  try {
    const accountId = req.session.user.id;
    const id = v.parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid review id.' });

    const ownership = await checkOwnership('reviews', id, accountId);
    if (rejectIfNotOwner(res, ownership, 'Review')) return;

    const { data, errors } = validateReview(req.body);
    if (errors) return res.status(400).json({ error: 'Please fix the highlighted fields.', fields: errors });

    const [result] = await db.query(
      `UPDATE reviews SET rating = ?, headline = ?, body = ?, contains_spoilers = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND account_id = ?`,
      [data.rating, data.headline, data.body, data.containsSpoilers, id, accountId]
    );
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Review not found.' });

    const [rows] = await db.query(`${REVIEW_SELECT} WHERE r.id = ?`, [id]);
    res.json({ message: 'Review updated.', review: formatReview(rows[0]) });
  } catch (err) {
    next(err);
  }
}

/** DELETE: DELETE /api/reviews/:id */
async function deleteReview(req, res, next) {
  try {
    const accountId = req.session.user.id;
    const id = v.parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid review id.' });

    const ownership = await checkOwnership('reviews', id, accountId);
    if (rejectIfNotOwner(res, ownership, 'Review')) return;

    const [result] = await db.query('DELETE FROM reviews WHERE id = ? AND account_id = ?', [id, accountId]);
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Review not found.' });
    res.json({ message: 'Review deleted.', id });
  } catch (err) {
    next(err);
  }
}

module.exports = { listMyReviews, getMyReview, createReview, updateReview, deleteReview };
