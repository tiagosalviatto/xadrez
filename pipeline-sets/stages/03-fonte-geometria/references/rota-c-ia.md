# Rota C: IA 3D

Liberada no setup: {{ROTA_C_PERMITIDA}}. Plano: {{PLANO_IA}}.

## Quando

Só quando A e B não resolvem: set figurativo sem pacote CC0, ou uma peça (geralmente o cavalo) que o torno não faz. Nunca o set inteiro "de uma vez" sem limpeza.

## Antes de gerar

1. Ler os termos atuais do gerador na página oficial. Copiar o trecho sobre propriedade das saídas e a data para `output/[slug]/licenca.md`.
2. Entrada: texto, ou imagem nossa (desenho da folha de silhuetas, render do protótipo da rota A, imagem CC0). Nunca foto ou render de terceiros.

## Gerar

- Pelo menos 3 candidatos por peça difícil. Guardar prompt, semente, versão do modelo e data.
- Pedir a pose "de pé, vista frontal, fundo neutro" e o estilo do moodboard em cada geração, igual para as 6 peças, para o set não sair com estilos diferentes.
- Pedir malha sem textura quando o set vai ter material próprio no estágio 05 (evita sombra assada).

## O que esperar e já planejar para o estágio 04

| Problema típico | Correção prevista |
|---|---|
| Centenas de milhares de triângulos | `simplify` do glTF-Transform (meshoptimizer) até o teto do orçamento; conferir silhueta depois |
| Luz assada na cor | descartar a textura e pintar por material ou cor por vértice |
| Pé torto | cortar abaixo de um plano e fechar, ou trocar o pé por um pé torneado (híbrido com a rota A) |
| Pivô e escala aleatórios | o script do estágio 04 recalcula, como o `prep-classico.mjs` |
| Malha não fechada, normais invertidas | `weld` e recálculo de normais; se persistir, descartar o candidato |

## Rodar local

TRELLIS.2 (MIT) exige GPU NVIDIA de 24 GB e é testado em Linux: não roda no notebook atual. Se valer a pena, rodar numa GPU alugada por hora e registrar o custo.
