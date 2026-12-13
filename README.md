# Xadrez 3D

<p align="center">
  <b>▶ Jogue agora: <a href="https://tiagosalviatto.github.io/xadrez/">tiagosalviatto.github.io/xadrez</a></b><br>
  em dupla, um celular para cada
</p>

Xadrez para 2 pessoas, **cada uma no seu celular**, com peças e tabuleiro em 3D. Quem cria
a sala usa o **app Android** e convida encostando um celular no outro (NFC) ou pelo QR code.
Quem entra usa só o **navegador** (iPhone ou Android), sem instalar nada.

Feito em JavaScript puro, sem build: three.js para o 3D, chess.js para as regras e o
Supabase Realtime para ligar os dois celulares.

## Como jogar

1. **Quem cria a sala** (anfitrião) abre o app **Xadrez 3D** no Android → **JOGAR COM
   ALGUÉM** → nome → **COMEÇAR**. A tela **SALA** mostra o código, o QR e **ENCOSTE O OUTRO
   CELULAR**.
2. **Quem entra** (convidado) recebe o convite de um destes jeitos:
   - **NFC:** encosta o celular **costas com costas** no do anfitrião por uns 2 segundos e
     toca no aviso que aparece;
   - **QR:** aponta a câmera para o QR da tela do anfitrião e toca no link;
   - **link:** abre `https://tiagosalviatto.github.io/xadrez/?room=CÓDIGO` (o código de 6
     letras da tela SALA).
3. O convidado toca em **ENTRAR**, informa o nome e **COMEÇAR**.
4. **Lobby** (igual nos dois): cada um escolhe o set de peças (**CLÁSSICO** ou
   **BRINQUEDO**) e o tabuleiro (**MADEIRA** ou **MÁRMORE**) e toca em **PRONTO**. As cores
   são sorteadas pelo anfitrião.
5. **Partida:** toque na peça e depois no destino. Dois dedos movem a câmera (pinça = zoom,
   girar = gira, arrastar para cima e para baixo = inclina, toque duplo = volta). O botão
   **VISÃO** troca entre PADRÃO, DE CIMA e BAIXA. No **⋯** ficam empate, desistir, efeito 3D,
   **AJUSTES**, histórico, diagnóstico e sair. As peças que cada um capturou aparecem junto
   da barra dele, com a vantagem de material (+N).
   **AJUSTES** (no menu, no lobby e no ⋯; fica guardado no aparelho): animação **NORMAL** ou
   **RÁPIDA**, **MOVIMENTO REDUZIDO** (como no aparelho, ou sempre ligado), **SOM** e, no
   Android, **VIBRAÇÃO**.
6. **Fim:** o cartão mostra o motivo e o placar entre os dois. **JOGAR DE NOVO** volta ao
   lobby com as cores trocadas, sem novo convite.

O anfitrião também pode abrir a sala pelo navegador (só com QR, sem retomada) e um iPhone
nunca convida por NFC: a Apple não deixa um app comum virar etiqueta NFC.

### Se a conexão cair

- **O jogo continua de onde parou.** O anfitrião grava cada lance antes de enviar. Se o app
  morrer, ao reabrir aparece **CONTINUAR COM \<nome\>** (vale por 24 h) e o convidado volta
  sozinho.
- **O convidado volta sozinho** se o Safari recarregar, se abrir o link numa aba nova ou numa
  aba privada com o **mesmo nome**.
