/**
 * Flexocompressão em paredes de alvenaria (NBR 16868-1:2020, 11.5; Bastos, Alvenaria Estrutural, UNESP, 2021, 10.6).
 *
 * - não armada (11.5.2): N_d/(A·R) + M_d/(W·K) ≤ f_d, com K = 1,5 (não grauteado) ou 2,0 (totalmente grauteado,
 *   flexão fora do plano); quando a extremidade não é travada por flange, K é multiplicado por R;
 * - armada (11.5.3), modo simplificado: força de tração igual à integral das tensões de tração da distribuição linear
 *   (σ = N/A ± M/W) e tensão no aço limitada a 0,5·f_yd;
 * - elementos esbeltos (11.5.4): com λ > 16, soma-se o momento de 2ª ordem M_2d = N_d·h_e²/(3600·t);
 * - armadura mínima de parede armada (12.2): 0,10 % da seção na região tracionada, dispensada quando M_Rd ≥ 1,4·M_Sd
 *   (aqui, A_s ≥ 1,4·A_s,nec, com M_Rd proporcional a A_s).
 *
 * Unidades (unidades.ts): dimensões em cm, forças em kN, momentos em kN·cm, tensões em MPa, áreas em cm².
 */
import type {Cm, Cm2, KN, MPa} from '../unidades';

/** fator K da compressão na flexão (11.5.2) */
export function fatorK(o: {foraDoPlano: boolean; grauteado: boolean; travadaPorFlange: boolean; R: number}): number {
  const K = o.foraDoPlano && o.grauteado ? 2.0 : 1.5;
  return o.travadaPorFlange ? K : K * o.R;
}

/** momento de 2ª ordem (kN·cm) para λ > 16 (11.5.4): N_d·h_e²/(3600·t); zero com λ ≤ 16 */
export function momentoSegundaOrdem(Nd: KN, he: Cm, t: Cm): number {
  return he / t > 16 + 1e-9 ? Nd * he * he / (3600 * t) : 0;
}

export interface ResultadoTracao {
  /** tensões nas bordas, positivas: tração e compressão (MPa) */ sigT: MPa; sigC: MPa;
  /** profundidade da zona tracionada */ xt: Cm;
  /** força de tração (integral das tensões de tração) */ T: KN;
  /** armadura com f_s = 0,5·f_yd */ As: Cm2;
}
/**
 * Armadura de tração da seção b × h sob N (compressão, kN, positivo) e M (kN·cm), pelo modo simplificado do 11.5.3:
 * T = ½·σ_t·x_t·b e A_s = T/(0,5·f_yd). Sem tração (σ_t ≤ 0), A_s = 0.
 */
export function armaduraTracaoFlexao(N: KN, M: number, b: Cm, h: Cm, fyd: MPa = 500 / 1.15): ResultadoTracao {
  const A = b * h, W = b * h * h / 6;
  const sigT = (M / W - N / A) * 10, sigC = (M / W + N / A) * 10;   // kN/cm² → MPa
  if (sigT <= 0) return {sigT, sigC, xt: 0, T: 0, As: 0};
  const xt = h * sigT / (sigT + sigC), T = 0.5 * sigT / 10 * xt * b;
  return {sigT, sigC, xt, T, As: T / (0.5 * fyd / 10)};
}

/**
 * Armadura a dispor em parede armada (12.2): max(A_s,nec, min(0,10 %·A_seção, 1,4·A_s,nec)). A mínima de 0,10 % só
 * não governa quando 1,4 vez a necessária já é menor que ela (M_Rd ≥ 1,4·M_Sd).
 */
export function armaduraParedeArmada(AsNec: Cm2, areaSecao: Cm2): Cm2 {
  if (AsNec <= 0) return 0;
  return Math.max(AsNec, Math.min(0.001 * areaSecao, 1.4 * AsNec));
}

/** aba (flange) de um painel de contraventamento: posição do eixo da parede transversal ao longo da alma, espessura e balanço total (cm) */
export interface Aba { x: Cm; t: Cm; b: Cm; }
/** balanço efetivo de aba de cada lado da alma: o disponível na parede transversal, até 6·t (NBR 16868-1, 10.1.3) */
export const balancoAba = (disponivel: Cm, tAba: Cm): Cm => Math.max(0, Math.min(disponivel, 6 * tAba));

/**
 * Seção de um painel de contraventamento com abas (NBR 16868-1, 10.1.3 e 11.3.4): alma t × (b − a) ao longo do eixo
 * da parede, e cada aba como retângulo t_aba (ao longo da alma) × balanço (perpendicular), centrado em x. Devolve a
 * inércia em relação ao centroide (cm⁴), o centroide (cm, no eixo da alma), a área (cm²) e o menor módulo resistente
 * das fibras extremas (cm³), para a flexão no plano da alma.
 */
export function secaoComAbas(a: Cm, b: Cm, t: Cm, abas: Aba[]): {I: number; xg: Cm; A: Cm2; W: number} {
  const Lw = b - a, Aw = t * Lw, xw = (a + b) / 2;
  const partes = [{A: Aw, x: xw, I0: t * Lw ** 3 / 12, x0: a, x1: b}, ...abas.filter(ab => ab.b > 0).map(ab => ({A: ab.t * ab.b, x: ab.x, I0: ab.b * ab.t ** 3 / 12, x0: ab.x - ab.t / 2, x1: ab.x + ab.t / 2}))];
  const A = partes.reduce((s, p) => s + p.A, 0), xg = partes.reduce((s, p) => s + p.A * p.x, 0) / A;
  const I = partes.reduce((s, p) => s + p.I0 + p.A * (p.x - xg) ** 2, 0);
  const xmin = Math.min(...partes.map(p => p.x0)), xmax = Math.max(...partes.map(p => p.x1));
  return {I, xg, A, W: I / Math.max(xg - xmin, xmax - xg)};
}
