# Movimento: LATÃO

checkpoint pulado (modo rápido). O que ele teria mostrado: o perfil e os números abaixo, a pose da mascote (a vitrine sai no 08) e a pergunta "o pouso seco com ressonância combina com o latão?"; reaparece no laudo do 08.

## Perfil: `peso-metalico` (novo, **só parâmetros**: não exige código)

Base `peso` (o material é pesado). Diferenças, todas dados do manifesto (`motion` + `particles`), resolvidas por `src/view/motion.js` (`resolveMotion`):

| Pedido (P9) | Parâmetro | `peso` | `peso-metalico` | Tipo |
|---|---|---|---|---|
| pouso mais seco | `tune.duracao` (multiplica voo, subida, assentamento e captura) | 1 | 0,92 | parâmetro (F5, faixa 0,8–1,2) |
| pouso mais seco | `move.spring` [meias-oscilações, decaimento] | [2,5; 5] | [1,5; 7]: um só repique, morre rápido | parâmetro (número cru do estilo `arco`) |
| pouso mais seco | `move.squash` / `move.bulge` | 0,05 / 0,025 | 0,02 / 0,01: metal não amassa | parâmetro (número cru) |
| pouso mais seco | `move.settleMs` | 150 | 130 (× 0,92 = 120) | parâmetro (número cru) |
| leve ressonância | `move.wobbleDeg` / `wobbleFreq` / `wobbleDecay` | 1,0° / 7 / 6 | 1,4° / 14 / 3,5: vibração fina, mais rápida e mais longa no topo | parâmetro (número cru) |
| xeque com tremor curto | `check.ms` / `swayDeg` / `swayCycles` | 640 / 3,2° / 3 | 460 / 2,6° / 6 | parâmetro (número cru; `tune.tremor` só mexe no ângulo) |
| mate com tombo | estilo `tomba` (o do `peso`), `mate.bounceDeg` | 5° | 7°: o metal quica um pouco mais | parâmetro (número cru; = `tune.quique` 7) |

Atrito: a seção 3 de `shared/perfis-movimento.md` só prevê 6 botões (`tune`). "Seco" e "ressonância" não cabem neles: precisei dos números crus do estilo (`move.spring`, `wobble*`), que o `motion.js` aceita (`{<evento>: {...}}`) mas o contrato não documenta. Sem isso o pedido viraria "perfil novo = código", o que não é verdade desde a F5.

## Partículas (só `glint`, existe em `KINDS` de `src/view/fx.js`)

| Evento | Partícula | Quantidade |
|---|---|---|
| Pouso | `glint` | 4 (8 se for captura) |
| Captura (impacto na vítima) | `glint` | 10 |
| Captura (chão) | nenhuma (`captureGround: null`: o `peso` põe `dust`) | |
| Mate | `glint` | 16 |
| Montagem | `glint` | 2 por peça (64 na cerimônia inteira) |
| Promoção | `glint` | 14 (igual ao `peso`) |

Maior rajada: 16 (orçamento ≤ 64). Sem confete: `accentOf` não se aplica.

## Durações (medidas com `measureProfile`, velocidade normal)

| Evento | `peso` | `peso-metalico` | Orçamento (meta / bloqueio) |
|---|---|---|---|
| Lance | 550 | **488** | ≤ 600 / > 900 |
| Lance com captura (até a vítima sumir) | 810 | **745** | ≤ 750 / > 1.000 |
| Xeque (tremor) | 640 | **460** | ≤ 700 / > 1.000 |
| Mate (tombo até a pose final) | 1.460 | **1.460** | ≤ 1.600 / > 2.200 |
| Montagem (uma peça) | 450 | 450 | cabe nos 2.200 ms |
| Promoção | 370 | 370 | como o lance |

Tudo na meta. A captura passa com 5 ms de folga: um `tune.duracao` acima de 0,92 a tira da meta.

## Eventos e caminho reduzido

| Evento | O que se vê | Reduzido (vem do estilo, sem código novo) |
|---|---|---|
| Lance | arco baixo, inclina ~4° para o lado do lance, pousa seco com um repique e uma vibração fina no topo; brilho curto no pouso | deslize de 150 ms |
| Captura | a vítima tomba de lado e esmaece; brilho no impacto, sem poeira | esmaece parada |
| Xeque | o rei treme rápido (6 meias-oscilações de 2,6°) com o brilho vermelho na base | só o brilho, parado |
| Mate | último balanço, tomba 90° devagar e quica 7°; brilho no chão | o rei aparece deitado, com brilho |
| Montagem | cai de 2,4 casas, pouso firme quase sem amassar, brilho mínimo | decidido pelo `view3d` |
| Promoção | o peão brilha dourado e some, `glint`, a peça nova surge com overshoot 0,06 | troca seca |

Cavalo: pula (arco mais alto), como nos dois perfis. Sets mistos: cada peça anima no estilo do seu set (contrato).

## Pose da mascote (kit de UI)

| Campo | Valor |
|---|---|
| Peça | `k` (rei, padrão do `peso`) |
| Altura do pé | 0 |
| Inclinação | 4° para frente |
| Squash | 1 (metal não estica) |
| Giro em y | 20° |

## Pose de VS e reação (guardadas para a tarefa de UI)

| Campo | Pose de VS | Reação |
|---|---|---|
| O que acontece | o rei dá meia volta devagar e para de frente, com um brilho que corre pelas quinas | a peça tocada dá um toque seco no tabuleiro (sobe 0,05 e pousa) com a vibração fina do pouso |
| Gatilho | o jogador toca no próprio rei na tela VS | toque longo numa peça própria, no máximo 1 a cada ~3 s |
| Duração | ~1.000 ms | ~400 ms |
| Som | som-assinatura do kit | `land` do set |
| Reduzido | pose parada | nada |
| O outro vê? | sim (exige mensagem de rede: decisão da UI, não deste pipeline) | idem |

## Manifesto (o que o 09 copia)

```js
motion: {
  base: 'peso', id: 'peso-metalico',
  tune: { duracao: 0.92 },
  move: { settleMs: 130, spring: [1.5, 7], squash: 0.02, bulge: 0.01, captureAmp: 1.3,
          wobbleDeg: 1.4, wobbleDecay: 3.5, wobbleFreq: 14,
          fx: { kind: 'glint', y: 0.08, n: 4, nCapture: 8 } },
  capture: { impact: { kind: 'glint', y: 0.35, n: 10 } },
  check: { ms: 460, swayDeg: 2.6, swayCycles: 6 },
  mate: { bounceDeg: 7, fx: { kind: 'glint', y: 0.1, n: 16, reach: 0.6 } },
  assemble: { squash: 0.03, bulge: 0.015, fx: { kind: 'glint', y: 0.05, n: 2 } },
},
particles: { move: 'glint', capture: 'glint', captureGround: null, mate: 'glint', assemble: 'glint' },
```

## Audit

| Check | Resultado |
|---|---|
| Eventos | passa: lance, captura, xeque, mate, montagem, promoção; VS e reação descritas |
| Parâmetro ou código | passa: tudo parâmetro (F5); nenhum código novo |
| Reduzido | passa: os estilos `arco`, `tomba`, `balanca`, `cai`, `brilho` já têm caminho reduzido |
| Durações | passa: tudo na meta |
| Mascote | passa: rei, 5 campos dentro das faixas |
| Escopo | nenhum perfil ou partícula nova de código; o `?cenarios` com o set roda no 08 |
