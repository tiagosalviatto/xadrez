# Especificação de implementação: Palco + enxertos (F5c)

Data: 2026-12-13. Base: código em `0.5-f4c` (PROTO 4). Alvo visual: `docs/design/direcao-palco.html`
(referência principal; já traz os enxertos), `direcao-mesa.html` (derrota) e `direcao-brinquedo.html`
(SALA). Este documento **não muda código**: diz o que cada implementador faz, em que arquivo, e como
provar que ficou certo.

---

## 0. O que mais pesa (leia antes de tudo)

1. **A meta da SALA, como está escrita, já falha hoje em repouso.** O reenvio do convite é
   limitado a 900 ms (`src/native.js` `syncInvite`) e o tick é de 250 ms, então o intervalo normal
   entre dois `setInvite` é ~1000 ms. As rodadas "calmo" da F5b (3D já montado antes da SALA) mediram
   1003–1018 ms (`scratchpad\f5b\fix\sala-*-calmo1.json`). Para a meta "< 1000 ms" ser alcançável e
   ter sentido, o pacote SALA baixa esse limite de **900 → 650 ms** (reenvio a cada 750 ms; sobra
   uma folga de 250 ms, um tick atrasado). Isso é JS, não APK, e não muda mensagem de rede. Se o
   orquestrador preferir não mexer, a meta tem de virar "≤ 1250 ms".
2. **Sem 3D na SALA quer dizer cerimônia mais tarde no anfitrião.** As duas tarefas longas que
   derrubavam o convite (montagem ~2,1 s e desenho da cena ~2,0 s, `sala-A-rapido2.json`) saem da
   SALA e vão para o começo do lobby. Para não ficar um buraco, a chegada vira uma **cerimônia 2D
   declarativa** (uma classe CSS no instante do pareamento, todo o resto por `animation-delay`) que
   cobre a montagem. Animação CSS de `transform`/`opacity` em elemento HTML roda no compositor e
   continua durante o travamento do JS; troca de classe por `setTimeout`, não. Por isso **nada da
   chegada pode depender de timer de JS até o momento de entregar ao 3D**.
3. **A primeira partida não tem cor definida antes do início.** `match.js` `hostStart()` sorteia
   (`rng() < 0.5`) quem fica com as brancas. A SALA e a chegada do Palco dizem "você · brancas" e
   "o lugar das pretas": isso estaria errado em metade das vezes. Nada de cor na SALA, na chegada
   nem no lobby da primeira partida. Da segunda em diante a cor é sabida (`other(st.myColor)`).
4. **Revanche em um toque muda um fluxo que as bancadas usam.** Proposta: "Revanche" =
   `backToRoom()` + `setReady(true)` (as mesmas mensagens que hoje são dois toques). A
   `duo-full.mjs` clica `e-again` e depois `b-ready`; com a revanche já em PRONTO, esse segundo
   clique **cancelaria**. A cópia da bancada tem de clicar `b-ready` só se `!state().meReady`.
