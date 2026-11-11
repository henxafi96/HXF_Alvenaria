/**
 * Compressão simples em paredes (NBR 16868-1:2020): f_k = 0,7·f_pk (blocos), R = 1 − (λ/40)³,
 * γf·N_k ≤ f_k/γm · R · A.
 */
import type {Cm, KN, M, MPa} from '../unidades';

/** Redutor de esbeltez R = 1 − (h_ef / (40·t_ef))³. */
export const redutorEsbeltez = (hef: Cm, tef: Cm): number => 1 - Math.pow(hef / (40 * tef), 3);

export interface ParametrosParede {
  /** altura efetiva */ hef: Cm; /** espessura efetiva */ tef: Cm;
  /** casa térrea com bloco de 9 cm: γm = 3,0 e λ ≤ 30 (manual, item 3.1) */ terrea9?: boolean;
}
/** γm e esbeltez máxima da parede não armada. */
export function coeficientesParede(p: ParametrosParede): {gamaM: number; lambdaMax: number} {
  return p.terrea9 ? {gamaM: 3.0, lambdaMax: 30} : {gamaM: 2.0, lambdaMax: 24};
}
/** Carga característica máxima por metro de parede (kN/m) para um f_pk, com γf = 1,4. */
export function cargaMaximaPorMetro(fpk: MPa, p: ParametrosParede): KN {
  const {gamaM} = coeficientesParede(p), R = redutorEsbeltez(p.hef, p.tef);
  return 0.7 * fpk * R * (p.tef / 100) * 1000 / (1.4 * gamaM);
}
/** f_pk necessário para uma tensão de cálculo σ_d (MPa) na área bruta. */
export function prismaNecessario(sigmaD: MPa, p: ParametrosParede): MPa {
  const {gamaM} = coeficientesParede(p);
  return sigmaD * gamaM / (0.7 * redutorEsbeltez(p.hef, p.tef));
}
export type {M};
