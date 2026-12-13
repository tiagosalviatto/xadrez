# Ferramenta: glTF-Transform

O que é: biblioteca e linha de comando em Node.js para ler, otimizar e gravar arquivos glTF/glb.

Instalação, versões fixadas e verificação: seguir `tools/README.md` do repositório do jogo, seção "Como regenerar", passo 1. Não duplicar aqui.

Como este workspace usa: o `tools/prep-set.mjs` (**criado na F5**; até lá, a cópia descrita em `guia-prep-set.md`) importa `@gltf-transform/core`, `@gltf-transform/functions` e `sharp` da pasta apontada por `XADREZ_GLTF_TOOLS`. Para `simplify` (rota C) é preciso também o pacote `meshoptimizer` na mesma pasta, com versão fixada no script.

Blender: não é pré-requisito. Só entra se uma malha da rota C precisar de remalha manual; nesse caso registrar a versão e os passos no relatório do estágio 04.
