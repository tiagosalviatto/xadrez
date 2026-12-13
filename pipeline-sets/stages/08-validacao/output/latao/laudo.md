# Laudo: LATÃO

Run-piloto, modo rápido, parâmetros DEMO (o Tiago pode trocar qualquer linha de `../../../01-briefing/output/latao/respostas.md`). Validado em 2026-12-13 numa **cópia de trabalho** do repo (`scratchpad/f5/latao/copia/`, sem `.git`, `android/` e `spikes/`) com o set enxertado: `src/sets/latao.js`, a entrada do manifesto, 2 linhas no `registry.js` e o filtro `dev` no `ui.js`. Bancadas headless (Chrome, SwiftShader) via `scratchpad/f5/latao/benches.mjs`, `cap.mjs` e `job*.mjs`.

Decisão: aprovado com ressalvas (provisório do Claude: tempo, banda e celular **não calibrados**; sons não ouvidos; sem teste com gente)

Portão estético: pendente (Tiago). Leitura provisória do Claude: devolveria em 1 de 3 perguntas (ver G)

## A. Automático (`dev/asset-test.html` com o Latão no manifesto)

**120/120 checks**, `__assetTest.ok = true` (os 91 dos sets antigos + 29 do Latão). O aviso "falha ao carregar set de peças classico: sem conexão" no console é o teste de erro proposital (`errorStatus`).

| Teste | Check | Resultado |
|---|---|---|
| Formato do SetObj | `set_latao_shape` | id `latao`, nome `LATÃO` |
| Base e pé | `_base`, `_foot` | y = 0; pé centrado < 0,03 |
| Altura | `_height`, `_order` | `userData.height` = topo; p 0,744 < r 0,84 < n 0,979 < b 1,005 < q 1,152 < k 1,33 |
| Cavalo | `_knight` | focinho branco z = −0,002, preto +0,002: **passa por margem mínima** (a heurística média o z dos vértices a 55–70% da altura e a crina em degraus puxa para trás). Conferido nas capturas: o cavalo olha para o lado certo |
| Compartilhamento | `_shared` | 1 malha por peça, geometria e material compartilhados |
| Movimento | `_motion`, `_particles` | perfil `peso-metalico`; partículas `glint` (existem) |
| Voz | `_voice` | 8 sons |
| Sets antigos | todos os outros | verdes |

## Orçamento (medido; meta/teto/bloqueio de `_config/orcamento-tecnico.md`)

| Item | Medido | Nível |
|---|---|---|
| Triângulos, peão | 560 | meta (≤ 1.500) |
| Triângulos, outras peças | 1.652 (rei; n 684, b 760, r 872, q 1.296) | meta (≤ 3.000) |
| Triângulos, 32 peças | 24.120 (Clássico 74.712, Brinquedo 70.704) | meta (≤ 60.000) |
| Vértices por molde | 2.722 (rei) | meta (≤ 3.000) |
| Bytes baixados | 0 (procedural) | meta |
| Texturas | 0 | meta |
| Famílias de material | 1 (2 materiais `MeshStandardMaterial`, mesmas features) | meta |
| Malhas por peça / draw calls por peça | 1 / 1 | meta |
| Draw calls da cena (asset-test, com as sombras-bolha) | 66, igual ao Clássico e ao Brinquedo na mesma bancada | igual aos atuais (a bancada conta 32 bolhas; o teto de 45 da §5 não bate com a própria bancada, ver atritos) |
| Pé / largura máxima | 0,68 / 0,68 | dentro (≤ 0,76 / ≤ 0,80) |
| Rei / peão ÷ rei / rei ÷ dama | 1,33 / 0,559 / 1,155 | dentro |
| Lance / captura / xeque / mate | 488 / 745 / 460 / 1.460 ms | meta (≤ 600 / 750 / 700 / 1.600) |
| Partículas por evento | 16 | meta (≤ 64) |
| Sons | 8; land 0,135 s, capture 0,32, check 0,29, mate 1,425 | meta |
| Construção síncrona (`load()`) | PC: 51–60 ms depois do Brinquedo (o caso do jogo); Brinquedo 67–156 ms na mesma página | **não calibrado** (§4 pede ≤ 40 ms no Android; o próprio Brinquedo passa disso no PC) |
| Pré-aquecimento da unidade do set (`warmLog`, SwiftShader) | Latão 259 ms; Brinquedo 278 ms na mesma sessão (590 ms em outra); Clássico 344 ms | **não calibrado** (SwiftShader é renderização por software: só a ordem relativa vale) |
| Kit de UI | 33.038 B | meta (≤ 60 KB) |

