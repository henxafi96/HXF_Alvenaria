-- Ajustes apontados pelo Security Advisor do Supabase na primeira aplicação (12/11/2026).
-- 1. A visão minhas_organizacoes recebeu os privilégios padrão do Supabase (inclusive para anon). Ela já filtra por
--    auth.uid() e não mostra nada a anônimos, mas fica só o select para usuários autenticados.
revoke all on public.minhas_organizacoes from anon, authenticated;
grant select on public.minhas_organizacoes to authenticated;

-- 2. assentos_ocupados(org) respondia a contagem de qualquer organização a quem soubesse o id: agora só para membros
--    (o administrador do SaaS e as funções SECURITY DEFINER continuam vendo, porque não passam pela checagem).
create or replace function public.assentos_ocupados(p_org uuid) returns int
language sql stable security definer set search_path = '' as $$
  select case when auth.uid() is null or public.e_membro(p_org) then
    (select count(*) from public.membros where org_id = p_org)::int
    + (select count(*) from public.convites where org_id = p_org and aceito_em is null and expira_em > now())::int
  end
$$;
