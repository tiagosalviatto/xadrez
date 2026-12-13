# Kit de UI: LATÃO (final do estágio 08)

Formato: `pipeline-sets/shared/kit-ui.md`. Material igual ao do 05, então as miniaturas foram re-renderizadas só para entrar quantizadas (PNG de paleta com alfa, 256 cores).

| Item | Arquivo | Bytes | Origem |
|---|---|---|---|
| Miniaturas (12) | `mini-pw.png` … `mini-kb.png`, 128 × 128 | 24.857 | `scratchpad/f5/latao/bench.js` `B.minis` (regras da seção 2), depois PIL `quantize(256, FASTOCTREE)` |
| Vitrine | `vitrine.png`, 256 × 320 | 4.993 | `B.vitrine`: rei na pose do 06, 85% da altura |
| Silhuetas | `silhuetas.svg` | 2.888 | igual à do 05 (geometria não mudou) |
| **Total** | | **33.038** | meta 60 KB: passa |

## Cores-semente

| Papel | OKLCH | Hex | Contraste sobre `base` |
|---|---|---|---|
| `base` | `oklch(89.6% 0.085 92.8)` | `#f0dc9c` | |
| `acento` | `oklch(58.7% 0.114 85.2)` | `#9b7615` | 3,09:1 |
| `contraste` | `oklch(37.3% 0.023 100.7)` | `#434133` | 7,55:1 |

## Pose da mascote

Rei (`k`), pé a 0, inclinação 4° para frente, squash 1, giro 20° (do `../../../06-movimento/output/latao/movimento.md`).

## Som-assinatura

`[1, 0, 220, 0, .35, .35, 1, 1, 0, 0, 1540, .3, .06, .1, 4, 0, 0, .5, .02, .5, 0]` ("corda de relógio", 0,695 s; `../../../07-som/output/latao/voz.js`, `ASSINATURA`). Não ouvido.

## Checagens (seção 3 de `shared/kit-ui.md`)

| Check | Resultado |
|---|---|
| Completo | passa: 12 miniaturas, vitrine, 6 símbolos, 3 cores, pose, som-assinatura |
| Alinhamento | passa: pé na linha y = 112, rei com 104 px, mesma escala |
| Leitura a 22 px | **passa só com halo**: sobre fundo claro, 6 tipos e 2 cores; sobre `--bg` (`#0f1115`) as 6 pretas somem sem o halo de CSS (`../../05-materiais-paleta/output/latao/kit/teste-fundo-escuro-22-com-halo.png`). O mesmo acontece com o Clássico (pretas no escuro) e, pior, com as brancas do Clássico no fundo claro (`../estetico/prancha-3-kit.png`): é regra do kit, não defeito do set |
| Contraste das sementes | passa |
| Bytes | passa: 33.038 B (meta 60 KB) |
| SVG limpo | passa |
| Sem cópia | passa |
