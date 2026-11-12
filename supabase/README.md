# Banco do SaaS (Supabase)

Esquema da etapa 3: organizações, membros, convites, projetos com histórico de versões, sessão única por conta e registro de uso e de erros. As regras de acesso ficam no próprio banco, com RLS e funções `SECURITY DEFINER`, e não na interface.

## Como o acesso funciona
- **Leitura:** o usuário autenticado lê as linhas da sua organização. Cada tabela tem uma política de RLS para isso. O nome e o e-mail dos colegas vêm de `perfis`, porque `auth.users` não é legível pelo cliente; o e-mail do perfil é copiado do login.
- **Escrita:** toda gravação passa pelas funções abaixo. As tabelas não aceitam `insert`, `update` nem `delete` direto do cliente. A única exceção é o nome do perfil e o nome da organização.

| Função | Quem pode | O que confere |
|---|---|---|
| `assumir_sessao(sessao, dispositivo)` | qualquer usuário | grava a sessão atual; a anterior deixa de gravar (`sessao_encerrada`) |
| `criar_organizacao(nome)` | qualquer usuário | cria a organização com quem a criou como dono, 1 assento e 14 dias de teste |
| `convidar(org, email, papel)` | dono ou admin | licença ativa; assentos livres (membros + convites pendentes); validade de 7 dias |
| `aceitar_convite(token)` | o e-mail convidado | convite válido e do mesmo e-mail do login |
| `cancelar_convite(id)` | dono ou admin | libera o assento do convite pendente |
| `remover_membro(org, user)` / `mudar_papel(...)` | gestor / dono | não deixa a organização sem dono |
| `criar_projeto(...)` / `salvar_projeto(...)` | membro | sessão, licença e versão-base (`conflito` se outra pessoa gravou antes) |
| `restaurar_versao(projeto, sessao, n)` | membro | grava a versão n como uma versão nova, sem reescrever o histórico |
| `excluir_projeto(projeto, sessao)` | quem criou o projeto, ou um gestor | exclusão lógica (`excluido_em`) |
| `registrar_evento(org, tipo, nome, detalhe)` | qualquer usuário | grava `uso` ou `erro`; só o administrador do SaaS lê |

- **Licença vencida:** o período de teste ou a licença vencidos deixam o projeto só para leitura, sem gravação.
- **Administrador do SaaS:** assentos, `teste_ate` e `licenca_ate` só mudam pelo painel do Supabase (`service_role`). A cobrança fica para o beta (decisão do dono de 12/11/2026).

## Criar o projeto no Supabase
1. Em supabase.com, crie um projeto na região São Paulo (`sa-east-1`), por causa da LGPD e da latência.
2. Aplique a migração:
   - pela CLI: `supabase link --project-ref <ref>` e depois `supabase db push`;
   - ou pelo painel: cole `migrations/20261112000000_base.sql` em **SQL Editor** e execute.
3. Em **Authentication → Providers**, deixe o e-mail ativo, com confirmação. Em **URL Configuration**, cadastre o endereço do site.
4. Copie a **Project URL** e a **anon key** (Settings → API). A interface vai lê-las de `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`. A `service_role key` nunca vai para o navegador.

## Testes
`supabase/test/acesso.test.ts` aplica as migrações num Postgres em processo (PGlite). Esse Postgres tem os papéis e as funções `auth.*` do Supabase, os mesmos privilégios padrão e nenhum Docker.

Os testes conferem, com usuários de teste, cada regra acima:
- assentos;
- convite de outro e-mail;
- escrita direta bloqueada;
- conflito de versão;
- sessão única;
- licença vencida;
- organização alheia;
- eventos.

Eles fazem parte do `npm test`.

## Produção (12/11/2026)
- **Supabase:** projeto `HXF_Alvenaria` (ref `puefmsgwcqcimrkaieyt`, região `us-east-1`, plano gratuito). O dono decidiu manter nos EUA por enquanto; dá para migrar para São Paulo antes do lançamento.
- **Migrações aplicadas pelo conector do Supabase:** `base` e `ajustes_advisor`.
- **Site:** https://alvenaria.henxafi.com, na hospedagem Hostinger. É estático, montado com `VITE_SUPABASE_URL=https://puefmsgwcqcimrkaieyt.supabase.co` e a chave publicável (`sb_publishable_…`, pública por definição).
  - O `.htaccess` (em `packages/web/public`) força HTTPS, define o cache e usa o `index.html` como página inicial.
  - O destino está em `.hostinger/site.json`.
- **Publicação automática:**
  - O workflow `publicar.yml` monta o site a cada merge no `main` e grava o resultado na branch `site`, que contém só os arquivos publicados.
  - A Hostinger publica a branch `site` por Git, com auto-deploy. Para isso, o GitHub precisa estar conectado uma vez no hPanel (Sites → Gerenciar → Avançado → Git).
