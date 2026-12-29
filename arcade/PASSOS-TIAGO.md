# Passos do Tiago (manhã de 29/12)

Jogo: **https://tiagosalviatto.github.io/xadrez/arcade/** (o rodapé do início mostra **v0.3**; se mostrar outra, feche e abra de novo).

## 1. Ligar o placar no Supabase (2 min, só você consegue)

Sem isto o jogo funciona, mas as vitórias ficam só no aparelho de cada um. Quando ligar, as partidas que ficaram na fila sobem sozinhas.

1. Abra https://supabase.com/dashboard/project/jhhmjpgkovmlginxxtlw/sql/new
2. Cole tudo de [`supabase/arcade.sql`](https://github.com/tiagosalviatto/xadrez/blob/main/supabase/arcade.sql) (botão *Copy raw file*) e clique em **Run**.
3. Deve aparecer *Success. No rows returned*. Se der erro, me mande a mensagem.

Este SQL foi revisado linha a linha, mas **nunca rodou**: aqui não há Postgres.

## 2. Instalar o app no Poco (3 min)

1. No Chrome do Poco: https://tiagosalviatto.github.io/xadrez/arcade/apk/inflados.apk → **Baixar mesmo assim** → abrir → **Instalar**. Convive com o app do xadrez.
2. Abra, crie a sala, toque em **Convidar**: aparece o desenho dos celulares se encostando.
3. Encoste costas com costas no iPhone e toque no aviso.

| Conferir | Esperado |
|---|---|
| Convite por NFC no iPhone | abre direto a sala |
| Topo da tela | placar abaixo da câmera, sem faixa preta. Se surgir uma faixa azul, me avise: é o plano B |
| Botão voltar | fecha a folha aberta; na partida pede um segundo toque; na sala, sai |
| Som | toca depois do primeiro toque |
| Sair do app e voltar | a sala continua |

O app nunca rodou num celular: só compilou, foi assinado e passou nos testes de código.

## 3. Jogar os sete jogos

Vale jogar cada um pelo menos com 2, e o que der com 3 ou 4. O que só uma pessoa consegue dizer:

| Jogo | Dúvida minha |
|---|---|
| Trombada | já validado por você na 0.1 |
| Cobrinhas | a velocidade está boa? A virada responde na hora? |
| Tinta | dá para sentir quem está ganhando sem olhar o placar? |
| Martelada | fácil ou difícil demais nos últimos 10 segundos? |
| Sinuca | a força do puxão está natural? A partida dura o certo (alvo: 2 a 3 min)? |
| Arco e flecha | a mira treme demais? O vento é justo? |
| Corrida | a hora de soltar na curva fica clara? Saiu muito da pista? |

**Sons:** são sintetizados por mim e ninguém ouviu ainda. Diga quais soam artificiais.

## 4. Medir

No início, toque na versão (rodapé) → **Começar** → **Copiar resultado**. Faça no Poco e no iPhone e cole na conversa. Os jogos novos são mais pesados que a Trombada.

## 5. Decisões suas

- **Nome.** "Inflados" é provisório e está na logo, no ícone e no app. Se mudar, faço a logo de novo.
- **plinkfx.** Se quiser os sons por ele, me diga como instalar. Troco só os arquivos.
- **Letra e marca.** A Titan One é a fonte que você citou como a do Fall Guys. Entre amigos, sem problema. Antes de publicar em loja, vale trocar.

## O que decidi sozinho

- O início dá 8 segundos para ler a instrução; se todos tocarem em **Pronto**, começa em 3.
- Com 3 ou 4 na sala, dois aceites abrem 5 segundos para os outros. Em dupla é imediato.
- Quem perde a conexão tem 8 segundos para voltar antes de a partida acabar por falta de gente.
- A resolução cai sozinha se o celular não acompanhar.
- O placar é entre amigos: sem login, alguém na sala conseguiria mandar um resultado falso.
