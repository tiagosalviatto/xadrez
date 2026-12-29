# Batalha naval: refino

## Corrigido
| # | Achado | O que ficou |
|---|---|---|
| 1 | Frota do eliminado voltava ao radar | `limpo[]` marca quem já saiu; nada dele é reposto antes do fim. Prova em `testes/naval-tela.mjs` |
| 2 | Relógio decidia | A partir do tiro 12 / 10 / 6 (com 2 / 3 / 4) cada tiro solta duas bombas lado a lado. Limite 300 s. Eliminado mantém a vez ("Vingança!", dispara da boia com pirueta) e não vence. Desempate: barcos inteiros, quem caiu depois, mais acertos, quem chegou antes a esse número |
| 3 | Quem saiu podia vencer | O anfitrião escreve o abandono na mesma lista numerada (entrada 100 + jogador) depois de 12 s ausente; a frota afunda. Se voltar, entra 200 + jogador e joga sem frota |
| 4 | Casa pequena, tiro sem correção | Encostar mira (contorno, linha e coluna acesas, bomba pairando acima do dedo), arrastar corrige, soltar atira, sair do radar cancela. Toque iniciado antes da vez não atira. Em tela baixa os adversários sobem para o lado do relógio |
| 5 | "Pronto" não respondia | Vira "Esperando", baixo e claro |
| 6 | De quem é a vez | Borda sempre na cor de quem atira. Minha vez: radar cresce e acende, meu mar escurece, canhão e mascote pulam. Vez alheia: o contrário, e o mascote dele cresce |
| 7 | Radar cheio | Água na cor do dono, em lugar fixo da casa. Afundado mais fino, apagado e em altura própria, para o cruzamento ler como um por cima do outro |
| 8 | Faixa cobria a revelação | Os barcos escondidos aparecem 1,9 s antes da faixa; no fim por tempo, 1,6 s |

## Interpretado
- "Duas bombas por turno" virou uma mira com duas casas vizinhas. Duas miras separadas não encurtam a partida: cada uma custa o mesmo tempo de pensar e voar.

## Recusado
- Nada.

## Medido
- Simulação a 2 a 6 s por tiro, níveis 0,8 e 0,45: mediana 141 e 153 s com 2, 151 e 166 s com 3, 149 e 166 s com 4. Nenhuma das 3.600 partidas acabou pelo relógio nem empatou.
- Jogando ao acaso no mesmo ritmo a mediana sobe para 188 a 203 s.
- Casa do radar: 53 x 49 px em 393x852; 48,6 x 46,2 px em 360x640.
- `jogo.mjs` com 2, 3 e 4 e perda de 2%, anfitriã saindo com 3 (a frota dela afundou e ela ficou com 0) e partida inteira com 4: `TUDO OK`, mesmo resultado em todas as páginas.
- `treino.mjs` com `h` 0, 0,45 e 1: `TUDO OK`. `naval.test.mjs` e `naval-tela.mjs` (mira, espera, eliminado, abandono, revelação): `TUDO OK`.
- Quadro p95: 16,9 ms com 2 e 3 páginas, 33 ms com 4 páginas no mesmo PC.

## Fraco
- Em 360x740 a altura da casa fica em 45,9 px.
- `Recorde` no placar geral é a nota: pode mostrar uma casa a mais quando houve desempate.
- No desempate o cartão mostra o mesmo número para os dois (5 e 5) com um só vencedor; o motivo não aparece.
- Os sons próprios continuam faltando, e nada foi testado em aparelho de verdade.
