# CHECKLIST do spike 3D (F0b)

Objetivo: decidir, com números de celular real, se a cena 3D segue como está
(câmera ~62°, FOV 32, peças Poly Haven cruas, giroscópio) ou se recua
(câmera mais de cima, "tudo no meu set", assets mais leves).

## Onde abrir

| Aparelho | Como abrir | Observação |
|---|---|---|
| iPhone, Safari | `https://tiagosalviatto.github.io/xadrez/spikes/3d/` | O giroscópio **só** funciona em HTTPS (Pages). |
| Android, Chrome | mesma URL | |
| Android, dentro do APK | pela página-stub da F0(a) (link para `spikes/3d/`) ou com `GAME_URL` temporário apontando para `/xadrez/spikes/3d/` | É o teste que mais importa: WebView do app. |
| PC (só para conferir se abre) | `python -m http.server 8000` na raiz do projeto → `http://localhost:8000/spikes/3d/` | Em `http://<ip-do-PC>:8000` o celular abre, mas **sem** giroscópio (não é HTTPS). Serve para fps e toque. |

Antes de medir: Wi-Fi, brilho normal, sem modo economia de bateria, sem outras abas
pesadas. Segure o celular em retrato, a ~35 cm do rosto. O asset é o cru de ~7 MB
(o primeiro carregamento demora; isso **não** é o peso final, ver `tools/README.md`).

## Como ler o HUD (topo)

- `fps X · pior quadro Y ms`: média dos últimos 2 s em que houve render. `parado (sem render)` = nada sendo desenhado (o esperado em repouso).
- `draw calls`, `triângulos`: do último quadro.
- `DPR`: efetivo (aparelho, teto escolhido no botão DPR).
- `casa (px css)`: tamanho de uma casa no centro, na fileira de perto e na do fundo.
- Linha amarela embaixo: casa tocada, distância do toque ao centro da casa (em casas), `GRUDOU` quando o toque foi puxado para um alvo marcado. Abaixo: `raio na peça` (qual peça o dedo cobriu de fato) e a média/máximo dos toques **naquela câmera**.

## Testes (repetir em cada aparelho)

### 1. Render sob demanda
- Abra, espere carregar, **não toque** por 3 s.
- **SEGUIR:** HUD mostra `parado (sem render)`.
- **NÃO SEGUIR:** fps continua contando sem ninguém tocar (o loop não está parando; bateria e calor vão sofrer).

### 2. fps animando, por DPR e por set
- Para cada SET (CLÁSSICO e BRINQUEDO; MISTO opcional) e cada DPR (2, 1,5, 1): ligue ANIMAR, espere 10 s, anote `fps` e `pior quadro`. Desligue (PARAR).
- Depois, 5 min de ANIMAR no CLÁSSICO com DPR 2: anote se o aparelho esquentou (frio / morno / quente).
- **SEGUIR:** ≥ 55 fps com DPR 1,5 ou 2 no CLÁSSICO, pior quadro ≤ 33 ms, no Android médio **e** no iPhone.
- **SEGUIR COM AJUSTE:** só chega a 55 fps com DPR 1 → seguir, com DPR adaptativo (F4) e texturas 512 (F3) como obrigatórios.
- **NÃO SEGUIR:** < 45 fps mesmo com DPR 1 no CLÁSSICO → aplicar o plano B do Clássico (material liso, depois simplify 50%) antes da F1.

### 3. Legibilidade de cada modo de set (câmera 62°, visão brancas)
- Em cada modo (CLÁSSICO, BRINQUEDO, MISTO, MISTO INVERTIDO), sem zoom: peça para outra pessoa nomear 8 peças que você aponta (misture rei/dama, bispo/peão, peças do fundo).
- Repare também: peça branca em casa branca, peça preta em casa preta, peças do fundo atrás de peças altas, cavalos olhando para o adversário.
- **SEGUIR:** 0 erros no CLÁSSICO e no BRINQUEDO; no MISTO e MISTO INVERTIDO no máximo 1 hesitação e 0 erros → fica "cada um vê as peças do adversário no set dele".
- **NÃO SEGUIR (para o misto):** erro ou mais de 1 hesitação em algum misto → recuo "tudo no meu set" (cada um vê as 32 peças no próprio set).
- **NÃO SEGUIR (geral):** erro no CLÁSSICO ou no BRINQUEDO puro → testar a 75°; se a 75° passar, a câmera padrão vira 75°.

