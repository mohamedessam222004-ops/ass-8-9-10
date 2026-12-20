// SANDBOX payment gateway – nothing here moves real money.
// PRODUCTION: replace charge() with a call to YOUR server, which creates an order with a real gateway
// (for example Paymob, Fawry Pay or Stripe) and sends the customer to that gateway's hosted checkout.
// Never send raw card numbers through your own server or store them (PCI DSS).
window.PaymentGateway = (() => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const luhn = n => { let s = 0, alt = false; for (let i = n.length - 1; i >= 0; i--) { let d = +n[i]; if (alt) { d *= 2; if (d > 9) d -= 9; } s += d; alt = !alt; } return s % 10 === 0; };
  const brandOf = n => /^4/.test(n) ? 'Visa' : /^(5[1-5]|2(2[2-9]|[3-6]\d|7[01]|720))/.test(n) ? 'Mastercard' : /^507803/.test(n) ? 'Meeza' : 'Card';
  const digits = s => String(s || '').replace(/\D/g, '');

  function validate(method, d) {
    const e = {};
    if (method === 'card') {
      const n = digits(d.number), m = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(d.expiry || '');
      if (!String(d.name || '').trim() || String(d.name).trim().length < 2) e.name = 'Enter the name on the card.';
      if (n.length < 13 || n.length > 19 || !luhn(n)) e.number = 'Enter a valid card number.';
      if (!m) e.expiry = 'Use MM/YY.';
      else if (new Date(2000 + +m[2], +m[1], 1) <= new Date()) e.expiry = 'This card has expired.';
      if (!/^\d{3,4}$/.test(d.cvc || '')) e.cvc = 'Enter the 3 or 4 digit code.';
    } else {
      if (!d.provider) e.provider = 'Choose your wallet.';
      if (!/^01[0125]\d{8}$/.test(digits(d.phone))) e.phone = 'Enter a valid Egyptian mobile number (01xxxxxxxxx).';
    }
    return e;
  }

  async function charge({ amount, currency, method, details }) {
    await sleep(1500); // pretend to talk to the bank
    const errors = validate(method, details);
    if (Object.keys(errors).length) throw Object.assign(new Error('Please check your payment details.'), { errors });
    const transactionId = 'TXN-' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
    let brand = 'Wallet', last4 = digits(details.phone).slice(-4);
    if (method === 'card') {
      const n = digits(details.number); brand = brandOf(n); last4 = n.slice(-4);
      if (n === '4000000000000002') throw Object.assign(new Error('Your card was declined by the bank.'), { code: 'card_declined' });
      if (n === '4000000000009995') throw Object.assign(new Error('Insufficient funds on this card.'), { code: 'insufficient_funds' });
    } else {
      brand = details.provider;
      if (digits(details.phone) === '01000000000') throw Object.assign(new Error('The wallet payment was declined.'), { code: 'wallet_declined' });
    }
    // only safe details are returned: never the full card number or the security code
    return { transactionId, status: 'approved', method, brand, last4, amount, currency, paidAt: new Date().toISOString(), sandbox: true };
  }
  return { name: 'ARRIVE Sandbox Gateway', validate, charge };
})();
