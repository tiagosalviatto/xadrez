# Plano: dicas do professor (Degraus A + B, sem IA)

Escrito em 13/12/2026. **Executar depois do redesenho Palco (F5c).** Este plano não mudou nenhum
outro arquivo do repositório.

Legenda: **(medido)** = rodado em bancada no PC. **(lido)** = conferido no código ou no binário,
sem rodar. **(fonte)** = link da seção 10. **(estimativa)** = conta ou opinião minha.

Os tempos absolutos vêm de um PC **com carga**: outra tarefa media tempos ao mesmo tempo. Usei
Chrome 158 headless em prioridade Idle, uma bancada por vez. Por isso o veredito se apoia em
rodadas **por limite de nós**, que dão o mesmo resultado com ou sem carga.

---

## 0. Resumo

- **A verdade incômoda primeiro.** O motor é a parte fácil e já está resolvida. O risco de
  verdade é o **texto**. Ele precisa explicar o *motivo* do lance do motor, e não só dizer
  algo verdadeiro sobre a posição. Isso ainda não foi medido (seção 9).
- **Motor:** Stockfish.js 19 lite single-thread (npm `stockfish` 19.0.2), num Web Worker.
  - Configuração: `MultiPV 3` + `go nodes 250000 movetime 1500`.
  - Plano B: Lozza 11, com `MultiPV 1`.
- **Dica = lance + texto pronto.** O lance aparece no tabuleiro 3D com uma seta âmbar. O texto
  sai de um "analisador de fatos" escrito sobre o chess.js e de um catálogo de frases em
  português.
- **3 dicas por jogador e por partida.** O contador fica salvo por partida (`gid`), então
  recarregar a página não devolve dicas.
- **Justiça no PvP:** o outro vê um aviso discreto em azul-gelo: "Tiago usou uma dica · 1 de 3".
  Isso usa uma mensagem nova (`dica`), mas **sem mudar o PROTO**. Conferi em `src/net.js` que
  um evento sem ouvinte é ignorado.
- **Esforço:** de 8 a 10 dias (estimativa).
  - Spike: 2 dias.
  - MVP de 3 dicas: 4 a 5 dias.
  - Polimento: 2 a 3 dias.
- **Decidido pelo Tiago (14/12):** **3 dicas por partida, cada uma com 1 lance** e a frase pronta.
  O MultiPV 3 continua só por dentro, para escolher o lance que tem explicação.

---

## 1. Motor: decisão final e números

### 1.1 Decisão

| | Escolha |
|---|---|
| Motor | **Stockfish.js 19 lite single** (`stockfish-19-lite-single.js` com 28 KB + `.wasm` com 1,85 MB) |
| Onde roda | Web Worker próprio, carregado no 1º toque em "Dica" |
| Opções UCI | `setoption name MultiPV value 3` · `setoption name Hash value 16` (é o padrão; dá para baixar se o iPhone apertar) |
| Posição | `position startpos moves <todos os lances UCI da partida>`. Não usar FEN: com a lista de lances, o motor enxerga a repetição de posição |
| Busca | **`go nodes 250000 movetime 1500`**. Para pelo que vier primeiro (o limite duplo foi medido) |
| Trava extra | Vigia em JS: `stop` aos 2,5 s depois do `go`. Aos 4 s, `terminate()` do Worker e mensagem de falha. A dica não é gasta |
| Plano B | **Lozza 11** (668 KB brutos, 293 KB com gzip): `go nodes 220000 movetime 1500` com **MultiPV 1** |
| Quando o B entra | Só se o spike mostrar problema (aparelho sem WASM SIMD, ou o iPhone recarregando a aba por memória). **Fora do MVP** (seção 6, cortes) |

### 1.2 Os números que sustentam a escolha (medidos)

Para comparar: no PC, o SF faz ~730 a 800 mil nós por segundo de CPU e o Lozza ~220 a 270 mil.
O "celular 4x mais lento" foi simulado com 1/4 dos nós, porque o throttling do DevTools não
chega ao Worker (medido).

| Configuração | Puzzles 800–2200 (150) | Puzzles 2200–2900 (60) | Solução entre os 3 | Perda média nas 30 calmas | Calmas com perda ≥ 300 cp |
|---|---|---|---|---|---|
| **SF `nodes 250000`, MultiPV 3 (a escolhida)** | **150/150** | **60/60** | 210/210 | **3,6 cp** | **0** |
| SF `nodes 62500`, MultiPV 3 ("celular 4x") | 150/150 | 59/60 | 210/210 | 5,2 cp | 0 |
| Lozza `nodes 55000`, MultiPV 3 ("celular 4x") | 148/150 | 50/60 | 201/210 | 33,9 cp | 1 |

- **Diferença estatística (McNemar, orçamento de celular):** o SF acertou 11 puzzles que o Lozza
  errou. O contrário aconteceu 0 vezes (p ≈ 0,001). E o SF usou cerca de 1/3 do tempo de CPU do
  Lozza.
- **O erro do Lozza que pesa:** numa Francesa Winawer ele sugeriu …O-O, que perde cerca de
  535 cp. Depois do roque vem o sacrifício clássico Bxh7+. Uma dica dessas faz o jogador perder
  a partida "seguindo o professor". O Lozza repetiu esse erro em 3 configurações diferentes.
- **Tempo:** no PC, a busca escolhida levou 309 ms de relógio e 305 ms de CPU (medianas de 240
  buscas), com profundidade mediana 15. Num celular 4 vezes mais lento seriam ~1,2 s
  (estimativa), abaixo do teto de 1,5 s.
- **Tamanho no download:**
  - SF: 1,87 MB brutos, **1,21 MB com gzip**.
  - O GitHub Pages serve `.wasm` com `Content-Encoding: gzip` e `Cache-Control: max-age=600` +
    ETag (medido num `.wasm` hospedado no github.io).
  - Ou seja, cerca de 1,2 MB uma única vez. Depois, no máximo uma revalidação com resposta 304.
- **Carga fria até `readyok`:** 147 a 190 ms no PC (servidor local; não inclui o download).
- **Memória:**
  - SF: working set de +56 a +83 MB. Lozza: +39 a +47 MB.
  - O WASM do SF declara 128 MB iniciais, mas só ~65 MB são usados de fato.
  - Uma cópia com memória inicial de 32 MB deu **resultados idênticos** (60 de 60 buscas com o
    mesmo lance e o mesmo número de nós). É a válvula de escape se o iPhone apertar.
