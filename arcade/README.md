# Inflados (nome provisório): arcade de 2 a 4 celulares

Página estática, sem build: `/arcade/`. Usa `../vendor` e o mesmo Supabase do xadrez (canal `arcade-<código>`).

| Arquivo | O que faz |
|---|---|
| `src/sala.js` | Regras da sala: lugares, proposta, início, relógio comum, troca de anfitrião. Sem rede nem tela |
| `src/rede.js` | Conexão com o Supabase Realtime |
| `src/arena.js`, `src/kit.js` | Palco 3D, mascotes, balanço (parâmetros em `AJUSTE`) e tamanho do palco por grupo (`PALCO`) |
| `src/app.js` | Telas, convite e navegação |
| `src/partida.js`, `src/jogos/` | O que toda partida tem em comum e um arquivo por jogo (regras em `src/jogos/CONTRATO.md`) |
| `src/placar.js` | Vitórias no aparelho e no Supabase (`supabase/arcade.sql`) |
| `android/`, `apk/` | App Android com convite por NFC |
| `src/brincar.js` | Tocar, pegar, jogar e cutucar os mascotes no lobby |
| `src/casa.js` | Acha a sala de um amigo sem link (ícone do iPhone) |
| `src/treino.js` | Modo Treinar: o computador é um segundo jogador completo, no mesmo aparelho, sem desenhar |
| `src/audio.js` | Toca os sons pelas regras de `assets/audio/audioAnimationMap.json` |
| `tema.css`, `assets/fonts/uiTypographyMap.json` | Tipografia por função e animações `bannerPopIn` e `buttonSquish` |
| `medir.html` | Mede quadros por segundo do celular em 3 acabamentos |

**Critério de aceite de todo jogo:** partida inteira testada com 2, 3 e 4 jogadores.

## Testes (na raiz do repositório)

- `node --test arcade/testes/sala.test.mjs`: regras, com quedas e perda de mensagens
- `node arcade/testes/jogo.mjs <jogo> <2|3|4> <pasta> [ms] [perda]`: partida inteira no Chrome, jogada por robôs, com fotos. `REAL=1` usa o Supabase, `QUEDA=1` derruba o anfitrião
- `node arcade/testes/lobby.mjs <pasta>`: brincar no lobby, placar, achar a sala do amigo, convite no iPhone
- `node arcade/testes/treino.mjs <pasta> <nivel 0..1> <jogo:ms> ...`: partidas contra o computador. `MAO=1`: a pessoa não faz nada
- `node arcade/testes/teto.mjs`: taxa de mensagens que o Supabase aguenta
- `node arcade/testes/servidor.mjs`: abre em http://127.0.0.1:8138/arcade/

## Gerados

- `node arcade/testes/assar.mjs`: malhas dos mascotes (`assets/malhas`)
- Sons: gravações CC0 do Freesound (`assets/audio/CREDITOS.md`). `baixa-gravacoes.mjs` baixa, `decodifica.mjs` abre e `gravacoes.py` corta e iguala o volume

Fontes: Titan One, Lilita One, Fredoka e Nunito, todas SIL OFL 1.1 (textos em `assets/fonts`). Parâmetros de teste na URL: `?hz=` (envios por segundo) e `?eu=2` (segunda pessoa no mesmo navegador).
