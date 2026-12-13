# Bancadas do repo

Fonte única de uso: os comentários no topo de `dev/asset-test.html`, `dev/asset-test.js` e `dev/view-test.html`. Aqui fica só o que este estágio precisa.

## Servir

Na raiz da cópia de trabalho: `python -m http.server 8765 --bind 0.0.0.0`. No celular, o IP do PC na mesma rede.

## `dev/asset-test.html`

- Parâmetros: `?set=`, `?w=&b=` (sets mistos), `?board=`, `?orient=b`, `?hud=0`, `?checks=0`.
- Resultado: `window.__assetTest = {ok, done, sizes, triangles, errors, checks}`.
- `__assetTest.look(x, y, z, tx, ty, tz)` aproxima a câmera; `look()` volta à vista do jogo.
- Hoje o check `setList` espera exatamente `classico, brinquedo` e o teto de triângulos por peça só existe para o Brinquedo (`BRINQUEDO_MAX_TRI`). A bancada genérica (**criado na F5**, requisitos em `shared/codigo-do-jogo.md`) lê a lista do registry e o teto do orçamento. Até ela existir: na cópia de trabalho, atualizar a lista esperada e chamar `checkSet` para o set novo; o estágio 09 faz o mesmo no repo.

## `dev/view-test.html`

- Partida contra si mesmo, sem rede. SETS alterna os sets (inclui misto), TABULEIRO, CERIMÔNIA, RÁPIDA, MOVIMENTO, PRÉ-AQUECER.
- `?cenarios` roda todos os cenários de animação; `?auto` a sequência de 19 lances; `?pickcheck` o autoteste de toque; `?dpr=N` fixa a densidade.
- O HUD mostra DPR e o estado do pré-aquecimento.
- PRÉ-AQUECER mostra só o tempo total do `prewarmAll`. O tempo por unidade (`view3d._debug.warmLog()`) só aparece no console, até a bancada genérica levá-lo ao HUD.