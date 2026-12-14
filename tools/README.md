# tools/ — preparação de assets (F3)

Nada aqui roda no jogo. São passos feitos **uma vez**, no PC, para transformar o
glTF cru do Poly Haven (`assets/classico/raw-1k/`, ~7 MB) nos arquivos leves que o
jogo baixa. A fonte em `raw-1k/` nunca é alterada.

| Saída | Conteúdo | Tamanho | Triângulos |
|---|---|---|---|
| `assets/classico/pecas-v1.glb` | 12 nós `p_w n_w b_w r_w q_w k_w p_b n_b b_b r_b q_b k_b`, 2 materiais, 6 texturas JPEG 512 px | 941.120 B | 34.628 nos 12 moldes (74.712 nas 32 peças da posição inicial) |
| `assets/tabuleiros/marmore-v1.glb` | nó `board`, 1 material, 3 texturas JPEG 1024 px | 528.172 B | 2.208 |

Gerado em 2026-12-13 com glTF-Transform 4.5.1 + sharp 0.35.6. A saída é
determinística: rodar de novo dá os mesmos bytes (md5 `0afdaec3…` peças,
`221f6590…` tabuleiro; o script imprime o md5 completo).

## Set novo: `prep-set.mjs` (F5)

`tools/prep-set.mjs` é o `prep-classico.mjs` generalizado: qualquer glTF/GLB cru com as 12
peças vira `assets/<id>/pecas-v1.glb`, com as mesmas regras (pivô no centro do pé, giro em y,
escala pelo rei, `KHR_mesh_quantization` em normal e UV, `POSITION` em float, JPEG, md5
impresso, nada gravado se uma checagem falhar). O que muda por set fica num arquivo de
configuração, `tools/prep-<id>.config.mjs` (modelo comentado: `tools/prep-classico.config.mjs`;
campos no cabeçalho do `prep-set.mjs`).

```
node tools/prep-set.mjs tools/prep-<id>.config.mjs          # grava assets/<id>/pecas-v1.glb
node tools/prep-set.mjs tools/prep-<id>.config.mjs --dry    # só mede e relata
node tools/prep-set.mjs tools/prep-classico.config.mjs --out "%TEMP%\pecas.glb"   # deve dar o md5 do Clássico
```

O relatório mede o resultado contra `pipeline-sets/_config/orcamento-tecnico.md` (triângulos
do peão, das outras peças e das 32, vértices, bytes, texturas, pé, largura, altura do rei,
peão/rei, rei/dama). Quem lê esse arquivo é `tools/orcamento.mjs`, o mesmo leitor da bancada
`dev/asset-test.html`: o script e a bancada nunca discordam. Item no **teto** grava e avisa (a
justificativa vai no campo `budget` do set em `src/sets/manifest.js`); acima do teto ou no
**bloqueio**, não grava.

Depois: o set entra em `src/sets/manifest.js` (id, nome, `kind: 'glb'`, `file`, `bytes` que o
script imprime, movimento, partículas, voz, créditos). A fábrica genérica (`createGlbSet` em
`src/sets/classico.js`) e a bancada (`dev/asset-test.html`, sem lista fixa) já o enxergam.
O tabuleiro Mármore continua só no `prep-classico.mjs`.

## Como regenerar

1. Instalar as dependências **fora do repo** (uma vez; nada de `node_modules` no git).
   Versões fixadas no script (`PINNED`); ele recusa rodar com outra versão.
   ```
   npm install --prefix "%TEMP%\xadrez-gltf-tools" @gltf-transform/core@4.5.1 @gltf-transform/functions@4.5.1 sharp@0.35.6
   ```
   (no PowerShell, troque `%TEMP%` por `$env:TEMP`.)
   O `sharp` traz binário pronto para Windows x64 (não precisa de admin nem de compilador).
2. Da raiz do repo:
   ```
   node tools/prep-classico.mjs
   ```
   Se instalou em outra pasta: `set XADREZ_GLTF_TOOLS=<pasta>` (PowerShell:
   `$env:XADREZ_GLTF_TOOLS="<pasta>"`) antes de rodar. Sem a variável, o script
   procura em `<pasta temp do sistema>\xadrez-gltf-tools`.
3. Conferir no navegador: servir a raiz (`python -m http.server 8765`) e abrir
   `http://localhost:8765/dev/asset-test.html`. A página monta a posição inicial com a
   luz do jogo (câmera 39°, FOV 32, retrato 393×852) e publica
   `window.__assetTest = {ok, sizes, triangles, errors, checks}`.
   No console, `__assetTest.look(x, y, z, tx, ty, tz)` aproxima a câmera e
   `__assetTest.look()` volta à vista do jogo.
4. Se o resultado mudar de verdade (não só regenerar), **subir a versão no nome**
   (`-v2`) e ajustar as constantes `OUT_*` do script: o Pages guarda cache por 10 min
   e uma versão publicada nunca é sobrescrita.

## O que o script faz (tudo nos vértices; todo nó de saída tem transform identidade)

