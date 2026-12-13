# Voz: LATÃO

checkpoint pulado (modo rápido). O que ele teria mostrado: `bancada-som.html` (as 3 vozes na mesma sequência e o teste cego); o laudo do 08 leva o link.

**Base do material (P5, P10):** metal = seno/triângulo agudo com modulação FM (parcial inarmônico, o "tinido"), decaimento curto no pouso e longo só no mate. Ticks de relógio = ruído curtíssimo com passa-alta.

| Som | Vetor (em `voz.js`) | Uma frase | Duração pela fórmula da bancada* |
|---|---|---|---|
| `land` | seno 1.760 Hz, FM 3,5, solta 0,12 | tilintar curto de latão; define o set | 0,135 s (meta 0,3) |
| `capture` | triângulo 440 Hz, FM 5, ruído 0,15, passa-baixa 2.200 | "clang" abafado | 0,32 s (meta 0,6) |
| `check` | seno 1.320 Hz que pula +330 Hz aos 80 ms | ding-ding subindo: alerta sem alarme | 0,29 s (meta 0,6) |
| `mate` | seno 523 Hz, FM 2,5, eco 0,14 s, passa-baixa 3.000 | sino pequeno de relógio de mesa | 1,425 s (meta 1,5) |
| `turn` | ruído 2.400 Hz, passa-alta 1.800 | o tique do relógio | 0,025 s |
| `assemble` | seno 2.093 Hz, FM 3, 70 ms, aleatoriedade 0,1 | tinido leve; 32 vezes em 2,2 s não cansa (é o mais curto dos 3 sets: Clássico 0,55 s, Brinquedo 0,43 s) | 0,075 s |
| `ready` | seno 1.047 Hz que pula +523 Hz | carrilhão de 2 notas | 0,325 s |
| `ui` | ruído 3.000 Hz, passa-alta 2.500 | clique de catraca | 0,019 s |
| ASSINATURA | triângulo 220 Hz em tremolo com repetição 60 ms, pula +1.540 Hz aos 0,3 s | "corda de relógio": catraca que sobe para um tilintar | 0,695 s medida (meta 0,8) |

\* attack + decay + sustain + release + delay (a mesma conta do `dev/asset-test.js`).

## Comparação objetiva (modo rápido: o agente separa as vozes pelos vetores)

Render offline do ZzFX do repo em Node (`scratchpad/f5/latao/voz.mjs`, gerador aleatório com semente fixa): pico, duração até −40 dB e "brilho" (taxa de cruzamento por zero ≈ frequência dominante).

| Som | Clássico | Brinquedo | Latão |
|---|---|---|---|
| `land` | pico 0,48 · 0,09 s · ~72 Hz | 0,30 · 0,19 s · ~781 Hz | 0,33 · 0,13 s · ~1.032 Hz |
| `capture` | 0,58 · 0,19 s · ~95 Hz | 0,55 · 0,23 s · ~10.806 Hz (ruído) | 0,48 · 0,32 s · ~169 Hz |
| `check` | 0,43 · 0,23 s · ~222 Hz | 0,30 · 0,22 s · ~572 Hz | 0,36 · 0,29 s · ~1.049 Hz |
| `mate` | 0,21 · 1,45 s · ~108 Hz | 0,28 · 1,05 s · ~299 Hz | 0,21 · 1,39 s · ~331 Hz |
| `turn` | 0,14 · 0,05 s · ~598 Hz | 0,15 · 0,06 s · ~1.495 Hz | 0,14 · 0,03 s · ~11.094 Hz (tique) |
| `ui` | 0,12 · 0,03 s | 0,12 · 0,03 s | 0,12 · 0,02 s |

Separação: o Latão é o mais agudo no `land` e no `check` e o único com tique de ruído no `turn`/`ui`; a `capture` é grave como a do Clássico, mas tonal e mais longa (o Clássico é batida seca). **Volumes:** `turn` e `ui` saíram com o dobro do pico das outras vozes e foram baixados (0,5 → 0,22 e 0,4 → 0,21) até o pico ficar no nível delas (passo 6).

**Não verificado: ninguém ouviu estes sons.** A análise prova duração, pico e faixa, não se soa bonito nem se lê como "latão". É o item mais frágil do set.

## Audit

| Check | Resultado |
|---|---|
| Completo | passa: 8 nomes, 21 parâmetros cada (o `assemble` e o `ready` com 19, como no Clássico: o ZzFX completa com o padrão), mais `ASSINATURA` |
| Durações | passa: tudo na meta (tabela) |
| Distinto | passa pelo critério do modo rápido (vetores e análise acima); teste cego humano pendente na bancada |
| `assemble` | passa: 75 ms, o mais curto dos 3 |