5. **Nomes sem artigo e sem gênero.** O Palco escreve "A Ana levou essa", "a Ana decide", "Peças
   dela no set dela", "pronta". O app não sabe o gênero de ninguém. Regra: sem artigo antes do nome
   e sem adjetivo de gênero sobre o jogador ("Ana levou essa.", "Ana confirmou", "Peças de cada um no
   seu set").

**Ponto de menor confiança:** a cobertura da montagem pela cerimônia 2D no **Android WebView real**.
Que o Chrome compõe animações CSS de `transform`/`opacity` fora da thread principal eu sei; que o
WebView do APK faça o mesmo sob uma tarefa de 2–4 s, e que o primeiro quadro da chegada já esteja na
tela antes do `mount()` começar, não medi. Se falhar, a chegada congela no primeiro quadro durante a
montagem (feio, mas não perde estado nem convite: o convite já não existe no lobby).

**O que não verifiquei:** nada foi rodado nesta etapa (só leitura de código e das páginas); os
tempos de montagem citados vêm das medições da F4c/F5b em Chrome headless com CPU 4x, não de
celular. Não li `src/net.js`, `src/history.js`, `src/sets/*`, `src/view/motion.js`, `fx.js`,
`gestures.js`, `tilt.js` por inteiro. Não conferi o `creditos.html` além do cabeçalho.

---

## 1. Tokens

Tudo em `styles.css` `:root` (pacote BASE). Nenhuma cor fora desta tabela na interface.

### 1.1 Cores

| Token | Valor | Papel | Contraste sobre `--palco` |
|---|---|---|---|
| `--palco` | `#0c0c0f` | fundo de tudo; também o fundo da cena 3D (ver 4.6) | — |
| `--giz` | `#f3eee4` | texto principal, peças desenhadas | 16,9:1 |
| `--apoio` | `#cfc9be` | texto corrido de 15 px | 11,9:1 |
| `--apagado` | `#aaa49a` | nome de quem **não** está na vez (não some) | 7,9:1 |
| `--sussurro` | `#8f8a82` | apoio de 13 px, rótulos, versão | 5,7:1 (mín. 13 px) |
| `--voce` | `#ffb23e` | **você**: sua vez, sua ação, sua vitória | 10,9:1 |
| `--outro` | `#8ec5ff` | **o outro**: vez, chegada, revanche dele | 10,8:1 |
| `--xeque` | `#ff4a3d` | perigo: xeque, mate, ação sem volta | 5,9:1 (só ≥ 15 px/600) |
| `--tinta-voce` | `#1a1104` | texto sobre âmbar | 10,4:1 sobre `--voce` |
| `--folha` | `rgba(24,24,29,.94)` + `backdrop-filter: blur(20px)` | folhas, toast, diálogo | sussurro 5,2:1 |
| `--linha` | `rgba(243,238,228,.08)` | contorno interno de pílula | — |
| `--chip` | `rgba(243,238,228,.09)` | fundo de chip e botão secundário | — |
| `--scrim` | `rgba(0,0,0,.5)` | atrás de folha | — |
| `--voce-12` / `--outro-12` / `--xeque-12` | as três cores a 12 % | fundo de pílula de estado | — |

Âmbar = **você** e azul-gelo = **o outro em qualquer aparelho**: no celular do convidado, o
convidado é âmbar e o anfitrião é gelo.

### 1.2 Tipografia

- Fontes (OFL 1.1, sem "Reserved Font Name", subset latin + latin-ext, com `tnum`): copiar de
  `docs/design/assets/fonts/` para `assets/fonts/bricolagegrotesque/BricolageGrotesque-800-Condensed.woff2`
  (25,9 KB) e `assets/fonts/figtree/Figtree-400.woff2` e `Figtree-600.woff2` (13 KB cada), **cada
  pasta com o seu `OFL.txt`**. `font-display: swap`; `<link rel="preload" as="font" type="font/woff2" crossorigin>`
  para as três no `<head>`.
- `--f-pico: 'Bricolage', 'Arial Narrow', sans-serif;` `--f-texto: 'Figtree', system-ui, sans-serif;`
- Só pesos 400 e 600 existem: `b, strong, h1–h3 { font-weight: 600 }`. Nada de 700/800 (viraria
  negrito sintético). Bricolage é sempre 800.
- **Sem caixa alta e sem `letter-spacing`** em texto de interface. Frase com maiúscula só no início.
- O subset não tem `✓` (U+2713) nem `⋯` (U+22EF): usar ícone SVG. `…`, `–`, `×`, `‹ ›` existem.

| Nome | Fonte | Tamanho / altura de linha | Uso |
|---|---|---|---|
| `t13` | Figtree 400 | 13 / 1.35, `--sussurro` | apoio, legenda, versão |
| `t15` | Figtree 400 (600 em estado) | 15 / 1.4, `--apoio` | texto corrido; linha de estado da partida em 600 |
| `t17` | Figtree 600 | 17 / 1.3 | nome em assento, título de linha de folha. **Mínimo para qualquer nome de jogador** |
| `t22` | Figtree 600 | 22 / 1.2 | nome no HUD, título de folha, instrução |
| `t30` | Figtree 600 | 30 / 1.15, `-.01em` | título da derrota e do empate |
| `btn` | Figtree 600 | 18 | rótulo do botão primário |
| `pico-56` | Bricolage 800 | 56 / 1, `tabular-nums` | números do placar |
| `pico-72` | Bricolage 800 | 72 / .86 | "Ana chegou!", título do convite |
| `pico-80` | Bricolage 800 | 80 / .86 | "Você venceu" |
| `pico-88` | Bricolage 800 | 88 / .86 | título do menu, "Xeque-mate" (impacto) |
| `pico-104` | Bricolage 800 | 104 / .86 (ajusta ao nome, ver 3.4) | nomes na tela VS |
| `xeque-26` | Bricolage 800 | 26 / 1 | "Xeque!" na faixa do xeque (4.3); nunca um pico gigante |

Picos por cima do 3D levam `text-shadow: 0 4px 10px rgba(0,0,0,.8), 0 8px 40px rgba(0,0,0,.75)`.

### 1.3 Espaço, raio, altura

- Grade de 4: 4 · 8 · 12 · 16 · 20 · 24 · 28 · 32 · 48. Margem lateral: 24 (HUD), 28 (títulos),
  16 (linhas de folha). Topo e base sempre com `env(safe-area-inset-*)` somado.
- Raios: 999 (pílula, chip), 18 (botão primário), 16 (linha de folha), 22 (caixa do QR), 30 (topo
  de folha), 50 % (avatar).
- Alturas: botão primário 58 (66 com duas linhas), chip **44** (o Palco usava 40: sobe para 44),
  linha de folha 58, avatar 46, ⋯ 48 × 48, chave 50 × 30 dentro de uma linha de 58. **Todo alvo
  de toque ≥ 44 × 44**; link de texto ganha `padding` até 44 de altura.

### 1.4 Sombras e brilhos

| Nome | Valor | Onde |
|---|---|---|
| `--sombra-btn` | `0 10px 40px rgba(255,178,62,.28)` | botão primário |
| `--brilho-outro` | `0 0 18px rgba(142,197,255,.35)` | avatar do outro quando chega |
| `--sombra-peca` | `drop-shadow(0 3px 3px rgba(0,0,0,.6))` | silhuetas SVG |
| luz de borda | gradientes `.edge.b/.t/.r` de `direcao-palco.html` linhas 141–147, mais o filete de 3 px | vez e xeque |
| clarão | `inset 0 0 64px 10px var(--fc)`, opacidade **máxima .22** | chegada, vitória (o xeque não tem clarão: ver 4.3) |
| vinheta | `radial-gradient(130% 95% at 50% 46%, transparent 58%, rgba(0,0,0,.6) 100%)` | por cima do canvas (o Palco usa .78 a partir de 52 %: escurece demais as casas a1/h1 no celular; conferir na captura) |

### 1.5 Movimento

`--chega: cubic-bezier(.34,1.5,.5,1)` (coisa que chega e assenta) · `--assenta: cubic-bezier(.22,1,.36,1)`
(luz, texto, folha) · `--t-toque 120ms` · `--t-ui 260ms` · `--t-luz 520ms` · `--t-pico 900ms` ·
`--t-frio 2400ms` (só a derrota, da Mesa).

Regras: só `transform` e `opacity` (e `background`/`color` em transição curta de estado). **Sai
antes de entrar**: o texto que sai some em 180 ms e o próximo entra com 200 ms de atraso, nunca
dois ao mesmo tempo. Animação infinita só na SALA (fantasma respirando e celulares), sempre em
**um** elemento HTML embrulhando o grupo (não em `<g>` de SVG, que o Chrome anima na thread
principal).

**Movimento reduzido:** uma classe só, `html.rm`, posta pelo BASE quando `reducedNow()` (sistema
**ou** AJUSTES ligado), com `matchMedia(...).addEventListener('change', applyPrefs)`. Todos os
pacotes escrevem só regras `html.rm …`. Em `html.rm`: sem deslocamento, sem clarão, sem onda, sem
faísca, sem tremor, sem animação infinita; tudo vira opacidade em 200 ms; o estado continua
chegando. A opção "Animação: rápida" também pula a faixa do xeque (fica a borda e o texto).

### 1.6 Camadas (z-index)

canvas 0 · vinheta/luz 2 · HUD 8 · último lance 9 · palco2d (SALA/chegada) 10 · faixa do xeque 19 ·
scrim 20 · folha 21 · FIM 24 · diálogo 30 · histórico 40 · ajustes 41 · toast 50 · erro de carga 80 ·
gire o celular 90 · diagnóstico 95.

---

## 1b. Componentes comuns (pacote BASE)

| Classe | Desenho |
|---|---|
| `.btn1` | primário âmbar, 58 px, raio 18, `--tinta-voce`, `--sombra-btn`; `:active` `scale(.97)` em 120 ms; desabilitado = `--chip` com texto `--sussurro`, sem sombra |
| `.btn2` | secundário: fundo `--chip`, texto giz, 52 px, raio 16 |
| `.btn-perigo` | fundo transparente, contorno 1,5 px `--xeque`, texto `--xeque` 600 |
| `.btn-texto` | só texto t15 `--apoio`, 44 px de altura, sem fundo |
| `.chip` | pílula 44 px, `--chip`, ícone 18 px + t15/600 |
| `.chave` | interruptor 50 × 30 (CSS do Palco, linhas 396–399), `aria-pressed` |
| `.seg` | dois botões em pílula lado a lado (mantém `data-aj`/`data-v` dos AJUSTES) |
| `.linha-m` | linha de folha 58 px: ícone 34 px · título t17 + apoio t13 · controle à direita; `.perigo` deixa o título em `--xeque` |
| `.folha` + `.scrim` + `.alca` | folha de baixo, raio 30, `--folha`; abre com `translateY(102%) → 0` em `--t-luz --assenta`; fecha no scrim, no ✕ (44 px, `aria-label="Fechar"`) e no voltar |
| `.av` | avatar 46 px redondo, silhueta de rei 30 px; `.av.meu` âmbar, `.av.outro` gelo, `.av.vago` tracejado gelo |
| `.pilula-estado` | 28 px, t13/600, fundo `--voce-12`/`--outro-12`/`--xeque-12` |
| `#g-toast` (passa a ser global, fora de `#s-jogo`) | pílula `--folha`, t15 giz, centrada, abaixo do HUD de cima, some em 2,2 s |
| `#dlg` | vira **folha curta**: título t22, texto t15, dois botões lado a lado: "Cancelar" (`.btn2`) e a ação (`.btn-perigo`). `askConfirm({..., perigo})`, `perigo` padrão `true` (todas as confirmações de hoje são sem volta) |
| sprite SVG | um `<svg width=0 height=0>` no topo do `<body>` com as 12 silhuetas (`p-classico-rei`… de `docs/design/assets/pecas.svg`, `p-brinquedo-rei`… de `pecas-brinquedo.svg`) e os ícones (`i-dots`, `i-qr`, `i-link`, `i-voltar`, `i-bandeira`, `i-cubo`, `i-som`, `i-engrenagem`, `i-check`, `i-x`) |
| `pieceSvg(setId, type, cls)` (ui.js, BASE) | devolve `<svg viewBox="0 0 100 100" class="cls"><use href="#p-<set>-<tipo>"/></svg>`; set `brinquedo` → símbolos do Brinquedo; qualquer outro (inclusive Latão no `?dev`) → Clássico |
| `.sil-claro` / `.sil-escuro` / `.sil-outro` | preenchimento das silhuetas: degradê giz; `#3a3a44` com traço giz 1,2 px; `#17171c` com traço gelo 1,3 px e brilho gelo |
| `.dev-only` | `display:none`; `html.dev .dev-only` volta. `html.dev` é posto pelo BASE com `?dev` |

---

## 2. Inventário de telas e estados

Legenda: **A** = anfitrião (APK, ou navegador como anfitrião), **C** = convidado (navegador).
"Gatilho" aponta a condição no código de hoje. Copy entre aspas é o texto final.

### 2.1 MENU `#s-menu` (A e C) — BASE

| Estado | Gatilho | Desenho Palco |
|---|---|---|
| normal | `updateMenu` sem partida salva | fundo palco com poça âmbar suave a 40 % da altura; dois reis em silhueta 120 px frente a frente (giz e escuro com traço gelo) com `--sombra-peca`; título `pico-88` "Xadrez" + " 3D" em âmbar; t17 apoio "em dupla, um celular para cada". Ações ancoradas embaixo: `.btn1` "Jogar com alguém"; linha com `.btn2` "Histórico" e chip-ícone engrenagem "Ajustes" (44 px, `aria-label`). Rodapé t13: versão (5 toques = diagnóstico) · "Créditos" |
| com partida salva | `savedGame()` | `.btn1` de duas linhas "Continuar com Ana" / t13 "você de pretas · 12 lances · há 2 h"; "Jogar com alguém" desce para `.btn2` |
| retomada esperando o jogo carregar | `pendingResume` | a segunda linha vira "carregando o jogo…"; se falhar, "o jogo não carregou: recarregue" |
| erro de carga do 3D | `#load-err` | ver 2.14 |
| `?dev` | `html.dev` | chips "Teste 3D" e "Set Brinquedo" (`.dev-only`) abaixo das ações |

### 2.2 NOME `#s-nome` (A e C) — BASE

"‹ voltar" (`.btn-texto`, canto superior esquerdo, `data-back`) · t22 "Como você se chama?" ·
campo 56 px, fundo `--chip`, texto giz t22, sublinhado âmbar no foco (sem contorno duplo) ·
t13 "É assim que o outro vê você." · `.btn1` "Continuar". Vazio continua valendo "JOGADOR" (regra de
hoje). Mantém `#f-name`, `#i-name`.

### 2.3 SALA `#s-sala` (A) — SALA+LOBBY. Ver seção 3.

### 2.4 CONVITE `#s-convite` (C) — BASE

| Estado | Gatilho | Desenho |
|---|---|---|
| pedido, com nome salvo | `!mp && !pendingResume && ns.store.name` | poça gelo vindo de cima; rei em silhueta 120 px, traço gelo com brilho; `pico-72` gelo "Convite"; t22 "pra uma partida de xadrez, cada um no seu celular"; `.btn1` "Entrar como Ana" (entra direto, sem a tela NOME); t13 `.btn-texto` "Não é Ana? Trocar nome" (vai para NOME); `.btn-texto` "Agora não" (`data-back`) |
| pedido, sem nome | idem, sem nome | `.btn1` "Entrar" → NOME (como hoje). As bancadas usam perfil novo, então passam por aqui |
| entrando | `mp` e sem erro | o rei respira (opacidade); t15 "Chamando…"; t13 "conectando…" / "reconectando…" (`net.status`). Carga do 3D: só uma linha âmbar de 2 px no pé, sem número |
| ninguém respondeu | `waitingForHost() > 8` | t15 "Ninguém respondeu. O convite pode ter expirado: encostem os celulares de novo." |
| sala ocupada | `mp.full` | t15 "A sala está **ocupada** por outro celular. Tentando de novo…" (manter a palavra "ocupada": a e2e procura `/ocupada/`) |
| versão diferente | `mp.error === 'version'` | t15 "Este convite é de outra versão do jogo. Recarreguem a página nos dois celulares." + `.btn2` "Recarregar" |
| servidor dormindo / sem internet / rede bloqueada | `serverTrouble()` | bloco de estado (2.13) + `.btn1` "Tentar de novo" (`#conv-retry`) |
| Supabase não configurado | `mp.error === 'supabase'` | texto de desenvolvedor, como hoje (só acontece sem `config.js`) |
| voltando à partida | `pendingResume` (C) | t22 "Voltando à partida com Ana…" |
| 3D não carregou | `loadFailed` | t15 "O jogo não carregou. Recarregue a página." |
| código da sala | — | "SALA XXXXXX" só em `.dev-only` |

### 2.5 CHEGADA `#palco2d` (A e C) — SALA+LOBBY. Ver 3.3.

### 2.6 LOBBY `#s-conectado` (A e C) — SALA+LOBBY. Ver 3.5.

### 2.7 PARTIDA `#s-jogo` (A e C) — PARTIDA+FIM. Ver seção 4. Estados: sua vez · vez do outro ·
enviando (`pendingSince` > 1,5 s) · você em xeque · você deu xeque · seleção (3D) · promoção ·
oferta de empate enviada / recebida / aceita / recusada · menu ⋯ · dica de gestos (primeira vez) ·
"Você joga de pretas" no início · partida retomada · conexão: fraca / perdida / outro saiu /
outro aparelho entrou / voltando à partida / 1 min / sair liberado (20 s) / encerrar sem resultado
(10 min) · convite de volta do anfitrião (QR) · contexto WebGL perdido e de volta (silencioso).

### 2.8 FIM (dentro de `#s-jogo`, `#g-end`) — PARTIDA+FIM. Ver seção 5. Estados: vitória por
mate · vitória por desistência · derrota por mate · você desistiu · empate (afogamento, material,
três repetições, 50 lances, combinado) · encerrada sem resultado · placar chegando / sem placar ·
o outro já confirmou a revanche · ver o tabuleiro · revanche · sair.

### 2.9 HISTÓRICO `#hist` (A e C, de menu, lobby e ⋯) — BASE

Folha de altura cheia (`--folha`), cabeçalho t22 "Histórico" + ✕ (`#h-close`).

| Estado | Desenho |
|---|---|
| placar no topo (`#h-score`) | `pico-56` "6 – 5" com os nomes t17 dos lados (você âmbar à esquerda, o outro gelo à direita) + t13 "neste celular" |
| carregando | t13 "carregando…" |
| lista | linha por partida: etiqueta `.pilula-estado` "Você venceu" (âmbar) / "Ana venceu" (gelo) / "Empate" (sussurro) / "Sem resultado"; t17 "Tiago × Ana"; t13 "13 dez · 24 lances · 8 min · Clássico × Brinquedo"; pendente: t13 "ainda não enviada" |
| vazio | silhueta de rei 64 px sussurro; t17 "Nenhuma partida ainda"; t13 "a primeira fica guardada aqui" (ou "e nada guardado neste celular") |
| erro | t15 "Não deu para ler o histórico." + `.btn2` "Tentar de novo" (`#h-retry`) |
| indisponível | t13 "histórico indisponível nesta versão da página" |

### 2.10 AJUSTES `#ajustes` — BASE

Folha. Linhas `.linha-m` com `.seg` à direita (mantém os `button[data-aj][data-v]` de hoje: as
bancadas clicam `[data-aj=som][data-v="0"]`, `[data-aj=anim][data-v=rapida]`,
`[data-aj=movimento][data-v=ligado]`):
Animação (Normal | Rápida) · Reduzir movimento (Como no celular | Ligado; apoio t13 do sistema em
`#aj-rm-sub`) · Som (Ligado | Desligado) · Vibração (só se `canVibrate()`) · Qualidade gráfica
(valor t15 + `.btn-texto` "Redefinir"). Fechar: ✕ no topo **com `id="aj-close"`** (deixa de ser o
botão dourado gigante). Versão t13 no pé (`#aj-ver`).

### 2.11 CRÉDITOS `creditos.html` — BASE

Mesmos tokens e fontes (a página tem `<style>` próprio: copiar os tokens). "‹ voltar" no canto
(`<a class="btn btn-texto" href="./">`: a `duo-full` procura `a.btn[href="./"]`); seções
continuam `.card` (a bancada conta `.card`), sem borda, fundo `rgba(243,238,228,.04)`, raio 16.
Nova seção "Fontes": Bricolage Grotesque (Copyright 2022 The Bricolage Grotesque Project Authors)
e Figtree (Copyright 2022 The Figtree Project Authors), SIL OFL 1.1, subset latin + latin-ext,
arquivos e `OFL.txt` em `assets/fonts/`. Silhuetas: nossas, traçadas da geometria do jogo
(Clássico: Poly Haven CC0). Atualizar também `CREDITS.md` (a frase "O jogo não embute fontes" deixa
de valer).

### 2.12 DIAGNÓSTICO `#diag` — BASE

Continua ferramenta de desenvolvedor: abre com 5 toques na versão ou `?diag`. Só troca as cores
para os tokens; mantém a fonte mono. Sai do menu ⋯ (o botão `#m-diag` vira `.dev-only`).

### 2.13 Erros e estados de rede (texto final)

| Situação | Onde | Texto |
|---|---|---|
| servidor dormindo | SALA, CONVITE | t22 "O servidor do jogo está dormindo" + t15 "Acontece depois de alguns dias sem uso. O Tiago acorda pelo painel; depois, toque em Tentar de novo." + `.btn1` "Tentar de novo". Na SALA, **esconde** a instrução de encostar e os chips enquanto durar |
| sem internet | idem | t22 "Sem internet" + t15 "Confira o Wi-Fi ou os dados móveis." |
| rede bloqueada | idem | t22 "Não deu para falar com o servidor" + t15 "A rede deste celular pode estar bloqueando a conexão." |
| conectando / reconectando | SALA, CONVITE, LOBBY | t13 sussurro "conectando…" / "reconectando…", três pontos respirando (opacidade) |
| versão diferente tentou entrar | SALA (`mp.verRejects`) | t13 abaixo do assento de cima: "Um celular com outra versão tentou entrar. Recarreguem a página nos dois." |
| conexão fraca | LOBBY, PARTIDA (`sil > 4` ou `net.status !== 'joined'`) | estado do outro: "conexão fraca…" sussurro |
| o outro caiu | LOBBY, PARTIDA (`mp.lost`) | linguagem da Caixa de brinquedos: avatar/nome do outro tracejado e apagado, pílula gelo "Ana caiu da rede…" com três pontos; **sem vermelho, sem caixa por cima do tabuleiro** |
| o outro saiu | LOBBY (`peerLeft`), PARTIDA (C) | folha curta: t22 "Ana saiu da sala" + t15 explicação + botão |
| outro aparelho entrou | `mp.displaced` | folha curta: t22 "Outro celular entrou no seu lugar" + `.btn1` "Sair da sala" |

### 2.14 Erro de carga `#load-err` e gire o celular `#rotate` — BASE

- `#load-err`: folha curta fixa no pé: t15 "O 3D não carregou (motivo)." + `.btn1` "Recarregar"
  (o elemento inteiro continua clicável, como hoje).
- `#rotate`: fundo palco; o ícone de hoje em giz com a seta âmbar; t22 "Gire o celular" + t15 "O
  jogo é feito pro celular em pé." Sem caixa alta.

### 2.15 Toasts (texto final)

"Você joga de pretas" · "Partida retomada" · "Empate recusado: o jogo segue" / "Empate aceito" ·
"Efeito 3D ligado" / "desligado" / "recentralizado" · "Movimento reduzido: efeito 3D desligado" ·
"O iPhone negou o giroscópio: feche e abra o Safari para pedir de novo" · "O giroscópio não mandou
dados" · "Este navegador não tem giroscópio" · "Link copiado" / "Não deu para copiar" · "Ainda não
dá para encerrar". Lobby: "Cancele o Pronto para trocar as peças" (linha `#c-vib`).

---

## 3. SALA, chegada e lobby (pacote SALA+LOBBY)

### 3.1 A regra "sem 3D na SALA"

Hoje `onReady()` monta a vista assim que `bridge.js` termina, em qualquer tela; na SALA a montagem
espera o reenvio do convite (`mountAligned`) e roda em passos (`view3d.mount`, F4c), e o
pré-aquecimento roda "gentil" (`warmGentle`). Mesmo assim, sob CPU 4x, mediu-se até 5,2 s entre dois
`setInvite` (`sala-depois-rapido2.json`).

Nova regra:

- **Montagem:** proibida enquanto `screen === 'sala'`. Se o 3D fica pronto na SALA, a montagem é
  adiada e roda logo depois que a tela sai da SALA (para o lobby, a chegada, ou o menu).
  Montagem iniciada no MENU/NOME continua acontecendo ali (fora do app ela é síncrona e termina
  antes da SALA).
- **Pré-aquecimento:** suspenso enquanto `screen === 'sala'` (mesmo com a vista já montada, como
  quando o convidado sai do lobby e o anfitrião volta para a SALA). Retoma ao sair.
- **Continua igual:** o caminho gentil e a montagem em passos para o único outro caso de convite
  com 3D, o anfitrião esperando o convidado voltar **na tela de jogo** (`invitingInGame`, retomada).
- **Downloads dos sets** (`preload('COMEÇAR')`) continuam na SALA: são rede. A análise do GLB pode
  gerar tarefas de 100–200 ms; a bancada mede. Se alguma passar de 750 ms, adiar o `preload` do
  anfitrião para o pareamento.

Mudança mínima em `src/view/view3d.js` (≈ 15 linhas, nada mais neste arquivo):

```js
// F5: SALA do anfitrião sem 3D. Enquanto `warmHold`, nada de pré-aquecimento.
let warmHold = false;
function setWarmHold(on) {
  on = !!on;
  if (on === warmHold) return;
  warmHold = on;
  if (on) { cancelWarm(); dropFence(); }
  else if (stage && world && !stage.lost && !isWarm()) scheduleWarm(0);
}
// + `if (warmHold) return;` na 1ª linha de scheduleWarm(), warmStep() e warmFirstCompile()
// + setWarmHold nas duas listas de export e `warmHold: () => warmHold` no _debug
```

`warmNow()` (o aquecimento síncrono da cerimônia) não olha o `warmHold`: a cerimônia nunca roda na
SALA. `prewarmAll()` com o hold ligado resolve `false` no tempo-limite; a UI não chama na SALA.

Mudança mínima em `src/ui.js` (funções do pacote):

```js
// onReady(): no lugar de mountAligned(() => v.mount(...))
if (typeof v.setWarmHold === 'function') v.setWarmHold(screen === 'sala');
mountGated(() => v.mount($('board')).then(/* o mesmo .then de hoje */));

function mountGated(fn) {
  if (screen === 'sala') { mountWait = { fn, sala: true, since: performance.now() };
    log('vista 3D: montagem adiada até sair da SALA'); return; }
  mountAligned(fn);   // o caso do convite na tela de jogo continua como está
}
// mountAlignCheck(): no começo
if (mountWait && mountWait.sala) {
  if (screen === 'sala') return;
  const fn = mountWait.fn; mountWait = null;
  requestAnimationFrame(() => setTimeout(fn, 0));   // o 1º quadro da chegada vai para a tela antes
  return;
}
// initSala(): screenHooks.push((prev, name) => { const v = V();
//   if (v && typeof v.setWarmHold === 'function') v.setWarmHold(name === 'sala'); });
```

E `src/native.js`: limite do reenvio `900 → 650` ms (ver 0.1).

### 3.2 SALA do anfitrião (desenho)

Camadas: `#palco2d` (fixo, `inset:0`, `overflow:hidden`, fora das `section`) guarda o tabuleiro 2D e
os dois assentos e **sobrevive à troca de tela**; `#s-sala` guarda só o "cromo" (sair, instrução,
chips, erros, folha do QR). Assim a passagem SALA → chegada não tem corte no tabuleiro.

Coluna em `flex` (não posições absolutas de 852 px), de cima para baixo:

1. "‹ sair" `.btn-texto` 44 px (sai da sala, como hoje).
2. Assento de cima (do outro): `.av.vago` tracejado com "?" · t17 "Quem vem?" · t13 "o outro
   celular" · `.pilula-estado` gelo "falta 1". (Sem "o lugar das pretas": cor desconhecida.)
3. Tabuleiro 2D: grade em perspectiva (SVG estático, a geometria de `montarTabuleiro()` do Palco,
   escalada pela largura, `width: 112vw` centrado; o `overflow:hidden` do `#palco2d` impede rolagem
   horizontal). **Sua metade** (16 silhuetas `.sil-claro` em divs HTML) cai uma vez ao entrar:
   peões em onda (55 ms entre eles), depois a fileira de trás do centro para fora (70 ms), `--chega`
   520 ms; som `assemble` duas vezes e `ready` no fim. **A metade do outro** é contorno gelo dentro
   de **um** div que respira (opacidade .35↔.8, 2,8 s, infinito). Peças claras = suas, escuras com
   traço gelo = do outro, sempre (é símbolo, não cor de jogo).
4. Assento de baixo (seu): `.av.meu` · t17 "Tiago" · t13 "você" · `.pilula-estado` âmbar "pronto".
5. Instrução: ilustração dos dois celulares se encostando (dois divs com SVG dentro, `transform`
   3,4 s infinito; a luz entre eles é um div com degradê radial e opacidade) · t22 "Encostem as
   costas dos celulares" · t15 "Segurem juntos um instante. O convite passa sozinho." · t13 "No
   iPhone aparece um aviso no topo da tela: é só tocar nele." · chip "Mostrar QR".
6. Folha do QR (`.folha`): t22 "Sem NFC por perto?" · t15 "Abra a câmera do outro celular e
   aponte para cá. O link é o mesmo do toque." · caixa giz 236 px raio 22 com o QR (**`#sala-qr`
   continua sendo a caixa do QR e é desenhada ao entrar na SALA, com a folha fechada**: a
   `duo-full` procura `#sala-qr canvas`) · chips "Copiar link" e "Fechar". "Copiar link":
   `navigator.clipboard.writeText(mp.url)`, alternativa `execCommand('copy')` num campo escondido,
   toast "Link copiado" / "Não deu para copiar". Fecha sozinha quando alguém entra.
