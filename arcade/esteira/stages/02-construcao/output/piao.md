# Piões: relato da construção

Código: `src/compasso.js` (física ao vivo entre celulares, genérica), `src/jogos/piao.js` (sala, dedo, fim), `piao-regra.js` (física, rodadas e computador; pura), `piao-cena.js` (o que se move), `piao-pecas.js` (formas e materiais).
Testes: `testes/compasso.test.mjs` (rede ruim, troca de anfitrião, recarga, lixo), `testes/piao.test.mjs` (regra, partidas inteiras, provas do Risco), `testes/piao-tela.mjs` (fotos com relógio controlado e a capa), `testes/piao-dedo.mjs` (toque de verdade). `testes/compasso-banco.mjs` são os celulares de mentira dos dois primeiros.

## Como funciona
- Passo de 1/60 s no relógio da sala. Comando vale 83 ms depois em todos. Chegou atrasado: volta ao passo dele e refaz (guarda 1,6 s).
- Placar, rodada, encolhimento e queda moram dentro do estado simulado; não há mensagem de "caiu". O placar só lê o estado que o anfitrião já fechou (0,45 s atrás).
- O anfitrião manda o estado junto com os comandos dele. Sozinho, só quando ficou calado: antes disso as fotos gastavam a cota dele e ele perdia 60% das partidas.
- Quem sai fica com o manche solto e não entra na rodada seguinte.
- Se o anfitrião só assiste, quem decide é o primeiro jogador presente.

## O que mudou do plano
| Mudança | Por quê |
|---|---|
| Com 3, a partida vai a 4 pontos | com 3 pontos durava 38 s |
| A borda murcha aos 12 s ou 3 s depois de uma queda | quem caiu primeiro esperava 10 s ou mais |
| Quem murcha é a bacia toda, e a cena chega mais perto | o fim da rodada fica maior na tela, não menor |
| Quem caiu assiste de uma nuvem atrás da bacia | continua à vista (3 e 4 pessoas) |
| Estrelinhas ao pé da tigela viraram "2/4" no placar e uma estrela sobre quem venceu a rodada | o placar de cima já existe; duas contagens confundem |
| Torre de anéis infláveis embaixo da bacia | a metade de baixo da tela era só nuvem branca e o manche sumia nela |
| Brilho de quem empurrou por último: não fiz | o dado existe no estado (`POR`), falta o desenho |

## Medido
Rede simulada, 120 ms, 2% de perda, relógios com até 25 ms de erro, computadores iguais jogando:

| | 2 pessoas | 4 pessoas |
|---|---|---|
| Erro da posição do outro, p95 (em piões; limite 0,5) | 0,029 | 0,037 |
| Idem, p99 | 0,086 | 0,107 |
| Maior correção num quadro (limite 0,25) | 0,157 | 0,154 |
| Mensagens por segundo, média / pico | 7,8 / 12 | 6,1 / 12 |
| Quedas vistas e desfeitas | 13 de 272 | 15 de 840 |

- Anfitrião vence 50,7% de 1.000 partidas (outras versões da mesma conta: 48,5 a 53,1%).
- Com 250 ms, dois celulares diferem 0,34 pião no p95; soltando o dedo, ficam iguais.
- Duração (mediana, 10% a 90%), jogo médio: 2 pessoas 71 s (49 a 96); 3, 54 s (33 a 72); 4, 59 s (38 a 79). Rodada: 14, 6 e 9 s. O primeiro a cair espera 4 s com 3 e 7 s com 4 (10% das vezes, 7 e 10 s).
- Toque: inclina em 56 a 79 ms, anda em 144 a 147 ms.
- Conta por quadro: 0,13 ms o jogo (0,03 a física) e 0,02 ms o computador do treino.
- Quadro p95: 16,8 ms com 2 e 3 páginas; 33 ms com 4 páginas no mesmo PC.
- Bateria com perda de 2%: 2, 3 (convidado propõe) e 4 pessoas; anfitriã sai; página da anfitriã fechada; treino com `h` 0, 0,45 e 1: `TUDO OK`.

## Fraco
- As medidas de duração e equilíbrio são de computadores jogando entre si. Nenhuma pessoa jogou, e nada foi visto em celular de verdade.
- 3 e 4 pessoas ficam um pouco abaixo do alvo de 60 s.
- A diferença entre níveis do computador é grande: 1 vence 0,45 em 95% das rodadas. O treino se ajusta, mas pode oscilar.
- De 2 a 5% das quedas que se vê do outro são desfeitas; o pião volta à borda.
- Os três sons da batida são emprestados e quase toda batida de verdade toca os três. Falta o zumbido do pião (`_config/sons-desejados.md`).
- Em PC sobrecarregado (duas baterias juntas), `jogo.mjs` acusou duas vezes "contagem não soou": o som ainda não estava carregado. Sozinha, a bateria passa.
