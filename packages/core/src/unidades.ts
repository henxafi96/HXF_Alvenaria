/**
 * Convenção única de unidades do @hxf/core.
 *
 * Toda função pública recebe e devolve valores nestas unidades; conversões ficam
 * dentro das funções, nunca nos chamadores.
 *
 * | grandeza                  | unidade |
 * |---------------------------|---------|
 * | coordenadas, dimensões    | cm      |
 * | vãos de cálculo           | m       |
 * | forças                    | kN      |
 * | cargas distribuídas       | kN/m (linear), kN/m² (superficial) |
 * | momentos                  | kN·m    |
 * | tensões e resistências    | MPa     |
 * | áreas de aço              | cm²     |
 * | diâmetros de barras       | mm      |
 * | aberturas de fissura, flechas e recalques | mm |
 */
export type Cm = number;
export type M = number;
export type KN = number;
export type KNm = number;
export type MPa = number;
export type Cm2 = number;
export type Mm = number;

/** MPa → kN/cm² */
export const mpaParaKNcm2 = (v: MPa): number => v / 10;
/** kN·m → kN·cm */
export const kNmParaKNcm = (v: KNm): number => v * 100;
/** formata número no padrão brasileiro (vírgula decimal, até 2 casas) */
export const fmt = (n: number, casas = 2): string => String(Math.round(n * 10 ** casas) / 10 ** casas).replace('.', ',');
