# 05 Publicação

## Entradas
| Fonte | Onde | Por quê |
|---|---|---|
| Lista fechada | `../04-refino/output/<jogo>.md` | nada grave aberto |

## Processo

`publica.sh <versao> <jogo> "<mensagem>"` faz os passos 1 a 4.
1. Suba `VERSAO` em `src/config.js` e `?v=` em `index.html`. Se a regra de um jogo antigo mudou, suba também `PROTO` em `src/sala.js`.
2. Rode `sala.test.mjs`, `lobby.mjs` e um jogo antigo de amostra.
3. Commit e push na `main`. Espere a versão aparecer no ar.
4. Uma partida real no endereço público (`REAL=1 BASE=...`) e um treino.
5. Atualize `PASSOS-TIAGO.md` (o que experimentar) e a fila em `../../CONTEXT.md`.

## Saídas
| Artefato | Onde |
|---|---|
| Registro | `output/<jogo>.md`: versão, data, prova no ar, dúvidas para o Tiago |

## Auditoria
| Checagem | Passa se |
|---|---|
| No ar | a partida pública terminou igual em todas as telas |
