/**
 * Parâmetros normativos comuns do motor (NBR 6118:2026): classe de agressividade, fatores ψ, fissuração,
 * ancoragem, emendas e quadro de ferros. Primeiro módulo do motor convertido para TypeScript estrito.
 *
 * Mantém a interface do protótipo (materiais em kN/cm², momentos em kN·cm). Tabelas e fórmulas sem conversão de
 * unidade vêm do core; as que passariam por conversão ficam aqui com a conta original, para resultado idêntico.
 */
import {fmt} from '../unidades';
import {CAA as CAA_CORE, PSI as PSI_CORE, PSI_VENTO as PSI_VENTO_CORE, type ClasseAgressividade, type GrupoUso, type MateriaisConcreto} from '../norma/nbr6118';
import {aberturaFissura, alfa0t} from '../concreto/detalhamento';
import {BARR, dstr, KGM} from '../concreto/barras';

/** Materiais no formato do motor herdado: resistências e módulos em kN/cm². */
export interface MatMotor { fck: number; fcd: number; fyd: number; fctm: number; fctd: number; Ecs: number; Es: number; ae: number; rmin: number;
  /** ℓ_b ≥ 25φ (NBR 6118:2026, 9.4.2.4); ausente reproduz a 0.11.0 */ lb25?: boolean; }
/** Parâmetros de concreto do projeto (aba Concreto). */
export interface ParamConcreto { caa?: string; grupo?: string; [k: string]: unknown; }

/** converte o objeto do motor (kN/cm²) para o do core (MPa) */
export function matCore(M: MatMotor): MateriaisConcreto {
  return {fck: M.fck, fcd: M.fcd * 10, fyk: M.fyd * 11.5, fyd: M.fyd * 10, fctm: M.fctm * 10, fctd: M.fctd * 10, Ecs: M.Ecs * 10, Es: M.Es * 10, alphaE: M.ae, rhoMin: M.rmin};
}

// Tabela 7.2 (cobrimento nominal, Δc = 10 mm) e Tabela 13.4 (abertura máxima de fissuras, CA)
export const CAA: Record<string, {nome: string; wk: number; cL: number; cV: number; cS: number}> = Object.fromEntries(
  (Object.keys(CAA_CORE) as ClasseAgressividade[]).map(k => [k, {nome: CAA_CORE[k].nome, wk: CAA_CORE[k].wk, cL: CAA_CORE[k].cLaje, cV: CAA_CORE[k].cViga, cS: CAA_CORE[k].cSolo}]));
const caaDe = (Pc: ParamConcreto) => CAA[Pc.caa ?? 'II'] ?? CAA.II!;

export interface Psi { nome: string; p0: number; p1: number; p2: number; }
const NOMES_PSI: Record<GrupoUso, string> = {
  res: 'Locais sem predominância de pesos fixos nem elevadas concentrações de pessoas (residencial)',
  com: 'Locais com predominância de pesos fixos ou elevada concentração de pessoas (comercial, escritórios, público)',
  gar: 'Bibliotecas, arquivos, oficinas e garagens'
};
// Tabela 11.2 — fatores de combinação e redução das ações variáveis
export const PSI: Record<string, Psi> = Object.fromEntries(
  (Object.keys(PSI_CORE) as GrupoUso[]).map(k => [k, {nome: NOMES_PSI[k], p0: PSI_CORE[k].psi0, p1: PSI_CORE[k].psi1, p2: PSI_CORE[k].psi2}]));
export const PSI_VENTO = {p0: PSI_VENTO_CORE.psi0, p1: PSI_VENTO_CORE.psi1, p2: PSI_VENTO_CORE.psi2};
/** grupo de ψ do uso da laje (USOS de alvenaria.js) ou do padrão do projeto */
export function psiOf(uso: string | undefined, Pc: ParamConcreto): Psi & {g: string} {
  const g = uso === 'gar' ? 'gar' : (Pc.grupo && PSI[Pc.grupo] ? Pc.grupo : 'res');
  return {g, ...PSI[g]!};
}
export const combTxt = (ps: Pick<Psi, 'p1' | 'p2'>): string => `ELU: F_d = 1,4·G + 1,4·Q · ELS-F: G + ${String(ps.p1).replace('.', ',')}·Q · ELS-QP: G + ${String(ps.p2).replace('.', ',')}·Q`;

/** abertura de fissuras (17.3.3.2). φ em mm, σs em MPa, ρr adim., fctm em MPa → mm */
export const crackW = (phi: number, sig: number, rhoR: number, fctm: number) => aberturaFissura(phi, sig, rhoR, fctm);
/**
 * tensão na armadura no estádio II (αe = 15) para o momento de serviço Ms em kN·cm → MPa.
 * Mesma conta de tensaoAcoEstadioII (core, em kN·m), mantida aqui em kN·cm para o resultado ser idêntico bit a bit.
 */
export function sigmaII(Ms: number, b: number, d: number, As: number): number {
  if (Ms <= 0 || As <= 0) return 0;
  const ae = 15, A = ae * As, x = (-A + Math.sqrt(A * A + 2 * b * A * d)) / b, I = b * x ** 3 / 3 + A * (d - x) ** 2;
  return ae * Ms * (d - x) / I * 10;
}

