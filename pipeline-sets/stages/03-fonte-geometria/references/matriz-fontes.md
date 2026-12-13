# Matriz de fontes (pesquisada em 2026-12-13)

Licenças mudam. Esta tabela orienta; a página oficial no dia do uso decide (ver `_config/politica-licencas.md`, "Revisão").

## Rota A: procedural (código)

| Técnica | Bom para | Limite | Custo de licença |
|---|---|---|---|
| `LatheGeometry` com perfil arredondado (como `brinquedo.js`) | peão, bispo, torre, dama, rei: tudo que é torneado | cavalo não sai de torno | nenhum |
| Primitivas mescladas (esfera, cápsula, cone, toro) + cor por vértice | detalhes, cartum, cavalo estilizado | cavalo realista | nenhum |
| `ExtrudeGeometry` de silhueta 2D com bisel | cavalo "recortado" (perfil de cabeça extrudado), ameias, coroas | parece chapa se o bisel for pequeno | nenhum |
| `three-bvh-csg` (CSG em three.js) | furos, cortes (mitra do bispo), encaixes | gera muitos triângulos e normais feias; rodar em `tools/`, nunca no celular | MIT, roda fora do jogo |
| SDF + marching cubes | formas orgânicas fundidas | malha densa e sem bordas nítidas; precisa simplificar | nenhum |

Vantagem que só a rota A tem: 0 bytes de download, sem risco de licença, paleta trocável por código. Risco: "cara de arte de programador" (já apontado no plano do Brinquedo).

## Rota B: bibliotecas CC0 / CC BY

| Fonte | Licença | Para quê | Observação |
|---|---|---|---|
| [Poly Haven](https://polyhaven.com/license) | CC0 em todos os assets | modelos realistas e texturas PBR | origem do Clássico e do Mármore; API com md5. Renders e textos do site não são CC0 |
| [ambientCG](https://ambientcg.com/) | CC0 | materiais PBR (madeira, metal, pedra) | reamostrar para 512 px ou menos |
| [Kenney](https://kenney.nl/) | CC0 | kits low-poly, áudio de interface e impacto | estilo próprio bem marcado |
| [Quaternius](https://quaternius.com/) | CC0 (não pode revender o pacote cru) | personagens e objetos low-poly | bom para set figurativo |
| [Sketchfab](https://sketchfab.com/licenses) | por modelo: CC0, CC BY, CC BY-NC, CC BY-SA, Standard, Editorial | qualquer coisa | filtrar por licença; só CC0 e CC BY entram; respeitar a etiqueta NoAI ([blog](https://sketchfab.com/blogs/community/restricting-generative-ai-use-of-free-models)) |

Qualidade típica: topologia limpa, mas escala, pivô, orientação e nomes nunca vêm no padrão do jogo. O estágio 04 sempre trabalha.

## Rota C: IA 3D

| Gerador | Licença das saídas | Roda local? | Observação |
|---|---|---|---|
| Meshy | pago: o usuário é dono; grátis: CC BY 4.0 com crédito à Meshy ([ajuda](https://help.meshy.ai/en/articles/9992001-can-i-use-my-generated-assets-for-commercial-projects)) | não | fontes secundárias divergem sobre a propriedade no plano grátis |
| Tripo | pago: direitos do usuário (Termos 5.2.2); grátis: a Tripo retém os direitos (5.2.1) ([ajuda](https://www.tripo3d.ai/help/privacy-policy/how-to-use-tripo-models-commercially)) | não | grátis está recusado pela política |
| Hyper3D Rodin | não achei o texto oficial; resumos de terceiros se contradizem sobre o plano grátis ([preços](https://hyper3d.ai/pricing)) | não | só pago e com termos lidos no dia |
| Microsoft TRELLIS.2 | pesos e código MIT; o codificador de imagem tem licença própria (Meta DINOv3) ([modelo](https://huggingface.co/microsoft/TRELLIS.2-4B)) | sim, com GPU NVIDIA de 24 GB, testado em Linux | inviável no notebook atual; viável numa GPU alugada |
| Tencent Hunyuan3D 2.x | licença comunitária que exclui União Europeia, Reino Unido e Coreia do Sul ([LICENSE](https://huggingface.co/tencent/Hunyuan3D-2/blob/main/LICENSE)) | sim, GPU NVIDIA | recusado pela política salvo parecer do Tiago |

Qualidade típica de qualquer gerador (por isso a rota C nunca vai direto para o jogo):
- malha densa e irregular, muitas vezes centenas de milhares de triângulos;
- luz e sombra assadas na textura de cor, que brigam com a luz do jogo;
- pé torto ou não plano, pivô em lugar aleatório, sem simetria;
- peças do mesmo set geradas separadamente saem com estilos diferentes.

Uso recomendado da IA: imagens de conceito no estágio 02 (com imagem própria como entrada), ou só a peça que o torno não resolve (cavalo, peças figurativas), com limpeza pesada no estágio 04.

## Rota D: acabamento

Não busca fonte: reaproveita a geometria de um set do jogo (`rota-d-acabamento.md`). Licença = a do set base. Custo de bytes = zero, se o carregamento do set base for compartilhado.

## Materiais e som (para os estágios 05 e 07)

| Fonte | Licença | Observação |
|---|---|---|
| ambientCG, Poly Haven texturas | CC0 | 512 px no máximo nas peças |
| ZzFX (já no jogo) | MIT | 0 bytes, parametrizado; padrão da fábrica |
| Kenney áudio | CC0 | interface e impactos prontos |
| Freesound | por som: CC0, CC BY, CC BY-NC | conferir cada arquivo; NC recusado |
