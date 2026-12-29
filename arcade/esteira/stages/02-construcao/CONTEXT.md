# 02 Construção

## Entradas
| Fonte | Onde | Por quê |
|---|---|---|
| Plano | `../01-conceito/output/<jogo>.md` | o que construir |
| Regras da casa | `../../_config/*.md` | como tem que parecer e responder |
| Contrato técnico | `../../../src/jogos/CONTRATO.md` | a interface |
| Regras do construtor | `references/regras-do-construtor.md` | limites, este PC, lições |
| Exemplo da mesma receita | coluna Exemplo de `_config/rede.md` | código que já passou |

## Processo
1. `src/jogos/<jogo>-regra.js` e o teste `testes/<jogo>.test.mjs`: regra, limites, partidas inteiras simuladas (duração e equilíbrio com 2, 3 e 4).
2. `src/jogos/<jogo>.js` jogável com formas simples; robô com `h`. Rode a partida.
3. Cena final em `<jogo>-cena.js`. Tire foto, olhe, corrija. Repita até a foto parecer de loja.
4. Molas, câmera, som e vibração nos momentos do plano.
5. Entrada em `src/catalogo.js` e capa `img/jogos/<jogo>.jpg` (640x480, sem texto, cena do jogo).
6. Bateria: `jogo.mjs` com 2, 3 e 4 (perda 0.02) e `treino.mjs` com `h` 0, 0.45 e 1.

## Saídas
| Artefato | Onde |
|---|---|
| Código e testes | `src/jogos/`, `testes/` |
| Relato | `output/<jogo>.md`: decisões, números medidos, o que ficou fraco |

## Auditoria
| Checagem | Passa se |
|---|---|
| Bateria | tudo `TUDO OK`, quadro p95 abaixo de 20 ms com 2 páginas |
| Foto | início, meio e fim com 2 e 4 pessoas parecem acabados |
| Alcance | nenhum arquivo de outro jogo mudou |
