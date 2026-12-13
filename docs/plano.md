# Xadrez 3D em dupla: proposta e plano

## Contexto

Este é um jogo de xadrez para 2 pessoas, cada uma no seu celular. Ele roda numa página do GitHub Pages. O anfitrião abre a sala num APK Android e convida por NFC (ou QR). O convidado entra pelo link, no navegador, sem instalar nada. Os dois pilares são:

1. A conectividade do **axis-invaders** (`teste-claude`).
2. Peças e tabuleiro em 3D, com 2 sets escolhíveis, parallax pelo giroscópio e animação por set.

A pesquisa foi feita em 5 frentes paralelas, cada uma com um verificador adversarial, mais uma síntese e um crítico de completude (12 agentes). O relatório completo está em `C:\Users\tiago.salviatto\AppData\Local\Temp\claude\d9cd9f4cdee233ca\b4b2b005-01b9-4063-8588-c2a8fc293d11\tasks\w022dob77.output` e será copiado para `Xadrez/docs/pesquisa.md` na F0.

**Duas verdades incômodas, confirmadas no código:**

1. **"Exatamente a mesma conexão" não basta para xadrez.** A trava de parceiro do axis (`src/net.js:227-228`, `src/coop.js:184-189, 356`) não deixa o convidado aceitar um anfitrião que reabriu a página. No axis, o efeito é perder uma fase. No xadrez, é perder uma partida de 20 minutos. A retomada exige uma mudança pequena e isolada no 
et.js` e no `coop.js`.
2. **O formato que vamos copiar (jogo dentro do APK, 0.2/0.3) nunca foi testado num celular.** Só o protótipo 0.1, com app separado, foi testado (`android-nfc-bridge/README.md:171-177`). Além disso, o convite NFC é renovado a cada quadro do `requestAnimationFrame` (`game.js:702`) e expira em 3 s (`NdefHceService.java:34`). Com renderização sob demanda (tela parada), o convite morreria. Por isso, a lógica de sala precisa de um tick próprio, em `setInterval`.

Decisões do Tiago (12/12):
- Supabase em **projeto novo**.
- **Sets mistos**, decididos no spike de legibilidade.
- 2º set **"Brinquedo" procedural**.
- **Node.js** para preparar os assets.

## Stack recomendada

| Camada | Escolha | Por quê |
|---|---|---|
| Regras | **chess.js 1.4.0** (BSD-2, ESM de arquivo único, 107 KB), copiado em `vendor/` | Cobre roque, en passant, promoção e todos os empates. Roda igual nos dois lados. chessops/chessground são GPL-3. |
| 3D | **three.js r185 minificado**, copiado em `vendor/three-r185/`, `WebGLRenderer` | A r185 é a última versão com `.min.js` (cerca de 750 KB brutos); a r186+ só tem arquivos crus (cerca de 2,1 MB). Babylon é maior. WebGPU não traz ganho aqui. |
| Carregamento | `<script>` clássicos com `?v=` e `window.Xadrez`, como no axis, **mais um único** `src/bridge.js` como module, com import map, que publica `Xadrez.THREE`/`Xadrez.Chess` e dispara `xadrez-ready` | Sem build. O three exige ESM. Se o `xadrez-ready` não chegar em 10 s, mostra "recarregue". |
| UI | HTML/CSS por cima de 1 canvas WebGL | Botão real é gesto real: tela cheia e permissão do giroscópio funcionam sem truque. |
| Animação | Tween próprio (cerca de 100 linhas: easings, mola, Promise por etapa, fila) | Segue o `juice.js` do axis. O GSAP tem licença proprietária e revogável. |
| Luz | `RoomEnvironment` + 1 luz direcional + sombra "blob" sob cada peça, sem pós-processamento | É o mais barato no celular. A sombra blob ajuda a ler a altura do salto da peça. |
| Loop | **Render sob demanda**: só renderiza quando há animação, giroscópio ou toque. **A lógica (sala, lances, convite NFC) roda num `setInterval` de 250 ms, separada do render.** | Xadrez fica parado cerca de 95% do tempo: economiza bateria e evita aquecimento. |
| Giroscópio | `src/tilt.js` próprio: a câmera orbita no máximo ±6°, com low-pass e neutro calibrado. Congela enquanto o dedo está na tela. Respeita `prefers-reduced-motion`. | O `DeviceOrientationControls` saiu do three na r134. |
| Rede | 
et.js` do axis (Realtime Broadcast puro) + `room.js` adaptado do `coop.js` + protocolo de lances novo | `coopSync.js` (snapshots a 10 Hz) é descartado: o xadrez é por turnos. |
| Android | Cópia do `android-nfc-bridge` com os nomes trocados, mais a permissão `VIBRATE` | Compila igual (`build.ps1`, JDK 17, SDK 35, sem Gradle). |
| Hospedagem | `tiagosalviatto.github.io/xadrez/` + projeto Supabase Free novo, com 1 tabela + keep-alive agendado | Isola a cota do axis. |

