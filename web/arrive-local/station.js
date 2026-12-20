// Gate check: sends the scanned QR to the backend. Journey pass = link with ITS3.<encrypted token> (or old ITS2.*) -> /journey/pass/scan, ITS1.* = single ticket (/ticket/scan).
(() => {
  if (!window.ArriveAuth.getSession()) return;
  const api = window.ArriveAPI;
  const $ = id => document.getElementById(id);
  const input = $('scan'), result = $('result'), history = $('history'), stationSel = $('station');
  const gate = () => document.querySelector('[name=gate]:checked').value;
  let first = true;

  // stations from the backend network, grouped by line
  api.get('/journey/lines', { auth: false }).then(({ lines }) => {
    for (const l of lines) {
      const g = document.createElement('optgroup'); g.label = l.label;
      l.stations.forEach(s => g.append(new Option(`${s.name}${s.nameAr ? ' – ' + s.nameAr : ''}`, s.id)));
      stationSel.append(g);
    }
    const saved = localStorage.getItem('arrive_gate_station'); if (saved) stationSel.value = saved;
  }).catch(() => {});
  stationSel.addEventListener('change', () => localStorage.setItem('arrive_gate_station', stationSel.value));

  const REASONS = {
    invalid_qr: ['bad', '✖ INVALID QR CODE', 'This is not a valid ARRIVE ticket.'],
    already_inside: ['warn', '⚠ ALREADY INSIDE', 'Entry was already scanned: scan the exit first.'],
    already_entered: ['warn', '⚠ ALREADY ENTERED', 'This ticket was already scanned at an entry gate.'],
    already_used: ['warn', '⚠ ALREADY USED', 'Entry and exit are done for this ticket.'],
    already_completed: ['warn', '⚠ JOURNEY COMPLETED', 'All legs of this journey were already used.'],
    not_inside: ['warn', '⚠ NO ENTRY SCANNED', 'This passenger did not scan at an entry gate.'],
    not_entered: ['warn', '⚠ NO ENTRY SCANNED', 'This passenger did not scan at an entry gate.'],
    wrong_station: ['bad', '✖ WRONG STATION', ''],
    too_early: ['warn', '⏳ TOO EARLY', ''],
    expired: ['bad', '⌛ EXPIRED', 'The ticket validity window has ended.'],
    ride_too_long: ['bad', '⌛ RIDE TOO LONG', 'The ride time limit was exceeded.'],
    not_valid: ['bad', '✖ NOT VALID', 'The booking was cancelled or is not confirmed.'],
    not_paid: ['bad', '✖ NOT PAID', 'The payment for this booking is not confirmed.'],
    ticket_not_found: ['bad', '✖ UNKNOWN TICKET', 'This ticket does not exist.'],
  };

  async function handle(text) {
    text = text.trim();
    if (!text) return;
    const isPass = text.startsWith('ITS2.') || /ITS3\.[A-Za-z0-9_-]{70}/.test(text), isTicket = text.startsWith('ITS1.');
    let cls, title, detail, tag;
    if (!isPass && !isTicket) { [cls, title, detail] = REASONS.invalid_qr; tag = 'INVALID'; }
    else {
      result.className = 'gate-result'; result.textContent = 'Checking…';
      try {
        const r = isPass
          ? await api.post('/journey/pass/scan', { payload: text, gate: gate(), ...(stationSel.value && { stationId: Number(stationSel.value) }) })
          : await api.post('/ticket/scan', { payload: text, gate: gate() });
        cls = 'valid'; title = gate() === 'entry' ? '✔ VALID – OPEN GATE' : '✔ EXIT OK – OPEN GATE'; tag = 'OK';
        detail = isPass
          ? `${r.leg.from} → ${r.leg.to}${r.journeyCompleted ? ' · journey completed' : r.transfers ? ` · ${r.transfers} transfer(s), no scan needed until the exit` : ''}`
          : `${r.ticket?.ticketNumber || ''} ${r.ticket?.route?.nameEn || ''}`.trim();
      } catch (e) {
        const reason = e.details?.reason;
        [cls, title, detail] = REASONS[reason] || ['bad', '✖ REJECTED', e.message];
        if (reason === 'wrong_station') detail = e.message;
        if (reason === 'too_early') detail = e.details?.validFrom ? 'Opens at ' + new Date(e.details.validFrom).toLocaleString() : e.message;
        if (e.status === 0 || e.status >= 500) { cls = 'bad'; title = '✖ SERVER UNAVAILABLE'; detail = e.message; }
        tag = (reason || 'error').toUpperCase();
      }
    }
    result.className = 'gate-result ' + cls; result.innerHTML = '';
    const s = document.createElement('strong'); s.textContent = title; result.append(s, detail);
    if (first) { history.innerHTML = ''; first = false; }
    const li = document.createElement('li'); li.textContent = `${new Date().toLocaleTimeString()}  ${gate()}  ${(text.match(/ITS\d\.[^#?&]{0,12}/) || [text.slice(0, 18)])[0]}…`;
    const b = document.createElement('b'); b.textContent = tag; li.append(b);
    history.prepend(li); while (history.children.length > 12) history.lastChild.remove();
  }

  $('scanForm').addEventListener('submit', async e => { e.preventDefault(); await handle(input.value); input.value = ''; input.focus(); });

  // camera scanning (Chrome / Edge / Android; needs https or localhost)
  let stream, timer, cooling = false;
  $('camBtn').addEventListener('click', async () => {
    const note = $('camNote'), video = $('cam');
    if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; clearInterval(timer); video.hidden = true; $('camBtn').textContent = '📷 Use camera'; return; }
    if (!('BarcodeDetector' in window)) { note.textContent = ' Camera scanning is not supported in this browser. Use a barcode scanner or paste the code.'; return; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      video.srcObject = stream; video.hidden = false; await video.play(); note.textContent = ''; $('camBtn').textContent = '⏹ Stop camera';
      const detector = new BarcodeDetector({ formats: ['qr_code'] });
      timer = setInterval(async () => {
        if (cooling) return;
        const codes = await detector.detect(video).catch(() => []);
        if (codes.length) { cooling = true; await handle(codes[0].rawValue); setTimeout(() => cooling = false, 2500); }
      }, 300);
    } catch { note.textContent = ' Could not open the camera. Allow camera access and use https or localhost.'; }
  });
})();
