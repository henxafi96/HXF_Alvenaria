/**
 * Conexão com o Supabase. Sem `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` o programa roda só no navegador, como
 * antes (modo local): nada aqui é carregado.
 */
import {createClient, type SupabaseClient, type User} from '@supabase/supabase-js';
import {CALC_VERSION, SCHEMA_VERSION} from '@hxf/core';
import {Nuvem, traduzirErro, type Backend} from './api';

const URL_SUPA = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const CHAVE_SUPA = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
import {nuvemConfigurada} from './config';

let cliente: SupabaseClient | null = null;
export function supabase(): SupabaseClient {
  if (!nuvemConfigurada) throw new Error('nuvem não configurada');
  return (cliente ??= createClient(URL_SUPA!, CHAVE_SUPA!, {auth: {persistSession: true, autoRefreshToken: true, detectSessionInUrl: true}}));
}

export function backendSupabase(c: SupabaseClient): Backend {
  return {
    async rpc(fn, args) { const {data, error} = await c.rpc(fn, args); if (error) throw traduzirErro(error); return data as any; },
    async ler(tabela, colunas, filtros = {}, ordem) {
      let q: any = c.from(tabela).select(colunas);
      for (const [k, v] of Object.entries(filtros)) q = v === null ? q.is(k, null) : q.eq(k, v);
      if (ordem) q = q.order(ordem.col, {ascending: ordem.asc});
      const {data, error} = await q;
      if (error) throw traduzirErro(error);
      return data ?? [];
    }
  };
}

/** sessão deste navegador: a mesma em todas as abas; trocada a cada login */
const CHAVE_SESSAO = 'hxf-nuvem-sessao';
export function sessaoLocal(nova = false): string {
  try {
    let s = nova ? null : localStorage.getItem(CHAVE_SESSAO);
    if (!s) { s = crypto.randomUUID(); localStorage.setItem(CHAVE_SESSAO, s); }
    return s;
  } catch { return crypto.randomUUID(); }
}

export function nuvemDoUsuario(nova = false): Nuvem {
  return new Nuvem(backendSupabase(supabase()), {schema: SCHEMA_VERSION, calc: CALC_VERSION}, sessaoLocal(nova));
}

export const dispositivo = (): string => {
  const ua = navigator.userAgent;
  const so = /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'macOS' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Linux/.test(ua) ? 'Linux' : 'outro';
  const nav = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'navegador';
  return `${nav} · ${so}`;
};

export type {User};
