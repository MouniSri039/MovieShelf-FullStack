'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('../config/db');
const movies = require('../controllers/movieController');

function responseCapture() {
  return { body: null, json(value) { this.body = value; return this; }, status() { return this; } };
}

test('movie list combines search, genre, country and industry with duplicate-safe EXISTS filters', () => {
  const built = movies.buildMovieListQueries({
    search: 'Alien', genre: 'sci-fi', country: 'us', industry: 'hollywood', sort: 'newest', page: '2', limit: '12'
  });
  assert.deepEqual(built.countQuery.params, ['%Alien%', '%Alien%', 'sci-fi', 'US', 'hollywood']);
  assert.match(built.countQuery.sql, /EXISTS[\s\S]*movie_genres/);
  assert.match(built.countQuery.sql, /EXISTS[\s\S]*movie_countries/);
  assert.match(built.countQuery.sql, /EXISTS[\s\S]*movie_industries/);
  assert.match(built.movieQuery.sql, /ORDER BY m\.release_year DESC, m\.title ASC LIMIT \? OFFSET \?/);
  assert.deepEqual(built.movieQuery.params, ['%Alien%', '%Alien%', 'sci-fi', 'US', 'hollywood', 12, 12]);
  assert.doesNotMatch(built.movieQuery.sql, /FROM movies m\s+JOIN movie_(?:genres|countries|industries)/);
});

test('paginated list returns total results and page metadata, and clamps pages beyond the results', async () => {
  const originalQuery = db.query;
  try {
    const calls = [];
    db.query = async (sql, params) => {
      calls.push({ sql, params });
      if (sql.startsWith('SELECT COUNT(*)')) return [[{ total: 50 }]];
      return [[{ id: 25, title: 'Example', release_year: 2000, avg_rating: null, review_count: 0 }]];
    };
    const res = responseCapture();
    await movies.listMovies({ query: { page: '2', limit: '24', country: 'GB', industry: 'british-cinema' } }, res, (e) => { throw e; });
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[0].params, ['GB', 'british-cinema']);
    assert.deepEqual(calls[1].params, ['GB', 'british-cinema', 24, 24]);
    assert.deepEqual(res.body.pagination, { totalResults: 50, currentPage: 2, pageSize: 24, totalPages: 3 });
    assert.equal(res.body.movies.length, 1);

    calls.length = 0;
    db.query = async (sql, params) => {
      calls.push({ sql, params });
      if (sql.startsWith('SELECT COUNT(*)')) return [[{ total: 0 }]];
      return [[]];
    };
    const emptyRes = responseCapture();
    await movies.listMovies({ query: { page: '99', limit: '24' } }, emptyRes, (e) => { throw e; });
    assert.deepEqual(emptyRes.body.pagination, { totalResults: 0, currentPage: 1, pageSize: 24, totalPages: 1 });
    assert.deepEqual(calls[1].params, [24, 0]);
  } finally {
    db.query = originalQuery;
  }
});

test('country and industry filter options come from linked catalogue records', async () => {
  const originalQuery = db.query;
  try {
    const calls = [];
    db.query = async (sql) => {
      calls.push(sql);
      if (sql.includes('FROM countries')) return [[{ country_code: 'JP', name: 'Japan' }]];
      return [[{ id: 4, slug: 'japanese-cinema', name: 'Japanese Cinema' }]];
    };
    const countryRes = responseCapture();
    await movies.listCountries({}, countryRes, (e) => { throw e; });
    assert.deepEqual(countryRes.body, { countries: [{ code: 'JP', name: 'Japan' }] });
    assert.match(calls[0], /EXISTS \(SELECT 1 FROM movie_countries/);

    const industryRes = responseCapture();
    await movies.listIndustries({}, industryRes, (e) => { throw e; });
    assert.deepEqual(industryRes.body, { industries: [{ id: 4, slug: 'japanese-cinema', name: 'Japanese Cinema' }] });
    assert.match(calls[1], /EXISTS \(SELECT 1 FROM movie_industries/);
  } finally {
    db.query = originalQuery;
  }
});
