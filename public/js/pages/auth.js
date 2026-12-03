/**
 * Login and Register pages.
 * The browser does quick checks for a nicer experience, but the server
 * repeats every check (see controllers/authController.js).
 */
(async function () {
  await MS.ready;

  // Decorative poster wall on the left side.
  MS.api('/api/movies').then((d) => {
    const wall = MS.$('#poster-wall');
    if (wall) wall.innerHTML = d.movies.slice(0, 16).map((m) => MS.poster(m, 'sm')).join('');
  }).catch(() => {});

  // Show / hide password buttons.
  MS.$$('.toggle-pw').forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = btn.parentElement.querySelector('input');
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      btn.innerHTML = `<i data-lucide="${show ? 'eye-off' : 'eye'}"></i>`;
      MS.icons();
    });
  });

  const formError = MS.$('#form-error');
  const showError = (msg) => { formError.textContent = msg; formError.hidden = !msg; };

  /** Only allow redirects to paths on this site (no "//evil.com"). */
  function safeNext() {
    const next = new URLSearchParams(location.search).get('next');
    return next && next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard';
  }

  // ---------------- Login ----------------
  const loginForm = MS.$('#login-form');
  if (loginForm) {
    if (new URLSearchParams(location.search).get('next')) MS.$('#login-notice').hidden = false;
    MS.$('#identifier').focus();
    loginForm.addEventListener('submit', (e) => {
      e.preventDefault();
      showError('');
      const identifier = loginForm.identifier.value.trim();
      const password = loginForm.password.value;
      if (!identifier || !password) { showError('Please enter your username/email and password.'); return; }
      MS.withLoading(MS.$('#login-btn'), async () => {
        try {
          await MS.api('/api/auth/login', { method: 'POST', body: { identifier, password } });
          window.location.href = safeNext();
        } catch (err) {
          showError(err.message);
          loginForm.password.value = '';
          loginForm.password.focus();
        }
      });
    });
  }

  // ---------------- Register ----------------
  const regForm = MS.$('#register-form');
  if (regForm) {
    const bar = MS.$('#strength-bar');
    regForm.password.addEventListener('input', () => {
      const p = regForm.password.value;
      let score = 0;
      if (p.length >= 8) score += 1;
      if (p.length >= 12) score += 1;
      if (/[A-Za-z]/.test(p) && /\d/.test(p)) score += 1;
      if (/[^A-Za-z0-9]/.test(p)) score += 1;
      bar.style.width = `${(score / 4) * 100}%`;
      bar.style.background = ['var(--danger)', 'var(--danger)', 'var(--accent)', 'var(--success)', 'var(--success)'][score];
    });

    regForm.addEventListener('submit', (e) => {
      e.preventDefault();
      showError('');
      const body = {
        displayName: regForm.displayName.value.trim(),
        username: regForm.username.value.trim(),
        email: regForm.email.value.trim(),
        password: regForm.password.value,
        confirmPassword: regForm.confirmPassword.value
      };

      // Quick client-side checks (the server checks again).
      const fields = {};
      if (body.displayName.length < 2) fields.displayName = 'Display name must be at least 2 characters.';
      if (!/^[A-Za-z0-9_]{3,30}$/.test(body.username)) fields.username = 'Use 3-30 letters, numbers or underscores.';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(body.email)) fields.email = 'Please enter a valid email address.';
      if (body.password.length < 8 || !/[A-Za-z]/.test(body.password) || !/\d/.test(body.password)) fields.password = 'At least 8 characters with a letter and a number.';
      if (body.password !== body.confirmPassword) fields.confirmPassword = 'Passwords do not match.';
      MS.showFieldErrors(regForm, fields);
      if (Object.keys(fields).length) return;

      MS.withLoading(MS.$('#register-btn'), async () => {
        try {
          await MS.api('/api/auth/register', { method: 'POST', body });
          window.location.href = '/dashboard?welcome=1';
        } catch (err) {
          showError(err.message);
          if (err.data && err.data.fields) MS.showFieldErrors(regForm, err.data.fields);
        }
      });
    });
  }
})();
