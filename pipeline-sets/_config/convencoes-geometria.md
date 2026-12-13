# Convenções de geometria do jogo

Fonte única. Valem para peças de qualquer rota. Checadas automaticamente por `dev/asset-test.html` (no repo).

## Unidades e eixos

- 1 unidade = 1 casa. Tabuleiro centrado na origem, superfície de jogo em y = 0.
- a1 em (x = -3,5, z = +3,5), h8 em (+3,5, -3,5). Brancas do lado +z.

## Peça

- Base em y = 0, centro do pé em x = z = 0 no espaço local (tolerância 0,03).
- O pivô é o centro do pé, não o centro da caixa: no cavalo a cabeça sai do pé.
- `userData.height` = topo da peça (y máximo).
- Cavalo branco olha para -z, preto para +z, **já nos vértices**. O giro de 60° (`KNIGHT_TURN`) para o perfil três-quartos é aplicado pelo código em `makePiece`, não no arquivo.
- As pretas podem ser as brancas giradas 180° em y (assim fazem o Clássico e o Brinquedo).

## Arquivo `.glb` (rotas B e C)

- 12 nós com estes nomes exatos: `p_w n_w b_w r_w q_w k_w p_b n_b b_b r_b q_b k_b`.
- Cada nó: 1 Mesh, transform identidade (tudo assado nos vértices).
- Nada de câmera, luz, animação ou nós extras.
- Nome versionado: `assets/[slug]/pecas-v1.glb`. Mudou o conteúdo, sobe para `-v2` (o GitHub Pages guarda cache por 10 min e uma versão publicada nunca é sobrescrita).
- A fonte crua fica intocada em `assets/[slug]/raw/` quando a licença permite redistribuir; senão fica fora do git e o `CREDITS.txt` diz como baixar de novo.

## Módulo procedural (rota A)

- `src/sets/[slug].js`, módulo ES que recebe o namespace THREE (não importa `three`), como `brinquedo.js`.
- Uma geometria mesclada por tipo e cor, cacheada; um material para o set inteiro (cor por vértice) ou um por cor.
- `makePiece` só cria um `Group` e um `Mesh` que compartilham geometria e material.

## Tabuleiro (ramo opcional)

- Nó `board`, topo em y = 0, centrado, cobre pelo menos de -4 a +4 em x e z.
- Casa escura em a1. Paridade e grade 8×8 checadas pela bancada.
- Legendas a-h / 1-8 são desenhadas pelo código (`board.js`), não no arquivo.
