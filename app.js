if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
if (typeof window.nav !== 'function') {
  window.nav = p => { location.href = ({ '/signin': '/views/cabinet.html', '/signup': '/views/cabinet.html' })[p] || p; };
}
