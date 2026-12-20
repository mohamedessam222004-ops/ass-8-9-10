// Public journey page: opens when anyone scans the journey QR with a phone camera.
// The QR is <site>/trip.html#ITS3.<token>. The part after # never reaches a web server;
// the token is encrypted (only the ARRIVE server can open it) and the server answers with the trip details only.
(() => {
  const api = window.ArriveAPI, T = window.Tickets, AR = T.ar;
  const tr = (en, ar) => (AR ? ar : en);
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const card = $('trip');
  const fail = msg => { card.replaceChildren(el('p', 'note light', msg)); };

  const token = (location.hash.match(/ITS3\.[A-Za-z0-9_-]{70}/) || [])[0];
  if (!token) return fail(tr('This link is not a valid ARRIVE ticket.', 'اللينك ده مش تذكرة ARRIVE صالحة.'));

  const STATE = {
    valid_now: ['ok', tr('✔ Valid now', '✔ صالحة دلوقتي')],
    on_board: ['ok', tr('● On board', '● في الرحلة')],
    upcoming: ['soon', tr('⏳ Not open yet', '⏳ لسه مفتحتش')],
    completed: ['done', tr('Journey completed', 'الرحلة خلصت')],
    expired: ['bad', tr('⌛ Expired', '⌛ منتهية')],
    cancelled: ['bad', tr('✖ Cancelled – refunded', '✖ اتلغت – الفلوس رجعت')],
  };

  // Picture + label for each kind of transport (mode comes from the server: metro, monorail, lrt, enr, hsr, brt, bus)
  const MODES = {
    metro: ['metro.jpg', 'Metro', 'مترو'],
    monorail: ['monorail.png', 'Monorail', 'مونوريل'],
    lrt: ['metro.jpg', 'LRT', 'القطار الخفيف'],
    enr: ['train.webp', 'Train', 'قطار'],
    train: ['train.webp', 'Train', 'قطار'],
    hsr: ['trainn.webp', 'High-speed train', 'القطار السريع'],
    brt: ['bus.webp', 'BRT bus', 'أتوبيس BRT'],
    bus: ['bus.webp', 'Bus', 'أتوبيس'],
  };
  const modeTag = mode => {
    const m = MODES[String(mode || '').toLowerCase()];
    if (!m) return null;
    const box = el('div', 'trip-mode');
    const img = el('img');
    img.src = 'images/' + m[0]; img.alt = tr(m[1], m[2]); img.loading = 'lazy'; img.decoding = 'async';
    img.onerror = () => img.remove();
    box.append(img, el('span', '', tr(m[1], m[2])));
    return box;
  };

  api.post('/journey/pass/view', { token }, { auth: false }).then(d => {
    const [cls, label] = STATE[d.state] || STATE.expired;
    const first = d.legs[0], last = d.legs[d.legs.length - 1];
    const nm = o => (AR && o?.nameAr) || o?.name || '';
    const r0 = d.rail?.[0];
    const title = r0 ? `${nm(r0.from)} ${AR ? '←' : '→'} ${nm(r0.to)}` : `${first?.from?.name ?? ''} ${AR ? '←' : '→'} ${last?.to?.name ?? ''}`;
    const out = [el('h3', '', title)];
    if (d.passengerName) {
      const who = el('div', 'trip-who');
      who.append(el('small', '', tr('Passenger', 'اسم الراكب')), el('b', '', d.passengerName));
      out.push(who);
    }
    out.push(el('span', 'trip-state ' + cls, label));

    if (d.rail?.length) {
      d.rail.forEach(l => {
        const box = el('div', 'rail-tk-leg');
        const pic = modeTag('enr');
        if (pic) box.append(pic);
        box.append(
          el('div', 'rail-tk-dir', `${l.direction === 'return' ? tr('Return', 'العودة') : tr('Going', 'الذهاب')} · ${l.travelDate}`),
          el('div', 'rail-tk-train', `🚆 ${tr('Train', 'قطار')} ${l.train} · ${AR ? l.typeNameAr : l.typeName}`),
          el('div', 'rail-tk-route', `${l.departTime ?? ''} ${nm(l.from)} ${AR ? '←' : '→'} ${l.arriveTime ?? ''} ${nm(l.to)}`),
          el('div', 'rail-tk-class', `${AR ? l.classNameAr : l.className} · ${l.seats.map(s => tr(`Coach ${s.coach} Seat ${s.seat}`, `عربة ${s.coach} مقعد ${s.seat}`)).join(', ')}`)
        );
        out.push(box);
      });
    } else {
      const legs = el('ol', 'tlegs');
      d.legs.forEach(l => {
        const li = el('li', 'leg-' + l.state);
        const when = l.plannedBoardAt ? `${T.time(l.plannedBoardAt)} – ${T.time(l.plannedAlightAt)}` : '';
        const st = l.state === 'done' ? tr(' ✔ done', ' ✔ خلصت') : l.state === 'inside' ? tr(' ● on board', ' ● راكب') : '';
        const pic = modeTag(l.mode);
        if (pic) li.append(pic);
        li.append(el('span', '', `${l.position}. ${l.from?.name} → ${l.to?.name}${l.seatNumber ? tr(` · seat ${l.seatNumber}`, ` · مقعد ${l.seatNumber}`) : ''}`), el('small', '', when + st));
        legs.append(li);
      });
      out.push(legs);
    }
    out.push(el('div', 'trip-meta', tr(`Valid ${T.fmt(d.validFrom)} – ${T.time(d.validUntil)}`, `صالحة من ${T.fmt(d.validFrom)} لحد ${T.time(d.validUntil)}`)));
    card.replaceChildren(...out);
  }).catch(e => fail(e.status === 404 ? tr('Ticket not found.', 'التذكرة مش موجودة.') : e.message));
})();
