// casa.js: finds the room of a friend, so opening the home screen icon is enough (an invite link always opens the browser on an iPhone).
// Everybody in a room answers on a channel named after their own random id; at home we ask on the channels of the people we last played with.
export function criarCasa({ eu, pagina, abrir, sala, achou }) {
  let minha = null, perto = [], ver = null; const cala = () => { perto.forEach(r => r.fechar()); perto = []; clearInterval(ver); ver = null; };
  return {
    emSala() { cala(); if (minha) return; minha = abrir({ codigo: 'casa-' + eu, eu, pagina, receber: (e) => { const c = sala(); if (e === 'cade' && c) minha.enviar('aqui', c); } }); },
    procurar(amigos) {
      if (minha) { minha.fechar(); minha = null; } if (ver || !amigos.length) return;
      perto = amigos.slice(0, 3).map(a => abrir({ codigo: 'casa-' + a.i, eu, pagina, receber: (e, m, de) => { if (e === 'aqui' && de === a.i) achou(m.c, a); } }));
      const pergunta = () => { if (!document.hidden) perto.forEach(r => r.enviar('cade', {})); }; let n = 0; ver = setInterval(() => { if (n++ < 6 || n % (n < 300 ? 5 : 15) === 0) pergunta(); }, 1000);
    }, cala,
  };
}
