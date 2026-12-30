// node arcade/testes/naval-tela.mjs : what the finger and the eye get in the naval battle, on one page with a clock we control (no room, no network).
// Checks: size of the cells, aim and release, waiting button, one attack = one target (a tap changes it, only that sea is hit, every phone shows the same two faces),
// whoever is out, whoever left, the last look before the banner. FOTO=<dir>: also saves staged pictures (4, 3 and 2 people, two screen sizes).
import { spawn } from 'node:child_process'; import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { servir } from './servidor.mjs';
const porta = 8300 + Math.floor(Math.random() * 600), port = 9300 + Math.floor(Math.random() * 600), W = (ms) => new Promise(r => setTimeout(r, ms)); await servir(porta);
const ch = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + mkdtempSync(join(tmpdir(), 'naval-')), '--use-angle=d3d11', '--ignore-gpu-blocklist', '--no-first-run', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
setTimeout(() => { console.log(' FALHA tempo esgotado'); ch.kill(); process.exit(1); }, 420000);
let l; for (let i = 0; i < 80 && !l; i++) { await W(250); try { l = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page'); } catch { /* starting */ } }
const ws = new WebSocket(l.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r); let id = 0, falhas = 0; const P = {}, erros = [], ok = (c, t) => { console.log((c ? '  ok  ' : ' FALHA ') + t); if (!c) falhas++; };
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) P[m.id]?.(m.result || m); else if (m.method === 'Runtime.exceptionThrown') erros.push(m.params.exceptionDetails.exception?.description); else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') erros.push(m.params.args.map(a => a.value || a.description).join(' ').slice(0, 400)); };
const cdp = (method, params = {}) => new Promise(r => { P[++id] = r; ws.send(JSON.stringify({ id, method, params })); }), ev = async (x) => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result?.value; };
await cdp('Runtime.enable'); await cdp('Page.enable');

