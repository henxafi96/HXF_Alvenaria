/**
 * Materiais da alvenaria para a obra, a partir da paginação (protótipo 0.11.0, quantData/renderQuant):
 * peças por tipo (bloco, meio bloco, especial, compensador, canaleta U, bloco J, preenchimento com graute),
 * graute dos furos, armadura vertical, telas de ligação, área de parede e, no tijolo ecológico, pilaretes,
 * grampos e cola. Pavimentos tipo multiplicados pelas repetições; sem perdas.
 * Unidades: área em m², graute em litros, armadura em m, cola em kg.
 */
import {fmt} from '../unidades';
import {SYSTEMS, type ResultadoPaginacao, type Peca, type Linha} from '../motor/paginacao';

export interface LinhaQuantitativo { parede: string; pavimento: string; repete: number; vedacao: boolean; pecas: Record<string, number>; total: number; grauteL: number; acoM: number; areaM2: number; }
export interface Quantitativo {
  /** nomes das peças na ordem de apresentação */ nomes: string[];
  totais: Record<string, number>; total: number;
  linhas: LinhaQuantitativo[];
  grauteL: number; acoM: number; telas: number; areaM2: number; pilaretes: number; grampos: number; colaKg: number;
  /** peças da família (sem canaletas, J e preenchimentos) */ blocos: number; canaletas: number; blocosJ: number; preenchimentos: number;
}

/** nome da peça no quantitativo: "Bloco 14×29", "Canaleta U 14×29", "Bloco J 14×19 (29/19)", "Preenchimento com graute 7 cm" */
export function nomePeca(p: Pick<Peca, 'kind' | 'L' | 'lb' | 'can' | 'name' | 'jTipo'>, sistema: string): string {
  const pc = (SYSTEMS[sistema] ?? SYSTEMS.bloco!).piece;
  return p.kind === 'comp' ? `Preenchimento com graute ${fmt(p.L)} cm` : (p.lb ? 'Bloco J ' : p.can ? 'Canaleta U ' : pc + ' ') + p.name + (p.lb && p.jTipo ? ` (${p.jTipo})` : '');
}
/**
 * Letra do tipo de peça, para escrever no bloco junto com o comprimento (pedido do dono, 29/11/2026): I inteiro,
 * M meio, L canto e T encontro (peças especiais pela função), E especial sem função, C compensador, U canaleta,
 * J bloco J, G preenchimento com graute. Segue as cores da legenda das fiadas e da elevação.
 */
export function siglaPeca(p: Pick<Peca, 'kind' | 'lb' | 'can' | 'uso'> & {grf?: boolean}): string {
  if (p.grf || p.kind === 'comp') return 'G';
  if (p.lb) return 'J';
  if (p.can) return 'U';
  if (p.kind === 'especial') return p.uso === 'T' ? 'T' : p.uso === 'L' ? 'L' : 'E';
  return ({inteiro: 'I', meio: 'M', compensador: 'C'} as Record<string, string>)[p.kind] ?? 'I';
}
/** rótulo da peça no desenho: letra do tipo e comprimento ("U39", "T54", "C9") */
export const rotuloPeca = (p: Pick<Peca, 'kind' | 'lb' | 'can' | 'uso' | 'x0' | 'x1'> & {grf?: boolean}): string => siglaPeca(p) + fmt(p.x1 - p.x0);
const ordem = (p: Pick<Peca, 'kind' | 'lb' | 'can'>): number => (p.kind === 'comp' ? 20 : 0) + (p.lb ? 10 : p.can ? 5 : 0) + (({inteiro: 0, meio: 1, especial: 2, compensador: 3} as Record<string, number>)[p.kind] ?? 4);
/** área de alvenaria da parede: (L + t)·H menos os vãos abaixo do topo */
export const areaParede = (l: Pick<Linha, 'L' | 't' | 'top' | 'ops'>): number =>
  ((l.L + l.t) * l.top - l.ops.reduce((a, o) => a + o.w * Math.max(0, Math.min(o.h, l.top - o.sill)), 0)) / 1e4;

export function quantitativoAlvenaria(S: {config: {system?: string; cola?: number}; floors: {id: string; name: string; repeat?: number}[]}, pag: Record<string, ResultadoPaginacao>): Quantitativo {
  const sis = String(S.config.system ?? 'bloco'), pc = (SYSTEMS[sis] ?? SYSTEMS.bloco!).piece, multi = S.floors.length > 1;
  const cols = new Map<string, {o: number; L: number}>(), linhas: LinhaQuantitativo[] = [];
  let grampos = 0, pilaretes = 0, telas = 0;
  for (const f of S.floors) {
    const R = pag[f.id]; if (!R) continue;
    const rep = Math.max(1, f.repeat ?? 1);
    grampos += (R.grampos || 0) * rep;
    for (const l of R.lines) {
      const m: Record<string, number> = {};
      for (const c of l.courses) for (const p of c.pieces) {
        const n = nomePeca(p, sis); m[n] = (m[n] ?? 0) + rep;
        if (!cols.has(n)) cols.set(n, {o: ordem(p), L: p.L});
      }
      if (l.ajusteBlocos) { const n = `${pc} ${l.ajusteBlocos.name} (compensação)`; m[n] = (m[n] ?? 0) + l.ajusteBlocos.n * rep; if (!cols.has(n)) cols.set(n, {o: 15, L: 0}); }
      telas += l.telas * rep; pilaretes += l.pts.filter(p => !p.dup).length * rep;
      linhas.push({parede: l.label, pavimento: multi ? f.name : '', repete: rep, vedacao: l.kind === 'vedacao', pecas: m, total: Object.values(m).reduce((a, b) => a + b, 0),
        grauteL: l.grautL * rep, acoM: l.acoM * rep, areaM2: areaParede(l) * rep});
    }
  }
  const nomes = [...cols.keys()].sort((a, b) => cols.get(a)!.o - cols.get(b)!.o || cols.get(b)!.L - cols.get(a)!.L);
  const totais: Record<string, number> = Object.fromEntries(nomes.map(n => [n, linhas.reduce((a, r) => a + (r.pecas[n] ?? 0), 0)]));
  const soma = (pre: string) => nomes.filter(n => n.startsWith(pre)).reduce((a, n) => a + totais[n]!, 0);
  const areaM2 = linhas.reduce((a, r) => a + r.areaM2, 0);
  return {
    nomes, totais, total: nomes.reduce((a, n) => a + totais[n]!, 0), linhas,
    grauteL: linhas.reduce((a, r) => a + r.grauteL, 0), acoM: linhas.reduce((a, r) => a + r.acoM, 0), telas, areaM2,
    pilaretes: sis === 'ecologico' ? pilaretes : 0, grampos, colaKg: areaM2 * (S.config.cola ?? 0),
    // "Bloco J …" também começa com "Bloco ": fica de fora da contagem de blocos
    blocos: soma(pc + ' ') - (pc === 'Bloco' ? soma('Bloco J') : 0), canaletas: soma('Canaleta U'), blocosJ: soma('Bloco J'), preenchimentos: soma('Preenchimento com graute')
  };
}
