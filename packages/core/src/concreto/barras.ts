/** Bitolas comerciais de barras CA-50 (mm) e área da seção (cm²). */
import type {Cm2, Mm} from '../unidades';
export interface Barra { d: Mm; A: Cm2; }
export const BARR: readonly Barra[] = [5, 6.3, 8, 10, 12.5, 16, 20, 25].map(d => ({d, A: Math.PI * d * d / 400}));
/** diâmetro com vírgula decimal ("12,5") */
export const dstr = (d: Mm): string => String(d).replace('.', ',');
/** massa linear (kg/m) por diâmetro (NBR 7480) */
export const KGM: Readonly<Record<string, number>> = {4.2: 0.109, 5: 0.154, 6: 0.222, 6.3: 0.245, 8: 0.395, 10: 0.617, 12.5: 0.963, 16: 1.578, 20: 2.466, 25: 3.853};
