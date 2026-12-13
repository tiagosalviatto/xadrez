# Xadrez 3D (app Android)

O app Android **do jogo**: uma WebView em tela cheia com o jogo publicado
(`https://tiagosalviatto.github.io/xadrez/`) e, embutida, a emulação de tag NFC
(Host Card Emulation, Type 4) que entrega o convite da sala do jogo em dupla. Quem cria a sala
não sai do jogo: na tela da sala, o outro celular (iPhone ou Android) encosta na traseira
deste e abre o convite.

Pacote `com.tiagosalviatto.xadrez`. Versão atual: **0.5** (versionCode 2). O código veio do
app do axis-invaders (`teste-claude/android-nfc-bridge`, versão 0.3), com os nomes trocados.

| Versão | versionCode | O que mudou no app |
|---|---|---|
| 0.1 | 1 | F0: cópia renomeada do app do axis, permissão `VIBRATE`, ponte `XadrezNative`. |
| 0.5 | 2 | F4: ícone próprio (cavalo dourado desenhado em `tools/make-icons.ps1`, sem fonte de terceiros), versão alinhada com a do jogo (0.5-f4). Código Java igual ao da 0.1. Mesma chave de assinatura: instala por cima. |

**Baixar no celular:** https://tiagosalviatto.github.io/xadrez/android/apk/xadrez.apk

## O que o app faz

- **Tela cheia imersiva**, só em retrato, fundo preto, tela sempre ligada. As barras do
  sistema somem (aparecem por um instante ao deslizar da borda). O jogo fica fora do recorte
  da câmera.
- **Só o jogo abre dentro do app:** qualquer endereço em
  `https://tiagosalviatto.github.io/xadrez/...` fica no app (inclusive `/xadrez/spikes/3d/` e
  `/xadrez/spikes/brinquedo/`). Todo o resto vai para o navegador do sistema (só
  `http`/`https`; outros esquemas são bloqueados). Downloads (ex.: o próprio APK) também vão
  para o navegador.
- **Voltar:** o app chama `Xadrez.back()` no jogo. Se a função devolver um valor verdadeiro
  (ex.: `true`), o jogo tratou o voltar e o app continua. Se devolver `false`, `undefined`,
  der erro, ou o jogo ainda não tiver carregado (`window.Xadrez` ou `Xadrez.back` não
  existem), **o app fecha**. Ou seja: `Xadrez.back()` precisa devolver `true` sempre que
  consumir o toque, e `false` no menu principal.
- **Vibração:** o app tem a permissão `VIBRATE`, então `navigator.vibrate()` funciona na
  WebView.
- **Sem internet:** mostra "Sem conexão com o jogo. Toque para tentar de novo."
- **Se o processo da WebView morrer**, o app cria outra e recarrega o jogo (sem fechar).
- **NFC (convite ativo):** o app só emula a tag enquanto existe um *convite ativo*, que o
  jogo define pela ponte `XadrezNative.setInvite` (veja abaixo). Sem convite ativo, a tag
  responde `6A 82` ao SELECT do app NDEF e o outro celular não lê nada.
  - O convite **expira em 3 s** se não for renovado. O jogo precisa chamar `setInvite` pelo
    menos uma vez por segundo enquanto a tela da sala estiver visível, num `setInterval`
    (não no `requestAnimationFrame`: com a tela parada o rAF pode não rodar e o convite
    morreria).
  - O convite é apagado quando o app sai da tela (`onStop`: outro app, tela bloqueada,
    botão home) e ao abrir o app.
  - Com o jogo na frente, o app é o serviço NFC preferido e, no Android 15+, o leitor NFC
    deste celular fica pausado (só escuta como tag), como no app do axis.
  - O app não mostra avisos de NFC: o jogo pergunta o estado (`nfcState()`) e mostra.

## Ponte JavaScript `window.XadrezNative`

Existe só dentro do app (no navegador, `window.XadrezNative` é `undefined`). Está disponível
desde o carregamento da página. Todos os métodos são síncronos e devolvem **string**.

| Método | Retorno | O que faz |
|---|---|---|
| `setInvite(url)` | `"ok"` ou `"error:<motivo>"` | Valida `url` (regras abaixo) e a torna o convite ativo. Idempotente: pode ser chamado a cada segundo. Devolve erro também se o app não estiver na tela. |
| `clearInvite()` | `"ok"` | Apaga o convite ativo. |
| `nfcState()` | `"none"`, `"nohce"`, `"off"` ou `"on"` | `none`: sem NFC; `nohce`: NFC sem emulação de cartão; `off`: NFC desligado; `on`: pronto. |
| `openNfcSettings()` | `"ok"` | Abre os ajustes de NFC (ou de rede sem fio, se não houver). |
| `version()` | ex.: `"0.5"` | `versionName` do app. |

