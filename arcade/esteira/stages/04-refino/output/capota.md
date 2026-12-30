# Refino: Capotagem (`capota`)

## Corrigido
| Achado da crítica | O que ficou | Medida |
|---|---|---|
| 1. Tela tremendo sem parar | comentário tinha engolido o amortecimento | tremor volta a 0 entre as batidas, medido por 42 s (`treme.mjs`) |
| 2 e 3. Bolha longa | 1 s em vez de 2 s | ver abaixo |
| 2. Pulo sem parar | descanso entre pulos de 0,75 s (era 0,53) | ver abaixo |
| 4. Pulo perdido ou atrasado | pedido guardado por 0,2 s; o carro só agacha e vibra se o pulo vai sair; a seta do botão ficou maior | `capota-dedo.mjs` |
| 5. Placar em 360 | alvo menor, pílulas mais justas, contorno na minha com 3 e 4 (vale para todos os jogos) | "12/12" termina 7 px antes da borda |
| 6. Pulo sem querer | 45 ms para os dois polegares juntos; o peteleco sobe mais do que anda | `capota-dedo.mjs` |
| 7. Fim | todos voltam para a comemoração | foto |
| 10. Cartão | desenho dos dois botões e do pulo | foto |

Ficaram como estavam: 8 (batida que murcha, só com rede ruim) e 9 (uns 10 s sem ponto se o anfitrião cai de repente).

## Correr atrás do mais perto apertando pulo
Tática que nem a construção nem a crítica mediram com reação de gente (0,25 s). 450 partidas por caso, 315 com 4.

| | contra o comum | contra o bom | contra 3 comuns |
|---|---|---|---|
| descanso 0,53 s | 64% | 41% | 43% |
| descanso 0,75 s | 58% | 36% | 38% |

Ainda é um jeito de iniciante que rende. Perde para quem joga bem, que vence o comum em 75% (48% com 4). Se o Tiago achar que apertar ganha, o próximo passo é a regra do pulo, não outro número: descanso de 0,87 s não melhorou.

## Também corrigido
`botao-cena.js`: outro comentário engolia a bola dentro do gol, no ar na 1.3. `testes/engolido.test.mjs` procura esse erro em todos os arquivos.
