# Basquete: relato da construção

Código: `src/jogos/basquete.js` (sala, dedo, números, mensagens), `basquete-regra.js` (cesta, gesto, voo, pontos, computador; pura), `basquete-cena.js` (o que se move), `basquete-pecas.js` (formas; usa `vinil`, `bocados` e `estrela` de `piao-pecas.js`).
Testes: `testes/basquete.test.mjs` (regra, gente simulada, provas do Risco), `testes/basquete-tela.mjs` (fotos com relógio controlado, recarga, lixo, capa), `testes/basquete-dedo.mjs` (petelecos de verdade por CDP).

## Como funciona
- Um arremesso são três inteiros: `[ms, mira, força]`. Voo, quiques e pontos saem da mesma conta em todo celular; ninguém manda "acertei".
- Cada celular se vê no meio da quadra. A conta parte sempre do mesmo ponto; só o começo do voo dos outros é deslocado para a vaga deles. Assim o arremesso é igual para todos com 2, 3 ou 4.
- Bola dos outros que chega atrasada sai da mão e alcança a conta antes de tocar a cesta.
- Mensagem: cada arremesso na hora, mais um lote de 14 em rodízio 1,4 vez por segundo, e a lista toda três vezes no fim.
- Gesto: velocidade do melhor trecho de 80 ms; direção 30% do fim do gesto e 70% da linha dos últimos 260 ms (o polegar faz curva). Usa a hora do toque, não a do quadro: um quadro atrasado mudava a força.
- A força é comparada com o ritmo da própria pessoa, que começa em 1,5 px/ms e segue os primeiros arremessos.
- Ajuda: sobra 84% do erro, mais 20 pontos por cesta seguida (a partir da primeira já passa de 100%). A cesta andando dá 25% da antecipação de graça.

## O que mudou do plano
| Mudança | Por quê |
|---|---|
| 3 pontos só sem tocar em nada, nem na tabela | "limpa" se vê: a bola some na rede |
| Bola nova chega balançando e firma em 0,65 s; antes disso o erro cresce até 3,2 vezes | dois polegares sem mirar faziam mais pontos que quem mirava (230 contra 155 na primeira versão) |
| Ninguém manda o resultado, só o gesto | a conta é igual em todos |
| Bola que saiu em chamas vale o dobro mesmo se a anterior errar no meio do voo | o que se vê é o que vale |
| Arremesso antes do apito ainda conta | bola no ar no zero é o melhor lance |
| `app.js` ganhou o desenho `lancar` (seta para cima) | o `deslizar` vira à direita antes de subir e ensinava errado |

## Medido
Gente simulada (erro de ângulo e de velocidade, polegar em curva, atraso para ver a cesta), 250 partidas de 45 s cada. Os erros são suposição minha, não medida em pessoas.

| Pessoa (erro de ângulo) | Parada | Anda | Anda e sobe | Limpas | Pontos (10 a 90%) | Arremessos |
|---|---|---|---|---|---|---|
| Criança (12°) | 34% | 28% | 27% | 29% | 24 (16 a 36) | 30 |
| Iniciante (8,5°) | 47% | 37% | 35% | 34% | 45 (32 a 56) | 39 |
| Comum (6°) | 60% | 45% | 44% | 38% | 71 (56 a 86) | 47 |
| Bom (4,2°) | 72% | 55% | 54% | 44% | 110 (94 a 132) | 54 |
| Craque (2,8°) | 80% | 61% | 61% | 50% | 158 (138 a 180) | 64 |
| Afobado (13°, 3 por segundo) | 10% | 8% | 7% | 19% | 32 (21 a 44) | 146 |

- Computador: acerto 45, 51 e 58% com `h` 0, 0,45 e 1; medianas 45, 58 e 79 pontos. 1 vence 0,45 em 79%; 0,45 vence 0 em 71%.
- Toque: a bola sai na mesma chamada em que o dedo solta (0,4 ms de conta); a próxima aparece em uns 80 ms; dois dedos, 265 ms entre as bolas.
- Conta por quadro 0,13 ms; computador do treino 0,03 a 0,05 ms.
- Quadro p95: 16,9 ms com 2 páginas, 16,8 com 3, 33 com 4 páginas no mesmo PC.
- Baterias, todas `TUDO OK` com 2% de perda: 2, 3 (convidado propõe) e 4 pessoas; anfitriã sai; página da anfitriã fechada; treino com `h` 0, 0,45 e 1; dedo em 393x852 e 360x640.

## Fraco
- Nenhuma pessoa jogou. A força (1,5 px/ms) e a ajuda foram acertadas com dedos inventados: é o primeiro número a rever no celular.
- Quando a cesta passa a subir, a dificuldade quase não muda (44 contra 45%). A última parte se sente pela luz e pelo dobro, não pela mira.
- A distância entre comum e bom é grande: 71 contra 110 pontos. Grupo misto terá sempre o mesmo vencedor.
- O critério dos 10 pontos de queda foi afrouxado para 5 no iniciante (cai 10 a 12, mas varia com a semente).
- Com 2 pessoas, o lado esquerdo da quadra fica vazio.
- Com 4 em chamas ao mesmo tempo, a tabela some atrás das bolas por instantes.
- Sons da rede, do aro e do fogo são emprestados (`_config/sons-desejados.md`).
