# Estágio 04: Preparo

Aplica as convenções do jogo nas malhas cruas por script repetível e entrega o set no formato final: `.glb` versionado (rotas B e C) ou módulo JS (rota A). Na rota D é pulado: grava só `preparo.md` com "não se aplica (acabamento de [base])".

## Inputs

| Source | File/Location | Section/Scope | Why |
|--------|--------------|---------------|-----|
| Previous stage | `../03-fonte-geometria/output/[slug]/fonte.md` | Full file | Rota, medições, notas de "precisa simplificar" |
| Previous stage | `../03-fonte-geometria/output/[slug]/raw/` ou `../03-fonte-geometria/output/[slug]/prototipo/` | arquivos | A geometria crua |
| Config | `../../_config/convencoes-geometria.md` | Full file | Nomes, pivô, eixos, cavalo |
| Config | `../../_config/orcamento-tecnico.md` | seções 2 e 3 | Triângulos e bytes |
| Reference | `references/guia-prep-set.md` | Full file | Uso do `tools/prep-set.mjs` (**criado na F5**) e o caminho até ele existir |
| Reference | `references/gltf-transform-setup.md` | Full file | Ferramentas fora do repo, versões fixadas |

## Process

1. Rota D: gravar `preparo.md` ("não se aplica") e parar.
2. Rota A: levar o protótipo ao formato final (`output/[slug]/[slug].js`, ainda fora do jogo) e medir o tempo de construção na bancada do PC.
3. Rotas B e C: escrever `output/[slug]/prep-[slug].config.mjs` (mapa nó cru → `p_w..k_b`, giro, escala alvo, tamanho de textura) e rodar o `tools/prep-set.mjs` (**criado na F5**; se ainda não existir, ver o guia).
4. O script faz, nos vértices: pivô no centro do pé, base em y = 0, giro para o cavalo branco olhar −z, escala, junção de primitivas do mesmo material, `dedup`, `simplify` até o teto se a fonte pediu, quantização de normal (8 bits) e UV (12 bits), texturas JPEG.
5. O script recusa gravar se uma checagem falhar (cavalo, altura do rei, pivôs, bytes) e imprime o md5 da saída.
6. Rodar duas vezes e confirmar o mesmo md5.
7. Tabuleiro pedido: mesmo script, nó `board`, topo em y = 0, texturas de 1.024 px.
8. Rodar o Audit e salvar.

Sem checkpoint: o resultado é conferido no checkpoint do 08 (e, no modo completo, nas capturas do 05).

## Audit

| Check | Pass Condition |
|-------|---------------|
| Convenções | 12 nós com os nomes certos, transform identidade, base y = 0, pé centrado (< 0,03), cavalo branco −z e preto +z |
| Orçamento | triângulos e bytes dentro do "Teto"; acima da "Meta" com justificativa |
| Determinismo | duas execuções, mesmo md5 (rota A: md5 das posições, normais e índices gerados, já que não há arquivo) |
| Sem extensões proibidas | só `KHR_mesh_quantization`; nada de Draco, meshopt, KTX2 (rota A: não se aplica; os 12 "nós" são os 12 moldes do cache) |
| Crus intocados | md5 dos arquivos de `raw/` igual ao do estágio 03 |

## Outputs

| Artifact | Location | Format |
|----------|----------|--------|
| Set pronto | `output/[slug]/pecas-v1.glb` ou `output/[slug]/[slug].js` | Formato final do jogo |
| Configuração do preparo | `output/[slug]/prep-[slug].config.mjs` | Entrada do `tools/prep-set.mjs` |
| Relatório | `output/[slug]/preparo.md` | Medições antes e depois, md5, escala, perdas (conclui o estágio) |
