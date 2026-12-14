# Passos do Tiago

O que só você pode fazer: contas, celulares e decisões. Cada bloco é publicado no site antes de entrar aqui. **Faça os blocos na ordem.**

> **Antes de qualquer teste:** feche o app no Poco (tire dos recentes) e abra de novo, e recarregue o Safari no iPhone. Confira no rodapé do menu que os **dois** mostram a mesma versão: assim você testa o código novo nos dois. (O que impede a conexão é só o protocolo de rede diferente, que aparece como "versão diferente"; versões com o mesmo protocolo, como 0.4 e 0.5, jogam juntas.) Se um ainda mostrar a versão antiga, espere uns minutos e repita: o site guarda cache por até 10 min.

---

## Bloco F1.1: gestos, visões, "SUA VEZ" e toque (versão `0.2.1-f1b`)

**O que mudou:**
- **1 dedo:** só as peças.
- **2 dedos:** pinça = zoom no ponto entre os dedos; girar os dedos = gira o tabuleiro; arrastar para cima/baixo = inclina; arrastar para os lados = gira ao redor; toque duplo com 2 dedos = volta à visão escolhida.
- **Botão VISÃO** na barra: PADRÃO (39°), DE CIMA (85°), BAIXA (25°). O aparelho lembra a escolha.
- **"SUA VEZ":** a faixa entra com quique e brilho, e uma onda de luz passa pelas suas peças.
- **Promoção:** o seletor abria e fechava no mesmo instante, por causa do "clique fantasma" do próprio toque. Corrigido.
- **Toque "alvo primeiro":** com uma peça selecionada, tocar perto de um destino legal joga, mesmo em cima de outra peça. Exceção (decidida com o seu ok): se o dedo estiver mais perto do centro de uma peça sua, ela é selecionada. Isso evita jogar um lance sem querer.
- O diagnóstico agora guarda **os últimos 30 toques** (onde o dedo caiu e o que o jogo entendeu).

**Teste (≈10 min, Poco + iPhone):**
1. Conecte e jogue normalmente. Teste os gestos de 2 dedos **no meio da partida**: algum deles fez lance ou selecionou peça sem querer?
2. Sensação dos gestos: o zoom, o giro e a inclinação estão rápidos ou lentos demais? O giro "encaixa" de volta na sua orientação quando você solta perto dela; isso ajuda ou atrapalha?
3. Experimente as 3 visões. Qual vira a padrão?
4. **Promoção:** leve um peão até a última fileira (combine um final rápido com a outra pessoa) e toque na casa de promoção **uma vez**. O seletor tem que abrir na primeira.
5. **Bordas no iPhone:** a jogadora do iPhone toca nas casas das colunas **a** e **h** e da fileira de trás. Se cair na casa errada:
   - abra o site no iPhone com `?dev&diag` no fim do endereço (ex.: `https://tiagosalviatto.github.io/xadrez/?dev&diag`);
   - repita o toque errado;
   - menu ⋯ → DIAGNÓSTICO → **COPIAR LOG** e me mande. As linhas "toques" mostram a causa.
6. A animação de "SUA VEZ" ficou boa? Exagerada ou discreta demais?

**Decisões que tomei sem você (revise):**
- O giro encaixa na sua orientação quando você solta a menos de 8°.
- O zoom vai de 1x a 3x e volta sozinho a 1x se você soltar abaixo de 1,06x.
- Tocar no **centro** da casa de um peão logo atrás de uma peça alta pode selecionar a peça da frente, porque o raio acerta a cabeça dela. Tocar no **corpo** do peão seleciona o peão. É o candidato mais forte ao "toque na casa errada" do iPhone.

---

## Bloco F2: retomada e placar (versão `0.3-f2`)

**Antes de tudo (≈2 min):** crie a tabela do histórico.
1. No Supabase, abra **SQL Editor → New query**.
2. Cole o conteúdo de `supabase/partidas.sql`. O arquivo está no repositório e no seu OneDrive.
3. Clique em **Run**. Deve aparecer "Success. No rows returned".

