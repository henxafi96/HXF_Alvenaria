/**
 * Cisalhamento em alvenaria armada (NBR 16868-1:2020, 11.4; Bastos, Alvenaria Estrutural, UNESP, 2021, item 10.5).
 *
 * - tensão de cálculo em peça armada: τ_vd = V_d / (b·d) (11.4.1);
 * - resistência da alvenaria armada na flexão: f_vk = 0,35 + 17,5·ρ ≤ 0,7 MPa, ρ = A_s/(b·d) (Tabela 4);
 * - parcela da alvenaria: V_a = f_vd·b·d (11.4.3);
 * - parcela da armadura: V_s = 0,75·f_yd·(A_sw/s)·d ≤ 0,4·b·d·√f_pk/γm (11.4.3);
 * - espaçamento: s ≤ 0,5·d e, em vigas, s ≤ 40 cm; em paredes, s ≤ 60 cm (11.4.3);
 * - armadura mínima de cisalhamento em vigas: (A_sw/s)_mín = ρ_w·b, com ρ_w de 0,07 % (f_gk = 15 MPa) a 0,14 %
 *   (f_gk = 40 MPa), interpolado (12.2; Bastos 9.3);
 * - paredes armadas ao cisalhamento: a norma não fixa taxa mínima (11.4.3 só limita s). Decisão do revisor
 *   (22/11/2026): quando a parede precisa da armadura, no mínimo 0,05 %·t·s, a taxa da armadura secundária de
 *   paredes do 12.2, para evitar ruptura frágil depois da fissuração diagonal;
 * - vigas de alvenaria com duas ou mais fiadas de altura têm sempre a armadura mínima de cisalhamento (11.4.3).
 *
 * Unidades (unidades.ts): forças em kN, dimensões em cm, tensões em MPa, áreas em cm², taxas A_sw/s em cm²/cm.
 */
import type {Cm, Cm2, KN, MPa, Mm} from '../unidades';

/** f_yd dos aços CA-50 e CA-60 (MPa) */
export const FYD_CA50: MPa = 500 / 1.15;
export const FYD_CA60: MPa = 600 / 1.15;

/** f_vk da alvenaria armada (MPa): 0,35 + 17,5·ρ ≤ 0,7, com ρ limitado a 2 % (NBR 16868-1, Tabela 4). */
export const fvkArmada = (rho: number): MPa => Math.min(0.35 + 17.5 * Math.min(Math.max(rho, 0), 0.02), 0.7);

/** taxa mínima ρ_w da armadura de cisalhamento: 0,07 % a 0,14 % entre f_gk = 15 e 40 MPa (NBR 16868-1, 12.2). */
export function taxaMinimaCisalhamento(fgk: MPa): number {
  const f = Math.min(Math.max(fgk, 15), 40);
  return 0.0007 + (f - 15) / 25 * 0.0007;
}

/** taxa mínima da armadura horizontal de cisalhamento em paredes (revisor, 22/11/2026; NBR 16868-1, 12.2, secundária) */
export const TAXA_MINIMA_CISALHAMENTO_PAREDE = 0.0005;

/** espaçamento máximo da armadura de cisalhamento (cm): 0,5·d, e até 40 cm em vigas ou 60 cm em paredes (11.4.3). */
export const espacamentoMaximoCisalhamento = (d: Cm, elemento: 'viga' | 'parede'): Cm => Math.min(0.5 * d, elemento === 'viga' ? 40 : 60);

