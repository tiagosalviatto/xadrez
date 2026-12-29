# Batalha naval (`naval`) · receita B

**Núcleo:** adivinhar onde o outro escondeu os barcos, com a dor de ver a bomba cair no seu mar.

## Regra
- Mar 6x6. Frota de 3 barcos de brinquedo: 3, 2 e 2 casas (7 no total), sem encostar.
- **Esconder (até 12 s):** a frota já vem sorteada e válida. Arrastar move, tocar gira. Botão Pronto; se todos tocarem, começa.
- **Turno (8 s):** tocar numa casa do radar atira na hora. Acertou, atira de novo (até 3 seguidas). Tempo esgotado: tiro automático numa casa livre.
- **Com 3 ou 4, a bomba cai na mesma casa de todos os adversários.** Um tiro, até três respostas. Assim todo turno mexe com você e ninguém espera à toa. Com 2 é o clássico.
- Todo tiro é público: o que se sabe do mar de cada um é igual para todos.
- Afundou a frota inteira: sai da mira, mas segue atirando? Não: vira torcida e a partida acelera (turno de 5 s). Vence a última frota boiando. No limite de tempo, mais casas inteiras.

## Tela (igual para 2, 3 e 4)
- Em cima, grande: o **radar**, mar inclinado com casas de ~56 px. Cada casa mostra o resultado por adversário: respingo (água) ou boia na cor e orelha dele (acerto). Barco afundado aparece inteiro, tombado, com bolhas.
- Embaixo, perto da câmera: **meu mar**, menor, com meus barcos e as bombas que levei. Na fase de esconder ele ocupa a tela.
- Mascotes: o meu no canhão; os outros numa fila ao fundo, reagindo. Quem está na vez pula.

## Momento de foto
Bomba inflável listrada sobe do canhão, some no alto, cai com sombra crescendo. Água: coluna de gotas. Acerto: explosão de confete na cor do dono, barco dá um salto e fica com curativo. Afundar: o barco vira devagar, última bolha, faixa curta.

## Rede
Cada um publica a frota ao fim da fase de esconder (fica no dado, não na tela). Estado = frotas + lista numerada de tiros; tudo se calcula disso. Turno parado de quem saiu: o anfitrião atira por ele.

## Robô
Caça e alvo: procura em xadrez, e depois de acertar tenta as vizinhas. `h` baixo esquece acertos e atira ao acaso; pensa de 0,8 a 2,5 s.

## Risco
Leitura do radar com 4 (três respostas por casa). Prova: foto de fim de partida em que se aponta, em 3 segundos, qual barco de quem falta.

Alvo: 90 a 150 s. Sensação: suspense.
