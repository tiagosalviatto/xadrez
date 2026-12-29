# Refino: Vôlei de praia (`volei`)

Números de gente simulada (`COMUM`: reação 250 ms, mira em 60% das bolas) em `testes/volei.test.mjs`; dedo real por CDP em `testes/volei-dedo.mjs [2|4]` (`HZ=30` imita tela lenta).

## Corrigido
| Achado | O que mudou | Medida |
|---|---|---|
| 1, 2, 3. Peteleco recusado, seta mentirosa, corte sem querer | Peteleco é traço rápido que **termina com o dedo saindo**. Vale de qualquer distância, desde 0,35 s antes de a bola ser minha até o toque; fica guardado e a seta fica acesa. Depois dele o boneco corre sozinho até alguém voltar a guiar. Traço rápido sem soltar é direção. | 35 de 35 petelecos alcançados viraram o toque mirado (20 com 2 pessoas, 11 deles a 30 Hz; 15 com 4), cedo, correndo, no último instante e antes de a bola ser minha; 0 cortes sem querer em 15 bolas só corridas ou corrigidas |
| Traço do peteleco desviava a corrida | Com a bola vindo, traço muito rápido só vira direção se o dedo ficar mais 0,1 s | idem |
| 4. Aviso curto com 4 | Voos mais altos, corrida e alcance menores na mesma proporção da ilha | mediana 464 → 750 ms |
| 4. Espera longa com 4 | Sem mira, a bola e o saque vão para quem espera há mais tempo; o computador também pesa isso. A mira da pessoa não é desviada (saiu a atração de 30°). | mais de 10 s: 90% → 31% das partidas de cada pessoa; mais de 15 s: 44% → 0% |
| 5. Mergulho de graça | Com 2 e 3, a bola sobe para longe do corpo, a pessoa fica 0,5 s de barriga e não pode mergulhar de novo. A mira guardada vale no toque seguinte. | bola perdida: 19% com 2, 21% com 3 (era 0%) |
| Muito bom ganhava 90% no duelo | Alcance maior para todos (1,27), rali que acelera mais, mergulho com preço | 82% |
| Tela com 3 e 4 | Bonecos e bola 25% maiores, câmera mais alta, ilha mais baixa; inteira em 360x640 | fotos |
| Peso com 4 | Rosto de cada boneco em poucas peças leves, palmeiras juntas, grãos parados não desenham | 285 → 192 mil triângulos; 80 → 55 chamadas |
| 8. Alvo em cima do corpo caído | A bola do mergulho sobe para longe | fotos |
| 7. Cartão | "Mirar e bater" | |

Achado meu nesta rodada: com o mergulho custando caro, celular a 30 quadros passou a vencer 64 a 70% contra um de 60, porque decidia mais tarde. O corpo e os toques agora andam em passos de 1/120 s com hora própria: 20 quadros vence 52%, 30 vence 51% (400 partidas cada).

## Diferente do pedido
- **Com 4, o mergulho não levanta na própria areia.** Dois toques seguidos da mesma pessoa deixavam os outros parados: mais de 10 s em 60 a 90% das partidas. Ele manda a bola longe, alta e lenta, para o lado mirado ou para quem espera mais. O preço é a barriga na areia e a bola fácil para o outro; não há bola perdida para medir.
- A espera com 4 depende de quanto as pessoas miram, porque a mira é respeitada: 3% se miram em 30% das bolas, 31% em 60%, 53% se miram em todas.

## Recusado
| Achado | Por quê |
|---|---|
| 6. Inchar não salva o fraco | decisão de produto; continua igual |
| 9. Relógio atrasado ao recarregar | é da casca, não muda o placar |
| 10. Queda declarada por quem não é dono | só importa contra trapaça |

## Demais números
- Duração mediana 78, 78 e 67 s; toques por rali 6, 6 e 6. Fim em 5, 4 e 3 pontos.
- Lugares, 750 partidas: 32/36/32% com 3; 25/27/23/26% com 4.
- Rede (60, 200 e 250 ms com 5% de perda; mais de 500 bolas em cada caso): nada desfeito, mesmo placar.
- Quadro p95 de 17 ms com 2, 3 e 4 páginas.

## Fraco
- Nenhuma pessoa jogou. Rever no celular: 0,36 px/ms (velocidade mínima do peteleco) e o 0,1 s de espera.
- O computador ficou desigual: `h` 1 vence 0,45 em 85% (a casa quer uns 70), e a pessoa comum vence o mais forte em 78%. Três ajustes tentados pioraram um lado ou o outro.
- Com 2, cerca de metade das bolas do dedo de teste cai; não serve para medir dificuldade.
