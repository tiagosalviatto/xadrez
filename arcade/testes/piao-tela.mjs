// node arcade/testes/piao-tela.mjs <outdir> [scene ...] : the spinning tops on a bare stage with a clock we control. Photos of each moment (chase, hit, edge,
// fall, small bowl, watchers) with 2, 3 and 4 players in two screen sizes, plus the cover (scene capa). LARG=360x640 changes the screen.
import { spawn } from 'node:child_process'; import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { servir } from './servidor.mjs';
const [out, ...so] = process.argv.slice(2), porta = 8300 + Math.floor(Math.random() * 600), port = 9300 + Math.floor(Math.random() * 600), W = (ms) => new Promise(r => setTimeout(r, ms)); mkdirSync(out, { recursive: true }); await servir(porta);
const ch = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + mkdtempSync(join(tmpdir(), 'piao-')), '--use-angle=d3d11', '--ignore-gpu-blocklist', '--no-first-run', '--mute-audio', 'about:blank'], { stdio: 'ignore' }); setTimeout(() => { console.log(' FALHA tempo esgotado'); ch.kill(); process.exit(1); }, 115000);
let l; for (let i = 0; i < 80 && !l; i++) { await W(250); try { l = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page'); } catch { /* starting */ } }
const ws = new WebSocket(l.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r); let id = 0; const P = {}, erros = [];
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) P[m.id]?.(m.result || m); else if (m.method === 'Runtime.exceptionThrown') erros.push(m.params.exceptionDetails.exception?.description); else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') erros.push(m.params.args.map(a => a.value || a.description).join(' ').slice(0, 400)); };
const cdp = (method, params = {}) => new Promise(r => { P[++id] = r; ws.send(JSON.stringify({ id, method, params })); }), ev = async (x) => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result?.value; };
await cdp('Runtime.enable'); await cdp('Page.enable');
const foto = async (n, clip) => writeFileSync(join(out, n + '.jpg'), Buffer.from((await cdp('Page.captureScreenshot', { format: 'jpeg', quality: 88, ...(clip ? { clip } : {}) })).data, 'base64'));
/** Match of q on a bare stage. anda(ms): time passes in frames of 1/60 s, drawing the last one. poe(k, x, z, vx, vz): moves a top. man[k] = [x, z]: its stick. */
async function monta(q, w, h, dpr = 1.5, eu = 0) {
  await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: true }); await cdp('Page.navigate', { url: `http://127.0.0.1:${porta}/arcade/` }); await W(400); for (let i = 0; i < 150 && !await ev(`document.body&&document.body.dataset.palco==='pronto'`).catch(() => 0); i++) await W(100);
  await ev(`(async () => {
    document.getElementById('arena').remove(); document.getElementById('ui').innerHTML = '<div id="hud"></div><div class="placar n${q}"><span class="t-hud">1:32</span></div>'; const cv = document.createElement('canvas'); cv.id = 'arena'; document.body.prepend(cv); const nada = () => {};
    const { criarArena } = await import('./src/arena.js'), N = await import('./src/jogos/piao.js'); window.R = await import('./src/jogos/piao-regra.js'); window.F = -3000; window.sons = []; window.man = {}; const arena = window.arena = await criarArena(cv, { adapta: false });
    let a = 9; Math.random = () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
    window.jogo = await N.criar({ THREE: arena.THREE, arena, eu: 'p${eu}', joga: ${eu === 0}, q: ${q}, duracao: 120000, hz: 8, fase: () => F, jogadores: ['bolota', 'faisca', 'onda', 'broto'].slice(0, ${q}).map((w, k) => ({ i: 'p' + k, n: ['Bia', 'Tiago', 'Ana', 'Léo'][k], w, k })), toque(f) { window.dedo = f; }, som: (n) => sons.push(n), vibra: nada, faixa: nada, esc: String, hud: document.getElementById('hud'), idAnfitriao: 'p0', online: () => true, enviar: nada, placar: nada, acabar() { window.acabou = F; } });
    window.anda = async (ms) => { for (let r = 0; r < ms; r += 1000 / 60) { F += 1000 / 60; const n = jogo.C.n; for (const k in man) k === '${eu}' ? (window.tocou ||= (dedo.inicio({ id: 1, x: 196, y: 700, d: window.dd = {} }), 1), dd.ox = 196, dd.oy = 700, dedo.move({ id: 1, x: 196 + man[0][0] * 0.5, y: 700 + man[0][1] * 0.5, d: dd })) : jogo.receber('p' + k, { i: [[n + 1, man[k]]] }); jogo.quadro(1 / 60, F, F); if (Math.round(r / 16.67) % 24 === 0) await new Promise(k => setTimeout(k)); } await new Promise(k => requestAnimationFrame(() => requestAnimationFrame(k))); };
    window.poe = (k, x, z, vx = 0, vz = 0) => { const s = jogo.C.estado; s[k * R.P] = x; s[k * R.P + 1] = z; s[k * R.P + 2] = vx; s[k * R.P + 3] = vz; }; window.ate = async (f, max = 3000) => { for (let i = 0; i < max && !f(jogo.C.estado); i += 17) await anda(16); }; await anda(3000);
  })()`);
}
const [LW, LH] = (process.env.LARG || '393x852').split('x').map(Number), quer = (n) => !so.length || so.includes(n);
if (quer('dois')) {
  await monta(2, LW, LH); await ev(`anda(500)`); await foto('2-inicio'); await ev(`(async () => { poe(0, -2.4, 2.0, 0, 0); poe(1, 1.4, -1.2); man = {0: [80, -62], 1: [-30, 20]}; await anda(420); })()`); await foto('2-embalo'); if (process.env.PERTO) await foto('2-perto', { x: 80, y: 280, width: 260, height: 220, scale: 3 });
  await ev(`(async () => { const v = jogo.C.estado[R.FATOS]; await ate(s => s[R.FATOS] > v); await anda(34); })()`); await foto('2-choque'); await ev(`anda(130)`); await foto('2-choque-depois');
  await ev(`(async () => { man = {}; poe(0, 0.2, 1.9, 3, 6); poe(1, 1.0, 3.3, 0, 0); await anda(330); })()`); await foto('2-beira'); await ev(`anda(200)`); await foto('2-queda'); await ev(`(async () => { await ate(() => jogo.cena.J[1].fora === 2); await anda(110); })()`); await foto('2-plop');
  await ev(`(async () => { await ate(s => s[R.MODO] === 0 && s[R.RODADA] === 1, 4000); await anda(500); poe(0, -1, 1); poe(1, 1.2, -1); jogo.C.estado[R.INICIO] -= 940; man = {0: [30, -20], 1: [-30, 20]}; await anda(300); })()`); await foto('2-murcha');
}
if (quer('filme')) { // frame by frame around a hit and a fall
  await monta(2, LW, LH, 1); await ev(`(async () => { await anda(3300); poe(0, -2.4, 1.2, 0, 0); poe(1, 2.0, -0.4); man = {0: [95, -30], 1: [-10, 0]}; await anda(560); })()`); const clip = { x: 0, y: 200, width: LW, height: 420, scale: 0.8 };
  for (let i = 0; i < 24; i++) { await ev(`anda(${i < 8 ? 16 : i < 14 ? 33 : 60})`); await foto('f' + String(i).padStart(2, '0'), clip); }
}
if (quer('quatro')) {
  await monta(4, LW, LH); await ev(`anda(900)`); await foto('4-inicio'); await ev(`(async () => { poe(0, -2, 2.6, 3, -4); poe(1, 2.6, 2.2, -3, -3); poe(2, 2, -2.4, -5, 2); poe(3, -2.6, -2, 4, 3); man = {0: [70, -70], 1: [-70, -70], 2: [-90, 30], 3: [90, 30]}; await anda(330); })()`); await foto('4-choque');
  await ev(`(async () => { man = {0: [0, 0], 1: [0, 0], 2: [0, 0], 3: [0, 0]}; poe(0, -2, 1.5); poe(1, 2, 1.5); poe(2, 4.9, 1, 6, 1); poe(3, 0, -2); await anda(500); poe(3, -4.9, 1, -6, 0); poe(0, -2.5, 1); poe(1, 2.5, 1); await anda(2300); man = {0: [90, 0], 1: [-90, 0]}; await anda(330); })()`); await foto('4-espia');
}
if (quer('beira')) { // the top waits on the rim until the fall is certain; then a round nobody wins
  await monta(2, LW, LH); await ev(`(async () => { await anda(1500); poe(0, 0, -1); poe(1, 1.5, 3.9, 1, 5); await ate(s => !s[14], 900); await anda(140); })()`); await foto('b-segura'); await ev(`(async () => { await ate(s => s[R.RODADA] === 1 && s[R.MODO] === 0, 4000); poe(0, 1, 0); poe(1, 4.4, 0.3, 6, 0); await ate(s => !s[14], 900); await ate(() => jogo.cena.J[1].fora === 1); await anda(430); })()`); await foto('b-lado');
  await ev(`(async () => { await ate(s => s[R.RODADA] === 2 && s[R.MODO] === 0, 4000); await anda(1200); poe(0, -4.4, 0.6, -5, 0); poe(1, 4.4, 0.6, 5, 0); await ate(s => s[R.MODO] === 1, 900); await anda(1500); })()`); await foto('b-ninguem');
}
if (quer('tres')) { await monta(3, LW, LH); await ev(`anda(900)`); await foto('3-inicio'); await ev(`(async () => { man = {0: [30, 90], 1: [60, -90], 2: [-90, 40]}; await anda(500); })()`); await foto('3-jogo'); }
if (quer('capa')) {
  await monta(4, 640, 480, 1, 9); await ev(`(async () => { document.getElementById('ui').style.display = 'none'; const V = jogo.palco.V || arena.THREE.Vector3; jogo.palco.camera({ pontos: [[-3.4, 0.6, 1.6], [3.4, 0.6, 1.6], [0, 0, 3.3], [0, 2.6, -3.2]].map(a => new arena.THREE.Vector3(...a)), el: 34, az: 8, faixa: [0.06, 0.98] }); poe(0, -2.35, 1.5, 6, -2); poe(1, 0.95, 0.5, -3, 0); poe(2, 3.2, -1.4, -1, 1); poe(3, -1.8, -2.6, 1, 1); man = {0: [100, -30], 1: [-60, 0]}; const v = jogo.C.estado[R.FATOS]; await ate(s => s[R.FATOS] > v); await anda(50); })()`); await foto('capa', { x: 0, y: 0, width: 640, height: 480, scale: 1 });
}
console.log(erros.length ? ' FALHA\n' + erros.slice(0, 4).join('\n') : 'fotos em ' + out); ch.kill(); process.exit(erros.length ? 1 : 0);
