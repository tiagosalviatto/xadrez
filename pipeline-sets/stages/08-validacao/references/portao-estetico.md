# Portão estético

As bancadas provam que o set funciona. Este portão pergunta outra coisa: se ele está à altura do jogo. A régua é o Clássico, o set de referência de acabamento. Decide o Tiago, sempre, mesmo quando outra pessoa aprova o resto.

## Montagem (agente)

Três pranchas, PNG, em `output/[slug]/estetico/`. Mesma luz, mesma câmera, mesmo tamanho, sem HUD, uma ao lado da outra (novo à esquerda, Clássico à direita):

1. **Tabuleiro:** captura padrão 1 (posição inicial, Madeira) dos dois sets.
2. **Close:** captura padrão 4 (rei e cavalo) dos dois sets.
3. **Kit:** as 12 miniaturas e a vitrine de cada set, e as miniaturas reduzidas a 22 px sobre o fundo do app.

Na rota D, a régua é o set base, não o Clássico (se o set base for o Clássico, dá no mesmo).

## As 3 perguntas (Tiago)

1. **Está no nível do Clássico?** Acabamento, material, proporção: nada parece rascunho ou "arte de programador".
2. **Parece do mesmo jogo?** Mesma luz, mesmo cuidado, mesmo tamanho de peça; não destoa ao lado dos outros sets.
3. **Dá vontade de escolher?** Na prateleira, entre o Clássico e o Brinquedo, você tocaria neste?

Respostas: `sim` ou `não + uma frase`. Qualquer `não` volta ao estágio que a frase indicar (forma → 02, material → 05, movimento → 06, som → 07), com a frase copiada para `respostas.md` como ajuste.

## Registro no laudo

```
Portão estético: aprovado | devolvido
  nível do Clássico: sim
  mesmo jogo: sim
  vontade de escolher: não, "parece de plástico barato perto do Clássico" -> 05
  por: Tiago, [data]
```
