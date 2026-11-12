import {describe, expect, it} from 'vitest';
import * as N from '../src/motor/index';
import {nomePeca} from '../src/resultados/quantitativo';

/**
 * Bloco J comercial genérico (14 × 19 em planta; abas 29/19, 31/19 e 19/9) — decisão do dono de 12/11/2026.
 * Valores de referência por conta à mão, fiada de 20 cm (bloco 19 + junta 1):
 *  · laje de 10 cm com respaldo a 280 → 14 fiadas; a aba alta precisa cobrir 19 + 10 = 29 → J 29/19;
 *  · laje de 12 cm → 19 + 12 = 31 → J 31/19;
 *  · respaldo a 290 → 14 fiadas deixam 290 − 280 = 10 cm (= 9 + junta 1): em vez da fiada de compensação de 9 cm,
 *    uma 15ª fiada com J 19/9 apoia a laje no lado de 9 cm (280 + 9 + 1 = 290). Só na parede de borda (laje de um lado);
 *    a parede interna, com laje dos dois lados, mantém a compensação.
 */
const casa = (level: number, esp: number) => {
  const w = (id: string, x1: number, y1: number, x2: number, y2: number) => ({id, name: id.toUpperCase(), x1, y1, x2, y2, kind: 'estrutural'});
  const S: any = N.migrate({config: {family: 'blb39'}, floors: [{id: 'F1', name: 'Térreo', repeat: 1,
    walls: [w('p1', 0, 0, 600, 0), w('p2', 600, 0, 600, 450), w('p3', 0, 450, 600, 450), w('p4', 0, 0, 0, 450), w('p5', 300, 0, 300, 450)],
    openings: [], slabs: [{id: 's1', name: 'L1', x1: 0, y1: 0, x2: 600, y2: 450, esp, level}], beams: [], stairs: [], grout: [], pillars: [], niveis: []}]});
  return N.paginate(N.floorView(S, S.floors[0])) as any;
};
const tiposJ = (l: any) => [...new Set(l.courses.flatMap((c: any) => c.pieces).filter((p: any) => p.jTipo).map((p: any) => p.jTipo))];
const linha = (R: any, n: string) => R.lines.find((l: any) => l.label === n);

describe('bloco J por espessura da laje e J 19/9 no lugar da fiada de compensação', () => {
  it('laje de 10 cm a 280: J 29/19 nas paredes de borda, 14 fiadas', () => {
    const R = casa(280, 10);
    for (const n of ['P1', 'P2', 'P3', 'P4']) { expect(linha(R, n).nC).toBe(14); expect(tiposJ(linha(R, n))).toEqual(['29/19']); }
    expect(tiposJ(linha(R, 'P5'))).toEqual([]); // interna: laje dos dois lados, canaleta U
  });
  it('laje de 12 cm: J 31/19', () => {
    for (const n of ['P1', 'P3']) expect(tiposJ(linha(casa(280, 12), n))).toEqual(['31/19']);
  });
  it('respaldo a 290: J 19/9 numa 15ª fiada na borda, compensação de 9 cm só na interna', () => {
    const R = casa(290, 10);
    const p1 = linha(R, 'P1');
    expect([p1.nC, p1.top, p1.ajuste, p1.j19]).toEqual([15, 290, 0, true]);
    expect(tiposJ(p1)).toEqual(['19/9']);
    const p5 = linha(R, 'P5');
    expect([p5.nC, p5.ajuste]).toEqual([14, 10]);
    const msgs = R.warnings.map((w: any) => w.msg);
    expect(msgs.filter((m: string) => m.includes('bloco J 19/9 numa fiada a mais'))).toHaveLength(4);
    expect(msgs.filter((m: string) => m.includes('fiada de compensação de 10 cm'))).toHaveLength(1);
  });
  it('sem jotas na configuração (família sem J comercial) o respaldo a 290 volta à compensação', () => {
    const w = (id: string, x1: number, y1: number, x2: number, y2: number) => ({id, name: id.toUpperCase(), x1, y1, x2, y2, kind: 'estrutural'});
    const S: any = N.migrate({config: {family: 'blb39'}, floors: [{id: 'F1', name: 'T', repeat: 1, walls: [w('p1', 0, 0, 600, 0), w('p2', 600, 0, 600, 450), w('p3', 0, 450, 600, 450), w('p4', 0, 0, 0, 450)],
      openings: [], slabs: [{id: 's1', name: 'L1', x1: 0, y1: 0, x2: 600, y2: 450, esp: 10, level: 290}], beams: [], stairs: [], grout: [], pillars: [], niveis: []}]});
    S.config.jotas = null;
    const R: any = N.paginate(N.floorView(S, S.floors[0]));
    expect(linha(R, 'P1').nC).toBe(14);
    expect(linha(R, 'P1').ajuste).toBe(10);
  });
  it('nome no quantitativo leva a altura comercial', () => {
    const pc = linha(casa(280, 12), 'P1').courses.flatMap((c: any) => c.pieces).find((p: any) => p.jTipo);
    expect(nomePeca(pc, 'bloco')).toMatch(/\(31\/19\)$/);
  });
});
