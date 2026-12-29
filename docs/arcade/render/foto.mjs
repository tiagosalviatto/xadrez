// foto.mjs OUTDIR "name|query|w|h|scale" ... : stills via headless Chrome (CDP), waits for title "ok ..."
// Needs a static server at the repo root: python -m http.server 8137 --bind 127.0.0.1
import { spawn } from 'node:child_process'; import { writeFileSync, mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
const [out, ...jobs] = process.argv.slice(2), port = 9333 + Math.floor(Math.random() * 500), base = process.env.BASE || 'http://127.0.0.1:8137/docs/arcade/render/';
const ch = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + mkdtempSync(join(tmpdir(), 'arc-')), '--use-angle=d3d11', '--ignore-gpu-blocklist', '--hide-scrollbars', '--no-first-run', '--disable-extensions', 'about:blank'], { stdio: 'ignore' });
const wait = (ms) => new Promise(r => setTimeout(r, ms));
let list; for (let i = 0; i < 60 && !list; i++) { await wait(250); try { list = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); } catch {} }
const ws = new WebSocket(list.find(t => t.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const pend = {}; ws.onmessage = (e) => { const m = JSON.parse(e.data); if (pend[m.id]) pend[m.id](m.result); };
const cdp = (method, params = {}) => new Promise(r => { pend[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
for (const j of jobs) { const clica = process.env.CLICA;
  const [n, q, w = 393, h = 852, s = 2, full] = j.split('|');
  await cdp('Emulation.setDeviceMetricsOverride', { width: +w, height: +h, deviceScaleFactor: +s, mobile: false });
  await cdp('Page.navigate', { url: /^https?:/.test(q) ? q : base + q }); let t = ''; const t0 = Date.now();
  await wait(400); if (clica) { for (let i = 0; i < 60; i++) { if ((await cdp('Runtime.evaluate', { expression: 'document.querySelector("' + clica + '")?.disabled===false' })).result?.value) break; await wait(200); } await cdp('Runtime.evaluate', { expression: 'document.querySelector("' + clica + '").click()' }); }
  while (Date.now() - t0 < 60000) { t = (await cdp('Runtime.evaluate', { expression: 'document.title' }))?.result?.value || ''; if (/^(ok|erro)/.test(t) || (full && Date.now() - t0 > 4000)) break; await wait(200); }
  const err = (await cdp('Runtime.evaluate', { expression: '(document.getElementById("e")||{}).textContent||""' })).result.value;
  await wait(300); const o = full ? { captureBeyondViewport: true } : {}; if (full) { const m = await cdp('Page.getLayoutMetrics'); o.clip = { x: 0, y: 0, width: +w, height: m.cssContentSize.height, scale: 1 }; }
  const p = await cdp('Page.captureScreenshot', { format: 'png', ...o }); writeFileSync(join(out, n + '.png'), Buffer.from(p.data, 'base64')); console.log(n, Date.now() - t0 + 'ms', t, err);
}
ch.kill(); process.exit(0);