export interface EntradaCisalhamento {
  /** força cortante de cálculo */ Vd: KN;
  /** largura da seção */ b: Cm;
  /** altura útil */ d: Cm;
  /** resistência de cálculo da alvenaria ao cisalhamento */ fvd: MPa;
  /** resistência do prisma (cheio, na peça grauteada), para o limite de V_s */ fpk: MPa;
  /** resistência do graute, para a armadura mínima das vigas */ fgk: MPa;
  elemento: 'viga' | 'parede';
  /** armadura mínima obrigatória (viga de duas ou mais fiadas) */ minimaObrigatoria: boolean;
  gamaM?: number;
  fyd?: MPa;
}
export interface ResultadoCisalhamento {
  tau: MPa; Va: KN; Vs: KN; VsMax: KN;
  /** A_sw/s calculada (com o f_yd informado, CA-50 por padrão), mínima e a maior das duas (cm²/cm); 0 quando a alvenaria
   * resiste sozinha. A escolha da barra (escolherEstribo) recalcula com o aço de cada barra. */
  aswCalc: number; aswMin: number; asw: number;
  sMax: Cm; ok: boolean; why?: string;
}

/** Armadura de cisalhamento necessária (NBR 16868-1, 11.4.3). */
export function armaduraCisalhamento(e: EntradaCisalhamento): ResultadoCisalhamento {
  const gm = e.gamaM ?? 2.0, fyd = e.fyd ?? FYD_CA50;
  const tau = e.Vd / (e.b * e.d) * 10;                        // kN/cm² → MPa
  const Va = e.fvd / 10 * e.b * e.d;                          // MPa → kN/cm²
  const Vs = Math.max(0, e.Vd - Va);
  const VsMax = 0.4 * e.b * e.d * Math.sqrt(e.fpk) / gm / 10;
  const aswCalc = Vs / (0.75 * fyd / 10 * e.d);
  const precisa = Vs > 1e-9 || e.minimaObrigatoria;
  const aswMin = precisa ? (e.elemento === 'parede' ? TAXA_MINIMA_CISALHAMENTO_PAREDE : taxaMinimaCisalhamento(e.fgk)) * e.b : 0;
  const asw = precisa ? Math.max(aswCalc, aswMin) : 0;
  const sMax = espacamentoMaximoCisalhamento(e.d, e.elemento);
  const r: ResultadoCisalhamento = {tau, Va, Vs, VsMax, aswCalc, aswMin, asw, sMax, ok: true};
  if (Vs > VsMax + 1e-9) return {...r, ok: false, why: `V_s = ${fmtN(Vs)} kN > 0,4·b·d·√f_pk/γm = ${fmtN(VsMax)} kN`};
  return r;
}

export interface BarraCisalhamento { d: Mm; A: Cm2; /** f_yd do aço da barra */ fyd: MPa; }
/** barras para estribos de um ramo e armadura horizontal: Ø5,0 em CA-60 (decisão do revisor, 22/11/2026), Ø6,3, Ø8 e Ø10 em CA-50 */
export const BARRAS_ESTRIBO: BarraCisalhamento[] = [{d: 5, A: 0.196, fyd: FYD_CA60}, {d: 6.3, A: 0.312, fyd: FYD_CA50}, {d: 8, A: 0.503, fyd: FYD_CA50}, {d: 10, A: 0.785, fyd: FYD_CA50}];

/** o que a armadura precisa resistir: V_s (kN) com a altura útil d (cm), e a taxa mínima A_sw/s (cm²/cm) */
export interface NecessidadeCisalhamento { Vs: KN; d: Cm; aswMin: number; }
/** A_sw/s necessária para uma barra: max(V_s/(0,75·f_yd·d), mínima), com o f_yd do aço da barra */
export const aswNecessaria = (n: NecessidadeCisalhamento, b: BarraCisalhamento): number => Math.max(n.Vs / (0.75 * b.fyd / 10 * n.d), n.aswMin);