Até você rodar, as partidas ficam guardadas no celular com o selo PENDENTE e sobem sozinhas depois.

**O que mudou:**
- **A partida sobrevive ao app morto.** O anfitrião grava cada lance antes de enviar. Ao reabrir o app, o menu mostra **CONTINUAR COM \<nome\>**: ele reabre a mesma sala e o outro celular volta sozinho.
- **O convidado volta sozinho** em três casos: Safari recarregado, link aberto em aba nova, ou aba privada com o **mesmo nome**.
- **Terceiro aparelho** durante a partida: recebe "sala ocupada".
- **ENCERRAR SEM RESULTADO:** aparece depois de 10 min sem o outro jogador. A partida vai ao histórico como "sem resultado".
- **HISTÓRICO:** fica no menu, na tela CONECTADO e no ⋯ da partida. Mostra data, quem jogou de cada cor, vencedor, motivo, lances e duração.
- **Placar entre os dois:** fica no topo do histórico e no cartão de fim (ex.: "TI 3 × 1 OI · 1 empate").
- **JOGAR COM ALGUÉM com partida salva** pergunta antes de descartar. A partida descartada entra no histórico como "sem resultado".

**Teste (≈15 min, Poco + iPhone):**
1. Rode o SQL acima. Abra **HISTÓRICO** no Poco: deve dizer que ainda não há partidas, sem erro.
2. Jogue uns 6 lances. No Poco, abra os **Recentes**, arraste o Xadrez para fora e reabra.
   - O menu deve mostrar **CONTINUAR COM \<nome\>**. Toque nele.
   - O iPhone deve voltar sozinho, e os dois celulares mostram a mesma posição.
3. **Segundo plano:** mande o app do Poco para a tela inicial por 1 min e volte. A partida continua.
4. **Safari:** recarregue a aba do iPhone no meio da partida. Ela deve voltar direto ao jogo, sem ENTRAR.
5. **Aba nova:** feche a aba do iPhone e abra o link de novo numa aba nova. Ela deve voltar sozinha.
6. **Aba privada:** abra o QR numa aba privada do Safari e toque em ENTRAR com o **mesmo nome**. Ela deve voltar à partida.
7. **Modo avião:** ponha o iPhone em modo avião por 1 min, **faça um lance durante esse tempo** e desligue o modo avião. O lance deve aparecer no Poco **uma vez só**.
8. Termine a partida (mate ou desistência). Confira:
   - o cartão de fim mostra **PLACAR**;
   - o HISTÓRICO, nos dois celulares, tem a partida com vencedor, lances e duração.
9. Abra o HISTÓRICO no dia seguinte. Nenhuma linha pode continuar PENDENTE.

Se algo falhar, abra com `?dev&diag`, vá em ⋯ → DIAGNÓSTICO → **COPIAR LOG** e me mande.

**Decisões que tomei sem você (revise):**
- **O lugar do convidado volta pelo nome.** Se o convidado sumiu há 8 s ou mais, quem entrar com o código da sala **e** o mesmo nome pega o lugar. Foi isso que resolveu a aba privada.
  - *Risco:* alguém que saiba o código e o nome pode "roubar" a vaga enquanto o convidado está fora. Entre amigos, aceitei.
  - Se preferir, troco para "só o mesmo navegador volta". Aí a aba privada só sai por ENCERRAR depois de 10 min.
- **O histórico grava "sem resultado" em três casos:** abandono, partida descartada em JOGAR COM ALGUÉM e partida parada há mais de 24 h. Isso não conta no placar, nem como empate.
- **Quem envia o histórico ao servidor é só o anfitrião.** O convidado guarda uma cópia local e lê o servidor.
- **CONTINUAR vale por 24 h.** Depois disso a partida vira "sem resultado".
- **Nomes no placar** são comparados exatamente. "Ti" e "TI" contam como pessoas diferentes no placar, mas não na volta à sala.

