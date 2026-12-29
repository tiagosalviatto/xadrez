// app.js: screens, invite and room. Rules: sala.js. Transport: rede.js. Stage: arena.js. Matches: partida.js + jogos/.
import { criarSala, MASCOTES, TEMPO } from './sala.js'; import { criarRede, sorteio, ehCodigo } from './rede.js'; import { VERSAO } from './config.js'; import { criarAudio } from './audio.js';
import { CATALOGO, DURACOES, jogoDe } from './catalogo.js'; import { criarPartida, carregar } from './partida.js'; import { criarPlacar } from './placar.js'; import { nativo } from './nativo.js';
const $ = (q) => document.querySelector(q), esc = (s) => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'), url = new URLSearchParams(location.search), sufixo = url.get('eu') ? '-' + url.get('eu') : ''; // ?eu=2: a second person in the same browser (tests)
const ler = (k) => { try { return JSON.parse(localStorage.getItem('arcade-' + k + sufixo)); } catch { return null; } }, gravar = (k, v) => { try { v == null ? localStorage.removeItem('arcade-' + k + sufixo) : localStorage.setItem('arcade-' + k + sufixo, JSON.stringify(v)); } catch { /* private mode */ } };
const eu = ler('eu') || sorteio(8), pagina = sorteio(6); gravar('eu', eu); // kept on the device: a host that closes the page comes back as the same person
const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent), instalado = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true, LOCAL = url.has('local');
const vibra = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch { /* iPhone */ } }, rosto = (w) => `img/rosto-${MASCOTES.includes(w) ? w : 'bolota'}.jpg`, capa = (g) => `img/jogos/${g}.jpg`;
const ouvintes = new Set(), som = (nome, d = {}) => { for (const f of ouvintes) f(nome, d); }; const audio = criarAudio({ eu, ligado: ler('som') !== false }); ouvintes.add(audio.tocar); // cue bus
const placar = criarPlacar({ ler, gravar, local: LOCAL });
let nome = ler('nome') || '', sala = null, rede = null, codigo = null, tela = '', folha = null, part = null, wake = null, ultimo = null, terminada = '';

