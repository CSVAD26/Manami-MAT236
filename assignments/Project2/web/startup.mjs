// Catch module-linking and renderer errors too, before app.js can run init().
const loading = document.getElementById('loading');
function showError(error) {
  loading.hidden = false;
  loading.textContent = `Could not start Music Orbit: ${error?.message || error}`;
  console.error(error);
}
window.addEventListener('error', event => showError(event.error || event.message));
window.addEventListener('unhandledrejection', event => showError(event.reason));
import('./app.js').catch(showError);
