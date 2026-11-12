-- HXF Alvenaria — base do SaaS (etapa 3), Supabase/Postgres.
-- Decisões do dono (decisoes-de-produto.md, itens 4 e 12/11/2026):
--   · licença por assento: organização com N usuários, convites, remoção, uma sessão ativa por conta;
--   · projetos pertencem à organização, não ao usuário;
--   · cobrança fica para o beta: assentos, período de teste e validade da licença são definidos pelo administrador do
--     SaaS (painel do Supabase / service_role), nunca pelo cliente.
-- Toda escrita de projeto passa por funções (SECURITY DEFINER) que conferem papel, licença, sessão e concorrência;
-- as tabelas só aceitam leitura direta, filtrada por RLS.

-- ───────────────────────────── tabelas ─────────────────────────────

create table public.perfis (
  id uuid primary key references auth.users (id) on delete cascade,
  nome text not null default '' check (length(nome) <= 120),
  email text not null default '',
  criado_em timestamptz not null default now()
);

create table public.organizacoes (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 120),
  assentos int not null default 1 check (assentos >= 1),
  teste_ate timestamptz not null default now() + interval '14 days',
  licenca_ate timestamptz,
  criada_em timestamptz not null default now(),
  criada_por uuid references auth.users (id) on delete set null
);

create table public.membros (
  org_id uuid not null references public.organizacoes (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  papel text not null check (papel in ('dono', 'admin', 'membro')),
  desde timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index membros_user on public.membros (user_id);

create table public.convites (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizacoes (id) on delete cascade,
  email text not null check (email = lower(trim(email)) and email like '%_@_%'),
  papel text not null default 'membro' check (papel in ('admin', 'membro')),
  token uuid not null unique default gen_random_uuid(),
  criado_por uuid references auth.users (id) on delete set null,
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null default now() + interval '7 days',
  aceito_em timestamptz
);
create unique index convites_pendente on public.convites (org_id, email) where aceito_em is null;

create table public.projetos (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizacoes (id) on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 200),
  dados jsonb not null,
  schema_version int not null,
  calc_version text not null,
  versao int not null default 1,
  criado_em timestamptz not null default now(),
  criado_por uuid references auth.users (id) on delete set null,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid references auth.users (id) on delete set null,
  excluido_em timestamptz
);
create index projetos_org on public.projetos (org_id) where excluido_em is null;

-- histórico: uma linha por gravação (a versão atual também fica aqui)
create table public.projeto_versoes (
  projeto_id uuid not null references public.projetos (id) on delete cascade,
  versao int not null,
  dados jsonb not null,
  schema_version int not null,
  calc_version text not null,
  mensagem text not null default '',
  criado_em timestamptz not null default now(),
  criado_por uuid references auth.users (id) on delete set null,
  primary key (projeto_id, versao)
);

-- uma sessão ativa por conta: entrar num dispositivo encerra a sessão do outro
create table public.sessoes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  sessao_id uuid not null,
  dispositivo text not null default '',
  iniciada_em timestamptz not null default now(),
  visto_em timestamptz not null default now()
);

-- registro de uso e de erros (lido só pelo administrador do SaaS)
create table public.eventos (
  id bigint generated always as identity primary key,
  org_id uuid references public.organizacoes (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  tipo text not null check (tipo in ('uso', 'erro')),
  nome text not null check (length(nome) <= 120),
  detalhe jsonb not null default '{}'::jsonb check (pg_column_size(detalhe) <= 16384),
  em timestamptz not null default now()
);
create index eventos_em on public.eventos (em);

-- ───────────────────────────── auxiliares ─────────────────────────────
-- SECURITY DEFINER para que as políticas consultem membros sem recursão de RLS

create function public.papel_em(p_org uuid) returns text
language sql stable security definer set search_path = '' as $$
  select papel from public.membros where org_id = p_org and user_id = auth.uid()
$$;

create function public.e_membro(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.membros where org_id = p_org and user_id = auth.uid())
$$;

create function public.e_gestor(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.papel_em(p_org) in ('dono', 'admin'), false)
$$;

create function public.licenca_ativa(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select now() < coalesce(licenca_ate, teste_ate) from public.organizacoes where id = p_org), false)
$$;

create function public.exigir_usuario() returns uuid
language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'nao_autenticado' using errcode = '28000'; end if;
  return auth.uid();
end $$;

create function public.exigir_sessao(p_sessao uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.sessoes where user_id = auth.uid() and sessao_id = p_sessao) then
    raise exception 'sessao_encerrada' using errcode = 'P0001', hint = 'A conta entrou em outro dispositivo.';
  end if;
  update public.sessoes set visto_em = now() where user_id = auth.uid();
