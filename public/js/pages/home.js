/**
 * Home page.
 *   Hero carousel   <- /api/movies/featured (+ /api/movies/:id for each synopsis)
 *   Trending        <- /api/movies?sort=trending   (activity in the last 30 days)
 *   Popular         <- /api/movies?sort=popular    (all-time reviews + watchlist adds)
 *   Top rated       <- /api/movies?sort=rating     (average of member reviews; unrated films are left out)
 *   Browse by genre <- /api/genres + the movie list (real counts and posters)
 *   Recently added  <- /api/movies?sort=recent
 * Everything comes from the MySQL catalogue; nothing on this page is hard-coded.
 */
(async function () {
  const user = await MS.ready;
  const esc = MS.escapeHtml;
  const RAIL_SIZE = 12;
  // Static SVGs for the carousel's pause/play button (it must never be re-rendered on hover/focus).
  const ICON_ATTRS = 'viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
  const PAUSE_ICON = `<svg ${ICON_ATTRS}><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>`;
  const PLAY_ICON = `<svg ${ICON_ATTRS}><path d="M7 4.5v15l12-7.5z"/></svg>`;

  // Skeletons while the data loads.
  MS.$$('.rail-track').forEach((t) => { t.innerHTML = MS.skeletonCards(7); });
  MS.$('#recent-grid').innerHTML = MS.skeletonCards(6);
  MS.$('#genre-tiles').innerHTML = Array.from({ length: 8 }, () => '<div class="genre-tile skeleton" aria-hidden="true"></div>').join('');

  // A failed request must not blank the whole page: each section handles its own failure.
  const safe = (promise) => promise.catch(() => null);
  const [saved, featuredRes, trendingRes, popularRes, ratedRes, recentRes, allRes, genres] = await Promise.all([
    MS.loadSaved(),
    safe(MS.api('/api/movies/featured')),
    safe(MS.api(`/api/movies?sort=trending&limit=${RAIL_SIZE}`)),
    safe(MS.api(`/api/movies?sort=popular&limit=${RAIL_SIZE}`)),
    safe(MS.api(`/api/movies?sort=rating&limit=${RAIL_SIZE}`)),
    safe(MS.api('/api/movies?sort=recent&limit=6')),
    safe(MS.api('/api/movies')),
    MS.genres()
  ]);
  const all = allRes ? allRes.movies : [];
  const slugByName = new Map(genres.map((g) => [g.name, g.slug]));
  const slugFor = (name) => slugByName.get(name) || String(name).toLowerCase();

  /* ------------------------- Hero carousel ------------------------- */

  function heroSlide(m, i, total) {
    const c1 = /^#[0-9a-f]{6}$/i.test(m.colorPrimary) ? m.colorPrimary : '#1B2A41';
    const c2 = /^#[0-9a-f]{6}$/i.test(m.colorSecondary) ? m.colorSecondary : '#D9AD55';
    const score = m.avgRating
      ? `<span class="score"><span class="star on" aria-hidden="true">★</span>${m.avgRating.toFixed(1)}<span class="faint" style="font-weight:400"> (${m.reviewCount})</span></span>`
      : '<span class="muted">Not yet rated</span>';
    const meta = [
      score,
      m.releaseYear ? esc(m.releaseYear) : '',
      MS.formatRuntime(m.runtimeMinutes),
      m.ageRating ? `<span class="rated-pill">${esc(m.ageRating)}</span>` : '',
      m.director ? `Directed by ${esc(m.director)}` : ''
    ].filter(Boolean).map((item) => `<span>${item}</span>`).join('');
    const save = user ? MS.saveSlot(m, 'button') : '<a class="btn btn-glass btn-lg" href="/register">Create free account</a>';
    return `<article class="hero-slide ${i === 0 ? 'is-active' : ''}" role="group" aria-roledescription="slide" aria-label="${i + 1} of ${total}" ${i === 0 ? '' : 'aria-hidden="true"'} style="--p1:${c1};--p2:${c2}">
      <div class="hero-backdrop">${MS.backdrop(m)}</div><div class="hero-grain" aria-hidden="true"></div>
      <div class="container hero-inner">
        <div class="hero-copy">
          <span class="eyebrow">Now showing</span>
          <h2 class="hero-title">${esc(m.title)}</h2>
          ${m.tagline ? `<p class="hero-tagline">${esc(m.tagline)}</p>` : ''}
          <div class="hero-meta">${meta}</div>
          <div class="chip-row hero-genres">${(m.genres || []).map((g) => `<a class="tag" href="/discover?genre=${encodeURIComponent(slugFor(g))}">${esc(g)}</a>`).join('')}</div>
          ${m.synopsis ? `<p class="hero-synopsis">${esc(m.synopsis)}</p>` : ''}
          <div class="hero-actions">
            <a class="btn btn-primary btn-lg" href="/movie/${m.id}"><i data-lucide="play"></i> View details</a>
            ${save}
          </div>
        </div>
        <a class="hero-poster" href="/movie/${m.id}" tabindex="-1" aria-hidden="true">${MS.poster(m, 'lg', { eager: i === 0 })}</a>
      </div>
    </article>`;
  }

  function initHero(hero, count) {
    const slides = MS.$$('.hero-slide', hero);
    const dots = MS.$$('.hero-dot', hero);
    const toggleBtn = MS.$('#hero-toggle', hero);
    const counter = MS.$('#hero-count', hero);
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let index = 0;
    let userPaused = false;
    let hoverPaused = false;

    function show(i) {
      index = (i + count) % count;
      slides.forEach((s, n) => {
        const active = n === index;
        s.classList.toggle('is-active', active);
        if (active) s.removeAttribute('aria-hidden'); else s.setAttribute('aria-hidden', 'true');
      });
      dots.forEach((d, n) => { d.classList.toggle('is-active', n === index); d.setAttribute('aria-current', n === index ? 'true' : 'false'); });
      if (counter) counter.textContent = `${index + 1} / ${count}`;
    }
    // Only a class changes here. The button itself is not re-rendered on hover/focus, because
    // replacing the node under the mouse between press and release would swallow the click.
    const syncPause = () => hero.classList.toggle('is-paused', userPaused || hoverPaused || document.hidden);

    MS.$('.hero-prev', hero).addEventListener('click', () => show(index - 1));
    MS.$('.hero-next', hero).addEventListener('click', () => show(index + 1));
    dots.forEach((d, n) => d.addEventListener('click', () => show(n)));
    hero.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') { show(index - 1); e.preventDefault(); }
      if (e.key === 'ArrowRight') { show(index + 1); e.preventDefault(); }
    });

    // Autoplay is driven by the progress bar's CSS animation: when it ends, go to the next slide.
    // It is never started for visitors who prefer reduced motion, and it can always be paused.
    if (!reduceMotion && count > 1) {
      hero.classList.add('is-playing');
      MS.$('.hero-dots', hero).addEventListener('animationend', (e) => {
        if (e.animationName === 'heroProgress') show(index + 1);
      });
      toggleBtn.addEventListener('click', () => {
        userPaused = !userPaused;
        toggleBtn.setAttribute('aria-label', userPaused ? 'Play slideshow' : 'Pause slideshow');
        toggleBtn.innerHTML = userPaused ? PLAY_ICON : PAUSE_ICON;
        syncPause();
      });
      hero.addEventListener('mouseenter', () => { hoverPaused = true; syncPause(); });
      hero.addEventListener('mouseleave', () => { hoverPaused = false; syncPause(); });
      hero.addEventListener('focusin', () => { hoverPaused = true; syncPause(); });
      hero.addEventListener('focusout', () => { hoverPaused = false; syncPause(); });
      document.addEventListener('visibilitychange', syncPause);
      syncPause();
    } else if (toggleBtn) {
      toggleBtn.remove();
    }
    show(0);
  }

  async function renderHero() {
    const hero = MS.$('#hero');
    let picks = featuredRes ? featuredRes.movies.slice(0, 5) : [];
    if (!picks.length) picks = (popularRes ? popularRes.movies : all).slice(0, 3); // nothing flagged "featured": use the most popular
    if (!picks.length) {
      hero.innerHTML = `<div class="container" style="padding:6rem 0">${MS.emptyState('film', 'No movies in the catalog yet', 'Run the database setup to load the sample movies.')}</div>`;
      return;
    }
    // The list endpoints leave out the synopsis, so fetch it for each hero movie.
    const detailed = await Promise.all(picks.map((m) =>
      safe(MS.api(`/api/movies/${m.id}`)).then((d) => (d ? { ...m, synopsis: d.movie.synopsis, ageRating: d.movie.ageRating } : m))));
    const n = detailed.length;
    hero.innerHTML = `<div class="hero-slides" aria-live="off">${detailed.map((m, i) => heroSlide(m, i, n)).join('')}</div>
      <div class="hero-controls"><div class="container">
        <button class="icon-btn hero-prev" type="button" aria-label="Previous featured movie"><i data-lucide="chevron-left"></i></button>
        <div class="hero-dots">${detailed.map((m, i) => `<button class="hero-dot" type="button" aria-label="Show ${esc(m.title)}"></button>`).join('')}</div>
        <button class="icon-btn hero-next" type="button" aria-label="Next featured movie"><i data-lucide="chevron-right"></i></button>
        <span class="spacer"></span>
        <span class="hero-count" id="hero-count" aria-hidden="true"></span>
        <button class="icon-btn" id="hero-toggle" type="button" aria-label="Pause slideshow">${PAUSE_ICON}</button>
      </div></div>`;
    if (n < 2) MS.$('.hero-controls', hero).hidden = true;
    initHero(hero, n);
  }

  /* ------------------------- Rails ------------------------- */

  function wireRail(section) {
    const track = MS.$('.rail-track', section);
    const prev = MS.$('.rail-prev', section);
    const next = MS.$('.rail-next', section);
    if (!track || !prev || !next) return;
    const update = () => {
      const max = track.scrollWidth - track.clientWidth - 2;
      const scrollable = max > 0;
      prev.hidden = next.hidden = !scrollable;
      prev.disabled = track.scrollLeft <= 2;
      next.disabled = track.scrollLeft >= max;
      MS.$('.rail', section).classList.toggle('has-more', scrollable && track.scrollLeft < max);
    };
    prev.addEventListener('click', () => track.scrollBy({ left: -track.clientWidth * 0.85, behavior: 'smooth' }));
    next.addEventListener('click', () => track.scrollBy({ left: track.clientWidth * 0.85, behavior: 'smooth' }));
    let ticking = false;
    track.addEventListener('scroll', () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => { update(); ticking = false; });
    }, { passive: true });
    if ('ResizeObserver' in window) new ResizeObserver(update).observe(track);
    update();
  }

  function renderRail(id, movies, emptyHtml) {
    const section = MS.$(`#${id}`);
    const track = MS.$('.rail-track', section);
    if (!movies) { track.innerHTML = `<div style="flex:1">${MS.emptyState('alert-triangle', 'Could not load this row', 'Please refresh the page to try again.', '', 'compact')}</div>`; }
    else if (!movies.length) { track.innerHTML = `<div style="flex:1">${emptyHtml}</div>`; }
    else { track.innerHTML = movies.map((m) => MS.movieCard(m)).join(''); }
    wireRail(section);
  }

  renderRail('trending', trendingRes && trendingRes.movies, MS.emptyState('trending-up', 'Nothing trending yet', 'Check back soon.', '', 'compact'));
  renderRail('popular', popularRes && popularRes.movies, MS.emptyState('flame', 'No movies yet', 'Check back soon.', '', 'compact'));

  // Top rated only makes sense for movies that actually have reviews.
  const ratedMovies = ratedRes ? ratedRes.movies.filter((m) => m.avgRating !== null) : null;
  renderRail('top-rated', ratedMovies, MS.emptyState('star', 'No ratings yet',
    'Top rated fills up as members review films. Be the first to rate one.',
    user ? '<a class="btn btn-primary" href="/reviews?new=">Write a review</a>' : '<a class="btn btn-primary" href="/register">Join to rate movies</a>', 'compact'));

  /* ------------------------- Recently added, genres, stats ------------------------- */

  const recent = MS.$('#recent-grid');
  recent.innerHTML = recentRes
    ? (recentRes.movies.length ? recentRes.movies.map((m) => MS.movieCard(m)).join('') : MS.emptyState('film', 'No movies yet', 'Check back soon.'))
    : MS.emptyState('alert-triangle', 'Could not load movies', 'Please refresh the page to try again.');

  const ranked = [...all].sort((a, b) => b.reviewCount - a.reviewCount || a.id - b.id);
  MS.$('#genre-tiles').innerHTML = genres.length
    ? genres.map((g) => {
        const inGenre = ranked.filter((m) => m.genres.includes(g.name)).slice(0, 3);
        const tint = inGenre[0] && /^#[0-9a-f]{6}$/i.test(inGenre[0].colorPrimary) ? inGenre[0].colorPrimary : '';
        return `<a class="genre-tile stage" href="/discover?genre=${encodeURIComponent(g.slug)}" ${tint ? `style="--g1:${tint}"` : ''}>
          <span class="tile-posters" aria-hidden="true">${inGenre.map((m) => MS.poster(m, 'xs')).join('')}</span>
          <strong>${esc(g.name)}</strong><span>${g.movieCount} film${g.movieCount === 1 ? '' : 's'}</span></a>`;
      }).join('')
    : MS.emptyState('tags', 'Genres are unavailable', 'Please refresh the page to try again.');

  const totalReviews = all.reduce((sum, m) => sum + m.reviewCount, 0);
  const weighted = all.reduce((sum, m) => sum + (m.avgRating || 0) * m.reviewCount, 0);
  MS.$('#stat-movies').textContent = all.length;
  MS.$('#stat-genres').textContent = genres.length;
  MS.$('#stat-reviews').textContent = totalReviews;
  MS.$('#stat-avg').textContent = totalReviews ? (weighted / totalReviews).toFixed(1) : '—';

  /* ------------------------- Call to action ------------------------- */

  if (user) {
    MS.$('#cta-band').innerHTML = `<span class="eyebrow">Welcome back</span>
      <h2>Ready for tonight's feature, ${esc(user.displayName.split(' ')[0])}?</h2>
      <p>Check what is next on your watchlist or share your thoughts on the last film you saw.</p>
      <div class="hero-actions"><a class="btn btn-primary btn-lg" href="/watchlist">Open my watchlist</a><a class="btn btn-ghost btn-lg" href="/dashboard">My dashboard</a></div>`;
  }

  await renderHero();
  MS.icons();
})();