O user agent da WebView termina com ` XadrezApp/<versão>` (hoje ` XadrezApp/0.5`). O jogo
(`src/net.js`, `src/native.js`) reconhece o app só pelo prefixo `XadrezApp/`, de qualquer
versão: não troque esse prefixo.

**Regras do convite** (`UrlRules`, testado em `test/UrlRulesTest.java`):

- `https://tiagosalviatto.github.io/xadrez/?room=XXXXXX` (ou `/xadrez/index.html`), o jogo
  publicado. Outras páginas do mesmo site são recusadas como convite, inclusive o axis
  (`/axis-invaders/`) e os spikes (`/xadrez/spikes/...`);
- `http://` ou `https://` em `localhost`, `127.0.0.1`, `*.local` ou IP da rede local
  (`10.x`, `172.16-31.x`, `192.168.x`), qualquer porta, só na página do jogo (`/`,
  `/index.html`, `/xadrez/` ou `/xadrez/index.html`).

Nos dois casos, `room` aparece uma vez só, com 6 caracteres de
`ABCDEFGHJKMNPQRSTUVWXYZ23456789` (o mesmo alfabeto do axis). Nome de parâmetro com `%`, `#`,
espaço no meio, acento ou caractere invisível fazem recusar. `HTTPS://` vira `https://`. Uma
URL recusada não substitui o convite atual.

## Convivência com o app do axis

Os dois apps podem ficar instalados no mesmo aparelho: os pacotes são diferentes
(`com.tiagosalviatto.xadrez` e `com.axisinvaders.nfcbridge`). Os dois registram o **mesmo
AID** NDEF (`D2760000850101`, padrão NFC Forum, não dá para trocar sem o iPhone deixar de
ler). O app que está **na frente** pede para ser o serviço preferido (`setPreferredService`)
e vence. Com nenhum dos dois na frente, o Android pode perguntar qual usar ou escolher um,
mas aí nenhum tem convite ativo e a resposta é `6A 82` de qualquer jeito.
**Ainda a testar** num celular com os dois instalados (item 9 do checklist).

## O que instalar

- **JDK 17** (ex.: Eclipse Temurin 17). Tem que ser JDK (com `javac`), não JRE.
- **Android SDK** só de linha de comando (sem Android Studio, sem Gradle): `platforms;android-35`, `build-tools;35.0.0` e `platform-tools` (adb).

Se as command-line tools já estão em `%LOCALAPPDATA%\Android\Sdk\cmdline-tools\latest`:

```powershell
$env:JAVA_HOME = 'C:\caminho\do\jdk-17'
$sdk = "$env:LOCALAPPDATA\Android\Sdk"
& "$sdk\cmdline-tools\latest\bin\sdkmanager.bat" --licenses
& "$sdk\cmdline-tools\latest\bin\sdkmanager.bat" "platforms;android-35" "build-tools;35.0.0" "platform-tools"
```

**Neste PC (Tiago) já está instalado** fora do OneDrive: JDK em
`C:\Users\tiago.salviatto\android-spike\jdk-17.0.21.1+2` e SDK em
`C:\Users\tiago.salviatto\android-spike\sdk` (o `adb` fica em `sdk\platform-tools\adb.exe`).
Numa rede corporativa com inspeção de TLS, o `sdkmanager` só baixa com
`$env:SDKMANAGER_OPTS = '-Djavax.net.ssl.trustStoreType=Windows-ROOT'`.

## Como compilar

Dentro de `android\`:

```powershell
# Testes do Type4Tag e do UrlRules (só precisa do JDK); cada um imprime "ALL PASSED (N checks)"
.\build.ps1 -Test -Jdk 'C:\Users\tiago.salviatto\android-spike\jdk-17.0.21.1+2'

