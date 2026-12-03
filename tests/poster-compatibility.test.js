'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('../config/db');
const reviews = require('../controllers/reviewController');
const watchlist = require('../controllers/watchlistController');

function capture() {
  return { value: null, json(value) { this.value = value; return this; } };
}

test('review entries select TMDB poster_path before legacy poster_url', async () => {
  const originalQuery = db.query;
  let sqlSeen = '';
  try {
    db.query = async (sql) => {
      sqlSeen = sql;
      return [[{
        id: 3, movie_id: 7, rating: 5, headline: 'Great', body: 'A good film indeed.',
        contains_spoilers: 0, title: 'La La Land', release_year: 2016,
        poster_url: '/uDO8zWDhfWwoFdKS4fzkUJt0Rf0.jpg', color_primary: '#112233', color_secondary: '#445566'
      }]];
    };
    const res = capture();
    await reviews.listMyReviews({ session: { user: { id: 1 } } }, res, (e) => { throw e; });
    assert.match(sqlSeen, /COALESCE\(m\.poster_path, m\.poster_url\) AS poster_url/);
    assert.equal(res.value.reviews[0].movie.posterUrl, '/uDO8zWDhfWwoFdKS4fzkUJt0Rf0.jpg');
  } finally { db.query = originalQuery; }
});

test('watchlist cards use the same poster_path and legacy poster_url precedence', async () => {
  const originalQuery = db.query;
  let sqlSeen = '';
  try {
    db.query = async (sql) => {
      sqlSeen = sql;
      return [[{
        id: 8, movie_id: 73, status: 'plan_to_watch', title: 'Hanu-Man', release_year: 2024,
        poster_url: '/m1zq48rWSXxplzoJR8YtbXWnnHM.jpg', genres: 'Action', color_primary: '#112233', color_secondary: '#445566'
      }]];
    };
    const res = capture();
    await watchlist.listWatchlist({ session: { user: { id: 1 } }, query: {} }, res, (e) => { throw e; });
    assert.match(sqlSeen, /COALESCE\(m\.poster_path, m\.poster_url\) AS poster_url/);
    assert.equal(res.value.entries[0].movie.posterUrl, '/m1zq48rWSXxplzoJR8YtbXWnnHM.jpg');
  } finally { db.query = originalQuery; }
});
