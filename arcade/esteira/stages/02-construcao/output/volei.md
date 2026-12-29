# Vôlei de praia: relato da construção

Código: `src/jogos/volei.js` (sala, dedo, letras), `volei-regra.js` (ilha, voos, mira, livro de fatos; pura), `volei-mesa.js` (um celular: corpo, bola, toques, mensagens, computador), `volei-cena.js` (o que se move), `volei-pecas.js` (formas).
Testes: `testes/volei.test.mjs` (geometria, rede, gente simulada, computador; `rede`, `gente` ou `robo` roda só uma parte), `volei-gente.mjs` (as pessoas simuladas), `volei-tela.mjs` (fotos com relógio controlado e capa), `volei-dedo.mjs` (toque real por CDP).

## Como funciona
- Cada toque é um fato numerado, escrito só pelo dono da areia onde a bola cai. A lista viaja inteira; perda se cura na mensagem seguinte.
- O voo começa, para quem recebe, quando a notícia chega (até 400 ms): atraso não rouba tempo de correr. Os outros veem a bola um pouco mais lenta e, sem resposta, ela afunda cada vez mais devagar a um palmo da areia.
- Sem notícia em 1,7 s o anfitrião decide, só se estiver ouvindo os outros. O dono não pode mais responder depois de 1,2 s; assim as duas palavras não se cruzam.
- Página que volta no meio não decide nada até saber o placar.
- A ilha inteira gira: minha fatia sempre embaixo, com a mesma luz e o mesmo mar em todos.
- Dedo: arrasta para correr. Embaixo da bola os pés se acertam sozinhos nos últimos 0,3 s e o polegar fica livre. Peteleco entre 480 ms antes e 110 ms depois do contato escolhe o lado; curto ou fundo é o ponto mais longe do defensor.

## O que mudou do plano
| Mudança | Por quê |
|---|---|
| Ponto é do último **adversário** que tocou | com o mergulho que levanta a bola na própria areia, "último a tocar" tiraria o ponto de quem atacou |
| Bola nunca cai fora | a mira cai sempre dentro e longe da rede; não há dúvida de quem é a bola |
| Mergulho levanta a bola na própria areia, uma vez; com peteleco, manda embora fraca | dá a cena de salvamento e uma segunda chance |
| Toque sem mirar já é ataque: rápido se a pessoa esperava embaixo | antes, quem não descobrisse o peteleco perdia 100% |
| Cortar custa 0,6 s no ar | sem isso, cortar sempre era melhor |
| Cada toque acelera a bola, e cortadas seguidas aceleram mais | com 3 e 4 os ralis passavam de 30 toques |
| Fim em 5, 4 e 3 pontos (2, 3 e 4 pessoas); limite 110 s e 120 s | com 6 pontos, 4 pessoas levariam uns 3 minutos |
| Quem está atrás incha: corpo e alcance até 50% maiores | virada que se vê |
| Quem espera há muito atrai a bola até 30° do dedo | espera menor com 4 |
| Ilha mais comprida com 2 pessoas | enche a tela em pé |

## Medido
Pessoas simuladas (reação 250 ms, erro de posição e de mira; os erros são suposição minha).

| | 2 | 3 | 4 |
|---|---|---|---|
| Duração, s (10%, mediana, 90%) | 68, 79, 98 | 57, 78, 95 | 41, 70, 99 |
| Toques por rali (idem) | 3, 5, 9 | 3, 7, 11 | 3, 7, 17 |
| Espera média pela bola, s (90%, 99%) | 2,7 (5,4; 5,7) | 3,7 (7,8; 16,1) | 4,2 (10,4; 18,8) |
| Vitórias por lugar, 480 partidas, % | 51/49 | 34/34/32 | 27/26/21/25 |
| Decididas pelo relógio | 2 em 480 | 2 em 480 | 7 em 480 |

Vitórias de uma pessoa diferente contra comuns (igual seria 50, 33 e 25%):

| Tática | 2 | 3 | 4 |
|---|---|---|---|
| Não volta para o meio | 0 | 7 | 5 |
| Nunca mira | 22 | 22 | 11 |
| Sempre corta, mirando | 57 | 37 | 35 |
| Sempre o mesmo canto | 26 | 7 | 23 |
| Muito boa | 90 | 53 | 38 |

- Rede, mais de 500 bolas em cada caso (60, 200 e 250 ms com 5% de perda; 2, 3 e 4 pessoas): nenhum fato desfeito, mesmo placar. Maior silêncio 0,95 s a 200 ms. 7,8 mensagens por segundo, 145 a 246 bytes.
- Dono congela ou anfitrião sai, 120 partidas: segue em até 1,74 s, nada desfeito.
- Anfitrião vence 188 de 400 a 200 ms. Celular a 20 quadros vence 40%, a 30, 44% (contra 60 quadros).
- Computador: `h` 1 vence 0,45 em 75%; 0,45 vence 0 em 77%. Pessoa comum vence 0,45 em 90% e empata com 1 (53%).
- Peso com 4: 280 mil triângulos e 79 chamadas contando a sombra, acima do limite da casa (250 mil e 60); quase tudo são os mascotes. Conta por quadro 0,04 ms; quadro p95 16,8 ms com 2, 3 e 4 páginas.

## Fraco
- Nenhuma pessoa jogou. Velocidade de corrida e limiar do peteleco são os primeiros números a rever no celular.
- Com 2, o muito bom vence 90% (a casa quer 75 a 80). Uma criança simulada quase nunca vence.
- Com 4, uma em cada dez esperas passa de 10 s.
- Peteleco de verdade por CDP: de cada 4 dados embaixo da bola, cerca de 3 viram ataque mirado; o resto vira levantada ou mergulho. O teste tem atraso próprio.
- De costas, o meu mascote mostra pouco o rosto.
- Sons emprestados (`_config/sons-desejados.md`).
