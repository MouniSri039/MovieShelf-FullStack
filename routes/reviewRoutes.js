/**
 * routes/reviewRoutes.js  ->  mounted at /api/reviews
 * PROTECTED: every route requires a logged-in session.
 */
const express = require('express');
const { requireAuth, noStore } = require('../middleware/auth');
const reviews = require('../controllers/reviewController');

const router = express.Router();
router.use(requireAuth, noStore);

router.get('/', reviews.listMyReviews);     // READ (list)
router.get('/:id', reviews.getMyReview);    // READ (one)
router.post('/', reviews.createReview);     // CREATE
router.put('/:id', reviews.updateReview);   // UPDATE
router.delete('/:id', reviews.deleteReview); // DELETE

module.exports = router;
