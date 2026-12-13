# Pipeline de Sets

Transforma os parâmetros visuais de um formulário em um set de peças jogável (peças, movimento, som, kit de UI, tabuleiro opcional) que cabe no orçamento do celular. Todas as saídas ficam em `stages/NN-nome/output/[slug]/`.

## Task Routing

| Task Type | Go To | Description |
|-----------|-------|-------------|
| Briefing | `stages/01-briefing/CONTEXT.md` | Tiago responde o formulário; sai o briefing com slug, modo, rota, paleta e riscos |
| Referências | `stages/02-referencias/CONTEXT.md` | Moodboard, silhuetas das 6 peças em 2D, decisão de forma (pulado na rota D) |
| Fonte da geometria | `stages/03-fonte-geometria/CONTEXT.md` | Rota A (procedural), B (CC0/CC BY), C (IA 3D) ou D (acabamento: geometria de um set existente) |
| Preparo | `stages/04-preparo/CONTEXT.md` | Convenções do jogo nos vértices; `.glb` versionado ou módulo procedural (pulado na rota D) |
| Materiais e paleta | `stages/05-materiais-paleta/CONTEXT.md` | Materiais baratos, banda de luminância, rascunho do kit de UI |
| Movimento | `stages/06-movimento/CONTEXT.md` | Perfil `peso`, `elastico` ou especificação de perfil novo; partículas; pose da mascote |
| Som | `stages/07-som/CONTEXT.md` | 8 sons ZzFX do set e o som-assinatura |
| Validação | `stages/08-validacao/CONTEXT.md` | Bancadas, sets mistos, celular, kit de UI final, portão estético |
| Integração | `stages/09-integracao/CONTEXT.md` | Registry, áudio, testes, créditos, branch `set/[slug]` |

## Shared Resources

| Resource | Location | Contains |
|----------|----------|----------|
| Configuração da fábrica | `_config/CONTEXT.md` | Orçamento, geometria, licenças, aparelhos, calibração no celular |
| Contrato do set | `shared/contrato-setobj.md` | SetObj, BoardDef, registry |
| Movimento | `shared/perfis-movimento.md` | Os eventos (lance, captura, xeque, mate, montagem, promoção, pose de VS, reação), o que é parâmetro e o que é código |
| Som | `shared/vozes-som.md` | Os 8 nomes de som, ordem dos parâmetros ZzFX, vozes atuais, som-assinatura |
| Kit de UI | `shared/kit-ui.md` | Miniaturas PNG, silhuetas SVG, cores-semente OKLCH, pose da mascote, som-assinatura |
| Sets existentes | `shared/catalogo-sets.md` | Identidade do Clássico e do Brinquedo, espaços livres |
| Mapa do código | `shared/codigo-do-jogo.md` | Cada arquivo do jogo que o workspace cita, e quais são criados na F5 |

## Rotas

Os estágios 01 e 05 a 09 são iguais para todo set. O 03 se divide em quatro rotas. A rota D (acabamento) reaproveita a geometria de um set que já está no jogo e troca só o material: pula o 02 e o 04 e é a forma mais barata de ter um set novo. O tabuleiro é um ramo opcional declarado no briefing e tratado nos estágios 03, 04, 05, 08 e 09.
