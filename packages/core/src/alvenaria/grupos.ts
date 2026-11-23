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
 * Encontro com amarração direta (NBR 16868-1, 3.1 e 9.6.1.1: intertravamento com interpenetração alternada de 50 % das fiadas): sem junta a prumo da paginação na região do encontro
 * (posição ± meia espessura da parede que chega ± junta). A paginação marca como prumo a junta vertical alinhada com a
 * da fiada de baixo; no encontro, isso indica fiadas sem interpenetração. Hipótese a favor da segurança: qualquer
 * prumo no encontro tira a interação dele.
 */
export function encontroAmarrado(prumos: readonly JuntaPrumo[] | undefined, pos: Cm, meiaLargura: Cm): boolean {
  return !(prumos ?? []).some(p => Math.abs(p.x - pos) <= meiaLargura + 1e-9);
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
