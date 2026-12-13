# Pipeline de Sets (Xadrez 3D)

Fábrica de sets de peças para o Xadrez 3D. O Tiago preenche **um** formulário com os parâmetros visuais do set (tema, materiais, paleta, personalidade, referências) e os estágios levam isso até peças, movimento, som, kit de UI e, se pedido, tabuleiro, prontos para entrar no jogo. Rode `setup` uma vez; depois diga `novo set` sempre que quiser um set.

O código do jogo fica na raiz do repo (`../`). Este workspace só o lê até o estágio 09, que é o único que o altera, numa branch própria.

## Folder Map

```
pipeline-sets/
├── CLAUDE.md              (você está aqui)
├── CONTEXT.md             (roteamento de tarefas)
├── README.md              (para o Tiago: como criar um set em 3 passos)
├── NOTICE-ICM.md          (licença MIT do ICM, de onde vem a estrutura)
├── setup/
│   └── questionnaire.md   (configura a fábrica, uma vez só)
├── _config/               (regras fixas: orçamento, geometria, licenças, aparelhos, calibração)
├── shared/                (contratos com o código: SetObj, movimento, vozes, kit de UI, catálogo, mapa do código)
├── skills/                (skills empacotadas; vazio no início)
├── arquivo/               (runs terminados, um subdiretório por set; nunca carregar)
└── stages/
    ├── 01-briefing/          (formulário do Tiago -> briefing aprovado)
    ├── 02-referencias/       (moodboard e silhuetas)
    ├── 03-fonte-geometria/   (rota A procedural, B CC0, C IA, D acabamento -> malhas cruas + licença)
    ├── 04-preparo/           (pivô, escala, nomes, quantização -> .glb ou módulo JS)
    ├── 05-materiais-paleta/  (materiais, cores, rascunho do kit de UI)
    ├── 06-movimento/         (perfil de movimento, partículas, pose da mascote)
    ├── 07-som/               (voz ZzFX do set + som-assinatura)
    ├── 08-validacao/         (bancadas, sets mistos, celular, kit de UI final, portão estético)
    └── 09-integracao/        (registry, áudio, créditos, testes, branch)
```

## Triggers

| Keyword | Action |
|---------|--------|
| `setup` | Ler `setup/questionnaire.md`, fazer as 6 perguntas de uma vez e substituir os `{{...}}` |
| `status` | Desenhar o pipeline de **cada** set em andamento (ver "Como `status` funciona") |
| `novo set` | Começar um run em `stages/01-briefing/CONTEXT.md`: mostrar o formulário |
| `calibrar` | Rodar `_config/calibracao-celular.md` (uma vez, antes do primeiro set; repetir se trocar o celular de referência) |
| `continuar [slug]` | Retomar o set `[slug]` no primeiro estágio sem o artefato de conclusão |
| `só kit [id]` | Gerar o kit de UI de um set que já está no jogo: só as partes de kit dos estágios 05 e 08, com a pasta `output/[id]-kit/` (o `status` mostra só 05 e 08 para ela). O kit final vai para `assets/[id]/ui/` na próxima integração |
| `arquivar [slug]` | Depois do 09: mover `stages/*/output/[slug]/` para `arquivo/[slug]/NN-nome/` |

### Como `status` funciona

1. Listar os slugs: nomes de pasta dentro de `stages/*/output/` (ignorar `.gitkeep`).
2. Para cada slug, cada estágio está COMPLETO se o **artefato de conclusão** abaixo existe em `stages/NN-*/output/[slug]/`. Senão, PENDENTE. Um checkpoint esperando resposta aparece como AGUARDANDO.
3. Mostrar o modo do run (lido do `briefing.md`) e desenhar uma linha por set:

```
latao  (modo rápido)
  [01] OK -> [02] OK -> [03] AGUARDANDO -> [04] -- -> [05] -- -> [06] -- -> [07] -- -> [08] -- -> [09] --
```

| Estágio | Artefato de conclusão |
|---|---|
| 01 | `briefing.md` com a linha "Aprovado:" preenchida |
| 02 | `forma.md` |
| 03 | `fonte.md` |
| 04 | `preparo.md` |
| 05 | `materiais.md` e `kit/kit.md` |
| 06 | `movimento.md` |
| 07 | `voz.js` |
| 08 | `laudo.md` com "Decisão: aprovado" e "Portão estético: aprovado" |
| 09 | `integracao.md` |

## Regra das saídas: uma pasta por set

Toda saída de estágio vai para `stages/NN-nome/output/[slug]/`. Vários sets convivem: `stages/03-fonte-geometria/output/latao/` e `stages/03-fonte-geometria/output/robos/` não se misturam, e cada um anda no seu ritmo. Um estágio lê só a pasta do **seu** slug no estágio anterior. O slug nasce no estágio 01 e nunca muda; renomear um set é arquivar e começar outro.

