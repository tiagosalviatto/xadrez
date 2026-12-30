// node --test arcade/testes/   Fake phones, fake network (latency, jitter, loss), fake clocks.
import test from 'node:test'; import assert from 'node:assert/strict';
import { criarSala, TEMPO } from '../src/sala.js';
const jogos = { cobrinhas: 60000, arena: 45000 };
function mundo({ lat = 80, jitter = 60, perda = 0, semente = 1 } = {}) {
  let t = 0, a = semente, msgs = 0; const fila = [], F = {}, R = () => ((a = (a * 16807) % 2147483647) / 2147483647);
  const w = { F, get t() { return t; }, get msgs() { return msgs; },
    fone(id, pag = 'p1', skew = Math.floor(R() * 1e6)) {
      const f = { id, pag, viva: true, rede: true }; f.s = criarSala({ eu: id, pagina: pag, nome: id, mascote: null, jogos, agora: () => t + skew,
        enviar: (ev, m) => { if (!f.rede || !f.viva) return; msgs++; const d = JSON.stringify(m); for (const g of Object.values(F)) if (g !== f && R() >= perda) fila.push({ em: t + lat + R() * jitter, g, ev, d, de: id, pag }); } });
      F[id + pag] = f; f.s.rede(true); return f; },
    anda(ms) { const fim = t + ms; while (t < fim) { t += 10; for (let i = 0; i < fila.length; i++) if (fila[i].em <= t) { const [x] = fila.splice(i--, 1); if (x.g.viva && x.g.rede) x.g.s.receber(x.ev, JSON.parse(x.d), x.de, x.pag); } if (t % 250 === 0) for (const f of Object.values(F)) if (f.viva) f.s.tick(); } } };
  return w;
}
function cheia(n = 4, o) { const w = mundo(o), f = ['ana', 'bia', 'caio', 'davi'].slice(0, n).map(i => w.fone(i)); f[0].s.criar(); f.slice(1).forEach(x => { x.s.entrar(); w.anda(500); }); w.anda(6000); return [w, ...f]; }
const iguais = (...f) => f.forEach(x => assert.deepEqual(x.s.estado, f[0].s.estado));
const umAnf = (...f) => assert.equal(f.filter(x => x.s.anfitriao).length, 1);