Nada no teto, nada justificado no `budget` do manifesto.

## B. Calibração

Seção 9 do orçamento **vazia**: o `calibrar` nunca rodou (e o `setup` também não: `{{ANDROID_REFERENCIA}}`, `{{APROVADOR}}`, `{{LIMITE_GLB_KB}}`, `{{LICENCAS_ACEITAS}}` continuam no workspace). Tempos e banda saem "não calibrado". Pedido ao Tiago: `setup` e depois `calibrar` (bloco pronto em `_config/calibracao-celular.md`).

De graça para o `calibrar` (parte B, PC): luminância mediana na captura padrão, Madeira / Mármore: **Clássico** brancas 0,650 / 0,654, pretas 0,014 / 0,014; **Brinquedo** brancas 0,718 / 0,700, pretas 0,069 / 0,070. Casas escuras 0,153 / 0,162, claras 0,702 / 0,775.

## C. Leitura e sets mistos

Capturas 393 × 852 (`capturas/`, cor e `capturas/cinza/`): 01 Madeira, 02 Mármore, 03 vista das pretas, 04 close rei + cavalo (e 04b misto com o Clássico), 05a–d as 4 mistas; montagens `capturas/mistas-4.png` e `capturas/mistas-4-cinza.png`.

**Banda de luminância** (mediana dos pixels de peça, máscara por diferença com o tabuleiro vazio):

| Brancas × pretas | Madeira: brancas / pretas | Mármore: brancas / pretas | Razão (brancas ÷ pretas) |
|---|---|---|---|
| Latão × Clássico | 0,485 / 0,014 | 0,489 / 0,014 | 35 |
| Clássico × Latão | 0,650 / 0,023 | 0,654 / 0,024 | 28 |
| Latão × Brinquedo | 0,485 / 0,069 | 0,489 / 0,070 | 7,0 (o par mais apertado) |
| Brinquedo × Latão | 0,718 / 0,023 | 0,700 / 0,024 | 31 |
| Latão × Latão | 0,485 / 0,023 | 0,489 / 0,024 | 21 |

Todas as brancas ≥ 0,45 e todas as pretas ≤ 0,12 (banda provisória): **passa**. O Latão é o set de brancas mais escuras do jogo (0,485 contra 0,65 e 0,72): é o lado que encosta na banda, com 8% de folga.

| Teste | Resultado |
|---|---|
| Silhueta (42 px, cinza) | passa: IoU máximo entre tipos 0,817 (Brinquedo 0,860) |
| Lado (4 mistas) | passa pela banda; nas 4 montagens as brancas leem claras e as pretas escuras |
| Tipo misturado | rei do Latão 1,33 × dama do Clássico 1,29 é o par mais próximo entre sets (razão 1,03, menor que a de dentro de cada set); a cruz separa. Dama do Latão 1,152 × rei do Brinquedo 1,315: ok. Leitura humana não testada |
| Casa escura | passa: contraste das pretas com a casa escura 2,8:1 (Madeira) e 2,9:1 (Mármore), entre o Clássico (3,2) e o Brinquedo (1,7) |
| Cavalo (close) | passa visualmente: perfil lido nos dois lados |
| Teste com gente | **não feito** (sem pessoa disponível neste run) |

## D. Toque e movimento (`dev/view-test.html`)