**Lacunas conhecidas (raras, deixei para depois):**
- O convidado desiste ou aceita empate e recarrega no mesmo instante: o anfitrião pode não receber a desistência, e a partida reabre.
- O convidado dá mate, e o app do anfitrião morre e perde essa última gravação: a partida acaba como "sem resultado" depois de 10 min.
- **Ponto fraco:** os testes simularam "app morto" no PC, matando só a aba. O Android mata o processo inteiro, e não sei com quanto atraso a WebView grava no disco. Se o passo 2 voltar com 2 ou mais lances de diferença entre os celulares, esse é o motivo.

---

## Bloco F3: visual (versão `0.4-f3`)

**O que mudou:**
- **Lobby** (no lugar da tela CONECTADO):
  - o tabuleiro 3D fica atrás, e os carrosséis **◄ PEÇAS ►** e **◄ TABULEIRO ►** trocam a cena na hora;
  - mostra o status do outro jogador: "escolhendo · CLÁSSICO", "carregando 70%" ou "✓ PRONTO";
  - o PRONTO só libera quando as peças dos dois estiverem baixadas.
- **Dois sets:**
  - **Clássico:** modelo Poly Haven, 941 KB, baixado só quando alguém escolhe.
  - **Brinquedo:** procedural, com uma cor de destaque por tipo de peça.
- **Dois tabuleiros:** Madeira e Mármore. O tabuleiro é preferência só sua, não vai para o outro celular.
- **Sets mistos:** as peças do outro aparecem no set dele. O botão **TUDO NO MEU SET** muda só a sua vista.
- **Animação por set:**
  - Clássico, "peso real": arco baixo, pouso firme, a peça capturada tomba e esmaece.
  - Brinquedo, "elástico": agacha, salta, estica, a peça capturada vira confete.
  - Os dois sets também têm animação de xeque e de mate (o rei tomba antes do cartão de fim).
- **Sons por set** (madeira x plástico), sincronizados com a animação. A vibração no Poco acontece na captura, no xeque e no mate. Há um botão **SOM** no lobby e no ⋯.
- **Cerimônia de conexão:**
  - no iPhone, enquanto carrega, aparecem peças em CSS se alinhando;
  - quando conectam, os dois celulares montam o tabuleiro juntos em cerca de 2 s;
  - tocar na tela pula a cerimônia, e ela não se repete na revanche.

**Teste (≈20 min, Poco + iPhone):**
1. No iPhone, desligue o Wi-Fi (use o **4G**) e leia o QR do Poco. Enquanto carrega, as peças em CSS se mexem?
2. **Cerimônia nos dois:**
   - Os dois celulares começam juntos?
   - **Engasga no começo?** Anote mais ou menos quanto tempo.
   - Ao tocar no meio, ela pula na hora?
3. **Escolhas no lobby:**
   - No iPhone, escolha **BRINQUEDO**. No Poco, **CLÁSSICO + MÁRMORE**.
   - No iPhone, o "carregando N%" sobe? O PRONTO fica travado até terminar?
4. Jogue uma partida inteira com captura, roque, xeque e mate. Confira:
   - a animação está fluida?
   - o som e a vibração batem com o momento do pouso e da captura?
   - cada set tem "personalidade" que dá para notar?
5. Toque no meio de uma animação: ela pula, e o seu próximo toque funciona normalmente?
6. Teste o **TUDO NO MEU SET** num dos celulares: só a vista daquele celular deve mudar.
7. **Gosto (é o mais importante):**
   - O Brinquedo parece brinquedo ou "arte de programador"?
   - O Mármore tem verde demais, ou a moldura está escura demais?
   - As peças pretas se leem bem sobre o Mármore?
