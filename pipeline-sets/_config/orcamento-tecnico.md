# Orçamento técnico de um set

Fonte única dos limites. Todo estágio que mede alguma coisa aponta para cá. Os números saem do que o Clássico e o Brinquedo já cumprem no jogo publicado (0.5-f4), medidos em 2026-12-13.

Três níveis por item: **meta** (onde mirar), **teto** (passa com justificativa escrita no laudo do estágio 08), **bloqueio** (não entra no jogo).

Os números de **tempo** (seção 4), a **banda de luminância** (seção 8) e a **folga do tick** (seção 9) são provisórios até o `calibrar` (`calibracao-celular.md`) preencher a coluna "Calibrado" com medidas do {{ANDROID_REFERENCIA}}. Valor calibrado vence o provisório. Enquanto a coluna estiver vazia, o laudo do 08 marca esses itens como "não calibrado" em vez de "passou".

## 1. Referência medida

| Medida | Clássico (`pecas-v1.glb`) | Brinquedo (procedural) |
|---|---|---|
| Triângulos por molde | p 1.640, n 2.662, b 2.924, r 2.976, q 2.940, k 4.172 | todos < 3.000 (limite do `dev/asset-test.js`) |
| Triângulos na posição inicial (32 peças) | 74.712 | < 96.000 (pior caso) |
| Bytes baixados | 941.120 B | 0 B |
| Texturas | 6 JPEG 512 px (cor, normal, ARM por cor) | nenhuma (cor por vértice) |
| Materiais | 2 (branco, preto), mesmas features | 1 para o set inteiro |
| Malhas por peça | 1 malha, 1 primitiva | 1 malha, 1 primitiva |
| Extensões glTF | `KHR_mesh_quantization` | não se aplica |

## 2. Geometria

| Item | Meta | Teto | Bloqueio |
|---|---|---|---|
| Triângulos, peão (conta 16 vezes) | ≤ 1.500 | 2.000 | > 2.500 |
| Triângulos, outras peças | ≤ 3.000 | 4.500 (rei) | > 6.000 |
| Triângulos, 32 peças | ≤ 60.000 | 80.000 | > 100.000 |
| Malhas e primitivas por peça | 1 e 1 | 2 primitivas com o mesmo material | > 1 material por peça |
| Vértices por molde | ≤ 3.000 | 5.000 | índice precisa de Uint32 (> 65.535) |
| Animação embutida (skin, morph) | nenhuma | nenhuma | qualquer uma (o movimento é do `motion.js`) |

## 3. Download e memória

| Item | Meta | Teto | Bloqueio |
|---|---|---|---|
| `.glb` das peças | ≤ 600 KB | {{LIMITE_GLB_KB}} KB | > 1.200 KB (limite do `tools/prep-classico.mjs`) |
| Primeiro acesso, pior caso (código + 2 sets pesados + Mármore) | ≤ 3 MB | 3,3 MB | > 4 MB |
| Texturas por set | 0 a 3 | 6 JPEG | > 6 ou > 512 px nas peças |
| Formato de textura | JPEG q85, normal e ARM 4:4:4 | PNG só para máscara pequena | KTX2, Basis, WebP sem fallback |
| Compressão de malha | `KHR_mesh_quantization` em normal e UV | | Draco, meshopt (o jogo não tem decoder) |
| `POSITION` | float | | quantizada (põe transform no nó) |
| Memória de GPU das texturas | ≤ 4 MB | 8,5 MB (Clássico: 6 × 512² com mipmaps) | > 12 MB |
| Kit de UI (`shared/kit-ui.md`): 12 miniaturas + vitrine + silhuetas | ≤ 60 KB | 120 KB | > 200 KB |
| Acabamento (rota D) | 0 bytes de geometria nova; texturas só se o material exigir, dentro das linhas acima | | baixar de novo a geometria do set base |

## 4. Shaders e compilação

Cada família de material vira um programa de shader e mais uma variante transparente (`fade`, usada na captura). `gold` e `red` só mudam o uniform emissivo. Compilar programa novo trava o JS no celular por centenas de ms até 1-2 s; por isso o pré-aquecimento (`view3d.prewarmAll`) existe e nada pode compilar durante a SALA (tick NFC de 250 ms).

