// Mandatory profile after the first sign in: name, date of birth (age), national ID, then a payment method.
// The backend refuses bookings and payments until this is complete (403 profile_incomplete).
(() => {
  if (!window.ArriveAuth.getSession()) return;
  const api = window.ArriveAPI, G = window.PaymentGateway;
  const AR = window.ArrivePrefs?.lang === 'ar';
  const $ = (s, r = document) => r.querySelector(s);
  const box = $('#alert'), details = $('#detailsForm'), pay = $('#payForm');
  const banner = (type, msg) => { box.className = 'alert ' + type; box.textContent = msg; box.hidden = false; box.scrollIntoView({ block: 'nearest' }); };
  const next = (() => { const n = new URLSearchParams(location.search).get('next'); return n && /^[\w-]+\.html([?#].*)?$/.test(n) && !n.startsWith('onboarding') ? n : 'dashboard.html'; })();
  const setErr = (form, name, msg) => { const f = form.querySelector(`[data-f="${name}"]`); if (!f) return; f.classList.toggle('err', !!msg); $('.msg', f).textContent = msg || ''; };
  const clearErr = form => form.querySelectorAll('[data-f]').forEach(f => setErr(form, f.dataset.f));
  let status = null;

  $('#signOut').addEventListener('click', async e => { e.preventDefault(); await window.ArriveAuth.logout(); location.href = 'index.html'; });

  // ---------------------------------------------------------------- national ID helpers (same rules as the backend)
  const GOV = new Set(['01', '02', '03', '04', '11', '12', '13', '14', '15', '16', '17', '18', '19', '21', '22', '23', '24', '25', '26', '27', '28', '29', '31', '32', '33', '34', '35', '88']);
  const toLatin = v => v.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\D/g, '');
  function parseNid(v) {
    const nid = toLatin(v);
    if (nid.length !== 14) return { error: 'National ID must be 14 digits' };
    if (!/^[23]/.test(nid)) return { error: 'National ID must start with 2 or 3' };
    const y = (nid[0] === '2' ? 1900 : 2000) + +nid.slice(1, 3), m = +nid.slice(3, 5), d = +nid.slice(5, 7);
    const date = new Date(Date.UTC(y, m - 1, d));
    if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d || date > new Date()) return { error: 'The birth date inside the national ID is not valid' };
    if (!GOV.has(nid.slice(7, 9))) return { error: 'The governorate code inside the national ID is not valid' };
    return { nid, dob: date.toISOString().slice(0, 10) };
  }
  const ageOf = dob => { const d = new Date(dob + 'T00:00:00Z'), n = new Date(); let a = n.getUTCFullYear() - d.getUTCFullYear(); if (n.getUTCMonth() < d.getUTCMonth() || (n.getUTCMonth() === d.getUTCMonth() && n.getUTCDate() < d.getUTCDate())) a--; return a; };
  const paintAge = () => { const v = details.elements.dateOfBirth.value; $('#ageBox').textContent = v ? (AR ? `${ageOf(v)} سنة` : `${ageOf(v)} years`) : '–'; };

  details.elements.dateOfBirth.max = new Date().toISOString().slice(0, 10);
  details.elements.dateOfBirth.addEventListener('input', paintAge);
  details.elements.nationalId.addEventListener('input', e => {
    e.target.value = toLatin(e.target.value).slice(0, 14);
    setErr(details, 'nationalId');
    if (e.target.value.length === 14) {
      const p = parseNid(e.target.value);
      if (p.error) setErr(details, 'nationalId', p.error);
      else if (!details.elements.dateOfBirth.value) { details.elements.dateOfBirth.value = p.dob; paintAge(); }
      else if (details.elements.dateOfBirth.value !== p.dob) setErr(details, 'nationalId', 'The national ID does not match your date of birth');
    }
  });

  // ---------------------------------------------------------------- steps
  const step = n => {
    details.hidden = n !== 1; pay.hidden = n !== 2;
    $('#stepTab1').classList.toggle('on', n === 1); $('#stepTab2').classList.toggle('on', n === 2);
    $('#stepTab1').classList.toggle('done', n === 2);
  };
  $('#backBtn').addEventListener('click', () => step(1));

  async function load() {
    try {
      status = await api.get('/user/profile-status');
      const p = status.profile;
      if (status.complete) { window.ArriveAuth.markProfileComplete(); location.replace(next); return; }
      const name = [p.firstName, p.lastName].filter(n => n && !/_$/.test(n)).join(' ');
      if (name) details.elements.fullName.value = name;
      if (p.dateOfBirth) { details.elements.dateOfBirth.value = p.dateOfBirth; paintAge(); }
      if (p.nationalId) { details.elements.nationalId.placeholder = p.nationalId; }
      const personalDone = !status.missing.some(m => ['name', 'dateOfBirth', 'nationalId'].includes(m));
      $('#hasMethod').hidden = !p.paymentMethods; $('#methodFields').hidden = !!p.paymentMethods;
      step(personalDone ? 2 : 1);
    } catch (e) { banner('error', e.message); }
  }

  details.addEventListener('submit', async e => {
    e.preventDefault(); box.hidden = true; clearErr(details);
    const fullName = details.elements.fullName.value.trim().replace(/\s+/g, ' ');
    const dateOfBirth = details.elements.dateOfBirth.value;
    const nidRaw = details.elements.nationalId.value;
    const err = {};
    if (fullName.split(' ').length < 2 || fullName.length < 5) err.fullName = 'Enter your first and last name.';
    if (!dateOfBirth) err.dateOfBirth = 'Enter your date of birth.';
    else if (ageOf(dateOfBirth) < 10) err.dateOfBirth = 'Passengers must be at least 10 years old.';
    const alreadyHasNid = status?.profile?.nationalId && !nidRaw;
    if (!alreadyHasNid) {
      const p = parseNid(nidRaw);
      if (p.error) err.nationalId = p.error;
      else if (dateOfBirth && p.dob !== dateOfBirth) err.nationalId = 'The national ID does not match your date of birth';
    }
    if (Object.keys(err).length) { Object.entries(err).forEach(([k, v]) => setErr(details, k, v)); return; }
    const btn = $('#detailsBtn'); btn.disabled = true; btn.classList.add('loading');
    try {
      status = await api.put('/user/onboarding', { fullName, dateOfBirth, ...(!alreadyHasNid && { nationalId: toLatin(nidRaw) }) });
      if (status.complete) return finish();
      $('#hasMethod').hidden = !status.profile.paymentMethods; $('#methodFields').hidden = !!status.profile.paymentMethods;
      step(2);
    } catch (ex) {
      if (ex.details?.field) setErr(details, ex.details.field, ex.message); else banner('error', ex.message);
    } finally { btn.disabled = false; btn.classList.remove('loading'); }
  });

  // ---------------------------------------------------------------- payment method
  const sections = { card: $('#cardFields'), mwallet: $('#mwalletFields') };
  pay.querySelectorAll('[name=method]').forEach(r => r.addEventListener('change', () => {
    pay.querySelectorAll('.method').forEach(l => l.classList.toggle('on', l.querySelector('input').checked));
    Object.entries(sections).forEach(([k, s]) => s.hidden = k !== pay.elements.method.value);
  }));
  const digits = v => v.replace(/\D/g, '');
  pay.elements.number.addEventListener('input', e => { e.target.value = digits(e.target.value).slice(0, 19).replace(/(\d{4})(?=\d)/g, '$1 '); });
  pay.elements.expiry.addEventListener('input', e => { const d = digits(e.target.value).slice(0, 4); e.target.value = d.length > 2 ? d.slice(0, 2) + '/' + d.slice(2) : d; });
  pay.elements.cvc.addEventListener('input', e => { e.target.value = digits(e.target.value).slice(0, 4); });
  pay.elements.phone.addEventListener('input', e => { e.target.value = digits(e.target.value).slice(0, 11); });

  pay.addEventListener('submit', async e => {
    e.preventDefault(); box.hidden = true; clearErr(pay);
    const btn = $('#payBtn'); btn.disabled = true; btn.classList.add('loading');
    try {
      if (!$('#methodFields').hidden) {
        const m = pay.elements.method.value;
        const detailsObj = m === 'card'
          ? { name: pay.elements.name.value, number: pay.elements.number.value, expiry: pay.elements.expiry.value, cvc: pay.elements.cvc.value }
          : { provider: pay.elements.provider.value, phone: pay.elements.phone.value };
        await G.saveMethod(api, m === 'card' ? 'card' : 'wallet', detailsObj);
        ['number', 'cvc', 'expiry', 'name', 'phone'].forEach(n => pay.elements[n].value = '');
      }
      status = await api.get('/user/profile-status');
      if (!status.complete) { banner('error', 'Please complete the missing details.'); step(status.missing.includes('paymentMethod') ? 2 : 1); return; }
      finish();
    } catch (ex) {
      if (ex.errors) Object.entries(ex.errors).forEach(([k, v]) => setErr(pay, k, v));
      else banner('error', { expired_card: 'This card has expired.', invalid_token: 'The card could not be verified.' }[ex.details?.reason] || ex.message);
    } finally { btn.disabled = false; btn.classList.remove('loading'); }
  });

  function finish() {
    window.ArriveAuth.markProfileComplete();
    banner('success', 'All set! Taking you to ARRIVE…');
    setTimeout(() => location.replace(next), 700);
  }

  load();
})();
