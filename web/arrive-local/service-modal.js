// The four "select your route" popups (Metro, Monorail, Trains, Bus) use the REAL stations from the backend
// (GET /journey/lines, public). "Continue" goes straight to the planner (checkout.html, or rail.html for ENR) with the two stations; the planner finds the best
// connection (with transfers) and the price, then the user books and pays there.
(() => {
  const API = (localStorage.getItem('arrive_api') || window.ARRIVE_API || ((h) => !h || /^(localhost|127\.|\d+\.\d+\.\d+\.\d+$)/.test(h) ? `http://${h || 'localhost'}:3000` : `${location.protocol}//api.${h.replace(/^www\./, '')}`)(location.hostname)).replace(/\/+$/, '');
  const SERVICES = {
    metro: { overlay: 'metroModal', types: [{ label: 'Cairo Metro (all lines)', modes: ['metro'] }] },
    monorail: { overlay: 'monorailModal', types: [{ label: 'Monorail (East & West Nile)', modes: ['monorail'] }] },
    train: { overlay: 'trainModal', types: [
      { label: 'Egyptian National Railways (ENR)', modes: ['enr'] },
      { label: 'High-Speed Rail', modes: ['hsr'] },
      { label: 'Capital Light Rail (LRT)', modes: ['lrt'] },
    ] },
    bus: { overlay: 'busModal', types: [{ label: 'BRT – Ring Road Bus Rapid Transit', modes: ['brt'] }] },
  };
  let linesPromise;
  const loadLines = () => linesPromise ??= fetch(API + '/journey/lines').then(r => r.ok ? r.json() : Promise.reject()).then(j => j.data.lines).catch(e => { linesPromise = null; throw e; });

  for (const [key, cfg] of Object.entries(SERVICES)) {
    const overlay = document.getElementById(cfg.overlay);
    if (!overlay) continue;
    const form = overlay.querySelector('form'), result = overlay.querySelector('.mm-result');
    const dds = [...overlay.querySelectorAll('.dd')];
    const hasType = dds.length === 3;
    const typeDd = hasType ? dds[0] : null, fromDd = dds[hasType ? 1 : 0], toDd = dds[hasType ? 2 : 1];
    let type = cfg.types[0], stations = [], lastFocus;

    const show = (msg, err) => { result.textContent = msg; result.className = 'mm-result show' + (err ? ' error' : ''); };
    const stationsFor = (lines, t) => {
      const byName = new Map();
      lines.filter(l => t.modes.includes(l.mode)).forEach(l => l.stations.forEach((s, idx) => {
        const e = byName.get(s.name) ?? { value: s.name, label: s.name + (s.nameAr ? ' – ' + s.nameAr : ''), search: (s.name + ' ' + (s.nameAr || '')).toLowerCase(), lines: [] };
        e.lines.push({ label: l.label, idx }); e.id ??= s.id; byName.set(s.name, e);
      }));
      return [...byName.values()];
    };

    // ---- dropdowns (with a filter box: type a few letters in English or Arabic)
    dds.forEach(dd => {
      const btn = dd.querySelector('.dd-btn'), list = dd.querySelector('.dd-list'), txt = btn.querySelector('span');
      const placeholder = txt.textContent;
      dd.value = ''; dd.items = () => [];
      dd.reset = () => { dd.value = ''; txt.textContent = placeholder; btn.classList.remove('has'); };
      dd.render = (filter = '') => {
        list.innerHTML = '';
        if (dd !== typeDd) {
          const li = document.createElement('li'); li.className = 'dd-filter';
          const f = document.createElement('input'); f.placeholder = 'Type to search… / اكتب اسم المحطة'; f.value = filter; f.dir = 'auto';
          f.addEventListener('input', () => { dd.render(f.value); const nf = list.querySelector('input'); nf.focus(); nf.setSelectionRange(nf.value.length, nf.value.length); });
          f.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); list.querySelector('li[role=option]')?.click(); } if (e.key === 'Escape') { e.stopPropagation(); close(); } });
          li.append(f); list.append(li);
        }
        const q = filter.trim().toLowerCase();
        const items = dd.items().filter(it => !q || it.search.includes(q));
        if (!items.length) { const li = document.createElement('li'); li.className = 'dd-empty'; li.textContent = dd.items().length ? 'No station matches' : 'Loading stations…'; list.append(li); }
        items.forEach(it => {
          const li = document.createElement('li');
          li.role = 'option'; li.textContent = it.label; li.setAttribute('aria-selected', it.value === dd.value);
          if (it.value === dd.value) li.classList.add('active');
          li.addEventListener('click', () => choose(it));
          list.appendChild(li);
        });
      };
      const open = () => { dds.forEach(d => d !== dd && d.close()); dd.render(); dd.classList.add('open'); btn.setAttribute('aria-expanded', true); (list.querySelector('input') || list.querySelector('.active'))?.focus?.(); list.querySelector('.active')?.scrollIntoView({ block: 'nearest' }); };
      const close = () => { dd.classList.remove('open'); btn.setAttribute('aria-expanded', false); };
      const choose = it => { dd.value = it.value; txt.textContent = it.label; btn.classList.add('has'); close(); result.className = 'mm-result'; btn.focus(); dd.onChoose?.(it); };
      btn.addEventListener('click', () => dd.classList.contains('open') ? close() : open());
      btn.addEventListener('keydown', e => { if ((e.key === 'ArrowDown' || e.key === 'Enter') && !dd.classList.contains('open')) { e.preventDefault(); open(); } });
      dd.close = close; dd.choose = choose;
    });
    overlay.addEventListener('click', e => { if (!e.target.closest('.dd')) dds.forEach(d => d.close()); if (e.target === overlay) closeModal(); });

    if (typeDd) {
      typeDd.items = () => cfg.types.map(t => ({ value: t.label, label: t.label, search: t.label.toLowerCase(), t }));
      typeDd.onChoose = it => { type = it.t; fromDd.reset(); toDd.reset(); refreshStations(); };
    }
    fromDd.items = toDd.items = () => stations;
    const refreshStations = () => loadLines().then(lines => { stations = stationsFor(lines, type); }).catch(() => show(`Can't load stations from the server (${API}). Make sure the backend is running.`, true));

    // ---- open / close
    function openModal() {
      lastFocus = document.activeElement; overlay.classList.add('open'); overlay.setAttribute('aria-hidden', false); document.body.style.overflow = 'hidden';
      if (typeDd && !typeDd.value) typeDd.choose(typeDd.items()[0]);
      refreshStations(); overlay.querySelector('.dd-btn').focus();
    }
    function closeModal() { overlay.classList.remove('open'); overlay.setAttribute('aria-hidden', true); document.body.style.overflow = ''; dds.forEach(d => { d.close(); if (d !== typeDd) d.reset(); }); result.className = 'mm-result'; lastFocus?.focus(); }
    document.querySelectorAll(`[data-open-${key}]`).forEach(el => {
      el.addEventListener('click', e => { if (e.target.closest('[data-map]')) return; e.preventDefault(); openModal(); });
      el.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === el) { e.preventDefault(); openModal(); } });
    });
    overlay.querySelector('.mm-close').addEventListener('click', closeModal);
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && overlay.classList.contains('open')) closeModal(); });

    // ---- find route -> planner
    form.addEventListener('submit', e => {
      e.preventDefault();
      const from = fromDd.value, to = toDd.value;
      if (!from || !to) return show('Please select both a departure and an arrival station.', true);
      if (from === to) return show('Departure and arrival stations must be different.', true);
      const a = stations.find(s => s.value === from), b = stations.find(s => s.value === to);
      // "Continue" goes straight to the booking page (no intermediate message)
      // Egyptian National Railways: the train tickets page (train number, class, seats, round trip)
      location.href = type.modes.includes('enr')
        ? `rail.html?from=${encodeURIComponent(a.id)}&to=${encodeURIComponent(b.id)}`
        : `checkout.html?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&mode=${type.modes.join(',')}`;
    });
  }
})();
