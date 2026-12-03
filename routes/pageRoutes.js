/**
 * routes/pageRoutes.js
 * ------------------------------------------------------------------
 * Serves the HTML pages.
 *  - Public pages live in views/public and anyone can open them.
 *  - Private pages live in views/private and are ONLY sent after
 *    requireAuthPage confirms a logged-in session. They are deliberately
 *    NOT inside the /public static folder, so there is no way to fetch
 *    them directly while logged out.
 */
const path = require('path');
const express = require('express');
const { requireAuthPage, redirectIfAuthenticated, noStore } = require('../middleware/auth');
const { logout } = require('../controllers/authController');

const router = express.Router();
const PUBLIC_DIR = path.join(__dirname, '..', 'views', 'public');
const PRIVATE_DIR = path.join(__dirname, '..', 'views', 'private');

const sendPublic = (file) => (req, res) => res.sendFile(path.join(PUBLIC_DIR, file));
const sendPrivate = (file) => (req, res) => res.sendFile(path.join(PRIVATE_DIR, file));

// ---- Public pages ----
router.get('/', sendPublic('index.html'));
router.get('/discover', sendPublic('discover.html'));
router.get('/movie/:id', sendPublic('movie.html'));
router.get('/login', noStore, redirectIfAuthenticated, sendPublic('login.html'));
router.get('/register', noStore, redirectIfAuthenticated, sendPublic('register.html'));

// Plain-link logout (works even without JavaScript).
router.get('/logout', logout);

// ---- Protected pages (login required, enforced on the server) ----
router.get('/dashboard', requireAuthPage, noStore, sendPrivate('dashboard.html'));
router.get('/watchlist', requireAuthPage, noStore, sendPrivate('watchlist.html'));
router.get('/reviews', requireAuthPage, noStore, sendPrivate('reviews.html'));
router.get('/profile', requireAuthPage, noStore, sendPrivate('profile.html'));

module.exports = router;
