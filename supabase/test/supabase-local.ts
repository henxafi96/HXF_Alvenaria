/**
 * Postgres em processo (PGlite) com o mínimo do Supabase que a migração usa: papéis anon/authenticated/service_role,
 * auth.users, auth.uid() e auth.jwt() lidos de request.jwt.claims, como no PostgREST. Serve para testar as regras de
 * acesso (RLS) e as funções sem Docker nem conta no Supabase.
 */
import {PGlite} from '@electric-sql/pglite';
import {readFileSync, readdirSync} from 'node:fs';

const STUB = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
grant usage on schema public to anon, authenticated, service_role;
create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create table auth.users (id uuid primary key default gen_random_uuid(), email text unique);
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
grant execute on function auth.jwt(), auth.uid() to anon, authenticated, service_role;
-- como no Supabase: privilégios padrão dão tudo a todos nas tabelas e funções novas (a migração precisa revogar)
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`;

export interface Usuario { id: string; email: string; }
export interface Banco {
  db: PGlite;
  criarUsuario(email: string): Promise<Usuario>;
  /** executa como o usuário (papel authenticated, com o JWT dele); null = anônimo */
  como<T = any>(u: Usuario | null, sql: string, params?: unknown[]): Promise<T[]>;
  /** executa como administrador do SaaS (service_role) */
  admin<T = any>(sql: string, params?: unknown[]): Promise<T[]>;
}

export async function bancoSupabase(): Promise<Banco> {
  const db = new PGlite();
  await db.exec(STUB);
  const dir = new URL('../migrations/', import.meta.url);
  for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) await db.exec(readFileSync(new URL(f, dir), 'utf8'));
  const rodar = async <T>(papel: string, claims: object, sql: string, params: unknown[] = []): Promise<T[]> => {
    await db.exec('reset role');
    await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify(claims)]);
    await db.exec(`set role ${papel}`);
    try { return (await db.query<T>(sql, params)).rows; } finally { await db.exec('reset role'); }
  };
  return {
    db,
    async criarUsuario(email) { const r = await db.query<Usuario>('insert into auth.users (email) values ($1) returning id, email', [email]); return r.rows[0]!; },
    como: (u, sql, params) => rodar(u ? 'authenticated' : 'anon', u ? {sub: u.id, email: u.email, role: 'authenticated'} : {role: 'anon'}, sql, params),
    admin: (sql, params) => rodar('service_role', {role: 'service_role'}, sql, params)
  };
}