7. Código e URL da sala: `#sala-code` e `#sala-url` continuam preenchidos, com `.dev-only` (a
   `duo-full` lê `#sala-url`).

Variações (tabela de `updateSala`):

| Estado | Gatilho | O que muda |
|---|---|---|
| conectando / reconectando | `net.status` | pílula do assento de cima vira "conectando…" sussurro; instrução fica |
| esperando | `net.status === 'joined'` | o desenho acima |
| NFC desligado | `nfcState() === 'off'` | a instrução vira t22 "O NFC está desligado" + `.btn1` "Ligar NFC" (`#b-nfc`) + chip "Mostrar QR" |
| sem NFC / convite recusado pelo app | `nfc-none` | a ilustração dá lugar ao QR **na própria página** (200 px), t22 "Aponte a câmera do outro celular"; o motivo da recusa vai para t13 |
| navegador Android sem o app | `b-apk` | QR na página + `.btn-texto` "Baixar o app (convite por encostar)" |
| iPhone como anfitrião | `nfc-ios` | QR na página + t13 "No iPhone não dá para convidar encostando." |
| servidor com problema | `serverTrouble()` | bloco de 2.13 no lugar da instrução; tabuleiro e assentos ficam |
| versão diferente tentou | `mp.verRejects` | t13 de 2.13 abaixo do assento de cima |
| folha do QR aberta | clique no chip | `body.sala-qr`; voltar fecha a folha antes de sair (registrar em `backHooks`) |

