# Pesquisa: o "professor" de xadrez (dicas no PvP e partida contra o professor)

Levantamento feito em 13/12/2026. Nada foi implementado; nenhum outro arquivo do repo foi alterado.
Números marcados como **(estimativa)** são contas minhas, e o texto diz de onde saíram. Os demais vêm das fontes da seção 6.
Tamanhos de arquivo marcados como **(medido)** foram baixados e medidos por mim neste dia.

---

## 1. Resumo em 10 linhas

1. **A verdade incômoda:** nenhuma solução pronta "pensa como um mestre e explica com a bibliografia clássica". Quem joga bem é a engine. As explicações existem em dois tipos: **regras escritas à mão**, que são corretas mas repetitivas, e **LLM**, que tem frases boas mas às vezes inventa coisas. O Chess.com cobra assinatura pelas explicações e não publica como as gera.
2. Dá para fazer um professor **bom para iniciante e intermediário**. Ele seria forte em táticas, aberturas e princípios, e genérico em estratégia de meio-jogo.
3. **Motor recomendado: Lozza 11.** Um arquivo JS de 668 KB (296 KB com gzip, medido), sem WASM, feito para rodar em Web Worker, com força estimada pelo autor em cerca de 3250 Elo. A licença é permissiva ("use como quiser, com ou sem atribuição").
4. **Stockfish lite single-thread funciona** (1,87 MB, medido, e não precisa de SharedArrayBuffer), mas é **GPL-3**. Isso contraria a linha que já seguimos ao recusar o chessground.
5. Os cabeçalhos COOP/COEP do GitHub Pages **não são problema** se usarmos motor single-thread. Os motores multi-thread estão fora.
6. **Conhecimento sem LLM:** o livro de aberturas `lichess-org/chess-openings` é CC0 (3.865 linhas, 54 KB com gzip, medido). O chess.js 1.4.0 que já usamos tem `attackers()` e `isAttacked()`, que bastam para detectar peça pendurada, garfo e cravada.
7. **LLM só como narrador, e é opcional:** a engine decide e o LLM só reescreve fatos que já verificamos. Precisa de um proxy (Supabase Edge Function, que tem 500 mil chamadas/mês no Free). O custo estimado é de **US$ 0,0003 por dica com Claude Haiku 5.5** (estimativa), menos de US$ 1/mês para nós dois.
8. **LLM dentro do celular não é viável:** o menor modelo útil baixa de 280 a 530 MB, ou seja, 100 a 175 vezes o nosso orçamento de 3 MB.
9. **APIs remotas ajudam pouco:** o cloud eval do Lichess é grátis, sem login e com CORS aberto, mas cobre quase só aberturas. O explorador de aberturas do Lichess agora **exige login**. O Chess.com não tem API de análise.
10. **Recomendação:** começar pelo Degrau B (Lozza em Worker, aberturas CC0 e detector de táticas por regras, custo zero). Antes, fazer um spike de 1 dia que mede tempo e calor no Poco e no iPhone e a taxa de acerto do detector em puzzles CC0 do Lichess. Deixar o LLM (Degrau C) para depois, decidido por comparação lado a lado.

---

## 2. O que existe hoje e o que dá para reaproveitar

### 2.1 Apps e plataformas (o que aprender com eles)

