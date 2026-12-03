/**
 * public/js/common.js
 * ------------------------------------------------------------------
 * Shared browser code used by every page:
 *   - theme toggle (dark / light, saved in localStorage)
 *   - API helper (fetch + JSON + error handling)
 *   - header (Home / Discover / Genres / Search + login or user menu) and footer
 *   - toasts, confirm dialogs, modals
 *   - poster component (TMDB-ready, always falls back to generated art)
 *   - movie cards with an "add to watchlist" action for logged-in users
 *   - star ratings, date formatting
 *   - escapeHtml() to safely display user-written text (prevents XSS)
 *
 * NOTE: hiding links here is only for convenience. The real protection is on
 * the server (middleware/auth.js), which rejects logged-out requests.
 */
(function () {
  'use strict';

  const THEME_KEY = 'movieshelf-theme';
  const MS = {};
  window.MS = MS;

  /* ------------------------- Small helpers ------------------------- */

  /** Escape text before inserting it into HTML (stops script injection). */
  MS.escapeHtml = function (value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };
  const esc = MS.escapeHtml;

  MS.$ = (sel, root) => (root || document).querySelector(sel);
  MS.$$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  /**
   * Turn any new <i data-lucide="..."> placeholders into SVG icons (if the icon library loaded).
   * Lucide leaves data-lucide on the <svg> it creates, so a second call would swap EVERY icon on
   * the page for a fresh copy. If that happens between a mouse press and release, the browser
   * never fires the click. Renaming the attribute makes each icon render exactly once.
   */
  MS.icons = function () {
    if (!window.lucide || typeof window.lucide.createIcons !== 'function') return;
    window.lucide.createIcons();
    document.querySelectorAll('svg[data-lucide]').forEach((svg) => {
      svg.setAttribute('data-icon', svg.getAttribute('data-lucide'));
      svg.removeAttribute('data-lucide');
    });
  };

  MS.debounce = function (fn, wait) {
    let t;
    return function (...args) { clearTimeout(t); t = setTimeout(() => fn.apply(this, args), wait); };
  };

  /** "2026-11-05" or "2026-11-05 20:00:00" -> "Nov 5, 2026" */
  MS.formatDate = function (value) {
    if (!value) return '';
    const d = new Date(String(value).replace(' ', 'T'));
    if (Number.isNaN(d.getTime())) return String(value);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  /** Relative time like "3 days ago". */
  MS.timeAgo = function (value) {
    const d = new Date(String(value).replace(' ', 'T'));
    if (Number.isNaN(d.getTime())) return '';
    const secs = Math.round((Date.now() - d.getTime()) / 1000);
    const units = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
    for (const [name, s] of units) {
      const n = Math.floor(secs / s);
      if (n >= 1) return `${n} ${name}${n > 1 ? 's' : ''} ago`;
    }
    return 'just now';
  };

  MS.formatRuntime = (mins) => (mins ? `${Math.floor(mins / 60)}h ${mins % 60}m` : '');

  MS.STATUS_LABELS = { plan_to_watch: 'Plan to watch', watching: 'Watching', watched: 'Watched' };
  MS.STATUS_ICONS = { plan_to_watch: 'bookmark', watching: 'play-circle', watched: 'check-circle-2' };

  /** Five stars, filled up to the rating. */
  MS.stars = function (rating, extraClass) {
    const r = Math.round(Number(rating) || 0);
    let html = `<span class="stars ${extraClass || ''}" role="img" aria-label="${r} out of 5 stars">`;
    for (let i = 1; i <= 5; i += 1) html += `<span class="star ${i <= r ? 'on' : ''}" aria-hidden="true">★</span>`;
    return html + '</span>';
  };

  /* ------------------------- Images: TMDB-ready ------------------------- */

  /**
   * MS.imageSources(value, kind) turns whatever is stored in a movie's image
   * column (poster_url today, a backdrop later) into { src, srcset } or null.
   *
   * Accepted values (anything else returns null, so the generated art is used):
   *   1. A TMDB file path        "/kqjL17yufvn9OVLyXYpvtyrFfak.jpg"
   *        -> https://image.tmdb.org/t/p/w342/<file>, plus a srcset of sizes
   *   2. A full TMDB image URL   "https://image.tmdb.org/t/p/w500/<file>"
   *        -> same file, re-sized through srcset
   *   3. Any other https:// URL  used as is
   *   4. A same-site path        "/images/posters/x.jpg"
   * Never accepted: javascript:, data:, http:, protocol-relative "//host".
   *
   * Phase 2 (TMDB integration) only has to put one of these values in the
   * poster_url column; no frontend change is needed.
   */
  const TMDB_BASE = 'https://image.tmdb.org/t/p/';
  const TMDB_SIZES = { poster: [185, 342, 500, 780], backdrop: [300, 780, 1280] };
  const TMDB_DEFAULT = { poster: 342, backdrop: 1280 };
  const TMDB_FILE = /^\/[A-Za-z0-9_-]+\.(?:jpe?g|png|webp)$/i;
  const TMDB_URL = /^https:\/\/image\.tmdb\.org\/t\/p\/(?:w\d+|original)(\/[A-Za-z0-9_-]+\.(?:jpe?g|png|webp))$/i;

  MS.TMDB_IMAGE_BASE = TMDB_BASE;

  MS.imageSources = function (value, kind) {
    if (typeof value !== 'string') return null;
    const src = value.trim();
    if (!src) return null;
    const k = kind === 'backdrop' ? 'backdrop' : 'poster';

    const tmdbFile = TMDB_FILE.test(src) ? src : (TMDB_URL.exec(src) || [])[1];
    if (tmdbFile) {
      return {
        src: `${TMDB_BASE}w${TMDB_DEFAULT[k]}${tmdbFile}`,
        srcset: TMDB_SIZES[k].map((w) => `${TMDB_BASE}w${w}${tmdbFile} ${w}w`).join(', ')
      };
    }
    if (/^https:\/\/[^\s"'<>]+$/i.test(src)) return { src, srcset: '' };
    if (/^\/(?!\/)[^\s"'<>]*$/.test(src)) return { src, srcset: '' };
    return null;
  };

  const POSTER_SIZES_ATTR = {
    xs: '60px', sm: '120px', lg: '(max-width: 900px) 70vw, 340px', '': '(max-width: 640px) 44vw, 220px'
  };

  /**
   * Movie poster. Always draws the stylised "art deco" poster from the movie's
   * two colours first. If the movie has a usable image URL, a real <img> is laid
   * on top of it; if that image is missing or fails to load, the img is removed
   * (see the 'error' listener below) and the art underneath is what visitors
   * see. A poster can therefore never show as a broken image.
   *
   * size: '' | 'lg' | 'sm' | 'xs'      opts.eager: load immediately (above the fold)
   */
  MS.poster = function (movie, size, opts) {
    const s = size || '';
    const eager = Boolean(opts && opts.eager);
    const title = esc(movie.title);
    const image = MS.imageSources(movie.posterUrl || movie.posterPath, 'poster');

    const motif = ['sun', 'rings', 'beams', 'arch'][(Number(movie.id) || 0) % 4];
    const c1 = /^#[0-9a-f]{6}$/i.test(movie.colorPrimary) ? movie.colorPrimary : '#1B2A41';
    const c2 = /^#[0-9a-f]{6}$/i.test(movie.colorSecondary) ? movie.colorSecondary : '#D9AD55';
    const art = `<div class="poster-art motif-${motif}" style="--p1:${c1};--p2:${c2}" role="img" aria-label="Poster for ${title}"${image ? ' aria-hidden="true"' : ''}>
        <span class="poster-motif" aria-hidden="true"></span>
        <span class="poster-grain" aria-hidden="true"></span>
        <span class="poster-kicker">${movie.releaseYear ? esc(movie.releaseYear) : 'MovieShelf'}</span>
        <span class="poster-title">${title}</span>
        ${movie.director ? `<span class="poster-credit">a film by ${esc(movie.director)}</span>` : ''}
      </div>`;

    const img = image
      ? `<img class="poster-img" src="${esc(image.src)}"${image.srcset ? ` srcset="${esc(image.srcset)}" sizes="${POSTER_SIZES_ATTR[s] || POSTER_SIZES_ATTR['']}"` : ''} alt="Poster for ${title}" decoding="async" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'}>`
      : '';
    return `<div class="poster ${s}" style="--p1:${c1};--p2:${c2}">${art}${img}</div>`;
  };

  /** Wide banner image for a movie (used when a backdropUrl exists; otherwise ''). */
  MS.backdrop = function (movie) {
    const image = MS.imageSources(movie.backdropUrl, 'backdrop');
    return image
      ? `<img class="hero-backdrop-img" data-img-fallback src="${esc(image.src)}"${image.srcset ? ` srcset="${esc(image.srcset)}" sizes="100vw"` : ''} alt="" decoding="async">`
      : '';
  };

  // Broken or blocked image -> remove it so the generated art / gradient underneath shows.
  // ('error' does not bubble, so listen in the capture phase.)
  document.addEventListener('error', (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement)) return;
    if (img.classList.contains('poster-img')) {
      const art = img.parentElement && img.parentElement.querySelector('.poster-art');
      if (art) art.removeAttribute('aria-hidden');
      img.remove();
    } else if (img.hasAttribute('data-img-fallback')) {
      img.remove();
    }
  }, true);

  /* ------------------------- Watchlist "save" state ------------------------- */

  /** movieId -> { entryId, status } for the logged-in user. Filled by MS.loadSaved(). */
  MS.saved = new Map();
  let savedPromise = null;

  /** Loads the user's watchlist once, so cards can show "already saved". Safe for guests. */
  MS.loadSaved = function () {
    if (!savedPromise) {
      savedPromise = (async () => {
        const user = await MS.ready;
        if (!user) return MS.saved;
        try {
          const data = await MS.api('/api/watchlist');
          data.entries.forEach((e) => MS.saved.set(Number(e.movie.id), { entryId: e.id, status: e.status }));
        } catch (err) { /* cards simply show the "add" button */ }
        return MS.saved;
      })();
    }
    return savedPromise;
  };

  /**
   * The add-to-watchlist control. Logged-out visitors get nothing (the server
   * would reject it anyway). variant: 'card' (round icon) or 'button' (hero).
   */
  function saveControl(id, title, variant) {
    if (!MS.user) return '';
    const saved = MS.saved.get(Number(id));
    const t = esc(title);
    if (variant === 'button') {
      return saved
        ? '<a class="btn btn-glass is-saved" href="/watchlist"><i data-lucide="check"></i> On your watchlist</a>'
        : `<button type="button" class="btn btn-glass" data-save="${id}"><i data-lucide="bookmark-plus"></i> Add to watchlist</button>`;
    }
    return saved
      ? `<a class="card-save is-saved" href="/watchlist" aria-label="${t} is on your watchlist. Open watchlist" title="On your watchlist"><i data-lucide="check"></i></a>`
      : `<button type="button" class="card-save" data-save="${id}" aria-label="Add ${t} to watchlist" title="Add to watchlist"><i data-lucide="bookmark-plus"></i></button>`;
  }

  MS.saveSlot = function (movie, variant) {
    if (!MS.user) return '';
    const v = variant === 'button' ? 'button' : 'card';
    return `<span class="${v === 'card' ? 'card-save-slot' : 'save-slot'}" data-save-slot="${movie.id}" data-title="${esc(movie.title)}" data-variant="${v}">${saveControl(movie.id, movie.title, v)}</span>`;
  };

  function refreshSaveSlots(id) {
    MS.$$(`[data-save-slot="${id}"]`).forEach((slot) => {
      slot.innerHTML = saveControl(id, slot.dataset.title, slot.dataset.variant);
    });
    MS.icons();
  }

  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-save]');
    if (!btn || btn.disabled) return;
    e.preventDefault();
    const id = Number(btn.dataset.save);
    btn.disabled = true;
    try {
      const res = await MS.api('/api/watchlist', { method: 'POST', body: { movieId: id, status: 'plan_to_watch' } });
      MS.saved.set(id, { entryId: res.entry.id, status: res.entry.status });
      MS.toast(res.message);
    } catch (err) {
      if (err.status === 409 && err.data && err.data.id) {
        MS.saved.set(id, { entryId: err.data.id, status: 'plan_to_watch' }); // stale page: it was already saved
        MS.toast(err.message, 'info');
      } else {
        MS.toast(err.message, 'error');
        btn.disabled = false;
        return;
      }
    }
    refreshSaveSlots(id);
  });

  /* ------------------------- Cards ------------------------- */

  /** Standard movie card (poster, title, year, genre, rating, link, save action). */
  MS.movieCard = function (m) {
    const genres = m.genres || [];
    const rating = m.avgRating
      ? `<span class="card-rating" title="${m.avgRating.toFixed(1)} out of 5 from ${m.reviewCount} review${m.reviewCount === 1 ? '' : 's'}"><span class="star on" aria-hidden="true">★</span>${m.avgRating.toFixed(1)}<small>(${m.reviewCount})</small></span>`
      : '<span class="card-rating unrated">Unrated</span>';
    const overlayLine = [MS.formatRuntime(m.runtimeMinutes), genres.slice(0, 2).join(' · ')].filter(Boolean).join(' · ');
    return `<article class="movie-card" data-movie-id="${m.id}">
      <div class="card-media">
        ${MS.poster(m)}
        <div class="card-overlay" aria-hidden="true">
          <strong>${esc(m.director || '')}</strong><span>${esc(overlayLine)}</span>
          <span class="cta">View details <i data-lucide="arrow-right"></i></span>
        </div>
      </div>
      ${MS.saveSlot(m, 'card')}
      <div class="card-body">
        <h3 class="card-title"><a class="card-link" href="/movie/${m.id}">${esc(m.title)}</a></h3>
        <div class="card-meta"><span class="card-meta-text">${esc(m.releaseYear)}${genres[0] ? ' · ' + esc(genres[0]) : ''}</span>${rating}</div>
      </div>
    </article>`;
  };

  MS.skeletonCards = function (n) {
    return Array.from({ length: n }, () => '<div class="movie-card skeleton" aria-hidden="true"><div class="card-media"><div class="poster"></div></div><div class="card-body"><span class="sk-line"></span><span class="sk-line short"></span></div></div>').join('');
  };

  MS.emptyState = function (icon, title, text, actionHtml, extraClass) {
    return `<div class="empty-state ${extraClass || ''}"><div class="empty-icon"><i data-lucide="${icon}"></i></div>
      <h3>${esc(title)}</h3><p>${esc(text)}</p>${actionHtml || ''}</div>`;
  };

  /* ------------------------- API helper ------------------------- */

  /**
   * Calls the backend and returns parsed JSON.
   * Throws an Error with .status and .data when the server returns an error.
   * credentials:'same-origin' sends the session cookie with the request.
   */
  MS.api = async function (url, options) {
    const opts = options || {};
    const init = { method: opts.method || 'GET', credentials: 'same-origin', headers: { Accept: 'application/json' } };
    if (opts.body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opts.body);
    }
    let res;
    try {
      res = await fetch(url, init);
    } catch (e) {
      const err = new Error('Network error - is the server running?');
      err.status = 0;
      throw err;
    }
    let data = {};
    try { data = await res.json(); } catch (e) { /* empty body */ }
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.data = data;
      // Session expired while on a private page -> go to login.
      if (res.status === 401 && document.body.dataset.auth === 'required') {
        window.location.href = '/login?next=' + encodeURIComponent(location.pathname + location.search);
      }
      throw err;
    }
    return data;
  };

  /** All genres (memoised; an empty list if the request fails). */
  let genresPromise = null;
  MS.genres = function () {
    if (!genresPromise) genresPromise = MS.api('/api/genres').then((d) => d.genres).catch(() => []);
    return genresPromise;
  };

  /* ------------------------- Toasts ------------------------- */

  MS.toast = function (message, type) {
    let box = MS.$('#toast-region');
    if (!box) {
      box = document.createElement('div');
      box.id = 'toast-region';
      box.setAttribute('aria-live', 'polite');
      document.body.appendChild(box);
    }
    const kind = type || 'success';
    const icon = { success: 'check-circle-2', error: 'alert-circle', info: 'info' }[kind] || 'info';
    const el = document.createElement('div');
    el.className = `toast toast-${kind}`;
    el.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    el.innerHTML = `<i data-lucide="${icon}"></i><span>${esc(message)}</span>`;
    box.appendChild(el);
    MS.icons();
    requestAnimationFrame(() => el.classList.add('show'));
    setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, 3800);
  };

  /* ------------------------- Modals ------------------------- */

  /** Opens a <dialog> by id; closes on [data-close] buttons and backdrop click. */
  MS.openModal = function (id) {
    const dlg = document.getElementById(id);
    if (!dlg) return null;
    if (!dlg.dataset.wired) {
      dlg.dataset.wired = '1';
      dlg.addEventListener('click', (e) => {
        if (e.target === dlg || e.target.closest('[data-close]')) dlg.close();
      });
    }
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    MS.icons();
    return dlg;
  };
  MS.closeModal = function (id) {
    const dlg = document.getElementById(id);
    if (dlg && dlg.open) dlg.close();
  };

  /** Promise-based confirm dialog. Resolves true if the user confirms. */
  MS.confirm = function ({ title, message, confirmText, danger }) {
    return new Promise((resolve) => {
      const dlg = document.createElement('dialog');
      dlg.className = 'modal modal-sm';
      dlg.innerHTML = `<div class="modal-inner">
          <div class="confirm-icon ${danger ? 'danger' : ''}"><i data-lucide="${danger ? 'trash-2' : 'help-circle'}"></i></div>
          <h2 class="modal-title">${esc(title || 'Are you sure?')}</h2>
          <p class="modal-text">${esc(message || '')}</p>
          <div class="modal-actions">
            <button type="button" class="btn btn-ghost" data-answer="no">Cancel</button>
            <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-answer="yes">${esc(confirmText || 'Confirm')}</button>
          </div></div>`;
      document.body.appendChild(dlg);
      let answer = false;
      dlg.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-answer]');
        if (btn) { answer = btn.dataset.answer === 'yes'; dlg.close(); }
        else if (e.target === dlg) dlg.close();
      });
      dlg.addEventListener('close', () => { dlg.remove(); resolve(answer); });
      if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
      MS.icons();
      dlg.querySelector('[data-answer="no"]').focus();
    });
  };

  /** Shows server-side field errors next to inputs (input name = field key). */
  MS.showFieldErrors = function (form, fields) {
    MS.$$('.field-error', form).forEach((el) => { el.textContent = ''; });
    MS.$$('.invalid', form).forEach((el) => el.classList.remove('invalid'));
    Object.entries(fields || {}).forEach(([name, msg]) => {
      const input = form.elements[name];
      const slot = MS.$(`[data-error-for="${name}"]`, form);
      if (input && input.classList) input.classList.add('invalid');
      if (slot) slot.textContent = msg;
    });
  };

  /** Puts a button into a loading state while an async action runs. */
  MS.withLoading = async function (button, fn) {
    if (!button) return fn();
    const original = button.innerHTML;
    button.disabled = true;
    button.classList.add('is-loading');
    button.innerHTML = '<span class="spinner" aria-hidden="true"></span> Working…';
    try { return await fn(); } finally {
      button.disabled = false;
      button.classList.remove('is-loading');
      button.innerHTML = original;
      MS.icons();
    }
  };

  /* ------------------------- Theme ------------------------- */

  const SUN = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
  const MOON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/></svg>';

  /** 'dark' (default) or 'light'. Understands MovieShelf 1.0's old names. */
  function normalizeTheme(value) { return value === 'light' || value === 'golden' ? 'light' : 'dark'; }
  function currentTheme() {
    try { return normalizeTheme(localStorage.getItem(THEME_KEY)); } catch (e) { return 'dark'; }
  }
  function applyTheme(theme, persist) {
    const t = normalizeTheme(theme);
    document.documentElement.setAttribute('data-theme', t);
    if (persist) { try { localStorage.setItem(THEME_KEY, t); } catch (e) { /* storage unavailable */ } }
    const btn = MS.$('#theme-toggle');
    if (btn) {
      const toLight = t === 'dark';
      btn.innerHTML = toLight ? SUN : MOON;
      btn.setAttribute('aria-label', toLight ? 'Switch to light theme' : 'Switch to dark theme');
      btn.title = toLight ? 'Switch to light theme' : 'Switch to dark theme';
    }
    document.dispatchEvent(new CustomEvent('ms:themechange', { detail: t }));
  }
  MS.theme = currentTheme;
  // Keep several open tabs in sync.
  window.addEventListener('storage', (e) => { if (e.key === THEME_KEY) applyTheme(e.newValue, false); });

  /* ------------------------- Navigation ------------------------- */

  MS.user = null;

  const BRAND_MARK = '<svg viewBox="0 0 38 38" aria-hidden="true" focusable="false"><g fill="#1a1203"><path d="M15 11.5v15l12-7.5z"/><g opacity=".5"><circle cx="7" cy="11" r="1.4"/><circle cx="7" cy="19" r="1.4"/><circle cx="7" cy="27" r="1.4"/><circle cx="31" cy="11" r="1.4"/><circle cx="31" cy="27" r="1.4"/></g></g></svg>';

  function closeMenus(returnFocus) {
    MS.$$('[data-dropdown]').forEach((d) => {
      const btn = MS.$('[data-dropdown-btn]', d);
      const panel = MS.$('.dropdown-panel', d);
      if (btn && btn.getAttribute('aria-expanded') === 'true') {
        btn.setAttribute('aria-expanded', 'false');
        if (panel) panel.hidden = true;
        if (returnFocus) btn.focus();
      }
    });
  }
  function setMobileMenu(open) {
    const header = MS.$('#site-header');
    const toggle = MS.$('#nav-toggle');
    if (!header || !toggle) return;
    header.classList.toggle('menu-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    toggle.innerHTML = `<i data-lucide="${open ? 'x' : 'menu'}"></i>`;
    MS.icons();
  }

  // Document-level listeners are added ONCE (the header can be re-rendered).
  document.addEventListener('click', (e) => {
    if (!e.target.closest('[data-dropdown]')) closeMenus(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const anyOpen = MS.$$('[data-dropdown-btn][aria-expanded="true"]').length > 0;
    closeMenus(true);
    if (!anyOpen) {
      const header = MS.$('#site-header');
      if (header && header.classList.contains('menu-open')) { setMobileMenu(false); const t = MS.$('#nav-toggle'); if (t) t.focus(); }
    }
  });
  window.addEventListener('scroll', () => {
    const header = MS.$('#site-header');
    if (header) header.classList.toggle('is-scrolled', window.scrollY > 8);
  }, { passive: true });

  function renderHeader(user) {
    const header = MS.$('#site-header');
    if (!header) return;
    const page = document.body.dataset.page || '';
    const params = new URLSearchParams(location.search);
    const genreActive = page === 'discover' && params.get('genre');
    const link = (href, label, key) =>
      `<a href="${href}" class="nav-link ${page === key && !(key === 'discover' && genreActive) ? 'active' : ''}" ${page === key ? 'aria-current="page"' : ''}>${label}</a>`;

    const initials = user ? esc(user.displayName.trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase()) : '';
    const userMenu = user
      ? `<div class="dropdown nav-user" data-dropdown>
           <button type="button" class="user-chip ${page === 'profile' ? 'active' : ''}" data-dropdown-btn aria-expanded="false" aria-controls="user-menu" aria-label="Account menu for ${esc(user.displayName)}">
             <span class="avatar">${initials}</span><strong>${esc(user.displayName)}</strong><i data-lucide="chevron-down" class="chev"></i>
           </button>
           <div class="dropdown-panel align-right" id="user-menu" hidden>
             <div class="user-menu-head"><strong>${esc(user.displayName)}</strong><small>@${esc(user.username || '')}</small></div>
             <div class="dropdown-sep"></div>
             <a class="dropdown-link ${page === 'profile' ? 'active' : ''}" href="/profile"><span>My profile</span><i data-lucide="user-round"></i></a>
             <a class="dropdown-link ${page === 'dashboard' ? 'active' : ''}" href="/dashboard"><span>Dashboard</span><i data-lucide="layout-dashboard"></i></a>
             <a class="dropdown-link ${page === 'watchlist' ? 'active' : ''}" href="/watchlist"><span>Watchlist</span><i data-lucide="bookmark"></i></a>
             <a class="dropdown-link ${page === 'reviews' ? 'active' : ''}" href="/reviews"><span>My reviews</span><i data-lucide="message-square-text"></i></a>
             <div class="dropdown-sep"></div>
             <a class="dropdown-link" href="/logout" id="logout-link"><span>Log out</span><i data-lucide="log-out"></i></a>
           </div>
         </div>`
      : `<a href="/login" class="btn btn-ghost btn-sm ${page === 'login' ? 'active' : ''}">Log in</a>
         <a href="/register" class="btn btn-primary btn-sm">Sign up</a>`;

    header.innerHTML = `<div class="container nav">
        <a class="brand" href="/" aria-label="MovieShelf home">
          <span class="brand-mark">${BRAND_MARK}</span>
          <span class="brand-text">Movie<span>Shelf</span></span>
        </a>
        <button class="nav-toggle" id="nav-toggle" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="nav-menu"><i data-lucide="menu"></i></button>
        <div class="nav-menu" id="nav-menu">
          <nav class="nav-links" aria-label="Main">
            ${link('/', 'Home', 'home')}
            ${link('/discover', 'Discover', 'discover')}
            <div class="dropdown" data-dropdown>
              <button type="button" class="nav-link ${genreActive ? 'active' : ''}" data-dropdown-btn aria-expanded="false" aria-controls="genre-menu">Genres <i data-lucide="chevron-down" class="chev"></i></button>
              <div class="dropdown-panel genre-panel" id="genre-menu" hidden>
                <div class="genre-panel-grid" id="genre-menu-list"><span class="dropdown-link faint">Loading genres…</span></div>
                <div class="genre-panel-foot"><a class="link-arrow" href="/discover">Browse every movie <i data-lucide="arrow-right"></i></a></div>
              </div>
            </div>
            ${user ? link('/watchlist', 'Watchlist', 'watchlist') : ''}
          </nav>
          <form class="nav-search" role="search" action="/discover" method="get">
            <i data-lucide="search"></i>
            <input type="search" name="search" placeholder="Search movies…" aria-label="Search movies" maxlength="100" autocomplete="off">
          </form>
          <div class="nav-actions">
            <button class="icon-btn" id="theme-toggle" type="button"></button>
            ${userMenu}
          </div>
        </div>
      </div>`;

    applyTheme(currentTheme(), false);
    MS.$('#theme-toggle').addEventListener('click', () => applyTheme(currentTheme() === 'dark' ? 'light' : 'dark', true));
    MS.$('#nav-toggle').addEventListener('click', () => setMobileMenu(!header.classList.contains('menu-open')));
    header.classList.toggle('is-scrolled', window.scrollY > 8);

    // Dropdown buttons (Genres, account menu): one open at a time.
    MS.$$('[data-dropdown-btn]', header).forEach((btn) => {
      btn.addEventListener('click', () => {
        const open = btn.getAttribute('aria-expanded') === 'true';
        closeMenus(false);
        if (!open) {
          btn.setAttribute('aria-expanded', 'true');
          MS.$('#' + btn.getAttribute('aria-controls')).hidden = false;
        }
      });
    });
    // Tabbing out of an open dropdown closes it.
    header.addEventListener('focusout', (e) => {
      const d = e.target.closest('[data-dropdown]');
      if (d && e.relatedTarget && !d.contains(e.relatedTarget)) closeMenus(false);
    });

    // Genres are real data from the database.
    MS.genres().then((list) => {
      const box = MS.$('#genre-menu-list');
      if (!box) return;
      const active = params.get('genre');
      box.innerHTML = list.length
        ? list.map((g) => `<a class="dropdown-link ${active === g.slug ? 'active' : ''}" href="/discover?genre=${encodeURIComponent(g.slug)}"><span>${esc(g.name)}</span><small>${g.movieCount}</small></a>`).join('')
        : '<span class="dropdown-link faint">Genres are unavailable right now.</span>';
    });

    const logoutLink = MS.$('#logout-link');
    if (logoutLink) {
      logoutLink.addEventListener('click', async (e) => {
        e.preventDefault();
        try { await MS.api('/api/auth/logout', { method: 'POST' }); } catch (err) { /* fall through */ }
        window.location.href = '/login?loggedOut=1';
      });
    }
    MS.icons();
  }

  function renderFooter(user) {
    const footer = MS.$('#site-footer');
    if (!footer) return;
    const account = user
      ? '<li><a href="/dashboard">Dashboard</a></li><li><a href="/watchlist">Watchlist</a></li><li><a href="/reviews">My reviews</a></li><li><a href="/profile">Profile</a></li>'
      : '<li><a href="/login">Log in</a></li><li><a href="/register">Create account</a></li>';
    footer.innerHTML = `<div class="container">
        <div class="footer-top">
          <div class="footer-brand">
            <a class="brand" href="/" aria-label="MovieShelf home"><span class="brand-mark">${BRAND_MARK}</span><span class="brand-text">Movie<span>Shelf</span></span></a>
            <p>Discover. Track. Review. Your personal screening room for the films you love.</p>
          </div>
          <nav class="footer-col" aria-label="Explore"><h4>Explore</h4>
            <ul><li><a href="/">Home</a></li><li><a href="/discover">Discover</a></li><li><a href="/discover#genre-chips">Genres</a></li><li><a href="/discover#search">Search</a></li></ul></nav>
          <nav class="footer-col" aria-label="Account"><h4>Account</h4><ul>${account}</ul></nav>
          <nav class="footer-col genres" aria-label="Popular genres"><h4>Genres</h4><ul id="footer-genres"></ul></nav>
        </div>
        <div class="footer-bottom">
          <p>© ${new Date().getFullYear()} MovieShelf. All rights reserved.</p>
          <p>Graduate Web Development Final Project</p>
          <section class="tmdb-credit" aria-label="Credits">
            <a href="https://www.themoviedb.org" target="_blank" rel="noopener noreferrer" aria-label="The Movie Database (TMDB)">
              <img src="/images/tmdb-logo.svg" alt="TMDB logo" width="96" height="69" loading="lazy">
            </a>
            <p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
            <p class="sr-only">TMDB logo by Travis Bell, sourced from Wikimedia Commons under <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>.</p>
          </section>
        </div>
      </div>`;
    MS.genres().then((list) => {
      const ul = MS.$('#footer-genres');
      if (!ul) return;
      ul.innerHTML = [...list].sort((a, b) => b.movieCount - a.movieCount || a.name.localeCompare(b.name)).slice(0, 8)
        .map((g) => `<li><a href="/discover?genre=${encodeURIComponent(g.slug)}">${esc(g.name)}</a></li>`).join('');
    });
  }

  /**
   * Runs on every page: asks the server who is logged in, then draws the
   * header. Page scripts wait for MS.ready (a Promise resolving to the user or null).
   */
  MS.ready = (async function init() {
    await new Promise((r) => (document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', r) : r()));
    applyTheme(currentTheme(), false);
    let user = null;
    try {
      const data = await MS.api('/api/auth/me');
      user = data.authenticated ? data.user : null;
    } catch (e) { user = null; }
    MS.user = user;
    renderHeader(user);
    renderFooter(user);

    // Messages passed in the URL (e.g. after logout).
    const params = new URLSearchParams(location.search);
    if (params.get('loggedOut')) MS.toast('You have been logged out.', 'info');
    return user;
  })();

  /** Update the name in the header after a profile change. */
  MS.refreshHeader = function (user) { MS.user = user; renderHeader(user); renderFooter(user); };
})();
