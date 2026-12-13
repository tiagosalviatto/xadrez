# Estágio 09: Integração

Coloca o set aprovado no repositório do jogo, numa branch, com testes verdes, créditos, kit de UI guardado e versão nova, e atualiza o catálogo da fábrica. Um set por vez: se outro set estiver neste estágio, esperar.

## Inputs

| Source | File/Location | Section/Scope | Why |
|--------|--------------|---------------|-----|
| Previous stage | `../08-validacao/output/[slug]/laudo.md` | `Decisão:` e `Portão estético:` | Só segue com os dois "aprovado" |
| Previous stage | `../05-materiais-paleta/output/[slug]/set/` | set final | Arquivos a copiar |
| Previous stage | `../08-validacao/output/[slug]/kit/` | Full folder | Kit de UI final |
| Previous stage | `../06-movimento/output/[slug]/movimento.md` | Full file | `motion`, ajustes, `accentOf`, código novo se houver |
| Previous stage | `../07-som/output/[slug]/voz.js` | Full file | Entrada de `VOICES` e `ASSINATURA` |
| Previous stage | `../04-preparo/output/[slug]/prep-[slug].config.mjs` | Full file (rotas B e C) | Para regenerar o `.glb` |
| Previous stage | `../03-fonte-geometria/output/[slug]/licenca.md` | Full file | Texto dos créditos |
| Shared | `../../shared/contrato-setobj.md` | Full file | O que o registry e o SetObj exigem |
| Shared | `../../shared/codigo-do-jogo.md` | Full file | Quais arquivos existem e quais vieram da F5 |
| Reference | `references/pontos-de-integracao.md` | Full file | Cada arquivo do repo que muda e como |

## Process

1. Conferir `Decisão: aprovado` e `Portão estético: aprovado` no laudo. Faltando um, parar. Exceção, **integração dev**: com a decisão aprovada (ou aprovada com ressalvas) e o portão pendente, o set entra com `dev: true` no manifesto; o lobby (`src/ui.js`, `pickable`) só o mostra com `?dev`, as bancadas o checam normalmente, e créditos públicos, kit em `assets/` e catálogo "no jogo" esperam o portão. Tirar o `dev` é a publicação.
2. Conferir que nenhum outro set está neste estágio (pasta de outro slug em `output/` sem `integracao.md`). Se estiver, esperar.
3. Criar a branch `set/[slug]` no repo. Nunca trabalhar na principal. (Quando o pipeline roda como tarefa de uma equipe com integrador, não criar branch nem commit: entregar o diff e a lista de arquivos no `integracao.md`.)
4. Aplicar cada linha de `pontos-de-integracao.md`, na ordem. Linhas que dependem de algo **criado na F5** seguem a coluna "Hoje" se a F5 ainda não existir.
5. `VERSION` e todos os `?v=` sobem juntos, pela regra do `README.md` do repo. `PROTO` não muda.
6. Rodar `dev/asset-test.html` e `dev/view-test.html?cenarios` no repo: tudo verde.
7. Escrever os passos de teste do Tiago em `docs/PASSOS-TIAGO.md` (e, se o `calibrar` ainda não foi feito, o bloco pronto de `_config/calibracao-celular.md`).
8. **[Checkpoint, só no modo completo]** Mostrar o diff resumido e as bancadas. Nos dois modos, o estágio termina com a branch pronta: merge e publicação só com o "pode publicar" do Tiago.
9. Atualizar `../../shared/catalogo-sets.md` (linha do set, "Pelo pipeline? sim", kit; acabamento na tabela própria).
10. Rodar o Audit. Depois, `arquivar [slug]`.

## Checkpoints

| After Step | Agent Presents | Human Decides |
|------------|---------------|---------------|
| 7 | Arquivos alterados, bancadas verdes, passos de teste | Fazer merge e publicar, ou segurar |

## Audit

| Check | Pass Condition |
|-------|---------------|
| Bancadas | `__assetTest.ok` e `__viewTest.ok` verdadeiros no repo |
| Créditos | `assets/[slug]/CREDITS.txt`, `CREDITS.md` e `creditos.html` com a mesma informação (inclui o kit de UI, se o set é CC BY) |
| Versão | um só valor de `?v=` em todo o repo; `PROTO` igual ao de antes |
| Sem boot extra | o set não baixa nem constrói nada antes do primeiro `load()` (check `noBootDownload`) |
| Cliente antigo | um aparelho na versão anterior, com o mesmo `PROTO`, mostra as peças do outro no próprio set (`knownSet` em `src/ui.js`), sem peça invisível nem erro |
| Kit guardado | `assets/[slug]/ui/` com os arquivos do kit final |
| Catálogo | `shared/catalogo-sets.md` atualizado |

## Outputs

| Artifact | Location | Format |
|----------|----------|--------|
| Relatório de integração | `output/[slug]/integracao.md` | Branch, commits, arquivos alterados, bancadas, pendências e dívidas (ex.: cópia do prep em vez do `prep-set.mjs`) (conclui o estágio) |
