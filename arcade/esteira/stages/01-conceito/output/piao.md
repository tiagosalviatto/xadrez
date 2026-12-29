# Piões (`piao`, do Spin War) · receita C

**Núcleo:** o pião é pesado e segue o dedo; pegar embalo e bater na hora certa joga o outro para fora da tigela.

## Regra
- Tigela inflável funda, sem parede: passou da borda, caiu.
- Arrastar em qualquer lugar da tela puxa o pião nessa direção (manche relativo, não cobre a ação). Quanto mais longo o arrasto, mais força. O pião tem inércia de verdade.
- Batida: quem vem mais rápido no eixo do choque empurra muito mais. Bater de lado raspa e desvia. Logo após uma batida forte, 0,25 s de pouco controle para quem levou.
- A tigela puxa de leve para o centro: parado é seguro, na borda é perigoso.
- Rodada: o último dentro ganha 1 ponto. Aos 12 s a borda murcha e encolhe até alguém cair. Todos voltam em 1,5 s.
- Fim: 4 pontos com 2; 3 pontos com 3 ou 4. Limite de 120 s.
- Com 3 ou 4 a tigela cresce e os piões nascem em triângulo ou quadrado. Quem empurrou por último antes da queda ganha um brilho (sem ponto).

## Tela
Câmera alta de frente, tigela inteira sempre visível. Cada pião é um brinquedo gordo com o mascote sentado em cima, tonto, orelhas voando. Rastro curto de vento conforme a velocidade. Sombra forte para ler distância da borda. Pontos como estrelinhas ao pé da tigela.

## Momento de foto
O choque: parada de 3 quadros, os dois apertam, faíscas de estrela, um sai girando pela borda, bate na nuvem e some com um "plop".

## Rede
Criar `src/compasso.js`, genérico, para reusar na Capotagem: passo fixo de 1/60; comando com hora, vale 80 ms depois em todos os celulares; guarda 1 s de estados e refaz quando chega comando atrasado; o anfitrião manda uma foto do estado 4 vezes por segundo; a diferença entra suave no visual, nunca na física. Quedas e pontos: o anfitrião confirma, com numeração por rodada. Sem `Math.random` na física.

## Robô
Mira onde o outro vai estar, foge da borda, recua para pegar embalo. `h` muda a antecipação e a hesitação.

## Risco
Batida que "não foi" por causa do atraso. Prova: com 120 ms de atraso e 2% de perda, a posição do outro erra menos de meio pião em 95% dos quadros, a correção na tela nunca salta mais de um quarto de pião, e o anfitrião não ganha mais que 55% de 200 partidas simuladas entre robôs iguais.

Alvo: 60 a 110 s. Sensação: peso e susto.
