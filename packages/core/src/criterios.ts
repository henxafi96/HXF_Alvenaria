/**
 * Mudanças de critério aprovadas pelo revisor, aplicadas a projetos gravados com esquema anterior. Fica fora de
 * `motor/migrate` de propósito: o motor continua comparável, entrada por entrada, com a cópia congelada 0.11.0.
 *
 * - Esquema < 3: `calc.cob` (cobrimento + Ø/2 da alvenaria armada) 4 → 5 cm (11/11/2026). O 4 era o padrão antigo,
 *   gravado em todos os arquivos; com a barra sobre espaçador, o centro fica a cerca de 5 cm da face da canaleta.
 *   Valores diferentes de 4 foram escolhidos pelo usuário e ficam como estão.
 *
 * Grava `meta.schema` = SCHEMA_VERSION, para a troca não se repetir (o usuário pode voltar a 4 nas premissas).
 * Devolve as mensagens do que mudou.
 */
import {SCHEMA_VERSION} from './versao';

export function atualizarCriterios(S: {calc?: {cob?: unknown; [k: string]: unknown}; meta?: {schema?: unknown; [k: string]: unknown}}): string[] {
  const esquema = Number(S.meta?.schema) || 0, msgs: string[] = [];
  if (esquema < 3 && S.calc && S.calc.cob === 4) {
    S.calc.cob = 5;
    msgs.push('Cobrimento + Ø/2 da alvenaria armada passou de 4 para 5 cm (critério do revisor de 11/11/2026).');
  }
  if (esquema < SCHEMA_VERSION) S.meta = {...(S.meta ?? {}), schema: SCHEMA_VERSION};
  return msgs;
}
