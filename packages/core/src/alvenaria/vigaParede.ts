/**
 * Vigas-parede de alvenaria (NBR 16868-1:2020, 11.3.6, Figura 12 e 12.2; Bastos, Alvenaria Estrutural, UNESP, 2021,
 * itens 9.3 e 10.4.6).
 *
 * - Viga com vão/altura < 3 é viga-parede.
 * - A resultante de tração vai para a armadura longitudinal, com braço z = 2/3·h, sem passar de 70 % do vão.
 * - Verifica-se a compressão na região superior: na Figura 12, d = 1,25·z, isto é, a resultante de compressão fica a
 *   d − z do topo; com bloco retangular de tensões f_d centrado nela, a profundidade disponível é 2·(d − z).
 * - Armadura mínima de viga alta: 0,10 %·b·d (12.2), contando toda a armadura longitudinal até 0,5·d.
 * - Recomendação: armadura em cada junta horizontal da face inferior até min(0,5·d; 0,5·L_ef), com área mínima de
 *   0,04 % da seção (aqui, a seção de alvenaria de cada junta: t × altura da fiada; ver `armaduraJuntasVigaParede`).
 *   Por decisão do revisor (23/11/2026) ela entra no detalhamento e na relação do aço: duas barras por junta, uma em
 *   cada septo longitudinal, com Φ ≤ 6,3 mm (12.4).
 *
 * Unidades (unidades.ts): dimensões em cm, forças em kN, momentos em kN·m, tensões em MPa, áreas em cm².
 */
import type {Cm, Cm2, KN, KNm, MPa} from '../unidades';

/** razão vão/altura abaixo da qual a viga é viga-parede (NBR 16868-1, 11.3.6) */
export const RAZAO_VIGA_PAREDE = 3;
/** armadura mínima de viga alta, fração de b·d (NBR 16868-1, 12.2) */
export const TAXA_MINIMA_VIGA_PAREDE = 0.001;
/** armadura recomendada em cada junta da zona inferior da viga-parede, fração da seção (NBR 16868-1, 11.3.6) */
export const TAXA_JUNTA_VIGA_PAREDE = 0.0004;

/** NBR 16868-1, 11.3.6: vão/altura < 3 */
export function ehVigaParede(vao: Cm, h: Cm): boolean {
  return h > 0 && vao / h < RAZAO_VIGA_PAREDE;
}

/**
 * Braço de alavanca da viga-parede (NBR 16868-1, 11.3.6): z = 2/3·h, sem passar de 0,7 do vão. O vão do limite é o
 * informado pelo chamador (o motor usa o vão livre da abertura, a favor da segurança: braço menor).
 */
export function bracoVigaParede(h: Cm, vao: Cm): Cm {
  return Math.min((2 / 3) * h, 0.7 * vao);
}

export interface EntradaVigaParede {
  /** momento de cálculo */ Md: KNm;
  /** largura (espessura da parede) */ b: Cm;
  /** altura total da viga-parede */ h: Cm;
  /** altura útil (topo até o centro da armadura) */ d: Cm;
  /** vão do limite de 70 % (vão livre no motor) */ vao: Cm;
  /** resistência de cálculo à compressão na flexão da região superior */ fd: MPa;
  /** resistência de cálculo do aço */ fyd: MPa;
}
export interface ResultadoVigaParede {
  z: Cm; T: KN; AsCalc: Cm2; AsMin: Cm2; As: Cm2;
  /** profundidade de compressão necessária (bloco retangular f_d) e a disponível, 2·(d − z) */ yNec: Cm; yDisp: Cm;
  ok: boolean; why?: string;
}
/**
 * Armadura de tração da viga-parede (NBR 16868-1, 11.3.6 e 12.2): T = M_d/z, A_s = T/f_yd ≥ 0,10 %·b·d; compressão na
 * região superior com bloco retangular de tensão f_d: y = T/(f_d·b) ≤ 2·(d − z).
 */
export function armaduraVigaParede(e: EntradaVigaParede): ResultadoVigaParede {
  const z = bracoVigaParede(e.h, e.vao);
  const T = e.Md * 100 / z;                       // kN·m → kN·cm; T em kN
  const AsCalc = T / (e.fyd / 10);                // MPa → kN/cm²
  const AsMin = TAXA_MINIMA_VIGA_PAREDE * e.b * e.d, As = Math.max(AsCalc, AsMin);
  const yNec = T / ((e.fd / 10) * e.b), yDisp = Math.max(0, 2 * (e.d - z));
  const ok = z > 0 && yNec <= yDisp + 1e-9;
  return {z, T, AsCalc, AsMin, As, yNec, yDisp, ok, ...(ok ? {} : {why: z <= 0 ? 'braço de alavanca nulo' : `compressão na região superior da viga-parede: y = ${yNec.toFixed(1).replace('.', ',')} cm > 2·(d − z) = ${yDisp.toFixed(1).replace('.', ',')} cm`})};
}

export interface JuntasVigaParede {
  /** altura da zona inferior com armadura nas juntas: min(0,5·d; 0,5·L_ef) */ zona: Cm;
  /** juntas horizontais dentro da zona, contadas a partir da face inferior da viga */ juntas: number;
  /** área mínima por junta: 0,04 % de t × altura da fiada */ AsJunta: Cm2;
  /** barras de cada junta: duas, a menor bitola até 6,3 mm que atende */ barras: BarrasJunta | null;
}
export interface BarrasJunta { n: number; phi: number; A: Cm2; txt: string; }
/** bitolas para junta de assentamento (NBR 16868-1, 12.4: Φ ≤ 6,3 mm), mm → cm² */
const BITOLAS_JUNTA: [number, Cm2][] = [[4.2, 0.139], [5, 0.196], [6.3, 0.312]];
/** duas barras por junta (uma em cada septo), a menor bitola com 2·A ≥ A_s; null se nem 2Ø6,3 atende */
export function barrasDeJunta(As: Cm2): BarrasJunta | null {
  const b = BITOLAS_JUNTA.find(([, A]) => 2 * A >= As - 1e-9);
  return b ? {n: 2, phi: b[0], A: 2 * b[1], txt: `2Ø${String(b[0]).replace('.', ',')} ${b[0] <= 5 ? 'CA-60' : 'CA-50'}`} : null;
}
/**
 * Armadura recomendada nas juntas da face inferior (NBR 16868-1, 11.3.6): em cada junta horizontal até
 * min(0,5·d; 0,5·L_ef), área mínima de 0,04 % da seção. A "seção" é tomada como a de alvenaria que cada junta arma
 * (t × altura da fiada), como na taxa da armadura horizontal de cisalhamento (0,05 %·t·s).
 * As juntas ficam a cada `fiada` cm acima da face inferior; a primeira, na face inferior mesmo, é a da armadura principal
 * e não entra na contagem.
 */
export function armaduraJuntasVigaParede(t: Cm, d: Cm, lef: Cm, fiada: Cm): JuntasVigaParede {
  const zona = Math.min(0.5 * d, 0.5 * lef);
  const juntas = fiada > 0 ? Math.floor(zona / fiada + 1e-9) : 0;
  const AsJunta = TAXA_JUNTA_VIGA_PAREDE * t * fiada;
  return {zona, juntas, AsJunta, barras: juntas ? barrasDeJunta(AsJunta) : null};
}
