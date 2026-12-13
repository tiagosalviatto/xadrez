# Política de licenças

Fonte única. O jogo é publicado num repositório público (GitHub Pages): o `.glb` fica baixável por qualquer pessoa. Por isso a pergunta não é só "posso usar no jogo", é "posso redistribuir o arquivo".

## Aceitas

Licenças aceitas nesta fábrica: {{LICENCAS_ACEITAS}}.

| Licença | Pode entrar? | O que exige |
|---|---|---|
| CC0 1.0 | Sim | Nada. Creditamos por cortesia. |
| CC BY 4.0 | Sim, se aceito no setup | Nome do autor, link da fonte, link da licença e "modificado" em `assets/[slug]/CREDITS.txt`, `CREDITS.md` e `creditos.html` |
| Gerado por IA em plano pago com propriedade do usuário | Só se `{{ROTA_C_PERMITIDA}}` | Guardar print dos termos e da fatura do mês junto do registro de licença do set |
| Meshy plano grátis | Só se CC BY aceito | Crédito "Model created with Meshy" + CC BY 4.0 |

## Recusadas

| Licença ou situação | Por quê |
|---|---|
| CC BY-NC, CC BY-SA, CC BY-ND | NC impede uso comercial futuro; SA obriga o `.glb` preparado a sair com a mesma licença (possível, mas recusado por simplicidade); ND proíbe distribuir a versão preparada |
| Sketchfab "Standard" e "Editorial" | Editorial proíbe uso comercial; Standard é licença de uso, e o `.glb` fica baixável por qualquer um no Pages (redistribuição não confirmada: recusar até ler o texto completo) |
| Modelo com a etiqueta NoAI usado como entrada de IA | Viola a vontade explícita do autor |
| Tripo plano grátis | Os termos dizem que a Tripo retém os direitos das saídas de usuários grátis |
| Hunyuan3D (licença comunitária Tencent) | Não vale na União Europeia, Reino Unido e Coreia do Sul; o site é acessível de lá. Só com parecer explícito do Tiago |
| Qualquer coisa sem licença escrita na página de origem | "Grátis para baixar" não é licença |
| Imagem de referência de terceiros usada como entrada de IA (image-to-3D) | O resultado pode ser obra derivada; usar só imagens próprias, CC0 ou geradas por nós |

## Registro obrigatório (por set)

`assets/[slug]/CREDITS.txt` no formato do `assets/classico/CREDITS.txt`: título, autor, fonte (URL), licença (URL), data do download, md5 dos arquivos crus, lista do que foi modificado e por qual script.

## Revisão

Termos de serviço de geradores de IA mudam com frequência e as fontes secundárias se contradizem. Antes de cada uso da rota C: ler os termos atuais na página oficial, salvar a data e o trecho relevante no registro de licença do set.
