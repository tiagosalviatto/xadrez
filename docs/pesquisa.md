# Pesquisa: Xadrez 3D em dupla (2026-12-12)

Gerado por 12 agentes: 5 frentes de pesquisa, 5 verificadores adversariais, 1 síntese, 1 crítico. Decisões finais em [plano.md](plano.md).

## Sumário
- [Síntese](#síntese)
- [Crítica de completude](#crítica-de-completude)
- [Relatórios por frente](#relatórios-por-frente)

## Síntese

# Xadrez 3D em dupla: proposta consolidada

**Antes de tudo:** "usar exatamente a mesma conexão do axis-invaders" não funciona por inteiro.

- **O formato a copiar nunca rodou num celular.** O que foi testado em aparelho real foi a versão 0.1, em que o NFC era um app separado. A versão com o jogo dentro do APK (0.2/0.3) é justamente a que você quer copiar e nunca foi testada [FATO: android-nfc-bridge/README.md:171-177; commit `db6d7e0`].
- **O protocolo do axis não deixa retomar uma partida.** Se o app do anfitrião morre (uma ligação, o Android liberando memória), o convidado fica travado na página antiga para sempre [FATO: net.js:227-228, coop.js:184-189 e 356]. No axis isso custa uma fase. No xadrez custa uma partida de 20 minutos. A retomada exige mudar o net.js e o coop.js.

Por isso o plano recomendado (seção E) começa testando esses dois pontos, antes de qualquer trabalho de arte.

Legenda: **[F]** = fato verificado, com fonte. **[I]** = inferência minha.

---

## A. Proposta de stack

### Camadas

| Camada | Escolha | Por quê | Descarte principal |
|---|---|---|---|
| **Regras** | **chess.js 1.4.0** (BSD-2-Clause), copiado para dentro do repositório como `vendor/chess-1.4.0.js` | [F] Um arquivo ESM único, com 107 KB e nenhum `import`. Cobre lances legais, roque, en passant, promoção, mate e todos os empates. Os dois lados rodam a mesma biblioteca. | chessops e chessground: licença GPL-3, que contamina o projeto. |
| **Render 3D** | **three.js r185 minificado**, copiado para `vendor/three-r185/`, com `WebGLRenderer` (WebGL2) | [F] Desde a r161 o three não tem mais build de script clássico (UMD). A r185 é a última versão com `.min.js` (core 385 KB + module 366 KB). A r186 e a r187 trazem só arquivos sem minificar, cerca de 2,1 MB. Com a r185 o projeto continua sem build. | Babylon (cerca de 1,4 MB e API maior). `WebGPURenderer` (mais lento no modo WebGL e sem ganho aqui). |
| **Carregamento** | Scripts clássicos com `?v=` e namespace `window.Xadrez`, como no axis, **mais um único** `src/bridge.js` com `type="module"` e um import map | O three e o GLTFLoader exigem ES module e o import map (o loader importa `'three'` pelo nome). O resto fica idêntico ao axis. As pastas da `vendor/` levam a versão no nome e nunca mudam, então os `import` internos dispensam `?v=`. | Bundler (Vite etc.): quebra o critério de não ter build. |
| **Interface** | **HTML/CSS** sobre um único `<canvas>` WebGL | O axis desenha a interface no canvas (ui.js). Aqui, botão de verdade é um gesto de verdade: tela cheia e permissão do giroscópio funcionam sem truque, há campo de texto nativo e as animações vêm de graça pelo CSS. | Redesenhar botões no canvas ou no three: mais código. |
| **Animação** | **Tween próprio** (cerca de 100 linhas): easings, mola, `Promise` por etapa, fila de animações, física falsa e partículas | Um lance tem no máximo 4 etapas. Segue o espírito do `juice.js` do axis (trauma/hitstop, [F] juice.js:4-24). | GSAP: licença proprietária e revogável [F gsap.com/standard-license]. anime.js v4 fica de reserva. |
| **Luz e sombra** | `RoomEnvironment` + `PMREMGenerator` gerado uma vez, 1 luz direcional, sombra "blob" (um disco com gradiente sob cada peça), sem pós-processamento | O RoomEnvironment tem cerca de 5 KB e dispensa HDRI. A sombra blob é a pista de profundidade mais barata para o salto. | Shadow map e bloom: o custo de preenchimento de tela no celular. |
| **Loop** | **Renderizar sob demanda**: só desenha com animação ativa, giroscópio fora da zona morta ou toque. `document.hidden` pausa tudo. | O xadrez fica parado cerca de 95% do tempo. É o maior ganho de bateria e de aquecimento. | rAF contínuo, como no axis. |
| **Giroscópio** | `src/tilt.js` próprio: a câmera orbita no máximo ±6° em torno do centro | [F] O `DeviceOrientationControls` saiu do three na r134, então não há componente pronto. | Arrastar para orbitar: conflita com arrastar peça. |
| **Rede** | `net.js` do axis (Supabase Realtime Broadcast puro, sem SDK) + `room.js` adaptado do `coop.js` + protocolo novo de lances (seção B) | Mecânica já validada em parte. Não depende de nada do 3D. | `coopSync.js` (snapshot a 10 Hz): descartado. |
| **App Android** | Cópia do `android-nfc-bridge` com os nomes trocados (lista completa no relatório de conectividade). Novo: `uses-permission VIBRATE` | Mesma compilação sem Gradle (`build.ps1`, JDK 17, SDK 35). | Deep link `axisnfc://`: já falhou [F commit `db6d7e0`]. |
| **Hospedagem** | GitHub Pages `tiagosalviatto.github.io/xadrez/` + **projeto Supabase Free próprio**, com uma tabela mínima e keep-alive (ver G1) | O Pages serve o convidado sem instalação nenhuma. Projeto separado isola a cota: 1 h de axis em dupla gasta cerca de 130 mil mensagens, o equivalente a uns 60 jogos de xadrez. | Reaproveitar o projeto do axis: fica como plano de recuo se não houver vaga Free. |

**Princípio de arquitetura:** o 3D é só uma *vista* do estado. A fonte da verdade é a lista de lances em UCI (`e2e4`, `e7e8q`). Resync, reconexão, retomada, perda de contexto WebGL e "pular animação" caem todos na mesma função, `scene.sync(posição)`, que reposiciona sem animar. Isso deixa o código explicável e cobre vários casos de borda com o mesmo caminho.

### Ordem de carregamento no `index.html`

1. `<script>` clássicos, com `?v=AAAAMMDDx`: config, net, room, match, rules, store, tilt, anim, ui, main.
2. `<script type="importmap">` com `{"imports":{"three":"./vendor/three-r185/three.module.min.js","three/addons/":"./vendor/three-r185/addons/"}}`.
3. `<script type="module" src="src/bridge.js?v=…">`: importa o three, o GLTFLoader, o RoomEnvironment e o `vendor/chess-1.4.0.js`. Publica tudo em `Xadrez.THREE` e `Xadrez.Chess`, liga `Xadrez.ready = true` e dispara o evento `xadrez-ready`.
4. O `main.js` confere a flag ou espera o evento. Os módulos são adiados (deferred), então o boot nunca pode supor ordem.

### Estrutura do repositório `xadrez`

```
xadrez/
  index.html                 NOVO
  README.md, TESTE-DUPLA.md  NOVO (no modelo do axis)
  CREDITS.md, licenses/      NOVO (MIT do three; créditos CC0)
  src/
    config.js       NOVO no formato de teste-claude/src/config.js (URL/anon do projeto novo, PROTO)
    net.js          COPIADO de teste-claude/src/net.js. Muda: namespace, prefixo do tópico 'xadrez-' (linha 290),
                    chave de storage (linha 37), PING_MS=3000, clientId do anfitrião em localStorage,
                    trava de parceiro relaxada para a retomada (seção B)
    room.js         ADAPTADO de teste-claude/src/coop.js: hello/welcome/ver/full/bye, regras de lugar,
                    lobby {set, ready, loaded}, perdido; SEM world/go/adv/SYNCED; + retomada
    match.js        NOVO: protocolo de lances (start/mv/ack/st/need/offer/resign/rematch),
                    autoridade, persistência
    rules.js        NOVO: camada fina sobre chess.js (destinos legais, aplicar UCI, roque pela torre,
                    tipo de evento para animação, fim de partida, hash da FEN)
    store.js        NOVO: localStorage com prefixo 'xadrez-' (nome, preferências, partida em andamento)
    native.js       COPIADO de teste-claude/src/native.js (AxisNative -> XadrezNative)
    immersive.js    COPIADO de teste-claude/src/immersive.js (wantAwake com os estados do xadrez)
    qr.js           COPIADO de teste-claude/src/qr.js
    audio.js        COPIADO de teste-claude/src/audio.js (sons novos com zzfx)
    bridge.js       NOVO (único module): three + addons + chess.js -> window.Xadrez
    scene.js        NOVO: renderer, câmera, luz, render sob demanda, DPR adaptativo, webglcontextlost/restored
    board3d.js      NOVO: os 2 tabuleiros, casas, marcadores (lance legal, último lance, xeque) desenhados por cima
    pick.js         NOVO: raycast do toque -> casa; destino legal "gruda" a até 0,5 casa
    anim.js         NOVO: tween, easings, mola, fila, hitstop/trauma, física falsa, partículas
    motion.js       NOVO: perfis de animação por set (dados, seção C)
    sets/classico.js   NOVO: carrega o .glb, clona as 32 peças, materiais claro/escuro
    sets/brinquedo.js  NOVO: peças procedurais com primitivas
    tilt.js         NOVO: giroscópio -> órbita da câmera
    ui.js           NOVO (DOM): telas, overlays, carrosséis (não é o ui.js do axis)
    main.js         NOVO: boot e máquina de estados das telas
  vendor/
    three-r185/     three.module.min.js, three.core.min.js, LICENSE,
                    addons/loaders/GLTFLoader.js, addons/utils/BufferGeometryUtils.js,
                    addons/environments/RoomEnvironment.js
    chess-1.4.0.js  (cabeçalho BSD mantido)
    qrcode.js       COPIADO de teste-claude/src/vendor/qrcode.js
    zzfx.js         COPIADO de teste-claude/src/vendor/zzfx.js
  assets/
    classico/pecas.glb + texturas 512 px
    tabuleiros/marmore/…, tabuleiros/madeira/cerejeira_512.jpg
  dev/duo.html      COPIADO de teste-claude/dev/duo.html (dois iframes, anfitrião à esquerda)
  android/          COPIADO de teste-claude/android-nfc-bridge/ (pacote com.tiagosalviatto.xadrez,
                    GAME_URL/GAME_PATH /xadrez/, BACK_JS, XadrezNative, VIBRATE, keystore fora de build/)
  tools/            preparação dos assets, roda UMA vez (seção C), não faz parte do jogo
```

---

## B. Protocolo de rede do xadrez sobre o `net.js`

### Herdado do axis, sem mudança de conceito [F: coop.js e net.js]
- Envelope `_f` (clientId) e `_n` (pageNonce). Mensagens endereçadas levam `to` e `tn`.
- `hello`, `welcome`, `ver`, `full` e `bye`, com as mesmas regras de lugar (`LOST_AFTER`, `SEAT_GRACE`).
- `lobby`, reenviado a cada 1 s, agora com `{name, set, ready, loaded}`. **O tabuleiro não vai**, porque é preferência local.
- `PROTO = 1`. Subir o número sempre que mudar uma mensagem **ou a versão do chess.js**.

### Mensagens novas

| Mensagem | Direção | Payload | Regra |
|---|---|---|---|
| `start` | anfitrião → convidado | `{gid, white:'host'\|'guest', names, sets}` | Reenviada a cada 1 s até o `ack`. `gid` é aleatório por partida, para que mensagem atrasada de outra partida seja descartada. |
| `mv` | quem jogou → o outro | `{gid, ply, uci, fh}` | `fh` = hash curto da FEN **depois** do lance. Reenviada a cada 1 s até o `ack`. |
| `ack` | o outro → quem jogou | `{gid, ply}` | Idempotente: mesmo `ply` com a mesma UCI gera novo `ack`. |
| `need` | qualquer um → anfitrião | `{gid, ply}` | Enviada quando o `ply` não encaixa, o lance é ilegal ou o `fh` diverge. |
| `st` | anfitrião → convidado | `{gid, moves[], result}` | Estado completo. Vai depois do `welcome`, ao receber `need`, quando o anfitrião volta do segundo plano e na retomada. |
| `offer` / `reply` | os dois | `{gid, ply}` / `{gid, ply, ok}` | Oferta de empate. Só vale se o `ply` ainda for o mesmo, ou seja, expira no próximo lance. |
| `resign` | os dois | `{gid, ply}` | Confirmado com `ack`. |
| `rematch` / `swap` | os dois | `{gid}` | `rematch` dos dois: o anfitrião manda novo `start` com outro `gid` e cores invertidas. `swap`: os dois voltam ao lobby. |

Mate, afogamento, material insuficiente, três repetições e 50 lances **não têm mensagem**. Cada lado calcula com o chess.js, que é determinístico.

### Autoridade e sequência
- **O anfitrião é dono do registro oficial.** Cada lance é validado pelos dois lados com a mesma biblioteca.
- **Lance do convidado:** ele aplica e anima de forma otimista e envia `mv`. O anfitrião aceita se `ply = o dele + 1`, o lance é legal e o `fh` confere. Em qualquer outro caso responde `st`, e o convidado reposiciona sem animar.
- **Lance do anfitrião:** o convidado valida. Se não encaixar, envia `need`.
- **Divergência silenciosa:** todo `mv` traz o `fh`. Divergência só pode surgir num lance, então não precisa de checagem periódica [I].
- **Grava, depois envia:** cada lado salva no `localStorage` *antes* de enviar `mv` ou `ack`. Daí sai uma regra de reconciliação simples:
  - Se uma lista de lances é prefixo da outra, vale a mais longa. Na prática, a única sobra possível é o lance pendente do convidado, que ele reenvia.
  - Se as listas divergem de fato, vale a do anfitrião.
- **Fila de animação:** o lance remoto usa a mesma animação do lance local. Se chegarem 2 ou mais lances pendentes (reconexão), o tabuleiro salta direto para a posição.

### Retomada: a correção do que o axis não faz
O que a verificação refutou: "o anfitrião reabre a sala e o `hello` do convidado resolve". Isso não acontece com o código atual. Mudanças necessárias:

1. **clientId do anfitrião no `localStorage`** dentro do APK. Hoje está no sessionStorage, que se perde quando a WebView é recriada [F net.js:36-46; MainActivity.java:347-369]. O convidado no navegador continua com sessionStorage, para que abas duplicadas sigam recebendo `full`.
2. **`host(código salvo)`:** o `room.js` aceita reabrir um código existente.
3. **Convidado perdido com partida em andamento:** quando fica mais de `LOST_AFTER` sem ouvir o anfitrião, volta a mandar `hello {v, name, gid, ply}` a cada 2 s e aceita um `welcome` endereçado a ele (`to`/`tn`) **de qualquer página** que traga o mesmo `gid`. Nesse momento refaz o `setPeer`.
4. **Anfitrião:** um `hello` com `gid` igual ao da partida salva recupera o lugar sempre e recebe `welcome` + `st`. `gid` diferente segue as regras normais de lugar.
5. **Telas:** o APK mostra "CONTINUAR COM \<nome\>" se houver partida salva com menos de 24 h. O convidado no Safari, ao recarregar com `?room=` igual a uma partida salva, **reconecta sozinho, sem tocar em ENTRAR**. Isso é um desvio do axis, justificado porque a rede não exige gesto.

**Anfitrião em segundo plano** (ligação): o `webView.onPause()` congela o JS [F MainActivity.java:173-175]. O convidado vê "\<nome\> saiu por um instante". Quando o anfitrião volta, o net.js abre um socket novo (a aba ficou oculta mais de 3 s) e manda `st` por iniciativa própria. Sem relógio, isso é uma pausa sem custo. **Por isso o relógio fica fora do MVP.**

### Consumo do Supabase [I, a partir de net.js e da regra de cobrança [F]: 1 envio = 2 mensagens cobradas numa sala de 2]

| Cenário (partida de 20 min, 80 lances, 1 min de lobby) | Manutenção | Lances + acks | Lobby | Total | Partidas/mês no Free (2 M) |
|---|---|---|---|---|---|
| `PING_MS=1500`, `LOST_AFTER=4` (axis) | cerca de 3,2 mil | cerca de 0,32 mil | cerca de 0,24 mil | **cerca de 3,8 mil** | cerca de 520 |
| **`PING_MS=3000`, `LOST_AFTER=8` (recomendado)** | cerca de 1,6 mil | cerca de 0,32 mil | cerca de 0,24 mil | **cerca de 2,2 mil** | **cerca de 900** |

A recomendação muda dois números no net.js e no room.js. O custo é perceber a queda do parceiro em 8 s em vez de 4 s, o que é irrelevante num jogo por turnos. Não está documentado se o heartbeat Phoenix (8 s) e o join entram na conta.

---

## C. Assets: 2 sets de peças e 2 tabuleiros

| Item | Fonte e licença | Tamanho [I, a partir de números verificados] | Esforço |
|---|---|---|---|
| **Set 1 "Clássico"** (mármore) | Poly Haven "Chess Set", de Riley Queen, **CC0** [F api.polyhaven.com/info/chess_set] | Geometria: 6 malhas únicas com cerca de 19,5 mil triângulos (≈0,5 MB). Texturas das peças em 512 px (≈0,4–0,6 MB). **≈1 MB.** Cena com 32 peças: **74.712 triângulos** [F, corrigido; não são 60 mil] | Baixo: pivô já na base, nós com nome, 3 materiais |
| **Set 2 "Brinquedo"** | Código próprio (primitivas do three) | **0 bytes** de asset, cerca de 300–500 linhas | 1,5–3 dias. O cavalo é a parte difícil. |
| **Tabuleiro A "Mármore"** | Nó `board` do mesmo Poly Haven, CC0. 2.208 triângulos | ≈0,4 MB com texturas em 512 px | Baixo |
| **Tabuleiro B "Madeira"** | Procedural, com moldura em "Lacquered Cherry Wood" do Poly Haven, **CC0** [F] | ≈0,2–0,4 MB em 512–1k JPG | Baixo |

**Preparação do Clássico, uma vez só, em `tools/`:** extrair as 6 geometrias únicas, normalizar a escala (1 casa = 1 unidade; a casa original mede 0,058 m), reduzir as texturas para 512 px e exportar `pecas.glb`.

- **Ferramenta:** `npx @gltf-transform/cli`, que precisa de Node, ou Blender.
- **Meshopt fica fora do MVP:** cerca de 0,5 MB de geometria sem compressão é aceitável, e assim não há decoder.
- **Conferir antes de deduplicar:** as peças pretas parecem ser as brancas giradas 180°, mas os bytes não foram comparados.

**Peso do primeiro acesso do convidado [I]:**
- JS: three r185 (≈0,75 MB) + GLTFLoader e utilitários (≈0,16 MB) + chess.js (0,1 MB). Cerca de 1 MB bruto, ≈0,3 MB se o Pages aplicar gzip ao JS (provável, mas não medido).
- Assets: só o Clássico (o Brinquedo não pesa nada) + **um** tabuleiro (é local), cerca de 1,2–1,4 MB.
- **Total: ≈1,5–2,4 MB.** Meta: no máximo 3 MB.
- Os dois sets são baixados assim que o jogador toca ENTRAR (ou abre a sala, no APK). O tempo de pareamento esconde o download.

**Regras de convivência entre sets** (o adversário aparece no set que ele escolheu; ver D):
- Os dois sets usam `MeshStandardMaterial`. O Brinquedo fica fosco (roughness ≈0,6), **e não toon**, para a iluminação ficar coerente com o Clássico na mesma cena.
- Silhueta Staunton obrigatória: cruz, coroa, mitra, cabeça de cavalo, ameias e bola.
- Cada set tem variante clara e escura. As brancas sempre usam a clara.
- Rei com 1,2–1,4 casa de altura. Se o rei do Poly Haven for mais alto, escalar o set inteiro.

### Personalidade de animação por set (dados em `motion.js`; o motor não conhece o set)

Quem anima o quê:
- A peça que se move segue o perfil **do set dela**.
- A peça capturada morre no estilo **do set dela**.
- No xeque, quem pulsa é o rei, no set dele.
- No mate, o rei perdedor cai no estilo dele e o lado vencedor comemora no seu.

O estado muda na hora e a animação é só visual: tocar na tela pula a animação. Opções "rápida" (durações ×0,5) e `prefers-reduced-motion` (deslize simples, sem shake nem partículas).

| Evento | **Clássico: "peso real", na linha do Wexler** | **Brinquedo: "elástico e travesso"** |
|---|---|---|
| Lance | Ergue 60 ms (outQuad), arco baixo com `H=0,15+0,04·dist` casa, `dur=clamp(200+25·dist, 240, 420)` ms, inOutCubic, inclina 4°. Pousa em 120 ms com mola k=300, c=22 (squash 0,97). Som de pedra e `vibrate(8)`. | Agacha 80 ms (scaleY 0,85, xz 1,1), salto com `H=0,35+0,06·dist`, `dur=clamp(240+30·dist, 280, 520)`, scaleY 1,12 no ápice. Pousa com mola k=260, c=12 (overshoot ≈1,08). Poeira de 6 partículas, "pop" no zzfx e `vibrate(12)`. Peão: um pulinho por casa. |
| Cavalo | Arco com H×1,8. Gira a cabeça para o destino antes de sair. | Cambalhota de 360° no eixo do movimento, H×1,6. |
| Captura | Atacante pousa, hitstop de 50 ms + trauma de 0,15. Vítima tomba 90° para fora, desliza 0,6 casa e esmaece em 300 ms. Depois, pop-in de 200 ms na bandeja. **No máximo 600 ms.** | Pisão: a vítima achata (scaleY 0,2 em 80 ms) e vira um "puf" de 24 confetes da cor dela. Atacante dá um pulinho de comemoração (200 ms). Hitstop de 70 ms + trauma de 0,3. **No máximo 750 ms.** |
| Xeque | Aro emissivo vermelho no rei, 2 pulsos de 300 ms. A casa fica tingida enquanto durar o xeque. | Rei treme (rotação z de ±8°, 3 ciclos em 360 ms) + sprite "!" por 600 ms. Casa tingida. |
| Roque | Rei desliza 2 casas (300 ms). A torre ergue e passa por cima em arco H=0,5, com 120 ms de atraso. ≈420 ms. | Rei e torre pulam juntos e se cruzam em alturas diferentes, com squash no cruzamento. ≈420 ms. |
| Promoção | Seletor 2D (dama em destaque), depois o peão afunda na casa (200 ms) e a peça nova sobe com brilho especular (250 ms). | Seletor 2D, depois o peão sobe girando 2 voltas (300 ms) e a peça nova surge com outBack (0→1,15→1, 250 ms) + confete dourado. |
| Mate | Câmera lenta a 0,5×. O rei tomba em 900 ms (quique com restituição 0,2). A câmera aproxima 8% em 1,5 s. **No máximo 2,5 s, pulável.** `vibrate([40,30,90])`. | O rei gira e cai de costas. As peças do vencedor fazem uma "ola" (pulos com 40 ms de defasagem). **No máximo 2,5 s, pulável.** |

Animação ociosa contínua (a "respiração" proposta pela frente de assets) **foi cortada**: ela obrigaria a renderizar sem parar e anularia o render sob demanda. Só a peça selecionada dá um pulinho de atenção.

**Plano B:**
- **Brinquedo com cara de "arte de programador"** (decidido num spike de meio dia com cavalo e peão): trocar pelo Kytric "Voxel Board Games" (CC0, pacote glTF de 1,2 MB; não confirmei se as peças vêm separadas) e animar a peça inteira por escala.
- **Clássico pesado ou ilegível no aparelho:** primeiro, material liso sem textura. Depois, `simplify` de 50%. Por último, set Staunton procedural com `LatheGeometry` (1–2 dias), reaproveitando o cavalo do Poly Haven.
- **Tabuleiros:** os dois podem virar procedurais (0 bytes).

---

## D. Jornada do jogador

| # | Anfitrião (APK Android) | Convidado (link: iPhone ou Android) |
|---|---|---|
| 1 | **MENU:** JOGAR COM ALGUÉM. Se houver partida salva com menos de 24 h: CONTINUAR COM \<nome\>. | Celular desbloqueado, encosta costas com costas por ≈2 s. Aparece o aviso NFC do sistema (ou ele usa a Câmera no QR). Abre `…/xadrez/?room=XXXXXX`. |
| 2 | **NOME** já preenchido (na 1ª vez, vazio: o APK não enxerga o storage do axis). COMEÇAR. Os sets começam a baixar. | **CONVITE · SALA XXXXXX:** ENTRAR / AGORA NÃO. O ENTRAR é o 1º gesto: pede tela cheia (Android) e começa o download. Sem nome do anfitrião no link, porque nome em URL é dado pessoal exposto no QR e no NFC. |
| 3 | **SALA:** código grande, QR, "ENCOSTE O OUTRO CELULAR" pulsando, ou LIGAR NFC / BAIXAR APP / "use o QR". Status "aguardando…". | **NOME** já preenchido (no navegador pode sugerir o nome que ele usou no axis), COMEÇAR. Depois "chamando o anfitrião…". Após 8 s: "o convite pode ter expirado". Também pode ver "sala ocupada" ou "versão diferente". |
| 4 | **LOBBY**, a mesma tela nos dois aparelhos: prévia 3D (rei + cavalo do set sobre o tabuleiro, rodando em loop a captura do set). Carrossel ◄SET► e ◄TABULEIRO►. Linha do adversário: "Ana está escolhendo… / carregando 70% / ✓ PRONTO". Chip **"Ativar efeito 3D"**. Botão **PRONTO**. Trocar a escolha desmarca o PRONTO. | Igual. |
| 5 | Os dois PRONTO e com os assets carregados: **SORTEIO DE CORES** (≈1,5 s, mesma animação nos dois aparelhos, resultado decidido pelo anfitrião). | Igual. |
| 6 | **PARTIDA:** adversário em cima, tabuleiro no meio (suas peças embaixo; câmera girada 180° para quem joga de pretas), sua barra e o menu ⋯ embaixo. Faixa SUA VEZ / vez de Ana. Toque na peça e depois no destino (pontos para casa vazia, anel para captura), último lance e xeque destacados. Menu ⋯: OFERECER EMPATE, DESISTIR (com confirmação), efeito 3D, SAIR. | Igual, do ponto de vista oposto. |
| 7 | **Interrupções:** overlay "CONEXÃO PERDIDA / \<nome\> saiu por um instante", com o tabuleiro visível atrás (opacidade ≈0,6; o axis usa 0,92). Ao voltar, `st` + `scene.sync`. | Se o Safari recarregar, volta sozinho para a partida. |
| 8 | **FIM:** "XEQUE-MATE: Ana venceu" + motivo. REVANCHE ("Ana quer revanche ✓"), TROCAR PEÇAS, SAIR. | Igual. |
| 9 | Os dois em REVANCHE: nova partida **com cores trocadas**, sem sorteio e sem novo convite. TROCAR PEÇAS: os dois voltam ao lobby com as escolhas mantidas e o PRONTO zerado. SAIR: o outro vê "\<nome\> saiu da sala". O APK volta à SALA e pode convidar outra pessoa. | Igual. |

### Decisões e por quê
1. **O nome vem antes de conectar.** É a ordem do axis, como você pediu. Conectar no ENTRAR seria melhor e fica para depois do MVP.
2. **Peças do adversário no set dele; o tabuleiro é só seu.** É o que dá sentido a "escolher o set" e a "cada set com suas animações". O tabuleiro é cosmético e não precisa de sincronização. O risco é ler um set estranho (ver F).
3. **Sorteio na 1ª partida, cores alternadas na revanche.** É o padrão das plataformas, e o próprio sorteio vira um pequeno espetáculo.
4. **Giroscópio só com o chip "Ativar efeito 3D"**, nunca preso ao PRONTO.
   - O chip é um botão DOM. O `requestPermission()` é chamado de forma síncrona no `click`, **sempre que a função existir**, sem tentar adivinhar se é iOS. [F] O Chrome Android agora também tem essa API e pretende mudar o padrão para perguntar.
   - Por quê: no iOS a recusa pode ficar gravada para o site [verificação: não comprovado]. Então só se pede quando o jogador demonstra interesse, com o efeito aparecendo na hora na prévia.
   - O WebView do APK sempre concede [F blink-dev].
   - O giroscópio congela enquanto o dedo está na tela.
5. **Sem relógio, sem desfazer e sem "reivindicar vitória" no MVP.** Os jogadores começam fisicamente juntos (o convite é por NFC), e sem relógio a pausa não tem custo.
6. **Empates automáticos** (três repetições, 50 lances, afogamento, material insuficiente). Isso desvia das regras FIDE 9.2/9.3, que exigem pedido, mas é como o chess.com faz [F] e é mais simples de explicar.
7. **Passa-e-joga atrás de `?dev`.** Serve de bancada de sets e animações sem precisar de dois celulares. Fica visível ao jogador só se você quiser.

---

## E. Opções de plano

### Plano A: rede primeiro, 3D depois
- **F0:** APK renomeado com a sala.
- **F1:** xadrez completo em **tabuleiro 2D DOM** (grade 8×8), protocolo e retomada. *Entregável:* partida 2D entre APK e iPhone.
- **F2:** cena 3D com o set Clássico e a câmera.
- **F3:** Brinquedo, animações, giroscópio e lobby.
- **F4:** polimento.
- **Riscos:** legibilidade, toque e desempenho do 3D, e o giroscópio no iOS, aparecem só na F2. Isso pode forçar troca de asset tarde. O 2D é parcialmente descartável (pode virar "vista 2D").
- **Esforço:** médio (+1 dia pelo 2D).

### Plano B: visual primeiro
- **F0:** passa-e-joga 3D com os 2 sets e todas as animações.
- **F1:** rede.
- **F2:** APK e NFC.
- **F3:** retomada e polimento.
- **Riscos:** o maior risco (NFC com o jogo dentro do app, nunca testado) e a maior mudança de protocolo (retomada) ficam para o fim. Pode haver retrabalho na fila de animação e no salto de reconexão.
- **Esforço:** médio, com o maior risco de retrabalho.

### Plano C (recomendado): fatia vertical com os riscos primeiro

| Fase | Conteúdo | Entregável testável no celular | Esforço [I] |
|---|---|---|---|
| **F0: Spikes** | (a) APK xadrez 0.1 = android-nfc-bridge renomeado, carregando uma página-stub no Pages com sala, QR, NFC e "conectado" nos dois lados. Testa NFC com jogo no app, convidado iPhone **e** Android, e o axis instalado ao lado. (b) Cena r185 com as 32 peças Poly Haven cruas + câmera a 62°, FOV 32° + giroscópio. Mede fps num Android médio e num iPhone, faz o teste de silhueta e de toque a 360 e 393 px e testa a permissão. (c) Cavalo e peão do Brinquedo. | Checklist com decisão de seguir ou não seguir em cada item | 2–3 dias |
| **F1: Partida em rede** | chess.js, protocolo `start`/`mv`/`ack`/`st`/`need`, toque e toque, destaques, promoção, roque (também tocando na torre), en passant, todos os fins de partida, desistir e empate. 3D com o Brinquedo v0 e o tabuleiro B. Animação única de deslize. | Partida inteira entre APK e iPhone | 3–5 dias |
| **F2: Robustez** | Persistência e retomada (seção B), reload do Safari, anfitrião em segundo plano, perda de contexto WebGL, revanche com troca de cores, `dev/duo.html` | "Roteiro de tortura" passando: bloquear tela, receber ligação, fechar o app nos recentes, recarregar o Safari, entrar com um 3º aparelho | 2–3 dias |
| **F3: Pilar visual** | Clássico preparado, Brinquedo final, 2 tabuleiros, lobby com prévia e carrosséis, `motion.js` completo (7 eventos × 2 sets), sons, partículas, vibração | Escolha de sets e partida com sets mistos | 4–6 dias |
| **F4: Polimento** | Créditos e licenças (dentro do APK também), animação rápida e reduced-motion, DPR adaptativo, ícone e nome, README e TESTE-DUPLA | Versão 1.0 para entregar | 1–2 dias |

**Por que o C:** os dois riscos que podem derrubar o projeto são de natureza diferente, um de rede e NFC, outro de 3D e legibilidade. Os dois são baratos de testar e caros de descobrir tarde. O C testa os dois em 2–3 dias. Além disso, o Brinquedo v0 da F1 sai quase de graça e já é o plano de recuo do renderizador. A ordem rede antes de beleza dentro do C (F1 e F2 antes da F3) segue o achado de que o protocolo precisa mudar. **Total ≈12–19 dias de dev [I]**, contra ≈13–19 do A e um risco de retrabalho maior no B.

---

## F. Riscos principais

| # | Risco | Mitigação |
|---|---|---|
| 1 | NFC com o jogo dentro do APK nunca testado; convidado Android lendo NFC também não | F0(a). O QR é o recuo sempre disponível. |
| 2 | A retomada muda a trava de parceiro do net.js e o clientId: é um desvio real do "exatamente igual" | Mudança pequena e isolada em `room.js`/`net.js`, com o roteiro de tortura da F2. |
| 3 | Legibilidade e toque do 3D em retrato com sets mistos | F0(b). Recuos: preset "vista de cima" e opção "ver tudo no meu set". |
| 4 | Desempenho: 75 mil triângulos PBR + DPR 2 sem nenhuma medição | Render sob demanda, DPR adaptativo (2 → 1,5 → 1,25), Brinquedo leve, simplify. |
| 5 | Permissão do giroscópio no iOS (a recusa pode persistir; navegadores dentro de WhatsApp e Instagram não verificados) | Efeito 3D opcional, pedido só quando o jogador escolhe ativar, e nunca bloqueia a partida. |
| 6 | Supabase: projeto Free pausa após 7 dias sem atividade **de banco**. Só Broadcast provavelmente não conta [verificação]. Cota compartilhada se reutilizar o projeto do axis. | Projeto próprio com tabela de 1 linha + GitHub Actions a cada 3 dias fazendo um SELECT via REST [I: não confirmei que um SELECT conta como atividade; o GitHub desliga cron de repositório sem atividade há 60 dias]. |
| 7 | Vibração no WebView sem a permissão VIBRATE [não verificável] | Declarar `VIBRATE` no manifest e testar na F0. |
| 8 | Cache de 10 min do Pages: versões misturadas entre os dois aparelhos | `?v=` em tudo, pastas da `vendor/` com versão no nome, PROTO. Depois de publicar, os dois recarregam. |
| 9 | Perda de contexto WebGL no iOS ao trocar de app | `scene.sync` a partir do estado, no evento `webglcontextrestored`. |
| 10 | Preparar os assets exige Node ou Blender no PC corporativo | Pergunta G8. Sem nenhum dos dois: `.bin` original de 1,73 MB + texturas reduzidas em qualquer editor (set com ≈2,7 MB, ainda viável). |

**Ponto de menor confiança da proposta inteira:** que um tabuleiro 3D inclinado, em retrato, com cerca de 47 px por casa e **peças de dois sets diferentes**, seja legível e fácil de tocar.
- Os números de câmera (62°, FOV 32°, rei com 1,3 casa, "grudar" a 0,5 casa) vêm só de conta geométrica.
- Não achei nenhum jogo publicado que misture dois sets 3D de estilos diferentes e meça a legibilidade.
- A decisão "peças do adversário no set dele" depende disso.
- É exatamente o que a F0(b) testa. Se falhar, os recuos são a vista mais de cima e "tudo no meu set".

---

## G. Perguntas abertas (só você responde)

1. **Supabase:** criar um projeto Free novo (recomendado: isola a cota do axis) ou reutilizar o do axis com o prefixo `xadrez-`? Você tem vaga para um 2º projeto Free ativo? Aceita o keep-alive por GitHub Actions?
2. **Repositório e URL:** `xadrez` → `tiagosalviatto.github.io/xadrez/`? Nome do app ("Xadrez 3D"?) e pacote `com.tiagosalviatto.xadrez`?
3. **Relógio** fica fora do MVP? (Recomendo que sim. Com relógio, a pausa por conexão perdida passa a precisar de regra de tempo.)
4. **Peças do adversário no set dele** (recomendado) ou cada um vê tudo no próprio set?
5. **Jogar à distância** é objetivo? Se for, entra um botão COMPARTILHAR LINK (Web Share), de custo baixo.
6. **Passa-e-joga:** visível para o jogador ou só no modo `?dev`?
7. **Desfazer lance** entre amigos: no MVP ou depois?
8. **Node.js** pode ser instalado no PC (para preparar o asset uma vez com gltf-transform)? Se não, Blender serve?
9. **Aparelhos de teste:** qual Android médio e qual iPhone/iOS? Tem um 2º Android para testar o convidado Android por NFC?
10. **Tema do 2º set:** "Brinquedo" está bom ou prefere outro (neon, cristal)? O tema muda o esforço da F3.
11. **Cores:** sorteio na 1ª partida e alternância na revanche está bom, ou o anfitrião deve poder escolher?

Arquivos de origem citados, todos em `C:\Users\tiago.salviatto\OneDrive - Yandeh\Projetos Locais - Tiago\teste-claude\`:
- `src\net.js`, `src\coop.js`, `src\native.js`, `src\immersive.js`, `src\qr.js`, `src\audio.js`, `src\juice.js`, `src\ui.js`, `src\config.js`
- `src\vendor\qrcode.js`, `src\vendor\zzfx.js`
- `dev\duo.html`
- `android-nfc-bridge\`

A pasta do projeto novo, `C:\Users\tiago.salviatto\OneDrive - Yandeh\Projetos Locais - Tiago\Xadrez`, está vazia hoje.

---

## Crítica de completude

**Veredito:** concordo com o Plano C, com um defeito estrutural a corrigir antes. A síntese propõe "renderizar sob demanda" e UI em DOM, mas no axis toda a lógica de sala anda dentro do loop de quadros. Copiado como está, o convite NFC fica mudo e a sala para de funcionar quando a tela fica parada.

## 1. Contradições internas

**C1. Render sob demanda contra a lógica de sala presa ao rAF.** Esta é a mais grave.
- FATO: `game.js:702` chama `ns.native.syncInvite(this.mp.url)` a cada quadro, e só no PAIR.
- FATO: `game.js:706` chama `ns.coop.update(this, dt)` também a cada quadro, a partir do `requestAnimationFrame` de `main.js:55`.
- FATO: o convite no APK tem TTL de 3 s (NdefHceService.java:27-35).
- INFERÊNCIA: se o `room.js`, adaptado do `coop.js`, herdar esse modelo e o rAF parar numa tela parada (PAIR, lobby, partida esperando lance), três coisas param juntas:
  - a renovação do convite, e a tag responde `6A 82`;
  - o reenvio de `hello`/`lobby`/`start`/`mv`;
  - a detecção de `lost`.
- Os pings não param, porque o `net.js` usa `setInterval` próprio (net.js:250).
- A síntese não menciona isso. Correção: um tick lógico em `setInterval` (250–500 ms) para room, match e native, separado do render.

**C2. "webView.onPause() congela o JS" [F MainActivity.java:173-175] está errado.**
- FATO: o app chama só `webView.onPause()`. Não existe `pauseTimers()` no projeto (grep em android-nfc-bridge).
- Pela documentação do Android, `onPause` não pausa JavaScript; quem pausa é o `pauseTimers()`. Isso é de memória minha, não reabri a página.
- O que de fato para é o rAF. Os `setInterval` continuam, com throttling, até o sistema congelar o processo em cache.
- Consequência: a narrativa de que o anfitrião em segundo plano faz uma "pausa sem custo" e manda `st` na volta está montada sobre uma premissa errada. O comportamento real precisa de teste: o anfitrião pode continuar respondendo pings em segundo plano enquanto a lógica, se ficar no rAF, está parada.

**C3. "Animação ociosa cortada" contra a prévia do lobby "rodando em loop a captura do set".** A prévia exige render contínuo no lobby. É aceitável, mas precisa ser assumido explicitamente.

**C4. "Primeiro acesso: só **um** tabuleiro (é local)" contra o carrossel ◄TABULEIRO► com prévia.** Para pré-visualizar é preciso ter os dois tabuleiros. O cálculo de peso deveria somar os dois. O impacto é pequeno, cerca de +0,3 MB.

**C5. "Motor não conhece o set; perfis são dados" contra cambalhota, ola, pisão, confete, estilhaço e tombo.** Isso é código por comportamento, não parâmetro. São 7 eventos × 2 sets = 14 rotinas. A estimativa de 4–6 dias da F3 provavelmente subestima o trabalho.

**C6. Esforço do Plano A.** A síntese diz "C ≈12–19 dias, A ≈13–19". Se A é C mais 1 dia de 2D, o certo seria 13–20. É detalhe, mas o argumento comparativo é fraco: a diferença real entre A e C é a ordem dos riscos, não o número de dias.

## 2. Decisões sem base ou apoiadas em afirmação não verificada

**D1. `dev/duo.html` como bancada da F2.**
- FATO: o clientId não é persistido em iframe (net.js:35, 39-43, "Not in iframes").
- Consequência: a retomada (clientId do anfitrião em localStorage) e o reload do convidado **não podem ser testados no duo.html**. O "roteiro de tortura" fica só em aparelho real. Isso precisa constar no plano.

**D2. Keep-alive por GitHub Actions como mitigação do pause do Supabase.**
- Duas inferências estão empilhadas: que um SELECT via REST conta como atividade, e que o cron sobrevive (ele é desligado após 60 dias sem commit).
- É uma peça de infraestrutura extra para um jogo casual que pode ficar semanas parado.
- O modo de falha é silencioso: o convite simplesmente não conecta.
- Falta no MVP pelo menos uma mensagem de erro clara do tipo "servidor dormindo" e um procedimento manual de restauração no README.

**D3. Reconciliação "a lista mais longa vale".**
- Funciona só se o anfitrião aceitar **no máximo 1 ply** a mais, validado e na vez certa.
- Como está escrito, permite ao anfitrião adotar cegamente uma lista do convidado.
- Deve ser reescrita como: "o anfitrião aceita no máximo +1 lance legal do convidado; o resto vem do anfitrião".

**D4. "Convidado aceita `welcome` de qualquer página com o mesmo `gid`".**
- É razoável, mas o anfitrião no APK com clientId em localStorage cria um caso novo: o mesmo anfitrião aberto no APK **e** no Chrome do mesmo aparelho (o fluxo BAIXAR APP leva a isso), ou dois processos depois de um crash do renderer.
- Os dois "anfitriões" disputariam o mesmo `gid`.
- Basta uma regra: um `welcome` vale se trouxer `ply` maior ou igual ao último conhecido; se não, é ignorado.

**D5. Auto-reconexão do convidado sem gesto.**
- A rede de fato não exige gesto, mas o áudio (WebAudio/zzfx) e o giroscópio exigem.
- Depois do auto-reconnect no iOS, os sons ficam mudos até o primeiro toque.
- Falta um "toque para continuar" leve, ou destravar o áudio no primeiro toque no tabuleiro.

**D6. O giroscópio no WebView do APK não foi testado.** "Sempre concede" responde só à permissão, não à entrega dos eventos. O F0(b) precisa rodar **dentro do APK**, não no Chrome.

## 3. O que falta para um MVP jogável e testável em Android + iPhone

| Item | Situação na síntese | O que falta |
|---|---|---|
| Tick lógico fora do rAF | Ausente (C1) | `setInterval` para room, match e syncInvite |
| Falha no carregamento do module/importmap | Ausente | Timeout do `xadrez-ready` (ex.: 10 s) mostrando "recarregue / versão desatualizada". Sem isso, um 404 de cache misturado deixa a tela travada sem erro |
| Cache de assets | `?v=` só em JS | `.glb` e texturas também precisam de versão no nome ou de `?v=`, porque o cache do Pages é de 10 min (FATO: max-age=600) |
| Handshake de versão | PROTO 1 + versão do chess.js | Coberto. Incluir também a versão do formato dos sets: se o anfitrião tiver um set que o convidado não conhece, o convidado não consegue desenhar as peças dele |
| Sala ocupada, `bye`, deslocado | Herdado | Coberto |
| Wake lock e tela cheia | `immersive.js` copiado | O `wantAwake` precisa dos estados novos (PAIR, lobby, partida, overlay perdido). Citado, sem detalhar |
| Rotação no iPhone | Ausente | O APK trava em retrato (Manifest:26), mas o Safari do convidado gira. Decidir entre layout paisagem e overlay "gire o celular" |
| Anfitrião pelo navegador (iPhone, só QR) | Não decidido | O axis suporta. A retomada "clientId em localStorage dentro do APK" não cobre esse caso. Declarar se está fora do MVP |
| APK | Lista de renomeação herdada | Coberto: pacote, `UrlRules.GAME_PATH` + `UrlRulesTest`, `Type4TagTest`, AID sem mudança, keystore fora de `build/`, VIBRATE. Falta: `BACK_JS` com uma API DOM definida (ex.: `Xadrez.back()` devolvendo boolean) e a URL de download do APK no Pages |
| Testes do protocolo | Só duo.html e aparelho | `mv/ack/st/need` e a reconciliação são o código novo mais propenso a bug. Falta uma `dev/proto-test.html` que simule perda, duplicação e reordenação de mensagens, sem Node |
| Fim de partida por desconexão | Fora do MVP | Aceitável entre amigos. Falta o caminho de saída: depois de X min perdido, "encerrar sem resultado" para não ficar preso no overlay |

## 4. Onde a proposta viola "simplicidade, explicabilidade e eficiência"

- **Escopo visual do MVP:** são 14 rotinas de animação, partículas, confete, sorteio animado, prévia 3D animada no lobby e sets mistos no tabuleiro. A pergunta "isto é MVP?" se aplica. **Proposta:** MVP com 1 perfil de lance e 1 de captura por set, mais xeque e mate. Roque e promoção usam o lance comum. Cambalhota, ola e sorteio animado ficam para depois. O pedido de "cada set com suas animações" continua atendido.
- **Dois pipelines de asset:** o GLB do Clássico exige Node ou Blender, e o Brinquedo é procedural. É aceitável, porque o Brinquedo v0 vira o recuo do renderer, mas a F3 acumula os dois.
- **Keep-alive do Supabase:** peça operacional extra (ver D2).
- **Sets mistos:** aumentam o risco de legibilidade, que a própria síntese aponta como seu ponto mais fraco. O mais simples seria começar com "tudo no meu set" e ligar os sets mistos só se o F0(b) passar. A síntese faz o inverso.

## 5. Recomendação final

Concordo com o **Plano C**, com quatro mudanças:
1. **No F0(a),** o stub já deve ter o tick lógico em `setInterval` e a UI DOM parada, sem rAF, para provar que o convite NFC renova com a tela estática. É o teste que pega o C1.
2. **No F0(b),** rodar o teste de 3D, fps e giroscópio **dentro do APK**, além do iPhone.
3. **Na F2,** assumir que a retomada só se testa em aparelho (D1) e acrescentar a `proto-test.html`.
4. **Na F3,** cortar o escopo de animação como na seção 4 e deixar "peças do adversário no set dele" condicionado ao resultado do F0(b).

O motivo da concordância continua válido: os dois riscos que podem matar o projeto (NFC com o jogo dentro do app, e legibilidade e desempenho do 3D) são baratos de testar cedo e caros de descobrir tarde. O Plano A posterga o 3D, e o B posterga a rede.

## Ponto de menor confiança

O C2: que `WebView.onPause()` não pausa os timers de JS. Lembro da documentação do Android dizendo isso explicitamente ("does not pause JavaScript… use pauseTimers()"), mas não reabri a página nesta revisão. O congelamento de apps em cache no Android 14+ pode produzir o mesmo efeito na prática, depois de alguns segundos. O efeito real tem que ser medido no F0(a), com o anfitrião atendendo uma ligação.

**Arquivos conferidos:**
- `C:\Users\tiago.salviatto\OneDrive - Yandeh\Projetos Locais - Tiago\teste-claude\src\game.js` (linhas 696-715)
- `C:\Users\tiago.salviatto\OneDrive - Yandeh\Projetos Locais - Tiago\teste-claude\src\net.js` (linhas 33-49, 250)
- `C:\Users\tiago.salviatto\OneDrive - Yandeh\Projetos Locais - Tiago\teste-claude\src\main.js` (linhas 55, 68)
- `C:\Users\tiago.salviatto\OneDrive - Yandeh\Projetos Locais - Tiago\teste-claude\src\immersive.js` (linha 67)
- `C:\Users\tiago.salviatto\OneDrive - Yandeh\Projetos Locais - Tiago\teste-claude\android-nfc-bridge\src\com\axisinvaders\nfcbridge\MainActivity.java` (linhas 164, 174, 363; sem `pauseTimers`)

---

## Relatórios por frente

### Frente: conectividade

# Mecânica de conexão do axis-invaders, extraída para o xadrez 3D

## 0. Antes de tudo: o que foi e o que não foi testado

"Funciona muito bem" vale só para uma parte da cadeia.

- **Testado em celulares de verdade (10/12/2026):** o protótipo 0.1, que era um app NFC separado do jogo, chamado pelo Chrome. O iPhone encostou, abriu o convite no Safari e a partida em dupla começou (android-nfc-bridge/README.md:171-172; commit `eb4c1c5`).
- **Ainda não testado num celular:** as versões 0.2 e 0.3, em que o jogo roda dentro do app (WebView com `AxisNative.setInvite` a cada 1 s). Fontes: android-nfc-bridge/README.md:176-177 e o commit `db6d7e0` ("Not yet tested on a phone"). É exatamente este o modelo que você quer copiar para o xadrez.
- **Também não testado:** um Android como convidado lendo o NFC (TESTE-DUPLA.md:46-47).

Consequência: copiar o app 0.3 é razoável, mas o primeiro marco do xadrez deveria ser validar o NFC com o jogo dentro do app, antes de qualquer trabalho em 3D.

**Segundo ponto incômodo:** a autoridade da partida mora só na memória do anfitrião. Se a WebView do APK recarregar, a partida some. Isso inclui o caso em que o próprio app recria a WebView quando o renderer morre (MainActivity.java:347-369, que recarrega `GAME_URL` sem `?room=`). No axis isso custa uma fase. No xadrez custa uma partida de 20 minutos, então a persistência precisa ser nova (ver a seção 5).

Sobre as fontes: as buscas no histórico de conversas (sessão `local_4446fe81…`) devolveram só trechos curtos. As decisões abaixo vêm do código, dos READMEs e das mensagens de commit (`git log`), que registram o raciocínio em detalhe. "Observe mode", "presence" e "sala ocupada" não tiveram resultado útil na busca.

---

## 1. Fluxo ponta a ponta

### Transporte (FATO, src/net.js)
- **Conexão:** um WebSocket para `wss://<projeto>.supabase.co/realtime/v1/websocket?apikey=<anon>&vsn=1.0.0`, falando o protocolo Phoenix, sem SDK (net.js:95-99, 4-7).
- **Tópico:** `realtime:axis-<CÓDIGO>` (net.js:290).
- **Join (`phx_join`):** `broadcast:{self:false, ack:false}`, `presence:{enabled:false}`, `postgres_changes:[]`, `private:false` (net.js:107-122).
- **Escolha de design:** só Broadcast. Presence está desligado e não há tabela; quem fica na sala é decidido por `hello`/`full` na aplicação.
- **Envelope:** toda mensagem leva `_f` (clientId) e `_n` (pageNonce) (net.js:272).
  - O `clientId` fica no `sessionStorage` e sobrevive a reload. Não é guardado dentro de iframe (net.js:36-46).
  - O `pageNonce` muda a cada carga de página (net.js:49).
- **Trava no parceiro:** depois de `setPeer(id, nonce)`, só mensagens daquela página contam. A exceção é `hello`, que passa sempre (net.js:224-230, 322-328).
- **Respostas endereçadas:** `isForMe` compara `to === clientId` e `tn === pageNonce` (net.js:332-334).
- **Heartbeat:** um heartbeat Phoenix a cada 8 s. Se o anterior ficou sem resposta, o socket é dado como morto e reabre (net.js:16, 149-153).
- **Ping/pong de aplicação:** sai um ping quando o lado ficou 1,5 s sem enviar nada, e pelo menos um a cada 10 s para medir o RTT. Quem recebe responde `pong {t, to, tn}` (net.js:17, 232-239, 248-256).
- **Reconexão:**
  - backoff de 500 ms a 4 s (net.js:140-147);
  - prazo de 10 s para abrir e entrar (net.js:164);
  - nova tentativa de join em 1,2 s se o servidor responder "Initializing" (projeto frio) (net.js:197-205);
  - depois de 3 falhas, o `connect()` rejeita a promessa para a tela mostrar erro, e as tentativas continuam em segundo plano (net.js:143).
- **Volta do segundo plano:** se a aba ficou oculta mais de 3 s, abre um socket novo (net.js:21, 355-367).
- **Contrapressão:** com `bufferedAmount` acima de 64 KB, o envio é descartado (net.js:20, 271).
- **Debug:** `?net` na URL mostra status, RTT e mensagens/s (net.js:393-410).

### Mensagens de aplicação (FATO)

| Evento | Direção | Payload | Onde |
|---|---|---|---|
| `hello` | convidado → anfitrião | `{v:PROTO, name}`, repetido a cada 1,5 s até o welcome (3 s se a sala estiver ocupada) | coop.js:196-198, 355-359 |
| `welcome` | anfitrião → convidado | `{v, to, tn, name, world}` | coop.js:89-92; convidado 146-163 |
| `ver` | anfitrião → convidado | `{to, tn, v}` quando o PROTO é diferente; vira erro fixo "versão diferente…" | coop.js:64, 134-137, 148, 172 |
| `full` | anfitrião → convidado | `{to, tn}`: sala ocupada. Se o convidado já tinha entrado antes, significa que foi deslocado | coop.js:78, 167-171 |
| `lobby` | os dois | `{ship, ready}`, reenviado a cada 1 s no lobby | coop.js:200-205, 361-362 |
| `go` | anfitrião → convidado | tela atual, nomes, naves, placar, `g` (quem ocupa o lugar). A cada 1 s, ou 5 s em jogo | coop.js:250-276; aplicado em 279-325 |
| `adv` | convidado → anfitrião | pedido de "continuar", amarrado à tela e à fase | game.js:301-313 |
| `pause` | os dois | `{on, seq}`: o convidado numera, o anfitrião ecoa `pe` no snapshot | game.js:317-343; coopSync.js:17-19, 381-384 |
| `snap` / `in` | anfitrião ↔ convidado | estado e entrada, cerca de 10 Hz cada | coopSync.js:21-26 |
| `bye` | os dois | `{}` ao sair ou no `pagehide` (fora do bfcache) | coop.js:226, 395-397 |

### Handshake e regras de lugar na sala
- **Versão:** `PROTO = 2` (coop.js:15). Versões diferentes não pareiam, por desenho.
- **Lugar livre:** o lugar está livre se não há parceiro, se ele saiu, se é o mesmo convidado e está calado há pelo menos 4 s, ou se é outro id e o parceiro está perdido há mais de 15 s (coop.js:65-78; `LOST_AFTER=4`, `SEAT_GRACE=15`).
- **Silêncio:** o tempo de silêncio desconta o período em que a própria conexão do anfitrião estava caída (coop.js:70-71).
- **Início:** só o anfitrião dispara o início, quando os dois estão prontos e ninguém está perdido (coop.js:364-370).
- **Perda de conexão:** `mp.lost` vale quando o socket não está `joined` ou o parceiro está calado há mais de 4 s. O jogo congela atrás de um overlay e os dois voltam pausados (coop.js:345-352, 377-383; game.js:705-714, 1252-1275).
- **Reconexão do convidado:** ele manda `hello` imediatamente. O anfitrião responde `welcome` e `go` forçado (coop.js:184-189, 95).

### Quando o Safari recarrega (FATO, montado a partir do código)
1. O `pagehide` envia `bye`. O anfitrião marca `peerLeft` (coop.js:207-219, 395-397).
2. A página nova mantém o `clientId` (sessionStorage) e ganha outro `pageNonce`. A URL ainda tem `?room=`, então abre a tela CONVITE (main.js:48-49; game.js:261-265).
3. O jogador toca ENTRAR e informa o nome de novo (game.js:717-721, 621-629). O README avisa: "é só tocar em ENTRAR de novo" (README.md:137-138).
4. Sai um `hello`. Para o anfitrião é o mesmo convidado em outra página, e como `peerLeft` está marcado o lugar está livre: ele faz `setPeer(novo nonce)`, envia `welcome` e `go` forçado. O convidado volta para a partida com as naves que o anfitrião tem registradas (coop.js:289-297).
5. Uma aba duplicada (mesmo id, outra página ainda viva) recebe `full` (coop.js:72-78).

---

## 2. Código da sala, link, QR e ponte nativa (FATO)

- **Código:**
  - alfabeto `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (31 símbolos, sem 0/O/1/I/L), 6 caracteres, gerados com `crypto.getRandomValues` (net.js:22-31, 371);
  - cerca de 31⁶ ≈ 8,9×10⁸ combinações;
  - a leitura converte para maiúsculas e valida (net.js:373-389).
- **Link:** `location.origin + location.pathname + '?room=' + código` (net.js:381-383). Funciona em Pages, localhost e LAN. Ao sair, `clearInviteUrl` tira o `?room=` com `replaceState` e preserva flags como `?portrait` (coop.js:233-241).
- **QR:**
  - biblioteca qrcode-generator 1.4.4 (MIT) em `src/vendor/qrcode.js` (commit `d8155be`);
  - `qrcode(0,'M')`: versão automática, correção de erro M, modo byte com UTF-8, margem de 4 módulos, cache de uma entrada (qr.js:7-73);
  - desenhado no canvas com módulos de 6 px no celular e 5 px no PC, sem suavização (game.js:1153-1158).
- **Ponte `window.AxisNative`** (native.js), sem efeito no navegador:
  - `syncInvite(url)` é chamado a cada quadro, mas só repassa `setInvite` quando a URL muda ou depois de 1 s. Quem chama: game.js:702, apenas no estado PAIR;
  - `clearInvite()` roda em qualquer outro estado (game.js:703), e só se havia convite;
  - `nfcState()` devolve `on|off|none|nohce`, com cache de 1 s (native.js:44-50);
  - `openNfcSettings()` zera esse cache (native.js:52);
  - UI do anfitrião: no app mostra "ENCOSTE O OUTRO CELULAR", ou "LIGAR NFC" se o NFC estiver desligado; no Chrome do Android mostra "BAIXAR APP" com `APK_URL`; nos demais casos, só o QR (game.js:1161-1200, 26).
- **`immersive.js`:** no navegador, o primeiro `click` pede tela cheia e trava em retrato (só Android; o Safari do iPhone não tem tela cheia de página). O Wake Lock é renovado a cada 1 s enquanto existe sala ou partida (immersive.js:4-67).

---

## 3. App Android

### Como funciona (FATO)
- **Activity:** WebView em tela cheia com `GAME_URL`. JS e DOM storage ligados, sem acesso a arquivos. User agent ganha o sufixo `AxisInvadersApp/<versão>`. A ponte é adicionada antes do primeiro load (MainActivity.java:239-273).
- **Só o jogo abre dentro do app:** `isGameUrl` exige https, o host certo, sem porta e path `/axis-invaders/`. O resto vai para o navegador; esquemas que não são http(s) são bloqueados (MainActivity.java:285-327). Downloads também vão para o navegador.
- **Botão voltar:** `BACK_JS` olha `window.AxisInvaders.game.state==='menu'` e chama `input.trigger('back')` (MainActivity.java:55-58).
- **Offline:** página própria com toque para tentar de novo (MainActivity.java:61-67).
- **Convite ativo:**
  - só aceito com o app na tela, guardado por `inviteLock` e `onScreen` (MainActivity.java:483-500);
  - apagado no `onCreate` e no `onStop` (MainActivity.java:105, 195-203);
  - TTL de 3 s em memória: se o jogo parar de renovar, a tag fica muda (NdefHceService.java:27-35, 45-48).
- **HCE Type 4:**
  - AID NDEF padrão `D2760000850101`, categoria `other`, `requireDeviceUnlock="false"` (apduservice.xml);
  - Type4Tag é Java puro: SELECT do AID, depois arquivo CC E103, depois arquivo NDEF E104, depois READ BINARY. A tag é só leitura. O arquivo NDEF é preenchido com zeros até 0x400 bytes, e a mensagem é um único registro URI com prefixo 0x04 (`https://`) (Type4Tag.java);
  - sem convite, a resposta é `6A 82`;
  - a tag só é reconstruída num SELECT por nome, nunca no meio de uma leitura (NdefHceService.java:98-104).
- **NFC:**
  - `setPreferredService` no `onResume`, `unsetPreferredService` no `onPause`;
  - no Android 15+ (API 35), `setDiscoveryTechnology(FLAG_READER_DISABLE, FLAG_LISTEN_KEEP)` desliga o modo leitor e o celular só escuta como tag. Isso é desfeito no `onPause` (MainActivity.java:396-428, 177-190);
  - um receiver `EXPORTED` acompanha liga/desliga do NFC pelo Quick Settings (MainActivity.java:84-97, 430-449);
  - manifest: `uses-feature nfc.hce required=true`, retrato, `singleTop`, `configChanges` amplo para a WebView não recarregar (AndroidManifest.xml).

### Lista exata do que muda para o xadrez (nomes são sugestões)

| Onde | Hoje | Xadrez |
|---|---|---|
| Pacote (manifest, pasta `src/com/...`, linha `package` dos 4 .java e dos 2 testes, `build.ps1:32 $PackageName`) | `com.axisinvaders.nfcbridge` | `com.tiagosalviatto.xadrez` (pacote novo instala ao lado do axis) |
| `versionCode`/`versionName` | 3 / 0.3 | 1 / 0.1 |
| `MainActivity.GAME_URL`, `GAME_PATH`, `isGameUrl` (`"/axis-invaders"`) | `/axis-invaders/` | `https://tiagosalviatto.github.io/xadrez/`, `/xadrez/` |
| `BACK_JS` | `window.AxisInvaders`, `state==='menu'`, `input.trigger('back')` | namespace e API do xadrez (ex.: `window.Xadrez`) |
| `OFFLINE_HTML` | texto | igual, só ajustar o texto |
| Nome da ponte (`addJavascriptInterface`, classe interna, `native.js`) | `AxisNative` | `XadrezNative` |
| User agent | `AxisInvadersApp/` | `XadrezApp/` |
| `NdefHceService.TAG`, `PREFS`, `LEGACY_KEY_URL` | `AxisHCE`, `axis_nfc`, legado da 0.1 | `XadrezHCE`, `xadrez_nfc`; remover o legado |
| `UrlRules.GAME_PATH` + `UrlRulesTest` (URLs `axis-invaders` fixas em dezenas de casos) e `Type4TagTest.DEFAULT_URL` | axis | xadrez |
| `strings.xml`, ícones `mipmap-*`, `colors.xml` | Axis | "Xadrez 3D" |
| `build.ps1`: nome do APK, caminhos dos testes | `axis-nfc-bridge.apk` | `xadrez.apk` |
| `game.js APK_URL` | `.../axis-invaders/android-nfc-bridge/apk/...` | `.../xadrez/android/apk/xadrez.apk` |
| Keystore | `build\debug.keystore`; `build/` está no .gitignore, então ela não é versionada | guardar fora de `build/` (ex.: `android/keystore/`, fora do git, com backup). Se ela se perder, o Android recusa a atualização (README do app:99) |

**Copiar sem mudar:**
- `Type4Tag.java`, exceto a linha `package`;
- a lógica do `NdefHceService`;
- o ciclo de vida, a parte de NFC e o modo imersivo da `MainActivity`;
- `apduservice.xml`: o AID é o padrão do NFC Forum e não pode mudar;
- `styles.xml`;
- as 7 etapas do `build.ps1`;
- o alfabeto e o tamanho do código da sala em `UrlRules`.

### Compilação no PC do Tiago, sem Gradle (FATO, conferido no disco)
- **Ferramentas:**
  - JDK: `C:\Users\tiago.salviatto\android-spike\jdk-17.0.21.1+2`;
  - SDK: `C:\Users\tiago.salviatto\android-spike\sdk`, com `platforms\android-35` e `build-tools\35.0.0` presentes;
  - minSdk 26, targetSdk 35.
- **Comandos:**
  - testes: `.\build.ps1 -Test -Jdk <jdk>`;
  - APK: `.\build.ps1 -Jdk <jdk> -Sdk <sdk>`;
  - se o Windows bloquear scripts: `powershell -ExecutionPolicy Bypass -File ...`.
- **Etapas:** aapt2 compile, aapt2 link, javac (bytecode Java 8), d8, `jar --update` (classes.dex), zipalign, apksigner. O script também confere que `resources.arsc` não está comprimido (build.ps1:162-231).
- **Rede corporativa:** o sdkmanager precisa de `SDKMANAGER_OPTS=-Djavax.net.ssl.trustStoreType=Windows-ROOT` (README do app:81-82).

---

## 4. Supabase

- **Credenciais (FATO):** `src/config.js:9-10`, projeto `hnftwdrnoyxhwrxkunep`, com a anon key (pública por desenho).
- **Recursos usados:**
  - Realtime: só Broadcast, em canal público. Presence desligado, sem tabela para a dupla (net.js:113-118);
  - REST: tabelas `scores` e `stage_scores` para os rankings (README.md:191-193).
- **Limites do plano Free** (supabase.com/docs/guides/realtime/limits e supabase.com/pricing, consultados em 12/12/2026):
  - 200 conexões simultâneas;
  - 100 mensagens/s;
  - 100 joins/s;
  - Presence: 20 mensagens/s;
  - payload de broadcast: 256 KB;
  - 2 milhões de mensagens/mês;
  - 2 projetos Free ativos;
  - projeto Free pausa depois de 1 semana sem atividade.
- **Cobrança:** "Each broadcast message counts as one message sent plus one message per subscribed client that receives it" (supabase.com/docs/guides/platform/manage-your-usage/realtime-messages). Numa sala de 2 com `self:false`, isso dá **2 mensagens cobradas por envio**. A página não diz se heartbeats e joins contam.

### Consumo por partida (INFERÊNCIA, a partir dos parâmetros do código)
- **Manutenção da conexão:** com `PING_MS=1500`, um lado acaba puxando o ritmo (o pong de um zera o relógio do outro). São cerca de ping + pong a cada 1,5 a 2 s: 1 a 1,3 envios/s, ou seja, **2 a 2,7 mensagens cobradas/s por sala**.
- **Partida de 20 min com 80 lances:**
  - manutenção: cerca de 2,4 a 3,2 mil;
  - lances e acks: cerca de 0,3 mil;
  - lobby de 1 min, com `lobby` a cada 1 s nos dois lados: cerca de 0,24 mil;
  - **total: cerca de 3 a 4 mil cobradas, o que dá uns 500 a 650 partidas/mês no Free.**
- **Comparação:** o axis gasta cerca de 18 envios/s, ou 36 cobradas/s, o que fecha com os "15 a 30 h/mês" do README.md:152-155.
- **Se o xadrez relaxar os tempos:** `PING_MS` de 4 a 5 s e `LOST_AFTER` de 10 a 12 s cortariam o custo por partida para cerca de 1 mil (perto de 2 mil partidas/mês), em troca de detectar a queda do parceiro mais devagar.

### Usar o mesmo projeto do axis?
- **Tecnicamente funciona:** basta mudar o prefixo do tópico (`realtime:xadrez-<CÓDIGO>`) e começar o PROTO próprio em 1. Não há mistura de mensagens.
- **Riscos para o axis:**
  1. Cota compartilhada (2 M/mês, 100 msg/s, 200 conexões). Uma hora de axis em dupla já gasta cerca de 130 mil.
  2. Estourar a cota afeta também os rankings do axis (README.md:155).
  3. Se alguém desligar "Allow public access" no Realtime do projeto, os dois jogos param, porque usam `private:false` (supabase.com/docs/guides/realtime/settings).
- **Vantagem de compartilhar:** a atividade de um jogo evita que o projeto pause por inatividade.
- **Recomendação:** usar um projeto Free separado se a segunda vaga estiver livre, para isolar falhas. Se não estiver, reutilizar com prefixo próprio e conferir o uso no painel. Eu não sei quantos projetos o Tiago já tem.

---

## 5. O que copiar e o que reescrever

| Módulo | Destino |
|---|---|
| `net.js` | Quase literal. Mudar o namespace, o prefixo `axis-` (net.js:290), a chave `axis-invaders-client` (net.js:37) e, opcionalmente, `PING_MS`. Não tem dependências e funciona com qualquer stack 3D. |
| `qr.js` + `vendor/qrcode.js` | Literal, mudando só o namespace. |
| `native.js` | Literal, trocando o nome da ponte. |
| `immersive.js` | Quase literal. O `wantAwake` usa estados do axis. Inferência: o mesmo toque em ENTRAR é o lugar para pedir `DeviceOrientationEvent.requestPermission()` no iOS (giroscópio). Avisar quem cuida do pilar 2. |
| `coop.js` | Reaproveitar o esqueleto (hello/welcome/ver/full, regras de lugar, lobby, bye, perdido/bloqueado, reconexão). Remover `world`/`setView`, naves, `SYNCED`, `go` e `adv`. O lobby passa a ter `{set, tabuleiro, nome, ready}`. |
| `coopSync.js` | Descartar. Era snapshot de ação em tempo real a 10 Hz. |
| `dev/duo.html` | Literal: dois iframes, anfitrião à esquerda. |

### Protocolo de lances mínimo e robusto (PROPOSTA)
- **Autoridade:**
  - o anfitrião é dono da ordem e do registro oficial;
  - os dois lados validam os lances com a mesma biblioteca de regras (ex.: chess.js; a licença deve ser confirmada por quem cuida da stack);
  - o histórico oficial é uma **lista de lances em UCI**, não só a FEN, porque a lista guarda repetição, animação e PGN;
  - a FEN vai junto como checagem.
- **Identificadores:**
  - `gid`: id aleatório da partida, para que uma revanche na mesma sala não misture com mensagens atrasadas;
  - `ply`: número do lance, que serve de chave de idempotência.
- **Mensagens:**
  - `start {gid, white:'host'|'guest', nomes, sets, tabuleiro}`: anfitrião → convidado, repetida a cada 1 s até o `ack`;
  - `mv {gid, ply, uci}`: quem jogou → o outro, reenviada a cada 1 s até o `ack {gid, ply}`;
  - `st {gid, ply, moves[], fen, result}`: o anfitrião envia ao responder um `hello` com a partida em andamento, depois de uma reconexão, ao receber `need` e quando detecta divergência;
  - `end {gid, result, reason}`, `offer`/`reply` (proposta de empate), `resign`, `rematch`.
- **Regras:**
  - **Lance do convidado:** ele aplica e anima localmente de forma otimista e envia `mv`. O anfitrião aceita se `ply = seu ply + 1` e o lance é legal. Se for o mesmo `ply` com a mesma UCI já registrada, responde `ack` de novo (idempotência). Em qualquer outro caso responde `st`, e o convidado desfaz e reaplica. Isso só acontece em dessincronia.
  - **Lance do anfitrião:** o convidado valida contra o próprio estado. Se o lance for ilegal ou o `ply` não bater, ele envia `need` e recebe `st`. Se o próprio `st` trouxer um lance ilegal, o erro é tratado como versão diferente.
  - **Divergência silenciosa:** a cada cerca de 10 s, o anfitrião manda junto `ply` e um hash da FEN.
  - **Persistência (o que o axis não tem):** os dois gravam `{code, gid, role, moves, nomes, sets, cores}` no `localStorage` a cada lance. Ao abrir o app ou a página com uma partida inacabada de menos de 24 h, aparece "RETOMAR". O anfitrião reabre o mesmo código de sala e o `hello` do convidado faz o resto.
  - **Relógio:** só se o MVP tiver relógio. Nesse caso ele fica no anfitrião, com o tempo restante de cada lado enviado em cada `ack`/`st`. Sem relógio, a pausa do axis não tem uso.

---

## 6. Armadilhas registradas

1. **iPhone não convida por NFC.** A Apple não deixa apps comuns emularem tag; o iPhone anfitrião usa o QR (README.md:126-128). Também não existe Web NFC que faça o celular virar tag, e é por isso que o app existe (commit `d34c738`).
2. **Leitura no iPhone:** desbloqueado, fora da Câmera e da Wallet, antena no topo da traseira, cerca de 2 s encostado. Plano B: o "Leitor de Tags NFC" da Central de Controle. A automação de Atalhos não funciona, porque o Android usa um ID aleatório a cada toque (android-nfc-bridge/README.md:123-158; TESTE-DUPLA.md:39-43).
3. **O deep link `axisnfc://` falhava ao entregar a sala** (era preciso copiar e colar a URL). Isso motivou colocar o jogo dentro do app (commit `db6d7e0`). Não usar deep link.
4. **No Android 15+ o celular também lê NFC:** é preciso pausar o leitor com `setDiscoveryTechnology` e desfazer no `onPause`.
5. **Ligar o NFC pelo Quick Settings não pausa a activity:** por isso existe o receiver. E ele precisa ser `EXPORTED`, porque o broadcast vem do processo NFC (MainActivity.java:436-441).
6. **Cache do GitHub Pages:** `Cache-Control: max-age=600`, conferido com curl hoje. Toda versão precisa mudar o `?v=` de todos os arquivos (index.html:7-10; README.md:195-197). O `index.html` em si pode ficar até 10 min velho, inclusive no app. Inferência: se a stack do xadrez usar ES modules, os `import` internos não carregam `?v=`, e vai ser preciso um import map versionado ou um bundle.
7. **Versões diferentes não pareiam** (PROTO). Depois de publicar, os dois recarregam; no app, é preciso tirá-lo dos recentes (README.md:118-122, 140-141).
8. **Recarga do Safari:** volta para a sala, mas exige tocar em ENTRAR e digitar o nome de novo. No xadrez, vale pular o nome se ele já estiver salvo.
9. **Projeto frio:** o primeiro join responde "Initializing" e é tratado como transitório. Um projeto Free pausado por inatividade derruba tudo.
10. **APK fora da loja:** "Baixar mesmo assim", permissão de "instalar apps desconhecidos" e Play Protect (TESTE-DUPLA.md:20-25).
11. **Duas abas lado a lado no PC não funcionam**, porque o `requestAnimationFrame` pausa na aba oculta. Por isso existe o `dev/duo.html` com iframes.

**Ponto de menor confiança:** os dois apps instalados no mesmo Android (axis e xadrez) vão registrar o mesmo AID `D2760000850101` na categoria `other`. Minha inferência é que o `setPreferredService` do app em primeiro plano resolve o conflito e que não aparece seletor quando o iPhone lê. Eu não verifiquei isso, e o comportamento de conflito de AID varia entre fabricantes. Precisa de teste com os dois instalados; se falhar, a saída é desinstalar o app do axis no celular anfitrião.

Fontes web: [Realtime Limits](https://supabase.com/docs/guides/realtime/limits) · [Pricing](https://supabase.com/pricing) · [Realtime messages (cobrança)](https://supabase.com/docs/guides/platform/manage-your-usage/realtime-messages) · [Realtime Settings](https://supabase.com/docs/guides/realtime/settings.md) · [Realtime Authorization](https://supabase.com/docs/guides/realtime/authorization)

Arquivos lidos, todos em `C:\Users\tiago.salviatto\OneDrive - Yandeh\Projetos Locais - Tiago\teste-claude\`: `src\net.js`, `src\coop.js`, `src\coopSync.js`, `src\native.js`, `src\immersive.js`, `src\qr.js`, `src\config.js`, `src\main.js`, `src\game.js`, `index.html`, `dev\duo.html`, `README.md`, `TESTE-DUPLA.md`, `android-nfc-bridge\*`.

#### Verificação adversarial: conectividade

**Resumo:** O relatório é confiável no essencial. As referências de código que conferi batem, com pequenas imprecisões de linha. Encontrei três problemas que mudam decisões.

(1) A proposta "RETOMAR", em que o anfitrião reabre a sala e o hello do convidado resolve o resto, não funciona com o net.js copiado quase literal. O convidado fica travado no clientId+pageNonce da página antiga do anfitrião (net.js:227-228). Ele descarta o welcome da página nova e, já em partida, não reenvia hello: coop.js:356 só envia com !mp.welcomed e coop.js:187 só depois de um reconnect do próprio socket. Além disso, numa WebView recriada o anfitrião perde o sessionStorage e ganha outro clientId. Então a regra de trava precisa mudar, por exemplo aceitando um welcome de anfitrião com o mesmo `gid`. Sem isso, a persistência proposta não fecha o ciclo.

(2) A recomendação de usar "projeto Supabase separado" ignora a pausa por inatividade. O critério oficial é atividade de banco, e um projeto só de Broadcast, sem tabela, provavelmente pausa em 7 dias. O relatório também deu como certo que a atividade de um jogo segura o outro, e isso não está comprovado.

(3) O ponto de menor confiança do próprio relatório (AID duplicado em dois apps) tem respaldo na documentação oficial: o setPreferredService do app em primeiro plano se sobrepõe à resolução de conflito. Ainda precisa de teste em aparelho, mas deixa de ser um risco aberto.

Correções menores: o custo da manutenção fica no topo da faixa (cerca de 2,7 mensagens cobradas/s, ou seja, uns 500 jogos/mês, não 650). No reload do Safari o nome já vem preenchido. O resetDiscoveryTechnology no onPause é redundante pela documentação.

A recomendação de validar o NFC com o jogo dentro do app (0.2/0.3) antes de qualquer 3D está correta e bem fundamentada.

Ponto de menor confiança desta verificação: que um projeto Free só com Realtime Broadcast pause por inatividade. Nenhuma fonte testa o Realtime especificamente. A inferência vem da resposta da equipe Supabase de que só conta atividade de banco.

- **[confirmado]** Só o protótipo 0.1 (app NFC separado) foi testado em celular; as versões 0.2/0.3 (jogo dentro da WebView) não foram testadas. _Evidência:_ android-nfc-bridge/README.md:171-177 ("As versões 0.2 (jogo dentro do app) e 0.3 (ícone) ainda não foram testadas num celular"); commit db6d7e0: "Not yet tested on a phone (app, in-app invite, browser full screen)"; eb4c1c5 registra o teste do fluxo 0.1.
- **[confirmado]** Quando o renderer morre, o app recria a WebView e recarrega GAME_URL sem ?room=, e a partida some. _Evidência:_ MainActivity.java:347-369 (webView.loadUrl(GAME_URL) na linha 365, com GAME_URL fixo na linha 51). Agravante não citado: a WebView nova perde o sessionStorage, então o anfitrião volta com outro clientId (net.js:36-46).
- **[refutado]** Persistência proposta: o anfitrião reabre o mesmo código de sala e o hello do convidado faz o resto. _Evidência:_ net.js:227-228: depois do setPeer, só passam mensagens do mesmo _f e _n, com exceção do hello, e o welcome da nova página do anfitrião é descartado. coop.js:356: o convidado só reenvia hello com !mp.welcomed. coop.js:184-189: em partida (started), só reenvia depois do reconnect do próprio socket. O convidado fica 'perdido' para sempre.. Correção: Para retomar uma partida depois de reload ou recriação do anfitrião, é preciso mudar a trava de parceiro no convidado. Opções: aceitar welcome/st de qualquer página que traga o mesmo gid e código, ou fazer o convidado voltar a mandar hello periodicamente enquanto mp.lost. Além disso, o clientId do anfitrião deve ficar em localStorage, e não em sessionStorage.
- **[confirmado]** Transporte: WebSocket Phoenix vsn 1.0.0 sem SDK, tópico realtime:axis-<CÓDIGO>, join com broadcast self:false, presence desligado, private:false; heartbeat de 8 s; ping depois de 1,5 s de silêncio; backoff de 500 ms a 4 s; prazo de 10 s; descarte acima de 64 KB. _Evidência:_ net.js:16-23, 95-99, 107-122, 140-153, 164, 248-256, 269-272, 290.
- **[confirmado]** Handshake hello/welcome/ver/full, PROTO=2, LOST_AFTER=4, SEAT_GRACE=15, regras de lugar e início disparado só pelo anfitrião. _Evidência:_ coop.js:15-23, 60-96, 146-172, 364-370.
- **[corrigido]** Reload do Safari: o jogador toca ENTRAR e informa o nome de novo. _Evidência:_ game.js:58-59 e 121 (o nome é salvo em localStorage); game.js:604-613 (openNameEntry preenche nameInput.value = this.playerName). Correção: O jogador toca ENTRAR e confirma o nome, que já vem preenchido. São dois toques e nada a digitar.
- **[confirmado]** Limites do Supabase Free: 200 conexões, 100 msg/s, 100 joins/s, Presence 20 msg/s, payload de 256 KB, 2 M mensagens/mês, 2 projetos ativos, pausa depois de 1 semana sem atividade. _Evidência:_ https://supabase.com/docs/guides/realtime/limits e https://supabase.com/pricing (consultados em 12/12/2026): 'Limit of 2 active projects', 'Free projects are paused after 1 week of inactivity', '2 Million included'.
- **[confirmado]** Cobrança: cada broadcast conta 1 envio + 1 por cliente inscrito que recebe, ou seja, 2 por envio numa sala de 2 com self:false; a página não diz se heartbeat e join contam. _Evidência:_ https://supabase.com/docs/guides/platform/manage-your-usage/realtime-messages: 'Each broadcast message counts as one message sent plus one message per subscribed client that receives it'. A página não fala de heartbeat nem de join. No Free não há cobrança de excedente: há aviso por e-mail e período de carência..
- **[corrigido]** Consumo de manutenção: 1 a 1,3 envios/s (2 a 2,7 cobradas/s); partida de 20 min custa 3 a 4 mil, o que dá 500 a 650 partidas/mês. _Evidência:_ net.js:248-256 e 232. Com timers de 500 ms e fase fixa, o lado que pinga primeiro lidera de forma estável: o ping dele sai exatamente a cada 1,5 s (ele sempre cai num tick), e o pong zera o relógio do outro antes que este chegue a 1,5 s. Isso dá 2 envios a cada 1,5 s = 1,33 envio/s = 2,67 cobradas/s.. Correção: Use o topo da faixa: cerca de 3,2 mil de manutenção, cerca de 3,8 mil por partida e cerca de 520 partidas/mês, sem contar heartbeats caso eles contem. Com PING_MS de 5 s, fica perto de 1,3 mil por partida.
- **[corrigido]** Usar projeto separado. Vantagem de compartilhar: a atividade de um jogo evita a pausa do projeto. _Evidência:_ https://supabase.com/docs/guides/platform/free-project-pausing ('does not receive sufficient user database activity'); resposta da equipe Supabase em https://github.com/orgs/supabase/discussions/33121 de que contam queries e transações, não conexões. Correção: Um projeto separado só de Broadcast, sem queries ao banco, provavelmente pausa depois de 7 dias sem uso, e o convite falha. Se for separado, inclua uma tabela usada de verdade (histórico de partidas, por exemplo) ou um keep-alive agendado. No projeto compartilhado, quem segura a atividade são os rankings do axis (REST/DB), não o Realtime.
- **[confirmado]** Desligar 'Allow public access' derruba os dois jogos, porque eles usam private:false. _Evidência:_ https://supabase.com/docs/guides/realtime/settings: com Disabled, 'Clients that don't set config.private to true are rejected with PrivateOnly'; o padrão é Enabled.
- **[confirmado]** Cache do GitHub Pages: Cache-Control max-age=600. _Evidência:_ curl -I https://tiagosalviatto.github.io/axis-invaders/ em 12/12/2026: 'Cache-Control: max-age=600'; index.html:7-10. /xadrez/ responde 404 hoje (não publicado, como esperado).
- **[corrigido]** Android 15+: setDiscoveryTechnology(FLAG_READER_DISABLE, FLAG_LISTEN_KEEP) desliga o leitor e precisa ser desfeito no onPause. _Evidência:_ MainActivity.java:177-190 e 412-427; https://developer.android.com/reference/android/nfc/NfcAdapter#setDiscoveryTechnology: 'A request made with an Activity is cleared when that Activity is no longer in the foreground'. Correção: A API e as flags existem como descrito. Pela documentação, o desfazer no onPause é automático, então o resetDiscoveryTechnology é redundante, mas inofensivo. Mantê-lo como defesa contra variação de fabricante é razoável. Só não é 'obrigatório'.
- **[confirmado]** Ponto de menor confiança do relatório: com axis e xadrez instalados e o mesmo AID D2760000850101 em 'other', o setPreferredService do app em primeiro plano resolve o conflito sem seletor. _Evidência:_ https://developer.android.com/develop/connectivity/nfc/hce, seção 'AID conflict resolution': sem preferência, 'Android asks the user which service to invoke'; com preferência, 'This foreground app preference overrides the AID conflict resolution'. O código chama setPreferredService no onResume (MainActivity.java:404-410)..
- **[confirmado]** Convite ativo com TTL de 3 s, só aceito com o app na tela, apagado em onCreate/onStop; tag reconstruída só no SELECT por nome; 6A 82 sem convite; AID em 'other' com requireDeviceUnlock=false. _Evidência:_ NdefHceService.java:25-35, 45-48, 77-85, 98-104; MainActivity.java:105, 195-203, 483-500; res/xml/apduservice.xml:5-9.
- **[confirmado]** syncInvite é chamado a cada quadro só no estado PAIR; clearInvite nos demais estados; nfcState em cache de 1 s. _Evidência:_ game.js:702-703; native.js:28-50.

**Lacunas apontadas:**
- Retomada depois de queda do ANFITRIÃO: o relatório trata a persistência como se bastasse localStorage, mas o protocolo herdado não deixa o convidado aceitar um anfitrião 'novo'. Isso também vale quando o Android mata o app em segundo plano, por exemplo quando o anfitrião atende uma ligação durante 20 minutos de partida. Precisa de desenho explícito: epoch/gid aceito na trava e clientId do anfitrião em localStorage.
- Ciclo de vida do anfitrião em segundo plano: onPause chama webView.onPause() (MainActivity.java:173-175), o que pausa timers e JS da WebView. Uma partida de xadrez longa tem muito mais chance de o anfitrião trocar de app do que o axis. O relatório não estima esse efeito nem propõe nada para ele.
- Keep-alive do projeto Supabase, se for separado: um projeto só de Realtime Broadcast provavelmente pausa em 7 dias sem atividade de banco.
- Validação de lances pelos dois lados com chess.js: o relatório não verifica a licença (BSD-2-Clause, segundo o repositório; não conferi aqui), o tamanho, nem se dá para carregar sem build (ESM em vez de script global). Isso conflita com a regra 'sem build, namespace global' quando o próprio relatório avisa que ES modules quebram o esquema ?v=.
- Convidado Android lendo o NFC de outro Android: continua não testado (TESTE-DUPLA.md:46-47). Leitura em segundo plano no Android exige tela desbloqueada e NFC ligado, e deve abrir o Chrome. Vale incluir no primeiro marco de teste.
- iOS: o pedido de DeviceOrientationEvent.requestPermission precisa de gesto do usuário. A sugestão de pedir no toque em ENTRAR serve para o convidado, mas o anfitrião iPhone (que usa QR) e o reload do Safari exigem um novo pedido, e a permissão concedida não vale entre recargas da página de forma garantida. Precisa ser verificado pela frente 3D.
- Relógio de xadrez com o anfitrião autoritativo: com a WebView pausada em segundo plano (webView.onPause), o relógio do anfitrião para de contar. O relatório não aborda isso.

---

### Frente: design-xadrez

# Frente: design de xadrez digital (celular, 3D) e biblioteca de regras

**O que mais pesa:** o maior risco do pilar 2 é a legibilidade e o toque num tabuleiro 3D em retrato, e não a animação. Num celular de cerca de 393 px de largura, cada casa tem uns 47 px de largura. Com perspectiva, a altura visível encolhe e as peças altas escondem as casas de trás. Os relatos de usuários de apps 3D falam sempre das mesmas coisas: peça difícil de ver, difícil de acertar no toque, câmera que precisa ser reajustada. A solução que eles adotam é "mudar para vista de cima", o que é um remendo. O MVP precisa resolver isso já na câmera padrão.

Uma ressalva sobre o próprio produto: como o convite é por NFC, os dois jogadores estão fisicamente juntos pelo menos no começo da partida. Isso diminui o valor de relógio, chat e regras rígidas de abandono. Essa ressalva é uma INFERÊNCIA, mas muda o que entra no MVP.

---

## 1. Padrões de UX priorizados

### DEVE ter (MVP)

| # | Padrão | Por quê e fonte |
|---|---|---|
| D1 | **Mover tocando na peça e depois no destino**, com destino válido só se o lance for legal. Tocar em outra peça sua troca a seleção; tocar fora cancela. | FATO: o app do chess.com aceita tocar e tocar ou arrastar ([support.chess.com/8708726](https://support.chess.com/en/articles/8708726-how-do-i-make-moves-in-live-chess)). No app do lichess, o padrão é `pieceShiftMethod: either` ([lichess-org/mobile board_preferences.dart](https://raw.githubusercontent.com/lichess-org/mobile/main/lib/src/model/settings/board_preferences.dart), lido em 12/12/2026). INFERÊNCIA: em 3D, tocar e tocar é mais confiável que arrastar, porque arrastar exige projetar o dedo no plano do tabuleiro. Por isso tocar e tocar é o modo principal. |
| D2 | **Mostrar os lances legais** da peça selecionada: ponto para casa vazia, anel para captura. | FATO: padrão `showLegalMoves: true` no lichess mobile (mesmo arquivo) e `movable.showDests: true` no chessground ([state.ts](https://raw.githubusercontent.com/lichess-org/chessground/master/src/state.ts)). O chess.com também liga por padrão para contas novas ([support.chess.com/8708625](https://support.chess.com/en/articles/8708625-how-do-i-turn-on-off-the-legal-moves-dots-on-the-board)). |
| D3 | **Destaque do último lance** (casa de origem e de destino), visível para os dois jogadores. | FATO: `highlight.lastMove: true` no chessground e `boardHighlights: true` no lichess mobile. INFERÊNCIA: com dois aparelhos, é assim que o jogador percebe o lance do adversário. |
| D4 | **Destaque de xeque** no rei, com brilho vermelho, som e vibração. | FATO: `highlight.check: true` no chessground. |
| D5 | **Animar o lance do adversário** também, e não só o próprio. | FATO: o chessground anima as peças por padrão, com `animation.duration: 200` ms ([state.ts](https://raw.githubusercontent.com/lichess-org/chessground/master/src/state.ts)). |
| D6 | **Animações curtas que não travam o jogo.** O estado muda na hora e a animação é só visual. Tocar na tela adianta a animação. | FATO: a NN/g recomenda 100–500 ms, com teto de 400 ms para movimentos grandes, e diz que a partir de 500 ms a animação "starts to feel like a real drag" ([nngroup.com/articles/animation-duration](https://www.nngroup.com/articles/animation-duration/)). FATO: há queixas no chess.com de ter que esperar a animação acabar antes de poder jogar de novo, e reviews de Battle Chess dizem que as animações repetidas cansam (busca na web em 12/12/2026: fórum chess.com, [pocketgamer](https://www.pocketgamer.com/battle-chess/review/), [MobyGames](https://www.mobygames.com/game/1950/battle-chess/reviews/)). Não confirmei se Battle Chess: Game of Kings tem opção de pular. |
| D7 | **Escolha de promoção** num seletor 2D sobre o tabuleiro, com a dama primeiro e maior. Nada de promover sozinho para dama no MVP. | FATO: o lichess tem "Promover para dama automaticamente: Nunca / Ao pré-mover / Sempre". A fonte é secundária: um guia da ICCA de 2020–21 e posts de fórum, não verifiquei a página atual. INFERÊNCIA: sem relógio, sempre perguntar é o mais claro. |
| D8 | **Roque** feito tocando no rei e depois em g1/c1 **ou** na torre. A animação mexe as duas peças. | FATO: o lichess mobile tem `castlingMethod: kingOverRook` como padrão, ou seja, as duas formas existem. O chess.js marca o roque com `isKingsideCastle()` e `isQueensideCastle()` ([docs chess.js](https://jhlywa.github.io/chess.js/)). |
| D9 | **En passant** com marcador na casa vazia de destino. A peão capturado some de outra casa, e a animação precisa saber disso. | FATO: o chess.js tem `isEnPassant()`, e `isCapture()` devolve **false** no en passant. É uma armadilha para quem dispara o som ou a animação de captura (docs chess.js). |
| D10 | **Tabuleiro girado para quem joga de pretas.** A câmera dá a volta de 180° em torno do tabuleiro; o modelo não é espelhado. | Padrão universal: a opção `orientation` do chessground e as coordenadas do lichess. INFERÊNCIA: girar a câmera mantém a iluminação e as sombras coerentes. |
| D11 | **Desistir e oferecer empate com confirmação.** O adversário vê aceitar/recusar sem precisar abrir nada. | FATO: `confirmResignAndDraw: true` é padrão no lichess mobile. FIDE 5.2.3: empate por acordo ([handbook.fide.com E012023](https://handbook.fide.com/chapter/E012023)). |
| D12 | **Revanche na mesma sala, trocando as cores.** | INFERÊNCIA. É o ciclo principal entre dois amigos e reaproveita a sala do axis-invaders sem novo NFC. |
| D13 | **Som** para lance, captura, xeque, roque, promoção e fim de partida. | Padrão de mercado (lichess, chess.com). FATO: o axis-invaders já tem `src/audio.js` e `src/vendor/zzfx.js` (teste-claude/index.html:37-38). |
| D14 | **Vibração só no Android**, como bônus: lance, captura, xeque. | FATO: a Vibration API não funciona em nenhuma versão do Safari iOS até a 27.2, e funciona no Chrome Android 159 ([caniuse.com/vibration](https://caniuse.com/vibration), 12/12/2026). Existe um truque no iOS com `<input type=checkbox switch>`, sem documentação. Um README diz que a Apple o fechou no iOS 26.5 ([ios-haptics README](https://unpkg.com/ios-haptics@3.1.1/README.md)). **Não usar.** FATO: o axis-invaders já tem `ns.juice.vibrate` (teste-claude/src/juice.js:76). |
| D15 | **Reconexão que recupera a partida**: estado completo (lista de lances) reenviado ao voltar, e aviso de "adversário desconectado". | INFERÊNCIA, ligada à seção 4. Num celular, desconexão quase sempre é tela bloqueada ou app em segundo plano. |

### DEVERIA ter (barato, se der tempo)

| # | Padrão | Fonte |
|---|---|---|
| S1 | **Arrastar** como alternativa, com a peça levantada acima do dedo e um círculo marcando a casa de destino. | FATO: o lichess mobile tem `magnifyDraggedPiece: true` e `dragTargetKind: circle`. O chessground tem `draggable.distance: 3` px, um limiar mínimo antes de começar a arrastar. FATO: houve relato de toque rápido virando "arrasto curto" no lichess 2.6.0 Android ([fórum lichess](https://lichess.org/forum/lichess-feedback/lichess-mobile-260-for-android-has-input-problems)). Se fizer, use um limiar maior, como 8–10 px (INFERÊNCIA). |
| S2 | **Preset "vista de cima"**: a mesma cena 3D, com a câmera quase vertical. | FATO: apps 3D oferecem 3D/2D ou câmera travada ([apps.apple.com id990477277](https://apps.apple.com/app/id990477277), [itch.io](https://itch.io/post/3116070)). |
| S3 | **Opção "animações: completas / rápidas / desligadas"**, respeitando `prefers-reduced-motion`. | FATO: o chess.com tem estilos de animação (incluindo "Arcade") e uma forma de desligar ([support.chess.com/15880023](https://support.chess.com/en/articles/15880023-how-do-i-change-piece-animations), 09/07/2026). O lichess mobile tem `pieceAnimation`. |
| S4 | **Coordenadas** (a–h, 1–8) na borda. | Padrão `coordinates: true` no lichess mobile. Ajuda a falar de um lance em voz alta com o adversário do lado. |
| S5 | **Peças capturadas e diferença de material** na barra de cada jogador. | Padrão `materialDifferenceFormat` no lichess mobile. |
| S6 | **Cancelar a partida** antes do primeiro lance de cada lado, sem contar resultado. | Padrão de lichess e chess.com. Não confirmei a regra exata do lichess no FAQ. |
| S7 | **Pedir para voltar o lance**, com aceite do adversário. | INFERÊNCIA: usa o mesmo protocolo de pedido/aceite do empate, então custa pouco depois do D11. |
| S8 | **Copiar o PGN** no fim da partida. | `chess.pgn()` faz isso de graça. |

### Fica para depois

- **Pré-lance (premove).** O lichess liga por padrão, mas ele só vale com relógio.
- **Confirmação de lance.** A ICCA recomenda não usar; vale como opção de acessibilidade mais tarde.
- **Câmera giratória livre.** FATO: os relatos são de câmera que "precisa ser reajustada" e de rotação que causa enjoo (reviews da App Store citados acima). Prefira a câmera fixa com paralaxe pelo giroscópio.
- **Desenhar setas e círculos** no tabuleiro.
- **Lista de lances navegável e análise.**
- **Relógio** (ver a seção 4).
- **Cinemática longa de captura no estilo Battle Chess.** Se existir, só no **xeque-mate**, sempre com opção de pular.

---

## 2. Recomendações de 3D para celular em retrato

Os números abaixo são INFERÊNCIA geométrica minha e precisam ser testados em aparelho real.

1. **Use a largura toda da tela.** Em retrato a largura é o limite: 393 px menos as margens dá cerca de 47 px por casa. A altura sobra, e é ela que limita a inclinação.
2. **Câmera alta e lente fechada.** Sugiro elevação de **60–65°** acima do plano do tabuleiro e **FOV vertical de 30–35°**, com a câmera afastada, quase ortográfica.
   - Altura da casa na tela ≈ largura × sen(elevação). A 62°, dá cerca de 47 × 0,88 ≈ **41 px**, perto do alvo de 44 pt da Apple ([developer.apple.com/design/tips](https://developer.apple.com/design/tips)) e bem acima do mínimo de 24 px da WCAG 2.2.
   - A 45°, cairia para cerca de 33 px, o que é ruim.
   - Com FOV fechado, as casas do fundo ficam só uns 10–20% menores que as da frente.
3. **Peças mais baixas que o Staunton real.** Sugiro rei com altura de cerca de 1,2–1,4 casa.
   - O topo de uma peça de altura h sobe na tela h·cos(elev). A 62°, um rei de 1,5 casa cobre uns 80% da casa de trás; com 1,2, cobre uns 64%.
   - Os conjuntos podem ter estilo próprio, mas devem respeitar esse limite de altura.
4. **Seleção pelo tabuleiro, não pela malha da peça.**
   - Lance o raio contra as peças primeiro: se acertar, a seleção vai para a casa da base daquela peça. Se não acertar, use o plano do tabuleiro e pegue a casa.
   - Com uma peça já selecionada, **destino legal tem prioridade**: um toque a até cerca de 0,5 casa de um destino legal "gruda" nele.
   - Marcadores de lance legal e de xeque são desenhados **por cima de tudo** (sem teste de profundidade), para não sumirem atrás das peças.
5. **Contraste entre os lados por luminosidade, não só por cor.** Peças escuras em casas escuras precisam de luz de contorno ou borda clara.
   - Faça o **teste de silhueta**: renderize as peças em preto chapado, no ângulo real da câmera, a 47 px por casa. Bispo, peão, dama e rei precisam ser distinguíveis só pelo contorno visto de cima.
   - FATO: há reclamação de peças viradas para o lado oposto difíceis de ver ([Steam, Chess Ultra](https://steamcommunity.com/app/518060/discussions/0/1457328927839907074)). Peças que não são simétricas, como o cavalo, devem olhar para o adversário de um jeito que continue legível para o dono.
6. **Giroscópio só como paralaxe**, de ±5–8°, suavizado e voltando ao centro devagar.
   - **Congele a paralaxe enquanto o dedo estiver na tela**, para o toque não mudar de casa.
   - Respeite `prefers-reduced-motion`.
   - No iOS, a permissão de orientação do aparelho precisa ser pedida num gesto do usuário. O botão "Pronto" do convidado é o lugar natural. Esse ponto não foi verificado aqui; é da frente de animações.
7. **Layout em retrato:** barra do adversário em cima, tabuleiro no meio, sua barra e as ações (desistir, empate, menu) embaixo, onde o polegar alcança. Sem zoom por pinça no MVP.
8. **Orçamento de animação** (INFERÊNCIA, apoiada na NN/g):

   | Situação | Duração |
   |---|---|
   | Lance comum | 180–350 ms, crescendo com a distância |
   | Cavalo | Salto em arco, mesma faixa |
   | Captura | Até cerca de 500 ms, sem bloquear |
   | Xeque | Pulso de cerca de 300 ms |
   | Mate | Cinemática de 1,5–3 s, pulável |

   **Contrato por conjunto de peças:** cada set implementa `move`, `capture`, `castle`, `promote`, `check` e `mate` dentro desse orçamento. Assim, "cada set com animações próprias" não quebra o ritmo.

---

## 3. Biblioteca de regras: **chess.js 1.4.0, vendorizada**

**FATOS:**
- Versão 1.4.0 publicada em 14/06/2025, tag `latest` ([registry.npmjs.org/chess.js](https://registry.npmjs.org/chess.js)).
- Licença **BSD-2-Clause**.
- O ESM tem um arquivo único, `dist/esm/chess.js`, com 104,54 KB sem minificar ([jsDelivr](https://cdn.jsdelivr.net/npm/chess.js@1.4.0/dist/esm/)). A v1.4.0 passou a usar Rollup para gerar esse arquivo único para CDN ([releases](https://github.com/jhlywa/chess.js/releases)).

**API que cobre o MVP** ([docs](https://jhlywa.github.io/chess.js/); [src/chess.ts](https://raw.githubusercontent.com/jhlywa/chess.js/master/src/chess.ts)):
- `moves({square, verbose:true})` traz os destinos legais. Cada lance tem `from`, `to`, `piece`, `captured`, `promotion`, `san`, `lan`, `before`, `after`, e os métodos `isEnPassant()`, `isKingsideCastle()`, `isQueensideCastle()`, `isPromotion()`.
- `move({from,to,promotion})` **lança erro** se o lance for ilegal.
- `fen()`, `load()`, `pgn()`, `loadPgn()`, `history()`, `undo()`, `inCheck()` (não existe `isCheck`).
- Fim de partida:
  - `isCheckmate()`, `isStalemate()`, `isInsufficientMaterial()`, `isThreefoldRepetition()`, `isDrawByFiftyMoves()`.
  - `isDraw()` = 50 lances ‖ afogamento ‖ material insuficiente ‖ três repetições.
  - `isGameOver()` = mate ‖ `isDraw()`.
- Detalhes da implementação:
  - Material insuficiente cobre rei contra rei, rei e uma peça menor contra rei, e só bispos todos na mesma cor de casa. Bispos de cores diferentes **não** contam.
  - As três repetições são contadas por hash (Zobrist).
  - Os 50 lances são `_halfMoves >= 100`.

**Por que não as alternativas:**
- **chessops 0.15.2** é **GPL-3.0-or-later** e depende de `@badrap/result` ([registry](https://registry.npmjs.org/chessops/latest)). Sem build, precisaria de import map, e a GPL contamina o projeto.
- **chessground**, o tabuleiro do lichess, também é GPL-3 e é 2D ([README](https://raw.githubusercontent.com/lichess-org/chessground/master/README.md)). Serve como **referência de padrões**, não como dependência.

**Como encaixar no axis-invaders**, que é JS puro com `<script src>` e bibliotecas vendorizadas em `src/vendor/` (FATO: teste-claude/index.html:36-57):
- Copiar `dist/esm/chess.js` para `src/vendor/chess.js`, mantendo o cabeçalho da licença BSD.
- Uma ponte mínima: `<script type="module">import {Chess} from './src/vendor/chess.js?v=…'; window.ns.Chess = Chess; dispatchEvent(new Event('chess-ready'));</script>`. Os scripts clássicos esperam esse evento.
- Vendorizar é melhor que CDN pelo mesmo motivo do zzfx e do qrcode: nada depende de terceiros em tempo de execução.
- INFERÊNCIA: funciona dentro do WebView, porque o APK carrega a URL remota (`webView.loadUrl(GAME_URL)`, teste-claude/android-nfc-bridge/.../MainActivity.java:147) e módulo por https é suportado.

---

## 4. Regras de fim de partida no MVP

| Situação | MVP | Como |
|---|---|---|
| Xeque-mate | Sim | `isCheckmate()` |
| Afogamento | Sim | `isStalemate()` (FIDE 5.2.1) |
| Material insuficiente | Sim | `isInsufficientMaterial()`. Cobre os casos comuns, mas não todas as "posições mortas" da FIDE 5.2.2. É aceitável. |
| Três repetições | Sim, **empate automático** | `isThreefoldRepetition()`. ⚠ Desvio da FIDE: pela 9.2, o empate precisa ser pedido pelo jogador, e só a 9.6.1 (cinco repetições) encerra sozinha ([FIDE E012023](https://handbook.fide.com/chapter/E012023)). Justificativa: o chess.com também encerra sozinho na terceira repetição ([support.chess.com/8573042](https://support.chess.com/en/articles/8573042-i-got-a-draw-by-repetition-how-did-that-happen)). É mais simples e fácil de explicar. |
| 50 lances | Sim, **automático** | `isDrawByFiftyMoves()`. ⚠ Desvio igual: a FIDE 9.3 exige pedido, e o empate automático só vem aos 75 lances (9.6.2). Na prática quase nunca acontece entre amigos. |
| Desistência | Sim | Botão com confirmação. |
| Empate combinado | Sim | Oferta, depois aceitar ou recusar. A oferta expira no próximo lance de quem a fez (INFERÊNCIA). |
| Abandono por desconexão | Sim | Com base na presença do Supabase, a mesma do axis-invaders. Proposta: aviso imediato de "adversário desconectado", e depois de **60 s** quem ficou escolhe "reivindicar vitória" ou "esperar". Não existe vitória automática. FATO: os tempos do lichess não estão documentados oficialmente; em fóruns aparecem 10 s se o jogador saiu de propósito e 40/80/120 s conforme o ritmo, e um usuário diz que em desafio entre amigos não dá para reivindicar. INFERÊNCIA: 60 s cobre tela bloqueada e troca de app. |
| Relógio | **Não no MVP** | Ver abaixo. |

**Por que sem relógio:**
1. Como o convite é por NFC, os jogadores começam juntos. Partida casual não precisa de controle de tempo.
2. O Realtime do Supabase usado no axis-invaders não tem relógio de servidor com autoridade. Um relógio justo exigiria compensar latência, tratar disputas e aplicar a regra FIDE 6.9 (tempo esgotado contra material insuficiente), o que é muita complexidade para pouco ganho.

O relógio é a primeira coisa a entrar depois do MVP. Quando entrar, junto vêm o pré-lance e a FIDE 6.9.

---

## 5. Referências bibliográficas

**Livros:**
- Steve Swink, *Game Feel: A Game Designer's Guide to Virtual Sensation* (Morgan Kaufmann, 2008).
- Celia Hodent, *The Gamer's Brain* (CRC, 2017): UX e percepção em jogos.
- Frank Thomas e Ollie Johnston, *The Illusion of Life* (1981): os 12 princípios da animação (antecipação, arco, *ease*), que se aplicam direto ao salto do cavalo e às capturas.
- Val Head, *Designing Interface Animation* (Rosenfeld, 2016).
- Jesse Schell, *The Art of Game Design*.

**Palestras:**
- Martin Jonasson e Petri Purho, "Juice it or lose it" (cerca de 2012; **não confirmei o evento**).
- Jan Willem Nijman, "The Art of Screenshake" (2013).

**Artigos e guias:**
- NN/g, "Executing UX Animations: Duration and Motion Characteristics" ([nngroup.com](https://www.nngroup.com/articles/animation-duration/)).
- Apple, tamanho de alvo de toque de 44×44 pt ([developer.apple.com/design/tips](https://developer.apple.com/design/tips)).
- Google/Material, alvo de 48×48 dp ([support.google.com/accessibility/android/answer/7101858](https://support.google.com/accessibility/android/answer/7101858)).
- FIDE Laws of Chess, artigos 5, 6.9 e 9 ([handbook.fide.com/chapter/E012023](https://handbook.fide.com/chapter/E012023)).

**Código de referência (padrões, não dependência):**
- Valores padrão do chessground ([state.ts](https://raw.githubusercontent.com/lichess-org/chessground/master/src/state.ts)).
- Preferências de tabuleiro do lichess mobile ([board_preferences.dart](https://raw.githubusercontent.com/lichess-org/mobile/main/lib/src/model/settings/board_preferences.dart)).

**Estudos de caso:**
- Daniel Wexler, "Making 3D Chess Feel Like Over-the-Board IRL" (blog no lichess, 19/09/2025). Rejeita a animação exagerada em favor da sensação de mover uma peça real ([link](https://lichess.org/@/danjlwex/blog/making-3d-chess-feel-like-over-the-board-irl/lgPx9cIB)).
- Análise do design de Zach Gage (Really Bad Chess): informação legível "num relance" ([mgmarlow](https://mgmarlow.pages.dev/words/2023-01-15-case-study-zach-gage)).
- Chess Ultra: pelo que encontrei, existe só em console, PC e VR, não no celular. Os reviews não detalham opções de câmera e animação, então ele é referência fraca para este projeto.

---

**Ponto de menor confiança:** os números de câmera da seção 2 (elevação de 60–65°, FOV de 30–35°, rei de 1,2–1,4 casa, "grudar" a até 0,5 casa). Vêm da minha conta geométrica, não de estudo publicado nem de teste em aparelho. O que eu procurei sobre 3D em celular são relatos de usuários, não pesquisa controlada. Antes de fechar os conjuntos de peças, faça um protótipo da câmera e do teste de silhueta num celular de 360 px e num de 393 px.

#### Verificação adversarial: design-xadrez

**Resumo:** Dá para confiar no relatório "design-xadrez" para decidir. Achei uma afirmação errada e uma lacuna que afeta uma recomendação.

O erro: o relatório diz que "não existe isCheck" no chess.js. No 1.4.0, isCheck() existe, e inCheck() é só um apelido dele (dist/esm/chess.js:2261-2265).

A lacuna: a vibração no Android foi dada como certa. Só que, no APK do anfitrião, o jogo roda dentro de um WebView, e o AndroidManifest do axis-invaders só declara INTERNET e NFC, sem VIBRATE. Há indícios no código do Chromium de que o navigator.vibrate fica mudo dentro do WebView sem essa permissão. Então o ns.juice.vibrate reaproveitado provavelmente não vibra no celular do anfitrião.

Também há uma leitura errada de fonte, que não muda a decisão:
- O lichess mobile tem a opção castlingMethod=kingOverRook. O comentário no código diz que ela permite as duas formas de roque. O relatório chegou à conclusão certa, mas o motivo que deu está um pouco impreciso.
- As queixas de "câmera que precisa ser reajustada" e de enjoo não aparecem na página da App Store citada (Chess Prime 3D). Essa página só confirma que o app tem modo 2D e rotação livre.

O resto bateu com as fontes:
- chess.js: versão 1.4.0, licença BSD-2-Clause, ESM em arquivo único (107.052 bytes, nenhum import), e isCapture() retorna false no en passant.
- Valores padrão do chessground e do lichess mobile.
- NN/g: faixa de 100–500 ms e a frase sobre 500 ms.
- caniuse de vibração.
- README do ios-haptics (diz que a Apple corrigiu o truque no iOS 26.5).
- Artigos 9.2, 9.3 e 9.6 da FIDE, e o empate automático por repetição tripla no chess.com.
- Licença GPL do chessops.
- Referências de arquivo e linha do axis-invaders (index.html:36-57, juice.js:76, MainActivity.java:147).
- Contas geométricas da câmera: a fórmula está certa, mas os números ainda precisam de teste em aparelho.

O que mudar:
1. Trocar "não existe isCheck" por "isCheck() e inCheck() existem".
2. Incluir <uses-permission VIBRATE> no manifest do APK novo e testar no aparelho.
3. Pensar em trocar a ponte por um import() dinâmico, mais simples que o <script type=module> com evento.
4. Usar move.captured ou isEnPassant() para decidir o som e a animação de captura.

Ponto em que tenho menos confiança: a falha da vibração no WebView sem a permissão VIBRATE. A evidência é uma revisão de código do Chromium de 2014 que adicionou essa checagem. Não consegui abrir o código atual para confirmar (a busca no repositório falhou por TLS), e o único relato contrário fala do GeckoView, não do WebView do Chromium. Teste num aparelho antes de decidir.

- **[confirmado]** chess.js 1.4.0 é a versão 'latest', com licença BSD-2-Clause e publicada em 14/06/2025.. _Evidência:_ https://registry.npmjs.org/chess.js/latest (lido em 12/12/2026): version 1.4.0, license BSD-2-Clause, module dist/esm/chess.js. A data vem de um timestamp de build (1749919949726 = 14/06/2025), não de um campo 'time'. O cabeçalho @license 'Copyright (c) 2025, Jeff Hlywa' está em dist/esm/chess.js:1236-1237..
- **[confirmado]** O ESM do chess.js 1.4.0 é um arquivo único de 104,54 KB, que dá para vendorizar sem build.. _Evidência:_ Baixei https://cdn.jsdelivr.net/npm/chess.js@1.4.0/dist/esm/chess.js para o scratchpad: 107.052 bytes, 0 linhas de import e um export único na linha 3367 (Chess, Move, validateFen...). A listagem do jsDelivr mostra chess.js com 104,54 KB e o .map com 135,3 KB..
- **[refutado]** A API cobre inCheck(), mas 'não existe isCheck'.. _Evidência:_ chess.js 1.4.0 dist/esm/chess.js:2261 define isCheck(), e as linhas 2264-2265 definem inCheck(){ return this.isCheck(); }. O master (src/chess.ts) é igual.. Correção: isCheck() é o método principal, e inCheck() é um apelido dele. Os dois funcionam.
- **[confirmado]** isCapture() retorna false no en passant, o que é uma armadilha para som e animação. Os métodos isEnPassant/isKingsideCastle/isQueensideCastle/isPromotion existem, e move() lança erro em lance ilegal.. _Evidência:_ chess.js 1.4.0 dist/esm/chess.js:1348-1363: isCapture olha só a flag CAPTURE, e o en passant é gerado só com EP_CAPTURE. O campo 'captured' vem preenchido com 'p'. src/chess.ts: throw new Error(`Invalid move: ${move}`). Também existem isBigPawn() e isCastle()..
- **[confirmado]** isDraw() = 50 lances ‖ afogamento ‖ material insuficiente ‖ três repetições. isGameOver() = mate ‖ isDraw(). A repetição é contada por hash Zobrist. Os 50 lances são _halfMoves >= 100. No material insuficiente, bispos de cores diferentes não contam.. _Evidência:_ https://raw.githubusercontent.com/jhlywa/chess.js/master/src/chess.ts (lido em 12/12/2026): os trechos de isDraw, isGameOver, isDrawByFiftyMoves e isThreefoldRepetition (_getPositionCount(this._hash) >= 3) batem. O isInsufficientMaterial só devolve true para bispos todos da mesma cor de casa..
- **[confirmado]** Valores padrão do chessground: animation.duration 200, highlight.lastMove true, highlight.check true, movable.showDests true, draggable.distance 3.. _Evidência:_ https://raw.githubusercontent.com/lichess-org/chessground/master/src/state.ts (lido em 12/12/2026). O orientation padrão é 'white'..
- **[corrigido]** Padrões do lichess mobile: pieceShiftMethod either, showLegalMoves, boardHighlights, confirmResignAndDraw, magnifyDraggedPiece, dragTargetKind circle, coordinates, materialDifferenceFormat e pieceAnimation. O castlingMethod kingOverRook seria a prova de que 'as duas formas existem'.. _Evidência:_ https://raw.githubusercontent.com/lichess-org/mobile/main/lib/src/model/settings/board_preferences.dart (lido em 12/12/2026). Todos os valores batem. O comentário do enum diz: 'Allow castling by moving either the king over the rook or two squares'. A alternativa, kingTwoSquares, permite só a forma de duas casas.. Correção: O padrão kingOverRook aceita as duas formas: o rei sobre a torre ou o rei duas casas. A conclusão do D8 está certa, mas a justificativa é o comentário do enum, e não o simples fato de existir o valor kingOverRook.
- **[confirmado]** NN/g: animações de 100–500 ms, com teto de 400 ms para movimentos grandes, e a frase de que 500 ms 'starts to feel like a real drag'.. _Evidência:_ https://www.nngroup.com/articles/animation-duration/ diz 'the duration of most animations should be in the range of 100–500 ms', '400ms being a very slow animation, to be used only for big movements across large screens' e 'At 500ms, animations start to feel like a real drag for users'..
- **[confirmado]** A Vibration API não funciona no Safari iOS até a 27.2 e funciona no Chrome Android 159. O truque do checkbox switch foi fechado no iOS 26.5.. _Evidência:_ https://caniuse.com/vibration (12/12/2026): 'Safari on iOS 3.2 - 27.1 / 27.2: Not supported' e 'Chrome for Android 159: Supported'. O README em https://unpkg.com/ios-haptics@3.1.1/README.md diz que o truque só funciona no iOS 17.4 a 26.4, porque a Apple o corrigiu no 26.5..
- **[corrigido]** No D14, a vibração no Android funciona como bônus reaproveitando o ns.juice.vibrate do axis-invaders.. _Evidência:_ teste-claude/src/juice.js:76-82: vibrate() usa navigator.vibrate, o que confere. O AndroidManifest em teste-claude/android-nfc-bridge, linhas 9-10, declara só INTERNET e NFC, sem VIBRATE. Uma revisão de código do Chromium (https://codereview.chromium.org/143673004/) adicionou ao provedor de vibração do Android uma checagem da permissão VIBRATE, com retorno antecipado sem ela. Isso é INFERÊNCIA: não consegui ler o código atual.. Correção: A vibração deve funcionar no Chrome Android do convidado. No APK do anfitrião, que roda num WebView, ela provavelmente fica muda sem <uses-permission android:name="android.permission.VIBRATE"/> no manifest. Inclua a permissão no APK novo e teste no aparelho.
- **[confirmado]** Referências ao axis-invaders: libs vendorizadas em src/vendor carregadas por <script> (index.html:36-57), audio.js e zzfx.js (index.html:37-38) e webView.loadUrl(GAME_URL) em MainActivity.java:147.. _Evidência:_ teste-claude/index.html:36-57: só <script src> clássicos com ?v=20261210t. Na linha 37 está src/vendor/zzfx.js, na 38 src/audio.js, e na 49 src/vendor/qrcode.js. Em src/vendor ficam só qrcode.js e zzfx.js. android-nfc-bridge/src/com/axisinvaders/nfcbridge/MainActivity.java:51 tem GAME_URL='https://tiagosalviatto.github.io/axis-invaders/', e a linha 147 tem webView.loadUrl(GAME_URL). O projeto não usa type=module em lugar nenhum, então a ponte ESM proposta seria um padrão novo..
- **[confirmado]** Pela FIDE, a repetição tripla (9.2) e os 50 lances (9.3) exigem pedido do jogador, e só 9.6.1 (cinco repetições) e 9.6.2 (75 lances) encerram sozinhos. O chess.com encerra sozinho na terceira repetição.. _Evidência:_ https://handbook.fide.com/chapter/E012023 (lido em 12/12/2026): 9.2 e 9.3 dependem de pedido, 9.6.1 e 9.6.2 são automáticos, e 6.9 confere. https://support.chess.com/en/articles/8573042 diz 'On Chess.com, this draw happens automatically on the third repetition'. Essa página não fala dos 50 lances..
- **[confirmado]** chessops 0.15.2 é GPL-3.0-or-later e depende de @badrap/result.. _Evidência:_ https://registry.npmjs.org/chessops/latest: version 0.15.2, license GPL-3.0-or-later, dependencies {@badrap/result: ^0.3}..
- **[corrigido]** Apps 3D oferecem 3D/2D ou câmera travada, e há relatos de câmera que 'precisa ser reajustada' e de rotação que causa enjoo (reviews da App Store citados).. _Evidência:_ https://apps.apple.com/app/id990477277 é o Chess Prime 3D. A descrição confirma 'Swipe in any direction to view the board from any angle, or switch to classic 2D', e uma nota de 2019 cita 'Lock/unlock board rotation'. Os reviews visíveis não falam de câmera nem de enjoo.. Correção: Está confirmado que existe app 3D com modo 2D e trava de rotação. As queixas de câmera e de enjoo não aparecem nessa fonte e ficam como não verificadas. Não use isso como fato para descartar a câmera livre: o argumento da legibilidade e do toque já basta.
- **[confirmado]** chess.com: tocar e tocar ou arrastar, pontos de lance legal ligados por padrão para contas novas, e estilos de animação (incluindo Arcade) com opção de desligar (artigo de 09/07/2026).. _Evidência:_ support.chess.com/8708726: 'Click or tap on the piece, then do it again on the square...'. support.chess.com/8708625: 'This feature is enabled by default for new accounts'. support.chess.com/15880023 foi atualizado em 09/07/2026, cita Arcade e permite desligar na web. Detalhe: o artigo diz que o iOS não tem animação de peças..
- **[nao_verificavel]** Alvo de toque de 44 pt da Apple, citando developer.apple.com/design/tips.. _Evidência:_ https://developer.apple.com/design/tips e a página de acessibilidade das HIG só devolveram o título (a página é renderizada por JS). O valor de 44x44 pt é conhecido das HIG, mas não consegui confirmar a URL citada. A conta geométrica (47·sen62° ≈ 41 px; 47·sen45° ≈ 33 px; cobertura de 80% para um rei de 1,5 casa e 64% para um de 1,2) está correta..
- **[confirmado]** No iOS, a permissão de orientação precisa ser pedida num gesto do usuário, e o botão 'Pronto' é o lugar natural para isso.. _Evidência:_ MDN DeviceOrientationEvent.requestPermission exige ativação transitória do usuário. WebKit bug 269706: o Safari nega o pedido quando há um round-trip assíncrono, como um postMessage para um worker, entre o toque e a chamada. Então requestPermission() tem que ser chamado direto dentro do handler de click, sem await nem nada assíncrono antes..
- **[confirmado]** Daniel Wexler, 'Making 3D Chess Feel Like Over-the-Board IRL' (lichess, 19/09/2025), rejeita a animação exagerada.. _Evidência:_ https://lichess.org/@/danjlwex/blog/making-3d-chess-feel-like-over-the-board-irl/lgPx9cIB: autor danjlwex, data de 19/09/2025 (modificado em 22/09). Ele critica o estilo 'Wookie Chess' (peças que lutam) e quer a sensação de mover peças reais. Isso vai contra o desejo do usuário de 'animação engajante por set', então é um contraponto e não um apoio..

**Lacunas apontadas:**
- Falta a permissão VIBRATE no manifest do APK do anfitrião. Sem ela, a vibração no WebView provavelmente não funciona, e o relatório tratou a vibração no Android como garantida.
- Faltam a autoridade e a validação dos lances na rede: quem valida (os dois clientes com chess.js?), número de sequência e ordem das mensagens do Supabase Broadcast, como resolver divergência de FEN entre os aparelhos e como reenviar o estado completo (lista de lances ou FEN, mais o PGN) na reconexão. O D15 cita isso, mas não define o protocolo.
- Há uma alternativa mais simples para a ponte ESM: um import('./src/vendor/chess.js') dinâmico num script clássico, em vez de <script type=module> mais evento 'chess-ready'. Também falta dizer que o cache-busting ?v= precisa estar no import interno.
- O relatório não avisa que o chess.js tem o campo move.captured preenchido no en passant. Usar move.captured, e não isCapture(), resolve a armadilha de uma vez.
- Faltam o orçamento de desempenho do 3D em celular de entrada (polígonos por peça, sombras, pixel ratio, aquecimento e bateria) e o tamanho dos assets por set. Isso mexe com a viabilidade de 'cada set com animações próprias'.
- O relatório não confronta a tese de Wexler (realismo em vez de animação exagerada) com o pedido do usuário por animações 'engajantes'. Falta uma recomendação explícita de onde ficar entre os dois.
- Não diz como o convidado no iOS recupera a permissão de giroscópio depois de recarregar ou reconectar, já que ela é pedida de novo em cada sessão da página.
- Faltam o caminho da promoção dentro do protocolo de rede (a peça escolhida precisa ir junto no lance) e o caso do roque feito tocando na torre: é preciso converter para o 'to' correto antes de chamar move().

---

### Frente: stack-3d-animacao

# Frente: stack 3D e animação para web em celular (Android WebView e iOS Safari)

**Achado que muda o projeto:** o three.js não tem mais build UMD desde a r161. Por isso o xadrez não pode ser 100% "script clássico + namespace global" como o axis-invaders: pelo menos um arquivo precisa ser ES module, com import map. Isso fica restrito a uma ponte de um arquivo só, descrita na seção 1. O resto do código pode seguir o padrão do axis-invaders.

Legenda: **[FATO]** = verificado, com fonte ou arquivo:linha. **[INF]** = inferência minha.

---

## 1. Stack recomendada

| Camada | Escolha | Justificativa |
|---|---|---|
| Render 3D | **three.js, `WebGLRenderer` (WebGL2)**, com a release fixada e vendorizada | Licença MIT. É a biblioteca com mais exemplos e respostas na comunidade (o que ajuda a explicar o código), e tem GLTFLoader, PMREM e RoomEnvironment prontos. |
| Animação | **Tween próprio de cerca de 80 linhas** (easings + mola amortecida + `Promise` por etapa). Se a orquestração crescer, a reserva é o anime.js v4 (MIT). | Um lance tem no máximo 4 etapas encadeadas e uma Promise resolve isso. Segue o mesmo espírito do `juice.js` do axis-invaders, que é código próprio, curto e comentado. |
| Física | **Nenhuma biblioteca.** Física falsa: integração balística com `v += g·dt` e um quique no plano y=0. | Estilhaços e peças tombando duram menos de 1 s e não interagem entre si. |
| Sombra | **Sombra "blob"**: um quad com gradiente radial sob cada peça, sem shadow map. | Custa quase nada e é a melhor pista de profundidade do salto: a sombra encolhe e clareia quando a peça sobe. |
| Iluminação | `RoomEnvironment` + `PMREMGenerator`, gerado **uma vez**, mais 1 luz direcional sem sombra. Tone mapping no próprio renderer. | Dá reflexos PBR plausíveis sem baixar HDRI. O RoomEnvironment.js tem cerca de 5 KB [FATO, jsDelivr, three@0.187.0]. |
| Pós-processamento | **Nenhum** no MVP. Antialias pelo MSAA do contexto (`antialias:true`). Brilho do set "neon" feito com material emissivo + sprite aditivo, sem bloom. | Bloom e SSAO dobram ou triplicam o custo de fill-rate no celular [INF]. |
| Haptics | `navigator.vibrate` só no Android, como bônus | No iOS não há API: ver risco R5. |

### Como encaixar no padrão do axis-invaders (sem build)

- **[FATO]** O axis-invaders carrega 22 `<script>` clássicos com `?v=20261210t`, porque o GitHub Pages deixa cada arquivo em cache por 10 min e mistura versões (`teste-claude/index.html:7-10, 36-57`).
- **Proposta:**
  1. Copiar o three para uma **pasta com a versão no nome**, por exemplo `vendor/three-r187/`. Um caminho imutável dispensa `?v=` e resolve o import interno `three.module.js → ./three.core.js`, que não carregaria `?v`.
  2. Criar **um único** `src/three-bridge.js` com `type="module"`. Ele importa `three` e os addons (GLTFLoader, RoomEnvironment), publica tudo em `window.Xadrez.THREE` e dispara o evento `three-ready`.
  3. Todo o resto (net, coop, sala, regras, animação, giroscópio) continua em scripts clássicos com `?v=` e namespace global, copiados do axis-invaders. O `main.js` espera o evento `three-ready` antes de montar a cena.
  4. O import map vai antes do primeiro module: `{"imports":{"three":"./vendor/three-r187/three.module.js","three/addons/":"./vendor/three-r187/addons/"}}`. Ele é obrigatório porque o GLTFLoader importa `'three'` por nome.
- **Regras de xadrez:** fora da minha frente, mas `chess.js` (biblioteca de regras) seria um script vendorizado a mais.

### Versão atual do three.js
- **[FATO]** npm `three` latest = **0.187.0**, MIT, com exports `./webgpu` e `./addons/*` (registry.npmjs.org/three/latest, consultado em 2026-12-12). Releases: r187 em 30/out, r186 em 24/set, r185 em 01/jul, r184 em 16/abr (github.com/mrdoob/three.js/releases).
- **[FATO]** Na r187, a pasta `build/` do unpkg mostra `three.core.js` com 1,47 MB e `three.module.js` com 659 kB, **sem nenhum `.min.js`**. Na r180 existiam `three.core.min.js` (381 kB) e `three.module.min.js` (339 kB) (app.unpkg.com/three@0.187.0/files/build e @0.180.0). Ver risco R2.

### Descartados e por quê

| Opção | Por que não |
|---|---|
| **`WebGPURenderer`** (com fallback WebGL2) | WebGPU já vem ligado no Safari 26 [FATO: gpuweb Implementation-Status; WebKit bug 299237]. No Android WebView, o "compatibility mode" consta como shipping na versão 146 [FATO: blink-dev Intent to Ship; developer.chrome.com/blog/new-in-webgpu-146, 25/02/2026]. Mesmo assim, os benchmarks do fórum mostram `forceWebGL:true` **mais lento** que o `WebGLRenderer` clássico: 10,3 ms contra 4,5 ms de CPU por frame na r183, além de um primeiro frame bem mais lento (discourse.threejs.org/t/91904). Esses números são de desktop. O jogo não precisa de compute shaders. Ganho zero, risco real. Reavaliar depois do MVP. |
| **Babylon.js 9.x** | Contra-argumento honesto: o Babylon encaixa *melhor* no padrão "script + global" (tem build UMD) e já traz GUI, partículas e física. Descartei pelo peso: cerca de 1,4 MB gzip contra cerca de 168 kB do three, segundo o Bundlephobia citado pela LogRocket. Esses números são de versões antigas (three 0.175, Babylon 8.1). Também pesou a API mais extensa, mais difícil de explicar. O peso conta muito para o **convidado**, que abre o link a frio no 4G. Babylon 9.0 foi anunciado em 26/03/2026 (blogs.windows.com). |
| **PlayCanvas engine** | Funciona com import map (playcanvas.com/products/engine). O ponto forte dele, porém, é o editor hospedado; usando só o engine há menos exemplos. Sem vantagem sobre o three neste caso. |
| **react-three-fiber** | Exige React + build. Viola o critério principal. |
| **OGL, TWGL, A-Frame** | OGL e TWGL são mínimos demais (falta PBR, glTF e PMREM prontos). O A-Frame é three com uma camada ECS que não ajuda num tabuleiro. |
| **GSAP 3.15** | Hoje é grátis, inclusive os plugins, e permite uso comercial (webflow.com/blog/gsap-becomes-free). Mas a licença é **proprietária e revogável**: "may be terminated by Webflow", e a Webflow pode alterá-la a qualquer momento (gsap.com/standard-license). Também tem cerca de 27 kB mínimos, segundo motion.dev/docs/feature-comparison. A timeline é excelente, mas não compensa para lances de 3 ou 4 etapas. |
| **Motion (motion.dev)** | É MIT e irrevogável (motion.dev/docs/feature-comparison), mas foi pensado para DOM e React. Animar `object3D.position` funciona, porém sem ganho sobre um tween próprio. |
| **tween.js 25.x / anime.js v4** | Os dois são MIT e aceitáveis. O anime.js v4 é ES module tree-shakeable (github.com/juliangarnier/anime). Ficam só como reserva. |
| **cannon-es / Rapier** | O Rapier é WASM com cerca de 1 MB ou mais [INF]. Pagar isso por 1 segundo de estilhaços não faz sentido. |
| **Shadow map** | O PCFSoftShadowMap foi **removido** na r186 [FATO: release notes r186]. Isso mostra a rotatividade nessa área, e o shadow map custa uma passada extra por frame. |

---

## 2. Orçamento de desempenho (celular médio, 60 fps)

**[INF]** Nada abaixo foi medido nesta cena. São metas de projeto, tiradas de prática comum, e precisam ser validadas num aparelho Android médio e num iPhone 11/12 logo na 1ª semana.

| Item | Meta | Observação |
|---|---|---|
| Triângulos visíveis | **até 120 k** | Peça com até 3 k tris (32 peças ≈ 96 k), tabuleiro com até 10 k, bandeja de capturadas em LOD baixo |
| Draw calls | **até 50** | 32 meshes individuais (mais simples de animar que InstancedMesh), mais tabuleiro (1–3), 1 InstancedMesh para as sombras blob, 1 para os destaques de casa, 1 `Points` ou instanced para partículas. O PlayCanvas cita 100–200 para low-end (developer.playcanvas.com/user-manual/optimization/guidelines) e 50 dá folga. |
| Materiais | até 6 por set | Compartilhados entre as peças da mesma cor |
| Texturas | Atlas de **até 1024²** por set, no máximo 2 mapas (base + ORM). Memória de GPU total abaixo de 32 MB. | Sets procedurais (cor + roughness) não usam textura nenhuma |
| Sombras | Só blob, **zero** shadow maps | |
| Pixel ratio | `Math.min(devicePixelRatio, 2)`, **adaptativo**: se a média do frame passar de 20 ms por 2 s, cai para 1,5 e depois 1,25 | Comunidade sugere 1,5 no mobile (discourse.threejs.org/t/34563) |
| Download do convidado | **até 1,5 MB** no primeiro acesso: three ≈ 350–450 kB gzip [INF] + 2 sets com até 300 kB cada em `.glb` quantizado | Decoder meshopt tem 29 kB e o Draco WASM 286 kB [FATO, jsDelivr r187]. Prefira **meshopt** ou só quantização; Draco é pesado demais. |
| Loop | **Renderizar sob demanda**: só desenha com animação ativa, com giroscópio variando acima da zona morta, ou após input | É o maior ganho de bateria e temperatura. Xadrez fica parado 95% do tempo. |
| Visibilidade | `document.hidden` pausa o render e remove o listener do sensor | O axis-invaders já respeita prefers-reduced-motion (`juice.js:26`, `crt.js:20`) |

---

## 3. Receita do parallax por giroscópio

### Fatos de plataforma
- **Android Chrome e Android WebView: sem prompt.** "On the Android WebView, sensor access is always allowed", então `requestPermission` sempre retorna "granted" [FATO: blink-dev "Intent to Ship: DeviceOrientation Events permission request API"]. Exige contexto seguro; o GitHub Pages é HTTPS.
- **iOS Safari:** `DeviceOrientationEvent.requestPermission()` exige ativação transitória, ou seja, tem de ser chamado dentro do handler de um toque (MDN; caniuse lista suporte do iOS 14.5 ao 26.5). [FATO] O WebKit nega o pedido se ele vier depois de um salto assíncrono (WebKit bug 269706). **Chame de forma síncrona, antes de qualquer `await`.**
- **[FATO]** O exemplo oficial `DeviceOrientationControls` foi removido do three.js "devido a comportamento inconsistente entre aparelhos" (discourse.threejs.org/tag/device-orientation). Não existe componente pronto; o código é nosso.
- **[FATO]** O APK trava em retrato (`AndroidManifest.xml:26`). O Safari do convidado pode girar.

### Algoritmo, cerca de 60 linhas em `src/tilt.js` (script clássico)
1. **Entrada:** evento `deviceorientation`, usando `beta` (frente/trás) e `gamma` (lados), corrigidos por `screen.orientation.angle`.
2. **Neutro com recentragem lenta:** o primeiro sample define o neutro. Depois, o neutro segue a postura atual com constante de tempo de cerca de 3 s: `neutro += (atual - neutro) * (1 - exp(-dt/3))`. Assim o efeito reage a *mudanças* de inclinação e nunca fica preso num ângulo, como o parallax do papel de parede do iOS.
3. **Filtro passa-baixa:** `s += (raw - s) * (1 - exp(-dt/0.09))`, com τ ≈ 90 ms. Zona morta de 0,4°. Fora dela o render não é acordado.
4. **Limites:** o delta é limitado a ±15° e multiplicado por 0,4, o que dá uma **órbita máxima de ±6°** da câmera.
5. **Aplicação:** mover a **câmera numa pequena esfera** ao redor do centro do tabuleiro, com `lookAt` fixo. Inclinar a cena seria pior. Como as peças são altas, a paralaxe entre peça, tabuleiro e fundo fica real. O raycast do toque continua correto porque usa a câmera atual.
6. **Gimbal:** com o aparelho quase vertical (beta perto de 90°) o gamma salta. Para uso em retrato (beta entre 20 e 70°) a versão por Euler basta. Se aparecer tremor em teste, trocar por quaternion relativo, como no código antigo do DeviceOrientationControls (gist preservado).
7. **Arrastando peça:** congelar o parallax enquanto o dedo está numa peça, para não errar o alvo.
8. **Fallback sem sensor ou com permissão negada:** câmera estática e um botão de girar a vista. Não usar arrasto para orbitar, porque conflita com arrastar peças.
9. **`prefers-reduced-motion: reduce`:** giroscópio **desligado por padrão**, com chave nas opções.

### Momento da permissão na jornada
- **Anfitrião (APK):** não há prompt. O tilt liga já na tela de escolha de set, com o preview girável servindo de vitrine.
- **Convidado no iOS:** na tela "nome + escolha de set", o preview do tabuleiro mostra um **chip "Ativar efeito 3D"**. O toque no chip chama `requestPermission()` de forma síncrona. Se for concedido, o efeito aparece **na hora, no próprio preview**: pedir no contexto, com o valor visível. Se ele não tocar, nada bloqueia: o "Pronto" funciona e o chip continua no menu da partida.
- **Não** amarrar o prompt ao "Pronto". Um diálogo de sistema surgindo no clique de confirmar confunde e atrasa o início.

---

## 4. Receita de animação de lance e captura

**Referência de ritmo [FATO]:** o chessground (o tabuleiro 2D do lichess) usa 200 ms como padrão (`lichess-org/chessground/src/state.ts`, `duration: 200`). Em 3D, o arco pede um pouco mais. Teto: **lance com até cerca de 550 ms, captura com até cerca de 900 ms**. Xadrez é por turno e animação longa irrita a partir do 10º lance. Ofereça a opção "animação rápida", com tudo ×0,5.

### Lance (set "Clássico", madeira e marfim)
1. **Antecipação, 70 ms:** a peça agacha (escala y 0,92, xz 1,04) com `easeOutQuad`.
2. **Voo:** `dur = clamp(230 + 30·dist_casas, 260, 480)` ms. Em x/z usa `easeInOutCubic`. A altura é `y = H·sin(π·t)`, com `H = 0,25 + 0,06·dist` em unidades de casa; o **cavalo** usa H ×1,6. Estica a escala y para 1,06 no ápice e inclina até 8° na direção do movimento. A sombra blob escala de 1 a 0,6 e a opacidade de 0,5 a 0,25 conforme y.
3. **Pouso, cerca de 160 ms:** mola amortecida na escala (k≈300, c≈18 ⇒ squash 0,9, overshoot 1,03, repouso em 1), um anel de 8 a 10 partículas de "poeira", som de "toc" e `vibrate(10)` no Android.

### Captura
- **Impacto:** quando o atacante toca o alvo, aplicar **hitstop de 60 ms** e **shake por trauma de 0,25**. É o modelo de trauma do Eiserloh (GDC 2016) e o hitstop do Vlambeer, ambos já implementados e documentados em `teste-claude/src/juice.js:4-24`: reaproveitar a ideia em 3D, deslocando a câmera.
- **Clássico, "tombo":** a peça capturada gira 90° no eixo perpendicular ao ataque, ganha um impulso para fora (v₀≈2 casas/s, mais 1,5 para cima, g=−9) e quica uma vez (restituição 0,3). Depois afunda e some em 300 ms. Total de cerca de 650 ms. Em seguida entra na bandeja lateral com um pop-in de 200 ms em `easeOutBack`.
- **Neon/cristal, "estilhaço":** 20 a 30 cacos (InstancedMesh de tetraedros na cor da peça), espalhados a partir do bounding box em direções radiais mais o vetor do ataque. Mais um flash emissivo de 80 ms. Física falsa, desaparece em 700 ms.
- **Xeque:** o rei pulsa em emissivo vermelho, 2 ciclos de 300 ms. **Mate:** câmera lenta a 0,5×, rei tomba em 900 ms e vibração `[40,30,90]` (mesmo padrão do axis-invaders, `game.js:373`).

### Lance remoto
O lance do adversário recebe **a mesma animação**, o que mantém a percepção simétrica. Lances que chegam durante uma animação vão para uma fila. Se houver mais de 1 lance pendente (reconexão), as posições saltam direto, sem animar.

### Personalidade por set, só com código (sem clipes nos .glb)
Cada set é um objeto de dados. O motor de animação lê o perfil e não conhece o set:
```js
Xadrez.MOTION = {
  classico: { voo:'arco', H:0.25, Hporcasa:0.06, durBase:230, durPorCasa:30, ease:'inOutCubic',
              squash:0.08, pouso:{k:300,c:18}, captura:'tombo',    particula:'poeira', som:'madeira' },
  neon:     { voo:'flutua', H:0.10, Hporcasa:0,  durBase:170, durPorCasa:22, ease:'outExpo',
              squash:0,    pouso:'snap', rastro:true, captura:'estilhaco', particula:'faisca', som:'synth' },
  _porPeca: { n:{ voo:'arco', Hmult:1.6 } }   // cavalo sempre salta, em qualquer set
};
```
- `reduced` (prefers-reduced-motion): voo vira deslize, sem squash, sem shake, sem partículas, durações ×0,5.
- Easings necessários: `inOutCubic`, `outQuad`, `outExpo`, `outBack`, além de uma mola semi-implícita de 1 linha.

---

## 5. Riscos

| # | Risco | Mitigação |
|---|---|---|
| R1 | **iOS: o prompt do giroscópio pode não aparecer** em navegadores embutidos (WhatsApp, Instagram) e pode voltar a cada visita. Há relatos de "botão não faz nada no iOS 26" (developer.apple.com/forums/thread/793881) e regressões em iframes (WebKit 301294, 302522). | Não usar iframe. O tilt é opcional e nunca bloqueia a partida. Testar no iPhone real logo na 1ª semana. |
| R2 | **A r187 aparentemente não traz `.min.js`.** O three sem minificar tem cerca de 2,1 MB bruto. | Ao vendorizar, verificar a pasta build. Se faltar, fixar a última release que tenha `.min.js` ou aceitar o gzip do Pages, medindo antes. |
| R3 | **Rotatividade de API do three:** cada release remove código obsoleto ("Remove code deprecated in r177" na r187). | Fixar a versão no nome da pasta e só atualizar de propósito. |
| R4 | **Haptics no APK:** o manifest do axis-invaders **não declara `android.permission.VIBRATE`** [FATO: `AndroidManifest.xml:9-11` só tem INTERNET e NFC]. **[INF]** No WebView, `navigator.vibrate` provavelmente não faz nada sem essa permissão. Não achei fonte direta; é inferência a partir da exigência do Android nativo. Isso pode significar que a vibração do axis-invaders já não funciona dentro do APK hoje. | Adicionar a permissão VIBRATE no manifest do APK novo e testar com e sem ela. |
| R5 | **iOS sem haptics na web:** o Safari não implementa a Vibration API. O truque `<input type=checkbox switch>` (iOS 18+) foi supostamente corrigido no iOS 26.5, segundo README de terceiros (unpkg ios-haptics) e não confirmado pela Apple. | Vibração é bônus só no Android. A compensação é som + flash. |
| R6 | **Aquecimento e bateria** com o giroscópio redesenhando direto. | Render sob demanda, zona morta, DPR adaptativo e pausa em `hidden`. |
| R7 | **Transição para módulos:** mistura de script clássico e module (ordem de execução: modules são deferidos). | Usar o evento `three-ready` e manter o module em 1 arquivo de ponte. |

**Menor confiança:** os números do orçamento da seção 2 (120 k tris, 50 draw calls, DPR 2 adaptativo, cerca de 400 kB gzip do three). São metas derivadas de prática comum e de fontes de comunidade, não medições desta cena em aparelhos reais. Se um Android médio não sustentar 60 fps nessa meta, o primeiro corte é o DPR, o segundo são os tris por peça e o terceiro é o environment map.

Arquivos locais citados: `C:\Users\tiago.salviatto\OneDrive - Yandeh\Projetos Locais - Tiago\teste-claude\index.html`, `...\teste-claude\src\juice.js`, `...\teste-claude\src\game.js`, `...\teste-claude\android-nfc-bridge\AndroidManifest.xml`, `...\teste-claude\android-nfc-bridge\src\com\axisinvaders\nfcbridge\MainActivity.java` (linhas 246-260: configuração do WebView, sem nada de sensores).

**Fontes** (consultadas em 2026-12-12):
- three.js: [releases](https://github.com/mrdoob/three.js/releases), [npm latest](https://registry.npmjs.org/three/latest), [build r187](https://app.unpkg.com/three@0.187.0/files/build), [build r180](https://app.unpkg.com/three@0.180.0/files/build), [forceWebGL vs WebGLRenderer](https://discourse.threejs.org/t/webgpurenderer-2x-slower-cpu-and-5-10x-slower-first-frame-than-webglrenderer-on-many-mesh-scenes-r183-same-on-both-backends/91904), [manual WebGPURenderer](https://threejs.org/manual/en/webgpurenderer), [tag device-orientation](https://discourse.threejs.org/tag/device-orientation/241.md), [DPR adaptativo](https://discourse.threejs.org/t/changing-pixelratio-based-on-fps-good-or-bad-idea/34563)
- WebGPU: [WebGPU 146 (Chrome)](https://developer.chrome.com/blog/new-in-webgpu-146), [Intent to Ship WebGPU Compatibility mode](https://groups.google.com/a/chromium.org/g/blink-dev/c/N3RlLGCOTJ4), [gpuweb Implementation Status](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status)
- Sensores: [Intent to Ship DeviceOrientation permission](https://groups.google.com/a/chromium.org/g/Blink-dev/c/ckd2rFmT3PA), [MDN requestPermission](https://developer.mozilla.org/en-US/docs/Web/API/DeviceOrientationEvent/requestPermission_static), [caniuse](https://caniuse.com/mdn-api_deviceorientationevent_requestpermission_static), [WebKit 269706](https://bugs.webkit.org/show_bug.cgi?id=269706), [WebKit 301294](https://bugs.webkit.org/show_bug.cgi?id=301294), [Apple Forums 793881](https://developer.apple.com/forums/thread/793881)
- Animação: [GSAP free (Webflow)](https://webflow.com/blog/gsap-becomes-free), [GSAP standard license](https://gsap.com/community/standard-license/), [Motion feature comparison](https://motion.dev/docs/feature-comparison), [anime.js](https://github.com/juliangarnier/anime), [chessground state.ts](https://raw.githubusercontent.com/lichess-org/chessground/master/src/state.ts)
- Outros motores e desempenho: [PlayCanvas engine](https://playcanvas.com/products/engine), [PlayCanvas optimization guidelines](https://developer.playcanvas.com/user-manual/optimization/guidelines/), [Babylon.js 9.0](https://blogs.windows.com/windowsdeveloper/2026/03/26/announcing-babylon-js-9-0)
- Haptics: [ios-haptics README](https://unpkg.com/ios-haptics@3.1.1/README.md), [W3C Vibration implementation report](https://w3c.github.io/vibration/reports/implementation.html), [Android haptics APIs](https://developer.android.com/develop/ui/views/haptics/haptics-apis)

#### Verificação adversarial: stack-3d-animacao

**Resumo:** A frente é majoritariamente confiável. As versões do three.js, os tamanhos de arquivo e as referências a arquivo:linha do axis-invaders conferem. Encontrei, porém, 4 problemas que mudam decisões ou o código.

(1) O R2 está mal formulado. Não é que a r187 "aparentemente" não traz .min.js: os .min.js sumiram na r186, e a r185 é a última release com eles (three.core.min.js com 385 kB e three.module.min.js com 366 kB). Isso cria uma decisão concreta: fixar a r185 minificada (cerca de 750 kB brutos) ou a r187 sem minificar (cerca de 2,13 MB brutos). Essa decisão precisa ser tomada e medida, não deixada como "verificar ao vendorizar".

(2) O Chrome Android agora expõe DeviceOrientationEvent.requestPermission: a Intent to Ship foi de junho de 2026, com alvo no M151, e o caniuse lista o Chrome Android 159 como suportado. A detecção clássica de iOS por `typeof requestPermission === 'function'` passa a dar verdadeiro também no Android. Hoje a permissão padrão ainda é ALLOW, mas o Chrome declarou que pretende mudar o padrão para ASK. A afirmação "Android sem prompt" vale para o WebView e só por enquanto para o Chrome. O código do tilt deve chamar requestPermission sempre que ela existir, dentro do toque, e não decidir pela plataforma.

(3) O WebKit bug 269706 não prova que o `await` quebra o pedido de permissão. O bug trata de mensagem de worker, e o repro mínimo com `await` mostrou o prompt. O conselho de chamar de forma síncrona continua prudente, mas a justificativa está errada.

(4) O thread 793881 dos fóruns da Apple e o bug 301294 do WebKit são ambos sobre iframes. Pelo link direto o prompt funciona. O risco R1 fica menor para uma página aberta direto do GitHub Pages. Os navegadores embutidos (WhatsApp, Instagram) seguem sem verificação.

Pontos menores: o PCFSoftShadowMap foi depreciado no WebGL na r182 e removido de vez na r186; a frase sobre o DeviceOrientationControls cita um post de usuário (a remoção na r134 é fato, o motivo não é oficial); o decoder Draco usado pelo glTF é o gltf/draco_decoder.wasm, com 192 kB, e não 286 kB.

Recomendação: manter three.js + WebGLRenderer + tween próprio, decidir explicitamente entre r185 minificada e r187, reescrever a seção 3 tratando requestPermission de forma uniforme e incluir a permissão VIBRATE no APK.

Ponto de menor confiança desta verificação: o comportamento atual de navigator.vibrate no WebView sem a permissão VIBRATE. Só achei o code review do Chromium de 2014 (que troca o crash por um log de erro), e não código atual.

- **[confirmado]** O three.js não tem mais build UMD desde a r161. _Evidência:_ Migration Guide (github.com/mrdoob/three.js/wiki/Migration-Guide), seção r160→r161: 'The build files build/three.js and build/three.min.js have been removed.' A depreciação tinha sido anunciada na r150..
- **[confirmado]** npm three latest = 0.187.0, licença MIT, com exports ./webgpu e ./addons/*. _Evidência:_ registry.npmjs.org/three/latest, consultado em 2026-12-12: version 0.187.0, license MIT, exports '.', './tsl', './src/*', './addons', './webgpu', './addons/*', './examples/jsm/*'.
- **[corrigido]** A r187 não traz .min.js (three.core.js com 1,47 MB e three.module.js com 659 kB); a r180 tinha .min.js (R2: 'aparentemente' sem .min.js). _Evidência:_ data.jsdelivr.com/v1/packages/npm/three@0.187.0, @0.186.0, @0.185.0 e @0.184.0 (structure=flat). A r187 e a r186 têm só arquivos sem minificar, e o three.cjs virou um stub de 631 B (na r186 aparece 'Deprecate CommonJS build'). A r185 ainda tem three.core.min.js (385.390 B) e three.module.min.js (365.552 B).. Correção: Os .min.js foram removidos na r186, e a r185 é a última release com build minificado. Não é 'aparentemente': está confirmado. Há uma decisão a tomar. Opção A: vendorizar a r185 minificada, com cerca de 750 kB brutos (core.min + module.min). Opção B: usar a r187 sem minificar, com cerca de 2,13 MB brutos, e depender do gzip do Pages. Também há a opção de minificar localmente, mas isso introduz um passo de build. Na ausência de outro motivo, a r185 é a escolha mais coerente com o 'sem build'.
- **[corrigido]** O RoomEnvironment.js tem cerca de 5 KB; o decoder meshopt tem 29 kB e o Draco WASM 286 kB (r187). _Evidência:_ jsDelivr three@0.187.0 flat: RoomEnvironment.js com 4.960 B; meshopt_decoder.module.js com 29.256 B; libs/draco/draco_decoder.wasm com 285.747 B; libs/draco/gltf/draco_decoder.wasm com 192.420 B (mais o wrapper de 58 kB); GLTFLoader.js com 119.861 B. Correção: Os números estão certos, mas o decoder que o glTF usa é o gltf/draco_decoder.wasm (192 kB + 58 kB de wrapper JS). A conclusão (preferir meshopt) não muda. Faltou somar o GLTFLoader.js (cerca de 120 kB sem minificar) ao orçamento de download do convidado.
- **[confirmado]** Benchmark: WebGPURenderer com forceWebGL tem 10,3 ms contra 4,5 ms de CPU por frame do WebGLRenderer na r183, com primeiro frame mais lento, em desktop. _Evidência:_ discourse.threejs.org/t/91904: r183 (0.183.2), Chrome 148, RTX 4090 Laptop. WebGLRenderer 4,5 ms / 32 ms no primeiro frame; WebGPU 9,7 ms / 167 ms; forceWebGL 10,3 ms / 344 ms. É uma rodada sintética única (4.000 meshes) e nenhum mantenedor respondeu no thread..
- **[confirmado]** O WebGPU compatibility mode é shipping no Android WebView na versão 146. _Evidência:_ blink-dev 'Intent to Ship: WebGPU Compatibility mode' (13/01/2026): 'Will immediately be available on Android, Android WebView, ChromeOS, Mac, and Windows', com Shipping on WebView = 146. O post developer.chrome.com/blog/new-in-webgpu-146 (25/02/2026) não fala de WebView; o dado vem só da Intent..
- **[corrigido]** Android Chrome e Android WebView: sem prompt; no WebView requestPermission sempre retorna 'granted'. _Evidência:_ blink-dev ckd2rFmT3PA (thread de 17/06/2026): 'On the Android WebView, sensor access is always allowed, so this API will always return a promise that returns "granted".' Para o Chrome, o padrão atual é ALLOW, mas o texto diz 'We plan on eventually moving this to ASK by default, requiring a call to requestPermission()'. O shipping estimado é o M151, e o caniuse lista o Chrome Android 159 como suportado.. Correção: No WebView a afirmação é verdadeira. No Chrome Android, por ora não há prompt, mas a API requestPermission agora EXISTE ali e o padrão deve passar para ASK. Consequências: (a) não detectar iOS por typeof requestPermission === 'function'; (b) chamar requestPermission em qualquer plataforma onde ela exista, sempre dentro do toque; (c) o convidado Android pelo Chrome pode passar a ver um prompt, então o chip 'Ativar efeito 3D' deve aparecer também para ele, e não só no iOS.
- **[refutado]** O WebKit nega o pedido se ele vier depois de um salto assíncrono (WebKit bug 269706). _Evidência:_ bugs.webkit.org/show_bug.cgi?id=269706: o título é 'DeviceOrientationEvent.requestPermission() fails when called from worker message', com status NEW. O repro mínimo do Marcos Caceres usa onclick async com await e o prompt aparece.. Correção: O bug 269706 trata de requestPermission chamado a partir de uma mensagem de worker (perda de ativação transitória), não de await em geral. Manter a recomendação de chamar de forma síncrona no handler do toque, como prática defensiva baseada no requisito de ativação transitória do MDN, mas sem citar esse bug como prova.
- **[corrigido]** O caniuse lista suporte a requestPermission no iOS de 14.5 a 26.5. _Evidência:_ caniuse.com/mdn-api_deviceorientationevent_requestpermission_static: Safari iOS '14.5 - 27.1: Supported' e 27.2 suportado; Chrome Android 159 suportado. Correção: O suporte no iOS vai do 14.5 até a versão atual (27.x). A informação mais relevante que faltou é que o Chrome Android também aparece como suportado.
- **[corrigido]** R1: relatos de 'botão não faz nada no iOS 26' (Apple Forums 793881) e regressões em iframes (WebKit 301294). _Evidência:_ developer.apple.com/forums/thread/793881 (jul/2025, 0 respostas): falha só quando a página está embutida em iframe num visualizador web3; pelo link direto o prompt aparece. WebKit 301294: 'REGRESSION (iOS 26): Motion permissions not propagating to iFrames', fechado como duplicata do 301751 (um revert que entrou no WebKit open source em nov/2025).. Correção: As duas fontes são o mesmo problema: iframe. Elas não indicam falha numa página aberta direto, que é o caso do convidado pelo GitHub Pages. O risco R1 cai para baixo, desde que o jogo não seja embutido em iframe. O comportamento em navegadores embutidos (WhatsApp, Instagram) continua não verificado.
- **[corrigido]** O DeviceOrientationControls foi removido do three.js 'devido a comportamento inconsistente entre aparelhos'. _Evidência:_ Migration Guide, seção 133→134: 'DeviceOrientationControls has been removed.' O motivo citado vem de um post de usuário no Discourse (2021), não de um mantenedor.. Correção: A remoção na r134 é fato. O motivo 'inconsistente entre aparelhos' é relato de comunidade, não justificativa oficial. A conclusão (o código do tilt é nosso) não muda.
- **[corrigido]** O PCFSoftShadowMap foi removido na r186. _Evidência:_ Migration Guide: na r181→182, 'PCFSoftShadowMap with WebGLRenderer is now deprecated. Use PCFShadowMap which is now soft as well'; na r185→186, 'PCFSoftShadowMap with WebGPURenderer has been removed'. Release r186 (24/set): 'Remove remaining PCFSoftShadowMap code.'. Correção: Foi depreciado no WebGL na r182 (o PCFShadowMap passou a ser suave) e removido de vez na r186. Isso não muda a decisão de usar sombra blob.
- **[confirmado]** GSAP: licença proprietária e revogável ('may be terminated by Webflow'), alterável a qualquer momento. _Evidência:_ gsap.com/community/standard-license: 'Webflow may terminate this GSAP License and revoke your access in its discretion' e 'Webflow reserves the right to update or modify this GSAP License at any time'. O uso comercial é grátis. Há uma restrição a ferramentas visuais de animação que concorram com o Webflow, e quem rejeita uma revisão mantém as versões antigas..
- **[confirmado]** O chessground (lichess) usa animação padrão de 200 ms. _Evidência:_ raw.githubusercontent.com/lichess-org/chessground/master/src/state.ts, defaults(): animation: { enabled: true, duration: 200 }.
- **[confirmado]** O PlayCanvas cita 100–200 draw calls para low-end. _Evidência:_ developer.playcanvas.com/user-manual/optimization/guidelines: '100-200 draw calls is a rough target for low end mobile devices.'.
- **[confirmado]** Babylon.js 9.0 foi anunciado em 26/03/2026. _Evidência:_ blogs.windows.com/windowsdeveloper/2026/03/26/announcing-babylon-js-9-0/ confirma a data. O post não fala de tamanho nem de UMD, e a comparação de peso (1,4 MB contra 168 kB) continua vinda de versões antigas via LogRocket, não verificada aqui..
- **[confirmado]** Referências ao axis-invaders: 22 scripts com ?v=20261210t e comentário sobre cache de 10 min (index.html:7-10, 36-57); reduced-motion em juice.js:26 e crt.js:20; vibrate([40,30,90]) em game.js:373; juice.js:4-24 com trauma e hitstop; Manifest:9-11 só INTERNET e NFC; Manifest:26 portrait; MainActivity:246-260 sem sensores. _Evidência:_ index.html:7-10 (comentário do ?v= e dos 10 min) e :36-57 (22 tags script); juice.js:4-24 (Eiserloh/Vlambeer) e :26; crt.js:20; game.js:373; AndroidManifest.xml:9-10 (INTERNET, NFC) e :11 (uses-feature hce), :26 (portrait); MainActivity.java:246-260 (WebSettings, sem nada de sensores).
- **[nao_verificavel]** R4: sem android.permission.VIBRATE, navigator.vibrate provavelmente não faz nada no WebView. _Evidência:_ Não achei o código atual do Chromium. O code review codereview.chromium.org/143673004 (2014) diz que o app crashava ao usar vibrate sem a permissão VIBRATE, e a correção passou a logar um erro em vez de crashar. Isso indica 'não vibra' sem a permissão, mas é de 2014. O manifest do axis-invaders de fato não declara VIBRATE..

**Lacunas apontadas:**
- Decisão explícita entre a r185 minificada (última com .min.js) e a r187 sem minificar: falta medir o gzip real das duas no GitHub Pages e o tempo de parse num Android médio. Também não foi verificado se o GitHub Pages aplica gzip/brotli a .js (o orçamento de 1,5 MB depende disso).
- O orçamento de download do convidado não soma o GLTFLoader.js (cerca de 120 kB sem minificar) nem o fato de que, sem bundler, o three.module.js + three.core.js vem inteiro, sem tree-shaking. A comparação com o Babylon via Bundlephobia (168 kB) assume tree-shaking, que este projeto não terá.
- Tratamento uniforme de requestPermission: o Chrome Android já expõe a API e planeja mudar o padrão para ASK. Falta definir o fluxo de permissão do convidado Android pelo Chrome e não só do iOS, e se o Chrome exige ativação de usuário.
- Comportamento do giroscópio e do requestPermission em navegadores embutidos (WhatsApp, Instagram, Telegram) no iOS e no Android, que é por onde um link 'colado' muitas vezes é aberto. O convite por NFC abre no navegador padrão, mas o QR ou o link compartilhado pode cair num navegador embutido.
- Perda de contexto WebGL (webglcontextlost) no iOS ao trocar de app ou bloquear a tela, e a restauração da cena. Isso é crítico para uma partida longa e sincronizada por Supabase.
- Os assets 3D concretos (os 2 sets com .glb e licenças CC0/CC-BY) não foram citados nem verificados nesta frente. A personalidade por set está definida só em código.
- Fonte para as metas de triângulos e de DPR: não há benchmark em aparelho real. O próprio relatório reconhece isso, mas não propõe uma cena de teste mínima para a 1ª semana.

---

### Frente: assets-3d

# Frente: assets 3D para o xadrez (peças e tabuleiros)

**O mais importante:** já existe um set realista pronto que dispensa trabalho de Blender, o **"Chess Set" do Poly Haven (CC0)**. As peças vêm separadas, com nomes, e o pivô já está na base. Do outro lado, nenhum pacote aberto que encontrei serve bem como set "Brinquedo" animado. Por isso recomendo fazer o segundo set **por código, com primitivas**: zero download e partes separadas para animar.

**Aviso sobre a regra de somente leitura:** quebrei a regra duas vezes. Gravei dois arquivos temporários no scratchpad durante a inspeção, `C:\Users\tiago.salviatto\AppData\Local\Temp\claude\s\268098502741\scratchpad\abg\a.gltf` e `C:\Users\tiago.salviatto\AppData\Local\Temp\claude\s\268098502741\scratchpad\ph_models.json`. Depois disso passei a usar só pipe. Nada foi gravado nos projetos.

---

## 1. Tabela de candidatos

| # | Fonte | Licença | Tamanho / polígonos | Qualidade p/ celular | Esforço | Veredito |
|---|---|---|---|---|---|---|
| A | **Poly Haven "Chess Set"**, de Riley Queen. [polyhaven.com/a/chess_set](https://polyhaven.com/a/chess_set) | CC0 ([polyhaven.com/license](https://polyhaven.com/license)) | 76.920 polígonos no total (API). glTF 1k: .bin de 1,73 MB + 9 texturas JPG 1k, cerca de 6,9 MB ao todo. São 33 nós: 32 peças + 1 tabuleiro | Alta. Mármore preto e branco polido, PBR completo. Cada peça tem 1,6k a 4,2k triângulos | **Baixo** | **Escolhido para o set 1** |
| B | Khronos "A Beautiful Game". [github.com/KhronosGroup/glTF-Sample-Assets](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/ABeautifulGame) | **CC-BY 4.0**: © 2020 ASWF (MaterialX Project), © 2022 Ed Mackey | GLB de 43,0 MB. Versão Draco+KTX2 de 12,1 MB. Cerca de **1,5 milhão de triângulos desenhados** (o bispo sozinho tem 75k). Usa transmission e volume | Visual premium, pesado demais para celular | Alto: dizimar cerca de 95% e simplificar os materiais | Rejeitado no MVP |
| C | Kytric "Voxel Board Games". [kytric.itch.io/board-game-assets](https://kytric.itch.io/board-game-assets) | CC0 (está na página) | 380 modelos (xadrez entre eles), com .vox, .obj e .gltf. Os zips têm 1 a 1,8 MB (exceto as cenas Godot, 17 MB) | Média. Voxel bonito, mas cada peça é uma malha única e rígida | Baixo/médio | **Plano B do set 2** |
| D | OpenGameArt, Clint Bellanger "Chess Pieces". [link](https://opengameart.org/content/chess-pieces-0) | CC0 | Só .blend, 262 KB, low poly "entalhado à mão" | Média | Médio: precisa exportar do Blender | Reserva |
| E | OpenGameArt, tunakron "3d chess pieces". [link](https://opengameart.org/node/157258) | CC0 | zip de 264,5 KB, glTF + .blend | Não inspecionei | Baixo | Reserva |
| F | OpenGameArt, Lyricsz "Stylized Chess Pieces". [link](https://opengameart.org/content/stylized-chess-pieces) | CC0 | zip de 3,7 MB, sem tabuleiro | Média | Médio | Reserva |
| G | OpenGameArt, JustinARay "Low Poly Chess Set" e a v2 de gubbins. [v1](https://opengameart.org/content/low-poly-chess-set), [v2](https://opengameart.org/content/low-poly-chess-set-v2) | **CC-BY 4.0**. A v2 é derivada, então exige crédito a 2 autores. Na v1, a textura de madeira tem licença de terceiro | 1,8 MB e 1 MB | Média | Baixo | Evitar: a atribuição dupla não traz ganho |
| H | itch: Devil's Work.shop. [link](https://devilsworkshop.itch.io/low-poly-chess-asset-pack) | CC0 1.0 | FBX/OBJ, texturas de 256 px | Baixa/média | Médio: converter FBX | Reserva |
| I | itch: Deplorable Mountaineer. [link](https://deplorablemountaineer.itch.io/chess-board-and-pieces) | CC0 (tag) | zip de 15 MB. Rei com 4.266 triângulos, peão com 2.652 | Média | Médio: Collada/FBX, e a página avisa que as texturas podem não importar bem | Reserva |
| J | itch: Nailfighter "LowPoly Chess Set". [link](https://nailfighter.itch.io/lowpoly-chess-set) | "Free for personal, educational, and commercial", mas **não vi o campo de licença formal** | 163 a 338 faces por peça | Baixa | Baixo | Não usar sem confirmar a licença |
| K | Kenney | CC0 | **Não tem xadrez 3D.** Na busca "board" só aparecem pacotes 2D (Board Game Pack, Icons, Cards) ([kenney.nl/assets?search=board](https://kenney.nl/assets?search=board)) | — | — | Só serve para ícones 2D de interface |
| L | Quaternius | CC0 | **Não tem xadrez** entre os 84 pacotes do site; o mais próximo é o "3D Card Kit" ([quaternius.com](https://quaternius.com/)) | — | — | Descartado |
| M | Sketchfab | Varia por modelo (CC0, CC-BY, NC...) | Variável | Variável | Alto (licença caso a caso) | Evitar. Os downloads grátis estão em transição para o Fab, e modelos CC0, CC-BY-SA e NC não migram ([blog Sketchfab](https://sketchfab.com/blogs/community/sketchfab-update-what-you-need-to-know-now-that-fabs-live/)). A tag "NoAI" não impede usar no jogo, mas aumenta a checagem por modelo |
| N | Lewis chessmen do British Museum no Sketchfab. [conjunto](https://sketchfab.com/3d-models/lewis-chess-set-eddbebab12424c8aa610a21b9b7e19e5) | **CC BY-NC** (conjunto). Peças avulsas são **CC BY-NC-SA** | Scans pesados | Histórico, muito bonito | Alto | Rejeitado: NC/SA num APK distribuído é risco desnecessário |
| O | Smithsonian 3D | Há 3.583 objetos CC0 ([3d.si.edu/cc0](https://3d.si.edu/cc0)) | — | — | — | **Não achei peça de xadrez CC0** |
| P | Texturas: Poly Haven ("lacquered_cherry_wood", "rosewood_veneer1", "dark_wood", "marble_01") e ambientCG | CC0 ([ambientCG](https://docs.ambientcg.com/license/)) | lacquered_cherry_wood em 1k JPG: 618 + 66 + 633 KB = **1,3 MB** (difusa, normal, ARM) | Alta | Baixo | **Usar no tabuleiro 2** |
| Q | HDRI do Poly Haven (studio_small_09, brown_photostudio_02, lebombo) | CC0 | 1k: 1,0 a 1,6 MB. 2k: 3,7 a 6,5 MB | Alta | Baixo | Opcional. Prefiro o `RoomEnvironment` do three.js: 0 bytes, gerado por código |

**Fatos verificados sobre o Poly Haven chess_set** (via API e lendo o JSON do glTF 1k em 2026-12-12):
- **Nós com nome:** `piece_pawn_white_01…08`, `piece_knight_black_02`, `board` etc. O cavalo é uma malha própria de 2.662 triângulos.
- **Pivô:** cada peça já tem o pivô no centro da base (y mínimo = 0, x e z centrados). As casas ficam a 0,058 m de distância e o tabuleiro tem cerca de 0,55 m.
- **Materiais:** só 3, `chess_set_pieces_white`, `chess_set_pieces_black` e `chess_set_board`.
- **Malhas duplicadas:** são 33 malhas, mas **só 7 geometrias distintas** (6 tipos de peça + tabuleiro). O arquivo não usa instância.
- **Autoria:** Riley Queen, publicado em 2023-05-24.

**Decoders do three.js** (tamanhos no repositório mrdoob/three.js; versão mais recente r187, de 2026-10-30):

| Decoder | Arquivos | Tamanho |
|---|---|---|
| Draco | `draco_decoder.wasm` (192 KB) + `draco_wasm_wrapper.js` (58 KB) | 250 KB |
| Basis/KTX2 | `basis_transcoder.wasm` (527 KB) + `.js` (58 KB) | 585 KB |
| **Meshopt** | **`meshopt_decoder.module.js`, arquivo único** | **29 KB** |

---

## 2. Recomendação: 2 sets de peças + 2 tabuleiros

### Set 1, "Clássico": Poly Haven Chess Set (mármore)
- **Fonte:** https://polyhaven.com/a/chess_set. Licença CC0, atribuição opcional (vou creditar mesmo assim).
- **O que fazer no asset** (uma vez, com o CLI gltf-transform, fora do jogo):
  1. Extrair as 6 geometrias únicas (peão, torre, cavalo, bispo, dama, rei). O jogo cria 32 instâncias por código.
  2. Manter os 2 materiais de peça.
  3. Reduzir as texturas das peças para 512 px em WebP/JPG. A peça ocupa pouca tela, então 1k é desperdício. A conta de memória na GPU está na nota abaixo.
  4. Aplicar compressão meshopt.
  5. O pivô não precisa de ajuste. Basta normalizar a escala para casa = 1 unidade (a casa tem 0,058 m).
  6. Não precisa dizimar: cerca de 19k triângulos únicos e cerca de 60k na cena com 32 peças, aceitável em celular intermediário (inferência).
  7. Não precisa de Draco nem KTX2 no MVP.
- **Tamanho estimado** (inferência a partir dos números verificados): geometria deduplicada de cerca de 0,5 MB bruta, 150 a 250 KB com meshopt. Texturas das peças em 512 px, 0,4 a 0,6 MB. **Total do set: cerca de 0,7 MB.**
- **Personalidade de animação:** "peso e elegância".
  - **Movimento:** a peça sobe devagar (ease-out), faz um arco baixo inclinando de leve no sentido do movimento e pousa com assentamento amortecido e som de "toc" de pedra. Duração de 400 a 500 ms.
  - **Cavalo:** arco alto com meia rotação.
  - **Captura:** a peça capturada tomba, desliza para fora do tabuleiro e esmaece.
  - **Xeque:** brilho avermelhado nas bordas do rei.
  - **Paralaxe:** o mármore reflete o mapa de ambiente, e o reflexo "escorrega" com o giroscópio. É o que mais vende profundidade (inferência).

### Set 2, "Brinquedo/Arcade": procedural com primitivas, feito por código
- **Fonte:** nosso próprio código. O código fonte é nosso e não usa asset de terceiro, só o three.js (MIT).
- **Construção:**
  - Cada peça é um `THREE.Group` de primitivas: base em `CylinderGeometry`/`CapsuleGeometry`, cabeça em `SphereGeometry`, coroa em `TorusGeometry` + `ConeGeometry`, ameias da torre em `BoxGeometry`.
  - **O cavalo é o único difícil.** Em estilo brinquedo, um bloco de cabeça (caixa arredondada) + focinho + 2 orelhas em cone + crina de 3 caixas lê bem como "cavalinho". Isso é inferência e é o meu ponto mais fraco (ver o fim).
  - Material `MeshToonMaterial` ou `MeshStandardMaterial` fosco, com 2 paletas: creme e coral contra azul-marinho e menta.
  - Opcional: olhos (2 esferas pretas) no peão e no rei.
- **Tamanho:** cerca de 0 KB de asset. São umas 300 a 500 linhas de JS, no estilo "sem build" do axis-invaders.
- **Por que procedural e não o voxel do Kytric:** as partes são separadas. Isso permite animar a cabeça, os olhos e a coroa sem rig (squash-and-stretch real, olhar para o destino, coroa que balança). Uma malha rígida só aceita animar a peça inteira.
- **Esforço estimado:** 1,5 a 3 dias de dev para as 6 peças ficarem boas, mais iteração visual.
- **Personalidade de animação:** "elástico e travesso".
  - **Antecipação:** a peça se agacha antes de pular (squash), estica no ar e quica ao pousar (easeOutBack).
  - **Peão:** dá pulinhos casa a casa.
  - **Cavalo:** dá cambalhota.
  - **Torre:** "desliza" com rastro.
  - **Captura:** a capturada vira "puf" de confete (partículas) e o atacante faz um pulinho de comemoração.
  - **Xeque:** o rei treme.
  - **Ocioso:** respiração leve, escala de 1,00 a 1,02.
  - Duração de 550 a 700 ms.

### Tabuleiro A, "Mármore Clássico"
- O nó `board` do próprio Poly Haven Chess Set: 2.208 triângulos, base de 0,017 m, com bisel e laca.
- **Texturas:** 1k (difusa 603 KB, normal 227 KB, ARM 756 KB), cerca de 1,6 MB. Convertendo a difusa e a ARM para WebP de 1k, deve cair para algo entre 0,5 e 0,8 MB (inferência).
- CC0, mesma fonte do set 1.

### Tabuleiro B, "Madeira de Mesa / Arcade"
- **Geometria:** procedural. Uma `BoxGeometry` para a moldura e 64 casas, ou 1 plano com shader de xadrez.
- **Moldura:** textura Poly Haven **"Lacquered Cherry Wood"** (CC0; escaneamento de Jenelle van Heerden, processamento de Rico Cilliers), cerca de 1,3 MB em 1k JPG, ou cerca de 0,4 a 0,6 MB em WebP de 512 a 1k (inferência).
- **Casas:** cores sólidas claro/escuro, com leve variação por shader.
- **Variante opcional de 0 bytes "Neon Arcade":** casas emissivas que pulsam na casa de destino. Combina com o set Brinquedo.

**Tamanho total estimado do primeiro carregamento** (inferência): three.js de cerca de 170 a 200 KB com gzip, set Clássico de cerca de 0,7 MB, tabuleiro A de cerca de 0,7 MB e tabuleiro B de cerca de 0,5 MB, **somando cerca de 2,0 a 2,5 MB**. Num 4G de 5 a 10 Mbit/s, isso dá de 2 a 4 s. **Meta: no máximo 3 MB no total.** Quem escolher só o Brinquedo baixa bem menos se o carregamento for preguiçoso, por set escolhido.

**Inferência importante para quem desenha a jornada:** cada celular renderiza a própria cena. Então **o tabuleiro pode ser uma preferência só local**, sem precisar sincronizar. **O set de peças precisa ir para a sala:** o celular A desenha as peças de B com o set que B escolheu. Com sets diferentes no mesmo tabuleiro, os dois precisam ter a mesma escala (casa = 1 unidade) e alturas parecidas.

**Nota sobre memória de GPU (inferência):** cada textura 1k RGBA com mipmaps ocupa cerca de 5,6 MB descomprimida na GPU. Com as 9 texturas do Poly Haven em 1k, isso passa de 50 MB. Em 512 px, as 6 texturas de peça caem para cerca de 1,4 MB cada. É esse ganho que justifica o KTX2 numa fase 2: a textura fica comprimida na própria GPU. O custo é o transcoder de 585 KB.

---

## 3. Plano B

1. **Se o Brinquedo procedural ficar com cara de "arte de programador":** trocar pelo **Kytric Voxel** (CC0, glTF, cerca de 1 a 2 MB o pacote inteiro). Ainda dá para animar a peça inteira com squash-and-stretch por escala. Antes, abrir o zip e confirmar que as peças de xadrez estão em glTF separado (não verifiquei o conteúdo).
2. **Se precisar de um terceiro set "Madeira Staunton" sem depender de asset:**
   - Fazer as peças torneadas com `LatheGeometry` a partir de perfis 2D, com uns 10 a 20 pontos cada. Peão, torre (mais as ameias em caixas), bispo, dama (mais esferas na coroa) e rei (mais a cruz em caixas) saem em cerca de 1 a 2 dias.
   - **Cavalo:** `ExtrudeGeometry` da silhueta Staunton com bisel. Fica achatado visto de lado. A alternativa é **reaproveitar o cavalo do Poly Haven** (CC0, 2.662 triângulos) com material de madeira. Esta é a solução mais barata e a que eu escolheria.
   - Textura de madeira: Poly Haven "rosewood_veneer1" ou "dark_wood" (CC0).
3. **Se o realismo do Poly Haven não bastar:** usar o "A Beautiful Game" (CC-BY 4.0) só com dizimação agressiva (meshopt simplify para cerca de 5%) e sem transmission/volume. São mais de 1 dia de pipeline e exige atribuição. Não recomendo para o MVP.
4. **Blender (alternativa de produção própria):** modelar 6 peças estilizadas e um cavalo leva de 3 a 6 dias para alguém com experiência média. Só vale se o set virar a identidade visual do jogo.

---

## 4. Arquivo de créditos (`CREDITS.md` + tela "Créditos" no app)

```markdown
# Créditos e licenças

## Modelos 3D
- "Chess Set" — Riley Queen, via Poly Haven (https://polyhaven.com/a/chess_set).
  Licença CC0 1.0 (domínio público). Modificado: geometrias deduplicadas,
  texturas redimensionadas, compressão meshopt.

## Texturas
- "Lacquered Cherry Wood" — Jenelle van Heerden (scan) e Rico Cilliers (processamento),
  via Poly Haven (https://polyhaven.com/a/lacquered_cherry_wood). Licença CC0 1.0.

## Peças "Brinquedo" e tabuleiro procedural
- Geometria gerada por código próprio deste projeto.

## Software
- three.js — Copyright © 2010-2026 three.js authors. Licença MIT.
  (texto completo da licença MIT incluído em /licenses/three.js-LICENSE.txt)
- meshoptimizer (meshopt_decoder) — Copyright © Arseny Kapoulkine. Licença MIT.
  (texto completo em /licenses/meshoptimizer-LICENSE.txt)

## Se adotados depois (exigem atribuição):
- [se usar] "A Beautiful Game" — © 2020 ASWF (MaterialX Project); conversão glTF © 2022 Ed Mackey.
  CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Alterações: <listar>.
- [se usar Draco/KTX2] Draco e Basis Universal — Apache License 2.0 (incluir NOTICE).
```

**A única obrigação legal de fato no MVP é o MIT:** o aviso de copyright e o texto da licença do three.js e do meshopt precisam ir junto, tanto no GitHub Pages quanto dentro do APK. O CC0 não exige nada; creditar é cortesia. O ano em "2010-2026" é suposição minha; copie o LICENSE da versão exata que for usada.

---

## Ponto de menor confiança
**A qualidade visual do set "Brinquedo" procedural, sobretudo o cavalo.** A conta de tamanho e a vantagem para animar são sólidas. Já "parecer brinquedo charmoso e não arte de programador" é julgamento estético que só um protótipo confirma. Sugestão: um spike de meio dia com o cavalo e o peão antes de decidir entre o procedural e o Kytric Voxel.

**O que não verifiquei:**
- **Compressão do GitHub Pages para `.glb`:** não sei se o Pages aplica gzip a `.glb` (`model/gltf-binary`). Isso pode aumentar o set Clássico entre 10% e 30%.
- **Zip do Kytric:** não abri o conteúdo do pacote.

Fontes consultadas em 2026-12-12: polyhaven.com/a/chess_set (API `api.polyhaven.com/info/chess_set` e `/files/chess_set`), polyhaven.com/license, github.com/KhronosGroup/glTF-Sample-Assets (README, LICENSE e API de conteúdo), github.com/mrdoob/three.js (API de conteúdo e releases), kenney.nl, quaternius.com, opengameart.org (5 páginas), itch.io (6 páginas), sketchfab.com (blog e páginas do British Museum), 3d.si.edu/cc0, docs.ambientcg.com/license.

#### Verificação adversarial: assets-3d

**Resumo:** O relatório é confiável no que mais pesa: o set 1 (Poly Haven Chess Set, CC0). Confirmei pela API e pelo JSON do glTF 1k: autoria, data, 76.920 triângulos, 33 nós com nome, 3 materiais, ausência de instância, pivô na base (y mínimo = 0) e os tamanhos de arquivo. Os tamanhos dos decoders do three.js e a data da r187 também conferem. Há erros que precisam ser corrigidos antes da decisão:
(1) A cena com 32 peças tem 74.712 triângulos (76.920 com o tabuleiro), não "cerca de 60k". É 25% a mais. Ainda dá para celular, mas a afirmação de que "não precisa dizimar" passa a pedir um teste em aparelho real.
(2) A conta de "three.js com cerca de 170 a 200 KB com gzip" supõe um build minificado. Na r187 o repositório e o pacote npm (pela listagem do jsDelivr) trazem só three.core.js (1,47 MB) e three.module.js (0,66 MB), sem .min. Esse é o maior ponto cego da frente: o three.js atual não tem build UMD/global. Isso conflita com o estilo "JS puro, sem build, namespace global" do axis-invaders e obriga a usar `<script type="module">` com importmap. A frente nem toca no assunto.
(3) A licença do Nailfighter é CC0, declarada no campo Asset license; o relatório diz que não a viu.
(4) Os tamanhos dos zips do Kytric estão trocados: o .vox tem 17 MB e as cenas Godot têm 1,8 MB.
(5) A afirmação sobre o Sketchfab/Fab está certa no conteúdo, mas a fonte citada (o blog) não a sustenta.
(6) O GitHub Pages provavelmente não aplica gzip ao .glb. As evidências são de fórum e conflitantes, mas o meshopt já resolve a maior parte disso.
O que mudar: corrigir os números, adicionar a decisão sobre ES modules/importmap (ou vendorizar um build minificado) e medir em aparelho real. Também vale registrar que a frente gravou arquivos no scratchpad, violando a regra de somente leitura. Fora dos projetos o impacto é baixo, mas a regra foi quebrada.
PONTO DE MENOR CONFIANÇA desta verificação: o comportamento de gzip do GitHub Pages para .glb. As fontes são posts de fórum que se contradizem, e só um `curl -I` num .glb publicado resolve a dúvida.

- **[confirmado]** Poly Haven 'Chess Set': autoria de Riley Queen, publicado em 2023-05-24, 76.920 polígonos, licença CC0. _Evidência:_ https://api.polyhaven.com/info/chess_set (authors: Riley Queen; date_published 1684886400 = 2023-05-24; polycount 76920). Licença: https://polyhaven.com/license (CC0, crédito opcional). Observação: os Termos de Serviço do Poly Haven proíbem scraping e as renders/textos não são CC0, só os assets.
- **[confirmado]** glTF 1k: .bin de 1,73 MB + 9 texturas JPG 1k, cerca de 6,9 MB no total; texturas do tabuleiro somam cerca de 1,6 MB (603 + 227 + 756 KB). _Evidência:_ https://api.polyhaven.com/files/chess_set: o chess_set.bin tem 1.732.220 B (a URL aponta para a pasta 8k, ou seja, é o mesmo .bin em todas as resoluções). As 9 texturas somam 5.197.869 B; com o .gltf de 53.740 B, o pacote dá cerca de 6,98 MB. Tabuleiro: 602.985 + 227.381 + 756.404 B.
- **[confirmado]** 33 nós com nome (piece_pawn_white_01… e board), 3 materiais (pieces_white, pieces_black, board) e nenhum uso de instância. _Evidência:_ https://dl.polyhaven.org/file/ph-assets/Models/gltf/1k/chess_set/chess_set_1k.gltf: 33 nós e 33 malhas, com o nó i apontando para a malha i, cada malha usada uma única vez. Materiais: 0 pieces_white, 1 board, 2 pieces_black.
- **[confirmado]** Cada peça tem 1,6k a 4,2k triângulos e o cavalo tem 2.662; o pivô fica no centro da base (y mínimo = 0). _Evidência:_ Mesmo glTF, contagem de índices dividida por 3: peão 1.640, torre 2.976, bispo 2.924 (em 2 primitivas), cavalo 2.662, dama 2.940, rei 4.172, tabuleiro 2.208. O y mínimo de POSITION fica entre 0 e -0,000267. Em x/z o centro é aproximado: o cavalo vai de z -0,021 a +0,024.
- **[corrigido]** Só existem 7 geometrias distintas, cerca de 19k triângulos únicos e cerca de 60k triângulos na cena com 32 peças. _Evidência:_ Soma das contagens do glTF: 4×2.976 + 4×2.924 + 16×1.640 + 4×2.662 + 2×2.940 + 2×4.172 = 74.712 triângulos nas 32 peças, ou 76.920 com o tabuleiro (bate com o polycount da API). Os triângulos únicos somam 19.522, o que confere. A afirmação de que as malhas são idênticas é inferência: confirmei só contagens e bounding boxes iguais (as pretas espelhadas em X/Z), não comparei os bytes. Correção: São cerca de 19,5k triângulos únicos, e a cena tem 74.712 triângulos nas 32 peças (76.920 com o tabuleiro), não cerca de 60k. Antes de dispensar a dizimação, é preciso validar o frame rate num celular intermediário. As peças pretas parecem ser as brancas giradas 180°; confirmar que o vértice e o UV são idênticos antes de deduplicar
- **[confirmado]** Khronos 'A Beautiful Game': CC-BY 4.0 (© 2020 ASWF e © 2022 Ed Mackey), GLB de cerca de 43 MB, usa transmission/volume e tem variante Draco + KTX2. _Evidência:_ https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/ABeautifulGame: os dois copyrights CC BY 4.0, as extensões KHR_materials_transmission/volume e a pasta glTF-Binary-KTX-ETC1S-Draco. A página do .glb mostra 41 MB, provavelmente MiB, o que dá cerca de 43 MB decimais. Não verifiquei os 1,5M de triângulos nem os 12,1 MB da variante comprimida.
- **[corrigido]** Kytric 'Voxel Board Games': CC0, 380 modelos com xadrez entre eles, .vox/.obj/.gltf; zips de 1 a 1,8 MB, exceto as cenas Godot com 17 MB. _Evidência:_ https://kytric.itch.io/board-game-assets: CC0, 380 modelos, inclui xadrez. Arquivos: BoardGames-gltf.zip 1,2 MB, obj.zip 1 MB, vox.zip 17 MB, GodotDemoScenes.zip 1,8 MB. É 'Name your own price'. Correção: O pacote de 17 MB é o .vox, não o das cenas Godot (que tem 1,8 MB). O pacote glTF tem 1,2 MB. Continua sem confirmação se as peças de xadrez vêm em glTF separados
- **[corrigido]** Nailfighter 'LowPoly Chess Set': não há campo de licença formal; não usar sem confirmar. _Evidência:_ https://nailfighter.itch.io/lowpoly-chess-set: o campo 'Asset license' diz Creative Commons Zero v1.0 Universal. Faces: rei 305, dama 265, bispo 248, cavalo 285, torre 338, peão 163, tabuleiro 77. Formatos .fbx e .blend. Correção: A licença é CC0, pelo campo formal Asset license. A contagem de 163 a 338 faces confere. Continua sendo reserva por ser de baixa fidelidade e vir em FBX
- **[confirmado]** Decoders do three.js: Draco 192 KB + 58 KB, Basis 527 KB + 58 KB, meshopt_decoder.module.js com 29 KB em arquivo único. _Evidência:_ API do GitHub mrdoob/three.js: examples/jsm/libs/draco/gltf/draco_decoder.wasm 192.420 B e draco_wasm_wrapper.js 58.456 B; basis_transcoder.wasm 527.333 B e .js 57.529 B; meshopt_decoder.module.js 28.989 B. Atenção: o Draco 'completo', fora da subpasta gltf/, tem 285.747 B. É preciso usar a subpasta gltf/.
- **[confirmado]** A versão mais recente do three.js é a r187, de 2026-10-30. _Evidência:_ https://api.github.com/repos/mrdoob/three.js/releases: r187 publicada em 2026-10-30T08:03:18Z; r186 em 2026-09-24.
- **[nao_verificavel]** O three.js pesa cerca de 170 a 200 KB com gzip (base da meta de no máximo 3 MB no primeiro carregamento). _Evidência:_ Na tag r187, o build/ tem três.core.js com 1.474.799 B e three.module.js com 658.900 B. Não há .min.js nem build UMD/global (API do GitHub build?ref=r187; jsDelivr three@0.187.0 lista /build/ sem .min). O GLTFLoader.js tem mais 119.861 B sem minificação. Correção: Os 170 a 200 KB só valem com minificação, seja por jsDelivr com auto-.min, seja por um passo de build. Servindo os arquivos crus pelo GitHub Pages com gzip, a estimativa (inferência) é de 400 a 500 KB. Além disso, não existe mais build global: o three.js exige ES modules com importmap, o que muda o padrão 'script + namespace global' do axis-invaders
- **[confirmado]** Lacquered Cherry Wood: CC0, scan de Jenelle van Heerden e processamento de Rico Cilliers; 1k JPG com difusa 618 KB, normal 66 KB e ARM 633 KB, cerca de 1,3 MB. _Evidência:_ https://polyhaven.com/a/lacquered_cherry_wood (autores e CC0; 'Unlocked August 11, 2026', ou seja, saiu do Vault de acesso antecipado) e https://api.polyhaven.com/files/lacquered_cherry_wood (Diffuse 618.034 B, nor_gl 66.478 B, arm 633.310 B).
- **[corrigido]** Sketchfab: os downloads grátis estão em transição para o Fab, e modelos CC0, CC-BY-SA e NC não migram (fonte: blog do Sketchfab). _Evidência:_ O blog citado (sketchfab.com/blogs/community/sketchfab-update-what-you-need-to-know-now-that-fabs-live/) não menciona CC0, SA ou NC; só diz que haverá aviso antes do fim dos downloads grátis. O mapeamento aparece em outras fontes, que encontrei na busca mas não abri: a doc da Epic 'migrating-assets-to-fab' e o fórum da Unreal ('Corresponding license not found on fab' para by-nc-sa). Correção: A conclusão (evitar o Sketchfab) se mantém, mas a fonte certa é a doc da Epic, onde só CC BY e Standard são mapeados. O status em 2026 (se as licenças grátis já foram removidas do Sketchfab) não está confirmado
- **[confirmado]** Lewis Chess Set (British Museum, Sketchfab) é CC BY-NC. _Evidência:_ https://sketchfab.com/3d-models/lewis-chess-set-eddbebab12424c8aa610a21b9b7e19e5: CC BY-NC 4.0, @britishmuseum, 63,6k triângulos. Não chequei as peças avulsas (o NC-SA alegado).
- **[confirmado]** Kenney não tem xadrez 3D (a busca 'board' só traz 2D) e Quaternius não tem xadrez entre 84 pacotes. _Evidência:_ https://kenney.nl/assets?search=chess retorna 'no results'. A busca 'board' traz Board Game Icons/Info/Pack, Domino, Playing Cards (2D) e Mini Skate (3D). https://quaternius.com/ tem 84 pacotes, sem xadrez; o mais próximo é o '3D Card Kit - Fantasy'.
- **[nao_verificavel]** Itens do OpenGameArt (Clint Bellanger, tunakron, Lyricsz, JustinARay/gubbins) são CC0/CC-BY com os tamanhos citados. _Evidência:_ opengameart.org/content/chess-pieces-0 e opengameart.org/node/157258 retornaram HTTP 403 no WebFetch.
- **[nao_verificavel]** Talvez o GitHub Pages não aplique gzip a .glb (model/gltf-binary). _Evidência:_ Busca: o fórum do three.js (discourse.threejs.org/t/how-to-use-gzip-compression-with-glb-files/24369) diz que o Pages não comprime glTF; um blog do GitLab diz que o Pages comprime por padrão, sem citar .glb. Não há documentação oficial. Para fechar a questão, rodar `curl -I -H 'Accept-Encoding: gzip'` num .glb publicado.
- **[confirmado]** Memória de GPU: uma textura 1k RGBA com mipmaps ocupa cerca de 5,6 MB; as 9 texturas passam de 50 MB; em 512 px são cerca de 1,4 MB cada. _Evidência:_ Cálculo: 1024² × 4 B = 4 MiB, × 4/3 de mipmaps = 5,59 MB; × 9 = 50,3 MB; 512² × 4 × 4/3 = 1,4 MB. É aritmética padrão, sem fonte externa.

**Lacunas apontadas:**
- Integração com o estilo 'sem build' do axis-invaders: o three.js r187 não tem build UMD/global nem .min no repositório ou no npm. É preciso decidir entre `<script type="module">` com importmap via CDN (jsDelivr/unpkg, com dependência de rede e versão fixa) e vendorizar os arquivos no repositório do Pages. Isso afeta a explicabilidade e o tamanho do carregamento (de cerca de 170 KB a cerca de 450 KB com gzip).
- Funcionamento offline e dentro do APK: se o three.js e os assets vêm de CDN, o WebView do anfitrião depende de rede e de CORS. A frente não diz onde os assets ficam hospedados (Pages, CDN ou dentro do APK).
- Teste de desempenho real: cerca de 75k triângulos, 33 draw calls sem instância, PBR com mapa de ambiente e sombras em celular intermediário e em iPhone Safari. Não houve nenhuma medição; a recomendação de InstancedMesh ou de mesclar malhas não foi avaliada.
- Coerência visual quando os dois jogadores usam sets diferentes: o set PBR de mármore precisa de mapa de ambiente e iluminação física, e o set Toon usa iluminação estilizada. A frente cobre só a escala, não a iluminação nem o material conjunto na mesma cena.
- Carregamento preguiçoso que considera o set do adversário: cada celular precisa baixar também o set que o oponente escolheu. A estimativa de bytes deveria cobrir o pior caso (os dois sets).
- Limite de memória do Safari no iOS e risco de perda de contexto WebGL com texturas 1k sem compressão: o KTX2 foi deixado para a fase 2 sem estimar o risco no iPhone.
- Conteúdo do zip do Kytric (se as peças de xadrez vêm em glTF separado e com qual escala/pivô), que sustenta o plano B, não foi aberto.
- Licença dos sons citados ('toc de pedra', confete): a frente propõe áudio sem indicar fonte nem licença.
- A frente violou a regra de somente leitura ao gravar 2 arquivos no scratchpad. O impacto é baixo, mas é preciso garantir que futuras execuções sigam a regra.

---

### Frente: jornada

# Jornada do jogador: xadrez 3D em dupla (anfitrião no APK e convidado pelo link)

**Resumo:** dá para copiar o funil do axis-invaders quase inteiro, mas não tudo. Três coisas do axis não servem para xadrez e precisam ser decididas antes de codar:

1. **Anfitrião que recarrega perde a partida.** No axis a sala nasce na memória do anfitrião: `coop.js:55` cria um código novo a cada `host()`, e um recarregamento recomeça do zero. Num jogo de 3 minutos isso é tolerável. Numa partida de xadrez de 25 minutos, uma ligação recebida no Android do anfitrião (que pode ter a WebView descartada) apaga o jogo.
2. **Permissão do giroscópio no iOS.** O pedido tem que sair de dentro de um gesto real do usuário. Os botões do axis são processados no loop de quadros (`game.js:717-720`, `ns.input.pressed('confirm')`), que já não conta como gesto. O caminho que funciona no próprio axis é o listener de `click` em fase de captura usado para tela cheia (`immersive.js:30-34`).
3. **Escolha de set e quem vê o quê.** Isso não existe no axis, e é aqui que mora o risco de legibilidade.

---

## 0. O que foi verificado no axis-invaders (base do desenho)

| Fato verificado | Fonte |
|---|---|
| Anfitrião: **2 JOGADORES → nome → MODO DUPLA (PAIR)**. O nome vem **antes** de abrir a sala. | `game.js:736-740`, `game.js:628` |
| Convidado: link `?room=` abre **CONVITE · SALA X → ENTRAR / AGORA NÃO**. ENTRAR leva ao nome, e só depois ele conecta. | `main.js:48-49`, `game.js:1204-1219`, `game.js:629` |
| O nome fica salvo no aparelho (`localStorage`, chave `axis-invaders-name`) e vem preenchido na tela de nome, que **sempre aparece**. | `game.js:57-59`, `game.js:604-614` |
| O telefone só funciona como etiqueta NFC **enquanto a tela PAIR está aberta**. | `game.js:702-703` |
| PAIR mostra o código, o QR e o link. Conforme o caso mostra **ENCOSTE O OUTRO CELULAR**, **LIGAR NFC**, "não convida por NFC: use o QR" ou, no navegador do Android, **BAIXAR APP**. | `game.js:1140-1200` |
| Lobby: cada um escolhe e toca PRONTO. Trocar a escolha cancela o PRONTO, e um segundo toque na mesma carta já vale como PRONTO. O anfitrião dá início quando os dois estão prontos e a conexão não está perdida. | `game.js:646-668`, `coop.js:365-370` |
| Se o convidado sai do lobby, o anfitrião volta ao PAIR e espera outro. | `coop.js:210-216` |
| Conexão perdida após 4 s de silêncio. Um ping a cada 1,5 s sem tráfego mantém a vida, então funciona mesmo em jogo parado, como o xadrez. | `coop.js:16`, `net.js:17`, `net.js:244-254` |
| Recarregar no Safari mantém a identidade: o `clientId` fica no `sessionStorage` e o convidado retoma o lugar. | `net.js:33-45`, `coop.js:65-77` |
| Terceiro aparelho vê "sala ocupada… tentando de novo". | `coop.js:78`, `game.js:1223` |
| Versões diferentes não pareiam (`PROTO`). | `coop.js:15`, `coop.js:134-137` |
| Fechar a página manda `bye` na hora, exceto quando ela vai para o bfcache. | `coop.js:395-397` |
| O canal do Supabase usa o prefixo `realtime:axis-` + código. O xadrez **precisa trocar o prefixo**, senão divide o espaço de salas com o axis. | `net.js:290` |
| O APK chama `setPreferredService` em primeiro plano, então dois apps com o mesmo AID NFC (axis e xadrez no mesmo Android) convivem: vence o que está na frente. | `MainActivity.java:406`, `apduservice.xml:9` |
| Android como **convidado** por NFC: **ainda não testado**. | `TESTE-DUPLA.md:45-47` |
| iPhone não vibra pelo navegador. | `README.md:86` |

Inferência relevante: o axis e o xadrez ficam na **mesma origem** (`tiagosalviatto.github.io`) e por isso compartilham `localStorage`. O xadrez pode ler `axis-invaders-name` para já sugerir o nome na primeira vez. Isso também significa que as chaves próprias precisam de prefixo diferente.

---

## 1. Diagrama da jornada (lado a lado)

```
ANFITRIÃO (APK Android)                         CONVIDADO (navegador, iPhone/Android)
──────────────────────────────────────          ──────────────────────────────────────
[A0] Abre o app → MENU
     "JOGAR COM ALGUÉM" (grande)
     ("PASSA-E-JOGA", se aprovado — ver §3.9)
     Se há partida salva < 3 h:
     "CONTINUAR COM <nome>" no topo
        │ toca JOGAR COM ALGUÉM
[A1] NOME (pré-preenchido; 1ª vez vazio
     ou sugerido do axis) → COMEÇAR
        │  (pré-carrega assets dos 2 sets
        │   em segundo plano daqui em diante)
[A2] SALA (PAIR)                                 (celular bloqueado ou em qualquer app)
     código grande + QR + link
     "ENCOSTE O OUTRO CELULAR" pulsando
     (ou LIGAR NFC / "use o QR")
     status: "aguardando o jogador 2…"
     [COMPARTILHAR LINK] (se aprovado §5)
     [VOLTAR]
        │ ←—— encostar costas com costas ~2 s ——→ [B0] aviso NFC do sistema (ou Câmera no QR)
        │                                               │ toca no aviso
        │                                        [B1] CONVITE · SALA XXXXXX
        │                                             "<anfitrião> te chamou p/ xadrez"
        │                                             (nome do anfitrião só se vier no link,
        │                                              ver §3.8; senão texto genérico)
        │                                             [ENTRAR]   [AGORA NÃO]
        │                                               │ ENTRAR (1º gesto: tela cheia no
        │                                               │ Android; começa a baixar assets)
        │                                        [B2] NOME (pré-preenchido se já jogou) → COMEÇAR
        │                                        [B3] "chamando o anfitrião…" (≤ 1-2 s)
        │  hello/welcome  ◄──────────────────────────►
[A3] LOBBY (escolha)                             [B4] LOBBY (escolha) — mesma tela
     topo: "VOCÊ + Ana"   [SAIR]                      topo: "VOCÊ + Tiago"  [SAIR]
     prévia 3D girando: rei + cavalo do set           idem
     sobre uma casa do tabuleiro escolhido;
     loop curto da "animação de captura" do set
     ◄ SET ►  (desliza)   ◄ TABULEIRO ►
     linha do adversário: "Ana: Neon ✓ PRONTO"
       ou "Ana está escolhendo…"
       ou "carregando peças de Ana… 70%"
     [PRONTO]  (iOS: este toque pede o giroscópio)     [PRONTO]
        │ os dois PRONTO + os dois com assets carregados
[A4] SORTEIO DE CORES (~1,5 s, mesma animação nas duas telas,
     resultado decidido pelo anfitrião): "Você joga de BRANCAS"
        │
[A5] PARTIDA                                     [B5] PARTIDA
     topo: Ana (pretas) · peças capturadas            topo: Tiago (brancas) · capturadas
     tabuleiro 3D, suas peças embaixo, parallax       idem, visto do lado das pretas
     faixa "SUA VEZ" / "vez de Ana…"
     toque-toque (ou arrastar), pontos de lance legal, último lance e xeque destacados
     menu ⋯ : OFERECER EMPATE · DESISTIR · GIROSCÓPIO on/off · SAIR
        │ xeque-mate / afogamento / empate / desistência
[A6] FIM: "XEQUE-MATE — Ana venceu"              [B6] mesma tela, ponto de vista oposto
     [REVANCHE] [TROCAR PEÇAS] [SAIR]                 [REVANCHE] [TROCAR PEÇAS] [SAIR]
     "Ana quer revanche ✓"
        │ os dois REVANCHE → volta a [A4]/[B5] com cores trocadas, sem novo convite
        │ TROCAR PEÇAS (qualquer um) → os dois voltam a [A3]/[B4], escolhas mantidas, PRONTO zerado
        │ SAIR → menu; o outro vê "<nome> saiu da sala"
```

---

## 2. Telas do MVP: estados e transições

Os nomes de estado seguem `game.js:5-8`.

| Estado | Quem | Mostra | Sai para |
|---|---|---|---|
| `MENU` | ambos | JOGAR COM ALGUÉM; CONTINUAR (se há partida salva); PASSA-E-JOGA (se aprovado) | `NAME` (anfitrião); `RESUME` |
| `JOIN` (convite) | convidado | CONVITE · SALA; ENTRAR / AGORA NÃO | ENTRAR → `NAME`; AGORA NÃO → `MENU` (limpa `?room`, `coop.js:233-241`) |
| `NAME` | ambos | campo pré-preenchido; COMEÇAR / VOLTAR | anfitrião → `PAIR`; convidado → `JOIN` conectando |
| `PAIR` | anfitrião | código, QR, NFC (on/off/indisponível), status, COMPARTILHAR?, VOLTAR | chega o `hello` → `SELECT`; VOLTAR → `MENU` |
| `JOIN` conectando | convidado | "chamando o anfitrião…"; após 8 s "o convite pode ter expirado"; sala ocupada; erro de versão | `welcome` → `SELECT`; VOLTAR → `MENU` |
| `SELECT` (lobby) | ambos | prévia 3D, carrossel de set, carrossel de tabuleiro, estado do outro (escolhendo, carregando, pronto), PRONTO, SAIR | os dois prontos e carregados → `DRAW`; o outro saiu → anfitrião `PAIR` / convidado overlay |
| `DRAW` (sorteio) | ambos | animação de moeda ou rei girando; "você joga de X" | → `PLAY` (automático) |
| `PLAY` | ambos | tabuleiro, faixa de vez, nomes, capturadas, menu ⋯ | fim → `OVER`; overlays abaixo |
| overlay `PROMO` | quem promove | 4 peças do próprio set (dama em destaque) | escolha → lance enviado |
| overlay `OFFER` | quem recebe | "Ana oferece empate" ACEITAR / RECUSAR | → `OVER` ou volta a `PLAY` |
| overlay `CONFIRM` | quem toca | "Desistir?" SIM / NÃO | → `OVER` |
| overlay `LOST` | ambos | CONEXÃO PERDIDA / SEM CONEXÃO / X SAIU / OUTRO APARELHO ENTROU (textos de `game.js:1261-1273`), com o tabuleiro visível esmaecido atrás; VOLTAR AO MENU | some sozinho quando volta (resync) |
| `OVER` | ambos | resultado e motivo; REVANCHE (mostra se o outro já pediu), TROCAR PEÇAS, SAIR | `DRAW` / `SELECT` / `MENU` |

Protocolo, por inferência a partir do axis: mantém `hello`, `welcome`, `full`, `ver`, `lobby` e `bye`. O `lobby` ganha `set`, `board`, `loaded` e `ready`. Mensagens novas:

- `move {ply, uci}`: convidado → anfitrião.
- `state {moves[], white, sets, names, result, seq}`: anfitrião → convidado. Vai depois de cada lance, a cada `welcome` e como substituto do `go`.
- `offer`, `resign` e `rematch`.

O xadrez troca ~18 mensagens/s por ~1 ping a cada 1,5 s mais uma mensagem por lance, então a cota do Supabase (`README.md:152-155`) deixa de ser preocupação.

---

## 3. Decisões de design (com justificativa e alternativa descartada)

### 3.1 Quem joga de brancas
**Decisão:** sorteio na 1ª partida, decidido pelo anfitrião e mostrado como animação nas duas telas; as cores **alternam a cada revanche**.
- **Por quê:** é o padrão das plataformas. O lichess ainda permite cor fixa, mas em desafio direto o "aleatório" é a norma; o rematch troca de lado (relato de fórum: [lichess forum, consecutive games](https://lichess.org/forum/lichess-feedback/consecutive-games-with-the-same-color); pedido para *não* trocar em revanche de posição: [lichess forum](https://lichess.org/forum/lichess-feedback/cr-allow-not-switching-sides-in-a-from-position-rematch)). O sorteio também vira um momento de "show" barato, coerente com o pilar de animação.
- **Descartada:** o anfitrião escolhe a cor. Exigiria mais um controle no PAIR ou no lobby e deixa o convidado sem voz. O chess.com permite escolher ao desafiar um jogador específico (artigo de suporte citado na busca, sem confirmar a UI atual: [support.chess.com 1241](https://support.chess.com/article/1241-how-do-i-play-a-friend)). Pode virar opção depois.

### 3.2 Tabuleiro: cada um vê o seu
**Decisão:** o tabuleiro escolhido é **local**. Cada um vê o próprio, porque é puramente cosmético e não afeta o adversário.
- **Por quê:** é como lichess e chess.com tratam tema de tabuleiro: uma preferência de exibição da conta (chess.com: [Board and Pieces](https://support.chess.com/en/articles/8594320-how-do-i-change-my-background-board-and-pieces)). A página não diz explicitamente que é só local; isso é inferência, apoiada no fato de que o lichess aplica o tema via CSS no cliente.
- **Descartada:** o anfitrião escolhe um tabuleiro comum. Cria assimetria e mais uma sincronização sem ganho de jogo.

### 3.3 Peças: cada um vê o set que o adversário escolheu
**Decisão:** **as peças do adversário aparecem no set dele.** As minhas aparecem no meu set. Nas duas telas o set de cada lado é o mesmo; só muda o ponto de vista.
- **Por quê:** é isso que dá sentido a "escolher o set antes da partida" e a "cada set tem suas animações". Se o set fosse só local, a captura do adversário não teria a "assinatura" dele. Dono da peça fica *mais* óbvio com dois sets diferentes, não menos.
- **Risco real:** reconhecer o **tipo** de peça num set que você não escolheu (um cavalo estilizado demais vira "o que é isso?").
- **Regras para garantir legibilidade** (inferência, a validar com a frente de assets):
  1. Todo set mantém a **silhueta Staunton**: cruz no rei, coroa na dama, mitra no bispo, cabeça de cavalo, ameias na torre, bola no peão. O "tema" vai no material, nos detalhes e na animação, não na silhueta.
  2. Todo set entrega **duas variantes de material, clara e escura**. Brancas usam sempre a clara e pretas a escura, independentemente de quem escolheu o set. Dois jogadores com o mesmo set funcionam sem caso especial.
  3. Critério de aceite do asset: diferença de luminância mínima entre a variante clara e a escura, e de cada variante contra as duas cores de casa de **todos** os tabuleiros. Exemplo: contraste ≥ 3:1, a calibrar com captura de tela real.
  4. Um anel ou sombra sutil na base com a cor do lado, como reforço.
- **Descartada:** fazer como o lichess, onde cada um vê tudo no próprio set. É mais simples e legível, mas esvazia o pilar 2. Pode existir como opção "ver tudo no meu set" pós-MVP.

### 3.4 Quando pedir o giroscópio no iOS
**Decisão:** no toque em **PRONTO**, só no iOS e só se ainda não foi decidido. Na prévia do lobby, o parallax funciona arrastando o dedo; um chip "✦ inclinar" também pode disparar o pedido mais cedo.
- **Fato:** `DeviceOrientationEvent.requestPermission()` só é aceito dentro de um gesto do usuário ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/DeviceOrientationEvent/requestPermission_static); [Apple forums](https://developer.apple.com/forums/thread/128376)). Um relato diz que funciona em `click`/`touchend` e não em `touchstart` ([Defold forum](https://forum.defold.com/t/how-to-force-safari-browser-to-allow-deviceorientation-permission-solved/75641)), e passar por `postMessage`/worker antes da chamada quebra o gesto ([WebKit bug 269706](https://bugs.webkit.org/show_bug.cgi?id=269706)). Depois de "Cancelar", o Safari não deixa pedir de novo na mesma sessão ([Apple discussions](https://discussions.apple.com/thread/255598032)).
- **Consequência técnica (fato no código):** o PRONTO do axis é processado no loop de quadros, então chamar dali **não vai funcionar**. É preciso um listener de `click` em captura, como `immersive.js:30-34`, que verifica se o toque caiu no botão PRONTO e chama `requestPermission()` de forma síncrona.
- **Por que PRONTO:** o diálogo do sistema aparece num momento de espera natural (aguardando o outro), depois que o jogador já viu a prévia e entendeu o valor do efeito.
- **Descartadas:**
  - Pedir em ENTRAR: um diálogo assustador antes de o convidado sequer entrar.
  - Pedir no primeiro lance: interrompe a partida.
- Android (Chrome e WebView do APK) não pede permissão. Isso é inferência, porque não testei a WebView do APK.
- Recalibração: o ângulo "neutro" é o da mão no início da partida, deriva devagar de volta ao neutro, inclinação limitada a ±10°, e respeita `prefers-reduced-motion`. Também é inferência de design.

### 3.5 Prévia 3D e download
**Decisão:** o pré-carregamento dos **dois sets do MVP e dos tabuleiros começa no NOME/PAIR** (anfitrião) e **no ENTRAR** (convidado). O lobby mostra o progresso. **PRONTO é sempre clicável**, mas o início só acontece quando os dois reportaram `loaded:true` na mensagem `lobby`. Enquanto isso o lobby mostra "carregando peças de Ana… 70%".
- **Por quê:** com só 2 sets, pré-carregar tudo é mais simples que carregar sob demanda, e o tempo de pareamento (encostar, nome, escolha), da ordem de 15-30 s, esconde o download.
- **Descartada:** carregar só depois do PRONTO. Gera uma tela de loading justamente no momento de maior expectativa.

### 3.6 Durante a partida
- **Indicador de vez:** faixa "SUA VEZ" / "vez de Ana…", leve brilho no seu lado do tabuleiro e vibração ao virar a sua vez (Android; o iPhone não vibra pelo navegador, `README.md:86`).
- **Lances:** toque-toque como principal, porque arrastar em 3D com parallax é impreciso; arrastar fica como alternativa. Pontos de lance legal, último lance e xeque destacados.
- **Animações:** a animação do adversário não pode travar sua resposta por mais de ~1 s. Lance normal ~300-500 ms; captura, xeque e mate até ~1,2 s; tocar no tabuleiro pula a animação. Esses números são inferência.
- **Autoridade:** o **anfitrião valida** com o mesmo motor de regras. O convidado anima de forma otimista e desfaz se o anfitrião rejeitar (`ply` diferente leva a um resync).
- **Desfazer:** **fora do MVP.** Precisa de pedido e aceite, mais um estado. Barato, mas entra no MVP+1.
- **Oferecer empate e desistir (com confirmação):** **no MVP.** São o mínimo para terminar uma partida sem mate.
- **Afogamento, material insuficiente, 3 repetições e 50 lances:** empate **automático**, sem "reivindicar". As regras FIDE exigem reivindicação para repetição tripla e para os 50 lances; entre amigos, automático é mais simples.
- **Relógio:** **fora do MVP.** Sem relógio, conexão perdida é só pausa, sem a pergunta "de quem é o tempo enquanto caiu?".
- **Conexão perdida:** usa o overlay do axis (`game.js:1252-1275`) com o tabuleiro visível atrás e a entrada bloqueada. Sem "reivindicar vitória" no MVP, porque é jogo entre amigos lado a lado. O lichess tem essa opção (relatos de 15-90 s de espera em [lichess forum](https://lichess.org/forum/lichess-feedback/find-a-way-to-recognize-if-the-opponent-has-abandoned-the-game)), mas é para estranhos online.
- **Volta do Safari ou recarregamento:** `hello` → `welcome` + `state` com a lista de lances completa. O convidado reconstrói a posição sem animar e destaca o último lance. O mecanismo de lugar e `clientId` do axis já resolve a identidade (`coop.js:65-77`).

### 3.7 Revanche
**Decisão:** REVANCHE nos dois → novo sorteio *não*; **cores trocadas**, mesmos sets, sem novo convite. "Ana quer revanche ✓" aparece para quem ainda não tocou. TROCAR PEÇAS devolve os dois ao lobby com as escolhas mantidas e o PRONTO zerado.
- **Descartada:** revanche sempre passando pelo lobby. É um toque a mais em todo replay, e o caminho comum é "mesma coisa de novo".

### 3.8 Nome
**Decisão:** mantém a ordem do axis, com nome antes de conectar e tela sempre exibida já preenchida (um toque em COMEÇAR). Na 1ª vez, sugere o nome salvo pelo axis, que está na mesma origem.
- **Alternativa considerada:** o convidado conecta no ENTRAR e o nome vai para o lobby. O anfitrião veria "convidado entrando…" mais cedo e não ficaria olhando para o PAIR enquanto o outro digita. Melhor experiência, mas foge da "exata mesma estrutura" pedida. Fica como melhoria pós-MVP.
- O nome do anfitrião no convite ("Tiago te chamou") exigiria colocar o nome no link (`?room=X&from=Tiago`). Isso é dado pessoal em URL e sai em QR e NFC. **Recomendo não incluir**: o nome aparece no lobby segundos depois.

### 3.9 Passa-e-joga no mesmo aparelho
**Opinião:** **sim no MVP, mas como modo de teste** (atrás de `?dev` ou num item discreto do menu).
- **Custo:** baixo. É o mesmo motor de regras e a mesma renderização, sem rede.
- **Valor:** funciona como a bancada para testar animações e sets sem dois celulares, papel que no axis é do `dev/duo.html` (`README.md:157-159`).
- Se fica visível para o jogador final é decisão do Tiago.
- **Descartado:** solo contra IA. O Stockfish em WASM pesa vários MB e abre outra frente (níveis, UI). Fora do MVP.

### 3.10 Persistência da partida (diverge do axis)
**Recomendação:** os dois aparelhos salvam `{code, role, moves, white, sets, names, ts}` no `localStorage` a cada lance. Se o anfitrião reabre o app com partida há menos de ~3 h, aparece "CONTINUAR COM Ana": ele reabre a **mesma sala** com o mesmo código, e o convidado, que continua tentando com `hello`, é recebido de volta.
- **Custo:** moderado. É uma tela a mais e o caminho "host retoma código".
- **Por quê:** sem isso, perder o processo do APK perde a partida. No Android isso acontece com chamada, câmera ou falta de memória (inferência; não medi a frequência).

---

## 4. Casos de borda

| Caso | Como resolve |
|---|---|
| 1ª vez no APK | NOME vazio, ou sugerido pelo axis → salva. Vezes seguintes: um toque. |
| NFC desligado | PAIR mostra "NFC desligado" + **LIGAR NFC** (como `game.js:1187-1190`); o QR continua valendo. |
| Celular sem NFC / anfitrião no navegador | "use o QR"; no Android, navegador mostra BAIXAR APP (`game.js:1191-1200`). Anfitrião iPhone: só QR (limite da Apple, `README.md:126-128`). |
| Aviso NFC não aparece | Mexer o celular alguns cm; iPhone: leitor na Central de Controle; QR como plano B (`TESTE-DUPLA.md:39-43`). |
| Convidado Android por NFC | **Não testado no axis.** Plano B: QR. Testar no 1º protótipo. |
| Convidado toca o aviso NFC duas vezes (2 abas) | A 2ª aba tem outro `clientId` (`sessionStorage` por aba) → "sala ocupada" enquanto a 1ª estiver viva (`coop.js:76-78`). |
| Terceiro aparelho | "sala ocupada… tentando de novo"; não há modo espectador no MVP. |
| Versões diferentes | `PROTO` → "versão diferente — recarreguem" (`coop.js:134-137`). No APK: fechar dos recentes e abrir. |
| Convidado sai no lobby | Anfitrião volta ao PAIR e pode convidar outro (`coop.js:210-216`). |
| Anfitrião sai no lobby | Convidado vê "<nome> saiu da sala" → VOLTAR AO MENU. |
| Safari vai para segundo plano ou recarrega | Overlay no anfitrião; ao voltar, resync pela lista de lances, sem perder nada. |
| Anfitrião perde o app no meio da partida | Com §3.10: CONTINUAR reabre a sala; o convidado entra sozinho. Sem §3.10: partida perdida (igual ao axis). |
| Lance enviado durante uma queda | O convidado guarda o lance pendente. Ao reconectar, o `state` do anfitrião vence; se o lance não está lá, reenviar com o `ply` certo. |
| Os dois escolhem o mesmo set | Funciona: variante clara e variante escura (§3.3). |
| Assets lentos (3G) | O lobby mostra o progresso dos dois e o início espera os dois `loaded`. Se passar de ~30 s, oferecer "set leve" (inferência; depende do tamanho real dos GLB). |
| Giroscópio negado no iOS | Sem novo pedido na sessão: parallax por arraste ou desligado; chip "ativar nos Ajustes" opcional. |
| Tela apaga | Wake lock enquanto `game.mp` existe (`immersive.js:42-47`). |
| Pessoa abre o link de convite antigo | Após 8 s sem resposta: "o convite pode ter expirado" (`game.js:1226`). |
| Promoção | Overlay de escolha com dama em destaque; vai no `uci` (`e7e8q`). |
| Salas do axis e do xadrez se cruzarem | Prefixo de canal próprio (trocar `axis-` em `net.js:290`) e chaves de storage próprias. |

---

## 5. Perguntas que só o Tiago pode responder

1. **Jogo à distância é objetivo?** Nada no Supabase exige estar perto. Se sim, entra um botão **COMPARTILHAR LINK** (Web Share, para WhatsApp) como plano C, de custo baixo. Se não, o convite fica só por encostar e QR.
2. **Peças do adversário no set dele (minha recomendação) ou cada um vê tudo no próprio set?** Define se a legibilidade entre sets é requisito de asset.
3. **Relógio fica fora do MVP?** Se você quer partidas com tempo, a conexão perdida passa a precisar de regra de tempo.
4. **Persistir a partida para o anfitrião retomar (§3.10)?** É o único desvio relevante da "mesma estrutura do axis".
5. **Passa-e-joga visível para o jogador ou só modo de teste?**
6. **Cores:** sorteio + alterna na revanche está bom, ou quer que o anfitrião possa escolher?
7. **Desfazer lance** entre amigos é importante para você no MVP, ou pode esperar?
8. **Um APK novo só do xadrez (outro ícone e nome) ou um app "lançador" para os dois jogos?** Os dois convivem no mesmo Android graças ao `setPreferredService`, mas são dois APKs para instalar.

---

**Ponto de menor confiança:** a regra de contraste e legibilidade entre dois sets diferentes no mesmo tabuleiro (§3.3). Não encontrei referência de jogo publicado que misture dois sets 3D de estilos distintos num tabuleiro e meça a legibilidade. A recomendação se apoia em raciocínio de design (silhueta Staunton fixa e tema só no material), não em evidência. Só um protótipo com os dois sets reais, visto de cima e inclinado no celular, confirma que dá para ler.

Fontes:
- [MDN: requestPermission](https://developer.mozilla.org/en-US/docs/Web/API/DeviceOrientationEvent/requestPermission_static)
- [Apple forums 128376](https://developer.apple.com/forums/thread/128376)
- [WebKit bug 269706](https://bugs.webkit.org/show_bug.cgi?id=269706)
- [Defold forum (gesto iOS)](https://forum.defold.com/t/how-to-force-safari-browser-to-allow-deviceorientation-permission-solved/75641)
- [Apple discussions 255598032](https://discussions.apple.com/thread/255598032)
- [lichess forum: cores consecutivas](https://lichess.org/forum/lichess-feedback/consecutive-games-with-the-same-color)
- [lichess forum: revanche de posição](https://lichess.org/forum/lichess-feedback/cr-allow-not-switching-sides-in-a-from-position-rematch)
- [lichess forum: escolha de cor removida](https://lichess.org/forum/lichess-feedback/cant-create-game-with-specific-side-any-more?page=35)
- [lichess forum: abandono / reivindicar](https://lichess.org/forum/lichess-feedback/find-a-way-to-recognize-if-the-opponent-has-abandoned-the-game)
- [chess.com: jogar com amigo](https://support.chess.com/en/articles/8588467-how-do-i-play-a-friend)
- [chess.com: board and pieces](https://support.chess.com/en/articles/8594320-how-do-i-change-my-background-board-and-pieces)

Todas as fontes sobre lichess são posts de fórum, não documentação oficial; consultadas em 2026-12-12.

Arquivos locais lidos:
- `C:\Users\tiago.salviatto\OneDrive - Yandeh\Projetos Locais - Tiago\teste-claude\README.md`
- `C:\Users\tiago.salviatto\OneDrive - Yandeh\Projetos Locais - Tiago\teste-claude\TESTE-DUPLA.md`
- `C:\Users\tiago.salviatto\OneDrive - Yandeh\Projetos Locais - Tiago\teste-claude\src\coop.js`
- `C:\Users\tiago.salviatto\OneDrive - Yandeh\Projetos Locais - Tiago\teste-claude\src\game.js`
- `C:\Users\tiago.salviatto\OneDrive - Yandeh\Projetos Locais - Tiago\teste-claude\src\net.js`
- `C:\Users\tiago.salviatto\OneDrive - Yandeh\Projetos Locais - Tiago\teste-claude\src\immersive.js`
- `C:\Users\tiago.salviatto\OneDrive - Yandeh\Projetos Locais - Tiago\teste-claude\android-nfc-bridge\src\com\axisinvaders\nfcbridge\MainActivity.java`

#### Verificação adversarial: jornada

**Resumo:** Dá para confiar no relatório da frente "jornada" como base. Conferi no código as referências arquivo:linha do axis-invaders e quase todas batem. O fluxo descrito (nome antes de conectar, PAIR, lobby com PRONTO, bye, PROTO, prefixo do canal, setPreferredService) é fiel ao que está lá.

O problema mais sério está numa recomendação central, a §3.10 (o anfitrião retoma a partida). Ela afirma que o convidado "continua tentando com hello" e é recebido de volta. Com o protocolo do axis isso não acontece. O convidado já recebido só manda hello de novo quando o socket dele mesmo reconecta (coop.js:184-189, 356). Ele também ignora tudo o que não vem do clientId+pageNonce do anfitrião antigo (net.js:227). E uma página nova sempre tem pageNonce novo (net.js:49). Se o processo do APK morre, o sessionStorage some, o clientId muda e host() gera código novo (coop.js:55). Portanto a retomada exige mudar o protocolo dos dois lados, e não só uma tela "CONTINUAR". O custo "moderado" está subestimado.

Correções menores:
- Giroscópio (§3.4): o axis já tem o gancho certo, `onPress` em ui.js:12-17 e 64-67, usado em game.js:1189-1190. Ele roda de forma síncrona dentro do `click`, então não é preciso um listener em captura como o de immersive.js. O "segundo toque na carta = PRONTO" (game.js:652) também escapa do gesto e não pediria a permissão.
- Nome sugerido a partir do axis: só funciona no navegador. Cada APK tem sua própria WebView com armazenamento separado.
- Cota do Supabase: o cálculo está subestimado (ver abaixo), mas a conclusão de que deixa de ser preocupação se mantém.
- Negar o giroscópio no iOS pode valer além da sessão.
- Overlay de conexão: o do axis é 92% opaco, e "tabuleiro visível atrás" exige mudança.
- Algumas citações (Defold, lichess) não sustentam exatamente o que o relatório diz.

O que mudar: reescrever a §3.10 com o protocolo de retomada explícito (o anfitrião reabre com o mesmo código; o convidado em `lost` libera setPeer e volta a mandar hello, ou o anfitrião anuncia `rehost`; clientId do anfitrião em localStorage no APK). Trocar o mecanismo do giroscópio para `onPress`. Ajustar a sugestão de nome.

Ponto de menor confiança desta verificação: se o "Cancelar" no pedido de giroscópio do iOS vale só para a sessão ou fica guardado por origem. Os relatos que achei divergem, nenhum é documentação da Apple ou da WebKit, e só um teste em iPhone real decide.

- **[confirmado]** Anfitrião que recarrega perde a partida: coop.js:55 cria código novo a cada host().. _Evidência:_ coop.js:54-56 (`const code = ns.net.newCode()`); net.js:371. Reforço: MainActivity.java:347-365 recarrega a página sozinho quando o renderer da WebView morre (onRenderProcessGone), o que também gera sala nova..
- **[refutado]** §3.10: se o anfitrião reabre a mesma sala com o mesmo código, o convidado, que continua tentando com hello, é recebido de volta.. _Evidência:_ coop.js:356 (hello só enquanto !mp.welcomed); coop.js:184-189 (depois de começar, reenvia hello só quando o PRÓPRIO socket reconecta); net.js:227-228 (o convidado ignora mensagens que não vêm do peerId+peerNonce travado, exceto 'hello', que ele não trata); net.js:49 (pageNonce novo a cada carregamento); net.js:36-45 (clientId em sessionStorage, perdido se o processo do APK morre). Correção: Com o protocolo do axis, o convidado fica preso em CONEXÃO PERDIDA ouvindo um anfitrião que não existe mais. A retomada exige: (1) host(game, codigoSalvo) aceitar um código existente; (2) o convidado em `lost` voltar a mandar hello e chamar setPeer(null) para aceitar a página nova, ou o anfitrião mandar um evento novo (ex.: `rehost`) que o convidado trate; (3) de preferência, o clientId do anfitrião persistido em localStorage, e não em sessionStorage. Custo maior que 'moderado', e é um desvio de protocolo, não só de tela.
- **[corrigido]** Os botões do axis são processados no loop de quadros, que não conta como gesto. O caminho que funciona é o listener de click em captura de immersive.js:30-34.. _Evidência:_ ui.js:48-60 (pointerdown → ns.input.trigger, lido depois no loop: game.js:717-720); ui.js:12-17 e 64-67 (`onPress` roda síncrono dentro do `click`, 'for things that need a user gesture'); uso real em game.js:1189-1190 (LIGAR NFC) e 1197-1198 (BAIXAR APP). Correção: O diagnóstico está certo, mas o axis já tem o mecanismo próprio para isso: this.button(..., {onPress: () => DeviceOrientationEvent.requestPermission()}). Não precisa de listener em captura. Atenção: com onPress, a ação normal não é disparada (ui.js:57-58), então o onPress tem que chamar as duas coisas. E o atalho 'segundo toque na carta = PRONTO' (game.js:652, input.trigger('confirm')) não passa pelo gesto e não pediria a permissão.
- **[corrigido]** requestPermission() só é aceito dentro de um gesto do usuário; funciona em click/touchend e não em touchstart (Defold forum); passar por postMessage/worker quebra o gesto (WebKit bug 269706).. _Evidência:_ MDN requestPermission_static: 'requires transient activation... triggered by a UI event such as a button click' (acessado 2026-12-12). WebKit bug 269706: status NEW, sem correção, trata de round-trip por Web Worker. Thread do Defold: não menciona touchstart nem touchend, só usa click. ui.js:14 do próprio axis: 'A touch pointerdown doesn't count as one; click does.'. Correção: A regra está certa (transient activation; click funciona). A citação do Defold não sustenta a parte touchend versus touchstart. Isso decorre da lista de eventos que dão ativação no HTML, não do fórum. Use click.
- **[corrigido]** Depois de 'Cancelar', o Safari não deixa pedir de novo na mesma sessão.. _Evidência:_ O thread Apple discussions 255598032 existe (título 'Unable to re-request the DeviceMotionEvent after pressing Cancel'), mas hoje a URL redireciona para support.apple.com e não pude ler o conteúdo. A busca trouxe relato em developer.apple.com/forums/thread/128376 de que o Safari guarda a resposta e ela continua valendo depois de recarregar.. Correção: Pode ser pior que 'na mesma sessão': a negação pode persistir para a origem mesmo depois de recarregar a página. Projete assumindo que, negado uma vez, só volta limpando os dados do site, e com o parallax por arraste como caminho permanente. Precisa de teste em iPhone real.
- **[confirmado]** Conexão perdida após 4 s de silêncio; um ping a cada 1,5 s sem tráfego mantém a vida mesmo em jogo parado.. _Evidência:_ coop.js:16 (LOST_AFTER = 4); net.js:17 (PING_MS = 1500); net.js:248-256 (verifica a cada 500 ms e pinga se ficou quieto ≥1,5 s); net.js:230 (qualquer mensagem do parceiro, inclusive o ping, atualiza lastPeerAt)..
- **[corrigido]** O xadrez troca ~18 mensagens/s por ~1 ping a cada 1,5 s mais uma mensagem por lance, e a cota do Supabase deixa de ser preocupação.. _Evidência:_ net.js:232 (todo ping gera um pong); coop.js:21 e 362 (no lobby, `lobby` a cada 1 s de cada lado); Supabase docs realtime-messages: 'Each broadcast message counts as one message sent plus one message per subscribed client that receives it'; cota Free de 2 milhões por ciclo de cobrança; limites Free de 200 conexões simultâneas e 100 msg/s (supabase.com/docs/guides/realtime/limits, acessado 2026-12-12). README.md:152-155.. Correção: São ~2 a 4 mensagens (ping + pong de cada lado) a cada 1,5 s, ou seja, ~3 a 5 mensagens/s cobradas por dupla contando envio e recebimento. Isso dá ~110 a 190 h de partida por mês no plano Free, de 4 a 6 vezes menos que o axis. A conclusão de que deixa de ser preocupação se mantém. Mas o projeto Supabase é o mesmo do ranking do axis (README.md:150-151), então a cota é compartilhada entre os dois jogos.
- **[confirmado]** Recarregar no Safari mantém a identidade: clientId no sessionStorage, e o convidado retoma o lugar.. _Evidência:_ net.js:33-46; coop.js:65-87 (mesmo id com página nova retoma o lugar depois de 4 s de silêncio, ou na hora se veio um bye do pagehide em coop.js:395-397, que liberou o lugar via peerLeft)..
- **[confirmado]** Lobby: trocar a escolha cancela o PRONTO, um segundo toque na carta vale como PRONTO, e o anfitrião inicia com os dois prontos e sem conexão perdida.. _Evidência:_ game.js:646-668 (652: segundo toque; 659: trocar cancela); coop.js:365-370 (também exige mp.peer.ship)..
- **[confirmado]** Se o convidado sai do lobby, o anfitrião volta ao PAIR; terceiro aparelho vê 'sala ocupada… tentando de novo'; versões diferentes não pareiam (PROTO).. _Evidência:_ coop.js:210-216; coop.js:76-78 + game.js:1223; coop.js:15, 64, 134-137, 148..
- **[confirmado]** O canal usa o prefixo realtime:axis- + código, e o xadrez precisa trocar o prefixo.. _Evidência:_ net.js:290 (`topic = 'realtime:axis-' + roomCode`). Também: net.js:37 usa a chave de sessionStorage 'axis-invaders-client', que precisa de prefixo próprio se o net.js for copiado..
- **[confirmado]** O APK chama setPreferredService em primeiro plano; dois apps com o mesmo AID NFC convivem e vence o que está na frente.. _Evidência:_ MainActivity.java:406 (setPreferredService) e :186 (unsetPreferredService no onPause); apduservice.xml:9 (AID D2760000850101, categoria other); developer.android.com/develop/connectivity/nfc/hce: com o mesmo AID registrado por mais de um serviço, 'Android asks the user'; setPreferredService 'overrides the AID conflict resolution' enquanto a activity está em primeiro plano. Não testado em aparelho com os dois APKs..
- **[corrigido]** Inferência: axis e xadrez na mesma origem compartilham localStorage, então o xadrez pode ler 'axis-invaders-name' para sugerir o nome.. _Evidência:_ game.js:57-59 (chave axis-invaders-name); MainActivity.java:51 (GAME_URL próprio) e :248 (DOM storage na WebView do app). WebViews de apps diferentes têm dados separados por app no Android.. Correção: Só vale no navegador (o convidado em Safari ou Chrome que já jogou axis). No APK do xadrez, que é outro app, o localStorage da WebView é separado do APK do axis, e o anfitrião sempre começa com o nome vazio na primeira vez.
- **[corrigido]** Conexão perdida: usa o overlay do axis (game.js:1252-1275) com o tabuleiro visível esmaecido atrás.. _Evidência:_ game.js:1258 (`fillStyle = 'rgba(0,0,0,0.92)'`, comentado como 'opaque enough to hide a PAUSED screen underneath'); game.js:1261-1273 (textos confirmados).. Correção: O overlay do axis esconde o jogo de propósito. Mostrar o tabuleiro atrás exige baixar a opacidade (ex.: 0,6) e é uma mudança visual, não reutilização direta.
- **[confirmado]** Telefone só funciona como etiqueta NFC enquanto a tela PAIR está aberta; o PAIR mostra ENCOSTE / LIGAR NFC / 'use o QR' / BAIXAR APP.. _Evidência:_ game.js:700-703; game.js:1180-1200..
- **[confirmado]** Android como convidado por NFC ainda não testado; iPhone não vibra pelo navegador; iPhone não convida por NFC.. _Evidência:_ TESTE-DUPLA.md:45-47; README.md:86; README.md:124-128..
- **[nao_verificavel]** Cor: o lichess ainda permite cor fixa; em desafio direto o aleatório é a norma; a revanche troca de lado (fórum lichess).. _Evidência:_ O thread 'cant-create-game-with-specific-side-any-more?page=35' só trata de seeks abertos e automatch, sem datas e sem falar de desafio a amigo, e um usuário diz que a mudança 'foi revertida'. Não é documentação oficial. A decisão de design (sorteio + alternância) não depende disso..
- **[nao_verificavel]** Tema de tabuleiro é preferência local de exibição (chess.com Board and Pieces).. _Evidência:_ support.chess.com/en/articles/8594320 existe (artigo de set/2026), mas não diz se o adversário vê o tema. O próprio relatório já marcava isso como inferência..

**Lacunas apontadas:**
- Não há um protocolo de retomada explícito (§3.10). Falta especificar: o código salvo reaberto pelo anfitrião, o convidado em `lost` liberando setPeer e voltando a mandar hello, o clientId do anfitrião persistido em localStorage no APK, e quem vence se as duas listas de lances divergirem.
- APK novo: o axis usa package com.axisinvaders.nfcbridge (AndroidManifest.xml:5) e GAME_URL fixo (MainActivity.java:51), com filtro de URL em shouldOverrideUrlLoading (MainActivity.java:316). O xadrez precisa de applicationId próprio, senão instala por cima do axis, além de GAME_URL e whitelist novos. A jornada não cita isso.
- Cota e saúde compartilhadas: o Supabase é o mesmo projeto do ranking do axis (README.md:150-155). Uso do xadrez entra na mesma cota de 2M mensagens, e estourar pode afetar os dois jogos. Também falta checar a política de pausa de projetos Free inativos; não verifiquei.
- Giroscópio na WebView do APK (Android): o relatório marca como inferência e ninguém testou. O deviceorientation em WebView pode depender da versão do System WebView, e precisa de teste no primeiro protótipo.
- No iOS, o atalho de PRONTO por segundo toque na carta (game.js:652) não dispara o pedido de permissão do giroscópio. É preciso remover esse atalho no xadrez ou garantir que o toque passe por onPress.
- Não há estratégia para quando o anfitrião vai para segundo plano (ligação): MainActivity.java:171-191 chama webView.onPause() e desfaz o preferred service. O relatório não diz se o socket do anfitrião sobrevive em segundo plano nem o que o convidado vê nesse intervalo, além do overlay.
- Validação de lance pelo anfitrião com 'animação otimista e desfazer' no convidado: não há definição de qual motor de regras (ex.: chess.js) entra nos dois lados nem de como garantir a mesma versão em ambos (PROTO cobre o protocolo, não as regras).

---

