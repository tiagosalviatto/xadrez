# Esteira de jogos do arcade

Pasta no formato ICM (Interpretable Context Methodology): cada etapa tem uma tarefa, lê só o que precisa e entrega um arquivo para a próxima.

| Pasta | O que é |
|---|---|
| `CONTEXT.md` | Para onde ir conforme a tarefa, e em que etapa está cada jogo |
| `_config/` | Regras fixas da casa: experiência, estética, rede. Mudam raramente |
| `stages/NN-nome/CONTEXT.md` | Contrato da etapa: entradas, processo, saídas, auditoria |
| `stages/NN-nome/output/` | O que a etapa entregou, um arquivo por jogo: `<jogo>.md` |

Regras: um jogo por vez da etapa 02 em diante. Referência só para trás (a etapa 03 lê a 02, nunca o contrário). Cada arquivo tem um dono; os outros apontam para ele. O contrato técnico é `../src/jogos/CONTRATO.md`.

Diferença do ICM original: ele nasceu para conteúdo, então as etapas 03 (crítica) e 05 (publicação com teste no ar) são nossas, e as saídas ficam no git como histórico das decisões.
