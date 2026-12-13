# Fonte da geometria: LATÃO

**Rota A, procedural.** Protótipo: `prototipo/latao.js` (formato de `src/sets/brinquedo.js`: recebe o namespace THREE, nada construído no `import`, uma geometria mesclada por tipo e cor, cacheada). Licença: `licenca.md` (nenhum asset externo).

## Como as peças são feitas

- **Torneado com arestas vivas:** cada segmento do perfil é um `LatheGeometry` de 2 pontos e 20 segmentos, então as normais quebram em cada quina (peça usinada), em vez do torno suavizado do Brinquedo.
- **Facetas lapidadas** (sombreamento plano): bola do peão, mitra do bispo, bola da dama.
- **Extrusão com bisel:** cavalo (contorno de perfil, bisel duplo de 0,035), dentes da torre e da dama, serrilha da coroa do rei, braços da cruz.
- **Solda de vértices** na mesclagem (mesma posição e mesma normal): a `ExtrudeGeometry` não é indexada; sem a solda o rei tinha 3.750 vértices (acima da meta de 3.000), com ela 2.722, sem perder as quinas.
- **Pretas** = brancas giradas 180° em y, assadas. **2 materiais** (um por cor) com as mesmas features: 1 família de shader.

## Medições (geometria final do protótipo, medidas, nada estimado)

Medido em Node com o three.js do repo (`scratchpad/f5/latao/measure.mjs`) e conferido na bancada do navegador.

| Peça | Triângulos | Vértices | Altura | Pé | Largura máx. | Materiais | Texturas | Simetria | Pé plano |
|---|---|---|---|---|---|---|---|---|---|
| Peão | 560 | 702 | 0,744 | 0,58 | 0,58 | 1 por cor | 0 | torneado | sim (y = 0, centrado) |
| Cavalo | 684 | 984 | 0,979 | 0,62 | 0,645 | 1 por cor | 0 | espelhado em x | sim |
| Bispo | 760 | 980 | 1,005 | 0,60 | 0,60 | 1 por cor | 0 | torneado + lâmina | sim |
| Torre | 872 | 1.246 | 0,840 | 0,63 | 0,63 | 1 por cor | 0 | 6 dentes | sim |
| Dama | 1.296 | 1.943 | 1,152 | 0,65 | 0,65 | 1 por cor | 0 | 12 dentes | sim |
| Rei | 1.652 | 2.722 | 1,330 | 0,68 | 0,68 | 1 por cor | 0 | torneado + cruz | sim |
| **32 peças** | **24.120** | | | | | **2 materiais, 1 família** | **0** | | |

Contra o teto (§2 do orçamento): tudo **abaixo da meta** (peão ≤ 1.500, outras ≤ 3.000, 32 peças ≤ 60.000, vértices ≤ 3.000). Nada a simplificar. Bytes baixados: 0.

## Tempo de construção (o que decide "runtime" ou `tools/`)

Orçamento §4: ≤ 40 ms no Android de referência (provisório, **não calibrado**). Sem celular neste run; medido no PC contra o Brinquedo, que já está no jogo e é construído no boot (`src/ui.js`, `loadSet(FALLBACK_SET)`):

| Medida (Chrome headless no PC, 5 páginas novas) | Latão | Brinquedo |
|---|---|---|
| Sozinho, frio | 100 a 246 ms (1ª carga 735 ms, cache de disco frio) | 74 a 153 ms |
| Depois do Brinquedo (o caso do jogo) | **51 a 60 ms** | 67 a 156 ms (na mesma página, antes) |
| Node, quente (mínimo de 30) | 10 ms | 7,5 ms |

Leitura: no caso real do jogo o Latão custa **menos** que o Brinquedo custou na mesma página. **Decisão: procedural em tempo real** (módulo `src/sets/latao.js`), sem `.glb`. Atrito: o próprio Brinquedo mede 67 a 156 ms **no PC**, logo o "≤ 40 ms no celular" provisório já é violado pelo set de referência; o número precisa do `calibrar` antes de reprovar alguém (vai para o laudo como "não calibrado").

## Checkpoint (peças cruas)

Capturas: `capturas/pecas-cruas-latao.png` (as 6 peças nas duas cores, luz do jogo, Madeira), ao lado de `capturas/pecas-cruas-classico.png` (mesmo enquadramento) e da folha `../../02-referencias/output/latao/silhuetas.svg`.

Decisão: **aprovado — decisão provisória do Claude, 2026-12-13** (checkpoint do 03 existe nos dois modos; o Tiago está ausente). O que eu mostraria ao Tiago: as duas capturas, a tabela acima e a pergunta "o cavalo de extrusão te convence ao lado do Clássico?".

## Audit

| Check | Resultado |
|---|---|
| Licença | passa: rota A, sem asset externo (`licenca.md`) |
| Completo | passa: 6 tipos, pretas giradas 180° |
| Origem | passa: `prototipo/latao.js` |
| Medição | passa: triângulos, vértices e materiais medidos por peça |
| Entrada de IA | não se aplica |
