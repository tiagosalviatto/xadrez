# Contrato de movimento

Resumo de `src/view/motion.js` (estado 0.5-f4b) e do que um set pode pedir sem escrever código. O código vence se divergir; quem mudar o código atualiza este arquivo.

## 1. Como um perfil funciona

O SetObj declara `motion: 'peso' | 'elastico'` (qualquer outro valor vira `peso`, por `profileOf` em `motion.js`). Um perfil é um objeto com uma função por evento. Ele não anima nada direto: empurra trilhas na linha do tempo do `view3d` (`C.push`, `C.ev`, `C.burst`, `C.tint`, `C.disc`, `C.remove`, `C.pose`). Por isso pular animação, velocidade RÁPIDA e fila funcionam igual para todos os perfis, e um perfil novo tem de seguir o mesmo formato.

Sets mistos: cada peça anima no estilo do **seu** set. Numa captura, o atacante faz o `move` do perfil dele e a vítima faz o `capture` do perfil dela.

## 2. Eventos

| Evento | Função do perfil | Som (evento `C.ev`) | `peso` (Clássico) | `elastico` (Brinquedo) | Movimento reduzido | Orçamento (seção 7) |
|---|---|---|---|---|---|---|
| Lance | `move` | `lift`, `land` | arco baixo, inclina ~4° para o lado do lance, pouso com mola firme (470 a 550 ms) | agacha, salto alto, estica no ar, overshoot no pouso | deslize curto | ≤ 600 ms |
| Captura | `capture` (na vítima) | `capture` | a vítima tomba de lado e esmaece; `glint` no impacto, `dust` no chão (470 ms) | o atacante pisa, a vítima vira "puf" de `confetti` | esmaece parada | ≤ 750 ms |
| Xeque (**tremor**) | `check` | `check` | o rei balança 3,2° com brilho vermelho na base (640 ms) | o rei pula e treme | só o brilho, parado | ≤ 700 ms |
| Mate (**tombo**) | `mate` | `mate` | último balanço, tomba devagar 90° e quica 5°; `dust` no chão (1.460 ms) | o rei gira e cai de lado com `confetti` | o rei aparece deitado, com brilho | ≤ 1.600 ms |
| Montagem (cerimônia) | `assemble` | `assemble` (e `assembled` no fim) | cai de 2,4 casas com pouso firme e `dust` | cai de 2,6 casas esticando e quica uma vez | decidido pelo `view3d`, não pelo perfil | cabe nos 2.200 ms da cerimônia |
| Promoção | `promote` | (os do lance) | o peão brilha dourado e some, `glint`, a peça nova surge com overshoot 0,06 | igual, com overshoot 0,2 | troca seca | como o lance |
| **Pose de VS** | (não existe) | (não existe) | proposta: o rei gira devagar | proposta: o cavalo pula | pose parada | ≤ 1.200 ms |
| **Reação** | (não existe) | (não existe) | proposta: aceno curto da peça tocada | proposta: pulinho | nada | ≤ 1.200 ms, no máximo 1 a cada ~3 s |

Nos dois perfis o cavalo sempre pula (arco mais alto). A pose de VS e a reação só existirão quando a tela VS e as reações forem construídas (tarefa de UI, fora deste pipeline). Até lá o estágio 06 entrega a **especificação** delas e a **pose da mascote** (seção 4), que já serve para a vitrine do kit de UI.

## 3. O que é parâmetro e o que é código

| Quer mudar | Hoje (0.5-f4b) | Depois do `motion.js` parametrizado (**criado na F5**) |
|---|---|---|
| Escolher `peso` ou `elastico` | parâmetro: `motion` do SetObj | igual |
| Cores do confete | parâmetro: `accentOf(type)` do SetObj | igual |
| Altura do arco do lance | código (constante `H` dentro de cada perfil, vale para todos os sets do perfil) | parâmetro, de ×0,7 a ×1,4 |
| Inclinação no lance | código (`LEAN`) | parâmetro, de 0° a 8° |
| Duração do lance e da captura | código (`FLY`, `FALL`, `FADE`) | parâmetro, de ×0,8 a ×1,2, sem passar do orçamento |
| Amplitude do tremor do xeque | código (3,2° no `peso`) | parâmetro, de 0° a 6° |
| Tombo do mate: duração, quique | código (`RISE`, `FALL`, `BOUNCE`, 5° de quique) | parâmetro: duração ×0,8 a ×1,2, quique de 0° a 10° |
| Partícula de cada evento | código (`glint`, `dust`, `pop`, `confetti` escolhidos dentro do perfil) | parâmetro: qualquer tipo que já existe em `KINDS` de `src/view/fx.js` |
| Pose da mascote (kit de UI) | parâmetro: transformação parada da peça (seção 4), não passa pelo `motion.js` | igual |
| Partícula nova (faísca, pétala) | código: novo tipo em `KINDS` de `src/view/fx.js`, entra no pré-aquecimento | igual |
| Coreografia nova (outro verbo: "desliza", "desintegra", "teleporta") | código: perfil novo em `motion.js`, com caminho reduzido e teste em `dev/view-test.html?cenarios` | igual |
| Cor do brilho do xeque e do mate | código (o `tint` `red` é compartilhado pela cena) | igual |
| Pose de VS e reação animadas | não existe | código, junto com a tela que as usa |

Os nomes e faixas da coluna da direita são a proposta para a refatoração. Se a F5 escolher outros nomes ou faixas, este arquivo é atualizado e o formulário (P8) também.

Regra: um ajuste que leva o evento para fora do orçamento da seção 7 de `_config/orcamento-tecnico.md` não é parâmetro, é perfil novo.

## 4. Pose da mascote

A peça-mascote é a que representa o set na vitrine (prateleira de sets, tela VS, convite). A pose é uma transformação **parada** aplicada no `body` da peça, sem passar pela linha do tempo:

| Campo | Faixa | Exemplo `peso` | Exemplo `elastico` |
|---|---|---|---|
| Peça | `p n b r q k` | `k` | `n` |
| Altura do pé acima do chão (casas) | 0 a 0,6 | 0 | 0,45 (ápice do pulo) |
| Inclinação (graus) e direção | 0° a 12°, para frente, trás ou lado | 4° para frente | 8° para trás |
| Squash (escala vertical) | 0,85 a 1,15 | 1 | 1,08 (esticado no ar) |
| Giro em y (graus) | qualquer | 20° | 60° (o três-quartos do jogo) |

Tudo parâmetro: o estágio 06 escreve a pose, o estágio 08 renderiza a vitrine com ela (`shared/kit-ui.md`).

## 5. Eventos que puxam som

`lift`, `land`, `capture`, `check`, `mate`, `assemble`, `assembled`. A UI toca o som do set da peça no instante do evento (ver `shared/vozes-som.md`).