8. **REVANCHE:** volta ao lobby, sem repetir a cerimônia, e com as cores trocadas?
9. **Retomada com os sets:** no meio da partida, feche o app do Poco e toque em CONTINUAR. Os sets voltam iguais?
10. No iPhone, ative **Ajustes → Acessibilidade → Movimento → Reduzir movimento**. A cerimônia deve virar um fade curto.

**Decisões que tomei sem você (revise):**
- **Set padrão:** Clássico. Enquanto as peças do outro baixam, elas aparecem como Brinquedo.
- **Mármore:** saiu do preto e branco puro e ficou com casas marfim e cinza-esverdeado. As casas originais brigavam com as peças. Se preferir cinza neutro, é uma linha para trocar.
- **Cavalos:** nos dois sets, ficam girados 60° (em 3/4 de perfil). De frente ou de costas eles não pareciam cavalos.
- **Pular uma animação** leva sempre ao estado final. Se for o lance do mate, o rei já aparece deitado.
- **Cerimônia com 3D atrasado:** se o 3D chegar mais de 15 s depois da conexão (4G ruim), a cerimônia é pulada.
- **Download que trava:** vira erro em 20 s e é tentado de novo sozinho a cada 10 s. Nesse caso o PRONTO mostra "TENTAR BAIXAR DE NOVO".
- **Dados de tamanho:**
  - Primeiro acesso: cerca de 2,3 MB com o Clássico e o Mármore. Ainda dentro da meta de 3 MB.
  - Casa do meio: cerca de 42×26 px na visão PADRÃO e 45×45 px na DE CIMA.

**Lacunas conhecidas:**
- **Toque no centro de uma casa atrás de uma peça alta:** pode selecionar a peça da frente. Aconteceu em cerca de 8% dos lances nos testes do PC. Nenhum lance errado foi jogado, só precisou de um segundo toque. É o mesmo caso da F1.1. Se incomodar no celular, é o próximo ajuste.
- **Espaço vazio acima do tabuleiro:** na visão PADRÃO sobra bastante espaço. A pinça resolve na hora; o ajuste de enquadramento fica para a F4.
- **Ponto fraco:** a primeira cerimônia compila os "shaders" (programas de desenho). No PC lento isso travou a tela por 1,5 a 4 s. Num celular deve ser bem menos, mas não medi. É o passo 2 do teste.

---

## Bloco F4 + F4b: polimento (versão `0.5-f4b`, app 0.5)

**Já feito por você (13/12):** tabela `partidas` criada; partida inteira jogada; histórico subindo ao servidor.

**O que mudou:**
- **APK 0.5** com ícone novo (cavalo dourado). Mesma assinatura do 0.1, então instala **por cima** sem perder nada.
- **⋯ → AJUSTES:** animação NORMAL/RÁPIDA, MOVIMENTO REDUZIDO (automático, ligado, desligado), SOM, VIBRAÇÃO (Poco) e QUALIDADE GRÁFICA com REDEFINIR.
- **Peças capturadas** e vantagem de material (+N) nas barras dos jogadores.
- **Servidor dormindo:** se o Supabase pausar, aparece um aviso com TENTAR DE NOVO, em vez de ficar conectando para sempre.
- **Primeira cerimônia sem travar:** o jogo prepara os gráficos antes, enquanto você está no menu.
- **Chip EFEITO 3D no lobby** (antes só existia no ⋯ da partida).
- **"Gire o celular"** no iPhone deitado (só no navegador).
- **CRÉDITOS** no rodapé do menu, com as licenças.

