# Crítica: Basquete (`basquete`)

Bonito, imediato, e o gesto quase nunca é ignorado. Não publicaria sem corrigir 1 e 2.
Provas: pasta de rascunho `basquete-critica` (`dedo.mjs`, `gente.mjs`, `rec*.mjs`, `ult.mjs`, `quatro.mjs` = Chrome com toque real por CDP; `sim.mjs`, `sim2.mjs` = node).

## Grave
**1. Recarregar a página pode zerar a pessoa até quase o fim.** Duas causas, ambas reproduzidas:
- **Casca (`partida.js`, vale para todos os jogos):** `pedir()` compara `performance.now() - pediu` com 1500 e `pediu` começa em 0. Página que abre o jogo antes de 1,5 s de vida nunca pede o resumo, e a repetição exige `pediu` diferente de 0. Repetir: `rec4.mjs 0 4000 120`: jogo aberto aos 916 ms, 4 s sem jogar, continuou com 0; o outro via 27. Fazer: `pediu = -1e9` e repetir sem depender de `pediu`.
- **Jogo:** arremessar antes de o resumo chegar ocupa a vaga 0. `poe` recusa a lista antiga, e os outros recusam os arremessos novos (vagas já usadas). Repetir: `rec5.mjs 1 0 120` (descarta de propósito o primeiro `resumo`): meu celular 9 pontos, o outro 25; os 6 arremessos novos não contaram para ninguém, só o 7º ocupou vaga livre. Fazer: ao restaurar, a lista antiga ocupa as primeiras vagas e os arremessos novos vão para o fim, reenviados; ou segurar o arremesso até o resumo.

**2. Polegar um pouco ao lado do centro erra mirando certo.** `alvoDe` só aceita a linha dedo-cesta se o toque começa a mais de 55 px da bola. Entre uns 30 e 55 px, justo onde o polegar direito pousa, mirar na cesta manda a bola para a esquerda.

| início do toque (centro 196) | mira média | cestas |
|---|---|---|
| 196 | -0,06 | 13/14 |
| 226 | -0,40 | 10/14 |
| 241 | -0,56 | 7/14 |
| 248 | -0,63 | 9/14 |
| 256 | 0,00 | 14/14 |

- Repetir: `gente.mjs a` (mão quase perfeita, cesta parada). O teste da casa sempre começa em x=200 e não vê isso.
- Fazer: tirar o limite de 55 px, ou misturar as duas leituras aos poucos a partir de 0.

## Médio
**3. Quem joga pior não ganha nunca.** Gente simulada da casa: iniciante vence comum em 2 a 3%, comum vence bom em 2%, criança vence comum em 0%. Tirar o dobro da sequência quase não muda (4%, 1%): a causa é a habilidade somada em cerca de 45 arremessos, não a bola de neve. Entre iguais está bom: quem lidera aos 15 s vence 68 a 70%, aos 35 s 74 a 76%. Fazer: ajuda de mira um pouco maior para quem está atrás, calculada do placar comum. É decisão de produto.

**4. O erro é aumentado em segredo.** Com 5 cestas seguidas o desvio vale 1,84 vez; arremesso antes de 650 ms, até 3,2 vezes mais. A bola sai mais torta do que o dedo apontou. No modelo comum, 24% dos erros (1121 de 4761) entrariam sem isso. Fazer: não passar de 1,0 na sequência e mostrar melhor a bola ainda solta.

**5. Segurar antes de soltar vira bola curta.** Parar até 160 ms funciona; 250 ms ou mais dá força -1,4 e erra. No começo da partida ainda estraga o ritmo aprendido: os próximos gestos normais saem com +0,93, +0,73, +0,61. Arrasto lento (200 px em 700 ms) também sai curto (-1,18) até o jogo se adaptar. Fazer: usar o melhor trecho do gesto inteiro, não aprender com gesto parado e guardar o ritmo entre partidas.

**6. Peso com 4 jogadores em chamas:** 93 chamadas e 455 mil triângulos por quadro (Piões 357 mil, Trombada 166 mil). Cada chama tem cerca de 7 mil triângulos. CPU 4x mais lenta, 4 páginas juntas: p50 40 ms, p95 69 ms; sozinha em treino: 18 e 30 ms. Fazer: chama com malha bem menor (as sete somam uns 50 mil); medir de onde vem o resto antes de cortar.

## Leve
**7. Quatro em chamas: a cesta some por instantes.** Chamas, estrelas e quatro "+6" cobrem tabela e aro na chegada (`q4-393x852-t1/t36500.jpg`, `t43000.jpg`). Em 360x640 o relógio cobre o topo da tabela e o alto do arco. Fazer: chama dos outros menor perto do aro; "+N" dos outros mais discreto.
**8. Dedo já no vidro no "JÁ!" é ignorado** (`dedo.mjs`, primeira linha): o primeiro arremesso ansioso não sai. Fazer: aceitar o toque iniciado na contagem.
**9. Depois do zero, o placar entrega a cesta antes de a bola cair** (`ult.mjs`: pontos no quadro seguinte ao arremesso, uns 0,85 s cedo).
**10. Não olhar compensa para quem joga mal.** Gesto sempre reto: iniciante 53 pontos contra 44 mirando; comum 73 contra 71. Para bom (97 x 110) e craque (127 x 157), mirar vale.

## Está bom
- Dois segundos bastam para entender. Minha bola é maior, central e mais viva; o "+N" traz rosto e cor. Com 2 jogadores tudo se lê.
- Saem bem: gesto curto (60 px), curvo, começando em qualquer altura, saindo pelo topo, dedo a 30 Hz, página a 20 fps (14/14 cestas). Dois polegares a cada 300 ms: 14/14. A cada 200 ms, 4 de 14 somem (limite de 250 ms).
- Metralhar não domina: 73 pontos a 255 ms contra 91 a 680 ms. Só a tabela perde: 68 a 99 contra 127.
- Cesta no último instante (12 a 17 ms antes do fim, 250 ms, 5% de perda, 3 celulares): conta igual em todos.
- Anfitriã sai (120 ms, 5%) ou some (250 ms, 5%), com 3: resultado igual em quem ficou. Nenhum erro de console.

## Não verificado
- Celular e polegar de verdade, som, vibração, iPhone (Safari), calor.
- Aba escondida, mensagem malformada na mesa, e se celular lento perde pontos por isso.
- Pontos e taxas de vitória vêm de gente simulada. O tempo de quadro com CPU lenta usa a placa de vídeo do computador e disputa com outras páginas: serve de alerta, não de medida.
