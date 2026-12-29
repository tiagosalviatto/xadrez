// app.js: screens, invite and the first shared match. Room rules live in sala.js, transport in rede.js, stage in arena.js.
import { criarSala, MASCOTES, TEMPO } from './sala.js'; import { criarRede, sorteio, ehCodigo } from './rede.js'; import { VERSAO, JOGOS } from './config.js'; import { criarAudio } from './audio.js';
const $ = (q) => document.querySelector(q), esc = (s) => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'), url = new URLSearchParams(location.search), sufixo = url.get('eu') ? '-' + url.get('eu') : ''; // ?eu=2: a second person in the same browser (tests)
const ler = (k) => { try { return JSON.parse(localStorage.getItem('arcade-' + k + sufixo)); } catch { return null; } }, gravar = (k, v) => { try { v == null ? localStorage.removeItem('arcade-' + k + sufixo) : localStorage.setItem('arcade-' + k + sufixo, JSON.stringify(v)); } catch { /* private mode */ } };
const eu = ler('eu') || sorteio(8), pagina = sorteio(6); gravar('eu', eu); // kept on the device: a host that closes the page comes back as the same person
const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent), instalado = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const HZ = Math.min(20, Math.max(2, Number(url.get('hz')) || 8)), vibra = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch { /* iPhone */ } };
const CAT = [{ g: 'arena', n: 'Trombada', f: '45 s', img: 'trombada', o: 'Pegue mais estrelas que os outros. Trombar vale.', c: 'Arraste para correr. Toque para pular.' }, { g: 'cobrinhas', n: 'Cobrinhas', img: 'm1' }, { g: 'tinta', n: 'Tinta', img: 'm2' }, { g: 'martelada', n: 'Martelada', img: 'm3' }, { g: 'sinuca', n: 'Sinuca', img: 'm4' }];
const jogo = (g) => CAT.find(x => x.g === g) || CAT[0], rosto = (w) => `img/rosto-${MASCOTES.includes(w) ? w : 'bolota'}.jpg`;
let nome = ler('nome') || '', sala = null, rede = null, codigo = null, tela = '', folha = null, part = null, wake = null;
const ouvintes = new Set(); export const som = (nome, d) => { for (const f of ouvintes) f(nome, d); }; // cue bus: the sound bank plugs in here
export const ouvir = (f) => ouvintes.add(f);
const audio = criarAudio({ eu, ligado: ler('som') !== false }); ouvir(audio.tocar);
let arena = null; const cena = { nivel: ler('nivel') || 'leve', evento: (n, d) => { som(n, d); if (d.b && d.b.id === eu) { if (n === 'bumper_bounce' || n === 'bean_bump') vibra(18); if (n === 'stumble_wobble') vibra([30, 40, 30]); } } };
// The interface never waits for the 3D: the stage is loaded after the first paint and joins in when ready.
setTimeout(async () => { try { let m; for (let i = 0; !m; i++) try { m = await import('./arena.js' + (i ? '?t=' + i : '')); } catch (e) { if (i > 4) throw e; await new Promise(k => setTimeout(k, 500 * 2 ** i)); } arena = await m.criarArena($('#arena'), cena); arena.dono(eu); tela = ''; pintar(); document.body.dataset.palco = 'pronto'; } catch (e) { console.error(e); toast('Este navegador não abriu o 3D'); } }, 60);
const link = () => location.origin + location.pathname + '?room=' + codigo;
let toastT; const toast = (t) => { $('#toast').textContent = t; $('#toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('#toast').classList.remove('on'), 2600); };

// ---------------------------------------------------------------- room
function ligar(cod, criar, guardado) {
  desligar(false); codigo = cod;
  sala = criarSala({ eu, pagina, nome, mascote: ler('mascote'), jogos: JOGOS, agora: () => performance.now(), enviar: (e, m) => rede && rede.enviar(e, m), mudou: () => pintar(), log: (t) => console.log('[sala]', t) });
  rede = criarRede({ codigo, eu, pagina, mudou: (e) => { if (sala) sala.rede(e === 'dentro'); }, receber: (e, m, de, pg) => { if (e === 'mv' || e === 'placar') part && part.receber(e, m, de); else sala.receber(e, m, de, pg); } });
  criar ? sala.criar() : sala.entrar(guardado); history.replaceState(null, '', location.pathname + '?room=' + cod + (url.get('eu') ? '&eu=' + url.get('eu') : '') + (url.get('hz') ? '&hz=' + HZ : '')); tela = ''; pintar();
}
function desligar(sair = true) {
  if (part) part.fim(true); if (sala && sair) { sala.sair(); gravar('sala', null); } const r = rede; rede = null; if (r) sair ? setTimeout(r.fechar, 250) : r.fechar(); sala = null; codigo = null; folha = null;
  if (sair) { history.replaceState(null, '', location.pathname + (url.get('eu') ? '?eu=' + url.get('eu') : '')); tela = ''; pintar(); }
}
let gravei = 0; setInterval(() => {
  if (!sala) return; sala.tick(); if (sala.sentado && performance.now() - gravei > 2000) { gravei = performance.now(); gravar('sala', { cod: codigo, em: Date.now(), ...sala.guardar() }); } relogios(); avisos();
  const quer = !!sala.sentado && !document.hidden; if (quer && !wake && navigator.wakeLock) { wake = 1; navigator.wakeLock.request('screen').then(l => { wake = l; l.addEventListener('release', () => { wake = null; }); }, () => { wake = null; }); }
}, 250);
document.addEventListener('visibilitychange', () => { if (sala) document.hidden ? sala.esconder() : sala.mostrar(); }); addEventListener('pagehide', () => sala && sala.esconder()); addEventListener('pageshow', () => sala && !document.hidden && sala.mostrar());
let avisoRede = ''; async function avisos() { if (!rede || rede.estado === 'dentro') { avisoRede = ''; return; } const m = await rede?.motivo(); if (m && m !== avisoRede) { avisoRede = m; toast({ 'sem-internet': 'Sem internet neste celular', 'servidor-dormindo': 'O servidor está fora do ar', 'conexao-ruim': 'Conexão fraca, tentando de novo' }[m]); } }

// ---------------------------------------------------------------- screens (each paints once; #ui is only rebuilt when its key changes)
let chaveUi = '', chaveFolha = '';
const ui = (k, h) => { if (k !== chaveUi) { const foco = document.activeElement && document.activeElement.id; chaveUi = k; $('#ui').innerHTML = h; if (foco) $('#' + foco)?.focus(); } }, sobre = (k, h) => { if (k !== chaveFolha) { chaveFolha = k; $('#folha').innerHTML = h; desenhaQr(); } };
function pintar() {
  const st = sala && sala.estado, av = sala && sala.aviso; let t = !sala ? 'inicio' : av ? 'aviso' : !st || !sala.sentado ? 'entrando' : 'sala';
  if (arena && st && sala.sentado && st.m && (!part || part.k !== st.m.k) && sala.relogio < st.m.t0 + st.m.d) { if (part) part.fim(true); comecar(st.m); }
  if (part && st && !st.m && part.cedo()) { part.fim(true); toast('A partida acabou: só sobrou você'); }
  if (part) t = 'jogo'; if (t !== tela) { tela = t; document.body.dataset.tela = t; if (t !== 'jogo' && arena) arena.modo('sala', t === 'inicio' ? [0.1, 0.62] : [0.06, 0.52]); }
  if (t !== 'jogo' && arena) palco(st); if (t === 'inicio') return inicio(); if (t === 'aviso') return aviso(av); if (t === 'entrando') { sobre('', ''); return ui('entrando' + !!sala.vazia, `<div class="painel">${sala.vazia ? '<h2 class="t-titulo">Ninguém respondeu nesta sala</h2><p>Confira se quem convidou está com o jogo aberto.</p>' : '<h2 class="t-titulo">Entrando na sala…</h2>'}<button class="t-botao claro" data-a="sair">Voltar</button></div>`); }
  if (t === 'sala') telaSala(st);
}
function palco(st) { const l = st ? st.s.filter(c => c.on) : MASCOTES.map((w, i) => ({ i: 'demo' + i, w })), ids = l.map(c => c.i); arena.turma(l.length); arena.ids().forEach(i => ids.includes(i) || arena.tirar(i)); l.forEach((c, k) => arena.por(c.i, MASCOTES.includes(c.w) ? c.w : 'bolota', k)); }
function inicio() {
  const conv = ehCodigo((url.get('room') || '').toUpperCase()) && !inicio.saiu ? url.get('room').toUpperCase() : null, g = ler('sala'), volta = g && Date.now() - g.em < 72e5 && g.cod !== conv; sobre('', '');
  ui('inicio' + conv + volta + (ler('som') !== false), `<h1 class="logo t-banner sol">Inflados</h1><div class="painel"><input id="nome" maxlength="12" placeholder="Seu nome" autocomplete="nickname" value="${esc(nome)}" aria-label="Seu nome">
    ${conv ? `<button class="t-botao verde" data-a="entrar" data-c="${conv}">Entrar na sala</button><button class="link" data-a="criar">Criar outra sala</button>` : `<button class="t-botao" data-a="criar">Criar sala</button>${volta ? `<button class="t-botao verde" data-a="voltar">Voltar para a sala ${esc(g.cod)}</button>` : ''}<button class="link" data-a="digitar">Tenho um código</button>`}
    ${iphone && !instalado && !conv ? '<p class="dica">Para abrir em tela cheia: Compartilhar, depois <b>Adicionar à Tela de Início</b>.</p>' : ''}<button class="link" data-a="som">Som ${ler('som') !== false ? 'ligado' : 'desligado'}</button><a class="link" style="text-align:center;padding-top:10px;text-decoration:none" href="medir.html">Medir este celular · v${VERSAO}</a></div>`);
}
const AVISO = { cheia: ['A sala está cheia', 'Já tem 4 pessoas. Tente quando alguém sair.'], 'outra-aba': ['O jogo abriu em outra janela', 'Só a mais nova continua valendo.'], versao: ['Versões diferentes', 'Feche e abra o jogo nos dois celulares para atualizar.'] };
function aviso(a) { sobre('', ''); ui('aviso' + a, `<div class="painel"><h2 class="t-titulo">${AVISO[a][0]}</h2><p>${AVISO[a][1]}</p><button class="t-botao claro" data-a="sair">Voltar ao início</button></div>`); }
function telaSala(st) {
  const on = st.s.filter(c => c.on), anf = st.s.find(c => c.i === st.h), so = on.length < 2;
  ui('sala' + codigo + so + (anf && anf.n), `<div class="barra"><span class="t-hud">Sala ${esc(codigo)}</span><button class="t-botao roxo" data-a="convidar">Convidar</button></div><div class="painel"><h2 class="t-titulo">${so ? 'Chame mais alguém' : 'Qual vai ser?'}</h2>
    <div class="jogos">${CAT.map(j => `<button class="jogo ${j.o ? '' : 'breve'}" ${j.o ? `data-a="ficha" data-g="${j.g}"` : 'data-a="breve"'}><img src="img/${j.img}.jpg" alt=""><div><span class="t-titulo">${j.n}</span><br><small>${j.o ? '2 a 4 · ' + j.f : 'Em construção'}</small></div></button>`).join('')}</div><button class="link" data-a="sair">Sair da sala</button></div>`);
  const p = st.p; if (p && folha !== 'dispensa' + p.k) return convite(st, p, on);
  if (!p && folha && folha.startsWith('dispensa')) folha = null;
  if (folha === 'convidar') return sobre('conv' + codigo, `<div class="veu" data-a="fechar"></div><div class="cartao"><h2 class="t-titulo">Aponte a câmera</h2><canvas id="qr"></canvas><span class="t-hud" style="justify-self:center;font-size:30px;letter-spacing:3px">${codigo}</span>${navigator.share ? '<button class="t-botao verde" data-a="mandar">Mandar o link</button>' : ''}<button class="t-botao claro" data-a="copiar">Copiar o link</button><button class="link" data-a="fechar">Fechar</button></div>`);
  if (folha && folha.startsWith('ficha:')) { const j = jogo(folha.slice(6)); return sobre(folha + so, `<div class="veu" data-a="fechar"></div><div class="cartao"><img class="capa" src="img/${j.img}.jpg" alt=""><h2 class="t-titulo" style="font-size:32px">${j.n}</h2><p class="t-sub">${j.o}</p><p class="dica">${j.c}</p><button class="t-botao" data-a="propor" data-g="${j.g}" ${so ? 'disabled' : ''}>${so ? 'Precisa de 2 jogadores' : 'Jogar'}</button><button class="link" data-a="fechar">Voltar</button></div>`); }
  sobre('', '');
}
function convite(st, p, on) {
  const quem = st.s.find(c => c.i === p.b), meu = p.b === eu, sim = p.s.includes(eu), n = on.filter(c => p.s.includes(c.i)).length;
  sobre('p' + p.k + p.s.join() + p.x.join() + on.length + !!p.f, `<div class="veu"></div><div class="cartao" ${chaveFolha.startsWith('p' + p.k) ? 'style="animation:none"' : ''}><h2 class="t-titulo">${meu ? 'Chamando a turma' : esc(quem ? quem.n : 'Alguém') + ' quer jogar'}<br>${jogo(p.g).n}</h2><div class="gente">${on.map(c => `<div class="${p.s.includes(c.i) ? '' : 'fora'}"><img src="${rosto(c.w)}" alt="">${c.i === eu ? 'Você' : esc(c.n)}</div>`).join('')}</div>
    <span class="t-hud" id="falta" style="justify-self:center">${n} de ${on.length}</span>${p.f ? '<div class="tempo"><i id="tempo"></i></div>' : ''}${sim ? `<button class="link" data-a="recusar">${meu ? 'Cancelar' : 'Desistir'}</button>` : '<button class="t-botao verde" data-a="topar">Bora!</button><button class="link" data-a="recusar">Agora não</button>'}</div>`); relogios();
}
function relogios() { const p = sala && sala.estado && sala.estado.p; if (p && p.f && $('#tempo')) { const f = Math.max(0, p.f - sala.relogio); $('#tempo').style.width = 100 * f / TEMPO.JANELA + '%'; $('#falta').textContent = 'Começa em ' + Math.ceil(f / 1000) + ' s'; } }
function desenhaQr() { const c = $('#qr'); if (!c) return; const q = qrcode(0, 'M'); q.addData(link(), 'Byte'); q.make(); const n = q.getModuleCount(), m = 8; c.width = c.height = (n + 8) * m; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000'; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect((x + 4) * m, (y + 4) * m, m, m); }

// ---------------------------------------------------------------- match: Trombada (stars)
function faixa(t, sub = '', sol = true, ms = 0) { $('#faixa').innerHTML = t ? `<div class="t-banner ${sol ? 'sol' : ''}">${t}</div>${sub ? `<div class="t-sub">${sub}</div>` : ''}` : ''; if (ms) setTimeout(() => { if ($('#faixa').textContent.startsWith(t)) faixa(''); }, ms); }
function comecar(m) {
  const joga = m.j.includes(eu), peguei = new Map(), T = [], gente = sala.estado.s.filter(c => m.j.includes(c.i)); let h = 0; for (const ch of m.k) h = (h * 31 + ch.charCodeAt(0)) >>> 0; const R = () => ((h = (Math.imul(h, 1664525) + 1013904223) >>> 0) / 4294967296);
  const q = m.j.length; arena.turma(q); const passoE = { 2: 1900, 3: 1550 }[q] || 1300, largada = { 2: 0, 3: 1.571 }[q] ?? 0.785; // about as many stars per person in any group size
  for (let t = 800; t < m.d - 2500; t += passoE) { const a = R() * 6.283, d = Math.sqrt(R()) * (arena.raio - 0.7); T.push([Math.cos(a) * d, Math.sin(a) * d, t]); }
  folha = null; sobre('', ''); arena.ids().forEach(i => m.j.includes(i) || arena.tirar(i)); m.j.forEach((i, k) => { const c = gente.find(x => x.i === i); if (c) { const b = arena.por(i, c.w, k), a = k / q * 6.283 + largada, d = arena.raio * 0.58; b.x = Math.cos(a) * d; b.z = Math.sin(a) * d; b.y = 2.5; b.vx = b.vz = 0; b.pj = null; } }); arena.semear(T); arena.modo('jogo', [0.1, 0.96]);
  // Whoever touched a star first by the ROOM clock owns it: every phone reaches the same score with no referee.
  const marca = (i, de, c) => { const o = peguei.get(i); if (!T[i] || !m.j.includes(de) || !(c >= m.t0 + T[i][2] - 400)) return; if (!o || c < o.c || (c === o.c && de < o.de)) { peguei.set(i, { de, c }); if (!o) { som('collect_chime', { de, n: pontos(de) }); if (de === eu) vibra(12); } placar(); } };
  const pontos = (id) => { let n = 0; for (const o of peguei.values()) if (o.de === id) n++; return n; };
  const placar = () => gente.forEach(c => { const e = $('#pt-' + m.j.indexOf(c.i)); if (e) e.textContent = pontos(c.i); });
  ui('jogo' + m.k, `<div class="placar n${q}">${gente.map(c => `<span class="t-hud"><img src="${rosto(c.w)}" alt="">${q < 4 ? `<small>${c.i === eu ? 'Você' : esc(c.n)}</small>` : ''}<span id="pt-${m.j.indexOf(c.i)}">0</span></span>`).join('')}</div><span class="t-hud relogio" id="rel"></span>`);
  let ultimo = 0, conta = null, acabou = false, dedo = null, parado = '', idade = 0; const atrasos = [], cv = $('#arena'), eu_ = () => arena.bolas.get(eu), minhas = [];
  const fase = () => sala.relogio - m.t0, ouvido = {
    pointerdown(e) { dedo = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), l: 0 }; }, pointermove(e) { if (!dedo || e.pointerId !== dedo.id) return; const dx = e.clientX - dedo.x, dy = e.clientY - dedo.y, l = Math.hypot(dx, dy), b = eu_(); dedo.l = Math.max(dedo.l, l); if (b && fase() > 0) { const k = l < 8 ? 0 : Math.min(1, l / 55) / l; b.dx = dx * k; b.dz = dy * k; } if (l > 80) { dedo.x += dx * (1 - 80 / l); dedo.y += dy * (1 - 80 / l); } },
    pointerup(e) { if (!dedo || e.pointerId !== dedo.id) return; if (performance.now() - dedo.t < 260 && dedo.l < 14 && fase() > 0) arena.pular(eu); dedo = null; const b = eu_(); if (b) b.dx = b.dz = 0; }, pointercancel() { dedo = null; const b = eu_(); if (b) b.dx = b.dz = 0; } };
  if (joga) for (const [k, f] of Object.entries(ouvido)) cv.addEventListener(k, f);
  arena.cadaQuadro((t) => {
    const f = fase(), b = eu_(); arena.estrelas.forEach((s, i) => { const on = f > s.t && !peguei.has(i) && !acabou; s.m.visible = on; if (on) { const q = Math.min(1, (f - s.t) / 300); s.m.scale.setScalar(q * (1 + 0.3 * Math.sin(q * 3.14))); s.m.position.y = 0.75 + Math.sin(t / 300 + i) * 0.12; s.m.rotation.y = t / 500 + i; if (joga && b && Math.hypot(b.x - s.x, b.z - s.z) < 0.85 && b.y < 1.2) { const c = Math.round(sala.relogio); minhas.push([i, c]); marca(i, eu, c); ultimo = 0; } } });
    const n = f < 0 ? Math.ceil(-f / 1000) : 0; if (f < 0 && n !== conta && n <= 3) { conta = n; faixa(String(n)); som('ui_pop', {}); vibra(10); } if (f >= 0 && conta !== 0 && f < 2000) { conta = 0; faixa('Já!', '', true, 700); som('ui_pop', {}); vibra(40); }
    const s = Math.max(0, Math.ceil((m.d - Math.max(0, f)) / 1000)), tx = '0:' + String(s).padStart(2, '0'); if ($('#rel') && $('#rel').textContent !== tx) $('#rel').textContent = tx;
    if (joga && b && !acabou && f > -1000 && performance.now() - ultimo > 1000 / HZ) { const v = [b.x, b.z, b.vx, b.vz].map(x => Math.round(x * 100) / 100), ch = v.join() + b.pulos + minhas.length; if (ch !== parado || performance.now() - idade > 1000) { parado = ch; idade = ultimo = performance.now(); rede.enviar('mv', { d: [...v, b.pulos], c: Math.round(sala.relogio), g: minhas.slice(-4) }); } }
    if (f > m.d && !acabou) { acabou = true; if (joga) rede.enviar('placar', { k: m.k, g: minhas }); setTimeout(final, 700); } if (f > m.d + 5600) P.fim();
  });
  function final() {
    if (part !== P) return; const r = gente.map(c => ({ ...c, p: pontos(c.i) })).sort((a, b) => b.p - a.p), topo = r[0], emp = r.filter(x => x.p === topo.p).length > 1, venci = joga && pontos(eu) === topo.p; faixa(emp && venci ? 'Empate!' : venci ? 'Vitória!' : 'Fim!', r.map(x => `${x.i === eu ? 'Você' : esc(x.n)} ${x.p}`).join(' · '), venci); som(venci ? 'qualified_fanfare' : 'eliminated_honk', {}); vibra(venci ? [40, 60, 40, 60, 120] : 60);
    r.filter(x => x.p === topo.p).forEach(x => { let n = 0; const t = setInterval(() => { arena.pular(x.i); if (++n > 4 || part !== P) clearInterval(t); }, 750); });
  }
  const P = part = { k: m.k, cedo: () => fase() < m.d - 800, receber(e, x, de) { if (!m.j.includes(de) || de === eu) return; if (e === 'mv' && Array.isArray(x.d) && x.d.every(Number.isFinite)) { const a = sala.relogio - x.c; atrasos.push(a); if (atrasos.length > 600) atrasos.shift(); arena.remoto(de, x.d, a / 1000); } for (const [i, c] of (Array.isArray(x.g) ? x.g.slice(0, 60) : [])) marca(i, de, c); },
    fim(seco) { if (part !== P) return; part = null; for (const [k, f] of Object.entries(ouvido)) cv.removeEventListener(k, f); arena.cadaQuadro(null); arena.semear([]); faixa(''); atrasos.sort((a, b) => a - b); const q = arena.quadros.slice().sort((a, b) => a - b); gravar('ultima', { em: new Date().toISOString(), jogadores: m.j.length, atrasoP50: Math.round(atrasos[atrasos.length >> 1] ?? -1), atrasoP95: Math.round(atrasos[Math.floor(atrasos.length * 0.95)] ?? -1), quadroP50: +(q[q.length >> 1] || 0).toFixed(1), quadroP95: +(q[Math.floor(q.length * 0.95)] || 0).toFixed(1), quedas: rede ? rede.quedas : 0, placar: gente.map(c => c.n + ' ' + pontos(c.i)).join(', ') }); tela = ''; if (!seco) pintar(); }, pontos, get atrasos() { return atrasos; } };
}

// ---------------------------------------------------------------- floating names
const nomes = $('#nomes'), etiq = new Map(); (function segue() {
  requestAnimationFrame(segue); const st = sala && sala.estado; for (const [i, e] of etiq) if (!st || !arena || !arena.bolas.has(i)) { e.remove(); etiq.delete(i); } if (!st || !arena || document.hidden) return;
  for (const [i, b] of arena.bolas) { const c = st.s.find(x => x.i === i); if (!c) continue; let e = etiq.get(i); if (!e) { e = document.createElement('span'); e.className = 't-nome'; nomes.append(e); etiq.set(i, e); } const n = i === eu ? 'Você' : c.n; if (e.textContent !== n) e.textContent = n; const [x, y] = arena.tela(b); e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`; }
})();

// ---------------------------------------------------------------- taps
const pegaNome = () => { const v = ($('#nome')?.value || nome).trim(); if (!v) { $('#nome')?.focus(); toast('Escreva seu nome'); return false; } nome = v.slice(0, 12); gravar('nome', nome); return true; };
const A = {
  som: () => { const v = ler('som') === false; gravar('som', v); audio.ligar(v); pintar(); },
  criar: () => pegaNome() && ligar(sorteio(6), true), entrar: (e) => pegaNome() && ligar(e.dataset.c, false), voltar: () => { const g = ler('sala'); if (pegaNome() && g) ligar(g.cod, false, g); }, sair: () => { inicio.saiu = true; desligar(); },
  digitar: () => sobre('dig', '<div class="veu" data-a="fechar"></div><div class="cartao"><h2 class="t-titulo">Código da sala</h2><input id="cod" maxlength="6" autocapitalize="characters" autocomplete="off" aria-label="Código da sala" style="letter-spacing:5px;text-transform:uppercase"><button class="t-botao verde" data-a="ir">Entrar</button></div>'), ir: () => { const c = $('#cod').value.trim().toUpperCase(); if (!ehCodigo(c)) return toast('São 6 letras e números'); if (pegaNome()) ligar(c, false); },
  convidar: () => { folha = 'convidar'; pintar(); }, ficha: (e) => { folha = 'ficha:' + e.dataset.g; pintar(); }, breve: () => toast('Esse ainda está em construção'), fechar: () => { folha = null; chaveFolha = '?'; sobre('', ''); pintar(); },
  mandar: () => navigator.share({ title: 'Inflados', text: nome + ' chamou você para jogar', url: link() }).catch(() => {}), copiar: () => navigator.clipboard.writeText(link()).then(() => toast('Link copiado'), () => toast(link())),
  propor: (e) => { folha = null; sala.propor(e.dataset.g); pintar(); }, topar: () => { sala.topar(); if (arena) arena.pular(eu); }, recusar: () => { const p = sala.estado && sala.estado.p; if (p && p.b !== eu) folha = 'dispensa' + p.k; sala.recusar(); pintar(); },
};
document.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; if (b.matches('.t-botao,.jogo')) som('ui_pop', {}); A[b.dataset.a](b); });
document.addEventListener('pointerup', (e) => { const b = e.target.closest && e.target.closest('.t-botao'); if (b) { b.classList.remove('solta'); void b.offsetWidth; b.classList.add('solta'); } }); document.addEventListener('gesturestart', (e) => e.preventDefault());
// Same person reopening the invite or the home screen icon while the room is alive: go straight back.
const g0 = ler('sala'), alvo = (url.get('room') || '').toUpperCase(); if (g0 && nome && g0.cod === alvo && Date.now() - g0.em < 72e5) ligar(alvo, false, g0); else pintar();
try { sessionStorage.removeItem('arcade-tentou'); } catch { /* private mode */ }
window.__arcade = { get sala() { return sala; }, get rede() { return rede; }, get part() { return part; }, get arena() { return arena; }, audio, eu, ligar: (c, cr, n) => { nome = n; gravar('nome', n); ligar(c, cr); } };