test('quatro entram, cada um com um mascote, e o quinto vê sala cheia', () => {
  const [w, a, b, c, d] = cheia(); iguais(a, b, c, d); umAnf(a, b, c, d); assert.equal(new Set(a.s.estado.s.map(x => x.w)).size, 4);
  const e = w.fone('eva'); e.s.entrar(); w.anda(2000); assert.equal(e.s.aviso, 'cheia'); assert.equal(a.s.estado.s.length, 4);
});
test('relógio da sala bate nos quatro com menos de 40 ms de diferença', () => { const [, ...f] = cheia(); const r = f.map(x => x.s.relogio); assert.ok(Math.max(...r) - Math.min(...r) < 40, String(r.map(x => x - r[0]))); });
test('sala de 2: começa na hora em que o outro aceita', () => {
  const [w, a, b] = cheia(2); b.s.propor('arena'); w.anda(400); assert.equal(a.s.estado.p.b, 'bia'); a.s.topar(); assert.ok(a.s.estado.m); w.anda(400); iguais(a, b); assert.deepEqual(b.s.estado.m.j, ['bia', 'ana']);
});
test('sala de 4: 2 aceites abrem 5 s; quem não respondeu fica de fora', () => {
  const [w, a, b, c, d] = cheia(); c.s.propor('cobrinhas'); w.anda(400); d.s.topar(); w.anda(400); assert.ok(a.s.estado.p.f); assert.equal(a.s.estado.m, null); w.anda(3000); assert.equal(a.s.estado.m, null); w.anda(3000); iguais(a, b, c, d); assert.deepEqual(b.s.estado.m.j, ['caio', 'davi']);
});
test('sala de 4: todos respondem e começa antes dos 5 s', () => { const [w, a, b, c, d] = cheia(); a.s.propor('arena'); w.anda(300); b.s.topar(); c.s.topar(); d.s.recusar(); w.anda(500); assert.equal(d.s.estado.m.j.length, 3); });
test('propostas ao mesmo tempo: vale só uma, igual para todos', () => { const [w, a, b, c, d] = cheia(); b.s.propor('arena'); c.s.propor('cobrinhas'); d.s.propor('arena'); w.anda(500); iguais(a, b, c, d); assert.ok(a.s.estado.p); });
test('todos recusam: a proposta some', () => { const [w, a, b, c, d] = cheia(); b.s.propor('arena'); w.anda(300); a.s.recusar(); c.s.recusar(); d.s.recusar(); w.anda(500); iguais(a, b, c, d); assert.equal(a.s.estado.p, null); });
test('anfitrião trava a tela no meio da partida: outro assume em menos de 1 s e a partida segue', () => {
  const [w, a, b, c, d] = cheia(); b.s.propor('arena'); w.anda(300); [a, c, d].forEach(x => x.s.topar()); w.anda(500); const t0 = b.s.estado.m.t0, r = b.s.relogio;
  a.s.esconder(); a.viva = false; w.anda(800); umAnf(b, c, d); iguais(b, c, d); assert.equal(b.s.estado.h, 'bia'); assert.equal(b.s.estado.m.t0, t0); assert.ok(Math.abs(b.s.relogio - r - 800) < 60);
  w.anda(20000); a.viva = true; a.s.mostrar(); w.anda(3000); iguais(a, b, c, d); umAnf(a, b, c, d); assert.ok(a.s.estado.s.every(x => x.on));
});
test('anfitrião morre sem avisar: a sala volta em até 15 s', () => { const [w, a, b, c, d] = cheia(); a.viva = false; w.anda(15000); umAnf(b, c, d); iguais(b, c, d); assert.equal(b.s.estado.s.find(x => x.i === 'ana').on, 0); });
test('anfitrião e o seguinte morrem juntos', () => { const [w, a, b, c, d] = cheia(); a.viva = b.viva = false; w.anda(20000); umAnf(c, d); iguais(c, d); });
test('anfitrião fecha a página e volta em página nova, com o estado guardado', () => {
  const [w, a, b] = cheia(2); const g = JSON.parse(JSON.stringify(a.s.guardar())); a.viva = false; w.anda(1000); const a2 = w.fone('ana', 'p2'); a2.s.entrar(g); w.anda(6000); umAnf(a2, b); iguais(a2, b); assert.ok(a2.s.sentado); assert.equal(b.s.estado.s.length, 2);
});
test('anfitrião sozinho fecha e reabre: a sala continua com o mesmo código e aceita gente', () => {
  const w = mundo(), a = w.fone('ana'); a.s.criar(); w.anda(1000); const g = JSON.parse(JSON.stringify(a.s.guardar())); a.viva = false; w.anda(60000); const a2 = w.fone('ana', 'p2'); a2.s.entrar(g); w.anda(5000); assert.ok(a2.s.anfitriao); const b = w.fone('bia'); b.s.entrar(); w.anda(2500); iguais(a2, b); assert.equal(b.s.estado.s.length, 2);
});
test('perder a internet por 25 s não derruba a sala nem cria dois anfitriões', () => { const [w, a, b, c, d] = cheia(); a.rede = false; a.s.rede(false); w.anda(25000); umAnf(b, c, d); a.rede = true; a.s.rede(true); w.anda(4000); umAnf(a, b, c, d); iguais(a, b, c, d); });
test('convidado some e volta: guarda lugar e mascote', () => { const [w, a, b, c] = cheia(3); const m = c.s.mascote; c.viva = false; w.anda(14000); assert.equal(a.s.estado.s[2].on, 0); c.viva = true; w.anda(5000); assert.equal(a.s.estado.s[2].on, 1); assert.equal(c.s.mascote, m); iguais(a, b, c); });
test('mesma pessoa em duas abas: a nova vale, a antiga avisa', () => { const [w, a, b] = cheia(2); const b2 = w.fone('bia', 'p2'); b2.s.entrar(); w.anda(4000); assert.equal(b.s.aviso, 'outra-aba'); assert.ok(b2.s.sentado); assert.equal(a.s.estado.s.length, 2); });
test('anfitrião sai de vez: some da lista e outro assume', () => { const [w, a, b, c] = cheia(3); a.s.sair(); w.anda(600); umAnf(b, c); iguais(b, c); assert.equal(b.s.estado.s.length, 2); });
test('sala inexistente avisa', () => { const w = mundo(), a = w.fone('ana'); a.s.entrar(); w.anda(9000); assert.ok(a.s.vazia); });
test('partida termina sozinha e libera nova proposta', () => { const [w, a, b] = cheia(2); a.s.propor('arena'); w.anda(300); b.s.topar(); w.anda(60000); iguais(a, b); assert.equal(a.s.estado.m, null); b.s.propor('arena'); w.anda(400); assert.ok(a.s.estado.p); });
test('dupla: um sai de vez no meio e a partida acaba para quem ficou', () => { const [w, a, b] = cheia(2); a.s.propor('arena'); w.anda(300); b.s.topar(); w.anda(6000); a.s.sair(); w.anda(1500); assert.ok(b.s.anfitriao); assert.equal(b.s.estado.m, null); });
test('dupla: olhar uma notificação por 5 s não acaba a partida; sumir por 20 s acaba', () => { for (const [fora, segue] of [[5000, true], [20000, false]]) { const [w, a, b] = cheia(2); a.s.propor('arena'); w.anda(300); b.s.topar(); w.anda(5000); a.s.esconder(); a.viva = false; w.anda(fora); a.viva = true; a.s.mostrar(); w.anda(2000); iguais(a, b); assert.equal(!!b.s.estado.m, segue); } });
test('trio: um sai e os outros dois continuam a partida', () => { const [w, a, b, c] = cheia(3); a.s.propor('arena'); w.anda(300); b.s.topar(); c.s.topar(); w.anda(5000); a.s.sair(); w.anda(12000); iguais(b, c); assert.ok(b.s.estado.m); });
test('todos prontos: a contagem encurta e fica igual para todos', () => { const [w, a, b] = cheia(2); a.s.propor('arena'); w.anda(300); b.s.topar(); w.anda(500); const longe = a.s.estado.m.t0; a.s.pronto(); w.anda(300); assert.equal(a.s.estado.m.t0, longe); b.s.pronto(); w.anda(500); iguais(a, b); assert.ok(a.s.estado.m.t0 - a.s.relogio < 3200); });
test('com 25% de perda, quem topou e quem deu pronto não fica de fora', () => {
  let ok = 0; for (let k = 1; k <= 40; k++) { const w = mundo({ perda: 0.25, semente: k * 104729 }), f = ['ana', 'bia', 'caio', 'davi'].map(i => w.fone(i)); f[0].s.criar(); f.slice(1).forEach(x => x.s.entrar()); w.anda(15000); f[1].s.propor('arena'); const quis = new Set(); for (let i = 0; i < 30 && !f[0].s.estado.m; i++) { w.anda(250); f.forEach(x => { if (x !== f[1] && x.s.estado.p && !quis.has(x)) { quis.add(x); x.s.topar(); } }); } if (f[0].s.estado.m && f[0].s.estado.m.j.length === 4) ok++; } assert.ok(ok >= 38, ok + ' de 40');
});
test('estado malformado ou malicioso não trava nem injeta nada', () => {
  const [w, a, b] = cheia(2), bom = b.s.estado, manda = (st) => { b.s.receber('sala', { v: 1, st, c: 1, e: {} }, st && st.h, 'p1'); w.anda(300); };
  for (const st of [null, {}, { ...bom, t: 9, s: [null] }, { ...bom, t: 9, s: 'x' }, { ...bom, t: 1e300 }, { ...bom, t: 9, s: [...bom.s, ...bom.s, ...bom.s] }]) manda(st);
  iguais(a, b); manda({ ...bom, t: 9, s: bom.s.map(c => ({ ...c, w: '"><img src=x onerror=1>', n: '<b>oi</b>' })), m: { k: 'zz', g: 'constructor', j: ['ana', 'bia'], t0: 0, d: 1e12, ok: [] } }); assert.ok(b.s.estado.s.every(c => /^\w+$/.test(c.w) && !/[<>]/.test(c.n))); assert.equal(b.s.estado.m, null);
});
test('proposta recusada não volta por um pedido repetido', () => { const [w, a, b] = cheia(2); a.s.receber('quero', { g: 'arena', k: 'abc' }, 'bia', 'p1'); a.s.recusar(); assert.equal(a.s.estado.p, null); a.s.receber('quero', { g: 'arena', k: 'abc' }, 'bia', 'p1'); assert.equal(a.s.estado.p, null); w.anda(500); iguais(a, b); });
test('sala parada gasta no máximo 1,1 mensagem por segundo', () => { const [w] = cheia(); const n = w.msgs; w.anda(60000); assert.ok((w.msgs - n) / 60 <= 1.1, String((w.msgs - n) / 60)); });
test('tortura: 60 salas com perda de 10% e quedas aleatórias sempre convergem', () => {
  for (let k = 1; k <= 60; k++) { const w = mundo({ perda: 0.1, jitter: 200, semente: k * 7919 }), f = ['ana', 'bia', 'caio', 'davi'].map(i => w.fone(i)); let a = k * 31; const R = () => ((a = (a * 16807) % 2147483647) / 2147483647); f[0].s.criar(); f.slice(1).forEach(x => x.s.entrar()); w.anda(8000);
    for (let e = 0; e < 25; e++) { const x = f[Math.floor(R() * 4)], q = R(); if (q < 0.25) { if (x.viva) { if (R() < 0.6) x.s.esconder(); x.viva = false; } } else if (q < 0.5) { if (!x.viva) { x.viva = true; x.s.mostrar(); } } else if (q < 0.6) { x.rede = !x.rede; x.s.rede(x.rede); } else if (q < 0.8) x.viva && x.s.propor('arena'); else x.viva && x.s.topar(); w.anda(200 + R() * 6000); }
    f.forEach(x => { if (!x.viva) { x.viva = true; x.s.mostrar(); } if (!x.rede) { x.rede = true; x.s.rede(true); } }); w.anda(45000); const bem = () => f.filter(x => x.s.anfitriao).length === 1 && f.every(x => x.s.estado.h === f[0].s.estado.h && x.s.estado.s.length === 4 && x.s.estado.s.every(c => c.on)); for (let i = 0; i < 60 && !bem(); i++) w.anda(250); // a lost message heals on the next beat
    assert.equal(f.filter(x => x.s.anfitriao).length, 1, 'anfitriões, semente ' + k); assert.ok(f.every(x => x.s.estado.h === f[0].s.estado.h && x.s.estado.s.length === 4 && x.s.estado.s.every(c => c.on)), 'semente ' + k + ' ' + JSON.stringify(f.map(x => x.s.estado))); }
});
test('quem está jogando não é dado como ausente quando só os avisos lentos se perdem', () => {
  const [w, a, b, c] = cheia(3); const joga = (de, para, ms) => { for (let i = 0; i < ms; i += 200) { w.anda(200); para.forEach(p => p.s.ouvi(de.id, de.pag)); } };
  const antes = b.s.estado.t, r = a.s.receber; a.s.receber = () => {}; joga(b, [a], 15000); assert.equal(a.s.estado.s.find(x => x.i === 'bia').on, 1); assert.equal(a.s.estado.s.find(x => x.i === 'caio').on, 0); // caio said nothing at all
  joga(c, [a], 600); assert.equal(a.s.estado.s.find(x => x.i === 'caio').on, 1); a.s.receber = r; w.anda(3000); iguais(a, b, c); assert.equal(b.s.estado.t, antes);
  const rb = b.s.receber, rc = c.s.receber; b.s.receber = c.s.receber = () => {}; joga(a, [b, c], 16000); b.s.receber = rb; c.s.receber = rc; w.anda(3000); umAnf(a, b, c); assert.equal(b.s.estado.h, 'ana'); // nobody takes the room over from a host who is playing
});
test('tela bloqueada não volta a contar como presente por uma mensagem atrasada', () => {
  const [w, a, b] = cheia(3); b.s.esconder(); b.viva = false; w.anda(400); a.s.ouvi('bia', 'p1'); assert.equal(a.s.estado.s.find(x => x.i === 'bia').on, 0);
});