# APK
.\build.ps1 -Jdk 'C:\Users\tiago.salviatto\android-spike\jdk-17.0.21.1+2' -Sdk 'C:\Users\tiago.salviatto\android-spike\sdk'
```

- Sem `-Jdk`/`-Sdk`, o script usa `JAVA_HOME` e `ANDROID_SDK_ROOT` (depois `ANDROID_HOME`, depois `%LOCALAPPDATA%\Android\Sdk`).
- Se o Windows bloquear scripts: `powershell -ExecutionPolicy Bypass -File .\build.ps1 -Jdk ... -Sdk ...`
- Saída: `build\xadrez.apk`. A pasta `build\` não vai para o git.
- Ícones: `tools\make-icons.ps1` gera de novo os `res\mipmap-*\ic_launcher*.png`: cavalo
  dourado (`#f2c14e`, o destaque do jogo) desenhado com curvas no próprio script (sem fonte nem
  arte de terceiros), sobre o fundo do jogo (`#0f1115`) com um xadrez discreto. Gera o ícone
  antigo (`ic_launcher`, 48 a 192 px) e as camadas do ícone adaptável (`ic_launcher_bg` e
  `ic_launcher_fg`, 108 a 432 px; o `fg` também é a camada monocromática do Android 13+).
  O cavalo cabe no círculo seguro de 66/108 (o script foi conferido: raio máximo de 128 de
  132 px em 432 px).

### A chave de assinatura (keystore)

- Fica em `keystore\debug.keystore`, **fora** de `build\`: limpar o build não perde a chave.
  O `build.ps1` cria a chave na primeira compilação, se ela não existir.
- `keystore\` **não vai para o git** (está no `.gitignore`; o repositório é público). Ela
  fica só aqui, no OneDrive.
- **Se a chave se perder**, o próximo build cria outra, e o Android recusa instalar um APK
  com chave diferente por cima do app instalado ("pacote em conflito"). Nesse caso é preciso
  **desinstalar o Xadrez 3D do celular antes** de instalar o APK novo (pelo celular, ou
  `adb uninstall com.tiagosalviatto.xadrez`). Desinstalar apaga os dados do app (partida
  salva, nome).

## Como instalar no Android

**Opção 0, sem cabo e sem compilar:** no Chrome do Android, abrir
https://tiagosalviatto.github.io/xadrez/android/apk/xadrez.apk e instalar (permitir
"instalar apps desconhecidos" para o Chrome). É uma cópia de `build\xadrez.apk` versionada em
`apk\`: ao mudar o app, suba o `versionCode` no `AndroidManifest.xml`, recompile, copie de
novo e confira com:

```powershell
Copy-Item build\xadrez.apk apk\xadrez.apk -Force
& 'C:\Users\tiago.salviatto\android-spike\jdk-17.0.21.1+2\bin\java.exe' -jar 'C:\Users\tiago.salviatto\android-spike\sdk\build-tools\35.0.0\lib\apksigner.jar' verify apk\xadrez.apk
```

**Opção A, cabo USB:** Ajustes → Sobre o telefone → tocar 7 vezes em "Número da versão" → Opções do desenvolvedor → ligar "Depuração USB". Conectar o cabo, aceitar a chave no celular e:

```powershell
& 'C:\Users\tiago.salviatto\android-spike\sdk\platform-tools\adb.exe' install -r build\xadrez.apk
```

**Opção B, sem cabo:** copiar o APK para o celular, abrir pelo gerenciador de arquivos e permitir "instalar apps desconhecidos" para esse app.

## Checklist do teste

Preparação:

1. **Android (quem cria a sala):** NFC ligado, app "Xadrez 3D" aberto, tela ligada e desbloqueada.
2. No jogo, criar a sala (JOGAR COM ALGUÉM) e ficar na **tela da sala** (é ela que mantém o
   convite ativo). Deixe a tela parada, sem tocar, por uns 10 s antes de encostar: o convite
   tem que continuar vivo com a tela parada.
3. **iPhone XS ou mais novo:** desbloqueado, tela ligada (a tela inicial serve), fora da Wallet/Apple Pay, câmera fechada, sem modo avião, nenhum app usando NFC.
4. (Opcional) No PC, com o Android no cabo: `adb logcat -s XadrezHCE`. Ao entrar na tela da sala aparece `active invite: https://...?room=XXXXXX`.

Teste:

5. Encoste o **topo da traseira do iPhone** (onde fica a antena NFC) no **meio da traseira do Android**. Fiquem parados por uns 2 s. Se nada acontecer, deslize devagar alguns centímetros para cima e para baixo, porque a antena do Android muda de lugar conforme o modelo.
6. **Esperado:** aparece no iPhone um banner de NFC com o site (`tiagosalviatto.github.io`, abrir no Safari). Tocar nele abre o convite da sala (`.../xadrez/?room=XXXXXX`).
7. Repita 3 vezes e anote quantas deram certo. Repita também com um **Android como convidado**
   (NFC ligado, tela desbloqueada: deve abrir o Chrome com o convite).
