# Checklist de validação

Cada linha: o que testar, como medir, o que passa, e para qual estágio voltar se falhar. Limites numéricos vêm de `_config/orcamento-tecnico.md` (não repetidos aqui).

## A. Automático (`dev/asset-test.html`)

Os checks por set abaixo existem hoje só para `classico` e `brinquedo`; para um set novo, a bancada genérica (**criado na F5**) os aplica sozinha. Sem ela, enxertar `checkSet(loaded.[slug], '[slug]')` e a lista esperada do `setList` na cópia de trabalho (ver `bancadas.md`).

| Teste | Como | Passa | Se falhar |
|---|---|---|---|
| Formato do SetObj | check `[slug]_shape` | id, name, motion, makePiece, dispose | 04 |
| Base e pé | checks `_base`, `_foot` | y = 0, pé centrado < 0,03 | 04 |
| Altura | checks `_height`, `_order` | `userData.height` = topo; ordem das alturas | 02 ou 04 |
| Cavalo | check `_knight` | focinho branco z < 0, preto z > 0 | 04 |
| Compartilhamento | check `_shared` | todas as peças do mesmo tipo e cor dividem geometria e material | 04 |
| Triângulos | check `_triangles` | dentro do teto por peça (`_config/orcamento-tecnico.md`, seção 2) | 04 |
| Sets antigos | todos os outros checks | continuam verdes | 09 |

## B. Calibração

Não é feita aqui. A banda de luminância e os tempos são calibrados uma vez pelo `calibrar` (`_config/calibracao-celular.md`) e lidos da seção 9 de `_config/orcamento-tecnico.md`. Se a seção estiver vazia, os itens dependentes saem "não calibrado" no laudo e o Tiago recebe o pedido de `calibrar`.

## C. Leitura e sets mistos

| Teste | Como | Passa | Se falhar |
|---|---|---|---|
| Silhueta | captura em cinza, 42 px por casa | os 6 tipos distinguíveis | 02 |
| Lado | 4 capturas mistas | brancas de qualquer set leem como "claras" ao lado das pretas de qualquer set | 05 |
| Tipo misturado | dama do set novo ao lado do rei do outro set | ninguém confunde dama com rei entre sets (alturas relativas coerentes) | 02 ou 04 |
| Casa escura | pretas sobre casa escura, Madeira e Mármore | contorno visível | 05 |
| Cavalo | close do lobby (rei + cavalo) | lê como cavalo nos dois lados | 02 |
| Teste com gente | mostrar 2 capturas mistas a alguém que não conhece o jogo | diz de quem é cada peça em menos de 5 s | 02 ou 05 |

## D. Toque e movimento (`dev/view-test.html`)

| Teste | Como | Passa | Se falhar |
|---|---|---|---|
| Toque | `?pickcheck` | sem falhas novas; peça alta não rouba toque da casa de trás | 04 |
| Cenários | `?cenarios` com o set nas duas cores e misturado | lance, captura, xeque, mate, promoção, roque | 06 |
| Reduzido | MOVIMENTO = true | sem pulo, tremor, partícula | 06 |
| RÁPIDA | setSpeed(0,5) | nada some ou trava | 06 |
| Som no instante | ouvir com os eventos | o som cai no pouso, não antes | 07 |

## E. Celular

| Teste | Como | Passa | Se falhar |
|---|---|---|---|
| Pré-aquecimento | PRÉ-AQUECER, ler a unidade do set no `warmLog` | dentro do teto | 05 (famílias de material) |
| Construção (rota A) | tempo do `load()` no aparelho | dentro do teto | 03 (mover para `tools/`) |
| Download (B, C) | rede 4G simulada, progresso no lobby | progresso real, sem travar a SALA | 04 |
| fps | 10 lances com captura | sem queda de DPR que fique lembrada | 04 ou 05 |
| Áudio iPhone | primeiro toque, depois troca de app e volta | sons voltam | 07 |

## F. Kit de UI

| Teste | Como | Passa | Se falhar |
|---|---|---|---|
| Completo e no formato | `shared/kit-ui.md`, seções 1 e 2 | 12 miniaturas, vitrine, silhuetas, 3 cores, pose, som-assinatura | 05 (miniaturas, silhuetas, cores), 06 (pose), 07 (som) |
| Leitura a 22 px | miniaturas reduzidas, em cinza, sobre fundo claro e sobre `--bg` de `styles.css` | 6 tipos e 2 cores distinguíveis | 05 |
| Bate com o 3D | silhuetas sobre a captura ortográfica das peças | contorno coincide (sem peça "redesenhada") | 05 |
| Contraste | sementes OKLCH | `contraste`/`base` ≥ 4,5:1, `acento`/`base` ≥ 3:1 | 01 (paleta) |
| Bytes | soma dos arquivos | dentro da linha "Kit de UI" do orçamento | 05 |

## G. Portão estético

| Teste | Como | Passa | Se falhar |
|---|---|---|---|
| Lado a lado | `portao-estetico.md` | as 3 respostas do Tiago são "sim" | o estágio que a frase dele indicar |