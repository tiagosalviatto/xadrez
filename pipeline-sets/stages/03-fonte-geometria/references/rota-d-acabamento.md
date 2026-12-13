# Rota D: acabamento

## Quando

O briefing (P3) pediu um acabamento de um set que já está no jogo: as mesmas peças, outro material. É o caminho mais barato para um set novo: sem geometria, sem licença nova, sem download novo, sem preparo. Inspirado nas variantes de acabamento de jogos de cartas: a mesma carta ganha ouro, cromado, neon só por tratamento.

## O que pode mudar e o que não pode

| Pode (parâmetro de material) | Não pode (aí não é acabamento) |
|---|---|
| cor base e tom das brancas e das pretas | forma de qualquer peça |
| rugosidade e metalicidade | número de malhas ou de primitivas |
| ligar ou desligar a cor por vértice do destaque (rota A; conta como família nova) | textura nova acima do orçamento |
| desligar o mapa de cor e usar cor lisa | movimento novo (ajuste por parâmetro pode) |
| voz e partículas próprias (estágios 06 e 07) | |

## Custos escondidos

- **Shader.** Ligar, desligar ou trocar um mapa (cor, normal, rugosidade) em relação ao set base gera outro programa de shader: conta como família de material na seção 4 do orçamento e aparece no pré-aquecimento. Mudar só números (cor, rugosidade, metalicidade) não gera programa novo.
- **Banda de luminância.** Metais claros e cores saturadas tendem a cair na luminância média: "brancas de ouro" podem não parecer brancas ao lado das pretas de outro set. Medir já na prova de material.
- **Código.** Hoje as fábricas de set (`createClassicoSet(THREE, gltf)`, `createBrinquedoSet(THREE)`) não aceitam opção de material. Até o manifesto de set da F5 trazer `base` e `material` (`shared/codigo-do-jogo.md`), cada set base precisa ganhar essa opção uma vez, no estágio 09 do primeiro acabamento dele. Marcar como escopo extra no briefing.
- **Download.** O acabamento de um set `.glb` precisa reaproveitar o mesmo carregamento do set base (mesma promessa do `loadGlb`), para não baixar o arquivo duas vezes quando os dois jogadores usam variações do mesmo set.

## Como

1. Ler as medidas do set base na seção 1 de `_config/orcamento-tecnico.md` e o registro dele em `shared/catalogo-sets.md`.
2. Escolher a receita de partida em `stages/05-materiais-paleta/references/receitas-material.md`.
3. Prova rápida: captura da posição inicial e do close com o material de partida, ao lado do set base, para o checkpoint do 03.
4. Seguir para o 05 (o 04 é pulado: não há o que preparar).
