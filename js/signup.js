const CABINET_AUTH_KEY = 'cabinet_auth_v1';
const SESSION_KEY = 'offscape_session_v1';

const form = document.getElementById('signupForm');
const nameInput = document.getElementById('signupName');
const roleInput = document.getElementById('signupRole');
const emailInput = document.getElementById('signupEmail');
const passwordInput = document.getElementById('signupPassword');
const googleBtn = document.getElementById('googleSignupBtn');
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

  const userName = nameInput?.value.trim() || '';
  const role = roleInput?.value || 'Rider';
  const email = emailInput?.value.trim() || '';
  const password = passwordInput?.value || '';

  if (userName.length < 2) {
    setStatus('Enter your full name.', 'error');
    nameInput?.focus();
    return;
  }

  if (!email || !email.includes('@')) {
    setStatus('Enter a valid email address.', 'error');
    emailInput?.focus();
    return;
  }

  if (password.length < 8) {
    setStatus('Password must be at least 8 characters.', 'error');
    passwordInput?.focus();
    return;
  }

  saveCabinetSession({
    userName,
    role,
    email,
    createdAt: new Date().toISOString(),
  });

  setStatus('Account created. Opening your cabinet...', 'success');
  window.setTimeout(() => {
    window.location.href = '/views/cabinet.html';
  }, 350);
});

googleBtn?.addEventListener('click', () => {
  setStatus('Google sign-up is coming soon. Create your account above to preview.', 'info');
});
