/**
 * controllers/movieController.js
 * ------------------------------------------------------------------
 * PUBLIC movie catalog: browsing, search, genre filtering and details.
 * Anyone can read the catalog; personal data (watchlists, own reviews)
 * lives in the protected controllers.
 */
const db = require('../config/db');
const v = require('../utils/validators');

// Columns + computed values shared by the list queries.
// Sub-queries calculate the average rating, review count and genre names per movie.
const MOVIE_CARD_COLUMNS = `
  m.id, m.title, m.release_year, m.runtime_minutes, m.director, m.tagline,
  COALESCE(m.poster_path, m.poster_url) AS poster_url, m.backdrop_path, m.release_date, m.original_language,
  m.color_primary, m.color_secondary, m.is_featured,
  (SELECT ROUND(AVG(r.rating), 1) FROM reviews r WHERE r.movie_id = m.id) AS avg_rating,
  (SELECT COUNT(*) FROM reviews r WHERE r.movie_id = m.id) AS review_count,
  (SELECT GROUP_CONCAT(g.name) FROM movie_genres mg JOIN genres g ON g.id = mg.genre_id
     WHERE mg.movie_id = m.id) AS genres`;

// Whitelisted sort options (ORDER BY cannot use "?" placeholders).
const SORTS = {
  title: 'm.title ASC',
  newest: 'm.release_year DESC, m.title ASC',
  oldest: 'm.release_year ASC, m.title ASC',
  rating: 'avg_rating IS NULL, avg_rating DESC, m.title ASC',

  // ---- Used by the home page rows (read-only; no schema change) ----
  // trending: reviews + watchlist adds in the last 30 days. With no recent activity
  //           it falls back to the editorial "featured" flag, then newest releases.
  trending: `(
      (SELECT COUNT(*) FROM reviews r3   WHERE r3.movie_id = m.id AND r3.created_at >= NOW() - INTERVAL 30 DAY) +
      (SELECT COUNT(*) FROM watchlist w3 WHERE w3.movie_id = m.id AND w3.created_at >= NOW() - INTERVAL 30 DAY)
    ) DESC, m.is_featured DESC, m.release_year DESC, m.title ASC`,
  // popular:  all-time reviews + watchlist adds. With no activity it keeps catalog order.
  popular: `(
      (SELECT COUNT(*) FROM reviews r4   WHERE r4.movie_id = m.id) +
      (SELECT COUNT(*) FROM watchlist w4 WHERE w4.movie_id = m.id)
    ) DESC, m.id ASC`,
  // recent:   most recently added to the catalog (created_at, then highest id).
  recent: 'm.created_at DESC, m.id DESC'
};

const MAX_LIST_LIMIT = 60;
const DEFAULT_PAGE_SIZE = 24;

