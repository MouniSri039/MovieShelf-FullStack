# MovieShelf — Discover. Track. Review.

**A Full-Stack Movie Discovery and Personal Watchlist Application**

MovieShelf is a web application developed as part of my Graduate Web Development course. It provides a platform where users can discover movies, explore movie information, maintain a personal watchlist, and write and manage movie reviews.

The project focuses on implementing the core concepts of full-stack web development, including database integration, user authentication, session management, protected routes, and CRUD (Create, Read, Update, Delete) operations.

**GitHub Repository:** [MovieShelf-FullStack](https://github.com/MouniSri039/MovieShelf-FullStack)

---

## 1. Project Overview

The main objective of MovieShelf is to build a database-driven web application that allows users to interact with movie-related content while maintaining their own personal records.

Visitors can browse the movie catalogue without creating an account. Registered users can log in to access additional features, including their dashboard, personal watchlist, reviews, and profile.

The application uses a MySQL database to store movie information, user accounts, watchlist entries, reviews, and related catalogue information.

## 2. Features

### Movie Discovery
- Browse a catalogue of movies from different film industries and countries.
- Search for movies and filter results by genre.
- Sort and explore available movie information.
- Open individual movie detail pages.
- View community reviews associated with movies.

### User Authentication
- Register a new account and log in with existing credentials.
- Passwords are hashed using PBKDF2 before being stored.
- Session-based authentication using Express sessions.
- The logged-in user's name is displayed in the navigation bar.
- Users can log out through the application.
- Protected pages and API operations require authentication.

### Personal Watchlist
- Add movies to a personal watchlist.
- View saved watchlist entries.
- Update existing watchlist information.
- Delete entries from the watchlist.

### Movie Reviews
- Create reviews for movies.
- View submitted reviews.
- Edit existing reviews.
- Delete reviews.

### Dashboard and Profile
- Access a personalized dashboard after logging in.
- View dashboard statistics and Chart.js visualizations.
- Manage personal profile information.
- Access account-related functionality.

### User Interface
- Responsive layout for different screen sizes.
- Two visual themes: Midnight Cinema and Golden Premiere.
- Theme preference stored in localStorage.
- Interactive modals, confirmation dialogs, notifications, loading states, and empty states.

## 3. Technology Stack

| Technology | Purpose |
|---|---|
| HTML5 | Application page structure |
| CSS3 | Styling, themes, and responsive layouts |
| JavaScript | Frontend interactions and application functionality |
| Node.js | Backend runtime environment |
| Express.js | Server and route handling |
| MySQL 8 | Relational database |
| mysql2 | MySQL database connectivity |
| express-session | User session management |
| Node.js Crypto | PBKDF2 password hashing |
| Chart.js | Dashboard charts |
| Lucide Icons | Interface icons |
| TMDB API | Catalogue imports and movie artwork |

## 4. Application Pages

MovieShelf contains nine main application pages, divided into public and protected pages.

### Public Pages

These pages can be accessed without logging in.

| Page | Description |
|---|---|
| Home | Introduces MovieShelf and highlights movie content |
| Discover Movies | Allows visitors to browse and search the movie catalogue |
| Movie Details | Displays information about an individual movie |
| Register | Allows new users to create an account |
| Login | Allows existing users to authenticate |

### Protected Pages

These pages require a logged-in user.

| Page | Description |
|---|---|
| Dashboard | Displays personalized information and statistics |
| My Watchlist | Allows users to manage their saved movies |
| My Reviews | Allows users to manage their movie reviews |
| My Profile | Provides access to personal account information |

Protected pages are served through authentication checks on the server rather than relying only on frontend navigation.

## 5. Authentication and Session Management

MovieShelf uses session-based authentication.

When a user registers, their password is hashed using PBKDF2 before being stored in the database. During login, the submitted credentials are verified against the stored account information.

After successful authentication, an Express session is created. The application uses a browser-session cookie without a persistent `maxAge` or `expires` setting.

The user's name is displayed in the navigation bar after login, and protected pages are accessible only while the user is authenticated.

The application also includes logout functionality to destroy the active session.

Authentication middleware is used to:
- Protect private application pages.
- Restrict access to authenticated API endpoints.
- Redirect unauthenticated page requests to the login page.
- Reject unauthorized requests to protected operations.

## 6. CRUD Functionality

One of the main objectives of this project is implementing database-backed CRUD operations.

MovieShelf provides CRUD functionality through two main modules: Watchlist and Reviews.

### Watchlist CRUD

| Operation | Implementation |
|---|---|
| Create | Add a movie to the user's watchlist |
| Read | Retrieve and display saved watchlist entries |
| Update | Modify an existing watchlist entry |
| Delete | Remove a saved movie from the watchlist |

### Reviews CRUD

| Operation | Implementation |
|---|---|
| Create | Submit a review for a movie |
| Read | Display submitted reviews |
| Update | Edit an existing review |
| Delete | Remove an existing review |

### Data Ownership and Security

Watchlist and review operations are associated with the authenticated user's account.

Ownership checks are implemented in the backend to prevent users from modifying or deleting records belonging to other accounts.

Unauthenticated requests are rejected, and authenticated users cannot perform update or delete operations on records they do not own.

## 7. Database Design

MovieShelf uses MySQL 8 as its relational database.

The database stores information related to users, movies, genres, watchlists, reviews, and the international movie catalogue.

Important tables include:

| Table | Purpose |
|---|---|
| accounts | Stores registered user account information |
| movies | Stores movie records and related movie metadata |
| genres | Stores available movie genres |
| movie_genres | Connects movies with their associated genres |
| watchlist | Stores users' personal watchlist entries |
| reviews | Stores user-submitted movie reviews |
| countries | Stores country information for the international catalogue |
| film_industries | Stores supported film industry information |
| movie_countries | Associates movies with countries |
| movie_industries | Associates movies with film industries |
| movie_external_ratings | Stores external movie rating information |

The database also uses a migration tracking table to record applied schema migrations.

## 8. Project Structure

The project is organized into separate folders to keep the application logic, database operations, frontend resources, and tests manageable.

```text
MovieShelf/
│
├── server.js
│
├── config/
│   ├── db.js
│   └── dbOptions.js
│
├── controllers/
│   ├── authController.js
│   ├── dashboardController.js
│   ├── movieController.js
│   ├── profileController.js
│   ├── reviewController.js
│   └── watchlistController.js
│
├── middleware/
│   └── auth.js
│
├── routes/
│   ├── authRoutes.js
│   ├── dashboardRoutes.js
│   ├── movieRoutes.js
│   ├── pageRoutes.js
│   ├── reviewRoutes.js
│   └── watchlistRoutes.js
│
├── database/
│   ├── schema.sql
│   ├── seed.sql
│   ├── setup.js
│   ├── check.js
│   └── migrations/
│
├── importer/
│   ├── catalogImporter.js
│   └── tmdbClient.js
│
├── data/
│   ├── catalog-200.json
│   ├── catalog-200.validation.json
│   └── catalog-200.dry-run-report.json
│
├── scripts/
│   └── import-tmdb.js
│
├── public/
│   ├── css/
│   │   └── styles.css
│   ├── images/
│   └── js/
│       ├── common.js
│       ├── theme-init.js
│       └── pages/
│
├── views/
│   ├── public/
│   └── private/
│
├── tests/
│
├── utils/
│
├── package.json
├── package-lock.json
├── .env.example
└── README.md
```

## 9. Installation and Setup

### Prerequisites

Before running MovieShelf, make sure the following are installed:

- Node.js 18 or later
- MySQL 8
- npm
- A code editor such as Visual Studio Code

### Step 1: Clone the repository

```bash
git clone https://github.com/MouniSri039/MovieShelf-FullStack.git
cd MovieShelf-FullStack
```

### Step 2: Install dependencies

```bash
npm install
```

### Step 3: Configure environment variables

Copy `.env.example` to `.env` and provide the required local configuration.

The environment file should contain your database credentials, session secret, and any required API credentials.

Generate a random session secret using:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

If your MySQL password contains a `#` character, enclose the value in quotes in the `.env` file.

For example:

```env
DB_PASSWORD="your_mysql_password#example"
```

Never commit your actual `.env` file or API credentials to GitHub.

### Step 4: Database setup

For a new or disposable database only:

```bash
npm run db:setup
```

**Important:** This command is destructive. It creates the database if needed, then drops and recreates the six core tables before loading the seed data. It must not be used to upgrade an existing database or preserve existing records.

For an existing database, use the additive migration process described in the next section.

### Step 5: Verify the database connection

```bash
npm run db:check
```

### Step 6: Start the application

```bash
npm start
```

Open the application in your browser:

```text
http://localhost:3000
```

## 10. Database Migrations

MovieShelf includes an additive database migration system for updating an existing database without recreating its original tables.

The migration runner supports a dry-run mode:

```bash
npm run db:migrate -- --dry-run
```

The implemented migrations include:

- **001 — International Catalog:** Adds international catalogue tables and movie metadata fields.
- **002 — Genre Taxonomy:** Adds History, Western, Documentary, Music, Family, War, and TV Movie genres.

The migration process preserves existing core movie and user records and existing movie-genre associations.

Before applying migrations, create a database backup and restore it to a separate test database to verify that it is usable.

After verifying the backup, calculate its SHA-256 hash and use the guarded migration command:

```text
npm run db:migrate -- --apply --target-db=movieshelf --backup-file <verified-backup.sql> --backup-sha256 <64-hex-sha256> --restore-verified
```

The migration runner verifies the backup file and its hash, checks the target database, and compares the original core-table row counts before and after applying migrations.

MySQL DDL operations are not transactional, so the migrations are designed to be additive and resumable if interrupted.

**Do not use `npm run db:setup` as an upgrade command.**

## 11. TMDB Catalogue Integration

MovieShelf uses The Movie Database (TMDB) API to retrieve movie information and associated artwork.

The project includes a reviewed catalogue manifest containing 200 movie entries from Indian and international film industries. TMDB API requests are made by the catalogue importer; application pages use the imported movie artwork (and generated poster fallbacks) rather than fetching catalogue data from TMDB at runtime.

The catalogue importer:
- Retrieves movie information using TMDB movie IDs.
- Validates mapped genres and production countries.
- Checks supported film industry mappings.
- Verifies MovieShelf genre slugs against the database.
- Uses explicit existing movie IDs or stored TMDB IDs when linking existing records.
- Preserves existing movie-genre associations.

The importer supports a dry-run mode by default. Database changes require the explicit `--apply` flag.

To run a dry-run import:

```bash
node scripts/import-tmdb.js --manifest data/catalog-200.json
```

To apply the import:

```bash
node scripts/import-tmdb.js --manifest data/catalog-200.json --apply
```

The TMDB read access token must be configured through the environment or local `.env` file.

### TMDB Attribution

The shared application footer displays the TMDB logo and the required notice:

> This product uses the TMDB API but is not endorsed or certified by TMDB.

MovieShelf is an academic project and is not affiliated with or endorsed by TMDB.

## 12. API Overview

The backend exposes REST-style endpoints for authentication, movies, watchlists, reviews, dashboard information, and profile management.

| Method | Endpoint | Access |
|---|---|---|
| POST | `/api/auth/register` | Public |
| POST | `/api/auth/login` | Public |
| POST | `/api/auth/logout` | Authenticated session |
| GET | `/api/auth/me` | Public |
| GET | `/api/movies` | Public |
| GET | `/api/movies/featured` | Public |
| GET | `/api/movies/:id` | Public; includes public reviews for that movie |
| GET | `/api/genres` | Public |
| GET | `/api/countries` | Public |
| GET | `/api/industries` | Public |
| GET / POST | `/api/watchlist` | Login required |
| PUT / DELETE | `/api/watchlist/:id` | Login and ownership required |
| GET / POST | `/api/reviews` | Login required |
| GET | `/api/reviews/:id` | Login and ownership required |
| PUT / DELETE | `/api/reviews/:id` | Login and ownership required |
| GET | `/api/dashboard` | Login required |
| GET | `/api/profile` | Login required |
| PUT | `/api/profile` | Login required |
| PUT | `/api/profile/password` | Login required |

## 13. Testing

The project includes automated tests for database migration safety, catalogue importing, movie discovery, and poster compatibility.

Run the available test suites using:

```bash
npm run test:migrations
npm run test:catalog-import
npm run test:discover
npm run test:posters
```

These are the four verified test scripts in `package.json`. The default test script points to `tests/security.test.js`, which is not present in this project.

Database connectivity can be checked using:

```bash
npm run db:check
```

### Manual Application Testing

The following application workflows should also be tested through the browser:

1. Register a new account and log in.
2. Verify that the logged-in user's name appears in the navigation bar.
3. Open the Dashboard and other protected pages.
4. Create, read, update, and delete watchlist entries.
5. Create, read, update, and delete movie reviews.
6. Log out and verify that protected pages are no longer accessible.
7. Attempt protected API operations without authentication and verify that the server rejects them.
8. Verify that one authenticated user cannot modify or delete another user's records.

These checks cover both the application's functionality and its access-control requirements.

## 14. Future Improvements

Some possible improvements for future versions include:

- Personalized movie recommendations.
- More advanced movie discovery filters.
- Improved user profile customization.
- Additional review sorting and filtering options.
- Enhanced movie recommendation features.

## 15. Project Information

**Project:** MovieShelf — Discover. Track. Review.

**Course:** Graduate Web Development

**Project Type:** Full-Stack Web Application

**Repository:** [https://github.com/MouniSri039/MovieShelf-FullStack](https://github.com/MouniSri039/MovieShelf-FullStack)

---

*Developed as a graduate-level web development project.*
