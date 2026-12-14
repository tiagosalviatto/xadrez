# Créditos e licenças

O Xadrez 3D usa as bibliotecas e o modelo 3D abaixo. Todos permitem uso, cópia e
modificação, inclusive num jogo publicado. As licenças MIT e BSD **exigem** que o aviso de
copyright e o texto da licença acompanhem as cópias: por isso os textos completos estão no fim
deste arquivo, e a mesma informação aparece no jogo, na página [`creditos.html`](creditos.html)
(link CRÉDITOS no rodapé do menu).

Levantamento feito em 2026-12-13 (F4), com busca por licença e copyright em `vendor/`,
`src/vendor/`, `assets/` e `android/`.

## O que vai junto com o jogo

| Item | Versão | Autor | Licença | Arquivo no repositório | Origem |
|---|---|---|---|---|---|
| **three.js** (3D) | r185 | three.js authors (mrdoob e colaboradores) | MIT | `vendor/three-r185/` (texto: `vendor/three-r185/LICENSE`) | https://github.com/mrdoob/three.js |
| **chess.js** (regras do xadrez) | 1.4.0 | Jeff Hlywa | BSD-2-Clause | `vendor/chess-1.4.0.js` (texto: `vendor/chess-1.4.0.LICENSE.txt` e cabeçalho do arquivo) | https://github.com/jhlywa/chess.js |
| **qrcode-generator** (QR do convite) | 1.4.4 | Kazuhiko Arase | MIT | `vendor/qrcode.js` (cabeçalho; texto completo abaixo) | https://github.com/kazuhikoarase/qrcode-generator |
| **ZzFX** (sons sintetizados) | 1.4.0, Micro Edition | Frank Force | MIT | `src/vendor/zzfx.js` (cabeçalho; texto completo abaixo) | https://github.com/KilledByAPixel/ZzFX |
| **Chess Set** (peças do set Clássico e tabuleiro Mármore) | publicado em 2023-05-24, glTF 1k | Riley Queen, Poly Haven | CC0 1.0 (domínio público) | `assets/classico/` e `assets/tabuleiros/marmore-v1.glb` (detalhes: `assets/classico/CREDITS.txt`) | https://polyhaven.com/a/chess_set |
| **Bricolage Grotesque** (títulos e números grandes; F5c) | 800 condensada, recorte latin + latin-ext | Copyright 2022 The Bricolage Grotesque Project Authors | SIL OFL 1.1 (sem Reserved Font Name) | `assets/fonts/bricolagegrotesque/BricolageGrotesque-800-Condensed.woff2` (texto: `assets/fonts/bricolagegrotesque/OFL.txt`) | https://github.com/ateliertriay/bricolage |
| **Figtree** (texto da interface; F5c) | 400 e 600, recorte latin + latin-ext | Copyright 2022 The Figtree Project Authors | SIL OFL 1.1 (sem Reserved Font Name) | `assets/fonts/figtree/Figtree-400.woff2` e `Figtree-600.woff2` (texto: `assets/fonts/figtree/OFL.txt`) | https://github.com/erikdkennedy/figtree |
| **Stockfish 19 lite** (motor das dicas do Oscar, o professor; baixado só no 1º toque em Dica) | stockfish.js 19.0.2, `lite-single` | The Stockfish developers; port para web: Nathan Rugg | GPL-3.0 | `vendor/stockfish-19.0.2/` (texto: `vendor/stockfish-19.0.2/Copying.txt`; origem e SHA-256: `ORIGEM.txt`) | https://github.com/nmrugg/stockfish.js · fonte: https://github.com/official-stockfish/Stockfish |
| **Lozza 11** (motor reserva, só na página de teste `spikes/professor/`) | 11.0 | Colin Jenkins | licença própria do autor (ver `spikes/professor/lozza11.0.ORIGEM.txt`) | `spikes/professor/lozza11.0.js` | https://github.com/op12no2/lozza |
| **Lichess puzzles e chess-openings** (posições de teste do professor; nomes de aberturas das dicas, traduzidos) | puzzles de 01/12/2026 (primeiros 82.731) | lichess.org | CC0 1.0 | `assets/professor/aberturas-v1.json` (gerado por `tools/prep-aberturas.mjs`, nomes em português de `tools/aberturas-pt.json`), `dev/professor-puzzles.json`, `spikes/professor/posicoes.js` | https://database.lichess.org/#puzzles · https://github.com/lichess-org/chess-openings |

### Detalhes

- **three.js r185.** Arquivos copiados sem alteração do pacote oficial: `three.module.min.js`,
  `three.core.min.js` (os dois com o cabeçalho `SPDX-License-Identifier: MIT`) e 4 addons,
  `addons/environments/RoomEnvironment.js`, `addons/loaders/GLTFLoader.js`,
  `addons/utils/BufferGeometryUtils.js` e `addons/utils/SkeletonUtils.js` (mesma licença do
  pacote). Licença: `vendor/three-r185/LICENSE`, "Copyright © 2010-2026 three.js authors".