**Teste (≈20 min). O roteiro completo e numerado está em `TESTE-DUPLA.md`, seções 7 e 7b:**
1. **Atualizar o app:** no Chrome do Poco, abra `https://tiagosalviatto.github.io/xadrez/android/apk/xadrez.apk` e instale. Tem que aparecer **"atualizar"**, e não "instalar". O rodapé do menu deve mostrar `v0.5-f4b · app 0.5`, e o HISTÓRICO tem que continuar lá.
2. **Trava ao abrir:** abra o app e toque em JOGAR COM ALGUÉM logo em seguida. O toque demora para responder? Quanto tempo, mais ou menos?
3. **NFC com o tempo:** fique uns 10 s na SALA antes de encostar. O convite ainda funciona? Se falhar: 5 toques na versão → DIAGNÓSTICO → procure "tick parado por X s" e me mande o log.
4. **Cerimônia:** os dois celulares montam o tabuleiro juntos? Algum deles fica parado mais de 1 s antes?
5. **AJUSTES:** ligue RÁPIDA e jogue uns lances. O som continua batendo com o pouso? Depois desligue a VIBRAÇÃO no Poco e faça uma captura: não pode vibrar.
6. **iPhone:**
   - Gire o celular deitado: aparece "gire o celular". Abrir o teclado no NOME não pode mostrar esse aviso.
   - O chip EFEITO 3D no lobby pede a permissão do giroscópio.
   - Com Reduzir Movimento ligado nos Ajustes do iOS, o efeito 3D desliga sozinho e volta quando você desligar.
7. **Peças capturadas:** aparecem como símbolos de uma cor só, e não como emoji colorido? O +N é igual nos dois celulares?
8. **Voltar do Android:** abra CRÉDITOS e use o voltar: ele volta ao menu. No menu, o voltar fecha o app.

**Decisões que tomei sem você (revise):**
- **Trava de preparo dos gráficos:** ela saiu da cerimônia e foi para o menu do anfitrião. No PC, o menu pode travar até ~2 s logo ao abrir o app. Na SALA ficou abaixo de 0,2 s.
- **Qualidade gráfica:** só fica mais baixa se a lentidão se confirmar duas vezes, e REDEFINIR volta ao automático. No iPhone em Modo de Pouco Consumo, ela pode cair por ~1 s uma vez por sessão.
- **Efeito 3D com movimento reduzido:** desliga sozinho, e a câmera volta ao centro.
- **Ícone:** troquei o cavalo de fonte da Microsoft por um desenhado no próprio script, então o APK não leva arte de terceiros.
- **Chave do APK:** é a de debug e só existe no OneDrive (`android/keystore`). Se ela se perder, o próximo APK não instala por cima: seria preciso desinstalar e perder o histórico local.
- **Versões:** a 0.4 e a 0.5 jogam juntas. Só um protocolo de rede diferente bloqueia.

**Problemas conhecidos (serão resolvidos na próxima rodada, antes do design):**
- **HISTÓRICO:**
  - num aparelho novo, mostra partidas de outras execuções do servidor (inclusive dos meus testes automáticos);
  - soma o placar só pelo nome;
  - "venceu" aparece em verde até para quem perdeu.
- **Fim da partida:** o cartão não cobre a barra de baixo.
- **Enquadramento:** o espaço vazio acima do tabuleiro ficou para depois do redesenho.
- **Nunca testado em celular:** DPR adaptativo, Modo de Pouco Consumo, Supabase pausado de verdade.

---

## Bloco F4c + F5: correções e propostas de design (versão `0.5-f4c`, app 0.5, sem APK novo)

**O que mudou no jogo:**
- **HISTÓRICO por aparelho:** mostra só as partidas jogadas naquele celular, nos dois lados.
  - O placar entre dois jogadores aparece espelhado.
  - Verde = você venceu, vermelho = perdeu, amarelo = empate.
  - Um aparelho novo mostra "Nenhuma partida ainda".
- **Cartão de fim:** cobre a barra de baixo.
- **SALA no app:** a preparação dos gráficos foi dividida em pedaços pequenos, para não segurar o convite NFC.
- **Por dentro:** cada set agora é definido num único arquivo de dados. Ainda existe um set de teste, **Latão**, que só aparece com `?dev` no endereço.

