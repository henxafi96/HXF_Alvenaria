import type {PGlite} from '@electric-sql/pglite';
export interface Usuario { id: string; email: string; }
export interface Banco {
  db: PGlite;
  criarUsuario(email: string): Promise<Usuario>;
  /** executa como o usuário (papel authenticated, com o JWT dele); null = anônimo */
  como<T = any>(u: Usuario | null, sql: string, params?: unknown[]): Promise<T[]>;
  /** executa como administrador do SaaS (service_role) */
  admin<T = any>(sql: string, params?: unknown[]): Promise<T[]>;
}
export function bancoSupabase(): Promise<Banco>;