| Produto | O que faz | API ou reuso? | O que aprender |
|---|---|---|---|
| **Chess.com, Game Review e Coach** | Revisão lance a lance com "coach" virtual. O botão "Explain" dá explicações mais profundas da linha. As explicações ilimitadas são do plano Diamond. | **Não.** A API pública (PubAPI) é só leitura de dados publicados e não tem análise. O método das explicações não é público; não achei fonte oficial dizendo se usam LLM. | Classificar o lance (ótimo / imprecisão / erro / capivarada) e dar uma frase curta por lance. Usuários reclamam quando a explicação some ou fica vazia. |
| **Dr. Wolf (Chess.com)** | O produto mais parecido com o nosso PvE: "ensina enquanto você joga", comentando lances bons e ruins, seus e dele, e o porquê. 3 partidas grátis, depois assinatura. | Não. | O formato "comentar durante a partida" já existe e é vendido. Uma crítica de usuário: a ideia de "lance forte" dele é "míope" (horizonte curto). |
| **Lichess** (análise, Learn, Practice, bots) | Análise com Stockfish, lições interativas, cloud eval e bots via API. | **Parcial.** Cloud eval: grátis, sem autenticação, CORS `*`. Explorador de aberturas: **agora exige login** (OAuth). Bots: só jogam *dentro do Lichess*. O código (lila) é AGPL-3. A base de dados (puzzles, avaliações) é **CC0**. | Usar o cloud eval como bônus opcional em aberturas. Usar os **puzzles CC0 com temas** (garfo, cravada, peça pendurada…) como **gabarito para testar** o nosso detector. |
| **ChessKid / Chessable** | ChessKid é a versão infantil do Chess.com. O Chessable faz cursos baseados em livros, com repetição espaçada. | Não encontrei API pública de nenhum dos dois. | Didática: pouca coisa por vez, linguagem para criança e reforço. |
| **DecodeChess** | Junta Stockfish NNUE e explicações em linguagem natural do "porquê" do lance. | Não (produto fechado). | É a prova de que "engine + camada explicativa" é o caminho do mercado. Um usuário do Lichess diz que ainda tem "muitos problemas, especialmente para iniciantes". |
| **Aimchess** | Analisa suas partidas e monta lições e um plano semanal (gestão de tempo etc.). | Não. | Tela "seus pontos fracos" ao fim de várias partidas (ideia para o futuro). |
| **Noctie** | Adversário "humano" que se adapta ao seu nível e joga as respostas humanas mais comuns na abertura. | Não. | Um adversário que erra como humano ensina mais que uma engine enfraquecida ao acaso. As alegações de qualidade são de marketing; não achei teste independente. |

### 2.2 Bibliotecas e dados reaproveitáveis

| Item | Licença | Tamanho | Uso para nós |
|---|---|---|---|
| **Lozza 11.0** (op12no2/lozza) | Nota do autor no arquivo LICENCE: "use Lozza as you like, with or without attribution" (permissiva, mas **não é** uma licença padrão como MIT) | `lozza11.0.js` com 668.003 bytes, ou 296 KB com gzip (medido) | Motor UCI em JS puro, sem WASM, rodando em Web Worker. Rede neural embutida. Força estimada pelo autor em cerca de 3250 Elo em tempo longo. Tem `MultiPV`, `go nodes`, `go movetime` e `go depth`. **Não tem** "Skill Level" nem "UCI_Elo": o enfraquecimento é nosso (ver 4.2). |
| **Stockfish.js 19 lite single** (nmrugg) | **GPL-3** (motor); o código fora do motor é MIT | 28 KB de JS + 1.845.971 bytes de WASM (medido), ou 1,2 MB com gzip | Muito mais forte. Não precisa de COOP/COEP. Funciona em iOS 16+ e Android pelo README. Tem `UCI_Elo` (mínimo 1320, segundo fórum e lista de opções) e "Skill Level" (0 a 20). |
| **js-chess-engine 2.4.6** | MIT | Cerca de 400 KB descompactado, com mapas de depuração (medido) | Minimax simples com níveis 1 a 5. Serve como adversário "bem fraco", mas é ruim para análise. |
| **lichess-org/chess-openings** | **CC0** (domínio público) | 3.865 aberturas, 395 KB brutos e 54 KB com gzip (medido); colunas `eco, name, pgn` | Dar nome à abertura ("Defesa Siciliana: Variante Najdorf") e dizer quando o aluno "saiu da teoria". Os nomes estão em inglês: traduzir as ~100 mais comuns à mão. |
| **chess.js 1.4.0** (já no repo) | BSD-2 | já carregado | Tem `attackers()`, `isAttacked()`, `moves({verbose})` e `findPiece()` (conferido em `vendor/chess-1.4.0.js`). Basta para detectar táticas simples. |
| **Base de puzzles do Lichess** | **CC0** | 6.217.718 puzzles com temas | Gabarito para medir o detector de táticas e, no futuro, exercícios do professor. |
| **Lichess cloud eval** (`/api/cloud-eval`) | Serviço grátis. Na especificação, sem autenticação e com `Access-Control-Allow-Origin: *` | 0 MB no app | Cerca de 320 milhões de posições, mais comuns em aberturas. Posição rara devolve 404. Regra: "uma requisição por vez"; se vier 429, esperar 1 minuto. |
| **Maia-2** (CSSLab) | MIT, inclusive os pesos | ONNX "menos de 100 MB" (fonte de terceiros) | Adversário com jeito humano por faixa de Elo. É pesado demais para agora. Maia-1 é GPL e precisa do lc0; Maia-3 é **AGPL**. |