export interface SecaoFis { b: number; h: number; d: number; As: number; phi: number; n?: number; s?: number; /** ignorado: em vigas T usa-se só a alma (conservador) */ bc?: number; }
/** verificação de fissuração de uma face tracionada (Ms em kN·cm) */
export function crackCheck(Ms: number, sec: SecaoFis, M: MatMotor, Pc: ParamConcreto) {
  const lim = caaDe(Pc).wk, phi = sec.phi, sig = sigmaII(Ms, sec.b, sec.d, sec.As);
  const cg = sec.h - sec.d, wBar = sec.s ? Math.min(sec.s, 15 * phi / 10) : Math.min(sec.b / Math.max(1, sec.n ?? 1), 15 * phi / 10);
  const hcr = Math.min(cg + 7.5 * phi / 10, sec.h / 2), Abar = Math.PI * (phi / 10) ** 2 / 4, rhoR = Abar / (wBar * hcr);
  const w = crackW(phi, sig, rhoR, M.fctm * 10);
  return {sig, rhoR, ...w, lim, ok: w.wk <= lim + 1e-9, txt: `σ_s = ${fmt(sig)} MPa, ρ_r = ${fmt(rhoR * 100)}% → w_k = ${fmt(w.wk)} mm ≤ ${fmt(lim)} mm (CAA ${Pc.caa || 'II'})`};
}
/** armadura de pele (17.3.5.2.3): vigas com h > 60 cm */
export function skin(b: number, h: number) {
  if (h <= 60) return null;
  const A = 0.001 * b * h, per = Math.ceil((h - 10) / 20) - 1, n = Math.max(1, per), bb = BARR.find(x => x.A * n >= A) ?? BARR[3]!;
  return {A, n, d: bb.d, txt: `${n}Ø${dstr(bb.d)} por face (${fmt(A)} cm²/face)`};
}

// ancoragem (9.4.2.4) e traspasse (9.5.2.2). φ em mm → cm
// Mesmas contas de ancoragemBasica/ancoragemNecessaria/traspasse (core, em MPa), mantidas em kN/cm² para que o
// arredondamento para cima nunca mude por diferença de última casa binária.
export function lbBasic(phi: number, M: MatMotor, boa = true): number {
  const fbd = 2.25 * (boa ? 1 : 0.7) * M.fctd, lb = phi / 10 / 4 * M.fyd / fbd;
  // NBR 6118:2026, 9.4.2.4: ℓ_b ≥ 25φ (só pesa a partir de ~C45; antes a conta já passa de 25φ)
  return Math.ceil(M.lb25 ? Math.max(lb, 25 * phi / 10) : lb);
}
export function lbNec(phi: number, M: MatMotor, AsCalc: number, AsEf: number, hook: boolean, boa = true): {lb: number; lbn: number; lmin: number} {
  const lb = lbBasic(phi, M, boa), a = hook ? 0.7 : 1, lmin = Math.max(0.3 * lb, 10 * phi / 10, 10);
  return {lb, lbn: Math.ceil(Math.max(a * lb * Math.min(1, AsCalc / Math.max(AsEf, 1e-9)), lmin)), lmin};
}
export const A0T = alfa0t;
export function l0t(phi: number, M: MatMotor, AsCalc: number, AsEf: number, pct = 100, boa = true): number {
  const {lb, lbn} = lbNec(phi, M, AsCalc, AsEf, false, boa), a = A0T(pct);
  return Math.ceil(Math.max(a * lbn, 0.3 * a * lb, 15 * phi / 10, 20));
}
/** gancho de 90°: ponta reta 8φ + curva */
export const hook90 = (phi: number): number => Math.ceil(Math.max(8 * phi / 10, 8) + 2 * phi / 10);
export const stirrupLen = (b: number, h: number, c: number, phi: number): number => Math.ceil(2 * (b - 2 * c) + 2 * (h - 2 * c) + 2 * Math.max(5 * phi / 10, 5) + 3 * phi / 10 * 2);
/** barras com mais de 12 m recebem emendas por traspasse */
export function withSplices(len: number, phi: number, M: MatMotor, boa = true): {len: number; n: number; l0: number} {
  if (len <= 1200) return {len, n: 0, l0: 0};
  const l0 = l0t(phi, M, 1, 1, 50, boa), n = Math.ceil((len - 1200) / (1200 - l0));
  return {len: len + n * l0, n, l0};
}

// quadro de ferros
export {KGM};
export interface LinhaFerro { el: string; pos: string | number; phi: number; n: number; comp: number; tot: number; aco: 'CA-50' | 'CA-60'; obs: string; }
export function barRow(el: string, pos: string | number, phi: number, n: number, comp: number, obs?: string): LinhaFerro {
  const n2 = Math.max(0, Math.round(n));
  return {el, pos, phi, n: n2, comp: Math.ceil(comp), tot: n2 * Math.ceil(comp) / 100, aco: phi <= 5 ? 'CA-60' : 'CA-50', obs: obs || ''};
}
export function steelSummary(rows: LinhaFerro[], perda = 0): {aco: string; phi: number; m: number; kg: number}[] {
  const m = new Map<string, {aco: string; phi: number; m: number; kg: number}>();
  for (const r of rows) { const k = r.aco + '|' + r.phi; if (!m.has(k)) m.set(k, {aco: r.aco, phi: r.phi, m: 0, kg: 0}); m.get(k)!.m += r.tot; }
  const out = [...m.values()].sort((a, b) => a.aco.localeCompare(b.aco) || a.phi - b.phi);
  for (const x of out) x.kg = x.m * (KGM[String(x.phi)] ?? 0.00617 * x.phi * x.phi) * (1 + perda);
  return out;
}
