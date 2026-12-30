# Crítica: Capotagem (`capota`)

Não publica ainda, com 2, 3 nem 4: depois do primeiro estouro a pista treme sem parar até o fim da partida. É uma linha. Corrigida e revista na tela, publica com 2. Com 3 e 4, faça também os itens 2 e 3 antes.

Regra, rede, física e peso estão bons. Não achei carro sumido durante o jogo, ponto dado e tirado, nem partida travada.

Provas em `C:/Users/tiago.salviatto/AppData/Local/Temp/claude/s/488424871355/scratchpad/capota-critica/`. Três tipos:
- **Tela**: Chrome real (`treme`, `toque`, `troca2`, `leitura`, `cai`, `esconde2`, `mem`, `nomes`).
- **Conta**: a regra do jogo rodando sozinha (`hab`, `pulo`, `pedido`, `preso`, `alt`, `fimsome`).
- **Rede**: vários aparelhos simulados com o `compasso.js` de verdade (`rede`, `lixo`).

Nas contas, "robô 0,5" e "robô 1" são o robô do próprio jogo em nível médio e forte. "Pessoa minha" é um modelo que escrevi, sem usar o robô.

## Grave
**1. A tela treme sem parar.** (Tela, 2 pessoas, 393x852.)

| tempo de jogo | tremor vertical máximo |
|---|---|
| 0 a 4 s, antes do primeiro estouro | 0 |
| 4 a 42 s, em todas as janelas de 2 s | 0,20 unidade, cerca de 5 px para cada lado |

- Nunca diminui. São umas 11 a 13 idas e voltas por segundo, com pista, carros e nomes juntos.
- Causa: em `capota-cena.js`, na linha de `zoom += ...`, o comentário `// whoever is at the edge never leaves the screen` engoliu o `treme *= Math.exp(-9 * dt);` que vem depois. É o mesmo tipo de erro do item 3 do Futebol de botão.
- Fazer: pôr o `treme *= ...` na linha de baixo. Repetir `node treme.mjs`: tem de voltar a 0 entre os estouros.

## Médio
**2. "Gás e pulo sem parar" é bom demais.** A tática: segurar para o lado do carro mais perto e pedir pulo o tempo todo, sem olhar mais nada. (Conta, 80 a 200 partidas por caso; margem de 5 a 11 pontos.)

| contra | vence | justo |
|---|---|---|
| 1 robô 0,5 | 50% | 50% |
| 1 robô 1 | 29% | 50% |
| 2 robôs 0,5 | 29% | 33% |
| 3 robôs 0,5 | **37%** | 25% |
| 1 pessoa minha mediana | **80%** | 50% |

- Quem joga assim morre pouco sozinho porque os 2 s de bolha escondem os tombos.
- Fazer: bolha de 1 s (`TICKS.protege` de 120 para 60). Testei numa cópia, 150 partidas: com 4 cai de 37 para 29%; com 2, de 50 para 35%. Os tombos sozinhos dele sobem de 1,7 para 4,2 por partida com 4. O robô 1 contra três robôs 0,5 fica igual (43%, era 44%).
- Não encurte o descanso do pulo: com 12 passos em vez de 32, essa tática vai a 83% com 2.

**3. Com 4, passa-se mais da metade da partida sem poder bater nem apanhar.** (Conta, pessoas minhas.)

| | 2 | 4 |
|---|---|---|
| inchando ou fora | 17% | 25% |
| na bolha, que também não machuca ninguém | 23% | 32% |
| valendo | 60% | 43% |

- Cada estouro custa cerca de 3,6 s. Nada na tela diz que quem está na bolha não pontua: dá para cair em cima de alguém e nada acontecer.
- Fazer: a mesma bolha de 1 s do item 2.

**4. O pulo pedido muitas vezes não sai, ou sai atrasado, e o celular responde como se tivesse saído.**

| momento do pedido (Conta) | o que acontece |
|---|---|
| no ar | perdido |
| ao tocar o chão | sai 0,53 s depois |
| 0,25 s depois do pouso | sai 0,28 s depois |
| 0,53 s depois do pouso | sai na hora |

- Com 4, dos instantes com o carro no chão, 65% ainda são de descanso (espera mediana de 0,32 s). O pulo atrasado sai mesmo que a pessoa já tenha mudado de ideia.
- No código, `pula()` agacha o carro e vibra sempre, mesmo no ar. O único aviso é a setinha pequena, debaixo do polegar.
- Quando pode, sai bem: 83 a 100 ms do comando ao salto (Tela, 8 medidas).
- Fazer: só agachar e vibrar quando o pulo vai sair. Guardar o pedido por uns 0,2 s, e não 0,57. Acender o botão inteiro quando estiver pronto.

**5. O placar aperta em 360.** (Tela.)
- Com 4, o número passa da borda da própria pílula: "12/12" vai até 98 px e a pílula acaba em 94 (`l4-360/98-fim.jpg`).
- Com 2, um nome de 12 letras no adversário faz "Você" virar "V..." (`nomes2-360.jpg`).
- Com 3 e 4 não há nome, só a carinha na cor certa. Ela liga bem à cor do carro, mas nada marca qual é a minha, e os nomes sobre os carros somem 0,6 s depois do "Já!".
- Fazer: mostrar só o número, sem "/12" (o alvo cabe no relógio ou no cartão); contorno na minha pílula; "Você" nunca encolhe.

