# O que só você pode fazer (F0)

São tarefas que dependem das suas contas e dos seus celulares. Os blocos 1, 2 e 3 podem ser feitos **agora, em qualquer ordem**, enquanto o código da F0 é escrito. O bloco 4 fica para quando eu avisar que publiquei.

---

## 1. Supabase: projeto novo (≈10 min)

1. Entre em https://supabase.com/dashboard com a mesma conta do axis-invaders.
2. **New project**:
   - Organization: a mesma do axis.
   - Name: `xadrez`.
   - Database password: gere uma e guarde no seu gerenciador de senhas. **Não me mande** (o jogo não usa).
   - Region: **South America (São Paulo)**.
   - Plan: **Free**.
3. Se aparecer limite de projetos gratuitos: o Free permite **2 projetos ativos** por conta. O axis é um. Se já houver um terceiro ativo, pause algum que você não usa.
4. Espere o projeto ficar verde (1–2 min).
5. **Project Settings → API Keys**. Me mande:
   - a **Project URL** (`https://xxxx.supabase.co`, aparece também em *Project Settings → Data API*);
   - a chave **`anon`**, na aba **Legacy API keys**, começando com `eyJ...`.
   - Se essa aba não existir, me mande a **Publishable key** (`sb_publishable_...`). Pode ser que eu precise ajustar uma linha do código nesse caso.
   - Essas duas são **públicas por natureza** e vão no código do jogo, como no axis.
   - **Nunca** me mande a `service_role` / `secret`.
6. **Project Settings → Realtime**: confira que o acesso a canais públicos está permitido. A opção *Allow public access* deve estar ligada, ou *private channels only* desligada. O jogo usa canal público, como o axis.
7. **SQL Editor → New query**: cole o conteúdo de `supabase/schema.sql` (esse arquivo sai da F0, eu aviso) e clique em **Run**. Isso cria a tabelinha que evita que o projeto durma depois de 7 dias sem uso.

## 2. GitHub: repositório e Pages (≈5 min)

1. Em https://github.com/new:
   - Owner: `tiagosalviatto`.
   - Repository name: **`xadrez`**.
   - **Public**: o Pages gratuito exige repositório público.
   - **Não** marque README, .gitignore nem licença: o repositório tem que nascer vazio.
2. Me avise que criou. Eu faço o primeiro commit e o push daqui, com a mesma credencial que já publica o axis neste PC.
3. **Depois do primeiro push:** *Settings → Pages → Build and deployment*:
   - Source: **Deploy from a branch**.
   - Branch: **main**, pasta **/ (root)**.
   - **Save**.
   - Em 1–2 min aparece o link `https://tiagosalviatto.github.io/xadrez/`.
4. *Settings → Secrets and variables → Actions → New repository secret*, duas vezes (servem para o keep-alive do Supabase):
   - `SUPABASE_URL` = a Project URL;
   - `SUPABASE_ANON_KEY` = a chave anon/publishable.
5. *Actions*: se o GitHub perguntar se quer habilitar workflows, habilite.

## 3. Celulares de teste (≈5 min)

Me mande:

- **Android anfitrião:** modelo, versão do Android e versão do *Android System WebView* (Ajustes → Apps → Android System WebView). NFC ligado.
- **iPhone convidado:** modelo e versão do iOS. NFC só funciona do XS em diante.
- **Tem um 2º Android** para testar Android como convidado por NFC? Isso nunca foi testado no axis.

No Android, deixe o Chrome com permissão de *Instalar apps desconhecidos* (Ajustes → Apps → Chrome → Instalar apps desconhecidos). É assim que o APK é instalado.

## 4. Quando eu avisar que publiquei: rodar os testes da F0

Esta parte é para depois. O roteiro detalhado vai estar em `docs/TESTE-F0.md` e `spikes/3d/CHECKLIST.md`. Em resumo:

**Nada aqui usa adb, cabo USB nem permissão de administrador no PC.** O APK é compilado sem adb. Os logs do NFC aparecem no próprio celular, no painel de diagnóstico do jogo (toque 5x na versão).

**Instalar o app.** Escolha um caminho:
- **Pelo site** (depois do push): no Chrome do Android, abra `https://tiagosalviatto.github.io/xadrez/android/apk/xadrez.apk`, toque em *Baixar mesmo assim* e instale.
- **Pelo OneDrive** (antes do site existir): a pasta do projeto já está no seu OneDrive. No app do OneDrive do Android, abra `Projetos Locais - Tiago/Xadrez/android/apk/xadrez.apk`, toque em *Baixar* e abra o arquivo baixado. Se pedir, permita *Instalar apps desconhecidos* para o app que abriu o arquivo (OneDrive ou Arquivos).

O app convive com o app do axis.

**Teste de conexão:**
1. No app: **JOGAR COM ALGUÉM** → nome.
2. Encoste o iPhone costas com costas.
3. Confira que o convite abre e que os dois chegam em **CONECTADO**.
4. Toque em **VIBRAR**.

**Teste do convite com a tela parada:** deixe a tela SALA aberta **2 minutos sem tocar** e só então encoste o iPhone. É o teste que pega o defeito do convite NFC herdado do axis.

**Teste de ligação:** com os dois conectados, ligue para o Android, atenda por 30 s, desligue e volte ao app. Copie o log do painel de diagnóstico: toque 5x na versão, depois em COPIAR LOG.

**Teste 3D:** em `…/xadrez/spikes/3d/`, no Android **dentro do app** e no **Safari do iPhone**:
1. Anote o fps.
2. Teste se dá para acertar as casas com o dedo.
3. Diga se os modos MISTO, com sets diferentes, são legíveis.
4. Ative o **EFEITO 3D** e veja o giroscópio.

**Set Brinquedo:** abra `…/xadrez/spikes/brinquedo/` e diga se as peças, principalmente o cavalo, ficaram reconhecíveis e bonitas.

Me mande as anotações e os logs. Com eles eu decido o que segue e o que muda antes da F1.
