/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** Project URL do Supabase (Settings → API); sem ela o programa roda no modo local */
  readonly VITE_SUPABASE_URL?: string;
  /** anon key do Supabase (pública; as regras de acesso ficam no banco) */
  readonly VITE_SUPABASE_ANON_KEY?: string;
}
