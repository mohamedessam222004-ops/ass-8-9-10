// Plan & buy: search (AI ranking or standard planner) -> choose a route -> pay (wallet / saved / new card / mobile wallet)
// -> the backend books every leg at once and issues ONE QR for the whole journey.
// URL options: ?from=Helwan&to=Attaba&mode=metro (auto search)   ?pay=<bookingId> (pay a booking that is waiting for payment)
(() => {
  if (!window.ArriveAuth.getSession()) return; // auth.js is sending this visitor to the sign-in page
  const api = window.ArriveAPI, G = window.PaymentGateway, T = window.Tickets;
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const box = $('#alert');
  const banner = (type, msg, link) => {
    box.className = 'alert ' + type; box.textContent = msg; box.hidden = false;
    if (link) { const a = el('a', 'link', ' ' + link.text); a.href = link.href; box.append(a); }
    box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  const tripForm = $('#tripForm'), payForm = $('#payForm'), findBtn = $('#findBtn'), payBtn = $('#payBtn');
  const params = new URLSearchParams(location.search);
  const modes = (params.get('mode') || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);

  const state = { options: [], selected: null, fromPoint: null, toPoint: null, pending: null, wallet: null, methods: [], expiresAt: null };
  const tr = (en, ar) => (T.ar ? ar : en);

  // ---------------------------------------------------------------- Egypt check (same coarse outline as the AI service frontend, NOT an official border)
  const EGYPT_OUTLINE = [
    [31.57, 25.15], [31.35, 27.2], [31.2, 29.9], [31.5, 31.8], [31.27, 32.3], [31.22, 34.27],
    [29.5, 34.95], [27.7, 34.45], [28.35, 33.3], [27.26, 34.05], [26.1, 34.5], [25.07, 35.1],
    [23.9, 35.9], [22.0, 36.9], [22.0, 25.0], [31.57, 25.15],
  ];
  const inEgypt = ({ lat, lng }) => {
    let inside = false;
    for (let i = 0, j = EGYPT_OUTLINE.length - 1; i < EGYPT_OUTLINE.length; j = i++) {
      const [yi, xi] = EGYPT_OUTLINE[i], [yj, xj] = EGYPT_OUTLINE[j];
      if ((xi > lng) !== (xj > lng) && lat < ((yj - yi) * (lng - xi)) / ((xj - xi) || 1e-12) + yi) inside = !inside;
    }
    return inside;
  };
  const meters = (a, b) => {
    if (!a || !b) return Infinity;
    const r = v => v * Math.PI / 180, dLat = r(b.lat - a.lat), dLng = r(b.lng - a.lng);
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 6371000 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
  };

  // ---------------------------------------------------------------- map (Leaflet + OpenStreetMap, loaded on demand)
  const MODE_COLOR = { metro: '#e53935', monorail: '#8e24aa', lrt: '#fb8c00', brt: '#1e88e5', hsr: '#00897b', enr: '#6d4c41' };
  const map = { L: null, m: null, markers: {}, route: null, pick: 'to' };
  const loadLeaflet = () => new Promise((resolve, reject) => {
    if (window.L) return resolve(window.L);
    const css = el('link'); css.rel = 'stylesheet'; css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; document.head.append(css);
    const js = el('script'); js.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'; js.onload = () => resolve(window.L); js.onerror = reject; document.head.append(js);
  });
  const pin = (L, color, text) => L.divIcon({ className: 'trip-pin', html: `<span style="background:${color}">${text}</span>`, iconSize: [26, 26], iconAnchor: [13, 13] });
  const mapReady = loadLeaflet().then(L => {
    map.L = L;
    map.m = L.map('tripMap', { scrollWheelZoom: true }).setView([26.8, 30.8], 6);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map.m);
    map.route = L.layerGroup().addTo(map.m);
    map.m.on('click', e => {
      const p = { lat: e.latlng.lat, lng: e.latlng.lng };
      if (!inEgypt(p)) return banner('error', tr('Choose a point inside Egypt.', 'اختار نقطة داخل حدود مصر من فضلك.'));
      box.hidden = true;
      if (map.pick === 'from') stopLive();
      setPoint(map.pick, p, tr('Selected on map', 'نقطة على الخريطة'));
    });
    ['from', 'to'].forEach(w => state[w + 'Point'] && placeMarker(w, state[w + 'Point']));
    return L;
  }).catch(() => { $('#tripMap').replaceChildren(el('p', 'note', tr('The map could not be loaded. You can still type station names.', 'الخريطة مش راضية تحمّل. تقدر تكتب أسماء المحطات.'))); });

  function placeMarker(which, p) {
    if (!map.m) return;
    const L = map.L;
    if (!p) { map.markers[which]?.remove(); delete map.markers[which]; return; }
    if (!map.markers[which]) map.markers[which] = L.marker([p.lat, p.lng], { icon: pin(L, which === 'from' ? '#16a36a' : '#e34d59', which === 'from' ? 'A' : 'B') }).addTo(map.m);
    else map.markers[which].setLatLng([p.lat, p.lng]);
  }
  function setPoint(which, p, label, { focus = true, named = true } = {}) {
    state[which + 'Point'] = p;
    state[which + 'Label'] = named ? label : null;
    tripForm.elements[which].value = '📍 ' + label;
    setErr(tripForm, which);
    placeMarker(which, p);
    if (focus && map.m) map.m.setView([p.lat, p.lng], Math.max(map.m.getZoom(), 13));
  }
  const setPick = which => {
    map.pick = which;
    document.querySelectorAll('[data-pick]').forEach(b => b.classList.toggle('on', b.dataset.pick === which));
  };
  document.querySelectorAll('[data-pick]').forEach(b => b.addEventListener('click', () => setPick(b.dataset.pick)));

  // Draws the chosen route: vehicle legs in the line colour, walking / taxi / interchange links dashed.
  function drawRoute(o) {
    if (!map.m) return;
    const L = map.L, pts = [];
    map.route.clearLayers();
    if (o?.directions) {
      o.directions.steps.forEach(s => {
        if (!s.path?.length) return;
        const ride = s.type === 'ride';
        L.polyline(s.path, { color: ride ? MODE_COLOR[s.mode] || '#555' : '#6b7b86', weight: ride ? 6 : 4, dashArray: ride ? null : '3 10', opacity: 0.9 })
          .bindTooltip(ride ? `${T.modeName(s.mode)} · ${lineName(s)}` : (stepView(s).querySelector('b')?.textContent || ''), { sticky: true }).addTo(map.route);
        pts.push(...s.path);
        if (ride) [[s.path[0], s.board], [s.path[s.path.length - 1], s.alight]].forEach(([pt, st]) =>
          L.circleMarker(pt, { radius: 6, color: '#183e4e', fillColor: '#fff', fillOpacity: 1, weight: 2 }).bindTooltip(nm(st)).addTo(map.route));
      });
      if (pts.length > 1) map.m.fitBounds(pts, { padding: [30, 30] });
      return;
    }
    const legs = o?.ai?.legs || [];
    legs.forEach((l, i) => {
      if (l.path?.length) {
        const dashed = l.kind === 'transfer';
        L.polyline(l.path, { color: MODE_COLOR[l.mode] || '#555', weight: dashed ? 4 : 6, dashArray: dashed ? '3 10' : null, opacity: 0.9 })
          .bindTooltip(dashed ? tr('Interchange', 'تحويلة') : (l.route || T.modeName(l.mode)), { sticky: true }).addTo(map.route);
        pts.push(...l.path);
        if (l.kind === 'ride') [[l.path[0], l.from], [l.path[l.path.length - 1], l.to]].forEach(([pt, name]) =>
          L.circleMarker(pt, { radius: 5, color: '#183e4e', fillColor: '#fff', fillOpacity: 1, weight: 2 }).bindTooltip(name || '').addTo(map.route));
      } else if (l.station_lat != null) {
        const end = i === 0 ? state.fromPoint : state.toPoint;
        if (!end) return;
        const seg = [[end.lat, end.lng], [l.station_lat, l.station_lon]];
        L.polyline(seg, { color: '#6b7b86', weight: 4, dashArray: '3 10' }).bindTooltip(l.mode === 'road' ? tr('Taxi / microbus (estimate)', 'تاكسي / ميكروباص (تقديري)') : tr('Walk', 'مشي'), { sticky: true }).addTo(map.route);
        pts.push(...seg);
      }
    });
    if (pts.length > 1) map.m.fitBounds(pts, { padding: [30, 30] });
  }

  // ---------------------------------------------------------------- autocomplete (station names in English or Arabic)
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const suggest = debounce(async (input, list) => {
    const q = input.value.trim();
    if (q.length < 2 || q.startsWith('📍')) return;
    try {
      const { places } = await api.get('/journey/places?limit=8&q=' + encodeURIComponent(q));
      list.replaceChildren(...places.map(p => { const o = new Option(p.nameAr ? `${p.nameAr} · ${p.lines.join(', ')}` : p.lines.join(', '), p.name); return o; }));
    } catch { /* suggestions are optional */ }
  }, 250);
  tripForm.elements.from.addEventListener('input', e => { stopLive(); state.fromPoint = null; placeMarker('from', null); suggest(e.target, $('#fromList')); });
  tripForm.elements.to.addEventListener('input', e => { state.toPoint = null; placeMarker('to', null); suggest(e.target, $('#toList')); });
  $('#swap').addEventListener('click', () => {
    stopLive();
    const f = tripForm.elements.from, t = tripForm.elements.to;
    [f.value, t.value] = [t.value, f.value];
    [state.fromPoint, state.toPoint] = [state.toPoint, state.fromPoint];
    [state.fromLabel, state.toLabel] = [state.toLabel, state.fromLabel];
    placeMarker('from', state.fromPoint); placeMarker('to', state.toPoint);
  });

  // ---------------------------------------------------------------- search any place by name (OpenStreetMap Nominatim, Egypt only)
  const results = $('#placeResults');
  async function findPlace(which, btn) {
    const q = tripForm.elements[which].value.replace(/^📍\s*/, '').trim();
    setErr(tripForm, which);
    if (!q) return setErr(tripForm, which, tr('Type the place name first.', 'اكتب اسم المكان الأول.'));
    btn.disabled = true; results.hidden = true;
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=eg&limit=5&accept-language=${T.ar ? 'ar' : 'en'}&q=${encodeURIComponent(q)}`);
      if (!res.ok) throw new Error();
      const found = (await res.json()).map(r => ({ label: r.display_name, point: { lat: Number(r.lat), lng: Number(r.lon) } })).filter(r => inEgypt(r.point));
      if (!found.length) return setErr(tripForm, which, tr('No place with this name was found in Egypt. Try a clearer name or pick it on the map.', 'ملقيناش المكان داخل نطاق مصر. جرّب اسم أوضح أو اختاره على الخريطة.'));
      results.replaceChildren(el('small', '', which === 'from' ? tr('Choose the start:', 'اختار نقطة البداية:') : tr('Choose the destination:', 'اختار الوجهة:')),
        ...found.map(r => {
          const b = el('button', 'search-result', r.label); b.type = 'button';
          b.addEventListener('click', () => {
            if (which === 'from') stopLive();
            setPoint(which, r.point, r.label.split(',').slice(0, 2).join(','));
            results.hidden = true;
            setPick(which === 'from' ? 'to' : 'from');
          });
          return b;
        }));
      results.hidden = false;
    } catch {
      setErr(tripForm, which, tr('Place search is not available right now. Pick the point on the map instead.', 'تعذر البحث عن المكان حاليًا. تقدر تختاره مباشرة من الخريطة.'));
    } finally { btn.disabled = false; }
  }
  document.querySelectorAll('[data-find]').forEach(b => b.addEventListener('click', () => findPlace(b.dataset.find, b)));
  ['from', 'to'].forEach(w => tripForm.elements[w].addEventListener('keydown', e => {
    // Enter on a text that is not a known station searches places instead of submitting
    if (e.key === 'Enter' && e.target.value.trim() && !e.target.value.startsWith('📍') && ![...$(`#${w}List`).options].some(o => o.value === e.target.value.trim())) {
      e.preventDefault(); findPlace(w, tripForm.querySelector(`[data-find="${w}"]`));
    }
  }));

  // ---------------------------------------------------------------- live location: follows the user and refreshes the routes as they move
  const live = { watch: null, timer: null, lastPoint: null, lastRefresh: 0 };
  const locateBtn = $('#locate');
  function stopLive() {
    if (live.watch != null) navigator.geolocation.clearWatch(live.watch);
    clearInterval(live.timer);
    live.watch = live.timer = null; live.lastPoint = null;
    locateBtn.classList.remove('on'); locateBtn.title = tr('Use my location (live)', 'استخدم موقعي (مباشر)');
    $('#liveNote').hidden = true;
  }
  const canAutoRefresh = () => state.options.length && state.fromPoint && !state.pending && !payBtn.classList.contains('loading');
  locateBtn.addEventListener('click', () => {
    if (live.watch != null) return stopLive();
    if (!navigator.geolocation) return banner('error', tr('Your browser cannot share its location. Type the nearest station instead.', 'المتصفح لا يدعم تحديد الموقع. اكتب أقرب محطة.'));
    banner('info', tr('Getting your location…', 'جاري تحديد موقعك...'));
    locateBtn.classList.add('on'); locateBtn.title = tr('Stop live location', 'إيقاف التتبع');
    live.watch = navigator.geolocation.watchPosition(pos => {
      const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      if (!inEgypt(p)) { stopLive(); return banner('error', tr('Your location seems to be outside Egypt. Pick the start on the map instead.', 'موقعك الحالي يبدو خارج حدود مصر. اختار نقطة البداية يدويًا على الخريطة.')); }
      if (box.classList.contains('info')) box.hidden = true;
      const moved = meters(live.lastPoint, p) >= 150;
      setPoint('from', p, tr('My location (live)', 'موقعي (مباشر)'), { focus: moved, named: false });
      markCurrentStep(p);
      $('#liveNote').hidden = false;
      if (moved && Date.now() - live.lastRefresh >= 20000) {
        const first = !live.lastPoint;
        live.lastPoint = p;
        if (!first && canAutoRefresh()) { live.lastRefresh = Date.now(); search({ auto: true }); }
      }
    }, e => {
      stopLive();
      banner('error', e.code === 1 ? tr('Allow this site to use your location in the browser settings.', 'اسمح للمتصفح باستخدام الموقع من إعدادات الموقع.') : tr('Your location could not be updated. Pick the start on the map instead.', 'تعذر تحديث موقعك. جرّب اختيار البداية من الخريطة.'));
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 10000 });
    live.timer = setInterval(() => { if (canAutoRefresh()) { live.lastRefresh = Date.now(); search({ auto: true }); } }, 60000);
  });

  tripForm.elements.when.addEventListener('change', e => {
    $('#timeRow').hidden = e.target.value !== 'later';
    if (e.target.value === 'later' && !tripForm.elements.departAt.value) {
      const d = new Date(Date.now() + 3600e3); d.setMinutes(0, 0, 0);
      tripForm.elements.departAt.value = new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    }
  });

  // ---------------------------------------------------------------- search
  // One priority, sent to the AI service as one-hot weights (same as the AI service frontend).
  const weightsFor = pref => ({
    time_weight: pref === 'fastest' ? 1 : 0,
    cost_weight: pref === 'cheapest' ? 1 : 0,
    transfer_weight: pref === 'fewest_transfers' ? 1 : 0,
    distance_weight: 0,
  });
  const setErr = (form, name, msg) => { const f = form.querySelector(`[data-f="${name}"]`); if (!f) return; f.classList.toggle('err', !!msg); $('.msg', f).textContent = msg || ''; };
  let searching = false;

  async function search({ auto = false } = {}) {
    if (searching) return;
    const pointOf = w => state[w + 'Point'] && { ...state[w + 'Point'], ...(state[w + 'Label'] && { name: state[w + 'Label'] }) };
    const from = pointOf('from') || tripForm.elements.from.value.trim();
    const to = pointOf('to') || tripForm.elements.to.value.trim();
    if (!auto) {
      box.hidden = true; setErr(tripForm, 'from'); setErr(tripForm, 'to'); results.hidden = true;
      if (!from) { setErr(tripForm, 'from', 'Where do you start? Type a station or place, use 📍, or tap the map.'); return; }
      if (!to) { setErr(tripForm, 'to', 'Where do you want to go? Type a station or place, or tap the map.'); return; }
    }
    let departAt;
    if (tripForm.elements.when.value === 'later') {
      const v = tripForm.elements.departAt.value;
      if (!v) return auto ? undefined : banner('error', 'Choose a departure time.');
      departAt = new Date(v).toISOString();
    }
    const pref = tripForm.elements.pref.value || 'fastest';
    searching = true;
    if (!auto) { findBtn.disabled = true; findBtn.classList.add('loading'); findBtn.textContent = 'Finding the best routes…'; }
    let data, source = 'ai';
    try {
      if (tripForm.elements.ai.checked) {
        try {
          data = await api.post('/journey/recommend', {
            from, to, ...(departAt && { departAt }), maxOptions: 6,
            preferences: { ...weightsFor(pref), ...(modes.length && { preferred_modes: modes }) },
          });
        } catch (e) {
          if (![502, 503].includes(e.status)) throw e;
          source = 'planner';
        }
      } else source = 'planner';
      if (source === 'planner') data = await api.post('/journey/search', { from, to, ...(departAt && { departAt }) });
      state.options = data.options || [];
      if (source === 'planner') {
        const key = { cheapest: o => o.totalPrice, fastest: o => new Date(o.arrivalTime), fewest_transfers: o => o.transfers }[pref];
        state.options.sort((a, b) => Number(b.bookable) - Number(a.bookable) || key(a) - key(b));
      }
      state.expiresAt = data.proposalExpiresAt ? new Date(data.proposalExpiresAt) : null;
      renderOptions(source, data, { auto });
    } catch (e) {
      if (auto) return; // a background refresh keeps the routes already on screen
      if (e.status === 400 || e.status === 404) banner('error', e.message + (e.details?.matches ? ` Did you mean: ${e.details.matches.slice(0, 3).map(m => m.name || m).join(', ')}?` : ''));
      else banner('error', e.message || 'Could not search for routes.');
      $('#optionsPanel').hidden = true;
      drawRoute(null);
    } finally {
      searching = false;
      if (!auto) { findBtn.disabled = false; findBtn.classList.remove('loading'); findBtn.textContent = 'Find routes'; }
    }
  }
  tripForm.addEventListener('submit', e => { e.preventDefault(); search(); });

  // ---------------------------------------------------------------- step-by-step directions (like a maps app)
  const ICON = { metro: '🚇', monorail: '🚝', lrt: '🚈', brt: '🚌', enr: '🚆', hsr: '🚄', walk: '🚶', road: '🚕', transfer: '🔁', arrive: '📍' };
  const nm = p => (p ? (T.ar && p.nameAr ? p.nameAr : p.name) : '');
  const dist = m => (m >= 1000 ? `${(m / 1000).toFixed(1)} ${tr('km', 'كم')}` : `${Math.max(10, Math.round(m / 10) * 10)} ${tr('m', 'م')}`);
  // Arabic counting: دقيقة، دقيقتين، 3 دقايق، 11 دقيقة
  const arCount = (n, [one, two, few, many]) => (n === 1 ? one : n === 2 ? two : n >= 3 && n <= 10 ? `${n} ${few}` : `${n} ${many}`);
  const minTxt = m => (T.ar ? arCount(m, ['دقيقة', 'دقيقتين', 'دقايق', 'دقيقة']) : `${m} min`);
  const stopsTxt = n => (T.ar ? arCount(n, ['محطة واحدة', 'محطتين', 'محطات', 'محطة']) : `${n} stop${n === 1 ? '' : 's'}`);
  const lineName = s => s.lineName?.[T.ar ? 'ar' : 'en'] || s.line || '';

  function stepView(s) {
    const row = el('li', 'dir-step ' + s.type + (s.mode ? ' m-' + s.mode : ''));
    const time = el('span', 'dir-time', T.time(s.type === 'arrive' ? s.at : s.startAt));
    const icon = el('span', 'dir-icon', ICON[s.type === 'ride' ? s.mode : s.type] || '•');
    const body = el('div', 'dir-body');
    const sub = (text) => body.append(el('small', '', text));
    if (s.type === 'walk' || s.type === 'road') {
      const where = s.toStation ? tr(`${nm(s.to)} station`, `محطة ${nm(s.to)}`) : nm(s.to);
      body.append(el('b', '', s.type === 'walk' ? tr(`Walk to ${where}`, `امشي لحد ${where}`) : tr(`Take a taxi or microbus to ${where}`, `اركب تاكسي أو ميكروباص لحد ${where}`)));
      sub(`${minTxt(s.minutes)} · ${dist(s.meters)}${s.type === 'road' && s.fareEstimate ? ' · ' + tr(`about ${T.money(s.fareEstimate)} (estimate, not in the ticket)`, `حوالي ${T.money(s.fareEstimate)} (تقدير، مش ضمن التذكرة)`) : ''}`);
    } else if (s.type === 'transfer') {
      const same = nm(s.from) === nm(s.to);
      body.append(el('b', '', same ? tr(`Change lines at ${nm(s.from)}`, `غيّر الخط في ${nm(s.from)}`) : tr(`Walk from ${nm(s.from)} to ${nm(s.to)} to change`, `امشي من ${nm(s.from)} لحد ${nm(s.to)} عشان تغيّر`)));
      if (s.minutes) sub(`${minTxt(s.minutes)}${s.meters ? ' · ' + dist(s.meters) : ''}`);
    } else if (s.type === 'ride') {
      body.append(el('b', '', `${T.modeName(s.mode)} · ${lineName(s)}`));
      if (s.toward) body.append(el('span', 'dir-toward', tr(`toward ${nm(s.toward)}`, `اتجاه ${nm(s.toward)}`)));
      if (s.waitMinutes > 0) sub(tr(`Wait about ${minTxt(s.waitMinutes)} on the platform`, `استنى حوالي ${minTxt(s.waitMinutes)} على الرصيف`));
      body.append(el('p', 'dir-board', tr(`Board at ${nm(s.board)}`, `اركب من ${nm(s.board)}`)));
      const ride = `${tr('Ride ', '')}${stopsTxt(s.stops)} · ${minTxt(s.rideMinutes)}` + (s.price != null ? ' · ' + T.money(s.price) : '');
      if (s.stopsBetween?.length) {
        const more = el('details', 'dir-stops'); more.append(el('summary', '', ride), el('ol', '', null));
        s.stopsBetween.forEach(x => more.lastChild.append(el('li', '', nm(x))));
        body.append(more);
      } else sub(ride);
      body.append(el('p', 'dir-board', tr(`Get off at ${nm(s.alight)}`, `انزل في ${nm(s.alight)}`) + ' · ' + T.time(s.endAt)));
    } else {
      body.append(el('b', '', tr(`Arrive at ${nm(s.to)}`, `توصل ${nm(s.to)}`)));
    }
    row.append(time, icon, body);
    return row;
  }
  // "🚶 7 › 🚇 Line 1 › 🚶 6" — the whole trip in one line
  function tripStrip(d) {
    const strip = el('div', 'dir-strip');
    d.steps.filter(s => s.type !== 'arrive').forEach((s, i) => {
      if (i) strip.append(el('span', 'sep', '›'));
      strip.append(el('span', 'chip-step' + (s.mode ? ' m-' + s.mode : ''), s.type === 'ride' ? `${ICON[s.mode] || '🚉'} ${lineName(s)}` : `${ICON[s.type]}${s.minutes ? ' ' + s.minutes : ''}`));
    });
    return strip;
  }
  function directionsView(o, open) {
    const d = o.directions;
    const wrap = el('details', 'dir'); wrap.open = open;
    wrap.append(el('summary', '', tr(`Directions · leave ${T.time(d.leaveAt)}, arrive ${T.time(d.arriveAt)} (${minTxt(d.totalMinutes)}${d.walkingMinutes ? ', ' + d.walkingMinutes + ' min walking' : ''})`,
      `خطوات الرحلة · تتحرك ${T.time(d.leaveAt)} وتوصل ${T.time(d.arriveAt)} (${minTxt(d.totalMinutes)}${d.walkingMinutes ? '، منها ' + d.walkingMinutes + ' دقيقة مشي' : ''})`)));
    const now = el('p', 'dir-now'); now.hidden = true;
    const list = el('ol', 'dir-list');
    d.steps.forEach((s, i) => { const v = stepView(s); v.dataset.i = i; list.append(v); });
    wrap.append(now, list);
    return wrap;
  }

  // While live location is on: mark the step the user is on now, and say when they are off the route.
  const segMeters = (p, a, b) => {
    const k = Math.cos(p.lat * Math.PI / 180) * 111320, q = 110540;
    const ax = (a[1] - p.lng) * k, ay = (a[0] - p.lat) * q, bx = (b[1] - p.lng) * k, by = (b[0] - p.lat) * q;
    const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
    return Math.hypot(ax + t * dx, ay + t * dy);
  };
  function markCurrentStep(p) {
    const o = state.selected, card = document.querySelector('.option.on');
    if (!o?.directions || !card) return;
    let best = { i: -1, m: Infinity };
    o.directions.steps.forEach((s, i) => (s.path || []).forEach((pt, j, a) => {
      const m = j ? segMeters(p, a[j - 1], pt) : segMeters(p, pt, pt);
      if (m < best.m) best = { i, m };
    }));
    card.querySelectorAll('.dir-step').forEach(r => r.classList.toggle('now', Number(r.dataset.i) === best.i && best.m <= 300));
    const now = card.querySelector('.dir-now');
    if (!now) return;
    now.hidden = false;
    if (best.m > 500) { now.className = 'dir-now off'; now.textContent = tr('⚠ You are off this route. Routes will refresh from where you are.', '⚠ انت بعيد عن الطريق ده. هنحدّث المسارات من مكانك.'); return; }
    const s = o.directions.steps[best.i];
    now.className = 'dir-now';
    now.textContent = '● ' + tr('Now: ', 'دلوقتي: ') + (stepView(s).querySelector('b')?.textContent || '');
  }

  // ---------------------------------------------------------------- options
  const BADGES = { recommended: '⭐ Recommended', fastest: '⚡ Fastest', cheapest: '💰 Cheapest', fewest_transfers: '🔁 Fewest transfers', best_balanced: '⚖ Best balanced' };
  const minutesOf = o => o.totalMinutes ?? Math.round(o.ai?.estimatedMinutes ?? 0);

  function renderOptions(source, data, { auto = false } = {}) {
    const keep = auto && state.selected ? state.options.findIndex(o => o.bookable && o.proposalToken && (o.ai?.rank ?? -1) === (state.selected.ai?.rank ?? -2)) : -1;
    const wrap = $('#options'); wrap.replaceChildren();
    $('#optionsPanel').hidden = false;
    const bookable = state.options.filter(o => o.bookable && o.proposalToken);
    $('#optionsNote').textContent = !state.options.length
      ? (data.note || 'No connection was found between these places. Try a nearby station.')
      : `${bookable.length} route${bookable.length === 1 ? '' : 's'} you can book${source === 'ai' ? ', ranked by the ARRIVE AI for your preferences' : ' (standard planner)'}. Prices are held for ${state.expiresAt ? Math.max(1, Math.round((state.expiresAt - Date.now()) / 60000)) : 10} minutes.`;
    (data.warnings || []).forEach(w => wrap.append(el('p', 'note warn', '⚠ ' + (w.message || w))));

    state.options.forEach((o, i) => {
      const card = el('label', 'option' + (o.bookable ? '' : ' disabled'));
      const radio = el('input'); radio.type = 'radio'; radio.name = 'option'; radio.value = i; radio.disabled = !o.bookable || !o.proposalToken;
      radio.addEventListener('change', () => select(i));
      const head = el('div', 'opt-head');
      const d = o.directions;
      const span = d ? `${T.time(d.leaveAt)} → ${T.time(d.arriveAt)}` : `${T.time(o.departureTime)} → ${T.time(o.arrivalTime)}`;
      const transfers = o.transfers ?? Math.max(0, (d?.steps.filter(x => x.type === 'ride').length || 1) - 1);
      head.append(el('b', 'opt-price', o.totalPrice != null ? T.money(o.totalPrice) : '–'), el('span', 'opt-meta', `${d ? d.totalMinutes : minutesOf(o)} ${tr('min', 'دقيقة')} · ${transfers === 0 ? tr('direct', 'من غير تحويل') : tr(transfers + ' transfer' + (transfers > 1 ? 's' : ''), transfers + ' تحويلة')} · ${span}`));
      const badges = el('div', 'opt-badges');
      [...new Set([...(o.labels || []), ...(o.ai?.badges || [])])].filter(b => BADGES[b]).forEach(b => badges.append(el('span', 'chip', BADGES[b])));
      const legs = el('ol', 'opt-legs');
      if (!d) (o.legs || []).forEach(l => {
        const li = el('li');
        li.append(el('span', 'leg-mode', T.modeName(l.transportType)), el('span', 'leg-line', l.line), el('span', 'leg-stops', `${T.station(l.from)} → ${T.station(l.to)}`), el('small', '', `${T.time(l.departureTime)} · ${l.stops} stop${l.stops === 1 ? '' : 's'} · ${T.money(l.price)}`));
        legs.append(li);
      });
      card.append(radio, head, badges, ...(d ? [tripStrip(d), directionsView(o, false)] : [legs]));
      const why = T.ar ? o.ai?.explanation?.ar : o.ai?.explanation?.en;
      if (why) card.append(el('p', 'opt-why', '🤖 ' + why));
      if (o.accessFareEstimate && !d) card.append(el('p', 'note', `Getting to the first station by taxi/microbus is about ${T.money(o.accessFareEstimate)} (not included).`));
      if (!o.bookable) card.append(el('p', 'note', o.note || 'This route cannot be booked online yet.'));
      if (o.notYetOpened) card.append(el('p', 'note', 'ℹ Some stations on this route have not officially opened yet.'));
      wrap.append(card);
    });
    const first = keep >= 0 ? state.options[keep] : bookable[0];
    if (first) { const i = state.options.indexOf(first); wrap.querySelectorAll('input')[i].checked = true; select(i); }
    else { state.selected = null; renderSummary(); drawRoute(state.options[0]); }
    if (!auto) $('#optionsPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function select(i) {
    state.selected = state.options[i];
    document.querySelectorAll('.option').forEach((c, j) => {
      c.classList.toggle('on', j === i);
      const dir = c.querySelector('details.dir'); if (dir) dir.open = j === i;
    });
    drawRoute(state.selected);
    if (live.watch != null && state.fromPoint) markCurrentStep(state.fromPoint);
    renderSummary();
  }

  function renderSummary() {
    const o = state.selected;
    $('#summaryEmpty').hidden = !!o || !!state.pending; $('#summary').hidden = !o && !state.pending;
    payForm.hidden = !o && !state.pending;
    if (!o) { refreshPayButton(); return; }
    $('#sumFrom').textContent = T.station(o.legs[0].from); $('#sumTo').textContent = T.station(o.legs[o.legs.length - 1].to);
    $('#sumLegs').replaceChildren(...o.legs.map(l => el('li', '', `${T.modeName(l.transportType)} · ${T.station(l.from)} → ${T.station(l.to)} · ${T.money(l.price)}`)));
    $('#sumDep').textContent = T.fmt(o.departureTime); $('#sumArr').textContent = T.fmt(o.arrivalTime);
    $('#sumTransfers').textContent = o.transfers; $('#sumTotal').textContent = T.money(o.totalPrice);
    refreshPayButton();
  }

  // ---------------------------------------------------------------- payment methods
  const sections = { wallet: $('#walletFields'), saved: $('#savedFields'), card: $('#cardFields'), mwallet: $('#mwalletFields') };
  const method = () => payForm.elements.method.value;
  payForm.querySelectorAll('[name=method]').forEach(r => r.addEventListener('change', () => {
    payForm.querySelectorAll('.method').forEach(l => l.classList.toggle('on', l.querySelector('input').checked));
    Object.entries(sections).forEach(([k, s]) => s.hidden = k !== method());
    refreshPayButton();
  }));
  const digits = v => v.replace(/\D/g, '');
  payForm.elements.number.addEventListener('input', e => { e.target.value = digits(e.target.value).slice(0, 19).replace(/(\d{4})(?=\d)/g, '$1 '); });
  payForm.elements.expiry.addEventListener('input', e => { const d = digits(e.target.value).slice(0, 4); e.target.value = d.length > 2 ? d.slice(0, 2) + '/' + d.slice(2) : d; });
  payForm.elements.cvc.addEventListener('input', e => { e.target.value = digits(e.target.value).slice(0, 4); });
  payForm.elements.phone.addEventListener('input', e => { e.target.value = digits(e.target.value).slice(0, 11); });

  const amountDue = () => state.pending ? Number(state.pending.totalCost) : state.selected?.totalPrice ?? 0;
  function refreshPayButton() {
    const amount = amountDue();
    const ready = state.pending || (state.selected && state.selected.proposalToken);
    payBtn.disabled = !ready;
    payBtn.textContent = ready ? `Pay ${T.money(amount)}` : 'Choose a route first';
    if (state.wallet) {
      const bal = Number(state.wallet.balance);
      $('#walletBal').textContent = T.money(bal);
      $('#walletNote').replaceChildren(document.createTextNode(bal >= amount ? 'The fare is taken from your ARRIVE wallet balance. ' : `Your balance (${T.money(bal)}) is not enough for this trip. `));
      const a = el('a', 'link', 'Top up wallet'); a.href = 'wallet.html?back=' + encodeURIComponent(location.pathname.split('/').pop() + location.search); $('#walletNote').append(a);
    }
  }
  async function loadPayment() {
    try {
      const [wallet, methods] = await Promise.all([api.get('/payment/wallet'), api.get('/payment/methods')]);
      state.wallet = wallet; state.methods = methods;
      $('#savedOpt').hidden = !methods.length;
      payForm.elements.savedId.replaceChildren(...methods.map(m => new Option(`${m.provider.replace(/_/g, ' ')} •••• ${m.last4 || ''}${m.isDefault ? ' (default)' : ''}`, m.id)));
      refreshPayButton();
    } catch (e) { banner('error', e.message); }
  }

  const REASONS = {
    card_declined: 'The bank declined the card.',
    insufficient_funds: 'The card does not have enough funds.',
    insufficient_wallet_balance: 'Your wallet balance is not enough.',
    expired_card: 'This card has expired.',
    invalid_token: 'The card could not be verified.',
  };

  async function paymentBody() {
    const m = method();
    if (m === 'wallet') return { source: 'wallet' };
    if (m === 'saved') return { source: 'method', paymentMethodId: payForm.elements.savedId.value };
    const details = m === 'card'
      ? { name: payForm.elements.name.value, number: payForm.elements.number.value, expiry: payForm.elements.expiry.value, cvc: payForm.elements.cvc.value }
      : { provider: payForm.elements.provider.value, phone: payForm.elements.phone.value };
    const saved = await G.saveMethod(api, m === 'card' ? 'card' : 'wallet', details);
    ['number', 'cvc', 'expiry', 'name', 'phone'].forEach(n => payForm.elements[n].value = ''); // wipe sensitive fields
    loadPayment();
    return { source: 'method', paymentMethodId: saved.id };
  }

  payForm.addEventListener('submit', async e => {
    e.preventDefault(); box.hidden = true;
    payForm.querySelectorAll('[data-f]').forEach(f => setErr(payForm, f.dataset.f));
    if (!state.pending && !state.selected?.proposalToken) return;
    payBtn.disabled = true; payBtn.classList.add('loading'); payBtn.textContent = 'Processing payment…';
    try {
      const payment = await paymentBody();
      let bookingId;
      if (state.pending) {
        await api.post(`/payment/bookings/${state.pending.id}/pay`, payment);
        bookingId = state.pending.id;
      } else {
        const res = await api.post('/journey/book', { proposalToken: state.selected.proposalToken, payment });
        bookingId = res.booking.id;
      }
      location.href = 'tickets.html?booking=' + encodeURIComponent(bookingId);
    } catch (err) {
      payBtn.classList.remove('loading');
      if (err.errors) { Object.entries(err.errors).forEach(([k, m]) => setErr(payForm, k, m)); banner('error', 'Please check your payment details.'); }
      else if (err.status === 402) {
        // the seats are held: switch to "pay this booking" and let the user try another method
        if (err.details?.bookingId && !state.pending) await loadPending(err.details.bookingId, true);
        const reason = REASONS[err.details?.reason] || err.message;
        banner('error', `${reason} Your booking is held for a few minutes, try another payment method.`, err.details?.reason === 'insufficient_wallet_balance' ? { text: 'Top up wallet →', href: 'wallet.html?back=' + encodeURIComponent('checkout.html?pay=' + (state.pending?.id || '')) } : null);
      } else if (err.status === 409 && err.details?.bookingId) {
        location.href = 'tickets.html?booking=' + encodeURIComponent(err.details.bookingId);
        return;
      } else if (err.status === 409 && /expired|price changed/i.test(err.message)) {
        banner('info', 'Prices and times were updated, please choose your route again.');
        search();
      } else banner('error', err.message || 'Payment failed. Please try again.');
      refreshPayButton();
    }
  });

  // ---------------------------------------------------------------- pay an existing booking (?pay=<bookingId>)
  let holdTimer;
  async function loadPending(id, silent) {
    const b = await api.get('/booking/' + encodeURIComponent(id));
    if (b.status !== 'pending') { if (!silent) location.replace('tickets.html?booking=' + encodeURIComponent(id)); return; }
    state.pending = b; state.selected = null;
    tripForm.hidden = true; $('#optionsPanel').hidden = true;
    $('#pageTitle').textContent = 'Complete your payment'; $('#pageLead').textContent = 'Your seats are held until the payment is done.';
    $('#summaryEmpty').hidden = true; $('#summary').hidden = false; payForm.hidden = false;
    const segs = b.segments || [];
    $('#sumFrom').textContent = 'Booking'; $('#sumTo').textContent = `${segs.length} leg${segs.length === 1 ? '' : 's'}`;
    $('#sumLegs').replaceChildren(...segs.map(s => el('li', '', `${s.trip?.route ? T.modeName(s.trip.route.transportType) + ' · ' + s.trip.route.nameEn : 'Leg ' + s.position}${s.trip?.startTime ? ' · ' + T.time(s.trip.startTime) : ''} · ${T.money(s.price)}`)));
    $('#sumDep').textContent = segs[0]?.trip?.startTime ? T.fmt(segs[0].trip.startTime) : '–';
    $('#sumArr').textContent = segs[segs.length - 1]?.trip?.endTime ? T.fmt(segs[segs.length - 1].trip.endTime) : '–';
    $('#sumTransfers').textContent = Math.max(0, segs.length - 1);
    $('#sumTotal').textContent = T.money(b.totalCost);
    clearInterval(holdTimer);
    const paint = () => {
      const left = Math.max(0, new Date(b.expiresAt) - Date.now());
      $('#holdNote').hidden = false;
      $('#holdNote').textContent = left ? `⏳ Seats held for ${Math.floor(left / 60000)}:${String(Math.floor(left / 1000) % 60).padStart(2, '0')}` : 'The hold has expired. Please search again.';
      if (!left) { clearInterval(holdTimer); payBtn.disabled = true; }
    };
    if (b.expiresAt) { paint(); holdTimer = setInterval(paint, 1000); }
    refreshPayButton();
  }

  // ---------------------------------------------------------------- start
  loadPayment();
  if (params.get('pay')) {
    loadPending(params.get('pay')).catch(e => banner('error', e.message));
  } else {
    if (params.get('from')) tripForm.elements.from.value = params.get('from');
    if (params.get('to')) tripForm.elements.to.value = params.get('to');
    if (params.get('from') && params.get('to')) search();
    else (params.get('from') ? tripForm.elements.to : tripForm.elements.from).focus();
  }
})();
