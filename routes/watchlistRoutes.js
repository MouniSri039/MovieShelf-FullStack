/**
 * routes/watchlistRoutes.js  ->  mounted at /api/watchlist
 * PROTECTED: router.use(requireAuth) runs before EVERY route below, so a
 * logged-out request (from the page or from curl/Postman) gets 401.
 */
const express = require('express');
const { requireAuth, noStore } = require('../middleware/auth');
const watchlist = require('../controllers/watchlistController');

const router = express.Router();
router.use(requireAuth, noStore);

router.get('/', watchlist.listWatchlist);          // READ
router.post('/', watchlist.addToWatchlist);        // CREATE
router.put('/:id', watchlist.updateWatchlist);     // UPDATE
router.delete('/:id', watchlist.removeFromWatchlist); // DELETE

module.exports = router;
