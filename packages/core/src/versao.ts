/** Versão do esquema do arquivo de projeto e das rotinas de cálculo (gravadas no projeto e nos memoriais). */
/** 3: calc.cob 4 → 5 cm em arquivos de esquema anterior (criterios.ts, decisão do revisor de 11/11/2026) */
export const SCHEMA_VERSION = 3;
/**
 * 0.12.0: radier pelo método rígido com barras no quadro de ferros (PR #22, mudança aprovada em 11/11/2026).
 * 0.13.0: verga acima de 2 fiadas vai a concreto com altura de 1 em 1 fiada (PR #28) e cobrimento + Ø/2 da
 * alvenaria armada 4 → 5 cm (PR #30), decisões do revisor de 11/11/2026.
 * 0.14.0: barra mínima Ø8 na alvenaria armada — vergas, contravergas e vento fora do plano (PR #32, revisor 11/11/2026).
 */
export const CALC_VERSION = '0.14.0';
/** Escopo comercial atual: edificações de até 3 pavimentos (repetições incluídas). */
export const LIMITE_PAVIMENTOS = 3;
