/** a nuvem só existe quando o projeto do Supabase foi configurado no build (sem isso: modo local, como antes) */
export const nuvemConfigurada = !!(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY);
