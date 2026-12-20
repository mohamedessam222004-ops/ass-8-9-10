// Wallet & Payments: balance, top up (saved method / new card / mobile wallet), saved methods, recent activity.
(() => {
  if (!window.ArriveAuth.getSession()) return;
  const api = window.ArriveAPI, G = window.PaymentGateway, T = window.Tickets;
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const box = $('#alert'), form = $('#topupForm'), btn = $('#topupBtn');
  const banner = (type, msg) => { box.className = 'alert ' + type; box.textContent = msg; box.hidden = false; box.scrollIntoView({ block: 'nearest' }); };
  const back = new URLSearchParams(location.search).get('back');
  if (back && /^[\w-]+\.html([?#].*)?$/.test(back)) { $('#backRow').hidden = false; $('#backLink').href = back; }

  const REASON = { card_declined: 'The bank declined the card.', insufficient_funds: 'The card does not have enough funds.', expired_card: 'This card has expired.', invalid_token: 'The card could not be verified.' };
  const PROVIDER = { visa: 'Visa', mastercard: 'Mastercard', meeza: 'Meeza', vodafone_cash: 'Vodafone Cash', orange_cash: 'Orange Cash', etisalat_cash: 'e& money', we_pay: 'WE Pay', instapay: 'InstaPay', e_wallet: 'e-Wallet' };
  const TX = { topup: 'Wallet top up', booking_payment: 'Trip payment', refund: 'Refund (cancelled trip)', loyalty_reward: '⭐ Reward points bonus' };
  let methods = [];

  async function load() {
    try {
      const [txs, list, loyalty] = await Promise.all([api.get('/payment/wallet/transactions?limit=15'), api.get('/payment/methods'), api.get('/user/loyalty').catch(() => null)]);
      if (loyalty) renderLoyalty(loyalty);
      $('#balance').textContent = T.money(txs.balance);
      methods = list;
      renderMethods(); renderTx(txs.transactions);
    } catch (e) { banner('error', e.message); }
  }

  function renderLoyalty(l) {
    $('#points').textContent = l.points;
    $('#pointsBar').style.width = Math.min(100, (l.points / l.rewardEvery) * 100) + '%';
    $('#pointsNext').textContent = `${l.pointsToNextReward} more points to your next EGP ${l.rewardEgp}`;
    $('#pointsTotal').hidden = !l.totalRewardsEgp;
    $('#pointsTotal').textContent = `Rewards earned so far: EGP ${l.totalRewardsEgp}`;
  }

  function renderMethods() {
    const ul = $('#methods');
    $('#savedOpt').hidden = !methods.length;
    if (!methods.length && form.elements.method.value === 'saved') { form.querySelector('[value=card]').checked = true; form.querySelector('[value=card]').dispatchEvent(new Event('change')); }
    form.elements.savedId.replaceChildren(...methods.map(m => new Option(`${PROVIDER[m.provider] || m.provider} •••• ${m.last4 || ''}`, m.id)));
    if (!methods.length) { ul.replaceChildren(el('li', 'note', 'No saved methods yet. A card you use for a top up or a trip is saved here.')); return; }
    ul.replaceChildren(...methods.map(m => {
      const li = el('li');
      li.append(el('span', '', `${m.type === 'card' ? '💳' : '📱'} ${PROVIDER[m.provider] || m.provider} •••• ${m.last4 || ''}${m.expMonth ? ` · ${String(m.expMonth).padStart(2, '0')}/${String(m.expYear).slice(-2)}` : ''}`));
      const acts = el('span', 'acts');
      if (m.isDefault) acts.append(el('em', 'chip', 'Default'));
      else { const d = el('button', 'link-btn', 'Make default'); d.type = 'button'; d.onclick = () => act(() => api.patch(`/payment/methods/${m.id}/default`), 'Default method updated.'); acts.append(d); }
      const rm = el('button', 'link-btn danger', 'Remove'); rm.type = 'button';
      rm.onclick = () => confirm('Remove this payment method?') && act(() => api.del(`/payment/methods/${m.id}`), 'Payment method removed.');
      acts.append(rm); li.append(acts);
      return li;
    }));
  }
  async function act(fn, ok) { try { await fn(); banner('success', ok); load(); } catch (e) { banner('error', e.message); } }

  function renderTx(list) {
    const ul = $('#tx');
    if (!list.length) { ul.replaceChildren(el('li', 'note', 'No activity yet.')); return; }
    ul.replaceChildren(...list.map(t => {
      const li = el('li');
      const credit = t.type === 'credit';
      li.append(el('span', '', `${TX[t.reason] || t.reason}`), el('small', '', T.fmt(t.createdAt)), el('b', credit ? 'plus' : 'minus', `${credit ? '+' : '−'} ${T.money(t.amount)}`));
      return li;
    }));
  }

  // ---- form
  const sections = { saved: $('#savedFields'), card: $('#cardFields'), mwallet: $('#mwalletFields') };
  form.querySelectorAll('[name=method]').forEach(r => r.addEventListener('change', () => {
    form.querySelectorAll('.method').forEach(l => l.classList.toggle('on', l.querySelector('input').checked));
    Object.entries(sections).forEach(([k, s]) => s.hidden = k !== form.elements.method.value);
  }));
  $('#presets').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { form.elements.amount.value = b.dataset.v; updateBtn(); } });
  const updateBtn = () => { const v = Number(form.elements.amount.value); btn.textContent = v ? `Top up ${T.money(v)}` : 'Top up'; };
  form.elements.amount.addEventListener('input', updateBtn);
  const digits = v => v.replace(/\D/g, '');
  form.elements.number.addEventListener('input', e => { e.target.value = digits(e.target.value).slice(0, 19).replace(/(\d{4})(?=\d)/g, '$1 '); });
  form.elements.expiry.addEventListener('input', e => { const d = digits(e.target.value).slice(0, 4); e.target.value = d.length > 2 ? d.slice(0, 2) + '/' + d.slice(2) : d; });
  form.elements.cvc.addEventListener('input', e => { e.target.value = digits(e.target.value).slice(0, 4); });
  form.elements.phone.addEventListener('input', e => { e.target.value = digits(e.target.value).slice(0, 11); });
  const setErr = (name, msg) => { const f = form.querySelector(`[data-f="${name}"]`); if (!f) return; f.classList.toggle('err', !!msg); $('.msg', f).textContent = msg || ''; };

  form.addEventListener('submit', async e => {
    e.preventDefault(); box.hidden = true; form.querySelectorAll('[data-f]').forEach(f => setErr(f.dataset.f));
    const amount = Number(form.elements.amount.value);
    if (!(amount >= 10 && amount <= 5000)) { setErr('amount', 'Enter an amount between 10 and 5,000.'); return; }
    btn.disabled = true; btn.classList.add('loading'); btn.textContent = 'Processing…';
    try {
      let paymentMethodId = form.elements.savedId.value;
      const m = form.elements.method.value;
      if (m !== 'saved') {
        const details = m === 'card'
          ? { name: form.elements.name.value, number: form.elements.number.value, expiry: form.elements.expiry.value, cvc: form.elements.cvc.value }
          : { provider: form.elements.provider.value, phone: form.elements.phone.value };
        paymentMethodId = (await G.saveMethod(api, m === 'card' ? 'card' : 'wallet', details)).id;
        ['number', 'cvc', 'expiry', 'name', 'phone'].forEach(n => form.elements[n].value = '');
      }
      const r = await api.post('/payment/wallet/topup', { amount, paymentMethodId });
      banner('success', `Done! ${T.money(amount)} added. New balance ${T.money(r.wallet?.balance ?? 0)}.` + (back ? ' You can go back to your trip now.' : ''));
      form.elements.amount.value = ''; load();
    } catch (err) {
      if (err.errors) { Object.entries(err.errors).forEach(([k, v]) => setErr(k, v)); banner('error', 'Please check your payment details.'); }
      else banner('error', REASON[err.details?.reason] || err.message || 'Top up failed.');
      load();
    } finally { btn.disabled = false; btn.classList.remove('loading'); updateBtn(); }
  });

  load();
})();
