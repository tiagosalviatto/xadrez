# Especificação de perfil novo

Define O QUE o jogador sente e QUANDO, não COMO o código faz (sem números de quadro, nomes de função ou curvas).

Para cada evento do contrato (lance, captura, xeque, mate, montagem, promoção; ver `shared/perfis-movimento.md`, seção 2):

| Campo | Exemplo |
|---|---|
| Sensação em uma frase | "a peça é puxada por um ímã até a casa" |
| Momentos-chave que precisam acontecer | "arranque seco", "encaixe com estalo" |
| Duração aproximada | ~450 ms |
| Partícula | faísca curta no encaixe (nova, exige `fx.js`) |
| Som sincronizado | `land` no encaixe |
| Caminho reduzido | deslize simples de 150 ms |
| Diferença para peso e elástico | "não pula; desliza rente e acelera no fim" |

Mais: o cavalo (pula ou não), como o rei cai no mate, e o que acontece quando a peça de um perfil captura a de outro (cada peça anima no estilo do seu set).

## Pose de VS e reação (para a tarefa de UI)

Não existem no jogo. Descrever para que a tarefa de UI não precise inventar:

| Campo | Pose de VS | Reação |
|---|---|---|
| O que acontece | "o rei gira meia volta devagar e para de frente" | "a peça tocada dá um pulinho" |
| Gatilho | o jogador toca no próprio rei na tela VS | toque longo numa peça própria, no máximo 1 a cada ~3 s |
| Duração | ≤ 1.200 ms | ≤ 1.200 ms |
| Som | som-assinatura do kit | `ui` ou `land` do set |
| Reduzido | pose parada | nada |
| O outro jogador vê? | sim (é o ponto da tela VS) | sim |

O outro jogador só vê se houver mensagem de rede nova, o que muda o `PROTO`. Isso é decisão da tarefa de UI, nunca deste pipeline: aqui só se descreve.