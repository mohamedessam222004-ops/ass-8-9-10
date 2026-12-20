// ARRIVE Admin – separate site for the admin API (admin-api, default http://localhost:4000).
// Sign in with an admin account, or come from the main site: it sends a one-time code in the URL (#code=...).
// Screens: overview (users, active users, trips, revenue), customers (search, details, block), trips, payments.
(() => {
  // على السيرفر: admin.example.com -> API على admin-api.example.com والموقع الأساسي على example.com
  const HOST = location.hostname, LOCAL = !HOST || /^(localhost|127\.|\d+\.\d+\.\d+\.\d+$)/.test(HOST);
  const BASE = HOST.replace(/^admin\./, '');
  const API = (localStorage.getItem('arrive_admin_api') || (LOCAL ? `http://${HOST || 'localhost'}:4000` : `${location.protocol}//admin-api.${BASE}`)).replace(/\/+$/, '');
  const MAIN_SITE = (localStorage.getItem('arrive_main_site') || (LOCAL ? `http://${HOST || 'localhost'}:5500` : `${location.protocol}//${BASE}`)).replace(/\/+$/, '');
  const SESSION_KEY = 'arrive_admin_session';
  const lang = document.documentElement.lang === 'ar' ? 'ar' : 'en';
  const LOCALE = lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';

  // ---------------------------------------------------------------- texts
  const T = {
    en: {
      admin_panel: 'ADMIN PANEL', login_title: 'Admin sign in', login_sub: 'Only admin accounts can open this panel.', email: 'Email', password: 'Password', sign_in: 'Sign in', sign_out: 'Sign out',
      nav_overview: 'Overview', nav_customers: 'Customers', nav_trips: 'Trips', nav_payments: 'Payments',
      not_admin: 'This account does not have admin access.', wrong: 'Incorrect email or password.', server: `Can't reach the admin server (${API}). Make sure "npm run admin:start" is running.`,
      handoff: 'Opening the admin panel…', handoff_failed: 'The sign-in link expired. Please sign in.',
      mfa_title: 'Verification code', mfa_help: 'Open the authenticator app on your phone and type the 6-digit code for ARRIVE Admin.',
      mfa_setup_help: 'First time: install Google Authenticator (or Microsoft Authenticator) on your phone, tap +, and scan this code. Then type the 6-digit code it shows.',
      mfa_manual: 'Can\'t scan? Enter this key in the app:', mfa_code: '6-digit code', mfa_verify: 'Verify', mfa_back: 'Back',
      mfa_wrong: 'Wrong code. {n} attempt(s) left before the account is locked.', mfa_expired: 'This step expired. Enter your password again.',
      mfa_reused: 'This code was already used. Wait for the next code.', locked: 'Too many wrong attempts. The account is locked; try again in {n} minute(s).',
      wrong_left: 'Incorrect email or password. {n} attempt(s) left before the account is locked for 15 minutes.',
      last_days: 'Last {n} days', customers: 'Customers', active_today: 'Active today', active_7: 'Active (7 days)', active_30: 'Active (30 days)', new_customers: 'New customers', verified: 'Verified (national ID)', blocked: 'Blocked',
      completed_trips: 'Completed trips', upcoming_trips: 'Upcoming trips', cancelled: 'Cancelled', revenue: 'Revenue', net_revenue: 'Net revenue', refunds: 'Refunds', topups: 'Wallet top-ups', avg_rating: 'Average rating', open_flags: 'Open fraud flags',
      daily: 'Daily revenue and bookings', bookings: 'Bookings', top_routes: 'Top routes', route: 'Route', trips_col: 'Trips', amount: 'Amount', no_data: 'No data yet',
      using_app: 'Using the app', in_range: 'in the selected period',
      search_customers: 'Search name, email or last 4 of national ID…', all: 'All', active: 'Active', sort_recent: 'Newest', sort_active: 'Last active', sort_spent: 'Top spenders', sort_bookings: 'Most trips', sort_name: 'Name',
      verified_any: 'Any verification', verified_yes: 'Verified', verified_no: 'Not verified',
      col_customer: 'Customer', col_verified: 'ID', col_trips: 'Trips', col_spent: 'Spent', col_points: 'Points', col_balance: 'Wallet', col_last: 'Last active', col_status: 'Status', col_actions: '',
      view: 'View', block: 'Block', unblock: 'Unblock', confirm_block: 'Block {name}? They will be signed out and cannot sign in until unblocked.', confirm_unblock: 'Unblock {name}?',
      blocked_ok: '{name} is blocked.', unblocked_ok: '{name} is active again.', never: 'Never', of: 'of', prev: 'Previous', next: 'Next', showing: '{from}–{to} of {total}',
      profile: 'Profile', name: 'Name', age: 'Age', dob: 'Date of birth', nid: 'National ID', joined: 'Joined', sign_in_with: 'Sign-in', sessions: 'Active sessions', wallet: 'Wallet', points: 'Reward points', rewards: 'Rewards earned',
      recent_trips: 'Recent trips', recent_payments: 'Recent payments', fraud: 'Fraud flags', none: 'None', incomplete: 'Profile incomplete', complete: 'Profile complete', years: '{n} years',
      tab_completed: 'Completed', tab_confirmed: 'Upcoming', tab_cancelled: 'Cancelled', tab_all: 'All', search_trips: 'Search customer name or email…', from: 'From', to: 'To',
      col_date: 'Date', col_route: 'Route', col_amount: 'Amount', col_payment: 'Payment', col_done: 'Completed at',
      search_payments: 'Search customer, card or reference…', any_status: 'Any status', any_source: 'Any source', src_wallet: 'Wallet', src_method: 'Card / mobile wallet',
      st_approved: 'Approved', st_rejected: 'Rejected', st_pending: 'Pending', st_refunded: 'Refunded', st_completed: 'Completed', st_confirmed: 'Upcoming', st_cancelled: 'Cancelled', st_expired: 'Expired',
      col_method: 'Method', col_attempts: 'Attempts', col_reason: 'Reason', count: '{n} payments', google: 'Google', email_pw: 'Email',
    },
    ar: {
      admin_panel: 'لوحة الإدارة', login_title: 'دخول الأدمن', login_sub: 'اللوحة دي لحسابات الأدمن بس.', email: 'البريد الإلكتروني', password: 'كلمة المرور', sign_in: 'تسجيل الدخول', sign_out: 'تسجيل الخروج',
      nav_overview: 'نظرة عامة', nav_customers: 'العملاء', nav_trips: 'الرحلات', nav_payments: 'المدفوعات',
      not_admin: 'الحساب ده مش أدمن.', wrong: 'البريد أو كلمة المرور غلط.', server: `مش قادرين نوصل لسيرفر الأدمن (${API}). اتأكد إن "npm run admin:start" شغال.`,
      handoff: 'بنفتح لوحة الأدمن…', handoff_failed: 'لينك الدخول انتهى. سجّل دخولك.',
      mfa_title: 'كود التحقق', mfa_help: 'افتح تطبيق Authenticator على موبايلك واكتب الكود (6 أرقام) بتاع ARRIVE Admin.',
      mfa_setup_help: 'أول مرة: نزّل Google Authenticator (أو Microsoft Authenticator) على موبايلك، دوس +، وامسح الكود ده. بعدين اكتب الـ 6 أرقام اللي بتظهر.',
      mfa_manual: 'مش عارف تمسح؟ اكتب المفتاح ده في التطبيق:', mfa_code: 'الكود (6 أرقام)', mfa_verify: 'تأكيد', mfa_back: 'رجوع',
      mfa_wrong: 'الكود غلط. فاضل {n} محاولة قبل ما الحساب يتقفل.', mfa_expired: 'الخطوة دي انتهت. اكتب الباسورد تاني.',
      mfa_reused: 'الكود ده اتستخدم قبل كده. استنى الكود اللي بعده.', locked: 'محاولات غلط كتير. الحساب اتقفل؛ جرّب تاني بعد {n} دقيقة.',
      wrong_left: 'البريد أو كلمة المرور غلط. فاضل {n} محاولة قبل ما الحساب يتقفل 15 دقيقة.',
      last_days: 'آخر {n} يوم', customers: 'العملاء', active_today: 'نشطين النهارده', active_7: 'نشطين (7 أيام)', active_30: 'نشطين (30 يوم)', new_customers: 'عملاء جداد', verified: 'متوثّقين (رقم قومي)', blocked: 'متبلكين',
      completed_trips: 'رحلات خلصت', upcoming_trips: 'رحلات جاية', cancelled: 'ملغية', revenue: 'الإيراد', net_revenue: 'صافي الإيراد', refunds: 'المرتجعات', topups: 'شحن المحافظ', avg_rating: 'متوسط التقييم', open_flags: 'علامات تلاعب مفتوحة',
      daily: 'الإيراد والحجوزات يومياً', bookings: 'الحجوزات', top_routes: 'أكتر الخطوط استخداماً', route: 'الخط', trips_col: 'الرحلات', amount: 'المبلغ', no_data: 'مفيش بيانات لسه',
      using_app: 'بيستخدموا التطبيق', in_range: 'في الفترة المختارة',
      search_customers: 'دوّر بالاسم أو الإيميل أو آخر 4 أرقام من الرقم القومي…', all: 'الكل', active: 'نشط', sort_recent: 'الأحدث', sort_active: 'آخر نشاط', sort_spent: 'الأكتر صرفاً', sort_bookings: 'الأكتر رحلات', sort_name: 'الاسم',
      verified_any: 'أي حالة توثيق', verified_yes: 'متوثّق', verified_no: 'مش متوثّق',
      col_customer: 'العميل', col_verified: 'الهوية', col_trips: 'الرحلات', col_spent: 'المدفوع', col_points: 'النقاط', col_balance: 'المحفظة', col_last: 'آخر نشاط', col_status: 'الحالة', col_actions: '',
      view: 'عرض', block: 'بلوك', unblock: 'فك البلوك', confirm_block: 'تعمل بلوك لـ {name}؟ هيتطرد من التطبيق ومش هيقدر يدخل لحد ما تفك البلوك.', confirm_unblock: 'تفك البلوك عن {name}؟',
      blocked_ok: '{name} اتعمله بلوك.', unblocked_ok: '{name} رجع نشط.', never: 'أبداً', of: 'من', prev: 'السابق', next: 'التالي', showing: '{from}–{to} من {total}',
      profile: 'البيانات', name: 'الاسم', age: 'السن', dob: 'تاريخ الميلاد', nid: 'الرقم القومي', joined: 'تاريخ التسجيل', sign_in_with: 'طريقة الدخول', sessions: 'جلسات نشطة', wallet: 'المحفظة', points: 'نقاط المكافأة', rewards: 'مكافآت اتصرفت',
      recent_trips: 'آخر الرحلات', recent_payments: 'آخر المدفوعات', fraud: 'علامات التلاعب', none: 'مفيش', incomplete: 'البيانات ناقصة', complete: 'البيانات كاملة', years: '{n} سنة',
      tab_completed: 'خلصت', tab_confirmed: 'جاية', tab_cancelled: 'ملغية', tab_all: 'الكل', search_trips: 'دوّر باسم العميل أو الإيميل…', from: 'من', to: 'إلى',
      col_date: 'التاريخ', col_route: 'الطريق', col_amount: 'المبلغ', col_payment: 'الدفع', col_done: 'خلصت في',
      search_payments: 'دوّر بالعميل أو الكارت أو المرجع…', any_status: 'أي حالة', any_source: 'أي مصدر', src_wallet: 'المحفظة', src_method: 'كارت / محفظة موبايل',
      st_approved: 'مقبول', st_rejected: 'مرفوض', st_pending: 'معلّق', st_refunded: 'مسترجع', st_completed: 'خلصت', st_confirmed: 'جاية', st_cancelled: 'ملغية', st_expired: 'منتهية',
      col_method: 'الوسيلة', col_attempts: 'المحاولات', col_reason: 'السبب', count: '{n} عملية', google: 'جوجل', email_pw: 'إيميل',
    },
  };
  const t = (k, vars = {}) => (T[lang][k] ?? T.en[k] ?? k).replace(/\{(\w+)\}/g, (m, v) => vars[v] ?? m);

  // ---------------------------------------------------------------- helpers
  const $ = (s, r = document) => r.querySelector(s);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = n => lang === 'ar' ? `${Number(n || 0).toLocaleString(LOCALE, { maximumFractionDigits: 2 })} ج.م` : `EGP ${Number(n || 0).toLocaleString(LOCALE, { maximumFractionDigits: 2 })}`;
  const numf = n => Number(n || 0).toLocaleString(LOCALE);
  const dt = d => d ? new Date(d).toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short' }) : '–';
  const day = d => d ? new Date(d).toLocaleDateString(LOCALE, { dateStyle: 'medium' }) : '–';
  const ago = d => {
    if (!d) return t('never');
    const s = (Date.now() - new Date(d)) / 1000;
    const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
    if (s < 3600) return rtf.format(-Math.max(1, Math.round(s / 60)), 'minute');
    if (s < 86400) return rtf.format(-Math.round(s / 3600), 'hour');
    return rtf.format(-Math.round(s / 86400), 'day');
  };
  const toast = msg => { const el = $('#toast'); el.textContent = msg; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 2600); };
  const STATUS_BADGE = { approved: 'b-green', completed: 'b-green', rejected: 'b-red', cancelled: 'b-red', refunded: 'b-orange', pending: 'b-gray', confirmed: 'b-blue', expired: 'b-gray' };
  const badge = s => `<span class="badge ${STATUS_BADGE[s] || 'b-gray'}">${esc(t('st_' + s))}</span>`;
  const debounce = (fn, ms) => { let x; return (...a) => { clearTimeout(x); x = setTimeout(() => fn(...a), ms); }; };

  // ---------------------------------------------------------------- session + API
  const read = () => { try { return JSON.parse(sessionStorage.getItem(SESSION_KEY)); } catch { return null; } };
  const save = s => sessionStorage.setItem(SESSION_KEY, JSON.stringify(s));
  const clear = () => sessionStorage.removeItem(SESSION_KEY);
  class ApiError extends Error { constructor(status, msg, details) { super(msg); this.status = status; this.details = details || {}; } }
  let refreshing = null;
  const refresh = () => refreshing ??= (async () => {
    const s = read(); if (!s) throw new ApiError(401, 'signed out');
    const r = await fetch(API + '/auth/refresh-token', { method: 'POST', headers: { authorization: 'Bearer ' + s.refresh } });
    const j = await r.json().catch(() => null);
    if (!r.ok) { clear(); throw new ApiError(401, j?.error_message || 'signed out'); }
    save({ ...s, access: j.data.access_token, refresh: j.data.refresh_token });
  })().finally(() => { refreshing = null; });
  async function req(method, path, body, { auth = true, retry = true } = {}) {
    const s = auth ? read() : null;
    let r;
    try {
      r = await fetch(API + path, { method, headers: { ...(body && { 'content-type': 'application/json' }), ...(s && { authorization: 'Bearer ' + s.access }) }, body: body && JSON.stringify(body) });
    } catch { throw new ApiError(0, t('server')); }
    if (r.status === 401 && auth && retry) {
      try { await refresh(); } catch (e) { showLogin(); throw e; }
      return req(method, path, body, { auth, retry: false });
    }
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new ApiError(r.status, j?.error_message || `Error ${r.status}`, j?.isses);
    return j?.data;
  }
  const get = (p) => req('GET', p);

  // ---------------------------------------------------------------- language / theme buttons
  const paintPrefs = () => document.querySelectorAll('[data-act=lang]').forEach(b => { b.textContent = lang === 'ar' ? 'EN' : 'ع'; })
    || document.querySelectorAll('[data-act=theme]').forEach(b => { b.textContent = document.documentElement.dataset.theme === 'dark' ? '☀️' : '🌙'; });
  const paintTheme = () => document.querySelectorAll('[data-act=theme]').forEach(b => { b.textContent = document.documentElement.dataset.theme === 'dark' ? '☀️' : '🌙'; });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    if (b.dataset.act === 'lang') { localStorage.setItem('arrive_admin_lang', lang === 'ar' ? 'en' : 'ar'); location.reload(); }
    if (b.dataset.act === 'theme') { const n = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = n; localStorage.setItem('arrive_admin_theme', n); paintTheme(); if (current === 'overview') render(); }
  });
  const applyTexts = () => document.querySelectorAll('[data-t]').forEach(el => { el.textContent = t(el.dataset.t); });

  // ---------------------------------------------------------------- login
  function showLogin(msg, type = 'error') {
    $('#app').hidden = true; $('#loginView').hidden = false;
    $('#loginForm').hidden = false; $('#mfaForm').hidden = true;
    const a = $('#loginAlert'); a.hidden = !msg; if (msg) { a.className = 'alert ' + type; a.textContent = msg; }
  }
  const lockedMsg = ex => t('locked', { n: Math.max(1, Math.ceil((ex.details?.retryAfter || 900) / 60)) });
  let mfaToken = null;
  // الخطوة 1: الإيميل والباسورد
  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, btn = $('#loginBtn');
    btn.disabled = true;
    try {
      const d = await req('POST', '/auth/login', { email: f.email.value.trim(), password: f.password.value }, { auth: false });
      f.password.value = '';
      // email + password signs the admin in (no verification code)
      if (d.access_token) { save({ access: d.access_token, refresh: d.refresh_token, user: d.user }); f.reset(); startApp(); return; }
      mfaToken = d.mfaToken;
      $('#loginForm').hidden = true; $('#mfaForm').hidden = false; $('#mfaAlert').hidden = true;
      $('#mfaSetup').hidden = !d.mfaSetupRequired; $('#mfaHelp').hidden = !!d.mfaSetupRequired;
      if (d.mfaSetupRequired) { $('#mfaQr').src = d.qr; $('#mfaSecret').textContent = d.secret; }
      $('#mfaForm').code.value = ''; $('#mfaForm').code.focus();
    } catch (ex) {
      showLogin(ex.status === 429 && ex.details?.code === 'account_locked' ? lockedMsg(ex)
        : ex.status === 403 ? t('not_admin')
        : ex.status === 401 ? (ex.details?.attemptsLeft ? t('wrong_left', { n: ex.details.attemptsLeft }) : t('wrong'))
        : ex.message);
    } finally { btn.disabled = false; }
  });
  // الخطوة 2: الكود من تطبيق الموبايل
  $('#mfaForm').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, btn = $('#mfaBtn'), a = $('#mfaAlert');
    btn.disabled = true;
    try {
      const d = await req('POST', '/auth/login/mfa', { mfaToken, code: f.code.value.trim() }, { auth: false });
      mfaToken = null; $('#mfaQr').removeAttribute('src'); $('#mfaSecret').textContent = '';
      save({ access: d.access_token, refresh: d.refresh_token, user: d.user });
      f.reset(); $('#loginForm').reset(); startApp();
    } catch (ex) {
      const code = ex.details?.code;
      if (code === 'mfa_expired' || (ex.status === 429 && code === 'account_locked')) return showLogin(code === 'mfa_expired' ? t('mfa_expired') : lockedMsg(ex));
      a.hidden = false; a.className = 'alert error';
      a.textContent = code === 'wrong_mfa_code' ? t('mfa_wrong', { n: ex.details.attemptsLeft }) : code === 'mfa_code_reused' ? t('mfa_reused') : ex.message;
      f.code.select();
    } finally { btn.disabled = false; }
  });
  $('#mfaBack').addEventListener('click', () => { mfaToken = null; showLogin(); });
  $('#logoutBtn').addEventListener('click', async () => { try { await req('POST', '/auth/logout', {}); } catch { } clear(); showLogin(); });

  // ---------------------------------------------------------------- app shell + routing
  const VIEWS = { overview: renderOverview, customers: renderCustomers, trips: renderTrips, payments: renderPayments };
  let current = 'overview';
  const state = { range: 30, customers: { q: '', status: '', verified: '', sort: 'recent', page: 1 }, trips: { status: 'completed', q: '', from: '', to: '', page: 1 }, payments: { status: '', source: '', q: '', from: '', to: '', page: 1 } };
  document.querySelectorAll('.nav-btn[data-view]').forEach(b => b.addEventListener('click', () => { location.hash = '#/' + b.dataset.view; }));
  window.addEventListener('hashchange', () => { const v = location.hash.replace('#/', ''); if (VIEWS[v]) { current = v; render(); } });

  function startApp() {
    const s = read();
    $('#loginView').hidden = true; $('#app').hidden = false;
    $('#adminName').textContent = [s.user?.firstName, s.user?.lastName].filter(Boolean).join(' ').replace(/_+/g, '') || s.user?.email;
    $('#adminAvatar').textContent = (s.user?.firstName || s.user?.email || 'A')[0].toUpperCase();
    const v = location.hash.replace('#/', '');
    current = VIEWS[v] ? v : 'overview';
    render();
  }
  async function render() {
    document.querySelectorAll('.nav-btn[data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === current));
    $('#viewTitle').textContent = t('nav_' + current);
    document.title = `${t('nav_' + current)} – ARRIVE Admin`;
    const view = $('#view');
    view.innerHTML = '<div class="empty"><i class="fa-solid fa-spinner fa-spin"></i></div>';
    try { await VIEWS[current](view); }
    catch (e) { if (e.status !== 401) view.innerHTML = `<div class="alert error">${esc(e.message)}</div>`; }
  }

  // ---------------------------------------------------------------- overview
  function rangeQuery(days) {
    const to = new Date(), from = new Date(Date.now() - (days - 1) * 864e5);
    return `from=${from.toISOString().slice(0, 10)}&to=${to.toISOString().slice(0, 10)}`;
  }
  async function renderOverview(view) {
    const d = await get('/api/overview?' + rangeQuery(state.range));
    const k = (icon, color, label, value, sub = '') => `<div class="kpi"><span class="ic ${color}"><i class="fa-solid ${icon}"></i></span><span>${esc(label)}</span><b>${value}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
    view.innerHTML = `
      <div class="toolbar"><div class="tabs">${[7, 30, 90].map(n => `<button class="tab ${state.range === n ? 'on' : ''}" data-range="${n}">${esc(t('last_days', { n }))}</button>`).join('')}</div></div>
      <div class="kpis">
        ${k('fa-users', 'c-blue', t('customers'), numf(d.users.customers), `+${numf(d.users.newCustomers)} ${esc(t('new_customers'))}`)}
        ${k('fa-bolt', 'c-green', t('active_today'), numf(d.users.activeToday), esc(t('using_app')))}
        ${k('fa-calendar-week', 'c-purple', t('active_7'), numf(d.users.active7d))}
        ${k('fa-calendar', 'c-navy', t('active_30'), numf(d.users.active30d))}
        ${k('fa-id-card', 'c-orange', t('verified'), numf(d.users.verified), `${numf(d.users.blocked)} ${esc(t('blocked'))}`)}
      </div>
      <div class="kpis">
        ${k('fa-flag-checkered', 'c-green', t('completed_trips'), numf(d.trips.completed), esc(t('in_range')))}
        ${k('fa-clock', 'c-blue', t('upcoming_trips'), numf(d.trips.upcoming))}
        ${k('fa-ban', 'c-red', t('cancelled'), numf(d.trips.cancelled))}
        ${k('fa-sack-dollar', 'c-green', t('revenue'), money(d.revenue.gross), `${esc(t('net_revenue'))}: ${money(d.revenue.net)}`)}
        ${k('fa-wallet', 'c-purple', t('topups'), money(d.revenue.walletTopups), `${esc(t('refunds'))}: ${money(d.revenue.refunds)}`)}
        ${k('fa-star', 'c-orange', t('avg_rating'), d.reviews.averageRating ?? '–', `${esc(t('open_flags'))}: ${numf(d.fraud.open)}`)}
      </div>
      <div class="grid2">
        <section class="panel"><h2><i class="fa-solid fa-chart-column"></i><span class="grow">${esc(t('daily'))}</span>
          <span class="legend"><span><i style="background:#6366f1"></i>${esc(t('revenue'))}</span><span><i style="background:#f5a524"></i>${esc(t('bookings'))}</span></span></h2>
          ${chart(d.daily)}</section>
        <section class="panel"><h2><i class="fa-solid fa-route"></i>${esc(t('top_routes'))}</h2>
          ${d.topRoutes.length ? `<div class="table-wrap"><table><thead><tr><th>${esc(t('route'))}</th><th>${esc(t('trips_col'))}</th><th>${esc(t('amount'))}</th></tr></thead><tbody>
          ${d.topRoutes.map(r => `<tr><td>${esc(lang === 'ar' && r.nameAr ? r.nameAr : r.name)}<span class="sub">${esc(r.transportType)}</span></td><td>${numf(r.segments)}</td><td>${money(r.revenue)}</td></tr>`).join('')}</tbody></table></div>` : `<div class="empty">${esc(t('no_data'))}</div>`}
        </section>
      </div>`;
    view.querySelectorAll('[data-range]').forEach(b => b.onclick = () => { state.range = +b.dataset.range; render(); });
  }

  // simple SVG bar chart: revenue bars + bookings line
  function chart(days) {
    if (!days.length) return `<div class="empty">${esc(t('no_data'))}</div>`;
    const W = 720, H = 240, P = { l: 46, r: 30, t: 14, b: 28 };
    const maxR = Math.max(10, ...days.map(x => x.revenue)), maxB = Math.max(2, ...days.map(x => x.bookings));
    const bw = (W - P.l - P.r) / days.length;
    const y = v => P.t + (H - P.t - P.b) * (1 - v / maxR);
    const yb = v => P.t + (H - P.t - P.b) * (1 - v / maxB);
    const grid = [0, .25, .5, .75, 1].map(f => { const v = maxR * f; return `<line class="grid" x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}"/><text x="${P.l - 6}" y="${y(v) + 4}" text-anchor="end">${Math.round(v)}</text>`; }).join('');
    const bars = days.map((x, i) => `<rect x="${P.l + i * bw + bw * .15}" y="${y(x.revenue)}" width="${bw * .7}" height="${Math.max(0, H - P.b - y(x.revenue))}" rx="3" fill="#6366f1"><title>${x.date}: ${money(x.revenue)} · ${x.bookings}</title></rect>`).join('');
    const line = days.map((x, i) => `${i ? 'L' : 'M'}${P.l + i * bw + bw / 2},${yb(x.bookings)}`).join(' ');
    const step = Math.ceil(days.length / 8);
    const labels = days.map((x, i) => i % step ? '' : `<text x="${P.l + i * bw + bw / 2}" y="${H - 8}" text-anchor="middle">${x.date.slice(5)}</text>`).join('');
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(t('daily'))}" style="direction:ltr">${grid}${bars}<path d="${line}" fill="none" stroke="#f5a524" stroke-width="2.5"/>${labels}</svg>`;
  }

  // ---------------------------------------------------------------- customers
  async function renderCustomers(view) {
    const s = state.customers;
    const q = new URLSearchParams({ page: s.page, limit: 15, sort: s.sort, ...(s.q && { q: s.q }), ...(s.status && { status: s.status }), ...(s.verified && { verified: s.verified }) });
    const d = await get('/api/customers?' + q);
    view.innerHTML = `
      <div class="toolbar">
        <input class="inp search" id="cq" placeholder="${esc(t('search_customers'))}" value="${esc(s.q)}">
        <select class="inp" id="cs"><option value="">${esc(t('all'))}</option><option value="active">${esc(t('active'))}</option><option value="blocked">${esc(t('blocked'))}</option></select>
        <select class="inp" id="cv"><option value="">${esc(t('verified_any'))}</option><option value="true">${esc(t('verified_yes'))}</option><option value="false">${esc(t('verified_no'))}</option></select>
        <select class="inp" id="co">${['recent', 'active', 'spent', 'bookings', 'name'].map(o => `<option value="${o}">${esc(t('sort_' + o))}</option>`).join('')}</select>
      </div>
      <section class="panel"><div class="table-wrap"><table>
        <thead><tr><th>${esc(t('col_customer'))}</th><th>${esc(t('col_verified'))}</th><th>${esc(t('col_trips'))}</th><th>${esc(t('col_spent'))}</th><th>${esc(t('col_points'))}</th><th>${esc(t('col_balance'))}</th><th>${esc(t('col_last'))}</th><th>${esc(t('col_status'))}</th><th></th></tr></thead>
        <tbody>${d.customers.map(c => `<tr>
          <td><b>${esc(c.name || '–')}</b><span class="sub">${esc(c.email)}${c.provider === 'google' ? ' · <i class="fa-brands fa-google"></i>' : ''}</span></td>
          <td>${c.verified ? `<span class="badge b-green"><i class="fa-solid fa-check"></i> ${esc(c.nationalId?.slice(-4) || '')}</span>` : `<span class="badge b-gray">${esc(t('verified_no'))}</span>`}</td>
          <td>${numf(c.bookings)}<span class="sub">${numf(c.completedTrips)} ✓</span></td><td>${money(c.spent)}</td><td>${numf(c.points)}</td><td>${money(c.balance)}</td>
          <td>${esc(ago(c.lastActiveAt))}</td>
          <td>${c.isActive ? `<span class="badge b-green">${esc(t('active'))}</span>` : `<span class="badge b-red">${esc(t('blocked'))}</span>`}${c.openFlags ? ` <span class="badge b-orange" title="${esc(t('open_flags'))}"><i class="fa-solid fa-triangle-exclamation"></i> ${c.openFlags}</span>` : ''}</td>
          <td style="white-space:nowrap"><button class="link-btn" data-view-c="${c.id}">${esc(t('view'))}</button> · <button class="link-btn" data-block="${c.id}" data-name="${esc(c.name || c.email)}" data-active="${c.isActive}" style="color:${c.isActive ? '#e5484d' : '#1fa971'}">${esc(c.isActive ? t('block') : t('unblock'))}</button></td>
        </tr>`).join('') || `<tr><td colspan="9" class="empty">${esc(t('no_data'))}</td></tr>`}</tbody></table></div>
        ${pager(d, p => { s.page = p; render(); })}
      </section>`;
    $('#cs').value = s.status; $('#cv').value = s.verified; $('#co').value = s.sort;
    $('#cq').addEventListener('input', debounce(e => { s.q = e.target.value.trim(); s.page = 1; render().then(() => { const i = $('#cq'); i?.focus(); i?.setSelectionRange(i.value.length, i.value.length); }); }, 350));
    $('#cs').onchange = e => { s.status = e.target.value; s.page = 1; render(); };
    $('#cv').onchange = e => { s.verified = e.target.value; s.page = 1; render(); };
    $('#co').onchange = e => { s.sort = e.target.value; s.page = 1; render(); };
    view.querySelectorAll('[data-view-c]').forEach(b => b.onclick = () => openCustomer(b.dataset.viewC));
    view.querySelectorAll('[data-block]').forEach(b => b.onclick = () => toggleBlock(b.dataset.block, b.dataset.name, b.dataset.active === 'true'));
  }

  async function toggleBlock(id, name, isActive) {
    if (!confirm(t(isActive ? 'confirm_block' : 'confirm_unblock', { name }))) return false;
    try {
      await req('PATCH', `/api/customers/${id}/block`, { blocked: isActive });
      toast(t(isActive ? 'blocked_ok' : 'unblocked_ok', { name }));
      if (current === 'customers') render();
      return true;
    } catch (e) { toast(e.message); return false; }
  }

  function pager(d, go) {
    if (d.total <= d.limit) return '';
    const from = (d.page - 1) * d.limit + 1, to = Math.min(d.page * d.limit, d.total);
    setTimeout(() => {
      document.querySelector('[data-pg=prev]')?.addEventListener('click', () => go(d.page - 1));
      document.querySelector('[data-pg=next]')?.addEventListener('click', () => go(d.page + 1));
    });
    return `<div class="pager"><span>${esc(t('showing', { from, to, total: d.total }))}</span><div>
      <button class="btn ghost" data-pg="prev" ${d.page <= 1 ? 'disabled' : ''}>${esc(t('prev'))}</button>
      <button class="btn ghost" data-pg="next" ${to >= d.total ? 'disabled' : ''}>${esc(t('next'))}</button></div></div>`;
  }

  // customer drawer
  async function openCustomer(id) {
    const bg = document.createElement('div'); bg.className = 'drawer-bg';
    const dr = document.createElement('aside'); dr.className = 'drawer'; dr.innerHTML = '<div class="empty"><i class="fa-solid fa-spinner fa-spin"></i></div>';
    const close = () => { bg.remove(); dr.remove(); };
    bg.onclick = close; document.body.append(bg, dr);
    try {
      const d = await get('/api/customers/' + id);
      const c = d.customer, p = d.profile.profile;
      dr.innerHTML = `
        <header><span class="avatar">${esc((c.name || c.email)[0].toUpperCase())}</span><h2>${esc(c.name || c.email)}<span class="sub" style="display:block;font-size:13px;color:var(--muted)">${esc(c.email)}</span></h2>
          <button class="icon-btn" data-close aria-label="Close">×</button></header>
        <div class="toolbar">${c.isActive ? `<span class="badge b-green">${esc(t('active'))}</span>` : `<span class="badge b-red">${esc(t('blocked'))}</span>`}
          <span class="badge ${d.profile.complete ? 'b-green' : 'b-orange'}">${esc(t(d.profile.complete ? 'complete' : 'incomplete'))}</span>
          <span style="flex:1"></span>
          <button class="btn ${c.isActive ? 'danger' : 'ok'}" data-toggle>${esc(t(c.isActive ? 'block' : 'unblock'))}</button></div>
        <section class="panel"><h2><i class="fa-solid fa-id-card"></i>${esc(t('profile'))}</h2><div class="kv">
          <span>${esc(t('name'))}</span><b>${esc(c.name || '–')}</b>
          <span>${esc(t('age'))}</span><b>${p.age != null ? esc(t('years', { n: p.age })) : '–'}</b>
          <span>${esc(t('dob'))}</span><b>${esc(p.dateOfBirth || '–')}</b>
          <span>${esc(t('nid'))}</span><b dir="ltr">${esc(p.nationalId || '–')}</b>
          <span>${esc(t('joined'))}</span><b>${esc(day(c.createdAt))}</b>
          <span>${esc(t('sign_in_with'))}</span><b>${esc(t(c.provider === 'google' ? 'google' : 'email_pw'))}</b>
          <span>${esc(t('col_last'))}</span><b>${esc(ago(c.lastActiveAt))}</b>
          <span>${esc(t('sessions'))}</span><b>${numf(c.activeSessions)}</b>
        </div></section>
        <div class="kpis">
          <div class="kpi"><span>${esc(t('wallet'))}</span><b>${money(c.balance)}</b></div>
          <div class="kpi"><span>${esc(t('points'))}</span><b>${numf(d.loyalty.points)}</b><small>${esc(t('rewards'))}: ${money(d.loyalty.totalRewardsEgp)}</small></div>
        </div>
        <section class="panel"><h2><i class="fa-solid fa-route"></i>${esc(t('recent_trips'))}</h2><div class="mini-list">
          ${d.bookings.map(b => `<div><span>${esc(day(b.createdAt))} · ${esc(legsText(b.legs))}</span><span>${money(b.totalCost)} ${badge(b.status)}</span></div>`).join('') || `<p class="empty">${esc(t('none'))}</p>`}</div></section>
        <section class="panel"><h2><i class="fa-solid fa-receipt"></i>${esc(t('recent_payments'))}</h2><div class="mini-list">
          ${d.payments.map(x => `<div><span>${esc(dt(x.createdAt))} · ${esc(x.method || t('src_' + x.source))}</span><span>${money(x.amount)} ${badge(x.status)}</span></div>`).join('') || `<p class="empty">${esc(t('none'))}</p>`}</div></section>
        <section class="panel"><h2><i class="fa-solid fa-triangle-exclamation"></i>${esc(t('fraud'))}</h2><div class="mini-list">
          ${d.fraudFlags.map(f => `<div><span>${esc(f.rule)} · ${esc(f.severity)}</span><span>${esc(f.status)}</span></div>`).join('') || `<p class="empty">${esc(t('none'))}</p>`}</div></section>`;
      dr.querySelector('[data-close]').onclick = close;
      dr.querySelector('[data-toggle]').onclick = async () => { if (await toggleBlock(c.id, c.name || c.email, c.isActive)) { close(); openCustomer(id); } };
    } catch (e) { dr.innerHTML = `<div class="alert error">${esc(e.message)}</div>`; }
  }
  const legsText = legs => (legs || []).map(l => l.to ? `${l.from} → ${l.to}` : l.route || l.from).join(' · ') || '–';

  // ---------------------------------------------------------------- trips
  async function renderTrips(view) {
    const s = state.trips;
    const q = new URLSearchParams({ status: s.status, page: s.page, limit: 15, ...(s.q && { q: s.q }), ...(s.from && { from: s.from }), ...(s.to && { to: s.to }) });
    const d = await get('/api/trips?' + q);
    view.innerHTML = `
      <div class="toolbar">
        <div class="tabs">${['completed', 'confirmed', 'cancelled', 'all'].map(x => `<button class="tab ${s.status === x ? 'on' : ''}" data-st="${x}">${esc(t('tab_' + x))}</button>`).join('')}</div>
        <input class="inp search" id="tq" placeholder="${esc(t('search_trips'))}" value="${esc(s.q)}">
        <label>${esc(t('from'))} <input class="inp" type="date" id="tf" value="${esc(s.from)}"></label>
        <label>${esc(t('to'))} <input class="inp" type="date" id="tt" value="${esc(s.to)}"></label>
      </div>
      <section class="panel"><div class="table-wrap"><table>
        <thead><tr><th>${esc(t('col_date'))}</th><th>${esc(t('col_customer'))}</th><th>${esc(t('col_route'))}</th><th>${esc(t('col_amount'))}</th><th>${esc(t('col_payment'))}</th><th>${esc(t('col_status'))}</th><th>${esc(t('col_done'))}</th></tr></thead>
        <tbody>${d.trips.map(x => `<tr>
          <td>${esc(dt(x.createdAt))}</td>
          <td><button class="link-btn" data-view-c="${x.customer.id}">${esc(x.customer.name || x.customer.email)}</button><span class="sub">${esc(x.customer.email)}</span></td>
          <td><div class="legs">${x.legs.map(l => `<span>${esc(l.to ? `${l.from} → ${l.to}` : l.route || l.from || '–')}<span class="sub">${esc(l.route || '')}</span></span>`).join('')}</div></td>
          <td>${money(x.totalCost)}</td>
          <td>${x.payment ? `${badge(x.payment.status)}<span class="sub">${esc(x.payment.method || t('src_' + x.payment.source))}</span>` : '–'}</td>
          <td>${badge(x.status)}</td><td>${esc(dt(x.completedAt))}</td></tr>`).join('') || `<tr><td colspan="7" class="empty">${esc(t('no_data'))}</td></tr>`}</tbody></table></div>
        ${pager(d, p => { s.page = p; render(); })}</section>`;
    view.querySelectorAll('[data-st]').forEach(b => b.onclick = () => { s.status = b.dataset.st; s.page = 1; render(); });
    $('#tq').addEventListener('input', debounce(e => { s.q = e.target.value.trim(); s.page = 1; render().then(() => { const i = $('#tq'); i?.focus(); i?.setSelectionRange(i.value.length, i.value.length); }); }, 350));
    $('#tf').onchange = e => { s.from = e.target.value; s.page = 1; render(); };
    $('#tt').onchange = e => { s.to = e.target.value; s.page = 1; render(); };
    view.querySelectorAll('[data-view-c]').forEach(b => b.onclick = () => openCustomer(b.dataset.viewC));
  }

  // ---------------------------------------------------------------- payments
  async function renderPayments(view) {
    const s = state.payments;
    const q = new URLSearchParams({ page: s.page, limit: 15, ...(s.status && { status: s.status }), ...(s.source && { source: s.source }), ...(s.q && { q: s.q }), ...(s.from && { from: s.from }), ...(s.to && { to: s.to }) });
    const d = await get('/api/payments?' + q);
    const chip = st => d.summary[st] ? `<div class="chip">${badge(st)}<b>${money(d.summary[st].amount)}</b><span>${esc(t('count', { n: d.summary[st].count }))}</span></div>` : '';
    view.innerHTML = `
      <div class="toolbar">
        <input class="inp search" id="pq" placeholder="${esc(t('search_payments'))}" value="${esc(s.q)}">
        <select class="inp" id="ps"><option value="">${esc(t('any_status'))}</option>${['approved', 'rejected', 'pending', 'refunded'].map(x => `<option value="${x}">${esc(t('st_' + x))}</option>`).join('')}</select>
        <select class="inp" id="pso"><option value="">${esc(t('any_source'))}</option><option value="wallet">${esc(t('src_wallet'))}</option><option value="method">${esc(t('src_method'))}</option></select>
        <label>${esc(t('from'))} <input class="inp" type="date" id="pf" value="${esc(s.from)}"></label>
        <label>${esc(t('to'))} <input class="inp" type="date" id="pt" value="${esc(s.to)}"></label>
      </div>
      <div class="chips">${['approved', 'refunded', 'rejected', 'pending'].map(chip).join('')}</div>
      <section class="panel"><div class="table-wrap"><table>
        <thead><tr><th>${esc(t('col_date'))}</th><th>${esc(t('col_customer'))}</th><th>${esc(t('col_amount'))}</th><th>${esc(t('col_method'))}</th><th>${esc(t('col_status'))}</th><th>${esc(t('col_attempts'))}</th><th>${esc(t('col_reason'))}</th></tr></thead>
        <tbody>${d.payments.map(x => `<tr>
          <td>${esc(dt(x.createdAt))}<span class="sub" dir="ltr">${esc(x.gatewayRef || '')}</span></td>
          <td><button class="link-btn" data-view-c="${x.customer.id}">${esc(x.customer.name || x.customer.email)}</button><span class="sub">${esc(x.customer.email)}</span></td>
          <td><b>${money(x.amount)}</b></td>
          <td>${esc(x.method || t('src_' + x.source))}<span class="sub">${esc(t('src_' + x.source))}</span></td>
          <td>${badge(x.status)}${x.refundedAt ? `<span class="sub">${esc(dt(x.refundedAt))}</span>` : ''}</td>
          <td>${numf(x.attempts)}</td><td>${esc(x.failureReason || '–')}</td></tr>`).join('') || `<tr><td colspan="7" class="empty">${esc(t('no_data'))}</td></tr>`}</tbody></table></div>
        ${pager(d, p => { s.page = p; render(); })}</section>`;
    $('#ps').value = s.status; $('#pso').value = s.source;
    $('#pq').addEventListener('input', debounce(e => { s.q = e.target.value.trim(); s.page = 1; render().then(() => { const i = $('#pq'); i?.focus(); i?.setSelectionRange(i.value.length, i.value.length); }); }, 350));
    $('#ps').onchange = e => { s.status = e.target.value; s.page = 1; render(); };
    $('#pso').onchange = e => { s.source = e.target.value; s.page = 1; render(); };
    $('#pf').onchange = e => { s.from = e.target.value; s.page = 1; render(); };
    $('#pt').onchange = e => { s.to = e.target.value; s.page = 1; render(); };
    view.querySelectorAll('[data-view-c]').forEach(b => b.onclick = () => openCustomer(b.dataset.viewC));
  }

  // ---------------------------------------------------------------- start
  applyTexts(); paintPrefs(); paintTheme();
  (async () => {
    const code = new URLSearchParams(location.hash.slice(1)).get('code');
    if (code) {
      history.replaceState(null, '', location.pathname + '#/overview');
      showLogin(t('handoff'), 'info');
      try {
        const d = await req('POST', '/auth/handoff', { code }, { auth: false });
        save({ access: d.access_token, refresh: d.refresh_token, user: d.user });
      } catch (e) { return showLogin(e.status === 0 ? e.message : t('handoff_failed')); }
    }
    if (read()) startApp(); else showLogin();
  })();
  window.ARRIVE_MAIN_SITE = MAIN_SITE;
})();