**Princípio:** o 3D é só uma *vista*. A verdade é a lista de lances em UCI. Reconexão, retomada, perda de contexto WebGL e "pular animação" passam todos pela mesma função, `scene.sync(posição)`, que reposiciona as peças sem animar.

## Estrutura do repositório (`Xadrez/`)

Copiado de `teste-claude`:
- `src/net.js`. Muda: prefixo do tópico `xadrez-`, chave de storage, `PING_MS=3000`, `LOST_AFTER=8`, clientId do anfitrião em localStorage e trava relaxada por `gid`.
- `src/qr.js`, `src/vendor/qrcode.js`, `src/vendor/zzfx.js` e `src/audio.js`.
- `src/native.js` (`AxisNative` vira `XadrezNative`).
- `src/immersive.js` (`wantAwake` com os estados novos).
- `dev/duo.html`.
- `android-nfc-bridge/`, que vira `android/`.

Adaptado: `src/room.js`, a partir do `coop.js`. Mantém hello/welcome/ver/full/bye, regras de lugar e lobby `{name,set,ready,loaded}`. Sai world/go/adv. Entra a retomada.

Novos:
- **Partida:** `config.js`, `match.js` (protocolo), `rules.js` (camada fina sobre o chess.js; usar `move.captured` e `isCheck()`), `store.js`.
- **Cena 3D:** `bridge.js`, `scene.js`, `board3d.js`, `pick.js` (raycast, com destino legal "grudando" a até 0,5 casa), `anim.js`, `motion.js` (perfis por set), `sets/classico.js`, `sets/brinquedo.js`, `tilt.js`.
- **Interface:** `ui.js` (DOM), `main.js`.
- **Testes e créditos:** `dev/proto-test.html` (simula perda, duplicação e reordenação de mensagens), `tools/` (preparação de assets com gltf-transform) e `CREDITS.md`.

App Android, o que muda:
- pacote `com.tiagosalviatto.xadrez`;
- `GAME_URL` e `UrlRules.GAME_PATH` = `/xadrez/`, com `UrlRulesTest` atualizado;
- ponte `XadrezNative`;
- `BACK_JS` chama `Xadrez.back()`;
- user agent `XadrezApp/<v>`;
- keystore fora de `build/`;
- `VIBRATE` no manifest.

Fica igual: o AID NDEF. Com o app em primeiro plano, o `setPreferredService` resolve o conflito com o axis instalado no mesmo aparelho, o que ainda precisa ser testado. O APK publicado fica em `/xadrez/android/apk/`.

## Protocolo de rede (sobre o net.js)

- **Herdado:** envelope `_f`/`_n`; hello/welcome/ver/full/bye; lobby a cada 1 s. `PROTO=1` sobe a cada mudança de mensagem, de versão do chess.js ou de formato dos sets.
- **Mensagens novas:**
  - `start {gid, white, names, sets}`;
  - `mv {gid, ply, uci, fh}`, onde `fh` é o hash da FEN depois do lance;
  - `ack {gid, ply}`;
  - 