### 2.3 O padrão que a pesquisa acadêmica valida

- **"Engine decide, LLM explica"** tem respaldo: o artigo CCC (NAACL 2025) dá ao LLM os "conceitos" extraídos de um modelo especialista e obtém comentários avaliados como precisos e fluentes por humanos.
- **Mas a explicação do LLM nem sempre reflete o motivo real.** Um trabalho de 2026 mostra que um LLM produz explicações fluentes que podem não corresponder ao que decidiu a jogada. O SPIN-Bench mostra que, quanto mais complexo o jogo, mais lances ilegais os LLMs geram. Por isso o LLM **nunca** escolhe nem cita lances que a engine não validou.

---

## 3. O que NÃO funcionaria para nós e por quê

| Opção | Por que não |
|---|---|
| **Stockfish multi-thread (lite ou full)** | Exige `SharedArrayBuffer`, que exige os cabeçalhos COOP/COEP. O GitHub Pages não deixa configurar cabeçalhos. O contorno (`coi-serviceworker`) troca os cabeçalhos via service worker, mas a própria comunidade avisa que "causa outros problemas", e há bug aberto no WebKit com workers sob esse truque. Não vale o risco para ganhar velocidade de que não precisamos. |
| **Stockfish full (NNUE grande)** | Cerca de 99 MB de WASM (medido na listagem do pacote): mais de 30 vezes o nosso orçamento. |
| **Stockfish lite como motor principal** | Funciona tecnicamente, mas é **GPL-3**. Distribuir no site e no repo público obriga a publicar a licença e o código-fonte correspondente. Pela FAQ da GPL, a comunicação por mensagens (como UCI via `postMessage`) "normalmente" faz dos dois programas obras separadas, mas a própria FAQ diz que isso é questão legal que "juízes decidirão". Já recusamos o chessground por ser GPL-3, e existe alternativa permissiva (Lozza) boa o bastante. **Fica como plano B**, não como proibição. |
| **Explorador de aberturas do Lichess** | Desde a mudança anunciada pelo Lichess, chamadas anônimas não são aceitas: precisa de token OAuth por usuário. Usar um token nosso no cliente seria vazar segredo. Pedir login no Lichess a cada jogador é pesado demais. O livro CC0 local resolve. |
| **Bots do Lichess como adversário** | O bot joga dentro do Lichess, não no nosso tabuleiro 3D. Hospedar um bot nosso exigiria servidor com engine, e não temos servidor. |
| **Chess.com (Game Review, Coach, Dr. Wolf)** | Produtos fechados e pagos. A PubAPI é só leitura de dados publicados, sem endpoint de análise, e os termos proíbem acessar endpoints não documentados. |
| **LLM dentro do celular (WebLLM etc.)** | Qwen2.5-0.5B baixa cerca de 280 MB, Qwen3-0.6B cerca de 335 MB e Gemma 3 1B cerca de 529 MB (int4), ou seja, 100 a 175 vezes o orçamento de ~3 MB. Precisa de WebGPU. O WebLLM teve de reduzir buffers por causa de travamentos no iOS. A qualidade de modelos abaixo de 1B para explicar xadrez é, na minha avaliação, fraca (não medi). Esquentaria o celular. |
| **LLM escolhendo o lance ou "analisando" sozinho** | Alucina lances ilegais e avaliações (ver 2.3). |
| **LLM chamado direto do navegador** | Exigiria a chave secreta no cliente. Proibido pela regra do projeto. |
| **Maia (adversário "humano") agora** | Dezenas de MB de modelo mais o runtime ONNX no navegador. Maia-1 é GPL e precisa do lc0; Maia-3 é AGPL. Só a Maia-2 é MIT. Fica para um futuro distante, se o Degrau B se mostrar "robótico" demais. |
| **Copiar o Learn/Practice do Lichess** | O código (lila) é AGPL-3, mais restritivo que a GPL. Inspirar-se na didática pode; copiar código, não. |
| **Copiar trechos de livros clássicos** | Ideias e princípios não têm direito autoral; texto tem. Pela lei brasileira (9.610/98, art. 41), a obra entra em domínio público 70 anos após a morte do autor. Pela minha conta (estimativa, não é parecer jurídico), Nimzowitsch (morto em 1935) e Capablanca (morto em 1942) já estão em domínio público no Brasil, **mas as traduções podem não estar**. Caminho seguro: parafrasear o princípio e citar o autor ("ideia de Nimzowitsch: …"). |

