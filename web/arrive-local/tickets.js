// My Tickets: journey passes from the backend (one QR per journey), bookings waiting for payment, cancel and rate.
(() => {
  if (!window.ArriveAuth.getSession()) return;
  const api = window.ArriveAPI, T = window.Tickets;
  const $ = s => document.querySelector(s);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const box = $('#alert'), wrap = $('#tickets');
  const banner = (type, msg) => { box.className = 'alert ' + type; box.textContent = msg; box.hidden = false; };
  const highlight = new URLSearchParams(location.search).get('booking');

  const STATE = {
    active: p => p.inside ? ['valid', 'On board'] : p.validNow ? ['valid', 'Valid now'] : new Date(p.validFrom) > new Date() ? ['soon', 'Opens ' + T.fmt(p.validFrom)] : ['expired', 'Expired'],
    completed: () => ['used', 'Completed'],
    expired: () => ['expired', 'Expired'],
    cancelled: () => ['expired', 'Cancelled'],
  };

  async function load() {
    try {
      const [{ passes }, pending] = await Promise.all([api.get('/journey/pass'), api.get('/booking?status=pending&limit=20')]);
      renderPending(pending.bookings || []);
      wrap.replaceChildren();
      if (highlight && passes.some(p => p.bookingId === highlight)) banner('success', 'Payment successful! Your ticket is ready. Show the QR code at the station gate.');
      if (!passes.length) {
        const e = el('div', 'empty'); e.append(el('h3', '', 'No tickets yet'), el('p', '', 'Plan a trip or ask the assistant to book one for you.'));
        wrap.append(e); return;
      }
      passes.sort((a, b) => (b.bookingId === highlight) - (a.bookingId === highlight) || (a.status === 'active' ? 0 : 1) - (b.status === 'active' ? 0 : 1) || new Date(b.validFrom) - new Date(a.validFrom));
      for (const p of passes) wrap.append(await card(p));
    } catch (e) { wrap.replaceChildren(el('p', 'note light', e.message)); }
  }

  function renderPending(list) {
    $('#pendingWrap').hidden = !list.length;
    $('#pending').replaceChildren(...list.map(b => {
      const row = el('div', 'pending');
      const left = Math.max(0, Math.round((new Date(b.expiresAt) - Date.now()) / 60000));
      row.append(el('div', '', `${T.money(b.totalCost)} · ${(b.segments || []).length} leg(s) · held for ${left} more min`));
      const pay = el('a', 'btn', 'Pay now'); pay.href = 'checkout.html?pay=' + encodeURIComponent(b.id);
      const cancel = el('button', 'btn alt', 'Cancel'); cancel.type = 'button';
      cancel.onclick = () => cancelBooking(b.id, cancel);
      const acts = el('div', 'acts'); acts.append(pay, cancel); row.append(acts);
      return row;
    }));
  }

  async function cancelBooking(id, btn) {
    if (!confirm('Cancel this booking? The QR stops working right away and, if it was paid, the money goes back to your ARRIVE wallet now.')) return;
    btn.disabled = true;
    try {
      const { refund } = await api.patch(`/booking/${id}/cancel`);
      banner('success', refund?.refunded
        ? `Booking cancelled. ${T.money(refund.amount)} was refunded to your wallet${refund.walletBalance != null ? ` (balance now ${T.money(refund.walletBalance)})` : ''}. The QR no longer works.`
        : 'Booking cancelled.');
      load();
    }
    catch (e) { banner('error', e.message); btn.disabled = false; }
  }

  async function card(p) {
    const [cls, label] = (STATE[p.status] || STATE.expired)(p);
    const c = el('article', 'ticket' + (p.bookingId === highlight ? ' new' : '') + (p.status !== 'active' ? ' inactive' : ''));
    const canvas = el('canvas'); canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'Journey QR code');
    let payload = null;
    if (p.status === 'active') {
      try { payload = (await api.get('/journey/pass/booking/' + p.bookingId)).qr.payload; T.drawQR(canvas, payload, 460); }
      catch { canvas.hidden = true; }
    } else canvas.hidden = true;

    const first = p.legs[0], last = p.legs[p.legs.length - 1];
    const r0 = p.rail?.[0], st = o => (T.ar && o?.nameAr) || o?.name || '';
    const title = r0
      ? `${st(r0.from)} ${T.ar ? '←' : '→'} ${st(r0.to)}${p.rail.length > 1 ? (T.ar ? ' (ذهاب وعودة)' : ' (round trip)') : ''}`
      : `${first?.from?.name ?? ''} → ${last?.to?.name ?? ''}`;
    c.append(canvas, el('h3', '', title));
    const legs = el('ol', 'tlegs');
    p.legs.forEach(l => {
      const li = el('li', 'leg-' + l.state);
      li.append(el('span', '', `${l.from?.name} → ${l.to?.name}`), el('small', '', `${l.plannedBoardAt ? T.time(l.plannedBoardAt) : ''} ${l.state === 'done' ? '✔ done' : l.state === 'inside' ? '● on board' : ''}`));
      legs.append(li);
    });
    if (p.rail?.length) c.append(railBlock(p.rail)); else c.append(legs);
    c.append(el('span', 'badge ' + cls, label), el('div', 'meta', `Valid ${T.fmt(p.validFrom)} – ${T.time(p.validUntil)}`));

    const row = el('div', 'tbtns');
    if (payload) {
      const dl = el('button', '', '⬇ Save QR'), pr = el('button', '', '🖨 Print');
      dl.type = pr.type = 'button';
      dl.onclick = () => { const big = el('canvas'); T.drawQR(big, payload, 900); T.download(big, `ARRIVE-journey-${p.bookingId.slice(0, 8)}.png`); };
      pr.onclick = () => { c.classList.add('printing'); window.print(); c.classList.remove('printing'); };
      row.append(dl, pr);
    }
    if (p.status === 'active' && !p.enteredAt) {
      const cancel = el('button', '', '✖ Cancel'); cancel.type = 'button';
      cancel.onclick = () => cancelBooking(p.bookingId, cancel);
      row.append(cancel);
    }
    c.append(row);
    if (p.status === 'completed' || (p.status === 'active' && new Date(p.plannedEnd) < new Date())) c.append(await reviewBox(p.bookingId));
    return c;
  }

  // ENR train ticket: for each direction the train, class, date and times, then coach + seat per passenger
  function railBlock(legs) {
    const AR = T.ar, tr = (en, ar) => (AR ? ar : en), nm = o => (AR && o?.nameAr) || o?.name || '';
    const box = el('div', 'rail-tk');
    legs.forEach(l => {
      const back = l.direction === 'return';
      const leg = el('div', 'rail-tk-leg');
      const day = new Date(l.travelDate + 'T12:00:00').toLocaleDateString(AR ? 'ar-EG-u-nu-latn' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
      leg.append(
        el('div', 'rail-tk-dir', `${back ? tr('Return', 'العودة') : tr('Going', 'الذهاب')} · ${day}`),
        el('div', 'rail-tk-train', `🚆 ${tr('Train', 'قطار')} ${l.train} · ${AR ? l.typeNameAr : l.typeName}`),
        el('div', 'rail-tk-route', `${l.departTime ?? ''} ${nm(l.from)}  ${AR ? '←' : '→'}  ${l.arriveTime ?? ''}${l.arrivesNextDay ? ' +1' : ''} ${nm(l.to)}`),
        el('div', 'rail-tk-class', AR ? l.classNameAr : l.className)
      );
      const seats = el('ul', 'rail-tk-seats');
      l.seats.forEach((s, i) => {
        const li = el('li');
        li.append(el('small', '', tr(`Passenger ${i + 1}`, `راكب ${i + 1}`)), el('b', '', tr(`Coach ${s.coach} · Seat ${s.seat}`, `عربة ${s.coach} · مقعد ${s.seat}`)));
        seats.append(li);
      });
      leg.append(seats);
      box.append(leg);
    });
    return box;
  }

  // rating after the trip (1-5 stars + optional comment)
  async function reviewBox(bookingId) {
    const r = el('div', 'review');
    let info; try { info = await api.get(`/booking/${bookingId}/review`); } catch { return r; }
    if (info.review) { r.append(el('div', 'stars done', '★'.repeat(info.review.rating) + '☆'.repeat(5 - info.review.rating)), el('small', '', 'Thanks for your rating')); return r; }
    if (!info.canReview) return r;
    let rating = 0;
    const stars = el('div', 'stars');
    for (let i = 1; i <= 5; i++) {
      const s = el('button', '', '☆'); s.type = 'button'; s.setAttribute('aria-label', i + ' stars');
      s.onclick = () => { rating = i; [...stars.children].forEach((b, j) => b.textContent = j < i ? '★' : '☆'); };
      stars.append(s);
    }
    const comment = el('input'); comment.placeholder = 'Tell us about your trip (optional)'; comment.maxLength = 1000;
    const send = el('button', 'btn', 'Send rating'); send.type = 'button';
    send.onclick = async () => {
      if (!rating) return banner('info', 'Choose 1 to 5 stars first.');
      send.disabled = true;
      try { await api.post(`/booking/${bookingId}/review`, { rating, ...(comment.value.trim() && { comment: comment.value.trim() }) }); r.replaceChildren(el('div', 'stars done', '★'.repeat(rating) + '☆'.repeat(5 - rating)), el('small', '', 'Thanks for your rating')); }
      catch (e) { banner('error', e.message); send.disabled = false; }
    };
    r.append(el('small', '', 'How was your trip?'), stars, comment, send);
    return r;
  }

  load();
})();
