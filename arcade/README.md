# Inflados (nome provisório): arcade de 2 a 4 celulares

Página estática, sem build: `/arcade/`. Usa `../vendor` e o mesmo Supabase do xadrez (canal `arcade-<código>`).

| Arquivo | O que faz |
|---|---|
| `src/sala.js` | Regras da sala: lugares, proposta, início, relógio comum, troca de anfitrião. Sem rede nem tela |
| `src/rede.js` | Conexão com o Supabase Realtime |
| `src/arena.js`, `src/kit.js` | Palco 3D, mascotes, balanço (parâmetros em `AJUSTE`) e tamanho do palco por grupo (`PALCO`) |
| `src/app.js` | Telas, convite e a partida Trombada |
| `src/audio.js` | Toca os sons pelas regras de `assets/audio/audioAnimationMap.json` |
| `tema.css`, `assets/fonts/uiTypographyMap.json` | Tipografia por função e animações `bannerPopIn` e `buttonSquish` |
| `medir.html` | Mede quadros por segundo do celular em 3 acabamentos |

**Critério de aceite de todo jogo:** partida inteira testada com 2, 3 e 4 jogadores.

## Testes (na raiz do repositório)

- `node --test arcade/testes/sala.test.mjs`: regras, com quedas e perda de mensagens
- `node arcade/testes/e2e.mjs <pasta> 2` (ou `3`, `4`): partida real no Chrome, com fotos
- `node arcade/testes/teto.mjs`: taxa de mensagens que o Supabase aguenta
- `node arcade/testes/servidor.mjs`: abre em http://127.0.0.1:8138/arcade/

## Gerados

- `node arcade/testes/assar.mjs`: malhas dos mascotes (`assets/malhas`)
- `node arcade/testes/sons.mjs`: sons e `soundManifest.json`. Substituto do plinkfx: para trocar, exporte com os mesmos nomes em `assets/audio/sfx`

Fontes: Titan One, Lilita One, Fredoka e Nunito, todas SIL OFL 1.1 (textos em `assets/fonts`). Parâmetros de teste na URL: `?hz=` (envios por segundo) e `?eu=2` (segunda pessoa no mesmo navegador).
