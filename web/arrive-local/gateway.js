// SANDBOX card tokenizer – nothing here moves real money.
// The card number NEVER leaves the browser: it is checked here and turned into a gateway token
// (tok_visa, tok_mastercard_declined, ...) that the backend's mock gateway understands. Only the token is sent.
// PRODUCTION: replace tokenize() with your gateway's JS SDK (Paymob / Fawry / Stripe Elements), which returns a token the same way.
window.PaymentGateway = (() => {
  const luhn = n => { let s = 0, alt = false; for (let i = n.length - 1; i >= 0; i--) { let d = +n[i]; if (alt) { d *= 2; if (d > 9) d -= 9; } s += d; alt = !alt; } return s % 10 === 0; };
  const brandOf = n => /^4/.test(n) ? 'visa' : /^(5[1-5]|2(2[2-9]|[3-6]\d|7[01]|720))/.test(n) ? 'mastercard' : /^507803/.test(n) ? 'meeza' : null;
  const digits = s => String(s || '').replace(/\D/g, '');
  // wallet names in the form -> provider ids in the backend
  const WALLETS = { 'Vodafone Cash': 'vodafone_cash', 'Orange Cash': 'orange_cash', 'e& money': 'etisalat_cash', 'WE Pay': 'we_pay', 'InstaPay': 'instapay' };
  const NAME_BY_ID = Object.fromEntries(Object.entries(WALLETS).map(([n, id]) => [id, n]));
  // the select sends the provider id (vodafone_cash ...); older pages sent the shown name
  const walletId = p => (NAME_BY_ID[p] ? p : WALLETS[p] || null);
  // sandbox test numbers -> backend scenarios
  const SCENARIO_BY_CARD = { '4000000000000002': 'declined', '4000000000009995': 'insufficient', '4000000000000069': 'expired' };

  function validate(method, d) {
    const e = {};
    if (method === 'card') {
      const n = digits(d.number), m = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(d.expiry || '');
      if (!String(d.name || '').trim() || String(d.name).trim().length < 2) e.name = 'Enter the name on the card.';
      if (n.length < 13 || n.length > 19 || !luhn(n)) e.number = 'Enter a valid card number.';
      else if (!brandOf(n)) e.number = 'Only Visa, Mastercard and Meeza cards are accepted.';
      if (!m) e.expiry = 'Use MM/YY.';
      else if (new Date(2000 + +m[2], +m[1], 1) <= new Date()) e.expiry = 'This card has expired.';
      if (!/^\d{3,4}$/.test(d.cvc || '')) e.cvc = 'Enter the 3 or 4 digit code.';
    } else {
      if (!walletId(d.provider)) e.provider = 'Choose your wallet.';
      if (!/^01[0125]\d{8}$/.test(digits(d.phone))) e.phone = 'Enter a valid Egyptian mobile number (01xxxxxxxxx).';
    }
    return e;
  }

  // -> { token, label } ; throws { errors } when the details are invalid
  async function tokenize(method, details) {
    const errors = validate(method, details);
    if (Object.keys(errors).length) throw Object.assign(new Error('Please check your payment details.'), { errors });
    if (method === 'card') {
      const n = digits(details.number), brand = brandOf(n), scenario = SCENARIO_BY_CARD[n];
      return { token: `tok_${brand}${scenario ? '_' + scenario : ''}`, label: `${brand} •••• ${n.slice(-4)}` };
    }
    const provider = walletId(details.provider);
    const declined = digits(details.phone) === '01000000000';
    return { token: `tok_${provider}${declined ? '_declined' : ''}`, label: `${NAME_BY_ID[provider]} •••• ${digits(details.phone).slice(-4)}` };
  }

  // saves the token as a payment method on the backend (or finds it if it is already saved)
  async function saveMethod(api, method, details) {
    const { token } = await tokenize(method, details);
    try {
      return await api.post('/payment/methods', { token });
    } catch (e) {
      if (e.status !== 409) throw e;
      const scenario = (/_(declined|insufficient|expired)$/.exec(token) || [])[1];
      const provider = token.replace(/^tok_/, '').replace(/_(declined|insufficient|expired)$/, '');
      const last4 = { declined: '0002', insufficient: '9995', expired: '0069' }[scenario] || '4242'; // last 4 the sandbox gateway gives each test token
      const list = await api.get('/payment/methods');
      const found = list.find(m => m.provider === provider && m.last4 === last4);
      if (!found) throw e;
      return found;
    }
  }

  return { name: 'ARRIVE Sandbox Gateway', validate, tokenize, saveMethod, digits };
})();
