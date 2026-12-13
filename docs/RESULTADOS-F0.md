# Resultados da F0 (testes em celular)

## F0(a): conexão. Poco X8 Pro (Android 16, WebView 159, APK 0.1) como anfitrião e iPhone 16 como convidado. Data: 2026-12-12.

| Teste | Resultado | Evidência |
|---|---|---|
| Convite NFC com o jogo dentro do APK | **OK.** Leitura NDEF completa (SELECT → CC → NDEF → URL); o iPhone leu 2 vezes no mesmo toque. Convidado na sala ~6 s depois do toque, contando o toque no aviso e a carga da página. | log nativo 22:49:26–27 |
| Convite com a tela SALA parada 2 min | **OK.** O tick em `setInterval` manteve o convite vivo (TTL de 3 s). | relato do Tiago |
| VIBRAR | OK no Poco. iPhone não vibra (limitação da Apple). | relato |
| Anfitrião em segundo plano (Home, 30 s) | O JS **não congela na hora**: roda limitado por ~11 s e depois **congela por completo** (tick parado 25,9 s) até voltar. O WebSocket cai em ~5 s. Ao voltar, o canal reconecta em ~0,2 s e a sala volta sozinha (33,2 s perdidos ao todo). O convidado vê CONEXÃO PERDIDA e volta sozinho. | log 22:49:49 → 22:50:28 |
| `webView.onPause()` congela o JS? | Não imediatamente, mas o efeito prático é o mesmo depois de ~10 s. A premissa da síntese ("congela") e a do crítico ("não congela") estavam ambas meio certas. | idem |

**Consequências para o plano:**
- O desenho "anfitrião fora = pausa sem custo, sem relógio" se confirma: ninguém joga enquanto o anfitrião está fora, e a volta é automática.
- **Ainda não testado:** o Android **matar** o processo do app (ligação longa, pouca memória). É o caso que exige a retomada por `gid` da F2. No 1º teste houve um reinício do app entre 22:35 e 22:38, com causa desconhecida (fechado à mão ou morto pelo sistema).
- **UX a corrigir na F1:** o botão voltar do Android na tela CONECTADO tira o jogador da sala sem confirmar (no 2º teste, a sala foi fechada 2 s depois de reconectar, provavelmente para chegar ao diagnóstico). Na partida, voltar deve pedir confirmação, e o diagnóstico precisa abrir sem sair da tela.

## F0(b): 3D (Poco X8 Pro, APK). 1ª rodada, 2026-12-12

| Teste | Resultado | Decisão |
|---|---|---|
| Render sob demanda | OK: `parado (sem render)` em repouso | segue |
| fps animando (Clássico, DPR 2) | **120 fps, pior quadro 8 ms** (tela de 120 Hz) | desempenho não é problema neste aparelho; falta o iPhone |
| Legibilidade | As pretas ficam ótimas, com brilho. **As brancas ficam difíceis de ver: sem sombra nem brilho (os dois sets)** | luz v2: ambiente mais fraco, luz principal atrás à esquerda e preenchimento fraco à frente; botão LUZ para A/B |
| Toque | **50° melhor que 62°**, acertou todas | câmera padrão = **50°** |
| Giroscópio | **Invertido.** O desejado é o tabuleiro "parado na mesa": levantar o celular (topo para o rosto) deixa a câmera mais rasa, de ~50° para ~38° | sinal da altura trocado, ganho de 0,6 e limite de ±16°; botões ALTURA, LADOS e FORÇA para ajustar no aparelho |

**2ª rodada (Tiago, mesmo dia):** ALTURA MESA, LADOS MESA, FORÇA 0,8. A luz nova resolveu as brancas. O Tiago pediu **câmera em repouso a 39°** e **mínimo de 20°** no giroscópio (o máximo fica em 59°).
- Medido no PC a 393×852: a 39°, as casas têm 42×26 px no centro, 45×31 na fileira de perto e **39×23 no fundo**, cerca de 60% da altura que tinham a 50° (42×38). O teste de toque que passou foi a 50°, então **precisa ser refeito a 39°**.
- A 20°, o tabuleiro fica bem raso e as peças do fundo cobrem as casas de trás. Como o giroscópio congela quando o dedo toca a tela, um toque pode acontecer com a câmera inclinada. Alternativa a avaliar na F1: ao tocar numa peça, a câmera volta suavemente para 39°.
- **3ª rodada:** a 39°, o Tiago acertou todas as casas, com e sem efeito 3D, incluindo cantos e fileira do fundo. **Decisão: câmera padrão de 39°, giroscópio de 20° a 59°, ALTURA e LADOS no modo mesa, força 0,8.** A volta automática para 39° ao tocar não é necessária.
## F0(b) no iPhone 16 (Safari)

- Giroscópio: o pedido de permissão aparece e, depois de permitido, **funciona bem**.
- O fps não foi anotado; não houve queixa de lentidão.

## F0(c): set Brinquedo

- Cavalo visto por trás: **aceitável** (Tiago). Melhorias de silhueta ficam para a F3 se sobrar tempo.

## Veredito da F0

**SEGUIR para a F1.** Os dois riscos que podiam derrubar o projeto (NFC com o jogo dentro do app e legibilidade/desempenho do 3D) passaram no aparelho real. A retomada depois de o Android matar o app continua aberta e fica para a F2.