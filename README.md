# MovieShelf — Discover. Track. Review.

A full-stack movie discovery, watchlist and review site (graduate Web Development final project).

> **Status:** All code is written (backend, database, 9 pages, CSS themes, page scripts).
> It has **not been run end-to-end yet**. Finish testing locally before you submit (see "Testing" below).

## Features
- Register / log in / log out with PBKDF2 password hashing and browser-session cookies (no `maxAge`, so closing the browser logs you out)
- The logged-in user's name is shown in the navigation bar, with a visible **Log out** link
- Protected pages (Dashboard, Watchlist, My Reviews, Profile) are blocked **on the server**
- Full CRUD for **watchlist entries** and **reviews**, with ownership checks: you can't edit or delete another user's records (returns 403)
- Discover page with search, genre filter and sorting; movie details with community reviews
- Dashboard with real stats and Chart.js charts (monthly viewing, favorite genres, rating distribution)
- Two themes (Midnight Cinema / Golden Premiere), saved in localStorage
- Responsive layout, modals, confirm dialogs, toasts, loading and empty states

## Tech stack
HTML5, CSS3, vanilla JavaScript, Node.js, Express, express-session, MySQL (mysql2), PBKDF2 (Node crypto), Chart.js and Lucide icons (loaded from a CDN).

## Folder structure
```
MovieShelf/
├── server.js               # app entry: sessions, routes, error handling
├── config/db.js            # MySQL connection pool
├── config/dbOptions.js     # shared DB_* -> mysql2 options (MySQL 8 auth) + friendly error hints
├── middleware/auth.js      # requireAuth (API 401), requireAuthPage (redirect), noStore
├── controllers/            # auth, movie, watchlist, review, dashboard, profile
├── routes/                 # API + page routes
├── utils/                  # password hashing, validators, ownership check
├── database/               # schema.sql, seed.sql, setup.js, check.js
├── views/public/           # Home, Discover, Movie, Login, Register, 404
├── views/private/          # Dashboard, Watchlist, Reviews, Profile (served only when logged in)
├── public/css, public/js   # styles, shared JS, page scripts
└── tests/                  # (to add) automated security tests
```

## Setup
1. Install Node.js 18+ and MySQL 8.
2. `npm install`
3. Copy `.env.example` to `.env` and fill in your MySQL user, password and a long random `SESSION_SECRET`:
   `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
   Optionally set `DEMO_PASSWORD` to create the demo users `alice` and `bob`.
**If your MySQL password contains `#`, put it in quotes** (for example, `DB_PASSWORD="your_mysql_password#example"`); otherwise dotenv truncates at `#`.
4. For a new or disposable database only, run `npm run db:setup`. It creates the database named by `DB_NAME` if needed (default `movieshelf`), then runs `database/schema.sql`. That file drops and recreates the six core tables (`reviews`, `watchlist`, `movie_genres`, `accounts`, `movies`, and `genres`) before loading `database/seed.sql`. If `DEMO_PASSWORD` is set, setup also inserts demo accounts, watchlists, and reviews. This destroys existing data in those tables. Migration-added tables can also block the drops through foreign keys, so never run setup to upgrade an existing migrated database.
5. `npm run db:check` (optional) confirms the login works and every table has data.
6. `npm start`, then open http://localhost:3000

MySQL 8's default login method (`caching_sha2_password`) is supported. For a database on this computer the connection is
configured in `config/dbOptions.js`, which both the app and the setup script share.

## API overview
| Method | Endpoint | Auth |
|---|---|---|
| POST | /api/auth/register, /api/auth/login, /api/auth/logout | public |
| GET | /api/auth/me, /api/movies, /api/movies/featured, /api/movies/:id, /api/genres | public |
| GET/POST | /api/watchlist | login |
| PUT/DELETE | /api/watchlist/:id | login + owner |
| GET/POST | /api/reviews | login |
| GET/PUT/DELETE | /api/reviews/:id | login + owner |
| GET | /api/dashboard, /api/profile | login |
| PUT | /api/profile, /api/profile/password | login |