- **Thread principal:** com CPU livre, o tick de 250 ms atrasou no máximo 16 ms em 1.012 buscas,
  sem nenhuma tarefa longa.
- **Sem SharedArrayBuffer:** funcionou com `crossOriginIsolated=false`, como no GitHub Pages
  (medido).
- **WASM SIMD:** é obrigatório. No iPhone isso quer dizer Safari 16.4 ou mais novo (fonte: WebKit).

### 1.3 Por que não os outros

Os descartes completos estão no levantamento e na bancada (seção 10). Em resumo:

| Motor | Por que ficou fora |
|---|---|
| Lichess stockfish-web | Usa SharedArrayBuffer e threads (medido) |
| Fairy-Stockfish | Usa SharedArrayBuffer e threads (medido) |
| SF asm.js | Cerca de 20 vezes mais lento |
| tomitank | Sem MultiPV, sem `go nodes` e sem `stop` |
| Patricia | Não atende `stop` e pesa 2,8 MB com gzip |

---

## 2. Arquitetura

### 2.1 Arquivos novos (nada muda nos arquivos atuais além dos pontos de encaixe da 2.6)

| Arquivo | O que é | Tamanho (gzip) |
|---|---|---|
| `vendor/stockfish-19.0.2/stockfish-19-lite-single.js` + `.wasm` + `Copying.txt` | Motor, **sem alteração** | ~1,21 MB |
| `src/professor.js` | Script clássico com `?v=` no `index.html`. É o `ns.professor`: carga preguiçosa, fila UCI, vigia, contador | ~4 KB (estimativa) |
| `src/professor/analista.js` | Module worker: recebe as linhas do motor e devolve fatos + texto | ~2 KB |
| `src/professor/analista-core.js` | O analisador e as frases em ES module puro. Roda igual no Worker, no Node e no `dev/` | ~12–20 KB (estimativa) |
| `assets/professor/aberturas-v1.json` | Posição (EPD) → `[eco, nome]`, gerado por `tools/prep-aberturas.mjs` | **61 KB** (medido: 464 KB brutos) |
| `tools/prep-aberturas.mjs` + `tools/aberturas-pt.json` | Gera o JSON a partir do TSV CC0 e traduz os nomes | não vai ao site |
| `dev/professor-test.html` + `.js`, `dev/professor-puzzles.json` | Testes e bancada (seção 5) | não vai ao 1º acesso |

**Nada disso entra no primeiro acesso.** O orçamento do primeiro download não muda.

### 2.2 Três cuidados de cache que o código precisa ter (lido no código)

1. **O `?v=` não chega ao `.wasm`.**
   - O `stockfish-19-lite-single.js` monta o endereço do `.wasm` a partir de
     `location.pathname`, que descarta a query.
   - Por isso, a pasta tem a versão no nome (`stockfish-19.0.2/`) e nunca é sobrescrita.
   - Se um dia for preciso forçar, o motor aceita o endereço do `.wasm` no *hash*:
     `new Worker('…/stockfish-19-lite-single.js#' + encodeURIComponent(urlDoWasm))`. Ele lê
     `self.location.hash` antes de tudo (lido no código).
2. **Import map não vale dentro de Worker.**
   - O `analista.js` importa o chess.js por caminho relativo (`../../vendor/chess-1.4.0.js`),
     que já é imutável pelo nome.
   - Os nossos módulos internos são importados com o `?v=` repetido: o `analista.js` lê
     `new URL(import.meta.url).searchParams.get('v')` e faz `import('./analista-core.js?v=' + v)`.
3. **O JSON de aberturas leva a versão no nome** (`-v1`). Quem gera é o tool, nunca uma
   edição à mão.

### 2.3 Fluxo de uma dica

```
toque em "Dica" (thread principal, ~0 ms de trabalho)
  └─ ns.professor.pedir({gid, ply, moves, cor})  → id = ++seq
       ├─ 1ª vez: testa SIMD (WebAssembly.validate de 31 bytes), cria o Worker do motor,
       │          'uci' → 'setoption MultiPV 3' → 'isready' ; cria o Worker do analista
       │          (que baixa aberturas-v1.json em paralelo)
       ├─ motor ocupado? → 'stop', espera o bestmove velho e DESCARTA (id antigo), 'isready'
       ├─ 'position startpos moves …' + 'go nodes 250000 movetime 1500'
       ├─ junta as linhas 'info … multipv k … score … pv …' (só a última profundidade completa
       │  de cada k; ignora 'lowerbound'/'upperbound')
       └─ 'bestmove' → se id ≠ seq: descarta. Senão, manda ao analista
            {moves, pvs:[{lance, cp|mate, pv[]}], cor, ply}
  └─ analista → {lance:{de, para, promo, sanPt}, fatos:[…], texto:{titulo, frase}}
  └─ UI: seta + cartão; contador −1 (só agora a dica é gasta); manda 'dica' ao outro
```

### 2.4 Regras

- **Nada pesado na thread principal.** Ela só troca mensagens curtas.
  - O motor roda num Worker. O analista (chess.js + aberturas) roda em outro, um module worker.
  - São dois Workers irmãos, criados pela página. Não uso Worker dentro de Worker, para não
    depender de suporte do Safari.
  - Montar o mapa de aberturas a partir do TSV levou **2,8 s** no Node (medido, PC com carga).
    Por isso o JSON vem pronto do tool, e o Worker só faz `JSON.parse`.
- **Carga preguiçosa.** Tudo é baixado no 1º toque em "Dica". Para quem nunca toca, o custo é
  zero.
- **Pré-carga quando a partida começa: não no MVP.** A partida começa junto com a montagem do 3D,
  que já gerou tarefas longas de ~2 s (spec Palco, seção 0). Ficam duas opções para o spike medir:
  - (a) Pré-carregar depois do **seu 1º lance**, se `view3d.isWarm()` e não houver animação.
  - (b) Só no toque.
  - **Critério:** só adotar a (a) se a 1ª dica fria passar de 2 s no 4G **e** a pré-carga não
    aumentar o `maxGap` do tick (o painel de diagnóstico já mede isso).
