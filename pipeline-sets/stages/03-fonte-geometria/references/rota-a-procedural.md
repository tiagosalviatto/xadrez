# Rota A: procedural

## Quando

Silhueta Staunton ou reinterpretada (briefing P7). Primeiro caminho a tentar: não baixa nada, não tem licença, a paleta vira constante no código.

## Como (o padrão já provado pelo `src/sets/brinquedo.js`)

1. Cada peça é uma lista de partes `{g, k}`: geometria + papel (`body`, `accent`, ou outro papel de cor).
2. Peças torneadas: perfil `[[raio, altura, raioDoCanto, passos?], ...]` de baixo para cima, arredondado por curva quadrática em cada canto (`roundProfile`), depois `LatheGeometry` com 24 segmentos (12 nas partes pequenas).
3. Detalhes: esfera, cápsula, cone, toro, `ExtrudeGeometry` com bisel.
4. Tudo é mesclado numa geometria indexada por tipo e cor, com cor por vértice e triângulos degenerados descartados (`mergeColored`).
5. Pretas = brancas giradas 180° em y, assadas.
6. Um material para o set todo. Medir triângulos e alturas na construção e expor em `info`.

## Ponto de partida a partir do SVG de silhuetas

O contorno direito de cada silhueta torneada vira o perfil do torno: amostrar de 8 a 14 pontos de canto, não mais. Mais pontos = mais triângulos e menos "molde de brinquedo".

## Cavalo

O torno não faz cavalo. Opções em ordem de custo: primitivas (como o Brinquedo), extrusão do perfil da cabeça com bisel de 0,02 a 0,04, ou rota B/C só para o cavalo (aí o set vira híbrido: o estágio 04 junta as duas fontes no mesmo formato).

## Onde roda

- Protótipo: `output/[slug]/prototipo/[slug].js`, testado na bancada.
- Se a construção passar do teto de tempo do orçamento (seção 4), a geração sai do celular: `tools/gera-[slug].mjs` grava um `.glb` e o set segue como rota B no estágio 04.
- CSG e SDF sempre em `tools/`, nunca no celular.
