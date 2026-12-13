# Rota B: biblioteca CC0 / CC BY

## Quando

Silhueta realista ou figurativa que não sai de torno, e existe um pacote com as 6 peças no mesmo estilo. Peças de pacotes diferentes quase nunca combinam.

## Como

1. Procurar primeiro onde tudo é CC0 (Poly Haven, Kenney, Quaternius). Depois Sketchfab com filtro de licença em "CC0" e "CC BY" e com "downloadable".
2. Abrir a página do modelo e ler a licença ali (não no resultado de busca). Registrar em `output/[slug]/licenca.md` antes de baixar.
3. Preferir glTF. Se só houver FBX ou OBJ, converter fora do jogo (Blender ou `gltf-transform`) e registrar a conversão.
4. Baixar para `output/[slug]/raw/`, gravar md5 de cada arquivo. Os crus nunca são editados: todo o preparo é por script no estágio 04, para ser repetível (como o `tools/prep-classico.mjs`).
5. Medir: nós, malhas, primitivas, materiais, texturas (tamanho em px e bytes), triângulos por peça, onde está o pivô, para onde o cavalo olha, distância entre casas se vier com tabuleiro (dá a escala).

## Sinais de alerta

- Licença escrita só na descrição, não no campo de licença do site.
- Modelo que parece cópia de produto comercial conhecido (o CC0 de quem não é o autor não vale).
- Texturas 4K ou 8K: dá para reduzir, mas a cor base às vezes traz sombra assada.
- Mais de 2 materiais por peça: o estágio 04 vai precisar juntar.
