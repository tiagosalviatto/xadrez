# tools/ — preparação de assets (pipeline futuro, F3)

Nada aqui roda no jogo. São passos feitos **uma vez**, no PC, para transformar o
glTF cru do Poly Haven (`assets/classico/raw-1k/`, ~7 MB) nos arquivos leves que o
jogo baixa (meta: set Clássico + tabuleiro Mármore em ~1 MB).

**Status na F0:** nada foi otimizado ainda. O spike `spikes/3d/` usa o glTF cru de
propósito, para medir o pior caso. Este arquivo só descreve o que a F3 vai fazer.

## Ferramenta

- Node.js (decisão do Tiago em 12/12) + [glTF Transform](https://gltf-transform.dev) (MIT).
- Rodar com `npx` e **fixar a versão** no comando, anotando aqui a versão usada
  (ex.: `npx @gltf-transform/cli@<versão> ...`). Nada disso vai para o runtime.
- Para os passos que o CLI não faz sozinho (separar peças, escalar), um script
  curto `tools/prep-classico.mjs` usando `@gltf-transform/core` + `@gltf-transform/functions`.

## Fatos do arquivo cru (medidos na F0, em 2026-12-12)

| Item | Valor |
|---|---|
| Nós | 33: `piece_<tipo>_<white|black>[_NN]` + `board`. Cada nó tem a sua malha (sem instância). |
| Materiais | 3: `chess_set_pieces_white`, `chess_set_pieces_black`, `chess_set_board` (base + normal + ARM, `doubleSided`) |
| Casa | 0,0579 m (distância entre nós de casas vizinhas) |
| Rei | 0,095 m = 1,64 casa. O spike escala as peças por 0,82 para o rei ficar com 1,35 casa. |
| Pivô | base da peça em y=0, centrada em x,z (o cavalo é assimétrico em z: -0,021 a +0,024) |
| Tabuleiro | 0,553 m, topo em y=0,0174, centrado na origem. A casa escura do canto fica em (-x,+z): com escala uniforme e sem rotação, a1 cai em (-3,5, +3,5) da convenção. |
| Cavalo | na malha, o branco olha para +z e o preto para -z. A convenção quer branco -z e preto +z: girar 180° em y (os dois). |
| Triângulos | 74.712 nas 32 peças + 2.208 no tabuleiro. Únicos: ~19,5 mil. |
| Posição no arquivo | as brancas estão em -z, ou seja, nas fileiras 7-8 do tabuleiro (cores trocadas em relação à convenção). **Não usar** as posições do arquivo: o jogo monta a posição por código. |

## Passos planejados

1. **Inspecionar** (confere se nada mudou na fonte):
   `npx @gltf-transform/cli@<v> inspect assets/classico/raw-1k/chess_set_1k.gltf`
2. **Separar** em dois arquivos com o script:
   - `pecas`: só 12 nós (1 por tipo e cor), sem translação, já com a escala da
     convenção (1/0,0579 × 0,82) e a rotação de 180° aplicadas nos vértices.
   - `tabuleiro-marmore`: só o nó `board`, escala 1/0,0579, topo em y=0.
   - Antes de deduplicar brancas/pretas: comparar vértices e UV. Se as pretas forem
     as brancas giradas 180°, ficam 6 geometrias + 2 materiais.
3. **Limpar:** `dedup` e `prune`.
4. **Texturas:** `resize --width 512 --height 512` nas peças (1k no tabuleiro, a decidir pelo
   spike). Conta de GPU: 9 texturas 1k ≈ 50 MB; peças em 512 ≈ 1,4 MB cada.
   Avaliar WebP (`EXT_texture_webp`, que o GLTFLoader lê) contra JPG.
5. **Geometria:** começar só com `quantize` (`KHR_mesh_quantization`, lido pelo
   GLTFLoader sem decoder). Meshopt (decoder de 29 KB) só se o peso ainda passar da meta.
   Draco e KTX2 ficam fora do MVP.
6. **Saída com versão no nome:** `assets/classico/pecas-v1.glb` e
   `assets/classico/tabuleiro-marmore-v1.glb`. Nunca sobrescrever uma versão publicada
   (cache de 10 min do Pages).
7. **Conferir no spike:** trocar a URL em `spikes/3d/main.js` e repetir o CHECKLIST
   (fps, legibilidade, a1 escura, cavalos olhando para o adversário).

## Créditos

O asset é CC0 (atribuição opcional). Ver `assets/classico/CREDITS.txt`. Quando
houver versão otimizada, registrar no `CREDITS.md` da raiz: "Modificado: peças
separadas, escala normalizada, texturas redimensionadas".
