/**
 * controllers/dashboardController.js
 * ------------------------------------------------------------------
 * Builds the personalised dashboard from REAL database data for the
 * logged-in user (nothing is hard-coded). Used by GET /api/dashboard.
 */
const db = require('../config/db');

/** Returns the last 12 months as [{ key: '2026-01', label: 'Jan 2026' }, ...] oldest first. */
function lastTwelveMonths() {
  const months = [];
  const now = new Date();
  for (let i = 11; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleString('en-US', { month: 'short' }) + ' ' + String(d.getFullYear()).slice(2);
    months.push({ key, label });
  }
  return months;
}

async function getDashboard(req, res, next) {
  try {
    const accountId = req.session.user.id;

    // 1) Watchlist totals per status + total runtime of watched movies.
    const [statusRows] = await db.query(
      `SELECT w.status, COUNT(*) AS total, COALESCE(SUM(m.runtime_minutes), 0) AS minutes
         FROM watchlist w JOIN movies m ON m.id = w.movie_id
        WHERE w.account_id = ?
        GROUP BY w.status`,
      [accountId]
    );
    const byStatus = { plan_to_watch: 0, watching: 0, watched: 0 };
    let minutesWatched = 0;
    statusRows.forEach((r) => {
      byStatus[r.status] = Number(r.total);
      if (r.status === 'watched') minutesWatched = Number(r.minutes);
    });
    const totalEntries = byStatus.plan_to_watch + byStatus.watching + byStatus.watched;

    // 2) Review count and average personal rating.
    const [reviewStats] = await db.query(
      'SELECT COUNT(*) AS total, ROUND(AVG(rating), 2) AS avg_rating FROM reviews WHERE account_id = ?',
      [accountId]
    );
    const reviewCount = Number(reviewStats[0].total);
    const avgRating = reviewStats[0].avg_rating === null ? null : Number(reviewStats[0].avg_rating);

    // 3) Rating distribution (how many 1-star ... 5-star reviews).
    const [ratingRows] = await db.query(
      'SELECT rating, COUNT(*) AS total FROM reviews WHERE account_id = ? GROUP BY rating',
      [accountId]
    );
    const ratingDistribution = [0, 0, 0, 0, 0];
    ratingRows.forEach((r) => { ratingDistribution[Number(r.rating) - 1] = Number(r.total); });

    // 4) Favourite genres: genres of movies on my watchlist or that I reviewed.
    const [genreRows] = await db.query(
      `SELECT g.name, COUNT(DISTINCT mg.movie_id) AS total
         FROM movie_genres mg JOIN genres g ON g.id = mg.genre_id
        WHERE mg.movie_id IN (
              SELECT movie_id FROM watchlist WHERE account_id = ?
              UNION
              SELECT movie_id FROM reviews WHERE account_id = ?)
        GROUP BY g.id, g.name
        ORDER BY total DESC, g.name ASC
        LIMIT 6`,
      [accountId, accountId]
    );
    const favoriteGenres = genreRows.map((g) => ({ name: g.name, count: Number(g.total) }));

    // 5) Monthly viewing statistics for the last 12 months (grouped in JavaScript
    //    so the SQL stays simple and database-independent).
    const [watchedRows] = await db.query(
      `SELECT watched_on FROM watchlist
        WHERE account_id = ? AND status = 'watched' AND watched_on IS NOT NULL`,
      [accountId]
    );
    const months = lastTwelveMonths();
    const counts = Object.fromEntries(months.map((m) => [m.key, 0]));
    watchedRows.forEach((r) => {
      const key = String(r.watched_on).slice(0, 7);
      if (key in counts) counts[key] += 1;
    });
    const monthly = months.map((m) => ({ month: m.label, count: counts[m.key] }));

    // 6) Recent activity: latest watchlist changes and reviews, merged by time.
    const [recentWatch] = await db.query(
      `SELECT w.id, w.status, w.updated_at AS at, m.id AS movie_id, m.title
         FROM watchlist w JOIN movies m ON m.id = w.movie_id
        WHERE w.account_id = ? ORDER BY w.updated_at DESC, w.id DESC LIMIT 8`,
      [accountId]
    );
    const [recentReviews] = await db.query(
      `SELECT r.id, r.rating, r.headline, r.updated_at AS at, m.id AS movie_id, m.title
         FROM reviews r JOIN movies m ON m.id = r.movie_id
        WHERE r.account_id = ? ORDER BY r.updated_at DESC, r.id DESC LIMIT 8`,
      [accountId]
    );
    const recentActivity = [
      ...recentWatch.map((w) => ({ type: 'watchlist', status: w.status, at: w.at, movieId: w.movie_id, title: w.title })),
      ...recentReviews.map((r) => ({ type: 'review', rating: r.rating, headline: r.headline, at: r.at, movieId: r.movie_id, title: r.title }))
    ]
      .sort((a, b) => String(b.at).localeCompare(String(a.at)))
      .slice(0, 8);

    // 7) "Up next": a few movies the user still plans to watch.
    const [upNext] = await db.query(
      `SELECT w.id, m.id AS movie_id, m.title, m.release_year, m.color_primary, m.color_secondary,
              COALESCE(m.poster_path, m.poster_url) AS poster_url
         FROM watchlist w JOIN movies m ON m.id = w.movie_id
        WHERE w.account_id = ? AND w.status IN ('plan_to_watch', 'watching')
        ORDER BY (w.status = 'watching') DESC, w.created_at DESC LIMIT 4`,
      [accountId]
    );

    res.json({
      user: req.session.user,
      stats: {
        totalWatched: byStatus.watched,
        totalEntries,
        byStatus,
        reviewCount,
        avgRating,
        hoursWatched: Math.round((minutesWatched / 60) * 10) / 10
      },
      ratingDistribution,
      favoriteGenres,
      monthly,
      recentActivity,
      upNext: upNext.map((u) => ({
        id: u.id,
        movie: { id: u.movie_id, title: u.title, releaseYear: u.release_year, colorPrimary: u.color_primary, colorSecondary: u.color_secondary, posterUrl: u.poster_url }
      }))
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { getDashboard };