- **Cancelamento.** "O adversário jogar antes" não acontece no xadrez por turnos: a dica só existe
  na sua vez. Os casos reais são estes, e em todos eles a dica é cancelada (`stop` + descarte por
  id) **sem gastar a dica**:
  - você jogou antes de a dica chegar;
  - um `sync`/retomada trocou a posição;
  - a partida terminou (desistência, empate aceito, abandono);
  - você saiu da tela do jogo;
  - a página foi para o fundo (`visibilitychange` hidden).
- **Toque repetido na mesma posição** (mesmos `gid` e `ply`): mostra a mesma dica de novo, sem
  gastar outra.
- **Memória.**
  - `terminate()` do Worker do motor quando a partida termina ou depois de 2 min na página em
    segundo plano. A próxima dica recarrega do cache HTTP (~150 ms, estimativa a partir da carga
    morna medida: 111–123 ms).
  - O analista é leve: pode ficar vivo.
- **APK: nenhuma mudança** (lido em `android/`).
  - A WebView carrega `https://tiagosalviatto.github.io/xadrez/`.
  - `shouldOverrideUrlLoading` só filtra navegação, e não existe `shouldInterceptRequest`.
    Então Worker, `fetch` e WASM do mesmo endereço passam.
  - O que falta confirmar no Poco é só o SIMD na WebView do sistema (seção 6).

### 2.5 Contador e persistência

- **Chave:** `xadrez-dicas` = `{gid, usadas, mostradas: [{ply, lance}]}`, gravada pelo `ns.store`.
- Se o `gid` mudar (partida nova), a chave zera.
- A retomada (F2) mantém o `gid`, então as dicas usadas continuam contadas.
- **Constante:** `DICAS_POR_PARTIDA = 3` em `src/config.js`.

### 2.6 Pontos de encaixe no código atual (só para orientar; nada alterado agora)

- **`ns.match`:**
  - Já expõe `state`, `canPlay()` e os eventos `move`, `sync`, `end` e `resumed`
    (`ui.js` 4376–4383). São esses que disparam o cancelamento.
  - A lista de lances vem de `state.game.moves()` (UCI).
- **`ns.room.send(evento, payload)` e `ns.room.on(evento, fn)`:** o caminho do `vib` (`ui.js`
  252–264) é o modelo exato para a mensagem `dica`.
- **3D:**
  - `board.js` → `createHighlights()` ganha a seta e os dois anéis da dica.
  - `view3d.setHighlights()` aceita um campo novo, `dica: {de, para}`.
  - As malhas novas ficam **dentro** de `createHighlights`, para a pré-compilação da unidade
    `scene` (`view3d.js` ~673–739) já compilar o shader. Assim, a 1ª seta não causa travamento.

---

## 3. Conteúdo da dica

### 3.1 O lance no tabuleiro 3D (âmbar = você)

- **Seta** plana sobre o tabuleiro, de centro a centro da casa, encurtada 0,3 casa em cada ponta.
  - Tamanho: haste de 0,18 casa e ponta de 0,42.
  - Cor `--voce` `#ffb23e`, opacidade 0,9.
  - `depthTest: false`, `renderOrder` 11 (acima dos pontos de destino, que usam 10).
  - **Cavalo:** seta reta, como no Lichess. A seta em "L" fica para o polimento, se o Tiago
    achar confusa.
- **Origem:** anel âmbar (`RingGeometry` 0,40–0,47). **Destino:** disco âmbar a 0,35 + anel.
- **Conflito de cor a resolver:** a casa do último lance hoje é amarela (`0xe8c547`, `board.js`
  linha 384), muito perto do âmbar.
  - Na dica: anéis e seta (forma), nunca casa pintada (preenchimento).
  - Enquanto a dica estiver na tela, baixar a opacidade do último lance de 0,42 para 0,2.
- **Animação:** a seta "cresce" da origem ao destino em 520 ms (`--assenta`) e o anel do destino
  pulsa uma vez.
  - **Movimento reduzido** (`html.rm` / `setReducedMotion`): aparece por opacidade em 200 ms,
    sem pulso.
- **Some** quando você joga qualquer lance, no ✕ do cartão, ou se a posição mudar.
- **No celular do outro:** nada aparece no tabuleiro.

### 3.2 O cartão de texto

