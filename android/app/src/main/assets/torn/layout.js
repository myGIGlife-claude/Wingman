// Saves how the page you are on is laid out (boxes, sizes, colors), so Wingman's look can be built without screenshots.
// Every letter becomes x and every digit 0. Links, form values, pictures and the chat are left out. It only reads the page already on screen.
(function () {
  if (window.top !== window || !window.WingmanSaveLayout) return;
  const WAIT = 4000, AGAIN = 7 * 864e5, MAX = 5000;
  const mask = s => s.replace(/\s+/g, ' ').trim().slice(0, 200).replace(/\p{L}/gu, 'x').replace(/\p{N}/gu, '0');
  const ids = s => String(s).replace(/\d{4,}/g, '0');
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'IFRAME', 'LINK', 'META']);

  function pageName() {
    const sid = /^[A-Za-z]{1,30}$/.exec(new URLSearchParams(location.search).get('sid') || '');
    return (location.pathname.replace(/\.php$/, '').replace(/[^A-Za-z_]+/g, '-').replace(/^-|-$/g, '') || 'index').slice(0, 40) + (sid ? '-' + sid[0] : '');
  }

  function read(root) {
    let n = 0;
    const walk = e => {
      if (SKIP.has(e.tagName) || /chat/i.test(e.id) || n >= MAX) return null;
      const r = e.getBoundingClientRect(), s = getComputedStyle(e);
      if (s.display === 'none') return null;
      n++;
      const o = { t: e.tagName.toLowerCase(), b: [r.x, r.y + scrollY, r.width, r.height].map(Math.round), d: s.display, p: s.position, f: s.fontSize + '/' + s.lineHeight, c: s.color, g: s.backgroundColor };
      if (e.id) o.i = ids(e.id);
      if (e.classList.length) o.k = ids(e.classList.value);
      if (e.type) o.y = String(e.type);
      const text = mask([...e.childNodes].filter(k => k.nodeType === 3).map(k => k.data).join(' '));
      if (text) o.x = text;
      if (e.namespaceURI !== 'http://www.w3.org/2000/svg') { const kids = [...e.children].map(walk).filter(Boolean); if (kids.length) o.n = kids; }
      return o;
    };
    return walk(root);
  }

  // Torn's style rules as the page already loaded them, so a saved layout can be drawn again as it really looks.
  function styles() {
    let css = '';
    for (const sheet of document.styleSheets) { try { if (sheet.ownerNode?.textContent?.includes('wml-')) continue; for (const rule of sheet.cssRules) css += rule.cssText.replace(/url\("data:(?:\\.|[^"\\])*"\)/g, 'none') + '\n'; } catch { /* a style sheet from another site can't be read */ } }
    return css.slice(0, 1_500_000);
  }

  async function save() {
    if (window._cf_chl_opt || location.pathname.includes('login') || document.querySelector('input[type=password]')) return;
    const page = pageName(), width = innerWidth < 600 ? 'phone' : innerWidth < 1000 ? 'fold' : 'wide', key = `wmapp:layout3:${page}:${width}`;
    if (Date.now() - Number(localStorage.getItem(key)) < AGAIN) return;
    const m = await window.WingmanSaveLayout({ page, width, size: [innerWidth, innerHeight], body: document.body.className, css: styles(), tree: read(document.body) });
    if (m.ok) localStorage.setItem(key, Date.now());
  }
  addEventListener('load', () => setTimeout(() => save().catch(err => console.warn('Wingman layout:', err)), WAIT));
})();
