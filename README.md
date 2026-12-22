# Site de patrocínios da live: Daniel e Sabrina

Página onde o público escolhe o que vocês assistem ao vivo (filmes, séries, animes, desenhos, memes e outros tipos que vocês criarem) e paga por **PIX ou cartão**.

- **Ao abrir:** a agenda da semana (capa, título, foto e nome de quem patrocinou, dia e período) com o **pódio do mês** ao lado (cada patrocínio conta no mês do dia da live; metas, no mês do pagamento) (1º Lendário, 2º Campeão, 3º Mestre).
- **Metas coletivas** com barra de progresso, por exemplo Dragon Ball clássico, R$ 700.
- **Calendário** por semana, mês e ano. Só aparecem para patrocínio os dias e períodos que vocês liberaram.
- **Cadastro:** a pessoa entra com o Google uma vez e escolhe o nome e a foto.
- **Painel do dono** (`admin.html`): liberar e bloquear dias, mudar preços, imagens e tipos, criar metas, conferir e editar patrocínios, buscar capas no TMDB e lançar patrocínios recebidos por fora (incentive.gg, PIX direto).

Sem configurar nada, o site roda em **modo demonstração**: dados de exemplo ficam só no seu navegador e o pagamento é simulado.

---

## 1. Ver no seu PC

