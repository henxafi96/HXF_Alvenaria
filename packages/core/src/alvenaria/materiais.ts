/**
 * Especificação dos materiais da alvenaria de blocos de concreto.
 * Fonte: Parsekian & Medeiros, "Parâmetros de projeto de alvenaria estrutural com blocos de concreto", 2ª ed.,
 * Tabela 3.2 (incorporada à NBR 16868-1:2020) e Tabela 20.1. Valores indicativos, a confirmar por ensaio (NBR 16868-3).
 */
import type {MPa} from '../unidades';

export const FBK_COMERCIAIS: readonly MPa[] = [3, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24];
/** [f_bk, f_a, f_gk, f_pk, f_pk*] em MPa. */
export const TABELA_3_2: readonly (readonly [MPa, MPa, MPa, MPa, MPa])[] = [
  [3, 4, 15, 2.4, 4.8], [4, 4, 15, 3.2, 6.4], [6, 6, 15, 4.5, 7.9], [8, 6, 20, 6.0, 10.5], [10, 8, 20, 7.0, 12.3], [12, 8, 25, 8.4, 13.4],
  [14, 12, 25, 9.8, 15.7], [16, 12, 30, 10.4, 16.6], [18, 14, 30, 11.7, 18.7], [20, 14, 35, 12.0, 19.2], [22, 18, 35, 12.1, 19.4], [24, 18, 40, 13.2, 21.1]];

export interface EspecMateriais {
  fbk: MPa; /** argamassa */ fa: MPa; /** graute */ fgk: MPa; /** prisma oco */ fpk: MPa; /** prisma cheio */ fpkCheio: MPa;
  /** true se o f_bk é uma linha da tabela (senão, interpolado) */ tabelado: boolean;
}
/** Especificação de referência para um f_bk (interpola f_pk e f_pk* entre linhas; f_a e f_gk da linha inferior). */
export function especificacao(fbk: MPa): EspecMateriais {
  const T = TABELA_3_2, exata = T.find(r => Math.abs(r[0] - fbk) < 1e-9);
  if (exata) return {fbk, fa: exata[1], fgk: exata[2], fpk: exata[3], fpkCheio: exata[4], tabelado: true};
  const i = Math.max(1, Math.min(T.length - 1, T.findIndex(r => r[0] > fbk)));
  const a = T[i - 1]!, b = T[i]!, u = (fbk - a[0]) / (b[0] - a[0]);
  return {fbk, fa: a[1], fgk: a[2], fpk: a[3] + u * (b[3] - a[3]), fpkCheio: a[4] + u * (b[4] - a[4]), tabelado: false};
}

/**
 * Resistência de prisma efetiva de um trecho de parede com grauteamento parcial: interpolação linear entre
 * o prisma oco e o cheio pela fração de furos grauteados (0 = oco, 0,5 = a cada dois furos, 1 = todos),
 * conforme os valores da Tabela 20.1.
 */
export function prismaEfetivo(fpk: MPa, fpkCheio: MPa, fracaoGrauteada: number): MPa {
  const g = Math.max(0, Math.min(1, fracaoGrauteada));
  return fpk + g * (fpkCheio - fpk);
}

/** Fator de redução para argamassa só nos cordões laterais (manual, item 3.2): −20%. */
export const FATOR_ARGAMASSA_LATERAL = 0.8;

/** Faixa da argamassa para f_vk e f_tk (NBR 16868-1): 0 = 1,5–3,4; 1 = 3,5–7,0; 2 = acima de 7,0 MPa. */
export const faixaArgamassa = (fa: MPa): 0 | 1 | 2 => (fa < 3.5 ? 0 : fa <= 7 ? 1 : 2);

export interface Conferencia { chave: string; ok: boolean; soAviso?: boolean; texto: string; }
/**
 * Conferência das resistências especificadas (manual item 3.1 e NBR 16868-1).
 * @param areaLiquida relação área líquida / área bruta do bloco (padrão 0,5)
 */
export function conferirEspecificacao(e: EspecMateriais, areaLiquida = 0.5): Conferencia[] {
  const fbLiq = e.fbk / areaLiquida;
  return [
    {chave: 'argamassa mínima', ok: e.fa >= 4 - 1e-9, texto: `f_a = ${e.fa} ≥ 4,0 MPa (valor mínimo sugerido)`},
    {chave: 'argamassa máxima (norma)', ok: e.fa <= 1.5 * e.fbk + 1e-9, texto: `f_a = ${e.fa} ≤ 1,5·f_bk = ${1.5 * e.fbk} MPa (NBR 16868-1)`},
    {chave: 'argamassa máxima (sugestão)', ok: e.fa <= 0.7 * fbLiq + 1e-9, soAviso: true, texto: `f_a ≤ 0,7·f_bk,líq = ${(0.7 * fbLiq).toFixed(1)} MPa`},
    {chave: 'graute mínimo', ok: e.fgk >= 15 - 1e-9, texto: `f_gk = ${e.fgk} ≥ 15 MPa (aderência da armadura)`},
    {chave: 'graute máximo (sugestão)', ok: e.fgk <= 15 + 1e-9 || e.fgk <= 1.5 * fbLiq + 1e-9, soAviso: true, texto: `f_gk ≤ 1,5·f_bk,líq = ${(1.5 * fbLiq).toFixed(1)} MPa`}
  ];
}