/** Build the read-only catalogue queries; EXISTS filters avoid many-to-many row duplication. */
function buildMovieListQueries(query = {}) {
  const search = v.clean(query.search).slice(0, 100);
  const genre = v.clean(query.genre).slice(0, 40);
  const country = v.clean(query.country).toUpperCase().slice(0, 2);
  const industry = v.clean(query.industry).slice(0, 80);
  const sort = Object.hasOwn(SORTS, query.sort) ? query.sort : 'title';
  const paginated = query.page !== undefined;
  const requestedLimit = Number.parseInt(query.limit, 10);
  const limit = paginated
    ? Math.min(Math.max(requestedLimit || DEFAULT_PAGE_SIZE, 1), MAX_LIST_LIMIT)
    : Math.min(Math.max(requestedLimit || 0, 0), MAX_LIST_LIMIT);
  const page = paginated ? Math.min(Math.max(Number.parseInt(query.page, 10) || 1, 1), 100000000) : 1;
  const offset = (page - 1) * limit;
  const where = [];
  const params = [];

  if (search) {
    where.push('(m.title LIKE ? OR m.director LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }
  if (genre) {
    where.push(`EXISTS (SELECT 1 FROM movie_genres mg2 JOIN genres g2 ON g2.id = mg2.genre_id
                         WHERE mg2.movie_id = m.id AND g2.slug = ?)`);
    params.push(genre);
  }
  if (country) {
    where.push(`EXISTS (SELECT 1 FROM movie_countries mc JOIN countries c ON c.country_code = mc.country_code
                         WHERE mc.movie_id = m.id AND mc.country_code = ?)`);
    params.push(country);
  }
  if (industry) {
    where.push(`EXISTS (SELECT 1 FROM movie_industries mi JOIN film_industries fi ON fi.id = mi.industry_id
                         WHERE mi.movie_id = m.id AND fi.slug = ?)`);
    params.push(industry);
  }

  const predicate = where.length ? ` WHERE ${where.join(' AND ')}` : '';
  const countQuery = { sql: `SELECT COUNT(*) AS total FROM movies m${predicate}`, params: [...params] };
  let sql = `SELECT ${MOVIE_CARD_COLUMNS} FROM movies m${predicate} ORDER BY ${SORTS[sort]}`;
  const movieParams = [...params];
  if (paginated) {
    sql += ' LIMIT ? OFFSET ?';
    movieParams.push(limit, offset);
  } else if (limit > 0) {
    sql += ' LIMIT ?';
    movieParams.push(limit);
  }

  return { countQuery, movieQuery: { sql, params: movieParams }, page, limit, paginated };
}

/** Converts raw DB values into clean JSON for the frontend. */
function formatMovie(row) {
  return {
    id: row.id,
    title: row.title,
    releaseYear: row.release_year,
    runtimeMinutes: row.runtime_minutes,
    director: row.director,
    tagline: row.tagline,
    posterUrl: row.poster_url,
    backdropUrl: row.backdrop_path,
    releaseDate: row.release_date,
    originalLanguage: row.original_language,
    colorPrimary: row.color_primary,
    colorSecondary: row.color_secondary,
    isFeatured: Boolean(Number(row.is_featured)),
    avgRating: row.avg_rating === null || row.avg_rating === undefined ? null : Number(row.avg_rating),
    reviewCount: Number(row.review_count || 0),
    genres: row.genres ? String(row.genres).split(',').sort() : []
  };
}

/** GET /api/movies?search=&genre=&country=&industry=&sort=&page=&limit= */
async function listMovies(req, res, next) {
  try {
    const built = buildMovieListQueries(req.query);
    let total = null;
    if (built.paginated) {
      const [countRows] = await db.query(built.countQuery.sql, built.countQuery.params);
      total = Number(countRows[0] && countRows[0].total || 0);
      const totalPages = Math.max(1, Math.ceil(total / built.limit));
      if (built.page > totalPages) {
        built.page = totalPages;
        built.movieQuery.params[built.movieQuery.params.length - 1] = (built.page - 1) * built.limit;
      }
    }
    const [rows] = await db.query(built.movieQuery.sql, built.movieQuery.params);
    const response = { movies: rows.map(formatMovie) };
    if (built.paginated) {
      response.pagination = {
        totalResults: total,
        currentPage: built.page,
        pageSize: built.limit,
        totalPages: Math.max(1, Math.ceil(total / built.limit))
      };
    }
    res.json(response);
  } catch (err) {
    next(err);
  }
}

/** Read-only filter options for Discover. */
async function listCountries(req, res, next) {
  try {
    const [rows] = await db.query(
      `SELECT c.country_code, c.name FROM countries c
        WHERE EXISTS (SELECT 1 FROM movie_countries mc WHERE mc.country_code = c.country_code)
        ORDER BY c.name`
    );
    res.json({ countries: rows.map((row) => ({ code: row.country_code, name: row.name })) });
  } catch (err) { next(err); }
}

async function listIndustries(req, res, next) {
  try {
    const [rows] = await db.query(
      `SELECT fi.id, fi.name, fi.slug FROM film_industries fi
        WHERE EXISTS (SELECT 1 FROM movie_industries mi WHERE mi.industry_id = fi.id)
        ORDER BY fi.name`
    );
    res.json({ industries: rows });
  } catch (err) { next(err); }
}

/** GET /api/movies/featured */
async function featuredMovies(req, res, next) {
  try {
    const [rows] = await db.query(
      `SELECT ${MOVIE_CARD_COLUMNS} FROM movies m WHERE m.is_featured = 1 ORDER BY m.release_year DESC LIMIT 6`
    );
    res.json({ movies: rows.map(formatMovie) });
  } catch (err) {
    next(err);
  }
}

/** GET /api/movies/:id  -> movie details + public reviews (+ the viewer's own status if logged in) */
async function getMovie(req, res, next) {
  try {
    const id = v.parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid movie id.' });

    const [rows] = await db.query(
      `SELECT ${MOVIE_CARD_COLUMNS}, m.synopsis, m.cast_list, m.age_rating FROM movies m WHERE m.id = ?`,
      [id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Movie not found.' });

    const movie = formatMovie(rows[0]);
    movie.synopsis = rows[0].synopsis;
    movie.cast = rows[0].cast_list ? rows[0].cast_list.split(',').map((s) => s.trim()) : [];
    movie.ageRating = rows[0].age_rating;

    // Public reviews, newest first, with the author's display name.
    const [reviews] = await db.query(
      `SELECT r.id, r.rating, r.headline, r.body, r.contains_spoilers, r.created_at, r.updated_at,
              a.display_name AS author, r.account_id
         FROM reviews r JOIN accounts a ON a.id = r.account_id
        WHERE r.movie_id = ?
        ORDER BY r.created_at DESC, r.id DESC`,
      [id]
    );

    // If someone is logged in, tell the page about THEIR watchlist entry and review.
    let viewer = null;
    const user = req.session && req.session.user;
    if (user) {
      const [wl] = await db.query(
        'SELECT id, status, watched_on, notes FROM watchlist WHERE account_id = ? AND movie_id = ?',
        [user.id, id]
      );
      const own = reviews.find((r) => Number(r.account_id) === Number(user.id));
      viewer = {
        watchlist: wl[0] ? { id: wl[0].id, status: wl[0].status, watchedOn: wl[0].watched_on, notes: wl[0].notes } : null,
        reviewId: own ? own.id : null
      };
    }

    res.json({
      movie,
      reviews: reviews.map((r) => ({
        id: r.id,
        rating: r.rating,
        headline: r.headline,
        body: r.body,
        containsSpoilers: Boolean(Number(r.contains_spoilers)),
        author: r.author,
        isMine: Boolean(user && Number(r.account_id) === Number(user.id)),
        createdAt: r.created_at,
        updatedAt: r.updated_at
      })),
      viewer
    });
  } catch (err) {
    next(err);
  }
}

/** GET /api/genres  -> all genres with movie counts (for filters and dropdowns) */
async function listGenres(req, res, next) {
  try {
    const [rows] = await db.query(
      `SELECT g.id, g.name, g.slug, COUNT(mg.movie_id) AS movie_count
         FROM genres g LEFT JOIN movie_genres mg ON mg.genre_id = g.id
        GROUP BY g.id, g.name, g.slug
        ORDER BY g.name`
    );
    res.json({ genres: rows.map((g) => ({ id: g.id, name: g.name, slug: g.slug, movieCount: Number(g.movie_count) })) });
  } catch (err) {
    next(err);
  }
}

module.exports = { listMovies, listCountries, listIndustries, featuredMovies, getMovie, listGenres, formatMovie, MOVIE_CARD_COLUMNS, buildMovieListQueries };
