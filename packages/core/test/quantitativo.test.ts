/* Quantitativo de alvenaria: conferência com a paginação e área de parede feita à mão. */
import {describe, expect, it} from 'vitest';
import {quantitativoAlvenaria, areaParede, nomePeca, novaParede, novaAbertura, novaLaje, pavimentoVazio} from '../src';
import {defaultConfig, migrate, paginate, floorView} from '../src/motor';

const C = defaultConfig('29');
function projeto(repete = 1) {
  const f = pavimentoVazio('F1', 'Térreo'); f.repeat = repete;
  const p = (id: string, x1: number, y1: number, x2: number, y2: number) => f.walls.push(novaParede(f, {x: x1, y: y1}, {x: x2, y: y2}, 'estrutural', id)!);
  p('a', 0, 0, 300, 0); p('b', 0, 0, 0, 300); p('c', 300, 0, 300, 300); p('d', 0, 300, 300, 300);
  f.openings.push(novaAbertura(C, f.walls[0]!, 'porta', null, 'o'));
  f.slabs.push(novaLaje(f, {x: 0, y: 0}, {x: 300, y: 300}, C, 'l')!);
  const S = migrate({config: C, floors: [f]});
  return {S, pag: {F1: paginate(floorView(S, S.floors[0]))}};
}

describe('quantitativo da alvenaria', () => {
  it('nomes das peças como no protótipo', () => {
    expect(nomePeca({kind: 'inteiro', L: 29, lb: false, can: false, name: '14×29'}, 'bloco')).toBe('Bloco 14×29');
    expect(nomePeca({kind: 'inteiro', L: 29, lb: true, can: true, name: '14×29'}, 'bloco')).toBe('Bloco J 14×29');
    expect(nomePeca({kind: 'meio', L: 12.5, lb: false, can: true, name: '12,5'}, 'ecologico')).toBe('Canaleta U 12,5');
    expect(nomePeca({kind: 'comp', L: 7, lb: false, can: false, name: ''}, 'bloco')).toBe('Preenchimento com graute 7 cm');
  });
  it('área: parede de 300 com t = 14 e topo 280, porta 91 × 220 → (314·280 − 91·220)/10⁴ = 6,79 m²', () => {
    expect(areaParede({L: 300, t: 14, top: 280, ops: [{w: 91, h: 220, sill: 0}] as never})).toBeCloseTo(6.79, 10);
  });
  it('total = soma das peças de todas as fiadas; blocos + canaletas + J + preenchimentos = total', () => {
    const {S, pag} = projeto(), Q = quantitativoAlvenaria(S, pag);
    const n = pag.F1.lines.reduce((a, l) => a + l.courses.reduce((b, c) => b + c.pieces.length, 0), 0);
    expect(Q.total).toBe(n);
    expect(Q.blocos + Q.canaletas + Q.blocosJ + Q.preenchimentos).toBe(Q.total);
    expect(Q.blocosJ).toBeGreaterThan(0);
    expect(Q.linhas).toHaveLength(pag.F1.lines.length);
  });
  it('pavimento tipo ×2 dobra peças, graute, aço e área', () => {
    const a = quantitativoAlvenaria(projeto(1).S, projeto(1).pag), b = quantitativoAlvenaria(projeto(2).S, projeto(2).pag);
    expect(b.total).toBe(2 * a.total); expect(b.grauteL).toBeCloseTo(2 * a.grauteL, 9); expect(b.areaM2).toBeCloseTo(2 * a.areaM2, 9);
  });
});
