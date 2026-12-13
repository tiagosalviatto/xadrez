# Ativos para os mockups de design (F5)

Material para montar mockups com cara do próprio jogo, sem depender de imagens de terceiros:
renders das nossas peças e tabuleiros, silhuetas próprias, fontes OFL auto-hospedadas e os sons
do jogo. **Nada aqui é usado pelo jogo**: é material de trabalho do design. Total da pasta:
cerca de 2,9 MB.

Gerado em 2026-12-13 a partir do jogo em `0.5-f4b` (mesmo código, mesma luz, mesmos materiais).
As bancadas que geram tudo ficaram fora do repositório (scratchpad da sessão F5b: `tools/produce.mjs`,
`tools/sil.mjs`, `tools/fonts.py`, `bench/render.html`).

## 1. Renders (`renders/`)

PNG com fundo **transparente**, renderizados pela vista 3D do próprio jogo (`src/bridge.js` →
`ns.view3d`, `ns.sets`, `ns.boards`) em Chrome headless, DPR 2, com o contexto WebGL criado com
`alpha: true` e o fundo da cena removido. Câmera própria da bancada, ajustada ao tamanho real do
tabuleiro e das peças; depois recortados no limite do alfa, com 12 px de margem. Comprimidos em
PNG de paleta (256 cores com dither; o `tabuleiro-marmore-cima` precisou de 128 cores para caber
em 300 KB). Nenhum toca a borda e nenhum tem fundo.

Vistas: **padrao** = câmera PADRÃO do jogo (elevação 39°, do lado das brancas); **cima** = DE CIMA
(85°); **3q** = três quartos (elevação 30 a 32°, azimute -35°, vindo da esquerda das brancas).

