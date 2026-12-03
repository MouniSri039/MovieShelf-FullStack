'use strict';

const DEFAULT_BASE_URL = 'https://api.themoviedb.org/3';
const RETRYABLE_STATUS = new Set([408, 429, 500, 502, 503, 504]);

function parseRetryAfter(value, now = Date.now()) {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds * 1000);
  const at = Date.parse(value);
  return Number.isFinite(at) ? Math.max(0, at - now) : null;
}

function createTmdbClient({
  token,
  fetchImpl = globalThis.fetch,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  baseUrl = DEFAULT_BASE_URL,
  maxRetries = 4,
  baseDelayMs = 500,
  maxRetryAfterMs = 120000,
  timeoutMs = 15000
} = {}) {
  if (!token) throw new Error('TMDB_READ_ACCESS_TOKEN is required.');
  if (typeof fetchImpl !== 'function') throw new Error('A Fetch API implementation is required.');

  async function getJson(path) {
    let lastError;
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      let response;
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), timeoutMs);
        try {
          response = await fetchImpl(`${baseUrl}${path}`, {
            method: 'GET',
            headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
            signal: controller.signal
          });
        } finally {
          clearTimeout(timeout);
        }
      } catch (err) {
        lastError = new Error(`TMDB request failed: ${err.message}`);
        if (attempt >= maxRetries) throw lastError;
        await sleep(baseDelayMs * (2 ** attempt));
        continue;
      }

      if (response.ok) {
        try {
          return await response.json();
        } catch {
          throw new Error('TMDB returned invalid JSON.');
        }
      }

      const retryable = RETRYABLE_STATUS.has(response.status);
      const retryAfter = response.status === 429
        ? parseRetryAfter(response.headers && response.headers.get('retry-after'))
        : null;
      lastError = new Error(`TMDB returned HTTP ${response.status}.`);
      if (!retryable || attempt >= maxRetries) throw lastError;
      if (retryAfter !== null && retryAfter > maxRetryAfterMs) {
        throw new Error(`TMDB requested a ${retryAfter}ms rate-limit wait; stopped safely above the ${maxRetryAfterMs}ms wait limit.`);
      }
      await sleep(retryAfter === null ? baseDelayMs * (2 ** attempt) : retryAfter);
    }
    throw lastError || new Error('TMDB request failed.');
  }

  return {
    getMovie(tmdbId) {
      if (!Number.isSafeInteger(Number(tmdbId)) || Number(tmdbId) < 1) throw new Error('TMDB movie ID must be a positive safe integer.');
      return getJson(`/movie/${Number(tmdbId)}?append_to_response=credits`);
    }
  };
}

module.exports = { createTmdbClient, parseRetryAfter, DEFAULT_BASE_URL };
