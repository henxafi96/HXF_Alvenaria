/** Versão do esquema do arquivo de projeto e das rotinas de cálculo (gravadas no projeto e nos memoriais). */
/** 3: calc.cob 4 → 5 cm em arquivos de esquema anterior (criterios.ts, decisão do revisor de 11/11/2026) */
export const SCHEMA_VERSION = 3;
/**
 * 0.12.0: radier pelo método rígido com barras no quadro de ferros (PR #22, mudança aprovada em 11/11/2026).
 * 0.13.0: verga acima de 2 fiadas vai a concreto com altura de 1 em 1 fiada (PR #28) e cobrimento + Ø/2 da
 * alvenaria armada 4 → 5 cm (PR #30), decisões do revisor de 11/11/2026.
 * 0.14.0: barra mínima Ø8 na alvenaria armada — vergas, contravergas e vento fora do plano (PR #32, revisor 11/11/2026).
 * 0.15.0: bloco J comercial (29/19, 31/19, 19/9) escolhido pela espessura da laje; J 19/9 numa fiada a mais no lugar
 * da fiada de compensação de 9 cm nas paredes de borda (decisão do dono de 12/11/2026).
 *   Na mesma versão: catálogo comercial conferido com um segundo catálogo — 14×34 de altura cheia (canto L em todas as
 *   fiadas da família 39) e compensador 14×5.
 * 0.16.0: modulação a partir dos cantos e encontros (apontamento do dono de 12/11/2026): peça de canto (14×34) no canto
 *   em que a parede passa e ajuste de comprimento no meio do trecho, não encostado em quina ou encontro.
 * 0.17.0: o graute de preenchimento (vão sem peça que encaixe, ex.: linha 19 fora do módulo) também vai para o meio do
 *   trecho que encosta em canto ou encontro; antes só podia ficar nas pontas, ou seja, na quina (apontamento do dono).
 * 0.18.0: linha 19 pelo catálogo comercial, família 19×39×19 (dono, 12/11/2026): contrafiamentos L (19×39), T (19×59)
 *   e compensador (19×24), pastilhas 4, 6,5 e 9, bloco J (27/19, 29/19, 31/19, 19/11, 19/9, 19/7) e compensação de altura
 *   11, 9 ou 7 escolhida pela sobra do respaldo.
 * 0.19.0: platibanda (dono, 12/11/2026): parede que passa da laje principal tem altura efetiva até a laje e a platibanda
 *   verificada como balanço de topo livre (h_ef = 2·h_p, vento w·h_p²/2); antes valia a altura total. A confirmar pelo revisor.
 * 0.20.0: laje em L, T… lançada em partes (dono, 12/11/2026): a borda sem apoio coberta por outra laje do mesmo nível é
 *   ligação contínua (engaste), não borda livre; na laje armada numa direção a ligação tem de ficar paralela às nervuras.
 */
export const CALC_VERSION = '0.20.0';
/** Escopo comercial atual: edificações de até 3 pavimentos (repetições incluídas). */
export const LIMITE_PAVIMENTOS = 3;

/**
 * Licença e responsabilidade técnica (decisão do dono de 22/11/2026). Texto único, usado no memorial, na tela de
 * entregáveis e no README.
 */
export const LICENCA = 'GPL-3.0-or-later';
export const AVISO_RESPONSABILIDADE =
  'O HXF Alvenaria é software livre (GNU GPL v3 ou posterior), fornecido sem nenhuma garantia. Os resultados são '
  + 'apoio ao projeto: a conferência dos dados e dos resultados e a responsabilidade técnica pelo projeto são do '
  + 'usuário, profissional legalmente habilitado.';
