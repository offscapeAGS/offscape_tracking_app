const CABINET_AUTH_KEY = 'cabinet_auth_v1';
const SESSION_KEY = 'offscape_session_v1';

const form = document.getElementById('signinForm');
const emailInput = document.getElementById('signinEmail');
const passwordInput = document.getElementById('signinPassword');
const googleBtn = document.getElementById('googleSigninBtn');
const statusEl = document.getElementById('authStatus');

function setStatus(message, state = 'info') {
  if (!statusEl) return;
  statusEl.textContent = message;
  statusEl.dataset.state = state;
}

function saveCabinetSession(user) {
  try {
    window.localStorage.setItem(CABINET_AUTH_KEY, 'authenticated');
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(user));
  } catch {
    // Ignore storage errors in restricted browsing modes
  }
}

form?.addEventListener('submit', async (event) => {
  event.preventDefault();

  const email = emailInput?.value.trim() || '';
  const password = passwordInput?.value || '';

  if (!email || !email.includes('@')) {
    setStatus('Enter a valid email address.', 'error');
    emailInput?.focus();
    return;
  }

  if (password.length < 6) {
    setStatus('Enter your password (at least 6 characters).', 'error');
    passwordInput?.focus();
    return;
  }

  const derivedName = email.split('@')[0].replace(/[._-]+/g, ' ');
  const userName = derivedName ? derivedName.charAt(0).toUpperCase() + derivedName.slice(1) : 'Member';

  saveCabinetSession({
    email,
    userName,
    role: 'Rider',
    signedInAt: new Date().toISOString(),
  });

  setStatus('Signed in. Redirecting to your cabinet...', 'success');
  window.setTimeout(() => {
    window.location.href = '/views/cabinet.html';
  }, 350);
});

googleBtn?.addEventListener('click', () => {
  setStatus('Google sign-in is coming soon. Use email above or preview the cabinet.', 'info');
});