**Para ver as propostas (≈15 min, no celular):** abra `https://tiagosalviatto.github.io/xadrez/docs/design/`. Em cada direção, use ▶ para tocar e ↺ para rever a SALA, a PARTIDA e o FIM. Teste também vitória e derrota, com o som ligado. As perguntas para você estão no fim dessa página.

**Teste no celular (≈10 min, depois do bloco F4):**
1. **NFC depois de 10 s na SALA:** o passo 3 do bloco F4 é o mais importante. No PC lento a SALA ainda trava até 2–5 s, e o convite expira em 3 s. Se falhar, mande o DIAGNÓSTICO.
2. **HISTÓRICO nos dois celulares:**
   - Jogue 2 partidas rápidas (dá para desistir) e abra o histórico nos dois. As mesmas partidas aparecem, com cores invertidas entre os aparelhos?
   - As partidas antigas que você já tinha jogado continuam lá?
3. **Fim da partida:** o cartão cobre a tela toda, sem a barra de baixo aparecendo?
4. **Latão (opcional):** abra `https://tiagosalviatto.github.io/xadrez/?dev` e escolha LATÃO no lobby.
   - Ele está bonito o bastante ao lado do Clássico? Responda sim ou não; é o "portão estético" do pipeline.
   - Como soa o som dele?

**Decisões que tomei sem você (revise):**
- **Histórico só deste aparelho:** no iPhone, o Safari apaga os dados do site depois de 7 dias sem uso, e então o convidado perde o histórico dele. Antes ele via tudo pelo servidor, inclusive partidas de estranhos.
- **Partidas antigas:** viram "minhas" as que estavam na fila do aparelho e as que têm o nome dele (ex.: TIAGO). Pode aparecer alguma partida de teste TIAGO×BIA.
- **Latão:** ficou só com `?dev`. Na leitura do próprio pipeline, ele ainda está abaixo do Clássico (cavalo de faces planas, metal "barato").

**Problemas conhecidos:**
- **Partidas legíveis por qualquer um:** a tabela `partidas` continua aberta a quem tem a chave pública. O filtro só esconde as partidas na tela. Correção proposta: uma função no Supabase que devolve só as partidas pedidas (SQL novo, eu preparo quando você quiser).
- **Código de partida curto:** há uma chance pequena de duas partidas terem o mesmo código, e aí a segunda não é gravada no servidor.
- **Escolha do Latão:** quem escolhe LATÃO com `?dev` volta ao Clássico ao recarregar a página.
- **Testes automáticos:** continuam gravando partidas de teste na tabela real.

---

## Bloco F5: redesenho Palco (versão `0.6-f5`, app 0.5, sem APK novo)

**O que mudou:** o jogo inteiro ganhou a cara da direção **Palco**, a que você escolheu, com os dois enxertos (a SALA da Caixa de brinquedos e a derrota da Mesa). Regra de cor em todas as telas, nos dois celulares: **âmbar = você, azul-gelo = o outro**.
- **Menu, nome, convite, ajustes, histórico:** fontes novas (Bricolage Grotesque nos títulos, Figtree no texto, as duas grátis e guardadas no próprio site), botões e folhas novas. Os links "Teste 3D" e "Set Brinquedo", o código e o endereço da sala e os tempos em ms só aparecem com `?dev`.
- **SALA:** sem QR grande. Mostra "Quem vem? falta 1", o lugar do outro tracejado, um tabuleiro desenhado onde as suas peças caem, e dois celulares se encostando. O QR fica atrás do botão **Mostrar QR**, com **Copiar link**.
- **A SALA não monta mais o 3D.** Isso era o que travava o celular e podia derrubar o convite NFC. Agora o 3D só começa depois que o outro chega.
- **Chegada:** "Ana chegou!", os dois nomes grandes e o placar de vocês, enquanto o 3D monta por trás.
- **Lobby:** o nome e o estado do outro no alto ("escolhendo · Brinquedo", "Ana confirmou"); embaixo, Suas peças, Tabuleiro, Pronto.
- **Partida:** sem barras. A vez é uma luz na borda (âmbar embaixo = sua vez, azul em cima = vez do outro, vermelha = xeque). Uma frase conta o último lance ("Ana tomou seu cavalo em f6"). No xeque, uma faixa vermelha estreita com "Xeque!" passa pela borda do tabuleiro de quem levou. O ⋯ virou uma folha curta.
- **Xeque discreto da Mesa (a seu pedido):** saiu o "Xeque" gigante atravessando a tela com tremor; no lugar, a faixa estreita de 1,9 s na borda do tabuleiro do seu lado, com a peça e a casa ("cavalo em c2"), que assenta em "sua vez · saia do xeque".
- **Fim em três tempos:** quem vence vê "Xeque-mate" grande, depois "Você venceu" e o placar subindo; quem perde vê o tabuleiro em primeiro plano, luz fria e um título pequeno ("Ana levou essa."). Um toque pula. **Revanche é um toque só**, e o outro vê "Ana quer revanche".

