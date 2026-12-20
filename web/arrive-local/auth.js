// ARRIVE – API client + sign in / sign up / password reset, connected to the backend (Node/Express).
// Tokens: access token (15 min) + refresh token. On a 401 the client refreshes once and retries the request.
// Every refresh returns a NEW refresh token (rotation), so both tokens are saved again each time.
(() => {
  // Backend address. Change it without editing code: localStorage.setItem('arrive_api', 'https://api.example.com')
  const API = (localStorage.getItem('arrive_api') || window.ARRIVE_API || ((h) => !h || /^(localhost|127\.|\d+\.\d+\.\d+\.\d+$)/.test(h) ? `http://${h || 'localhost'}:3000` : `${location.protocol}//api.${h.replace(/^www\./, '')}`)(location.hostname)).replace(/\/+$/, '');
  const SESSION_KEY = 'arrive_session';
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const NAME_RE = /^[\p{L}\p{M}][\p{L}\p{M} .'-]{1,99}$/u;
  const RULES = {
    length: p => p.length >= 8, upper: p => /[A-Z]/.test(p), lower: p => /[a-z]/.test(p),
    number: p => /[0-9]/.test(p), special: p => /[^A-Za-z0-9]/.test(p),
  };

  // ---------- session storage ("remember me" = localStorage, otherwise this tab only) ----------
  const read = () => {
    for (const store of [sessionStorage, localStorage]) {
      try { const s = JSON.parse(store.getItem(SESSION_KEY)); if (s?.access && s?.refresh) return { ...s, remember: store === localStorage }; } catch { /* ignore */ }
    }
    return null;
  };
  const save = (s, remember = read()?.remember ?? false) => {
    sessionStorage.removeItem(SESSION_KEY); localStorage.removeItem(SESSION_KEY);
    const { remember: _r, ...plain } = s;
    (remember ? localStorage : sessionStorage).setItem(SESSION_KEY, JSON.stringify(plain));
    rememberAccount(plain.user);
  };
  const clear = () => { sessionStorage.removeItem(SESSION_KEY); localStorage.removeItem(SESSION_KEY); sessionStorage.removeItem('arrive_chat'); };

  // ---------- accounts used on this device ----------
  // Email + name of every account that signed in here (newest first, at most 5), so the sign in page can offer them
  // and the user only types the password. The password is never stored. Signing out keeps the list; × removes one.
  const ACCOUNTS_KEY = 'arrive_accounts';
  function savedAccounts() {
    try { const a = JSON.parse(localStorage.getItem(ACCOUNTS_KEY)); return Array.isArray(a) ? a.filter(x => x?.email) : []; } catch { return []; }
  }
  function rememberAccount(u) {
    const email = String(u?.email || '').trim().toLowerCase();
    if (!email) return;
    const photo = u.image && u.image.length < 80000 ? u.image : ''; // the shrunk profile photo is small enough to keep
    const list = [{ email, name: u.fullName && u.fullName !== u.email ? u.fullName : '', photo }, ...savedAccounts().filter(a => a.email !== email)];
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(list.slice(0, 5)));
  }
  function forgetAccount(email) { localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(savedAccounts().filter(a => a.email !== email))); }

  const userView = u => u && ({
    id: u.id || u._id, email: u.email, role: u.role,
    firstName: u.firstName || '', lastName: u.lastName || '',
    fullName: [u.firstName, u.lastName].filter(Boolean).join(' ') || u.username || u.email,
    // profile photo: an uploaded picture (data:image/...) or the Google photo link; anything else is ignored
    image: /^(data:image\/(jpeg|png|webp);base64,|https:\/\/)/.test(u.image || '') ? u.image : '',
  });

  // ---------- HTTP ----------
  class ApiError extends Error {
    constructor(status, message, details) { super(message); this.status = status; this.details = details || {}; }
  }
  let refreshing = null;
  function refresh() {
    const s = read();
    if (!s) return Promise.reject(new ApiError(401, 'Please sign in again.'));
    refreshing ??= (async () => {
      const r = await fetch(API + '/auth/refresh-token', { method: 'POST', headers: { authorization: 'Bearer ' + s.refresh } });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.data?.access_token) { clear(); throw new ApiError(401, 'Your session has ended. Please sign in again.'); }
      save({ ...read(), access: j.data.access_token, refresh: j.data.refresh_token });
    })().finally(() => { refreshing = null; });
    return refreshing;
  }

  // request('POST', '/journey/search', body) -> data (the backend wraps every answer in { data })
  async function request(method, path, body, { auth = true, retry = true } = {}) {
    if (auth && refreshing) await refreshing.catch(() => {});
    const s = auth ? read() : null;
    if (auth && !s) { goSignIn(); throw new ApiError(401, 'Please sign in.'); }
    let r;
    try {
      r = await fetch(API + path, {
        method,
        headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...(s && { authorization: 'Bearer ' + s.access }) },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new ApiError(0, `Can't reach the server at ${API}. Make sure the backend is running.`);
    }
    if (r.status === 401 && auth && retry) {
      try { await refresh(); } catch (e) { goSignIn(); throw e; }
      return request(method, path, body, { auth, retry: false });
    }
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new ApiError(r.status, j?.error_message || `Request failed (${r.status})`, j?.isses);
    return j?.data;
  }
  const api = {
    get: (p, o) => request('GET', p, undefined, o),
    post: (p, b, o) => request('POST', p, b ?? {}, o),
    patch: (p, b, o) => request('PATCH', p, b ?? {}, o),
    put: (p, b, o) => request('PUT', p, b ?? {}, o),
    del: (p, o, body) => request('DELETE', p, body, o),
    base: API, ApiError,
  };

  // ---------- session helpers used by every page ----------
  const getSession = () => { const s = read(); return s ? { ...s.user, userId: s.user?.id } : null; };
  async function logout() {
    try { if (read()) await request('POST', '/auth/logout', {}, { retry: false }); } catch { /* sign out locally anyway */ }
    clear();
  }
  function goSignIn() {
    const here = document.body?.dataset.page || document.documentElement.dataset.page;
    if (['signin', 'signup', 'reset'].includes(here)) return;
    const next = (location.pathname.split('/').pop() || 'dashboard.html') + location.search;
    location.replace('signin.html?next=' + encodeURIComponent(next));
  }
  // refreshes the cached profile (name / role)
  async function loadProfile() {
    if (!read()) return null;
    const user = userView(await request('GET', '/user'));
    const s = read(); if (s) save({ ...s, user });
    return user;
  }

  // الأدمن: الباك اند بيدّي كود لمرة واحدة، ولوحة الأدمن (موقع تاني) بتبدّله بتوكنز خاصة بيها
  async function goAdmin() {
    const { code, adminUrl } = await request('POST', '/auth/admin-handoff', {});
    location.href = `${adminUrl}/#code=${encodeURIComponent(code)}`;
  }
  // بعد أي تسجيل دخول: أدمن -> لوحة الأدمن، بيانات ناقصة -> صفحة البيانات الإجبارية، غير كده -> الصفحة المطلوبة
  async function afterLogin(d, next) {
    if (d.user?.role === 1) {
      try { return await goAdmin(); } catch { /* لو لوحة الأدمن مش متاحة يكمّل عادي */ }
    }
    if (d.profile && !d.profile.complete) { location.href = 'onboarding.html?next=' + encodeURIComponent(next); return; }
    const s = read(); if (s) save({ ...s, profileComplete: true });
    location.href = next;
  }
  const markProfileComplete = () => { const s = read(); if (s) save({ ...s, profileComplete: true }); };

  window.ArriveAuth = { getSession, logout, loadProfile, goAdmin, markProfileComplete, isAdmin: () => getSession()?.role === 1 };
  window.ArriveAPI = api;

  // signed in: the dashboard is the user's home. The landing page (index.html) is only for visitors: a signed-in user
  // who opens it in any way is sent to the dashboard, so the landing page is seen again only after signing out.
  if (read() && /(^|\/)(index\.html)?$/.test(location.pathname)) location.replace('dashboard.html');
  // the logo and "Home" (header and footer) open the dashboard; links to landing page sections (About, Features) are hidden
  const homeToDashboard = () => {
    if (!read()) return;
    document.querySelectorAll('a[href="index.html"]').forEach(a => a.setAttribute('href', 'dashboard.html'));
    document.querySelectorAll('a[href^="index.html#"]').forEach(a => { (a.parentElement.tagName === 'LI' ? a.parentElement : a).style.display = 'none'; });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', homeToDashboard); else homeToDashboard();

  // ---------- page guards (pages that need an account) ----------
  const page = document.documentElement.dataset.page;
  const PRIVATE = ['dashboard', 'checkout', 'rail', 'tickets', 'wallet', 'station', 'onboarding', 'profile'];
  if (PRIVATE.includes(page)) {
    if (!read()) { goSignIn(); return; }
    // البيانات الإجبارية: أي صفحة خاصة بتودّي الراكب لصفحة البيانات لحد ما يكمّلها (مرة واحدة)
    if (!['onboarding', 'station'].includes(page) && !read().profileComplete && read().user?.role !== 1) {
      request('GET', '/user/profile-status').then(st => {
        if (st.complete) markProfileComplete();
        else location.replace('onboarding.html?next=' + encodeURIComponent((location.pathname.split('/').pop() || 'dashboard.html') + location.search));
      }).catch(() => {});
    }
    loadProfile().then(u => {
      if (page === 'station' && u?.role !== 1) { alert('Only station staff (admin accounts) can open the gate page.'); location.replace('dashboard.html'); return; }
      document.dispatchEvent(new CustomEvent('arrive:profile', { detail: u }));
    }).catch(() => {});
    return;
  }

  // ---------- sign in / sign up / reset forms ----------
  const boot = () => {
    const signupForm = document.getElementById('signupForm'), signinForm = document.getElementById('signinForm');
    const forgotForm = document.getElementById('forgotForm'), codeForm = document.getElementById('codeForm'), newPasswordForm = document.getElementById('newPasswordForm');
    const resetFlow = forgotForm || codeForm || newPasswordForm;
    if (!signupForm && !signinForm && !resetFlow) return;
    const params = new URLSearchParams(location.search);
    const next = params.get('next');
    const safeNext = next && /^[\w-]+\.html([?#].*)?$/.test(next) ? next : 'dashboard.html';
    if (read() && !resetFlow) { location.replace(safeNext); return; }

    const $ = (s, r = document) => r.querySelector(s);
    const alertBox = $('#alert');
    const banner = (type, msg) => { alertBox.className = 'alert ' + type; alertBox.textContent = msg; alertBox.hidden = false; };
    const clearBanner = () => { alertBox.hidden = true; };
    function fieldError(form, name, msg) {
      const input = form.elements[name]; if (!input) return;
      const box = input.closest('.field');
      box.classList.toggle('err', !!msg); $('.msg', box).textContent = msg || '';
      input.setAttribute('aria-invalid', msg ? 'true' : 'false');
    }
    const clearErrors = form => [...form.elements].forEach(el => el.name && el.closest('.field') && fieldError(form, el.name, ''));
    const showErrors = (form, errs) => Object.entries(errs).forEach(([k, m]) => fieldError(form, k, m));
    const busy = (form, on) => { const b = $('button[type=submit]', form); b.disabled = on; b.classList.toggle('loading', on); };
    const passwordError = password => {
      if (!password) return 'Password is required.';
      if (!Object.values(RULES).every(r => r(password))) return 'Use 8+ characters with upper, lower, a number and a special character.';
      if (password.length > 128) return 'Password is too long (128 characters maximum).';
      return '';
    };
    const ruleList = form => {
      const pw = form.elements.password, rules = document.querySelectorAll('#rules li');
      pw?.addEventListener('input', () => rules.forEach(li => li.classList.toggle('ok', RULES[li.dataset.rule](pw.value))));
    };
    document.querySelectorAll('.eye').forEach(btn => btn.addEventListener('click', () => {
      const input = btn.parentElement.querySelector('input'), show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      btn.querySelector('i')?.classList.replace(show ? 'fa-eye' : 'fa-eye-slash', show ? 'fa-eye-slash' : 'fa-eye');
    }));

    // ---------- GOOGLE (sign in and sign up are the same button) ----------
    // Google Identity Services gives an ID token; the backend checks it (WEB_CLIENT_ID) and logs in or creates the account.
    const googleBlock = document.getElementById('googleBlock');
    if (googleBlock) setupGoogle();
    async function setupGoogle() {
      let cfg;
      try { cfg = await request('GET', '/auth/config', undefined, { auth: false }); } catch { return; }
      if (!cfg?.googleClientId) return;
      try {
        await new Promise((resolve, reject) => {
          if (window.google?.accounts?.id) return resolve();
          const sc = document.createElement('script');
          sc.src = 'https://accounts.google.com/gsi/client'; sc.async = true; sc.onload = resolve; sc.onerror = reject;
          document.head.append(sc);
        });
      } catch { return; }
      // زرار خاص بالموقع (مش الزرار الرسمي): مابيعرضش اسم أو صورة حساب جوجل اللي في المتصفح.
      // بيفتح نافذة جوجل لاختيار الحساب، وبيبعت للباك اند access token بيتأكد منه عند جوجل.
      const finish = async (payload) => {
        clearBanner();
        banner('info', 'Signing in with Google…');
        try {
          const d = await request('POST', '/auth/signup-with-gmail', payload, { auth: false });
          const remember = signinForm ? signinForm.elements.remember.checked : true;
          save({ access: d.access_token, refresh: d.refresh_token, user: userView(d.user) }, remember);
          banner('success', 'Signed in! Taking you to your dashboard…');
          await afterLogin(d, safeNext);
        } catch (ex) {
          if (ex.details?.code === 'admin_panel_required' && ex.details.adminUrl) { location.href = ex.details.adminUrl; return; }
          if (ex.status === 409) banner('error', 'This email already has a password account. Sign in with your email and password.');
          else if (ex.status === 403) banner('error', 'Your account is deactivated. Please contact support.');
          else banner('error', ex.message || 'Google sign-in is not available right now.');
        }
      };
      const tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: cfg.googleClientId,
        scope: 'openid email profile',
        prompt: 'select_account',
        callback: (r) => { if (r?.access_token) finish({ accessToken: r.access_token }); else if (r?.error) banner('error', 'Google sign-in is not available right now.'); },
        error_callback: (e) => { if (e?.type !== 'popup_closed') banner('error', 'Google sign-in is not available right now.'); },
      });
      const box = document.getElementById('googleBtn');
      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'gbtn';
      btn.innerHTML = '<svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg><span>Continue with Google</span>';
      btn.addEventListener('click', () => tokenClient.requestAccessToken());
      box.replaceChildren(btn);
      googleBlock.hidden = false;
    }

    // ---------- SIGN UP ----------
    if (signupForm) {
      ruleList(signupForm);
      signupForm.addEventListener('submit', async e => {
        e.preventDefault(); clearBanner(); clearErrors(signupForm);
        const fullName = signupForm.elements.fullName.value.trim().replace(/\s+/g, ' ');
        const email = signupForm.elements.email.value.trim().toLowerCase();
        const phone = (signupForm.elements.phone?.value || '').replace(/[\s-]/g, '');
        const password = signupForm.elements.password.value, confirm = signupForm.elements.confirmPassword.value;
        const err = {};
        if (!fullName) err.fullName = 'Full name is required.';
        else if (!NAME_RE.test(fullName)) err.fullName = 'Enter a valid name (letters and spaces).';
        if (!email) err.email = 'Email address is required.';
        else if (!EMAIL_RE.test(email) || email.length > 254) err.email = 'Enter a valid email address.';
        if (phone && !/^\+?\d{8,15}$/.test(phone)) err.phone = 'Enter a valid phone number, for example 01012345678.';
        const pe = passwordError(password); if (pe) err.password = pe;
        if (!confirm) err.confirmPassword = 'Please confirm your password.';
        else if (password !== confirm) err.confirmPassword = 'Passwords do not match.';
        if (Object.keys(err).length) { showErrors(signupForm, err); return banner('error', 'Please fix the highlighted fields.'); }

        busy(signupForm, true);
        try {
          await request('POST', '/auth/signup', { username: fullName, email, password, ...(phone && { phone }) }, { auth: false });
          banner('success', 'Account created successfully! Redirecting you to sign in…');
          signupForm.querySelectorAll('input,button').forEach(el => el.disabled = true);
          setTimeout(() => { location.href = 'signin.html?registered=1' + (next ? '&next=' + encodeURIComponent(next) : ''); }, 1500);
        } catch (ex) {
          if (ex.status === 409) { fieldError(signupForm, 'email', 'Email already registered.'); banner('error', 'This email is already registered. Please sign in.'); }
          else banner('error', ex.message || 'Could not create your account.');
          busy(signupForm, false);
        }
      });
    }

    // ---------- SIGN IN ----------
    if (signinForm) {
      if (params.has('registered')) banner('success', 'Account created successfully. Please sign in.');
      else if (params.has('reset')) banner('success', 'Your password was changed. Sign in with the new password.');
      else if (next) banner('info', 'Please sign in to continue.');
      $('#forgot').addEventListener('click', e => {
        e.preventDefault();
        const email = signinForm.elements.email.value.trim().toLowerCase();
        location.href = 'forgot.html' + (EMAIL_RE.test(email) ? '?email=' + encodeURIComponent(email) : '');
      });

      // accounts that signed in on this device: tap one to fill the email, then only the password is needed
      const accounts = savedAccounts(), emailInput = signinForm.elements.email;
      if (accounts.length) {
        const ar = (document.documentElement.lang || '').startsWith('ar');
        const box = document.createElement('div'); box.className = 'saved-accounts';
        const title = document.createElement('p'); title.className = 'saved-title';
        title.textContent = ar ? 'حسابات دخلت بيها على الجهاز ده' : 'Accounts on this device';
        box.append(title);
        const pick = (email, focus) => {
          emailInput.value = email;
          box.querySelectorAll('.acct').forEach(r => r.classList.toggle('on', r.dataset.email === email));
          if (focus) signinForm.elements.password.focus();
        };
        accounts.forEach(a => {
          const row = document.createElement('div'); row.className = 'acct'; row.dataset.email = a.email;
          const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'acct-pick';
          const av = document.createElement('span'); av.className = 'acct-av'; av.textContent = (a.name || a.email).charAt(0).toUpperCase();
          if (/^(data:image\/(jpeg|png|webp);base64,|https:\/\/)/.test(a.photo || '')) { const im = new Image(); im.alt = ''; im.referrerPolicy = 'no-referrer'; im.src = a.photo; av.replaceChildren(im); }
          const txt = document.createElement('span'); txt.className = 'acct-txt';
          if (a.name) { const b = document.createElement('b'); b.textContent = a.name; txt.append(b); }
          const small = document.createElement('small'); small.textContent = a.email; txt.append(small);
          btn.append(av, txt);
          btn.addEventListener('click', () => pick(a.email, true));
          const x = document.createElement('button'); x.type = 'button'; x.className = 'acct-x'; x.textContent = '×';
          x.title = x.ariaLabel = (ar ? 'إزالة ' : 'Remove ') + a.email;
          x.addEventListener('click', () => {
            forgetAccount(a.email); row.remove();
            if (emailInput.value === a.email) emailInput.value = '';
            if (!box.querySelector('.acct')) box.remove();
          });
          row.append(btn, x); box.append(row);
        });
        signinForm.before(box);
        if (!emailInput.value) pick(accounts[0].email, false);
      }

      signinForm.addEventListener('submit', async e => {
        e.preventDefault(); clearBanner(); clearErrors(signinForm);
        const email = signinForm.elements.email.value.trim().toLowerCase(), password = signinForm.elements.password.value;
        const err = {};
        if (!email) err.email = 'Email address is required.';
        else if (!EMAIL_RE.test(email)) err.email = 'Enter a valid email address.';
        if (!password) err.password = 'Password is required.';
        if (Object.keys(err).length) { showErrors(signinForm, err); return banner('error', 'Please fill in all fields correctly.'); }

        busy(signinForm, true);
        try {
          const d = await request('POST', '/auth/login', { email, password }, { auth: false });
          save({ access: d.access_token, refresh: d.refresh_token, user: userView(d.user) }, signinForm.elements.remember.checked);
          banner('success', 'Signed in! Taking you to your dashboard…');
          await afterLogin(d, safeNext);
        } catch (ex) {
          const left = ex.details?.attemptsLeft;
          if (ex.details?.code === 'admin_panel_required' && ex.details.adminUrl) { banner('info', 'Admin accounts sign in from the admin panel. Opening it…'); location.href = ex.details.adminUrl; return; }
          if (ex.status === 401) { fieldError(signinForm, 'password', ' '); banner('error', 'Incorrect email or password.' + (left ? ` ${left} attempt(s) left before the account is locked for 15 minutes.` : ' Please try again.')); }
          else if (ex.status === 429 && ex.details?.code === 'account_locked') banner('error', `Too many wrong passwords. Your account is locked; try again in ${Math.max(1, Math.ceil((ex.details.retryAfter || 900) / 60))} minute(s), or reset your password.`);
          else if (ex.status === 429) banner('error', 'Too many attempts. Please wait a minute and try again.');
          else banner('error', ex.message || 'Something went wrong. Please try again.');
          busy(signinForm, false);
        }
      });
    }

    // ---------- FORGOT PASSWORD: 3 pages (email -> 6-digit code from the email -> new password) ----------
    const RESET_KEY = 'arrive_reset';
    const resetState = () => { try { return JSON.parse(sessionStorage.getItem(RESET_KEY)) || {}; } catch { return {}; } };
    const setResetState = v => sessionStorage.setItem(RESET_KEY, JSON.stringify({ ...resetState(), ...v }));
    const toLatin = v => String(v || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\D/g, '');
    const sendResetCode = async email => (await request('POST', '/auth/forgot-password', { email }, { auth: false }))?.resendAfterSeconds ?? 60;

    // 1) email
    if (forgotForm) {
      const pre = params.get('email') || resetState().email;
      if (pre) forgotForm.elements.email.value = pre;
      forgotForm.addEventListener('submit', async e => {
        e.preventDefault(); clearBanner(); clearErrors(forgotForm);
        const email = forgotForm.elements.email.value.trim().toLowerCase();
        if (!EMAIL_RE.test(email)) return fieldError(forgotForm, 'email', email ? 'Enter a valid email address.' : 'Email address is required.');
        busy(forgotForm, true);
        try {
          const wait = await sendResetCode(email);
          sessionStorage.setItem(RESET_KEY, JSON.stringify({ email, sentAt: Date.now(), wait }));
          location.href = 'verify-code.html';
        } catch (ex) { banner('error', ex.status === 429 ? 'Too many attempts. Please wait a minute and try again.' : ex.message); busy(forgotForm, false); }
      });
    }

    // 2) the 6-digit code
    if (codeForm) {
      const st = resetState();
      if (!EMAIL_RE.test(st.email || '')) { location.replace('forgot.html'); return; }
      const boxes = [...document.querySelectorAll('#otp input')], otpMsg = document.getElementById('otpMsg'), resendBtn = document.getElementById('resendBtn');
      const [u, d] = st.email.split('@');
      document.getElementById('maskedEmail').textContent = `${u.slice(0, 2)}${'•'.repeat(Math.max(1, u.length - 2))}@${d}`;
      const setOtpMsg = (msg, err = true) => { otpMsg.textContent = msg || ''; otpMsg.className = 'otp-msg' + (err && msg ? ' err' : ''); boxes.forEach(b => b.classList.toggle('bad', !!msg && err)); };
      let timer;
      const countdown = secs => {
        clearInterval(timer); let left = Math.max(0, Math.round(secs));
        const paint = () => { resendBtn.disabled = left > 0; resendBtn.textContent = left > 0 ? `Resend code (${left}s)` : 'Resend code'; };
        paint(); timer = setInterval(() => { left--; paint(); if (left <= 0) clearInterval(timer); }, 1000);
      };
      countdown((st.wait ?? 60) - (Date.now() - (st.sentAt ?? 0)) / 1000);

      boxes.forEach((b, i) => {
        b.addEventListener('input', () => {
          const v = toLatin(b.value);
          if (v.length > 1) { v.slice(0, 6 - i).split('').forEach((x, k) => { boxes[i + k].value = x; }); boxes[Math.min(5, i + v.length - 1)].focus(); }
          else { b.value = v; if (v && i < 5) boxes[i + 1].focus(); }
          b.classList.toggle('filled', !!b.value);
          setOtpMsg('');
          if (boxes.every(x => x.value)) codeForm.requestSubmit();
        });
        b.addEventListener('keydown', e => {
          if (e.key === 'Backspace' && !b.value && i > 0) { boxes[i - 1].focus(); boxes[i - 1].value = ''; boxes[i - 1].classList.remove('filled'); e.preventDefault(); }
          if (e.key === 'ArrowLeft' && i > 0) boxes[i - 1].focus();
          if (e.key === 'ArrowRight' && i < 5) boxes[i + 1].focus();
        });
        b.addEventListener('paste', e => {
          const v = toLatin(e.clipboardData.getData('text')).slice(0, 6);
          if (!v) return;
          e.preventDefault(); v.split('').forEach((x, k) => { if (boxes[k]) { boxes[k].value = x; boxes[k].classList.add('filled'); } });
          boxes[Math.min(5, v.length - 1)].focus();
          if (v.length === 6) codeForm.requestSubmit();
        });
        b.addEventListener('focus', () => b.select());
      });
      boxes[0].focus();

      codeForm.addEventListener('submit', async e => {
        e.preventDefault(); clearBanner();
        const code = boxes.map(b => b.value).join('');
        if (code.length !== 6) return setOtpMsg('Enter the 6-digit code from the email');
        const btn = document.getElementById('verifyBtn'); btn.disabled = true; btn.classList.add('loading');
        try {
          await request('POST', '/auth/verify-reset-code', { email: st.email, code }, { auth: false });
          boxes.forEach(b => b.classList.add('ok'));
          setResetState({ code, verifiedAt: Date.now() });
          setTimeout(() => { location.href = 'new-password.html'; }, 450);
        } catch (ex) {
          const c = ex.details?.code;
          if (c === 'wrong_code') { setOtpMsg(`Wrong code. ${ex.details.attemptsLeft} attempts left`); codeForm.classList.remove('shake'); void codeForm.offsetWidth; codeForm.classList.add('shake'); boxes.forEach(b => { b.value = ''; b.classList.remove('filled'); }); boxes[0].focus(); }
          else if (c === 'too_many_attempts') { setOtpMsg('Too many wrong codes. Request a new code'); countdown(0); }
          else if (c === 'code_expired') { setOtpMsg('This code has expired. Request a new code'); countdown(0); }
          else setOtpMsg(ex.status === 429 ? 'Too many attempts. Please wait a minute and try again.' : ex.message);
        } finally { btn.disabled = false; btn.classList.remove('loading'); }
      });

      resendBtn.addEventListener('click', async () => {
        resendBtn.disabled = true;
        try {
          const wait = await sendResetCode(st.email);
          setResetState({ sentAt: Date.now(), wait });
          boxes.forEach(b => { b.value = ''; b.classList.remove('filled', 'bad', 'ok'); }); setOtpMsg(''); boxes[0].focus();
          countdown(wait); banner('success', 'A new code was sent. Check your email.');
        } catch (ex) { banner('error', ex.message); resendBtn.disabled = false; }
      });
    }

    // 3) new password
    if (newPasswordForm) {
      const st = resetState();
      if (!st.email || !st.code || Date.now() - (st.verifiedAt || 0) > 14 * 60000) { location.replace(st.email ? 'verify-code.html' : 'forgot.html'); return; }
      ruleList(newPasswordForm);
      newPasswordForm.addEventListener('submit', async e => {
        e.preventDefault(); clearBanner(); clearErrors(newPasswordForm);
        const password = newPasswordForm.elements.password.value, confirm = newPasswordForm.elements.confirmPassword.value;
        const err = {}; const pe = passwordError(password); if (pe) err.password = pe;
        if (!confirm) err.confirmPassword = 'Please confirm your password.';
        else if (password !== confirm) err.confirmPassword = 'Passwords do not match.';
        if (Object.keys(err).length) { showErrors(newPasswordForm, err); return banner('error', 'Please fix the highlighted fields.'); }
        busy(newPasswordForm, true);
        try {
          await request('POST', '/auth/reset-password', { email: st.email, code: st.code, password }, { auth: false });
          sessionStorage.removeItem(RESET_KEY); clear();
          location.href = 'signin.html?reset=1';
        } catch (ex) {
          if (['wrong_code', 'too_many_attempts', 'code_expired'].includes(ex.details?.code)) {
            setResetState({ code: null, verifiedAt: 0 });
            banner('error', 'This code has expired. Request a new code');
            setTimeout(() => location.replace('verify-code.html'), 1600);
          } else banner('error', ex.message || 'Could not reset the password.');
          busy(newPasswordForm, false);
        }
      });
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
