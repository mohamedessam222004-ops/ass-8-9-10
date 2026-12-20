(() => {
  // Egyptian buses – edit these lists freely
  const BRT = 'BRT – Ring Road (electric)', PUBLIC = 'Public Bus (CTA)';
  const TYPES = [BRT, PUBLIC];
  const STATIONS = {
    // BRT phase 1, in order along the Ring Road
    [BRT]: ['Alexandria Agricultural Road','Colonel Ahmed Abdel-Rahim','Shubra / Benha','Bahtim','Mostorod','El-Khosous','El-Marg','El-Qalag','Zakat Foundation','Lt. Gen. Ibrahim Orabi','El-Salam','Adly Mansour','Suez Road','Police Academy'],
    // main public-bus areas (not an official route list)
    [PUBLIC]: ['Tahrir Square','Ramses Station','Abdel Moneim Riad Terminal','Ataba','Sayeda Zeinab','Giza Square','Dokki','Mohandessin','Cairo University','Faisal','Haram','Imbaba','Fustat','Maadi','Helwan','Nasr City','Heliopolis','Abbassia','Cairo Airport','Ain Shams','El-Marg','Shubra El-Kheima','New Cairo (5th Settlement)','6th of October City']
  };

  const overlay = document.getElementById('busModal');
  const form = document.getElementById('bsForm');
  const result = overlay.querySelector('.mm-result');
  const dds = [...overlay.querySelectorAll('.dd')]; // order: bus type, from, to
  let lastFocus;


  // ---- dropdowns ----
  dds.forEach((dd, n) => {
    const items = () => n === 0 ? TYPES : (STATIONS[dds[0].value] || []);
    const btn = dd.querySelector('.dd-btn'), list = dd.querySelector('.dd-list'), txt = btn.querySelector('span');
    const placeholder = txt.textContent;
    dd.value = '';
    dd.reset = () => { dd.value = ''; txt.textContent = placeholder; btn.classList.remove('has'); };
    dd.render = () => {
      list.innerHTML = '';
      const arr = items();
      if (!arr.length) { list.innerHTML = '<li class="empty">Select the bus type first</li>'; return; }
      arr.forEach(s => {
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
    const choose = s => { if (n === 0 && s !== dd.value) { dds[1].reset(); dds[2].reset(); } dd.value = s; txt.textContent = s; btn.classList.add('has'); close(); result.className = 'mm-result'; btn.focus(); };
    const move = d => { const items = [...list.children]; let i = items.findIndex(x => x.classList.contains('active')); items[i]?.classList.remove('active');
      i = Math.min(items.length - 1, Math.max(0, i + d)); items[i].classList.add('active'); items[i].scrollIntoView({block:'nearest'}); };
    btn.addEventListener('click', () => dd.classList.contains('open') ? close() : open());
    btn.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!dd.classList.contains('open')) open(); else move(e.key === 'ArrowDown' ? 1 : -1); }
      else if (e.key === 'Enter' && dd.classList.contains('open')) { e.preventDefault(); const a = list.querySelector('.active'); if (a && !a.classList.contains('empty')) choose(a.textContent); }
      else if (e.key === 'Escape' && dd.classList.contains('open')) { e.stopPropagation(); close(); }
    });
    dd.close = close;
  });
  overlay.addEventListener('click', e => { if (!e.target.closest('.dd')) dds.forEach(d => d.close()); if (e.target === overlay) closeModal(); });

  // ---- open / close ----
  function openModal() { lastFocus = document.activeElement; overlay.classList.add('open'); overlay.setAttribute('aria-hidden', false); document.body.style.overflow = 'hidden'; overlay.querySelector('.dd-btn').focus(); }
  function closeModal() { overlay.classList.remove('open'); overlay.setAttribute('aria-hidden', true); document.body.style.overflow = ''; dds.forEach(d => { d.close(); d.reset(); }); result.className = 'mm-result'; lastFocus?.focus(); }
  document.querySelectorAll('[data-open-bus]').forEach(el => {
    el.addEventListener('click', e => { e.preventDefault(); openModal(); });
    el.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === el) { e.preventDefault(); openModal(); } });
  });
  overlay.querySelector('.mm-close').addEventListener('click', closeModal);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && overlay.classList.contains('open')) closeModal(); });

  // ---- find route ----
  form.addEventListener('submit', e => {
    e.preventDefault();
    const [type, from, to] = dds.map(d => d.value);
    const show = (msg, err) => { result.textContent = msg; result.className = 'mm-result show' + (err ? ' error' : ''); };
    const addBuy = () => {
      const a = document.createElement('a');
      a.className = 'mm-buy'; a.textContent = 'Buy ticket →';
      a.href = `checkout.html?service=bus&type=${encodeURIComponent(type)}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
      result.append(' ', a);
    };
    if (!type || !from || !to) return show('Please choose a bus type, a departure stop and an arrival stop.', true);
    if (from === to) return show('Departure and arrival stops must be different.', true);
    if (type === BRT) {
      const list = STATIONS[BRT], stops = Math.abs(list.indexOf(from) - list.indexOf(to));
      const fare = stops <= 4 ? 5 : stops <= 9 ? 10 : 15; // reported BRT fare tiers (EGP)
      show(`${from} → ${to} · BRT: ${stops} stops, fare about EGP ${fare}. Buses run roughly every 3 minutes (check for changes).`);
      return addBuy();
    }
    show(`${from} → ${to} · Public bus. Check the Cairo Transport Authority (CTA) for line numbers, times and fares.`);
    addBuy();
    // TODO: replace with your real route lookup, e.g. location.href = `buses.html?type=${type}&from=${from}&to=${to}`
  });
})();