Movimento reduzido: as peças aparecem por opacidade, o fantasma fica em .45 parado, os celulares
ficam encostados e parados.

### 3.3 Chegada (os dois aparelhos)

Disparo: o mesmo instante de hoje (`show('conectado')` no `welcome`/`hello`, `notePairing`). Só
uma vez por parceiro novo (o que `assembleFor` já controla); revanche não repete a chegada.

Tudo é **uma classe** posta em `body` no instante zero (`p2d-chegada`, mais `p2d-anf` ou `p2d-conv`)
e o resto é `animation-delay` no CSS. JS só volta a agir na entrega ao 3D (`p2d-sai`).

Anfitrião, a partir de t0:

| t (ms) | O quê |
|---|---|
| 0 | onda gelo→âmbar saindo do centro do tabuleiro (900 ms) e clarão de borda gelo (.22, 800 ms); som `ready`; o "cromo" da SALA some com a tela (corte aceito: o tabuleiro e os assentos ficam) |
| 0–380 | assento de cima: "Quem vem?" sai (180 ms) e "Ana" entra (200 ms de atraso): `.av.outro` com rei, t17 nome, t13 "chegou", `--brilho-outro` |
| 0–1030 | o fantasma apaga; a metade dela cai (`translateY(-60px)` → 0, 32 ms entre peças, `--chega` 520 ms), silhuetas do set dela se `mp.peer.set` já chegou, senão Clássico; som `assemble` |
| 300 | no lugar da instrução: `pico-72` gelo "Ana chegou!" + t15 "Já podem separar os celulares." |
| 1700 | o texto sai (180 ms) |
| 1900 | VS: assentos saem; tabuleiro 2D cai para opacidade .35; nomes grandes entram (`pico-104` ajustado, o seu à esquerda em âmbar vindo de `translateX(-60px)`, o do outro à direita em gelo vindo de `+60px`, `--chega` 520); som `land` |
| 2160 | placar da dupla, se `headToHead([eu, outro])` (pedido em t0) voltou com total > 0: `pico-56` "6 – 5" + t15 "o placar de vocês neste celular". Sem dado: não aparece |
| ≥ 3600 e 3D pronto | entrega: `p2d-sai` (VS, nomes e tabuleiro 2D saem em 520 ms) e, no mesmo instante, `playAssembly()` |
| 6000 | limite: entrega mesmo sem 3D; o lobby mostra "preparando o tabuleiro…" (`#c-intro`) até a vista existir |

Convidado: sem a onda e sem "chegou"; t0 o tabuleiro 2D aparece com as duas metades caindo (a do
anfitrião primeiro, 0–500; a sua, 300–900); VS em 1200; mesma regra de entrega (mínimo 2900).

"3D pronto" = `viewState === 'ok'` **e** `lobbyShown` **e** o aquecimento resolvido:
depois que a montagem do lobby termina, a UI chama `Promise.race([v.prewarmAll(), espera(2500)])`
e só então libera `maybeAssemble()` (variável nova `warmGate`). No convidado, que montou durante o
CONVITE, isso costuma já estar resolvido. A cerimônia que ainda vier fria continua coberta por
`warmNow()` (pausa antes do primeiro quadro, não salto).

Tamanho dos nomes no VS: `font-size: min(104px, calc((100vw - 52px) / (var(--n) * .47)))`, com
`--n` = número de letras, posto por JS; uma linha, `white-space: nowrap`. Conferir em 360 px com um
nome de 16 letras (`maxlength` do campo).

Pular: `pointerdown` em `#palco2d` durante a chegada adiciona `ff` + todas as fases até o VS
parado; se o 3D já está pronto, entrega na hora. O toque que hoje pula a cerimônia 3D continua.

Movimento reduzido: sem onda, sem clarão, sem queda (opacidade 200 ms); VS em 900 ms; mínimo de
900 ms antes da entrega.

**Consequência a registrar:** a F3 pedia as duas cerimônias até 2,5 s uma da outra. Com a montagem
do anfitrião no começo do lobby, a diferença passa a ser `max(0, montagem + aquecimento do
anfitrião − janela da chegada)`. No PC com CPU 4x a montagem mediu 1,3–4,6 s; a janela é ~3,6 s.
Pode passar de 2,5 s em aparelho lento. Medir com `sala-nfc.mjs` (seção 7).

