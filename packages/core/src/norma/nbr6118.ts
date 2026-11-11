/**
 * Tabelas e parâmetros da NBR 6118:2023 usados no programa.
 */
import type {Cm, MPa, Mm} from '../unidades';

export type ClasseAgressividade = 'I' | 'II' | 'III' | 'IV';
export interface DadosCAA { nome: string; /** w_k máx. (Tab. 13.4), mm */ wk: Mm; /** cobrimento nominal laje (Tab. 7.2) */ cLaje: Cm; cViga: Cm; cSolo: Cm; }
/** Tabela 7.2 (Δc = 10 mm) e Tabela 13.4 (concreto armado). */
export const CAA: Record<ClasseAgressividade, DadosCAA> = {
  I: {nome: 'I – fraca (rural, submersa)', wk: 0.4, cLaje: 2.0, cViga: 2.5, cSolo: 3.0},
  II: {nome: 'II – moderada (urbana)', wk: 0.3, cLaje: 2.5, cViga: 3.0, cSolo: 3.0},
  III: {nome: 'III – forte (marinha, industrial)', wk: 0.3, cLaje: 3.5, cViga: 4.0, cSolo: 4.0},
  IV: {nome: 'IV – muito forte (industrial química, respingos de maré)', wk: 0.2, cLaje: 4.5, cViga: 5.0, cSolo: 5.0}
};

export type GrupoUso = 'res' | 'com' | 'gar';
export interface FatoresPsi { nome: string; psi0: number; psi1: number; psi2: number; }
/** Tabela 11.2 — fatores de combinação e redução das ações variáveis. */
export const PSI: Record<GrupoUso, FatoresPsi> = {
  res: {nome: 'Residencial (sem predominância de pesos fixos nem concentração de pessoas)', psi0: 0.5, psi1: 0.4, psi2: 0.3},
  com: {nome: 'Comercial, escritórios, público', psi0: 0.7, psi1: 0.6, psi2: 0.4},
  gar: {nome: 'Bibliotecas, arquivos, oficinas e garagens', psi0: 0.8, psi1: 0.7, psi2: 0.6}
};
export const PSI_VENTO: Omit<FatoresPsi, 'nome'> = {psi0: 0.6, psi1: 0.3, psi2: 0};

/** Faixa de f_ck tratada pelo programa: grupo I (C20 a C50). Fora dela as expressões abaixo não valem. */
export const FCK_MIN: MPa = 20, FCK_MAX: MPa = 50;

/** Taxa mínima de armadura de flexão ρ_mín (Tabela 17.3, seção retangular, CA-50). */
export function rhoMin(fck: MPa): number {
  if (fck <= 30) return 0.0015;
  if (fck <= 35) return 0.00164;
  if (fck <= 40) return 0.00179;
  if (fck <= 45) return 0.00194;
  return 0.00208;
}

export interface MateriaisConcreto {
  fck: MPa; fcd: MPa; fyk: MPa; fyd: MPa;
  /** resistência média à tração (8.2.5) */ fctm: MPa;
  /** f_ctk,inf / γc */ fctd: MPa;
  /** módulo secante (8.2.8), agregado granito (α_E = 1) */ Ecs: MPa;
  Es: MPa; alphaE: number; rhoMin: number;
}
/** Propriedades de cálculo do concreto (grupo I) e do aço CA-50. γc = 1,4 e γs = 1,15. */
export function materiaisConcreto(fck: MPa, fyk: MPa = 500): MateriaisConcreto {
  if (!(fck >= FCK_MIN && fck <= FCK_MAX)) throw new RangeError(`f_ck = ${fck} MPa fora da faixa C${FCK_MIN}–C${FCK_MAX}`);
  const fctm = 0.3 * Math.pow(fck, 2 / 3), fctd = 0.7 * fctm / 1.4;
  const Eci = 5600 * Math.sqrt(fck), alphaI = Math.min(1, 0.8 + 0.2 * fck / 80), Ecs = alphaI * Eci, Es = 210000;
  return {fck, fcd: fck / 1.4, fyk, fyd: fyk / 1.15, fctm, fctd, Ecs, Es, alphaE: Es / Ecs, rhoMin: rhoMin(fck)};
}
