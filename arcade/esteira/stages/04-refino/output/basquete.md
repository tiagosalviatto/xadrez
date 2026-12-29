# Basquete: refino

Os números de `../../02-construcao/output/basquete.md` são da versão anterior; valem os daqui.

## Corrigido
| Achado | O que mudou | Prova |
|---|---|---|
| 1. Recarregar zerava | O arremesso é reconhecido pela hora, não pela posição na lista: listas se juntam em qualquer ordem | `recarrega.mjs`: 42 x 50 nos dois celulares; com o `resumo` descartado uma vez, 31 pontos e 13 arremessos nos dois |
| 2. Polegar ao lado errava | Vale a linha do dedo à cesta ou a paralela à bola, conforme o hábito da pessoa; um grau custa o mesmo de qualquer lugar | tabela abaixo; toque real de 0 a 80 px: 14/14 em cada |
| 3. Segurar enfraquecia | A força vem dos últimos 80 ms de movimento, não do toque. Arrasto lento chega ao menos à frente do aro e não ensina ritmo. O ritmo fica guardado entre partidas | parar 100 a 600 ms: chuá |
| 4. Erro aumentado em segredo | Sequência não mexe mais na mira. Ajuda igual para todos. Bola nova balança de verdade e sai para o lado onde está | `balanco()`: a cena desenha a mesma conta que decide o voo |
| 5. Quem joga pior nunca ganha | Fogo vale +1. Nos 10 s finais, tudo em dobro e quem está atrás ganha de +1 a +9 por cesta; o extra encolhe enquanto alcança. A bola de quem está atrás pega fogo | tabela abaixo |
| 6. Cesta sumia | Rabo da chama some no caminho, bola que entrou sai em 0,5 s, "+N" ao lado da tabela com altura própria para cada um | fotos |
| 7. Peso | 4 em chamas: 53 → 51 chamadas (máx. 52), 357 mil → 240 mil triângulos (máx. 249,8 mil), medidos nesta rodada | rascunho `quatro2.mjs` |
| 8. Dedo antes do "Já!" | Conta como começo do arremesso | `dedo.mjs`: 1 arremesso |
| 8. Capa | Cesta e bola em chamas de perto, mascote pulando | `img/jogos/basquete.jpg` |
| 9. Subir era igual a andar | No último terço a cesta para 1,65 s, agacha, e corre 0,43 s para outro ponto | acerto parecido com o de andar, outro ritmo |
| Placar entregava a cesta | O número espera a bola cair, também depois do zero | `texto()` |

## Medido (gente simulada, erros supostos)
| Pessoa | Parada | Anda | Corre e para | Pontos sozinho |
|---|---|---|---|---|
| Criança | 37% | 37% | 34% | 29 |
| Iniciante | 52% | 46% | 46% | 54 |
| Comum | 65% | 53% | 56% | 83 |
| Bom | 77% | 62% | 63% | 122 |
| Craque | 81% | 65% | 61% | 151 |
| Afobado | 9% | 9% | 8% | 33 |

- Vitórias: iniciante x criança 88%, comum x iniciante 85%, bom x comum 81%, craque x bom 61%. Parar de propósito para ganhar extra vence só 45%.
- Computador: 1 x 0,45 em 66%; 0,45 x 0 em 65%.
- Acerto da pessoa comum por início do dedo (-120 a 120 px): mirando na cesta 65 66 66 70 63 68 65 64 64%; paralelo à bola 65 65 68 70 63 68 68 64 65%.
- Baterias `TUDO OK`: 2, 3 e 4 com 2% de perda, `SAIR=1` com 3, treino 0/0,45/1, dedo nas duas telas. Quadro p95 16,8 a 16,9 ms, também com 4 páginas.

## Aberto
- Comum x iniciante (85%) passa do alvo de 75 a 80%. Subir mais o extra leva craque x bom para perto de meio a meio.
- Mirar rende pouco sobre arremessar sempre reto: nada para iniciante e comum, 10% para o bom.
- A queda de acerto do iniciante com a cesta andando é de 6 pontos; o plano pedia 10. O teste dele foi afrouxado para 3.
- O extra pode chegar a +9: com o dobro aparece "+13". Se um arremesso chega atrasado, o placar do outro pode corrigir um ou dois pontos durante a partida; o final é igual em todos.
- Quem muda de jeito de arremessar no meio (mira do dedo x paralelo) pode errar o primeiro.
- Nenhuma pessoa jogou.
