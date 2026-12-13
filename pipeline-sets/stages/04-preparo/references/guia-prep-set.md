# Guia: de `prep-classico.mjs` para `prep-set.mjs`

O `tools/prep-classico.mjs` do repo já faz tudo o que um set da rota B precisa, mas com o Clássico fixo no código. A F5 o generaliza em `tools/prep-set.mjs` (**criado na F5**), que lê uma configuração por set. A documentação de uso continua sendo o `tools/README.md` do repo (fonte única); aqui fica só o que muda.

**Se o `tools/prep-set.mjs` ainda não existir** quando um set das rotas B ou C chegar aqui: copiar o `tools/prep-classico.mjs` para `output/[slug]/prep-[slug].mjs`, trocar só as constantes da tabela abaixo e rodar de lá. O estágio 09 leva essa cópia para `tools/` e registra a dívida de generalizar.

## O que sai do código e vira configuração

| Hoje fixo em `prep-classico.mjs` | Vira campo de `prep-[slug].config.mjs` |
|---|---|
| `SRC`, `OUT_PIECES`, `OUT_BOARD` | `src`, `outPieces`, `outBoard` |
| `TYPE` (pawn -> p, ...) e a regra "1º nó de cada tipo" | `map`: função ou tabela nó cru -> `p_w..k_b` |
| `ROTATE_Y_180` | `rotateY` (graus) |
| `KING_TARGET_H = 1.35` e `SQ` medido pelos nós | `kingHeight`, `scaleFrom` (`'king'` ou um número) |
| `PIECE_TEX_PX`, `BOARD_TEX_PX`, `JPEG_QUALITY` | `texPx`, `boardTexPx`, `jpegQ` |
| `BUDGET` | lido de um único lugar compartilhado com a bancada |
| (não existe) | `simplify: {ratio, error}` para fontes densas (rota C) |
| (não existe) | `dropTextures: true` quando o material vem do estágio 05 |

## O que fica igual

Versões fixadas (`PINNED`), dependências fora do repo, checagens que abortam a gravação, md5 impresso, `POSITION` em float, declaração manual de `KHR_mesh_quantization`.

## Rota A

Não passa por este script. O módulo procedural é o produto. Só quando a construção no celular passar do teto de tempo é que se escreve `tools/gera-[slug].mjs`, que grava um `.glb` e então segue por aqui.