eed {gid, ply}`;
  - `st {gid, moves[], result}`;
  - `offer`/`reply` (empate, expira no próximo lance), `resign`, `rematch`/`swap`.
  - `start` e `mv` são reenviados a cada 1 s até o `ack`, e o `ack` é idempotente.
- **Autoridade:** o anfitrião guarda o registro oficial, e os dois validam com o chess.js. O convidado aplica o lance na hora (otimista). O anfitrião aceita **no máximo +1 lance legal** do convidado, na vez certa e com o `fh` batendo. Em qualquer outro caso, manda `st` e o convidado reposiciona sem animar.
- **Grava, depois envia:** cada lado salva em localStorage antes de mandar `mv`/`ack`. Fins de jogo automáticos (mate, afogamento, material insuficiente, 3 repetições, 50 lances) não têm mensagem: cada lado calcula.
- **Retomada:**
  1. clientId do anfitrião em localStorage (no APK).
  2. `host(códigoSalvo)` reabre o mesmo código.
  3. Convidado em `lost` volta a mandar `hello {gid, ply}` a cada 2 s e aceita um `welcome` de qualquer página que traga o mesmo `gid` **e `ply` maior ou igual ao dele**.
  4. Anfitrião: `hello` com o mesmo `gid` recupera o lugar e recebe `welcome` + `st`.
  5. Áudio volta a funcionar no primeiro toque.
  6. Depois de 10 min perdido: botão "encerrar sem resultado".
- **Custo:** cerca de 2,2 mil mensagens por partida de 20 min, ou seja, cerca de 900 partidas/mês no Free.

## Assets (MVP)

| Item | Fonte / licença | Peso | Personalidade |
|---|---|---|---|
| Set **Clássico** | Poly Haven "Chess Set" (Riley Queen, **CC0**). 6 geometrias únicas, 74.712 triângulos nas 32 peças, pivô na base | ≈1 MB, com texturas de 512 px | "Peso real": arco baixo, inclinação de 4°, pouso com mola firme. Captura: a vítima tomba e esmaece (≤600 ms). |
| Set **Brinquedo** | Procedural com primitivas, `MeshStandardMaterial` fosco (não toon, para manter a luz coerente com o Clássico) | 0 bytes | "Elástico": agacha, salto alto, squash e overshoot. Captura: a vítima é pisada e vira um "puf" de confete (≤750 ms). |
| Tabuleiro **Mármore** | Nó `board` do mesmo Poly Haven, CC0 | ≈0,4 MB | (visual) |
| Tabuleiro **Madeira** | Procedural, com moldura Poly Haven "Lacquered Cherry Wood", CC0 | ≈0,3 MB | (visual) |

- **Primeiro acesso:** cerca de 2 a 2,7 MB (meta: ≤3 MB). O download começa no ENTRAR/COMEÇAR, escondido atrás do pareamento. `.glb` e texturas levam versão no nome.
- **Escopo de animação do MVP (corte do crítico):** por set, só lance, captura, xeque e mate. Roque e promoção usam o lance comum. A promoção tem seletor 2D. Cambalhota do cavalo, "ola" e sorteio animado ficam para depois.
- **Regras de animação:** tocar na tela pula a animação, e existe a opção "rápida" (×0,5).
- **Dono da animação:** a peça anima no estilo do set dela.
- **Plano B:** se o Brinquedo ficar com cara de "arte de programador", trocar pelo Kytric Voxel (CC0). Se o Clássico pesar demais: material liso, depois simplify de 50%, depois um Staunton procedural com `LatheGeometry`.

## Jornada

| # | Anfitrião (APK) | Convidado (link) |
|---|---|---|
| 1 | MENU: JOGAR COM ALGUÉM. Se houver partida salva há menos de 24 h: CONTINUAR COM \<nome\> | Encosta costas com costas, aviso NFC (ou QR), abre `…/xadrez/?room=XXXXXX` |
| 2 | NOME (lembrado no aparelho), COMEÇAR. Os sets começam a baixar | CONVITE · SALA XXXXXX: ENTRAR (1º gesto: tela cheia + download) |
| 3 | SALA: código, QR, "ENCOSTE O OUTRO CELULAR" (ou LIGAR NFC) | NOME, COMEÇAR. Erros possíveis: "sala ocupada", "versão diferente", "convite expirou?" |
| 4 | **LOBBY** (igual nos dois): prévia 3D (rei + cavalo), carrosséis ◄SET► ◄TABULEIRO►, status do outro ("escolhendo / carregando 70% / ✓ PRONTO"), chip **"Ativar efeito 3D"** e PRONTO | igual |
| 5 | Os dois PRONTO e carregados: cores sorteadas pelo anfitrião | igual |
| 6 | PARTIDA: adversário em cima, tabuleiro (câmera girada para quem joga de pretas), faixa SUA VEZ, toque na peça e depois no destino, destaques. Menu ⋯: empate, desistir (com confirmação), efeito 3D, sair | igual. Se o Safari recarregar, reconecta sozinho |
| 7 | FIM: motivo, REVANCHE (cores trocadas, sem novo convite), TROCAR PEÇAS (volta ao lobby), SAIR | igual |

Decisões:
- **Tabuleiro:** é preferência local, não vai pela rede.
- **Giroscópio:** `requestPermission()` é chamado de forma síncrona no `click` do chip, sempre que a função existir. O Chrome Android também passou a expor essa API. Nunca fica atrelado ao PRONTO. Se o jogador recusar, o efeito fica desligado e a partida segue normalmente.
- **Fora do MVP:** relógio, desfazer e a opção de reivindicar empate manualmente (os empates são automáticos). O passa-e-joga fica atrás de `?dev`, como bancada de testes.
- **iPhone convidado girado para paisagem:** overlay "gire o celular".
- **Anfitrião pelo navegador** (iPhone, só QR): funciona, mas sem retomada no MVP.

## Plano: fatia vertical com os riscos primeiro

**F0: Spikes, com decisão de seguir ou não seguir (2 a 3 dias)**
- **(a) Conectividade.** APK "Xadrez" 0.1, com o android-nfc-bridge renomeado, carregando uma página-stub no Pages. A stub tem sala, QR, NFC e "conectado" nos dois lados, **tick em `setInterval` e tela parada, sem rAF**. Testes:
  - o convite NFC continua vivo com a tela parada;
  - convidado iPhone **e** convidado Android;
  - o axis instalado no mesmo aparelho não atrapalha;
  - o anfitrião atende uma ligação e volta (confirma se `webView.onPause` congela o JS);
  - a vibração funciona com `VIBRATE`.
- **(b) 3D.** Cena r185 com as 32 peças Poly Haven cruas, câmera a cerca de 62° e FOV 32°, e giroscópio. Rodar **dentro do APK** e no Safari do iPhone. Medir:
  - fps;
  - silhueta e toque a 360 e 393 px;
  - legibilidade com sets mistos (decide se "peças do adversário no set dele" fica);
  - fluxo de permissão do giroscópio.
- **(c) Brinquedo.** Cavalo e peão procedurais.
- **Preparação (antes ou durante a F0):** criar o repositório `xadrez` e o projeto Supabase novo; instalar Node.js.

**F1: Partida em rede (3 a 5 dias).**
- chess.js, protocolo `start/mv/ack/st/need`, toque-toque, destaques, promoção, roque (também tocando na torre), en passant, todos os fins de partida, desistir e empate.
- Visual: Brinquedo v0 + tabuleiro Madeira, animação única de deslize.
- Entregável: uma partida inteira entre APK e iPhone.

**F2: Robustez (2 a 3 dias).**
- Persistência e retomada, reload do Safari, anfitrião em segundo plano, perda de contexto WebGL, revanche, `dev/proto-test.html`.
- A retomada só se testa em aparelho real: o `duo.html` não persiste o clientId em iframe (
et.js:35-43`).