/** A match of q players on a bare stage. __F is the clock of the room; time only passes when we say so. */
async function monta(q, w, h, eu = 0, dpr = 1) {
  await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: true }); await cdp('Page.navigate', { url: `http://127.0.0.1:${porta}/arcade/` }); await W(500); for (let i = 0; i < 150 && !await ev(`document.body&&document.body.dataset.palco==='pronto'`).catch(() => 0); i++) await W(100);
  await ev(`(async () => {
    document.getElementById('arena').remove(); document.getElementById('ui').innerHTML = '<div id="hud"></div><div class="placar n${q}">' + ['bolota', 'faisca', 'onda', 'broto'].slice(0, ${q}).map(w => '<span class="t-hud">' + w[0] + '</span>').join('') + '</div>'; const cv = document.createElement('canvas'); cv.id = 'arena'; document.body.prepend(cv);
    const { criarArena } = await import('./src/arena.js'), N = await import('./src/jogos/naval.js'), g = await import('./src/jogos/naval-regra.js'); window.R = g.regras(${q}); window.SAIU = g.SAIU; window.enviado = []; window.F = 500; window.fora = new Set(); window.acabou = 0;
    const arena = await criarArena(cv, { adapta: false }), sem = (s = '') => { let h = 7; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return () => { h = (h + 0x6D2B79F5) >>> 0; let t = Math.imul(h ^ (h >>> 15), h | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }; window.sem = sem; const nada = () => {};
    window.jogo = await N.criar({ THREE: arena.THREE, arena, eu: 'p${eu}', joga: true, q: ${q}, duracao: 300000, hz: 8, semente: sem, fase: () => F, jogadores: ['bolota', 'faisca', 'onda', 'broto'].slice(0, ${q}).map((w, k) => ({ i: 'p' + k, n: w, w, k })), toque(f) { window.dedo = f; }, som: nada, vibra: nada, faixa: nada, esc: String, hud: document.getElementById('hud'), anfitriao: () => true, idAnfitriao: 'p0', online: (i) => !fora.has(i), enviar: nada, enviarFluxo: (d) => enviado.push(d), placar: nada, acabar() { acabou ||= F; } });
    window.anda = async (ms) => { let t = performance.now(); for (let r = 0; r < ms; r += 40) { F += 40; t += 40; jogo.quadro(0.04, F, t); if (r % 400 === 0) await new Promise(k => setTimeout(k)); } };
    window.casa = (c) => { const p = jogo.C.lugar(jogo.C.radar, c); return jogo.palco.naTela(p.x, p.y, p.z); }; window.T = (c, id = 1, o = {}) => ({ id, x: casa(c)[0], y: casa(c)[1], dist: 0, dx: 0, dy: 0, ms: 90, d: {}, ...o });
    window.comeca = (f) => { F = 13000; jogo.adota({ c: 13000, f }, []); }; window.frotas = (s) => Array.from({ length: ${q} }, (_, k) => R.sorteia(sem('f' + k + s)));
    window.temBarco = (o, c) => jogo.ini.f[o].some((b, i) => R.casasDe(b, R.FROTA[i]).includes(c)); window.agora = () => F >= jogo.E.abre && jogo.vis.n === jogo.tiros.length;
    /** Whoever has the turn fires at o: at water, or at a boat when acerta. */
    window.lance = (o, acerta) => { const E = jogo.E, v = E.vez, L = R.abertas(E, v, o), bate = (c) => R.alcance(E, c).some(x => !E.mar[o][x] && temBarco(o, x)), c = L.find(c => bate(c) === !!acerta) ?? L[0]; F = Math.max(F, E.abre); jogo.adota(jogo.ini, [...jogo.tiros, [R.tiro(v, o, c), Math.round(F)]]); return c; };
    window.vezDe = async (k) => { for (let i = 0; i < 90 && !(jogo.E.vez === k && agora()); i++) { if (F >= jogo.E.abre && jogo.E.vez !== k && jogo.vis.n === jogo.tiros.length) lance(R.abreEm(jogo.E, jogo.E.vez)); await anda(200); } };
    window.mascote = (k) => { const b = jogo.povo[k].base.position; return jogo.palco.naTela(b.x, 0.6, b.z); }; window.toca = (k) => { const [x, y] = mascote(k), p = { id: 5, x, y, dist: 0, dx: 0, dy: 0, ms: 90, d: {} }; dedo.inicio(p); dedo.fim(p); };
  })()`);
}
for (const [q, w, h, lx, lz] of [[4, 393, 852, 48, 48], [3, 360, 640, 46, 46], [4, 360, 640, 46, 46], [2, 360, 640, 46, 46]]) {
  await monta(q, w, h); await ev(`comeca(frotas(1)); anda(1500)`); const [x, z] = JSON.parse(await ev(`(async () => { await vezDe(0); await anda(600); const n = R.N, a = casa(0), b = casa(n - 1), c = casa(n * (n - 1)); return JSON.stringify([(b[0] - a[0]) / (n - 1), (c[1] - a[1]) / (n - 1)]); })()`)); ok(x >= lx && z >= lz, `${q} pessoas, ${w}x${h}: casa de ${x.toFixed(1)} x ${z.toFixed(1)} px`);
}
await monta(3, 393, 852);
ok(await ev(`(async () => { await anda(400); const b = document.querySelector('#hud button'), a = b.className; b.click(); await anda(200); return a !== b.className && b.disabled && b.textContent === 'Esperando' && b.style.opacity === '1'; })()`), 'Pronto tocado vira espera');
ok(await ev(`(async () => {
  comeca(frotas(2)); await anda(300); const r = []; await vezDe(1); dedo.inicio(T(0)); await vezDe(0); await anda(100); let n = jogo.tiros.length; dedo.fim(T(0)); r.push(jogo.tiros.length === n);
  const o = jogo.olhado, L = R.abertas(jogo.E, 0, o), a = L[0], b = L[7]; dedo.inicio(T(a)); r.push(jogo.tiros.length === n && jogo.C.mira.L[0] === R.alcance(jogo.E, a)[0]); dedo.move(T(b)); r.push(jogo.C.mira.L[0] === R.alcance(jogo.E, b)[0]); dedo.move({ ...T(b), x: 2, y: 840 }); r.push(!jogo.C.mira.L); dedo.fim({ ...T(b), x: 2, y: 840 }); r.push(jogo.tiros.length === n);
  dedo.inicio(T(a)); dedo.fim(T(a, 1, { cancelado: true })); r.push(jogo.tiros.length === n); dedo.inicio(T(a)); dedo.inicio(T(b, 2)); dedo.fim(T(b, 2)); r.push(jogo.tiros.length === n); dedo.move(T(b)); dedo.fim(T(b)); r.push(jogo.tiros.length === n + 1 && jogo.tiros.at(-1)[0] === R.tiro(0, o, b)); return r.join();
})()`) === Array(8).fill('true').join(), 'mira: antes da vez não vale, arrastar corrige, sair cancela, segundo dedo não atira, soltar atira');

