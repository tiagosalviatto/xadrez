# Regras do construtor

## Limites
- Mexa só em: `src/jogos/<jogo>*.js`, `testes/<jogo>*.mjs`, `img/jogos/<jogo>.jpg`, a sua linha em `src/catalogo.js` e no mapa `quer` de `testes/jogo.mjs`, `_config/sons-desejados.md`, o seu relato.
- Defeito em código comum: relate. Conserto mínimo e necessário pode, se relatar.
- Sem commit, push ou stash: outra pessoa pode estar publicando desta mesma pasta.
- Nada de baixar, instalar, sintetizar som ou falar com serviço de fora.
- Código comentado em inglês, curto; linhas legíveis. Tela em português, mínima.

## Este PC
- Windows com Git Bash. O node demora 1 a 2 s para abrir: junte checagens. Comando longo vai para segundo plano ou em partes de menos de 2 min.
- No máximo 2 baterias de Chrome ao mesmo tempo. Com mais, falha o "som da contagem": é sobrecarga, repita sozinho. Feche só o que você abriu.
- Uso nos cabeçalhos de `testes/jogo.mjs` e `testes/treino.mjs`. Toque de verdade por CDP: veja `testes/piao-dedo.mjs`.

## O que os outros jogos ensinaram
- Meça primeiro, enfeite depois: regra e números passam no node antes da arte.
- Simule gente, não só robô: 2 a 6 s para pensar em jogo de turno, 250 ms de reação em jogo ao vivo. O relógio quase nunca pode decidir (menos de 5%).
- Tática chata (parado, girando, só no gás) precisa perder. Teste cada uma.
- O dedo mira ao encostar e age ao soltar, quando a escolha é precisa. Alvo de 48 px em 393 de largura e 46 em 360.
- "É a minha vez?" se responde em meio segundo, sem ler. Cor de jogador só quando é dele.
- Use a tela: o campo ocupa a largura, as peças são grandes, o vazio é erro.
- Nada que apareceu pode voltar atrás: enfeite a espera (balançar, rolar) até o fato ser confirmado.
- O "Já!" cobre o centro por 0,7 s: nada decisivo antes de 0,9 s.
- Eliminado precisa de algo para fazer ou volta em segundos.
- Quem abandonou não pode ganhar. Celular a 20 quadros não pode ter vantagem.
- No fim, deixe ver o último lance por 1,5 s antes de `ctx.acabar()`.
- Robô: `h` 1 ganha de 0,45 uns 70%; 0,45 ganha de 0 uns 70%.
- O gesto vale de qualquer ponto da tela e de qualquer ritmo: nada de degrau, nada de punição escondida. Dificuldade tem que ser vista.
- Bom ganha de mediano uns 75 a 80%, não 97%. O lance do recém-recarregado não pode apagar o que ele já tinha (`testes/recarrega.mjs`).
- Cena com 4 pessoas: até 250 mil triângulos e 60 chamadas de desenho. A capa mostra a ação de perto, sem céu vazio.
- `restaurar` e `receber` limitam tamanho, número e tempo do que chega.
- Guiar e golpear no mesmo dedo: o golpe é o traço rápido que termina com o dedo saindo, vale de qualquer distância, fica guardado e aparece na tela. Traço sem soltar é direção.
- Com 4, meça a espera de cada pessoa entre dois toques: mais de 10 s é raro, mais de 15 s é defeito.
- Movimento que decide lance anda em passo fixo, com a hora do toque: senão o celular lento ganha.
- Ausência de um instante nunca esconde ninguém: celular pisca, principalmente com 3 e 4. Fica parado, à vista. Teste com `PISCA=1` em `testes/jogo.mjs piao 3`.
- Resultado de lance é da mira, não do quique. Meça a chance de acerto por tamanho do erro: ela cai de uma vez, sem faixa de sorteio no meio.
- Regra de ponto cabe numa frase. Bônus de quem está atrás foi reprovado pelo Tiago.
- Com 3 ou 4, cada ação tem um alvo visível: quem, em quem. "Todos contra todos ao mesmo tempo" pareceu aleatório.
- Com 3 e 4, turnos cansam e "todos juntos" vira sorteio: ao vivo, com recarga curta por pessoa, resolveu os dois (`botao`).
- Seta ou mira na tela roda a física de verdade para a frente. Meça quantas vezes ela acerta.
- Comentário `//` só no fim da linha de verdade: duas vezes ele engoliu o código que vinha depois (tremor da Capotagem, bola no gol do Futebol de botão). Rode `node testes/engolido.test.mjs`.
- Tática de quem aperta tudo se mede com reação de gente (250 ms) e correndo atrás do mais perto, não só para um lado.