| Teste | Resultado |
|---|---|
| Toque | `view3d.pickCheck()` com o Latão aplicado (sozinho e misto com o Clássico): **0 erros em 1.792** pontos. Atenção: o `?pickcheck` da bancada roda no boot com o Brinquedo e ignora `?sets`; e o teste é de plano (casas), independente da geometria do set: "peça alta rouba toque" não é medido por ele |
| Cenários | `?cenarios&sets=latao,classico` **49/49**; `?cenarios&sets=brinquedo,latao` **49/49** (Latão sozinho, misto nas duas cores, lance, cavalo, captura, roque, en passant, promoção, xeque, mate, pulos no meio, contexto perdido, cerimônia, reduzido ao vivo, velocidade 0,5, memória) |
| Regressão | `?cenarios` padrão 49/49, `?auto` 19/19 |
| Reduzido | coberto pelo cenário "F4 movimento reduzido · ao vivo" nas combinações com o Latão |
| RÁPIDA | coberto por "F4 velocidade 0,5" |
| Som no instante | não ouvido (headless) |

## E. Celular

**Não testado.** Nenhum aparelho neste run. Pendências para os passos do Tiago (`docs/PASSOS-TIAGO.md` pelo integrador): construção do `load()` e pré-aquecimento no Poco, fps em 10 lances com captura, áudio no iPhone.

## F. Kit de UI (`kit/kit.md`)

Completo (12 miniaturas, vitrine, silhuetas, 3 cores, pose, som-assinatura), 33.038 B. Leitura a 22 px sobre o fundo escuro do app **só com halo de CSS** (as pretas somem sem ele; o mesmo vale para o Clássico).

## O que os checkpoints pulados (02, 05, 06, 07) teriam mostrado

| Estágio | Onde está | Decisão provisória do Claude |
|---|---|---|
| 02 | `../../02-referencias/output/latao/` (moodboard, folha, 42 px) | cavalo A (crina em degraus) |
| 05 | `../../05-materiais-paleta/output/latao/` | metal puro reprovou na banda (0,196); ficou meio metal (0,485). **É a decisão estética mais importante do run** |
| 06 | `../../06-movimento/output/latao/movimento.md` | `peso-metalico` só de parâmetros |
| 07 | `../../07-som/output/latao/bancada-som.html` | voz metálica; **ninguém ouviu** |

## G. Portão estético (`estetico/`)

Pranchas: `estetico/prancha-1-tabuleiro.png` (posição inicial, Madeira, Latão à esquerda, Clássico à direita), `estetico/prancha-2-close.png` (rei e cavalo), `estetico/prancha-3-kit.png` (kits e vitrines; o kit do Clássico foi gerado aqui só como régua, em `estetico/ref-classico-kit/`, não é o `só kit classico`).

As 3 respostas são do Tiago. Leitura provisória do Claude, para ele confirmar ou derrubar:

```
Portão estético: pendente (Tiago)
  nível do Clássico: não (provisório), "o cavalo de extrusão com faces planas e o latão a meio metal parecem peça de jogo de tabuleiro barato ao lado do mármore esculpido" -> 03 (cavalo) e 05 (material)
  mesmo jogo: sim (provisório): mesma luz, mesmo tamanho, a mistura não destoa
  vontade de escolher: sim (provisório): é o único metal do catálogo
  por: Claude, 2026-12-13 (não vale como aprovação)
```

Por isso o 09 integra o set **só em `?dev`** (o jogador comum não vê): dá para o Tiago julgar o set no jogo de verdade antes de responder o portão.

## Audit

| Check | Resultado |
|---|---|
| Automático | passa: 120/120 com o Latão no registry |
| Orçamento | passa: nada no teto ou no bloqueio; tempo e banda "não calibrado" |
| Mistura | banda passa nas 4; leitura por gente de fora **não feita** |
| Celular | **não feito** |
| Kit | passa, com a ressalva do halo |
| Portão estético | **pendente** (respostas do Tiago) |
| Capturas | passa: 01 a 05, cinza, pranchas do portão |