// ---- one attack, one target
await monta(4, 393, 852);
const troca = JSON.parse(await ev(`(async () => {
  const { WHO } = await import('./src/kit.js'), vestido = () => jogo.C.radar.alto.material.color.getHex() === new jogo.C.radar.alto.material.color.constructor(WHO[jogo.gente[jogo.olhado].w].c).getHex();
  comeca(frotas(6)); await anda(1500); await vezDe(0); await anda(500); const r = [vestido()], n = jogo.tiros.length, antes = jogo.olhado, outros = R.alvos(jogo.E, 0).filter(o => o !== antes);
  for (const o of outros) { toca(o); r.push(jogo.olhado === o && jogo.C.dono === o - 1 && jogo.tiros.length === n); await anda(500); r.push(Math.abs(mascote(o)[0] - innerWidth / 2) < 12 && Number(jogo.seta.dataset.em) === o && vestido()); }
  r.push(enviado.some(d => d.m && d.m[0] === jogo.E.tiros && d.m[1] === outros[1])); toca(outros[1]); r.push(jogo.olhado === outros[1]);
  const o = outros[1], c = R.abertas(jogo.E, 0, o)[0], mar = jogo.E.mar.map(m => m.join('')); dedo.inicio(T(c)); dedo.fim(T(c)); r.push(jogo.tiros.at(-1)[0] === R.tiro(0, o, c)); await anda(1500);
  r.push([0, 1, 2, 3].every(k => (jogo.vis.mar[k].join('') !== mar[k]) === (k === o))); await vezDe(0); await anda(300); r.push(jogo.olhado === o); return JSON.stringify(r);
})()`)); ok(troca.every(Boolean), 'toque no adversário troca o mar sem gastar a vez; o tiro atinge só o alvo; na volta abre no último atacado ' + (troca.every(Boolean) ? '' : JSON.stringify(troca)));
ok(await ev(`(async () => { await vezDe(1); const m = (d) => jogo.receber('p1', d); m({ m: [jogo.E.tiros, 3] }); await anda(300); const a = jogo.olhado === 3; for (const x of [1, 9, -1, 2.5, '2', null]) m({ m: [jogo.E.tiros, x] }); m({ m: [jogo.E.tiros + 4, 2] }); m({ m: [] }); await anda(200); return a && [0, 2, 3].includes(jogo.olhado) && jogo.olhado !== 1; })()`), 'vejo o adversário escolher; alvo inventado é ignorado');
const RECUSA = await ev(`(() => { const E = jogo.E, v = E.vez, n = jogo.tiros.length, t = Math.round(Math.max(F, E.abre)), i = [jogo.ini.c, ...jogo.ini.f.flat(2)], L = jogo.tiros.flat(); for (const x of [R.tiro(v, v, 0), R.tiro(v, 7, 0), R.tiro((v + 1) % 4, v, 0), R.tiro(v, (v + 1) % 4, 60)]) jogo.receber('p1', { i, t: [...L, x, t] }); return jogo.tiros.length === n; })()`); ok(RECUSA, 'tiro em si mesmo, em ninguém, fora da vez ou fora do mar é recusado');

