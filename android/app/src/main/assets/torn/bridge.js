// Gives the Wingman scripts the one Torn PDA function they use: PDA_httpGet. The app does the reading (Scripts.request decides from where).
(function () {
  if (window.top !== window || !window.WingmanNative) return;
  const app = window.WingmanNative;
  const waiting = new Map();
  let last = 0;
  app.onmessage = e => {
    const m = JSON.parse(e.data), done = waiting.get(m.id);
    waiting.delete(m.id);
    if (done) done(m);
  };
  const ask = msg => new Promise(done => { const id = ++last; waiting.set(id, done); app.postMessage(JSON.stringify({ ...msg, id })); });
  window.PDA_httpGet = async url => {
    const m = await ask({ get: String(url) });
    if (m.error) throw new Error(m.error);
    return { status: m.status, statusText: '', responseText: m.text, responseHeaders: '' };
  };
  Object.defineProperty(window, 'WingmanSaveLayout', { value: layout => ask({ layout }) });
})();
