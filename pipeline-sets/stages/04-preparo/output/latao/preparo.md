# Preparo: LATÃO

Rota A: o produto é o módulo, não um `.glb`. Não passa pelo `tools/prep-set.mjs` (`references/guia-prep-set.md`, "Rota A"). Sem `prep-latao.config.mjs`: não se aplica.

## Set pronto

`latao.js` (este diretório) = o protótipo do 03 sem mudança de geometria (md5 do arquivo `366d6d5844acc186a976f8142c970bd7`, igual ao do protótipo). As convenções já nasceram no protótipo (pivô no centro do pé, base em y = 0, cavalo branco olhando para −z, pretas giradas 180°, `userData.height` = topo), então não houve transformação a aplicar.

## Medições

Iguais às de `../../03-fonte-geometria/output/latao/fonte.md`: nada mudou. Resumo: 24.120 triângulos nas 32 peças (meta 60.000), maior molde rei 1.652 tri / 2.722 vértices, 0 bytes, 0 texturas, 2 materiais em 1 família.

| Convenção | Medido |
|---|---|
| Base | min y = 0,0000 em todos os 12 moldes |
| Pé centrado | (0,000; 0,000) nos 12 (tolerância 0,03) |
| Cavalo | focinho branco para −z, preto para +z (o `asset-test` confere de novo no 08) |
| Escala | rei 1,330 casa (§6: 1,20 a 1,45; o Clássico tem 1,35) |

## Tempo de construção (bancada do PC)

Ver a tabela do 03: 51 a 60 ms depois do Brinquedo no Chrome headless, menos que o próprio Brinquedo na mesma página. Não calibrado no celular.

## Determinismo

A rota A não tem arquivo de saída; o equivalente ao "mesmo md5" é a geometria gerada. Duas construções em processos limpos dão o mesmo md5 de posições, normais e índices dos 12 moldes: `aab5b8f45fc3b856bb0fcf98044bae67` (`scratchpad/f5/latao/geohash.mjs`).

## Audit

| Check | Resultado |
|---|---|
| Convenções | passa (tabela acima; os 12 "nós" de um `.glb` não se aplicam: são os 12 moldes do cache) |
| Orçamento | passa: tudo na meta |
| Determinismo | passa: mesmo md5 da geometria em duas construções |
| Sem extensões proibidas | não se aplica (sem glTF) |
| Crus intocados | passa: protótipo do 03 com o mesmo md5 |

Atrito: o Audit deste estágio é escrito para `.glb` (nós, extensões, md5 do arquivo). Para a rota A, metade das linhas é "não se aplica" e o determinismo precisou de uma definição nova (md5 da geometria gerada).
