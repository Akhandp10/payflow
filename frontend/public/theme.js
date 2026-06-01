// Runs before the page is drawn, so dark mode does not flash white. See src/lib/theme.ts.
(() => {
  const chosen = localStorage.getItem('payflow.theme');
  const dark = chosen === 'dark' || (chosen !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
})();