end $$;

create function public.exigir_licenca(p_org uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.licenca_ativa(p_org) then
    raise exception 'licenca_expirada' using errcode = 'P0001', hint = 'Período de teste ou licença vencidos: leitura liberada, gravação bloqueada.';
  end if;
end $$;

-- assentos ocupados = membros + convites pendentes e válidos
create function public.assentos_ocupados(p_org uuid) returns int
language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.membros where org_id = p_org)::int
       + (select count(*) from public.convites where org_id = p_org and aceito_em is null and expira_em > now())::int
$$;

-- perfil com o e-mail do login (auth.users não é legível pelo cliente; os colegas veem nome e e-mail por aqui)
create function public.garantir_perfil() returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.perfis (id, email) values (auth.uid(), lower(coalesce(auth.jwt() ->> 'email', '')))
  on conflict (id) do update set email = excluded.email;
end $$;

-- ───────────────────────────── operações ─────────────────────────────

create function public.assumir_sessao(p_sessao uuid, p_dispositivo text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := public.exigir_usuario();
begin
  insert into public.sessoes (user_id, sessao_id, dispositivo) values (u, p_sessao, left(coalesce(p_dispositivo, ''), 200))
  on conflict (user_id) do update set sessao_id = excluded.sessao_id, dispositivo = excluded.dispositivo,
    iniciada_em = now(), visto_em = now();
  perform public.garantir_perfil();
end $$;

create function public.criar_organizacao(p_nome text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := public.exigir_usuario(); o uuid;
begin
  insert into public.organizacoes (nome, criada_por) values (trim(p_nome), u) returning id into o;
  insert into public.membros (org_id, user_id, papel) values (o, u, 'dono');
  perform public.garantir_perfil();
  return o;
end $$;

create function public.convidar(p_org uuid, p_email text, p_papel text default 'membro') returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := public.exigir_usuario(); t uuid;
begin
  if not public.e_gestor(p_org) then raise exception 'sem_permissao' using errcode = '42501'; end if;
  perform public.exigir_licenca(p_org);
  if p_papel not in ('admin', 'membro') then raise exception 'papel_invalido' using errcode = '22023'; end if;
  if exists (select 1 from public.membros m join auth.users a on a.id = m.user_id where m.org_id = p_org and lower(a.email) = lower(p_email)) then
    raise exception 'ja_membro' using errcode = 'P0001';
  end if;
  p_email := lower(trim(p_email));
  delete from public.convites where org_id = p_org and email = p_email and aceito_em is null;
  if public.assentos_ocupados(p_org) >= (select assentos from public.organizacoes where id = p_org) then
    raise exception 'sem_assentos' using errcode = 'P0001', hint = 'Todos os assentos da organização estão ocupados.';
  end if;
  insert into public.convites (org_id, email, papel, criado_por) values (p_org, p_email, p_papel, u) returning token into t;
  return t;
end $$;

create function public.aceitar_convite(p_token uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := public.exigir_usuario(); c public.convites;
begin
  select * into c from public.convites where token = p_token for update;
  if c.id is null or c.aceito_em is not null or c.expira_em <= now() then raise exception 'convite_invalido' using errcode = 'P0001'; end if;
  if c.email <> lower(coalesce(auth.jwt() ->> 'email', '')) then raise exception 'convite_de_outro_email' using errcode = '42501'; end if;
  -- o próprio convite já ocupa um assento: aceitar só troca convite por membro
  insert into public.membros (org_id, user_id, papel) values (c.org_id, u, c.papel) on conflict do nothing;
  update public.convites set aceito_em = now() where id = c.id;
  perform public.garantir_perfil();
  return c.org_id;
end $$;

create function public.cancelar_convite(p_convite uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare o uuid;
begin
  perform public.exigir_usuario();
  select org_id into o from public.convites where id = p_convite and aceito_em is null;
  if o is null then return; end if;
  if not public.e_gestor(o) then raise exception 'sem_permissao' using errcode = '42501'; end if;
  delete from public.convites where id = p_convite;
end $$;

create function public.remover_membro(p_org uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := public.exigir_usuario(); alvo text;
begin
  select papel into alvo from public.membros where org_id = p_org and user_id = p_user;
  if alvo is null then return; end if;
  -- sair da organização é sempre permitido; remover outra pessoa exige ser gestor, e só o dono remove admin/dono
  if p_user <> u and not public.e_gestor(p_org) then raise exception 'sem_permissao' using errcode = '42501'; end if;
  if p_user <> u and alvo in ('dono', 'admin') and public.papel_em(p_org) <> 'dono' then raise exception 'sem_permissao' using errcode = '42501'; end if;
  if alvo = 'dono' and (select count(*) from public.membros where org_id = p_org and papel = 'dono') = 1 then
    raise exception 'ultimo_dono' using errcode = 'P0001', hint = 'Passe a organização a outro dono antes.';
  end if;
  delete from public.membros where org_id = p_org and user_id = p_user;
end $$;

create function public.mudar_papel(p_org uuid, p_user uuid, p_papel text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.exigir_usuario();
  if public.papel_em(p_org) is distinct from 'dono' then raise exception 'sem_permissao' using errcode = '42501'; end if;
  if p_papel not in ('dono', 'admin', 'membro') then raise exception 'papel_invalido' using errcode = '22023'; end if;
  if p_papel <> 'dono' and (select papel from public.membros where org_id = p_org and user_id = p_user) = 'dono'
     and (select count(*) from public.membros where org_id = p_org and papel = 'dono') = 1 then
    raise exception 'ultimo_dono' using errcode = 'P0001';
  end if;
  update public.membros set papel = p_papel where org_id = p_org and user_id = p_user;
end $$;

create function public.criar_projeto(p_org uuid, p_sessao uuid, p_nome text, p_dados jsonb, p_schema int, p_calc text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := public.exigir_usuario(); p uuid;
begin
  if not public.e_membro(p_org) then raise exception 'sem_permissao' using errcode = '42501'; end if;
  perform public.exigir_sessao(p_sessao);
  perform public.exigir_licenca(p_org);
  insert into public.projetos (org_id, nome, dados, schema_version, calc_version, criado_por, atualizado_por)
    values (p_org, trim(p_nome), p_dados, p_schema, p_calc, u, u) returning id into p;
  insert into public.projeto_versoes (projeto_id, versao, dados, schema_version, calc_version, mensagem, criado_por)
    values (p, 1, p_dados, p_schema, p_calc, 'criado', u);
  return p;
end $$;

-- gravação com concorrência otimista: falha com 'conflito' se outra pessoa gravou depois de p_base
create function public.salvar_projeto(p_projeto uuid, p_sessao uuid, p_base int, p_dados jsonb, p_schema int, p_calc text,
  p_nome text default null, p_mensagem text default '') returns int
language plpgsql security definer set search_path = '' as $$
declare u uuid := public.exigir_usuario(); pr public.projetos; nova int;
begin
  select * into pr from public.projetos where id = p_projeto and excluido_em is null for update;
  if pr.id is null or not public.e_membro(pr.org_id) then raise exception 'projeto_inexistente' using errcode = 'P0002'; end if;
  perform public.exigir_sessao(p_sessao);
  perform public.exigir_licenca(pr.org_id);
  if pr.versao <> p_base then
    raise exception 'conflito' using errcode = '40001', detail = pr.versao::text, hint = 'Outra pessoa gravou o projeto depois da sua cópia.';
  end if;
  nova := pr.versao + 1;
  update public.projetos set dados = p_dados, schema_version = p_schema, calc_version = p_calc, versao = nova,
    nome = coalesce(nullif(trim(p_nome), ''), nome), atualizado_em = now(), atualizado_por = u where id = p_projeto;
  insert into public.projeto_versoes (projeto_id, versao, dados, schema_version, calc_version, mensagem, criado_por)
    values (p_projeto, nova, p_dados, p_schema, p_calc, left(coalesce(p_mensagem, ''), 500), u);
  return nova;
end $$;

-- volta uma versão antiga como nova versão (o histórico não é reescrito)
create function public.restaurar_versao(p_projeto uuid, p_sessao uuid, p_versao int) returns int
language plpgsql security definer set search_path = '' as $$
declare pr public.projetos; v public.projeto_versoes;
begin
  perform public.exigir_usuario();
  select * into pr from public.projetos where id = p_projeto and excluido_em is null;
  if pr.id is null or not public.e_membro(pr.org_id) then raise exception 'projeto_inexistente' using errcode = 'P0002'; end if;
  select * into v from public.projeto_versoes where projeto_id = p_projeto and versao = p_versao;
  if v.projeto_id is null then raise exception 'versao_inexistente' using errcode = 'P0002'; end if;
  return public.salvar_projeto(p_projeto, p_sessao, pr.versao, v.dados, v.schema_version, v.calc_version, null,
    'restaurada a versão ' || p_versao);
end $$;

create function public.excluir_projeto(p_projeto uuid, p_sessao uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare pr public.projetos;
begin
  perform public.exigir_usuario();
  select * into pr from public.projetos where id = p_projeto and excluido_em is null;
  if pr.id is null or not public.e_membro(pr.org_id) then raise exception 'projeto_inexistente' using errcode = 'P0002'; end if;
  if not public.e_gestor(pr.org_id) and pr.criado_por is distinct from auth.uid() then raise exception 'sem_permissao' using errcode = '42501'; end if;
  perform public.exigir_sessao(p_sessao);
  update public.projetos set excluido_em = now(), atualizado_por = auth.uid() where id = p_projeto;
end $$;

create function public.registrar_evento(p_org uuid, p_tipo text, p_nome text, p_detalhe jsonb default '{}'::jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.exigir_usuario();
  insert into public.eventos (org_id, user_id, tipo, nome, detalhe)
    values (case when p_org is not null and public.e_membro(p_org) then p_org end, auth.uid(), p_tipo, left(p_nome, 120), coalesce(p_detalhe, '{}'::jsonb));
end $$;

-- resumo para a tela: organizações do usuário com papel, assentos e licença
create view public.minhas_organizacoes with (security_invoker = true) as
  select o.id, o.nome, m.papel, o.assentos, public.assentos_ocupados(o.id) as ocupados, o.teste_ate, o.licenca_ate,
    public.licenca_ativa(o.id) as ativa
  from public.organizacoes o join public.membros m on m.org_id = o.id and m.user_id = auth.uid();

-- ───────────────────────────── acesso (RLS) ─────────────────────────────

alter table public.perfis enable row level security;
alter table public.organizacoes enable row level security;
alter table public.membros enable row level security;
alter table public.convites enable row level security;
alter table public.projetos enable row level security;
alter table public.projeto_versoes enable row level security;
alter table public.sessoes enable row level security;
alter table public.eventos enable row level security;

-- leitura
create policy perfis_ler on public.perfis for select to authenticated
  using (id = auth.uid() or exists (select 1 from public.membros a join public.membros b on a.org_id = b.org_id
    where a.user_id = auth.uid() and b.user_id = perfis.id));
create policy perfis_editar on public.perfis for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy org_ler on public.organizacoes for select to authenticated using (public.e_membro(id));
create policy org_renomear on public.organizacoes for update to authenticated using (public.e_gestor(id)) with check (public.e_gestor(id));
create policy membros_ler on public.membros for select to authenticated using (public.e_membro(org_id));
create policy convites_ler on public.convites for select to authenticated
  using (public.e_gestor(org_id) or lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));
create policy projetos_ler on public.projetos for select to authenticated using (excluido_em is null and public.e_membro(org_id));
create policy versoes_ler on public.projeto_versoes for select to authenticated
  using (exists (select 1 from public.projetos p where p.id = projeto_id and p.excluido_em is null and public.e_membro(p.org_id)));
create policy sessoes_ler on public.sessoes for select to authenticated using (user_id = auth.uid());
-- eventos: sem política de leitura (só service_role)

-- privilégios: leitura nas tabelas, escrita só pelas funções; da organização o cliente muda apenas o nome
revoke all on public.perfis, public.organizacoes, public.membros, public.convites, public.projetos,
  public.projeto_versoes, public.sessoes, public.eventos from anon, authenticated;
grant select on public.perfis, public.organizacoes, public.membros, public.convites, public.projetos,
  public.projeto_versoes, public.sessoes, public.minhas_organizacoes to authenticated;
grant update (nome) on public.perfis, public.organizacoes to authenticated;
-- o e-mail do perfil só muda pelo login (garantir_perfil)

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.assumir_sessao(uuid, text), public.criar_organizacao(text), public.convidar(uuid, text, text),
  public.aceitar_convite(uuid), public.cancelar_convite(uuid), public.remover_membro(uuid, uuid), public.mudar_papel(uuid, uuid, text),
  public.criar_projeto(uuid, uuid, text, jsonb, int, text),
  public.salvar_projeto(uuid, uuid, int, jsonb, int, text, text, text), public.restaurar_versao(uuid, uuid, int),
  public.excluir_projeto(uuid, uuid), public.registrar_evento(uuid, text, text, jsonb),
  public.licenca_ativa(uuid), public.e_membro(uuid), public.e_gestor(uuid), public.papel_em(uuid),
  public.assentos_ocupados(uuid) to authenticated;
