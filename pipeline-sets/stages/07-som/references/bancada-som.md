# Bancada de som

Uma página HTML em `stages/07-som/output/[slug]/bancada-som.html`, servida pelo mesmo servidor da raiz do repo, que carrega `src/vendor/zzfx.js` com `<script>` (é script clássico, não módulo) por caminho relativo (`../../../../../src/vendor/zzfx.js`). As vozes atuais vêm de `VOICES` em `src/audio.js`: o agente copia os vetores para a página quando a gera (a página é descartável e nunca vai para o jogo). Ela tem:

- uma coluna por voz (`classico`, `brinquedo`, `[slug]`) com um botão por som;
- um botão "partida curta" que toca, na mesma ordem e no mesmo ritmo nas três vozes: assemble ×8, ready, land, land, capture, turn, check, mate;
- um botão "teste cego" que toca uma voz sorteada para o Tiago adivinhar;
- um botão para o som-assinatura de cada voz (vazio nos sets sem kit);
- um campo para colar um vetor e ouvir na hora.

Primeiro toque destrava o áudio (como no jogo). Testar também no iPhone, com o som do sistema em volume médio.
