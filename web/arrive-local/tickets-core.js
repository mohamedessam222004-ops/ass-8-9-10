// QR drawing helpers. Tickets are created, signed and checked by the backend (the signing key never reaches the browser).
window.Tickets = (() => {
  // QR drawing (white background + quiet zone so phones and scanners read it easily)
  function drawQR(canvas, text, size) {
    const qr = qrcode(0, 'M'); qr.addData(text); qr.make();
    const n = qr.getModuleCount(), quiet = 4, cell = Math.max(1, Math.floor(size / (n + quiet * 2)));
    const px = cell * (n + quiet * 2);
    canvas.width = canvas.height = px;
    const ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, px, px); ctx.fillStyle = '#000';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) ctx.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
    return canvas;
  }
  const qrSvg = (text, cell = 8) => { const qr = qrcode(0, 'M'); qr.addData(text); qr.make(); return qr.createSvgTag({ cellSize: cell, margin: 4, scalable: true }); };
  function download(canvas, filename) { const a = document.createElement('a'); a.href = canvas.toDataURL('image/png'); a.download = filename; a.click(); }

  // shared formatting
  // language-aware (i18n.js): Arabic dates/times use Latin digits, money stays "EGP n" and is translated on screen
  const AR = window.ArrivePrefs?.lang === 'ar';
  const LOCALE = window.ArrivePrefs?.locale || [];
  const MODE = AR
    ? { metro: '🚇 مترو', monorail: '🚝 مونوريل', lrt: '🚈 قطار خفيف', brt: '🚌 أتوبيس ترددي', hsr: '🚄 قطار سريع', enr: '🚆 قطار', train: '🚆 قطار' }
    : { metro: '🚇 Metro', monorail: '🚝 Monorail', lrt: '🚈 Light Rail', brt: '🚌 BRT Bus', hsr: '🚄 High-Speed Rail', enr: '🚆 Train', train: '🚆 Train' };
  const modeName = m => MODE[m] || m;
  const fmt = d => new Date(d).toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short' });
  const time = d => new Date(d).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
  const money = n => `EGP ${Number(n).toFixed(Number(n) % 1 ? 2 : 0)}`;
  // station name in the current language (backend objects have name + nameAr)
  const station = s => (AR && s?.nameAr) || s?.name || '';

  return { drawQR, qrSvg, download, modeName, fmt, time, money, station, ar: AR };
})();
