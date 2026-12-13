# Kit de UI: LATÃO (rascunho do estágio 05)

Formato: `pipeline-sets/shared/kit-ui.md`. A vitrine, a pose e o som-assinatura fecham no 08.

## Arquivos

| Item | Arquivo | Bytes | De onde saiu |
|---|---|---|---|
| Miniaturas (12) | `mini-pw.png` … `mini-kb.png`, 128 × 128, fundo transparente | 73.438 no total | `scratchpad/f5/latao/bench.js` (`B.minis`): elevação 20°, giro 30° (cavalo com o próprio 60°), FOV 20, luz v2, sem sombra, rei com 104 px, pé alinhado em y = 112 |
| Silhuetas | `silhuetas.svg`, 6 `<symbol>` (`p n b r q k`), só `<path>`, viewBox em casas | 2.888 | geometria final, projeção ortográfica de lado (cavalo de perfil), contorno simplificado (`scratchpad/f5/latao/kitsvg.mjs`) |
| Cores-semente | abaixo | | paleta do formulário (P6), `acento` escurecido em OKLCH até 3:1 |
| Folhas de conferência (não fazem parte do kit) | `folha-kit-128.png`, `folha-kit-22.png`, `teste-fundo-escuro-22-com-halo.png` | | `scratchpad/f5/latao/kitsheet.py`, `halo.py` |

## Cores-semente

| Papel | OKLCH | Hex | Contraste sobre `base` |
|---|---|---|---|
| `base` | `oklch(89.6% 0.085 92.8)` | `#f0dc9c` | |
| `acento` | `oklch(58.7% 0.114 85.2)` | `#9b7615` | 3,09:1 (≥ 3) |
| `contraste` | `oklch(37.3% 0.023 100.7)` | `#434133` | 7,55:1 (≥ 4,5) |

## Checagens do rascunho (`shared/kit-ui.md`, seção 3)

| Check | Resultado |
|---|---|
| Completo (rascunho) | 12 miniaturas, 6 símbolos, 3 cores |
| Alinhamento | pé de todas na linha y = 112; alturas na mesma escala do rei (ordem igual à do jogo) |
| Leitura a 22 px | fundo claro: 6 tipos e 2 cores distinguíveis (também em cinza). **Fundo escuro do app: as pretas somem**; com o halo de CSS (`drop-shadow` claro de 1 e 2 px) voltam a ler |
| Contraste das sementes | passa (tabela acima) |
| Bytes | 76.326 B: acima da meta (60 KB), abaixo do teto (120 KB) |
| SVG limpo | passa: só `<svg>`, `<symbol>`, `<path>` |
| Sem cópia | passa: tudo renderizado da geometria do set |
