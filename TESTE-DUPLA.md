# Teste em dupla do MVP

**Para que serve:** conferir o jogo inteiro com dois celulares reais: o **Poco X8 Pro**
(anfitrião, no app Android) e o **iPhone 16** (convidado, no Safari). Leva uns 40 min.

Site: **https://tiagosalviatto.github.io/xadrez/**. Se algo falhar, veja
[Como mandar o diagnóstico](#como-mandar-o-diagnóstico) no fim.

---

## 0. Preparação (uma vez)

1. No **Chrome do Poco**, abra **https://tiagosalviatto.github.io/xadrez/android/apk/xadrez.apk**
   → **Baixar mesmo assim** → abrir → **Instalar** (instala por cima da versão antiga, sem
   perder nada).
2. Na tela inicial do Poco, o ícone do **Xadrez 3D** deve ser um **cavalo dourado** sobre
   fundo escuro quadriculado (o antigo era um cavalo branco).
3. Poco: **NFC ligado**. iPhone: desbloqueado, fora da Câmera e da Wallet.
4. Feche o app do Poco nos recentes e abra de novo; recarregue o Safari do iPhone.
5. No rodapé do menu, os **dois** mostram **v0.5-f4b** (o Poco mostra também **· app 0.5**).
   Se um ainda mostrar a versão antiga, espere uns minutos e repita o passo 4: o site guarda
   cache por até 10 min.

## 1. Conexão por NFC

| # | Poco (app) | iPhone (Safari) | O que deve acontecer |
|---|---|---|---|
| 1 | **JOGAR COM ALGUÉM** → nome → **COMEÇAR** | | Tela **SALA** com código, QR e **ENCOSTE O OUTRO CELULAR** |
| 2 | Deixar a tela parada uns 10 s | | O convite continua valendo com a tela parada |
| 3 | Encostar **costas com costas** por ~2 s (topo da traseira do iPhone no meio da traseira do Poco) | | No iPhone aparece um **aviso de NFC** com o site |
| 4 | | Tocar no aviso | Abre **CONVITE · SALA XXXXXX** |
| 5 | (nada: o app continua na tela) | **ENTRAR** → nome → **COMEÇAR** | Enquanto carrega, peças em CSS se alinham no iPhone. Depois, os **dois** montam o tabuleiro juntos (~2 s) e vão para o **lobby** |

Se o aviso não aparecer no passo 3: mexa o iPhone devagar alguns centímetros, ou use o leitor
explícito (Central de Controle → **Leitor de Tags NFC**). O QR é o plano B (seção 2).

## 2. Conexão por QR (plano B)

1. Poco: **SAIR DA SALA** e de novo **JOGAR COM ALGUÉM**.
2. iPhone: **Câmera** apontada para o QR → tocar no link → **ENTRAR** → nome.
3. Os dois chegam ao lobby.

## 3. Lobby

1. iPhone: escolha **BRINQUEDO**. Poco: **CLÁSSICO** e **MÁRMORE**.
2. Cada celular mostra o status do outro ("escolhendo", "carregando N%", "✓ PRONTO").
3. O **PRONTO** só libera quando as peças dos dois terminarem de baixar.
4. Os dois tocam **PRONTO**: a partida começa nos dois, com as cores sorteadas.

## 4. Partida inteira

Joguem uma partida até o fim que tenha **captura, en passant, roque, xeque, promoção e mate**
(combinem um final rápido se precisar).

1. **SUA VEZ** aparece só em quem deve jogar; o lance aparece no outro celular.
2. **Captura, xeque e mate:** a animação é a do set de cada peça; o som bate com o pouso;
   o Poco **vibra** (o iPhone não vibra: limitação da Apple).
3. **Roque:** toque no rei e depois na casa de destino (ou na torre).
4. **Promoção:** um único toque na casa de promoção já abre o seletor.
   **Peças capturadas:** a cada captura (inclusive en passant e promoção com captura), a peça
   aparece junto da barra de quem capturou, com o **+N** de material, igual nos dois celulares.
5. Toque no meio de uma animação: ela pula e o próximo toque funciona.
6. **Dois dedos** no meio da partida (pinça, girar, inclinar, toque duplo): nenhum lance ou
   seleção sem querer.
7. **VISÃO:** troque entre PADRÃO, DE CIMA e BAIXA.
8. **⋯ → AJUSTES → SOM** desliga e liga os sons.
9. **Mate:** o rei tomba e aparece o cartão de fim, com o motivo e o **placar** entre os dois.
10. **JOGAR DE NOVO:** volta ao lobby, sem repetir a cerimônia, com as cores trocadas.

## 5. Retomada

Comece outra partida e jogue uns 6 lances.

1. **App morto:** no Poco, abra os **Recentes**, arraste o Xadrez para fora e reabra. O menu
   mostra **CONTINUAR COM \<nome\>**: toque. O iPhone volta sozinho, com a **mesma posição**,
   os mesmos sets e as mesmas **peças capturadas** nas barras.
2. **Segundo plano:** mande o app do Poco para a tela inicial por 1 min e volte. A partida
   continua.
3. **Safari recarregado:** recarregue a aba do iPhone. Volta direto ao jogo, sem ENTRAR.
4. **Modo avião:** iPhone em modo avião por 1 min, **faça um lance nesse tempo**, desligue.
   O lance aparece no Poco **uma vez só**.
5. **Tela bloqueada:** bloqueie o iPhone por 30 s e desbloqueie. A partida continua.
6. **Terceiro aparelho** (se houver): abra o mesmo link `?room=` num 3º celular e entre com
   **outro nome**. Ele vê "sala ocupada" e a partida dos dois não muda.
7. Terminem a partida (desistência serve: ⋯ → **DESISTIR**).

## 6. Histórico

1. Abra **HISTÓRICO** nos dois: as partidas do teste aparecem com vencedor, motivo, lances e
   duração, e o placar no topo.
2. No dia seguinte, abra de novo: nenhuma linha pode continuar **PENDENTE**.

## 7. Polimento (F4)

1. **CRÉDITOS** no rodapé do menu: abre a página de créditos; **VOLTAR** volta ao menu. No
   Poco, o botão voltar do Android também volta ao menu (não fecha o app).
2. **AJUSTES** (menu, lobby ou ⋯) → **ANIMAÇÃO: RÁPIDA**. Jogue uns lances: as animações
   ficam curtas, o som continua batendo com o pouso e nada trava. Volte para **NORMAL**.
3. **Movimento reduzido:** no iPhone, ligue Ajustes → Acessibilidade → Movimento →
   **Reduzir Movimento**. No jogo, **AJUSTES** mostra "no aparelho agora: ligado" e as
   peças só deslizam (sem pulos nem confete). No Poco, teste **MOVIMENTO REDUZIDO: LIGADO**
   no próprio jogo. Depois desligue os dois.
4. **Guardado no aparelho:** mude um ajuste (ex.: **SOM** desligado; no Poco, **VIBRAÇÃO**
   desligada), feche o app nos recentes / recarregue o Safari e abra **AJUSTES** de novo: a
   escolha continua lá.
5. **Servidor:** com internet boa, criar a sala **não** pode mostrar aviso de servidor. Anote
   quanto tempo levou para a sala ficar pronta. Se aparecer "o servidor do jogo está
   dormindo", anote a hora e mande o diagnóstico.
6. **Travadas e nitidez (diagnóstico):** no Poco, abra o **DIAGNÓSTICO** (5 toques na
   versão) logo depois de chegar à SALA e, de novo, no lobby. Procure no log uma linha
   "tick parado por X s" depois de "vista 3D montada": anote o X (acima de 3 s o convite
   por NFC pode expirar). Na linha "tela", anote o "(3D …)": 2 é o normal; 1.5 ou 1.25
   quer dizer que o jogo baixou a resolução por lentidão (só fica guardado no aparelho se a
   lentidão se confirmar; o passo 4 da seção 7b apaga).

## 7b. Ajustes finos (F4b)

1. **Gire o celular (iPhone):** com a trava de rotação desligada, no lobby e depois no meio
   de uma partida, deite o iPhone. Aparece **GIRE O CELULAR PARA JOGAR** cobrindo tudo.
   Peça ao Poco para fazer um lance nesse tempo e volte o iPhone para em pé: a tela é a
   mesma de antes e o lance do Poco já está lá. No Poco (app) o aviso nunca aparece. Ao
   digitar o **nome** com o teclado aberto, o aviso **não** pode aparecer.
2. **Chip EFEITO 3D (lobby):** na linha de cima do lobby (ao lado de **SALA** e do ms) há
   o botão **EFEITO 3D: DESLIGADO**. No iPhone, toque nele: o iOS pergunta se pode usar
   **movimento e orientação** → **Permitir**. O chip vira **EFEITO 3D: LIGADO**, aparece o
   aviso "EFEITO 3D LIGADO" e o tabuleiro mexe um pouco quando você inclina o celular. Na
   partida, **⋯** mostra o mesmo estado. Toque no chip de novo: desliga e a câmera volta ao
   lugar. Anote se o pedido de permissão **não** apareceu (se você já negou antes, o chip
   mostra **NEGADO**: tire o Safari dos recentes, abra o site de novo e toque no chip).
3. **Efeito 3D com Reduzir Movimento:** com o efeito ligado, ligue Ajustes → Acessibilidade
   → Movimento → **Reduzir Movimento** e volte ao jogo. O chip mostra **EFEITO 3D:
   DESLIGADO (movimento reduzido)**, o tabuleiro para de mexer ao inclinar e o **⋯** não
   mostra **RECENTRALIZAR**. Desligue o Reduzir Movimento: o efeito volta sozinho, sem pedir
   permissão de novo. No Poco, o mesmo com **AJUSTES → MOVIMENTO REDUZIDO: LIGADO**.
4. **REDEFINIR qualidade:** **AJUSTES** (lobby ou ⋯) → linha **QUALIDADE GRÁFICA:
   AUTOMÁTICA**, com "agora: 2× (tela …×)" embaixo (e "lembrada: 1,5×" se o aparelho tiver
   guardado uma resolução menor). Toque **REDEFINIR**: a linha mostra "redefinida" e, se
   havia "lembrada", ela some. Anote o que aparecia antes de tocar, nos dois celulares.

## 8. Convidado Android (se houver um 2º Android)

1. Repita a seção 1 com o 2º Android no lugar do iPhone (NFC ligado, tela desbloqueada). No
   Android o convite costuma abrir o Chrome direto, sem tocar em aviso.
2. Jogue uns lances e repita a seção 5, passos 3 e 4 (recarregar o Chrome e modo avião).

## Como mandar o diagnóstico

1. Abra o site com `?dev&diag` no fim do endereço
   (ex.: `https://tiagosalviatto.github.io/xadrez/?dev&diag`). No app, toque **5 vezes na
   versão** no rodapé do menu, ou use ⋯ → **DIAGNÓSTICO** na partida.
2. Repita o que deu errado.
3. **DIAGNÓSTICO → COPIAR LOG** e mande o texto (de um celular ou dos dois).
4. Diga **a seção e o número do passo**, o celular e o que apareceu na tela.

## O que não está no MVP

- Relógio, desfazer e pedir empate por regra (os empates automáticos acontecem sozinhos).
- iPhone não convida por NFC (só QR). Anfitrião no navegador funciona, mas sem retomada.
- App Android instalado por APK, sem loja.
- Os dois celulares precisam estar no mesmo protocolo de rede (`PROTO`). Versões do jogo
  diferentes com o mesmo `PROTO` jogam juntas; com `PROTO` diferente aparece "versão diferente".
