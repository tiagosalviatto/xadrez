# Estágio 06: Movimento, partículas e pose da mascote

Decide como o set se move em cada evento do contrato (lance, captura, xeque, mate, montagem, promoção), com o que é parâmetro e o que exige código separados; escreve a pose da mascote para o kit de UI e a especificação da pose de VS e da reação para quando essas telas existirem.

## Inputs

| Source | File/Location | Section/Scope | Why |
|--------|--------------|---------------|-----|
| Previous stage | `../01-briefing/output/[slug]/briefing.md` | "Movimento", "Partículas", "Mascote", personalidade, "Modo" | O pedido |
| Previous stage | `../05-materiais-paleta/output/[slug]/materiais.md` | Full file | Material pesado ou leve muda o movimento esperado |
| Shared | `../../shared/perfis-movimento.md` | Full file | Eventos, parâmetro vs código, pose da mascote |
| Config | `../../_config/orcamento-tecnico.md` | seção 7 | Durações e partículas |
| Reference | `references/spec-perfil.md` | Full file | Formato da especificação de perfil novo, pose de VS e reação |

## Process

1. Perfil: `peso` ou `elastico` pedido → confirmar que combina com o material. Rota D: começar pelo perfil do set base.
2. Ajustes em palavras (P9) → traduzir para os botões `tune` (`TUNE_LIMITS` em `src/view/motion.js`: `arco`, `inclinacao`, `duracao`, `tremor`, `quique`, `mateDuracao`) ou, quando o pedido não cabe neles ("pouso mais seco", "ressonância"), para os números do próprio estilo (`move.spring`, `move.wobble*`, `check.ms`...: `STYLES` em `motion.js`). Os dois são parâmetro, não código. Medir as durações com `measureProfile` (a bancada `dev/asset-test.html` faz isso por set).
3. "Novo" (P9): se o verbo cabe num estilo existente (arco, salto, tomba, puf, balanca, pula, gira, cai, quica), é um perfil novo **só de números** (`{base, id, tune, <evento>: {...}}` no manifesto). Só um verbo sem estilo ("desliza", "teleporta") exige código: aí escrever a especificação por evento com `references/spec-perfil.md`, sem números de quadro nem nomes de função.
4. Partículas por evento: só tipos que já existem em `KINDS` de `src/view/fx.js`, ou marcar partícula nova como código.
5. Pose da mascote: peça e os 5 campos da seção 4 de `shared/perfis-movimento.md` (padrão do formulário se P14 ficou vazia).
6. Pose de VS e reação: uma frase cada (o que o jogador vê), duração e caminho reduzido. Ficam guardadas até a tarefa de UI.
7. **[Checkpoint, só no modo completo]** Mostrar o perfil, os ajustes, a pose da mascote (captura parada) e, se houver, a especificação do novo. No modo rápido: anotar "checkpoint pulado (modo rápido)".
8. Definir `accentOf` se o perfil usa confete. Rodar o Audit e salvar.

## Checkpoints

| After Step | Agent Presents | Human Decides |
|------------|---------------|---------------|
| 6 | Perfil, ajustes, pose da mascote, especificação do novo com estimativa de código | Aceitar o perfil existente agora e o novo depois, ou investir no novo |

## Audit

| Check | Pass Condition |
|-------|---------------|
| Eventos | lance, captura, xeque (tremor), mate (tombo), montagem e promoção definidos; pose de VS e reação descritas |
| Parâmetro ou código | cada ajuste marcado "parâmetro (F5)" ou "código" conforme a seção 3 do contrato |
| Reduzido | caminho sem pulo, tremor nem partícula para cada evento |
| Durações | dentro da seção 7 do orçamento |
| Mascote | peça e 5 campos dentro das faixas |
| Escopo | perfil ou partícula nova marcados como tarefa de código com teste em `dev/view-test.html?cenarios` |

## Outputs

| Artifact | Location | Format |
|----------|----------|--------|
| Movimento | `output/[slug]/movimento.md` | Perfil, ajustes, partículas por evento, `accentOf`, pose da mascote, VS e reação, especificação do novo (conclui o estágio) |
