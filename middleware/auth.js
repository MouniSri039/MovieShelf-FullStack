/**
 * middleware/auth.js
 * ------------------------------------------------------------------
 * AUTHENTICATION middleware. This is what really protects the site:
 * hiding a button in the browser is not security, so every protected
 * page and API route passes through one of these functions first.
 *
 * When a user logs in, authController stores a small object in the
 * server-side session:   req.session.user = { id, username, displayName }
 * The browser only holds a random session id cookie; the data stays on the server.
 */

/** For JSON API routes: reject with 401 Unauthorized if not logged in. */
function requireAuth(req, res, next) {
  if (req.session && req.session.user && req.session.user.id) {
    return next();
  }
  return res.status(401).json({ error: 'You must be logged in to do that.' });
}

/** For protected HTML pages: send logged-out visitors to the login page. */
function requireAuthPage(req, res, next) {
  if (req.session && req.session.user && req.session.user.id) {
    return next();
  }
  const nextUrl = encodeURIComponent(req.originalUrl || '/dashboard');
  return res.redirect(`/login?next=${nextUrl}`);
}

/** For the login/register pages: a logged-in user goes straight to the dashboard. */
function redirectIfAuthenticated(req, res, next) {
  if (req.session && req.session.user) {
    return res.redirect('/dashboard');
  }
  return next();
}

/**
 * Prevents the browser from caching private responses. Without this, pressing
 * "Back" after logging out could show a cached copy of a private page.
 */
function noStore(req, res, next) {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.set('Pragma', 'no-cache');
  next();
}

module.exports = { requireAuth, requireAuthPage, redirectIfAuthenticated, noStore };