**Teste no celular (≈15 min, Poco + iPhone).** O roteiro completo está em `TESTE-DUPLA.md`, seções 1 a 4b. Antes, confira `v0.6-f5` no rodapé dos dois.
1. **NFC depois de 10 s na SALA (o mais importante).** No Poco: Jogar com alguém → nome → espere **10 s** parado na SALA → encoste o iPhone. O convite tem que passar. Anote também: quantos segundos entre "Ana chegou!" e o tabuleiro 3D aparecer no Poco, e se a animação da chegada **congela** no meio. Se o convite falhar: 5 toques na versão → DIAGNÓSTICO → COPIAR LOG e me mande.
2. **Partida inteira:** jogue até o fim com captura, roque, xeque e promoção. A luz da vez está clara nos dois? A frase do último lance bate com o que aconteceu? A faixa do xeque aparece só em quem levou, encostada na borda do tabuleiro, sem cobrir o seu rei? (Em celular baixo ela passa por cima do seu nome por uns 2 s; isso é de propósito, para não cobrir o rei. Diga se incomoda.)
3. **Vitória e derrota nos dois aparelhos:** jogue **duas** partidas curtas (dá para combinar o mate do louco), de modo que cada celular veja uma vitória e uma derrota. A vitória comemora? A derrota fica sóbria, sem palavra gigante? O placar sobe do lado certo?
4. **Revanche:** um toca Revanche primeiro. No outro aparece "Ana quer revanche"? Quando o segundo toca, a partida começa sem repetir a chegada e com as cores trocadas?
5. **iPhone à noite com brilho baixo:** à noite, brilho no mínimo ou quase, abra o menu, o lobby, uma partida e um fim. Dá para ler tudo? Algum texto cinza some no fundo escuro? A luz azul da vez do outro dá para ver?

**Decisões que tomei sem você (revise):**
- **Sem cor antes da 1ª partida:** a SALA, a chegada e o lobby da 1ª partida não dizem quem fica com as brancas, porque a cor é sorteada só no começo. Da 2ª partida em diante o lobby diz "agora você joga de pretas".
- **Nomes sem artigo e sem gênero:** o jogo não sabe se é "o Tiago" ou "a Ana". Por isso: "Ana levou essa.", "Ana confirmou", "Ana chegou!".
- **Revanche em um toque** = volta à sala já com Pronto ligado. Dá para cancelar no lobby.
- **Convite NFC renovado a cada ~0,75 s** (era ~1 s), para continuar abaixo de 1 s mesmo com uma travadinha. O app não mudou.
- **Folhas** (Ajustes, Histórico, confirmações) só sobem um pouquinho e aparecem por esmaecimento. Com a subida inteira, um toque logo depois de abrir caía na linha errada.
- **Ficaram de fora** (precisariam de APK novo ou de mudar o protocolo de rede): a onda no instante exato do toque NFC; "Tiago te chamou" e o placar já na tela do convite; "chegou pelo iPhone"; placar por pessoa de verdade (continua somado pelo nome, neste celular).
- **Diagnóstico:** continua nos 5 toques na versão; no ⋯ da partida, só com `?dev`.
- **Elevação da câmera** continua 39°. Subir para ~50° deixaria o tabuleiro uns 22 % mais alto na tela; é a pergunta que ficou aberta em `docs/design/`.
- **Set Latão** (`?dev`) usa os desenhos das peças do Clássico nas capturas, na promoção e no último lance.

