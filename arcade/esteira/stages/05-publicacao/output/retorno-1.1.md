# Retorno do Tiago, 1.1, 29/12/2026

| Ele disse | Causa | Feito |
|---|---|---|
| Piões: um jogador sumia com 3 | mensagem de partida não contava como sinal de vida; o ausente ficava escondido a rodada toda | `sala.ouvi`; o pião nunca some, fica parado; prova em `testes/piao-some.test.mjs` |
| Piões: tirar o anel, manter a seta | | feito; a seta fica pequena com o dedo solto |
| Basquete: aleatório, desparelho | quase todo erro ia para a borda do aro, onde o quique decidia (25 a 80%); bônus no fim | a mira decide; até 50; cesta 1, em chamas 2; fogo acaba em 10 seguidas; sem bônus de virada |
| Naval: não dá para ver quem ataca quem | a bomba caía no mar de todos | 1.2: um alvo por ataque, rosto e seta de quem ataca quem; com 3 e 4 o acerto vale ponto |

Fraco: no Basquete, quem joga melhor agora vence quase sempre (98% ou mais entre os modelos de gente). Nunca visto em celular depois da mudança.