### 3.4 Passagem para o lobby

Depois de `playAssembly()` (2,2 s), o painel do lobby entra (`opacity` + `translateY(12px)` em
260 ms). **Durante a cerimônia o painel fica escondido e sem toque** (`body.lobby-cer`, enquanto
`assembling`), como a auditoria pediu. Na primeira vez da sala, por 4 s acima do painel: t22
"Escolham as peças" + t15 "Cada um no seu celular. Dá pra jogar Clássico contra Brinquedo."

### 3.5 LOBBY `#s-conectado` (desenho)

- Vinheta por cima do canvas; fundo da cena = palco (ver 4.6).
- Topo: "‹ sair" (`data-back`, sai na hora como hoje) e engrenagem "Ajustes" (`#c-settings`, 44 px).
  Abaixo, o assento do outro: `.av.outro` · t22 nome (`#c-peer`) · estado t15/600 (`#c-peer-ready`):
  "escolhendo · Brinquedo" (sussurro) / "baixando as peças" (sussurro, sem %) / "Ana confirmou"
  com ícone check (gelo) / "Ana confirmou · baixando as peças". Manter na mesma linha o nome do set
  dele (a e2e procura o set ali; ver 6.4).
- Embaixo (`#c-panel`, sem caixas com borda): linha "Suas peças" com chips ‹ › de 44 px e o nome
  t22 no meio (`#c-set-name`), apoio t13 (`#c-set-sub`) com uma barra de 2 px no lugar do %; linha
  "Tabuleiro" igual; `.seg` "Cada um no seu set | Tudo no meu set" (`#c-mix-dele`/`#c-mix-meu`);
  `.btn1` "Pronto" (`#b-ready`). Pronto confirmado: `.btn2` com check âmbar "Pronto · toque para
  cancelar". Carregando: "preparando o tabuleiro…" desabilitado. Erro: "Tentar baixar de novo".
  3D falhou: "O 3D não abriu · recarregar".
- Linha de baixo: `.btn-texto` "Histórico" (`#c-hist`) e chip "Efeito 3D" com `.chave`
  (`#c-tilt`, mesmos estados de hoje em minúsculas).
- "Última partida": t13 "Última: Ana venceu (xeque-mate) · agora você joga de pretas"
  (`#c-last`; a regra `fitLastLine` de 40,5 % de faixa continua).
- Sem "SALA XXXXXX" e sem "ms" (`#c-code`, `#c-rtt` viram `.dev-only`); sem ponto de conexão fixo
  (`#c-dot` fica no DOM, escondido; a rede aparece no estado do outro, 2.13).
- Overlay `#c-overlay` (conexão perdida / saiu / outro aparelho): vira o estado tracejado no
  assento do outro + folha curta só quando há decisão (saiu, outro aparelho). Manter `#c-ov-title`.
- `#c-intro` (3D ainda não existe): t15 "preparando o tabuleiro…" com três pontos; nada de glifos.

---

## 4. PARTIDA (pacote PARTIDA+FIM)

### 4.1 HUD

Sem barras. Texto com `pointer-events: none` (o toque perto da borda do tabuleiro chega ao
canvas); só ⋯, chips e botões recebem toque.

- **Bloco de cima** (`#g-top`, ancorado em `safe-top + 12`): t22 nome do outro (`#g-peer`) + t13
  "pretas" (`#g-peer-color`, minúsculo) + capturas do outro (`#g-cap-peer`, 30 px); linha de
  estado t15/600 (`#g-peer-note`): "está pensando…" com ponto gelo (vez dele) · "está em xeque"
  (`--xeque`) · "propôs empate" · "conexão fraca…" · "caiu da rede…" (tracejado). ⋯ (`#g-menu`,
  48 × 48, ícone `i-dots`, `aria-label="menu"`) à direita, `top: safe-top + 4`.
- **Bloco de baixo** (`#g-bottom`, ancorado em `safe-bottom + 16`): t22 seu nome (`#g-me`) + t13
  "brancas" (`#g-me-color`, sem "· VOCÊ") + suas capturas (`#g-cap-me`); estado t15/600
  (**`#g-turn-text`**): "sua vez" âmbar · "sua vez · saia do xeque" `--xeque` · "enviando…"
  sussurro · vazio na vez do outro. Abaixo, o **último lance** (4.2).
- Quem não está na vez: nome em `--apagado` (7,9:1), não some.
- Nomes ≥ 22 px no HUD; nunca menos que 17 em lugar nenhum.
- `#g-turn` (a faixa SUA VEZ) sai; `#g-view` sai do HUD e vira linha da folha ⋯ (mesmo id).
- **Luz da vez** (`.edge.b` âmbar embaixo quando é sua vez, `.edge.t` gelo em cima quando é a dele,
  `.edge.r` no lugar da âmbar quando você está em xeque), classes `t-me`/`t-other`/`s-xeque` em
  `#s-jogo`, só transição de opacidade em `--t-luz`. A de cima começa abaixo de `safe-top + 40`.
  Fim de partida e conexão perdida: as duas apagam.
- **Feixe** que sobe/desce pela borda na troca de vez (Palco `.beam`): opcional, uma vez, 520 ms;
  desligado no reduzido.
- **Anel no toque**: círculo 64 px âmbar (gelo quando o lance veio do outro não se aplica: só no
  seu toque) na coordenada do dedo, 520 ms, só em `pointerdown` no canvas; desligado no reduzido.
- Pulso 3D da vez (`playTurnPulse`) continua.
- `#g-hint` (dica de gestos, primeira vez): pílula `--folha` no pé, acima do último lance: t15 "Com
  dois dedos: pinça aproxima, girar gira, arrastar inclina, toque duplo volta". Some no primeiro
  toque, como hoje.

### 4.2 Último lance (`#g-last`, novo)

Pílula 38 px, fundo `rgba(12,12,15,.66)`, contorno `--linha`, t15 `#e6e0d5`, miniatura 22 px da
peça (silhueta do set dela). Some 180 ms antes de trocar o texto e volta (sai antes de entrar).
Montada a partir do **estado** (`g.moves()` + posição), não só do evento, para valer depois de uma
retomada ou de um `sync`; no `sync` basta refazer a última jogada num jogo temporário
(`ns.rules.create()` + `applyUci` dos lances anteriores; é rápido) para ter captura/roque/xeque.

| Caso | Frase ("Quem" = "Você" em âmbar ou o nome em gelo) |
|---|---|
| sem lances | "Brancas começam" → "Você começa" / "Ana começa" |
| normal | "Ana moveu o bispo para e6" (a torre, a dama; o resto "o") |
| captura | "Ana tomou seu cavalo em f6" / "Você tomou o bispo em e6" |
| en passant | "Você tomou o peão en passant em d6" |
| roque | "Ana fez o roque pequeno" / "grande" |
| promoção | "Você promoveu um peão a dama em h8" |
| xeque | "Ana deu xeque com o bispo" (vale sobre os casos acima) |
| mate | não aparece: o FIM assume |

### 4.3 Xeque

**Calmo, como na direção Mesa** (a pedido do Tiago, no lugar do cut-in do Palco: não há mais
"Xeque" gigante atravessando a tela, clarão vermelho nem tremor do canvas).

No celular de quem levou xeque, quando o lance do outro pousa (`onMatchMove`, junto do
`playCheck` de hoje), uma **faixa estreita** (`#g-xfaixa`, 52 px, largura toda, texto alinhado
à esquerda na margem do HUD) em `--xeque` (`color-mix` de 62 % `--xeque` com `--palco`, para o
giz ter contraste; filete de 2 px em `--xeque` puro no topo) desliza da esquerda e **encosta na
borda do tabuleiro do seu lado**, por baixo: o topo da faixa fica 6 px acima da borda das casas
da fileira mais próxima (a mesma projeção que encosta o HUD), em cima da moldura, para **nunca
cobrir a sua última fileira** (o rei em xeque está lá, com o brilho do 3D). Se não couber entre o
tabuleiro e o seu HUD (4 px de folga; celular baixo, com o HUD encostado a 16 px), a faixa cobre
a linha do seu nome e termina 2 px acima de "sua vez · saia do xeque". Dentro: "Xeque!"
(`xeque-26`, Bricolage 800 26 px, giz) e, numa segunda linha t13/600, a peça e a casa que dão o
xeque, do último lance ("cavalo em c2"; xeque duplo: "cavalo em c2 e bispo em b5"; xeque
descoberto: a peça que ataca o rei). Tempo: entra em 380 ms (`--assenta`), segura 1,2 s, desce
8 px apagando até o texto de estado e some (1900 ms no total, só `transform` e `opacity`,
`pointer-events: none`, `display: none` em repouso). Assenta no que já existe: `.edge.r` acende e
o estado diz "sua vez · saia do xeque" em `--xeque`. Som de xeque, vibração Android e o brilho e
o tremor do rei no 3D, como hoje. Animação "rápida" ou movimento reduzido: sem faixa, só borda e
texto. Quem deu o xeque vê "Ana está em xeque" no estado do outro e a frase do último lance.
Sem faixa quando o lance que dá xeque encerra a partida (mate, ou xeque perpétuo que fecha o empate
por três repetições / 50 lances): o FIM assume; se o FIM começar com a faixa ainda no ar
(desistência logo depois do xeque), ela some na hora.

### 4.4 Menu ⋯ (`#g-sheet`, folha curta)

- ✕ 44 px no canto (`#m-close`).
- Grupo t13 "Partida": `.linha-m` "Propor empate" (`#m-draw`), apoio "Ana decide" · desabilitado:
  "só logo depois do seu lance, uma vez por lance" · enviado: "proposta enviada: esperando Ana"
  (o `#m-note` de hoje vira esse apoio) ; `.linha-m.perigo` "Desistir" (`#m-resign`) com bandeira,
  apoio "a vitória vai para Ana".
