# Crítica: Batalha naval

Veredito: bonito e com acabamento de jogo pronto; regra e rede resistiram a tudo que tentei. Não achei nada que trave ou decida errado. Há 1 bug visual certo e 2 problemas de tela/ritmo a resolver antes de publicar.
Fotos e scripts em `C:/Users/tiago.salviatto/AppData/Local/Temp/claude/s/488424871355/scratchpad/naval-critica` (pasta temporária).

## Alta
1. **Frota do eliminado volta ao radar (3 e 4 pessoas).** Ela some 1,5 s depois da eliminação e, no tiro seguinte, reaparece inteira, sem as cabeças, e fica até o fim, cobrindo casas ainda abertas.
   - Prova: `morto.mjs`: tiro 21, visíveis [0,0,0]; tiro 22 em diante [1,1,1], em 2 celulares. Foto `t/b09-p2.jpg` (azul com 0 e três barcos azuis no radar).
   - Causa: `pinta()` em `naval.js`: com `!vive[j]` e `direto` falso, `b.ts` = 0 cai no caminho que põe o barco de novo.
   - Fazer: marcar o eliminado como já limpo e não repor barco dele antes do fim.
2. **Com 3 ou 4 em ritmo de gente, o relógio decide a partida, e muitas empatam.** Simulação (1.500 partidas por caso, 210 s, 2 a 6 s por tiro): fim por tempo 24% / 46% / 68% com 2 / 3 / 4; empate 7% / 15% / 25%. A 3 a 8 s por tiro, com 4: 100% por tempo, 28% de empate. O teste da casa só usa 0,9 a 4,2 s e não aplica o limite.
   - Repetir: `sim.mjs`. Os tempos de gente são suposição minha: cronometrar uma partida real.
   - Fazer: turno de 6 s com 3 ou 4, voo e pausa menores, ou mais tempo (`dur` em `catalogo.js` aceita função do número de pessoas; hoje é 210 s fixo); e um desempate (barcos boiando, depois acertos dados).

## Média
3. **Casa do radar menor que a regra de 48 px, e o tiro sai no encostar do dedo, sem correção.** Passo medido: 48 x 43 px em 393x852; 36 x 31 px em 360x640 (o plano pedia ~56). No aparelho pequeno sobra faixa dos dois lados do radar. Fotos `t/b08-p1.jpg`, `e2-a.jpg`.
   - Fazer: em tela baixa, radar maior e o meu mar menor; mira ao encostar, tiro ao soltar, arrastar corrige.
4. **"Pronto" não responde.** Depois do toque o botão continua verde e igual enquanto se espera o outro (até 12 s). Só o mascote levanta os braços. Fotos `q/p-esperando.jpg`, `q/p-esperando4s.jpg`.
   - Causa: `opacity:1` em linha vence `.t-botao:disabled{opacity:.5}`. Fazer: sumir com o botão ou trocar por um sinal de espera.
5. **Radar cheio com 4.** O respingo de quem errou é um ponto branco igual para todos: o dono só se deduz pela posição na casa. Barcos afundados de donos diferentes se cruzam. Não passa bem na prova do plano (apontar em 3 s o que falta de quem). Fotos `t/b08-p2.jpg`, `t/b09-p2.jpg`.
   - Fazer: ponto na cor do dono, e afundado mais baixo e apagado. O item 1 já alivia.

## Baixa
6. **O relógio da minha vez é sempre amarelo, a cor do Faísca.** Contra ele, a borda amarela em cima é a minha vez e embaixo é a dele. "Sua vez!" só aparece nas 3 primeiras. Fotos `e1/11-minha-vez-1s.jpg` e `e1/14-splash.jpg`. Fazer: usar a minha cor no radar.
7. **Toque de espera vira tiro.** Quem toca no radar para fazer o mascote pular atira assim que a vez abre: 38, 82, 118 e 148 ms depois (`imp.mjs`). Fazer: ignorar toques nos primeiros ~200 ms ou atirar ao soltar (item 3).
8. **Faixa final cobre a revelação** de onde estavam os barcos. Fotos `j2/naval-2-4-fim.jpg`, `j4/naval-4-4-fim.jpg`. Fazer: subir a faixa ou encurtá-la.

## Conferido, está bom
- Tocar gira, arrastar move, dois dedos, dedo fora da tela, toque cancelado e toque duplo: frota sempre válida. Fora da vez e quatro toques seguidos: no máximo um tiro.
- 17 mensagens malformadas, 30 repetidas, lista antiga e placar falso de convidado: mesmo resultado nos 3 celulares.
- Dois tiros no mesmo turno: todos ficaram com o mais cedo.
- Recarregar (convidado e anfitriã): volta em ~2 s com o mesmo estado, depois de tocar em "Jogar com ...". Recarga feita durante a batalha.
- 15 s fora com 3 pessoas: volta igual aos outros em 0,6 s.
- Anfitriã sai com 3: a partida segue e o resultado é igual. Com 2: volta à sala com "Só sobrou você".
- Fim por tempo: mesmo placar em todos. 5% de perda: TUDO OK com 2 e 4.
- Quem começa: 53% contra 47% com 2; 28% contra 25% com 4. Pequeno, e o primeiro é sorteado.
- Quadro p95 de 16,9 ms com 2 páginas.

## Não verificado
Aparelho de verdade (toque, som, vibração, Safari), Supabase, fluidez com 4 (50 ms aqui, com 4 páginas numa máquina só), recarga durante a fase de esconder.
