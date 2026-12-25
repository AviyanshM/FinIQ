// Runs before first paint so the page never flashes the wrong theme.
(function () {
  var choice = 'system';
  try { choice = JSON.parse(localStorage.getItem('finiq.theme')) || 'system'; } catch (e) {}
  var dark = choice === 'dark' || (choice === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
})();
