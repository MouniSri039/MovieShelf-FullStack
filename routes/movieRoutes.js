/**
 * routes/movieRoutes.js  ->  mounted at /api
 * PUBLIC catalog endpoints (no login needed to browse movies).
 */
const express = require('express');
const movies = require('../controllers/movieController');

const router = express.Router();

router.get('/movies', movies.listMovies);
router.get('/movies/featured', movies.featuredMovies); // must come before /movies/:id
router.get('/countries', movies.listCountries);
router.get('/industries', movies.listIndustries);
router.get('/movies/:id', movies.getMovie);
router.get('/genres', movies.listGenres);

module.exports = router;