### 4. Precisão do toque a 62° e a 75°
- Na câmera 62°: toque 20 casas, mirando o centro, com o polegar, segurando o celular com uma mão. Inclua as 4 casas dos cantos e 6 casas da fileira do fundo. Anote quantas deram a casa certa e a média/máx do HUD.
- Selecione uma peça (ela sobe e aparecem 8 alvos verdes) e toque **perto** de um alvo, de propósito um pouco fora: confira o `GRUDOU`.
- Toque na **cabeça** de 5 peças altas da fileira do fundo: anote quantas vezes o plano marcou a casa de trás enquanto `raio na peça` mostrou a peça certa.
- Repita tudo com CÂMERA 75°. Anote os `casa (px css)` das duas câmeras.
- **SEGUIR (62°):** ≥ 19/20 casas certas, média ≤ 0,30, o grudado funciona.
- **SEGUIR COM AJUSTE:** 62° falha mas 75° passa → câmera padrão 75°.
- **NÃO SEGUIR:** falha nas duas → recuo para câmera mais de cima (≥ 80°) e reavaliar o 3D inclinado.
- **Decisão para a F1:** se em 2 ou mais dos 5 toques na cabeça o plano errou e o raio acertou → a seleção da F1 testa a peça primeiro (já previsto no `pick.js`).

### 5. Giroscópio (APK, Chrome Android, Safari iPhone)
- Toque ATIVAR EFEITO 3D. Anote: houve janela de permissão? (iOS deve mostrar); valor de `permissão:` no HUD (`granted`, `denied`, `sem requestPermission`); `giroscópio:` vira `ativo` ou `sem sensor`?
- Incline devagar para os lados e para frente/trás: a câmera orbita suave, sem tremer? O sentido parece natural? (anote se parecer invertido).
- Apoie o celular na mesa por 3 s: o HUD deve ir para `parado`.
- Com um dedo parado na tela, incline: deve aparecer `congelado (dedo)` e a câmera não mexe.
- RECALIBRAR: a câmera volta ao centro na posição atual da mão.
- Só no iPhone: recarregue a página e ative de novo (o pedido volta?). Numa segunda vez, **negue** e confira que nada quebra (`negado`, cena segue normal).
- **SEGUIR:** iPhone mostra o pedido e funciona depois do `granted`; APK e Chrome funcionam sem pedido ou com pedido simples; vai para `parado` com o celular apoiado; sem enjoo em 1 min de uso.
- **NÃO SEGUIR:** tremor visível com a mão parada, o render nunca para com o celular apoiado, ou desconforto → o efeito fica desligado por padrão e escondido no menu.

### 6. VIRAR e troca de orientação
- VIRAR: as pretas ficam embaixo, a1 no canto **superior direito**, tabuleiro inteiro na largura.
- Gire para paisagem e volte (só no Safari; o APK trava em retrato): ao voltar, o tabuleiro reenquadra sozinho.
- **SEGUIR:** tudo reenquadra. **NÃO SEGUIR:** cortes ou tabuleiro fora do lugar depois de voltar ao retrato.

### 7. Perda de contexto WebGL
- TESTE CONTEXTO: a tela mostra "contexto perdido", e em ~1–3 s a cena volta com as peças nos mesmos lugares (HUD: `perdido 1 · restaurado 1`).
- Real: com a página aberta, bloqueie a tela 1 min, abra outro app pesado (câmera, jogo), volte.
- **SEGUIR:** a cena sempre volta sozinha. **NÃO SEGUIR:** tela preta ou cinza permanente → a F2 precisa de recarga automática.

## Tabela para anotar (copie uma por aparelho)

```
Aparelho / sistema / navegador ou APK:
Largura css (HUD) ______  DPR aparelho ______

1. Parado em repouso? ( ) sim ( ) não
2. fps / pior quadro      DPR 2        DPR 1,5      DPR 1
   CLÁSSICO               ____/____    ____/____    ____/____
   BRINQUEDO              ____/____    ____/____    ____/____
   MISTO (opcional)       ____/____    ____/____    ____/____
   Calor após 5 min: frio / morno / quente
3. Legibilidade (erros / hesitações em 8):
   CLÁSSICO __/__  BRINQUEDO __/__  MISTO __/__  MISTO INV. __/__
   Problemas vistos:
4. Toque         certas/20   média   máx   casa centro px   fundo px
   62°           ____        ____    ____  ______           ______
   75°           ____        ____    ____  ______           ______
   GRUDOU funcionou? ( ) sim ( ) não   Cabeça de peça: plano errou __/5
5. Giroscópio: pedido? ____  permissão: ________  status: ________
   suave? ____  sentido natural? ____  parado na mesa? ____  congela com dedo? ____
6. VIRAR ok? ____  Reenquadra após girar? ____
7. TESTE CONTEXTO ok? ____  Bloqueio/troca de app ok? ____
Veredito do aparelho: SEGUIR / SEGUIR COM AJUSTE / NÃO SEGUIR — motivo:
```
