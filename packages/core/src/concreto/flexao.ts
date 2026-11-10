/**
 * Flexão simples no ELU (NBR 6118, 17.2), diagrama retangular simplificado (λ = 0,8, α_c = 0,85),
 * domínios 2 e 3 com ductilidade x/d ≤ 0,45 (f_ck ≤ 50 MPa).
 */
import type {Cm, Cm2, KNm} from '../unidades';
import {fmt} from '../unidades';
import type {MateriaisConcreto} from '../norma/nbr6118';

export interface ResultadoFlexao { ok: boolean; /** linha neutra */ x?: Cm; xd?: number; /** armadura tracionada */ As?: Cm2; motivo?: string; mesa?: boolean; }

/** Seção retangular b × d submetida a M_d (kN·m). */
export function flexaoRetangular(Md: KNm, b: Cm, d: Cm, m: MateriaisConcreto): ResultadoFlexao {
  const MdKNcm = Md * 100, fcd = m.fcd / 10, fyd = m.fyd / 10; // kN/cm²
  const arg = 1 - MdKNcm / (0.425 * b * d * d * fcd);
  if (arg < 0) return {ok: false, motivo: 'momento acima da capacidade da seção (aumentar altura)'};
  const x = 1.25 * d * (1 - Math.sqrt(arg)), xd = x / d, As = MdKNcm / (fyd * (d - 0.4 * x));
  const ok = xd <= 0.45 + 1e-9;
  return ok ? {ok, x, xd, As} : {ok, x, xd, As, motivo: `x/d = ${fmt(xd)} > 0,45 (aumentar altura)`};
}

/** Seção T: mesa b_f × h_f e alma b_w. Se a linha neutra fica na mesa, comporta-se como retangular b_f. */
export function flexaoT(Md: KNm, bf: Cm, bw: Cm, hf: Cm, d: Cm, m: MateriaisConcreto): ResultadoFlexao {
  const r = flexaoRetangular(Md, bf, d, m);
  if (r.ok && r.x !== undefined && 0.8 * r.x <= hf) return {...r, mesa: true};
  const fcd = m.fcd / 10, fyd = m.fyd / 10;
  const Mf = 0.85 * fcd * (bf - bw) * hf * (d - hf / 2), As1 = Mf / (fyd * (d - hf / 2)); // kN·cm, cm²
  const r2 = flexaoRetangular(Md - Mf / 100, bw, d, m);
  return {...r2, As: As1 + (r2.As ?? 0), mesa: false};
}

/** Inércia no estádio II puro (seção retangular com armadura simples). */
export function inerciaFissurada(b: Cm, d: Cm, As: Cm2, alphaE: number): {x: Cm; I: number} {
  const A = alphaE * As, x = (-A + Math.sqrt(A * A + 2 * b * A * d)) / b;
  return {x, I: b * x ** 3 / 3 + A * (d - x) ** 2};
}
/** Inércia equivalente de Branson (17.3.2.1.1). Momentos em qualquer unidade, desde que iguais. */
export function inerciaBranson(Ma: number, Mr: number, Ic: number, III: number): number {
  if (Ma <= Mr) return Ic;
  const r = (Mr / Ma) ** 3;
  return Math.min(Ic, r * Ic + (1 - r) * III);
}
