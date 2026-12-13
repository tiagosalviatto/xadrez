# Materiais e paleta: LATÃO

checkpoint pulado (modo rápido). O que ele teria mostrado: `capturas/inicial-madeira.png`, `capturas/inicial-marmore.png`, `capturas/close-rei-cavalo.png`, as luminâncias abaixo e `kit/folha-kit-128.png` / `kit/folha-kit-22.png`; reaparece no laudo do 08.

## Receita e parâmetros finais

Receita de partida: "Metal polido" (`references/receitas-material.md`: rugosidade 0,15 a 0,3, metalicidade 1, sem mapa). **Reprovou na banda** e foi trocada por meio metal:

| Cor | `MeshStandardMaterial` | Hex | Luminância do hex |
|---|---|---|---|
| Brancas | color, roughness 0,34, metalness 0,5 | `#f0dc9c` | 0,721 |
| Pretas | color, roughness 0,42, metalness 0,6 | `#434133` | 0,052 |

- **Família:** 1 (os dois materiais têm as mesmas features: sem mapa, sem cor por vértice, `FrontSide`, opaco). Só escalares mudam entre eles, o que não troca o programa de shader.
- **Mapas:** nenhum (0 texturas, 0 bytes).
- **Destaque:** nenhum (sem `accentOf`; o perfil não usa confete).
- Set com os materiais finais: `set/latao.js` (geometria igual à do 04; só a tabela `PALETTE` mudou).

## Banda de luminância (captura padrão, luz v2, máscara por diferença com o tabuleiro vazio, sem sombra)

Medido com `scratchpad/f5/latao/bench.js` (`B.lum`), na mesma câmera do `dev/asset-test.html`.

| Set | Tabuleiro | Brancas (mediana) | Pretas (mediana) |
|---|---|---|---|
| Latão, receita de partida (metal 1 / 0,9) | Madeira | **0,196** (reprova: banda ≥ 0,45) | 0,007 |
| **Latão final** | Madeira | **0,485** | **0,023** |
| **Latão final** | Mármore | **0,489** | **0,024** |
| Clássico (referência) | Madeira / Mármore | 0,650 / 0,654 | 0,014 / 0,014 |
| Brinquedo (referência) | Madeira / Mármore | 0,718 / 0,700 | 0,069 / 0,070 |

Varredura das brancas (Madeira): metal 1 rug. 0,30 → 0,196; metal 1 rug. 0,45 → 0,292; metal 0,6 → 0,372; metal 0,55 (`#f0dc9c`) → 0,456; metal 0,45 → 0,453; metal 0,3 → 0,516. Escolha: metalicidade 0,5 com `#f0dc9c` (0,485, folga de 8% sobre a banda) para manter o máximo de reflexo metálico que a banda deixa.

Banda **não calibrada** (§9 vazio): passou contra os valores provisórios. Estas medidas do Clássico e do Brinquedo são exatamente a parte B do `calibrar` (no PC); ficam registradas no laudo para quem calibrar.

## Casa escura

| Tabuleiro | Casa escura (mediana) | Pretas do Latão | Razão de contraste | Clássico | Brinquedo |
|---|---|---|---|---|---|
| Madeira | 0,153 | 0,023 | 2,8:1 | 3,2:1 | 1,7:1 |
| Mármore | 0,162 | 0,024 | 2,9:1 | 3,3:1 | 1,8:1 |

Entre os dois sets do jogo: passa. O reflexo metálico ainda acende as quinas (percentil 90 das pretas 0,092).

## Kit de UI (rascunho)

Ver `kit/kit.md`. Achado: as 6 miniaturas **pretas** somem sobre o fundo escuro do app (`--bg` `#0f1115`) a 22 px; com um halo claro de CSS (simulado em `kit/teste-fundo-escuro-22-com-halo.png`) voltam a ler. O problema é do formato do kit, não do Latão: vale para qualquer set com pretas escuras (o Clássico tem pretas ainda mais escuras, 0,014).

## Audit

| Check | Resultado |
|---|---|
| Família | passa: 1 família |
| Banda | passa (provisória): brancas 0,485 / 0,489, pretas 0,023 / 0,024; não calibrada |
| Casa escura | passa: contraste entre o do Clássico e o do Brinquedo |
| Texturas | não se aplica (nenhuma) |
| Kit | rascunho: 12 miniaturas, `silhuetas.svg` com 6 símbolos, 3 cores com contraste conferido; bytes 73438 B (miniaturas) + 2.888 B (silhuetas) (acima da meta de 60 KB, abaixo do teto de 120 KB, otimizar no 08); leitura sobre o fundo escuro só com halo (ver acima) |
