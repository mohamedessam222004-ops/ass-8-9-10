(() => {
  // Egyptian National Railways – edit these lists freely
  const CATEGORIES = ['Talgo','VIP','First Class A/C','Second Class A/C','Improved (Tahseen)','Third Class (Ordinary)'];
  const STATIONS = ['Cairo (Ramses)','Giza','Qalyub','Benha','Tanta','Kafr El-Sheikh','Damanhour','Alexandria (Sidi Gaber)','Alexandria (Misr)','Abu Qir','Mansoura','Damietta','Zagazig','Ismailia','Port Said','Suez','Beni Suef','Fayoum','Minya','Mallawi','Assiut','Sohag','Girga','Qena','Luxor','Edfu','Kom Ombo','Aswan','Marsa Matrouh'];

  const overlay = document.getElementById('trainModal');
  const form = document.getElementById('tmForm');
  const result = overlay.querySelector('.mm-result');
  const dds = [...overlay.querySelectorAll('.dd')];
  const DATA = [CATEGORIES, STATIONS, STATIONS]; // order of the dropdowns: category, from, to
  let lastFocus;


  // ---- dropdowns ----
  dds.forEach((dd, n) => {
    const ITEMS = DATA[n];
    const btn = dd.querySelector('.dd-btn'), list = dd.querySelector('.dd-list'), txt = btn.querySelector('span');
    const placeholder = txt.textContent;
    dd.value = '';
    dd.reset = () => { dd.value = ''; txt.textContent = placeholder; btn.classList.remove('has'); };
    dd.render = () => {
      list.innerHTML = '';
      ITEMS.forEach(s => {
        const li = document.createElement('li');
        li.role = 'option'; li.textContent = s; li.setAttribute('aria-selected', s === dd.value);
        if (s === dd.value) li.classList.add('active');
        li.addEventListener('click', () => choose(s));
        list.appendChild(li);
      });
    };
    const open = () => { dds.forEach(d => d !== dd && d.classList.remove('open')); dd.render(); dd.classList.add('open'); btn.setAttribute('aria-expanded', true);
      (list.querySelector('.active') || list.firstChild).scrollIntoView({block:'nearest'}); };
    const close = () => { dd.classList.remove('open'); btn.setAttribute('aria-expanded', false); };
    const choose = s => { dd.value = s; txt.textContent = s; btn.classList.add('has'); close(); result.className = 'mm-result'; btn.focus(); };
    const move = d => { const items = [...list.children]; let i = items.findIndex(x => x.classList.contains('active')); items[i]?.classList.remove('active');
      i = Math.min(items.length - 1, Math.max(0, i + d)); items[i].classList.add('active'); items[i].scrollIntoView({block:'nearest'}); };
    btn.addEventListener('click', () => dd.classList.contains('open') ? close() : open());
    btn.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!dd.classList.contains('open')) open(); else move(e.key === 'ArrowDown' ? 1 : -1); }
      else if (e.key === 'Enter' && dd.classList.contains('open')) { e.preventDefault(); const a = list.querySelector('.active'); if (a) choose(a.textContent); }
      else if (e.key === 'Escape' && dd.classList.contains('open')) { e.stopPropagation(); close(); }
    });
    dd.close = close;
  });
  overlay.addEventListener('click', e => { if (!e.target.closest('.dd')) dds.forEach(d => d.close()); if (e.target === overlay) closeModal(); });

  // ---- open / close ----
  function openModal() { lastFocus = document.activeElement; overlay.classList.add('open'); overlay.setAttribute('aria-hidden', false); document.body.style.overflow = 'hidden'; overlay.querySelector('.dd-btn').focus(); }
  function closeModal() { overlay.classList.remove('open'); overlay.setAttribute('aria-hidden', true); document.body.style.overflow = ''; dds.forEach(d => { d.close(); d.reset(); }); result.className = 'mm-result'; lastFocus?.focus(); }
  document.querySelectorAll('[data-open-train]').forEach(el => {
    el.addEventListener('click', e => { e.preventDefault(); openModal(); });
    el.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === el) { e.preventDefault(); openModal(); } });
  });
  overlay.querySelector('.mm-close').addEventListener('click', closeModal);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && overlay.classList.contains('open')) closeModal(); });

  // ---- find route ----
  form.addEventListener('submit', e => {
    e.preventDefault();
    const [cat, from, to] = dds.map(d => d.value);
    const show = (msg, err) => { result.textContent = msg; result.className = 'mm-result show' + (err ? ' error' : ''); };
    const addBuy = () => {
      const a = document.createElement('a');
      a.className = 'mm-buy'; a.textContent = 'Buy ticket →';
      a.href = `checkout.html?service=train&type=${encodeURIComponent(cat)}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
      result.append(' ', a);
    };
    if (!cat || !from || !to) return show('Please choose a train category, a departure station and an arrival station.', true);
    if (from === to) return show('Departure and arrival stations must be different.', true);
    show(`${from} → ${to} · ${cat}. Check the official ENR timetable for departure times and fares.`);
    addBuy();
    // TODO: replace with your real timetable lookup / redirect, e.g. location.href = `trains.html?cat=${cat}&from=${from}&to=${to}`
  });
})();
