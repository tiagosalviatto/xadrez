// catalogo.js: what every screen needs to know about a game. Copy is short on purpose: one goal, one gesture.
// dur: match length in ms, a number or a function of the number of players. gesto: which drawing explains it (app.js GESTOS).
export const TODOS = [
  { g: 'trombada', n: 'Trombada', cor: '#ff4f9a', dur: 45000, objetivo: 'Pegue mais estrelas', como: [['arrastar', 'Correr'], ['tocar', 'Pular']] },
  { g: 'cobrinhas', n: 'Cobrinhas', cor: '#7a45f0', dur: 75000, objetivo: 'Cresça sem bater', como: [['deslizar', 'Virar']] },
  { g: 'tinta', n: 'Tinta', cor: '#2fa8ff', dur: 50000, objetivo: 'Pinte mais chão', como: [['arrastar', 'Correr']] },
  { g: 'martelada', n: 'Martelada', cor: '#1fd6a0', dur: 45000, objetivo: 'Acerte as toupeiras. Bomba não!', como: [['tocar', 'Martelar']] },
  { g: 'sinuca', n: 'Sinuca', cor: '#12b586', dur: 300000, objetivo: 'Encaçape as suas bolas', como: [['puxar', 'Mirar e dar força']] },
  { g: 'arco', n: 'Arco e flecha', cor: '#ff7452', dur: 75000, objetivo: 'Chegue mais perto do centro', como: [['puxar', 'Mirar e soltar']] },
  { g: 'corrida', n: 'Corrida', cor: '#ffb700', dur: 75000, objetivo: 'Cruze a chegada primeiro', como: [['segurar', 'Acelerar'], ['soltar', 'Frear na curva']] },
  { g: 'naval', n: 'Batalha naval', cor: '#2456e6', dur: 300000, objetivo: 'Afunde a frota dos outros', como: [['arrastar', 'Esconder'], ['tocar', 'Girar e atirar']] },
  { g: 'piao', n: 'Piões', cor: '#8a5cf5', dur: 150000, objetivo: 'Jogue os outros para fora', como: [['arrastar', 'Pegar embalo e bater']] },
  { g: 'basquete', n: 'Basquete', cor: '#ff8a1f', dur: 90000, objetivo: 'Chegue a 50 primeiro', como: [['lancar', 'Arremessar']] },
  { g: 'volei', n: 'Vôlei de praia', cor: '#12b9d6', dur: (n) => (n === 2 ? 110000 : 120000), objetivo: 'Não deixe cair na sua areia', como: [['arrastar', 'Correr'], ['lancar', 'Mirar e bater']] },
  { g: 'botao', n: 'Futebol de botão', cor: '#2fb457', dur: (n) => (n === 2 ? 210000 : 180000), objetivo: 'Faça 5 gols. Defenda o seu!', como: [['puxar', 'Chutar'], ['arrastar', 'Mover o goleiro']] },
  { g: 'capota', n: 'Capotagem', cor: '#f0457e', dur: 150000, objetivo: 'Caia em cima da cabeça dos outros', como: [['pedais', 'Dirigir e girar'], ['salto', 'Pular']] },
];
export const CATALOGO = TODOS.filter(j => !j.falta); // falta: not ready, hidden from the lobby
export const jogoDe = (g) => TODOS.find(j => j.g === g) || TODOS[0];
export const DURACOES = Object.fromEntries(TODOS.map(j => [j.g, j.dur]));
