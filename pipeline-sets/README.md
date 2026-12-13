# Pipeline de sets: como criar um set em 3 passos

Esta pasta é uma "fábrica" de sets de peças para o Xadrez 3D. Você descreve o set num formulário, aprova algumas telas e o Claude faz o resto: peças, cores, movimento, som, miniaturas e a entrada no jogo.

Abra o Claude Code **dentro desta pasta** (`pipeline-sets/`). Na primeira vez, diga `setup` (6 perguntas sobre a fábrica, todas com resposta padrão) e depois `calibrar` (uns 15 minutos com o Poco na mão, para acertar os limites de desempenho).

## 1. Diga `novo set` e preencha o formulário

O Claude mostra um formulário curto. Só duas linhas são obrigatórias: o **nome** e o **tema em uma frase**. O resto já vem preenchido com um padrão; mude só o que quiser. Exemplo de resposta inteira:

```
P1 nome: LATÃO
P2 tema: peças de oficina de relojoeiro / preciso, pesado, brilhante
P5 materiais: metal escovado
P6 paleta: latão / gunmetal / nenhum
```

Este formulário é o **único** lugar onde você passa parâmetros visuais. Se mudar de ideia depois, é só dizer ("as pretas mais escuras") que o Claude corrige a resposta no formulário e refaz a partir dali.

## 2. Aprove as telas que ele mostrar

No **modo rápido** são 3 paradas:

1. **Briefing:** o resumo do set em uma página. Aprove ou ajuste.
2. **Peças cruas:** as 6 peças lado a lado com o desenho aprovado e, se o modelo vier da internet, a licença. Aprove, troque uma peça ou mude de caminho.
3. **Laudo e portão estético:** o set novo ao lado do Clássico, no tabuleiro, misturado com os outros sets, com as miniaturas e os números medidos no celular. Responda três perguntas: está no nível do Clássico? Parece do mesmo jogo? Dá vontade de escolher?

No **modo completo** (o padrão no primeiro set) ele também para no moodboard, nas cores, no movimento e no som.

## 3. Diga se publica

No fim o set fica pronto numa branch `set/[nome]`, com as bancadas verdes e os passos de teste escritos em `docs/PASSOS-TIAGO.md`. Nada vai para o site sem o seu "pode publicar". Depois de publicado, diga `arquivar [nome]` para limpar as pastas de trabalho.

## Atalhos

| Diga | O que acontece |
|---|---|
| `status` | Mostra em que passo está cada set (dá para ter vários ao mesmo tempo) |
| `continuar latao` | Retoma um set parado |
| `só kit classico` | Gera as miniaturas e cores de um set que já está no jogo |

## Por que alguns sets custam mais

Um set que usa um movimento que já existe (**peso**, como o Clássico, ou **elástico**, como o Brinquedo) sai só de parâmetros. Um **acabamento** (as mesmas peças de um set existente com outro material, como "Clássico de ouro") é o caminho mais barato de todos. Um movimento ou uma partícula inéditos precisam de código novo: o formulário avisa quando isso acontece.
