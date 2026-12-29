# Piões: refino

## Corrigido
| # | Achado | O que ficou |
|---|---|---|
| 1 | Tombo mostrado e desfeito | O pião fica cambaleando na borda até `certo(n)`: todos já falaram depois daquele passo, ou passou o atraso medido nas últimas mensagens. Estrela, som de ponto e comemoração só do estado fechado (`firme`) |
| 2 | `resumo` ruim congelava o celular | `compasso.js` recusa passo a mais de 60 do relógio da sala ou de mais de 15 s atrás; `abre()` confere a faixa de cada número; se algum dia ficar à frente do relógio, volta. 25 ataques em `testes/compasso.test.mjs` |
| 3 | 20 fps levava vantagem | Comando sai e é carimbado no momento do toque, não no quadro. A tela lenta mostra tudo mais tarde: até 25 ms são devolvidos no carimbo |
| 4 | "Já!" cobria a primeira batida | Partida mais aberta (0,7 do raio) e força que cresce em 1,2 s. Primeiro contato possível: 0,88 / 0,87 / 0,82 s com 2 / 3 / 4 |
| 5 | Piões pequenos, tela vazia | Pião 25% maior na regra, câmera de 57 para 65 graus, tigela encostada nas laterais e mais baixa. Na tela, em 393x852: de 62 para 82 px com 2, de 51 para 66 px com 4 |
| 6 | Escada do computador | Nível 1 vence 0,45 em 68 a 75%; 0,45 vence 0 em 64 a 70%. A habilidade varia de rodada para rodada, como gente |
| 7 | Rodada sem vencedor | Os dois (ou todos) sobem juntos na nuvem, com um som; a rodada seguinte espera 0,7 s a mais |
| 8 | A murcha decidia | Batida de dentro para fora empurra até 2,4 vezes mais perto da borda; batida no meio empurra menos que antes |

Achado ao refazer as provas: uma foto antiga do anfitrião que chegava depois da nova era aceita, e o placar voltava por um instante. Agora o que foi fechado não volta. Com teste.

## Mudou junto
- Pontos para vencer: 6 com 2 pessoas, 5 com 3, 4 com 4. Limite de 150 s. As rodadas ficaram mais curtas.
- Quem cai cai mais depressa, para o "plop" caber antes da rodada seguinte; pelos lados, faz a curva para a frente.

## Medido (rede simulada; gente = modelo do crítico, não pessoas)
| Atraso | Tombos desfeitos, 2 e 4 pessoas | Espera a mais na borda, mediana / p90 |
|---|---|---|
| 60 ms | 0 de 764 e 0 de 4.276 | 0 / 33 ms |
| 120 ms | 0 de 722 e 0 de 4.356 | 50 a 67 / 100 ms |
| 180 ms | 0 de 792 e 0 de 4.512 | 117 a 133 / 150 a 167 ms |
| 250 ms | 0 de 762 e 1 de 4.356 | 200 a 217 / 250 ms |

- Contra 60 fps: 20 fps vence 50,9% e 30 fps 50,3% (gente, 1.600 partidas cada); computador a 20 fps, 48,7% (5.000), a 30 fps, 50,8% (1.600). Uma amostra de 1.600 do computador a 20 fps deu 46,3%, antes da correção da foto antiga.
- Anfitrião vence 49,5% de 1.000. Mensagens: 6 a 7,4 por segundo, pico 11.
- 2 pessoas precisas: 69% das rodadas acabam num empurrão antes da murcha (o crítico mediu 0 a 9% acabando antes dela). Mira média: 86%.
- Passivos contra mira média: parado, no centro, rodando na borda e fugindo vencem 0%; centro e revidar, 1%. Mirar por dentro vence empurrar reto em 77%.
- Duração mediana, mira média: 61 / 70 / 69 s com 2 / 3 / 4. Precisos com 2: 89 s; 1% acaba no tempo.

## Recusado
- Murcha aos 9 s com 2: não foi preciso.

## Fraco
- Entre computadores, a partida de 2 dura 42 a 45 s, abaixo do alvo.
- Contra gente que mira muito mal o computador nível 0 ainda vence quase sempre (99% no modelo). Contra quem mira por dentro com precisão, o nível 1 perde sempre. Só gente de verdade diz onde o nível deve começar.
- Tombo exatamente para o lado fica meio fora da tela.
- Com 4, o primeiro contato possível é aos 0,82 s, pouco abaixo dos 0,9 pedidos. A faixa some aos 0,7.
- Nada foi visto em celular de verdade.
