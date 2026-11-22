/**
 * Cisalhamento em alvenaria armada (NBR 16868-1:2020, 11.4; Bastos, Alvenaria Estrutural, UNESP, 2021, item 10.5).
 *
 * - tensão de cálculo em peça armada: τ_vd = V_d / (b·d) (11.4.1);
 * - resistência da alvenaria armada na flexão: f_vk = 0,35 + 17,5·ρ ≤ 0,7 MPa, ρ = A_s/(b·d) (Tabela 4);
 * - parcela da alvenaria: V_a = f_vd·b·d (11.4.3);
 * - parcela da armadura: V_s = 0,75·f_yd·(A_sw/s)·d ≤ 0,4·b·d·√f_pk/γm (11.4.3);
 * - espaçamento: s ≤ 0,5·d e, em vigas, s ≤ 40 cm; em paredes, s ≤ 60 cm (11.4.3);
 * - armadura mínima de cisalhamento: (A_sw/s)_mín = ρ_w·b, com ρ_w de 0,07 % (f_gk = 15 MPa) a 0,14 % (f_gk = 40 MPa),
 *   interpolado (12.2; Bastos 9.3);
 * - vigas de alvenaria com duas ou mais fiadas de altura têm sempre a armadura mínima de cisalhamento (11.4.3).
 *
 * Unidades (unidades.ts): forças em kN, dimensões em cm, tensões em MPa, áreas em cm², taxas A_sw/s em cm²/cm.
 */
import type {Cm, Cm2, KN, MPa, Mm} from '../unidades';

/** f_yd do aço CA-50 (MPa), usado também para estribos de CA-60 (hipótese conservadora) */
export const FYD_CA50: MPa = 500 / 1.15;

/** f_vk da alvenaria armada (MPa): 0,35 + 17,5·ρ ≤ 0,7, com ρ limitado a 2 % (NBR 16868-1, Tabela 4). */
export const fvkArmada = (rho: number): MPa => Math.min(0.35 + 17.5 * Math.min(Math.max(rho, 0), 0.02), 0.7);

/** taxa mínima ρ_w da armadura de cisalhamento: 0,07 % a 0,14 % entre f_gk = 15 e 40 MPa (NBR 16868-1, 12.2). */
export function taxaMinimaCisalhamento(fgk: MPa): number {
  const f = Math.min(Math.max(fgk, 15), 40);
  return 0.0007 + (f - 15) / 25 * 0.0007;
}

/** espaçamento máximo da armadura de cisalhamento (cm): 0,5·d, e até 40 cm em vigas ou 60 cm em paredes (11.4.3). */
export const espacamentoMaximoCisalhamento = (d: Cm, elemento: 'viga' | 'parede'): Cm => Math.min(0.5 * d, elemento === 'viga' ? 40 : 60);

export interface EntradaCisalhamento {
  /** força cortante de cálculo */ Vd: KN;
  /** largura da seção */ b: Cm;
  /** altura útil */ d: Cm;
  /** resistência de cálculo da alvenaria ao cisalhamento */ fvd: MPa;
  /** resistência do prisma (cheio, na peça grauteada), para o limite de V_s */ fpk: MPa;
  /** resistência do graute, para a armadura mínima */ fgk: MPa;
  elemento: 'viga' | 'parede';
  /** armadura mínima obrigatória (viga de duas ou mais fiadas) */ minimaObrigatoria: boolean;
  gamaM?: number;
  fyd?: MPa;
}
export interface ResultadoCisalhamento {
  tau: MPa; Va: KN; Vs: KN; VsMax: KN;
  /** A_sw/s calculada, mínima e adotada para o dimensionamento (cm²/cm); 0 quando a alvenaria resiste sozinha */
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
  const aswMin = precisa ? taxaMinimaCisalhamento(e.fgk) * e.b : 0;
  const asw = precisa ? Math.max(aswCalc, aswMin) : 0;
  const sMax = espacamentoMaximoCisalhamento(e.d, e.elemento);
  const r: ResultadoCisalhamento = {tau, Va, Vs, VsMax, aswCalc, aswMin, asw, sMax, ok: true};
  if (Vs > VsMax + 1e-9) return {...r, ok: false, why: `V_s = ${fmtN(Vs)} kN > 0,4·b·d·√f_pk/γm = ${fmtN(VsMax)} kN`};
  return r;
}

export interface BarraCisalhamento { d: Mm; A: Cm2; }
/** barras para estribos de um ramo e armadura horizontal: Ø5,0 (CA-60), Ø6,3, Ø8 e Ø10 */
export const BARRAS_ESTRIBO: BarraCisalhamento[] = [{d: 5, A: 0.196}, {d: 6.3, A: 0.312}, {d: 8, A: 0.503}, {d: 10, A: 0.785}];

export interface EstriboAlvenaria { phi: Mm; A: Cm2; s: Cm; asw: number; txt: string; }
/**
 * Escolhe a armadura de cisalhamento de um ramo: espaçamento em submúltiplos do passo dos furos (passo, passo/2,
 * passo/4), o maior que respeita s_máx (Bastos 10.5.3: estribos dentro dos furos, c/20 em blocos de 39 e c/15 em
 * blocos de 29); para cada espaçamento, a menor barra com A/s ≥ A_sw/s. Null se nada atende.
 */
export function escolherEstribo(asw: number, sMax: Cm, passo: Cm, barras: BarraCisalhamento[] = BARRAS_ESTRIBO): EstriboAlvenaria | null {
  const passos = [passo, passo / 2, passo / 4].filter(s => s <= sMax + 1e-9);
  for (const s of passos) for (const b of barras) if (b.A / s >= asw - 1e-12) {
    return {phi: b.d, A: b.A, s, asw: b.A / s, txt: `estribo Ø${String(b.d).replace('.', ',')} c/${String(s).replace('.', ',')} (1 ramo)`};
  }
  return null;
}

/**
 * Armadura horizontal de cisalhamento de parede: barra em canaleta grauteada a cada n fiadas, com s = n·(altura da
 * fiada) ≤ s_máx (60 cm ou 0,5·d). A menor área com o maior espaçamento possível.
 */
export function escolherArmaduraHorizontal(asw: number, sMax: Cm, fiada: Cm, barras: BarraCisalhamento[] = BARRAS_ESTRIBO.filter(b => b.d >= 8)): (EstriboAlvenaria & {fiadas: number}) | null {
  const nMax = Math.floor((sMax + 1e-9) / fiada);
  for (let n = nMax; n >= 1; n--) for (const b of barras) if (b.A / (n * fiada) >= asw - 1e-12) {
    const s = n * fiada;
    return {phi: b.d, A: b.A, s, fiadas: n, asw: b.A / s, txt: `1Ø${String(b.d).replace('.', ',')} em canaleta a cada ${n} fiada${n > 1 ? 's' : ''} (s = ${String(s).replace('.', ',')} cm)`};
  }
  return null;
}

const fmtN = (n: number): string => String(Math.round(n * 100) / 100).replace('.', ',');
