-- =====================================================================
-- MovieShelf database schema (MySQL 8+)
-- Creates a SEPARATE database "movieshelf" so earlier assignments'
-- tables are never touched.
--   mysql -u <user> -p < database/schema.sql
-- =====================================================================

CREATE DATABASE IF NOT EXISTS movieshelf
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE movieshelf;

-- Drop in child-to-parent order so foreign keys don't block the drops.
DROP TABLE IF EXISTS reviews;
DROP TABLE IF EXISTS watchlist;
DROP TABLE IF EXISTS movie_genres;
DROP TABLE IF EXISTS accounts;
DROP TABLE IF EXISTS movies;
DROP TABLE IF EXISTS genres;

-- ---------------------------------------------------------------------
-- genres: lookup table of movie genres
-- ---------------------------------------------------------------------
CREATE TABLE genres (
  id    INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name  VARCHAR(40) NOT NULL,
  slug  VARCHAR(40) NOT NULL,
  CONSTRAINT uq_genres_name UNIQUE (name),
  CONSTRAINT uq_genres_slug UNIQUE (slug)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- accounts: registered users (password stored as a PBKDF2 hash only)
-- ---------------------------------------------------------------------
CREATE TABLE accounts (
  id                 INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  username           VARCHAR(30)  NOT NULL,
  email              VARCHAR(120) NOT NULL,
  display_name       VARCHAR(60)  NOT NULL,
  password_hash      VARCHAR(255) NOT NULL,
  bio                VARCHAR(500) NULL,
  favorite_genre_id  INT UNSIGNED NULL,
  created_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  last_login_at      DATETIME NULL,
  CONSTRAINT uq_accounts_username UNIQUE (username),
  CONSTRAINT uq_accounts_email UNIQUE (email),
  CONSTRAINT fk_accounts_genre FOREIGN KEY (favorite_genre_id)
    REFERENCES genres(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- movies: the catalog
-- color_primary/secondary drive the generated poster art when no poster_url is set
-- ---------------------------------------------------------------------
CREATE TABLE movies (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title            VARCHAR(150) NOT NULL,
  release_year     SMALLINT UNSIGNED NOT NULL,
  runtime_minutes  SMALLINT UNSIGNED NOT NULL,
  director         VARCHAR(120) NOT NULL,
  cast_list        VARCHAR(400) NULL,
  age_rating       VARCHAR(10)  NULL,
  tagline          VARCHAR(200) NULL,
  synopsis         TEXT NOT NULL,
  poster_url       VARCHAR(500) NULL,
  color_primary    CHAR(7) NOT NULL DEFAULT '#9D2029',
  color_secondary  CHAR(7) NOT NULL DEFAULT '#D9AD55',
  is_featured      TINYINT(1) NOT NULL DEFAULT 0,
  created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_movies_title_year UNIQUE (title, release_year),
  CONSTRAINT chk_movies_year CHECK (release_year BETWEEN 1888 AND 2100),
  CONSTRAINT chk_movies_runtime CHECK (runtime_minutes BETWEEN 1 AND 600),
  INDEX idx_movies_title (title),
  INDEX idx_movies_featured (is_featured)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- movie_genres: many-to-many link between movies and genres
-- ---------------------------------------------------------------------
CREATE TABLE movie_genres (
  movie_id  INT UNSIGNED NOT NULL,
  genre_id  INT UNSIGNED NOT NULL,
  PRIMARY KEY (movie_id, genre_id),
  INDEX idx_movie_genres_genre (genre_id),
  CONSTRAINT fk_mg_movie FOREIGN KEY (movie_id) REFERENCES movies(id) ON DELETE CASCADE,
  CONSTRAINT fk_mg_genre FOREIGN KEY (genre_id) REFERENCES genres(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- watchlist: a user's saved movies and their viewing status
-- one row per (user, movie)
-- ---------------------------------------------------------------------
CREATE TABLE watchlist (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  account_id  INT UNSIGNED NOT NULL,
  movie_id    INT UNSIGNED NOT NULL,
  status      ENUM('plan_to_watch', 'watching', 'watched') NOT NULL DEFAULT 'plan_to_watch',
  watched_on  DATE NULL,
  notes       VARCHAR(500) NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT uq_watchlist_account_movie UNIQUE (account_id, movie_id),
  INDEX idx_watchlist_account_status (account_id, status),
  INDEX idx_watchlist_movie (movie_id),
  CONSTRAINT fk_watchlist_account FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE,
  CONSTRAINT fk_watchlist_movie FOREIGN KEY (movie_id) REFERENCES movies(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- reviews: a user's rating (1-5) and written review of a movie
-- one review per (user, movie)
-- ---------------------------------------------------------------------
CREATE TABLE reviews (
  id                 INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  account_id         INT UNSIGNED NOT NULL,
  movie_id           INT UNSIGNED NOT NULL,
  rating             TINYINT UNSIGNED NOT NULL,
  headline           VARCHAR(120) NOT NULL,
  body               TEXT NOT NULL,
  contains_spoilers  TINYINT(1) NOT NULL DEFAULT 0,
  created_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT uq_reviews_account_movie UNIQUE (account_id, movie_id),
  CONSTRAINT chk_reviews_rating CHECK (rating BETWEEN 1 AND 5),
  INDEX idx_reviews_movie (movie_id, created_at),
  INDEX idx_reviews_account (account_id, updated_at),
  CONSTRAINT fk_reviews_account FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE,
  CONSTRAINT fk_reviews_movie FOREIGN KEY (movie_id) REFERENCES movies(id) ON DELETE CASCADE
) ENGINE=InnoDB;