---

## 4. Caminhos possíveis na nossa stack

### 4.1 Peças comuns a todos os degraus

- **Web Worker obrigatório.** O motor roda num `Worker` carregado do mesmo endereço (`/xadrez/vendor/…`). A thread principal só troca mensagens de texto UCI. O `setInterval` de 250 ms do `tick.js` e o convite NFC (que expira em 3 s) não ficam esperando o cálculo. Mesmo assim, o motor disputa CPU e bateria: o spike precisa medir se o tick atrasa.
- **Carregar só quando usar.** Nada do professor entra no primeiro acesso. O Worker e o livro de aberturas são buscados na primeira vez que alguém toca em "Dica" ou "Jogar com o professor". O orçamento de ~3 MB do primeiro acesso não muda.
- **APK:** nos Degraus A e B, nada muda no APK. A WebView já roda o site do Pages, e Worker e JS puro funcionam nela. A conferir: se as regras de URL do APK (`UrlRules`) só filtram navegação, e não `fetch`/`Worker` (no Degrau C haverá `fetch` para `*.supabase.co`, que já é usado pelo Realtime).
- **Rede:** a dica no PvP é calculada **só no celular de quem pediu** e nada vai pelo Supabase. A partida contra o professor é local. Pode até rodar sem rede, desde que a página já tenha sido carregada (hoje não há service worker de cache; isso seria um extra).
- **Justiça no PvP (decisão de produto, não técnica):** a dica é uma engine ajudando um dos dois jogadores. Sugestão: limitar a N dicas por partida e mostrar ao adversário "Fulano usou uma dica". Quem decide é você.
- **Bateria:** limitar cada busca por `go nodes` ou `go movetime` (ex.: até ~1 s) e nunca deixar a engine analisando sozinha em segundo plano.

### 4.2 Como enfraquecer o adversário (o Lozza não tem "nível")

Técnica comum: pedir à engine os **N melhores lances** (`MultiPV`) com busca curta (`go nodes`) e sortear um deles com probabilidade que cai conforme a perda de avaliação. Em níveis baixos entram mais lances "ruins mas humanos" (deixar peça pendurada às vezes, não ver mate em 2). O Stockfish tem "Skill Level" e `UCI_Elo`, mas o `UCI_Elo` não desce abaixo de 1320 (fórum do Lichess e lista de opções), o que é forte demais para iniciante. Então **mesmo com Stockfish precisaríamos de enfraquecimento próprio** para o nível iniciante.

### Degrau A: "só o lance" (dica crua)

- **Como funciona:** botão Dica → Lozza no Worker → seta no tabuleiro com o melhor lance e uma frase fixa ("O professor jogaria Cf3"). No PvE, Lozza enfraquecido como adversário, sem comentários.
- **Peso:** cerca de 0,3 MB com gzip (Lozza), só quando usado.
- **Custo mensal:** zero.
- **Licença:** Lozza (permissiva).
- **Esforço:** 1 a 2 dias (estimativa: Worker, protocolo UCI mínimo, seta 3D, níveis por MultiPV).
- **Qualidade das dicas:** o lance é excelente, a explicação não existe. **Não é um professor**; serve de base para o B.
- **Riscos:** baixos. Calor do celular se a busca não tiver limite.

