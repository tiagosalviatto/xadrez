# Inflados (app Android)

WebView em tela cheia com o jogo publicado (`https://tiagosalviatto.github.io/xadrez/arcade/`) e
convite da sala por NFC. É uma cópia do app do xadrez: como o NFC funciona, a leitura do log e a
instalação sem cabo estão em `android/README.md`, na raiz do repositório.

Pacote `com.tiagosalviatto.arcade`, versão **0.1** (versionCode 1), Android 8 ou mais novo, com NFC.
**Nunca foi instalado num celular.** Depois de publicado:
https://tiagosalviatto.github.io/xadrez/arcade/apk/inflados.apk

## O que muda em relação ao app do xadrez

| | Inflados |
|---|---|
| Endereços dentro do app | Só `/xadrez/arcade/...`. O resto, inclusive o xadrez, abre no navegador. Arquivos que a página carrega (`/xadrez/vendor/...`) não são bloqueados |
| Convite aceito | `https://tiagosalviatto.github.io/xadrez/arcade/?room=XXXXXX` (ou `index.html`). Na rede local, em `/`, `/arcade/` ou `/xadrez/arcade/` |
| Ponte | `window.ArcadeNative` |
| Botão voltar | Chama `window.Arcade.back()` |
| User agent | Termina em ` ArcadeApp/0.1` |
| Câmera na tela | O jogo desenha por trás dela e usa `env(safe-area-inset-top)`. Se a WebView do celular não informar essa medida, o app desce o jogo e deixa uma faixa azul-céu |
| Cor de fundo | Azul-céu `#58C4FF` na abertura, na janela e atrás do jogo |
| Sem internet | `assets/offline.html`, com as fontes do jogo dentro do APK (SIL OFL, textos em `assets/`) |
| Log no cabo | `adb logcat -s ArcadeHCE` |

## O que a página precisa fazer

- **Convite:** com a tela da sala aberta, chamar `ArcadeNative.setInvite(url)` a cada segundo com
  `setInterval`. O convite vence em 3 s. Ao sair da sala, `ArcadeNative.clearInvite()`.
- **Voltar:** `window.Arcade.back()` devolve `true` quando tratou o toque e `false` na tela inicial.
  Sem essa função, o botão voltar **fecha o app em qualquer tela**.
- **Som:** pausar o áudio em `visibilitychange` e retomar na volta.

| Método | Retorno |
|---|---|
| `setInvite(url)` | `"ok"` ou `"error:<motivo>"` |
| `clearInvite()`, `openNfcSettings()`, `clearLogs()` | `"ok"` |
| `nfcState()` | `"none"` (sem NFC), `"nohce"` (NFC sem emulação de cartão), `"off"` ou `"on"` |
| `version()` | `"0.1"` |
| `logs()` | Últimas 400 linhas do app, uma por linha |

## Como compilar

Dentro de `arcade\android\`:

```powershell
$jdk = 'C:\Users\tiago.salviatto\android-spike\jdk-17.0.21.1+2'
$sdk = 'C:\Users\tiago.salviatto\android-spike\sdk'
.\build.ps1 -Test -Jdk $jdk
.\build.ps1 -Jdk $jdk -Sdk $sdk
Copy-Item build\inflados.apk ..\apk\inflados.apk -Force
```

- **Chave:** a mesma do xadrez, lida direto de `android\keystore\debug.keystore` na pasta principal do
  projeto (`-Keystore` aponta para outra). Sem ela o script para com erro e não cria chave nova.
- **Ícone:** `python tools\make-icons.py` lê `arcade/img/marca/icone-frente.png` e `icone-fundo.png`.
  Se faltar um dos dois, usa `arcade/img/icone-512.png`. Rode, recompile e copie de novo quando a arte mudar.
- **Versão nova:** suba `versionCode` e `versionName` no `AndroidManifest.xml`. Mudança só no jogo não
  precisa de APK novo.

## Teste no celular

Nada desta lista foi testado: não havia celular nem adb.

1. Instalar com o Xadrez 3D já instalado. Os dois ficam no aparelho.
2. Abrir: ícone sobre azul-céu, sem piscar preto nem branco e sem faixa preta em volta da câmera.
3. O placar e os botões do topo não ficam atrás da câmera.
4. Digitar o nome: o teclado não cobre o campo.
5. Convite para **iPhone**: na tela da sala, esperar 10 s sem tocar e encostar o topo da traseira do
   iPhone no meio da traseira do Android por 2 s. Aparece o aviso com o site e ele abre a sala. Repetir 3 vezes.
6. Convite para **Android** com NFC ligado e tela desbloqueada: abre a sala no navegador.
7. Fora da tela da sala, encostar de novo: nada acontece.
8. Com o Xadrez 3D instalado, o convite é sempre o do app que está na frente.
9. **Voltar:** volta uma tela dentro do jogo e, na tela inicial, fecha o app.
10. **Som:** a música e os efeitos tocam. Ao ir para a tela inicial do celular, param.
11. **Retomar:** sair por 10 s e por 2 min no meio da partida e voltar. O jogo reconecta e o som volta.
12. Modo avião e abrir: tela "Sem internet". Ligar a rede e tocar em "Tentar de novo": o jogo abre.
