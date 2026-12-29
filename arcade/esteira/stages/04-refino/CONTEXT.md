# 04 Refino

## Entradas
| Fonte | Onde | Por quê |
|---|---|---|
| Achados | `../03-critica/output/<jogo>.md` | o que corrigir |
| Fotos | geradas de novo | o olhar do orquestrador |

## Processo
1. O orquestrador corta os achados que não valem e acrescenta os dele.
2. O construtor corrige (ele tem o contexto). Causa, não sintoma.
3. Repita a bateria da etapa 02, `testes/recarrega.mjs <jogo>` e as provas dos achados.

## Saídas
| Artefato | Onde |
|---|---|
| Lista fechada | `output/<jogo>.md`: corrigido, recusado e por quê |

## Auditoria
| Checagem | Passa se |
|---|---|
| Graves | nenhum aberto |
| Primeira impressão | o orquestrador entende a tela sem ler o plano |