### Degrau B: professor por regras (recomendado)

- **Como funciona:** o motor do A, mais um **"analisador" nosso**, em JS no mesmo Worker, que transforma a posição em **fatos verificáveis**:
  - **Abertura:** nome pelo livro CC0, e se o lance está ou não "na teoria".
  - **Tática** (chess.js `attackers`/`isAttacked` e varredura de linhas): peça pendurada, garfo, cravada, xeque descoberto, ameaça de mate (pelo placar de mate da engine), troca que perde material.
  - **Princípios de abertura:** peças menores desenvolvidas, roque feito, controle de d4/d5/e4/e5, dama cedo demais, mesma peça movida duas vezes.
  - **Estrutura e final:** peão isolado, dobrado ou passado; rei ativo no final; segurança do rei (escudo de peões).
  - **Tamanho do erro:** diferença de avaliação entre o lance do aluno e o melhor (ótimo / imprecisão / erro / capivarada, como o Chess.com faz).

  Esses fatos alimentam **frases-modelo em português**, com variações para não repetir, e uma **ficha de princípios** parafraseados com o autor citado ("Princípio clássico (Capablanca): no final, o rei é uma peça de ataque").
  - Dica no PvP: lance sugerido mais as 2 ou 3 razões mais importantes.
  - PvE: o professor comenta o próprio lance, avisa a abertura e, quando o aluno erra, mostra o que ele deixou passar e oferece "voltar o lance".
- **Peso:** cerca de 0,3 MB (Lozza) + 54 KB (aberturas) + ~20 a 40 KB do analisador e das frases (estimativa), tudo com gzip e carregado sob demanda.
- **Custo mensal:** zero.
- **Licença:** Lozza (permissiva), aberturas CC0, chess.js BSD-2 e código nosso. Nada de GPL.
- **Esforço:** 6 a 9 dias (estimativa: 1 a 2 do Degrau A + 1 de livro e traduções + 2 a 3 de detectores + 1 a 2 de frases e UI de comentários + 1 de testes com puzzles).
- **Qualidade esperada:**
  - **Boa e confiável** em táticas, material, aberturas e princípios de abertura, porque cada frase vem de um fato checado.
  - **Genérica** em plano de meio-jogo ("melhore a pior peça" aparece em toda parte).
  - **Repetitiva** depois de umas 5 a 10 partidas (minha estimativa, por experiência com sistemas de modelos de frase).
  - Para iniciante, provavelmente é o que mais ensina. Para quem já tem mais de ~1600 (estimativa), fica raso.
- **Riscos:** o detector de táticas acusar coisas falsas (mitigação: medir com os puzzles CC0 antes de ligar), o tempo de busca no Poco e a licença informal do Lozza (mitigação: mandar um e-mail ao autor, que pede isso no próprio LICENCE, e guardar a resposta no `CREDITS.md`).

### Degrau C: Degrau B + LLM como narrador

- **Como funciona:** o Degrau B gera os fatos. Um botão "Explique melhor" (ou o comentário do PvE, se você quiser) envia **só os fatos** a uma **Supabase Edge Function**: FEN, últimos lances, os 3 melhores lances com avaliação, temas detectados e nome da abertura, **sem nomes de jogadores**. A função guarda a chave do Claude como segredo e chama o **Claude Haiku 5.5**. O prompt manda escrever de 3 a 5 frases em português simples, **proibido citar lance que não esteja na lista**. Ao voltar, o app procura toda notação de lance no texto e confere com chess.js contra a linha da engine. Se algo não bate, ou se a rede falha ou demora mais de ~6 s, mostra a frase do Degrau B.
- **Peso:** o mesmo do Degrau B, mais alguns KB.
- **Custo mensal (estimativa):**
  - **Hipótese por dica:** ~1.600 tokens de entrada (instruções + fatos) e ~200 de saída. Tokens a mais em português e com o tokenizador novo (~30% a mais) estão cobertos pela margem abaixo.
  - **Haiku 5.5** (US$ 0,10 por milhão de tokens de entrada, US$ 0,50 por milhão de saída): cerca de **US$ 0,00026 por dica**. Uma partida PvE comentada inteira (~50 chamadas) sai por cerca de US$ 0,013. Duas pessoas × 20 partidas/mês dá **cerca de US$ 0,50/mês**. Mesmo com margem de 2 vezes, fica abaixo de US$ 1/mês.
  - **Sonnet 5.5** (US$ 2 / US$ 10): cerca de US$ 0,005 por dica, ou ~US$ 10/mês no mesmo uso.
  - A API não tem plano grátis: a compra mínima de crédito é de US$ 5.
  - Supabase Free: 500 mil chamadas/mês de Edge Function, 2 s de CPU por chamada (a espera pela rede não conta) e 150 s de relógio. Sobra muito.
