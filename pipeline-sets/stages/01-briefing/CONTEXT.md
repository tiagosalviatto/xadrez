# Estágio 01: Briefing

Transforma as respostas do Tiago ao formulário em um briefing fechado (slug, modo, rota, paleta, riscos) que todos os estágios seguintes leem. É o único estágio que coleta parâmetros visuais.

## Inputs

| Source | File/Location | Section/Scope | Why |
|--------|--------------|---------------|-----|
| Tiago | conversa | respostas ao formulário | Os parâmetros visuais do set |
| Reference | `references/formulario-briefing.md` | Full file | Bloco de perguntas, padrões, campos derivados |
| Reference | `references/exemplos-briefing.md` | Full file | Clássico, Brinquedo e um acabamento escritos como formulário |
| Shared | `../../shared/catalogo-sets.md` | Full file | Não repetir identidade; modo padrão; sets base de acabamento |
| Shared | `../../shared/perfis-movimento.md` | seção 3 | Saber se um ajuste de movimento é parâmetro ou código |
| Config | `../../_config/orcamento-tecnico.md` | seções 6 (Forma) e 8 (Banda) | Avisar cedo se o tema fura a forma ou a banda |
| Config | `../../_config/politica-licencas.md` | "Aceitas" | Saber se a rota C está liberada |

## Process

1. Rodar `status`. Sets em andamento não impedem um novo: cada um tem a própria pasta `output/[slug]/`. Procurar `{{` em `_config/`: se o `setup` não rodou, avisar e seguir com os padrões de `setup/questionnaire.md`, marcando no briefing "fábrica não configurada".
2. Mostrar o bloco do formulário inteiro numa mensagem, com os padrões. O Tiago responde o que quiser.
3. Derivar slug, modo, rota, `motion`, cores-semente e mascote pelas regras do formulário. O slug não pode existir no catálogo nem como pasta em nenhum `stages/*/output/`. Se o `acento` derivado não der 3:1 sobre a `base` (acontece em paleta monocromática, ex.: latão), escurecer em OKLCH (mesmos C e H, só L) até passar e anotar.
4. Gravar as respostas como vieram em `output/[slug]/respostas.md`, uma linha por pergunta, marcando o que ficou no padrão.
5. Comparar com `catalogo-sets.md`: se brancas, pretas, silhueta e movimento repetem um set existente em 3 desses 4 eixos, apontar e propor uma variação. Acabamento é exceção na silhueta (é a mesma de propósito).
6. Converter brancas e pretas para luminância e conferir contra a banda (seção 8 do orçamento). Fora da banda: propor o ajuste mínimo de tom. **Metal ou material escuro e brilhante: o hex não prevê a banda** (no Latão o hex dava 0,64 e a captura 0,20): registrar como risco 1 e medir na captura logo no início do 05.
7. Escrever `briefing.md`: linha `Modo:`, tema em uma frase, 3 palavras, tabela por peça (silhueta pretendida), materiais, paleta em hex, cores-semente em OKLCH, movimento e ajustes, voz, partículas, mascote e pose, tabuleiro, rota e por quê, escopo extra (o que exige código), até 3 riscos, uma linha "o que este set traz que o jogo ainda não tem" e a linha `Aprovado:` vazia.
8. **[Checkpoint]** Apresentar o briefing ao {{APROVADOR}}. Mudança pedida: editar `respostas.md` (com data), voltar ao passo 3.
9. Preencher `Aprovado: [quem], [data]`. Rodar o Audit e salvar.

## Checkpoints

| After Step | Agent Presents | Human Decides |
|------------|---------------|---------------|
| 7 | Briefing em uma tela, rota sugerida, escopo extra, riscos e "o que este set traz" | Aprovar, ajustar respostas, trocar a rota |

Este checkpoint existe nos dois modos.

## Audit

| Check | Pass Condition |
|-------|---------------|
| Slug | `[a-z0-9-]`, até 16 caracteres, começa por letra, único no catálogo e nas pastas de output |
| Nome | MAIÚSCULAS, até 10 letras |
| Paleta | hex de brancas, pretas e destaque; dentro da banda (calibrada, se já houver) |
| Sementes | 3 cores OKLCH com hex; `contraste` sobre `base` ≥ 4,5:1 |
| Diferença | difere dos sets existentes em pelo menos 2 eixos (silhueta, material, movimento, voz); acabamento: em material |
| Rota | A, B, C ou D; C só se liberada no setup; D só com set base existente |
| Escopo | coreografia nova (estilo que não existe em `STYLES` de `src/view/motion.js`) e partícula nova marcadas "exige código"; perfil novo feito só de números (`{base, tune, <evento>: {...}}`) e acabamento são dados do manifesto (`src/sets/manifest.js`) |
| Rastro | todo parâmetro do briefing aparece em `respostas.md` (resposta ou padrão) |

## Outputs

| Artifact | Location | Format |
|----------|----------|--------|
| Respostas | `output/[slug]/respostas.md` | O formulário respondido; única fonte dos parâmetros visuais do set |
| Briefing | `output/[slug]/briefing.md` | Markdown com as seções do passo 7 e a linha `Aprovado:` |