| Arquivo | Px | KB | Uso sugerido |
|---|---|---|---|
| `tabuleiro-madeira-3q.png` | 964×587 | 132 | fundo de MENU ou LOBBY, tabuleiro vazio em perspectiva |
| `tabuleiro-madeira-padrao.png` | 964×518 | 109 | tela de jogo vazia, cerimônia antes das peças |
| `tabuleiro-madeira-cima.png` | 964×940 | 243 | escolha de tabuleiro, miniatura, vista DE CIMA |
| `tabuleiro-marmore-3q.png` | 956×576 | 172 | idem, Mármore |
| `tabuleiro-marmore-padrao.png` | 956×514 | 207 | idem, Mármore |
| `tabuleiro-marmore-cima.png` | 962×939 | 130 | idem, Mármore (128 cores) |
| `inicial-classico-marmore-padrao.png` | 904×549 | 206 | posição inicial, Clássico no Mármore, como o jogador vê |
| `inicial-classico-marmore-3q.png` | 927×553 | 154 | posição inicial em perspectiva (capa, MENU) |
| `inicial-brinquedo-madeira-padrao.png` | 910×565 | 109 | posição inicial, Brinquedo na Madeira |
| `inicial-brinquedo-madeira-3q.png` | 933×575 | 103 | idem em perspectiva |
| `peca-classico-rei-branco.png` | 512×512 | 30 | rei Clássico isolado, 3/4 (cartão de jogador, FIM, SALA) |
| `peca-classico-rei-preto.png` | 512×512 | 28 | idem, preto |
| `peca-classico-cavalo-branco.png` | 512×512 | 48 | cavalo Clássico isolado, 3/4 (ícone, splash) |
| `peca-classico-cavalo-preto.png` | 512×512 | 45 | idem, preto |
| `peca-brinquedo-rei-branco.png` | 512×512 | 15 | rei Brinquedo isolado |
| `peca-brinquedo-rei-preto.png` | 512×512 | 16 | idem, preto |
| `peca-brinquedo-cavalo-branco.png` | 512×512 | 24 | cavalo Brinquedo isolado |
| `peca-brinquedo-cavalo-preto.png` | 512×512 | 28 | idem, preto |
| `meio-jogo-misto-madeira-padrao.png` | 908×565 | 114 | partida em andamento com **sets mistos** (brancas Clássico, pretas Brinquedo), último lance a8→d8 marcado |
| `meio-jogo-misto-marmore-3q.png` | 927×562 | 133 | a mesma posição, invertida (brancas Brinquedo, pretas Clássico), em 3/4 |
| `xeque-brinquedo-madeira.png` | 896×561 | 103 | **xeque**: rei preto no ápice do pulo, com o brilho vermelho (vista das pretas), após 1.e4 e5 2.Cf3 d6 3.Bb5+ |
| `mate-classico-marmore.png` | 996×595 | 175 | **mate**: rei branco Clássico **tombado** (mate do louco, 1.f3 e5 2.g4 Dh4#), 60 ms após a queda |
| `mate-brinquedo-misto-madeira.png` | 982×599 | 118 | **mate** do Brinquedo: rei caído de lado com confete; dama preta Clássico |

Os quadros de xeque e mate são instantes exatos da animação do jogo (`_debug.clock` congela o
tempo; a bancada avança de 16 em 16 ms para as partículas andarem). As peças isoladas usam a
mesma luz do jogo (`LIGHT` de `src/view/scene.js`), sem sombra: ponha a sombra no mockup.

Licença: o modelo do Clássico e do Mármore é o Poly Haven "Chess Set" (Riley Queen), **CC0 1.0**;
Brinquedo e Madeira são procedurais, feitos para este projeto. Os renders podem ser usados
livremente nos mockups e no material do jogo.

## 2. Silhuetas SVG (`pecas.svg`, `pecas-brinquedo.svg`)

**`pecas.svg`**: as 6 peças do set **Clássico** como `<symbol>`, ids `rei`, `dama`, `torre`,
`bispo`, `cavalo`, `peao`. Cada uma é **1 `path`**, `viewBox="0 0 100 100"`, sem `fill` próprio
(herda `fill` / `currentColor`). Mesma escala para todas, como num set de verdade: rei com 90 de
altura, base de todas em y = 94, centradas em x = 50. O cavalo olha para a esquerda.

Traçadas da **nossa geometria**, não desenhadas à mão nem copiadas: silhueta preta em vista
lateral ortográfica (1024 px) → linha de contorno (marching squares no meio do antisserrilhado)
→ simplificação (Ramer-Douglas-Peucker, 0,12 unidade) → curvas quadráticas, com cantos vivos
onde o contorno vira mais de 40°. A torre foi girada 12° para as ameias aparecerem (3 merlões).
De 929 a 2.038 bytes por peça, 10 KB no arquivo.

**`pecas-brinquedo.svg`** (extra): as 6 do Brinquedo, ids `brinquedo-rei` etc., mesma convenção.
Servem à direção "Caixa de brinquedos". O cavalo do Brinquedo fica menos legível em silhueta
do que o do Clássico.

Uso: copie os `<symbol>` para dentro do HTML (o `<use href="arquivo.svg#id">` externo não funciona
em `file://`) e desenhe com `<svg width="48" height="48"><use href="#cavalo"/></svg>`.
Licença: derivadas do modelo CC0 e de código próprio; uso livre.

## 3. Fontes candidatas (`fonts/`)

Baixadas do repositório oficial do Google Fonts (`github.com/google/fonts`, pasta `ofl/`), em
2026-12-13. Todas **SIL Open Font License 1.1**, sem "Reserved Font Name" (conferido no
cabeçalho de cada `OFL.txt`, guardado ao lado da fonte). As variáveis viraram **instâncias
estáticas** (fontTools 4.60.1, `varLib.instancer`), depois subset **latin + latin-ext** (as faixas
do Google Fonts; os acentos do PT-BR estão no latin) e woff2, sem hinting, com as features
`kern liga calt ccmp locl mark mkmk case tnum lnum pnum frac`. Nenhuma passa de 40 KB; total
251 KB. Nada de Inter. **Folha de teste:** `fonts/folha-teste.html` (abre offline) e
`fonts/folha-teste.png` (2312×2376, 93 KB).

| Direção | Arquivo | KB | Papel | Números tabulares |
|---|---|---|---|---|
| Mesa de clube | `fraunces/Fraunces-600.woff2` (opsz 72, SOFT 0, WONK 0) | 26,3 | display serifada | **não**: sem `tnum` e algarismos proporcionais |
| | `fraunces/Fraunces-400.woff2` (opsz 36) | 26,2 | serifada de apoio | **não** |
| | `youngserif/YoungSerif-400.woff2` | 21,6 | display alternativa | sim (`tnum`; usar também `lnum`, o padrão é algarismo de texto) |
| | `hankengrotesk/HankenGrotesk-400.woff2` | 15,7 | texto | sim (algarismos já de largura fixa) |
| | `hankengrotesk/HankenGrotesk-600.woff2` | 16,0 | texto forte | sim (idem) |
| Caixa de brinquedos | `baloo2/Baloo2-700.woff2` | 30,7 | display arredondada | sim (`tnum`) |
| | `fredoka/Fredoka-600.woff2` (wdth 100) | 16,5 | display alternativa | **não** |
| | `nunito/Nunito-400.woff2` | 22,9 | texto arredondado | sim (algarismos já de largura fixa) |
| | `nunito/Nunito-700.woff2` | 22,7 | texto forte | sim (idem) |
| Palco | `bricolagegrotesque/BricolageGrotesque-800-Condensed.woff2` (wdth 75, opsz 96) | 25,9 | display condensada | sim (`tnum`) |
| | `figtree/Figtree-400.woff2` | 13,0 | sans pequena | sim (`tnum`) |
| | `figtree/Figtree-600.woff2` | 13,1 | sans pequena forte | sim (`tnum`) |

Consequência prática: **placar e contagens** ("7–5", "+3") não podem ficar em Fraunces nem em
Fredoka sem pular de largura quando o número muda. Use a sans da dupla (Hanken, Nunito,
Figtree) ou a alternativa com `tnum` (Young Serif, Baloo 2, Bricolage) com
`font-variant-numeric: tabular-nums` (e `lining-nums` na Young Serif).

```css
@font-face { font-family: 'Fraunces'; src: url('fonts/fraunces/Fraunces-600.woff2') format('woff2'); font-weight: 600; font-display: swap; }
```

Fontes dos arquivos (repositório do projeto de cada família, segundo o `METADATA.pb`):
Fraunces github.com/undercasetype/Fraunces · Young Serif github.com/googlefonts/YoungSerif ·
Hanken Grotesk github.com/googlefonts/hanken-grotesk · Baloo 2 github.com/EkType/Baloo2 ·
Fredoka github.com/googlefonts/Fredoka-One · Nunito github.com/googlefonts/nunito ·
Bricolage Grotesque github.com/googlefonts/bricolage · Figtree github.com/googlefonts/figtree.
Se uma delas for para o jogo, o `OFL.txt` vai junto e a família entra no `CREDITS.md` e no
`creditos.html`.

## 4. Sons (`zzfx.js`)

`zzfx.js` é a cópia **idêntica** de `src/vendor/zzfx.js` (ZzFX 1.4.0 Micro Edition, Frank Force,
**MIT**, adaptada no axis-invaders: `zzfxBuffer(ctx, ...params)` devolve um `AudioBuffer` em vez
de tocar). O cabeçalho foi mantido; o texto MIT completo está no `CREDITS.md` da raiz.

Para tocar num mockup (só depois de um toque do usuário, regra dos navegadores):

```js
const ctx = new AudioContext();
function tocar(params) {
  const s = ctx.createBufferSource();
  s.buffer = zzfxBuffer(ctx, ...params);
  const g = ctx.createGain(); g.gain.value = 0.7;   // MASTER do jogo
  s.connect(g).connect(ctx.destination);
  s.start();
}
document.body.addEventListener('click', () => tocar(SONS.classico.land));
```

Parâmetros na ordem do ZzFX: volume, aleatoriedade, frequência, ataque, sustentação, release,
forma (0 seno, 1 triângulo, 2 dente de serra, 3 tan, 4 ruído, 5 quadrada), curva, slide,
deltaSlide, pitchJump, pitchJumpTime, repeatTime, ruído, modulação, bitCrush, delay,
sustainVolume, decay, tremolo, filtro (<0 passa-baixa Hz, >0 passa-alta Hz).
Copiados de `src/audio.js` (`VOICES`, F3); se o jogo mudar, confira lá.

```js
const SONS = {
  // Clássico: madeira no feltro, batidas curtas e graves; sino escuro no mate.
  classico: {
    land:     [1.6, .05, 150, 0, .005, .07, 1, 1.8, -6, 0, 0, 0, 0, .3, 0, 0, 0, .6, .015, 0, -1400],
    capture:  [1.8, .05, 120, 0, .03, .14, 1, 2, -10, 0, 0, 0, .07, .4, 0, 0, 0, .55, .02, 0, -1200],
    check:    [1.5, 0, 220, 0, .12, .1, 1, 1.5, 0, 0, 0, 0, .11, .2, 0, 0, 0, .7, .01, 0, -1800],
    mate:     [1.4, 0, 82, .01, .35, .9, 0, 1, -.5, 0, 0, 0, 0, 0, 0, 0, .12, .5, .1, 0, -600],
    turn:     [.45, 0, 600, 0, 0, .04, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, .01, 0, -2500],
    assemble: [.7, 0, 196, .01, .12, .35, 1, 1, 0, 0, 98, .08, .1, 0, 0, 0, .05, .7, .04],
    ready:    [.7, 0, 392, .005, .05, .25, 0, 1, 0, 0, 196, .07, 0, 0, 0, 0, 0, .6, .03],
    ui:       [.4, 0, 300, 0, 0, .025, 1, 1, 0, 0, 0, 0, 0, .5, 0, 0, 0, 1, .005, 0, -2000],
  },
  // Brinquedo: plástico, agudo, "boing"; captura é um "puf"; mate é um "uá-uá" de desenho.
  brinquedo: {
    land:     [1, .05, 420, 0, .03, .14, 0, 1, 18, 0, 0, 0, 0, 0, 12, 0, 0, .7, .02],
    capture:  [1.2, .2, 900, 0, .02, .18, 4, 1, -20, 0, 0, 0, 0, 1, 0, 0, 0, .6, .03, 0, 600],
    check:    [1, 0, 520, 0, .1, .1, 0, 1, 20, 0, 0, 0, .09, 0, 10, 0, 0, .7, .02],
    mate:     [1, 0, 700, .02, .45, .5, 1, 1, -12, 0, 0, 0, .16, 0, 0, 0, 0, .6, .1, .35, -2500],
    turn:     [.5, 0, 900, 0, 0, .05, 0, 1, 40, 0, 0, 0, 0, 0, 0, 0, 0, 1, .01],
    assemble: [.8, 0, 523, 0, .1, .3, 0, 1, 0, 0, 262, .06, .08, 0, 0, 0, 0, .7, .03],
    ready:    [.7, 0, 784, 0, .04, .2, 0, 1, 0, 0, 392, .06, 0, 0, 0, 0, 0, .6, .02],
    ui:       [.4, 0, 1200, 0, 0, .02, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, .005],
  },
};
```

| Som | Quando o jogo toca | Reuso sugerido nos mockups |
|---|---|---|
| `land` | peça pousa na casa | toque em botão principal, cartão que encaixa |
| `capture` | captura | apagar, descartar, "saiu da sala" |
| `check` | xeque | aviso, alerta curto |
| `mate` | xeque-mate | fim de partida (tela FIM) |
| `turn` | vira a sua vez | SUA VEZ, notificação leve |
| `assemble` | cada peça na cerimônia de montagem | parceiro conectou, assento acende na SALA |
| `ready` | PRONTO no lobby | confirmação (PRONTO, COMEÇAR) |
| `ui` | toque genérico de interface | toques secundários, chips, abas |

## Inventário rápido

| Caminho | Tamanho | Licença |
|---|---|---|
| `renders/*.png` (23 arquivos) | 2,44 MB (15 a 243 KB cada) | CC0 (modelo Poly Haven) + próprio |
| `pecas.svg` | 10 KB | próprio (derivado de CC0) |
| `pecas-brinquedo.svg` | 8 KB | próprio |
| `fonts/*/*.woff2` (12 arquivos) + `OFL.txt` (8) | 251 KB + 35 KB | SIL OFL 1.1 |
| `fonts/folha-teste.html` / `.png` | 7 KB / 93 KB | próprio |
| `zzfx.js` | 5,5 KB | MIT (Frank Force) |