- **Licença:** a mesma do B. O uso da API segue os termos da Anthropic.
- **Esforço:** +2 a 4 dias sobre o B (estimativa: função, segredo, limite por aparelho/dia, validador de lances, fallback, prompt e ajuste com exemplos).
- **Qualidade esperada:** texto mais natural e variado, capaz de **ligar** os fatos ("você deixou o cavalo sem defesa porque se preocupou com o bispo"). Continua preso aos fatos: não inventa plano profundo. O ganho real **precisa ser comprovado** (ver o spike, item 4).
- **Riscos:**
  - **Abuso:** a função fica pública, porque a chave publishable é pública. Mitigação: limite por sala ou aparelho por dia e teto de gasto no painel da Anthropic.
  - **Latência:** alguns segundos por resposta (estimativa, não medi).
  - **Frase plausível mas errada:** reduzida pelo validador, não eliminada.
  - **Dependência de rede e de um fornecedor pago.**

### Degrau D: adversário "humano" e/ou modelo local (não recomendado agora)

- **Como funciona:** Maia-2 (MIT) em ONNX no navegador para jogar "como um humano de 1200", e/ou um LLM pequeno local.
- **Peso:** dezenas a centenas de MB.
- **Custo mensal:** zero, mas o custo em calor e bateria é alto.
- **Licença:** Maia-2 MIT. Maia-1 e Maia-3, não.
- **Esforço:** 7 a 15 dias (estimativa, com muita incerteza: conversão, runtime ONNX, testes em iOS).
- **Qualidade:** adversário mais humano. A explicação não melhora nada.
- **Riscos:** estoura o orçamento de download, iOS instável com modelos grandes, aquecimento.

### Tabela comparativa

| | A: só o lance | **B: regras (recomendado)** | C: B + LLM | D: humano/local |
|---|---|---|---|---|
| Peso extra (gzip, sob demanda) | ~0,3 MB | ~0,4 MB | ~0,4 MB | 25 a 500+ MB |
| Primeiro acesso muda? | Não | Não | Não | Não, mas o download do modo é enorme |
| Custo mensal | US$ 0 | US$ 0 | ~US$ 0,5 a 1 com Haiku; ~US$ 10 com Sonnet (estimativa) + crédito mínimo de US$ 5 | US$ 0 |
| Licença | Permissiva | Permissiva + CC0 + BSD | Idem + termos da API | MIT (Maia-2) |
| Esforço (estimativa) | 1 a 2 dias | 6 a 9 dias | +2 a 4 dias | 7 a 15 dias |
| Funciona offline | Sim* | Sim* | Cai no B | Sim* |
| Explica o porquê? | Não | Sim, curto e confiável | Sim, mais natural | Não |
| Ensina "como mestre"? | Não | Princípios e táticas, sim; estratégia, genérico | Um pouco melhor no texto, mesmo teto de conteúdo | Não |
| Risco principal | Nenhum relevante | Falso positivo do detector | Abuso/custo, latência, frase errada | Peso, iOS, calor |

\* Desde que a página já esteja carregada; o PvP continua precisando de rede.

---

## 5. Recomendação e primeiro passo (spike)

**Recomendação:** construir o **Degrau B** e desenhar o analisador para produzir uma **lista de fatos**, não texto pronto. Assim o Degrau C vira um "tradutor" opcional por cima, sem refazer nada. Motor: **Lozza** (permissivo, JS puro, 0,3 MB). O Stockfish lite fica como plano B se o Lozza for lento demais no Poco, aceitando a GPL-3 com licença e link do código-fonte no `CREDITS.md`.

