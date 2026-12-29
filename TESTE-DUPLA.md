# Teste em dupla

**Para que serve:** conferir o jogo inteiro com dois celulares reais: o **Poco X8 Pro**
(anfitrião, no app Android) e o **iPhone 16** (convidado, no Safari). Leva uns 45 min.
Versão deste roteiro: **0.8-c1** (visual "Palco" + as dicas do Oscar + a visão Clássica; o app continua o 0.5).

Site: **https://tiagosalviatto.github.io/xadrez/**. Se algo falhar, veja
[Como mandar o diagnóstico](#como-mandar-o-diagnóstico) no fim.

Cores que valem em todas as telas, nos dois celulares: **âmbar = você**, **azul-gelo = o outro**.

---

## 0. Preparação (uma vez)

1. Se o Poco ainda não tem o app 0.5 (ícone de **cavalo dourado**): no **Chrome do Poco**, abra
   **https://tiagosalviatto.github.io/xadrez/android/apk/xadrez.apk** → **Baixar mesmo
   assim** → abrir → **Instalar** (instala por cima, sem perder nada).
2. Poco: **NFC ligado**. iPhone: desbloqueado, fora da Câmera e da Wallet.
3. Feche o app do Poco nos recentes e abra de novo; recarregue o Safari do iPhone.
4. No rodapé do menu, os **dois** mostram **v0.8-c1** (o Poco mostra também **· app 0.5**).
   Se um ainda mostrar a versão antiga, espere uns minutos e repita o passo 3: o site guarda
   cache por até 10 min.
5. O menu não pode mostrar **Teste 3D** nem **Set Brinquedo** (só aparecem com `?dev`).

## 1. Conexão por NFC

| # | Poco (app) | iPhone (Safari) | O que deve acontecer |
|---|---|---|---|
| 1 | **Jogar com alguém** → nome → **Continuar** | | Tela **SALA**: em cima o lugar vago tracejado "**Quem vem?** falta 1"; no meio um tabuleiro desenhado em que as **suas** peças caem uma vez e as do outro "respiram" em contorno azul; embaixo, você com "pronto" e o desenho de **dois celulares se encostando**. Não aparece QR grande, nem código da sala, nem endereço |
| 2 | Deixar a tela parada **uns 10 s** | | O convite continua valendo com a tela parada |
| 3 | Encostar **costas com costas** por ~2 s (topo da traseira do iPhone no meio da traseira do Poco) | | No iPhone aparece um **aviso de NFC** com o site |
| 4 | | Tocar no aviso | Abre o **Convite** ("pra uma partida de xadrez, cada um no seu celular") |
| 5 | (nada: o app continua na tela) | **Entrar** → nome | **Chegada** nos dois. No Poco: uma onda sai do tabuleiro, o lugar vago vira o nome dela, aparece "**Ana chegou!**" e "Já podem separar os celulares", depois os **dois nomes grandes** (o seu em âmbar, o dela em azul) e, se vocês já jogaram, o placar. Só então o tabuleiro 3D se monta e vem o **lobby** |

**Anote no passo 5:** quantos segundos o Poco leva entre "Ana chegou!" e o tabuleiro 3D na
tela, e se a animação da chegada **congela** em algum momento (ela deve continuar se mexendo
enquanto o 3D monta). Um toque na tela pula a chegada.

Se o aviso não aparecer no passo 3: mexa o iPhone devagar alguns centímetros, ou use o leitor
explícito (Central de Controle → **Leitor de Tags NFC**). O QR é o plano B (seção 2).

## 2. Conexão por QR (plano B)

1. Poco: **sair** (no alto da SALA) e de novo **Jogar com alguém**.
2. Poco: toque em **Mostrar QR**. Sobe uma folha "**Sem NFC por perto?**" com o QR,
   **Copiar link** e **Fechar**. Toque **Copiar link**: aparece "Link copiado".
3. iPhone: **Câmera** apontada para o QR → tocar no link → **Entrar** → nome.
4. A folha do QR fecha sozinha e os dois chegam ao lobby, com a mesma chegada da seção 1.
5. Com a folha aberta, o **voltar** do Android fecha a folha (não sai da sala).

## 3. Lobby

1. No alto: **sair**, a engrenagem dos **Ajustes** e o nome do outro com o estado dele
   ("escolhendo · Brinquedo", "baixando as peças", "Ana confirmou"). Não aparece "SALA",
   código nem "ms".
2. Na 1ª vez da sala aparece por uns segundos "**Escolham as peças**".
3. iPhone: em **Suas peças**, escolha **Brinquedo**. Poco: **Clássico** e, em **Tabuleiro**,
   **Mármore**. Enquanto baixa, aparece uma barrinha fina (sem %).
4. **Cada um no seu set | Tudo no meu set** muda só a sua vista.
5. **Pronto** só libera quando as peças dos dois terminarem de baixar. Tocado, vira
   "**Pronto · toque para cancelar**".
6. Os dois tocam **Pronto**: a partida começa nos dois. Na 1ª partida as cores são sorteadas
   (por isso a SALA e o lobby não dizem quem fica com as brancas).

## 4. Partida inteira

Joguem uma partida até o fim que tenha **captura, en passant, roque, xeque, promoção e mate**
(combinem um final rápido se precisar).

1. **De quem é a vez:** não há barras. Quando é a sua, acende uma luz **âmbar na borda de
   baixo** e o seu estado diz "**sua vez**"; quando é a do outro, a luz é **azul-gelo em
   cima** e o estado dele diz "está pensando…". O nome de quem não está na vez fica mais
   apagado, mas não some.
2. **Último lance:** abaixo do seu nome, uma frase com a miniatura da peça: "Ana moveu o bispo
   para e6", "Você tomou o cavalo em f6", "Ana fez o roque pequeno", "Você promoveu um peão a
   dama em h8", "Ana deu xeque com o bispo". Confira nos dois celulares.
3. **Xeque (discreto, como na Mesa):** **só no celular de quem levou o xeque**, uma faixa
   vermelha estreita com "Xeque!" e a peça que deu o xeque ("cavalo em c2") desliza sobre a
   borda do tabuleiro do seu lado, fica ~1 s e some descendo para o seu nome; o tabuleiro **não**
   treme e a tela não pisca. A borda de baixo fica vermelha e o estado diz "sua vez · saia do
   xeque". Com animação Rápida ou Reduzir movimento, sem faixa: só a borda e o texto. O Poco
   **vibra** (o iPhone não).
4. **Captura e mate:** a animação é a do set de cada peça; o som bate com o pouso.
5. **Roque:** toque no rei e depois na casa de destino (ou na torre).
6. **Promoção:** um único toque na casa de promoção abre a folha "**Promover a**" (Dama
   grande, Torre, Bispo e Cavalo com o desenho da peça do seu set; **Cancelar**).
7. **Peças capturadas:** aparecem como desenhos de peça junto do nome de quem capturou, com o
   **+N** de material, igual nos dois celulares.
8. Toque no meio de uma animação: ela pula e o próximo toque funciona.
9. **Dois dedos** no meio da partida (pinça, girar, inclinar, toque duplo): nenhum lance ou
   seleção sem querer. Na 1ª partida aparece uma dica de gestos que some no primeiro toque.
10. **⋯** (canto de cima): folha com **Propor empate** ("Ana decide"), **Desistir** (pede
    confirmação), **Efeito 3D**, **Visão** (Padrão, De cima, Baixa), **Som**, e embaixo
    **Ajustes**, **Histórico** e **Sair da partida**. Com a folha aberta, o tabuleiro sobe um
    pouco. Não aparece **Diagnóstico** (só com `?dev`).
11. **Empate proposto:** quem recebe vê a folha "Ana propõe empate" com **Seguir jogando** e
    **Aceitar empate**, e o estado "propôs empate" abaixo do nome dela; quem propôs vê no ⋯
    "proposta enviada: esperando Ana".

## 4b. Fim da partida (três tempos)

Faça isto **duas vezes**, para cada celular ver uma vitória e uma derrota.

1. **Quem venceu por mate:** "Xeque-mate" grande em âmbar com faíscas; depois "**Você
   venceu**", a linha "Xeque-mate no lance N, com a dama." e o **placar**, com o seu número
   subindo; por fim os botões: **Revanche** (com "agora você joga de pretas/brancas"),
   **Ver o tabuleiro** e **Sair da sala**.
2. **Quem perdeu:** **sem palavra gigante**. O tabuleiro sobe e fica em primeiro plano, com
   uma luz fria; abaixo dele, pequeno, "Xeque-mate no lance N" e "**Ana levou essa.**"; depois
   o placar (menor), com o número **do outro** subindo; por fim uma frase do placar ("6 a 6. A
   próxima desempata.") e os mesmos botões.
3. Desistência: quem desistiu vê "Você desistiu."; quem venceu, sem a palavra "Xeque-mate".
   Empate: "Empate." com o motivo ("combinado", "por afogamento"...).
4. **Pular:** um toque em qualquer lugar durante o fim vai direto ao estado final.
5. **Ver o tabuleiro:** a camada some e aparece a posição final, com o chip **Ver o
   resultado** no pé; tocar nele volta ao resultado. No Poco, o voltar do Android também volta.
6. **Revanche em um toque:** um toca **Revanche**. No outro celular, ainda no fim, aparece
   "**Ana quer revanche**". O que tocou vai ao lobby já em "Pronto · toque para cancelar".
   Quando o outro também toca, a partida começa **sem repetir a chegada**, com as cores
   trocadas e os mesmos sets.
7. O placar diz "**neste celular**": ele soma pelo nome, só o que foi jogado neste aparelho.

## 5. Retomada

Comece outra partida e jogue uns 6 lances.

1. **App morto:** no Poco, abra os **Recentes**, arraste o Xadrez para fora e reabra. O menu
   mostra **Continuar com \<nome\>**: toque. O iPhone volta sozinho, com a **mesma posição**,
   os mesmos sets e as mesmas **peças capturadas**.
   Enquanto o iPhone está fora, o Poco mostra uma pílula azul "Ana caiu da rede…" abaixo do
   nome dela (o tabuleiro fica visível, só mais escuro), "Encostem os celulares de novo ou
   mostre o QR" e o chip **Mostrar QR**. Nada pode cobrir o tabuleiro.
2. **Segundo plano:** mande o app do Poco para a tela inicial por 1 min e volte. A partida
   continua.
3. **Safari recarregado:** recarregue a aba do iPhone. Volta direto ao jogo, sem Entrar.
4. **Modo avião:** iPhone em modo avião por 1 min, **faça um lance nesse tempo**, desligue.
   O lance aparece no Poco **uma vez só**.
5. **Tela bloqueada:** bloqueie o iPhone por 30 s e desbloqueie. A partida continua.
6. **Terceiro aparelho** (se houver): abra o mesmo link `?room=` num 3º celular e entre com
   **outro nome**. Ele vê "sala ocupada" e a partida dos dois não muda.
7. Terminem a partida (desistência serve: ⋯ → **Desistir** → **Desistir**).

## 6. Histórico

1. Abra **Histórico** nos dois: as partidas do teste aparecem com vencedor, motivo, lances e
   duração, e o placar no topo, espelhado entre os dois celulares.
2. No dia seguinte, abra de novo: nenhuma linha pode continuar pendente.

## 7. Polimento (F4)

1. **Créditos** no rodapé do menu: abre a página de créditos (agora com as duas fontes do
   jogo, Bricolage Grotesque e Figtree); **Voltar** volta ao menu. No Poco, o botão voltar do
   Android também volta ao menu (não fecha o app).
2. **Ajustes** (menu, lobby ou ⋯) → **Animação: Rápida**. Jogue uns lances: as animações
   ficam curtas, o som continua batendo com o pouso e nada trava. Volte para **Normal**.
3. **Reduzir movimento:** no iPhone, ligue Ajustes → Acessibilidade → Movimento →
   **Reduzir Movimento**. No jogo, **Ajustes** mostra "no celular agora: ligado"; as peças só
   deslizam (sem pulos nem confete), a chegada e o fim aparecem por esmaecimento, sem onda,
   faíscas nem tremor. No Poco, teste **Reduzir movimento: Ligado** no próprio jogo. Depois
   desligue os dois.
4. **Guardado no aparelho:** mude um ajuste (ex.: **Som** desligado; no Poco, **Vibração**
   desligada), feche o app nos recentes / recarregue o Safari e abra **Ajustes** de novo: a
   escolha continua lá.
5. **Servidor:** com internet boa, criar a sala **não** pode mostrar aviso de servidor. Anote
   quanto tempo levou para a sala ficar pronta. Se aparecer "O servidor do jogo está
   dormindo", anote a hora e mande o diagnóstico.
6. **Travadas e nitidez (diagnóstico):** no Poco, abra o **DIAGNÓSTICO** (5 toques na
   versão) logo depois de chegar à SALA e, de novo, no lobby. Procure no log uma linha
   "tick parado por X s": anote o X e se ela apareceu **na SALA** (acima de 3 s o convite
   por NFC pode expirar; na 0.6 a SALA não monta mais o 3D, então ali não deveria haver
   nenhuma). Na linha "tela", anote o "(3D …)": 2 é o normal; 1.5 ou 1.25 quer dizer que o
   jogo baixou a resolução por lentidão (o passo 4 da seção 7b apaga).

## 7b. Ajustes finos (F4b)

1. **Gire o celular (iPhone):** com a trava de rotação desligada, no lobby e depois no meio
   de uma partida, deite o iPhone. Aparece **Gire o celular** cobrindo tudo. Peça ao Poco para
   fazer um lance nesse tempo e volte o iPhone para em pé: a tela é a mesma de antes e o lance
   do Poco já está lá. No Poco (app) o aviso nunca aparece. Ao digitar o **nome** com o
   teclado aberto, o aviso **não** pode aparecer.
2. **Efeito 3D (lobby):** na linha de baixo do lobby, ao lado de **Histórico**, há o chip
   **Efeito 3D** com uma chave. No iPhone, toque nele: o iOS pergunta se pode usar
   **movimento e orientação** → **Permitir**. A chave liga, aparece o aviso "Efeito 3D
   ligado" e o tabuleiro mexe um pouco quando você inclina o celular. Na partida, **⋯ →
   Efeito 3D** mostra o mesmo estado. Toque no chip de novo: desliga e a câmera volta ao
   lugar. Anote se o pedido de permissão **não** apareceu (se você já negou antes, o chip
   mostra "o iPhone negou": tire o Safari dos recentes, abra o site de novo e toque no chip).
3. **Efeito 3D com Reduzir Movimento:** com o efeito ligado, ligue Ajustes → Acessibilidade
   → Movimento → **Reduzir Movimento** e volte ao jogo. O chip mostra "movimento reduzido",
   o tabuleiro para de mexer ao inclinar e o **⋯** não mostra **Recentralizar**. Desligue o
   Reduzir Movimento: o efeito volta sozinho, sem pedir permissão de novo. No Poco, o mesmo
   com **Ajustes → Reduzir movimento: Ligado**.
4. **Redefinir qualidade:** **Ajustes** (lobby ou ⋯) → linha **Qualidade gráfica**
   (automática), com "agora: 2× (tela …×)" embaixo (e "lembrada: 1,5×" se o aparelho tiver
   guardado uma resolução menor). Toque **Redefinir**: a linha mostra "redefinida" e, se
   havia "lembrada", ela some. Anote o que aparecia antes de tocar, nos dois celulares.

## 7c. Dicas do Oscar (o professor, P1)

Uma partida nova (sem `?dev`: com `?dev` as dicas não têm limite). Cores: âmbar = você,
azul-gelo = o outro.

| # | Quem | Faça | O que deve acontecer |
|---|---|---|---|
| 1 | os dois | olhe à direita de "sua vez" | um botão com **lâmpada** e **Dica · 3**. Na vez de quem joga, o número é âmbar; no outro celular o botão fica apagado (cinza) |
| 2 | quem **não** está na vez | toque no botão | aviso "**A dica só vale na sua vez**". Nada mais acontece |
| 3 | quem está na vez | toque em **Dica · 3** | o botão diz "pensando…" (na 1ª vez pode dizer "abrindo…": baixa o motor, ~1,2 MB). **Anote quantos segundos** até a dica aparecer, e se foi no 4G ou no Wi-Fi |
| 4 | o mesmo | olhe a dica | uma **seta âmbar** cresce da peça até a casa (anel na saída, anel na chegada; a casa amarela do último lance fica mais fraca). O bloco de baixo some e entra um cartão: "**Dica do Oscar · 1 de 3**", o lance por extenso ("Cavalo para f3 (Cf3)") e uma frase curta. O tabuleiro continua tocável fora do cartão |
| 5 | o **outro** | olhe a tela na hora | aviso azul-gelo "**Tiago usou uma dica · 1 de 3**" e, ao lado da cor dele em cima, "**brancas · 1 dica**". **Nenhuma seta** aparece no tabuleiro do outro |
| 6 | quem pediu | toque no **⋯** | o cartão some e a seta fica; a folha tem a linha "**Dicas do Oscar · 2 de 3 restantes**". Feche: o cartão volta |
| 6b | quem pediu | com o cartão aberto, mude a **VISÃO** (⋯) nas 3 posições | o cartão **nunca cobre casa** da sua fileira de baixo nem a seta. Num celular baixo o texto do cartão fica menor e, se precisar, o tabuleiro sobe um pouco e volta no ✕ |
| 7 | quem pediu | toque no **✕** do cartão, depois em **Dica · 2** | o ✕ tira o cartão e a seta; o 2º toque mostra **a mesma dica de novo**, sem gastar (continua "1 de 3", e o outro **não** recebe novo aviso) |
| 8 | quem pediu | jogue qualquer lance | a seta e o cartão somem |
| 9 | quem pediu | na próxima vez, toque em **Dica · 2** e, antes de a dica chegar, jogue um lance | a dica é cancelada **sem gastar** (continua **Dica · 2** na vez seguinte) |
| 10 | o mesmo | use a 2ª e a 3ª dica | depois da 3ª o botão vira "**Sem dicas**" (apagado); tocar nele avisa "**As 3 dicas desta partida acabaram**" |
| 11 | o iPhone | recarregue o Safari no meio da partida | volta à partida sozinho, com o **mesmo** número de dicas (recarregar não devolve dicas) e a marca "· N dicas" do outro |
| 12 | os dois | termine a partida | no FIM o botão e o cartão somem |
| 13 | o Poco | **Reduzir movimento: Ligado** (Ajustes), peça uma dica | a seta e o cartão aparecem só esmaecendo (sem crescer, sem pulsar); "pensando" sem os pontinhos piscando |
| 14 | o Poco | DIAGNÓSTICO (5 toques na versão) depois de algumas dicas | a linha "professor:" mostra "carga … ms", "última … ms … nós": anote os números |

Se o botão ficar apagado com "**Indisponível**" desde o começo, o celular não roda o motor
(iPhone com iOS anterior ao 16.4). Anote o modelo e a versão do iOS.

## 8. Convidado Android (se houver um 2º Android)

1. Repita a seção 1 com o 2º Android no lugar do iPhone (NFC ligado, tela desbloqueada). No
   Android o convite costuma abrir o Chrome direto, sem tocar em aviso.
2. Jogue uns lances e repita a seção 5, passos 3 e 4 (recarregar o Chrome e modo avião).

## Como mandar o diagnóstico

1. Abra o site com `?dev&diag` no fim do endereço
   (ex.: `https://tiagosalviatto.github.io/xadrez/?dev&diag`). No app, toque **5 vezes na
   versão** no rodapé do menu (com `?dev`, também pelo ⋯ → **Diagnóstico** na partida).
2. Repita o que deu errado.
3. **DIAGNÓSTICO → COPIAR LOG** e mande o texto (de um celular ou dos dois).
4. Diga **a seção e o número do passo**, o celular e o que apareceu na tela.

## O que não está no jogo

- Relógio, desfazer e pedir empate por regra (os empates automáticos acontecem sozinhos).
- Dicas: só 3 por partida, só na sua vez, sem conversa com o Oscar, sem jogar contra ele
  (o "Oscar adversário" é uma fase futura). Não dá para desligar o botão de dica ainda.
- Celular na 0.6-f5 jogando com um na 0.7-p1: joga normal, mas o da 0.6 não vê o aviso de
  dica do outro (nem tem o botão).
- iPhone não convida por NFC (só QR). Anfitrião no navegador funciona, mas sem retomada.
- App Android instalado por APK, sem loja.
- Os dois celulares precisam estar no mesmo protocolo de rede (`PROTO`). Versões do jogo
  diferentes com o mesmo `PROTO` jogam juntas; com `PROTO` diferente aparece "versão diferente".
