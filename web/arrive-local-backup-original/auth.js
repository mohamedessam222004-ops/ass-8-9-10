// ARRIVE sign in / sign up using the browser's local storage (no server).
// Passwords are never stored as text: each one is salted and hashed with PBKDF2 (Web Crypto).
(() => {
  const USERS_KEY = 'arrive_users', SESSION_KEY = 'arrive_session';
  const REMEMBER_DAYS = 30, ITERATIONS = 210000;
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const NAME_RE = /^[\p{L}\p{M}][\p{L}\p{M} .'-]{1,99}$/u;
  const RULES = {
    length: p => p.length >= 8, upper: p => /[A-Z]/.test(p), lower: p => /[a-z]/.test(p),
    number: p => /[0-9]/.test(p), special: p => /[^A-Za-z0-9]/.test(p),
  };

  // ---------- "database" (localStorage) ----------
  const readUsers = () => { try { return JSON.parse(localStorage.getItem(USERS_KEY)) || []; } catch { return []; } };
  const writeUsers = list => localStorage.setItem(USERS_KEY, JSON.stringify(list));
  const findUser = email => readUsers().find(u => u.email === email);

  // ---------- password hashing ----------
  const toB64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  async function hashPassword(password, salt, iterations = ITERATIONS) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
    return toB64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256));
  }
  const sameString = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

  // ---------- session ----------
  function getSession() {
    for (const store of [sessionStorage, localStorage]) {
      try {
        const s = JSON.parse(store.getItem(SESSION_KEY));
        if (s && (!s.expires || s.expires > Date.now()) && readUsers().some(u => u.id === s.userId)) return s;
      } catch { /* ignore */ }
      store.removeItem(SESSION_KEY);
    }
    return null;
  }
  function startSession(user, remember) {
    sessionStorage.removeItem(SESSION_KEY); localStorage.removeItem(SESSION_KEY);
    const s = { userId: user.id, fullName: user.fullName, email: user.email, expires: remember ? Date.now() + REMEMBER_DAYS * 864e5 : null };
    (remember ? localStorage : sessionStorage).setItem(SESSION_KEY, JSON.stringify(s)); // "remember me" = survives closing the browser
  }
  function logout() { sessionStorage.removeItem(SESSION_KEY); localStorage.removeItem(SESSION_KEY); }
  window.ArriveAuth = { getSession, logout };

  // ---------- page guards ----------
  const page = document.documentElement.dataset.page;
  if (['dashboard', 'checkout', 'tickets'].includes(page)) { if (!getSession()) location.replace('signin.html'); return; }
  const signupForm = document.getElementById('signupForm'), signinForm = document.getElementById('signinForm');
  if (!signupForm && !signinForm) return;
  if (getSession()) { location.replace('dashboard.html'); return; }

  // ---------- small UI helpers ----------
  const $ = (s, r = document) => r.querySelector(s);
  const alertBox = $('#alert');
  const banner = (type, msg) => { alertBox.className = 'alert ' + type; alertBox.textContent = msg; alertBox.hidden = false; };
  const clearBanner = () => { alertBox.hidden = true; };
  function fieldError(form, name, msg) {
    const input = form.elements[name], box = input.closest('.field');
    box.classList.toggle('err', !!msg); $('.msg', box).textContent = msg || '';
    input.setAttribute('aria-invalid', msg ? 'true' : 'false');
  }
  const clearErrors = form => [...form.elements].forEach(el => el.name && el.closest('.field') && fieldError(form, el.name, ''));
  const showErrors = (form, errs) => Object.entries(errs).forEach(([k, m]) => fieldError(form, k, m));
  const busy = (form, on) => { const b = $('button[type=submit]', form); b.disabled = on; b.classList.toggle('loading', on); };
  const cryptoReady = () => !!(window.crypto && crypto.subtle);
  const NO_CRYPTO = 'Secure password hashing is unavailable. Open the site with http://localhost or https:// instead of a plain file.';

  document.querySelectorAll('.eye').forEach(btn => btn.addEventListener('click', () => {
    const input = btn.parentElement.querySelector('input'), show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
  }));

  // ---------- SIGN UP ----------
  if (signupForm) {
    const pw = signupForm.elements.password, rules = document.querySelectorAll('#rules li');
    pw.addEventListener('input', () => rules.forEach(li => li.classList.toggle('ok', RULES[li.dataset.rule](pw.value))));

    signupForm.addEventListener('submit', async e => {
      e.preventDefault(); clearBanner(); clearErrors(signupForm);
      const fullName = signupForm.elements.fullName.value.trim().replace(/\s+/g, ' ');
      const email = signupForm.elements.email.value.trim().toLowerCase();
      const password = pw.value, confirm = signupForm.elements.confirmPassword.value;
      const err = {};
      if (!fullName) err.fullName = 'Full name is required.';
      else if (!NAME_RE.test(fullName)) err.fullName = 'Enter a valid name (letters and spaces).';
      if (!email) err.email = 'Email address is required.';
      else if (!EMAIL_RE.test(email) || email.length > 254) err.email = 'Enter a valid email address.';
      if (!password) err.password = 'Password is required.';
      else if (!Object.values(RULES).every(r => r(password))) err.password = 'Use 8+ characters with upper, lower, a number and a special character.';
      else if (new TextEncoder().encode(password).length > 128) err.password = 'Password is too long (128 bytes maximum).';
      if (!confirm) err.confirmPassword = 'Please confirm your password.';
      else if (password !== confirm) err.confirmPassword = 'Passwords do not match.';
      if (Object.keys(err).length) { showErrors(signupForm, err); return banner('error', 'Please fix the highlighted fields.'); }
      if (!cryptoReady()) return banner('error', NO_CRYPTO);

      busy(signupForm, true);
      try {
        const taken = () => { fieldError(signupForm, 'email', 'Email already registered.'); banner('error', 'This email is already registered. Please sign in.'); busy(signupForm, false); };
        if (findUser(email)) return taken();
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const hash = await hashPassword(password, salt);
        const users = readUsers();
        if (users.some(u => u.email === email)) return taken(); // another tab registered it meanwhile
        users.push({ id: users.reduce((m, u) => Math.max(m, u.id), 0) + 1, fullName, email, salt: toB64(salt), hash, iterations: ITERATIONS, createdAt: new Date().toISOString() });
        writeUsers(users);
        banner('success', 'Account created successfully! Redirecting you to sign in…');
        signupForm.querySelectorAll('input,button').forEach(el => el.disabled = true);
        setTimeout(() => { location.href = 'signin.html?registered=1'; }, 1800);
      } catch { banner('error', 'Could not save your account. Check that your browser allows site storage.'); busy(signupForm, false); }
    });
  }

  // ---------- SIGN IN ----------
  if (signinForm) {
    if (new URLSearchParams(location.search).has('registered')) banner('success', 'Account created successfully. Please sign in.');
    $('#forgot').addEventListener('click', e => { e.preventDefault(); banner('info', 'Password reset is not available yet. Please contact support.'); });

    signinForm.addEventListener('submit', async e => {
      e.preventDefault(); clearBanner(); clearErrors(signinForm);
      const email = signinForm.elements.email.value.trim().toLowerCase(), password = signinForm.elements.password.value;
      const err = {};
      if (!email) err.email = 'Email address is required.';
      else if (!EMAIL_RE.test(email)) err.email = 'Enter a valid email address.';
      if (!password) err.password = 'Password is required.';
      if (Object.keys(err).length) { showErrors(signinForm, err); return banner('error', 'Please fill in all fields correctly.'); }
      if (!cryptoReady()) return banner('error', NO_CRYPTO);

      busy(signinForm, true);
      try {
        const user = findUser(email);
        if (!user) { fieldError(signinForm, 'email', ' '); banner('error', 'Account not found. Please sign up.'); return busy(signinForm, false); }
        const hash = await hashPassword(password, fromB64(user.salt), user.iterations);
        if (!sameString(hash, user.hash)) { fieldError(signinForm, 'password', ' '); banner('error', 'Incorrect password. Please try again.'); return busy(signinForm, false); }
        startSession(user, signinForm.elements.remember.checked);
        banner('success', 'Signed in! Taking you to your dashboard…');
        location.href = 'dashboard.html';
      } catch { banner('error', 'Something went wrong. Please try again.'); busy(signinForm, false); }
    });
  }
})();
