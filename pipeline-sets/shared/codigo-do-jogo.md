# Mapa do código do jogo

Todo arquivo do jogo que este workspace cita, relativo à raiz do repo (a pasta acima de `pipeline-sets/`). Três situações:

- **existe**: está no repo em 0.5-f4b;
- **criado na F5**: ainda não existe; vem da refatoração que torna "só parâmetros" verdade (os 4 itens abaixo). Nome e formato são proposta: quem fizer a F5 atualiza esta tabela e os arquivos que apontam para cá;
- **por set**: criado pelo estágio 09 de cada set.

## 1. Arquivos

| Caminho | Situação | Para quê, no pipeline |
|---|---|---|
| `src/sets/registry.js` | existe | lista de sets (`{id, name, load}`), ordem do carrossel; contrato no cabeçalho |
| `src/sets/classico.js` | existe | molde de set `.glb` (`loadGlb`, `createClassicoSet(THREE, gltf)`, `KNIGHT_TURN`) |
| `src/sets/brinquedo.js` | existe | molde de set procedural (`createBrinquedoSet(THREE)`) |
| `src/view/motion.js` | existe | perfis `peso` e `elastico` (`shared/perfis-movimento.md`) |
| `src/view/fx.js` | existe | tipos de partícula (`KINDS`), pool `FX_MAX` |
| `src/view/scene.js` | existe | luz v2 e `RoomEnvironment` (metal já tem reflexo) |
| `src/view/view3d.js` | existe | `setSets`, `prewarmAll`, `_debug.warmLog()` |
| `src/view/board.js` | existe | tabuleiros Madeira e Mármore |
| `src/audio.js` | existe | `VOICES` (uma chave por id de set), motor ZzFX |
| `src/vendor/zzfx.js` | existe | ZzFX, para a bancada de som |
| `src/ui.js` | existe | `knownSet`: um id de set desconhecido mostra as peças do outro no **seu** set (cliente antigo não quebra) |
| `src/room.js` | existe | `isSetId`: id de set na rede tem até 16 caracteres `[a-z0-9_-]`, começando por letra |
| `src/config.js` | existe | `PROTO` nunca muda por causa de um set; `VERSION` sobe no estágio 09 |
| `dev/asset-test.html`, `dev/asset-test.js` | existe | checagens de forma e orçamento, capturas (`?set=`, `?w=&b=`, `?board=`, `?orient=b`, `?hud=0`) |
| `dev/view-test.html`, `dev/view-test.js` | existe | partida sem rede, `?cenarios`, `?auto`, `?pickcheck`, PRÉ-AQUECER |
| `tools/prep-classico.mjs`, `tools/README.md` | existe | preparo determinístico do Clássico; instalação do glTF-Transform |
| `assets/classico/CREDITS.txt` | existe | formato do registro de licença |
| `CREDITS.md`, `creditos.html` | existe | créditos do jogo (mesma informação) |
| `index.html`, `styles.css` | existe | versão de cache `?v=`; cor de fundo do app (`--bg`) para o teste do kit |
| `docs/PASSOS-TIAGO.md` | existe | passos de teste no celular (escritos pelo 09) |
| `src/sets/[slug].js` | por set | módulo do set (procedural ou `.glb`) |
| `assets/[slug]/pecas-v1.glb`, `assets/[slug]/CREDITS.txt` | por set | arquivo do set e licença (rotas B e C) |
| `assets/[slug]/ui/` | por set | kit de UI final (`shared/kit-ui.md`) |
| `tools/prep-[slug].config.mjs` | por set | configuração do preparo (rotas B e C) |
| **Manifesto de set** | **criado na F5** | ver item 1 abaixo |
| **Tabela de ajustes em `src/view/motion.js`** | **criado na F5** | ver item 2 |
| **`tools/prep-set.mjs`** | **criado na F5** | ver item 3 |
| **Bancada genérica** (em `dev/asset-test.js` e `dev/view-test.js`) | **criado na F5** | ver item 4 |

## 2. Os 4 itens da F5 e o que o pipeline precisa de cada um

1. **Manifesto de set.** Um objeto por set com `{id, name, motion, voice, accent, credits, load}`, lido pelo registry, por `src/audio.js` e pela página de créditos. Com ele, o estágio 09 cai de 14 arquivos para cerca de 4. Pedido do pipeline: aceitar também `base` (id de outro set) e `material` (ajustes), para a rota D (acabamento) virar só manifesto. Sem isso, cada acabamento exige uma opção de material na fábrica do set base (`createClassicoSet`, `createBrinquedoSet`), que hoje não existe.
2. **`motion.js` parametrizado.** As constantes de cada perfil (arco, inclinação, durações, tremor, tombo, partícula por evento) numa tabela, e o SetObj podendo trazer ajustes limitados às faixas da seção 3 de `shared/perfis-movimento.md`.
3. **`tools/prep-set.mjs`.** Generalização do `tools/prep-classico.mjs` lendo `tools/prep-[slug].config.mjs` (campos em `stages/04-preparo/references/guia-prep-set.md`).
4. **Bancada genérica.** O que o pipeline espera dela:
   - `dev/asset-test.js` lê a lista de sets do registry (hoje `setList` espera exatamente `classico, brinquedo`) e aplica a todo set o teto de triângulos do orçamento (hoje só o Brinquedo tem, `BRINQUEDO_MAX_TRI`), lido do mesmo lugar que o `tools/prep-set.mjs`;
   - `dev/view-test.html` mostra no HUD o tempo de cada unidade do `warmLog` e o tempo de `load()` de cada set (para o `calibrar` no celular, sem console);
   - modo de máscara (captura com e sem peças) para medir a luminância;
   - modo de captura do kit de UI (miniaturas, vitrine, regras em `shared/kit-ui.md`). Este é desejável, não bloqueante.

Até a F5 existir, os estágios seguem o caminho "hoje" descrito em cada referência (ex.: editar a lista esperada do `setList` na cópia de trabalho).

## 3. O que um set novo não precisa mudar

- **`PROTO`**: o id do set vai pela rede como texto livre (`isSetId`), e um cliente antigo que não conhece o id mostra as peças do outro no próprio set (`knownSet`). Um set novo não muda mensagem de rede.
- **`VERSION` e `?v=`** mudam, sim, mas só no estágio 09 e todos juntos, pela regra da seção "Versões, PROTO e `?v=`" do `README.md` do repo.
