# Vôlei de praia (`volei`) · receita A com dono da bola

**Núcleo:** correr para baixo da bola gigante e escolher em quem ela cai.

## Regra
- Ilha redonda de areia em fatias iguais: 2 metades, 3 terços, 4 quartos. Cada um defende a sua; todos contra todos.
- Arrastar corre. Chegou embaixo, o toque sai sozinho para cima e para a frente. **Deslizar rápido** na hora corta naquela direção, mais baixo e veloz.
- Caiu na areia de alguém: ponto para quem bateu por último; se foi ele mesmo, cada adversário ganha 1. Fora da ilha conta contra quem bateu.
- Máximo de 2 toques seguidos do mesmo.
- A cada 5 toques a bola acelera um pouco. Nova bola em 1,2 s, para quem sofreu.
- Fim: 5 pontos com 2; 6 com 3 ou 4. Limite de 100 s.

## Tela
Cada celular vê a própria fatia embaixo (câmera girada). Sombra grande e um alvo pulsante onde a bola vai cair: é a informação principal. Rede baixa inflável nas divisas, com um poste no meio.

## Momento de foto
Mergulho de barriga na areia com a bola a um palmo do chão.

## Rede
A bola é uma parábola: um toque = {hora, posição, velocidade, número}. **Quem manda na bola é o dono da fatia onde ela vai cair**, então nunca há disputa por atraso. Queda: ele declara; sem notícia em 1,5 s, o anfitrião declara.

## Robô
Corre para o alvo com atraso por `h`; corta no espaço mais vazio.

## Risco
Bola na divisa. Prova: 500 trocas simuladas com 200 ms de atraso, nenhuma com dois donos ou sem dono.

Alvo: 60 a 100 s. Sensação: "deixa que é minha!".