- Grupo t13 "Na tela": "Efeito 3D" com `.chave` (`#m-tilt`; o clique chama `tiltClick` direto, o
  pedido de permissão do iPhone precisa da ativação do toque) e apoio pelo estado: "o tabuleiro
  segue o celular" / "pedindo permissão…" / "o iPhone negou: feche e abra o Safari" / "sem
  giroscópio neste navegador" / "desligado pelo movimento reduzido"; "Recentralizar" (`#m-recal`,
  só quando ligado e não bloqueado); "Visão: Padrão ›" (`#g-view`, cicla); "Som" com `.chave`
  (mesma preferência dos AJUSTES).
- Rodapé t15 em linha: "Ajustes" (`#m-settings`) · "Histórico" (`#m-hist`) · à direita, sussurro,
  "Sair da partida" / depois do fim "Voltar à sala" (`#m-leave`). `#m-diag` só com `?dev`.
- Com a folha aberta o canvas sobe `translateY(-120px) scale(.94)` (CSS, 520 ms) e o último lance
  some; no reduzido, sem deslocamento.

### 4.5 Promoção, oferta, confirmações, rede

- **Promoção** (`#g-promo`): folha; t22 "Promover a"; Dama em linha cheia 76 px com silhueta 48 px
  do **seu set**; Torre, Bispo, Cavalo em três blocos de 64 px; `.btn-texto` "Cancelar"
  (`#p-cancel`). Manter `[data-promo=q|r|b|n]`. Som `ui` ao escolher.
- **Oferta recebida** (`#g-offer`): folha curta; t22 "Ana propõe empate" (`#o-title`), t15
  "Aceitar termina a partida empatada." (`#o-msg`); dois botões iguais: "Seguir jogando" (`#o-no`,
  `.btn2`) e "Aceitar empate" (`#o-yes`, `.btn2`). Oferta enviada: só o estado (sem o toast
  duplicado de hoje).
- **Confirmações**: `askConfirm` do BASE (folha curta, ação em `.btn-perigo`). Textos: "Desistir?"
  / "Ana vence a partida." / "Desistir" · "Sair da partida?" / "Conta como desistência: Ana vence.
  Vocês continuam na sala." / "Desistir e sair" · "Encerrar sem resultado?" / "A partida com Ana
  termina sem vencedor e fica assim no histórico. Não dá para desfazer." / "Encerrar".
- **Rede** (`#g-lost`): não cobre mais o tabuleiro. Estado tracejado do outro no HUD + pílula gelo
  centrada abaixo do HUD de cima (`#l-title` + `#l-msg`): "Ana caiu da rede…", "sem resposta há
  18 s", "voltando à partida com Ana…", "conectando ao servidor…". Anfitrião com convite de volta
  (`invitingInGame`): t13 "Encostem os celulares de novo ou mostre o QR" + chip "Mostrar QR" que abre
  folha com `#l-qr` (sem o código da sala, que fica `.dev-only`). Depois de 20 s: `.btn-texto` "Sair
  da sala" (`#l-leave`) + t13 "a partida fica salva neste celular por 24 h" (`#l-note`). Depois de
  10 min: `.btn2` "Encerrar sem resultado" (`#l-abandon`). Convidado com `peerLeft` e
  `displaced`: folha curta (2.13). O tabuleiro fica visível, apagado a 60 % por uma camada de
  opacidade (não `filter`).

### 4.6 Enquadramento e fundo da cena

Fato: em retrato o tabuleiro é limitado pela **largura** (`camera.js` `fitFor`: `FIT_HALF` 4,25
através de `FIT_NDC` .98); a sobra vertical é estrutural e nenhum ajuste de câmera a elimina sem
cortar colunas. O que fazer, com parâmetros que já existem:

1. **Faixa pelas bordas do HUD:** `gameInsets()` mede `top = #g-top.bottom + 8` e
   `bottom = H − #g-bottom.top + 8` (o bloco de baixo inclui o último lance). O tabuleiro fica
   centrado nessa faixa. `BAND_MIN` 0,4 continua protegendo telas baixas.
2. **`FIT.FIT_HALF` 4,25 → 4,10** (`camera.js`): +3,7 % de tabuleiro; a moldura tem 0,45 de largura
   (`board.js` `FRAME`), então as colunas a e h continuam inteiras e só a moldura encolhe. Vale para
   lobby e partida. Rodar `?pickcheck`/`?auto` e `?cenarios` e comparar "casa mais rasa".
3. **HUD encosta no tabuleiro** (só visual, sem mexer na faixa, então sem laço com a câmera):
   depois de cada ajuste de vista **com zoom 1 e sem gesto** (`onViewChange`, `resize`,
   `setInsets`), `hugHud()` lê `view3d.projectSquare()` da fileira do fundo e da frente (a8/h8 e
   a1/h1 nas brancas; invertido nas pretas) e calcula o topo visível (centro − meia casa − 1,15 ×
   largura da casa do fundo, para a altura das peças) e a base (centro + meia casa + 8). Move os
   blocos com `translateY` (260 ms) até 16 px do tabuleiro, **só em direção a ele**, no máximo
   140 px. Com zoom ≠ 1 ou outra visão, os blocos voltam para as bordas.
4. **Elevação do PADRÃO fica 39°.** É a alavanca mais forte (50° faria o tabuleiro ~22 % mais alto),
   mas está como pergunta aberta para o Tiago em `docs/design/index.html`; não decidir aqui.
5. **Fundo:** `scene.js` `BACKGROUND` `0x23262d → 0x0c0c0f` (é um parâmetro, não shader), para o
   canvas e o CSS serem o mesmo escuro. Vinheta (1.4) por cima do canvas, `pointer-events: none`.
   A "poça" de luz do Palco, que nas maquetes fica atrás do tabuleiro, aqui só pode ir **por cima**
   (o canvas é opaco): no máximo `rgba(255,230,190,.06)`. Conferir se a moldura escura do
   tabuleiro ainda se separa do fundo (risco: moldura `#3a2417` sobre `#0c0c0f`).

---

## 5. FIM (pacote PARTIDA+FIM)

### 5.1 Estrutura

`#g-end` vira camada de tela cheia (não folha), sobre o canvas e sem HUD (`body.g-ended` esconde os
blocos e as luzes de borda). Ids mantidos: `#g-end`, `#e-title` (**linha do motivo; contém "mate"
quando for mate**: a `duo-full` exige `/MATE/i` nos dois aparelhos, vitória e derrota), `#e-msg`
(frase de apoio), `#e-score` (bloco do placar; `textContent` com os números, `hidden` como hoje:
`debug.endScore()` lê), `#e-again` (Revanche), `#e-leave` (Sair da sala). Novos: `#e-head`
(título), `#e-quer` (pílula da revanche do outro), `#e-ver` (Ver o tabuleiro), `#e-next` (linha
"agora você joga de …").

Coluna em `flex`: título no alto (`safe-top + 48`) na vitória ou abaixo do tabuleiro na derrota;
placar; ações ancoradas no pé (`safe-bottom + 24`). Conferir 360 × 640 sem sobreposição.

O "tabuleiro do fim" é o **próprio canvas**, mexido só com `transform` em `#board` (compositor, zero
quadro 3D novo). O toque mapeia por `getBoundingClientRect`, que já inclui o transform; mesmo
assim, "Ver o tabuleiro" zera o transform antes de devolver o toque.

Começa quando começa hoje: `phase === 'ended' && animating === 0` (o rei já caiu no 3D).

### 5.2 Vitória (Palco, três tempos)

| t (ms) | O quê |
|---|---|
| 150 · b1 | poça âmbar sobe da base (opacidade); clarão de borda âmbar .22 (900 ms); mate: "Xeque-mate" `pico-88` âmbar entra de `scale(1.25)` (260 ms) no meio; 28 faíscas âmbar/giz, uma vez, ~1,2 s; canvas `scale(1.04)` em 900 ms; som `ready` 180 ms depois (o `mate` já tocou no evento do 3D, não repetir) |
| 1900 · b2 | a palavra sai (`scale(.96)`, 260); canvas volta a `none` (1100); título `pico-80` "Você venceu" (`#e-head`) + `#e-title` t15 "Xeque-mate no lance 23, com a dama." (desistência: "Ana desistiu no lance 23.") ; placar entra (200 ms depois) |
| 2600 | o seu número rola de n−1 para n (700 ms `--chega`, âmbar); som `ready` |
| 3600 · b3 | ações: `.btn1` 66 px "Revanche" + `#e-next` t13 "agora você joga de pretas" com bolinha da cor; abaixo, `.btn-texto` "Ver o tabuleiro" e "Sair da sala"; som `land` baixo |
| quando houver · b4 | `#e-quer` pílula gelo "Ana quer revanche" com ponto (ver 5.5) |

Vitória por desistência: sem palavra de impacto e sem faíscas; resto igual.

### 5.3 Derrota (coreografia da Mesa)

| t (ms) | O quê |
|---|---|
| 250 · b1 | sem palavra gigante, sem faíscas; camada fria `rgba(8,18,22,.34)` sobe em 900 ms; poça gelo **de cima** (1600 ms); o canvas sobe e cresce um pouco: `translateY(−Δ) scale(1.06)` → `translateY(−Δ)` em `--t-frio` (Δ = centro do tabuleiro − 33 % da altura, de `projectSquare`) |
| 1500 · b2 | abaixo do tabuleiro, à esquerda: `#e-title` t13 "Xeque-mate no lance 23" e `#e-head` `t30` "Ana levou essa." |
| 2800 · b3 | placar `pico-56` (menor que na vitória) |
| 3500 | o número **do outro** rola (gelo); som `ui` |
| 4100 · b4 | t15 de consolo do placar ("6 a 6. A próxima desempata." / "Você ainda está na frente: 7 a 6.") + ações (iguais às da vitória) |

