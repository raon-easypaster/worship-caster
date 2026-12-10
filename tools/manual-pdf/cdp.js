// 아주 작은 크롬 원격 조종 도구 (DevTools Protocol)
const { spawn } = require('child_process');
const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function launch(dir, port = 9333) {
  const proc = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, '--hide-scrollbars',
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-component-extensions-with-background-pages', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
  let list;
  for (let i = 0; i < 150; i++) {
    try { list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); if (list.find(t => t.type === 'page' && t.url === 'about:blank')) break; } catch {}
    await sleep(200);
  }
  const page = list.find(t => t.type === 'page' && t.url === 'about:blank');
  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
  await new Promise(r => ws.once('open', r));
  let id = 0; const wait = new Map();
  ws.on('message', m => { const d = JSON.parse(m); if (d.id && wait.has(d.id)) { const { res, rej } = wait.get(d.id); wait.delete(d.id); d.error ? rej(new Error(JSON.stringify(d.error))) : res(d.result); } });
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; wait.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Page.enable'); await send('Runtime.enable');

  const api = {
    send,
    async size(w, h, dsf = 2) { await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dsf, mobile: false }); },
    async go(url, ms = 1500) { await send('Page.navigate', { url }); await sleep(ms); await api.eval('document.fonts.ready.then(() => 1)'); await sleep(300); },
    async eval(expr) {
      const r = await send('Runtime.evaluate', { expression: `(async () => { return (${expr}); })()`, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(expr.slice(0, 80) + ' → ' + JSON.stringify(r.exceptionDetails.exception?.description || r.exceptionDetails.text));
      return r.result.value;
    },
    async run(code, ms = 600) { await api.eval(`(async () => { ${code} })()`); await sleep(ms); },
    // sel 이 있으면 그 요소만, pad 만큼 여백
    async shot(file, sel, pad = 0) {
      let clip;
      if (sel) {
        const r = await api.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; })()`);
        if (!r) throw new Error('요소 없음: ' + sel);
        clip = { x: Math.max(0, r.x - pad), y: Math.max(0, r.y - pad), width: r.w + pad * 2, height: r.h + pad * 2, scale: 1 };
      }
      const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip } : {}) });
      fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
      console.log('✓', path.basename(file));
    },
    async transparent(on) { await send('Emulation.setDefaultBackgroundColorOverride', on ? { color: { r: 0, g: 0, b: 0, a: 0 } } : {}); },
    async pdf(file, opts = {}) {
      const r = await send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true, ...opts });
      fs.writeFileSync(file, Buffer.from(r.data, 'base64')); console.log('✓', path.basename(file));
    },
    close() { ws.close(); proc.kill(); },
  };
  return api;
}
module.exports = { launch, sleep };