8. **Sem convite:** saia da tela da sala (ou mande o app para segundo plano) e encoste de novo. **Esperado:** nada no outro celular; no log, `6A 82` como resposta ao SELECT.
9. **Com o app do axis também instalado:** abra o Xadrez 3D, entre na tela da sala e repita o
   passo 5. **Esperado:** o convite do xadrez (e não o do axis). Depois troque: abra o axis na
   tela de pareamento e confira que o convite é o do axis. Anote o resultado aqui embaixo.
10. **Voltar:** no menu principal, o botão voltar fecha o app; em outras telas, volta uma tela.

Se o banner não aparecer:

- **(a) Ver se os comandos chegam:** `adb logcat -s XadrezHCE`. Uma leitura completa fica assim:

  ```
  <- 00 A4 04 00 07 D2 76 00 00 85 01 01 00     (iPhone seleciona o app NDEF)
  -> 90 00
  <- 00 A4 00 0C 02 E1 03                       (arquivo CC)
  -> 90 00
  <- 00 B0 00 00 0F
  -> 00 0F 20 00 FF 00 FF 04 06 E1 04 04 00 00 FF 90 00
  <- 00 A4 00 0C 02 E1 04                       (arquivo NDEF)
  -> 90 00
  <- 00 B0 00 00 02                             (tamanho)
  <- 00 B0 00 02 ..                             (a mensagem com a URL)
  ```

  - **Nenhuma linha `<-`:** o iPhone nem falou com o app. Ou ele não procura esse tipo de tag em segundo plano, ou o Android não respondeu (com o axis instalado, confira se a linha `preferred service: true` apareceu no log ao abrir o app).
  - **Leitura completa e nada no iPhone:** a tag foi lida e o iOS decidiu não mostrar. É limitação do iOS, não do app.
  - **Só `<- 00 A4 04 00 ...` e `-> 6A 82`:** não há convite ativo (o jogo não está na tela da sala, o app saiu da tela, ou o jogo parou de renovar o convite por mais de 3 s). No log deve aparecer `active invite: ...` antes do toque.
  - **Termina em `69 86` ou `6D 00`, ou em `6A 82` com convite ativo:** bug no app. Guarde o log.
  - **`69 82`:** o leitor tentou gravar na tag (UPDATE BINARY). É esperado: a tag é só leitura.
- **(b) Ler pelo iPhone de forma explícita:** Ajustes → Central de Controle → adicionar o "Leitor de Tags NFC" (NFC Tag Reader). Abra a Central de Controle, toque no ícone e encoste. Outra opção é Atalhos → Automação → NFC → Escanear. Esse escaneamento só prova que o iPhone detecta o Android, não que lê a URL. E a automação não vai disparar depois, porque o Android usa um ID aleatório a cada toque.
- **(c) Confirmar a tag com outro Android:** instale o **NXP TagInfo** no segundo Android, abra o app e encoste os dois celulares de costas. **Esperado:** ISO 14443-4 / NFC Forum Type 4, com um registro NDEF URI que traz a URL da sala. Se o TagInfo lê e o iPhone não, o problema está do lado do iOS.

## Atualizações

O app carrega o jogo de `GAME_URL` (o GitHub Pages) toda vez que a tela é criada, com o cache
HTTP padrão da WebView. Por isso **o jogo se atualiza sem reinstalar**: basta fechar o app
dos recentes e abrir de novo (o `index.html` pode ficar em cache por até ~10 minutos; os
arquivos JS/CSS mudam de endereço a cada versão pelo `?v=`). Um APK novo só é necessário
quando muda algo do próprio app: código Java, manifesto, ícone ou regras de URL. Nesse caso,
suba `versionCode`/`versionName`, recompile e copie para `apk\`.

## Licenças

O APK só tem código nosso (Java puro, sem bibliotecas) e o ícone desenhado no
`tools\make-icons.ps1`. As bibliotecas e os modelos 3D de terceiros são do **jogo** (o site
que a WebView abre), e os créditos e as licenças deles ficam em `CREDITS.md`, na raiz do
repositório, e na página `creditos.html` do jogo, que abre dentro do app (é um endereço em
`/xadrez/`).

## Resultado do teste

O APK 0.1 foi testado no Poco X8 Pro (Android 16) com o iPhone 16 como convidado:
convite NFC, tela parada, vibração e segundo plano aprovados. Detalhes em
`docs/RESULTADOS-F0.md`. O item 9 (com o app do axis instalado no mesmo aparelho) segue sem
registro.

A versão 0.5 (2026-12-13) compila, passa nos testes (`build.ps1 -Test`: 169 + 385 checagens),
passa no `apksigner verify` e está assinada com a mesma chave da 0.1 (certificado SHA-256
`b1a754c9…5e80b4`). Tamanho: 71.440 bytes. **Ainda não foi instalada num celular.**