- **Posição:**
  - Camada própria, fixa, **fora** do `#g-bottom`. Assim o `gameInsets()` não muda e a câmera
    não se mexe: hoje ele mede `#g-bottom.offsetHeight` (`ui.js` 1999–2005).
  - Fica ancorada em `safe-bottom + 16`, por cima do bloco de baixo.
  - O bloco de baixo some em 180 ms e o cartão entra com 200 ms de atraso ("sai antes de
    entrar", spec Palco 1.5).
- **Conteúdo:**
  - t13 âmbar: "Dica do professor · 1 de 3".
  - t17 giz: o lance por extenso, "Cavalo para f3", com "(Cf3)" em `--sussurro`.
  - t15 `--apoio`: a frase, com no máximo 2 sentenças e ~200 caracteres.
  - ✕ de 44 px.
- **Visual:** fundo `--folha`, raio 16. `aria-live="polite"`.
- **Toque:** o cartão não cobre o tabuleiro e só o ✕ recebe toque.
- **Notação em português:** R rei, D dama, T torre, B bispo, C cavalo. Ex.: `Dxh7#`, `O-O`.
- **O lance por extenso** usa o mesmo gerador de frases do "último lance" do Palco (spec 4.2),
  para os dois falarem igual.
- **Id:** usar `#g-dica`. O `#g-hint` **já existe** e é a dica de gestos.

### 3.3 O analisador de fatos (sobre o chess.js 1.4.0)

**Entrada:**
- a posição antes do lance;
- os 3 lances do MultiPV, com nota (`cp` ou `mate`) e a linha principal (`pv`);
- a cor de quem pediu;
- o número do lance.

**Saída:** uma lista de fatos `{tipo, peso, dados}`. Cada fato é **verificável**. A frase nunca
afirma nada que o código não conferiu.

**Ferramentas do chess.js** (já conferidas no relatório anterior): `moves({verbose})`,
`attackers(casa, cor)`, `isAttacked`, `get`, `inCheck`, `isCheckmate`, `move`/`undo`, `fen`, `load`.
Valores das peças: P=1, C=3, B=3, T=5, D=9, R=∞.

**A regra que mais pesa:** um fato tático só vale se a **linha do motor confirmar**.
- Repetir os primeiros 6 meios-lances da `pv` com o chess.js.
- Ganho de material ≥ 2 nessa linha, ou mate, é o que "liga" o fato ao motivo real do lance.
- Sem confirmação, o fato é rebaixado ou descartado.
- Isso é o que separa "garfo verdadeiro" de "o cavalo ataca duas peças, mas o lance é por outro
  motivo".

| Fato | Como detectar | Confirmação |
|---|---|---|
| `mate` (n) | nota `mate n` com n > 0. Para n = 1, também `isCheckmate()` depois do lance | a própria nota |
| `defende-mate` | antes do lance, troco a vez no FEN (se você não estiver em xeque) e testo se algum lance do adversário dá mate. Depois do lance sugerido, a ameaça some | a ameaça existe antes e some depois |
| `xeque-duplo` | depois do lance, `inCheck()` e o rei atacado por 2 peças suas | — |
| `garfo` | a peça que moveu ataca ≥ 2 peças do adversário, e cada uma é rei, ou vale mais que ela, ou está sem defesa. A casa dela não pode estar pendurada (salvo se for xeque) | a `pv` captura uma das peças atacadas em até 3 lances seus, ou o material ganho é ≥ 2 |
| `cravada` | depois do lance, uma peça de longo alcance sua (B, T, D) vê, na mesma linha, a peça P1 do adversário e, atrás dela, P2 de valor maior (ou o rei). **A cravada tem de ser criada por este lance** (peça que moveu ou linha aberta) | material ganho ≥ 2 na `pv`, ou P1 atacada por mais peças suas do que defendida |
| `espeto` | como a cravada, mas P1 vale mais que P2 ou é o rei em xeque. P1 tem de sair | a `pv` captura P2 |
| `ataque-descoberto` | compara os ataques das suas peças de longo alcance antes e depois. Uma peça que **não** moveu passa a atacar o rei ou uma peça de valor ≥ 3 | xeque descoberto, ou material ganho na `pv` |
| `peca-pendurada` | o lance captura uma peça sem defesa, ou de valor maior que a que captura | material ganho ≥ 2 na `pv` |
| `salva-peca` | antes do lance, uma peça sua (≥ 3) estava atacada e mal defendida. Depois, não está mais | — |
| `promocao` | lance com `promotion`, ou peão passado indo à 6ª/7ª fileira | — |
| `troca-favoravel` | captura em que o valor tomado ≥ o valor de quem toma, e a nota não cai | nota ≥ a nota antes |
| `abertura` | EPD depois do lance está no livro → nome. Se não está, mas a posição de antes estava → "saiu do livro" (só na 1ª vez) | — |
| `roque` | o lance é roque | — |
| `desenvolvimento` | até o lance 10, cavalo ou bispo saindo da casa inicial pela 1ª vez | — |
| `centro` | até o lance 10, peão para d4/e4/d5/e5, ou lance que aumenta em ≥ 2 os seus ataques nessas casas | — |
| `coluna-aberta` | torre ou dama indo para uma coluna sem peões (aberta) ou sem peões seus (semiaberta) | — |
| `rei-ativo` | final (cada lado com ≤ 13 pontos fora os peões) e o rei se aproximando do centro ou de um peão passado | — |
| `unico-lance` | (só no SF) nota do 1º − nota do 2º ≥ 150 cp, ou mate contra "não mate" | MultiPV |
| `alternativas` | (só no SF) nota do 1º − nota do 2º ≤ 30 cp | MultiPV |

**Chave do livro de aberturas:** o EPD é normalizado pela **mesma função** no tool e no analista
(posição, vez, roque e en passant só se a captura for legal, como no `dist/` do Lichess). Assim
não importa como o chess.js preenche o campo de en passant.

### 3.4 Ordem de prioridade quando vários fatos valem

O texto é **1 frase principal** (o fato de maior prioridade) **+ no máximo 1 complemento**.

| Prioridade | Fato principal |
|---|---|
| 1 | `mate` |
| 2 | `defende-mate` |
| 3 | `xeque-duplo` |
| 4 | `garfo`, `espeto`, `ataque-descoberto`, `cravada`, nesta ordem, **só se confirmados** |
| 5 | `peca-pendurada` |
| 6 | `salva-peca` |
| 7 | `promocao` |
| 8 | `troca-favoravel` |
| 9 | `roque` (no meio-jogo, ou com colunas abrindo) |
| 10 | `abertura` + `desenvolvimento`/`centro` (até o lance 10) |
| 11 | `coluna-aberta`, `rei-ativo` |
| 12 | genérico (lance tranquilo), com a peça e a casa |

**Complemento**, nesta ordem, se couber em ~200 caracteres:
1. `unico-lance`;
2. `abertura` (quando a principal não for ela);
3. `alternativas`.

Nunca juntar duas táticas no mesmo texto: uma ideia por dica.

### 3.5 Catálogo de frases (exemplos reais, com variação)

**Regras do catálogo:**
- **Placeholders:** `{lance}` (SAN em português), `{peca}`, `{o_peca}` ("o cavalo" / "a
  torre"), `{seu_peca}` ("seu cavalo" / "sua torre"), `{casa}`, `{alvo1}`, `{alvo2}`,
  `{abertura}`, `{lance2}`.
- **Gênero:**
  - Peão, cavalo, bispo e rei são masculinos. Torre e dama são femininas. O artigo vem do
    tipo da peça, nunca escrito à mão.
  - **Nome de jogador nunca vira "do/da {nome}"**, porque o gênero do nome é desconhecido. Usar
    "do adversário" ou "das pretas/brancas".
- **Variação:**
  - 3 ou mais frases por fato, sorteadas com semente = hash do FEN. A mesma posição dá sempre a
    mesma frase.
  - Também se evita repetir a última frase usada naquela partida.

A seguir, frases já preenchidas como apareceriam no jogo (35 exemplos).

**Mate**
1. "Xeque-mate! Dh7 e o rei não tem para onde fugir."
2. "Este lance dá mate: Th8#. Procure sempre os xeques primeiro."
3. "Há um mate em 2 começando com Dxh7+. Depois do xeque, o rei fica preso atrás dos próprios peões."
4. "Existe um mate forçado em 3. O primeiro passo é Cg5: ameace antes de dar xeque."

**Defender**
5. "Cuidado: o adversário ameaça mate em g2. Bf1 fecha essa porta."
6. "Antes de atacar, defenda: as pretas ameaçam Dxh2#. Cf3 cobre a casa h2."
7. "Seu cavalo em f3 está atacado e sem defesa. Cd4 tira ele do perigo e ainda vai para o centro."
8. "Sua torre em a1 pode ser tomada. Td1 salva a torre e ocupa a coluna aberta."

**Táticas**
9. "Garfo! Cc7+ ataca o rei e a torre ao mesmo tempo. O rei tem de sair, e a torre cai."
10. "Com Cd5, o cavalo ataca a dama e o bispo de uma vez. Não dá para salvar os dois."
11. "e5 ataca o cavalo e o bispo com um simples peão: garfo de peão, a arma mais barata do xadrez."
12. "Bb5 crava o cavalo de c6: se ele sair, o rei fica em xeque. Peça cravada é peça que não se mexe."
13. "Bg5 prende o cavalo na frente da dama. Se o cavalo sair da linha, a dama cai."
14. "Espeto: Te8+ obriga o rei a sair, e a dama que estava atrás dele fica sem proteção."
15. "Ao sair do caminho, o cavalo abre a linha do bispo, que agora ataca a dama. Lance duplo: Cxe5."
16. "Xeque descoberto! O bispo sai e a torre dá xeque. Enquanto o rei foge, o bispo toma o que quiser."
17. "Xeque duplo: duas peças dão xeque ao mesmo tempo. A única saída é mover o rei."

**Material**
18. "O bispo em g4 ficou sem defesa. Pode tomar de graça: Cxg4."
19. "Peça grátis: ninguém protege a torre em a8. Bxa8 ganha uma torre inteira."
20. "Txe7 troca a torre pela dama. Dama vale 9, torre vale 5: troca a seu favor."
21. "Com uma peça a mais, trocar peças deixa a vitória mais fácil. Bxc6 troca e simplifica."

**Peões e promoção**
22. "O peão chega ao fim do tabuleiro: e8=D vira uma dama nova."
23. "Seu peão de c6 está livre, sem peões adversários na frente. c7 deixa ele a um passo de virar dama."

**Abertura e princípios**
24. "Vocês estão na Defesa Siciliana. Cf3 é o lance mais jogado aqui: desenvolve o cavalo e vigia d4."
25. "Isto é a Abertura Italiana. Bc4 mira o ponto f7, o mais fraco das pretas no começo da partida."
26. "Desenvolva antes de atacar: Cc3 põe mais uma peça em jogo e vigia o centro."
27. "d4 ocupa o centro. Quem controla o centro tem mais espaço para as peças."
28. "Roque pequeno: o rei vai para um canto protegido e a torre entra no jogo. Dois ganhos num lance só."
29. "O rei ainda está no meio e as colunas estão abrindo. Rocar agora (O-O) é o mais seguro."
30. "Aqui a partida sai do livro de aberturas (Gambito da Dama Recusado). Daqui em diante, siga os princípios: peças para fora, rei seguro."

**Meio-jogo e final**
31. "A coluna e está aberta, sem peões. Te1 põe a torre onde ela vale mais."
32. "No final, o rei vira peça de ataque. Re3 aproxima o rei dos peões."

**Complementos**
33. "Atenção: este é praticamente o único lance bom. Os outros perdem material."
34. "Há outras boas opções, como Be2 ou h3, mas Cf3 é a mais precisa."

**Genérico (sem fato forte)**
35. "Lance tranquilo, que melhora a posição do bispo. Não há tática imediata: veja quais peças ainda não estão jogando."

**Nomes de abertura:**
- O livro tem 3.865 linhas, de **149 famílias** e 1.428 combinações família + variante (medido).
- Traduzir à mão as **149 famílias** (≈ 0,5 dia). Exemplos: "Sicilian Defense" → "Defesa
  Siciliana", "Queen's Gambit Declined" → "Gambito da Dama Recusado".
- Nas variantes, um dicionário de palavras: Variation → Variante, Attack → Ataque, Gambit →
  Gambito, Accepted → Aceito, Declined → Recusado, Defense → Defesa. O que não for traduzido
  fica no nome original.

---

## 4. UX no Palco

### 4.1 Onde fica o botão

- **No HUD, não na folha ⋯.** Uma ação limitada a 3 usos e ligada à vez precisa estar à mão.
  Escondida no ⋯ ela vira esquecida.
- **Lugar:** um `.chip` de 44 px no bloco de baixo, alinhado à direita, na linha do `#g-turn-text`
  ("sua vez" à esquerda, chip à direita).
- **Desenho:** ícone de lâmpada em SVG (`i-lampada`, novo no sprite; a fonte não tem os glifos)
  + "Dica" + o número restante numa pílula âmbar: **"Dica · 3"**.
- **Na folha ⋯:** só uma linha informativa, "Dicas do professor: 2 de 3 restantes". No
  polimento, uma chave "Mostrar botão de dica" nos AJUSTES, para quem não quer a tentação.

### 4.2 Estados

| Estado | Quando | Desenho e texto |
|---|---|---|
| pronta | sua vez, dicas > 0, `canPlay()` | chip normal, "Dica · 3" (número em âmbar) |
| não é sua vez | vez do outro, ou "enviando…" | chip apagado (`--sussurro`, sem sombra). Toque → toast "A dica só vale na sua vez" |
| abrindo o professor | 1º toque, motor ainda baixando (> 400 ms) | chip com "abrindo…". O cartão não abre ainda |
| pensando… | busca rodando | chip com "pensando…" e três pontos que respiram. Sem animação no movimento reduzido |
| mostrando | dica chegou | seta + cartão. O chip passa a "Dica · 2". Novo toque na mesma posição reabre o cartão, sem gastar |
| sem dicas | usadas = 3 | chip apagado "Sem dicas". Toque → toast "As 3 dicas desta partida acabaram" |
| motor falhou | erro de carga, sem SIMD (sem plano B), vigia estourou | toast "O professor não respondeu. A dica não foi gasta." O chip volta a "pronta". Depois de 2 falhas seguidas: "Professor indisponível neste celular" e o chip fica apagado até a próxima partida |
| fim de partida | `g-ended` | chip escondido. O cartão some |
| folha ⋯ / promoção / oferta abertas | — | cartão escondido. A seta fica |

### 4.3 Movimento reduzido

- A seta e o cartão aparecem por opacidade em 200 ms. Sem crescimento da seta, sem pulso, sem
  pontos respirando.
- Tudo via `html.rm` e `view3d.setReducedMotion`, como manda o Palco.

### 4.4 Justiça no PvP

**Recomendação de padrão:**
- Cada jogador tem 3 dicas por partida.
- **O outro é avisado sempre** com um toast gelo: "Tiago usou uma dica · 1 de 3".
- Uma marca fixa e discreta fica no HUD dele, ao lado da cor: t13 "pretas · 1 dica".
- **Motivo:** dica escondida em jogo entre duas pessoas vira desconfiança. Dica avisada vira
  parte do jogo, como um "pedir ajuda" combinado.

**Precisa de mensagem nova?** Sim, mas **não de PROTO novo** (lido em `src/net.js` 362–376 e
`src/room.js` 465–469):
- O `net.js` só entrega o evento se `handlers[ev]` existir. **Evento sem ouvinte é descartado
  sem erro**, depois do filtro "só a página do parceiro".
- O `vib` já usa exatamente esse caminho: `ns.room.send('vib', …)`, ouvido por `ns.room.on`.
- **Mensagem:** `ns.room.send('dica', { gid, n })`. Um cliente antigo, sem o ouvinte, ignora.
- **Efeitos colaterais:**
  - A mensagem conta como "o parceiro está vivo" (`stats.lastPeerAt`), o que é inofensivo.
  - Se ela se perder na rede, o aviso não aparece. É cortesia, não regra: não vale reenvio nem
    confirmação.
- O PROTO continua 4. A mensagem passa a fazer parte do PROTO 4 como opcional: documentar no
  comentário de `config.js`.

**Alternativa sem mensagem nova:**
- O aviso fica só local: o próprio contador e, no FIM, uma linha "você usou 2 dicas".
- O outro não fica sabendo.
- É mais simples, mas **não recomendo**: tira a transparência, que é o motivo do aviso.

**Para depois:** um acordo no lobby, "Dicas: ligadas/desligadas", combinado pelos dois.
- Isso exige um campo novo no `lobby` (`{set, ld, dc}`).
- Também passa sem PROTO novo, **se** o leitor do lobby ignorar campos extras (a conferir no
  `room.js` antes de fazer).

---

## 5. Validação

### 5.1 Bancada do detector de táticas (antes de ligar qualquer detector)

- **Dados:** banco de puzzles do Lichess (CC0).
  - Na amostra que já baixei (82.731 puzzles), os que têm rating < 2200 incluem (medido): fork
    9.859, pin 4.205, skewer 1.678, hangingPiece 2.712, discoveredAttack 3.812, mateIn1 12.325,
    mateIn2 11.012, promotion 1.720 e doubleCheck 392.
  - Sobra material para testar.
- **Montagem:** por detector, 150 puzzles **com** o tema + 300 **sem** ele (outros temas + as 30
  posições calmas da bancada do motor).
  - Faixa de 800 a 2200, semente fixa.
  - Arquivo `dev/professor-puzzles.json` com ~1.000 posições (CC0).
- **Entrada:** a posição do puzzle, o 1º lance da solução como "lance do motor" e o resto da
  solução como `pv`.
  - Numa 2ª rodada, usar a `pv` real do SF (`nodes 250000`) para testar a confirmação de verdade.
- **Métrica:**
  - **precisão** = acusou o tema e o puzzle tem o tema ÷ total de acusações;
  - a cobertura também é anotada, sem meta.
- **Meta:** precisão **≥ 80%** por detector. Abaixo disso, o detector fica desligado por
  configuração e o texto cai no fato seguinte da prioridade.
- **Correção manual:** as tags do Lichess não são completas (um puzzle de "pin" pode ter um garfo
  sem tag). Por isso, revisar à mão 20 "falsos positivos" por detector e publicar as duas
  precisões: a bruta e a corrigida.
- **Onde roda:** no Node, porque o `analista-core.js` é ES module puro. Comando:
  `node tools/bancada-professor.mjs`. Não precisa de navegador.

### 5.2 Testes automáticos novos (`dev/professor-test.html` + `.js`, rodam no navegador e no Node, como o `match-test`)

1. **Fatos:** 40 posições escritas à mão, uma por fato ou frase, com o fato e os campos esperados.
2. **Frases:** cada frase renderizada com cada tipo de peça. Conferir:
   - nenhum `{` sobrando;
   - no máximo 200 caracteres;
   - artigos certos ("a torre", "o cavalo");
   - SAN em português (`Nf3` → `Cf3`, `Qxh7#` → `Dxh7#`);
   - a mesma posição gera a mesma frase.
3. **Leitor UCI:** transcrições gravadas do SF e do Lozza (dos logs da bancada). Cobrir:
   - `multipv` fora de ordem;
   - `lowerbound`/`upperbound`;
   - `mate -n`;
   - `bestmove (none)` em posição de mate.
4. **Fila e corrida:** motor falso (stub de Worker com atraso controlado). Conferir:
   - o `bestmove` velho é descartado (o bug real da bancada);
   - o cancelamento no lance próprio funciona;
   - a vigia aos 2,5 s e aos 4 s funciona;
   - a falha não gasta dica.
5. **Contador:** persistência por `gid`, retomada, partida nova zerando e recarga no meio.
6. **Mensagem `dica`:** no `match-test`, um cliente sem ouvinte recebe `dica` no meio da partida
   e a partida segue. Os 37 cenários atuais continuam passando.
7. **Regressão do motor:** as 30 calmas + 60 difíceis da bancada no Chrome headless (reusar
   `bench3.html`). A dica nunca pode perder ≥ 300 cp.

### 5.3 Roteiro no celular (Poco com o APK e iPhone com Safari)

Antes de tudo: o iPhone tem iOS ≥ 16.4? `WebAssembly.validate` do SIMD passa nos dois?

| Medida | Como | Passa se |
|---|---|---|
| 1ª dica fria | partida real, cache limpo, no 4G e no Wi-Fi | ≤ 3 s no 4G, ≤ 2 s no Wi-Fi |
| Dica morna | 10 dicas em posições diferentes (`?dev` sem limite de 3) | mediana ≤ 1,5 s |
| Nós/s reais | log do `info … nps` | anotar: decide se 250 mil nós servem ou se é preciso baixar |
| Atraso do tick | `maxGap` do painel de diagnóstico durante as 10 dicas | ≤ 100 ms acima da linha de base sem dica |
| Convite NFC | anfitrião na SALA com o professor aquecido | o convite não cai (expira em 3 s) |
| Memória (iPhone) | 20 dicas com o 3D montado, + Web Inspector | a aba não recarrega |
| Calor | 10 min de partida, 3 dicas de cada lado | sem aquecimento perceptível (subjetivo; só 6 buscas de ~1 s) |
| Visual | seta visível nas 3 visões de câmera, com e sem movimento reduzido | o Tiago aprova |

### 5.4 O Tiago dá nota a 10 dicas

- **Posições:** 10, tiradas das partidas reais de vocês (o histórico guarda os lances): 3 de
  abertura, 4 de meio-jogo com tática e 3 de meio-jogo calmo ou final.
- **Para cada uma:** a seta, a frase e três notas de 1 a 5 ("está certa?", "entendi?",
  "aprendi algo?").
- **Passa se:** média ≥ 4 e **nenhuma** "certa" ≤ 2.
- Frase com nota ≤ 2 é reescrita antes do lançamento.
- Isso testa direto o ponto de menor confiança (seção 9).

---

## 6. Fases, estimativas e cortes

| Fase | Entrega | Dias (estimativa) |
|---|---|---|
| **P0. Spike** | **Motor no aparelho:** página em `spikes/professor/` (cópia da `bench3.html`) publicada no Pages. Mede SIMD, carga fria, nós/s, memória, tick e NFC no Poco e no iPhone. Decide `nodes` e se a pré-carga vale. **Detector:** protótipo de 3 detectores (garfo, peça pendurada, cravada) na bancada de 5.1 | 2 |
| **P1. MVP de 3 dicas** | `ns.professor` (Worker, fila, vigia, cancelamento, contador): 1 dia. Analista com mate, material pela `pv`, peça pendurada, garfo, cravada, salva-peça, promoção, roque, desenvolvimento, centro e abertura: 1,5 dia. `prep-aberturas` + 149 traduções: 0,5 dia. Catálogo de ~40 frases: 0,5 dia. Chip, cartão, estados e seta 3D: 1–1,5 dia. Testes 5.2: 0,5–1 dia | 4–5 |
| **P2. Polimento** | Espeto, ataque descoberto, xeque duplo, defende-mate, coluna aberta, rei ativo. Mensagem `dica` + marca no HUD do outro. Seta em L (se pedida). Chave nos AJUSTES. Reescrita das frases pela nota do Tiago (5.4). Roteiro 5.3 completo | 2–3 |
| **Total** | | **8–10** |

**Cortes possíveis, do mais barato de cortar ao mais caro:**
1. **Plano B Lozza: fora do MVP.** Os dois aparelhos-alvo devem ter SIMD. O código UCI é o mesmo,
   então pôr o Lozza depois custa ~0,5 dia. Só entra se o spike falhar.
2. **Pré-carga.** Fica só o toque.
3. **Seta animada e seta em L.** Ficam a seta parada e os anéis.
4. **Mensagem `dica`.** Fica o aviso local (4.4, alternativa).
5. **Táticas da P2.** O texto cai em "material" ou no genérico.
6. **Traduções.** Traduzir só as ~40 famílias mais comuns; o resto fica com o nome original.

**Riscos:**

| Risco | Chance (estimativa) | Mitigação |
|---|---|---|
| A frase explica um fato verdadeiro, mas não o motivo do lance | média | confirmação pela `pv` (3.3), nota do Tiago (5.4), genérico honesto em vez de tática duvidosa |
| Detector abaixo de 80% de precisão | média em cravada e espeto, baixa em garfo e peça pendurada | desligar por configuração (5.1) |
| iPhone recarrega a aba por memória (3D + ~65 MB do SF) | baixa | `terminate()` no fim da partida, `Hash 8`, cópia com memória inicial de 32 MB, Lozza |
| Frases repetitivas depois de algumas partidas | média | ≥ 3 variantes por fato, sem repetir a última, revisão depois de 2 semanas de uso |
| Seta âmbar confundida com o último lance (amarelo) | média | forma em vez de preenchimento + baixar o último lance durante a dica (3.1) |
| 1º toque lento no 4G (1,2 MB) | baixa | "abrindo…" no chip. Pré-carga se o spike mandar |
| Shader da seta compilando na 1ª vez (tarefa longa) | baixa | malhas dentro de `createHighlights`, pré-compiladas pela unidade `scene` |
| Cache: `.wasm` velho com `.js` novo | baixa | pasta com a versão no nome, nunca sobrescrita (2.2) |

### PvE com o Oscar (fase futura, 1 parágrafo; plano próprio depois)

O professor tem nome: **Oscar**. No PvE ele é o oponente e o professor ao mesmo tempo: em vez de
convidar alguém, você joga contra o Oscar, e ele comenta aberturas, lances e erros em texto na tela
(as mesmas frases do Degrau B). O mesmo Worker serve para isso.
- **Atenção:** os itens abaixo mostram por que o Skill Level sozinho não basta para iniciante.
  O plano próprio do PvE precisa medir força **em partidas** (Oscar contra Oscar, níveis vizinhos),
  não em puzzles, porque os puzzles batem no teto a partir do Skill 10.
- **Níveis intermediários:** usar o próprio enfraquecimento do SF. Na bancada (por nós):
  - Skill Level 0 acerta 61% dos puzzles 800–2200; Skill 5 acerta 92%;
  - Skill 10 a 20 não se distinguem (100%);
  - UCI_Elo 1600 acerta 79% e UCI_Elo 2000 acerta 82%.
- **Iniciante:** o UCI_Elo não desce abaixo de 1320 e, mesmo nele, erra **de um jeito pouco
  humano**. Acerta 50% dos puzzles de 2000–2200 e quase nunca entrega peça em posição calma.
  Para iniciante, então, o enfraquecimento é nosso:
  - sortear entre os 3 lances do MultiPV, com chance controlada de pegar o pior;
  - de vez em quando, escolher um lance "de iniciante" que os detectores do analista
    reconhecem (deixar peça pendurada, não ver mate em 2).
- **Bônus:** os fatos do analista já explicam o erro do professor e o do aluno. O PvE reaproveita
  quase todo o Degrau B.

---

## 7. O que não verifiquei

- **Nenhum aparelho real.** Tudo foi medido em Chrome headless no Windows. Os tempos do Poco e
  do iPhone são estimativa ("4x mais lento").
- **O analisador de fatos não existe ainda.** A meta de 80% é meta, não resultado. Nenhum
  detector foi prototipado.
- **Module worker no Safari:** o MDN diz que existe (Safari 15+), mas não testei com o nosso
  `import()` de `?v=`.
- **O truque do `#` com o caminho do `.wasm`** foi lido no código minificado, não executado.
  Com a pasta versionada ele não é necessário.
- **"Evento sem ouvinte é ignorado"** foi lido no `net.js`, não rodado num teste. O teste 5.2.6
  cobre isso.
- **Se o leitor do `lobby` ignora campos extras** (só importa para o "acordo de dicas" futuro).
- **O arquivo LICENSE do `chess-openings`** veio como "404" no download. A dedicação CC0 está no
  README do repositório (conferido).
- **O tempo de `JSON.parse` dos 464 KB de aberturas no celular** (estimativa: dezenas de ms, no
  Worker).
- **A WebView do Poco com SIMD:** é provável (Chromium recente), mas não verificado.
- **Calor e bateria.**

---

## 8. Ordem de execução resumida

1. Palco termina e é publicado (nada deste plano antes disso).
2. P0, spike (2 dias). Decide `nodes`, pré-carga e plano B, e mostra se os 3 detectores passam
   de 80%.
3. P1, MVP (4 a 5 dias). Publicar com `?v=` novo. Rodar 5.3 e 5.4.
4. P2, polimento (2 a 3 dias), guiado pelas notas do Tiago.
5. PvE: outro plano, depois.

---

## 9. Ponto de menor confiança

**Que o texto pronto explique o motivo real do lance, e não só um fato verdadeiro ao lado dele.**
- A precisão contra as tags do Lichess (5.1) mede se o detector **acha** um garfo. Ela não mede se
  o garfo é **a razão** de o motor ter escolhido aquele lance.
- Um lance de abertura que por acaso ataca duas peças pode virar "Garfo!" e ensinar errado.
- A confirmação pela linha do motor (ganho de material na `pv`) reduz esse risco, mas não o
  elimina, sobretudo nas posições calmas, onde o motivo é posicional e o melhor que temos é o
  genérico.
- Não há número sobre isso ainda. O teste que decide é a nota do Tiago às 10 dicas (5.4). Se a
  média de "aprendi algo?" ficar abaixo de 4, o caminho é diminuir as afirmações (mais genérico e
  honesto), não aumentar os detectores.

---

## 10. Fontes

**Pesquisas anteriores (nossas)**
- Relatório de pesquisa: `docs/pesquisa-professor.md`.
- Levantamento e bancada (fora do repo):
  `C:\Users\tiago.salviatto\AppData\Local\Temp\claude\s\268098502741\scratchpad\professor\levantamento.md`
  e `…\professor\bancada.md`.
- Dados crus: `…\professor\bench\results\` (`adv.jsonl`, `combo_adv.jsonl`, `mem_adv.jsonl`,
  `resumo.json`).
- Medida das aberturas: `…\professor\bench\plano_aberturas.mjs` → `results\plano_aberturas.out`.

**Motor**
- Stockfish.js (nmrugg): https://github.com/nmrugg/stockfish.js ; README 19.0.2 (variantes,
  "lite single" sem configuração especial, iOS 16+): https://unpkg.com/stockfish@19.0.2/README.md ;
  npm: https://www.npmjs.com/package/stockfish
- Arquivos usados: https://unpkg.com/stockfish@19.0.2/bin/stockfish-19-lite-single.js e
  https://unpkg.com/stockfish@19.0.2/bin/stockfish-19-lite-single.wasm
- Stockfish FAQ (Skill Level, UCI_Elo): https://official-stockfish.github.io/docs/stockfish-wiki/Stockfish-FAQ.html
- Protocolo UCI (`go nodes`, `movetime`, `MultiPV`, `stop`): https://backscattering.de/chess/uci/
- Lozza (plano B): https://github.com/op12no2/lozza ; release 11.0: https://github.com/op12no2/lozza/releases
- WASM SIMD no Safari 16.4: https://webkit.org/blog/13966/webkit-features-in-safari-16-4/
- Detecção de SIMD (bytes do teste): https://github.com/GoogleChromeLabs/wasm-feature-detect

**Conhecimento e gabarito**
- Livro de aberturas CC0 (colunas, EPD do `dist/`, dedicação CC0 no README): https://github.com/lichess-org/chess-openings
- Banco de puzzles CC0 com temas: https://database.lichess.org/#puzzles ; o que cada tema quer
  dizer: https://lichess.org/training/themes
- chess.js 1.4.0 (`attackers`, `isAttacked`, `moves({verbose})`): https://github.com/jhlywa/chess.js

**Navegador**
- Web Worker e `type: 'module'`: https://developer.mozilla.org/en-US/docs/Web/API/Worker/Worker
- `prefers-reduced-motion`: https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion

**Código do jogo (pontos de encaixe, lidos)**
- `src/net.js` 362–376 (descarte de evento sem ouvinte); `src/room.js` 461–469 e 478–485
  (`send`/`on`); `src/ui.js` 249–265 (`vib`), 1999–2005 (`gameInsets`), 4376–4383 (eventos da
  partida); `src/view/board.js` 375–440 (`createHighlights`); `src/view/view3d.js` 168, 270–279,
  2290–2293 (`setHighlights`); `android/src/com/tiagosalviatto/xadrez/MainActivity.java` 51, 151, 321.
- Linguagem visual: `docs/design/spec-palco.md` (1.1 cores, 1.5 movimento, 4.1 HUD, 4.2 último
  lance, 4.4 folha ⋯) e `docs/design/direcao-palco.html`.
