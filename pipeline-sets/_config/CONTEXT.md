# Configuração da fábrica

Regras fixas que todo set obedece. Configuradas no `setup` e no `calibrar`; não mudam por run. Nenhum parâmetro visual de set mora aqui (esses ficam no formulário do estágio 01).

| Arquivo | Contém | Quem carrega |
|---|---|---|
| `orcamento-tecnico.md` | Limites de triângulos, bytes, texturas, shaders, draw calls, forma, movimento, som e kit de UI; seção 9 com o calibrado | 01 (seções 6 e 8), 03, 04, 05, 06, 07, 08 |
| `convencoes-geometria.md` | Unidades, pivô, nomes de nós, orientação do cavalo, tabuleiro | 03, 04, 08 |
| `politica-licencas.md` | Licenças aceitas e recusadas, registro obrigatório | 01, 03, 05 (texturas), 07 (samples), 09 |
| `dispositivos-referencia.md` | Aparelhos, câmera do jogo, capturas padrão | 05, 08 |
| `calibracao-celular.md` | Roteiro do `calibrar`: medir os sets atuais no celular e fechar os limites | gatilho `calibrar`; 08 lê o resultado na seção 9 do orçamento |

Carregar só a seção que o Inputs do estágio pede.
