/**
 * Juntas de controle e de dilatação (NBR 16868-1:2020, 10.2.2 e 10.2.3, Tabela 10; Bastos, Alvenaria Estrutural,
 * UNESP, 2021, item 8.11).
 *
 * - dilatação: recomenda-se junta no máximo a cada 24 m da edificação em planta (10.2.2), salvo avaliação dos efeitos
 *   de temperatura e retração;
 * - controle: painel contido em um único plano, sem avaliação específica, com espaçamento máximo da Tabela 10, pelo
 *   material, posição (externa ou interna), espessura (t ≥ 14 cm ou t < 14 cm) e taxa de armadura horizontal
 *   (≥ 0,04 % de altura × espessura). Reduções: 15 % com abertura (nota 1); bloco de concreto não curado a vapor,
 *   20 % sem abertura e 30 % com abertura (notas 2 e 3, no lugar da nota 1).
 *
 * Unidades (unidades.ts): comprimentos de parede em cm; os limites da tabela em m, como na norma.
 */
import type {Cm, Cm2, M} from '../unidades';

/** junta de dilatação: máximo recomendado em planta (m) */
export const DILATACAO_MAXIMA: M = 24;
/** taxa de armadura horizontal a partir da qual vale a coluna "armada" da Tabela 10 */
export const TAXA_HORIZONTAL_TABELA_10 = 0.0004;

/** Tabela 10: [sem armadura horizontal: t ≥ 14, t < 14; com taxa ≥ 0,04 %: t ≥ 14, t < 14], em m */
const TABELA_10: Record<'ceramico' | 'concreto', Record<'externa' | 'interna', [number, number, number, number]>> = {
  ceramico: {externa: [10, 8, 12, 9], interna: [12, 10, 15, 12]},
  concreto: {externa: [7, 6, 9, 8], interna: [12, 10, 15, 12]}
};

export interface PainelJunta {
  material: 'ceramico' | 'concreto';
  externa: boolean;
  /** espessura da parede */ t: Cm;
  /** taxa de armadura horizontal: A_s horizontal total / (altura × espessura) */ taxaHorizontal: number;
  abertura: boolean;
  /** bloco de concreto curado a vapor (sem as reduções das notas 2 e 3) */ curadoVapor: boolean;
}

/** Espaçamento máximo entre juntas verticais de controle (m), Tabela 10 com as notas. */
export function espacamentoMaximoJuntaControle(p: PainelJunta): M {
  const col = (p.taxaHorizontal >= TAXA_HORIZONTAL_TABELA_10 - 1e-12 ? 2 : 0) + (p.t >= 14 - 1e-9 ? 0 : 1);
  const base = TABELA_10[p.material][p.externa ? 'externa' : 'interna'][col]!;
  const red = p.material === 'concreto' && !p.curadoVapor ? (p.abertura ? 0.30 : 0.20) : p.abertura ? 0.15 : 0;
  return base * (1 - red);
}

/** taxa de armadura horizontal de uma parede: soma das áreas das barras horizontais corridas / (altura × espessura) */
export const taxaArmaduraHorizontal = (AsTotal: Cm2, altura: Cm, t: Cm): number => (altura > 0 && t > 0 ? AsTotal / (altura * t) : 0);

/** Lê "1Ø10", "2Ø12,5" ou "Ø8" e devolve a área total (cm²) e o diâmetro (mm); null se não reconhece. */
export function lerBarraTexto(txt: string | undefined | null): {n: number; phi: number; A: Cm2} | null {
  const m = /^\s*(\d+)?\s*Ø\s*([\d]+(?:[.,]\d+)?)/.exec(String(txt ?? ''));
  if (!m) return null;
  const n = m[1] ? parseInt(m[1], 10) : 1, phi = parseFloat(m[2]!.replace(',', '.'));
  return {n, phi, A: n * Math.PI * phi * phi / 400};
}
