# Calibração do orçamento no celular (`calibrar`)

Os limites de tempo e de luminância de `orcamento-tecnico.md` foram estimados sem medir nada em celular. Este roteiro mede os dois sets que já estão no jogo no {{ANDROID_REFERENCIA}} e transforma as medidas em limites. Rodar uma vez antes do primeiro set; repetir se trocar o celular de referência ou se a bancada mudar.

Quem faz o quê: a **parte A** é do Tiago, com o celular na mão (≈ 15 min). A **parte B** é do agente, no PC. A **parte C** fecha os números.

## Antes (agente, PC)

1. Na raiz do repo: `python -m http.server 8765 --bind 0.0.0.0` (o Windows pode pedir para liberar a rede privada: liberar).
2. Descobrir o IP do PC na rede Wi-Fi e montar os endereços `http://[IP]:8765/dev/view-test.html`.
3. Conferir se a bancada genérica já mostra no HUD o tempo de cada unidade do pré-aquecimento e o tempo de `load()` de cada set (requisitos em `shared/codigo-do-jogo.md`, **criado na F5**). Se ainda não mostra, seguir o caminho "sem bancada genérica" em A2 e A3 e marcar essas medidas como aproximadas.

## Parte A: no celular (Tiago)

**A1. Linha de base do tick na SALA (no app publicado).**
1. Tire o app dos recentes. Abra, espere 10 s no menu.
2. JOGAR COM ALGUÉM → nome → COMEÇAR. Fique **60 s** na SALA sem encostar outro celular.
3. Volte ao menu, toque 5 vezes na versão (rodapé) → DIAGNÓSTICO → **COPIAR LOG** e cole no chat.
4. Repita mais 2 vezes. O agente lê as linhas "tick parado por" que caíram dentro da SALA e a linha "tick: … MAIOR".

**A2. Pré-aquecimento de cada set (`dev/view-test.html`, no Chrome do celular).**
- Com a bancada genérica: abrir o endereço, tocar **PRÉ-AQUECER** e ditar o tempo de cada unidade que aparece no HUD. Recarregar a página e repetir: 3 vezes.
- Sem bancada genérica (aproximado): abrir a página (só o Brinquedo carregado), PRÉ-AQUECER, anotar o "prewarmAll: … em X ms". Recarregar, tocar SETS até CLÁSSICO, PRÉ-AQUECER, anotar. O agente estima o Clássico pela diferença.
- Anotar sempre o **primeiro** número de cada sessão: o Chrome guarda shaders já compilados, então as repetições tendem a sair mais rápidas do que a primeira vez de um jogador.

**A3. Construção do set procedural.** Com a bancada genérica: ler no HUD o tempo do `load()` do Brinquedo. Sem ela: pular (fica "não calibrado").

**A4. Fluidez.** Abrir `dev/view-test.html?auto`, esperar os 19 lances e ditar a linha do HUD que começa com "DPR" (o número de "média … ms" e se o DPR caiu).

## Parte B: no PC (agente)

1. Capturas sem HUD da posição inicial, tabuleiro Madeira, 393 × 852: `dev/asset-test.html?set=classico&board=madeira&hud=0` e `?set=brinquedo&board=madeira&hud=0`.
2. Máscara das peças: pixels que mudam entre a captura com peças e a mesma câmera sem peças (modo da bancada genérica; sem ela, um script de captura do agente, fora do repo).
3. Luminância relativa (sRGB linearizado, 0,2126 R + 0,7152 G + 0,0722 B) mediana dos pixels de peça branca e de peça preta de cada set.

## Parte C: fechar os números

1. Preencher a seção 9 de `orcamento-tecnico.md` com data, aparelho e o pior de 3 de cada medida.
2. Aplicar a regra da seção 9 (meta = pior atual + 20%, teto = 2 × meta) nas seções 4 e 8 e trocar "(provisório)" por "(calibrado em [data])".
3. Banda de luminância: brancas ≥ (menor mediana das brancas atuais − 10%); pretas ≤ (maior mediana das pretas atuais + 10%). Se o Clássico cair fora da banda provisória, a banda é que muda.
4. Se A1 mostrar parada maior que 1,5 s na SALA **sem** set novo, parar e avisar o Tiago: o problema já existe hoje e nenhum set novo deve entrar antes de ele ser resolvido.

## Texto para `docs/PASSOS-TIAGO.md`

Este workspace não edita `docs/`. Quem integra copia o bloco abaixo para lá na próxima versão:

```
### Calibrar o pipeline de sets (≈ 15 min, uma vez)
O PC precisa estar servindo o repo na mesma Wi-Fi (o Claude avisa o endereço).
1. App: tire dos recentes, abra, espere 10 s. JOGAR COM ALGUÉM → COMEÇAR → fique
   60 s na SALA. Volte, 5 toques na versão → DIAGNÓSTICO → COPIAR LOG → me mande.
   Repita 3 vezes.
2. Chrome do Poco: abra o endereço da bancada → PRÉ-AQUECER → me diga os tempos.
   Recarregue e repita 3 vezes (o primeiro número é o mais importante).
3. Mesma bancada com ?auto no fim do endereço: espere os 19 lances e me diga a
   linha que começa com "DPR".
```
