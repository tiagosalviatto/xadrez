# Passos do Tiago

O que só você pode fazer: contas, celulares e decisões. Cada bloco é publicado no site antes de entrar aqui. **Faça os blocos na ordem.**

> **Antes de qualquer teste:** feche o app no Poco (tire dos recentes) e abra de novo, e recarregue o Safari no iPhone. Confira no rodapé do menu que os **dois** mostram a mesma versão. Versões diferentes não se conectam. Se um ainda mostrar a versão antiga, espere uns minutos e repita: o site guarda cache por até 10 min.

---

## Bloco F1.1: gestos, visões, "SUA VEZ" e toque (versão `0.2.1-f1b`)

**O que mudou:**
- **1 dedo:** só as peças.
- **2 dedos:** pinça = zoom no ponto entre os dedos; girar os dedos = gira o tabuleiro; arrastar para cima/baixo = inclina; arrastar para os lados = gira ao redor; toque duplo com 2 dedos = volta à visão escolhida.
- **Botão VISÃO** na barra: PADRÃO (39°), DE CIMA (85°), BAIXA (25°). O aparelho lembra a escolha.
- **"SUA VEZ":** a faixa entra com quique e brilho, e uma onda de luz passa pelas suas peças.
- **Promoção:** o seletor abria e fechava no mesmo instante, por causa do "clique fantasma" do próprio toque. Corrigido.
- **Toque "alvo primeiro":** com uma peça selecionada, tocar perto de um destino legal joga, mesmo em cima de outra peça. Exceção (decidida com o seu ok): se o dedo estiver mais perto do centro de uma peça sua, ela é selecionada. Isso evita jogar um lance sem querer.
- O diagnóstico agora guarda **os últimos 30 toques** (onde o dedo caiu e o que o jogo entendeu).

**Teste (≈10 min, Poco + iPhone):**
1. Conecte e jogue normalmente. Teste os gestos de 2 dedos **no meio da partida**: algum deles fez lance ou selecionou peça sem querer?
2. Sensação dos gestos: o zoom, o giro e a inclinação estão rápidos ou lentos demais? O giro "encaixa" de volta na sua orientação quando você solta perto dela; isso ajuda ou atrapalha?
3. Experimente as 3 visões. Qual vira a padrão?
4. **Promoção:** leve um peão até a última fileira (combine um final rápido com a outra pessoa) e toque na casa de promoção **uma vez**. O seletor tem que abrir na primeira.
5. **Bordas no iPhone:** a jogadora do iPhone toca nas casas das colunas **a** e **h** e da fileira de trás. Se cair na casa errada:
   - abra o site no iPhone com `?dev&diag` no fim do endereço (ex.: `https://tiagosalviatto.github.io/xadrez/?dev&diag`);
   - repita o toque errado;
   - menu ⋯ → DIAGNÓSTICO → **COPIAR LOG** e me mande. As linhas "toques" mostram a causa.
6. A animação de "SUA VEZ" ficou boa? Exagerada ou discreta demais?

**Decisões que tomei sem você (revise):**
- O giro encaixa na sua orientação quando você solta a menos de 8°.
- O zoom vai de 1x a 3x e volta sozinho a 1x se você soltar abaixo de 1,06x.
- Tocar no **centro** da casa de um peão logo atrás de uma peça alta pode selecionar a peça da frente, porque o raio acerta a cabeça dela. Tocar no **corpo** do peão seleciona o peão. É o candidato mais forte ao "toque na casa errada" do iPhone.

---

## Bloco F2: retomada e placar

Em construção. Será publicado nesta noite e os passos entram aqui.

**Já pode fazer (≈2 min), placar/histórico:** no Supabase → **SQL Editor → New query** → cole o conteúdo de `supabase/partidas.sql` (está no repositório e no seu OneDrive) → **Run**. Deve aparecer "Success. No rows returned". Até você rodar, as partidas ficam guardadas no celular e sobem sozinhas depois.

---

## Bloco F3: visual (sets, tabuleiros, lobby, animações, sons, cerimônia)

Em construção.

---

## Bloco F4: polimento

Em construção.

---

## Já feito (F0)

- ✅ Supabase: projeto `xadrez` criado, chave publishable no código, tabela `keepalive` criada, secrets do GitHub criados.
- ✅ GitHub: repositório `xadrez` com Pages ligado.
- ✅ APK instalado no Poco X8 Pro. Testes de conexão, NFC, tela parada, saída do app, 3D, giroscópio e Brinquedo aprovados (ver `docs/RESULTADOS-F0.md`).
- ⏳ **Pendente:** rodar uma vez o keep-alive à mão (*Actions → Supabase keep-alive → Run workflow*) e conferir que fica verde.