**Spike de 1 dia (em `spikes/`, sem tocar no jogo):**

1. **Motor no aparelho.** Uma página `spikes/professor/` carrega o `lozza11.0.js` num Worker e, para 10 posições de uma partida real:
   - mede o tempo de `go nodes` com alguns valores e de `go movetime 1000` no **Poco** e no **iPhone**;
   - mede, ao mesmo tempo, o atraso de um `setInterval` de 250 ms (simulando o tick);
   - mede a temperatura e a bateria em 10 minutos de PvE contínuo.
   - **Passa se:** resposta em ≤ 2 s no nível mais alto usado e tick atrasando ≤ 100 ms (meta minha, a ajustar).
2. **Detector contra gabarito.** Escrever 3 detectores (peça pendurada, garfo, cravada) sobre o chess.js e rodar em ~300 puzzles CC0 do Lichess com os temas `hangingPiece`, `fork` e `pin`, no PC mesmo.
   - **Passa se:** **precisão ≥ 80%** (meta minha). Quando ele acusa, quase sempre está certo; deixar passar é menos grave que inventar.
3. **Teste de leitura com você.** Gerar a dica do Degrau B para as 10 posições e você dá nota de 1 a 5 em "isso me ensinou algo?".
4. **(Opcional, ~US$ 0,01)** Gerar, no PC e com a chave fora do repo, a versão Haiku 5.5 das mesmas 10 dicas, a partir dos mesmos fatos. Você compara lado a lado sem saber qual é qual. **Só se o LLM ganhar com clareza vale construir o Degrau C.**

O resultado do spike decide: Lozza ou Stockfish, e se o C entra ou não no plano.

---

## 6. Fontes

**Apps e plataformas**
- Chess.com, atualização do Coach no Game Review ("Explain"): https://www.chess.com/announcements/view/update-game-reviews-coach-now-with-more-in-depth-line-explanation
- Chess.com, o que é o Game Review: https://support.chess.com/en/articles/8584089-what-is-game-review
- Chess.com, Published-Data API (só leitura): https://www.chess.com/announcements/view/published-data-api e https://support.chess.com/en/articles/9650547-what-is-the-pubapi-and-how-do-i-use-it
- Dr. Wolf entra no Chess.com: https://chess.com/news/view/dr-wolf-joins-chess-com ; App Store: https://apps.apple.com/us/app/id1353041020
- DecodeChess (discussão no Lichess): https://lichess.org/forum/game-analysis/decode-chess-an-ai-powered-app-for-chess-improvement
- Noctie na App Store: https://apps.apple.com/app/id6444289077
- Visão geral de "AI chess coaches" (terceiros): https://www.lilachbullock.com/best-ai-chess-coaches/

**Lichess**
- Especificação da API (limites, "one request at a time"): https://raw.githubusercontent.com/lichess-org/api/master/doc/specs/lichess-api.yaml
- Cloud eval (sem segurança, CORS `*`, ~320 mi posições): https://raw.githubusercontent.com/lichess-org/api/master/doc/specs/tags/analysis/api-cloud-eval.yaml
- Explorador de aberturas (OAuth2): https://raw.githubusercontent.com/lichess-org/api/master/doc/specs/tags/openingexplorer/lichess.yaml
- "The opening explorer now requires authentication": https://lichess.org/@/thibault/blog/the-opening-explorer-now-requires-authentication/FSWh9Zg3
- Dicas de uso da API: https://lichess.org/page/api-tips
- Bots do Lichess: https://lichess.org/blog/WvDNticAAMu_mHKP/welcome-lichess-bots
- Base de dados CC0 (puzzles com temas, avaliações): https://database.lichess.org/
- Livro de aberturas CC0: https://github.com/lichess-org/chess-openings
- Código do Lichess (lila, AGPL): https://github.com/lichess-org/lila

