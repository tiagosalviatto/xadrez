# Forma: LATÃO

checkpoint pulado (modo rápido). O que ele teria mostrado: `moodboard.md`, `silhuetas.svg` (grande) e `silhuetas-42px.png` / `silhuetas-42px-cinza50.png` (tamanho de jogo); reaparece no laudo do 08.

## Como a folha foi feita (atrito com a ordem do estágio)

Na rota A o contorno da silhueta **é** o perfil do torno. Em vez de desenhar um SVG à mão e depois copiar os pontos para o torno (duas fontes que divergem), o protótipo do 03 foi escrito primeiro com os perfis e a folha foi **gerada da geometria** (projeção ortográfica de lado, contorno externo, Douglas-Peucker 0,9 px a 200 px/casa). Script fora do repo: `scratchpad/f5/latao/stage02.mjs` + `silh.mjs`.

## Teste de 42 px (objetivo, contra os sets do jogo)

"Distinguível" não tem número no estágio. Usei a sobreposição (IoU) das silhuetas a 42 px por casa, alinhadas pelo pé: quanto menor, mais distintas. Régua: o Brinquedo, que já está no jogo.

| Par mais parecido | Latão | Brinquedo |
|---|---|---|
| dama × rei | 0,817 | 0,860 |
| cavalo × torre (perfil) | 0,764 | 0,792 |
| bispo × dama | 0,748 | 0,782 |
| cavalo em três-quartos (como no jogo) × a peça mais parecida | 0,767 (torre) | 0,786 (torre) |

O Latão é mais distinguível que o Brinquedo em todos os pares medidos. Passa.

## Cavalo: 2 variações

| Variação | Desenho | Pior IoU em três-quartos | Pior IoU de perfil | Decisão |
|---|---|---|---|---|
| A | cabeça Staunton (testa, focinho, queixo) com crina em 3 degraus | 0,767 | 0,764 | **segue** (decisão provisória do Claude, modo rápido) |
| B | bloco geométrico, sem crina | 0,785 | 0,781 | descartada |

Na folha, o três-quartos é o ângulo do jogo: corpo girado 60° (`KNIGHT_TURN`) visto ao longo de z, isto é, 30° fora do perfil. (Primeira tentativa usou o ângulo errado, 60° fora do perfil, e o cavalo virava um borrão nas duas variações; vale uma linha em `folha-silhuetas.md`.)

## Decisões por peça

Alturas medidas na geometria (casas). Orçamento §6: rei 1,20–1,45; peão ≤ 0,70 × rei; rei ≥ 1,05 × dama; pé ≤ 0,76; largura ≤ 0,80.

| Peça | Altura | Pé | Perfil | Detalhe que identifica | Fora por orçamento |
|---|---|---|---|---|---|
| Peão | 0,744 (0,56 × rei) | 0,58 | pé baixo, haste cônica, colarinho | bola lapidada (10 × 7 facetas) | nada |
| Torre | 0,840 | 0,63 | tambor reto, parapeito largo | 6 ameias recortadas como dentes de engrenagem | janela/porta (não lê a 42 px) |
| Cavalo | 0,979 | 0,62 | extrusão com bisel duplo sobre pé torneado | crina em degraus, parafuso no lugar do olho | orelhas separadas (a ponta da extrusão faz o papel) |
| Bispo | 1,005 | 0,60 | haste fina, colarinho, mitra em ovo lapidado | lâmina inclinada atravessando a mitra (lê como corte) e botão | fenda vazada (exigiria CSG) |
| Dama | 1,152 | 0,65 | corpo em taça, colarinho | coroa = roda dentada de 12 dentes, cúpula e bola lapidada | pérolas individuais |
| Rei | 1,330 | 0,68 | o mais alto, cinta larga sob a coroa | coroa de relógio serrilhada (24 estrias) sob a cruz | cruz trabalhada |

Rei/dama = 1,155 (≥ 1,05). Ordem: peão < torre < cavalo < bispo < dama < rei.

## Audit

| Check | Resultado |
|---|---|
| Silhueta 42 px | passa (tabela acima; todos os pares abaixo do Brinquedo) |
| Cavalo | passa: lê como cavalo em três-quartos (IoU 0,767, abaixo do Brinquedo) |
| Proporções | passa: ordem das alturas, peão 0,56 × rei |
| Fontes | passa: toda referência tem link e "o que pegar"; nada baixado, nada como entrada de IA |
