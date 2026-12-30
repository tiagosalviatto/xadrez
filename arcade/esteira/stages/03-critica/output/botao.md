# Crítica: Futebol de botão (`botao`)

Com 2, publica depois de corrigir o 3 e o 4. Com 3 e 4, não: o dedo solta e nada acontece, e a seta da mira mente. A rede, a arte e o peso estão bons.

Provas em `C:/Users/tiago.salviatto/AppData/Local/Temp/claude/s/488424871355/scratchpad/botao-critica/`. `sim.mjs` = gente minha (pensa 2 a 6 s, mira por geometria, não usa o robô) nas mesas reais, com 90 ms e 1% de perda. `toque.mjs`, `goleiro.mjs` e `peso.mjs` = Chrome real com toque por CDP; `recarrega.mjs` = Chrome real, jogado pelo robô.

## Grave
**1. Com 3 e 4, soltar não chuta.** Quebra a regra 1 da casa ("nenhuma ação do jogador espera os outros"), a mesma queixa da flecha.

| espera entre soltar e sair | mediana | 1 em 4 passa de | 1 em 10 passa de | pior | acima de 2 s |
|---|---|---|---|---|---|
| 3 pessoas | 0,9 s | 2,0 s | 2,7 s | 3,6 s | 24% |
| 4 pessoas | 1,2 s | 2,2 s | 2,9 s | 3,6 s | 29% |

- Mesmo quem solta por último espera a volta da rede: convidado 285 a 490 ms (3 medidas, Chrome, 90 ms de atraso); anfitrião 70 ms (1 medida).
- Armado é quase igual a mirando: o elástico fica, o goleiro levanta os braços, o tapete acende. Nada diz quem falta (`toque-4-360-p1/armado.jpg`). Dá para mover o goleiro e trocar o chute, só que ninguém conta isso.

**2. Com 3 e 4, a bola não vai para onde a seta aponta.** Cada chute foi repetido sozinho e junto com os outros (300 partidas por linha).

| dos chutes que, sozinhos, pegariam a bola | 3 | 4 |
|---|---|---|
| ainda é o primeiro a tocar nela | 40% | 30% |
| a bola segue o caminho apontado (0,35 s depois) | 7% | 4% |
| era gol sozinho e continua gol no mesmo lugar | 26% | 21% |
| gols em que o autor mirava aquele gol | 37% | 33% |

- Foto: `todos-mirando-4.jpg` aponta para cima à direita; em `quatro-4-0.jpg` a bola desceu para a esquerda, para perto do meu gol.
- Vitória de quem joga bem contra medianos: 63% com 2 (justo 50), 42% com 3 (justo 33), 31% com 4 (justo 25; margem de uns 4 pontos). Ao acaso com 4: 15%.
- Não é sorteio puro: quem calcula os elásticos dos outros e solta por último vence 46% com 4. Mas isso é um simulador, não uma pessoa, e premia justamente fazer os outros esperar.

**Alternativa mais simples para 1 e 2: soltou, saiu.** Um chute por vez, sem ordem fixa. Mesa parada: quem soltar primeiro chuta na hora. Depois, recarga de uns 8 s só para quem chutou, mostrada no anel. Testei numa cópia de `botao-mesa.js` (`mkalt.mjs`, pasta `B8000`):

| | hoje (3 / 4) | soltou, saiu (3 / 4) |
|---|---|---|
| espera ao soltar, mediana | 0,9 / 1,2 s | 0 / 0 |
| bola segue a seta | 7 / 4% | 98 / 98% |
| ao acaso vence, com 4 | 15% | 7% |
| quem joga bem vence, com 4 | 31% | 32% |
| partida mediana | 91 / 96 s | 72 / 82 s |
| entre dois chutes meus, mediana | 7,3 / 7,6 s | 13,5 / 14,5 s |

O que custa:
- Chutes mais raros por pessoa. Entre um e outro, sobra o goleiro.
- A mesa muda enquanto a pessoa mira, e ela tem de refazer.
- Quem pensa rápido ganha vantagem: 43 / 31% contra 36 / 25% hoje.
- Dois soltando quase juntos: 1 a 4% dos chutes perdem a corrida. O perdedor não pode sumir: entra na fila e sai em seguida. A mesa já resolve "vale o mais cedo"; falta a fila, o anel e tirar o "armado".
- Não melhora a vantagem do bom sobre o mediano. Melhora a leitura e pune o acaso.

Descartei: turnos fixos (20,8 s medianos entre chutes meus com 4) e pavio de 1,5 s após o primeiro armar (mediana da espera sobe para 1,6 s e a seta continua mentindo).

