(() => {
  const T = window.Tickets;
  const session = window.ArriveAuth.getSession();
  if (!session) return;
  const wrap = document.getElementById('tickets'), box = document.getElementById('alert');
  const newId = new URLSearchParams(location.search).get('new');
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const fmt = ms => new Date(ms).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

  const items = T.list(session.userId).sort((a, b) => (b.id === newId) - (a.id === newId) || b.createdAt - a.createdAt);
  if (newId && items.some(t => t.id === newId)) { box.className = 'alert success'; box.textContent = 'Payment successful! Your ticket is ready. Show the QR code at the station gate.'; box.hidden = false; }
  if (!items.length) { const e = el('div', 'empty'); e.append(el('h3', '', 'No tickets yet'), el('p', '', 'Buy a monorail ticket to see your QR code here.')); wrap.replaceWith(e); return; }

  items.forEach(t => {
    const S = getService(t.service), Ty = S.types[t.typeIdx || 0] || S.types[0], st = T.status(t), card = el('article', 'ticket' + (t.id === newId ? ' new' : '') + (st !== 'valid' ? ' inactive' : ''));
    const canvas = el('canvas'); T.drawQR(canvas, t.payload, 460);
    canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'Ticket QR code ' + t.id);
    const badge = el('span', 'badge ' + st, st === 'valid' ? 'Valid' : st === 'used' ? 'Used' : 'Expired');
    const dl = el('button', '', '⬇ Save QR'), pr = el('button', '', '🖨 Print'), row = el('div', 'tbtns');
    dl.type = pr.type = 'button';
    dl.onclick = () => { const big = el('canvas'); T.drawQR(big, t.payload, 900); T.download(big, `ARRIVE-ticket-${t.id}.png`); };
    pr.onclick = () => { card.classList.add('printing'); window.print(); card.classList.remove('printing'); };
    row.append(dl, pr);
    card.append(canvas, el('h3', '', `${S.icon} ${Ty.stations[t.fromIdx]} → ${Ty.stations[t.toIdx]}`),
      el('div', 'meta', `${S.types.length > 1 ? Ty.name : S.name} · ${t.passengers} passenger${t.passengers > 1 ? 's' : ''} · ${S.currency} ${t.total}`),
      el('div', 'tid', t.id), badge, el('div', 'meta', 'Valid until ' + fmt(t.validUntil)), row);
    wrap.append(card);
  });
})();
