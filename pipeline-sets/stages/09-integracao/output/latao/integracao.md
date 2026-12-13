# Integração: LATÃO (modo dev)

**Integração dev** (exceção registrada no passo 1 deste estágio): o laudo saiu "aprovado com ressalvas" e o portão estético está **pendente** (Tiago). O set entra com `dev: true` no manifesto: o lobby só o mostra com `?dev`, o jogador comum não vê. Tirar o `dev` é a publicação, depois do portão.

Sem branch nem commit (o run é tarefa de uma equipe com integrador): os arquivos ficam alterados no working tree de `main`. `VERSION`, `?v=` e `PROTO` **não** mudaram (o integrador sobe `VERSION`/`?v=`; `PROTO` não muda: o id vai pela rede como texto).

## Arquivos do jogo alterados

| # (`pontos-de-integracao.md`) | Arquivo | Mudança |
|---|---|---|
| 4 | `src/sets/latao.js` (novo) | o módulo procedural (= `../../05-materiais-paleta/output/latao/set/latao.js`, LF) |
| 4/6 | `src/sets/manifest.js` | entrada `latao` (com `dev: true`, `motion` `peso-metalico`, `particles`, `voice`, `credits` internos, `ui: null`) e a documentação do campo `dev` no cabeçalho |
| 6 | `src/sets/registry.js` | 2 linhas: `import { createLataoSet } from './latao.js?v=f4c'` e `latao: (T3) => createLataoSet(T3)` em `PROCEDURAL` |
| (pedido) | `src/ui.js` | mudança mínima: `pickable(list)` tira do carrossel de peças os sets com `dev: true` quando a página não tem `?dev`; `cycle('set')` passa a usá-la. `knownSet` **não** mudou: um parceiro que escolheu o Latão continua aparecendo com as peças dele |
| 7 | `src/audio.js` | nada: a voz vem do manifesto (F5) |
| 8, 9 | `motion.js`, `fx.js` | nada: perfil só de parâmetros, partícula existente |
| 11, 12 | `dev/asset-test.js`, `dev/view-test.js` | nada: bancada genérica (F5) |
| 1, 2, 3 | `assets/latao/` | **não criado**: rota A não tem `.glb`; `CREDITS.txt` e o kit em `assets/latao/ui/` esperam a publicação (o kit está em `../../08-validacao/output/latao/kit/`) |
| 14 | `CREDITS.md`, `creditos.html` | **não alterados**: créditos internos só no manifesto (`credits: {own: true, ...}`) enquanto o set for dev |
| 15 | `src/config.js`, `?v=` | não alterados (integrador) |
| 16 | `docs/PASSOS-TIAGO.md` | não alterado (fora do escopo desta tarefa): bloco pronto abaixo |

## Bancadas no repo (depois da integração)

| Bancada | Resultado |
|---|---|
| match-test (runner Node) | 44/44 |
| `dev/asset-test.html` | 120/120 (`ok = true`; 29 checks novos do Latão, todos na meta) |
| `dev/view-test.html?auto` | 19/19 |
| `?cenarios` (padrão) | 49/49 |
| `?cenarios&sets=latao,classico` | 49/49 |
| `?cenarios&sets=brinquedo,latao` | 49/49 |
| `view3d.pickCheck()` com o Latão (sozinho e misto) | 0 erros em 1.792, nos dois |
| Lobby `index.html` sem `?dev` | carrossel: clássico → brinquedo → clássico… (Latão nunca aparece); `ns.sets.list` tem os 3; 0 erros JS |
| Lobby `index.html?dev` | carrossel: brinquedo → latão → clássico…; 0 erros JS |
| e2e (`main.mjs`, Supabase real, duas páginas: pareamento, lobby Clássico+Mármore × Brinquedo+Madeira, partidas mistas por toque, revanche, retomada, AJUSTES) | 15/15 PASSOU, 0 erros JS (não usa o Latão: é a regressão do `ui.js`) |

## Audit

| Check | Resultado |
|---|---|
| Bancadas | passa: `__assetTest.ok` e `?cenarios` verdes no repo |
| Créditos | adiado de propósito (dev): só `credits` no manifesto |
| Versão | não mexida (integrador); `PROTO` igual |
| Sem boot extra | passa: `noBootDownload` verde; o Latão só é construído no primeiro `load('latao')` (o `view3d` pré-aquece só os sets em uso). Custo para todo jogador: o `audio.js` pré-renderiza as 8 vozes de todos os sets do manifesto, então o Latão soma 16 renders ZzFX curtos espaçados por 30 ms depois do primeiro toque |
| Cliente antigo | por leitura de código, não por aparelho: um cliente sem o Latão recebe `latao` como texto, `knownSet` dá falso e ele mostra as peças do parceiro no próprio set (igual a qualquer set novo) |
| Kit guardado | adiado (dev): kit em `../../08-validacao/output/latao/kit/` |
| Catálogo | `../../../shared/catalogo-sets.md` com a linha `latao` marcada **dev** (não conta para o modo padrão) |

## Pendências e dívidas

- Portão estético (Tiago): as 3 perguntas em `../../08-validacao/output/latao/laudo.md`, seção G.
- `setup` e `calibrar` nunca rodaram: tempos e banda "não calibrado".
- Celular: construção, pré-aquecimento, fps, áudio no iPhone: nada medido no aparelho.
- Sons: ninguém ouviu.
- `src/ui.js` `pref()` valida o set salvo contra a lista fixa `FB_SETS`: quem escolhe o Latão com `?dev` volta para o Clássico ao recarregar (mesma limitação de qualquer set novo; fora do escopo da mudança mínima).
- Ao publicar: tirar `dev: true`, copiar o kit para `assets/latao/ui/`, `assets/latao/CREDITS.txt` ("procedural, sem asset externo"), linha em `CREDITS.md` e `creditos.html`, subir `VERSION`/`?v=`.

## Passos de teste para `docs/PASSOS-TIAGO.md` (o integrador copia)

```
### Set LATÃO (piloto do pipeline de sets, só com ?dev) (≈ 5 min)
Parâmetros de demonstração do Claude: troque o que quiser em
pipeline-sets/stages/01-briefing/output/latao/respostas.md.
1. No Chrome do Poco, abra o jogo com ?dev no fim do endereço. No lobby, toque ▶
   nas PEÇAS até LATÃO. Sem ?dev ele não pode aparecer.
2. Jogue uns 10 lances com captura e um xeque: o pouso é seco, com uma vibração
   fina no topo; o xeque é um tremor curto; o som é metálico (tilintar, "clang").
3. Misture: você LATÃO, o outro celular CLÁSSICO (o outro não precisa de ?dev:
   ele vê as suas peças de latão).
4. Responda as 3 perguntas do portão olhando
   pipeline-sets/stages/08-validacao/output/latao/estetico/ (prancha-1, -2, -3):
   está no nível do Clássico? parece do mesmo jogo? dá vontade de escolher?
```