// The interface never waits for the 3D: the stage loads after the first paint and joins in when ready.
let arena = null; const cena = { adapta: !url.has('robo'), nivel: ler('nivel') || 'leve', evento: (n, d) => { som(n, d); if (d.b && d.b.id === eu) { if (n === 'bumper_bounce' || n === 'bean_bump') vibra(18); if (n === 'stumble_wobble') vibra([30, 40, 30]); } } };
setTimeout(async () => { try { let m; for (let i = 0; !m; i++) try { m = await import('./arena.js' + (i ? '?t=' + i : '')); } catch (e) { if (i > 4) throw e; await new Promise(k => setTimeout(k, 500 * 2 ** i)); } arena = await m.criarArena($('#arena'), cena); arena.dono(eu); tela = ''; pintar(); document.body.dataset.palco = 'pronto'; } catch (e) { console.error(e); toast('Este navegador não abriu o 3D'); } }, 60);
const link = () => location.origin + location.pathname.replace(/index\.html$/, '') + '?room=' + codigo;
let toastT; const toast = (t) => { $('#toast').textContent = t; $('#toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('#toast').classList.remove('on'), 2400); };
const ICO = { trofeu: '<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H3.5c0 3 1.5 4.6 3.8 4.8M17 6h3.500c0 3-1.500 4.600-3.800 4.800M12 14v3.500M8 20.500h8M9.500 17.500h5"/>', som: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>', mudo: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5"/>', sair: '<path d="M14 4H6v16h8M10 12h10.500M17 8.500l3.500 3.500-3.500 3.500"/>', ok: '<path d="M5 12.500l4.500 4.500L19 7.500"/>' };
const ico = (n) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICO[n]}</svg>`;
// One small moving drawing per gesture (animated in app.css): the dot is the thumb.
const GESTOS = { arrastar: '<path class="tr" d="M14 44C24 20 40 56 52 22"/><circle class="dd" r="8" style="offset-path:path(\'M14 44C24 20 40 56 52 22\')"/>', tocar: '<circle class="on" cx="32" cy="34" r="17"/><circle class="tq" cx="32" cy="34" r="9"/>', deslizar: '<path class="tr" d="M14 46H34V16"/><path class="tr" d="M26 24l8-8 8 8"/><circle class="dd" r="8" style="offset-path:path(\'M14 46H34V16\')"/>', puxar: '<path class="tr" d="M32 12V50"/><path class="tr" d="M24 20l8-8 8 8"/><circle class="dd px" r="8" style="offset-path:path(\'M32 24V52\')"/>', segurar: '<circle class="on fixo" cx="32" cy="34" r="18"/><circle class="sg" cx="32" cy="34" r="10"/>', soltar: '<circle class="on" cx="32" cy="34" r="18"/><circle class="sl" cx="32" cy="34" r="10"/>' };
const comoSe = (j) => `<div class="gestos">${j.como.map(([g, t]) => `<div><svg viewBox="0 0 64 64" aria-hidden="true">${GESTOS[g]}</svg><span class="t-sub">${t}</span></div>`).join('')}</div>`;

// ---------------------------------------------------------------- room
async function ligar(cod, criar, guardado) {
  desligar(false); codigo = cod; const abrir = LOCAL ? (await import('./rede-local.js')).criarRedeLocal : criarRede;
  const durs = url.get('dur') ? Object.fromEntries(Object.keys(DURACOES).map(g => [g, Number(url.get('dur'))])) : DURACOES;
  sala = criarSala({ eu, pagina, nome, mascote: ler('mascote'), jogos: durs, agora: () => performance.now(), enviar: (e, m) => rede && rede.enviar(e, m), mudou: () => pintar(), log: (t) => console.log('[sala]', t) });
  rede = abrir({ codigo, eu, pagina, atraso: Number(url.get('atraso')) || 90, perda: Number(url.get('perda')) || 0, mudou: (e) => { if (sala) sala.rede(e === 'dentro'); }, receber: (e, m, de, pg) => { if (e === 'jg' || e === 'placar' || e === 'pede' || e === 'resumo') part && part.receber(e, m, de); else sala && sala.receber(e, m, de, pg); } });
  criar ? sala.criar() : sala.entrar(guardado); const q = new URLSearchParams(location.search); q.set('room', cod); history.replaceState(null, '', location.pathname + '?' + q); tela = ''; pintar();
}
function desligar(sair = true) {
  if (part) part.fim(true); if (sala && sair) { sala.sair(); gravar('sala', null); } const r = rede; rede = null; if (r) sair ? setTimeout(r.fechar, 250) : r.fechar(); sala = null; codigo = null; folha = null; ultimo = null; nativo.calar();
  if (sair) { const q = new URLSearchParams(location.search); q.delete('room'); history.replaceState(null, '', location.pathname + (q.size ? '?' + q : '')); tela = ''; pintar(); }
}
let gravei = 0; setInterval(() => {
  if (!sala) return; sala.tick(); if (sala.sentado && performance.now() - gravei > 2000) { gravei = performance.now(); gravar('sala', { cod: codigo, em: Date.now(), ...sala.guardar() }); } relogios(); avisos();
  const st = sala.estado; if (st && sala.sentado && !part && st.s.filter(c => c.on).length < 4 && !document.hidden) { nativo.convidar(link()); if (nativo.noApp && folha === 'convidar') pintar(); } else nativo.calar();
  const quer = !!sala.sentado && !document.hidden; if (quer && !wake && navigator.wakeLock) { wake = 1; navigator.wakeLock.request('screen').then(l => { wake = l; l.addEventListener('release', () => { wake = null; }); }, () => { wake = null; }); }
}, 250);
document.addEventListener('visibilitychange', () => { if (sala) document.hidden ? sala.esconder() : sala.mostrar(); }); addEventListener('pagehide', () => sala && sala.esconder()); addEventListener('pageshow', () => sala && !document.hidden && sala.mostrar());
let avisoRede = ''; async function avisos() { if (!rede || rede.estado === 'dentro') { avisoRede = ''; return; } const m = await rede?.motivo(); if (m && m !== avisoRede) { avisoRede = m; toast({ 'sem-internet': 'Sem internet', 'servidor-dormindo': 'O servidor está fora do ar', 'conexao-ruim': 'Conexão fraca' }[m]); } }

// ---------------------------------------------------------------- screens (#ui and #folha are only rebuilt when their key changes)
let chaveUi = '', chaveFolha = '';
const ui = (k, h) => { if (k !== chaveUi) { const foco = document.activeElement && document.activeElement.id; chaveUi = k; $('#ui').innerHTML = h; if (foco) $('#' + foco)?.focus(); } }, sobre = (k, h) => { if (k !== chaveFolha) { const mesma = k.split('~')[0] === chaveFolha.split('~')[0]; chaveFolha = k; $('#folha').innerHTML = h; if (mesma) $('#folha .cartao')?.classList.add('quieto'); desenhaQr(); } };
function pintar() {
  const st = sala && sala.estado, av = sala && sala.aviso; let t = !sala ? 'inicio' : av ? 'aviso' : !st || !sala.sentado ? 'entrando' : 'sala';
  if (arena && st && sala.sentado && st.m && st.m.k !== terminada && (!part || part.k !== st.m.k) && sala.relogio < st.m.t0 + st.m.d) { if (part) part.fim(true); comecar(st.m); }
  if (part && st && !st.m && part.cedo()) { terminada = part.k; part.fim(true); if (st.s.filter(c => c.on).length < 2) toast('Só sobrou você'); }
  if (st && st.p) carregar(st.p.g).catch(() => {}); // fetch the game while people decide
  if (part) t = 'jogo'; if (t !== tela) { tela = t; document.body.dataset.tela = t; if (t !== 'jogo' && arena) arena.modo('sala', t === 'inicio' ? [0.24, 0.66] : [0.06, 0.52]); }
  if (t !== 'jogo' && arena) palco(st); if (t === 'jogo') return; if (t === 'inicio') return inicio(); if (t === 'aviso') return aviso(av);
  if (t === 'entrando') { sobre('', ''); return ui('entrando' + !!sala.vazia, `<div class="painel">${sala.vazia ? '<h2 class="t-titulo">Ninguém nesta sala</h2>' : '<h2 class="t-titulo">Entrando…</h2>'}<button class="t-botao claro" data-a="sair">Voltar</button></div>`); }
  telaSala(st);
}
function palco(st) { const l = st ? st.s.filter(c => c.on) : MASCOTES.map((w, i) => ({ i: 'demo' + i, w })), ids = l.map(c => c.i); arena.turma(l.length); arena.ids().forEach(i => ids.includes(i) || arena.tirar(i)); l.forEach((c, k) => arena.por(c.i, MASCOTES.includes(c.w) ? c.w : 'bolota', k)); }
function inicio() {
  const conv = ehCodigo((url.get('room') || '').toUpperCase()) && !inicio.saiu ? url.get('room').toUpperCase() : null, g = ler('sala'), volta = g && Date.now() - g.em < 72e5 && g.cod !== conv, s = ler('som') !== false; if (!chaveFolha.startsWith('dig')) sobre('', '');
  ui('inicio' + conv + volta + s, `<div class="barra"><span></span><button class="redondo" data-a="som" aria-label="Som">${ico(s ? 'som' : 'mudo')}</button></div><h1 class="logo"><img src="img/marca/logo-800.webp" alt="Inflados" onerror="this.outerHTML='<span class=&quot;t-banner sol&quot;>Inflados</span>'"></h1><div class="painel"><input id="nome" maxlength="12" placeholder="Seu nome" autocomplete="nickname" value="${esc(nome)}" aria-label="Seu nome">
    ${conv ? `<button class="t-botao verde" data-a="entrar" data-c="${conv}">Entrar na sala</button><button class="link" data-a="criar">Criar outra</button>` : `${volta ? `<button class="t-botao verde" data-a="voltar">Voltar para a sala</button>` : ''}<button class="t-botao" data-a="criar">Criar sala</button><button class="link" data-a="digitar">Tenho um código</button>`}
    ${iphone && !instalado && !conv ? '<p class="dica">Tela cheia: Compartilhar, <b>Adicionar à Tela de Início</b></p>' : ''}${/Android/.test(navigator.userAgent) && !nativo.noApp && !conv ? '<a class="link baixar" href="apk/inflados.apk" download>Baixar o app</a>' : ''}<a class="rodape" href="medir.html">v${VERSAO}${nativo.versao() ? ' · app ' + esc(nativo.versao()) : ''}</a></div>`);
}
const AVISO = { cheia: 'A sala está cheia', 'outra-aba': 'O jogo abriu em outra janela', versao: 'Atualize o jogo nos dois celulares' };
function aviso(a) { sobre('', ''); ui('aviso' + a, `<div class="painel"><h2 class="t-titulo">${AVISO[a]}</h2><button class="t-botao claro" data-a="sair">Voltar</button></div>`); }
function telaSala(st) {
  const on = st.s.filter(c => c.on), so = on.length < 2, p = st.p;
  ui('sala' + codigo + so, `<div class="barra"><span class="t-hud">${esc(codigo)}</span><span class="grupo"><button class="redondo" data-a="placar" aria-label="Placar">${ico('trofeu')}</button><button class="t-botao roxo" data-a="convidar">Convidar</button></span></div><div class="painel"><div class="linha"><h2 class="t-titulo">${so ? 'Chame alguém' : 'Qual vai ser?'}</h2><button class="redondo claro" data-a="sair" aria-label="Sair da sala">${ico('sair')}</button></div>
    <div class="jogos">${CATALOGO.map(j => `<button class="jogo" data-a="ficha" data-g="${j.g}" style="--cor:${j.cor}"><img src="${capa(j.g)}" alt=""><span class="t-titulo">${j.n}</span></button>`).join('')}</div></div>`);
  if (p && folha !== 'dispensa' + p.k) return convite(st, p, on); if (!p && folha && folha.startsWith('dispensa')) folha = null;
  if (folha === 'convidar') return folhaConvidar(on.length); if (folha === 'placar') return folhaPlacar(st); if (folha === 'resultado' && ultimo) return folhaResultado(st, on);
  if (folha && folha.startsWith('ficha:')) { const j = jogoDe(folha.slice(6)); return sobre(folha + '~' + so, `<div class="veu" data-a="fechar"></div><div class="cartao" style="--cor:${j.cor}"><img class="capa" src="${capa(j.g)}" alt=""><h2 class="t-titulo grande">${j.n}</h2><p class="t-sub">${j.objetivo}</p>${comoSe(j)}<button class="t-botao" data-a="${so ? 'convidar' : 'propor'}" data-g="${j.g}">${so ? 'Chamar alguém' : 'Jogar'}</button></div>`); }
  sobre('', '');
}
function folhaConvidar(n) {
  if (n >= 4) { folha = null; return sobre('', ''); } const nfc = nativo.nfc();
  sobre('conv~' + codigo + nfc, `<div class="veu" data-a="fechar"></div><div class="cartao">${nfc === 'on' ? `<svg class="encosta" viewBox="0 0 220 130" aria-hidden="true"><g class="e1"><rect x="34" y="12" width="58" height="106" rx="13"/><circle cx="63" cy="104" r="4"/></g><g class="e2"><rect x="128" y="12" width="58" height="106" rx="13"/><circle cx="157" cy="104" r="4"/></g><g class="ondas"><path d="M103 48q-7 17 0 34M110 40q-11 25 0 50M117 48q7 17 0 34"/></g></svg><h2 class="t-titulo">Encoste os celulares</h2><details><summary class="t-sub">Usar QR</summary><canvas id="qr"></canvas></details>` : `${nfc === 'off' ? '<button class="t-botao" data-a="nfc">Ligar o NFC</button>' : ''}<h2 class="t-titulo">Aponte a câmera</h2><canvas id="qr"></canvas>`}<span class="t-hud codigo">${codigo}</span><button class="t-botao verde" data-a="${navigator.share ? 'mandar' : 'copiar'}">${navigator.share ? 'Mandar o link' : 'Copiar o link'}</button></div>`);
}
function convite(st, p, on) {
  const quem = st.s.find(c => c.i === p.b), meu = p.b === eu, sim = p.s.includes(eu), n = on.filter(c => p.s.includes(c.i)).length, j = jogoDe(p.g);
  sobre('p' + p.k + '~' + p.s.join() + p.x.join() + on.length + !!p.f, `<div class="veu"></div><div class="cartao" style="--cor:${j.cor}"><img class="capa" src="${capa(j.g)}" alt=""><h2 class="t-titulo grande">${j.n}</h2>${meu ? '' : `<p class="t-sub">${esc(quem ? quem.n : 'Alguém')} chamou</p>`}<div class="gente">${on.map(c => `<div class="${p.s.includes(c.i) ? '' : 'fora'}"><img src="${rosto(c.w)}" alt="">${c.i === eu ? 'Você' : esc(c.n)}</div>`).join('')}</div>
    <span class="t-hud" id="falta">${n} de ${on.length}</span>${p.f ? '<div class="tempo"><i id="tempo"></i></div>' : ''}${sim ? `<button class="link" data-a="recusar">${meu ? 'Cancelar' : 'Desistir'}</button>` : '<button class="t-botao verde" data-a="topar">Bora!</button><button class="link" data-a="recusar">Agora não</button>'}</div>`); relogios();
}
function relogios() { const p = sala && sala.estado && sala.estado.p; if (p && p.f && $('#tempo')) { const f = Math.max(0, p.f - sala.relogio); $('#tempo').style.width = 100 * f / TEMPO.JANELA + '%'; $('#falta').textContent = Math.ceil(f / 1000) + ' s'; } }
function folhaResultado(st, on) {
  const { r, g } = ultimo, topo = r[0].p, j = jogoDe(g), s = placar.resumo(r.map(x => x.i)).jogos[g] || {};
  sobre('res~' + ultimo.k + on.length + JSON.stringify(s), `<div class="veu" data-a="fechar"></div><div class="cartao" style="--cor:${j.cor}"><h2 class="t-titulo grande">${j.n}</h2><ol class="lugares">${r.map((x, k) => `<li class="${x.p === topo ? 'campeao' : ''}" style="--k:${k}"><img src="${rosto(x.w)}" alt=""><span class="t-sub">${x.i === eu ? 'Você' : esc(x.n)}</span><span class="vit" title="Vitórias">${ico('trofeu')}${s[x.i] ? s[x.i].v : 0}</span><span class="t-hud">${esc(x.t)}</span></li>`).join('')}</ol><button class="t-botao" data-a="propor" data-g="${g}" ${on.length < 2 ? 'disabled' : ''}>De novo</button><button class="link" data-a="fechar">Trocar de jogo</button></div>`);
}
function folhaPlacar(st) {
  const g = folhaPlacar.g || 'total', s = placar.resumo(st.s.map(c => c.i)), linhas = st.s.map(c => { const q = g === 'total' ? { v: s.total[c.i] || 0 } : (s.jogos[g] || {})[c.i] || { v: 0, r: null }; return { ...c, ...q }; }).sort((a, b) => b.v - a.v || (b.r ?? -1e9) - (a.r ?? -1e9)), max = Math.max(1, ...linhas.map(l => l.v));
  sobre('placar~' + g + JSON.stringify(linhas), `<div class="veu" data-a="fechar"></div><div class="cartao"><h2 class="t-titulo grande">Vitórias</h2><div class="abas"><button data-a="aba" data-g="total" aria-pressed="${g === 'total'}">Tudo</button>${CATALOGO.map(j => `<button data-a="aba" data-g="${j.g}" aria-pressed="${g === j.g}">${j.n}</button>`).join('')}</div><div class="podio">${linhas.map(l => `<div><span class="t-hud">${l.v}</span><i style="height:${20 + 90 * l.v / max}px;--cor:var(--${MASCOTES.includes(l.w) ? l.w : 'bolota'})"><img src="${rosto(l.w)}" alt=""></i><b>${l.i === eu ? 'Você' : esc(l.n)}</b></div>`).join('')}</div><button class="t-botao claro" data-a="fechar">Fechar</button></div>`);
  const ab = $('.abas'), at = $('.abas [aria-pressed=true]'); if (ab && at) ab.scrollLeft = at.offsetLeft - (ab.clientWidth - at.offsetWidth) / 2;
}
function desenhaQr() { const c = $('#qr'); if (!c) return; const q = qrcode(0, 'M'); q.addData(link(), 'Byte'); q.make(); const n = q.getModuleCount(), m = 8; c.width = c.height = (n + 8) * m; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000'; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect((x + 4) * m, (y + 4) * m, m, m); }

// ---------------------------------------------------------------- match screen
function faixa(t, sub = '', sol = true, ms = 0) { const f = $('#faixa'); f.innerHTML = t ? `<div class="t-banner ${sol ? 'sol' : ''}">${t}</div>${sub ? `<div class="t-sub">${sub}</div>` : ''}` : ''; const e = f.firstChild; if (ms) setTimeout(() => { if (f.firstChild === e) f.innerHTML = ''; }, ms); }
const telaJogo = {
  get hud() { return $('#hud'); }, pt: new Map(),
  montar(j, gente, joga) { folha = null; sobre('', ''); this.pt.clear(); this.info = j; this.gente = gente; this.joga = joga; this.inst = null; ui('jogo' + Math.random(), `<div id="hud"></div><div class="placar n${gente.length}">${gente.map(c => `<span class="t-hud" data-de="${c.k}"><img src="${rosto(c.w)}" alt="">${gente.length < 3 ? `<small>${c.i === eu ? 'Você' : esc(c.n)}</small>` : ''}<span class="pt">0</span></span>`).join('')}</div><span class="t-hud relogio" id="rel" hidden></span>`); },
  ponto(c, v) { const s = String(v); if (this.pt.get(c.i) === s) return; const e = document.querySelector(`.placar [data-de="${c.k}"] .pt`); if (!e) return; this.pt.set(c.i, s); e.textContent = s; e.classList.remove('pula'); void e.offsetWidth; e.classList.add('pula'); },
  relogio(ms) { const s = Math.ceil(ms / 1000), t = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'), e = $('#rel'); if (e && e.textContent !== t) { e.textContent = t; e.classList.toggle('fim', s <= 5 && s > 0); } },
  instrucao(on, m) {
    const j = this.info, k = on ? 'i~' + (m ? m.ok.join() : '') : ''; if (this.inst === k) return; if ($('#rel')) $('#rel').hidden = on; const era = !!this.inst; this.inst = k; if (!on) return sobre('', '');
    const ok = m ? m.ok : [];
    sobre('instr~' + k, `<div class="veu"></div><div class="cartao instr ${era ? 'quieto' : ''}" style="--cor:${j.cor}"><h2 class="t-banner sol">${j.n}</h2><p class="t-titulo">${j.objetivo}</p>${comoSe(j)}<div class="gente">${this.gente.map(c => `<div class="${ok.includes(c.i) ? 'ok' : ''}"><img src="${rosto(c.w)}" alt=""><span class="visto">${ico('ok')}</span></div>`).join('')}</div>${this.joga ? `<button class="t-botao verde" data-a="pronto" ${ok.includes(eu) ? 'disabled' : ''}>Pronto</button>` : ''}</div>`);
  },
};
function comecar(m) {
  ultimo = null; const a0 = arena; a0.quadros.length = 0;
  part = criarPartida({ m, eu, sala, rede: () => rede || { enviar() {} }, arena, som, vibra, faixa, tela: telaJogo, rosto, esc, robo: url.has('robo'), aoFim(p, seco) {
    if (part !== p) return; part = null; terminada = p.k; const q = a0.quadros.slice().sort((a, b) => a - b), at = p.atrasos.slice().sort((a, b) => a - b), pc = (l, k) => +(l[Math.floor(l.length * k)] ?? -1).toFixed(1);
    gravar('ultima', { em: new Date().toISOString(), jogo: p.g, jogadores: m.j.length, atrasoP50: pc(at, 0.5), atrasoP95: pc(at, 0.95), quadroP50: pc(q, 0.5), quadroP95: pc(q, 0.95), quedas: rede ? rede.quedas : 0, dpr: +a0.dpr.toFixed(2) });
    if (p.erro) toast('Esse jogo não abriu'); if (p.resultado && !seco) { ultimo = p.resultado; folha = 'resultado'; placar.registrar({ k: codigo + '-' + p.k, g: p.g, sala: codigo, v: VERSAO, j: ultimo.r.map(x => ({ i: x.i, n: x.n, w: x.w, p: x.p })) }, ultimo.joga); placar.esquecer(); if (sala && sala.estado) setTimeout(() => sala && placar.atualizar(sala.estado.s.map(c => c.i)).then(() => pintar()), 900); }
    tela = ''; if (!seco) pintar();
  } });
}

// ---------------------------------------------------------------- floating names (lobby and Trombada; other games place their own)
const nomes = $('#nomes'), etiq = new Map(); (function segue() {
  requestAnimationFrame(segue); const st = sala && sala.estado; for (const [i, e] of etiq) if (!st || !arena || !arena.bolas.has(i)) { e.remove(); etiq.delete(i); } if (!st || !arena || document.hidden) return;
  for (const [i, b] of arena.bolas) { const c = st.s.find(x => x.i === i); if (!c) continue; let e = etiq.get(i); if (!e) { e = document.createElement('span'); e.className = 't-nome'; nomes.append(e); etiq.set(i, e); } const n = i === eu ? 'Você' : c.n; if (e.textContent !== n) e.textContent = n; const [x, y] = arena.tela(b); e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`; }
})();

