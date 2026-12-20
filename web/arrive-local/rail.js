// ENR train tickets, in the same steps as the railway's own booking site:
// 1) one way / round trip, from, to, departure (+ return) date, passengers, class, train number
// 2) choose a train and class for each direction (times, duration, distance, price, free seats)
// 3) choose a coach and a seat for every passenger
// 4) book (seats are held) and pay on the payment page, then one QR for the whole trip
// URL: rail.html?from=CAI&to=ALX&date=2026-12-20 (auto search)
(() => {
  if (!window.ArriveAuth.getSession()) return; // auth.js is sending this visitor to the sign-in page
  const api = window.ArriveAPI, T = window.Tickets, AR = T.ar;
  const tr = (en, ar) => (AR ? ar : en);
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const nm = o => (AR && o?.nameAr) || o?.name || '';
  const money = n => (AR ? `${n} جنيه` : `EGP ${n}`);
  const mins = m => { const h = Math.floor(m / 60), r = m % 60; return AR ? `${h ? h + ' س ' : ''}${r ? r + ' د' : ''}`.trim() : `${h ? h + 'h ' : ''}${r ? r + 'm' : ''}`.trim(); };
  const dayName = ymd => new Date(ymd + 'T12:00:00').toLocaleDateString(AR ? 'ar-EG-u-nu-latn' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  const box = $('#alert');
  const banner = (type, msg) => { box.className = 'alert ' + type; box.textContent = msg; box.hidden = false; box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
  const form = $('#rlSearch');
  const params = new URLSearchParams(location.search);

  // state: the search, the chosen train+class per leg, and the chosen seats per leg
  const S = { search: null, legs: [], active: 0, sort: 'time', seatLeg: 0, coach: null, maps: {} };

  // ---------------------------------------------------------------- step indicator
  const step = n => document.querySelectorAll('.rl-steps li').forEach(li => { const k = Number(li.dataset.step); li.classList.toggle('on', k === n); li.classList.toggle('done', k < n); });

  // ---------------------------------------------------------------- search form
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
  const plus = (ymd, n) => new Date(Date.parse(ymd + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  ['date', 'returnDate'].forEach(n => { form.elements[n].min = today; form.elements[n].max = plus(today, 30); });
  form.elements.date.value = params.get('date') || today;

  form.querySelectorAll('[name=tripType]').forEach(r => r.addEventListener('change', () => {
    const round = form.elements.tripType.value === 'round';
    form.querySelectorAll('.rl-trip label').forEach(l => l.classList.toggle('on', l.querySelector('input').checked));
    $('#rlReturnRow').hidden = !round;
    if (round && !form.elements.returnDate.value) form.elements.returnDate.value = plus(form.elements.date.value || today, 2);
  }));
  form.elements.date.addEventListener('change', () => { if (form.elements.returnDate.value && form.elements.returnDate.value < form.elements.date.value) form.elements.returnDate.value = form.elements.date.value; form.elements.returnDate.min = form.elements.date.value; });

  let stations = [];
  async function loadStations() {
    const data = await api.get('/rail/stations', { auth: false });
    stations = data.stations.filter(s => s.trains > 0);
    for (const name of ['from', 'to']) {
      const sel = form.elements[name];
      sel.replaceChildren(new Option(name === 'from' ? tr('Choose the departure station', 'اختار محطة القيام') : tr('Choose the arrival station', 'اختار محطة الوصول'), ''), ...stations.map(s => new Option(nm(s), s.code)));
    }
    $('#rlSources').textContent = tr('Timetable and fares: ENR timetable as published in the press, ', 'المواعيد والأسعار: جدول السكة الحديد المنشور في الصحف، ') + data.sources.map(s => `${s.source} (${s.date})`).join(' · ');
    const classes = (await api.get('/rail/trains', { auth: false })).classes;
    form.elements.class.replaceChildren(new Option(tr('All classes', 'كل الدرجات'), 'all'), ...classes.map(c => new Option(nm(c), c.code)));
  }
  // the train numbers that run between the two chosen stations AND have the chosen class (asked from the backend,
  // so the list always matches the timetable the search uses)
  let trainsReq = 0;
  async function loadTrainNumbers() {
    const from = form.elements.from.value, to = form.elements.to.value, cls = form.elements.class.value, sel = form.elements.train;
    const keep = sel.value, req = ++trainsReq;
    const route = from && to && from !== to;
    const q = new URLSearchParams({ ...(route && { from, to }), ...(cls && cls !== 'all' && { class: cls }) });
    sel.disabled = true;
    sel.replaceChildren(new Option(tr('Loading trains…', 'بنجيب القطارات…'), ''));
    let data;
    try { data = await api.get('/rail/trains?' + q, { auth: false }); }
    catch { if (req === trainsReq) { sel.replaceChildren(new Option(tr('Any train', 'أي قطار'), '')); sel.disabled = false; } return; }
    if (req !== trainsReq) return; // a newer choice is already loading
    const trains = data.trains.sort((a, b) => (route ? a.boardTime.localeCompare(b.boardTime) : Number(a.number) - Number(b.number)));
    const head = !trains.length
      ? new Option(data.withChange ? tr('Trains with a change (shown in the results)', 'قطارات بتغيير (هتظهر في النتايج)') : cls !== 'all' ? tr('No train has this class on this route', 'مفيش قطار فيه الدرجة دي على الخط ده') : tr('No trains', 'مفيش قطارات'), '')
      : new Option(tr(`Any train (${trains.length})`, `أي قطار (${trains.length})`), '');
    sel.replaceChildren(head, ...trains.map(t => new Option(
      route
        ? `${t.number} – ${AR ? t.typeNameAr : t.typeName} · ${t.boardTime} ${AR ? '←' : '→'} ${t.alightTime}${t.days ? tr(' (some days)', ' (مش يومي)') : ''}`
        : `${t.number} – ${AR ? t.typeNameAr : t.typeName} (${t.departTime} ${nm(t.from)} ${AR ? '←' : '→'} ${nm(t.to)})`,
      t.number)));
    sel.value = trains.some(t => t.number === keep) ? keep : '';
    sel.disabled = false;
    // classes that no train on this route has are marked (still selectable, the list above then says so)
    if (route) for (const o of form.elements.class.options) {
      if (o.value === 'all') continue;
      o.dataset.label ??= o.textContent;
      o.textContent = data.availableClasses.includes(o.value) ? o.dataset.label : `${o.dataset.label} ${tr('(none on this route)', '(مش موجودة على الخط ده)')}`;
    }
  }
  form.elements.from.addEventListener('change', loadTrainNumbers);
  form.elements.to.addEventListener('change', loadTrainNumbers);
  form.elements.class.addEventListener('change', loadTrainNumbers);
  $('#rlSwap').addEventListener('click', () => { const f = form.elements.from, t = form.elements.to; [f.value, t.value] = [t.value, f.value]; loadTrainNumbers(); });

  const setErr = (name, msg) => { const f = form.querySelector(`[data-f="${name}"]`); if (!f) return; f.classList.toggle('err', !!msg); $('.msg', f).textContent = msg || ''; };

  form.addEventListener('submit', async e => {
    e.preventDefault(); box.hidden = true;
    ['from', 'to', 'date', 'returnDate'].forEach(n => setErr(n));
    const v = Object.fromEntries(new FormData(form));
    if (!v.from) return setErr('from', tr('Choose the departure station.', 'اختار محطة القيام.'));
    if (!v.to) return setErr('to', tr('Choose the arrival station.', 'اختار محطة الوصول.'));
    if (v.from === v.to) return setErr('to', tr('Choose a different station.', 'اختار محطة مختلفة.'));
    if (!v.date) return setErr('date', tr('Choose the departure date.', 'اختار تاريخ السفر.'));
    if (v.tripType === 'round' && !v.returnDate) return setErr('returnDate', tr('Choose the return date.', 'اختار تاريخ العودة.'));
    if (v.tripType === 'round' && v.returnDate < v.date) return setErr('returnDate', tr('The return date must be after the departure date.', 'تاريخ العودة لازم يكون بعد تاريخ السفر.'));
    const q = new URLSearchParams({ from: v.from, to: v.to, date: v.date, passengers: v.passengers, tripType: v.tripType, ...(v.tripType === 'round' && { returnDate: v.returnDate }), ...(v.class !== 'all' && { class: v.class }), ...(v.train && { train: v.train }) });
    const btn = $('#rlFind'); btn.disabled = true; btn.classList.add('loading'); btn.textContent = tr('Searching…', 'بندوّر…');
    try {
      S.search = await api.get('/rail/search?' + q, { auth: false });
      let moved = null;
      for (let k = 1; k <= 3 && !S.search.outbound.length && v.tripType !== 'round' && !v.train; k++) {
        const d = plus(v.date, k);
        if (d > plus(today, 30)) break;
        q.set('date', d);
        const next = await api.get('/rail/search?' + q, { auth: false });
        if (next.outbound.length) { S.search = next; moved = d; form.elements.date.value = d; }
      }
      S.legs = [{ dir: 'outbound', list: S.search.outbound, pick: null }, ...(S.search.tripType === 'round' ? [{ dir: 'return', list: S.search.return, pick: null }] : [])];
      S.active = 0; S.maps = {};
      $('#rlSeats').hidden = true;
      renderResults(); renderSummary(); step(2);
      $('#rlResults').scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (moved) banner('info', tr(`No trains left on ${dayName(v.date)} between these stations: showing ${dayName(moved)}.`, `مفيش قطارات باقية يوم ${dayName(v.date)} بين المحطتين دول: دي قطارات يوم ${dayName(moved)}.`));
    } catch (err) { banner('error', err.message); }
    finally { btn.disabled = false; btn.classList.remove('loading'); btn.textContent = tr('Search trains', 'ابحث عن القطارات'); }
  });

  // ---------------------------------------------------------------- 2. trains
  const legTitle = (leg) => {
    const s = S.search, back = leg.dir === 'return';
    const a = back ? s.to : s.from, b = back ? s.from : s.to;
    return `${back ? tr('Return', 'العودة') : tr('Going', 'الذهاب')}: ${nm(a)} ${AR ? '←' : '→'} ${nm(b)} · ${dayName(back ? s.returnDate : s.date)}`;
  };
  function legTabs(wrap, current, onPick) {
    wrap.replaceChildren(...S.legs.map((leg, i) => {
      const b = el('button', 'rl-legtab' + (i === current ? ' on' : '') + (leg.pick ? ' done' : ''), legTitle(leg));
      b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', i === current);
      if (leg.pick) b.append(el('small', '', `${tr('Train', 'قطار')} ${leg.pick.train.train} · ${nm(leg.pick.cls)}`));
      b.addEventListener('click', () => onPick(i));
      return b;
    }));
  }
  const cheapest = t => Math.min(...t.classes.map(c => c.price));
  function renderResults() {
    $('#rlResults').hidden = false;
    legTabs($('#rlResults .rl-legtabs'), S.active, i => { S.active = i; renderResults(); });
    const leg = S.legs[S.active], wrap = $('#rlTrains');
    const pax = S.search.passengers;
    const list = [...leg.list].sort({ time: (a, b) => new Date(a.departAt) - new Date(b.departAt), duration: (a, b) => a.durationMinutes - b.durationMinutes, price: (a, b) => cheapest(a) - cheapest(b) }[S.sort]);
    if (!list.length) { wrap.replaceChildren(el('p', 'rl-empty', tr('No trains on this day between these stations (or the ones left today have already gone). Try another date or station.', 'مفيش قطارات في اليوم ده بين المحطتين دول (أو القطارات الباقية النهارده مشيت). جرّب يوم أو محطة تانية.'))); return; }
    wrap.replaceChildren(...list.map(t => {
      const card = el('article', 'rl-train' + (leg.pick?.train.train === t.train ? ' on' : ''));
      const head = el('div', 'rl-thead');
      const num = el('div', 'rl-num'); num.append(el('b', '', t.train), el('span', 'rl-type t-' + t.type, AR ? t.typeNameAr : t.typeName));
      const times = el('div', 'rl-times');
      const dep = el('div', 'rl-t'); dep.append(el('b', '', t.departTime), el('span', '', nm(t.from)));
      const midText = t.connection
        ? tr(`1 change at ${nm(t.via)}`, `تغيير واحد في ${nm(t.via)}`)
        : t.stops.length - 2 > 0 ? tr(`${t.stops.length - 2} stops`, `${t.stops.length - 2} محطات`) : tr('direct', 'مباشر');
      const mid = el('div', 'rl-mid'); mid.append(el('span', '', mins(t.durationMinutes)), el('i'), el('span', '', `${t.distanceKm} ${tr('km', 'كم')} · ${midText}`));
      const arr = el('div', 'rl-t'); arr.append(el('b', '', t.arriveTime + (t.arrivesNextDay ? ' +1' : '')), el('span', '', nm(t.to)));
      times.append(dep, mid, arr);
      head.append(num, times);
      const route = el('details', 'rl-route');
      if (t.connection) {
        route.append(el('summary', '', tr(`Change at ${nm(t.via)} (${mins(t.changeMinutes)} wait) · the two trains`, `تغيير في ${nm(t.via)} (انتظار ${mins(t.changeMinutes)}) · القطارين`)));
        t.legs.forEach(l => {
          route.append(el('p', '', `${tr('Train', 'قطار')} ${l.train} (${AR ? l.typeNameAr : l.typeName}): ${l.departTime} ${nm(l.from)} ${AR ? '←' : '→'} ${l.arriveTime} ${nm(l.to)}`));
          const ol = el('ol'); l.stops.forEach(s => ol.append(el('li', '', `${s.time}  ${nm(s)}`))); route.append(ol);
        });
      } else {
        route.append(el('summary', '', tr(`Runs ${nm(t.runsFrom)} → ${nm(t.runsTo)} · stops`, `القطار من ${nm(t.runsFrom)} إلى ${nm(t.runsTo)} · المحطات`)));
        const ol = el('ol'); t.stops.forEach(s => ol.append(el('li', '', `${s.time}  ${nm(s)}`))); route.append(ol);
      }
      const classes = el('div', 'rl-classes');
      t.classes.forEach(c => {
        const b = el('button', 'rl-class' + (leg.pick?.train.train === t.train && leg.pick.cls.code === c.code ? ' on' : ''));
        b.type = 'button'; b.disabled = !c.enough;
        b.append(el('span', '', nm(c)), el('b', '', money(c.price) + (c.estimatedPrice ? '*' : '')), el('small', '', c.enough ? tr(`${c.available} seats left`, `متاح ${c.available} مقعد`) : tr('Not enough seats', 'مفيش مقاعد كفاية')));
        b.addEventListener('click', () => choose(t, c));
        classes.append(b);
      });
      card.append(head, classes, route);
      if (t.classes.some(c => c.estimatedPrice)) card.append(el('p', 'note', tr('* Estimated price (not published yet).', '* سعر تقديري (لسه مش منشور).')));
      if (t.days || t.legs?.some(l => l.days)) card.append(el('p', 'note', tr('Runs on some days only.', 'القطار ده مش يومي.')));
      if (t.estimatedTimes) card.append(el('p', 'note', tr('Times at some stations are estimated (the published timetable lists only the end stations).', 'مواعيد بعض المحطات تقديرية (الجدول المنشور فيه محطة البداية والنهاية بس).')));
      return card;
    }));
  }
  document.querySelectorAll('[data-sort]').forEach(b => b.addEventListener('click', () => {
    S.sort = b.dataset.sort; document.querySelectorAll('[data-sort]').forEach(x => x.classList.toggle('on', x === b)); renderResults();
  }));

  function choose(train, cls) {
    const leg = S.legs[S.active];
    const parts = train.connection
      ? train.legs.map((l, k) => ({ train: l, cls: cls.parts[k], seats: [] }))
      : [{ train, cls, seats: [] }];
    leg.pick = { train, cls, parts };
    const next = S.legs.findIndex(l => !l.pick);
    if (next >= 0) { S.active = next; renderResults(); renderSummary(); $('#rlResults').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    renderResults(); renderSummary();
    openSeats(0);
  }
  // every train to choose seats on, in order (a trip with a change has two)
  const seatLegs = () => S.legs.filter(l => l.pick).flatMap(l => l.pick.parts.map((p, k) => ({ ...p, part: p, dir: l.dir, of: l.pick.parts.length, k })));
  function seatTabs(wrap, current) {
    wrap.replaceChildren(...seatLegs().map((s, i) => {
      const b = el('button', 'rl-legtab' + (i === current ? ' on' : '') + (s.seats.length === S.search.passengers ? ' done' : ''),
        `${s.dir === 'return' ? tr('Return', 'العودة') : tr('Going', 'الذهاب')}${s.of > 1 ? ` (${s.k + 1}/${s.of})` : ''}: ${nm(s.train.from)} ${AR ? '←' : '→'} ${nm(s.train.to)}`);
      b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', i === current);
      b.append(el('small', '', `${tr('Train', 'قطار')} ${s.train.train} · ${nm(s.cls)}`));
      b.addEventListener('click', () => openSeats(i));
      return b;
    }));
  }

  // ---------------------------------------------------------------- 3. seats
  async function openSeats(i) {
    S.seatLeg = i; step(3);
    const sec = $('#rlSeats'); sec.hidden = false;
    seatTabs($('#rlSeatTabs'), i);
    const p = seatLegs()[i].part, pax = S.search.passengers;
    $('#rlSeatNote').textContent = tr(`Train ${p.train.train} · ${nm(p.cls)} · choose ${pax} seat${pax > 1 ? 's' : ''}`, `قطار ${p.train.train} · ${nm(p.cls)} · اختار ${pax} ${pax > 1 ? 'مقاعد' : 'مقعد'}`);
    const key = `${p.train.train}|${p.train.travelDate}|${p.cls.code}`;
    try {
      S.maps[key] ??= await api.get(`/rail/seats?${new URLSearchParams({ train: p.train.train, date: p.train.travelDate, from: p.train.from.code, to: p.train.to.code, class: p.cls.code })}`, { auth: false });
    } catch (e) { banner('error', e.message); return; }
    const map = S.maps[key];
    if (!map.coaches.some(c => c.coach === S.coach)) S.coach = (map.coaches.find(c => c.seats.some(s => !s.taken)) || map.coaches[0]).coach;
    const coaches = $('#rlCoaches');
    coaches.replaceChildren(...map.coaches.map(c => {
      const free = c.seats.filter(s => !s.taken).length;
      const b = el('button', 'rl-coach' + (c.coach === S.coach ? ' on' : ''));
      b.type = 'button'; b.append(el('b', '', tr(`Coach ${c.coach}`, `عربة ${c.coach}`)), el('small', '', tr(`${free} free`, `${free} فاضي`)));
      b.addEventListener('click', () => { S.coach = c.coach; openSeats(i); });
      return b;
    }));
    drawCoach(map.coaches.find(c => c.coach === S.coach), p);
    sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function drawCoach(c, part) {
    const wrap = $('#rlSeatMap'), pax = S.search.passengers, mine = part.seats;
    const grid = el('div', 'rl-coachbody' + (c.berths ? ' berths' : ''));
    const [left, right = 0] = c.layout, perRow = left + right;
    grid.style.setProperty('--cols', perRow + 1);
    for (let r = 0; r < c.rows; r++) {
      for (let k = 0; k < perRow; k++) {
        if (k === left) grid.append(el('span', 'aisle'));
        const n = r * perRow + k + 1, s = c.seats[n - 1];
        const isMine = mine.some(m => m.coach === c.coach && m.seat === n);
        const b = el('button', 'seat' + (s.taken ? ' taken' : '') + (isMine ? ' mine' : ''), String(n));
        b.type = 'button'; b.disabled = s.taken;
        b.setAttribute('aria-label', tr(`Coach ${c.coach} seat ${n}`, `عربة ${c.coach} مقعد ${n}`) + (s.taken ? tr(' (taken)', ' (محجوز)') : ''));
        b.addEventListener('click', () => {
          const at = mine.findIndex(m => m.coach === c.coach && m.seat === n);
          if (at >= 0) mine.splice(at, 1);
          else { if (mine.length >= pax) mine.shift(); mine.push({ coach: c.coach, seat: n }); }
          drawCoach(c, part); renderSummary(); seatTabs($('#rlSeatTabs'), S.seatLeg);
          if (mine.length === pax) { const next = seatLegs().findIndex(s => s.seats.length < pax); if (next >= 0 && next !== S.seatLeg) setTimeout(() => openSeats(next), 400); }
        });
        grid.append(b);
      }
    }
    const front = el('div', 'rl-front', tr('▲ Front of the train', '▲ مقدمة القطار'));
    wrap.replaceChildren(front, grid);
  }

  // ---------------------------------------------------------------- summary + book
  function renderSummary() {
    const sum = $('#rlSummary'), pax = S.search?.passengers ?? 1;
    sum.hidden = !S.legs.some(l => l.pick);
    $('#rlSumPax').textContent = pax;
    let total = 0;
    $('#rlSumLegs').replaceChildren(...S.legs.map(leg => {
      const d = el('div', 'rl-sumleg');
      d.append(el('h3', '', legTitle(leg)));
      if (!leg.pick) { d.append(el('p', 'note', tr('Choose a train', 'اختار القطار'))); return d; }
      const { cls } = leg.pick;
      total += cls.price * pax;
      leg.pick.parts.forEach(({ train: t, cls: c, seats }) => d.append(
        el('p', '', `${tr('Train', 'قطار')} ${t.train} (${AR ? t.typeNameAr : t.typeName}) · ${nm(c)}`),
        el('p', '', `${t.departTime} ${nm(t.from)} ${AR ? '←' : '→'} ${t.arriveTime}${t.arrivesNextDay ? ' +1' : ''} ${nm(t.to)}`),
        el('p', '', seats.length ? tr('Seats: ', 'المقاعد: ') + seats.map(s => tr(`coach ${s.coach} seat ${s.seat}`, `عربة ${s.coach} مقعد ${s.seat}`)).join('، ') : tr(`Choose ${pax} seat${pax > 1 ? 's' : ''}`, `اختار ${pax} ${pax > 1 ? 'مقاعد' : 'مقعد'}`))
      ));
      d.append(el('p', 'rl-price', `${money(cls.price)} × ${pax} = ${money(cls.price * pax)}`));
      return d;
    }));
    $('#rlSumTotal').textContent = total ? money(total) : '–';
    const ready = S.legs.length && S.legs.every(l => l.pick && l.pick.parts.every(p => p.seats.length === pax));
    const btn = $('#rlBook');
    btn.disabled = !ready;
    btn.textContent = ready ? tr(`Book and pay ${money(total)}`, `احجز وادفع ${money(total)}`) : !S.legs.every(l => l.pick) ? tr('Choose your train', 'اختار القطار') : tr('Choose your seats', 'اختار المقاعد');
    if (ready) step(4);
  }

  $('#rlBook').addEventListener('click', async () => {
    const btn = $('#rlBook'), pax = S.search.passengers;
    btn.disabled = true; btn.classList.add('loading'); btn.textContent = tr('Holding your seats…', 'بنحجزلك المقاعد…');
    try {
      const res = await api.post('/rail/book', {
        passengers: pax,
        legs: S.legs.flatMap(l => l.pick.parts.map(p => ({ direction: l.dir, train: p.train.train, date: p.train.travelDate, from: p.train.from.code, to: p.train.to.code, class: p.cls.code, seats: p.seats }))),
      });
      location.href = 'checkout.html?pay=' + encodeURIComponent(res.booking.id);
    } catch (e) {
      btn.classList.remove('loading');
      if (e.status === 409 && /seat/i.test(e.message)) {
        banner('error', e.message);
        S.maps = {}; S.legs.forEach(l => l.pick?.parts.forEach(p => (p.seats = [])));
        openSeats(0);
      } else banner('error', e.message || tr('Booking failed, please try again.', 'الحجز مكملش، جرّب تاني.'));
      renderSummary();
    }
  });

  // ---------------------------------------------------------------- start
  loadStations().then(() => {
    // ?from= accepts a station code (CAI), its catalog id (from the Trains popup) or its name
    const code = v => stations.find(s => s.code === String(v).toUpperCase() || String(s.id) === String(v) || s.name === v || s.nameAr === v)?.code;
    if (params.get('from')) form.elements.from.value = code(params.get('from')) || '';
    if (params.get('to')) form.elements.to.value = code(params.get('to')) || '';
    loadTrainNumbers();
    if (form.elements.from.value && form.elements.to.value) form.requestSubmit();
  }).catch(e => banner('error', e.message));
})();