**Placar / histórico de partidas** (pedido do Tiago em 2026-12-13, entra junto com a F2):
- **Tabela no Supabase** `public.partidas`: nomes de brancas e pretas, sets, vencedor (`w`/`b`/empate), motivo (mate, desistência, empate combinado...), número de lances, duração em segundos, início e fim, e a lista de lances em UCI (para reprise futura). RLS: `anon` pode inserir e ler, não pode alterar nem apagar.
- **Quem grava:** só o anfitrião, que tem o registro oficial, ao fim da partida. O `gid` é chave única, então um reenvio não duplica.
- **Fila no aparelho:** se o Supabase falhar ou a tabela ainda não existir, a partida fica guardada em localStorage e é enviada depois. Nenhuma partida se perde.
- **Tela HISTÓRICO** no menu: últimas partidas (data, quem jogou com que cor, vencedor, motivo, lances, duração) e o placar do confronto entre os dois nomes (ex.: Ti 3 × 1 Oi, 1 empate). Na tela de fim de partida, uma linha com o placar do confronto.
- A gravação também conta como atividade de banco, o que ajuda o projeto Free a não pausar.

**F3: Pilar visual (4 a 6 dias).** Clássico preparado (gltf-transform em `tools/`), Brinquedo final, 2 tabuleiros, lobby com prévia e carrosséis, `motion.js` (4 eventos × 2 sets), sons zzfx, partículas, vibração. **Cerimônia de conexão** (ideia do Tiago): (1) abertura em CSS/DOM no convidado enquanto o three.js e os assets baixam, para esconder o carregamento, porque o 3D ainda não existe nesse momento; (2) no `welcome`, os dois celulares tocam juntos o tabuleiro se montando no lobby, disparado pela mesma mensagem (latência medida de 56 ms), em até 2,5 s, pulável com toque, com vibração no Android e respeitando reduced-motion. Nunca bloqueia nem atrasa o pareamento.