// ---- the same attack on the four phones: who fires, at whom, and whose sea is at the big place
const telas = []; for (let eu = 0; eu < 4; eu++) {
  await monta(4, 393, 852, eu); telas.push(JSON.parse(await ev(`(async () => {
    comeca(frotas(6)); await anda(1500); const L = []; for (const salto of [1, 2, 3, 1, 3, 2]) { for (let i = 0; i < 40 && !agora(); i++) await anda(100); const v = jogo.E.vez, o = (v + salto) % 4; lance(o, salto === 2); await anda(560); const d = jogo.seta.dataset, w = (n) => jogo.seta.querySelector('[data-r=' + n + ']').getAttribute('src'); const centro = Math.abs(mascote(o)[0] - innerWidth / 2) < 14, mim = o === ${eu}; L.push([d.de, d.em, w('de'), w('em'), jogo.seta.style.opacity, v + '' + o, centro, mim ? jogo.C.emMim > 0.95 && Number(jogo.perigo.style.opacity) > 0.9 : jogo.C.dono === [0, 1, 2, 3].filter(k => k !== ${eu}).indexOf(o) && jogo.C.emMim < 0.05 && Number(jogo.perigo.style.opacity) === 0]); await anda(700); } return JSON.stringify(L);
  })()`)));
}
const R4 = ['bolota', 'faisca', 'onda', 'broto'], certo = telas.every(L => L.length === 6 && L.every(x => x[0] + x[1] === x[5] && x[2] === `img/rosto-${R4[x[0]]}.jpg` && x[3] === `img/rosto-${R4[x[1]]}.jpg` && x[4] === '1' && x[6] && x[7])); ok(certo && new Set(telas.map(L => L.map(x => x[5]).join())).size === 1, 'seis ataques, quatro telas: os mesmos dois rostos, o alvo atrás do próprio mar, alerta só na tela de quem é atacado'); if (!certo) console.log(JSON.stringify(telas));

// ---- a page that reloads in the middle, with 4: from the summary alone it gets the same seas, the same turn and the same two faces; a late or repeated message changes nothing
const antes = await ev(`(async () => { await vezDe(1); await anda(400); return JSON.stringify({ d: jogo.resumo(), F, seta: jogo.seta.dataset.de + jogo.seta.dataset.em, mar: jogo.vis.mar.map(m => m.join('')).join('/'), n: jogo.tiros.length }); })()`); await monta(4, 393, 852, 3);
ok(await ev(`(async () => { const A = ${antes}; F = A.F; jogo.restaurar(JSON.parse(JSON.stringify(A.d)), 0); await anda(900); const igual = () => jogo.vis.mar.map(m => m.join('')).join('/') === A.mar && jogo.tiros.length === A.n && jogo.seta.dataset.de + jogo.seta.dataset.em === A.seta; const a = igual(); jogo.receber('p2', { i: A.d.i, t: A.d.t.slice(0, -4) }); jogo.receber('p2', A.d); await anda(200); return a && A.n > 5 && igual(); })()`), 'recarregou no meio, com 4: mesmos mares, mesma vez, mesmos rostos; mensagem velha ou repetida não muda nada');

// ---- out of the match, gone, the end
await monta(3, 393, 852);
const saiu = JSON.parse(await ev(`(async () => {
  comeca(frotas(3)); await anda(1300); for (let g = 0; g < 80 && jogo.E.inteiras[1]; g++) { for (let i = 0; i < 40 && !agora(); i++) await anda(100); lance(jogo.E.vez === 1 ? 2 : 1, jogo.E.vez !== 1); await anda(300); }
  await anda(2500); await vezDe(0); await anda(400); const r = [!jogo.E.fim, jogo.olhado === 2, !R.podeMirar(jogo.E, 0, 1)]; toca(1); r.push(jogo.olhado === 2); await vezDe(1); r.push(jogo.E.vez === 1); return JSON.stringify(r);
})()`)); ok(saiu.every(Boolean), 'quem perdeu a frota não pode mais ser alvo, e continua tendo a vez ' + (saiu.every(Boolean) ? '' : JSON.stringify(saiu)));
ok(await ev(`(async () => { comeca(frotas(4)); await anda(500); fora.add('p2'); await vezDe(0); await anda(6000); const cedo = jogo.E.fora[2]; await anda(9000); const saiu = jogo.E.fora[2] && !jogo.E.inteiras[2]; fora.delete('p2'); await anda(1500); return !cedo && saiu && !jogo.E.fora[2] && !jogo.E.fim; })()`), 'quem abandonou perde a frota depois da espera; se volta, joga sem frota');
const fim = JSON.parse(await ev(`(async () => {
  comeca(frotas(5)); await anda(300); for (let g = 0; g < 90 && !jogo.E.fim; g++) { const e = R.escolhe(jogo.E, jogo.E.vez, 1, sem('r' + g)); F = Math.max(F, jogo.E.abre); jogo.adota(jogo.ini, [...jogo.tiros, [R.tiro(jogo.E.vez, e.o, e.casa), Math.round(F)]]); if (!jogo.E.fim) await anda(1300); }
  const cai = jogo.tiros.at(-1)[1] + R.VOO, k = jogo.E.inteiras.findIndex(v => v); let viu = 0; for (let i = 0; i < 100 && !acabou; i++) { await anda(40); if (!viu && (k === 0 || jogo.C.deles[k - 1].every(b => b.ts)) && jogo.olhado === k) viu = F; } return JSON.stringify({ revela: viu - cai, acaba: acabou - cai, faixa: acabou + 1100 - viu, k, p: [0, 1, 2].map(i => jogo.pontos('p' + i)) });
})()`)); ok(fim.faixa >= 1500, 'barcos escondidos à vista por ' + (fim.faixa / 1000).toFixed(1) + ' s antes da faixa'); console.log('       ', JSON.stringify(fim));