export interface EstriboAlvenaria { phi: Mm; A: Cm2; s: Cm; /** A_sw/s disposta */ asw: number; /** A_sw/s necessária com o aço da barra */ aswNec: number; aco: 'CA-50' | 'CA-60'; txt: string; }
const acoDe = (b: BarraCisalhamento): 'CA-50' | 'CA-60' => (b.fyd > FYD_CA50 + 1e-9 ? 'CA-60' : 'CA-50');
/**
 * Escolhe a armadura de cisalhamento de um ramo: espaçamento em submúltiplos do passo dos furos (passo, passo/2,
 * passo/4), o maior que respeita s_máx (Bastos 10.5.3: estribos dentro dos furos, c/20 em blocos de 39 e c/15 em
 * blocos de 29); para cada espaçamento, a menor barra com A/s ≥ A_sw/s necessária com o aço dela. Null se nada atende.
 */
export function escolherEstribo(nec: NecessidadeCisalhamento, sMax: Cm, passo: Cm, barras: BarraCisalhamento[] = BARRAS_ESTRIBO): EstriboAlvenaria | null {
  const passos = [passo, passo / 2, passo / 4].filter(s => s <= sMax + 1e-9);
  for (const s of passos) for (const b of barras) { const aswNec = aswNecessaria(nec, b); if (b.A / s >= aswNec - 1e-12) {
    return {phi: b.d, A: b.A, s, asw: b.A / s, aswNec, aco: acoDe(b), txt: `estribo Ø${String(b.d).replace('.', ',')} c/${String(s).replace('.', ',')} (1 ramo)`};
  } }
  return null;
}

/**
 * Armadura horizontal de cisalhamento de parede: barra em canaleta grauteada a cada n fiadas, com s = n·(altura da
 * fiada) ≤ s_máx (60 cm ou 0,5·d). A menor área com o maior espaçamento possível.
 */
export function escolherArmaduraHorizontal(nec: NecessidadeCisalhamento, sMax: Cm, fiada: Cm, barras: BarraCisalhamento[] = BARRAS_ESTRIBO.filter(b => b.d >= 8)): (EstriboAlvenaria & {fiadas: number}) | null {
  const nMax = Math.floor((sMax + 1e-9) / fiada);
  for (let n = nMax; n >= 1; n--) for (const b of barras) { const aswNec = aswNecessaria(nec, b); if (b.A / (n * fiada) >= aswNec - 1e-12) {
    const s = n * fiada;
    return {phi: b.d, A: b.A, s, fiadas: n, asw: b.A / s, aswNec, aco: acoDe(b), txt: `1Ø${String(b.d).replace('.', ',')} em canaleta a cada ${n} fiada${n > 1 ? 's' : ''} (s = ${String(s).replace('.', ',')} cm)`};
  } }
  return null;
}

const fmtN = (n: number): string => String(Math.round(n * 100) / 100).replace('.', ',');

/**
 * Fiadas (numeradas a partir de 1, de baixo para cima) que recebem a canaleta armada ao cisalhamento a cada n fiadas:
 * n, 2n, 3n… abaixo da fiada de respaldo (que já é canaleta), ou até a última fiada quando não há respaldo em canaleta.
 * O espaçamento entre canaletas armadas fica ≤ n fiadas, como pede s ≤ n·(altura da fiada) (NBR 16868-1, 11.4.3).
 */
export function fiadasCisalhamento(nFiadas: number, n: number, respaldoEmCanaleta: boolean): number[] {
  const ult = respaldoEmCanaleta ? nFiadas - 1 : nFiadas, out: number[] = [];
  if (n < 1) return out;
  for (let j = n; j <= ult; j += n) out.push(j);
  return out;
}

/**
 * Fiadas pedidas que ainda não têm canaleta corrida no trecho [a, b] da parede (cm ao longo da linha). Uma banda de
 * canaleta (bands da paginação, k a partir de 0) cobre a fiada quando vai de a a b, com 1 cm de folga.
 */
export function fiadasSemCanaleta(pedidas: number[], bandas: {k: number; a: number; b: number}[], a: Cm, b: Cm): number[] {
  return pedidas.filter(j => !bandas.some(bd => bd.k === j - 1 && bd.a <= a + 1 && bd.b >= b - 1));
}
