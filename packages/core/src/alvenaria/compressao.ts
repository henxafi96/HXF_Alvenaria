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
/**
 * Esbeltez máxima λ = h_ef/t_ef (NBR 16868-1:2020; Bastos, Tabela 20): 24 na alvenaria não armada e 30 na armada.
 * Na casa térrea com bloco de 9 cm, 30 (γm = 3,0; manual, item 3.1). Decisão do revisor (23/11/2026): o limite de
 * 30 vale para o trecho detalhado com armadura vertical de cálculo (flexão fora do plano, tração no plano ou balanço
 * da platibanda); graute sem barra e armadura só horizontal não tornam o trecho armado para a esbeltez.
 */
export function esbeltezMaxima(o: {terrea9?: boolean; armada?: boolean}): number {
  return o.terrea9 || o.armada ? 30 : 24;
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

/**
 * Altura efetiva de parede (NBR 16868-1:2020, 9.4.1):
 * a) sem travamento lateral transversal: h_e = α_v·h (α_v = 1,0 com as duas extremidades superior e inferior travadas,
 *    2,0 com uma extremidade livre);
 * b) com travamento lateral transversal: h_e = min(α_v·h; 0,7·√(α_v·h·α_h·ℓ)), α_v e α_h = 1,0 (as duas extremidades
 *    travadas) ou 2,5 (uma só), ℓ = largura do painel.
 * As paredes de travamento precisam de comprimento (descontada a espessura da parede travada) ≥ h/5 e ≥ t, e de
 * travamento em cima e embaixo (verificado por quem chama).
 */
export function alturaEfetiva(h: Cm, o: {alfaV: number; alfaH?: number | null; l?: Cm | null}): Cm {
  const a = o.alfaV * h;
  if (!o.alfaH || !o.l || o.l <= 0) return a;
  return Math.min(a, 0.7 * Math.sqrt(o.alfaV * h * o.alfaH * o.l));
}

/** comprimento mínimo da parede de travamento (9.4.1): h/5, e pelo menos a espessura da parede travada */
export const comprimentoMinimoTravamento = (h: Cm, t: Cm): Cm => Math.max(h / 5, t);
