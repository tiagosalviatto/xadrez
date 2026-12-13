# Kit de UI do set

O set não entrega só peças 3D: entrega também o que a interface 2D precisa para "vestir" o app com ele (capturas, promoção, prateleira de sets, tela VS, convite) sem glifos Unicode nem ícones genéricos. Fonte única do formato; os estágios 05 e 08 apontam para cá.

Hoje o jogo **ainda não lê** o kit: quem passa a usá-lo é a tarefa de UI (prateleira, capturas com miniaturas, promoção, tela VS). O pipeline produz e guarda o kit para que essa tarefa não precise de arte avulsa. Os dois sets atuais não têm kit: gerar com `só kit classico` e `só kit brinquedo` (o do Clássico é pré-requisito do portão estético).

## 1. Peças do kit

| Item | Arquivo | Formato | Uso previsto | Nasce | Fecha |
|---|---|---|---|---|---|
| Miniaturas | `mini-[tipo][cor].png` (12: `mini-pw.png` … `mini-kb.png`) | PNG 128 × 128, fundo transparente | barra de capturas (~22 px), promoção (~56 px), histórico | 05 (rascunho) | 08 |
| Vitrine | `vitrine.png` | PNG 256 × 320, fundo transparente, a mascote na pose | prateleira de sets, convite, tela VS | 08 | 08 |
| Silhuetas | `silhuetas.svg` | um `<symbol>` por tipo (`id="p"` … `id="k"`), `fill="currentColor"`, viewBox em casas, só `<path>` | ícones, logo do set, abertura em CSS, promoção | 05 | 08 |
| Cores-semente | em `kit.md` | 3 cores `oklch(L C H)` + o hex equivalente | o app deriva painéis, textos e bordas do set ativo | 05 | 08 |
| Pose da mascote | em `kit.md` | os campos da seção 4 de `shared/perfis-movimento.md` | vitrine agora; tela VS depois | 06 | 08 |
| Som-assinatura | em `kit.md` e `voz.js` (export à parte, fora de `VOICES`) | 1 vetor ZzFX, ≤ 0,8 s | prateleira e tela VS (o jogo ainda não toca) | 07 | 08 |

`kit.md` é o índice: lista os arquivos com bytes, as 3 cores, a pose, o vetor do som-assinatura e de onde cada item saiu.

## 2. Regras de produção

- **Miniaturas:** câmera fixa para todas as peças de todos os sets: elevação 20°, giro de 30° em y (o cavalo usa o próprio giro de 60° do jogo, sem somar), projeção perspectiva FOV 20°, luz v2 do jogo (`src/view/scene.js`), sem sombra no chão. Pé sempre na mesma linha (y = 112 px) e o rei ocupando 104 px de altura; as outras peças na **mesma escala** do rei, para a prateleira mostrar a diferença de altura real.
- **Vitrine:** a mesma luz, a mascote na pose do estágio 06, ocupando 85% da altura.
- **Silhuetas:** tiradas da geometria final (projeção ortográfica de lado; cavalo de perfil), com o contorno simplificado até ficar abaixo de 8 KB no total. Na rota A, o perfil do torno já é o contorno. A folha do estágio 02 é o ponto de partida, não o resultado: o kit tem de bater com as peças que existem.
- **Cores-semente** (padrão derivado da paleta do formulário, P5):
  - `base` = cor das brancas (fundo de painel claro);
  - `acento` = cor de destaque; sem destaque, a cor mais saturada do set;
  - `contraste` = cor das pretas (texto e bordas).
- **Como renderizar:** a bancada genérica com modo de captura do kit (**criado na F5**, requisitos em `shared/codigo-do-jogo.md`). Se a F5 não trouxer esse modo, o agente escreve uma página de captura em `output/[slug]/kit/` que importa o set do repo por caminho relativo, como a bancada de som do estágio 07.
- **Licença:** miniaturas e vitrine de um set CC BY são obra derivada: o crédito do set vale também para o kit.

## 3. Checagens (Audit dos estágios 05 e 08)

| Check | Passa |
|---|---|
| Completo | 12 miniaturas, vitrine (no 08), `silhuetas.svg` com 6 símbolos, 3 cores, pose, som-assinatura (no 08) |
| Alinhamento | pé de todas as miniaturas na mesma linha; ordem das alturas igual à do jogo |
| Leitura a 22 px | reduzidas e em cinza, os 6 tipos se distinguem; branca e preta do mesmo tipo se distinguem sobre fundo claro e sobre o fundo escuro do app (`styles.css`) |
| Contraste das sementes | `contraste` sobre `base` ≥ 4,5:1; `acento` sobre `base` ≥ 3:1 |
| Bytes | dentro da linha "Kit de UI" da seção 3 de `_config/orcamento-tecnico.md` |
| SVG limpo | só `<symbol>` e `<path>`, sem texto, imagem embutida, fonte ou script |
| Sem cópia | nenhuma silhueta ou ícone vindo de Lichess, Wikimedia ou outro jogo (licenças mistas) |