## Médio
**3. A regra da bola presa está desligada.** Em `botao-regra.js`, linha 107, um comentário no meio da linha engoliu o `if (u >= 2) { volta = 'parada' ... }`. Bola parada por 5 turnos: nada acontece (`parada.mjs`). Com 2, 41% das partidas simuladas têm bola parada por 2 turnos ou mais, e o pior caso foi 5; com 4, 1%. Se o item 1 mudar, passa a pesar com 3 e 4 também (37 a 49%). Fazer: quebrar a linha depois do comentário e criar um teste. Na cópia corrigida, 0% e a partida mediana vai de 116 para 108 s (diferença pequena, pode ser acaso).

**4. O goleiro ao vivo quase não obedece.** Há cerca de 0,54 s entre o aviso e o toque da bola, e o goleiro arranca devagar (`ac` 9,5).

| reação da pessoa | anda | alcança até (meia trave = 1,9) |
|---|---|---|
| 0,25 s | 0,60 | 1,37 |
| 0,30 s | 0,44 | 1,21 |
| 0,40 s | 0,20 | 0,97 |

- A conta usa 0,60 s; na tela foi pior. Dedo real indo ao ponto certo: 5 defesas em 22 bolas; sem dedo, 2 em 6. Com 0,25 s ele andou 0,22 no melhor caso com 2, e 0,36 com 4. Amostra pequena, mas a direção bate com a conta.
- Quem defende é a posição de antes. A câmera lenta promete uma defesa que o dedo não faz.
- Fazer: `ac` perto de 24 e `vel` 4,2. Na simulação as defesas sobem de 77 para 81% (2 pessoas) e de 68 para 78% (4), sem alongar a partida com 2 (118 s) e com +9 s com 4.

**5. Com 3 e 4, o mesmo arrasto faz duas coisas.** Arrastar de lado no meio do campo, em 360x640: antes de armar vira chute com 94% da força; depois de armar move o goleiro (1,14 para -1,51). Com 3 e com 4, anfitrião e convidado. O cartão só diz "Mover o goleiro". Fazer: puxão só a partir de perto de um botão meu (uns 60 px); o resto é goleiro, sempre.

**6. Trocar o chute exige acertar 46 px.** Pegando a 55 px do botão, o chute não muda e a pessoa não é avisada. Some junto com o "armado" se o item 1 for feito.

## Leve
**7.** Com 4, os gols dos lados saem cortados da tela: a rede e parte do confete do gol ficam fora (`f430/4-gol.jpg`).
**8.** A bola dourada tem quase a cor dos botões do Faísca (`f360/4-fim.jpg`).
**9.** Com 4, 60 chamadas de desenho com todos mirando: no limite, sem folga.

## Está bom
- **Câmera lenta não cansa:** 13 a 15 vezes e 5,8 a 7,8 s somados por partida, cerca de meio segundo cada; no meu gol, 4 a 6 vezes. Entende-se: tapete pisca, câmera aproxima.
- **Leitura:** o que é meu fica embaixo, com orelha e cor; anel mostra a vez e o tempo. Placar claro. Nada parece inacabado.
- **Dedo:** armar, trocar, toque curto que não desfaz, mover o goleiro armado, sair por baixo e por cima da tela, dois dedos em dois botões: certos com 3 e 4. Toque cancelado pelo sistema não chuta.
- **Botão errado:** botões de 37 a 40 px em 360 de largura, mas o toque pega o mais próximo. Com desvio típico de 12 px, erro de 0,5% ou menos (calculado sobre posições de partidas, não com dedo).
- **Recarregar** com 3 e 4, anfitrião e convidado (1 partida cada): placar final igual em todos, sem erro. Voltou em 1,4 e 2,7 s com 4; em 12,5 s com 3, com dois Chromes abertos ao mesmo tempo, provável carga da máquina.
- **Peso com 4**, contado no WebGL: 221 mil triângulos mirando, 237 mil no máximo; 60 chamadas.
- **Partida:**

| | 2 | 3 | 4 |
|---|---|---|---|
| duração mediana | 118 s | 91 s | 96 s |
| gols | 4,0 | 4,6 | 4,9 |
| decididas pelo relógio | 17% | 0% | 1% |
| ao acaso vence | 14% | 16% | 15% |
| vitória por lugar | 53/47 | 36/37/27 | 26/24/26/24 |

Lugar: outra leva de 400 partidas deu 39/29/32 com 3 e 24/27/26/24 com 4. O lugar fraco muda de uma leva para outra, então não vejo vantagem fixa.

## Não verificado
- Celular de verdade, gente de verdade, iPhone, som. O modelo de gente é meu: as porcentagens de vitória são o ponto mais fraco; os itens 1 e 2 dependem menos dele.
- Dedo e recarga com atraso de 250 ms e 5% de perda; aba escondida; anfitrião que sai de vez.
- Durante os testes, outra sessão alterou `src/app.js`, `src/sala.js` e outros jogos. Os arquivos `botao*` não mudaram.
