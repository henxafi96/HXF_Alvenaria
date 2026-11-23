/**
 * Forças concentradas em alvenaria (NBR 16868-1:2020, 11.2.4 e Figura 6; Bastos, Alvenaria Estrutural, UNESP, 2021,
 * item 10.3).
 *
 * σ_d ≤ 1,2·k·f_pk/γm, com:
 * - σ_d = tensão de contato de projeto somada à tensão já aplicada à parede antes da carga concentrada;
 * - k = √(A2/A1) ≤ 2,0 em alvenaria maciça ou grauteada, quando a tensão de contato da carga concentrada é pelo menos
 *   80 % de σ_d; nos demais casos, k = 1,0;
 * - A1 = área de contato; A2 = maior área de mesma forma e centro de A1 até a extremidade da seção (Figura 6: medida
 *   no plano abaixo do apoio, com espraiamento a 45°).
 * Contato com dimensão menor que 50 mm ou t/3: tensão limitada a f_d.
 *
 * Unidades (unidades.ts): forças em kN, dimensões em cm, tensões em MPa.
 */
import type {Cm, KN, MPa} from '../unidades';

export interface EntradaConcentrada {
  /** reação de cálculo do apoio */ Rd: KN;
  /** comprimento do apoio ao longo da parede (largura da viga) */ b: Cm;
  /** espessura da parede (o apoio ocupa a espessura toda) */ t: Cm;
  /** tensão de cálculo já aplicada à parede no ponto, antes da carga concentrada */ sigma0: MPa;
  /** resistência do prisma da região do apoio (cheio, no coxim grauteado) */ fpk: MPa;
  gamaM: number;
  /** região do apoio grauteada (coxim) ou maciça */ grauteado: boolean;
  /**
   * quanto A2 pode crescer de cada lado ao longo da parede (cm): o menor entre o espraiamento a 45° na altura do coxim,
   * a região grauteada e a distância até a ponta da parede ou uma abertura
   */ extensao: Cm;
  /** f_d da alvenaria (MPa), para o contato com dimensão menor que 50 mm ou t/3 */ fd?: MPa;
}
export interface ResultadoConcentrada {
  /** tensão de contato só da carga concentrada */ sc: MPa;
  /** σ_d = sc + σ0 */ sd: MPa;
  A1: number; A2: number; k: number; lim: MPa; ok: boolean;
}

export function verificarCargaConcentrada(e: EntradaConcentrada): ResultadoConcentrada {
  const A1 = e.b * e.t, sc = e.Rd / A1 * 10, sd = sc + Math.max(0, e.sigma0);
  const A2 = (e.b + 2 * Math.max(0, e.extensao)) * e.t;
  const k = e.grauteado && sc >= 0.8 * sd - 1e-12 ? Math.min(Math.sqrt(A2 / A1), 2.0) : 1.0;
  const pequeno = e.b < Math.max(5, e.t / 3) - 1e-9;
  const lim = pequeno && e.fd != null ? e.fd : 1.2 * k * e.fpk / e.gamaM;
  return {sc, sd, A1, A2, k, lim, ok: sd <= lim + 1e-9};
}
