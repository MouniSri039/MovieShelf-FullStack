/**
 * My Reviews (protected) — full CRUD:
 *   Create: "Write a review" modal -> POST   /api/reviews
 *   Read:   my review list         -> GET    /api/reviews
 *   Update: "Edit" -> same modal    -> PUT    /api/reviews/:id
 *   Delete: "Delete" + confirm      -> DELETE /api/reviews/:id
 * Supports links from other pages: /reviews?new=<movieId>  and  /reviews?edit=<reviewId>
 */
(async function () {
  const user = await MS.ready;
  if (!user) return;

  const esc = MS.escapeHtml;
  const list = MS.$('#review-list');
  const form = MS.$('#review-form');
  const formErr = MS.$('#review-error');
  const movieSelect = MS.$('#movieId');
  const bodyInput = MS.$('#body');
  let reviews = [];
  let movies = [];
  let editingId = null;

  /* ---------------- READ ---------------- */
  async function load() {
    list.innerHTML = '<div class="loading-block"><span class="spinner"></span> Loading your reviews…</div>';
    try {
      reviews = (await MS.api('/api/reviews')).reviews;
      render();
    } catch (err) {
      list.innerHTML = MS.emptyState('alert-triangle', 'Could not load your reviews', err.message);
      MS.icons();
    }
  }

  function render() {
    const term = MS.$('#review-filter').value.trim().toLowerCase();
    const sort = MS.$('#review-sort').value;
    let shown = reviews.filter((r) => !term || `${r.movie.title} ${r.headline} ${r.body}`.toLowerCase().includes(term));
    const sorters = {
      recent: (a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)) || b.id - a.id,
      high: (a, b) => b.rating - a.rating,
      low: (a, b) => a.rating - b.rating,
      title: (a, b) => a.movie.title.localeCompare(b.movie.title)
    };
    shown = shown.sort(sorters[sort]);

    if (!reviews.length) {
      list.innerHTML = MS.emptyState('message-square-text', "You haven't written any reviews", 'Rate a film you have seen and share what you thought.',
        '<button class="btn btn-primary" data-action="new"><i data-lucide="pen-line"></i> Write your first review</button>');
    } else if (!shown.length) {
      list.innerHTML = MS.emptyState('search-x', 'No matching reviews', 'Try a different filter.');
    } else {
      list.innerHTML = shown.map((r) => `<article class="my-review" data-id="${r.id}">
          <a href="/movie/${r.movie.id}">${MS.poster(r.movie, 'sm')}</a>
          <div>
            <div class="my-review-top">
              <div><a class="movie-link" href="/movie/${r.movie.id}">${esc(r.movie.title)} (${esc(r.movie.releaseYear)})</a>
                <h3>${esc(r.headline)}</h3></div>
              ${MS.stars(r.rating, 'lg')}
            </div>
            ${r.containsSpoilers ? '<div class="spoiler-note" style="margin-top:.5rem"><i data-lucide="eye-off"></i> Marked as containing spoilers</div>' : ''}
            <p>${esc(r.body)}</p>
            <div class="my-review-foot">
              <span>Posted ${MS.formatDate(r.createdAt)}${r.updatedAt !== r.createdAt ? ` · edited ${MS.timeAgo(r.updatedAt)}` : ''}</span>
              <div class="actions">
                <button class="btn btn-ghost btn-sm" data-action="edit"><i data-lucide="pencil"></i> Edit</button>
                <button class="btn btn-ghost btn-sm" data-action="delete" style="color:var(--danger)"><i data-lucide="trash-2"></i> Delete</button>
              </div>
            </div>
          </div>
        </article>`).join('');
    }
    MS.icons();
  }

  MS.$('#review-filter').addEventListener('input', MS.debounce(render, 150));
  MS.$('#review-sort').addEventListener('change', render);

  /* ---------------- Modal helpers ---------------- */
  function setRating(value) {
    MS.$$('input[name="rating"]', form).forEach((r) => { r.checked = Number(r.value) === Number(value); });
  }
  bodyInput.addEventListener('input', () => { MS.$('#body-count').textContent = bodyInput.value.length; });

  function fillMovieSelect(selectedId) {
    const reviewed = new Set(reviews.map((r) => r.movie.id));
    movieSelect.innerHTML = '<option value="">Choose a movie…</option>' + movies
      .map((m) => `<option value="${m.id}" ${reviewed.has(m.id) ? 'disabled' : ''} ${m.id === selectedId ? 'selected' : ''}>
          ${esc(m.title)} (${m.releaseYear})${reviewed.has(m.id) ? ' — already reviewed' : ''}</option>`).join('');
  }

  /** CREATE mode */
  function openNew(movieId) {
    editingId = null;
    form.reset();
    formErr.hidden = true;
    MS.showFieldErrors(form, {});
    MS.$('#review-modal-title').textContent = 'Write a review';
    MS.$('#review-save').innerHTML = '<i data-lucide="send"></i> Publish review';
    MS.$('#movie-field').hidden = false;
    MS.$('#locked-movie').hidden = true;
    fillMovieSelect(movieId || null);
    MS.$('#body-count').textContent = '0';
    MS.openModal('review-modal');
  }

  /** UPDATE mode */
  function openEdit(review) {
    editingId = review.id;
    form.reset();
    formErr.hidden = true;
    MS.showFieldErrors(form, {});
    MS.$('#review-modal-title').textContent = 'Edit review';
    MS.$('#review-save').innerHTML = '<i data-lucide="save"></i> Save changes';
    MS.$('#movie-field').hidden = true;
    const locked = MS.$('#locked-movie');
    locked.hidden = false;
    locked.innerHTML = `${MS.poster(review.movie, 'xs')}<div><strong>${esc(review.movie.title)}</strong><div class="faint" style="font-size:.85rem">${esc(review.movie.releaseYear)}</div></div>`;
    setRating(review.rating);
    form.headline.value = review.headline;
    bodyInput.value = review.body;
    MS.$('#body-count').textContent = review.body.length;
    MS.$('#containsSpoilers').checked = review.containsSpoilers;
    MS.openModal('review-modal');
  }

  /* ---------------- CREATE / UPDATE submit ---------------- */
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    formErr.hidden = true;
    const checked = MS.$('input[name="rating"]:checked', form);
    const body = {
      rating: checked ? Number(checked.value) : 0,
      headline: form.headline.value.trim(),
      body: bodyInput.value.trim(),
      containsSpoilers: MS.$('#containsSpoilers').checked
    };
    const fields = {};
    if (!editingId) {
      body.movieId = Number(movieSelect.value);
      if (!body.movieId) fields.movieId = 'Please choose a movie.';
    }
    if (!body.rating) fields.rating = 'Please choose a rating.';
    if (body.headline.length < 3) fields.headline = 'Headline must be at least 3 characters.';
    if (body.body.length < 10) fields.body = 'Review must be at least 10 characters.';
    MS.showFieldErrors(form, fields);
    if (Object.keys(fields).length) return;

    MS.withLoading(MS.$('#review-save'), async () => {
      try {
        const res = editingId
          ? await MS.api(`/api/reviews/${editingId}`, { method: 'PUT', body })
          : await MS.api('/api/reviews', { method: 'POST', body });
        if (editingId) reviews = reviews.map((r) => (r.id === editingId ? res.review : r));
        else reviews.unshift(res.review);
        MS.closeModal('review-modal');
        MS.toast(res.message);
        render();
      } catch (err) {
        formErr.textContent = err.message;
        formErr.hidden = false;
        if (err.data && err.data.fields) MS.showFieldErrors(form, err.data.fields);
      }
    });
  });

  /* ---------------- Edit / DELETE buttons ---------------- */
  list.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'new') return openNew();
    const card = btn.closest('.my-review');
    const review = reviews.find((r) => r.id === Number(card.dataset.id));
    if (btn.dataset.action === 'edit') openEdit(review);
    if (btn.dataset.action === 'delete') {
      const ok = await MS.confirm({ title: 'Delete this review?', message: `Your review of "${review.movie.title}" will be permanently deleted.`, confirmText: 'Delete review', danger: true });
      if (!ok) return;
      try {
        await MS.api(`/api/reviews/${review.id}`, { method: 'DELETE' });
        reviews = reviews.filter((r) => r.id !== review.id);
        render();
        MS.toast('Review deleted.');
      } catch (err) { MS.toast(err.message, 'error'); }
    }
  });
  MS.$('#new-review-btn').addEventListener('click', () => openNew());

  /* ---------------- Start ---------------- */
  try { movies = (await MS.api('/api/movies?sort=title')).movies; } catch (e) { movies = []; }
  await load();

  // Deep links from the movie page / dashboard.
  const params = new URLSearchParams(location.search);
  const editId = Number(params.get('edit'));
  const newId = Number(params.get('new'));
  if (editId) {
    const r = reviews.find((x) => x.id === editId);
    if (r) openEdit(r); else MS.toast('That review was not found in your reviews.', 'error');
  } else if (params.has('new')) {
    const existing = reviews.find((r) => r.movie.id === newId);
    if (existing) { MS.toast('You already reviewed this movie — editing it instead.', 'info'); openEdit(existing); } else openNew(newId || null);
  }
  if (editId || params.has('new')) history.replaceState(null, '', '/reviews');
})();
