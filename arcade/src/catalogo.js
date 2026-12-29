// catalogo.js: what every screen needs to know about a game. Copy is short on purpose: one goal, one gesture.
// dur: match length in ms, a number or a function of the number of players. gesto: which drawing explains it (app.js GESTOS).
export const CATALOGO = [
  { g: 'trombada', n: 'Trombada', cor: '#ff4f9a', dur: 45000, objetivo: 'Pegue mais estrelas', como: [['arrastar', 'Correr'], ['tocar', 'Pular']] },
  { g: 'cobrinhas', n: 'Cobrinhas', cor: '#7a45f0', dur: 75000, objetivo: 'Cresça sem bater', como: [['deslizar', 'Virar']] },
  { g: 'tinta', n: 'Tinta', cor: '#2fa8ff', dur: 50000, objetivo: 'Pinte mais chão', como: [['arrastar', 'Correr']] },
  { g: 'martelada', n: 'Martelada', cor: '#1fd6a0', dur: 45000, objetivo: 'Acerte as toupeiras. Bomba não!', como: [['tocar', 'Martelar']] },
  { g: 'sinuca', n: 'Sinuca', cor: '#12b586', dur: 300000, objetivo: 'Encaçape as suas bolas', como: [['puxar', 'Mirar e dar força']] },
  { g: 'arco', n: 'Arco e flecha', cor: '#ff7452', dur: 75000, objetivo: 'Chegue mais perto do centro', como: [['puxar', 'Mirar e soltar']] },
  { g: 'corrida', n: 'Corrida', cor: '#ffb700', dur: 75000, objetivo: 'Cruze a chegada primeiro', como: [['segurar', 'Acelerar'], ['soltar', 'Frear na curva']] },
];
export const jogoDe = (g) => CATALOGO.find(j => j.g === g) || CATALOGO[0];
export const DURACOES = Object.fromEntries(CATALOGO.map(j => [j.g, j.dur]));
