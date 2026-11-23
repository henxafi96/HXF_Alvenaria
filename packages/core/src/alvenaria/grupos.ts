/**
 * Grupos de paredes para as cargas verticais (NBR 16868-1:2020, 9.6 e 9.6.1; 6.2.2.6, interface amarrada; Bastos,
 * Alvenaria Estrutural, UNESP, 2021, itens 11.3 e 11.4.2).
 *
 * - Grupo isolado: paredes totalmente solidárias, limitadas pelas aberturas; a carga do grupo é distribuída
 *   uniformemente no comprimento total (Bastos 11.4.2).
 * - A interação só vale em canto ou borda com amarração direta (9.6.1.1). Encontro com junta a prumo não liga paredes
 *   no grupo.
 * - Considerada a interação, verifica-se a resistência ao cisalhamento das interfaces (9.6), com f_vk = 0,60 MPa na
 *   interface vertical de paredes com juntas amarradas (6.2.2.6).
 *
 * Unidades (unidades.ts): forças em kN, dimensões em cm, tensões em MPa.
 */
import type {Cm, KN, MPa} from '../unidades';

/** f_vk na interface vertical de paredes com juntas amarradas (NBR 16868-1, 6.2.2.6) */
export const FVK_INTERFACE: MPa = 0.6;

/** junta a prumo registrada pela paginação: fiada e posição ao longo da linha (cm) */
export interface JuntaPrumo { k: number; x: Cm; tipo: string; }
/**
 * Encontro com amarração direta (NBR 16868-1, 3.1, nota 2, e 9.6.1.1; decisão do revisor de 23/11/2026: pela norma):
 * interpenetração alternada de pelo menos 50 % das fiadas de uma parede na outra.
 *
 * A paginação marca junta a prumo na fiada k quando a junta vertical coincide com a da fiada k − 1: na região do
 * encontro, as duas fiadas (k − 1 e k) ficam sem interpenetração. As demais fiadas seguem a alternância da paginação.
 * Fração interpenetrada = 1 − (fiadas em algum par com prumo) / (total de fiadas); amarrado se ≥ 50 %. Encontro sem
 * nenhuma fiada informada conta como amarrado (a paginação alterna as fiadas).
 */
export function fracaoAmarrada(prumos: readonly JuntaPrumo[] | undefined, pos: Cm, meiaLargura: Cm, fiadas: number): number {
  if (fiadas <= 0) return 1;
  const sem = new Set<number>();
  for (const p of prumos ?? []) if (Math.abs(p.x - pos) <= meiaLargura + 1e-9) { sem.add(p.k); if (p.k > 0) sem.add(p.k - 1); }
  return 1 - Math.min(fiadas, sem.size) / fiadas;
}
export function encontroAmarrado(prumos: readonly JuntaPrumo[] | undefined, pos: Cm, meiaLargura: Cm, fiadas: number): boolean {
  return fracaoAmarrada(prumos, pos, meiaLargura, fiadas) >= 0.5 - 1e-9;
}

/**
 * Abertura que pode ser desconsiderada na interação (NBR 16868-1, 9.6; decisão do revisor de 23/11/2026: usar): maior
 * dimensão ≤ 61 cm e < 1/4 do menor valor entre a altura e o comprimento da parede, com as extremidades a pelo menos
 * 60 cm das pontas da parede; com mais de uma abertura na parede, só quando o trecho entre duas aberturas passa de
 * 60 cm. Dimensões em cm; `pos` é o início da abertura ao longo da parede (0 a L).
 */
export function aberturaDesprezivel(o: {pos: Cm; w: Cm; h: Cm}, parede: {L: Cm; H: Cm}, outras: readonly {pos: Cm; w: Cm}[]): boolean {
  const maior = Math.max(o.w, o.h);
  if (maior > 61 + 1e-9 || maior >= Math.min(parede.H, parede.L) / 4 - 1e-9) return false;
  if (o.pos < 60 - 1e-9 || parede.L - (o.pos + o.w) < 60 - 1e-9) return false;
  const mesma = (x: {pos: Cm; w: Cm}) => x === o || (Math.abs(x.pos - o.pos) < 1e-6 && Math.abs(x.w - o.w) < 1e-6);
  return outras.every(x => mesma(x) || x.pos >= o.pos + o.w + 60 - 1e-9 || x.pos + x.w <= o.pos - 60 + 1e-9);
}

/**
 * Grupos com interação (Bastos 11.4.3; decisão do revisor de 23/11/2026): grupos ligados por uma abertura trocam, em
 * cada pavimento, a fração `taxa` da diferença entre as cargas por metro. Com n_i e L_i de cada grupo e um conjunto de
 * grupos que interagem, a carga média ponderada n_m = Σ n_i·L_i / Σ L_i e cada grupo passa a n_i + taxa·(n_m − n_i);
 * a carga total do conjunto se conserva. taxa = 0: grupos isolados; taxa = 1: o conjunto inteiro uniformizado.
 */
export function interacaoEntreGrupos(grupos: readonly {n: number; L: number}[], taxa: number): number[] {
  const Lt = grupos.reduce((a, g) => a + g.L, 0);
  if (Lt <= 0) return grupos.map(g => g.n);
  const nm = grupos.reduce((a, g) => a + g.n * g.L, 0) / Lt, t = Math.max(0, Math.min(1, taxa));
  return grupos.map(g => g.n + t * (nm - g.n));
}

export interface InterfaceGrupo {
  /** força de cálculo que atravessa a interface mais solicitada (limite superior: metade da soma das diferenças) */ T: KN;
  tau: MPa; fvd: MPa; ok: boolean;
}
/**
 * Cisalhamento nas interfaces de um grupo (NBR 16868-1, 9.6). Cada parede do grupo entrega ou recebe ΔN_d = N_d,própria −
 * n_d·L (a diferença para a carga uniformizada). Num grupo em árvore, a força em qualquer interface é a soma das
 * diferenças de um dos lados, que não passa de Σ|ΔN_d|/2; usa-se esse limite, na interface de menor espessura, com
 * altura h do pavimento: τ_d = T/(t·h) ≤ f_vk/γm.
 */
export function verificarInterfaceGrupo(e: {deltas: readonly KN[]; t: Cm; h: Cm; gamaM: number; fvk?: MPa}): InterfaceGrupo {
  const T = e.deltas.reduce((a, d) => a + Math.abs(d), 0) / 2;
  const tau = T / (e.t * e.h) * 10;            // kN/cm² → MPa
  const fvd = (e.fvk ?? FVK_INTERFACE) / e.gamaM;
  return {T, tau, fvd, ok: tau <= fvd + 1e-12};
}