As pastas `img/` (moodboard) e `raw/` (downloads) ficam fora do git (`.gitignore` deste workspace): o repo é público e elas podem ter imagens e modelos de terceiros.

O estágio 09 é a exceção ao "em paralelo": ele altera os mesmos arquivos do jogo (registry, áudio, bancadas), então integra **um set por vez**. Um segundo set aprovado espera o primeiro sair da branch.

## Modos de run

| Modo | Checkpoints com o Tiago | Os outros estágios |
|---|---|---|
| **completo** | em todos os estágios que têm checkpoint | |
| **rápido** | só no 01 (briefing), 03 (peças cruas e licença) e 08 (laudo e portão estético) | rodam direto, com o Audit; o que seria mostrado no checkpoint pulado vai para o output com a linha "checkpoint pulado (modo rápido)" e reaparece no laudo do 08 |

O modo é escolhido no formulário (P0). Padrão: completo enquanto nenhum set feito por este pipeline estiver no catálogo; rápido depois. Mesmo no modo rápido, o 09 termina com a branch pronta: merge e publicação são sempre decisão do Tiago.

## Um só lugar para parâmetros visuais

O Tiago escreve parâmetros visuais **só** no formulário (`stages/01-briefing/references/formulario-briefing.md`). As respostas ficam em `stages/01-briefing/output/[slug]/respostas.md`. Se num checkpoint ele pedir "mais claro", "outro cavalo", "som mais grave", o agente **edita a resposta correspondente em `respostas.md`** (com data e "pedido no checkpoint do NN"), regenera o `briefing.md` e o estágio relê de lá. Nenhum estágio guarda parâmetro visual que não esteja rastreado no formulário respondido.

## Routing

| Task | Go To |
|------|-------|
| Coletar os parâmetros de um set novo | `stages/01-briefing/CONTEXT.md` |
| Montar referências e decidir formas | `stages/02-referencias/CONTEXT.md` |
| Obter a geometria (procedural, CC0, IA ou acabamento) | `stages/03-fonte-geometria/CONTEXT.md` |
| Preparar os arquivos para o jogo | `stages/04-preparo/CONTEXT.md` |
| Materiais, paleta e rascunho do kit de UI | `stages/05-materiais-paleta/CONTEXT.md` |
| Movimento, partículas e pose da mascote | `stages/06-movimento/CONTEXT.md` |
| Som | `stages/07-som/CONTEXT.md` |
| Validar e fechar o kit de UI | `stages/08-validacao/CONTEXT.md` |
| Integrar no repositório | `stages/09-integracao/CONTEXT.md` |
| Calibrar o orçamento no celular | `_config/calibracao-celular.md` |

## What to Load

| Task | Load These | Do NOT Load |
|------|-----------|-------------|
| Briefing | `stages/01-briefing/references/*`, `shared/catalogo-sets.md` | código do jogo, outros slugs |
| Fonte da geometria | briefing + forma, `_config/politica-licencas.md`, `_config/convencoes-geometria.md`, a rota escolhida | `shared/vozes-som.md`, estágios 06 a 09 |
| Preparo, materiais | output do estágio anterior (mesmo slug), `_config/orcamento-tecnico.md`, `_config/convencoes-geometria.md`, `shared/kit-ui.md` (05) | moodboard (já virou decisão), som |
| Movimento, som | briefing, `shared/perfis-movimento.md` ou `shared/vozes-som.md` | geometria crua, licenças |
| Validação | outputs 04 a 07 do slug, `_config/*`, `shared/kit-ui.md`, `stages/08-validacao/references/*` | moodboard, rotas de fonte |
| Integração | output 08 aprovado, `stages/09-integracao/references/*`, `shared/contrato-setobj.md`, `shared/codigo-do-jogo.md` | tudo de 01 a 03 menos a licença |

Nunca carregar `arquivo/` nem a pasta de outro slug: outputs antigos não são modelo. As regras moram em `_config/` e `shared/`.

## Stage Handoffs

Caminhos: na tabela Inputs dos `CONTEXT.md` de estágio, relativos à pasta do estágio; no resto do workspace, relativos a `pipeline-sets/`; arquivos do jogo (`src/`, `dev/`, `tools/`, `assets/`, `docs/`), relativos à raiz do repo.

O próximo estágio lê de `../NN-anterior/output/[slug]/`. Se o Tiago editar um output, vale a versão editada. Caminhos do jogo citados nos arquivos deste workspace estão em `shared/codigo-do-jogo.md`, com a marca **criado na F5** quando ainda não existem no repo.
