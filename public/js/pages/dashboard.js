/**
 * Dashboard (protected): personal stats and Chart.js charts, all from /api/dashboard.
 */
(async function () {
  const user = await MS.ready;
  if (!user) return; // the server already redirects logged-out visitors

  const esc = MS.escapeHtml;
  const hour = new Date().getHours();
  const part = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
  const welcome = new URLSearchParams(location.search).get('welcome');
  MS.$('#greeting').innerHTML = welcome
    ? `Welcome to MovieShelf, <em>${esc(user.displayName)}</em>`
    : `Good ${part}, <em>${esc(user.displayName)}</em>`;
  if (welcome) MS.toast('Your account is ready. Start by adding a movie to your watchlist!');

  let data;
  try {
    data = await MS.api('/api/dashboard');
  } catch (err) {
    MS.$('#stat-grid').insertAdjacentHTML('beforebegin', `<div class="alert alert-error" style="margin-bottom:1rem">${esc(err.message)}</div>`);
    return;
  }

  const s = data.stats;
  MS.$('#s-watched').textContent = s.totalWatched;
  MS.$('#s-entries').textContent = s.totalEntries;
  MS.$('#s-reviews').textContent = s.reviewCount;
  MS.$('#s-avg').innerHTML = s.avgRating ? `${s.avgRating.toFixed(1)}<small style="font-size:1rem" class="faint"> / 5</small>` : '—';
  MS.$('#hours-watched').textContent = s.hoursWatched ? `${s.hoursWatched} hours watched` : '';
  MS.$('#greeting-sub').textContent = s.totalEntries
    ? `You have ${s.byStatus.plan_to_watch} movie${s.byStatus.plan_to_watch === 1 ? '' : 's'} waiting and ${s.byStatus.watching} in progress.`
    : 'Your shelf is empty — add a few movies to see your statistics come alive.';

  // ---- Recent activity ----
  const activity = MS.$('#activity-list');
  activity.innerHTML = data.recentActivity.length
    ? data.recentActivity.map((a) => {
        const link = `<a href="/movie/${a.movieId}">${esc(a.title)}</a>`;
        const text = a.type === 'review'
          ? `Reviewed ${link} ${MS.stars(a.rating)}`
          : `${a.status === 'watched' ? 'Watched' : a.status === 'watching' ? 'Started watching' : 'Added'} ${link}${a.status === 'plan_to_watch' ? ' to watch later' : ''}`;
        const icon = a.type === 'review' ? 'message-square-text' : MS.STATUS_ICONS[a.status];
        return `<li><span class="activity-icon"><i data-lucide="${icon}"></i></span><div>${text}<small>${MS.timeAgo(a.at)}</small></div></li>`;
      }).join('')
    : '<li class="faint">No activity yet. <a href="/discover" style="color:var(--accent)">Find a movie</a> to get started.</li>';

  // ---- Up next ----
  MS.$('#up-next').innerHTML = data.upNext.length
    ? data.upNext.map((u) => `<a href="/movie/${u.movie.id}" title="${esc(u.movie.title)}">${MS.poster(u.movie, 'xs')}</a>`).join('')
    : '<p class="faint" style="grid-column:1/-1;margin:0">Nothing queued. <a href="/watchlist" style="color:var(--accent)">Add movies</a>.</p>';

  MS.icons();

  // ---- Charts ----
  if (!window.Chart) {
    MS.$$('.chart-box').forEach((b) => { b.innerHTML = '<div class="no-data">Charts need an internet connection to load Chart.js.</div>'; });
    return;
  }
  const charts = [];
  function themeColors() {
    const css = getComputedStyle(document.documentElement);
    return {
      text: css.getPropertyValue('--text-muted').trim(),
      grid: css.getPropertyValue('--border').trim(),
      primary: css.getPropertyValue('--primary').trim(),
      accent: css.getPropertyValue('--accent').trim(),
      card: css.getPropertyValue('--card').trim()
    };
  }
  function noData(id, msg) {
    const box = MS.$(`#${id}`).parentElement;
    box.innerHTML = `<div class="no-data">${esc(msg)}</div>`;
  }

  function draw() {
    charts.forEach((c) => c.destroy());
    charts.length = 0;
    const c = themeColors();
    Chart.defaults.color = c.text;
    Chart.defaults.font.family = 'Inter, system-ui, sans-serif';
    Chart.defaults.borderColor = c.grid;

    const monthlyEl = MS.$('#monthly-chart');
    if (monthlyEl) {
      charts.push(new Chart(monthlyEl, {
        type: 'bar',
        data: {
          labels: data.monthly.map((m) => m.month),
          datasets: [{ label: 'Movies watched', data: data.monthly.map((m) => m.count), backgroundColor: c.primary, hoverBackgroundColor: c.accent, borderRadius: 6, maxBarThickness: 28 }]
        },
        options: {
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: { y: { beginAtZero: true, ticks: { precision: 0 } }, x: { grid: { display: false } } }
        }
      }));
    }

    const genreEl = MS.$('#genre-chart');
    if (genreEl) {
      if (!data.favoriteGenres.length) noData('genre-chart', 'Add movies to see your favorite genres.');
      else {
        const palette = [c.primary, c.accent, '#5C7A99', '#6b8f71', '#8e6c8a', '#c47a4a'];
        charts.push(new Chart(genreEl, {
          type: 'doughnut',
          data: { labels: data.favoriteGenres.map((g) => g.name), datasets: [{ data: data.favoriteGenres.map((g) => g.count), backgroundColor: palette, borderColor: c.card, borderWidth: 3 }] },
          options: { maintainAspectRatio: false, cutout: '62%', plugins: { legend: { position: 'right', labels: { boxWidth: 12, padding: 12 } } } }
        }));
      }
    }

    const ratingEl = MS.$('#rating-chart');
    if (ratingEl) {
      if (!s.reviewCount) noData('rating-chart', 'Write a review to see your rating habits.');
      else {
        charts.push(new Chart(ratingEl, {
          type: 'bar',
          data: { labels: ['1★', '2★', '3★', '4★', '5★'], datasets: [{ label: 'Reviews', data: data.ratingDistribution, backgroundColor: c.accent, borderRadius: 6, maxBarThickness: 34 }] },
          options: { maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } }, x: { grid: { display: false } } } }
        }));
      }
    }
  }
  draw();
  document.addEventListener('ms:themechange', () => setTimeout(draw, 50)); // recolor charts when theme changes
})();
