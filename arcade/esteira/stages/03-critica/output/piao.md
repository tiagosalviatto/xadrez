# Crítica: Piões (`piao`)

Bonito, claro e forte até 120 ms de atraso. Não publicaria sem corrigir 1 e 2. Nenhum erro de console e mesmo placar final em todas as partidas que terminaram.
Provas e roteiros: pasta de rascunho `piao-critica` (`mesa.mjs` = toques reais no Chrome; `rede.mjs`, `desf.mjs`, `fps*.mjs`, `ataque.mjs`, `estr*.mjs` = node).

## Grave
**1. Com 250 ms, quem caiu "descai".** O jogador se vê caindo e volta para dentro da tigela; a estrela de vencedor aparece em quem está caindo.
- Prova: `mesa.mjs limite 4 250 0.05 13000`, `t6.jpg`, linha 1, de 688 a 1138 ms: rosa e azul fora, estrela no amarelo; depois rosa e azul dentro e o amarelo caindo com a estrela.
- Tombos mostrados e desfeitos (robôs, 24 partidas por caso, 1% de perda; `desf.mjs`):

| atraso | 2 jogadores | 4 jogadores |
|---|---|---|
| 120 ms | 1,0% | 0,4% |
| 180 ms | 3,0% | 1,4% |
| 250 ms | 28,9% (86/298) | 13,1% (232/1777) |

- Com 250 ms, 107 desses 318 piões nem caíram naquela rodada.
- Fazer: `cai()` dispara com 4 passos (`piao-cena.js`, `umPiao`). Segurar o pião balançando na borda por um tempo ligado ao atraso medido, e só dar estrela, som de ponto e tombo final com `C.firme`. Repetir a tabela.

**2. Uma mensagem `resumo` ruim congela o celular até o fim da partida.**
- Repetir: `mesa.mjs ataque 3 120 0 40000`. A página 3 manda `resumo` com passo 1e9 para as outras duas: passo parado em 1000000000 e placar parado em 0-1-0 nas três leituras, ao longo de 13 s. Se atinge o anfitrião, ninguém mais pontua.
- Causa: `partida.js` aceita `resumo` de qualquer um, mesmo sem ter pedido; `restaurar` usa `adota(..., true)`, sem limite de passo; depois toda foto boa é "antiga" e é recusada.
- Parente: foto do anfitrião até 900 passos à frente é aceita e congela o convidado por até 15 s (`ataque.mjs`). Exige um anfitrião defeituoso.
- Fazer: aceitar `resumo` só com `falta` ligado e de quem poderia responder; recusar passo distante do relógio da sala (por exemplo, mais de 60); se `agora` ficar muito à frente do relógio, voltar. A Capotagem herda isso.

## Médio
**3. Celular a 20 fps leva vantagem.** Mesma "gente" dos dois lados, 800 partidas: 20 contra 60 fps vence 62,7% (controle 60 x 60: 52,6%; 30 x 60: 52,7%). Com robôs, 60,5%.
- Causa: `fala()` carimba com o `agora` do quadro anterior; a 20 fps o comando vale até 3 passos mais cedo.
- Fazer: carimbar a partir do passo novo (`floor(relogio / MS) + ADIANTA`). Numa cópia de prova, 20 x 60 caiu para 49,0%, mas 30 x 60 foi para 43,8%: meça antes de fechar.

**4. O "JÁ!" cobre a primeira batida.** Com 4, os piões da frente ficam atrás da palavra enquanto já se controla (`t6.jpg`, linha 2). Fazer: subir a faixa para o céu ou encurtar.

## Leve
**5. Rodada sem vencedor é muda** (0 a 2% das rodadas): todos caem e a próxima começa sem sinal (`t4.jpg`, linha 2). Um som e um gesto comum bastam.
**6. Com 2 jogadores precisos, a murcha decide.** Modelo de gente com pouco erro: 91 a 100% das rodadas passam de 12 s e 7 a 25% das partidas empatam no tempo. Com erro maior: 17 a 41% e quase nenhum empate. Testar murcha aos 9 s com 2.
**7. O terço de baixo da tela é só cenário.** A tigela já ocupa a largura toda; é o lugar do polegar. Só vale mexer se sobrar tempo.
**8. Plano e código divergem:** com 3 jogadores o plano diz 3 pontos; `ALVO` usa 4.

## Estratégias (300 partidas cada, 2 jogadores, sem rede)
"Gente" vê 250 ms atrasado. Vitórias contra o robô:

| estratégia | robô 0,3 | robô 0,6 | robô 1 |
|---|---|---|---|
| parado (sem atraso) | 0% | 0% | 0% |
| rodar perto da borda | 0% | 0% | 0% |
| ficar no centro | 54% | 0% | 0% |
| centro e revidar | 97% | 22% | 0% |
| empurrar reto, mira boa | 100% | 96% | 44% |
| empurrar reto, mira ruim | 66% | 5% | 0% |

- Nenhuma tática passiva domina. Empurrar reto com boa mira é forte demais contra o robô 0,6.
- Entre gente, mirar por dentro vence empurrar reto em 78%: há o que aprender.

## Está bom
- Batida clara e forte (`t1.jpg`, `t2.jpg`); borda, seta e anel dizem onde estou; a murcha se entende sozinha.
- Anfitrião: 46,6% (120 ms) e 50,9% (250 ms) com 2; 34,2% com 3; 21,7% com 4. Sem vantagem. Lugares equilibrados.
- Com 3: anfitriã sai, some sem aviso, página recarrega (volta na mesma rodada) e aba escondida por 10 s: a partida segue e o placar bate.
- Comandos com NaN, texto, números enormes ou 4 s no futuro, e foto falsa vinda de convidado: ignorados ou sem efeito.
- 2 páginas: quadro p95 16,9 ms.

## Não verificado
- Celular de verdade, polegar de verdade, som e vibração. O cansaço de segurar o dedo o tempo todo só se mede com gente.
- Com 2 jogadores, sumir 10 s encerra a partida sem resultado (regra da sala, 8 s): vi, não julguei.
- 60 ms e 120 ms com 5% de perda só no node, não no Chrome.
- Todas as taxas de vitória vêm de modelos simples de gente.