## Leve
**6. Pulo sem querer.** (Tela.)
- Trocar de lado com os dois polegares encostados, 30 a 75 ms depois do primeiro toque, pula: 3 de 3.
- Deslizar um dedo da esquerda para a direita em arco, subindo 30 px, pula: 4 de 4.
- Subir o polegar devagar (90 px em 0,6 s) também pula: 4 de 4.
- Tremor de 10 px e rolar 20 px não pulam: 0 de 4 cada.
- Fazer: `JUNTOS` de 90 para uns 45 ms e exigir que o movimento seja mais para cima do que para o lado.

**7. No fim, quem estourou não volta.** Em média ficam de fora 1,0 carro com 2, 1,4 com 3 e 1,7 com 4, até o cartão do resultado (Conta). Em `j4/capota-4-4-fim.jpg` só aparecem 2 dos 4. Fazer: trazer todos de volta na comemoração, como já se faz com o vencedor.

**8. Batida que murcha.** (Rede.) O carro começa a inchar na tela e desincha.

| atraso e perda | inchaços que murcham | dos meus golpes |
|---|---|---|
| 60 ms, 0% | 0,1% (2), 0,5% (4) | 0,4% / 0,2% |
| 120 ms, 2% | 1,3% (2), 2,4% (4) | 1,8% / 3,5% |
| 250 ms, 5% | 11% (2), 17% (4) | 15% / 15% |

Dura 33 a 66 ms na mediana. O ponto só aparece depois de confirmado, então nunca volta atrás. Aceito como está.

**9. Anfitrião que cai de repente** (bateria, sem sinal): até outro assumir, em uns 10 s, ninguém estoura e o placar para; depois os pontos chegam juntos. (Rede, com troca aos 9 s.) Fechando a página, o jogo seguiu normal (Tela).

**10. O cartão não mostra onde pôr o dedo.** "Dirigir e girar" é uma bolinha e "Pular" é uma seta, sem os dois botões. Suposição: a pessoa acha a direção sozinha e demora a achar o pulo. Fazer: desenhar os dois botões, com a seta saindo de um deles.

## Está bom
- **Habilidade manda.** (Conta.) Robô 1 contra robô 0,5: 71% com 2, 51% com 3, 44% com 4. Dedo ao acaso: 7%, 3% e 4%. Só segurar o gás: 3% com 2, 1% com 4.
- **Ser ignorado não ganha.** Parado: 0% com 3 e com 4. Fugindo: 5% com 2, 0% com 3 e 4. Parado e pulando: 15% contra o robô 0,5 e 4% com 4, mas ganha de gente fraca (93% contra a minha pessoa mediana).
- **Lugar na pista:** 50/50 com 2 e 33/32/35 com 3 (600 partidas cada). Com 4, 25/25/28/22 (600, margem de 4).
- **Anfitrião e 30 quadros:** sem vantagem. (Rede.) O anfitrião venceu 43% (300 partidas) num lugar e 49% (500) no outro; com 4, 19% (200, justo 25): se há efeito, é contra ele. O aparelho a 30 quadros venceu 54% com 2 e 25% com 4.
- **Física:** 270 partidas com comandos ruins, nenhum carro dentro do chão, no máximo 1,8 s com o gás apertado sem sair do lugar e 2,4 s de cabeça para baixo.
- **Fim:** 60 a 75 s na mediana, e com gente jogando quase nunca acaba pelo relógio. Os dois parados: empate aos 150 s.
- **Dedo:** sair por baixo ou pelo lado mantém o gás; toque cancelado solta; segurar um lado e bater no outro volta certo.
- **Ninguém some no jogo:** presença piscando, 0 falhas em 1.671 leituras; com 4 em 360, 0 em 26 mil. Carro com mais de um quarto fora da tela: 1% do tempo.
- **Queda e volta (Tela):** recarregar com 2 e com 4, anfitrião saindo com 3 e com 4, página congelada por 10 s: placar final igual em todos. Com 2, se um sai, a partida acaba sem resultado, que é a regra da sala.
- **Placar igual entre aparelhos:** em 1.300 partidas simuladas com 2, todas. Com 4, uma em 200 terminou diferente na minha simulação, que não inclui a mensagem final do anfitrião; o app inclui, e na tela não vi diferença.
- **Diferente do plano, e bom assim:** alvo de 8, 10 e 12 pontos, e estourar sozinho não dá ponto a ninguém.
- **Mensagem malformada:** 1 minuto de lixo, nenhum erro e placar igual.
- **Treino:** contra a pessoa mediana, o robô vence 29% no nível 0, 68% no 0,5 e 83% no 1.
- **Peso com 4:** 43 chamadas de desenho (máximo 48), 275 mil triângulos, memória estável em 7 a 8 MB por duas partidas seguidas. Com 3 páginas juntas, 95% dos quadros em até 16,9 ms.
- **Leitura:** a seta marca o meu carro, o botão tem a minha cor, a estrela voa para quem fez o ponto.

## Não verificado
- Gente de verdade, celular de verdade, iPhone, som. O ponto mais fraco é o item 2: depende de o robô 0,5 parecer uma pessoa mediana. A minha pessoa mediana pula na hora errada e exagera o problema.
- Se alguém descobre o pulo sozinho (item 10).
- Tremor corrigido: não testei, porque não altero o jogo.
- Dedo real em 360x640: só medi em 393x852.
- Queda brusca do anfitrião na tela: só na simulação de rede.
