'use strict';

const INDUSTRIES = Object.freeze({
  bollywood: { name: 'Bollywood', countryCode: 'IN' },
  tollywood: { name: 'Tollywood (Telugu cinema)', countryCode: 'IN' },
  mollywood: { name: 'Mollywood (Malayalam cinema)', countryCode: 'IN' },
  kollywood: { name: 'Kollywood (Tamil cinema)', countryCode: 'IN' },
  sandalwood: { name: 'Sandalwood (Kannada cinema)', countryCode: 'IN' },
  hollywood: { name: 'Hollywood', countryCode: 'US' },
  'korean-cinema': { name: 'Korean cinema', countryCode: 'KR' },
  'japanese-cinema': { name: 'Japanese cinema', countryCode: 'JP' },
  'british-cinema': { name: 'British cinema', countryCode: 'GB' },
  'french-cinema': { name: 'French cinema', countryCode: 'FR' },
  'other-indian-cinema': { name: 'Other Indian cinema', countryCode: 'IN' },
  'other-international-cinema': { name: 'Other international cinema', countryCode: null }
});

const TMDB_GENRE_SLUGS = Object.freeze({
  28: 'action', 12: 'adventure', 16: 'animation', 35: 'comedy', 80: 'crime',
  99: 'documentary', 18: 'drama', 10751: 'family', 14: 'fantasy', 36: 'history',
  27: 'horror', 10402: 'music', 9648: 'mystery', 10749: 'romance', 878: 'sci-fi',
  10770: 'tv-movie', 53: 'thriller', 10752: 'war', 37: 'western'
});

const POSTER_PATH = /^\/[A-Za-z0-9_-]+\.(?:jpe?g|png|webp)$/i;