- **chess.js 1.4.0.** `dist/esm/chess.js`, sem alteração. Licença BSD de 2 cláusulas, com o
  texto completo no cabeçalho do próprio arquivo e em `vendor/chess-1.4.0.LICENSE.txt`. O
  arquivo inclui o leitor de PGN que o projeto gera com o Peggy 4.2.0 (https://peggyjs.org/).
- **qrcode-generator 1.4.4.** Sem alteração abaixo da primeira linha (que só identifica a
  versão e a origem, `cdn.jsdelivr.net/npm/qrcode-generator@1.4.4`). O cabeçalho traz o
  copyright e o nome da licença, mas não o texto: o texto MIT completo está abaixo. Veio do
  projeto axis-invaders (mesmo arquivo, byte a byte). "QR Code" é marca registrada da DENSO
  WAVE INCORPORATED.
- **ZzFX 1.4.0.** **Modificado** no axis-invaders: em vez de criar o próprio `AudioContext` e
  tocar na hora, `zzfxBuffer()` gera as amostras num `AudioBuffer` do contexto do jogo (o
  código de síntese é o original). Copiado sem mudança do axis para cá. O cabeçalho traz uma
  linha de licença, não o texto: o texto MIT completo está abaixo.
- **Poly Haven "Chess Set", de Riley Queen.** CC0 1.0: atribuição opcional, creditamos por
  cortesia. **Modificado:** peças separadas (1 nó por tipo e cor), pivô na base, giradas 180°,
  escala normalizada (1 unidade = 1 casa, rei com 1,35 casa), normais e UV quantizadas,
  texturas redimensionadas (512 px nas peças, 1024 px no tabuleiro) e recomprimidas em JPEG
  q85. No jogo, as casas do tabuleiro Mármore são recoloridas (marfim e cinza-esverdeado) e
  ganham as legendas a-h/1-8. O original sem alteração fica em `assets/classico/raw-1k/`.
  Como foi feito: `tools/README.md`. Os termos de serviço do Poly Haven valem para o site: as
  imagens e os textos do site não são CC0 e não estão no repositório.

## O que é nosso

- Todo o resto do código do jogo (`index.html`, `styles.css`, `src/`, exceto `src/vendor/`),
  o set **Brinquedo**, o tabuleiro **Madeira**, os efeitos e os sons (parâmetros do ZzFX) são
  feitos para este projeto ou vêm do projeto irmão axis-invaders, do mesmo autor.
- O **app Android** (`android/`) é Java puro, sem bibliotecas: o APK não leva código de
  terceiros. O ícone (cavalo dourado) é desenhado com curvas em `android/tools/make-icons.ps1`,
  sem fonte nem arte de terceiros.
- F5c: o jogo **embute duas fontes** (Bricolage Grotesque e Figtree, SIL OFL 1.1, tabela acima),
  em recorte latin + latin-ext, auto-hospedadas em `assets/fonts/` (nada de CDN). A OFL exige que
  o aviso de copyright e o texto da licença acompanhem as fontes: cada pasta tem o seu `OFL.txt`,
  e o texto também está em `creditos.html`. Não vendemos as fontes sozinhas nem usamos os nomes
  delas para outra fonte (as duas não têm Reserved Font Name).
- As silhuetas das peças nas telas (sprite SVG no `index.html`) são nossas, traçadas da
  geometria do próprio jogo (`docs/design/assets/pecas.svg` e `pecas-brinquedo.svg`); as do
  Clássico vêm do modelo Poly Haven (CC0). Algumas telas antigas ainda mostram peças como
  caracteres Unicode (♞, ♜...), desenhados pelas fontes do próprio celular.

## Ferramentas usadas só no PC (não vão junto com o jogo)

| Ferramenta | Versão | Licença | Uso |
|---|---|---|---|
| glTF-Transform (Don McCurdy) | 4.5.1 | MIT | preparar as peças e o tabuleiro (`tools/prep-classico.mjs`) |
| sharp (Lovell Fuller e colaboradores) | 0.35.6 | Apache-2.0 | redimensionar as texturas, junto com o glTF-Transform |
| Android SDK (build-tools 35.0.0, platform 35) e JDK 17 (Eclipse Temurin) | | licenças próprias do Google / GPLv2 com Classpath Exception | compilar o APK |

## Serviços

- **Supabase** (projeto próprio do jogo, plano Free): Realtime para as salas e a tabela
  `partidas` para o histórico. O jogo fala com o Supabase pelo próprio cliente (`src/net.js`,
  `src/history.js`), sem a biblioteca `supabase-js`.
- **GitHub Pages**: hospeda o jogo e o APK.

---

## Textos das licenças

### three.js (MIT)

```
The MIT License

Copyright © 2010-2026 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

### chess.js (BSD-2-Clause)

```
Copyright (c) 2025, Jeff Hlywa (jhlywa@gmail.com)
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice,
   this list of conditions and the following disclaimer.
2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE
LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR
CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF
SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN
CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE)
ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE
POSSIBILITY OF SUCH DAMAGE.
```

### qrcode-generator (MIT)

```
The MIT License (MIT)

Copyright (c) 2009 Kazuhiko Arase

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

### ZzFX (MIT)

```
MIT License

Copyright (c) 2019 Frank Force

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

### Poly Haven "Chess Set" (CC0 1.0)

Dedicado ao domínio público pela licença Creative Commons CC0 1.0 Universal:
https://creativecommons.org/publicdomain/zero/1.0/ (termos do Poly Haven:
https://polyhaven.com/license). Não exige atribuição nem cópia do texto.
