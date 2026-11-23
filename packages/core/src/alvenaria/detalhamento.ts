/**
 * Disposições construtivas da alvenaria armada (NBR 16868-1:2020, seção 12; Bastos, Alvenaria Estrutural, UNESP,
 * 2021, cap. 9): verificações do detalhamento que o dimensionamento não acusa.
 *
 * - 12.1 cobrimento mínimo de 15 mm na região grauteada;
 * - 12.2 armadura mínima de parede armada: 0,10 % da seção, dispensada quando M_Rd ≥ 1,4·M_Sd;
 * - 12.3 armadura máxima: 8 % da área de graute do furo ou da canaleta;
 * - 12.4 diâmetro máximo: 6,3 mm nas juntas de assentamento, 25 mm nos demais casos;
 * - 12.5 distância livre entre barras ≥ max(d_máx,agr + 5 mm; 1,5·Φ; 20 mm);
 * - 12.7.3 a) ancoragem em apoio simples: 12·Φ além do centro do apoio.
 *
 * Geometria do bloco: espessura das paredes do bloco do campo "paredeBloco" da configuração (premissa; padrão da família
 * ou 2,5 cm, o mínimo das paredes longitudinais dos blocos de concreto classe A da NBR 6136; usar o valor do fabricante)
 * e área de graute do furo ou da canaleta pela fração de vazios (1 − A_líq/A_br).
 *
 * Unidades (unidades.ts): dimensões em cm, diâmetros em mm, áreas em cm².
 */
import type {Cm, Cm2, Mm} from '../unidades';

/** espessura padrão das paredes do bloco (cm), quando a família não informa */
export const ESPESSURA_PAREDE_BLOCO: Cm = 2.5;
/** espessura das paredes do bloco do projeto: campo da configuração, senão o da família, senão o padrão */
export const paredeDoBloco = (config: {paredeBloco?: unknown}, familia?: {paredeBloco?: number} | null): Cm =>
  (Number(config.paredeBloco) > 0 ? Number(config.paredeBloco) : familia?.paredeBloco ?? ESPESSURA_PAREDE_BLOCO);
/** diâmetro máximo do agregado do graute (mm; brita 0) */
export const AGREGADO_GRAUTE: Mm = 9.5;
/** cobrimento mínimo na região grauteada (cm; 12.1) */
export const COBRIMENTO_GRAUTE: Cm = 1.5;

export interface VerifDetalhe { k: string; ok: boolean; txt: string; }
const f = (n: number, c = 2) => String(Math.round(n * 10 ** c) / 10 ** c).replace('.', ',');
const areaBarra = (phi: Mm): Cm2 => Math.PI * phi * phi / 400;

/** área de graute (cm²): canaleta (seção t × altura do bloco) ou furo (seção t × passo dos furos), pela fração de vazios */
export const areaGrauteCanaleta = (t: Cm, bh: Cm, aliq: number): Cm2 => (1 - aliq) * t * bh;
export const areaGrauteFuro = (t: Cm, passo: Cm, aliq: number): Cm2 => (1 - aliq) * t * passo;

/** 12.1: cobrimento na região grauteada, com o centro da barra a "cob" da face do bloco */
export function verificarCobrimento(cob: Cm, phi: Mm, parede: Cm = ESPESSURA_PAREDE_BLOCO): VerifDetalhe {
  const c = cob - phi / 20 - parede;
  return {k: 'cobrimento', ok: c >= COBRIMENTO_GRAUTE - 1e-9, txt: `cobrimento no graute = ${f(cob)} − ${f(phi / 20)} − ${f(parede)} (parede do bloco) = ${f(c)} cm ${c >= COBRIMENTO_GRAUTE - 1e-9 ? '≥' : '<'} 1,5 cm (12.1)`};
}

/** 12.3: área de aço no mesmo espaço grauteado ≤ 8 % do graute */
export function verificarArmaduraMaxima(As: Cm2, Agr: Cm2, onde: string): VerifDetalhe {
  const r = Agr > 0 ? As / Agr : Infinity;
  return {k: 'armadura máxima', ok: r <= 0.08 + 1e-9, txt: `${onde}: A_s/A_gr = ${f(As, 3)}/${f(Agr, 1)} = ${f(r * 100, 1)} % ${r <= 0.08 + 1e-9 ? '≤' : '>'} 8 % (12.3)`};
}

