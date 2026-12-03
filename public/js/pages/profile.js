/**
 * My Profile (protected): read + update profile details, change password, log out.
 */
(async function () {
  const user = await MS.ready;
  if (!user) return;

  const esc = MS.escapeHtml;
  const form = MS.$('#profile-form');
  const pwForm = MS.$('#password-form');
  const bio = MS.$('#p-bio');
  bio.addEventListener('input', () => { MS.$('#bio-count').textContent = bio.value.length; });

  function renderCard(p) {
    const initials = esc(p.displayName.trim().split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase());
    MS.$('#profile-card').innerHTML = `
      <span class="avatar lg">${initials}</span>
      <h2>${esc(p.displayName)}</h2>
      <div class="handle">@${esc(p.username)}</div>
      ${p.bio ? `<p class="muted" style="font-size:.93rem">${esc(p.bio)}</p>` : ''}
      <div class="profile-stats">
        <div><strong>${p.watchlistCount}</strong><span>Watchlist</span></div>
        <div><strong>${p.reviewCount}</strong><span>Reviews</span></div>
      </div>
      <ul class="profile-facts">
        <li><i data-lucide="mail"></i>${esc(p.email)}</li>
        <li><i data-lucide="heart"></i>${p.favoriteGenre ? esc(p.favoriteGenre) : 'No favorite genre yet'}</li>
        <li><i data-lucide="calendar"></i>Member since ${MS.formatDate(p.memberSince)}</li>
      </ul>
      <a href="/logout" class="btn btn-ghost btn-block" id="profile-logout"><i data-lucide="log-out"></i> Log out</a>`;
    MS.$('#profile-logout').addEventListener('click', async (e) => {
      e.preventDefault();
      try { await MS.api('/api/auth/logout', { method: 'POST' }); } catch (err) { /* ignore */ }
      window.location.href = '/login?loggedOut=1';
    });
    MS.icons();
  }

  async function load() {
    try {
      const [{ profile }, { genres }] = await Promise.all([MS.api('/api/profile'), MS.api('/api/genres')]);
      MS.$('#p-genre').innerHTML = '<option value="">No favorite</option>' +
        genres.map((g) => `<option value="${g.id}">${esc(g.name)}</option>`).join('');
      form.displayName.value = profile.displayName;
      MS.$('#p-username').value = profile.username;
      form.email.value = profile.email;
      form.favoriteGenreId.value = profile.favoriteGenreId || '';
      bio.value = profile.bio;
      MS.$('#bio-count').textContent = bio.value.length;
      renderCard(profile);
    } catch (err) {
      MS.$('#profile-card').innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
    }
  }

  // UPDATE profile
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const body = {
      displayName: form.displayName.value.trim(),
      email: form.email.value.trim(),
      bio: bio.value.trim(),
      favoriteGenreId: form.favoriteGenreId.value
    };
    const fields = {};
    if (body.displayName.length < 2) fields.displayName = 'Display name must be at least 2 characters.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(body.email)) fields.email = 'Please enter a valid email address.';
    MS.showFieldErrors(form, fields);
    if (Object.keys(fields).length) return;

    MS.withLoading(MS.$('#profile-save'), async () => {
      try {
        const res = await MS.api('/api/profile', { method: 'PUT', body });
        MS.toast(res.message);
        MS.refreshHeader(res.user); // the new name appears in the nav immediately
        await load();
      } catch (err) {
        MS.toast(err.message, 'error');
        if (err.data && err.data.fields) MS.showFieldErrors(form, err.data.fields);
      }
    });
  });

  // Change password
  pwForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const body = {
      currentPassword: pwForm.currentPassword.value,
      newPassword: pwForm.newPassword.value,
      confirmPassword: pwForm.confirmPassword.value
    };
    const fields = {};
    if (!body.currentPassword) fields.currentPassword = 'Required.';
    if (body.newPassword.length < 8 || !/[A-Za-z]/.test(body.newPassword) || !/\d/.test(body.newPassword)) fields.newPassword = 'At least 8 characters with a letter and a number.';
    if (body.newPassword !== body.confirmPassword) fields.confirmPassword = 'Passwords do not match.';
    MS.showFieldErrors(pwForm, fields);
    if (Object.keys(fields).length) return;

    MS.withLoading(MS.$('#password-save'), async () => {
      try {
        const res = await MS.api('/api/profile/password', { method: 'PUT', body });
        pwForm.reset();
        MS.toast(res.message);
      } catch (err) {
        MS.toast(err.message, 'error');
        if (err.data && err.data.fields) MS.showFieldErrors(pwForm, err.data.fields);
      }
    });
  });

  load();
})();
