// Printable station poster: the QR opens the trip planner with this station as the starting point.
(() => {
  const $ = id => document.getElementById(id), T = window.Tickets;
  const API = (localStorage.getItem('arrive_api') || window.ARRIVE_API || ((h) => !h || /^(localhost|127\.|\d+\.\d+\.\d+\.\d+$)/.test(h) ? `http://${h || 'localhost'}:3000` : `${location.protocol}//api.${h.replace(/^www\./, '')}`)(location.hostname)).replace(/\/+$/, '');
  const base = $('base'), sel = $('station'), svc = $('service'), typ = $('type');
  const MODES = { metro: 'Metro', monorail: 'Monorail', lrt: 'Light Rail (LRT)', brt: 'BRT Bus', enr: 'Trains (ENR)', hsr: 'High-Speed Rail' };
  let lines = [], url = '';

  const curLines = () => lines.filter(l => l.mode === svc.value && (!typ.value || l.key === typ.value));
  function fillTypes() {
    const ls = lines.filter(l => l.mode === svc.value);
    typ.length = 0; typ.add(new Option('All lines', ''));
    ls.forEach(l => typ.add(new Option(l.label, l.key)));
    $('typeRow').hidden = ls.length < 2; fillStops();
  }
  function fillStops() {
    sel.length = 1;
    const seen = new Set();
    curLines().forEach(l => l.stations.forEach(s => { if (!seen.has(s.name)) { seen.add(s.name); sel.add(new Option(s.name + (s.nameAr ? ' – ' + s.nameAr : ''), s.name)); } }));
  }
  base.value = location.protocol.startsWith('http') ? location.origin + location.pathname.replace(/[^/]*$/, '') : '';

  function build() {
    $('hint').hidden = true;
    try {
      const root = new URL(base.value.trim().replace(/\/?$/, '/'));
      const u = new URL('checkout.html', root);
      if (sel.value) u.searchParams.set('from', sel.value);
      u.searchParams.set('mode', svc.value);
      url = u.href;
      $('hint').hidden = !/^(localhost|127\.|192\.168\.|10\.)/.test(root.hostname);
      $('target').textContent = 'The QR opens: ' + url;
      $('qrbox').innerHTML = T.qrSvg(url, 8);
      $('posterTitle').textContent = `Buy your ${MODES[svc.value] || ''} ticket`;
      $('posterStation').textContent = sel.value ? 'Station: ' + sel.options[sel.selectedIndex].text : 'Scan with your phone camera';
    } catch { url = ''; $('qrbox').innerHTML = ''; $('target').textContent = 'Enter your website address, for example https://your-website.com'; }
  }
  svc.addEventListener('change', () => { fillTypes(); build(); });
  typ.addEventListener('change', () => { fillStops(); build(); });
  base.addEventListener('input', build); sel.addEventListener('change', build);

  fetch(API + '/journey/lines').then(r => r.json()).then(j => {
    lines = j.data.lines;
    [...new Set(lines.map(l => l.mode))].forEach(m => svc.add(new Option(MODES[m] || m, m)));
    fillTypes(); build();
  }).catch(() => { $('target').textContent = `Can't load stations from the server (${API}).`; });

  const slug = () => (svc.value + '-' + (sel.value || 'all-stations')).toLowerCase().replace(/[^a-z0-9]+/g, '-');
  $('dlPng').onclick = () => { if (url) T.download(T.drawQR(document.createElement('canvas'), url, 1000), `ARRIVE-station-qr-${slug()}.png`); };
  $('dlSvg').onclick = () => {
    if (!url) return;
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([T.qrSvg(url, 10)], { type: 'image/svg+xml' })); a.download = `ARRIVE-station-qr-${slug()}.svg`; a.click();
  };
  $('print').onclick = () => { document.body.classList.add('print-poster'); window.print(); document.body.classList.remove('print-poster'); };
})();
