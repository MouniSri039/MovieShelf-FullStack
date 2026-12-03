/**
 * controllers/watchlistController.js
 * ------------------------------------------------------------------
 * CRUD for the logged-in user's personal watchlist.
 * All routes using this controller are behind requireAuth, and every query
 * is scoped to req.session.user.id, so users only ever see/change their own rows.
 *
 *   CREATE  POST   /api/watchlist          add a movie
 *   READ    GET    /api/watchlist          list my entries
 *   UPDATE  PUT    /api/watchlist/:id      change status / watched date / notes
 *   DELETE  DELETE /api/watchlist/:id      remove an entry
 */
const db = require('../config/db');
const v = require('../utils/validators');
const { checkOwnership, rejectIfNotOwner } = require('../utils/ownership');

function formatEntry(row) {
  return {
    id: row.id,
    status: row.status,
    watchedOn: row.watched_on,
    notes: row.notes || '',
    addedAt: row.created_at,
    updatedAt: row.updated_at,
    movie: {
      id: row.movie_id,
      title: row.title,
      releaseYear: row.release_year,
      runtimeMinutes: row.runtime_minutes,
      director: row.director,
      posterUrl: row.poster_url,
      colorPrimary: row.color_primary,
      colorSecondary: row.color_secondary,
      genres: row.genres ? String(row.genres).split(',').sort() : []
    }
  };
}

const ENTRY_SELECT = `
  SELECT w.id, w.status, w.watched_on, w.notes, w.created_at, w.updated_at, w.movie_id,
         m.title, m.release_year, m.runtime_minutes, m.director,
         COALESCE(m.poster_path, m.poster_url) AS poster_url,
         m.color_primary, m.color_secondary,
         (SELECT GROUP_CONCAT(g.name) FROM movie_genres mg JOIN genres g ON g.id = mg.genre_id
            WHERE mg.movie_id = m.id) AS genres
    FROM watchlist w JOIN movies m ON m.id = w.movie_id`;

/** READ: GET /api/watchlist?status= */
async function listWatchlist(req, res, next) {
  try {
    const accountId = req.session.user.id;
    const status = v.clean(req.query.status);
    let sql = `${ENTRY_SELECT} WHERE w.account_id = ?`;
    const params = [accountId];
    if (status) {
      if (!v.WATCH_STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid status filter.' });
      sql += ' AND w.status = ?';
      params.push(status);
    }
    sql += ' ORDER BY w.updated_at DESC, w.id DESC';
    const [rows] = await db.query(sql, params);
    res.json({ entries: rows.map(formatEntry) });
  } catch (err) {
    next(err);
  }
}

/** CREATE: POST /api/watchlist  { movieId, status?, notes? } */
async function addToWatchlist(req, res, next) {
  try {
    const accountId = req.session.user.id;
    const movieId = v.parseId(req.body.movieId);
    const status = v.clean(req.body.status) || 'plan_to_watch';
    const notes = v.clean(req.body.notes);

    if (!movieId) return res.status(400).json({ error: 'Please choose a movie.' });
    if (!v.WATCH_STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid status.' });
    if (notes.length > 500) return res.status(400).json({ error: 'Notes must be at most 500 characters.' });

    const [movie] = await db.query('SELECT id, title FROM movies WHERE id = ?', [movieId]);
    if (!movie.length) return res.status(404).json({ error: 'Movie not found.' });

    const [dupe] = await db.query('SELECT id FROM watchlist WHERE account_id = ? AND movie_id = ?', [accountId, movieId]);
    if (dupe.length) return res.status(409).json({ error: `"${movie[0].title}" is already on your watchlist.`, id: dupe[0].id });

    // If the movie is added as already "watched", remember today's date for the stats.
    const watchedOn = status === 'watched' ? v.todayString() : null;
    const [result] = await db.query(
      'INSERT INTO watchlist (account_id, movie_id, status, watched_on, notes) VALUES (?, ?, ?, ?, ?)',
      [accountId, movieId, status, watchedOn, notes || null]
    );

    const [rows] = await db.query(`${ENTRY_SELECT} WHERE w.id = ?`, [result.insertId]);
    res.status(201).json({ message: `Added "${movie[0].title}" to your watchlist.`, entry: formatEntry(rows[0]) });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'That movie is already on your watchlist.' });
    next(err);
  }
}

/** UPDATE: PUT /api/watchlist/:id  { status, watchedOn?, notes? } */
async function updateWatchlist(req, res, next) {
  try {
    const accountId = req.session.user.id;
    const id = v.parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid watchlist id.' });

    // Authorization: the entry must belong to the logged-in user.
    const ownership = await checkOwnership('watchlist', id, accountId);
    if (rejectIfNotOwner(res, ownership, 'Watchlist entry')) return;

    const status = v.clean(req.body.status);
    const notes = v.clean(req.body.notes);
    let watchedOn = v.clean(req.body.watchedOn);

    if (!v.WATCH_STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid status.' });
    if (notes.length > 500) return res.status(400).json({ error: 'Notes must be at most 500 characters.' });

    if (status === 'watched') {
      if (watchedOn && !v.isValidPastDate(watchedOn)) {
        return res.status(400).json({ error: 'Watched date must be a valid date that is not in the future.' });
      }
      if (!watchedOn) {
        // Keep the existing watched date if there is one, otherwise use today.
        const [current] = await db.query('SELECT watched_on FROM watchlist WHERE id = ?', [id]);
        watchedOn = (current[0] && current[0].watched_on) || v.todayString();
      }
    } else {
      watchedOn = null; // not watched yet -> no watched date
    }

    const [result] = await db.query(
      `UPDATE watchlist SET status = ?, watched_on = ?, notes = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND account_id = ?`,
      [status, watchedOn, notes || null, id, accountId]
    );
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Watchlist entry not found.' });

    const [rows] = await db.query(`${ENTRY_SELECT} WHERE w.id = ?`, [id]);
    res.json({ message: 'Watchlist entry updated.', entry: formatEntry(rows[0]) });
  } catch (err) {
    next(err);
  }
}

/** DELETE: DELETE /api/watchlist/:id */
async function removeFromWatchlist(req, res, next) {
  try {
    const accountId = req.session.user.id;
    const id = v.parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid watchlist id.' });

    const ownership = await checkOwnership('watchlist', id, accountId);
    if (rejectIfNotOwner(res, ownership, 'Watchlist entry')) return;

    const [result] = await db.query('DELETE FROM watchlist WHERE id = ? AND account_id = ?', [id, accountId]);
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Watchlist entry not found.' });
    res.json({ message: 'Removed from your watchlist.', id });
  } catch (err) {
    next(err);
  }
}

module.exports = { listWatchlist, addToWatchlist, updateWatchlist, removeFromWatchlist };
