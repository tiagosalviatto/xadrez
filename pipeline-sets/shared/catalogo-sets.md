# Catálogo de sets do jogo

Um registro por set que já está no jogo. Atualizado pelo estágio 09 de cada run. Serve para o briefing não repetir identidade e para a validação de sets mistos saber contra quem testar.

| id | Nome | Rota | Silhueta | Brancas / pretas | Destaque | Movimento | Voz | Partículas | Kit de UI | Pelo pipeline? |
|---|---|---|---|---|---|---|---|---|---|---|
| `classico` | CLÁSSICO | B (Poly Haven CC0) | Staunton realista | madeira clara / madeira escura, texturas PBR 512 px | nenhum | `peso` | madeira no feltro | dust, glint | não tem (`só kit classico`) | não |
| `brinquedo` | BRINQUEDO | A (procedural) | Staunton cartum: cabeças grandes, pés gordos | creme `#f3e6cc` / grafite `#434957`, plástico fosco | uma cor por tipo, igual nos dois lados (peão menta, cavalo laranja, bispo violeta, torre azul, dama rosa, rei ouro) | `elastico` | plástico, "boing" | pop, confetti | não tem (`só kit brinquedo`) | não |
| `latao` | LATÃO (**dev**: só com `?dev`) | A (procedural) | Staunton simplificado, torneado com arestas vivas, engrenagens, cavalo de extrusão | latão claro `#f0dc9c` meio metal / bronze grafite `#434133`, 2 materiais sem mapa | nenhum | `peso-metalico` (parâmetros sobre `peso`) | metal de relojoaria | glint | `pipeline-sets/stages/08-validacao/output/latao/kit/` (não copiado para `assets/`) | sim (run-piloto, parâmetros DEMO, portão estético pendente) |

A coluna "Pelo pipeline?" decide o modo padrão do formulário (P0): enquanto nenhuma linha disser "sim", o padrão é **completo**. Um set **dev** (portão estético pendente, invisível para o jogador comum) não conta: enquanto o Latão for dev, o padrão continua completo.

## Acabamentos

Variações só de material sobre a geometria de um set da tabela acima (rota D). Uma linha por acabamento no jogo.

| id | Nome | Set base | O que muda no material |
|---|---|---|---|
| (nenhum ainda) | | | |

## Tabuleiros

| id | Nome | Rota | Observação |
|---|---|---|---|
| `madeira` | MADEIRA | A (canvas 2D) | bordo e nogueira pintados, 2 draw calls, 0 bytes |
| `marmore` | MÁRMORE | B (Poly Haven CC0) | 528 KB, shader com remapeamento de cor |

## Espaços livres (o que nenhum set ocupa ainda)

- Silhueta: geométrica/abstrata, figurativa (personagens), temática (ex.: robôs, comida).
- Material: pedra, vidro falso, cerâmica, papel (metal: Latão, em dev).
- Movimento: só existem `peso` e `elastico` (com ajustes por parâmetro depois da F5, ver `shared/perfis-movimento.md`).
- Voz: eletrônico, orgânico (vozes, animais) (metal: Latão, em dev).