**Peças** (`pecas-v1.glb`):
- Pega o 1º nó de cada tipo e cor (`piece_<tipo>_<white|black>…`) e descarta o resto.
- **Pivô:** centro (x, z) da caixa dos vértices nos 3% mais baixos da altura (o pé
  redondo; no cavalo a cabeça sai do pé, então a caixa inteira estaria errada) e
  y = vértice mais baixo. O pivô cru do arquivo já estava a menos de 0,005 casa disso.
- **Rotação:** 180° em y em todas as peças, para o cavalo branco olhar para -z e o
  preto para +z (no arquivo cru é o contrário). O script mede o "focinho" (média de z
  dos vértices entre 55% e 70% da altura) antes e depois e aborta se não bater.
- **Escala:** `SHRINK / SQ`, com `SQ = 0,0578881 m` (distância entre os nós do rei e da
  dama brancos), rei cru = 1,6412 casas e `SHRINK = 1,35 / 1,6412 = 0,82259` (a mesma
  conta do spike, `KING_TARGET_H = 1.35`). Fator final: **14,2100**. Rei = 1,35 de altura.
- O bispo tem 2 primitivas com o mesmo material (o corte da mitra): viram 1 (1 draw call por peça).
- **Brancas × pretas:** as pretas são as brancas giradas 180° (UV e índices idênticos
  byte a byte; posição e normal não). Como a facing pedida também difere em 180°, as
  posições/normais continuam diferentes: o `dedup` compartilha só UV e índices.
  Compartilhar tudo exigiria uma rotação no nó preto, o que quebraria a regra
  "transform identidade". Custo: ~177 KB (11.057 vértices × 16 B) a mais.
- `quantize` só em `NORMAL` (8 bits) e `TEXCOORD_0` (12 bits → uint16), via
  `KHR_mesh_quantization` (o GLTFLoader lê sem decoder). `POSITION` fica float de
  propósito: quantizar posição faz o glTF-Transform pôr escala/translação no nó, e o
  jogo zera a posição do clone.
  *Bug contornado:* o glTF-Transform 4.5.1 só declara a extensão quando `POSITION` é
  quantizado; o script a declara (`declareQuantization`).
- Texturas: JPEG 512 px, qualidade 85, `sharp` (lanczos3). Normal e ARM sem
  subamostragem de croma (4:4:4), cor base 4:2:0 (padrão do glTF-Transform).

**Tabuleiro** (`marmore-v1.glb`): só o nó `board`, centrado em x/z, topo (superfície de
jogo) em y = 0, escala `1 / SQ = 17,2747` (1 casa = 1 unidade). Sem rotação: a casa
escura do canto fica em (-x, +z) = a1. Resultado: 9,557 × 9,557 casas (borda de 0,78
casa), espessura 0,30. Mesma quantização; texturas JPEG 1024 px q85.

Draco, meshopt e KTX2 ficam fora (o jogo não tem os decoders).

Materiais seguem como no cru: `doubleSided: true` e a textura ARM ligada como
`metallicRoughness` (só o canal G, rugosidade, tem efeito: `metallicFactor = 0` e não
há `occlusionTexture`). Se faltar peso no futuro, a ARM é a maior textura (~111 KB
cada nas peças, ~253 KB no tabuleiro) e poderia virar uma JPEG em tons de cinza.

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
| Triângulos | 74.712 nas 32 peças + 2.208 no tabuleiro. Únicos: 17.314 por cor, 34.628 nas 12 (medido na F3; a F0 estimou ~19,5 mil). |
| Posição no arquivo | as brancas estão em -z, ou seja, nas fileiras 7-8 do tabuleiro (cores trocadas em relação à convenção). **Não usar** as posições do arquivo: o jogo monta a posição por código. |

## Créditos

O asset é CC0 (atribuição opcional). Ver `assets/classico/CREDITS.txt`, que lista
também os dois arquivos derivados. Quando houver um `CREDITS.md` na raiz, registrar lá:
"Modificado: peças separadas, escala normalizada, texturas redimensionadas".

## Professor (Oscar): `prep-aberturas.mjs` e `bancada-professor.mjs` (P1)

`tools/prep-aberturas.mjs` gera `assets/professor/aberturas-v1.json`, o livro de aberturas que o
analista (`src/professor/analista-core.js`) carrega uma vez no Worker. Fonte: os `a.tsv` … `e.tsv`
do `lichess-org/chess-openings` (CC0). Toda posição de toda linha entra, com a chave `epd()` do
próprio analista (mesma função dos dois lados): a posição final de cada linha leva o nome, as do
caminho levam `-1` ("no livro, sem nome"). Os nomes vêm traduzidos por `tools/aberturas-pt.json`:
as 149 famílias à mão (com o gênero, para "na Defesa…" / "no Gambito…") e as variantes por uma
regra de ordem de palavras + dicionário; o que a regra não entende fica em inglês.

```
node tools/prep-aberturas.mjs --tsv <pasta do chess-openings> [--relatorio]
```

Nunca editar o JSON à mão. Mudou o formato: novo nome (`-v2`), para o cache não misturar.

`tools/bancada-professor.mjs` é a bancada dos detectores (plano 5.1, rodadas 1 a 3) e, desde a
P1, da dica inteira (rodada 4: escolha do lance entre os 3 do MultiPV, frase, tempo).
