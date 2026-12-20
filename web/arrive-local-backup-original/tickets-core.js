// Tickets: creating, signing, QR drawing and checking at the gate. Uses localStorage (demo storage).
// DEMO NOTE: the signing key below ships inside this file, so anyone can read it. For real stations,
// tickets must be created and checked by a server that keeps the key secret.
window.Tickets = (() => {
  const TICKETS_KEY = 'arrive_tickets', ORDERS_KEY = 'arrive_orders', USED_KEY = 'arrive_gate_used';
  const SECRET = 'arrive-demo-signing-key-change-me';
  const read = (k, fallback) => { try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; } };
  const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));

  const b64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64url = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const enc = s => new TextEncoder().encode(s), dec = b => new TextDecoder().decode(b);

  async function sign(text) {
    const key = await crypto.subtle.importKey('raw', enc(SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return b64url(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc(text))).slice(0, 16));
  }
  const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

  async function createTicket({ service = 'monorail', typeIdx = 0, userId, fromIdx, toIdx, passengers, fare, total, orderId }) {
    const S = getService(service);
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const id = S.idPrefix + '-' + Array.from(crypto.getRandomValues(new Uint8Array(8)), b => alphabet[b % alphabet.length]).join('');
    const now = Date.now(), validUntil = now + S.validHours * 3600 * 1000;
    const body = b64url(enc(JSON.stringify({ i: id, s: S.key, y: typeIdx, f: fromIdx, t: toIdx, p: passengers, e: Math.floor(validUntil / 1000) })));
    const payload = 'ARR1.' + body + '.' + await sign('ARR1.' + body);
    const ticket = { id, service: S.key, typeIdx, userId, fromIdx, toIdx, passengers, fare, total, orderId, createdAt: now, validUntil, payload };
    const list = read(TICKETS_KEY, []); list.push(ticket); write(TICKETS_KEY, list);
    return ticket;
  }
  const saveOrder = o => { const l = read(ORDERS_KEY, []); l.push(o); write(ORDERS_KEY, l); };
  const list = userId => read(TICKETS_KEY, []).filter(t => t.userId === userId);
  const used = () => read(USED_KEY, {});
  function status(t) { if (used()[t.id]) return 'used'; if (Date.now() > t.validUntil) return 'expired'; return 'valid'; }
  function markUsed(id) {
    const u = used(); u[id] = new Date().toISOString(); write(USED_KEY, u);
  }

  // What a gate does with a scanned code
  async function verify(text) {
    const parts = String(text || '').trim().split('.');
    if (parts.length !== 3 || parts[0] !== 'ARR1') return { state: 'invalid' };
    if (!same(await sign('ARR1.' + parts[1]), parts[2])) return { state: 'invalid' };
    let d; try { d = JSON.parse(dec(unb64url(parts[1]))); } catch { return { state: 'invalid' }; }
    const S = getService(d.s);
    const Ty = S.types[d.y || 0] || S.types[0];
    const info = { id: d.i, service: S.key, serviceName: S.name, typeName: S.types.length > 1 ? Ty.name : '', from: Ty.stations[d.f], to: Ty.stations[d.t], passengers: d.p, expires: d.e * 1000 };
    if (!info.from || !info.to) return { state: 'invalid' };
    if (used()[info.id]) return { state: 'used', ticket: info, usedAt: used()[info.id] };
    if (Date.now() > info.expires) return { state: 'expired', ticket: info };
    return { state: 'valid', ticket: info };
  }

  // QR drawing (white background + quiet zone so phones and scanners read it easily)
  function drawQR(canvas, text, size) {
    const qr = qrcode(0, 'M'); qr.addData(text); qr.make();
    const n = qr.getModuleCount(), quiet = 4, cell = Math.floor(size / (n + quiet * 2));
    const px = cell * (n + quiet * 2);
    canvas.width = canvas.height = px;
    const ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, px, px); ctx.fillStyle = '#000';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) ctx.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
    return canvas;
  }
  const qrSvg = (text, cell = 8) => { const qr = qrcode(0, 'M'); qr.addData(text); qr.make(); return qr.createSvgTag({ cellSize: cell, margin: 4, scalable: true }); };
  function download(canvas, filename) { const a = document.createElement('a'); a.href = canvas.toDataURL('image/png'); a.download = filename; a.click(); }

  return { createTicket, saveOrder, list, status, markUsed, verify, drawQR, qrSvg, download };
})();