**Problemas conhecidos:**
- **O 3D do Poco chega mais tarde na 1ª vez.** Como a SALA não monta mais o 3D, ele monta depois que o outro chega. No PC lento (simulando celular fraco) foram **5,7 a 6,6 s** entre o pareamento e o tabuleiro 3D (antes era na hora); a chegada desenhada cobre esse tempo. Revanche não repete isso.
- **As duas cerimônias ficam fora de sincronia:** o iPhone pode montar o tabuleiro 1 a 3 s antes do Poco.
- **A chegada pode congelar no Poco** enquanto o 3D monta, se o WebView do Android não animar fora da linha principal. No Chrome do PC ela continua se mexendo; no Poco eu não medi. Se congelar, não perde nada, só fica feio (passo 1 do teste).
- **Em celular lento, a 1ª cerimônia 3D pode durar uns 5 s** em vez de 2 s: ela espera as travadas em vez de pular.
- **"Escolham as peças"** cobre a fileira de baixo do tabuleiro por uns 4 s na 1ª vez do lobby.
- **Leitor de tela** (VoiceOver/TalkBack): não testei.
- Continuam os da F4c: tabela `partidas` legível por quem tem a chave pública; os testes automáticos gravam partidas de teste nela.

---

## Bloco P0: teste do professor no celular (página de teste, sem mudar o jogo)

**O que é:** uma página que mede se o motor das dicas (Stockfish) roda bem no seu celular, antes de eu ligar o professor no jogo. Ela não mexe na partida nem no histórico. Leva uns 3 minutos por aparelho.

**No Poco, dentro do APK** (o mais importante):
1. Abra o app → **Créditos** (rodapé do menu) → **Teste do professor (medição no celular)**.
2. Marque **Wi-Fi** ou **4G/5G** (o que você estiver usando), deixe **3D ligado** e toque em **Começar teste**.
3. Não troque de app até acabar. No fim, toque em **Copiar resultado** e cole aqui no chat. Se o Copiar falhar, use **Selecionar o texto**.

**No iPhone (Safari):**
1. Abra https://tiagosalviatto.github.io/xadrez/spikes/professor/ e faça o mesmo.
2. Depois, rode de novo com **Teste de estresse** ligado e cole os dois resultados.
3. Se a página recarregar sozinha no meio, ela avisa e mostra o resultado parcial: cole assim mesmo, é exatamente o que eu preciso saber.

**O que eu decido com isso:** se o Stockfish fica (ou se troco pelo Lozza, mais leve), quantos nós a dica pode pensar, e se vale pré-carregar o motor no começo da partida.

**Enquanto isso:** sigo construindo as dicas no jogo (analisador, frases, botão), que não dependem deste resultado.

## Já feito (F0)

- ✅ Supabase: projeto `xadrez` criado, chave publishable no código, tabela `keepalive` criada, secrets do GitHub criados.
- ✅ GitHub: repositório `xadrez` com Pages ligado.
- ✅ APK instalado no Poco X8 Pro. Testes de conexão, NFC, tela parada, saída do app, 3D, giroscópio e Brinquedo aprovados (ver `docs/RESULTADOS-F0.md`).
- ⏳ **Pendente:** rodar uma vez o keep-alive à mão (*Actions → Supabase keep-alive → Run workflow*) e conferir que fica verde.
