# Spike do professor (P0): o motor no celular

Página isolada que mede se o motor das dicas roda bem no aparelho. Ela não carrega o jogo e não
toca na partida. Plano: `docs/plano-professor.md`, seções 1, 5.3 e 6.

Endereço: `https://tiagosalviatto.github.io/xadrez/spikes/professor/`

## Como usar (no celular)

1. Abra o link, marque **Wi-Fi** ou **4G/5G** e toque em **Começar teste**. Deixe "3D ligado".
2. Espere até 3 minutos, sem trocar de app. A tela não deve apagar (a página pede wake lock).
3. Toque em **Copiar resultado** (ou **Compartilhar**) e cole na conversa. Se copiar falhar,
   use **Selecionar o texto**.
4. No iPhone, ligue também o **Teste de estresse** numa segunda rodada (+20 dicas, ~30 s).

**No APK:** menu → **Créditos** → **Teste do professor (medição no celular)**. No iPhone e no
Chrome, abra o link direto.

## O que a página mede (tudo em Web Workers)

| Medida | Como |
|---|---|
| Aparelho | UA, versão do iOS/Safari ou do Android/Chrome, WebView, núcleos, memória, `crossOriginIsolated`, SIMD (`WebAssembly.validate` de 31 bytes) |
| 1ª dica fria | Worker novo com **download forçado** (`?frio=` no `.js` e no `.wasm`), até `readyok`, + a 1ª busca. Bytes e cache vêm do `PerformanceResourceTiming` lido **dentro** do Worker pela `sonda-worker.js` |
| Carga no endereço real | A mesma sonda, sem `?frio`. Diz se o `.wasm` veio da rede, do cache ou de uma revalidação 304 |
| Carga morna | `new Worker(stockfish-19-lite-single.js)`, o caminho que o jogo vai usar, até `readyok` |
| 20 buscas SF | `ucinewgame` + `MultiPV 3` + `position fen` + `go nodes 250000 movetime 1500`. Registra tempo, nós, nós/s, profundidade, lance e nota. Vigia: `stop` aos 2,5 s e `terminate` aos 4 s |
| 20 buscas Lozza | o mesmo com `MultiPV 1` + `go nodes 220000 movetime 1500` |
| Lance de referência | `posicoes.js` guarda o lance do PC com o mesmo orçamento. A busca por nós do SF é determinística (no PC deu 20 de 20 iguais, inclusive no número de nós). No celular, se chegou aos 250 mil nós e deu outro lance, aparece **DIFERENTE**: é suspeita de problema no WASM. No Lozza a comparação é só informativa, porque ele não é determinístico |
| Thread principal | `setInterval` de 250 ms: maior atraso e média, com 10 s de linha de base sem busca. A linha de base começa depois de o 3D "assentar" (3 s seguidos de relógio calmo) |
| 3D | Vista real do jogo (`src/view/view3d.js`, set Clássico, tabuleiro Madeira) girando ±12° **o tempo todo**. Isso é o pior caso, porque numa partida o 3D quase sempre está parado. Mede quadros/s e GPU |
| Memória | `performance.memory` (só no Chrome; só o heap da página). `measureUserAgentSpecificMemory` não existe sem isolamento de origem, que o Pages não dá. A memória do Worker/WASM não é visível |
| Recarga da aba | contador no `sessionStorage`. Se o iOS matar a aba no meio, a página volta com o aviso e o **resultado parcial** para copiar |

Parâmetros de bancada: `?auto` (começa sozinho), `?sem3d`, `?estresse`, `?semsimd` (finge aparelho
sem SIMD: só Lozza), `?semsonda` (finge que a sonda falhou), `?semsf` (finge que o Stockfish falhou: o teste segue para o Lozza), `?referencia` (mede os lances de
referência: SF e Lozza duas vezes, sem 3D).

## Critérios (tabela 5.3 do plano)

| Veredito | Passa se |
|---|---|
| WASM SIMD | `validate` = sim (sem SIMD, o resto mede o Lozza) |
| iOS | Safari 16.4 ou mais novo |
| 1ª dica fria | carga fria + 1ª busca ≤ 2 s no Wi-Fi, ≤ 3 s no 4G. Se a rede não for informada, vale o limite do Wi-Fi |
| Dica morna | mediana das 20 buscas ≤ 1,5 s |
| Mesmo lance do PC | nenhum DIFERENTE entre as buscas que chegaram aos 250 mil nós |
| Atraso do relógio | maior atraso nas cargas e buscas do motor − maior atraso da linha de base ≤ 100 ms (a 1ª dica da partida inclui a carga) |
| A aba não recarregou | 20 ou mais dicas com o 3D montado, sem recarga (o que importa é o iPhone) |
| Nós/s, Lozza | **anotar**: decide se 250 mil nós servem no aparelho |

## Como ler o resultado

- Se o Stockfish falhar (carga, WASM ou busca travada), a rodada não para: aparece **NÃO PASSA
  Stockfish** com o erro, e o teste mede o Lozza. Rodada interrompida ou com falha mostra
  **Rodada incompleta** no topo dos vereditos.
- **Nós por segundo** é o número que decide o `nodes`.
  - Se "chegou aos 250 mil" for bem menos que 20 de 20, a busca está sendo cortada pelo
    `movetime 1500`. A dica sai mais rasa, e a mediana fica colada em 1,50 s.
  - Nesse caso há duas saídas: baixar o `nodes` ou aceitar a dica mais rasa.
- **"n/a" na coluna ref** quer dizer que a busca parou pelo tempo. Aí não dá para comparar com o PC,
  e isso não é erro.
- **A 1ª busca num Worker novo é mais lenta** do que as seguintes. No PC foi cerca de 2x, por
  causa da compilação do WASM. Por isso a 1ª dica fria soma a carga e essa busca.
- **Atraso do relógio alto com o 3D, mas também alto na linha de base**: o culpado é o 3D, não o
  motor.
- **"veio de: cache · transferido 0"** quer dizer que não houve download. **"revalidou (304)"**
  quer dizer que o celular só confirmou com o servidor.
  - O Pages manda `max-age=600`.
  - Rodar duas vezes em menos de 10 minutos mostra o cache.

## Arquivos

- `index.html`, `spike.js`: a página.
- `posicoes.js`: 20 posições, todas CC0 do Lichess.
  - 9 calmas, do livro de aberturas, incluindo a Francesa Winawer C19-28.
  - 11 puzzles: garfo, cravada, peça pendurada, espeto, ataque descoberto, mate em 1 e em 2,
    vantagem e dois difíceis.
  - Inclui os lances de referência do PC. É gerado pela bancada; não editar à mão.
- `sonda-worker.js`: só para medir a carga. Não é o caminho do jogo.
- `lozza11.0.js` + `lozza11.0.ORIGEM.txt`: plano B, só nesta página.
- O motor fica em `vendor/stockfish-19.0.2/`, com licença GPL-3 em `Copying.txt` e `ORIGEM.txt`.
  Essa pasta **nunca** é sobrescrita.
