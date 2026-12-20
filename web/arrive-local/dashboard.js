// Dashboard: profile, upcoming trips (journey passes), saved places, wallet balance.
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const toast = $('.toast');
function say(msg) { toast.textContent = msg; toast.classList.add('show'); clearTimeout(say.t); say.t = setTimeout(() => toast.classList.remove('show'), 2600); }
const api = window.ArriveAPI, T = window.Tickets;
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

// the account menu, profile photo, sign out and the notification bell are in app-shell.js (shared by all signed-in pages)
$$('[data-soon]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); say(a.dataset.soon + ' is coming soon'); }));

// trips are planned on the planner page (checkout.html searches and books)

// search filters the service cards
$('#q').addEventListener('input', e => {
  const v = e.target.value.trim().toLowerCase();
  $$('.card').forEach(c => { const m = !v || c.dataset.name.includes(v); c.classList.toggle('dim', !m); c.classList.toggle('hit', !!v && m); });
});

// map zoom
let z = 1; const svg = $('.map svg');
$$('.zoom button').forEach(b => b.addEventListener('click', () => { z = Math.min(2, Math.max(1, z + (b.dataset.z === '+' ? .25 : -.25))); svg.style.transform = `scale(${z})`; }));

// ---- signed-in user: the greeting (name, photo and admin links are painted by app-shell.js)
const paintUser = u => {
  if (!u?.fullName) return;
  $('#heroName').textContent = (u.firstName || u.fullName.split(' ')[0]) + (window.ArrivePrefs?.lang === 'ar' ? '' : '!');
};
paintUser(window.ArriveAuth.getSession());
document.addEventListener('arrive:profile', e => paintUser(e.detail));

// ---- wallet balance
Promise.all([api.get('/payment/wallet'), api.get('/user/loyalty').catch(() => null)]).then(([w, l]) => {
  $('#balanceLine').textContent = `Balance ${T.money(w.balance)} →`;
  if (l) $('#pointsLine').textContent = `⭐ ${l.points} points`;
}).catch(() => {});

// ---- upcoming trips
async function loadUpcoming() {
  const box = $('#upcoming');
  try {
    const { passes } = await api.get('/journey/pass');
    const next = passes.filter(p => p.status === 'active').sort((a, b) => new Date(a.validFrom) - new Date(b.validFrom)).slice(0, 4);
    if (!next.length) { box.replaceChildren(el('p', 'dash-note', 'No upcoming trips. Plan one or ask the assistant.')); return; }
    box.replaceChildren(...next.map(p => {
      const first = p.legs[0], last = p.legs[p.legs.length - 1];
      const a = el('a', 'dep'); a.href = 'tickets.html?booking=' + p.bookingId;
      const info = el('div'); info.append(el('b', '', `${first?.from?.name} → ${last?.to?.name}`), el('span', '', `${p.legs.length} leg${p.legs.length > 1 ? 's' : ''} · ${p.inside ? 'on board' : p.validNow ? 'QR valid now' : 'opens ' + T.time(p.validFrom)}`));
      a.append(el('span', 'dot c-blue'), info, el('em', '', first?.plannedBoardAt ? T.time(first.plannedBoardAt) : ''));
      return a;
    }));
  } catch (e) { box.replaceChildren(el('p', 'dash-note', e.message)); }
}

// ---- saved places (favorites): click one to plan a trip from/to it
async function loadFavorites() {
  const box = $('#favorites');
  try {
    const { favorites } = await api.get('/user/favorites');
    if (!favorites.length) { box.replaceChildren(el('p', 'dash-note', 'Save Home or Work to plan in one tap (and say "من البيت" to the assistant).')); return; }
    box.replaceChildren(...favorites.map(f => {
      const row = el('div', 'fav');
      const go = el('button', 'fav-go'); go.type = 'button';
      go.append(el('b', '', f.label), el('span', '', f.name));
      // open the planner starting from this saved place
      go.onclick = () => { location.href = 'checkout.html?' + new URLSearchParams({ from: f.name.split(' - ')[0] }); };
      const rm = el('button', 'fav-rm', '×'); rm.type = 'button'; rm.setAttribute('aria-label', 'Remove ' + f.label);
      rm.onclick = async () => { try { await api.del('/user/favorites/' + f.id); loadFavorites(); } catch (e) { say(e.message); } };
      row.append(go, rm);
      return row;
    }));
  } catch (e) { box.replaceChildren(el('p', 'dash-note', e.message)); }
}
const favForm = $('#favForm');
favForm.elements.station.addEventListener('input', async e => {
  const q = e.target.value.trim(); if (q.length < 2) return;
  try { const { places } = await api.get('/journey/places?limit=6&q=' + encodeURIComponent(q)); $('#favList').replaceChildren(...places.map(p => new Option(p.nameAr || '', p.name))); } catch { /* optional */ }
});
favForm.addEventListener('submit', async e => {
  e.preventDefault();
  const label = favForm.elements.label.value.trim(), station = favForm.elements.station.value.trim();
  if (!label || !station) return say('Enter a name and a station');
  try {
    const { places } = await api.get('/journey/places?limit=1&q=' + encodeURIComponent(station));
    if (!places.length) return say('No station matches ' + station);
    await api.post('/user/favorites', { label, stationId: places[0].stationIds[0] });
    favForm.reset(); say(`Saved "${label}"`); loadFavorites();
  } catch (ex) { say(ex.message); }
});

loadUpcoming();
loadFavorites();