/** 12.4: Φ ≤ 6,3 mm em junta de assentamento e ≤ 25 mm nos demais casos */
export function verificarDiametro(phi: Mm, emJunta: boolean): VerifDetalhe {
  const lim = emJunta ? 6.3 : 25;
  return {k: 'diâmetro máximo', ok: phi <= lim + 1e-9, txt: `Φ ${f(phi, 1)} mm ${phi <= lim + 1e-9 ? '≤' : '>'} ${f(lim, 1)} mm${emJunta ? ' (junta de assentamento)' : ''} (12.4)`};
}

/**
 * 12.5: n barras lado a lado no espaço grauteado de largura t − 2·(parede do bloco), com 1,5 cm de cobrimento de cada
 * lado; distância livre ≥ max(d_agr + 5 mm; 1,5·Φ; 20 mm). Uma barra só: confere que ela cabe com o cobrimento.
 */
export function verificarEspacoEntreBarras(n: number, phi: Mm, t: Cm, parede: Cm = ESPESSURA_PAREDE_BLOCO): VerifDetalhe {
  const util = t - 2 * parede - 2 * COBRIMENTO_GRAUTE, min = Math.max((AGREGADO_GRAUTE + 5) / 10, 1.5 * phi / 10, 2);
  if (n <= 1) { const ok = util >= phi / 10 - 1e-9; return {k: 'espaço entre barras', ok, txt: `1 barra Φ ${f(phi, 1)} mm em ${f(util)} cm úteis ${ok ? '' : '(não cabe com o cobrimento) '}(12.1 e 12.5)`}; }
  const livre = (util - n * phi / 10) / (n - 1), ok = livre >= min - 1e-9;
  return {k: 'espaço entre barras', ok, txt: `${n} barras Φ ${f(phi, 1)} mm em ${f(util)} cm úteis: livre ${f(livre)} cm ${ok ? '≥' : '<'} ${f(min)} cm (12.5)`};
}

/** 12.7.3 a): a barra passa 12·Φ do centro do apoio; com a barra prolongada "apoio" além da face, sobra apoio/2 */
export function verificarAncoragemApoio(apoio: Cm, phi: Mm): VerifDetalhe {
  const sobra = apoio / 2, nec = 12 * phi / 10, ok = sobra >= nec - 1e-9;
  return {k: 'ancoragem no apoio', ok, txt: `além do centro do apoio: ${f(apoio)}/2 = ${f(sobra)} cm ${ok ? '≥' : '<'} 12·Φ = ${f(nec)} cm (12.7.3)`};
}

/**
 * 12.2: armadura vertical mínima de parede armada fletida fora do plano, por metro: 0,10 %·t·100 cm; dispensada quando
 * a armadura disposta dá M_Rd ≥ 1,4·M_Sd, aqui tomada como A_s,disp ≥ 1,4·A_s,nec (M_Rd proporcional a A_s).
 */
export function verificarArmaduraMinimaParede(AsDisp: Cm2, AsNec: Cm2, t: Cm): VerifDetalhe {
  const min = 0.001 * t * 100, ok = AsDisp >= min - 1e-9 || AsDisp >= 1.4 * AsNec - 1e-9;
  return {k: 'armadura mínima da parede', ok, txt: `A_s,disp = ${f(AsDisp)} cm²/m ${AsDisp >= min - 1e-9 ? '≥' : '<'} 0,10 %·t = ${f(min)} cm²/m${AsDisp >= min - 1e-9 ? '' : ` e ${ok ? '≥' : '<'} 1,4·A_s,nec = ${f(1.4 * AsNec)} cm²/m (M_Rd ≥ 1,4·M_Sd)`} (12.2)`};
}

/** 12.2: área mínima de armadura vertical da parede armada por metro (cm²/m): 0,10 %·t·100 cm. t = 14 cm → 1,40 cm²/m. */
export const armaduraMinimaParede = (t: Cm): Cm2 => 0.001 * t * 100;

export {areaBarra};
