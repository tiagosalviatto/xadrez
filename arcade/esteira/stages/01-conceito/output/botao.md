# Futebol de botão (`botao`, do Soccer Pool) · receita B

**Núcleo:** puxar um botão, soltar, e ver a tabela fazer o resto.

## Regra
- Puxar e soltar um botão seu, como na sinuca. Um chute por turno, 10 s. Gol: ponto de quem chutou, bola volta ao meio, a vez vai para quem levou.
- 2: campo com dois gols, 4 botões de cada. 3: campo triangular de cantos redondos, 3 gols, 3 botões. 4: campo quadrado, 4 gols, 3 botões. Cada um defende o seu gol e marca em qualquer outro.
- Contra: tira 1 ponto (nunca abaixo de zero).
- Os botões ficam onde pararam. Bola presa no canto por 2 turnos volta ao meio.
- Fim: 3 gols, ou 180 s (termina o chute em curso).
- Contra a espera: enquanto não é a vez, arrastar o próprio goleiro na linha do gol. O goleiro é um só por pessoa e vale ao vivo.

## Tela
Campo de grama fofa de vinil em listras, bordas infláveis, câmera inclinada, meu gol embaixo. Botões gordos com a orelha do mascote em relevo.

## Momento de foto
Rede do gol estufada, o goleiro esticado no chão, os botões do lado que marcou pulando.

## Rede
Como a sinuca: o chute leva o estado inteiro. A posição dos goleiros é congelada na mensagem do chute, então todos simulam a mesma coisa.

## Robô
Testa chutes no simulador e escolhe; `h` erra o ângulo. Move o goleiro para a linha da bola.

## Risco
Empacar. Prova: 300 partidas simuladas, mediana de 60 a 150 s, menos de 5% acabam sem gol.

Alvo: 90 a 150 s. Sensação: "quase!".
