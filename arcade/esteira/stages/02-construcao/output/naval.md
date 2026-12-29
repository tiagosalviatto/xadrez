# Batalha naval: relato da construção

Código: `src/jogos/naval.js` (turnos, rede, toque), `naval-regra.js` (regra pura), `naval-cena.js` (o que se move), `naval-pecas.js` (formas e materiais), `naval-malhas.js` (barcos e cabeças assados; gerado por `naval-assar.js`). Teste: `testes/naval.test.mjs`.

## Como funciona
- Fatos: `ini` (hora da abertura e frotas) + lista numerada de tiros `[casa, hora]`. Mar, vez, placar e fim saem disso. Toda mensagem leva a lista inteira (até uns 500 bytes no fim).
- Duas listas diferentes: vale a maior; empate, a do tiro diferente mais cedo. Duas aberturas (dois anfitriões): a mais cedo.
- Ausente: o anfitrião atira por ele depois de 0,9 s; se está na sala mas travou, 2,5 s depois do prazo. Se o anfitrião só assiste, age o primeiro jogador presente.

## O que mudou do plano
| Mudança | Por quê |
|---|---|
| Barco afundado abre a água em volta | todos sabem que ali não há barco (não encostam); corta tiro inútil |
| Com 3 ou 4, casa ainda útil continua azul, com um ponto branco por adversário que já respondeu água; só fica clara quando não falta ninguém | o tiro dos outros nunca cai no mar de quem atirou, então quase toda casa fica conhecida pela metade |
| Afundado fica com uma cabeça só, no meio | cabeça solta passa a ser só o acerto que ainda interessa |
| Marcas de quem saiu somem do radar em 1,5 s | o radar limpa conforme a partida afunila |
| Relógio do turno é a borda da piscina: a do radar na minha vez, a do meu mar na vez dos outros | dispensa número e aponta onde olhar |
| Frota de cada adversário em barquinhos embaixo dele | responde "qual barco de quem falta" |
| Quem saiu assiste de boia; no fim os barcos escondidos aparecem | perder com graça |
| Limite 210 s | 4 pessoas com jogo comum: 9 em 10 partidas acabam antes |

## Medido
- Simulação, 700 partidas por linha, 0,9 a 4,2 s para pensar, mais até 12 s para esconder:

| Pessoas | Tiros | Duração (mediana, 10% a 90%) | Vitória por ordem de saída |
|---|---|---|---|
| 2 | 32 | 126 s (89 a 160) | 50 / 50 |
| 3 | 36 | 146 s (117 a 173) | 37 / 34 / 30 |
| 4 | 38 | 159 s (133 a 184) | 27 / 24 / 23 / 26 |

- Computador: nível 1 vence 0,45 em 71% e 0 em 90%.
- Bateria com perda de 2%: 2, 3 (convidado propõe) e 4 pessoas `TUDO OK`; anfitrião sai e página do anfitrião fechada `TUDO OK`; partida inteira com 4 até sobrar uma frota `TUDO OK`. Treino com `h` 0, 0,45 e 1 `TUDO OK`.
- Quadro p95: 16,8 ms com 2 páginas, 16,9 com 3, 33 com 4 páginas no mesmo PC. Abrir o jogo: cerca de 0,95 s neste PC, quase tudo compilação de shader.
- Página de teste: 19 mensagens malformadas não mudam nada; repetida, fora de ordem e bifurcada convergem; estado de partida recuperado depois de recarregar.

## Fraco
- Com 4, quem sai primeiro assiste por uns 38 s (mediana). Só pode pular. É a maior distância da regra dos 10 s.
- Com 3 e 4 a mediana encosta ou passa do alvo de 150 s.
- Quem abandona a sala continua com a frota no mar e, no limite de tempo, pode até vencer.
- Tiro, água e afundamento usam sons emprestados (ver `_config/sons-desejados.md`).
- Não foi visto em celular de verdade. Robô e página de teste chamam as funções do dedo; não houve gesto físico.
