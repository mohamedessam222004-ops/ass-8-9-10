// ARRIVE assistant – floating chat widget (talks to POST /chat/message on the backend).
// "عاوز اروح العتبة" -> the assistant asks where you are (or uses 📍) -> route options -> book -> pay -> one QR in the chat.
// Any element with [data-open-chat] opens it; add data-chat-text="..." to send a message right away.
(() => {
  if (window.ArriveChat) return;
  const api = window.ArriveAPI, auth = window.ArriveAuth;
  const CONV_KEY = 'arrive_chat';
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  // the widget's own buttons/labels follow the site language (i18n.js); the assistant answers in the language you write in
  const AR = window.ArrivePrefs?.lang === 'ar';
  const L = (ar, en) => (AR ? ar : en);
  const money = n => L(`${Number(n).toFixed(Number(n) % 1 ? 2 : 0)} ج.م`, `EGP ${Number(n).toFixed(Number(n) % 1 ? 2 : 0)}`);
  const time = d => new Date(d).toLocaleTimeString(window.ArrivePrefs?.locale || [], { hour: '2-digit', minute: '2-digit' });
  const ARROW = L('←', '→');
  const stationName = st => (AR && st.nameAr) || st.name;
  const MODE = { metro: '🚇', monorail: '🚝', lrt: '🚈', brt: '🚌', hsr: '🚄', enr: '🚆', train: '🚆' };
  const BADGE = AR
    ? { recommended: '⭐ الأنسب', fastest: '⚡ الأسرع', cheapest: '💰 الأرخص', fewest_transfers: '🔁 أقل تحويلات', best_balanced: '⚖ متوازن' }
    : { recommended: '⭐ Recommended', fastest: '⚡ Fastest', cheapest: '💰 Cheapest', fewest_transfers: '🔁 Fewest transfers', best_balanced: '⚖ Balanced' };
  const WELCOME_SUGGESTIONS = AR
    ? ['عاوز اروح العتبة', 'من حلوان للجيزة بكرة الساعة 8 الصبح', 'رصيدي كام؟', 'تذكرتي']
    : ['I want to go to Attaba', 'From Helwan to Giza tomorrow at 8 am', 'My balance', 'My ticket', 'عاوز اروح العتبة'];

  // ---------------------------------------------------------------- DOM
  const launcher = el('button', 'ac-launcher'); launcher.type = 'button'; launcher.setAttribute('aria-label', 'Open the ARRIVE assistant');
  launcher.innerHTML = `<span class="ac-ico">💬</span><span class="ac-lbl">${L('اسأل المساعد', 'Ask the assistant')}</span>`;
  const panel = el('section', 'ac-panel'); panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'ARRIVE assistant'); panel.hidden = true;
  panel.innerHTML = `
    <header class="ac-head">
      <div class="ac-avatar">🤖</div>
      <div class="ac-title"><b>${L('مساعد ARRIVE', 'ARRIVE assistant')}</b><small>${L('قولي رايح فين وأنا أرشحلك وأحجزلك', 'Tell me where you are going, I will plan and book it')}</small></div>
      <button type="button" class="ac-hbtn" data-act="new" title="${L('محادثة جديدة', 'New chat')}" aria-label="${L('محادثة جديدة', 'New chat')}">↻</button>
      <button type="button" class="ac-hbtn" data-act="close" title="${L('إغلاق', 'Close')}" aria-label="${L('إغلاق', 'Close')}">×</button>
    </header>
    <div class="ac-body" aria-live="polite"></div>
    <div class="ac-chips"></div>
    <form class="ac-input">
      <button type="button" class="ac-loc" title="${L('استخدم موقعي', 'Use my location')}" aria-label="${L('استخدم موقعي', 'Use my location')}">📍</button>
      <textarea rows="1" maxlength="500" placeholder="${L('اكتب هنا… مثلاً: عاوز اروح العتبة', 'Type here… e.g. I want to go to Attaba')}" dir="auto" aria-label="${L('رسالتك', 'Message')}"></textarea>
      <button type="submit" class="ac-send" aria-label="${L('إرسال', 'Send')}">➤</button>
    </form>
    <div class="ac-locnote" hidden>📍 ${L('هستخدم موقعك الحالي كبداية', 'Using your current location as the start')} <button type="button" class="link-btn">${L('إلغاء', 'Cancel')}</button></div>`;
  document.body.append(launcher, panel);
  const body = panel.querySelector('.ac-body'), chips = panel.querySelector('.ac-chips'), form = panel.querySelector('.ac-input');
  const input = form.querySelector('textarea'), sendBtn = form.querySelector('.ac-send'), locBtn = form.querySelector('.ac-loc'), locNote = panel.querySelector('.ac-locnote');

  let conversationId = sessionStorage.getItem(CONV_KEY);
  let location_ = null, busy = false, loaded = false;

  // ---------------------------------------------------------------- open / close
  function open(text) {
    panel.hidden = false; launcher.classList.add('hide'); document.body.classList.add('ac-open');
    if (!auth?.getSession()) return renderSignIn();
    if (!loaded) { loaded = true; loadHistory().then(() => text && send(text)); }
    else if (text) send(text);
    setTimeout(() => input.focus(), 50);
  }
  function close() { panel.hidden = true; launcher.classList.remove('hide'); document.body.classList.remove('ac-open'); launcher.focus(); }
  launcher.addEventListener('click', () => open());
  panel.querySelector('[data-act=close]').addEventListener('click', close);
  panel.querySelector('[data-act=new]').addEventListener('click', () => { conversationId = null; sessionStorage.removeItem(CONV_KEY); body.replaceChildren(); welcome(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) close(); });
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-open-chat]');
    if (!t) return;
    e.preventDefault(); open(t.dataset.chatText);
  });

  function renderSignIn() {
    body.replaceChildren();
    const m = bot(L('أهلاً! عشان أقدر أرشحلك رحلات وأحجزلك وأدفعلك، لازم تسجل دخول الأول.', 'Hi! Sign in first so I can plan, book and pay for your trips.'));
    const a = el('a', 'ac-btn', L('تسجيل الدخول', 'Sign in')); a.href = 'signin.html?next=' + encodeURIComponent((location.pathname.split('/').pop() || 'index.html') + location.search);
    const b = el('a', 'ac-btn alt', L('حساب جديد', 'Create account')); b.href = 'signup.html';
    const row = el('div', 'ac-actions'); row.append(a, b); m.append(row);
    form.hidden = true; chips.replaceChildren();
  }

  // ---------------------------------------------------------------- messages
  const scroll = () => { body.scrollTop = body.scrollHeight; };
  function bubble(who, text) {
    const m = el('div', 'ac-msg ' + who);
    const p = el('div', 'ac-text', text); p.dir = 'auto';
    m.append(p); body.append(m); scroll();
    return m;
  }
  const user = text => bubble('me', text);
  const bot = text => bubble('bot', text);
  function setChips(list) {
    chips.replaceChildren(...(list || []).map(s => { const c = el('button', 'ac-chip', s); c.type = 'button'; c.dir = 'auto'; c.onclick = () => send(s); return c; }));
  }
  function welcome() {
    bot(L('أهلاً! أنا مساعد ARRIVE 👋\nقولي رايح فين (مثلاً "عاوز اروح العتبة") وأنا أجيبلك أحسن الطرق بالمترو والمونوريل والقطارات، تختار اللي يناسبك وأحجزه وأدفعه من هنا.\nتقدر تدوس 📍 عشان أعرف إنت فين.',
      'Hi! I am the ARRIVE assistant 👋\nTell me where you want to go (e.g. "I want to go to Attaba") and I will find the best routes by metro, monorail and train. Pick one and I will book and pay for it right here.\nTap 📍 so I know where you are. You can also write in Arabic.'));
    setChips(WELCOME_SUGGESTIONS);
  }

  async function loadHistory() {
    form.hidden = false;
    if (!conversationId) return welcome();
    try {
      const { messages } = await api.get('/chat/conversations/' + conversationId);
      body.replaceChildren();
      const lastBot = [...messages].reverse().find(m => m.sender === 'bot');
      for (const m of messages) {
        if (m.sender === 'user') user(m.text);
        else renderReply({ text: m.text, intent: m.intent, data: m.data || {}, suggestions: m.data?.suggestions }, m !== lastBot);
      }
      if (!messages.length) welcome();
    } catch { conversationId = null; sessionStorage.removeItem(CONV_KEY); body.replaceChildren(); welcome(); }
  }

  const typing = () => { const t = el('div', 'ac-msg bot typing'); t.append(el('div', 'ac-text', '…')); t.querySelector('.ac-text').innerHTML = '<i></i><i></i><i></i>'; body.append(t); scroll(); return t; };

  async function send(text, action) {
    if (busy) return;
    if (!auth?.getSession()) return renderSignIn();
    text = (text || '').trim();
    if (!text && !action) return;
    busy = true; sendBtn.disabled = true; setChips([]);
    if (text) user(text);
    input.value = ''; autosize();
    const t = typing();
    try {
      const res = await api.post('/chat/message', {
        ...(text && { text }), ...(action && { action }),
        ...(conversationId && { conversationId }),
        ...(location_ && { location: location_ }),
        lang: AR ? 'ar' : 'en', // replies to buttons (no text) come in the site's language
      });
      conversationId = res.conversationId; sessionStorage.setItem(CONV_KEY, conversationId);
      t.remove();
      renderReply(res.reply, false);
    } catch (e) {
      t.remove();
      if (e.status === 404 && conversationId) { conversationId = null; sessionStorage.removeItem(CONV_KEY); }
      const m = bot(e.status === 429 ? L('استنى دقيقة وجرب تاني (رسايل كتير ورا بعض).', 'Too many messages, wait a minute and try again.') : L('حصلت مشكلة: ', 'Something went wrong: ') + e.message);
      m.classList.add('err');
    } finally { busy = false; sendBtn.disabled = false; input.focus(); }
  }
  // buttons: "احجز 2" etc. show what the user chose
  const doAction = (label, action) => { user(label); send('', action); };

  // ---------------------------------------------------------------- rich replies
  function renderReply(reply, old) {
    const m = bot(reply.text);
    const d = reply.data || {};
    if (old) m.classList.add('old');
    switch (reply.intent) {
      case 'trip_options': if (d.options?.length) m.append(optionCards(d.options, old)); break;
      case 'booking_created': if (!old && d.booking) m.append(actions([
        [L('💳 ادفع من المحفظة', '💳 Pay with wallet'), () => doAction(L('ادفع من المحفظة', 'Pay with wallet'), { type: 'pay', source: 'wallet' })],
        [L('ادفع بالكارت المحفوظ', 'Pay with saved card'), () => doAction(L('ادفع بالكارت', 'Pay by card'), { type: 'pay', source: 'method' })],
        [L('طريقة دفع تانية', 'Another payment method'), 'checkout.html?pay=' + d.booking.id],
      ])); break;
      case 'payment_failed':
        if (!old && d.bookingId) m.append(actions([[L('ادفع بطريقة تانية', 'Pay another way'), 'checkout.html?pay=' + d.bookingId], [L('اشحن المحفظة', 'Top up wallet'), 'wallet.html']]));
        break;
      case 'payment_method_needed': if (!old) m.append(actions([[L('اشحن المحفظة', 'Top up wallet'), 'wallet.html'], [L('ضيف كارت', 'Add a card'), 'wallet.html']])); break;
      case 'ticket': m.append(ticketCard(d)); break;
      case 'bookings': if (d.bookings?.length) m.append(actions([[L('كل تذاكري', 'All my tickets'), 'tickets.html']])); break;
      case 'balance': m.append(actions([[L('اشحن المحفظة', 'Top up wallet'), 'wallet.html']])); break;
      case 'ask_origin': if (!old && navigator.geolocation) m.append(actions([[L('📍 استخدم موقعي', '📍 Use my location'), () => useLocation('send')]])); break;
      case 'ask_location': if (!old && navigator.geolocation) m.append(actions([[L('📍 استخدم موقعي', '📍 Use my location'), () => useLocation('where')]])); break;
      case 'near_place': if (!old && d.place?.lat != null) m.append(actions([
        [L('🗺 افتح المكان على الخريطة', '🗺 Open the place on the map'), `https://www.google.com/maps/search/?api=1&query=${d.place.lat},${d.place.lng}`],
        ...(navigator.geolocation ? [[L('📍 الطريق من مكاني', '📍 Route from my location'), () => useLocation('send')]] : [])
      ])); break;
      case 'where_am_i': if (d.nearest?.length) m.append(actions(d.nearest.slice(0, 2).map(s => [
        L(`🚶 الطريق مشي لـ${s.nameAr || s.name}`, `🚶 Walk to ${s.name}`),
        `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}&travelmode=walking`
      ]))); break;
    }
    if (!old) setChips(reply.suggestions || d.suggestions);
    scroll();
  }

  function actions(list) {
    const row = el('div', 'ac-actions');
    list.forEach(([label, go], i) => {
      const b = typeof go === 'string' ? el('a', 'ac-btn' + (i ? ' alt' : ''), label) : el('button', 'ac-btn' + (i ? ' alt' : ''), label);
      if (typeof go === 'string') b.href = go; else { b.type = 'button'; b.onclick = () => { row.querySelectorAll('button').forEach(x => x.disabled = true); go(); }; }
      row.append(b);
    });
    return row;
  }

  function optionCards(options, old) {
    const wrap = el('div', 'ac-options');
    options.forEach(o => {
      const c = el('div', 'ac-opt');
      const head = el('div', 'ac-opt-head');
      head.append(el('b', '', `${o.option}) ${money(o.totalPrice)}`), el('span', '', L(`${o.totalMinutes} دقيقة · ${o.transfers ? o.transfers + ' تحويلة' : 'من غير تحويل'}`, `${o.totalMinutes} min · ${o.transfers ? o.transfers + ' transfer' + (o.transfers > 1 ? 's' : '') : 'direct'}`)));
      c.append(head);
      const badges = (o.labels || []).filter(b => BADGE[b]);
      if (badges.length) { const bw = el('div', 'ac-badges'); badges.forEach(b => bw.append(el('span', '', BADGE[b]))); c.append(bw); }
      const legs = el('ol', 'ac-legs');
      o.legs.forEach(l => legs.append(el('li', '', `${MODE[l.transportType] || '🚉'} ${stationName(l.from)} ${ARROW} ${stationName(l.to)}  ·  ${time(l.departureTime)}`)));
      c.append(legs, el('small', '', L(`تحرك ${time(o.departureTime)} · توصل ${time(o.arrivalTime)}`, `Leave ${time(o.departureTime)} · arrive ${time(o.arrivalTime)}`)));
      // the normal booking page with this route's first and last station filled in (it searches by itself)
      const first = o.legs?.[0]?.from?.name, last = o.legs?.[o.legs.length - 1]?.to?.name;
      const onSite = first && last ? `checkout.html?from=${encodeURIComponent(first)}&to=${encodeURIComponent(last)}` : 'checkout.html';
      if (!old) c.append(actions([
        [L('احجز', 'Book'), () => doAction(L(`احجز ${o.option}`, `Book ${o.option}`), { type: 'choose', option: o.option })],
        [L('احجز وادفع بالمحفظة', 'Book & pay with wallet'), () => doAction(L(`احجز ${o.option} وادفع من المحفظة`, `Book ${o.option} and pay with wallet`), { type: 'choose', option: o.option, pay: 'wallet' })],
        [L('🌐 احجز من الموقع', '🌐 Book on the site'), onSite],
      ]));
      wrap.append(c);
    });
    return wrap;
  }

  function ticketCard(d) {
    const c = el('div', 'ac-ticket');
    if (d.pass?.qr?.imageDataUrl) {
      const img = el('img'); img.alt = 'Journey QR code'; img.onload = scroll; img.src = d.pass.qr.imageDataUrl; c.append(img);
    }
    c.append(actions([[L('🎫 افتح تذاكري', '🎫 Open my tickets'), 'tickets.html' + (d.bookingId ? '?booking=' + d.bookingId : '')]]));
    return c;
  }

  // ---------------------------------------------------------------- location
  // the first GPS reading is often rough (Wi-Fi / cell): keep reading for a few seconds and use the most accurate one
  function bestPosition() {
    return new Promise((resolve, reject) => {
      let best = null, done = false;
      const finish = () => { if (done) return; done = true; navigator.geolocation.clearWatch(id); clearTimeout(timer); best ? resolve(best) : reject(new Error('no position')); };
      const id = navigator.geolocation.watchPosition(p => {
        if (!best || p.coords.accuracy < best.coords.accuracy) best = p;
        if (best.coords.accuracy <= 30) finish();
      }, e => { if (!best) { done = true; clearTimeout(timer); navigator.geolocation.clearWatch(id); reject(e); } }, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
      const timer = setTimeout(finish, 8000);
    });
  }
  // mode: 'where' = tell me where I am + nearest stations; 'send' = answer "where are you?" in a trip; 'silent' = just remember it
  async function useLocation(mode = 'where') {
    if (!navigator.geolocation) { bot(L('المتصفح مش بيدعم تحديد الموقع، اكتب أقرب محطة ليك.', 'This browser cannot share your location. Type the nearest station.')); return; }
    locBtn.classList.add('wait');
    const wait = mode === 'silent' ? null : bot(L('📍 بحدد موقعك بالظبط…', '📍 Finding your exact location…'));
    try {
      const p = await bestPosition();
      location_ = { lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6), accuracy: Math.round(p.coords.accuracy) };
      locBtn.classList.add('on'); locNote.hidden = false;
      wait?.remove();
      if (mode === 'where') doAction(L('📍 موقعي', '📍 My location'), { type: 'location' });
      else if (mode === 'send') send(L('موقعي', 'my location'));
    } catch (e) {
      wait?.remove();
      bot(e?.code === 1
        ? L('مقدرتش أوصل لموقعك (الإذن اترفض). فعّل الموقع للمتصفح، أو اكتب اسم أقرب محطة ليك.', 'I could not get your location (permission denied). Allow location for this site, or type the nearest station.')
        : L('مقدرتش أحدد موقعك دلوقتي. اتأكد إن الـ GPS شغال وجرّب تاني، أو اكتب اسم أقرب محطة ليك.', 'I could not find your location. Make sure GPS is on and try again, or type the nearest station.'));
    } finally { locBtn.classList.remove('wait'); }
  }
  // 📍 = tell me where I am (tap again to stop sharing)
  locBtn.addEventListener('click', () => location_ ? clearLocation() : useLocation('where'));
  const clearLocation = () => { location_ = null; locBtn.classList.remove('on'); locNote.hidden = true; };
  locNote.querySelector('button').addEventListener('click', clearLocation);

  // ---------------------------------------------------------------- input
  const autosize = () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 110) + 'px'; };
  input.addEventListener('input', autosize);
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
  form.addEventListener('submit', e => { e.preventDefault(); send(input.value); });

  window.ArriveChat = { open, send: t => open(t) };
  if (new URLSearchParams(location.search).has('chat')) open();
})();