// ---- pictures
if (process.env.FOTO) {
  const dir = process.env.FOTO, so = process.env.SO; mkdirSync(dir, { recursive: true }); const foto = async (n) => writeFileSync(join(dir, n + '.jpg'), Buffer.from((await cdp('Page.captureScreenshot', { format: 'jpeg', quality: 86 })).data, 'base64'));
  // a few rounds first, then each moment. gira(v, o, hit): goes on until v has the turn, then v fires at o
  const prep = `(async () => { comeca(frotas(6)); await anda(1500); window.espera = async () => { for (let i = 0; i < 60 && !agora(); i++) await anda(100); }; window.gira = async (v, o, hit) => { for (let i = 0; i < 12 && jogo.E.vez !== v; i++) { await espera(); if (jogo.E.vez !== v) lance(R.abreEm(jogo.E, jogo.E.vez), i % 3 === 0); await anda(200); } await espera(); if (o >= 0) { jogo.receber('p' + v, { m: [jogo.E.tiros, o] }); await anda(500); lance(o, hit); } }; for (let i = 0; i < jogo.gente.length * 1; i++) { await espera(); lance((jogo.E.vez + 1 + i % (jogo.gente.length - 1)) % jogo.gente.length, i % 2 === 0); await anda(200); } await espera(); })()`;
  for (const [q, w, h] of [[4, 393, 852], [4, 360, 640], [3, 393, 852], [3, 360, 640], [2, 393, 852], [2, 360, 640]]) {
    if (so && !so.split(',').includes(q + 'x' + w)) continue; const n = `${q}p-${w}-`; await monta(q, w, h, 0, 1.5); await ev(`(async () => { F = 1500; await anda(700); })()`); await foto(n + '0-esconder'); await ev(prep); await ev(`(async () => { await gira(0, -1); await anda(700); })()`); await foto(n + '1-minha-vez');
    if (q > 2) { await ev(`(async () => { const o = R.alvos(jogo.E, 0).filter(o => o !== jogo.olhado).at(-1); toca(o); await anda(120); })()`); await foto(n + '2a-trocando'); await ev(`anda(700)`); await foto(n + '2b-trocou'); }
    await ev(`(async () => { const c = R.abertas(jogo.E, 0, q3(jogo))[7]; dedo.inicio(T(c)); await anda(300); })()`.replace('q3(jogo)', q > 2 ? 'jogo.olhado' : '1')); await foto(n + '3-mirando'); await ev(`dedo.fim(T(0, 1, { cancelado: true }))`);
    await ev(`(async () => { lance(${q > 2 ? 'jogo.olhado' : 1}); await gira(1, 0, true); await anda(620); })()`); await foto(n + '4-me-atacam'); await ev(`anda(700)`); await foto(n + '4b-me-acertam');
    if (q > 2) { await ev(`(async () => { await gira(2, 1, true); await anda(620); })()`); await foto(n + '5-outros-dois'); await ev(`anda(750)`); await foto(n + '5b-acertou'); await ev(`(async () => { for (let g = 0; g < 60 && jogo.E.inteiras[${q - 1}]; g++) { await espera(); lance(jogo.E.vez === ${q - 1} ? 1 : ${q - 1}, jogo.E.vez !== ${q - 1}); await anda(300); } await anda(2600); await gira(0, -1); await anda(700); })()`); await foto(n + '6-eliminado'); }
  }
}
ok(!erros.length, 'sem erros\n' + erros.slice(0, 4).join('\n')); console.log(falhas ? falhas + ' FALHAS' : 'TUDO OK'); ch.kill(); process.exit(falhas ? 1 : 0);
