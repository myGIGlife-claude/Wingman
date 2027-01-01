// Runs in the app's own page through its debug port: the functions scripts get must work in the real WebView.
const pages = await (await fetch('http://127.0.0.1:9333/json')).json();
const w = new WebSocket(pages.find(p => p.type === 'page').webSocketDebuggerUrl);
await new Promise(r => { w.onopen = r; });
const js = `(async () => {
  const gm = WingmanGM('try', { name: 'Try', version: '1' }), out = { at: location.href };
  gm.setValue('a', { b: 1 }); out.saved = gm.getValue('a').b === 1; gm.deleteValue('a');
  out.read = JSON.parse((await gm.GM.xmlHttpRequest({ url: 'https://ffscouter.com/api/v1/od-insurance/plans' })).responseText).plans.length > 0;
  out.tornRefused = await PDA_httpGet('https://www.torn.com/gym.php').then(() => false, () => true);
  out.noKey = JSON.parse((await PDA_httpGet('https://api.torn.com/v2/user?key=WingmanAppKey000')).responseText).error.code === 2;
  return out;
})()`;
w.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: js, awaitPromise: true, returnByValue: true } }));
const r = await Promise.race([new Promise(ok => { w.onmessage = e => { const m = JSON.parse(e.data); if (m.id === 1) ok(m.result); }; }), new Promise(ok => setTimeout(ok, 40000, 'timeout'))]);
const v = r.result?.value;
console.log(JSON.stringify(v ?? r));
process.exit(v && v.saved && v.read && v.tornRefused && v.noKey ? 0 : 1);
