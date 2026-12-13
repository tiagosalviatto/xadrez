# Vozes de som

Resumo de `src/audio.js`. O código vence se divergir.

## Os 8 sons de um set

| Nome | Quando toca | Caráter esperado |
|---|---|---|
| `land` | peça pousa | curto, define o material do set |
| `capture` | captura | mais forte que `land` |
| `check` | xeque | alerta, sem ser alarme |
| `mate` | xeque-mate | o mais longo e dramático |
| `turn` | sua vez | discreto, quase um clique |
| `assemble` | cada peça na cerimônia de conexão (limitado a 1 a cada 70 ms) | leve, porque repete muito |
| `ready` | o outro jogador ficou PRONTO | positivo, curto |
| `ui` | toque em botão | o mais discreto de todos |

## Motor

ZzFX (`src/vendor/zzfx.js`). Cada som é renderizado uma vez por set em `AudioBuffer` (2 variantes com a aleatoriedade do próprio ZzFX) e reaproveitado. Nenhum `AudioContext` existe antes do primeiro toque. Volume mestre 0,7.

## Ordem dos 21 parâmetros

volume, randomness, frequency, attack, sustain, release, shape (0 seno, 1 triângulo, 2 serra, 3 tan, 4 ruído, 5 quadrada), shapeCurve, slide, deltaSlide, pitchJump, pitchJumpTime, repeatTime, noise, modulation, bitCrush, delay, sustainVolume, decay, tremolo, filter (< 0 passa-baixa em Hz, > 0 passa-alta).

## Vozes atuais (identidade a não repetir)

- `classico`: madeira no feltro. Batidas graves e secas com passa-baixa, sino escuro no mate.
- `brinquedo`: plástico. Agudo, "boing" (pitch deslizando com modulação), captura "puf" de ruído, mate "uá-uá" de desenho.

Os vetores exatos ficam no código (`VOICES` em `src/audio.js`); não copiar para cá.

## Hoje a voz é chave pelo id do set

`VOICES[setId]`, com Clássico como padrão. Set novo = nova chave em `VOICES` no estágio 09.

## Som-assinatura (kit de UI)

Um nono som, fora dos 8: o "cartão de visita" do set, para a prateleira de sets e a tela VS (`shared/kit-ui.md`). Um vetor ZzFX de até 0,8 s, feito a partir do `land` (mesmo material) com um gesto próprio do set: o "toc" pesado do Clássico, o "boing" do Brinquedo. Quando os dois jogadores escolhem o mesmo set, a UI pode tocar uma variação "espelho" (o mesmo vetor com `pitchJump` invertido); isso é decisão da tarefa de UI.

Ele **não** entra em `VOICES` agora: `src/audio.js` tira a lista de nomes do Clássico (`NAMES = Object.keys(VOICES.classico)`), então um nome que só o set novo tem nunca seria renderizado nem tocado. O estágio 07 o grava como export separado no `voz.js` (`export const ASSINATURA = [...]`) e no `kit.md`. A tarefa de UI decide como tocá-lo e gera o dos sets atuais com `só kit`.