- Depois de 10 min sem o outro, aparece **ENCERRAR SEM RESULTADO**.
- Um terceiro aparelho vê "sala ocupada". Só não se conectam celulares com **protocolo de rede
  diferente** (`PROTO`, ver [Versões](#versões-proto-e-v)): aparece "versão diferente"; feche o
  app dos recentes e recarregue o Safari. Versões do jogo com o mesmo `PROTO` (ex.: 0.4 e 0.5)
  jogam juntas.

### Histórico

A tela **HISTÓRICO** (menu, lobby e ⋯) mostra as últimas partidas e o placar do confronto
(ex.: "TI 3 × 1 OI · 1 empate"). Quem grava é o anfitrião, no fim da partida. Se o servidor
falhar, a partida fica no aparelho como PENDENTE e sobe sozinha depois.

## App Android (anfitrião, convite por NFC)

O app é o próprio jogo do site numa tela cheia, com o convite por NFC embutido: uma página
web não consegue fazer o celular "virar" uma etiqueta NFC; o app consegue.

**Instalar (sem cabo, sem adb):**

1. No **Chrome do Android**, abra
   **https://tiagosalviatto.github.io/xadrez/android/apk/xadrez.apk**.
2. Toque em **Baixar mesmo assim**, abra o arquivo e permita **"Instalar apps
   desconhecidos"** para o Chrome. Se o Play Protect avisar, **Instalar mesmo assim** (é um
   app de teste, sem loja).
3. Deixe o **NFC ligado**. Se estiver desligado, a tela SALA oferece **LIGAR NFC**.

Versão atual do app: **0.5** (versionCode 2), com o ícone do cavalo dourado. Instala por
cima da 0.1 sem perder nada (mesma chave de assinatura).

**Atualizações:** o app abre o jogo direto do site, então **o jogo se atualiza sozinho**:
depois de uma versão nova, tire o app dos recentes e abra de novo (o site pode levar até
~10 min para chegar). Só é preciso reinstalar o APK quando o **próprio app** muda (código
Java, manifesto, ícone, regras de URL).

Compilação, testes, ponte `XadrezNative` e regras do convite: [`android/README.md`](android/README.md).

## Estrutura do repositório

| Caminho | O que é |
|---|---|
| `index.html`, `styles.css` | o jogo: telas em HTML/CSS por cima de um canvas WebGL |
| `src/` | scripts clássicos no namespace `window.Xadrez` (`config`, `net`, `room`, `match`, `rules`, `store`, `history`, `tick`, `ui`, `main`, `audio`, `native`, `immersive`, `qr`) |
| `src/bridge.js` | o único módulo ES: carrega three.js e chess.js pelo import map, publica `Xadrez.THREE`/`Xadrez.Chess` e dispara `xadrez-ready` |
| `src/view/` | a vista 3D (módulos ES): cena, câmera, gestos, toque, animação, efeitos, tabuleiros |
| `src/sets/` | os sets de peças (Clássico, Brinquedo) e o registro de sets e tabuleiros |
| `src/vendor/zzfx.js`, `vendor/` | bibliotecas de terceiros (ver [`CREDITS.md`](CREDITS.md)) |
| `assets/` | modelos 3D: `classico/pecas-v1.glb`, `tabuleiros/marmore-v1.glb` e o original do Poly Haven em `classico/raw-1k/` |
| `tools/` | preparação dos modelos no PC (Node + glTF-Transform), ver [`tools/README.md`](tools/README.md) |
| `android/` | o app Android (Java puro, sem Gradle) e o APK publicado em `android/apk/` |
| `supabase/` | SQL das tabelas (`schema.sql`: keep-alive; `partidas.sql`: histórico) |
| `dev/` | páginas de teste no PC |
| `spikes/` | protótipos da F0 (3D e Brinquedo), mantidos como referência |
| `docs/` | plano, pesquisa, resultados dos testes e passos do Tiago |
| `creditos.html` | a página CRÉDITOS do jogo (a mesma informação do `CREDITS.md`) |

## Como rodar no PC

O jogo precisa de um servidor HTTP (os módulos ES não carregam por `file://`). Da raiz do
repositório:

```
python -m http.server 8000 --bind 127.0.0.1
```

e abra `http://127.0.0.1:8000/`. (No Claude Code, a configuração `xadrez` do
`.claude/launch.json` faz o mesmo.)

| Página | Para quê |
|---|---|
| `dev/duo.html` | os dois "celulares" lado a lado: clique em JOGAR COM ALGUÉM à esquerda e a direita entra sozinha. Usa o Supabase de verdade. A retomada **não** dá para testar aqui (iframes não guardam a identidade do anfitrião): só em celular real. |
| `dev/match-test.html` | protocolo da partida sem rede: anfitrião e convidado num barramento que perde, duplica, atrasa e reordena mensagens, mais os cenários da retomada (app morto, aba recarregada, 10 min fora) com relógio simulado |
| `dev/view-test.html` | a vista 3D sozinha, sem rede (toque-toque contra você mesmo); `?auto` joga uma sequência de 19 lances, `?cenarios` roda todos os cenários de animação; o resultado fica em `window.__viewTest` |
| `dev/asset-test.html` | confere os sets e tabuleiros (tamanhos, triângulos, orientação) |

Parâmetros na URL do jogo:

- `?dev`: modo de desenvolvimento (atalhos de teste no console, `Xadrez.debug`: `play('e2e4')`,
  `state()`, `fen()`; e o botão VIBRAR no lobby).
- `?diag`: abre o painel **DIAGNÓSTICO** (também abre com 5 toques na versão, no rodapé do
  menu, ou pelo ⋯ da partida). O botão **COPIAR LOG** copia o log da conexão, dos toques e do
  NFC (no app) para mandar a quem estiver depurando.
- `?net`: mostra a conexão no topo (latência, mensagens/s).

## Supabase

- **Projeto próprio** do Xadrez (não é o do axis-invaders), plano Free. URL e chave em
  `src/config.js`.
- A chave é a **publishable** (`sb_publishable_...`): ela vai em todo navegador e **é pública
  por definição**. Nunca coloque ali uma chave secreta ou `service_role`.
- **Salas:** só Realtime Broadcast (canal `xadrez-<código>`), sem tabela. O cliente é próprio
  (`src/net.js`, WebSocket), sem a biblioteca `supabase-js`.
- **Histórico:** tabela `public.partidas` (`supabase/partidas.sql`), uma linha por partida,
  chave `gid` (reenvio não duplica). A chave pública só **insere e lê**; ninguém altera nem
  apaga.
- **Keep-alive:** um projeto Free sem atividade no banco por cerca de uma semana é pausado, e
  aí nenhum convite funciona. A Action `.github/workflows/keepalive.yml` lê a tabela
  `public.keepalive` (`supabase/schema.sql`) a cada 3 dias. Ela usa os secrets
  `SUPABASE_URL` e `SUPABASE_ANON_KEY` do repositório. O GitHub desliga Actions agendadas
  depois de 60 dias sem commit: se isso acontecer, religue na aba Actions.
- **Servidor dormindo:** se o projeto for pausado mesmo assim, as telas SALA e CONVITE avisam
  que o servidor do jogo está dormindo (com **TENTAR DE NOVO**). Para acordar: painel do
  Supabase → o projeto → **Restore project**, espere alguns minutos e recarregue o jogo. O
  aviso só aparece depois de 3 tentativas seguidas em que a conexão nem abriu, mais uma
  consulta ao servidor (`src/net.js`): rede lenta, que abre a conexão mesmo atrasada, não
  dispara o aviso.
- **Cota:** uma partida de 20 min troca cerca de 2,2 mil mensagens, ou seja, cerca de 900
  partidas por mês no plano Free.

## Versões, PROTO e `?v=`

- **`VERSION`** (em `src/config.js`, hoje `0.5-f4c`): aparece no rodapé do menu e no
  diagnóstico. No app, o rodapé mostra também a versão do APK (`· app 0.5`).
- **`PROTO`** (hoje `4`): versão do protocolo de rede. Sobe a cada mudança de mensagem, de
  versão do chess.js ou de formato dos sets. Celulares com `PROTO` diferente não se
  conectam ("versão diferente"); `VERSION` diferente com o mesmo `PROTO` conecta e joga.
- **`?v=`**: o GitHub Pages deixa o navegador guardar cada arquivo por 10 minutos. A cada
  versão, **todo** `?v=` muda junto, com o mesmo valor (hoje `f4c`): os scripts e o CSS no
  `index.html` **e** todo `import` de `src/view/*.js` e `src/sets/*.js`, em todos os
  arquivos. Sem isso, um celular pode misturar arquivos velhos e novos.
- **Modelos 3D** levam a versão no nome (`pecas-v1.glb`): um arquivo publicado nunca é
  sobrescrito; um modelo novo vira `-v2`.
- **App Android:** `versionCode`/`versionName` no `android/AndroidManifest.xml`. O user agent
  termina com ` XadrezApp/<versão>`; o jogo reconhece o app pelo prefixo `XadrezApp/`.

## Decisões principais

- **O 3D é só uma vista.** A verdade é a lista de lances (UCI). Reconexão, retomada, perda do
  contexto WebGL e "pular animação" passam pela mesma função, que reposiciona as peças sem
  animar.
- **O anfitrião tem o registro oficial.** Os dois validam com o chess.js; o convidado joga na
  hora (otimista) e o anfitrião aceita no máximo um lance legal dele por vez. Em qualquer
  divergência, o anfitrião manda o estado completo e o convidado se ajusta.
- **Grava, depois envia:** cada lado salva no aparelho antes de mandar um lance.
- **Render sob demanda:** o 3D só desenha quando algo se mexe; a lógica (sala, lances,
  convite NFC) roda num `setInterval` de 250 ms (`src/tick.js`). Com a tela parada, o convite
  NFC continua vivo.
- **Sem relógio, sem desfazer** no MVP. Os empates automáticos (afogamento, material
  insuficiente, 3 repetições, 50 lances) acontecem sozinhos.
- **Sets mistos:** as peças do outro aparecem no set dele; **TUDO NO MEU SET** muda só a sua
  vista. O tabuleiro é preferência local.

O porquê de cada uma está em [`docs/plano.md`](docs/plano.md).

## Documentos

- [`docs/plano.md`](docs/plano.md): proposta, stack, protocolo, fases e verificação.
- [`docs/pesquisa.md`](docs/pesquisa.md): a pesquisa que embasou o plano.
- [`docs/RESULTADOS-F0.md`](docs/RESULTADOS-F0.md): resultados dos testes em celular da F0.
- [`docs/PASSOS-TIAGO.md`](docs/PASSOS-TIAGO.md): o que mudou em cada fase, os testes e as
  decisões a revisar.
- [`TESTE-DUPLA.md`](TESTE-DUPLA.md): roteiro de teste em dupla do MVP.
- [`CREDITS.md`](CREDITS.md): bibliotecas, modelo 3D e licenças.
- [`android/README.md`](android/README.md): o app Android.
- [`tools/README.md`](tools/README.md): preparação dos modelos 3D.