## Additive database migrations

`npm run db:migrate -- --dry-run` reads the current MovieShelf schema and prints pending migrations in order without changing the database. Migration `001_international_catalog` adds the international catalog fields and tables. Migration `002_genre_taxonomy` adds History, Western, Documentary, Music, Family, War, and TV Movie genres. This runner is separate from `npm run db:setup`; setup drops and recreates MovieShelf tables and must not be used to upgrade an existing database.

Use the migration runner to upgrade an existing database. Do not run `npm run db:setup` on a database whose records must be preserved.

Before applying a migration, make a database backup and restore it to a separate test database to verify that it is usable. Then calculate the backup file's SHA-256 hash and apply with all of the following safeguards:

```text
npm run db:migrate -- --apply --target-db=movieshelf --backup-file <verified-backup.sql> --backup-sha256 <64-hex-sha256> --restore-verified
```

`--restore-verified` is an operator attestation that the backup was restored successfully; the command also verifies the file is present, nonempty, and matches the supplied hash. The runner checks the selected database, requires all six existing MovieShelf tables, and compares their row counts before and after. The genre migration preserves the original 12 genre IDs and adds only missing rows. It does not rewrite existing movie or user records or existing `movie_genres` associations. MySQL DDL is not transactional, so migrations are additive and resumable if interrupted.

Run the migration unit and dry-run safety tests with `npm run test:migrations`. These tests use a fake connection and do not connect to MySQL. No live database change is part of running them.

## TMDB catalogue importer

The importer reads a reviewed JSON manifest of TMDB movie IDs and curated mappings. It fetches movie details by ID, validates every mapped TMDB genre and production country against the response, validates industries against the supported slug list, and verifies MovieShelf genre slugs against the database. An explicit TMDB genre-ID crosswalk rejects unsupported IDs and genre-to-slug mismatches. Apply migration `002_genre_taxonomy` before importing entries that use its seven added genres. Existing movies are linked only by a manifest `existing_movie_id` or a matching stored `tmdb_id`; titles are never used to merge records. Genre links are insert-only so existing associations are retained.

Manifest shape (this is a format example, not the catalogue manifest):

```json
{
  "version": 1,
  "movies": [{
    "tmdb_id": 550,
    "countries": [{ "code": "US", "primary": true }],
    "industries": [{ "slug": "hollywood", "primary": true }],
    "genres": [
      { "tmdb_id": 18, "slug": "drama" },
      { "tmdb_id": 53, "slug": "thriller" }
    ]
  }]
}
```

Set `TMDB_READ_ACCESS_TOKEN` in the environment or local `.env`. Dry-run is the default and reports planned inserts/updates, validation errors, missing metadata, and poster fallbacks. Apply requires the explicit `--apply` flag and wraps all catalogue changes in one transaction:

```text
node scripts/import-tmdb.js --manifest data/catalog-200.json
node scripts/import-tmdb.js --manifest data/catalog-200.json --apply
```

The reviewed 200-film manifest is `data/catalog-200.json`; its validation summary is in `data/catalog-200.validation.json`. The importer tests use mocked TMDB responses and an isolated fake database connection; run them with `npm run test:catalog-import`.

## Testing (to do)
- Register, log in, check your name in the nav, then create, read, update and delete reviews and watchlist entries.
- Log out, then open `/dashboard`. It should redirect to `/login`.
- While logged out, send requests directly. Each one should return **401**:
  `curl -i -X POST http://localhost:3000/api/reviews -H "Content-Type: application/json" -d "{}"`
  `curl -i -X PUT http://localhost:3000/api/watchlist/1 -H "Content-Type: application/json" -d "{}"`
  `curl -i -X DELETE http://localhost:3000/api/reviews/1`
- Log in as `bob` and try to edit or delete one of `alice`'s reviews. It should return **403**.
