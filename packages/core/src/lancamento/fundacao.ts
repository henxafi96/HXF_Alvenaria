/**
 * Lançamento da fundação em planta (nível "Fundação", decisão de 09/11/2026 em claude/fundacoes.md):
 * blocos sobre estacas e sapatas isoladas por ponto, vigas baldrame por início e fim, radier por dois cantos.
 * O cálculo é sempre feito sobre o que foi lançado (motor/fundacoes.ts, fundAll); o gerador automático
 * (fundAutoEls) só cria uma proposta editável.
 *
 * Regras de criação do protótipo 0.11.0 (ui_fund.js, fundClick). Unidades: cm. As funções que recebem os
 * elementos alteram o objeto recebido; `editarFundacao` copia o projeto antes.
 */
import type {Cm} from '../unidades';
import type {ElBloco, ElSapata, ElBaldrame, ElRadier, ElementosFundacao} from '../motor/fundacoes';
import {proximoNome, transladar, moverCanto, moverPontaOrtogonal, type Ponto} from './edicao';

export type {ElBloco, ElSapata, ElBaldrame, ElRadier, ElementosFundacao};
export type TipoFundacao = 'bloco' | 'sapata' | 'baldrame' | 'radier';
export const LISTA_FUND: Record<TipoFundacao, keyof ElementosFundacao> = {bloco: 'blocos', sapata: 'sapatas', baldrame: 'baldrames', radier: 'radiers'};

const vazios = (): ElementosFundacao => ({blocos: [], sapatas: [], baldrames: [], radiers: []});

/**
 * Bloco no ponto `p`, com 1 estaca do tipo `est` (o padrão do cadastro). Estacas alinhadas com a parede sob o
 * ponto: na parede vertical, em y.
 */
export function novoBloco(els: ElementosFundacao, p: Ponto, paredeVertical: boolean, est: string, id: string): ElBloco {
  return {id, name: proximoNome(els.blocos, 'B'), x: p.x, y: p.y, n: 1, dir: paredeVertical ? 'y' : 'x', est};
}
/** sapata isolada no ponto `p`, com lado e altura automáticos (calculados pela carga e pela σ_adm) */
export function novaSapata(els: ElementosFundacao, p: Ponto, id: string): ElSapata {
  return {id, name: proximoNome(els.sapatas, 'S'), x: p.x, y: p.y, B: null, h: null};
}
/** viga baldrame de `a` a `b` (ortogonais), com seção padrão; null se inclinada ou de comprimento zero */
export function novaBaldrame(els: ElementosFundacao, a: Ponto, b: Ponto, id: string): ElBaldrame | null {
  if ((a.x !== b.x && a.y !== b.y) || (a.x === b.x && a.y === b.y)) return null;
  return {id, name: proximoNome(els.baldrames, 'VB'), x1: Math.min(a.x, b.x), y1: Math.min(a.y, b.y), x2: Math.max(a.x, b.x), y2: Math.max(a.y, b.y), b: null, h: null, corrida: false, Bc: null};
}
/** radier pelos cantos opostos (contorno real do concreto, já com o balanço), espessura padrão */
export function novoRadier(els: ElementosFundacao, a: Ponto, b: Ponto, id: string): ElRadier | null {
  if (a.x === b.x || a.y === b.y) return null;
  return {id, name: proximoNome(els.radiers, 'R'), x1: Math.min(a.x, b.x), y1: Math.min(a.y, b.y), x2: Math.max(a.x, b.x), y2: Math.max(a.y, b.y), h: null};
}

/** move um bloco ou uma sapata para `p`, ou translada uma baldrame ou um radier. Altera `els`. */
export function moverFundacao(els: ElementosFundacao, tipo: TipoFundacao, id: string, dx: Cm, dy: Cm): boolean {
  const o = (els[LISTA_FUND[tipo]] as {id: string}[]).find(x => x.id === id) as (ElBloco | ElSapata | ElBaldrame | ElRadier) | undefined;
  if (!o || (!dx && !dy)) return false;
  if ('x' in o) { o.x += dx; o.y += dy; } else transladar(o, dx, dy);
  return true;
}
/** ponta de baldrame (ortogonal) ou canto de radier. Altera `els`. */
export function moverAlcaFundacao(els: ElementosFundacao, tipo: 'baldrame' | 'radier', id: string, alca: 1 | 2 | 0 | 3, p: Ponto): boolean {
  if (tipo === 'baldrame') { const o = els.baldrames.find(x => x.id === id); return o ? moverPontaOrtogonal(o, alca === 1 ? 1 : 2, p) : false; }
  const o = els.radiers.find(x => x.id === id);
  return o ? moverCanto(o, alca as 0 | 1 | 2 | 3, p) : false;
}
export function excluirFundacao(els: ElementosFundacao, tipo: TipoFundacao, id: string): boolean {
  const k = LISTA_FUND[tipo], n = els[k].length;
  (els[k] as {id: string}[]) = (els[k] as {id: string}[]).filter(o => o.id !== id);
  return els[k].length < n;
}

/** projeto com os parâmetros de fundação (formato do arquivo) */
export interface ProjetoComFundacao { fund: {els?: Partial<ElementosFundacao>; [k: string]: unknown}; [k: string]: unknown; }
/**
 * Aplica uma edição aos elementos de fundação sem tocar no projeto recebido: copia o projeto, garante as quatro
 * listas, chama `fn` e normaliza baldrames e radiers (x1 ≤ x2, y1 ≤ y2). Devolve a cópia.
 */
export function editarFundacao<P extends ProjetoComFundacao>(S: P, fn: (els: ElementosFundacao, fund: P['fund']) => void): P {
  const N = JSON.parse(JSON.stringify(S)) as P;
  const els: ElementosFundacao = {...vazios(), ...(N.fund.els ?? {})};
  N.fund.els = els;
  fn(els, N.fund);
  for (const o of [...els.baldrames, ...els.radiers]) {
    if (o.x1 > o.x2) [o.x1, o.x2] = [o.x2, o.x1];
    if (o.y1 > o.y2) [o.y1, o.y2] = [o.y2, o.y1];
  }
  return N;
}
