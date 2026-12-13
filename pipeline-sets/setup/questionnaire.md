# Onboarding: Pipeline de Sets

<!-- Ler quando o Tiago digitar "setup". Fazer TODAS as perguntas de uma vez.
     Estas respostas configuram a FÁBRICA (valem para todos os sets). Os parâmetros
     visuais de cada set NÃO estão aqui: são coletados a cada run pelo estágio 01
     (stages/01-briefing/references/formulario-briefing.md).
     Depois das substituições, procurar "{{" no workspace; se sobrar algum, perguntar. -->

Responda tudo numa mensagem só. Cada pergunta tem um padrão: pode pular.

### Q1: Qual é o celular Android de referência para medir desempenho?
- Placeholder: `{{ANDROID_REFERENCIA}}`
- Files: `_config/dispositivos-referencia.md`, `_config/orcamento-tecnico.md`, `_config/calibracao-celular.md`, `stages/08-validacao/CONTEXT.md`
- Type: free text
- Default: "o Poco do Tiago (o Android dos testes da F0 a F4b, ver `docs/PASSOS-TIAGO.md`)"
- Derivado: `{{IPHONE_REFERENCIA}}` = o iPhone usado no `TESTE-DUPLA.md`, se houver
- Depois do setup: rodar `calibrar` nesse aparelho (`_config/calibracao-celular.md`)

### Q2: Geração de peças por IA 3D está liberada?
- Placeholder: `{{ROTA_C_PERMITIDA}}`, `{{PLANO_IA}}`
- Files: `_config/politica-licencas.md`, `stages/03-fonte-geometria/references/rota-c-ia.md`
- Type: selection
- Options: **Não** (só rotas A e B) / **Sim, plano pago** (diga qual: Meshy, Tripo, Rodin) / **Sim, só modelos abertos locais** (TRELLIS; exige GPU NVIDIA de 24 GB)
- Default: Não
- If NÃO: a rota C fica documentada mas o estágio 03 não a oferece

### Q3: Aceitamos assets CC BY (exigem crédito) ou só CC0?
- Placeholder: `{{LICENCAS_ACEITAS}}`
- Files: `_config/politica-licencas.md`
- Type: selection
- Options: **Só CC0** / **CC0 e CC BY 4.0**
- Default: CC0 e CC BY 4.0 (o jogo já tem `CREDITS.md` e `creditos.html`)

### Q4: Peso máximo de um set baixado (.glb)?
- Placeholder: `{{LIMITE_GLB_KB}}`
- Files: `_config/orcamento-tecnico.md`
- Type: number
- Default: 1000 KB (o Clássico tem 941 KB; acima disso o primeiro acesso com dois sets passa de 3 MB)

### Q5: Quem aprova os checkpoints visuais?
- Placeholder: `{{APROVADOR}}`
- Files: `stages/01-briefing/CONTEXT.md`, `stages/08-validacao/CONTEXT.md` (os checkpoints dos outros estágios são mostrados a quem estiver conduzindo o run)
- Type: free text
- Default: "Tiago, pelo celular, olhando as capturas da bancada"
- Nota: o **portão estético** do estágio 08 é sempre do Tiago, mesmo que outra pessoa aprove os demais checkpoints

### Q6: Samples de áudio (arquivos) são permitidos ou só zzfx?
- Placeholder: `{{SAMPLES_PERMITIDOS}}`
- Files: `stages/07-som/CONTEXT.md`, `_config/orcamento-tecnico.md`
- Type: yes/no
- Default: Não (zzfx: 0 bytes, mesmo motor dos sets atuais)
- If SIM: o estágio 07 oferece Kenney (CC0) e Freesound filtrado por CC0

---

## After Onboarding

Dizer ao Tiago: "Fábrica configurada: Android de referência [Q1], IA 3D [Q2], licenças [Q3], limite [Q4] KB por set, aprovação [Q5], áudio [Q6]. Próximo passo: `calibrar` (uma vez, com o celular na mão). Depois, `novo set`."

Depois procurar `{{` no workspace inteiro. Se sobrar algum, perguntar o que falta.
