# Respostas ao formulário: LATÃO

> **DEMO — parâmetros do Claude, o Tiago pode trocar.** Run-piloto do pipeline (prova do processo), feito em 2026-12-13 com o Tiago ausente. Nenhuma linha abaixo foi escrita pelo Tiago: todas são parâmetros de demonstração definidos pelo Claude a partir do pedido do integrador. Para mudar, edite a linha aqui e diga `continuar latao` (o briefing é regenerado a partir deste arquivo).

| Pergunta | Resposta | Origem |
|---|---|---|
| P0 modo | `rápido` | DEMO (o padrão seria `completo`: nenhum set do catálogo veio do pipeline) |
| P1 nome | `LATÃO` | DEMO |
| P2 tema / 3 palavras | latão de relojoaria: peças torneadas como as de uma oficina de relojoeiro / preciso, pesado, brilhante | DEMO |
| P3 acabamento de | `não` | padrão |
| P4 referências | o agente propõe 3 (estágio 02); anti-referência: "troféu dourado de plástico" | padrão + anti-referência DEMO |
| P5 materiais | metal nos dois lados: brancas latão claro (meio metal: metalicidade 0,5), pretas bronze escurecido quase grafite (metalicidade 0,6) | DEMO, ajustado no 05 (ver histórico) |
| P6 paleta brancas / pretas / destaque | latão claro `#f0dc9c` / bronze grafite `#434133` / nenhum | DEMO, ajustado no 05 (ver histórico) |
| P7 estilização | `3` (Staunton simplificado, facetas limpas) | DEMO (= padrão) |
| P8 silhueta | `reinterpretada` (Staunton simplificado, torneado facetado) | DEMO (= padrão) |
| P9 movimento | `novo` só por parâmetros: "peso-metálico" = `peso` com pouso mais seco e leve ressonância; xeque com tremor curto; mate com tombo | DEMO |
| P10 som | voz metálica ZzFX: tilintar curto no pouso, "clang" abafado na captura | DEMO |
| P11 partículas | `glint` (brilho) | DEMO |
| P12 tabuleiro junto | `não` | padrão |
| P13 rota / gasto | `A` procedural (torno e primitivas; `.glb` gerado em `tools/` só se a construção no celular não couber) / sem gasto | DEMO |
| P14 mascote / pose / assinatura | rei / a pose do movimento (`peso`) / tirada do som: "corda de relógio" (tique-tique e um tilintar) | padrão + assinatura DEMO |

## Histórico de ajustes

| Data | Pergunta | De → para | Pedido em |
|---|---|---|---|
| 2026-12-13 | P5, P6 | brancas `#e8cf8f` metal puro (metalicidade 1, rugosidade 0,30) → `#f0dc9c` metalicidade 0,5, rugosidade 0,34; pretas `#3a3733` metalicidade 0,9 → `#434133` metalicidade 0,6, rugosidade 0,42 | estágio 05, pela banda de luminância: com metal puro a mediana das brancas foi 0,196 (banda ≥ 0,45); a regra "legibilidade > leveza > fidelidade ao tema" manda ceder o tema. Decisão provisória do Claude (checkpoint do 05 pulado, modo rápido) |
