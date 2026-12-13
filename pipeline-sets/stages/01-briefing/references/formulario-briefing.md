# Formulário de briefing

O **único** lugar onde o Tiago escreve parâmetros visuais de um set. Respondido uma vez por set; ajustes pedidos depois, em qualquer checkpoint, voltam para cá (o agente edita `output/[slug]/respostas.md` e regenera o briefing).

O agente mostra o bloco abaixo inteiro, numa mensagem. O Tiago responde só as linhas que quiser mudar; o que estiver entre colchetes é o padrão. Só P1 e P2 são obrigatórias.

```
P0  modo:                      [completo no 1º set do pipeline, rápido depois]
P1  nome:                      (obrigatório, até 10 letras)
P2  tema / 3 palavras:         (obrigatório)
P3  acabamento de:             [não]
P4  referências:               [o agente propõe 3]
P5  materiais:                 [o mesmo material em dois tons]
P6  paleta brancas/pretas/destaque: [tirada do material / sem destaque]
P7  estilização (1 a 5):       [3]
P8  silhueta:                  [reinterpretada]
P9  movimento:                 [o que combina com o material]
P10 som:                       [o que combina com o material]
P11 partículas:                [as do movimento]
P12 tabuleiro junto:           [não]
P13 rota / gasto:              [o agente decide / sem gasto]
P14 mascote / pose / assinatura: [cavalo ou rei / a pose do movimento / tirada do som]
```

Quando dois pedidos brigam: **legibilidade > leveza > fidelidade ao tema**. Uma imagem com "quero este brilho" vale mais que "elegante".

---

## As perguntas

**P0. Modo.** `completo` para em todos os checkpoints; `rápido` só no briefing, nas peças cruas e no laudo (ver `CLAUDE.md`, "Modos de run"). Ex.: `rápido`.

**P1. Nome.** Até 10 letras, aparece em MAIÚSCULAS no lobby. Ex.: `LATÃO`, `ROBÔS`, `ORIGAMI`.

**P2. Tema em uma frase / 3 palavras de personalidade.** Ex.: `peças de oficina de relojoeiro / preciso, pesado, brilhante`.

**P3. Acabamento de um set existente?** `não`, `classico` ou `brinquedo`. Se for acabamento, as peças são as do set base e só o material muda (rota D, a mais barata): P7, P8 e P13 são puladas, e P9 e P10 começam iguais às do set base. Ex.: `classico` + P5 `ouro polido` = "Clássico de ouro".

**P4. Referências.** 2 a 5 links ou imagens, cada um com "o que pegar daqui", e uma anti-referência ("isso não"). Ex.: `foto de engrenagem de relógio: o bisel das bordas`. Nunca vão como entrada de IA sem licença.

**P5. Materiais.** Menu: madeira, pedra, metal polido, metal escovado, plástico fosco, plástico brilhante, cerâmica, papel, feltro, "vidro" falso. Ex.: `metal escovado` ou `brancas cerâmica, pretas pedra`. Vidro e cristal de verdade furam o orçamento de shader: viram vidro falso (opaco, com reflexo).

**P6. Paleta.** Brancas / pretas / destaque, em hex ou palavras. Destaque: `nenhum`, `um para o set` ou `um por tipo` (como o Brinquedo). Ex.: `latão / gunmetal / nenhum`. O agente confere se as brancas continuam "claras" e as pretas "escuras" ao lado dos outros sets (banda de luminância).

**P7. Estilização.** 1 realista, 3 estilizado, 5 cartum. Clássico é 1, Brinquedo é 5.

**P8. Silhueta.** `Staunton` (tradicional), `reinterpretada` (Staunton simplificado ou geométrico) ou `figurativa` (personagens, objetos do tema; mais cara e com risco de licença).

**P9. Movimento.** `peso` (como o Clássico), `elástico` (como o Brinquedo), um deles com ajuste em palavras (`peso, arco mais alto`, `elástico, tremor mais forte no xeque`) ou `novo` com um verbo para o lance e um para a captura (`desliza / desintegra`). Ajuste vira parâmetro depois da F5; `novo` sempre exige código.

**P10. Som.** Palavras ou referência. Ex.: `clique seco de latão, mate como um gongo pequeno`.

**P11. Partículas.** Existentes: poeira, brilho, confete, estouro, nenhuma. Uma nova (`faísca`, `pétala`) exige código.

**P12. Tabuleiro junto?** `não`, ou tema e material em uma frase. O set tem de ficar bom em Madeira e Mármore de qualquer jeito.

**P13. Rota e gasto.** `A` procedural, `B` biblioteca CC0, `C` IA 3D (só se liberada no setup; diga quanto aceita gastar) ou `o agente decide`.

**P14. Mascote, pose e som-assinatura** (kit de UI, `shared/kit-ui.md`). A peça que representa o set na prateleira e na tela VS, a pose dela e o "cartão de visita" sonoro. Ex.: `cavalo / no ápice do pulo / boing curto`. As 3 cores-semente do app não são perguntadas: saem da P6.

---

## Campos que o agente deriva (não perguntar)

| Campo | Regra |
|---|---|
| `slug` | P1 sem acento, minúsculo, só `[a-z0-9-]`, até 16 caracteres ("ROBÔS" → `robos`; acabamento: `[base]-[material]`, ex. `classico-ouro`) |
| Modo | P0; o padrão olha a coluna "Pelo pipeline?" de `shared/catalogo-sets.md` |
| Rota | P3 = acabamento → D. Senão: P8 Staunton ou reinterpretada → A; figurativa → B, ou C se liberada; P13 manda se preenchida |
| `motion` | P9; "novo" vira `peso` provisório até o código existir |
| Ajustes de movimento | P9 em palavras → faixas da seção 3 de `shared/perfis-movimento.md` (estágio 06) |
| Voz | id = slug; os vetores nascem no estágio 07 a partir de P10 e P5 |
| Cores-semente OKLCH | `base` = brancas, `acento` = destaque (ou a cor mais saturada), `contraste` = pretas (P6) |
| Mascote | P14; padrão: `k` com `peso`, `n` com `elastico`; pose padrão na seção 4 de `shared/perfis-movimento.md` |
| Escopo extra | movimento novo, partícula nova, acabamento antes do manifesto da F5 |
| Riscos | silhueta figurativa, vidro, paleta fora da banda, movimento novo, rota C |