| Item | Meta | Teto | Bloqueio |
|---|---|---|---|
| Famílias de material por set | 1 (brancas e pretas com as mesmas features) | 2 | > 2 |
| Tipo de material | `MeshStandardMaterial` | `MeshStandardMaterial` com `onBeforeCompile` pequeno (como o Mármore) | `MeshPhysicalMaterial` com transmission (passa extra), `ShaderMaterial`, `alphaTest`, `transparent` na base |
| `side` | `FrontSide` | | `DoubleSide` em sólido fechado |
| Tempo da unidade do set no pré-aquecimento (`warmLog`, bancada `dev/view-test.html`, botão PRÉ-AQUECER) | ≤ 250 ms no {{ANDROID_REFERENCIA}} (provisório) | 500 ms | > 1.000 ms |
| Construção síncrona de set procedural (`load()` da rota A) | ≤ 40 ms no {{ANDROID_REFERENCIA}} (provisório) | 80 ms | > 150 ms (aí a geração vai para `tools/` e o set vira `.glb`) |
| Acabamento que liga, desliga ou troca um mapa (cor, normal, rugosidade) do set base | | conta como família nova | ver "Famílias" |
| Trabalho na importação do módulo | zero | | qualquer geometria, textura ou material criado no `import` |

## 5. Draw calls

| Item | Meta | Bloqueio |
|---|---|---|
| Por peça | 1 | > 1 |
| Cena típica (32 peças + tabuleiro 2 + partículas 1 + disco 1 + destaques) | ≤ 45 | > 60 |

## 6. Forma (toque e leitura)

| Item | Regra |
|---|---|
| Diâmetro do pé | ≤ 0,76 casa (o `view3d` limita o raio de toque a 0,38) |
| Largura máxima em qualquer altura | ≤ 0,80 casa (nada invade a casa vizinha) |
| Altura do rei | 1,20 a 1,45 casas (o Clássico tem 1,35) |
| Ordem das alturas | peão < torre, cavalo, bispo < dama < rei |
| Peão | ≤ 0,70 × altura do rei |
| Rei vs dama | rei ≥ 1,05 × dama |

## 7. Movimento e som

| Item | Meta | Bloqueio |
|---|---|---|
| Lance | ≤ 600 ms | > 900 ms |
| Captura | ≤ 750 ms | > 1.000 ms |
| Xeque (tremor) | ≤ 700 ms (`peso` mede 640) | > 1.000 ms |
| Mate (tombo até a pose final) | ≤ 1.600 ms (`peso` mede 1.460) | > 2.200 ms |
| Pose de VS e reação (ainda não existem no jogo) | ≤ 1.200 ms, em laço só se o jogador tocar de novo | > 2.000 ms |
| Movimento reduzido | caminho próprio sem pulo, partícula ou tremor | ausente |
| Partículas por evento | ≤ 64 | > 120 (pool `FX_MAX` = 640) |
| Sons | 8 nomes, zzfx | faltando algum nome |
| Duração | `land` `turn` `ui` ≤ 0,3 s; `capture` `check` ≤ 0,6 s; `mate` ≤ 1,5 s | > 2 s |
| Som-assinatura (kit de UI) | ≤ 0,8 s | > 1,5 s |
| Samples (se `{{SAMPLES_PERMITIDOS}}`) | ≤ 150 KB por set, MP3 ou AAC | OGG (Safari antigo), > 300 KB |

## 8. Banda de luminância (sets mistos)

Luminância relativa (0 a 1) mediana dos pixels de peça, na captura padrão com a luz do jogo.

| Lado | Valor provisório | Calibrado |
|---|---|---|
| Brancas | ≥ 0,45 | (a calibrar: `calibracao-celular.md`, parte B) |
| Pretas | ≤ 0,12 | (a calibrar) |

Os provisórios vêm das cores do Brinquedo (creme ≈ 0,80, grafite ≈ 0,07) com folga. O Clássico tem textura e ainda não foi medido: se ele cair fora, a banda é que se ajusta, não o Clássico.

## 9. Calibrado no celular

Preenchido pelo `calibrar`. Até lá, os itens provisórios das seções 4 e 8 valem, marcados como "não calibrado" no laudo.

| Medida | Clássico | Brinquedo | Data e aparelho |
|---|---|---|---|
| Pré-aquecimento da unidade do set (ms, pior de 3) | (a calibrar) | (a calibrar) | |
| Construção síncrona (`load()`, ms) | não se aplica (download) | (a calibrar) | |
| Maior parada do tick na SALA, sem set novo (s) | (a calibrar: é a linha de base) | | |
| Luminância mediana, brancas / pretas | (a calibrar) | (a calibrar) | |

Regra para fechar os limites com os números medidos: **meta** = o pior dos dois sets atuais + 20%; **teto** = 2 × meta; **bloqueio** continua o da seção 4 a menos que a medida dos sets atuais já passe dele (aí o bloqueio sobe para a medida + 50% e o laudo registra). A folga do tick na SALA é fixa: nenhum set pode somar mais de 500 ms à maior parada da linha de base, porque o convite NFC expira em 3 s e o jogo reenvia a cada ~1 s (margem real de ~2 s).