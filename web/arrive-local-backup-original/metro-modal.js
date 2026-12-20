(() => {
  // Cairo Metro Line 1 – edit this list freely
  const STATIONS = ['Helwan','Ain Helwan','Helwan University','Wadi Hof','Hadayek Helwan','El-Maasara','Tora El-Asmant','Kozzika','Tora El-Balad','Sakanat Maadi','Maadi','Hadayek Maadi','Dar El-Salam','El-Zahraa','Mar Girgis','El-Malek El-Saleh','Al-Sayeda Zeinab','Saad Zaghloul','Sadat','Nasser','Orabi','Al-Shohadaa','Ghamra','El-Demerdash','Manshiet El-Sadr','Kobri El-Qobba','Hammamat El-Qobba','Saray El-Qobba','Hadayek El-Zaitoun','Helmeyet El-Zaitoun','El-Matareyya','Ain Shams','Ezbet El-Nakhl','El-Marg','New El-Marg'];
  const MIN_PER_STOP = 2; // rough estimate used in the result message

  const overlay = document.getElementById('metroModal');
  const form = document.getElementById('mmForm');
  const result = overlay.querySelector('.mm-result');
  const dds = [...overlay.querySelectorAll('.dd')];
  let lastFocus;

  // ---- dropdowns ----
  dds.forEach(dd => {
    const btn = dd.querySelector('.dd-btn'), list = dd.querySelector('.dd-list'), txt = btn.querySelector('span');
    const placeholder = txt.textContent;
    dd.value = '';
    dd.reset = () => { dd.value = ''; txt.textContent = placeholder; btn.classList.remove('has'); };
    dd.render = () => {
      list.innerHTML = '';
      STATIONS.forEach(s => {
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
  document.querySelectorAll('[data-open-metro]').forEach(el => {
    el.addEventListener('click', e => { e.preventDefault(); openModal(); });
    el.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === el) { e.preventDefault(); openModal(); } });
  });
  overlay.querySelector('.mm-close').addEventListener('click', closeModal);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && overlay.classList.contains('open')) closeModal(); });

  // ---- find route ----
  form.addEventListener('submit', e => {
    e.preventDefault();
    const [from, to] = dds.map(d => d.value);
    const show = (msg, err) => { result.textContent = msg; result.className = 'mm-result show' + (err ? ' error' : ''); };
    if (!from || !to) return show('Please select both a departure and an arrival station.', true);
    if (from === to) return show('Departure and arrival stations must be different.', true);
    const stops = Math.abs(STATIONS.indexOf(from) - STATIONS.indexOf(to));
    show(`${from} → ${to}: ${stops} stops, about ${stops * MIN_PER_STOP} min (estimate).`);
    const buy = document.createElement('a');
    buy.className = 'mm-buy'; buy.textContent = 'Buy ticket →';
    buy.href = `checkout.html?service=metro&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
    result.append(' ', buy);
    // TODO: replace with your real route lookup / redirect, e.g. location.href = `route.html?from=${from}&to=${to}`
  });
})();
