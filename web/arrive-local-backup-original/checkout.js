(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const G = window.PaymentGateway, T = window.Tickets;
  const session = window.ArriveAuth.getSession();
  if (!session) return; // auth.js is already sending this visitor to the sign-in page
  const form = $('#payForm'), box = $('#alert'), btn = $('#payBtn');
  const banner = (type, msg) => { box.className = 'alert ' + type; box.textContent = msg; box.hidden = false; box.scrollIntoView({ block: 'nearest' }); };

  // ----- which service? ?service=monorail | metro | train | bus  (&type=...&from=...&to=...) -----
  const params = new URLSearchParams(location.search);
  const S = getService(params.get('service'));
  const money = n => `${S.currency} ${n}`;
  document.title = `Buy ${S.name} Ticket – ARRIVE`;
  $('#pageTitle').textContent = `Buy ${S.name} Ticket`;
  $('#pageLead').textContent = `${S.fullName} · pay and get your QR ticket for the station gate`;
  $('#validNote').textContent = `Ticket valid for ${S.validHours} hours from purchase, one entry per ticket.`;
  const others = Object.values(window.SERVICES).filter(s => s.key !== S.key);
  $('#switchLinks').replaceChildren(...others.map(o => { const a = document.createElement('a'); a.className = 'link'; a.href = `checkout.html?service=${o.key}`; a.textContent = `${o.icon} ${o.name}`; return a; })
    .flatMap((a, i) => i ? [' · ', a] : [a]));

  // ----- type (train category / bus type) -----
  const hasTypes = S.types.length > 1;
  $('#typeRow').hidden = !hasTypes;
  if (hasTypes) {
    $('#typeLabel').firstChild.textContent = S.typeLabel;
    S.types.forEach((t, i) => form.elements.type.add(new Option(t.name, i)));
    const q = String(params.get('type') || '').toLowerCase();
    const found = S.types.findIndex(t => t.key === q || t.name.toLowerCase() === q);
    form.elements.type.value = Math.max(found, 0);
  }
  const curType = () => S.types[hasTypes ? +form.elements.type.value : 0];

  // ----- stations, passengers -----
  const idx = (name) => curType().stations.findIndex(s => s.toLowerCase() === String(name || '').toLowerCase());
  function fillStations(from, to) {
    const st = curType().stations;
    ['from', 'to'].forEach(n => { form.elements[n].length = 0; st.forEach((s, i) => form.elements[n].add(new Option(s, i))); });
    form.elements.from.value = Math.max(from, 0);
    form.elements.to.value = to >= 0 ? to : st.length - 1;
    if (form.elements.to.value === form.elements.from.value) form.elements.to.value = form.elements.from.value === '0' ? st.length - 1 : 0; // e.g. a station QR for the last stop
  }
  for (let i = 1; i <= S.maxPassengers; i++) form.elements.pax.add(new Option(i + (i > 1 ? ' passengers' : ' passenger'), i));
  fillStations(idx(params.get('from')), idx(params.get('to')));

  const trip = () => ({ from: +form.elements.from.value, to: +form.elements.to.value, pax: +form.elements.pax.value });
  function summary() {
    const t = trip(), ty = curType(), same = t.from === t.to;
    $('#sumFrom').textContent = ty.stations[t.from]; $('#sumTo').textContent = ty.stations[t.to];
    const fare = same ? 0 : ty.fare(t.from, t.to);
    const est = !same && ty.estimated && ty.estimated(t.from, t.to);
    $('#sumStations').textContent = same ? '–' : Math.abs(t.from - t.to) + 1;
    $('#sumFare').textContent = same ? '–' : (est ? '~' : '') + money(fare);
    $('#sumPax').textContent = t.pax;
    $('#sumTotal').textContent = (est ? '~' : '') + money(fare * t.pax);
    $('#estNote').hidden = !est;
    $('#rowType').hidden = !hasTypes; if (hasTypes) $('#sumType').textContent = ty.name;
    btn.textContent = same ? 'Choose two different stations' : `Pay ${money(fare * t.pax)}`;
    btn.disabled = same;
  }
  form.elements.type.addEventListener('change', () => { // keep the chosen stations when the new type serves them too
    const name = n => form.elements[n].selectedOptions[0]?.textContent;
    fillStations(idx(name('from')), idx(name('to'))); summary();
  });
  form.querySelectorAll('[name=from],[name=to],[name=pax]').forEach(el => el.addEventListener('change', summary));
  summary();

  // ----- payment method -----
  const sections = { card: $('#cardFields'), wallet: $('#walletFields') };
  form.querySelectorAll('[name=method]').forEach(r => r.addEventListener('change', () => {
    form.querySelectorAll('.method').forEach(l => l.classList.toggle('on', l.querySelector('input').checked));
    Object.entries(sections).forEach(([k, el]) => el.hidden = k !== r.form.elements.method.value);
  }));
  const digits = v => v.replace(/\D/g, '');
  form.elements.number.addEventListener('input', e => { e.target.value = digits(e.target.value).slice(0, 19).replace(/(\d{4})(?=\d)/g, '$1 '); });
  form.elements.expiry.addEventListener('input', e => { const d = digits(e.target.value).slice(0, 4); e.target.value = d.length > 2 ? d.slice(0, 2) + '/' + d.slice(2) : d; });
  form.elements.cvc.addEventListener('input', e => { e.target.value = digits(e.target.value).slice(0, 4); });
  form.elements.phone.addEventListener('input', e => { e.target.value = digits(e.target.value).slice(0, 11); });

  const setErr = (name, msg) => { const f = form.querySelector(`[data-f="${name}"]`); if (!f) return; f.classList.toggle('err', !!msg); $('.msg', f).textContent = msg || ''; };
  const clearErr = () => form.querySelectorAll('[data-f]').forEach(f => setErr(f.dataset.f, ''));
  const busy = on => { btn.disabled = on; btn.classList.toggle('loading', on); if (on) btn.textContent = 'Processing payment…'; else summary(); };

  form.addEventListener('submit', async e => {
    e.preventDefault(); box.hidden = true; clearErr();
    if (!window.crypto || !crypto.subtle) return banner('error', 'Secure features are unavailable. Open the site with http://localhost or https://.');
    const t = trip(); if (t.from === t.to) return;
    const method = form.elements.method.value;
    const details = method === 'card'
      ? { name: form.elements.name.value, number: form.elements.number.value, expiry: form.elements.expiry.value, cvc: form.elements.cvc.value }
      : { provider: form.elements.provider.value, phone: form.elements.phone.value };
    const errs = G.validate(method, details);
    if (Object.keys(errs).length) { Object.entries(errs).forEach(([k, m]) => setErr(k, m)); return banner('error', 'Please check your payment details.'); }

    const ty = curType(), typeIdx = S.types.indexOf(ty), fare = ty.fare(t.from, t.to), total = fare * t.pax;
    busy(true);
    try {
      const receipt = await G.charge({ amount: total, currency: S.currency, method, details });
      const order = { id: 'ORD-' + receipt.transactionId.slice(4), userId: session.userId, transactionId: receipt.transactionId, method: receipt.method, brand: receipt.brand, last4: receipt.last4, amount: total, currency: S.currency, service: S.key, paidAt: receipt.paidAt };
      const ticket = await T.createTicket({ service: S.key, typeIdx, userId: session.userId, fromIdx: t.from, toIdx: t.to, passengers: t.pax, fare, total, orderId: order.id });
      T.saveOrder(order);
      ['number', 'cvc', 'expiry', 'name', 'phone'].forEach(n => form.elements[n].value = ''); // wipe sensitive fields
      location.href = 'tickets.html?new=' + encodeURIComponent(ticket.id);
    } catch (err) {
      if (err.errors) Object.entries(err.errors).forEach(([k, m]) => setErr(k, m));
      banner('error', err.message || 'Payment failed. Please try again.');
      busy(false);
    }
  });
})();
