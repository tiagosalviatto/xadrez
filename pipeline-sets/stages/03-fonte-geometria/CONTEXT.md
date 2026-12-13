# Estágio 03: Fonte da geometria

Obtém as malhas cruas das 6 peças (e do tabuleiro, se pedido) por uma de quatro rotas, com a licença registrada antes de qualquer outro trabalho. Na rota D (acabamento) não há geometria nova: o estágio aponta para o set base e faz a primeira prova do material.

## Inputs

| Source | File/Location | Section/Scope | Why |
|--------|--------------|---------------|-----|
| Previous stage | `../01-briefing/output/[slug]/briefing.md` | "Rota", "Materiais", "Tabuleiro", "Modo" | Qual rota e o que se espera |
| Previous stage | `../02-referencias/output/[slug]/forma.md` | Full file | Perfil e detalhe de cada peça |
| Previous stage | `../02-referencias/output/[slug]/silhuetas.svg` | Full file (não existe na rota D) | Proporções aprovadas |
| Reference | `references/matriz-fontes.md` | linha da rota escolhida | Fontes, licenças, qualidade esperada |
| Reference | `references/rota-a-procedural.md` | Full file, só rota A | Torno, primitivas, onde roda |
| Reference | `references/rota-b-cc0.md` | Full file, só rota B | Busca, filtros de licença, download |
| Reference | `references/rota-c-ia.md` | Full file, só rota C | Geradores, entrada, limpeza obrigatória |
| Reference | `references/rota-d-acabamento.md` | Full file, só rota D | Reaproveitar a geometria de um set existente |
| Config | `../../_config/politica-licencas.md` | Full file | O que entra e o que é recusado |
| Config | `../../_config/convencoes-geometria.md` | "Peça" e "Módulo procedural" | Gerar perto do formato final |

## Process

1. Confirmar a rota do briefing. Rota C não liberada no setup: oferecer A ou B.
2. **Rotas B e C: licença primeiro.** Abrir a página de origem e registrar licença, autor, URL e data em `licenca.md` antes de baixar ou gerar. Licença recusada pela política: parar e voltar ao checkpoint.
3. Obter a geometria:
   a. Rota A: protótipo procedural (perfis de torno a partir do SVG, primitivas para detalhes) em `output/[slug]/prototipo/[slug].js`, no formato de `src/sets/brinquedo.js`.
   b. Rota B: pacote cru em `output/[slug]/raw/`, md5 de cada arquivo.
   c. Rota C: imagem própria ou texto; no mínimo 3 candidatos por peça difícil (cavalo, rei); prompt, semente e termos do dia.
   d. Rota D: registrar o set base e aplicar a receita de partida do material (`../05-materiais-paleta/references/receitas-material.md`) numa captura rápida; `licenca.md` herda a do set base.
4. Medir cada candidato: triângulos, vértices, materiais, texturas, simetria, pé plano. Rota A: medir também o tempo de construção no navegador; enquanto o orçamento não estiver calibrado, comparar com o Brinquedo construído antes na mesma página (é o que acontece no jogo: o Brinquedo é montado no boot). Tabela em `fonte.md` (rota D: copiar as medidas do set base de `../../_config/orcamento-tecnico.md`, seção 1).
5. Comparar com a coluna "Teto" do orçamento. Quem passa muito vai ao estágio 04 com nota "precisa simplificar" e a estimativa de perda.
6. **[Checkpoint]** Mostrar render rápido de cada peça lado a lado com a folha de silhuetas (rota D: o set base com o material de partida ao lado do set base original).
7. Tabuleiro pedido: repetir 2 a 6 para o tabuleiro.
8. Rodar o Audit e salvar.

## Checkpoints

Existem nos dois modos.

| After Step | Agent Presents | Human Decides |
|------------|---------------|---------------|
| 2 | (rotas B e C) Licença encontrada e onde está escrita | Seguir ou procurar outra fonte |
| 6 | As 6 peças cruas ao lado das silhuetas aprovadas e a tabela de medições | Aprovar, trocar uma peça, mudar de rota |

## Audit

| Check | Pass Condition |
|-------|---------------|
| Licença | rotas B e C: `licenca.md` com licença da lista "Aceitas", link e data; rota D: herdada e citada |
| Completo | 6 tipos presentes (pretas podem ser as brancas giradas 180°) |
| Origem | md5 de cada arquivo cru (B), prompt e termos do dia (C), arquivo do protótipo (A), id do set base (D) |
| Medição | triângulos e materiais medidos por peça, nada estimado |
| Entrada de IA | rota C: nenhuma imagem de terceiros usada como entrada |

## Outputs

| Artifact | Location | Format |
|----------|----------|--------|
| Fonte | `output/[slug]/fonte.md` | Rota, tabela de medições, decisões (conclui o estágio) |
| Licença | `output/[slug]/licenca.md` | Autor, URL, licença, data, trecho dos termos |
| Malhas cruas | `output/[slug]/raw/` (B, C) ou `output/[slug]/prototipo/[slug].js` (A) | Originais, nunca editados depois |
| Prova de material | `output/[slug]/capturas/` (D) | PNG do set base com o material de partida |
