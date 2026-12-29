// gerar.mjs OUTDIR "name|query" ... : opens marca/index.html in headless Chrome and saves window.saida (PNG with alpha).
// Starts its own static server. node arcade/marca/gerar.mjs <dir> "logo|s=logo&w=3200&h=960"
import { spawn } from 'node:child_process'; import { writeFileSync, mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { servir } from '../testes/servidor.mjs';
const [out, ...jobs] = process.argv.slice(2), sp = 8151, port = 9900 + Math.floor(Math.random() * 90); await servir(sp);
const ch = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + mkdtempSync(join(tmpdir(), 'marca-')), '--use-angle=d3d11', '--ignore-gpu-blocklist', '--no-first-run', '--disable-extensions', 'about:blank'], { stdio: 'ignore' });
const wait = (ms) => new Promise(r => setTimeout(r, ms)); let list; for (let i = 0; i < 60 && !list; i++) { await wait(250); try { list = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); } catch {} }
const ws = new WebSocket(list.find(t => t.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = (e) => { const m = JSON.parse(e.data); if (pend[m.id]) pend[m.id](m.result); };
const cdp = (method, params = {}) => new Promise(r => { pend[++id] = r; ws.send(JSON.stringify({ id, method, params })); }), js = async (e) => (await cdp('Runtime.evaluate', { expression: e }))?.result?.value;
for (const j of jobs) { const [n, q] = j.split('|'), t0 = Date.now(); await cdp('Page.navigate', { url: `http://127.0.0.1:${sp}/arcade/marca/index.html?${q}` }); let t = ''; await wait(300);
  while (Date.now() - t0 < 50000) { t = await js('document.title') || ''; if (/^(ok|erro)/.test(t)) break; await wait(200); }
  console.log(n, Date.now() - t0 + 'ms', t, await js('document.getElementById("e").textContent')); const d = await js('window.saida||""'); if (d) writeFileSync(join(out, n + '.png'), Buffer.from(d.split(',')[1], 'base64')); }
ch.kill(); process.exit(0);
