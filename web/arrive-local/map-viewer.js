// Opens an image of the service map when a "View Routes" button ([data-map="monorail|metro|train|bus"]) is clicked.
(() => {
  const NAMES = { monorail: 'Monorail', metro: 'Cairo Metro – all lines', train: 'Rail network', bus: 'BRT network' };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

  const overlay = el('div', 'mv-overlay'), box = el('div', 'mv-box'), head = el('div', 'mv-head');
  const title = el('h2'), go = el('button', 'mv-go', 'Choose stations →'), save = el('a', '', '⬇ Save image'), close = el('button', 'mv-x', '×');
  const body = el('div', 'mv-body'), img = el('img'), hint = el('div', 'mv-hint', 'Tip: click the map to zoom in and out. Schematic map, not to scale.');
  go.type = close.type = 'button'; close.setAttribute('aria-label', 'Close'); save.setAttribute('download', '');
  overlay.setAttribute('aria-hidden', 'true'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
  head.append(title, go, save, close); body.append(img); box.append(head, body, hint); overlay.append(box); document.body.append(overlay);

  let current, lastFocus;
  function open(key, trigger) {
    current = key; lastFocus = trigger;
    const src = { metro: 'images/cairo_metro_all_lines.png' }[key] || 'images/network-map.svg', name = NAMES[key] || 'Route map';
    title.textContent = name + ' – route map'; box.setAttribute('aria-label', name + ' route map');
    body.classList.remove('zoomed'); body.querySelector('.mv-msg')?.remove(); img.hidden = false;
    img.alt = name + ' route map'; img.src = src; save.href = src; save.download = `ARRIVE-${key}-map.${src.split('.').pop()}`;
    go.hidden = !document.querySelector(`[data-open-${key}]`); // only when this page has that service's route popup
    overlay.classList.add('open'); overlay.setAttribute('aria-hidden', 'false'); document.body.style.overflow = 'hidden';
    close.focus();
  }
  function shut() {
    overlay.classList.remove('open'); overlay.setAttribute('aria-hidden', 'true'); document.body.style.overflow = '';
    lastFocus && lastFocus.focus && lastFocus.focus();
  }
  img.addEventListener('click', () => body.classList.toggle('zoomed'));
  img.addEventListener('error', () => { img.hidden = true; body.append(el('div', 'mv-msg', 'The map image could not be loaded. Check that the images folder is next to this page.')); });
  close.addEventListener('click', shut);
  overlay.addEventListener('click', e => { if (e.target === overlay) shut(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && overlay.classList.contains('open')) { e.stopImmediatePropagation(); shut(); } }, true);
  go.addEventListener('click', () => { const key = current; shut(); document.querySelector(`[data-open-${key}]`)?.click(); });

  // capture phase: runs before the card's own click handler, so the route popup does not open as well
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-map]');
    if (!t) return;
    e.preventDefault(); e.stopPropagation();
    open(t.dataset.map, t);
  }, true);
})();
