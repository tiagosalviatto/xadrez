# Batalha naval: um ataque, um alvo

Pedido do Tiago, jogando com 4: "não ficou claro quem estava jogando contra quem". O radar somado saiu.

## Como ficou (3 e 4 pessoas)
- Mesma gramática em toda tela: em cima, no centro, o dono do mar atacado; embaixo, no canhão da cor dele, quem atira; nos lados, quem assiste.
- Entre os mares, dois rostos e uma seta: amarelo quando eu ataco, branco quando outros dois se atacam, vermelho e tremendo (com a tela em vermelho) quando o alvo sou eu.
- Na minha vez: tocar no mascote ou na placa do lado troca o mar na hora e não gasta a vez. Abre no último atacado; quem nunca atacou abre no seguinte da roda, para a preguiça de todos não cair na mesma pessoa.
- Enquanto alguém escolhe, os outros já veem para que mar ele olha. A borda do mar é o relógio, na cor do dono.
- Me atacam: meu mar vem para o lugar grande, com os meus barcos.
- Sem frota: mantém a vez ("Vingança!"), não pode mais ser alvo.
- Com 2 pessoas: regra, números e tela de antes.

## Números por mesa (`MESAS` em `naval-regra.js`)
| Pessoas | Mar | Frota | Bomba dupla / tripla no tiro | Seguidas |
|---|---|---|---|---|
| 2 | 6x6 | 3, 2, 2 | 12 / nunca | 3 |
| 3 | 5x5 | 3, 2 | 6 / nunca | 2 |
| 4 | 5x5 | 3, 2 | 4 / 10 | 1 |

## Medido (400 partidas por linha, 2 a 6 s por tiro, níveis 0,8 e 0,45, alvo escolhido como gente)
| Pessoas | Tiros | Mediana | Espera entre minhas vezes | Relógio decide |
|---|---|---|---|---|
| 2 (alvo único) | 23 e 26 | 142 e 154 s | 6 s | 0% |
| 3 | 21 e 24 | 135 e 150 s | 16 s (p90 23) | 0% |
| 4 | 25 e 28 | 157 e 170 s | 17 s (p90 20) | 0% |

- Com gente lenta (3 a 8 s por tiro), 4 pessoas: 211 s e espera de 21 s. O relógio não decide.
- Mar 6x6 com a frota antiga e 4 pessoas: 246 a 281 s, relógio decidindo até 26%. Por isso o mar encolheu.
- Tiro simultâneo não foi feito: os turnos couberam na meta, e vários ataques ao mesmo tempo trariam a confusão de volta.
- Justiça, 4 pessoas: vitória por ordem de saída de 22% a 32%. O primeiro atacado vence 17 a 28% (neutro: 25%), mesmo com 80% da mesa copiando o último alvo. Bolha protetora testada: melhora de até 7 pontos, em geral 3 a 5; não vale mais uma regra na tela.
- Casa: 59 x 55 px em 393x852; 49 x 47 px em 360x640.

## Fraco: com 3 e 4, jogar melhor quase não faz vencer
Meu acerto ajuda todos menos o alvo; quem sobrevive depende de quem os outros atacam. Um jogador 1 contra adversários 0,45 (1.500 partidas):

| Quem vence é | 3 pessoas (acaso 33%) | 4 pessoas (acaso 25%) |
|---|---|---|
| quem sobra (hoje) | 34% | 24% |
| quem tem mais acertos + casas inteiras | 47% | 35% |
| quem mais acerta | 51% | 39% |
| radar somado antigo | 46% | 34% |

Vem do alvo único, não da mira do computador (ele dá 29% dos acertos). Trocar a nota para acertos + casas inteiras devolve o peso da habilidade e dá sentido à vingança, mas o último de pé pode perder. Não mudei: é decisão do Tiago.

## Rede
- Tiro no registro: `quem * 1000 + alvo * 100 + casa`; abandono `10000 + k`, volta `20000 + k`. Recusado se quem atira não tem a vez, ou se o alvo não existe, já caiu ou é o próprio.
- `m: [tiros até agora, alvo]` mostra a escolha ao vivo. É enfeite: perder ou inventar não muda o jogo.

## Testes
Ver `testes/naval.test.mjs` (regra e simulação) e `testes/naval-tela.mjs` (`FOTO=<pasta>` salva as fotos).

- `naval.test.mjs`, `naval-tela.mjs`, `jogo.mjs` com 2, 3 e 4 (perda 0,02), 4 com a anfitriã saindo, 3 com a página da anfitriã fechada, `recarrega.mjs` e `treino.mjs` com h 0, 0,45 e 1: `TUDO OK`. Duas partidas de 4 foram até o fim natural, com um só de pé.
- Uma rodada de 3 estourou o limite total de 115 s do próprio teste, com outra bateria de Chrome no PC. Repetida duas vezes com limite de 200 s: `TUDO OK`.
- `recarrega.mjs` só cobre 2 pessoas. Com 4, a prova é o resumo restaurado em outra tela (`naval-tela.mjs`), não uma página recarregada em rede.
- Cena de 4: até 241 mil triângulos e 74 chamadas de desenho (a meta é 60).
- Sem teste com dedo de verdade, aparelho de verdade ou gente de verdade: os tempos vêm de simulação.

## Decidido depois
Com 3 e 4 a nota passou a ser acertos + casas inteiras (`total()` na regra). O nível 1 contra três de 0,45 vence 35%. Quem abandonou fica com 0. Os tempos e a justiça por lugar não mudaram.
