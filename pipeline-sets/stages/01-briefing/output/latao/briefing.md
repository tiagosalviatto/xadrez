# Briefing: LATÃO (`latao`)

> **DEMO — parâmetros do Claude, o Tiago pode trocar.** Fonte: `respostas.md` (todas as linhas marcadas DEMO ou padrão).

Modo: rápido (P0, DEMO; o padrão do catálogo seria completo)

**Tema:** peças torneadas de latão, como saídas da bancada de um relojoeiro: metal claro polido contra bronze escurecido, facetas limpas que pegam o reflexo da sala.
**3 palavras:** preciso, pesado, brilhante.

## Peças (silhueta pretendida: Staunton simplificado, estilização 3)

| Peça | Silhueta | Detalhe que identifica (tema) |
|---|---|---|
| Peão | pé baixo, colarinho, bola facetada | bola com facetas de lapidação (16 lados) |
| Torre | tambor reto, parapeito largo | ameias recortadas como dentes de engrenagem |
| Cavalo | cabeça em extrusão com bisel (não torneada), crina em degraus | o único perfil recortado do set, lido em três-quartos (giro de 60° do jogo) |
| Bispo | mitra em ovo facetado com fenda inclinada | fenda e botão no topo |
| Dama | corpo alto, coroa de engrenagem (dentes) e bola | coroa = roda dentada |
| Rei | o mais alto, cinta e cruz | a cruz sai de uma "coroa de relógio" serrilhada |

## Materiais e paleta

| | Material | Hex | Luminância (hex) |
|---|---|---|---|
| Brancas | latão claro, meio metal (metalicidade 0,5, rugosidade 0,34) | `#f0dc9c` | 0,721 |
| Pretas | bronze escurecido quase grafite (metalicidade 0,6, rugosidade 0,42) | `#434133` | 0,052 |
| Destaque | nenhum | | |

Banda de luminância (seção 8 do orçamento, provisória): brancas ≥ 0,45, pretas ≤ 0,12. **Pelo hex passava**, mas na captura o metal puro deu 0,196 nas brancas: o 05 trocou para meio metal (mediana 0,485). Versão anterior deste briefing: `#e8cf8f` / `#3a3733`, metal puro (ver histórico em `respostas.md`).

## Cores-semente (kit de UI)

| Papel | OKLCH | Hex | Contraste sobre `base` |
|---|---|---|---|
| `base` (brancas) | `oklch(89.6% 0.085 92.8)` | `#f0dc9c` | |
| `acento` | `oklch(58.7% 0.114 85.2)` | `#9b7615` | 3,09:1 (≥ 3) |
| `contraste` (pretas) | `oklch(37.3% 0.023 100.7)` | `#434133` | 7,55:1 (≥ 4,5) |

`acento`: sem destaque, a regra é "a cor mais saturada do set", que seria o latão médio `#c9a24c`; ele dá só 1,57:1 sobre a base e reprova a checagem do kit (≥ 3:1). Escurecido em OKLCH (mesmos C e H, L de 73% para 59%) até passar: "latão envelhecido". Atrito registrado: a regra de derivação do formulário não garante a checagem que o próprio kit exige.

## Movimento, partículas, voz

- **Movimento:** perfil novo **só por parâmetros**, `peso-metalico` = `peso` com: pouso mais seco (menos squash, mola mais rígida, assentamento mais curto) e leve ressonância (vibração fina e rápida do topo depois do pouso); xeque com tremor curto (balanço rápido, menor duração); mate com tombo (o `tomba` do `peso`, quique um pouco maior, de metal). Sem coreografia nova: não exige código (F5: `motion` aceita `{base, tune, <evento>: {...}}`).
- **Partículas:** `glint` (existe em `fx.js`): pouso, captura, mate, promoção. Sem `dust`.
- **Voz:** metal (espaço livre do catálogo): tilintar curto no pouso, "clang" abafado na captura, sino pequeno no mate, tique de relógio na vez.
- **Mascote:** rei (`k`, padrão do `peso`), pose do `peso` (inclinação 4° para frente, giro 20°). Som-assinatura: "corda de relógio" (tique-tique e um tilintar).
- **Tabuleiro:** não. Tem de ficar bom em Madeira e Mármore.

## Rota

**A (procedural).** Silhueta reinterpretada → A pela regra do formulário, e P13 confirma. Peças torneadas (`LatheGeometry` facetado) + extrusão para o cavalo e as engrenagens. Onde roda: em tempo real (módulo `src/sets/latao.js`) se a construção couber no orçamento da seção 4 (≤ 40 ms no Android de referência, provisório) e o pré-aquecimento em ≤ 250 ms; senão `tools/gera-latao.mjs` grava um `.glb` e o set segue como rota B.

## Escopo extra (o que exige código)

| Item | Exige código? |
|---|---|
| Perfil `peso-metalico` | **não** (parâmetros do manifesto, F5) |
| Partícula `glint` | não (existe) |
| Fábrica procedural nova | sim, por natureza da rota A: `src/sets/latao.js` + 2 linhas em `src/sets/registry.js` |
| Set visível só com `?dev` | sim: flag `dev: true` no manifesto e o lobby (`src/ui.js`) respeitando a flag (pedido do integrador, fora do formulário) |

## Riscos (até 3)

1. **Banda das brancas:** latão polido claro pode cair para luminância média em ângulo rasante (metal reflete a sala, não a luz direta). Medir no 05; ajuste = rugosidade maior ou cor mais clara.
2. **Pretas na casa escura:** bronze quase grafite sobre a nogueira da Madeira e o mármore escuro pode perder o contorno. O reflexo metálico ajuda; medir no 08 (bloco C).
3. **"Arte de programador":** facetas procedurais e um cavalo de extrusão podem parecer rascunho ao lado do Clássico (portão estético).

## O que este set traz que o jogo ainda não tem

O primeiro set de **metal**: material, voz e partícula (só brilho, sem poeira) que nenhum set ocupa, e o primeiro perfil de movimento feito só de parâmetros.

## Diferença para o catálogo

| Eixo | Clássico | Brinquedo | Latão |
|---|---|---|---|
| Silhueta | Staunton realista | Staunton cartum | Staunton simplificado facetado (perto do Brinquedo em forma, longe em proporção) |
| Material | madeira | plástico fosco | **metal** (novo) |
| Movimento | `peso` | `elastico` | `peso-metalico` (derivado do `peso`: repete o eixo em parte) |
| Voz | madeira | plástico | **metal** (novo) |

Difere em pelo menos 2 eixos (material e voz) de cada set: passa.

Aprovado: decisão provisória do Claude, 2026-12-13 (checkpoint do 01 em modo rápido; o Tiago está ausente e pode trocar qualquer linha de `respostas.md`)
