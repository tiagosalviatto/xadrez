# Estágio 02: Referências e moodboard

Transforma o briefing em decisões de forma: um moodboard curto e uma folha de silhuetas 2D das 6 peças, vistas no tamanho em que o jogador vai vê-las. Na rota D (acabamento) este estágio é pulado: grava só `forma.md` com "geometria do set [base]".

## Inputs

| Source | File/Location | Section/Scope | Why |
|--------|--------------|---------------|-----|
| Previous stage | `../01-briefing/output/[slug]/briefing.md` | Full file | Tema, paleta, silhueta, referências, modo, rota |
| Reference | `references/guia-moodboard.md` | Full file | Quantas imagens, de onde, como anotar |
| Reference | `references/folha-silhuetas.md` | Full file | Como desenhar as 6 silhuetas e o teste de 42 px |
| Config | `../../_config/orcamento-tecnico.md` | seção 6 (Forma) | Proporções que a silhueta precisa respeitar |
| Config | `../../_config/dispositivos-referencia.md` | "Vista do jogo" | O tamanho real de uma casa na tela |

## Process

1. Rota D: gravar `forma.md` com uma linha ("geometria do set [base], sem mudança") e parar.
2. Juntar 6 a 9 imagens: as do Tiago (P4) mais as que faltam para cobrir forma, material, cor e clima. Uma frase "o que pegar daqui" por imagem.
3. Desenhar a folha de silhuetas: as 6 peças em preto chapado, lado a lado, em SVG, com as proporções da seção 6 do orçamento, e 2 variações do cavalo. Rota A: pode-se escrever os perfis direto no protótipo do 03 e **gerar** a folha da geometria (contorno da projeção de lado), para não ter duas fontes que divergem.
4. Reduzir a folha para 42 px por casa e para cinza. Conferir que as 6 se distinguem sem cor. Medida objetiva: sobreposição (IoU) das silhuetas a 42 px, alinhadas pelo pé; o par mais parecido não pode passar do pior par dos sets do jogo (Brinquedo: dama × rei 0,86). O três-quartos do jogo é o corpo girado 60° visto ao longo de z, isto é, **30° fora do perfil**.
5. **[Checkpoint, só no modo completo]** Mostrar moodboard e folha (grande e reduzida). No modo rápido, escolher a variação de cavalo que passa melhor no teste de 42 px e anotar "checkpoint pulado (modo rápido)" em `forma.md`.
6. Escrever as decisões de forma por peça: perfil, detalhe que identifica, o que fica de fora por orçamento.
7. Rodar o Audit e salvar.

## Checkpoints

| After Step | Agent Presents | Human Decides |
|------------|---------------|---------------|
| 4 | Moodboard anotado, folha de silhuetas em tamanho de jogo, 2 variações do cavalo | Qual cavalo segue, o que muda (mudança visual volta para `respostas.md`) |

## Audit

| Check | Pass Condition |
|-------|---------------|
| Silhueta 42 px | cada peça distinguível das outras 5 em preto chapado |
| Cavalo | lê como cavalo em três-quartos (o jogo gira 60°) |
| Proporções | ordem das alturas e peão ≤ 0,70 × rei, conforme orçamento |
| Fontes | toda imagem tem link e "o que pegar"; nenhuma vai como entrada de IA sem licença |

## Outputs

| Artifact | Location | Format |
|----------|----------|--------|
| Moodboard | `output/[slug]/moodboard.md` + `output/[slug]/img/` | Imagens com link e anotação |
| Silhuetas | `output/[slug]/silhuetas.svg` | 6 peças + 2 cavalos, 1 unidade = 1 casa |
| Decisões de forma | `output/[slug]/forma.md` | Tabela por peça (conclui o estágio) |
