// Runs in the app's own page through its debug port: the functions scripts get must work in the real WebView.
const pages = await (await fetch('http://127.0.0.1:9333/json')).json();
const w = new WebSocket(pages.find(p => p.type === 'page').webSocketDebuggerUrl);
await new Promise(r => { w.onopen = r; });
// "width fold|phone": only the page's width, for folding while the app runs.
if (process.argv[2] === 'width') {
  w.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: 'innerWidth', returnByValue: true } }));
  const n = await new Promise(ok => { w.onmessage = e => { const m = JSON.parse(e.data); if (m.id === 1) ok(m.result.result.value); }; });
  console.log(`page width ${n}, wanted: ${process.argv[3]}`);
  process.exit((process.argv[3] === 'fold' ? n > 1000 : n < 600) ? 0 : 1);
}
const js = `(async () => {
  const gm = WingmanGM('try', { name: 'Try', version: '1' }), out = { at: location.href, width: innerWidth };
  gm.setValue('a', { b: 1 }); out.saved = gm.getValue('a').b === 1; gm.deleteValue('a');
  out.read = JSON.parse((await gm.GM.xmlHttpRequest({ url: 'https://ffscouter.com/api/v1/od-insurance/plans' })).responseText).plans.length > 0;
  out.tornRefused = await PDA_httpGet('https://www.torn.com/gym.php').then(() => false, () => true);
  out.noKey = JSON.parse((await PDA_httpGet('https://api.torn.com/v2/user?key=WingmanAppKey000')).responseText).error.code === 2;
  return out;
})()`;
// An open Fold must get Torn's full page (above 1000 wide), a phone its phone page.
const good = v => v && (process.argv[2] === 'fold' ? v.width > 1000 : v.width < 600) && v.saved && v.read && v.tornRefused && v.noKey;
// Three tries: Torn's page can reload under the check, and ffscouter.com can fail to answer. A broken bridge fails all three.
let ok = false;
for (let id = 1; id <= 3 && !ok; id++) {
  if (id > 1) await new Promise(r => setTimeout(r, 5000));
  const answer = new Promise(done => { w.onmessage = e => { const x = JSON.parse(e.data); if (x.id === id) done(x); }; });
  w.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: js, awaitPromise: true, returnByValue: true } }));
  const m = await Promise.race([answer, new Promise(done => setTimeout(done, 30000, { error: 'no answer in 30 seconds' }))]);
  const wrong = m.error ?? m.result.exceptionDetails?.exception;
  console.log(`try ${id}:`, JSON.stringify(wrong ? { error: wrong.description ?? wrong.value ?? wrong.message ?? wrong } : m.result.result.value));
  ok = !wrong && !!good(m.result.result.value);
}
process.exit(ok ? 0 : 1);
