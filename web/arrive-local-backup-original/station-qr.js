(() => {
  const $ = id => document.getElementById(id), T = window.Tickets;
  const base = $('base'), sel = $('station'), svc = $('service'), typ = $('type');
  Object.values(window.SERVICES).forEach(s => svc.add(new Option(s.name, s.key)));
  const curSvc = () => getService(svc.value), curTyp = () => curSvc().types[+typ.value || 0];
  function fillStations() {
    const S = curSvc(); typ.length = 0; S.types.forEach((t, i) => typ.add(new Option(t.name, i)));
    $('typeRow').hidden = S.types.length < 2; fillStops();
  }
  function fillStops() { sel.length = 1; curTyp().stations.forEach(s => sel.add(new Option(s, s))); }
  fillStations();
  base.value = location.protocol.startsWith('http') ? location.origin : '';
  let url = '';

  function build() {
    $('hint').hidden = true;
    try {
      const root = new URL(base.value.trim().replace(/\/?$/, '/'));
      const u = new URL('checkout.html', root);
      u.searchParams.set('service', svc.value);
      if (curSvc().types.length > 1) u.searchParams.set('type', curTyp().key);
      if (sel.value) u.searchParams.set('from', sel.value);
      url = u.href;
      $('hint').hidden = !/^(localhost|127\.|192\.168\.|10\.)/.test(root.hostname);
      $('target').textContent = 'The QR opens: ' + url;
      $('qrbox').innerHTML = T.qrSvg(url, 8);
      $('posterTitle').textContent = `Buy your ${getService(svc.value).name} ticket`;
      $('posterStation').textContent = sel.value ? 'Station: ' + sel.value : 'Scan with your phone camera';
    } catch { url = ''; $('qrbox').innerHTML = ''; $('target').textContent = 'Enter your website address, for example https://your-website.com'; }
  }
  svc.addEventListener('change', () => { fillStations(); build(); });
  typ.addEventListener('change', () => { fillStops(); build(); });
  base.addEventListener('input', build); sel.addEventListener('change', build); build();

  const slug = () => (svc.value + '-' + (curSvc().types.length > 1 ? curTyp().key + '-' : '') + (sel.value || 'all-stations')).toLowerCase().replace(/[^a-z0-9]+/g, '-');
  $('dlPng').onclick = () => { if (url) T.download(T.drawQR(document.createElement('canvas'), url, 1000), `ARRIVE-station-qr-${slug()}.png`); };
  $('dlSvg').onclick = () => {
    if (!url) return;
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([T.qrSvg(url, 10)], { type: 'image/svg+xml' })); a.download = `ARRIVE-station-qr-${slug()}.svg`; a.click();
  };
  $('print').onclick = () => { document.body.classList.add('print-poster'); window.print(); document.body.classList.remove('print-poster'); };
})();
