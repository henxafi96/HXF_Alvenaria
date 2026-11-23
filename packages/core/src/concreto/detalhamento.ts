/**
 * Ancoragem (9.4.2), emendas por traspasse (9.5.2) e fissuração (17.3.3.2) — NBR 6118:2026.
 */
import type {Cm, Cm2, KNm, MPa, Mm} from '../unidades';
import type {MateriaisConcreto} from '../norma/nbr6118';

/** Comprimento de ancoragem básico ℓ_b = φ/4 · f_yd/f_bd ≥ 25φ, barras nervuradas (η1 = 2,25; NBR 6118:2026, 9.4.2.4). Em cm, arredondado para cima. */
export function ancoragemBasica(phi: Mm, m: MateriaisConcreto, boaAderencia = true): Cm {
  const fbd = 2.25 * (boaAderencia ? 1 : 0.7) * m.fctd;
  return Math.ceil(Math.max(phi / 10 / 4 * m.fyd / fbd, 25 * phi / 10));
}
/** ℓ_b,nec = α · ℓ_b · A_s,calc/A_s,ef ≥ máx(0,3ℓ_b; 10φ; 10 cm); α = 0,7 com gancho. */
export function ancoragemNecessaria(phi: Mm, m: MateriaisConcreto, AsCalc: Cm2, AsEf: Cm2, gancho: boolean, boaAderencia = true): {lb: Cm; lbNec: Cm; lMin: Cm} {
  const lb = ancoragemBasica(phi, m, boaAderencia), a = gancho ? 0.7 : 1, lMin = Math.max(0.3 * lb, phi, 10);
  return {lb, lbNec: Math.ceil(Math.max(a * lb * Math.min(1, AsCalc / Math.max(AsEf, 1e-9)), lMin)), lMin};
}
/** α_0t pela proporção de barras emendadas na mesma seção (Tabela 9.4). */
export const alfa0t = (pct: number): number => pct <= 20 ? 1.2 : pct <= 25 ? 1.4 : pct <= 33 ? 1.6 : pct <= 50 ? 1.8 : 2.0;
/** Traspasse de barras tracionadas ℓ_0t ≥ máx(0,3·α_0t·ℓ_b; 15φ; 20 cm). */
export function traspasse(phi: Mm, m: MateriaisConcreto, AsCalc: Cm2, AsEf: Cm2, pctEmendadas = 100, boaAderencia = true): Cm {
  const {lb, lbNec} = ancoragemNecessaria(phi, m, AsCalc, AsEf, false, boaAderencia), a = alfa0t(pctEmendadas);
  return Math.ceil(Math.max(a * lbNec, 0.3 * a * lb, 1.5 * phi, 20));
}

/** Tensão na armadura no estádio II (α_e = 15) para o momento de serviço M_s. */
export function tensaoAcoEstadioII(Ms: KNm, b: Cm, d: Cm, As: Cm2): MPa {
  if (Ms <= 0 || As <= 0) return 0;
  const ae = 15, A = ae * As, x = (-A + Math.sqrt(A * A + 2 * b * A * d)) / b, I = b * x ** 3 / 3 + A * (d - x) ** 2;
  return ae * (Ms * 100) * (d - x) / I * 10;
}
/** Abertura característica de fissuras w_k = mín(w1, w2), η1 = 2,25, E_s = 210 GPa. */
export function aberturaFissura(phi: Mm, sigma: MPa, rhoR: number, fctm: MPa): {w1: Mm; w2: Mm; wk: Mm} {
  if (sigma <= 0) return {w1: 0, w2: 0, wk: 0};
  const k = phi / (12.5 * 2.25) * sigma / 210000;
  const w1 = k * 3 * sigma / fctm, w2 = k * (4 / Math.max(rhoR, 1e-4) + 45);
  return {w1, w2, wk: Math.min(w1, w2)};
}
/**
 * Seção para verificação de fissuração. Em vigas T usa-se só a alma (b = b_w) também na zona comprimida:
 * simplificação a favor da segurança, decidida pelo revisor técnico em 10/11/2026 (o programa é de alvenaria;
 * o concreto armado é complementar).
 */
export interface SecaoFissuracao {
  b: Cm; h: Cm; d: Cm; As: Cm2; phi: Mm;
  /** número de barras na largura b (vigas) */ n?: number; /** espaçamento (lajes, por metro) */ s?: Cm;
}
/** Verificação de abertura de fissuras com área de envolvimento A_cr de até 7,5φ em torno de cada barra. */
export function verificaFissuracao(Ms: KNm, sec: SecaoFissuracao, m: MateriaisConcreto, wkLim: Mm) {
  const sigma = tensaoAcoEstadioII(Ms, sec.b, sec.d, sec.As), phiCm = sec.phi / 10;
  const larg = sec.s ? Math.min(sec.s, 15 * phiCm) : Math.min(sec.b / Math.max(1, sec.n ?? 1), 15 * phiCm);
  const hcr = Math.min(sec.h - sec.d + 7.5 * phiCm, sec.h / 2), rhoR = (Math.PI * phiCm ** 2 / 4) / (larg * hcr);
  const w = aberturaFissura(sec.phi, sigma, rhoR, m.fctm);
  return {sigma, rhoR, ...w, lim: wkLim, ok: w.wk <= wkLim + 1e-9};
}
