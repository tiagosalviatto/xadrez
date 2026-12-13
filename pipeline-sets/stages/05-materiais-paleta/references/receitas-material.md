# Receitas de material (pontos de partida, MeshStandardMaterial)

Todos com a luz v2 do jogo e o mapa de ambiente que o Clássico já usa. Valores para ajustar na bancada, não para aceitar às cegas.

| Material | roughness | metalness | Mapa | Notas |
|---|---|---|---|---|
| Plástico fosco | 0,55 a 0,65 | 0 | nenhum, cor por vértice | é o Brinquedo (0,6) |
| Plástico brilhante | 0,25 a 0,35 | 0 | nenhum | cuidado com reflexo estourando nas brancas |
| Madeira | 0,45 a 0,6 | 0 | cor 512 px, normal opcional | é o Clássico; veio precisa de UV |
| Metal polido | 0,15 a 0,3 | 1 | nenhum | sem ambiente o metal fica preto: conferir nas duas vistas |
| Metal escovado | 0,35 a 0,5 | 1 | rugosidade 256 px opcional | |
| Pedra | 0,6 a 0,8 | 0 | normal 512 px | pretas de pedra tendem a sumir na casa escura |
| Cerâmica esmaltada | 0,2 a 0,3 | 0 | nenhum | |
| Vidro falso | 0,05 a 0,15 | 0 | nenhum | opaco; cor clara com leve azul; nunca transparente na base (a captura usa a variante transparente) |

Regras: brancas e pretas com as mesmas features (mesmo programa de shader); `FrontSide`; nada de `MeshPhysicalMaterial` com transmission.

## Acabamentos (rota D)

Variação só de material sobre a geometria de um set do jogo. Pontos de partida:

| Acabamento | Brancas | Pretas | Muda programa de shader? |
|---|---|---|---|
| Ouro polido | cor `#e8c66a`, roughness 0,2, metalness 1 | ônix: `#1b1b1f`, roughness 0,15, metalness 0 | sim no Clássico (desliga o mapa de cor da madeira); não no Brinquedo |
| Cromado | `#d9dde3`, roughness 0,12, metalness 1 | `#2a2d33`, roughness 0,2, metalness 1 | idem |
| Madeira queimada | o mapa de cor do Clássico multiplicado por um tom mais escuro | idem, mais escuro | não (só a cor que multiplica o mapa) |
| Fosco pastel | Brinquedo com outra paleta por vértice | | não |

Cuidados:
- Metal sem reflexo fica preto: a cena tem `RoomEnvironment` (`src/view/scene.js`), conferir nas duas vistas.
- "Brancas" metálicas claras perdem luminância com o ângulo: medir a banda nas capturas, não no hex.
- Emissivo próprio ("neon") usa o mesmo canal que o brilho de seleção, xeque e mate (`gold`, `red`): testar se o destaque continua visível antes de aceitar.