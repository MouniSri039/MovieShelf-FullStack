/**
 * routes/authRoutes.js  ->  mounted at /api/auth
 * Public endpoints for registering, logging in, logging out and session status.
 */
const express = require('express');
const auth = require('../controllers/authController');

const router = express.Router();

router.post('/register', auth.register);
router.post('/login', auth.login);
router.post('/logout', auth.logout);
router.get('/me', auth.me);

module.exports = router;