Precisa do [Node.js](https://nodejs.org) instalado (só para testar no PC; o site publicado não usa).

```powershell
cd C:\Users\danie\Music\site-patrocinios
node servir.js
```

Abra <http://localhost:8080>. O painel fica em <http://localhost:8080/admin.html>. Se a porta 8080 estiver ocupada, use outra: `$env:PORT=8473; node servir.js`.

---

## 2. O que cada serviço faz e quanto custa

| Serviço | Para quê | Custo |
|---|---|---|
| **GitHub Pages** | Publica as páginas do site | Grátis (o repositório precisa ser público no plano grátis) |
| **Supabase** | Banco de dados, fotos, login com Google e as duas funções de servidor do pagamento | Grátis até 500 MB de dados e 1 GB de imagens. **Atenção:** no plano grátis o projeto *pausa* depois de 7 dias sem nenhum acesso; é só entrar no painel do Supabase e clicar em "Restore". |
| **Mercado Pago** | Recebe PIX e cartão (Checkout Pro) | Sem mensalidade. Cobra uma taxa por venda (PIX costuma ficar perto de 1%; cartão varia com o prazo em que você quer receber). Confira os valores atuais na página de tarifas do Mercado Pago. Precisa de conta com CPF ou CNPJ. |
| **Google (login)** | Botão "Entrar com Google" | Grátis |
| **TMDB** | Buscar capas no painel do dono | Grátis para uso pessoal |

### O que é público e o que é secreto

- `js/config.js` tem só a **URL** do Supabase e a chave **anon public**. Essa chave é feita para ficar no navegador, e quem protege os dados são as regras (RLS) do arquivo `supabase/schema.sql`.
- O **Access Token do Mercado Pago**, a **assinatura secreta do webhook** e a **service_role key** do Supabase ficam **só** nos segredos das funções do Supabase. Nunca coloque essas chaves no código nem no GitHub.
- A **chave do TMDB** fica **só no seu navegador** (painel → aba Site). Ela não vai para o código nem para o banco. A busca de capas é usada só por vocês no painel, o que mantém o uso pessoal declarado no TMDB.

---

## 3. Configurar de verdade (passo a passo)

### 3.1 Supabase (banco, fotos e login)

1. Crie uma conta em <https://supabase.com> e um projeto novo. Escolha a região **South America (São Paulo)** e guarde a senha do banco.
2. No projeto, abra **SQL Editor → New query**, cole todo o conteúdo de `supabase/schema.sql` e clique em **Run**. Isso cria as tabelas, as regras de acesso, as pastas de imagens e os preços iniciais.
3. Em **Project Settings → API**, copie a **Project URL** e a chave **anon public** para `js/config.js`:
   ```js
   export const CONFIG = {
     supabaseUrl: 'https://SEU-PROJETO.supabase.co',
     supabaseAnonKey: 'eyJhbGciOi...',
   };
   ```

### 3.2 Login com Google

1. Entre em <https://console.cloud.google.com>, crie um projeto e abra **APIs e serviços → Tela de consentimento OAuth**. Escolha o tipo Externo, preencha o nome do app e o seu e-mail e publique.
2. Em **Credenciais → Criar credenciais → ID do cliente OAuth**, escolha o tipo **Aplicativo da Web**. Em "URIs de redirecionamento autorizados", coloque:
   `https://SEU-PROJETO.supabase.co/auth/v1/callback`
3. Copie o **ID do cliente** e a **chave secreta do cliente** e cole no Supabase, em **Authentication → Sign In / Providers → Google** (ative o provedor).
4. Ainda no Supabase, em **Authentication → URL Configuration**:
   - **Site URL:** o endereço do site publicado (ex.: `https://SEU-USUARIO.github.io/site-patrocinios/`)
   - **Redirect URLs:** `https://SEU-USUARIO.github.io/site-patrocinios/**` (com os `**`, para o painel também voltar logado) e `http://localhost:8080/**` para testar no PC.

### 3.3 Virar dono do painel

1. Abra o site, entre com a sua conta Google e acesse `admin.html`.
2. A página mostra um comando SQL com o seu código de usuário. Rode esse comando no **SQL Editor** do Supabase. Pronto: você é dono. Faça o mesmo com a conta da Sabrina se quiser que ela também acesse.

### 3.4 Mercado Pago (PIX e cartão)

1. Entre em <https://www.mercadopago.com.br/developers>, abra **Suas integrações → Criar aplicação** e crie uma aplicação **só para este site** (ex.: "Patrocínios da live"), com o produto **Checkout Pro**.
2. Em **Credenciais de produção**, copie o **Access Token** (começa com `APP_USR-`). Para testar antes, use as **credenciais de teste** e as contas de teste do próprio Mercado Pago.
3. Na mesma aplicação, abra **Webhooks → Configurar notificações**, coloque a URL
   `https://SEU-PROJETO.supabase.co/functions/v1/mp-webhook`, marque o evento **Pagamentos** e salve. Copie a **assinatura secreta** que aparece.

> **E o webhook do systeme.io?** Ele pode continuar como está. Este site manda o próprio endereço de aviso (`notification_url`) dentro de cada pagamento, então os avisos das vendas do site vão para o Supabase e os do systeme.io continuam indo para o systeme.io. Por isso é melhor criar uma **aplicação separada** para o site e **não** trocar a URL do webhook da aplicação que o systeme.io usa. O dinheiro cai na mesma conta Mercado Pago do mesmo jeito.

### 3.5 Publicar as funções de pagamento (no Supabase)

No PowerShell, dentro da pasta do site (o `npx` baixa a ferramenta do Supabase na hora):

```powershell
npx supabase login
npx supabase link --project-ref SEU-PROJETO
npx supabase secrets set MP_ACCESS_TOKEN=APP_USR-xxxx SITE_URL=https://SEU-USUARIO.github.io/site-patrocinios MP_WEBHOOK_SECRET=xxxx
npx supabase functions deploy criar-pagamento
npx supabase functions deploy mp-webhook --no-verify-jwt
npx supabase functions deploy admin-contas   # aba Contas do painel (só o dono usa)
npx supabase functions deploy buscar-catalogo --no-verify-jwt   # busca, classificação e conteúdo dos títulos (TMDB)
npx supabase functions deploy trocar-patrocinio   # troca de título ou tirar da agenda (o valor vira saldo)
```

- `SEU-PROJETO` é o código que aparece na URL do Supabase (`https://SEU-PROJETO.supabase.co`).
- `SITE_URL` é o endereço do site publicado, **sem** barra no final. É para lá que o Mercado Pago devolve a pessoa depois de pagar.
- O `--no-verify-jwt` no webhook é obrigatório, porque o Mercado Pago chama sem login. A função só marca um pagamento como pago depois de consultar esse pagamento direto na API do Mercado Pago.

### 3.6 Publicar no GitHub Pages

1. Crie um repositório no GitHub (ex.: `site-patrocinios`) e envie esta pasta:
   ```powershell
   git remote add origin https://github.com/SEU-USUARIO/site-patrocinios.git
   git push -u origin main
   ```
2. No GitHub, abra **Settings → Pages → Build and deployment**, escolha **Deploy from a branch**, depois **main** e **/ (root)**, e salve.
3. Em 1 ou 2 minutos o site aparece em `https://SEU-USUARIO.github.io/site-patrocinios/`.
4. Toda mudança no código depois disso é `git add`, `git commit` e `git push`, e o site se atualiza sozinho. Preços, imagens, dias e metas **não** precisam de commit: mude pelo painel.

---

## 4. Editar preços, imagens e dias (painel do dono)

Abra `https://.../admin.html` com a conta de dono.

- **Dias liberados:** toque em **M**, **T** ou **N** (manhã, tarde, noite) para liberar ou bloquear. Toque no número para o dia todo. Embaixo dá para liberar ou bloquear em massa por dia da semana no mês inteiro, por exemplo todas as noites de segunda a sexta.
- **Tipos e preços:** cada tipo (Filmes, Séries, Animes, Desenhos, Memes...) tem:
  - **Imagem** (ideal 1280×720), que é reduzida automaticamente ao enviar;
  - **Faixas de preço**, por exemplo para Filmes: "Até 2h" R$ 30, "De 2h a 2h30" R$ 35, "De 2h30 a 3h" R$ 40, "3h ou mais" R$ 45;
  - **"Pessoa escolhe a quantidade"** para cobrar por episódio (Anime R$ 5 × episódios, Série R$ 15 ou R$ 20 × episódios), com um máximo por sessão;
  - **"Novo tipo"** para criar outros, e **"Aparece no site"** para esconder sem apagar.
- **Classificação:** o que pode ser pedido. Vale para pedidos novos e trocas; o que já foi pago não muda (só aparece um aviso em **Patrocínios**).
  - **Classificação indicativa** (Livre, 6, 10, 12, 14, 16, 18): cada uma permitida ou proibida. Vem só com 18 proibida. Usa a do Brasil no TMDB; sem ela, aproxima pela dos EUA: G/TV-G/TV-Y = Livre, TV-Y7 = 6, PG/TV-PG = 10, PG-13 = 12, TV-14 = 14, R/TV-MA = 16, NC-17 = 18.
  - **Nudez e sexo:** barra títulos 16+ (ou sem classificação) marcados no TMDB com nudez ou sexo. Até 14 anos passa, porque a marca aparece até em comédia romântica. Sexo explícito é barrado sempre.
  - **Terror muito pesado:** só o gênero terror, 16+ (ou sem classificação), com uma marca extrema (ex.: `torture porn`) ou duas de grupos diferentes (gore, tortura, mutilação, canibalismo, violência extrema, massacre). Em título 18, uma basta.
  - **Vídeo fora do catálogo:** vale para qualquer tipo, também os que você criar (Memes, Vídeos…). Título digitado não tem dados para conferir, então vem bloqueado: só entra título da lista. Se desligar, o pedido entra com o aviso "não conferido" em **Patrocínios**. Nas metas a pessoa não escolhe título.
  - **Exceções** por título (sempre permitir ou sempre proibir) valem mais que tudo.
  - Quem decide é o servidor (`supabase/functions/_shared/conteudo.js`), com os dados, o nome e a capa do TMDB. Se o TMDB não responder, o pedido não é aceito e nada é cobrado. Precisa do SQL `migracao-2026-12-classificacao.sql`; sem ele o filtro fica desligado.
- **Metas:** título, descrição, imagem, valor da meta e valor mínimo por apoio. A barra enche sozinha com os pagamentos aprovados.
- **Patrocínios:** veja todos (pagos, aguardando, conflito), troque a capa (busca no TMDB, envio de imagem), corrija o título e lance patrocínios recebidos por fora. Esses contam no pódio e nas metas.
- **Site:** nome, descrição, foto do canal, link da Twitch, se o pódio mostra os valores e a **chave do TMDB** (guardada só no navegador).

Os preços dos tipos que já vêm prontos seguem o que foi combinado. **Desenhos** (R$ 5 por episódio) e **Memes** (R$ 10 por bloco de 30 min) são exemplos: ajuste no painel.

---

## 5. Como funciona um patrocínio

1. A pessoa escolhe um dia liberado, depois um período livre (Manhã, Tarde ou Noite), o tipo, a opção de preço, a quantidade e o título.
   Cada período liberado recebe **um** patrocínio. O dono define, por período, o máximo de episódios (aba Dias liberados; em massa numa semana, no mês ou no ano todo).
   Nas **Séries** e nos **Doramas**, a duração do episódio também limita: mais de 25 min, no máximo 2 por período; mais de 1h, 1 (vale o menor entre isso e o máximo do painel; sem duração no catálogo, 2).
   A duração é a dos **episódios escolhidos** (temporada, episódio inicial e quantidade), lida da temporada no TMDB: o mais longo define a faixa de preço e o limite, e a soma vira a duração do patrocínio. Episódio sem tempo usa a mediana da temporada e, se faltar, a da série; o último episódio da série nunca serve de referência. A conta fica em `js/duracao.js`, idêntica a `supabase/functions/_shared/duracao.js`: mudou uma, copie para a outra e publique `buscar-catalogo`, `criar-pagamento` e `trocar-patrocinio`.
   Desenhos custam o preço normal por episódio (R$ 5,00), qualquer que seja a duração.
2. Entra com o Google na primeira vez e escolhe nome e foto.
3. A função `criar-pagamento` **recalcula o preço no servidor** (o valor que vem do navegador é ignorado), confere se o horário está livre, **reserva o horário** por alguns minutos (30 por padrão) e manda a pessoa para o Mercado Pago.
4. Quando o pagamento é aprovado, o Mercado Pago avisa a função `mp-webhook`, que confirma o patrocínio. Ele aparece na agenda, no pódio e na barra da meta.
5. Se o pagamento não terminar, a reserva expira e o horário volta a ficar livre.
6. Se, por azar, duas pessoas pagarem o mesmo horário, o segundo pagamento fica como **Conflito** no painel. Combine outro dia com a pessoa ou devolva o dinheiro pelo Mercado Pago.

---

## 6. Arquivos

```
index.html            página pública
admin.html            painel do dono
css/style.css         visual (cores no topo do arquivo)
css/admin.css         visual do painel
js/config.js          URL e chave pública do Supabase (vazio = modo demonstração)
js/app.js             página pública: agenda, pódio, metas, calendário, patrocínio
js/admin.js           painel do dono
js/api.js             escolhe Supabase ou demonstração
js/backend-*.js       acesso aos dados (Supabase / demonstração)
js/util.js            funções de apoio
img/                  imagens padrão (troque pelo painel)
supabase/schema.sql   banco de dados e regras de acesso
supabase/functions/   funções de pagamento (Mercado Pago)
servir.js             servidor para testar no PC
```

Dica: com o site já configurado, abra `index.html?demo` para ver de novo o modo demonstração sem mexer nos dados reais.
