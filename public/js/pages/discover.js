/** Discover: combined filters and bookmarkable server-side pagination. */
(async function () {
  await MS.ready;
  const grid = MS.$('#movie-grid');
  const searchInput = MS.$('#search');
  const countrySelect = MS.$('#country-filter');
  const industrySelect = MS.$('#industry-filter');
  const sortSelect = MS.$('#sort');
  const chips = MS.$('#genre-chips');
  const countEl = MS.$('#result-count');
  const pager = MS.$('#discover-pagination');
  const pageStatus = MS.$('#page-status');
  const previousButton = MS.$('#previous-page');
  const nextButton = MS.$('#next-page');
  const PAGE_SIZE = 24;
  const SORTS = ['title', 'trending', 'popular', 'rating', 'recent', 'newest', 'oldest'];
  const params = new URLSearchParams(location.search);
  const state = {
    search: params.get('search') || '',
    genre: params.get('genre') || '',
    country: params.get('country') || '',
    industry: params.get('industry') || '',
    sort: SORTS.includes(params.get('sort')) ? params.get('sort') : 'title',
    page: Math.max(1, Number.parseInt(params.get('page'), 10) || 1)
  };
  searchInput.value = state.search;
  sortSelect.value = state.sort;
  if (location.hash === '#search') searchInput.focus();

  const navSearch = MS.$('.nav-search');
  if (navSearch) navSearch.addEventListener('submit', (e) => {
    e.preventDefault();
    searchInput.value = navSearch.elements.search.value.trim();
    state.search = searchInput.value;
    state.page = 1;
    load();
    grid.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  function syncUrl() {
    const p = new URLSearchParams();
    if (state.search) p.set('search', state.search);
    if (state.genre) p.set('genre', state.genre);
    if (state.country) p.set('country', state.country);
    if (state.industry) p.set('industry', state.industry);
    if (state.sort !== 'title') p.set('sort', state.sort);
    if (state.page > 1) p.set('page', String(state.page));
    history.replaceState(null, '', p.toString() ? `?${p}` : location.pathname);
  }

  let requestId = 0;
  async function load() {
    const thisRequest = ++requestId;
    syncUrl();
    grid.innerHTML = MS.skeletonCards(10);
    countEl.textContent = 'Loading…';
    const q = new URLSearchParams({
      search: state.search, genre: state.genre, country: state.country,
      industry: state.industry, sort: state.sort, page: String(state.page), limit: String(PAGE_SIZE)
    });
    try {
      const data = await MS.api(`/api/movies?${q}`);
      if (thisRequest !== requestId) return;
      const page = data.pagination;
      state.page = page.currentPage;
      countEl.textContent = `${page.totalResults} movie${page.totalResults === 1 ? '' : 's'} found`;
      pageStatus.textContent = `Page ${page.currentPage} of ${page.totalPages}`;
      previousButton.disabled = page.currentPage <= 1;
      nextButton.disabled = page.currentPage >= page.totalPages;
      pager.hidden = false;
      syncUrl();
      grid.innerHTML = data.movies.length
        ? data.movies.map((movie) => MS.movieCard(movie)).join('')
        : MS.emptyState('search-x', 'No movies match', 'Try a different search term or clear the filters.',
          '<button class="btn btn-ghost" id="clear-filters">Clear filters</button>');
      const clear = MS.$('#clear-filters');
      if (clear) clear.addEventListener('click', () => {
        state.search = ''; state.genre = ''; state.country = ''; state.industry = ''; state.page = 1;
        searchInput.value = ''; countrySelect.value = ''; industrySelect.value = '';
        renderChips(); load();
      });
    } catch (err) {
      grid.innerHTML = MS.emptyState('alert-triangle', 'Could not load movies', err.message);
      countEl.textContent = '';
      pager.hidden = true;
    }
    MS.icons();
  }

  let genres = [];
  function renderChips() {
    chips.innerHTML = [`<button class="chip ${state.genre === '' ? 'active' : ''}" data-genre="" aria-pressed="${state.genre === ''}">All genres</button>`]
      .concat(genres.map((g) => `<button class="chip ${state.genre === g.slug ? 'active' : ''}" data-genre="${MS.escapeHtml(g.slug)}" aria-pressed="${state.genre === g.slug}">
          ${MS.escapeHtml(g.name)} <small>${g.movieCount}</small></button>`))
      .join('');
  }

  chips.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    state.genre = chip.dataset.genre; state.page = 1; renderChips(); load();
  });
  searchInput.addEventListener('input', MS.debounce(() => {
    state.search = searchInput.value.trim(); state.page = 1; load();
  }, 300));
  countrySelect.addEventListener('change', () => { state.country = countrySelect.value; state.page = 1; load(); });
  industrySelect.addEventListener('change', () => { state.industry = industrySelect.value; state.page = 1; load(); });
  sortSelect.addEventListener('change', () => { state.sort = sortSelect.value; state.page = 1; load(); });
  previousButton.addEventListener('click', () => { if (state.page > 1) { state.page -= 1; load(); } });
  nextButton.addEventListener('click', () => { state.page += 1; load(); });

  try {
    const [genreData, countryData, industryData] = await Promise.all([
      MS.genres(), MS.api('/api/countries'), MS.api('/api/industries')
    ]);
    genres = genreData;
    countrySelect.insertAdjacentHTML('beforeend', countryData.countries.map((c) =>
      `<option value="${MS.escapeHtml(c.code)}">${MS.escapeHtml(c.name)}</option>`).join(''));
    industrySelect.insertAdjacentHTML('beforeend', industryData.industries.map((i) =>
      `<option value="${MS.escapeHtml(i.slug)}">${MS.escapeHtml(i.name)}</option>`).join(''));
    countrySelect.value = state.country;
    industrySelect.value = state.industry;
    renderChips();
    await MS.loadSaved();
    load();
  } catch (err) {
    grid.innerHTML = MS.emptyState('alert-triangle', 'Could not load filters', err.message);
    countEl.textContent = '';
  }
})();
