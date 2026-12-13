# Estágio 05: Materiais, paleta e rascunho do kit de UI

Dá ao set materiais que respondem bem à luz do jogo dentro do orçamento de shader, fecha a paleta com a banda de luminância que mantém sets mistos legíveis e faz o primeiro rascunho do kit de UI (cores-semente, silhuetas, miniaturas). Na rota D, este é o estágio principal.

## Inputs

| Source | File/Location | Section/Scope | Why |
|--------|--------------|---------------|-----|
| Previous stage | `../04-preparo/output/[slug]/` | set pronto + `preparo.md` (rotas A, B, C) | A geometria final |
| Previous stage | `../03-fonte-geometria/output/[slug]/fonte.md` e `capturas/` | só rota D | Set base e prova de material |
| Previous stage | `../01-briefing/output/[slug]/briefing.md` | "Materiais", "Paleta", "Cores-semente", "Mascote" | O pedido |
| Config | `../../_config/orcamento-tecnico.md` | seções 3, 4 e 8 | Texturas, famílias de material, banda, bytes do kit |
| Config | `../../_config/dispositivos-referencia.md` | "Capturas padrão" | Enquadramento das capturas |
| Reference | `references/receitas-material.md` | seção do material pedido e "Acabamentos" | Parâmetros de partida |
| Shared | `../../shared/kit-ui.md` | seções 1 a 3 | Formato do kit |
| Shared | `../../shared/catalogo-sets.md` | tabela de sets | Contra quem a banda é medida |

## Process

1. Escolher a receita de partida. Uma família de material para brancas e pretas (mesmas features, cores diferentes). Rota D: partir da prova do 03 e anotar se algum mapa do set base foi ligado, desligado ou trocado (isso conta como família nova).
2. Definir cor base, rugosidade, metalicidade e se precisa de mapa. Sem mapa é o padrão.
3. Mapa necessário: textura CC0 reamostrada para ≤ 512 px, registrada na licença.
4. Destaque pedido: cor por vértice, como no Brinquedo, e `accentOf(type)` para o confete.
5. Render na bancada com a luz do jogo, nos dois tabuleiros. Medir a luminância mediana das brancas e das pretas (máscara = diferença com o tabuleiro vazio, sem as sombras-bolha). Fora da banda: varrer rugosidade e metalicidade antes de mexer no hex; a mudança volta para `respostas.md` (P5/P6) com o número medido.
6. **Kit de UI, rascunho:** cores-semente do briefing com contraste conferido; `silhuetas.svg` tirado da geometria final; as 12 miniaturas com o material deste estágio (regras em `shared/kit-ui.md`). Teste do fundo escuro do app a 22 px também com o halo de CSS que a UI vai aplicar: sem ele, pretas escuras somem (vale para o Clássico também).
7. **[Checkpoint, só no modo completo]** Mostrar capturas, medidas e o rascunho do kit. No modo rápido: seguir e anotar "checkpoint pulado (modo rápido)" em `materiais.md`.
8. Rodar o Audit e salvar.

## Checkpoints

| After Step | Agent Presents | Human Decides |
|------------|---------------|---------------|
| 6 | Posição inicial nos 2 tabuleiros, close de rei e cavalo, luminâncias, folha do kit (miniaturas a 22 e 56 px, silhuetas, 3 cores) | Ajustar tom, brilho, destaque (vai para `respostas.md`) |

## Audit

| Check | Pass Condition |
|-------|---------------|
| Família | 1 (meta) ou 2 (teto) famílias; nada proibido pela seção 4 |
| Banda | brancas e pretas dentro da banda (calibrada, se já houver) |
| Casa escura | pretas distinguíveis sobre a casa escura de Madeira e de Mármore |
| Texturas | ≤ 512 px, JPEG, registradas |
| Kit | checagens da seção 3 de `shared/kit-ui.md` que valem para o rascunho (sem vitrine e sem som) |

## Outputs

| Artifact | Location | Format |
|----------|----------|--------|
| Materiais | `output/[slug]/materiais.md` | Parâmetros por cor, hex, mapas, famílias (conclui junto com o kit) |
| Set atualizado | `output/[slug]/set/` | `.glb` ou módulo com os materiais finais |
| Capturas | `output/[slug]/capturas/` | PNG da bancada |
| Kit de UI (rascunho) | `output/[slug]/kit/` | `kit.md`, `silhuetas.svg`, `mini-*.png` |
