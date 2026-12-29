# Rede: três receitas

Atraso de 60 a 250 ms, picos, 1% de perda, até 8 mensagens por segundo por pessoa. O anfitrião pode mudar a qualquer momento. Escolha a receita no conceito.

| Receita | Quando | Como | Exemplo |
|---|---|---|---|
| **A. Fatos** | cada um age no seu | cada celular manda seus lances com a hora da sala; todos calculam o mesmo placar | `arco.js`, `trombada.js` |
| **B. Turno** | uma ação por vez | lance numerado que carrega o estado; simulação idêntica em todos | `sinuca.js` + `sinuca-fisica.js` |
| **C. Compasso** | corpos que se empurram ao vivo | `src/compasso.js`: passo fixo, comando vale 80 ms depois para todos (inclusive para o dono), refaz o passado quando chega atrasado, anfitrião corrige | `piao.js` |

Sempre: a regra num arquivo puro `<jogo>-regra.js` (sem tela, sem relógio, sem rede), testado no node. Lista inteira em vez de diferença: a perda se cura na mensagem seguinte. Valide tudo que chega.
