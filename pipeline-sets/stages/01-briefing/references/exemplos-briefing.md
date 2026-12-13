# Exemplos de briefing

Os dois sets que já existem, escritos de trás para frente como se tivessem saído do formulário. Servem para calibrar o nível de detalhe, não para copiar o tema.

## CLÁSSICO

```
P1  nome:        CLÁSSICO
P2  tema:        o tabuleiro de madeira de clube, de verdade / sério, pesado, conhecido
P3  acabamento:  não
P5  materiais:   madeira clara / madeira escura (texturas PBR)
P6  paleta:      madeira natural / madeira escura / sem destaque
P7  estilização: 1
P8  silhueta:    Staunton
P9  movimento:   peso
P10 som:         madeira no feltro, grave e seco; mate como um sino escuro
P11 partículas:  poeira no pouso, brilho na captura
P12 tabuleiro:   Mármore, do mesmo pacote
P13 rota:        B (Poly Haven "Chess Set", CC0)
P14 mascote:     rei / girando devagar / "toc" pesado de madeira
```

Riscos na época: peso do arquivo (resolvido com texturas de 512 px) e cavalo ilegível de frente (resolvido com o giro de 60°).

## BRINQUEDO

```
P1  nome:        BRINQUEDO
P2  tema:        peças de brinquedo de plástico que dá vontade de apertar / fofo, saltitante, colorido
P3  acabamento:  não
P5  materiais:   plástico fosco
P6  paleta:      creme #f3e6cc / grafite #434957 / uma cor por tipo, igual nos dois lados
P7  estilização: 5
P8  silhueta:    reinterpretada (Staunton cartum, cabeças grandes, pés gordos)
P9  movimento:   elástico
P10 som:         plástico agudo, "boing", captura "puf", mate "uá-uá"
P11 partículas:  estouro no pouso, confete na captura e no mate
P12 tabuleiro:   não
P13 rota:        A (primitivas do three.js, menos de 3.000 triângulos por peça, 1 material, 0 bytes)
P14 mascote:     cavalo / no ápice do pulo / "boing" curto
```

Risco na época: "cara de arte de programador" (o plano B era um set voxel CC0).

## Um acabamento (exemplo, não existe no jogo)

```
P1  nome:        OURO
P2  tema:        o Clássico de troféu / raro, brilhante, solene
P3  acabamento:  classico
P5  materiais:   brancas ouro polido, pretas ônix brilhante
P6  paleta:      ouro / ônix / sem destaque
```

Tudo o mais vem do Clássico (peças, movimento, voz). O agente avisa no briefing: metal claro tende a ficar com luminância média (risco de banda) e trocar o mapa de cor por metal liso conta como família de material nova.
