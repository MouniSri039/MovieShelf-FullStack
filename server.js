/**
 * server.js — MovieShelf entry point
 * ------------------------------------------------------------------
 * Wires together: environment config, security headers, JSON parsing,
 * sessions, static files, page routes, API routes and error handling.
 */
require('dotenv').config();

const path = require('path');
const express = require('express');
const session = require('express-session');
const db = require('./config/db');
const { explainDbError } = require('./config/dbOptions');
const { SESSION_COOKIE_NAME } = require('./controllers/authController');

// ---- Fail fast if required secrets are missing ----
if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 16) {
  console.error('ERROR: SESSION_SECRET is missing or too short. Copy .env.example to .env and set it.');
  process.exit(1);
}

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.disable('x-powered-by');
if (process.env.COOKIE_SECURE === 'true') app.set('trust proxy', 1);

// ---- Basic security headers ----
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('X-Frame-Options', 'DENY');
  res.set('Referrer-Policy', 'same-origin');
  next();
});

// ---- Parse JSON request bodies (size-limited) ----
app.use(express.json({ limit: '20kb' }));

/**
 * ---- SESSIONS ----
 * - The session data is stored on the server; the browser only gets a
 *   random, signed session id in the "movieshelf.sid" cookie.
 * - cookie has NO maxAge / expires  ->  it is a *browser-session cookie*,
 *   deleted when the browser is closed (= user is logged out).
 * - httpOnly: JavaScript in the page cannot read the cookie.
 * - sameSite 'lax': the cookie is not sent on cross-site POST/PUT/DELETE requests.
 * - saveUninitialized false: no session is created until someone logs in.
 */
app.use(session({
  name: SESSION_COOKIE_NAME,
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === 'true'
    // intentionally no maxAge -> session cookie
  }
}));

// ---- Static assets (CSS, JS, images). index:false so "/" goes to our page route. ----
app.use(express.static(path.join(__dirname, 'public'), { index: false }));

// ---- API routes ----
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api', require('./routes/movieRoutes'));
app.use('/api/watchlist', require('./routes/watchlistRoutes'));
app.use('/api/reviews', require('./routes/reviewRoutes'));
app.use('/api', require('./routes/dashboardRoutes'));

// ---- HTML page routes ----
app.use('/', require('./routes/pageRoutes'));

// ---- 404 handling ----
app.use('/api', (req, res) => res.status(404).json({ error: 'API endpoint not found.' }));
app.use((req, res) => res.status(404).sendFile(path.join(__dirname, 'views', 'public', '404.html')));

// ---- Central error handler: log details on the server, show a safe message to the user ----
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Request body is not valid JSON.' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request body is too large.' });
  }
  console.error('[MovieShelf error]', err);
  const status = err.status || 500;
  if (req.originalUrl.startsWith('/api')) {
    return res.status(status).json({ error: 'Something went wrong on our side. Please try again.' });
  }
  return res.status(status).send('Something went wrong. Please try again later.');
});

// ---- Start the server after confirming the database is reachable ----
db.testConnection()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`MovieShelf is running at http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Could not connect to MySQL. Check DB_* values in .env and that MySQL is running.');
    console.error(err.message);
    const hint = explainDbError(err);
    if (hint) console.error('Hint:', hint);
    process.exit(1);
  });

module.exports = app;
