# Aparelhos e vista de referência

Fonte única para "onde e como se olha um set".

## Aparelhos

| Papel | Aparelho | Usado para |
|---|---|---|
| Android de referência | {{ANDROID_REFERENCIA}} | Tempo de pré-aquecimento, construção procedural, fps em animação |
| iPhone de referência | {{IPHONE_REFERENCIA}} | Safari do convidado: áudio, download, Modo de Pouca Energia |
| Bancada no PC | Chrome, `python -m http.server 8765` na raiz do repo (`--bind 0.0.0.0` para o celular abrir pelo IP do PC) | Checagens automáticas, capturas, calibração |

## Vista do jogo (a que o jogador vê)

- Quadro retrato 393 × 852 CSS px.
- Câmera a 39°, FOV 32 (a mesma do `dev/asset-test.html`).
- Uma casa tem cerca de 42 px na fileira próxima e 38 × 22 px na distante. A legibilidade é julgada nesse tamanho, não em close.
- Luz v2 do jogo (`src/view/scene.js`): key quente atrás à esquerda, fill fria à frente à direita, espelhada para as pretas.

## Capturas padrão (estágio 08)

1. Posição inicial, vista das brancas, tabuleiro Madeira.
2. A mesma, tabuleiro Mármore.
3. Vista das pretas (`?orient=b`).
4. Close de rei e cavalo (a prévia do lobby).
5. Sets mistos: novo × Clássico, Clássico × novo, novo × Brinquedo, Brinquedo × novo (`?w=&b=`).
6. Cada captura também em tons de cinza (teste de silhueta e de banda de luminância).
7. Portão estético: as capturas 1 e 4 do set novo **lado a lado** com as mesmas do Clássico, no mesmo quadro, mais a folha do kit de UI dos dois (`shared/kit-ui.md`).

Endereços: `dev/asset-test.html?set=[slug]&board=madeira&hud=0` (1), `&board=marmore` (2), `&orient=b` (3), `__assetTest.look(...)` no console para o close (4), `?w=[slug]&b=classico` e as outras três combinações (5).
