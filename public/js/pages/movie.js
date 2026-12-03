/**
 * Movie details page: info, average rating, reviews, and (for logged-in users)
 * watchlist controls and a link to write/edit their own review.
 */
(async function () {
  const user = await MS.ready;
  const root = MS.$('#movie-root');
  const id = Number(location.pathname.split('/').pop());

  let data;
  try {
    data = await MS.api(`/api/movies/${id}`);
  } catch (err) {
    root.innerHTML = `<div class="container section">${MS.emptyState('film', err.status === 404 ? 'Movie not found' : 'Could not load movie', err.message,
      '<a class="btn btn-primary" href="/discover">Back to Discover</a>')}</div>`;
    MS.icons();
    return;
  }

  const { movie, reviews } = data;
  let viewer = data.viewer;
  document.title = `${movie.title} (${movie.releaseYear}) · MovieShelf`;
  const esc = MS.escapeHtml;

  function actionsHtml() {
    if (!user) {
      const next = encodeURIComponent(location.pathname);
      return `<a class="btn btn-primary" href="/login?next=${next}"><i data-lucide="log-in"></i> Log in to track & review</a>`;
    }
    const wl = viewer && viewer.watchlist;
    const reviewBtn = viewer && viewer.reviewId
      ? `<a class="btn btn-ghost" href="/reviews?edit=${viewer.reviewId}"><i data-lucide="pencil"></i> Edit my review</a>`
      : `<a class="btn btn-ghost" href="/reviews?new=${movie.id}"><i data-lucide="pen-line"></i> Write a review</a>`;
    if (!wl) {
      return `<button class="btn btn-primary" id="wl-add"><i data-lucide="bookmark-plus"></i> Add to watchlist</button>${reviewBtn}`;
    }
    const options = Object.entries(MS.STATUS_LABELS)
      .map(([v, label]) => `<option value="${v}" ${wl.status === v ? 'selected' : ''}>${label}</option>`).join('');
    return `<label class="sr-only" for="wl-status">Watchlist status</label>
      <select class="input" id="wl-status">${options}</select>
      <button class="icon-btn danger" id="wl-remove" title="Remove from watchlist" aria-label="Remove from watchlist"><i data-lucide="bookmark-minus"></i></button>
      ${reviewBtn}`;
  }

  const genreSlugs = new Map((await MS.genres()).map((g) => [g.name, g.slug]));
  await MS.loadSaved();

  root.innerHTML = `<section class="detail-hero stage" style="--p1:${movie.colorPrimary};--p2:${movie.colorSecondary}">
      <div class="detail-backdrop" aria-hidden="true">${MS.backdrop(movie)}</div>
      <div class="container detail-inner">
        ${MS.poster(movie, 'lg', { eager: true })}
        <div>
          <a class="eyebrow" href="/discover">Movie details</a>
          <h1 style="margin-top:.6rem">${esc(movie.title)}</h1>
          ${movie.tagline ? `<p class="detail-tagline">${esc(movie.tagline)}</p>` : ''}
          <div class="detail-meta">
            <span><i data-lucide="calendar"></i>${esc(movie.releaseYear)}</span>
            <span><i data-lucide="clock"></i>${MS.formatRuntime(movie.runtimeMinutes)}</span>
            ${movie.ageRating ? `<span><i data-lucide="shield"></i>${esc(movie.ageRating)}</span>` : ''}
            <span><i data-lucide="clapperboard"></i>${esc(movie.director)}</span>
          </div>
          <div class="chip-row">${movie.genres.map((g) => `<a class="tag" href="/discover?genre=${encodeURIComponent(genreSlugs.get(g) || g.toLowerCase())}">${esc(g)}</a>`).join('')}</div>
          <div class="detail-rating">
            <div class="big-score">${movie.avgRating ? `${movie.avgRating.toFixed(1)}<small> / 5</small>` : '<span class="unrated">Not rated yet</span>'}</div>
            <div>${MS.stars(movie.avgRating, 'lg')}<div class="faint" style="font-size:.85rem">${movie.reviewCount} review${movie.reviewCount === 1 ? '' : 's'}</div></div>
          </div>
          <p class="detail-synopsis">${esc(movie.synopsis)}</p>
          ${movie.cast.length ? `<p class="cast-list"><strong>Starring:</strong> ${movie.cast.map(esc).join(', ')}</p>` : ''}
          <div class="detail-actions" id="detail-actions">${actionsHtml()}</div>
        </div>
      </div>
    </section>`;

  function wireActions() {
    const add = MS.$('#wl-add');
    if (add) add.addEventListener('click', () => MS.withLoading(add, async () => {
      try {
        const res = await MS.api('/api/watchlist', { method: 'POST', body: { movieId: movie.id, status: 'plan_to_watch' } });
        viewer.watchlist = { id: res.entry.id, status: res.entry.status };
        MS.saved.set(movie.id, { entryId: res.entry.id, status: res.entry.status });
        MS.toast(res.message);
        rerender();
      } catch (err) { MS.toast(err.message, 'error'); }
    }));

    const status = MS.$('#wl-status');
    if (status) status.addEventListener('change', async () => {
      try {
        const res = await MS.api(`/api/watchlist/${viewer.watchlist.id}`, { method: 'PUT', body: { status: status.value, notes: viewer.watchlist.notes || '' } });
        viewer.watchlist.status = res.entry.status;
        MS.toast(`Marked as "${MS.STATUS_LABELS[res.entry.status]}".`);
      } catch (err) { MS.toast(err.message, 'error'); }
    });

    const remove = MS.$('#wl-remove');
    if (remove) remove.addEventListener('click', async () => {
      const ok = await MS.confirm({ title: 'Remove from watchlist?', message: `"${movie.title}" will be removed from your watchlist.`, confirmText: 'Remove', danger: true });
      if (!ok) return;
      try {
        await MS.api(`/api/watchlist/${viewer.watchlist.id}`, { method: 'DELETE' });
        viewer.watchlist = null;
        MS.saved.delete(movie.id);
        MS.toast('Removed from your watchlist.');
        rerender();
      } catch (err) { MS.toast(err.message, 'error'); }
    });
  }
  function rerender() {
    MS.$('#detail-actions').innerHTML = actionsHtml();
    MS.icons();
    wireActions();
  }
  wireActions();

  // ---- Reviews ----
  MS.$('#reviews-section').hidden = false;
  MS.$('#review-cta').innerHTML = user
    ? (viewer && viewer.reviewId ? '' : `<a class="btn btn-ghost btn-sm" href="/reviews?new=${movie.id}"><i data-lucide="pen-line"></i> Add yours</a>`)
    : '';

  const list = MS.$('#review-list');
  list.innerHTML = reviews.length
    ? reviews.map((r) => {
        const initials = esc(r.author.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase());
        return `<article class="review-card">
          <div class="review-head"><span class="avatar">${initials}</span>
            <div class="who"><strong>${esc(r.author)}${r.isMine ? ' <span class="tag">You</span>' : ''}</strong><small>${MS.formatDate(r.createdAt)}</small></div>
            ${MS.stars(r.rating)}</div>
          <h4>${esc(r.headline)}</h4>
          ${r.containsSpoilers ? '<div class="spoiler-note"><i data-lucide="eye-off"></i> Contains spoilers — click to reveal</div>' : ''}
          <p class="${r.containsSpoilers ? 'spoiler-body' : ''}">${esc(r.body)}</p>
        </article>`;
      }).join('')
    : MS.emptyState('message-square', 'No reviews yet', 'Be the first to share what you thought of this film.');

  list.addEventListener('click', (e) => {
    const s = e.target.closest('.spoiler-body');
    if (s) s.classList.add('revealed');
  });

  // Rating breakdown bars.
  const counts = [0, 0, 0, 0, 0];
  reviews.forEach((r) => { counts[r.rating - 1] += 1; });
  const max = Math.max(1, ...counts);
  MS.$('#rating-bars').innerHTML = [5, 4, 3, 2, 1].map((n) => `<div class="rating-bar"><span>${n} ★</span>
      <div class="track"><div class="fill" style="width:${(counts[n - 1] / max) * 100}%"></div></div><span>${counts[n - 1]}</span></div>`).join('');

  MS.icons();

  // ---- More like this: other movies that share this film's main genre ----
  const mainGenre = movie.genres[0];
  if (mainGenre) {
    const slug = genreSlugs.get(mainGenre) || mainGenre.toLowerCase();
    try {
      const related = (await MS.api(`/api/movies?genre=${encodeURIComponent(slug)}&sort=popular&limit=13`))
        .movies.filter((m) => m.id !== movie.id).slice(0, 6);
      if (related.length) {
        MS.$('#related-title').textContent = `More ${mainGenre} movies`;
        MS.$('#related-link').href = `/discover?genre=${encodeURIComponent(slug)}`;
        MS.$('#related-grid').innerHTML = related.map((m) => MS.movieCard(m)).join('');
        MS.$('#related-section').hidden = false;
        MS.icons();
      }
    } catch (err) { /* the row is optional: leave it hidden */ }
  }
})();
