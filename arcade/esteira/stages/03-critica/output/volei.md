# Crítica: Vôlei de praia (`volei`)

Bonito, lê-se num olhar e a rede é sólida. Não publicaria sem corrigir o 1: metade das bolas não deixa cortar.
Provas em `volei-critica` (rascunho): `dedo.mjs`, `rede.mjs`, `custo.mjs`, `polegar.mjs` = Chrome real, toque por CDP; `sim.mjs`, `longe.mjs`, `tatica.mjs` = gente simulada da casa (`COMUM`); `filme.mjs` = fotos a cada 100 a 150 ms.

## Grave
**1. O peteleco é recusado em cerca de metade das bolas e vira corrida.** `perto()` só aceita a mira a até 0,3 além do alcance. Mais longe, o mesmo gesto move o boneco.

| duelo, dedo real, 60 Hz, gesto 80 px / 90 ms | mirou |
|---|---|
| já embaixo da bola, 250 e 120 ms antes | 29/29 |
| ainda correndo, idem | 1/32 (20 caíram) |
| ainda correndo, sem peteleco | não se aplica (12/28 caíram) |

- No teste, 60 de 121 bolas estavam "longe". Na simulação, 53 a 55% aos 250 ms. Não é só lerdeza: em 54 a 56%, nem quem corre no instante do toque chega a tempo de mirar.
- A diferença de quedas (20/32 contra 12/28) é indício, não prova.
- Repetir: `dedo.mjs 60 140000 longe`; `longe.mjs`.
- Fazer: aceitar o peteleco de qualquer distância quando a bola é minha, guardar a mira até o toque (mergulho vira `RASO`) e manter a corrida de antes do gesto. O risco é o item 3 crescer: resolver os dois juntos.

## Médio
**2. Mira cedo acende a seta e não vale.** A mira dura 480 ms, mas o toque sai 110 ms depois da chegada. Gesto iniciado 600 ms antes: seta acesa em 15/15, corte em 0/15. A 520 ms: 11/15. A 460 e 430 ms: 27/27. Repetir: `dedo.mjs 60 140000 janela`. Fazer: a mira aceita vale até a bola sair.

**3. Corrigir a posição vira corte sem querer.** Embaixo da bola, ajuste de 35 px em 80 ms cortou 5/7; 45 px em 120 ms, 5/5; 25 px em 60 ms, 1/8; 40 px em 160 ms, 0/5. Sai na direção do ajuste e trava as pernas por 600 ms. Repetir: `dedo.mjs 60 70000 corrige`. Fazer: exigir gesto mais longo ou mais rápido que o ajuste, ou mudança clara de direção.

**4. Com 4, a bola é rápida demais e a espera é longa.**
- Aviso entre saber e precisar estar lá: mediana 464 ms, 303 nos 10% piores (duelo: 766 e 508). Do 5º toque em diante o voo mediano fica entre 378 e 430 ms.
- Espera entre bolas minhas: metade até 2,2 s, 10% acima de 10,2 s, 1% acima de 19,6 s. Em 90% dos casos a pessoa passa mais de 10 s sem bola ao menos uma vez na partida; em 44%, mais de 15 s. A regra da casa é 10 s. Com 3: 74% e 20%.
- Quem menos recebe fica com 80% da parte justa (mediana); 57% nas piores partidas.
- Repetir: `sim.mjs 300 base`, `longe.mjs`, `tatica.mjs`. Fazer: piso de voo maior com 4; depois de uns 7 s sem bola, o passe sem mira vai para essa pessoa.

**5. Mergulho automático não custa nada.** Sai sozinho, levanta a bola na própria areia, e dessa bola ninguém cai: 0% em 16 mil, com 2, 3 e 4. Com 4 é o toque mais comum (6312, contra 5595 cortes). Tira drama e escolha. Fazer: bola do mergulho mais baixa ou mais longe do corpo.

**6. Inchar ajuda iguais, não salva o fraco.** Com 2, a virada sobe de 18 para 32%; com 4, de 30 para 42%. Criança simulada vence 3%, 2% e 4% (2, 3 e 4 jogadores); sem inchar, 1%, 4% e 4%. Decisão de produto.

## Leve
**7.** O cartão mostra "Cortar" com uma seta para cima, sem dizer que é na hora da bola.
**8.** Depois do mergulho, a seta e o alvo da próxima bola nascem em cima do corpo caído (`filme/M-q2e0-mergulho.jpg`).
**9.** Página recarregada a 250 ms volta com o relógio uns 300 ms atrasado, ainda assim 4 s depois. É da casca; não mudou o placar.
**10.** Uma queda declarada por quem não é dono é aceita (`rede.mjs 3 forja`). Só importa contra trapaça.

## Está bom
- **Primeira impressão:** alvo, anel que fecha, seta e cor da borda dizem "é minha" já no quadro seguinte ao toque. O "+1" sobre quem bateu e o tombo de quem perdeu explicam o ponto. Minha fatia fica sempre embaixo.
- **Embaixo da bola o gesto funciona:** lento (200 e 300 ms), rápido, lateral, soltando antes, a 60 e 30 Hz (poucas amostras de cada). Depois dele o boneco fica no lugar. Gesto curto (25 a 35 px) falha a 30 Hz: 0/8.
- **Polegar:** com ele a 80% da altura, cobre 0% dos alvos em 393x852 e até 5% em 360x640 (duelo).
- **Rede, 3 celulares, 250 ms, 5% de perda, bola no ar:** dona congela 3 s, recarrega, sai; anfitriã sai; lixo; dois celulares discordando. Placar final igual em todos, nenhum ponto desfeito, nenhum erro de console. A bola sem dono se resolve em cerca de 1 s quando a pessoa sai.
- **Justiça:** com 4, 800 partidas, 25/27/24/24% por lugar. 20 quadros por segundo não tira vitória. Sacar primeiro não decide.
- **Táticas chatas perdem:** no duelo, ficar parado 0%, nunca mirar 22%, sempre o mesmo canto 26%. Todos contra o líder não quebra o jogo.
- **Peso com 4:** 285 mil triângulos, 80 chamadas (Basquete em chamas: 455 mil e 93). CPU 4x mais lenta, 4 páginas juntas: p50 17 ms, p95 50 ms.

## Não verificado
- Celular e polegar de verdade, som, vibração, iPhone, calor. Se inchar parece justo a quem joga.
- Toque real só no duelo contra o computador; com 3 e 4, os números são de gente simulada.
- Aba escondida, dois polegares ao mesmo tempo, 430x932.
- O tempo de quadro usa a placa de vídeo do computador: alerta, não medida.
