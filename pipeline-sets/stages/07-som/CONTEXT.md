# Estágio 07: Som

Cria a voz do set: os 8 sons em parâmetros ZzFX, coerentes com o material e o movimento e distintos das vozes existentes, mais o som-assinatura do kit de UI.

## Inputs

| Source | File/Location | Section/Scope | Why |
|--------|--------------|---------------|-----|
| Previous stage | `../01-briefing/output/[slug]/briefing.md` | "Som", "Materiais", "Mascote", "Modo" | O pedido (P10, P5, P14) |
| Previous stage | `../06-movimento/output/[slug]/movimento.md` | Full file | O som acompanha o instante do evento |
| Shared | `../../shared/vozes-som.md` | Full file | Nomes, ordem dos parâmetros, vozes atuais, som-assinatura |
| Config | `../../_config/orcamento-tecnico.md` | seção 7 | Durações e regras de sample |
| Reference | `references/bancada-som.md` | Full file | Página local para tocar e comparar vozes lado a lado |

## Process

1. Partir do material: forma de onda, faixa de frequência e filtro de base (metal = triângulo agudo com decaimento longo; pedra = ruído grave curto). Rota D: partir da voz do set base.
2. Escrever os 8 vetores ZzFX. `land` primeiro: ele define o set; os outros variam a partir dele.
3. Escrever o som-assinatura a partir do `land` (≤ 0,8 s).
4. Tocar na bancada de som ao lado das vozes atuais, na sequência de uma partida curta (desde a F5 a bancada carrega `src/sets/manifest.js` como script e lê as vozes de lá: nada de copiar vetores). No modo rápido, sem ouvido humano: renderizar os sons offline (ZzFX do repo) e comparar pico, duração e faixa com as vozes atuais; acertar o volume pelo pico.
5. **[Checkpoint, só no modo completo]** Mandar a bancada (ou gravação) ao Tiago. No modo rápido: anotar "checkpoint pulado (modo rápido)"; o laudo do 08 leva o link da bancada.
6. Ajustar volumes para o pico ficar no nível das vozes atuais.
7. Samples só se {{SAMPLES_PERMITIDOS}}: CC0 (Kenney, Freesound filtrado), MP3, dentro do orçamento, registrados na licença.
8. Rodar o Audit e salvar.

## Checkpoints

| After Step | Agent Presents | Human Decides |
|------------|---------------|---------------|
| 4 | As 3 vozes tocando a mesma sequência (pouso, captura, xeque, mate) e o som-assinatura | Aprovar ou pedir "mais grave", "mais curto" (vai para `respostas.md`) |

## Audit

| Check | Pass Condition |
|-------|---------------|
| Completo | 8 nomes presentes, até 21 parâmetros cada (o ZzFX completa os que faltam), mais `ASSINATURA` |
| Durações | dentro da seção 7 |
| Distinto | em teste cego, o Tiago (ou o agente, no modo rápido, comparando os vetores) separa as 3 vozes |
| `assemble` | não cansa repetido 32 vezes em 2,2 s |

## Outputs

| Artifact | Location | Format |
|----------|----------|--------|
| Voz | `output/[slug]/voz.md` | Os 8 vetores e o da assinatura, uma frase por som |
| Voz em código | `output/[slug]/voz.js` | Objeto pronto para entrar em `VOICES` e `export const ASSINATURA` à parte (conclui o estágio) |
| Bancada | `output/[slug]/bancada-som.html` | A página do passo 4 |
