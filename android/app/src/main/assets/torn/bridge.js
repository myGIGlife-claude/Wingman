// What scripts get from the app: reading addresses (PDA_httpGet and friends, the GM functions). The app decides what may be read and where the Torn key goes.
(function () {
  if (window.top !== window || !window.WingmanNative) return;
  const app = window.WingmanNative;
  const KEY = 'WingmanAppKey000'; // the stand-in for the player's key
  const waiting = new Map();
  let last = 0;
  app.onmessage = e => {
    const m = JSON.parse(e.data), done = waiting.get(m.id);
    waiting.delete(m.id);
    if (done) done(m);
  };
  const ask = msg => new Promise(done => { const id = ++last; waiting.set(id, done); app.postMessage(JSON.stringify({ ...msg, id })); });
  const hidden = (name, value) => Object.defineProperty(window, name, { value, writable: true, configurable: true });

  // An object as body becomes form fields, as in Torn PDA.
  const bodyText = b => b == null ? null : typeof b === 'string' ? b : String(new URLSearchParams(b));
  async function http(method, url, headers, body) {
    const h = Object.fromEntries(Object.entries(headers || {}).map(([k, v]) => [k, String(v)]));
    if (body != null && typeof body !== 'string' && !Object.keys(h).some(k => /^content-type$/i.test(k))) h['Content-Type'] = 'application/x-www-form-urlencoded';
    const m = await ask({ http: { method, url: new URL(url, location.href).href, headers: h, body: bodyText(body) } });
    if (m.error) throw new Error(m.error);
    return { status: m.status, statusText: m.status === 200 ? 'OK' : '', responseText: m.text, responseHeaders: m.headers || '' };
  }
  window.PDA_httpGet = (url, headers) => http('GET', url, headers);
  window.PDA_httpPost = (url, headers, body) => http('POST', url, headers, body);
  window.PDA_httpPut = (url, headers, body) => http('PUT', url, headers, body);
  window.PDA_httpDelete = (url, headers) => http('DELETE', url, headers);

  // Scripts that call Torn's API straight from the page hold only the stand-in key, so those calls go through the app too.
  const pageFetch = window.fetch;
  window.fetch = function (input, init) {
    const url = String((input && input.url) || input);
    if (!url.startsWith('https://') || !url.includes(KEY)) return pageFetch.apply(this, arguments);
    return http((init && init.method) || 'GET', url, init && init.headers instanceof Headers ? Object.fromEntries(init.headers) : init && init.headers, init && init.body)
      .then(r => new Response(r.responseText, { status: r.status || 200, headers: { 'Content-Type': 'application/json' } }), e => { throw new TypeError(e.message); });
  };

  hidden('WingmanSaveLayout', layout => ask({ layout }));

  // The usual userscript functions, for scripts the player added. Saved values live in the page's storage, apart for each script.
  hidden('WingmanGM', (id, script) => {
    const at = `wmgm:${id}:`;
    const getValue = (k, d) => { const v = localStorage.getItem(at + k); if (v === null) return d; try { return JSON.parse(v); } catch (e) { return d; } };
    const setValue = (k, v) => { if (v === undefined) localStorage.removeItem(at + k); else localStorage.setItem(at + k, JSON.stringify(v)); };
    const deleteValue = k => localStorage.removeItem(at + k);
    const listValues = () => Object.keys(localStorage).filter(k => k.startsWith(at)).map(k => k.slice(at.length));
    const getValues = ks => Object.fromEntries(Array.isArray(ks) ? ks.map(k => [k, getValue(k)]) : Object.entries(ks).map(([k, d]) => [k, getValue(k, d)]));
    const setValues = o => Object.entries(o).forEach(([k, v]) => setValue(k, v));
    const deleteValues = ks => ks.forEach(deleteValue);
    const addStyle = css => {
      const s = document.createElement('style');
      s.textContent = css;
      (document.head || document.documentElement).append(s);
      return s;
    };
    const setClipboard = text => navigator.clipboard.writeText(String(text));
    const notification = (a, title) => { const o = typeof a === 'object' ? a : { text: a, title }; ask({ toast: [o.title, o.text].filter(Boolean).join(': ') }); };
    const openInTab = url => window.open(url, '_blank');
    const request = o => {
      let over = false;
      const call = (f, r) => { if (!over && typeof f === 'function') f.call(r, r); };
      const done = http((o.method || 'GET').toUpperCase(), String(o.url), o.headers, o.data).then(r => {
        let response = r.responseText;
        if (o.responseType === 'json') try { response = JSON.parse(response); } catch (e) { response = null; }
        const out = { ...r, response, readyState: 4, finalUrl: String(o.url), context: o.context };
        call(o.onreadystatechange, out); call(o.onload, out); call(o.onloadend, out);
        return out;
      }, err => {
        const out = { status: 0, statusText: err.message, error: err.message, responseText: '', response: null, readyState: 4, finalUrl: String(o.url), context: o.context };
        call(o.onerror, out); call(o.onloadend, out);
        if (!o.onerror) console.warn(`${script.name}: ${err.message}`);
        return out;
      });
      return { abort() { over = true; if (typeof o.onabort === 'function') o.onabort(); }, done };
    };
    const later = f => async (...a) => f(...a);
    const nothing = () => 0;
    const GM = {
      info: { script, scriptHandler: 'Wingman', version: '1' },
      getValue: later(getValue), setValue: later(setValue), deleteValue: later(deleteValue), listValues: later(listValues),
      getValues: later(getValues), setValues: later(setValues), deleteValues: later(deleteValues), addStyle: later(addStyle),
      setClipboard: later(setClipboard), notification, openInTab, registerMenuCommand: nothing, xmlHttpRequest: o => request(o).done,
    };
    return { GM, getValue, setValue, deleteValue, listValues, getValues, setValues, deleteValues, addStyle, setClipboard, notification, openInTab, request, nothing };
  });
})();