function positiveInteger(value) {
  if (typeof value === 'string' && !/^\d+$/.test(value)) return null;
  return Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : null;
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function issue(code, message, tmdbId, severity = 'error') {
  return { code, message, tmdbId: tmdbId ?? null, severity };
}

function validateManifest(manifest) {
  const errors = [];
  if (!manifest || manifest.version !== 1 || !Array.isArray(manifest.movies) || manifest.movies.length === 0) {
    return { entries: [], errors: [issue('manifest_shape', 'Manifest must be { version: 1, movies: [...] } with at least one movie.')] };
  }

  const seenTmdb = new Set();
  const seenExisting = new Set();
  const entries = [];
  manifest.movies.forEach((raw, index) => {
    const tmdbId = positiveInteger(raw && raw.tmdb_id);
    if (!tmdbId) {
      errors.push(issue('invalid_tmdb_id', `Entry ${index + 1} needs a positive integer tmdb_id.`));
      return;
    }
    if (seenTmdb.has(tmdbId)) errors.push(issue('duplicate_manifest_tmdb_id', `TMDB ID ${tmdbId} appears more than once.`, tmdbId));
    seenTmdb.add(tmdbId);

    let existingMovieId = null;
    if (raw.existing_movie_id !== undefined && raw.existing_movie_id !== null) {
      existingMovieId = positiveInteger(raw.existing_movie_id);
      if (!existingMovieId) errors.push(issue('invalid_existing_movie_id', 'existing_movie_id must be a positive integer.', tmdbId));
      else if (seenExisting.has(existingMovieId)) errors.push(issue('duplicate_existing_movie_id', `Existing movie ID ${existingMovieId} is assigned more than once.`, tmdbId));
      else seenExisting.add(existingMovieId);
    }

    const countries = Array.isArray(raw.countries) ? raw.countries : [];
    const industries = Array.isArray(raw.industries) ? raw.industries : [];
    const genres = Array.isArray(raw.genres) ? raw.genres : [];
    if (!countries.length) errors.push(issue('missing_country_mapping', 'At least one country mapping is required.', tmdbId));
    if (!industries.length) errors.push(issue('missing_industry_mapping', 'At least one industry mapping is required.', tmdbId));
    if (!genres.length) errors.push(issue('missing_genre_mapping', 'At least one TMDB-genre to MovieShelf-genre mapping is required.', tmdbId));
    if (countries.filter((c) => c && c.primary === true).length !== 1) errors.push(issue('country_primary', 'Exactly one country mapping must have primary: true.', tmdbId));
    if (industries.filter((i) => i && i.primary === true).length !== 1) errors.push(issue('industry_primary', 'Exactly one industry mapping must have primary: true.', tmdbId));

    const countryCodes = new Set();
    for (const country of countries) {
      const code = country && country.code;
      if (typeof code !== 'string' || !/^[A-Z]{2}$/.test(code)) errors.push(issue('invalid_country_code', 'Country codes must be uppercase ISO alpha-2 codes.', tmdbId));
      else if (countryCodes.has(code)) errors.push(issue('duplicate_country_mapping', `Country ${code} is mapped more than once.`, tmdbId));
      else countryCodes.add(code);
    }

    const industrySlugs = new Set();
    for (const industry of industries) {
      const slug = industry && industry.slug;
      if (!Object.hasOwn(INDUSTRIES, slug)) errors.push(issue('unknown_industry', `Unknown industry slug: ${String(slug)}.`, tmdbId));
      else if (industrySlugs.has(slug)) errors.push(issue('duplicate_industry_mapping', `Industry ${slug} is mapped more than once.`, tmdbId));
      else industrySlugs.add(slug);
    }

    const genreIds = new Set();
    for (const genre of genres) {
      const genreId = positiveInteger(genre && genre.tmdb_id);
      if (!genreId || typeof (genre && genre.slug) !== 'string' || !/^[a-z0-9-]{1,40}$/.test(genre.slug)) {
        errors.push(issue('invalid_genre_mapping', 'Each genre mapping needs a positive tmdb_id and a MovieShelf slug.', tmdbId));
      } else {
        if (genreIds.has(genreId)) errors.push(issue('duplicate_tmdb_genre_mapping', `TMDB genre ${genreId} is mapped more than once.`, tmdbId));
        else genreIds.add(genreId);
        const expectedSlug = TMDB_GENRE_SLUGS[genreId];
        if (!expectedSlug) errors.push(issue('unsupported_tmdb_genre', `TMDB genre ${genreId} has no supported MovieShelf crosswalk.`, tmdbId));
        else if (genre.slug !== expectedSlug) {
          errors.push(issue('tmdb_genre_slug_mismatch', `TMDB genre ${genreId} must map to MovieShelf slug ${expectedSlug}.`, tmdbId));
        }
      }
    }

    entries.push({ tmdbId, existingMovieId, countries, industries, genres });
  });
  return { entries, errors };
}

function normalizeDetails(entry, details) {
  const errors = [];
  const warnings = [];
  const id = Number(details && details.id);
  if (!details || id !== entry.tmdbId) errors.push(issue('tmdb_id_mismatch', 'TMDB response ID does not match the requested manifest ID.', entry.tmdbId));

  const title = String(details && details.title || '').trim();
  if (!title || title.length > 150) errors.push(issue('missing_title', 'TMDB title is missing or exceeds the movies.title limit.', entry.tmdbId));
  const releaseDate = details && details.release_date;
  if (!validDate(releaseDate)) errors.push(issue('missing_release_date', 'TMDB release_date is missing or invalid.', entry.tmdbId));
  if (validDate(releaseDate)) {
    const releaseYear = Number(releaseDate.slice(0, 4));
    if (releaseYear < 1888 || releaseYear > 2100) errors.push(issue('release_year_out_of_range', 'TMDB release year is outside the movies table constraint.', entry.tmdbId));
  }
  const runtimeMinutes = positiveInteger(details && details.runtime);
  if (!runtimeMinutes || runtimeMinutes > 600) errors.push(issue('missing_runtime', 'TMDB runtime must be between 1 and 600 minutes.', entry.tmdbId));
  const director = String(details && details.credits && details.credits.crew
    ? (details.credits.crew.find((person) => person.job === 'Director') || {}).name || ''
    : '').trim();
  if (!director || director.length > 120) errors.push(issue('missing_director', 'TMDB credits do not contain a valid director.', entry.tmdbId));
  const originalLanguage = String(details && details.original_language || '').trim();
  if (!/^[a-z]{2}$/.test(originalLanguage)) errors.push(issue('missing_original_language', 'TMDB original_language must be a two-letter lowercase code.', entry.tmdbId));
  const overview = String(details && details.overview || '').trim();
  if (!overview) errors.push(issue('missing_overview', 'TMDB overview is empty; a new movie needs a synopsis.', entry.tmdbId));

  const posterPath = details && typeof details.poster_path === 'string' && POSTER_PATH.test(details.poster_path)
    ? details.poster_path : null;
  const backdropPath = details && typeof details.backdrop_path === 'string' && POSTER_PATH.test(details.backdrop_path)
    ? details.backdrop_path : null;
  if (!posterPath) warnings.push(issue('missing_poster', 'TMDB has no valid poster path; use MovieShelf generated poster art.', entry.tmdbId, 'warning'));
  if (!backdropPath) warnings.push(issue('missing_backdrop', 'TMDB has no valid backdrop path; use the page gradient fallback.', entry.tmdbId, 'warning'));

  const tmdbCountries = Array.isArray(details && details.production_countries) ? details.production_countries : [];
  const validTmdbCountries = tmdbCountries.filter((country) => /^[A-Z]{2}$/.test(String(country.iso_3166_1 || '')) &&
    typeof country.name === 'string' && country.name.trim());
  if (validTmdbCountries.length !== tmdbCountries.length) {
    errors.push(issue('tmdb_country_metadata_missing', 'TMDB returned a production country without a valid code and name.', entry.tmdbId));
  }
  const countryByCode = new Map(validTmdbCountries.map((country) => [country.iso_3166_1, country.name.trim()]));
  const mappedCountryCodes = new Set(entry.countries.map((country) => country.code));
  for (const country of entry.countries) {
    if (!countryByCode.has(country.code)) errors.push(issue('country_mapping_unverified', `Country ${country.code} is not listed in TMDB production_countries.`, entry.tmdbId));
  }
  for (const code of countryByCode.keys()) {
    if (!mappedCountryCodes.has(code)) errors.push(issue('country_mapping_missing', `TMDB production country ${code} has no manifest mapping.`, entry.tmdbId));
  }
  const countries = entry.countries.map((country) => ({
    code: country.code,
    name: countryByCode.get(country.code) || '',
    primary: country.primary === true
  }));

  const tmdbGenres = Array.isArray(details && details.genres) ? details.genres : [];
  const tmdbGenreIds = new Set(tmdbGenres.map((genre) => Number(genre.id)));
  const genres = entry.genres.map((genre) => ({ tmdbId: Number(genre.tmdb_id), slug: genre.slug }));
  for (const genre of genres) {
    if (!tmdbGenreIds.has(genre.tmdbId)) errors.push(issue('genre_mapping_unverified', `TMDB genre ${genre.tmdbId} is not present in the movie details.`, entry.tmdbId));
  }
  for (const genreId of tmdbGenreIds) {
    if (!genres.some((genre) => genre.tmdbId === genreId)) errors.push(issue('genre_mapping_missing', `TMDB genre ${genreId} has no manifest mapping.`, entry.tmdbId));
  }

  const industries = entry.industries.map((industry) => ({
    slug: industry.slug,
    name: INDUSTRIES[industry.slug] && INDUSTRIES[industry.slug].name,
    primary: industry.primary === true
  }));
  for (const industry of industries) {
    const requiredCountry = INDUSTRIES[industry.slug].countryCode;
    if (requiredCountry && !mappedCountryCodes.has(requiredCountry)) {
      errors.push(issue('industry_country_mismatch', `${industry.slug} requires country ${requiredCountry} in the country mapping.`, entry.tmdbId));
    }
  }

  const rawRating = details && details.vote_average;
  const rawVoteCount = details && details.vote_count;
  const rating = Number(rawRating);
  const voteCount = Number(rawVoteCount);
  const hasRating = rawRating !== null && rawRating !== undefined && rawVoteCount !== null && rawVoteCount !== undefined &&
    Number.isFinite(rating) && rating >= 0 && rating <= 10 && Number.isInteger(voteCount) && voteCount >= 0 && voteCount <= 4294967295;
  if (!hasRating) warnings.push(issue('missing_external_rating', 'TMDB rating or vote_count is missing or invalid; no external rating row will be written.', entry.tmdbId, 'warning'));

  return {
    entry,
    tmdbId: entry.tmdbId,
    title,
    releaseDate: validDate(releaseDate) ? releaseDate : null,
    releaseYear: validDate(releaseDate) ? Number(releaseDate.slice(0, 4)) : null,
    runtimeMinutes,
    director,
    overview,
    originalLanguage,
    posterPath,
    backdropPath,
    rating: hasRating ? rating : null,
    voteCount: hasRating ? voteCount : null,
    countries,
    industries,
    genres,
    errors,
    warnings
  };
}

async function selectValues(conn, sqlStart, values, suffix = '') {
  if (!values.length) return [];
  const marks = values.map(() => '?').join(', ');
  const [rows] = await conn.query(`${sqlStart} (${marks})${suffix}`, values);
  return rows;
}

async function loadDatabaseMappings(conn, movies, { lock = false } = {}) {
  const genreSlugs = [...new Set(movies.flatMap((movie) => movie.genres.map((genre) => genre.slug)))];
  const countryCodes = [...new Set(movies.flatMap((movie) => movie.countries.map((country) => country.code)))];
  const industrySlugs = [...new Set(movies.flatMap((movie) => movie.industries.map((industry) => industry.slug)))];
  const suffix = lock ? ' FOR UPDATE' : '';
  const genres = await selectValues(conn, `SELECT id, slug FROM genres WHERE slug IN`, genreSlugs, suffix);
  const countries = await selectValues(conn, `SELECT country_code, name FROM countries WHERE country_code IN`, countryCodes, suffix);
  const industries = await selectValues(conn, `SELECT id, slug, name FROM film_industries WHERE slug IN`, industrySlugs, suffix);

  const ids = movies.map((movie) => movie.tmdbId);
  const existingIds = movies.map((movie) => movie.entry.existingMovieId).filter(Boolean);
  const idClauses = [`tmdb_id IN (${ids.map(() => '?').join(', ')})`];
  const idParams = [...ids];
  if (existingIds.length) {
    idClauses.push(`id IN (${existingIds.map(() => '?').join(', ')})`);
    idParams.push(...existingIds);
  }
  const [existingMovies] = await conn.query(
    `SELECT id, tmdb_id, poster_url, poster_path, backdrop_path FROM movies WHERE ${idClauses.join(' OR ')}${suffix}`,
    idParams
  );
  return { genres, countries, industries, existingMovies };
}

function resolvePlan(movies, mappings) {
  const errors = movies.flatMap((movie) => movie.errors);
  const warnings = movies.flatMap((movie) => movie.warnings);
  const genreBySlug = new Map(mappings.genres.map((genre) => [genre.slug, genre.id]));
  const countryByCode = new Map(mappings.countries.map((country) => [country.country_code, country.name]));
  const industryBySlug = new Map(mappings.industries.map((industry) => [industry.slug, industry]));
  const byTmdb = new Map(mappings.existingMovies.filter((movie) => movie.tmdb_id !== null)
    .map((movie) => [String(movie.tmdb_id), movie]));
  const byId = new Map(mappings.existingMovies.map((movie) => [Number(movie.id), movie]));
  const claimedIds = new Set();

  for (const movie of movies) {
    for (const genre of movie.genres) {
      if (!genreBySlug.has(genre.slug)) movie.errors.push(issue('unknown_movie_shelf_genre', `MovieShelf genre slug ${genre.slug} does not exist.`, movie.tmdbId));
      else genre.id = genreBySlug.get(genre.slug);
    }
    for (const country of movie.countries) {
      const existingName = countryByCode.get(country.code);
      if (existingName && existingName !== country.name) movie.errors.push(issue('country_name_conflict', `Country ${country.code} is stored as "${existingName}" but TMDB reports "${country.name}".`, movie.tmdbId));
    }
    for (const industry of movie.industries) {
      const existing = industryBySlug.get(industry.slug);
      if (existing && existing.name !== industry.name) movie.errors.push(issue('industry_name_conflict', `Industry ${industry.slug} has a conflicting stored name.`, movie.tmdbId));
      if (!existing) industry.willCreateReference = true;
      else industry.id = existing.id;
    }

    const byTmdbMatch = byTmdb.get(String(movie.tmdbId));
    let target = byTmdbMatch || null;
    if (movie.entry.existingMovieId) {
      const explicit = byId.get(movie.entry.existingMovieId);
      if (!explicit) movie.errors.push(issue('existing_movie_not_found', `Explicit existing_movie_id ${movie.entry.existingMovieId} does not exist.`, movie.tmdbId));
      else if (explicit.tmdb_id !== null && String(explicit.tmdb_id) !== String(movie.tmdbId)) {
        movie.errors.push(issue('existing_movie_tmdb_conflict', `Existing movie ${explicit.id} already has a different TMDB ID.`, movie.tmdbId));
      } else if (byTmdbMatch && Number(byTmdbMatch.id) !== Number(explicit.id)) {
        movie.errors.push(issue('tmdb_already_linked', `TMDB ID ${movie.tmdbId} is already linked to movie ${byTmdbMatch.id}.`, movie.tmdbId));
      } else target = explicit;
    }
    if (target && claimedIds.has(Number(target.id))) movie.errors.push(issue('duplicate_target_movie', `Multiple manifest entries resolve to movie ${target.id}.`, movie.tmdbId));
    if (target) claimedIds.add(Number(target.id));
    movie.action = target ? 'update' : 'insert';
    movie.movieId = target ? Number(target.id) : null;
    movie.existingPoster = target && (target.poster_path || target.poster_url) || null;
    movie.existingBackdrop = target && target.backdrop_path || null;
    if (movie.action === 'insert' && !movie.overview) movie.errors.push(issue('new_movie_needs_synopsis', 'A new movie requires a non-empty overview for movies.synopsis.', movie.tmdbId));
  }

  for (const movie of movies) {
    for (const err of movie.errors) if (!errors.includes(err)) errors.push(err);
  }
  return { errors, warnings };
}

function makeReport(movies, errors, warnings, mode, requested = movies.length) {
  const readyMovies = movies.filter((movie) => movie.action && movie.errors.length === 0);
  const inserted = readyMovies.filter((movie) => movie.action === 'insert').length;
  const updated = readyMovies.filter((movie) => movie.action === 'update').length;
  return {
    mode,
    requested,
    ready: movies.filter((movie) => movie.errors.length === 0).length,
    inserts: inserted,
    updates: updated,
    errors,
    warnings,
    movies: movies.map((movie) => ({
      tmdbId: movie.tmdbId,
      title: movie.title || null,
      action: movie.action || 'blocked',
      movieId: movie.movieId,
      countries: movie.countries.map((country) => country.code),
      industries: movie.industries.map((industry) => industry.slug),
      genres: movie.genres.map((genre) => genre.slug),
      poster: movie.posterPath
        ? { status: 'available', path: movie.posterPath, source: 'tmdb' }
        : movie.existingPoster
          ? { status: 'available', path: movie.existingPoster, source: 'existing_movie' }
          : { status: 'missing', fallback: 'generated MovieShelf poster art' },
      backdrop: movie.backdropPath
        ? { status: 'available', path: movie.backdropPath, source: 'tmdb' }
        : movie.existingBackdrop
          ? { status: 'available', path: movie.existingBackdrop, source: 'existing_movie' }
          : { status: 'missing', fallback: 'detail-page gradient' },
      missingMetadata: [...movie.errors, ...movie.warnings]
        .filter((item) => item.code.startsWith('missing_') || item.code.endsWith('_unverified') || item.code.endsWith('_missing'))
        .map((item) => item.code)
    }))
  };
}

async function ensureCountry(conn, country) {
  await conn.query('INSERT IGNORE INTO countries (country_code, name) VALUES (?, ?)', [country.code, country.name]);
  const [rows] = await conn.query('SELECT country_code, name FROM countries WHERE country_code = ? FOR UPDATE', [country.code]);
  if (!rows.length || rows[0].name !== country.name) throw new Error(`Country reference ${country.code} conflicts with the curated TMDB mapping.`);
}

async function ensureIndustry(conn, industry) {
  await conn.query('INSERT IGNORE INTO film_industries (name, slug) VALUES (?, ?)', [industry.name, industry.slug]);
  const [rows] = await conn.query('SELECT id, name FROM film_industries WHERE slug = ? FOR UPDATE', [industry.slug]);
  if (!rows.length || rows[0].name !== industry.name) throw new Error(`Industry reference ${industry.slug} conflicts with the importer mapping.`);
  industry.id = rows[0].id;
}

async function writeMovie(conn, movie) {
  if (movie.action === 'insert') {
    const [result] = await conn.query(
      `INSERT INTO movies
        (title, release_year, runtime_minutes, director, synopsis, poster_url, tmdb_id,
         poster_path, backdrop_path, original_language, release_date, tmdb_overview)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [movie.title, movie.releaseYear, movie.runtimeMinutes, movie.director, movie.overview,
        movie.posterPath, movie.tmdbId, movie.posterPath, movie.backdropPath,
        movie.originalLanguage, movie.releaseDate, movie.overview]
    );
    movie.movieId = Number(result.insertId);
  } else {
    await conn.query(
      `UPDATE movies SET title = ?, release_year = ?, runtime_minutes = ?, director = ?, tmdb_id = ?,
         poster_path = COALESCE(?, poster_path), backdrop_path = COALESCE(?, backdrop_path),
         original_language = ?, release_date = ?, tmdb_overview = COALESCE(?, tmdb_overview)
       WHERE id = ?`,
      [movie.title, movie.releaseYear, movie.runtimeMinutes, movie.director, movie.tmdbId,
        movie.posterPath, movie.backdropPath, movie.originalLanguage, movie.releaseDate,
        movie.overview || null, movie.movieId]
    );
  }

  for (const genre of movie.genres) {
    await conn.query('INSERT IGNORE INTO movie_genres (movie_id, genre_id) VALUES (?, ?)', [movie.movieId, genre.id]);
  }
  await conn.query('UPDATE movie_countries SET is_primary = 0 WHERE movie_id = ?', [movie.movieId]);
  for (const country of movie.countries) {
    await ensureCountry(conn, country);
    await conn.query(
      `INSERT INTO movie_countries (movie_id, country_code, is_primary) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE is_primary = VALUES(is_primary)`,
      [movie.movieId, country.code, country.primary ? 1 : 0]
    );
  }
  await conn.query('UPDATE movie_industries SET is_primary = 0 WHERE movie_id = ?', [movie.movieId]);
  for (const industry of movie.industries) {
    await ensureIndustry(conn, industry);
    await conn.query(
      `INSERT INTO movie_industries (movie_id, industry_id, is_primary) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE is_primary = VALUES(is_primary)`,
      [movie.movieId, industry.id, industry.primary ? 1 : 0]
    );
  }
  if (movie.rating !== null) {
    await conn.query(
      `INSERT INTO movie_external_ratings (movie_id, source, rating, vote_count)
       VALUES (?, 'tmdb', ?, ?)
       ON DUPLICATE KEY UPDATE rating = VALUES(rating), vote_count = VALUES(vote_count), retrieved_at = CURRENT_TIMESTAMP`,
      [movie.movieId, movie.rating, movie.voteCount]
    );
  }
}

async function runCatalogImport({ manifest, tmdbClient, pool, dryRun = true, requestDelayMs = 250, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) }) {
  const validated = validateManifest(manifest);
  if (validated.errors.length) return makeReport([], validated.errors, [], dryRun ? 'dry-run' : 'apply',
    manifest && Array.isArray(manifest.movies) ? manifest.movies.length : 0);

  const movies = [];
  const fetchErrors = [];
  for (let i = 0; i < validated.entries.length; i += 1) {
    const entry = validated.entries[i];
    try {
      const details = await tmdbClient.getMovie(entry.tmdbId);
      movies.push(normalizeDetails(entry, details));
    } catch (err) {
      fetchErrors.push(issue('tmdb_fetch_failed', err.message, entry.tmdbId));
      movies.push({ entry, tmdbId: entry.tmdbId, title: null, errors: [fetchErrors[fetchErrors.length - 1]], warnings: [], countries: [], industries: [], genres: [], posterPath: null, action: null, movieId: null });
    }
    if (i < validated.entries.length - 1 && requestDelayMs > 0) await sleep(requestDelayMs);
  }

  const conn = await pool.getConnection();
  let transactionStarted = false;
  try {
    if (!dryRun) {
      await conn.beginTransaction();
      transactionStarted = true;
    }
    const mappableMovies = movies.filter((movie) => movie.countries && movie.industries && movie.genres);
    const mappings = await loadDatabaseMappings(conn, mappableMovies, { lock: !dryRun });
    const resolved = resolvePlan(movies, mappings);
    const allErrors = [...fetchErrors, ...resolved.errors.filter((err) => !fetchErrors.includes(err))];
    const allWarnings = resolved.warnings;
    const report = makeReport(movies, allErrors, allWarnings, dryRun ? 'dry-run' : 'apply');

    if (dryRun) return report;
    if (allErrors.length) {
      await conn.rollback();
      transactionStarted = false;
      report.rolledBack = true;
      return report;
    }

    for (const movie of movies) await writeMovie(conn, movie);
    await conn.commit();
    transactionStarted = false;
    report.committed = true;
    report.movies = movies.map((movie) => ({ ...report.movies.find((item) => item.tmdbId === movie.tmdbId), movieId: movie.movieId }));
    return report;
  } catch (err) {
    if (transactionStarted) await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = {
  INDUSTRIES,
  TMDB_GENRE_SLUGS,
  POSTER_PATH,
  validateManifest,
  normalizeDetails,
  loadDatabaseMappings,
  resolvePlan,
  makeReport,
  runCatalogImport
};