Você desistiu: `#e-head` "Você desistiu." e `#e-title` "no lance 23"; mesma coreografia.

### 5.4 Empate e sem resultado

- Empate: ritmo da derrota sem a camada fria; poça giz a .06; `#e-head` t30 "Empate." ;
  `#e-title` t15 "por afogamento" / "por material insuficiente" / "por três repetições" / "pela
  regra dos 50 lances" / "combinado"; placar parado (sem rolar). Ações iguais.
- Encerrada sem resultado (`abandoned`): sem placar; `#e-head` t30 "Partida encerrada sem
  resultado."; só "Sair da sala" e "Voltar à sala".

### 5.5 Revanche e a cor da próxima

- Cor: `other(st.myColor)`, nos dois aparelhos. A alternância é do anfitrião (`lastWhite`,
  `match.js` linhas 488/499; restaurada da partida salva na linha 1004); o convidado chega à mesma
  conta.
- Clique em "Revanche" (`rematchClick`, novo): `ns.match.backToRoom()`; se conectado e
  `setsReady(neededSets())`, `ns.match.setReady(true)` + som `ready`; senão, só volta ao lobby.
  Mensagens idênticas a hoje (dois toques viram um). No lobby aparece "Pronto · toque para
  cancelar".
- "Ana quer revanche" (`#e-quer`): aparece quando `st.peerReady` fica verdadeiro com
  `phase === 'ended'`. É o PRONTO do outro **depois** desta partida (o anfitrião só conta o do
  convidado com `lg` desta partida, `match.js` linha 855; o `ready` do anfitrião é zerado no
  `begin()`), então o protocolo de hoje já dá o dado. Texto sem gênero.
- Placar: `refreshEndScore()` de hoje (400 ms e 4 s). Se chegar depois de b2, entra sem rolar.
  Defeito conhecido mantido: soma por nome, neste celular.

### 5.6 Pular e "Ver o tabuleiro"

- Um toque em qualquer ponto da camada durante b1–b3 vai direto ao estado final (classe `ff` +
  b1 b2 b3, números já rolados). Movimento reduzido: tudo por opacidade em 200 ms e linha do tempo
  comprimida (b2 600, b3 1200).
- "Ver o tabuleiro": esconde a camada (flag nova, não o `toggle` de todo tick), zera o transform do
  canvas, volta o HUD em modo fim (estados "fim de partida", último lance) e mostra o chip "Ver o
  resultado" no pé, que reabre no estado b3. Voltar (Android) fecha esse modo antes de sair.

---

## 6. Cortes e o que entra pela metade

### 6.1 [N] (precisa de APK novo): fora

| Item | Motivo |
|---|---|
| Onda no instante exato do toque NFC | o serviço HCE não avisa o JS quando o convite é lido (hoje só registra no log). A onda sai na chegada pela sala, segundos depois |

### 6.2 [P] (precisa de protocolo): fora, salvo onde dito

| Item | Decisão | Motivo |
|---|---|---|
| "Tiago te chamou" no convite antes do ENTRAR | **cortado** | o convidado só entra no canal da sala no ENTRAR; o nome do anfitrião chega no `welcome`. Pôr o nome na URL do convite mudaria o que o APK recebe (as regras de URL do app não foram lidas) e espalharia o nome |
| "Placar de vocês: 6 a 5" no convite | **cortado** | mesmo motivo (não se sabe quem chamou) |
| "chegou pelo iPhone" no assento | **cortado** | o tipo de aparelho do outro não viaja no protocolo |
| Placar por dupla de verdade (id de jogador) | **cortado** | precisa de id no registro; fica o placar por nome deste celular, com o texto "neste celular" |
| "Ana quer revanche" | **entra** | o PRONTO do outro depois da partida já viaja (`peer.ready` + `lg`) |
| "escolhendo · Brinquedo" | **entra** (já existe) | `setLobbyInfo` |

### 6.3 [S] (pipeline de sets): pela metade

Silhuetas e miniaturas só existem para Clássico e Brinquedo. Qualquer outro set (Latão no `?dev`)
usa as do Clássico nas capturas, no último lance, na promoção e na metade do outro na chegada.

### 6.4 Também fora desta fase

- Mudar a elevação do PADRÃO (pergunta aberta do Tiago).
- Menu com 3D de fundo (a auditoria sugeriu; custa montagem e render no menu).
- Vitrine de sets em cartões no lobby (fica o carrossel, só redesenhado).
- Pular automaticamente os três tempos do FIM em revanches seguidas (fica o toque para pular).

---

## 7. Divisão do trabalho

Ordem: **BASE** primeiro e sozinho; depois **SALA+LOBBY** e **PARTIDA+FIM** em paralelo; no fim,
integração (orquestrador). Regras para todos:

- Cada pacote edita **só** as funções, blocos e arquivos que são dele. Em `ui.js` e `index.html`,
  usar edição por trecho único (nunca reescrever o arquivo inteiro): os dois pacotes paralelos
  mexem no mesmo arquivo.
- **Não apagar id** que outro pacote, o `installDebug`/diagnóstico (BASE) ou as bancadas usam (lista
  em 7.5). Pode mudar classe, texto e posição.
- Sem commit, sem push, sem `android/`, sem mudar `PROTO` nem mensagens. `?v=` e `VERSION` só o
  BASE mexe.
- Os dois pacotes paralelos rodam bancadas na mesma árvore: falha numa área do outro pacote se
  registra, não se conserta.