**F4: Polimento (1 a 2 dias).** `CREDITS.md` e licenças (também no APK), modo de animação rápida e reduced-motion, DPR adaptativo (2 → 1,5 → 1,25), ícone, aviso "servidor dormindo", README e TESTE-DUPLA no modelo do axis.

**Total estimado: cerca de 12 a 19 dias de desenvolvimento.** O Plano A (rede primeiro com tabuleiro 2D) e o Plano B (visual primeiro) foram descartados: o A adia o risco do 3D e o B adia o risco do NFC e da retomada.

## Aparelhos de teste

- Anfitrião: **Poco X8 Pro** (APK). Convidados: **iPhone 16** (Safari) e Android. Celular pessoal: o do trabalho pode bloquear APK.

## Verificação

- **Toda fase termina num roteiro em celular real**, no formato do `TESTE-DUPLA.md`, com APK Android + iPhone, e Android convidado quando houver.
- **Roteiro de tortura (F2):** bloquear a tela, receber ligação, fechar o app nos recentes, recarregar o Safari, entrar com um 3º aparelho, versões diferentes. Em todos os casos, as duas telas precisam terminar com a mesma posição (FEN igual).
- **No PC:** `dev/duo.html` (dois "celulares" lado a lado) e `dev/proto-test.html`. O `?net` mostra latência e mensagens/s.
- **App Android:** `build.ps1 -Test` (Type4Tag + UrlRules) e `apksigner verify`. **Sem adb** (o PC não tem admin): o APK é instalado pelo link do Pages ou pelo OneDrive, e o log do NFC (as APDUs do `NdefHceService`) fica num buffer nativo exposto por `XadrezNative.logs()` e aparece no painel `?diag` do jogo, com botão COPIAR LOG.
- **Desempenho:** fps medido no Android médio e no iPhone na F0(b) e de novo na F3. Meta: 60 fps durante as animações, render parado em repouso.

## Riscos e ponto de menor confiança

- **Riscos:**
  - NFC com o jogo dentro do app: **risco reduzido** (relato do Tiago, 12/12). O APK do axis funciona no Poco X8 Pro como anfitrião, com convidado iPhone 16 e convidado Android; no Android o convite abre o jogo direto, sem tocar em aviso. Falta só confirmar no APK do xadrez, que é uma cópia renomeada. O QR continua como plano B.
  - Pausa do Supabase Free: keep-alive + mensagem clara.
  - `onPause` da WebView: medir na F0(a).
  - Recusa do giroscópio no iOS pode persistir: o efeito é opcional.
  - Cache de 10 min do Pages: `?v=` em tudo e `PROTO`.
- **Ponto de menor confiança:** que um tabuleiro 3D inclinado, em retrato, com cerca de 47 px por casa e dois sets diferentes, seja legível e fácil de tocar. Não há referência publicada, e os números da câmera saíram só de conta geométrica. A F0(b) existe para isso. Se falhar, o recuo é câmera mais de cima e "tudo no meu set".
- **Valores padrão assumidos (troque se quiser):**
  - repositório `xadrez` em `tiagosalviatto.github.io/xadrez/`;
  - app "Xadrez 3D", pacote `com.tiagosalviatto.xadrez`;
  - cores sorteadas e alternadas na revanche;
  - sem relógio no MVP.
