# Capotagem: relato da construção

Código: `src/jogos/capota-regra.js` (pista, física, placar e computador; pura), `capota.js` (sala, polegares, fim), `capota-cena.js` (o que se move), `capota-pecas.js` (formas). Física entre celulares: `src/compasso.js`, sem mudança.
Testes: `testes/capota.test.mjs` (`fisica`, `gente`, `tatica`, `robo`, `lugar`), `capota-rede.test.mjs` (`estouros`, `justica`, `some`), `capota-dedo.mjs`, `capota-tela.mjs` (fotos e capa), `capota-banco.mjs` (montagem e o modelo de pessoa).

## Regra em uma frase
Estourou a cabeça de alguém, 1 ponto. 8 pontos com 2, 10 com 3, 12 com 4. Limite de 150 s.

- Estoura: a cabeça tocada por cima por um carro em movimento; ou qualquer toque com o carro virado; ou a cabeça no chão.
- Quem capota até 1,8 s depois de uma batida dá o ponto a quem bateu. Capotou sozinho: ninguém pontua.
- A cabeça tocada incha por 0,53 s e estoura. Uma estrela voa até quem fez o ponto.
- Volta em 1,1 s, dentro de uma bolha de 2 s que empurra os outros, não estoura e não é estourada. A partida começa na bolha.

## O que mudou do plano
| Mudança | Por quê |
|---|---|
| Sozinho não dá ponto a ninguém (plano: 1 para cada adversário) | no plano, 23 a 32% das partidas com 3 e 4 acabavam no erro de outra pessoa e 10 a 18% eram vencidas por quem não estourou mais. Agora 2 a 5% acabam com um erro alheio e quase nunca vence quem estourou menos. Tirar 1 ponto também foi medido: 45% dos duelos paravam no relógio |
| Pulo: polegar para cima, de qualquer lugar | dois botões juntos pulariam em toda troca rápida de polegar. Os dois ao mesmo tempo (até 90 ms) também pulam |
| Carro alinha com a pista no ar se a pessoa não aperta de novo | segurando o gás, o iniciante capotava em 1,2 s |
| Incha antes de estourar | dá tempo de ver quem foi e de o anfitrião confirmar: nada é desfeito |
| Só conta por cima e em movimento | antes, carro parado na ladeira pontuava, e tocar de lado estourava sem se entender |
| 0,53 s no chão entre pulos (as setinhas dos botões apagam) | pular sem parar vencia 90% |
| Do muro, o pulo sai para dentro; motor não sobe muro | dava para escalar até sair da tela |
| 8, 10 e 12 pontos (plano: 5 e 6) | com 5, o duelo durava 31 s e com 4 pessoas, 20 s |
| Com 3, os de fora partem mais alto e a bolha do meio dura mais | o do meio vencia 40% |

## Medido (modelo de pessoa: vê de 180 a 280 ms atrasado, decide 5 vezes por segundo)
| | 2 | 3 | 4 |
|---|---|---|---|
| Duração mediana (10 a 90%) | 70 s (53 a 89) | 64 s (49 a 79) | 70 s (57 a 81) |
| Bom contra comuns | 73% (82% em outra série de 240) | 51% | 42% |
| Vitórias por lugar | 49/51 | 32/32/36 | 25/26/25/23 |

- Relógio decide: 0%. Sozinho: 17 a 28% dos estouros.
- Táticas chatas, duelo / 4 pessoas: parado 0/0, só gás 1/0, só ré 1/0, só pula 29/10, gás e pulo 39/15, vai reto 15/5, foge 1/0, ao acaso 6/8 (%).
- Computador: 1 vence 0,45 em 63 a 72%; 0,45 vence 0 em 63 a 68% (séries de 120 e 240).
- Física, 10 min ao acaso com 2, 3 e 4: nenhum preso, nenhum fora, ninguém treme, energia igual no fim. O estado é arredondado a cada passo: quem recebe pela rede segue idêntico.
- Rede, 60, 120, 180 e 250 ms, até 5% de perda: 0 de 6.402 estouros desfeitos, mesmo placar em 64 de 64 partidas, 5,5 a 5,9 mensagens/s. Espera além dos 0,53 s: mediana 17 a 200 ms.
- Justiça em 600 duelos cada: anfitrião 51,8%, lado esquerdo 52,5%, celular a 30 quadros 51,8%, a 20 quadros 53,3%.
- Sinal piscando: ninguém fora mais que o 1,1 s normal. Quem saiu não vence.
- Toque: inclina em 37 a 52 ms, anda em 183 ms. Conta por quadro: 0,15 ms o jogo, 0,14 ms o computador.
- Quadro p95: 16,8 ms com 2 e 3 páginas, 33 ms com 4 páginas no mesmo PC. 4 pessoas: 237 mil triângulos, 43 chamadas.

## Fraco
- Nenhuma pessoa jogou e nada foi visto em celular. Duração e equilíbrio saem de um modelo; gente nova deve errar mais pulos e demorar mais.
- "Gás e pulo sem parar" ainda vence 39% dos duelos contra o comum (20% contra o bom, numa versão anterior).
- Com 250 ms, 5% de perda e 4 pessoas, 1 em cada 7 inchaços era susto: a cabeça murcha e a partida segue. Com 120 ms, 1 em 90.
- O placar de cima muda perto de meio segundo depois do estouro (espera o anfitrião). A estrela cobre a espera.
- Com 4 pessoas o carro tem uns 65 px em 393 de largura; a câmera chega perto quando todos se juntam.
- Sem som de motor. Estouro e inchaço usam sons emprestados (`_config/sons-desejados.md`).
- No teste de toque, soltar um dedo de dois é um evento feito à mão: o CDP não solta um só.