- Cópias das bancadas em `scratchpad\f5c\<pacote>\` (`base`, `sala`, `partida`), nunca editando as
  originais; porta própria do `python -m http.server <porta> --bind 127.0.0.1` (ajustar `BASE`/porta
  em `e2e\lib.mjs` da cópia) e portas CDP próprias.

### 7.1 BASE (roda primeiro)

**Arquivos:** `styles.css` (dono), `index.html` (blocos abaixo), `creditos.html`, `CREDITS.md`,
`assets/fonts/**` (novo), `src/config.js` (`VERSION: '0.5-f5'`; **`PROTO` fica 4**), troca global
`?v=f4c → ?v=f5` em todos os arquivos (`index.html`, `bridge.js`, imports de `view3d.js` e dos
módulos de `src/view/` e `src/sets/`). Depois disso ninguém mais toca nas linhas de import.

**Preparação para os outros (antes de redesenhar qualquer tela):**

1. Criar `css/sala.css` e `css/partida.css` e **mover para lá, sem alterar**, as regras de
   `styles.css` que miram elementos de SALA/lobby (blocos "Room", "Connected", "F3: lobby…", chip
   EFEITO 3D do lobby, `max-height` do lobby) e de partida/FIM (blocos "3D board + game screen",
   SUA VEZ, dica de gestos, sheets do jogo, fim, capturas, `g-ended`, `g-lost`, a folha ⋯ alta).
   Carregar com `<link rel="stylesheet" href="css/sala.css?v=f5">` e `css/partida.css?v=f5` depois
   de `styles.css`. Comparar capturas 393 × 852 antes/depois: nada pode mudar nessa etapa.
   A abertura CSS (`.intro-*`) fica no BASE (usada pelo convite e pelo `#c-intro`); quem parar de
   usar não apaga.
2. Em `ui.js`, sem mudar comportamento:
   - `const screenHooks = []` chamado em `show()` depois da troca (`fn(prev, name)`);
     `const backHooks = []` chamado em `back()` depois de diagnóstico/diálogo/ajustes/histórico (o
     primeiro que devolver `true` encerra);
   - `const debugExtra = {}` misturado em `ns.debug` no `installDebug`;
   - quebrar `init()` em `initBase()`, `initSala()`, `initLobby()`, `initJogo()`, `initFim()`
     (mudança mecânica das linhas de `addEventListener` de cada área);
   - quebrar `setInsetsNow()` em `lobbyInsets()` (SALA) e `gameInsets()` (PARTIDA), com
     `setInsetsNow()` só despachando;
   - `pieceSvg()`, constante `DEV` e `html.dev`; `applyPrefs()` põe `html.rm` por `reducedNow()`
     e ouve o `matchMedia`; `askConfirm({perigo})`; `#g-toast` passa a ser global.
3. Tokens, `@font-face`, preload, componentes de 1b, sprite SVG no topo do `<body>`,
   `theme-color` `#0c0c0f`.

**Funções do `ui.js` que o BASE pode editar:** cabeçalho/log; `show`, `setText`, `toggle`,
`setClass`, `room`, `askName`, `confirmName`, `startHost`, `startGuest`, `listenRoom`, `vibrate`,
`flash`, `savedGame`, `savedPeer`, `agoText`, `updateMenu`, `continueClick`, `playClick`,
`resumeGame`, `onResumed`, `openInvite`, `back`, `update` (só o despacho), `updateConvite`,
`SLEEPING_TEXT`, `serverTrouble`, `serverRetry`, `sound`, `buzz`, `systemReduced`, `reducedNow`,
`canVibrate`, `applyPrefs`, `openSettings`, `closeSettings`, `renderSettings`, `fmtX`, `dprInfo`,
`renderDprRow`, `dprResetClick`, `settingClick`, `mst`, `V`, `other`, `colorName`, `peerNameNow`,
`runPendingResume`, `showLoadError`, `onLoadError`, `setInsetsNow` (despacho), `toast`,
`dlgOpen`, `askConfirm`, `closeDlg`, `leaveRoom`, `notice`, `tiltNow`, `tiltClick`, `watchTilt`,
todo o bloco HISTÓRICO (`H` … `onHistChange`, inclusive `roomPair`, `scoreText`, `headToHead`,
`histRow`, `renderHist`), todo o DIAGNÓSTICO (`openDiag` … `versionTap`), `rotateInfo`,
`checkRotate`, `initRotate`, `initBase`, `installDebug`, `synthTap`. **Não tocar** em
`inviteUrl()`.

**Blocos do `index.html`:** `<head>`; sprite SVG; `canvas#board`; `#s-menu`; `#s-nome`;
`#s-convite`; `#hist`; `#ajustes`; `#dlg`; `#diag`; `#load-err`; `#rotate`; `#g-toast` (movido);
os `<script>`.

**Telas que redesenha:** menu, nome, convite (com "Entrar como…"), histórico, ajustes, créditos,
diálogo, toast, diagnóstico (cores), erro de carga, gire o celular, textos de 2.13.

**Bancadas:** `dev/match-test.html` (44/44); cópias em `f5c\base\` de `int\duo-full.mjs` (20/20),
`e2e\main.mjs` (16/16, Supabase real) e `f5b\fix\sala-nfc.mjs` (sanidade, o BASE não mexe na SALA);
`dev/view-test.html?auto` e `?cenarios` uma vez (a troca de `?v=`). Mais: sem rolagem horizontal e
alvos ≥ 44 px nas telas do BASE em 360/393/430.

**Seletores/textos de bancada que provavelmente quebram:** `e2e/main.mjs` linha 461
`/CONTINUAR/.test(contName)` → `/continuar/i`; `e2e` `/ocupada/` (manter a palavra); `duo-full`
`a.btn[href="./"]` e `.card` (manter); `#ajustes [data-aj=…][data-v=…]` e `#aj-close` (manter).

### 7.2 SALA+LOBBY (depois do BASE, em paralelo)

**Arquivos:** `css/sala.css` (dono), `src/view/view3d.js` (só `setWarmHold`, 3.1), `src/native.js`
(só o limite 900 → 650).

**Funções do `ui.js`:** `drawQr`, `updateSala`, `updateConectado`, `lobbyBand`, `fitLastLine`,
`readyClick`, todo o bloco do lobby de sets (`SET_KEY` … `setMix`: `SR`, `BR`, `listOf`, `nameOf`,
`knownSet`, `pickable`, `uniq`, `pref`, `statOf`, `setStat`, `boardStat`, `pctOf`, `subText`,
`loadFrom`, `loadSet`, `loadBoard`, `retryLoad`, `preload`, `soon`, `neededSets`, `setsReady`,
`loadedPct`, `startGate`, `pushLobbyInfo`, `wantedLook`, `shownSet`, `syncLook`, `setOfColor`,
`lobbyColor`, `initialPieces`, `lobbyScene`, `cycle`), `notePairing`, `assembleWaiting`,
`maybeAssemble`, `onReady`, `nfcInviteUp`, `mountAligned`, `mountAlignCheck`, `mountGated` (nova),
`lobbyInsets`, `chipText`, `updateTiltChip`, `initSala`, `initLobby`, e as novas da chegada
(`chegadaStart`, `chegadaPronta`, `chegadaSai`, `warmGate`, `copyLink`).

**Blocos do `index.html`:** `#s-sala`, `#s-conectado` (com `#c-overlay`), `#palco2d` (novo, logo
depois de `#s-conectado`).

**Entrega:** 3.1 a 3.5.

**Bancadas (cópias em `f5c\sala\`):**
- `sala-nfc.mjs` (principal), **fortalecida**: além de `tickMaxGap` e `maxInviteIntervalMs`,
  afirmar `Xadrez.view3d._debug.mountSteps().length === 0` e nenhuma entrada de `warmLog()` com `at`
  dentro da janela da SALA; e, na cerimônia, registrar o tempo do pareamento até `assembleCount ≥ 1`,
  o maior long task e se houve aquecimento `cena` (`warmNow`). Rodar 4 vezes "rápido" (COMEÇAR
  antes do 3D) e 1 "calmo", CPU 4x. Meta: `maxInviteIntervalMs < 1000` em todas; cerimônia sem
  `cena` em ≥ 3 de 4; pareamento → 3D na tela ≤ 6,5 s.
- `duo-full.mjs`: `#sala-url` (preenchido, `.dev-only`), `#sala-qr canvas` (desenhado com a
  folha fechada), `#sala-err`, `#b-ready`, `#c-settings`, `#s-conectado [data-back]`.
- `e2e/main.mjs`: linha 227 `/BRINQUEDO/` e `/CL[AÁ]SSICO/` em `#c-peer-ready` → `/brinquedo/i` e
  `/cl[aá]ssico/i` (o nome do set do outro tem de continuar nessa linha); linha 235 `/✓ PRONTO/` →
  `/confirmou/i`; `#c-vib` (texto do aviso de PRONTO travado); `#c-last`.
- `dev/view-test.html?auto` (19/19) e `?cenarios` (49/49): o `setWarmHold` desligado por padrão
  não pode mudar os cenários de pré-aquecimento (F4).
- Medir: 0 quadros 3D no lobby parado (`_debug` stats, 2 s), sem rolagem horizontal em 360/393/430
  (SALA, chegada e lobby), alvos ≥ 44.

### 7.3 PARTIDA+FIM (depois do BASE, em paralelo)

**Arquivos:** `css/partida.css` (dono), `src/view/camera.js` (`FIT.FIT_HALF`), `src/view/scene.js`
(`BACKGROUND`).

**Funções do `ui.js`:** `fxSet`, `onFx`, `REASON_TEXT` e as constantes `LOST_LEAVE_AFTER`,
`PENDING_SHOW_AFTER`, `ABANDON_AFTER`, `winnerText`, `resultLine` (o lobby só lê), `gameInsets`,
`hugHud` (nova), `pushHighlights`, `clearSel`, `setPos`, `applyView`, `markGame`, `onMatchStart`,
`canPulse`, `firePulse`, `scheduleStartPulse`, `PRESETS`/`PRESET_NAME`, `hasPresets`,
`onViewChange`, `viewClick`, `isTouch`, `maybeGestureHint`, `showGestureHint`, `hideGestureHint`,
`onMatchMove`, `playKing`, `onMatchSync`, `onMatchEnd`, `onOfferAnswer`, as de toque (`ownAt` …
`doPlay`: só se precisar), `openPromo`, `closePromo`, `choosePromo`, `openSheet`, `closeSheet`,
`leaveGame`, `resignAsk`, `offerDrawClick`, `tiltLabel`, `updateJogo`, `CAP_*`, `updateCaptures`,
`fillCap`, `lostSecs`, `durText`, `drawLostQr`, `abandonAsk`, `endScoreSoon`, `refreshEndScore`,
`initJogo`, `initFim`, e as novas (`lastMoveText`, `rematchClick`, `fimStart`, `fimSkip`,
`fimVerTabuleiro`). Pode **chamar** (sem editar) `setsReady`, `neededSets` e `sound`.

**Bloco do `index.html`:** `#s-jogo` inteiro (menos `#g-toast`, que o BASE moveu).

**Entrega:** seção 4 e seção 5. Capturas: manter `<i>` por peça capturada (com a silhueta dentro),
`dataset.text` e `.adv` (o `debug.captures()` conta `i` e lê o texto).

**Bancadas (cópias em `f5c\partida\`):**
- `dev/view-test.html?auto` (19/19), `?cenarios` (49/49) e `?pickcheck`: `FIT_HALF` e fundo;
  comparar "casa mais rasa" antes/depois.
- `dev/asset-test.html` (120/120): não deve mudar (tem câmera e fundo próprios); rodar por
  segurança.
- `dev/match-test.html` (44/44): a revanche usa `setReady`.
- `duo-full.mjs`: linhas 108–111 e 131 (revanche): depois de `#e-again`, clicar `#b-ready` **só se**
  `!Xadrez.debug.state().meReady`, e afirmar que o PRONTO automático aconteceu quando os sets
  estavam prontos (isso fortalece, não enfraquece); `#e-title` com `/MATE/i` nos dois (manter);
  `#g-menu`, `#m-settings`, `#g-end`.
- `e2e/main.mjs`: `#g-end`, `#e-title`, `#e-msg`, `#g-promo`, `#p-cancel`,
  `[data-promo=…]`, `#g-sheet`, `#g-lost`, `#l-title` (o texto muda para minúsculas; conferir se
  algum teste compara texto).
- Medir: 0 quadros 3D na partida parada e no FIM parado (depois de b4); sem rolagem horizontal em
  360/393/430; alvos ≥ 44; FIM em 360 × 640 sem sobreposição.

### 7.4 Integração (orquestrador, depois dos dois)

Todas as bancadas acima de uma vez na árvore final; apagar o CSS morto que ficou no `styles.css`
(abertura `.intro-*` se ninguém mais usa, `.btn` antigos sem uso); passada com movimento reduzido
(sistema e AJUSTES) nas cinco telas; capturas 360/393/430 de cada estado da seção 2 para o
Tiago; `0.5-f4c` ainda pareando com a nova (PROTO 4).

### 7.5 Ids congelados (não apagar)

Lidos por `installDebug`/diagnóstico (BASE) ou pelas bancadas: `board`, `ver`, `b-play`,
`b-continue`, `b-continue-name`, `b-credits`, `b-enter`, `f-name`, `i-name`, `sala-url`, `sala-qr`,
`sala-err`, `conv-status`, `conv-intro`, `b-ready`, `c-peer-ready`, `c-vib`, `c-last`, `c-intro`,
`c-tilt`, `c-settings`, `g-menu`, `g-sheet`, `m-settings`, `g-promo`, `p-cancel`, `g-end`,
`e-title`, `e-msg`, `e-score`, `e-again`, `g-lost`, `l-title`, `g-cap-me`, `g-cap-peer`, `hist`,
`h-list`, `h-score`, `h-status`, `ajustes`, `aj-close`, `aj-vib`, `aj-dpr-mode`, `aj-dpr-sub`,
`aj-dpr-reset`, `dlg`, `dlg-yes`, `d-copy`, `d-live`, `d-log`; atributos `data-back`,
`data-promo`, `data-aj`/`data-v`. Todo id que uma função de `ui.js` lê com `$()` também fica, a
menos que o dono da função retire a leitura junto.
