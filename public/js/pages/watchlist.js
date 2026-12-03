/**
 * My Watchlist (protected) — full CRUD:
 *   Create: "Add movie" modal  -> POST   /api/watchlist
 *   Read:   list + tabs        -> GET    /api/watchlist
 *   Update: status dropdown / edit modal -> PUT /api/watchlist/:id
 *   Delete: remove button + confirm      -> DELETE /api/watchlist/:id
 */
(async function () {
  const user = await MS.ready;
  if (!user) return;

  const esc = MS.escapeHtml;
  const list = MS.$('#entry-list');
  let entries = [];
  let filter = '';
  let editing = null;

  /* ---------------- READ ---------------- */
  async function load() {
    list.innerHTML = '<div class="loading-block" style="grid-column:1/-1"><span class="spinner"></span> Loading your watchlist…</div>';
    try {
      entries = (await MS.api('/api/watchlist')).entries;
      render();
    } catch (err) {
      list.innerHTML = MS.emptyState('alert-triangle', 'Could not load your watchlist', err.message);
      MS.icons();
    }
  }

  function render() {
    const counts = { all: entries.length, plan_to_watch: 0, watching: 0, watched: 0 };
    entries.forEach((e) => { counts[e.status] += 1; });
    MS.$$('[data-count]').forEach((el) => { el.textContent = counts[el.dataset.count]; });

    const shown = filter ? entries.filter((e) => e.status === filter) : entries;
    if (!shown.length) {
      list.innerHTML = `<div style="grid-column:1/-1">${entries.length
        ? MS.emptyState('filter', 'Nothing here yet', `You have no movies marked "${MS.STATUS_LABELS[filter]}".`)
        : MS.emptyState('bookmark', 'Your watchlist is empty', 'Add movies you want to see and track what you have watched.',
            '<button class="btn btn-primary" data-action="open-add"><i data-lucide="plus"></i> Add your first movie</button>')}</div>`;
      MS.icons();
      return;
    }

    list.innerHTML = shown.map((e) => {
      const options = Object.entries(MS.STATUS_LABELS)
        .map(([v, label]) => `<option value="${v}" ${e.status === v ? 'selected' : ''}>${label}</option>`).join('');
      const when = e.status === 'watched' && e.watchedOn ? `Watched ${MS.formatDate(e.watchedOn)}` : `Added ${MS.formatDate(e.addedAt)}`;
      return `<article class="entry-card" data-id="${e.id}">
        <a href="/movie/${e.movie.id}">${MS.poster(e.movie, 'sm')}</a>
        <div class="entry-body">
          <h3><a href="/movie/${e.movie.id}">${esc(e.movie.title)}</a></h3>
          <div class="entry-meta">${esc(e.movie.releaseYear)} · ${esc(e.movie.genres.slice(0, 2).join(', '))}</div>
          <div class="entry-status-row"><span class="status-pill status-${e.status}"><i data-lucide="${MS.STATUS_ICONS[e.status]}"></i>${MS.STATUS_LABELS[e.status]}</span>
            <span class="faint entry-when">${when}</span></div>
          ${e.notes ? `<p class="entry-notes">“${esc(e.notes)}”</p>` : ''}
          <div class="entry-actions">
            <label class="sr-only" for="st-${e.id}">Status for ${esc(e.movie.title)}</label>
            <select class="input" id="st-${e.id}" data-action="status">${options}</select>
            <button class="icon-btn" data-action="edit" title="Edit entry" aria-label="Edit ${esc(e.movie.title)}"><i data-lucide="pencil"></i></button>
            <button class="icon-btn danger" data-action="delete" title="Remove" aria-label="Remove ${esc(e.movie.title)}"><i data-lucide="trash-2"></i></button>
          </div>
        </div>
      </article>`;
    }).join('');
    MS.icons();
  }

  // Tabs
  MS.$('#status-tabs').addEventListener('click', (e) => {
    const tab = e.target.closest('.tab');
    if (!tab) return;
    filter = tab.dataset.status;
    MS.$$('.tab').forEach((t) => { t.classList.toggle('active', t === tab); t.setAttribute('aria-selected', String(t === tab)); });
    render();
  });

  /* ---------------- UPDATE (quick status change) & DELETE ---------------- */
  list.addEventListener('change', async (e) => {
    if (e.target.dataset.action !== 'status') return;
    const card = e.target.closest('.entry-card');
    const entry = entries.find((x) => x.id === Number(card.dataset.id));
    try {
      const res = await MS.api(`/api/watchlist/${entry.id}`, { method: 'PUT', body: { status: e.target.value, notes: entry.notes, watchedOn: '' } });
      Object.assign(entry, res.entry);
      MS.toast(`"${entry.movie.title}" marked as ${MS.STATUS_LABELS[entry.status].toLowerCase()}.`);
      render();
    } catch (err) {
      MS.toast(err.message, 'error');
      e.target.value = entry.status;
    }
  });

  list.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'open-add') return openAdd();
    const card = btn.closest('.entry-card');
    if (!card) return;
    const entry = entries.find((x) => x.id === Number(card.dataset.id));

    if (btn.dataset.action === 'edit') openEdit(entry);

    if (btn.dataset.action === 'delete') {
      const ok = await MS.confirm({ title: 'Remove from watchlist?', message: `"${entry.movie.title}" will be permanently removed from your watchlist.`, confirmText: 'Remove', danger: true });
      if (!ok) return;
      try {
        await MS.api(`/api/watchlist/${entry.id}`, { method: 'DELETE' });
        card.classList.add('removing');
        setTimeout(() => { entries = entries.filter((x) => x.id !== entry.id); render(); }, 280);
        MS.toast(`Removed "${entry.movie.title}".`);
      } catch (err) { MS.toast(err.message, 'error'); }
    }
  });

  /* ---------------- UPDATE (edit modal) ---------------- */
  const editForm = MS.$('#edit-form');
  const editErr = MS.$('#edit-error');
  const notes = MS.$('#edit-notes');
  const dateField = MS.$('#watched-field');
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  MS.$('#edit-date').max = today;

  function syncDateField() { dateField.style.visibility = MS.$('#edit-status').value === 'watched' ? 'visible' : 'hidden'; }
  MS.$('#edit-status').addEventListener('change', () => {
    if (MS.$('#edit-status').value === 'watched' && !MS.$('#edit-date').value) MS.$('#edit-date').value = today;
    syncDateField();
  });
  notes.addEventListener('input', () => { MS.$('#notes-count').textContent = notes.value.length; });

  function openEdit(entry) {
    editing = entry;
    editErr.hidden = true;
    MS.$('#edit-movie').innerHTML = `${MS.poster(entry.movie, 'xs')}<div><strong>${esc(entry.movie.title)}</strong><div class="faint" style="font-size:.85rem">${esc(entry.movie.releaseYear)} · ${esc(entry.movie.director)}</div></div>`;
    MS.$('#edit-status').value = entry.status;
    MS.$('#edit-date').value = entry.watchedOn || '';
    notes.value = entry.notes || '';
    MS.$('#notes-count').textContent = notes.value.length;
    syncDateField();
    MS.openModal('edit-modal');
  }

  editForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const body = { status: MS.$('#edit-status').value, watchedOn: MS.$('#edit-date').value, notes: notes.value.trim() };
    if (body.status === 'watched' && body.watchedOn && body.watchedOn > today) {
      editErr.textContent = 'Watched date cannot be in the future.'; editErr.hidden = false; return;
    }
    MS.withLoading(MS.$('#edit-save'), async () => {
      try {
        const res = await MS.api(`/api/watchlist/${editing.id}`, { method: 'PUT', body });
        Object.assign(editing, res.entry);
        MS.closeModal('edit-modal');
        MS.toast(res.message);
        render();
      } catch (err) { editErr.textContent = err.message; editErr.hidden = false; }
    });
  });

  /* ---------------- CREATE (add modal) ---------------- */
  const addSearch = MS.$('#add-search');
  const addResults = MS.$('#add-results');

  async function searchCatalog() {
    addResults.innerHTML = '<div class="loading-block"><span class="spinner"></span></div>';
    try {
      const data = await MS.api(`/api/movies?search=${encodeURIComponent(addSearch.value.trim())}`);
      const onList = new Set(entries.map((x) => x.movie.id));
      addResults.innerHTML = data.movies.length
        ? data.movies.map((m) => `<div class="search-result">${MS.poster(m, 'xs')}
            <div><strong>${esc(m.title)}</strong><small>${esc(m.releaseYear)} · ${esc(m.director)}</small></div>
            ${onList.has(m.id)
              ? '<span class="status-pill status-watched"><i data-lucide="check"></i>On list</span>'
              : `<button class="btn btn-primary btn-sm" data-add="${m.id}"><i data-lucide="plus"></i> Add</button>`}
          </div>`).join('')
        : '<p class="faint" style="text-align:center;padding:1rem">No movies match that search.</p>';
      MS.icons();
    } catch (err) { addResults.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`; }
  }

  function openAdd() {
    addSearch.value = '';
    MS.openModal('add-modal');
    searchCatalog();
    addSearch.focus();
  }
  MS.$('#add-btn').addEventListener('click', openAdd);
  addSearch.addEventListener('input', MS.debounce(searchCatalog, 250));

  addResults.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-add]');
    if (!btn) return;
    MS.withLoading(btn, async () => {
      try {
        const res = await MS.api('/api/watchlist', { method: 'POST', body: { movieId: Number(btn.dataset.add), status: MS.$('#add-status').value } });
        entries.unshift(res.entry);
        render();
        MS.toast(res.message);
      } catch (err) { MS.toast(err.message, 'error'); }
    }).then(searchCatalog);
  });

  load();
})();
