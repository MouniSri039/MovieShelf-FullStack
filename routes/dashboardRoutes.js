/**
 * routes/dashboardRoutes.js  ->  mounted at /api
 * PROTECTED: personal dashboard statistics and profile management.
 */
const express = require('express');
const { requireAuth, noStore } = require('../middleware/auth');
const dashboard = require('../controllers/dashboardController');
const profile = require('../controllers/profileController');

const router = express.Router();

router.get('/dashboard', requireAuth, noStore, dashboard.getDashboard);
router.get('/profile', requireAuth, noStore, profile.getProfile);
router.put('/profile', requireAuth, noStore, profile.updateProfile);
router.put('/profile/password', requireAuth, noStore, profile.changePassword);

module.exports = router;
