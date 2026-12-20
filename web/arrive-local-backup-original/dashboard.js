const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const toast = $('.toast');
function say(msg) { toast.textContent = msg; toast.classList.add('show'); clearTimeout(say.t); say.t = setTimeout(() => toast.classList.remove('show'), 2400); }

// user menu + notifications
const umBtn = $('.user>button'), menu = $('.menu');
umBtn.addEventListener('click', e => { e.stopPropagation(); const o = menu.classList.toggle('open'); umBtn.setAttribute('aria-expanded', o); });
document.addEventListener('click', () => menu.classList.remove('open'));
$('.bell').addEventListener('click', e => { const b = $('em', e.currentTarget); if (b) { b.remove(); say('You have 2 new notifications'); } else say('No new notifications'); });

// pages that are not built yet
$$('[data-soon]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); say(a.dataset.soon + ' is coming soon'); }));

// quick route
const from = $('#from'), to = $('#to');
$('#swap').addEventListener('click', () => { [from.value, to.value] = [to.value, from.value]; });
$('#locate').addEventListener('click', () => { from.value = 'Cairo, Egypt'; say('Using your current location'); });
$$('[data-focus-route]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); $('#quick').scrollIntoView({ behavior: 'smooth', block: 'center' }); to.focus(); }));
$('#routeForm').addEventListener('submit', e => {
  e.preventDefault();
  if (!to.value.trim()) { to.focus(); return say('Enter a destination first'); }
  say(`Finding the best route to ${to.value.trim()}…`);
  // TODO: replace with your real route search, e.g. location.href = `services.html?to=${encodeURIComponent(to.value)}`
});

// search filters the service cards
$('#q').addEventListener('input', e => {
  const v = e.target.value.trim().toLowerCase();
  $$('.card').forEach(c => { const m = !v || c.dataset.name.includes(v); c.classList.toggle('dim', !m); c.classList.toggle('hit', !!v && m); });
});

// map zoom
let z = 1; const svg = $('.map svg');
$$('.zoom button').forEach(b => b.addEventListener('click', () => { z = Math.min(2, Math.max(1, z + (b.dataset.z === '+' ? .25 : -.25))); svg.style.transform = `scale(${z})`; }));

// live departures countdown (demo data – replace with real feed)
$$('.dep em').forEach(el => {
  let m = +el.dataset.min; const paint = () => el.textContent = m <= 0 ? 'Now' : m + ' min';
  paint();
  setInterval(() => { m = m <= 0 ? 10 + Math.floor(Math.random() * 5) : m - 1; paint(); }, 60000);
});

// bus card (no popup yet) – whole card opens the services page
$$('.card[data-href]').forEach(c => {
  const go = () => { location.href = c.dataset.href; };
  c.addEventListener('click', go);
  c.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === c) { e.preventDefault(); go(); } });
});

// signed-in user (auth.js already sent visitors without a session to the sign-in page)
const me = window.ArriveAuth.getSession();
if (me) {
  $('#userName').textContent = me.fullName;
  $('#heroName').textContent = me.fullName.split(' ')[0] + '!';
}
$('#logout').addEventListener('click', e => { e.preventDefault(); window.ArriveAuth.logout(); location.href = 'signin.html'; });
