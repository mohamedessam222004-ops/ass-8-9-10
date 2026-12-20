// Motion: elements fade/slide in as they scroll into view, smooth page transitions, header shadow on scroll.
// Respects "reduce motion" in the system settings.
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SELECTOR = '.strip > div, .split .txt, .app .wrap > div, .step, .stats .grid4 > div, .sv .card, .perk, .panel, .act, main .card, .panel-w, .ticket, .option, .kpi, .hero .wrap > *, .sv-hero .wrap > *, .si-main section:not(.flow-card), .pending';

  const io = reduce ? null : new IntersectionObserver(entries => entries.forEach(e => {
    if (!e.isIntersecting) return;
    e.target.classList.add('in'); io.unobserve(e.target);
  }), { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });

  const prepare = root => {
    if (reduce) return;
    const groups = new Map();
    root.querySelectorAll?.(SELECTOR).forEach(el => {
      if (el.classList.contains('reveal') || el.closest('.ac-panel,.mm-overlay,.drawer')) return;
      // stagger siblings: 70ms apart
      const parent = el.parentElement;
      const i = groups.get(parent) ?? 0; groups.set(parent, i + 1);
      el.style.setProperty('--d', `${Math.min(i, 8) * 0.07}s`);
      el.classList.add('reveal');
      io.observe(el);
    });
  };
  const start = () => {
    prepare(document);
    document.querySelectorAll('.reveal:not(.in)').forEach(el => io?.observe(el));
    // content that pages draw later (route options, tickets, panels)
    if (!reduce) new MutationObserver(list => list.forEach(m => m.addedNodes.forEach(n => n.nodeType === 1 && (n.matches?.(SELECTOR) ? prepare(n.parentElement || document) : prepare(n))))).observe(document.body, { childList: true, subtree: true });

    // smooth leave animation for links to other pages of the site
    if (!reduce) document.addEventListener('click', e => {
      const a = e.target.closest('a[href]');
      if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || a.target || a.hasAttribute('download')) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname === location.pathname || !/\.html$/.test(url.pathname)) return;
      e.preventDefault();
      document.body.classList.add('leaving');
      setTimeout(() => { location.href = a.href; }, 200);
    });
    window.addEventListener('pageshow', ev => { if (ev.persisted) document.body.classList.remove('leaving'); });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
