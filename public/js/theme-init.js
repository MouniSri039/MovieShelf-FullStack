/**
 * public/js/theme-init.js
 * ------------------------------------------------------------------
 * Loaded synchronously in <head> of EVERY page (before the stylesheet paints),
 * so the saved theme is applied immediately and there is no flash of the wrong
 * colours.
 *
 *   localStorage key : "movieshelf-theme"
 *   values           : "dark" (default) | "light"
 *
 * MovieShelf 1.0 saved "midnight" / "golden". Those are still understood, so
 * visitors who already picked a theme keep it.
 */
(function () {
  var theme = 'dark';
  try {
    var saved = localStorage.getItem('movieshelf-theme');
    if (saved === 'light' || saved === 'golden') theme = 'light';
  } catch (e) { /* storage blocked: stay on the dark default */ }
  document.documentElement.setAttribute('data-theme', theme);
})();
