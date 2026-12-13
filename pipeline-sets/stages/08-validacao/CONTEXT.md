# Estágio 08: Validação, kit de UI final e portão estético

Prova que o set funciona no jogo (convenções, orçamento, leitura sozinho e misturado, toque, celular, movimento, som), fecha o kit de UI e passa pelo portão estético: lado a lado com o Clássico, aprovado pelo Tiago. Sem laudo e portão aprovados não há integração.

## Inputs

| Source | File/Location | Section/Scope | Why |
|--------|--------------|---------------|-----|
| Previous stage | `../05-materiais-paleta/output/[slug]/set/` e `kit/` | set final e rascunho do kit | O que é testado |
| Previous stage | `../06-movimento/output/[slug]/movimento.md` | Full file | Perfil, partículas, pose da mascote |
| Previous stage | `../07-som/output/[slug]/voz.js` e `bancada-som.html` | Full file | Voz e som-assinatura |
| Previous stage | `../01-briefing/output/[slug]/briefing.md` | "Modo", "Rota", tema | Checkpoints pulados a mostrar; o que o set prometeu |
| Config | `../../_config/orcamento-tecnico.md` | Full file, incluindo a seção 9 | Limites e o que já foi calibrado |
| Config | `../../_config/convencoes-geometria.md` | Full file | Checagens de forma |
| Config | `../../_config/dispositivos-referencia.md` | Full file | Aparelhos, câmera, capturas padrão |
| Shared | `../../shared/kit-ui.md` | Full file | Formato e checagens do kit |
| Shared | `../../shared/catalogo-sets.md` | tabela de sets | Contra quem testar a mistura |
| Reference | `references/checklist-validacao.md` | Full file | Os testes, com como medir e para onde voltar |
| Reference | `references/bancadas.md` | Full file | Cópia de trabalho, `asset-test`, `view-test` |
| Reference | `references/portao-estetico.md` | Full file | Montagem do lado a lado e as 3 perguntas |

## Process

1. Montar uma cópia de trabalho do repo (worktree ou pasta temporária) com o set enxertado no manifesto (e, na rota A, as 2 linhas do `PROCEDURAL` no registry), sem commit. O repo principal não é tocado. A bancada genérica (`dev/asset-test.html`) pega o set sozinha; `dev/view-test.html?cenarios&sets=[slug],classico` e `&sets=brinquedo,[slug]` rodam os cenários com ele. O `?pickcheck` roda no boot com o Brinquedo e ignora `?sets`: aplicar o combo e chamar `view3d.pickCheck()`.
2. Se a seção 9 do orçamento estiver vazia, pedir o `calibrar` ao Tiago (pode correr em paralelo); até lá, itens de tempo e banda saem "não calibrado".
3. **Automático (PC):** blocos A e D do checklist.
4. **Orçamento:** tabela com os números medidos (triângulos, bytes, texturas, famílias, draw calls).
5. **Leitura:** capturas padrão, as 4 mistas e as versões em cinza; luminância mediana de cada set no mesmo quadro (bloco C).
6. **Celular:** bloco E no {{ANDROID_REFERENCIA}} e no iPhone.
7. **Kit de UI final:** refazer as miniaturas se o material mudou depois do 05; renderizar a vitrine com a pose do 06; juntar o som-assinatura do 07; rodar as checagens da seção 3 de `shared/kit-ui.md`.
8. **Portão estético:** montar o lado a lado com o Clássico (`references/portao-estetico.md`). Se o Clássico ainda não tem kit, rodar `só kit classico` antes.
9. **[Checkpoint]** Mandar o laudo ao {{APROVADOR}} e o portão estético ao Tiago, juntos. Modo rápido: o laudo traz também o que os checkpoints pulados (02, 05, 06, 07) teriam mostrado.
10. Gravar as decisões em `laudo.md`. Rodar o Audit. Falha volta ao estágio indicado no checklist. Portão estético **pendente** (Tiago ausente) não é falha: o laudo registra a leitura provisória do agente e o 09 só pode integrar em modo dev (ver 09).

## Checkpoints

Existe nos dois modos.

| After Step | Agent Presents | Human Decides |
|------------|---------------|---------------|
| 8 | Laudo (orçamento medido, 4 capturas mistas em cor e cinza, números do celular, passou e falhou) e o lado a lado com o Clássico (capturas e kits) | Laudo: aprovar, aprovar com ressalva escrita ou devolver a um estágio. Portão: o Tiago responde as 3 perguntas |

## Audit

| Check | Pass Condition |
|-------|---------------|
| Automático | `__assetTest.ok === true` com o set novo no registry |
| Orçamento | nada em "Bloqueio"; acima da "Meta" com justificativa; tempo e banda calibrados ou marcados "não calibrado" |
| Mistura | nas 4 capturas mistas, alguém de fora diz de quem é cada peça e qual é o tipo |
| Celular | pré-aquecimento e construção dentro do teto, medidos no aparelho |
| Kit | todas as checagens da seção 3 de `shared/kit-ui.md` |
| Portão estético | as 3 respostas do Tiago registradas; qualquer "não" devolve o set com a nota dele |
| Capturas | todas as capturas padrão e as do lado a lado presentes |

## Outputs

| Artifact | Location | Format |
|----------|----------|--------|
| Laudo | `output/[slug]/laudo.md` | Checklist preenchido, medidas, `Decisão:` e `Portão estético:` (conclui o estágio) |
| Capturas | `output/[slug]/capturas/` | PNG 393 × 852, cor e cinza |
| Lado a lado | `output/[slug]/estetico/` | As montagens do portão estético |
| Kit de UI final | `output/[slug]/kit/` | `kit.md`, `silhuetas.svg`, `mini-*.png`, `vitrine.png` |
