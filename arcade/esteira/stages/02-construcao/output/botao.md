# Futebol de botão: relato da construção

Código: `src/jogos/botao.js` (sala, dedo, letras), `botao-regra.js` (campo, física, regra; pura), `botao-mesa.js` (um celular: vez, chute, goleiros, mensagens, computador), `botao-cena.js` (o que se move), `botao-pecas.js` (formas).
Testes: `testes/botao.test.mjs` (física, gente simulada, táticas, rede, computador, quedas; cada parte roda só pelo nome), `botao-gente.mjs` (gente e sala simuladas), `botao-tela.mjs` (fotos com relógio controlado, peso, capa, dedo com 3 e 4), `botao-dedo.mjs` (toque real por CDP).

## Como funciona
- **Goleiro ao vivo, sem volta.** O chute leva o estado inteiro. Cada celular simula até a bola chegar a um gol e para ali: só o dono daquele gol escreve o fato "meu goleiro estava em x". Os outros mostram a bola 0,3 s depois, em câmera lenta, e o fato já chegou. Quem recebe o chute tarde tem o mesmo tempo para reagir: a cena atrasa para todos.
- Dono do gol calado por 2,2 s, ou fora da sala: o anfitrião escreve com a última posição vista.
- **2 pessoas:** vezes alternadas. **3 e 4:** todos puxam ao mesmo tempo. Soltar arma o chute, outro puxão troca, e todos saem juntos quando o último arma ou em 5,5 s. Todos veem os elásticos dos outros.
- Dedo: na hora de chutar, qualquer toque no campo pega o meu botão mais perto; no gol, ou com a bola correndo, leva o goleiro. Tempo esgotado com o elástico esticado: o chute sai.
- Quem sai por 12 s (3 e 4) perde botões e pontos, e o gol fecha com uma almofada. Se voltar, joga do zero.

## O que mudou do plano
| Mudança | Por quê |
|---|---|
| 3 e 4 chutam juntos, não em turnos | em turnos, com 5 s por vez, uma pessoa de 4 ficava mais de 10 s sem chute nem bola no gol em 49% das esperas, e mais de 15 s em 28%. Juntos: 3% e 0% |
| Elásticos dos outros à vista | com chutes juntos e escondidos, chutar ao acaso valia tanto quanto pensar |
| Posição do goleiro não vai no chute | ela chegaria até 0,5 s velha: o dono veria o goleiro pular |
| Preparar o chute na vez dos outros: não | a bola muda de lugar em quase todo chute, a mira preparada não serve |
| 3 botões com 2 pessoas (era 4), 2 com 3 e 4 (era 3) | com mais, os botões tapavam a bola e o campo |
| Bola que para no tapete do gol volta ao meio | nenhum botão entra ali |
| Bola dourada vale 2, depois de 60 s (2 pessoas) ou 75 s | encurta partida empacada |
| Relógio de 210 s com 2 pessoas | 180 s decidia partidas demais |
| Gol é de quem tocou por último na bola, fora o dono do gol (3 e 4) | com vários chutes não há "quem chutou" |

## Medido
Gente simulada: pensa 2 a 6 s, reage em 0,27 s, erra a mira. Os erros são suposição minha. 300 partidas por caso.

| | 2 | 3 | 4 |
|---|---|---|---|
| Duração, s (10%, mediana, 90%) | 68, 104, 210 | 69, 103, 164 | 79, 110, 172 |
| Gols por partida | 3,5 | 3,9 | 4,2 |
| Sem gol | menos de 5% | menos de 5% | menos de 5% |
| Decididas pelo relógio | 9% | 5% | 4% |
| Vitórias por lugar, % | 53/47 | 34/26/40 | 26/21/29/24 |
| Entre dois momentos meus, s (50%, 90%, 99%) | 6,4; 11,7; 14,6 | 5,2; 8,1; 10,3 | 5,7; 8,6; 10,6 |

"Momento meu" = soltar um chute ou a bola chegar ao meu gol. Com 2, quem começa vence 53%.

Vitórias de uma pessoa diferente contra comuns (igual seria 50, 33 e 25%):

| | 2 | 3 | 4 |
|---|---|---|---|
| Boa | 70 | 46 | 32 |
| Criança | 14 | 21 | 19 |
| Goleiro parado no meio | 30 | 26 | 21 |
| Só afasta a bola | 27 | 30 | 19 |
| Chuta ao acaso | 23 | 26 | 23 |
| Sempre fraquinho | 27 | 20 | 15 |

- Rede, 14 partidas em cada caso (60, 200 e 250 ms, até 5% de perda; 2, 3 e 4): mesmo placar e mesmos toques em todos; o meu goleiro nunca salta e a bola bate exatamente onde ele está; a bola nunca anda para trás. Além dos 0,3 s previstos, a 250 ms ela ainda espera o fato 0,14 a 0,16 s (mediana dos casos em que espera), 0,7 s no pior. Até 5,2 mensagens por segundo e 313 bytes.
- Recarregar no meio (30 partidas), sair no meio (30), sair e voltar (12): iguais em todos, quem saiu não vence.
- Computador: 1 vence 0,45 em 74%; 0,45 vence 0 em 78%. Celular a 20 ou 30 quadros vence 48% contra 60.
- Força: meio puxão (64 px) já dá 16 de 19 u/s.
- Peso contando a sombra: 163 mil triângulos e 33 chamadas com 2; 249 mil e 52 com 4. Um retrato anterior com todos mirando deu 61 chamadas; juntei uma malha depois e não repeti esse instante.
- `jogo.mjs` com 2, 3 e 4 (perda 0.02), com a anfitriã saindo (3 e 4), `treino.mjs` com 0, 0.45 e 1, `recarrega.mjs`, `botao-dedo.mjs` em 393x852 e 360x640: `TUDO OK`.
- Quadro p95 16,8 ms com 2 e 3 páginas. Com 4 páginas deu 33 ms (16,8 numa partida em que uma saiu).

## Fraco
- Nenhuma pessoa jogou. Rever no celular: força, velocidade do goleiro e se a câmera lenta em todo chute a gol cansa.
- Com 2, a boa vence 70% (a casa quer 75 a 80) e o relógio decide 9% (a casa quer menos de 5).
- Com 3 e 4 há muita sorte: chutar ao acaso ainda vence 23 a 26%.
- Com 3 e 4, quem solta cedo espera o último, até 5,5 s. Nesse tempo só muda o puxão e move o goleiro.
- Com 3, os lugares variaram entre 26 e 40% nesta amostra e entre 31 e 35% em outra; quem senta onde é sorteado.
- Com 4, o botão tem uns 41 px em 393 de largura (conta, não medida). Compensa porque o toque pega o mais perto.
- A torcida de baixo aparece de costas, como bolinhas com orelhas.
- Sons emprestados (`_config/sons-desejados.md`).

## Não testado
- Aparelho de verdade, som, vibração, Safari, Supabase.
- Toque real com 3 e 4: armar, trocar e mover o goleiro foram provados chamando as funções do dedo.
- Recarregar com 3 e 4 no Chrome (só no node).

## Código comum
Só a linha do jogo em `src/catalogo.js` e a entrada no mapa `quer` de `testes/jogo.mjs`.
