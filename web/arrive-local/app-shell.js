// ARRIVE – the signed-in layout, shared by every page a signed-in user moves between
// (Home/dashboard, Services, Plan a Trip, My Tickets, Wallet), so they all look like the dashboard:
//   top bar (logo, search, language/theme, notification bell, account menu with the profile photo),
//   sidebar (Home, Services, Plan a Trip, Ask the Assistant, My Trips, Wallet, My Profile), the dashboard footer,
//   and on phones (and in the app) a bottom tab bar instead of the sidebar.
// Load it right after the page content (after </footer>, before the page's own scripts): it builds the layout at once,
// so i18n.js, script.js and the page scripts already find the new header.
// The dashboard has this markup in its HTML; the other pages get it here. Visitors (not signed in) keep the old header.
(() => {
  const auth = window.ArriveAuth, api = window.ArriveAPI;
  if (!auth?.getSession()) return;
  const AR = window.ArrivePrefs?.lang === 'ar';
  const page = document.documentElement.dataset.page || (/services\.html$/.test(location.pathname) ? 'services' : '');
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };

  // ---------------------------------------------------------------- layout (pages other than the dashboard)
  const SIDE = [
    ['dashboard', 'dashboard.html', 'fa-house', 'Home'],
    ['services', 'services.html', 'fa-layer-group', 'Services'],
    ['checkout', 'checkout.html', 'fa-book', 'Plan a Trip'],
    ['chat', '#', 'fa-comments', 'Ask the Assistant'],
    ['tickets', 'tickets.html', 'fa-clock', 'My Trips'],
    ['wallet', 'wallet.html', 'fa-credit-card', 'Wallet &amp; Payments'],
    ['profile', 'profile.html', 'fa-user', 'My Profile'],
  ];
  const sideHtml = () => `<aside class="side" aria-label="Sidebar">${SIDE.map(([id, href, icon, label]) =>
    `<a href="${href}"${id === 'chat' ? ' data-open-chat' : ''}${id === page ? ' class="active" aria-current="page"' : ''}><i class="fa-solid ${icon}"></i>${label}</a>`).join('')}
    <a href="station.html" id="gateSide" hidden><i class="fa-solid fa-qrcode"></i>Station Gate</a>
    <div class="green"><h4><i>🌿</i>A Greener Tomorrow</h4>Choose public transport and help reduce carbon emissions.</div></aside>`;
  const MENU = '<a href="profile.html"><i class="fa-solid fa-user"></i>My Profile</a><a href="tickets.html"><i class="fa-solid fa-ticket"></i>My Tickets</a><a href="wallet.html"><i class="fa-solid fa-wallet"></i>Wallet &amp; Payments</a><a href="#" id="adminLink" hidden><i class="fa-solid fa-gauge"></i>Admin panel</a><a href="station.html" id="gateLink" hidden><i class="fa-solid fa-qrcode"></i>Station gate</a><a href="#" id="logout" class="out"><i class="fa-solid fa-right-from-bracket"></i>Sign out</a>';
  const topHtml = `<header class="top">
  <a href="dashboard.html" class="logo"><span class="mark"></span><span><b>ARRIVE</b><small>Smarter Transport. Better Tomorrow.</small></span></a>
  <div class="search"><input id="q" type="search" placeholder="Search for routes, stations or destinations..." aria-label="Search"></div>
  <div class="tools">
    <button class="bell" type="button" aria-label="Notifications" aria-haspopup="true" aria-expanded="false"><i class="fa-solid fa-bell"></i></button>
    <div class="user"><button type="button" aria-haspopup="true" aria-expanded="false"><span class="avatar"><i class="fa-solid fa-user"></i></span><span><span id="userName">Account</span> ▾</span></button>
      <div class="menu">${MENU}</div></div>
  </div>
</header>`;
  const footHtml = `<footer class="foot app-foot" id="contact">
  <a href="dashboard.html" class="logo"><span class="mark"></span><span><b>ARRIVE</b><small>Smarter Transport. Better Tomorrow.</small></span></a>
  <span>© 2026 ARRIVE. All rights reserved.</span></footer>`;

  function buildLayout() {
    const oldHeader = $('body > header'), oldFoot = $('body > footer');
    if (!oldHeader || oldHeader.classList.contains('top')) return; // the dashboard already has it
    document.body.classList.add('app-page');
    // the page content = everything between the old header and the old footer
    let main = $('body > main');
    if (!main) {
      main = document.createElement('main');
      let n = oldHeader.nextSibling;
      while (n && n !== oldFoot) { const next = n.nextSibling; main.append(n); n = next; }
      oldHeader.after(main);
    }
    main.classList.add('app-main');
    const shell = h(`<div class="shell no-right">${sideHtml()}</div>`);
    oldHeader.replaceWith(h(topHtml));
    main.replaceWith(shell);
    shell.append(main);
    if (oldFoot) oldFoot.replaceWith(h(footHtml)); else shell.after(h(footHtml));
    if (!$('.toast')) document.body.append(h('<div class="toast" role="status" aria-live="polite"></div>'));
  }
  buildLayout();
  // the dashboard has its own markup: same menu items + My Profile in its sidebar
  const dashMenu = $('header.top .user .menu');
  if (dashMenu && !dashMenu.querySelector('a[href="profile.html"]')) dashMenu.innerHTML = MENU;
  $$('header.top .user input[type=file]').forEach(i => i.remove());
  const dashSide = $('.side');
  if (dashSide && !dashSide.querySelector('a[href="profile.html"]')) {
    const w = dashSide.querySelector('a[href="wallet.html"]');
    w?.after(h('<a href="profile.html"><i class="fa-solid fa-user"></i>My Profile</a>'));
  }
  // phones and the app: a bottom tab bar (the sidebar is hidden there)
  const TABS = [['dashboard', 'dashboard.html', 'fa-house', 'Home'], ['services', 'services.html', 'fa-layer-group', 'Services'], ['checkout', 'checkout.html', 'fa-route', 'Plan a Trip'], ['tickets', 'tickets.html', 'fa-ticket', 'My Trips'], ['profile', 'profile.html', 'fa-user', 'My Profile']];
  document.body.append(h(`<nav class="tabbar" aria-label="Main">${TABS.map(([id, href, icon, label]) =>
    `<a href="${href}"${id === page ? ' class="on" aria-current="page"' : ''}${id === 'checkout' ? ' data-main' : ''}><i class="fa-solid ${icon}"></i><span>${label}</span></a>`).join('')}</nav>`));
  document.body.classList.add('has-tabbar');

  // ---------------------------------------------------------------- shared behaviour (all five pages)
  const toastEl = $('.toast');
  const say = (msg) => { if (!toastEl) return; toastEl.textContent = msg; toastEl.classList.add('show'); clearTimeout(say.t); say.t = setTimeout(() => toastEl.classList.remove('show'), 2600); };

  // account menu
  const umBtn = $('.user>button'), menu = $('.user .menu');
  umBtn?.addEventListener('click', e => { e.stopPropagation(); closeNotif(); const o = menu.classList.toggle('open'); umBtn.setAttribute('aria-expanded', o); });
  document.addEventListener('click', () => { menu?.classList.remove('open'); umBtn?.setAttribute('aria-expanded', 'false'); });
  menu?.addEventListener('click', e => e.stopPropagation());

  // search: Enter opens the trip planner with that destination (the dashboard also filters its service cards)
  $('#q')?.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !e.target.value.trim()) return;
    location.href = 'checkout.html?' + new URLSearchParams({ to: e.target.value.trim() });
  });

  // profile photo in the account button (it is changed on My Profile)
  const avatar = $('.user .avatar');
  const paintPhoto = image => {
    if (!avatar) return;
    avatar.querySelector('img')?.remove();
    avatar.classList.toggle('has-photo', !!image);
    if (image) { const img = new Image(); img.alt = ''; img.referrerPolicy = 'no-referrer'; img.src = image; avatar.append(img); }
  };

  function paintUser(u) {
    if (!u) return;
    paintPhoto(u.image);
    const name = $('#userName'); if (name && u.fullName) name.textContent = u.fullName;
    const admin = u.role === 1;
    ['#gateLink', '#gateSide', '#adminLink'].forEach(s => { const x = $(s); if (x) x.hidden = !admin; });
  }
  paintUser(auth.getSession());
  document.addEventListener('arrive:profile', e => paintUser(e.detail));
  $('#logout')?.addEventListener('click', async e => { e.preventDefault(); await auth.logout(); location.href = 'index.html'; });
  $('#adminLink')?.addEventListener('click', async e => { e.preventDefault(); try { await auth.goAdmin(); } catch (ex) { say(ex.message); } });

  // ---------------------------------------------------------------- notifications (the bell)
  // The backend writes one for every sign-in and every booking status change (pending, confirmed, cancelled,
  // expired, completed). The badge shows the unread count; new ones also pop up for a few seconds.
  const bell = $('.bell');
  if (!bell) return;
  const SEEN_KEY = 'arrive_notif_seen_' + (auth.getSession()?.user?.id || auth.getSession()?.id || '');
  const LOCALE = window.ArrivePrefs?.locale || 'en-GB';
  const egp = n => AR ? `${Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م` : `EGP ${Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  const device = d => !d ? '' : AR ? (d === 'the ARRIVE app' ? 'تطبيق ARRIVE' : d.replace(' on ', ' على ')) : d;
  // text per type, in the page language (the backend's English title/body is the fallback)
  const TEXT = {
    login: { icon: 'fa-right-to-bracket', tone: 'blue',
      en: n => ['New sign-in to your account', `${n.data?.device ? `Signed in from ${device(n.data.device)}. ` : ''}If this wasn't you, change your password.`],
      ar: n => ['تسجيل دخول جديد لحسابك', `${n.data?.device ? `اتسجل الدخول من ${device(n.data.device)}. ` : ''}لو مش انت، غيّر كلمة السر.`] },
    welcome: { icon: 'fa-hand-sparkles', tone: 'purple',
      en: () => ['Welcome to ARRIVE', 'Your account is ready. Plan a trip, top up your wallet, or ask the assistant.'],
      ar: () => ['أهلاً بيك في ARRIVE', 'حسابك جاهز. خطط لرحلة، اشحن محفظتك، أو اسأل المساعد.'] },
    booking_pending: { icon: 'fa-hourglass-half', tone: 'orange',
      en: n => ['Booking pending payment', `Your booking (${egp(n.data?.amount)}) is waiting for payment. Pay within a few minutes to keep your seats.`],
      ar: n => ['حجز في انتظار الدفع', `حجزك (${egp(n.data?.amount)}) مستني الدفع. ادفع خلال كام دقيقة عشان مكانك يفضل محجوز.`] },
    booking_confirmed: { icon: 'fa-circle-check', tone: 'green',
      en: n => ['Booking confirmed', `Payment received (${egp(n.data?.amount)}). Your QR ticket is ready in My Tickets.`],
      ar: n => ['تم تأكيد الحجز', `الدفع وصل (${egp(n.data?.amount)}). تذكرتك بالـ QR جاهزة في تذاكري.`] },
    booking_cancelled: { icon: 'fa-circle-xmark', tone: 'red',
      en: n => ['Booking cancelled', n.data?.refunded ? `Your booking was cancelled and ${egp(n.data?.amount)} was refunded to your wallet.` : 'Your booking was cancelled.'],
      ar: n => ['تم إلغاء الحجز', n.data?.refunded ? `حجزك اتلغى و${egp(n.data?.amount)} رجعوا لمحفظتك.` : 'حجزك اتلغى.'] },
    booking_expired: { icon: 'fa-clock-rotate-left', tone: 'gray',
      en: () => ['Booking expired', 'The payment time ran out, so the booking was released. You can book the trip again.'],
      ar: () => ['انتهت مهلة الحجز', 'وقت الدفع خلص فالحجز اتلغى. تقدر تحجز الرحلة تاني.'] },
    booking_completed: { icon: 'fa-flag-checkered', tone: 'green',
      en: () => ['Journey completed', 'Thanks for riding with ARRIVE! You can rate this trip from My Tickets.'],
      ar: () => ['الرحلة خلصت', 'شكراً إنك ركبت مع ARRIVE! تقدر تقيّم الرحلة من تذاكري.'] },
  };
  const textOf = n => { const t = TEXT[n.type]; return t ? t[AR ? 'ar' : 'en'](n) : [n.title, n.body || '']; };
  const STATUS = { pending: ['Pending', 'معلّق'], confirmed: ['Confirmed', 'مؤكد'], cancelled: ['Cancelled', 'ملغي'], expired: ['Expired', 'منتهي'], completed: ['Completed', 'مكتمل'] };
  const L = (en, ar) => AR ? ar : en;
  const rtf = new Intl.RelativeTimeFormat(LOCALE, { numeric: 'auto' });
  const ago = d => {
    const s = (new Date(d) - Date.now()) / 1000, a = Math.abs(s);
    if (a < 45) return L('just now', 'دلوقتي');
    if (a < 3600) return rtf.format(Math.round(s / 60), 'minute');
    if (a < 86400) return rtf.format(Math.round(s / 3600), 'hour');
    if (a < 7 * 86400) return rtf.format(Math.round(s / 86400), 'day');
    return new Date(d).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' });
  };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const linkOf = n => n.data?.bookingId ? 'tickets.html?booking=' + encodeURIComponent(n.data.bookingId) : null;

  const badge = document.createElement('em'); badge.hidden = true; bell.append(badge);
  const panel = h(`<div class="notif" role="dialog" aria-label="${L('Notifications', 'الإشعارات')}" data-no-i18n hidden>
    <div class="notif-head"><b>${L('Notifications', 'الإشعارات')}</b><button type="button" class="notif-all">${L('Mark all as read', 'علّم الكل كمقروء')}</button></div>
    <div class="notif-list"><p class="notif-empty">${L('Loading…', 'بيحمّل…')}</p></div></div>`);
  const wrap = document.createElement('div'); wrap.className = 'bell-wrap'; bell.before(wrap); wrap.append(bell, panel);
  const pops = h('<div class="notif-pops" aria-live="polite" data-no-i18n></div>'); document.body.append(pops);

  let items = [], unread = 0;
  const paintBadge = () => {
    badge.hidden = !unread; badge.textContent = unread > 9 ? '9+' : unread;
    bell.setAttribute('aria-label', unread ? L(`Notifications (${unread} unread)`, `الإشعارات (${unread} جديد)`) : L('Notifications', 'الإشعارات'));
    bell.classList.toggle('has-new', !!unread);
  };
  const itemHtml = n => {
    const t = TEXT[n.type] || { icon: 'fa-bell', tone: 'blue' }, [title, body] = textOf(n), st = n.data?.status && STATUS[n.data.status];
    return `<a class="notif-item${n.read ? '' : ' unread'}" href="${linkOf(n) || '#'}" data-id="${esc(n.id)}">
      <i class="notif-ic tone-${t.tone}"><i class="fa-solid ${t.icon}"></i></i>
      <span class="notif-txt"><b>${esc(title)}</b><span>${esc(body)}</span>
      <small>${st ? `<em class="st st-${esc(n.data.status)}">${AR ? st[1] : st[0]}</em>` : ''}${esc(ago(n.createdAt))}</small></span></a>`;
  };
  const paintList = () => {
    const list = panel.querySelector('.notif-list');
    list.innerHTML = items.length ? items.map(itemHtml).join('') : `<p class="notif-empty"><i class="fa-regular fa-bell-slash"></i>${L('No notifications yet', 'مفيش إشعارات لسه')}</p>`;
    panel.querySelector('.notif-all').hidden = !unread;
  };
  const popup = n => {
    const t = TEXT[n.type] || { icon: 'fa-bell', tone: 'blue' }, [title, body] = textOf(n);
    const el = h(`<a class="notif-pop" href="${linkOf(n) || '#'}"><i class="notif-ic tone-${t.tone}"><i class="fa-solid ${t.icon}"></i></i><span class="notif-txt"><b>${esc(title)}</b><span>${esc(body)}</span></span><button type="button" class="x" aria-label="${L('Close', 'إغلاق')}">×</button></a>`);
    el.addEventListener('click', e => { if (e.target.closest('.x') || !linkOf(n)) { e.preventDefault(); if (!e.target.closest('.x')) openNotif(); } else markRead(n.id); el.remove(); });
    // phones: swipe the pop-up up or sideways to dismiss it
    let sx = 0, sy = 0, dx = 0, dy = 0, swiped = false;
    el.addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; dx = dy = 0; swiped = false; el.classList.add('swiping'); }, { passive: true });
    el.addEventListener('touchmove', e => {
      dx = e.touches[0].clientX - sx; dy = Math.min(0, e.touches[0].clientY - sy);
      el.style.transform = `translate(${dx}px,${dy}px)`; el.style.opacity = String(Math.max(0.2, 1 - (Math.abs(dx) + Math.abs(dy)) / 220));
    }, { passive: true });
    el.addEventListener('touchend', () => {
      el.classList.remove('swiping');
      if (Math.abs(dx) > 70 || dy < -36) { swiped = true; el.classList.add('gone'); setTimeout(() => el.remove(), 250); }
      else { el.style.transform = ''; el.style.opacity = ''; }
    });
    el.addEventListener('click', e => { if (swiped) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
    pops.prepend(el);
    while (pops.children.length > 3) pops.lastElementChild.remove();
    requestAnimationFrame(() => el.classList.add('in'));
    setTimeout(() => { el.classList.remove('in'); setTimeout(() => el.remove(), 400); }, 6500);
  };

  async function load() {
    try {
      const d = await api.get('/notification?limit=20');
      items = d.items; unread = d.unread;
      paintBadge(); if (!panel.hidden) paintList();
      // pop up the unread ones that arrived since the last look (first run: only the last 10 minutes)
      const seen = Number(localStorage.getItem(SEEN_KEY)) || Date.now() - 10 * 60 * 1000;
      const fresh = items.filter(n => !n.read && new Date(n.createdAt).getTime() > seen).slice(0, 3).reverse();
      fresh.forEach((n, i) => setTimeout(() => popup(n), 400 + i * 350));
      if (items[0]) localStorage.setItem(SEEN_KEY, Math.max(seen, new Date(items[0].createdAt).getTime()));
    } catch { /* offline: try again next time */ }
  }
  async function markRead(id) {
    const n = items.find(x => x.id === id);
    if (!n || n.read) return;
    n.read = true; unread = Math.max(0, unread - 1); paintBadge();
    try { unread = (await api.patch(`/notification/${id}/read`)).unread; paintBadge(); } catch { /* ignore */ }
  }
  function openNotif() {
    menu?.classList.remove('open');
    panel.hidden = false; bell.setAttribute('aria-expanded', 'true'); paintList(); load();
  }
  function closeNotif() { panel.hidden = true; bell.setAttribute('aria-expanded', 'false'); }
  bell.addEventListener('click', e => { e.stopPropagation(); panel.hidden ? openNotif() : closeNotif(); });
  panel.addEventListener('click', e => {
    e.stopPropagation();
    const a = e.target.closest('.notif-item');
    if (a) { markRead(a.dataset.id); if (a.getAttribute('href') === '#') { e.preventDefault(); a.classList.remove('unread'); } }
  });
  panel.querySelector('.notif-all').addEventListener('click', async () => {
    items.forEach(n => { n.read = true; }); unread = 0; paintBadge(); paintList();
    try { await api.patch('/notification/read-all'); } catch { /* ignore */ }
  });
  document.addEventListener('click', closeNotif);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeNotif(); });

  load();
  // after booking, paying or cancelling (on any page, the assistant included) the bell updates at once
  const CHANGES = /^\/(journey\/book|payment\/bookings\/|booking\/[^/]+\/cancel|chat\/message)/;
  let soon;
  ['post', 'patch'].forEach(m => {
    const orig = api[m];
    api[m] = async (path, ...rest) => {
      const out = await orig(path, ...rest);
      if (CHANGES.test(path)) { clearTimeout(soon); soon = setTimeout(load, 700); }
      return out;
    };
  });
  // check again every 30 s while the page is open and in view, and right away when the user comes back to it
  setInterval(() => { if (document.visibilityState === 'visible') load(); }, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load(); });
  window.ArriveNotifications = { refresh: load };
})();