**Motores e modelos**
- Stockfish.js 19 (variantes, tamanhos, COOP/COEP, GPL-3): https://unpkg.com/stockfish@19.0.1/README.md e listagem de arquivos https://unpkg.com/stockfish@19.0.1/bin/?meta
- Stockfish FAQ (Skill Level / UCI_Elo): https://official-stockfish.github.io/docs/stockfish-wiki/Stockfish-FAQ.html
- UCI_Elo mínimo 1320 (discussão): https://lichess.org/forum/general-chess-discussion/any-beginner-level-uci-chess-engine
- Lozza (README, release 11.0, LICENCE): https://github.com/op12no2/lozza , https://github.com/op12no2/lozza/releases , https://raw.githubusercontent.com/op12no2/lozza/master/LICENCE
- js-chess-engine (MIT, níveis 1 a 5): https://github.com/josefjadrny/js-chess-engine
- Maia-2 (MIT, inclusive pesos): https://github.com/CSSLab/maia2 ; Maia-1 (GPL, lc0): https://github.com/CSSLab/maia-chess ; Maia-3 ONNX (AGPL): https://huggingface.co/bqrio/maia3-onnx
- Maia-2 no navegador (relato, "<100 MB"): https://lichess.org/@/HollowLeaf/blog/integrating-maia2-the-human-like-chess-engine-into-my-chess-application/zi3EhDn5

**Cabeçalhos, GPL e direito autoral**
- GitHub Pages não deixa configurar COOP/COEP: https://github.com/orgs/community/discussions/13309
- coi-serviceworker: https://github.com/gzuidhof/coi-serviceworker ; bug do WebKit com workers sob esse truque: https://bugs.webkit.org/show_bug.cgi?id=322883
- FAQ da GPL ("aggregate", pipes e sockets): https://www.gnu.org/licenses/gpl-faq.en.html#MereAggregation
- Lei 9.610/98 (direito autoral no Brasil): https://www.planalto.gov.br/ccivil_03/leis/l9610.htm

**LLM**
- Preços da API Claude (Haiku 5.5 a US$ 0,10/0,50 por milhão de tokens; Sonnet 5.5 a US$ 2/10; sem plano grátis, crédito mínimo de US$ 5): https://platform.claude.com/docs/en/about-claude/pricing
- CCC, comentários de xadrez guiados por conceitos (NAACL 2025): https://arxiv.org/abs/2410.20811 , https://aclanthology.org/2025.naacl-long.481
- Explicações de LLM nem sempre refletem a decisão: https://neurips.cc/virtual/2026/169063
- SPIN-Bench (lances ilegais crescem com a complexidade): https://arxiv.org/pdf/2503.12349
- LLM no navegador (tamanhos de modelos pequenos): https://tinyweights.dev/posts/run-llm-in-browser-webllm/ , https://pinggy.io/blog/run_llm_in_browser_webgpu/ ; Gemma 3 1B com 529 MB: https://developers.googleblog.com/gemma-3-on-mobile-and-web-with-google-ai-edge/ ; limite de buffer no iOS: https://bugs.webkit.org/show_bug.cgi?id=275958

**Supabase**
- Limites das Edge Functions (2 s de CPU, 150 s de relógio no Free): https://supabase.com/docs/guides/functions/limits
- Cota de chamadas (500 mil/mês no Free): https://supabase.com/docs/guides/platform/manage-your-usage/edge-function-invocations

---

## 7. Ponto de menor confiança e por quê

**Que o Degrau B (regras e frases-modelo) "pareça um professor" e não um robô repetitivo.** É a base da recomendação, e é um julgamento meu, não uma medida. Não encontrei estudo que compare explicações por regras com explicações por LLM para jogadores iniciantes. O único sinal externo é que produtos pagos (Chess.com, DecodeChess) investem em camadas explicativas e ainda recebem críticas de usuários. Pode ser que, depois de 5 a 10 partidas, as frases cansem e o Degrau C deixe de ser opcional. O passo 3 do spike (sua nota de 1 a 5) e o passo 4 (comparação às cegas com o Haiku) existem para testar exatamente isso antes de investir os 6 a 9 dias.

Outros pontos com incerteza menor, já tratados no texto:
- A licença do Lozza é uma nota informal, não uma licença padrão. Mitigação: e-mail ao autor.
- Os tempos do motor no Poco ainda não foram medidos.
- O custo por dica do LLM é uma conta sobre tokens estimados.
