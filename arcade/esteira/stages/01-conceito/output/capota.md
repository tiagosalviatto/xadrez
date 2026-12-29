# Capotagem (`capota`, do Crash It) · receita C

**Núcleo:** dois botões, um carrinho com cabeça de fora, e tudo quer virar de ponta-cabeça.

## Regra
- Vista de lado, pista em U com lombada no meio. Metade direita da tela acelera, a esquerda dá ré. No ar, os mesmos botões giram o carro. Os dois juntos: pulo.
- Cabeça tocou em qualquer coisa (chão, carro): estourou. Ponto para quem bateu; sozinho, ponto para cada adversário.
- Quem estourou volta em 1,2 s, piscando por 1 s.
- Fim: 5 pontos com 2; 6 com 3 ou 4. Limite de 100 s.
- A pista alarga com 3 e 4 e ganha uma segunda lombada.

## Tela
Câmera de lado com leve altura, enquadrando todos os carros; botões grandes e translúcidos nos cantos de baixo. Carros infláveis, roda gorda com mola visível, mascote com meio corpo para fora.

## Momento de foto
Um carro no ar, de barriga para cima, prestes a cair sobre a cabeça do outro.

## Rede
`src/compasso.js`, o mesmo dos piões. Física própria: chassi de 4 círculos, duas rodas com mola contra a curva da pista. Estouro confirmado pelo anfitrião.

## Robô
Mantém o carro nivelado no ar e mergulha quando está acima de alguém; `h` muda o tempo de reação.

## Risco
Física nervosa (carro tremendo ou preso). Prova: 10 minutos simulados com comandos ao acaso sem carro parado por mais de 2 s, sem energia crescendo, e mais as provas de rede dos piões.

Alvo: 60 a 100 s. Sensação: gargalhada.
