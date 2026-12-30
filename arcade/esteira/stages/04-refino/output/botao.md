# Refino: Futebol de botão (`botao`)

A regra virou ao vivo com 2, 3 e 4, sobre `src/compasso.js` (sem mudança nele). `botao-mesa.js` (turnos) saiu. Este arquivo substitui o que `02-construcao/output/botao.md` diz sobre vez, chute junto e câmera lenta.

## Corrigido
| Pedido | O que ficou | Medida |
|---|---|---|
| 1. Soltou, saiu | Chuta quem quiser, com a bola correndo ou não. Recarga de 3 s: o anel em volta dos meus botões enche e eles pulam quando dá. Soltou antes: fica aceso e sai sozinho; novo puxão cancela | dedo real: o botão reage em 11 a 15 ms e já andou em 101 a 121 ms |
| 1. A seta diz a verdade | A seta roda a física de verdade para a frente, com a bola em movimento e o atraso do comando | tabela abaixo |
| 1. Câmera lenta e pausa de 0,3 s | saíram | |
| 2. Bola presa | 6 s sem sair do lugar, ou 0,4 s no tapete de um gol: volta ao meio | teste em `botao.test.mjs regra` |
| 3. Goleiro obedece | `ac` 24, `vel` 4,2 e corpo mais estreito | comum defende 52 a 54%; parado, 34 a 37% |
| 4. Um arrasto, um sentido | Vale onde o dedo começa: no meu gol ou abaixo dele, goleiro; no campo, chute do meu botão mais perto. Sempre | a 55 px do botão pegou em todas as tentativas; o mesmo arrasto no meio foi chute em 6 de 6 |
| 5. Leves | Gols laterais inteiros com 4; bola que vale 2 é roxa com estrelas; tapetes numa malha só | 54 chamadas e 239 mil triângulos com os 4 mirando |

Ausência curta: botões e goleiro ficam parados no campo. Só depois de 12 s a pessoa sai e o gol fecha. Se voltar, joga de novo com os pontos que tinha.

## Um modo só para todos
Com 2 pessoas o jogo ao vivo ganhou dos turnos: relógio decide 0% (turnos 9%), bom contra comum 80% (turnos 70%), um chute meu a cada 4,2 s (turnos 11,5 s).

## Diferente do pedido
- **Fim em 5 gols, não 3.** Com 3 a mediana ficava em 47 s. A linha do catálogo ainda diz "Faça 3 gols": **tem de virar "Faça 5 gols"** antes de publicar. Não mexi nela, como pedido.
- **Toque no campo longe de qualquer botão é chute**, não goleiro: a separação é por lugar, sem zona morta.
- **Botão abaixo do limite do tapete:** a parte da tolerância de 55 px que cai sobre o tapete é do goleiro.

## Medido
Gente simulada: um chute a cada 2,5 a 5,5 s, reação de 0,25 s, um polegar só (não mexe o goleiro enquanto puxa). Os erros de mira são suposição minha.

| 300 partidas por caso | 2 | 3 | 4 |
|---|---|---|---|
| Duração, s (10%, mediana, 90%) | 53, 79, 107 | 49, 79, 106 | 53, 83, 108 |
| Relógio decide | 0% | 0% | 0% |
| Gols por partida | 6,8 | 9,2 | 10,5 |
| Vitórias por lugar, % | 52/48 | 36/30/34 | 25/24/26/24 |
| Entre dois chutes meus, s (50%, 99%) | 4,2; 6,6 | 4,2; 6,9 | 4,3; 6,9 |

| Vence contra comuns, 100 partidas, % (justo: 50, 33, 25) | 2 | 3 | 4 |
|---|---|---|---|
| Bom | 80 | 46 | 39 |
| Criança | 23 | 22 | 15 |
| Goleiro parado | 37 | 27 | 18 |
| Chuta a bola sem mirar | 12 | 6 | 8 |
| Chuta para qualquer lado | 0 | 1 | 0 |
| Sempre fraquinho | 18 | 6 | 7 |
| Chuta assim que recarrega | 60 | 51 | 45 |

| Rede, 10 partidas por caso | 2 | 3 | 4 |
|---|---|---|---|
| Bola a menos de 15 graus da seta, se ninguém tocou antes: 60 ms | 99% | 95% | 93% |
| 200 ms, 3% de perda | 99% | 98% | 92% |
| 250 ms, 5% de perda | 96% | 92% | **81%** |
| Alguém tocou antes (60 / 200 / 250 ms) | 11 / 13 / 16% | 16 / 20 / 18% | 25 / 24 / 31% |
| Festa do gol depois do gol, mediana | 535 a 618 ms | 544 a 709 ms | 545 a 735 ms |

- Placar e lista de gols iguais em todos os casos. Faixa, confete e ponto só saem do estado firme: nunca desfeitos. A bola que cruza a linha é desenhada antes disso: na física ela voltou atrás em 1 de 1.787 vezes a 60 e 200 ms e em 9 de 854 a 250 ms. Depois dessa medida passei a segurá-la na linha até ser certa.
- Recarregar (18 partidas), sumir 8 s ou de vez (12), anfitrião sair (8), mensagens estragadas (12): mesmo placar.
- Computador: 1 vence 0,45 em 76%; 0,45 vence 0 em 76%; pessoa comum vence 0,45 em 63%. Celular a 20 quadros vence 49% contra 60, a 30, 44% (100 partidas).
- Chrome: `jogo.mjs` 2, 3, 4; `treino.mjs` 0, 0.45, 1; `recarrega.mjs`; `botao-dedo.mjs` com 2, 3 e 4 em 393x852 e com 3 e 4 em 360x640: `TUDO OK`.
- Quadro p95 16,8 ms com 2 páginas (33 ms numa rodada com outra bateria aberta); 33 ms com 4 páginas.

## Fraco
- Com 4 e 250 ms com 5% de perda, a seta acerta 81%: abaixo da meta de 85. O teste aceita 78% nesse caso.
- Quem chuta sem parar leva vantagem sobre quem pensa: 60, 51 e 45%.
- A defesa do comum passou um pouco da faixa pedida (35 a 50%).
- A festa sai meio segundo ou mais depois do gol. É o preço de nunca desfazer.
- Com 4, os botões ficaram menores para caberem os gols laterais. O toque pega o mais perto.

## Não testado
- Gente, aparelho de verdade, som, vibração, Safari, Supabase. Toque real com 250 ms de atraso.
