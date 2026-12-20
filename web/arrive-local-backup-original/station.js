(() => {
  const $ = id => document.getElementById(id);
  const T = window.Tickets, input = $('scan'), result = $('result'), history = $('history');
  let first = true;

  async function handle(text) {
    if (!text.trim()) return;
    if (!window.crypto || !crypto.subtle) { result.className = 'gate-result bad'; result.textContent = 'Open this page with http://localhost or https://'; return; }
    const r = await T.verify(text);
    let cls = 'bad', title = '', detail = '';
    const route = r.ticket ? `${r.ticket.typeName || r.ticket.serviceName}: ${r.ticket.from} → ${r.ticket.to} · ${r.ticket.passengers} passenger${r.ticket.passengers > 1 ? 's' : ''}` : '';
    if (r.state === 'valid') { cls = 'valid'; title = '✔ VALID – OPEN GATE'; detail = route; if ($('redeem').checked) T.markUsed(r.ticket.id); }
    else if (r.state === 'used') { cls = 'warn'; title = '⚠ ALREADY USED'; detail = `${route} · used ${new Date(r.usedAt).toLocaleString()}`; }
    else if (r.state === 'expired') { cls = 'warn'; title = '⌛ EXPIRED'; detail = route; }
    else { title = '✖ INVALID QR CODE'; detail = 'This is not an ARRIVE ticket.'; }
    result.className = 'gate-result ' + cls; result.innerHTML = '';
    const s = document.createElement('strong'); s.textContent = title; result.append(s, detail);
    if (first) { history.innerHTML = ''; first = false; }
    const li = document.createElement('li'); li.textContent = `${new Date().toLocaleTimeString()}  ${r.ticket ? r.ticket.id : '—'}`;
    const tag = document.createElement('b'); tag.textContent = r.state.toUpperCase(); li.append(tag);
    history.prepend(li); while (history.children.length > 10) history.lastChild.remove();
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
