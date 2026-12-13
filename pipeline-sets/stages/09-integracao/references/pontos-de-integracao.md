# Pontos de integração no repo

Cada linha é um arquivo que muda quando um set entra. "Hoje" = estado 0.5-f4b. "Depois da F5" = quando os itens **criados na F5** existirem (`shared/codigo-do-jogo.md`). Seguir a coluna que vale no dia.

| # | Arquivo | Hoje | Depois da F5 | Rota |
|---|---|---|---|---|
| 1 | `assets/[slug]/pecas-v1.glb` | copiar o set final | igual | B, C |
| 2 | `assets/[slug]/CREDITS.txt` | autor, fonte, licença, data, md5, o que foi modificado, como regenerar | igual | todas (A: "procedural, sem asset externo"; D: "acabamento de [base]") |
| 3 | `assets/[slug]/ui/` | kit de UI final (o jogo ainda não lê) | igual | todas |
| 4 | `src/sets/[slug].js` | módulo procedural (A) ou fábrica no molde de `createClassicoSet` (B, C) | o mesmo, mais o manifesto do set | A, B, C |
| 5 | fábrica do set base (`src/sets/classico.js` ou `src/sets/brinquedo.js`) | ganhar uma opção de material, uma vez por set base | não muda: o manifesto traz `base` e `material` | D |
| 6 | `src/sets/registry.js` | import com `?v=` e entrada `{id, name, load}`; a ordem define o carrossel; acabamento de `.glb` reaproveita a promessa do `loadGlb` do set base | entrada vinda do manifesto | todas |
| 7 | `src/audio.js` | nova chave em `VOICES` (o id do set) | a voz vem do manifesto | todas |
| 8 | `src/view/motion.js` | só se houver perfil novo, com caminho reduzido | ajustes do 06 entram no manifesto; código só para perfil novo | opcional |
| 9 | `src/view/fx.js` | só se houver partícula nova (entra no pré-aquecimento) | igual | opcional |
| 10 | `src/view/board.js` + `boards` do registry | só no ramo tabuleiro | igual | opcional |
| 11 | `dev/asset-test.js` | lista esperada do `setList`, `checkSet` do set novo, teto de triângulos | nada (bancada genérica) | todas |
| 12 | `dev/view-test.js` | incluir o set no ciclo SETS, se a lista não vier do registry | nada | todas |
| 13 | `tools/prep-[slug].config.mjs` (ou a cópia `tools/prep-[slug].mjs`) | configuração do preparo, para regenerar | só a configuração, lida por `tools/prep-set.mjs` | B, C |
| 14 | `CREDITS.md` e `creditos.html` | linha do set | gerados do manifesto, se a F5 fizer isso | todas |
| 15 | `src/config.js` (`VERSION`) e todos os `?v=` | um valor novo, igual em todos os arquivos | igual | todas |
| 16 | `docs/PASSOS-TIAGO.md` | passos de teste no celular | igual | todas |

`PROTO` não muda: o id do set vai pela rede como texto (`isSetId` em `src/room.js`).

## Cuidados

- Cliente antigo em cache + cliente novo: com o mesmo `PROTO` eles conectam, e o antigo mostra as peças do outro no próprio set (`knownSet` em `src/ui.js`). Testar com um aparelho na versão anterior e conferir que nada some nem trava o lobby.
- O primeiro acesso no pior caso (dois sets baixados + Mármore) tem de caber na seção 3 do orçamento.
- O lobby mostra rei e cavalo do set: conferir o close no aparelho.
