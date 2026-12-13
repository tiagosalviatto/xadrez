# Contrato SetObj (o que o jogo espera de um set)

Resumo do contrato que mora no código (`src/sets/registry.js`, cabeçalho). Se o código mudar, o código vence e este arquivo é atualizado.

## Registry

```
ns.sets.list                 [{id, name}]       (ordem = ordem do carrossel do lobby)
ns.sets.status(id)           {state: 'idle'|'loading'|'ready'|'error', pct, error?}
ns.sets.load(id, onProgress) Promise<SetObj>    (idempotente; refaz depois de erro)
ns.sets.get(id)              SetObj | null      (só depois de carregado)
```

Cada entrada do registry tem `{id, name, load(onProgress)}`. `load` devolve o SetObj direto (procedural, pronto na hora) ou uma Promise (download com progresso real via `loadGlb` de `src/sets/classico.js`, com watchdog de 20 s sem bytes).

Nada baixa nem constrói no `import`: só no primeiro `load()`.

## SetObj

| Campo | Obrigatório | Significado |
|---|---|---|
| `id` | sim | slug, igual ao do registry e ao da voz de som |
| `name` | sim | nome em MAIÚSCULAS mostrado no lobby |
| `motion` | sim | `'peso'` ou `'elastico'` (qualquer outro valor vira `peso`) |
| `makePiece(type, color)` | sim | `type` em `pnbrqk`, `color` em `w b`; devolve um Object3D novo, base em y = 0, `userData = {set, type, color, height}` |
| `dispose()` | sim | libera GPU; o set continua usável (o three.js sobe de novo se precisar) |
| `prepare(renderer)` | não | sobe texturas antes do primeiro quadro (`renderer.initTexture`) |
| `accentOf(type)` | não | cor 0xRRGGBB de destaque por tipo (confete) |
| `info` | não | `{heights, triangles, ...}` para bancadas e diagnóstico |

## Regras de `makePiece`

- Estrutura: `root` (Group, livre para o jogo mover) > `body` (Mesh). O `view3d` usa `body` para pulo, squash e inclinação.
- Compartilhar geometria e material entre chamadas. Remover uma peça nunca libera nada.
- Cavalo: `mesh.rotation.y = KNIGHT_TURN` (60°) no `body`, como os dois sets atuais.

## BoardDef (ramo tabuleiro)

`{id, name, build(renderer) -> {id, group, object3d, setOrientation(color), dispose}}`. Registro em `ns.boards`, mesma API. O tabuleiro é preferência local (não vai pela rede).

## Depois da F5

O manifesto de set (**criado na F5**, `shared/codigo-do-jogo.md`) junta num lugar só o que hoje está espalhado: `id`, `name`, `motion`, a voz, o destaque, os créditos e o `load`. O SetObj acima continua sendo o que o `load` devolve. Um acabamento (rota D) seria um manifesto com `base` e `material`, sem geometria própria.

## Sets mistos

Cada jogador escolhe o próprio set: `view3d.setSets({w, b})` pode receber dois sets diferentes, e cada peça anima no estilo do seu set. Logo, todo set novo precisa ser legível ao lado de todos os outros (ver estágio 08).