// ---------------------------------------------------------------- taps
const pegaNome = () => { const v = ($('#nome')?.value || nome).trim(); if (!v) { $('#nome')?.focus(); toast('Escreva seu nome'); return false; } nome = v.slice(0, 12); gravar('nome', nome); return true; };
const A = {
  som: () => { const v = ler('som') === false; gravar('som', v); audio.ligar(v); pintar(); }, criar: () => pegaNome() && ligar(sorteio(6), true), entrar: (e) => pegaNome() && ligar(e.dataset.c, false), voltar: () => { const g = ler('sala'); if (pegaNome() && g) ligar(g.cod, false, g); }, sair: () => { inicio.saiu = true; desligar(); },
  digitar: () => sobre('dig~', '<div class="veu" data-a="fechar"></div><div class="cartao"><h2 class="t-titulo">Código da sala</h2><input id="cod" class="codigo" maxlength="6" autocapitalize="characters" autocomplete="off" aria-label="Código da sala"><button class="t-botao verde" data-a="ir">Entrar</button></div>'), ir: () => { const c = $('#cod').value.trim().toUpperCase(); if (!ehCodigo(c)) return toast('São 6 letras e números'); if (pegaNome()) { sobre('', ''); ligar(c, false); } },
  convidar: () => { folha = 'convidar'; pintar(); }, nfc: () => nativo.ajustes(), ficha: (e) => { folha = 'ficha:' + e.dataset.g; pintar(); }, fechar: () => { folha = null; chaveFolha = '?'; sobre('', ''); pintar(); }, placar: () => { folha = 'placar'; pintar(); if (sala && sala.estado) placar.atualizar(sala.estado.s.map(c => c.i)).then(pintar); }, aba: (e) => { folhaPlacar.g = e.dataset.g; pintar(); },
  mandar: () => navigator.share({ title: 'Inflados', text: 'Bora jogar?', url: link() }).catch(() => {}), copiar: () => navigator.clipboard.writeText(link()).then(() => toast('Link copiado'), () => toast(link())),
  propor: (e) => { folha = null; sala.propor(e.dataset.g); pintar(); }, topar: () => { sala.topar(); if (arena) arena.pular(eu); }, recusar: () => { const p = sala.estado && sala.estado.p; if (p && p.b !== eu) folha = 'dispensa' + p.k; sala.recusar(); pintar(); }, pronto: () => sala.pronto(),
};
document.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; if (!b.matches('.veu')) som('ui_pop'); A[b.dataset.a](b); });
document.addEventListener('pointerup', (e) => { const b = e.target.closest && e.target.closest('.t-botao,.redondo,.jogo'); if (b) { b.classList.remove('solta'); void b.offsetWidth; b.classList.add('solta'); } }); document.addEventListener('gesturestart', (e) => e.preventDefault());
// Android back button (app): true = handled here.
window.Arcade = { back() { if (chaveFolha.startsWith('dig')) { A.fechar(); return true; } if (part) { toast('Toque de novo para sair'); if (performance.now() - (window.Arcade.em || -9e9) < 2500) { inicio.saiu = true; desligar(); } window.Arcade.em = performance.now(); return true; } if (folha && !folha.startsWith('dispensa')) { A.fechar(); return true; } if (sala) { A.sair(); return true; } return false; } };
// Same person reopening the invite or the home screen icon while the room is alive: go straight back.
const g0 = ler('sala'), alvo = (url.get('room') || '').toUpperCase(); if (g0 && nome && g0.cod === alvo && Date.now() - g0.em < 72e5) ligar(alvo, false, g0); else pintar(); placar.enviarFila();
try { sessionStorage.removeItem('arcade-tentou'); } catch { /* private mode */ }
window.__arcade = { get sala() { return sala; }, get rede() { return rede; }, get part() { return part; }, get arena() { return arena; }, get ultimo() { return ultimo; }, audio, eu, placar, ligar: (c, cr, n) => { nome = n; gravar('nome', n); return ligar(c, cr); } };
